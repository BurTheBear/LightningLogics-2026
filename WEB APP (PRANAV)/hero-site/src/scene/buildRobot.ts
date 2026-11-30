import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  COMPONENT_BY_ID,
  ROBOT_COMPONENTS,
  type RobotComponentMeta,
} from "../data/components";
import {
  createRobotMaterials,
  type RobotMaterials,
  type UnoMatrixMode,
} from "./materials";
import {
  createAcrylicDeckEtchTexture,
  createBatteryCellWrapTexture,
} from "./textures";
import type {
  ComponentAnchorGetter,
  SignalBusHighlight,
  SignalBusId,
  SignalBusType,
  WiringHarnessRig,
} from "./wiringHarness";

export type { SignalBusHighlight, SignalBusId, SignalBusType };

export interface BuildRobotOptions {
  /** Defer mounting static wiring harness & pulse layer until ensureWiringHarness() / ensureWiringHarnessAsync() or active signal flow. Defaults to true so Hero cold boot excludes the wiring-harness chunk. */
  deferWiringHarness?: boolean;
  /** Defer exploded optical waveguides until ensureWiringHarness(true) / ensureWiringHarnessAsync(true) or Data Flow activates. Defaults to true. */
  deferExplodedSignals?: boolean;
  /** Optional progress hook invoked after each time-sliced build phase completes. */
  onPhaseComplete?: (phaseIndex: number, totalPhases: number, phaseName: string) => void;
  /** Optional per-frame CPU slice budget (ms) for buildFreenovePyroBotAsync(); defaults to 9ms desktop / 5.5ms mobile. */
  sliceBudgetMs?: number;
}

export const WHEEL_RADIUS = 0.0325;

// Exported single straight 180° CNC aluminum arm forward-kinematics geometry constants
export const ARM_SHOULDER_Y = 0.18;
export const ARM_SHOULDER_Z = 0.056;
// Single rigid straight CNC boom from shoulder pivot to T-spreader tip (~10.3° up-back stowed behind compute deck)
export const SHOULDER_TO_ELBOW_DY = 0.044;
export const SHOULDER_TO_ELBOW_DZ = -0.242;
// Single rigid straight boom — zero elbow/wrist joint offset (preserved at 0 for legacy FK callers)
export const ELBOW_TO_SPREADER_DY = 0;
export const ELBOW_TO_SPREADER_DZ = 0;
export const BLANKET_STOWED_Y =
  ARM_SHOULDER_Y + SHOULDER_TO_ELBOW_DY + ELBOW_TO_SPREADER_DY;
export const BLANKET_STOWED_Z =
  ARM_SHOULDER_Z + SHOULDER_TO_ELBOW_DZ + ELBOW_TO_SPREADER_DZ;

export interface AxlePivotRecord {
  group: THREE.Group;
  baseX: number;
  side: -1 | 1;
}

export interface ComponentMaterialRecord {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
}

export interface ComponentRig {
  meta: RobotComponentMeta;
  group: THREE.Group;
  pivotGroup: THREE.Group;
  anchor: THREE.Object3D;
  materials: ComponentMaterialRecord[];
  hoverAmount: number;
  currentScale: number;
}

export interface BuiltFreenoveRobot {
  root: THREE.Group;
  components: ComponentRig[];
  hitProxies: THREE.Mesh[];
  materials: RobotMaterials;
  wiringHarnessGroup: THREE.Group;
  explodedSignalGroup: THREE.Group;
  signalHitProxies: THREE.Mesh[];
  wheelSpins: THREE.Group[];
  wheelPivots: { group: THREE.Group; baseX: number; side: -1 | 1 }[];
  motorGroups: { group: THREE.Group; baseX: number; side: -1 | 1 }[];
  headPanGroup: THREE.Group;
  cameraTiltGroup: THREE.Group;
  armShoulderGroup: THREE.Group;
  armElbowGroup: THREE.Group;
  wristGroup: THREE.Group;
  upperJawGroup: THREE.Group;
  lowerJawGroup: THREE.Group;
  blanketPivotGroup: THREE.Group;
  blanketMesh: THREE.Mesh;
  estopCapGroup: THREE.Group;
  rgbLedMats: THREE.MeshStandardMaterial[];
  unoStatusLed: THREE.MeshStandardMaterial;
  unoLedMatrixMat: THREE.MeshStandardMaterial;
  updateUnoMatrix: (mode: UnoMatrixMode, time: number) => void;
  setXRayMode: (enabled: boolean) => void;
  stepXRay: (dt: number) => boolean;
  updateSignalFlow: (
    elapsed: number,
    enabled: boolean,
    explodeProgress?: number,
  ) => void;
  updateExplodedSignalFlow: (
    elapsed: number,
    enabled: boolean,
    explodeProgress: number,
    highlightedBus?: SignalBusHighlight,
    wifiActive?: boolean,
    dataFlowReveal?: number,
    drawProgress?: number,
  ) => void;
  setDataFlowReveal: (progress: number) => void;
  getDataFlowReveal: () => number;
  ensureWiringHarness: (includeExplodedSignals?: boolean) => boolean;
  ensureWiringHarnessAsync: (includeExplodedSignals?: boolean) => Promise<boolean>;
  disposeWiringHarness: () => void;
  isWiringHarnessBuilt: () => boolean;
  getBusTelemetryAnchor: (bus: SignalBusId, out: THREE.Vector3) => boolean;
  resolveHitAnchor?: (
    componentId: string,
    hitObject: THREE.Object3D | null,
    outWorld: THREE.Vector3,
  ) => boolean;
  dispose: () => void;
}

export type RobotRig = BuiltFreenoveRobot;

// Module-scoped scratch math objects reused across all InstancedMesh & geometry loops (zero per-call GC churn)
const _scratchMat4 = new THREE.Matrix4();
const _scratchPos = new THREE.Vector3();
const _scratchQuat = new THREE.Quaternion();
const _scratchScale = new THREE.Vector3(1, 1, 1);
const _scratchEuler = new THREE.Euler(0, 0, 0, "XYZ");
const _scratchColor = new THREE.Color();
const _scratchVecA = new THREE.Vector3();
const _scratchVecB = new THREE.Vector3();
const _scratchVecC = new THREE.Vector3();
const _scratchVecD = new THREE.Vector3();

/** Writes a pure translation matrix directly into an InstancedMesh buffer (zero Object3D/Quaternion overhead) */
function writeInstTranslate(
  inst: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
): void {
  const arr = inst.instanceMatrix.array as Float32Array;
  const o = index * 16;
  arr[o] = 1;
  arr[o + 1] = 0;
  arr[o + 2] = 0;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = 1;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = 0;
  arr[o + 9] = 0;
  arr[o + 10] = 1;
  arr[o + 11] = 0;
  arr[o + 12] = x;
  arr[o + 13] = y;
  arr[o + 14] = z;
  arr[o + 15] = 1;
}

/** Writes a diagonal scale + translation matrix directly into an InstancedMesh buffer */
function writeInstTranslateScale(
  inst: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const arr = inst.instanceMatrix.array as Float32Array;
  const o = index * 16;
  arr[o] = sx;
  arr[o + 1] = 0;
  arr[o + 2] = 0;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = sy;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = 0;
  arr[o + 9] = 0;
  arr[o + 10] = sz;
  arr[o + 11] = 0;
  arr[o + 12] = x;
  arr[o + 13] = y;
  arr[o + 14] = z;
  arr[o + 15] = 1;
}

/** Writes a translation with optional 180° X-axis inversion (det = +1) directly into an InstancedMesh buffer */
function writeInstTranslateFlipX(
  inst: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  flipDown: boolean,
): void {
  const arr = inst.instanceMatrix.array as Float32Array;
  const o = index * 16;
  const s = flipDown ? -1 : 1;
  arr[o] = 1;
  arr[o + 1] = 0;
  arr[o + 2] = 0;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = s;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = 0;
  arr[o + 9] = 0;
  arr[o + 10] = s;
  arr[o + 11] = 0;
  arr[o + 12] = x;
  arr[o + 13] = y;
  arr[o + 14] = z;
  arr[o + 15] = 1;
}

/** Writes a uniform-scale + optional 180° Y-axis mirror (det = +1, outward normals preserved) + translation */
function writeInstTranslateMirrorY(
  inst: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  scale: number,
  mirrorY: boolean,
): void {
  const arr = inst.instanceMatrix.array as Float32Array;
  const o = index * 16;
  const m = mirrorY ? -scale : scale;
  arr[o] = m;
  arr[o + 1] = 0;
  arr[o + 2] = 0;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = scale;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = 0;
  arr[o + 9] = 0;
  arr[o + 10] = m;
  arr[o + 11] = 0;
  arr[o + 12] = x;
  arr[o + 13] = y;
  arr[o + 14] = z;
  arr[o + 15] = 1;
}

/** Composes a general TRS matrix using module-scoped scratch objects and writes into an InstancedMesh */
function writeInstTRS(
  inst: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  _scratchPos.set(x, y, z);
  _scratchEuler.set(rx, ry, rz, "XYZ");
  _scratchQuat.setFromEuler(_scratchEuler);
  _scratchScale.set(sx, sy, sz);
  _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale);
  inst.setMatrixAt(index, _scratchMat4);
}

/** Safe RoundedBoxGeometry helper clamping radius & micro-bevel segments for fast cold Hero boot and crisp machined chamfers.
 *  On mobile viewports (390×844 where 1 mm ≈ 1 px), sub-1.25 mm chamfers & micro-parts use plain indexed BoxGeometry (13.5× fewer verts)
 *  and larger housings clamp to 1 chamfer segment (exact same bounding box, desktop detail untouched). */
function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius = 0.0014,
  segments = 2,
  mobile = false,
): THREE.BoxGeometry {
  const minDim = Math.min(width, height, depth);
  const maxRadius = minDim * 0.42;
  const clampedRadius = Math.min(radius, maxRadius);
  if (mobile) {
    if (clampedRadius <= 0.00125 || minDim <= 0.0055) {
      return new THREE.BoxGeometry(width, height, depth);
    }
    return new RoundedBoxGeometry(width, height, depth, 1, clampedRadius);
  }
  // Sub-1.45 mm bevels read sharper as 1-segment 45° machined chamfers and build ~3x faster
  const effectiveSegments =
    clampedRadius <= 0.00145 ? 1 : Math.min(segments, 2);
  return new RoundedBoxGeometry(
    width,
    height,
    depth,
    effectiveSegments,
    clampedRadius,
  );
}

/**
 * Merges multiple static positioned BufferGeometries (preserving position + normal + uv + index buffers) into ONE indexed
 * BufferGeometry without expanding indexed primitives via toNonIndexed(), cutting CPU allocation & GPU vertex-buffer memory ~3–4×
 * on both desktop and mobile while keeping triangles, normals, and UVs bit-identical.
 * Source geometries passed in are disposed after merging.
 */
function mergeStaticGeometries(
  parts: Array<{ geo: THREE.BufferGeometry; dispose?: boolean }>,
): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  let allHaveUv = true;

  for (let p = 0; p < parts.length; p++) {
    const src = parts[p].geo;
    if (!src.attributes.normal) {
      src.computeVertexNormals();
    }
    if (!src.attributes.uv) {
      allHaveUv = false;
    }
    const vCount = src.attributes.position.count;
    totalVerts += vCount;
    totalIndices += src.index ? src.index.count : vCount;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = allHaveUv ? new Float32Array(totalVerts * 2) : null;
  const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
  const indices = new IndexArray(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (let p = 0; p < parts.length; p++) {
    const item = parts[p];
    const geo = item.geo;
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const count = pos.count;

    if (
      pos.array instanceof Float32Array &&
      !(pos as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ) {
      positions.set(pos.array.subarray(0, count * 3), vOffset * 3);
    } else {
      for (let i = 0; i < count; i++) {
        const o = (vOffset + i) * 3;
        positions[o] = pos.getX(i);
        positions[o + 1] = pos.getY(i);
        positions[o + 2] = pos.getZ(i);
      }
    }

    if (
      norm.array instanceof Float32Array &&
      !(norm as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ) {
      normals.set(norm.array.subarray(0, count * 3), vOffset * 3);
    } else {
      for (let i = 0; i < count; i++) {
        const o = (vOffset + i) * 3;
        normals[o] = norm.getX(i);
        normals[o + 1] = norm.getY(i);
        normals[o + 2] = norm.getZ(i);
      }
    }

    if (uvs && uv) {
      if (
        uv.array instanceof Float32Array &&
        !(uv as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
      ) {
        uvs.set(uv.array.subarray(0, count * 2), vOffset * 2);
      } else {
        for (let i = 0; i < count; i++) {
          const o = (vOffset + i) * 2;
          uvs[o] = uv.getX(i);
          uvs[o + 1] = uv.getY(i);
        }
      }
    }

    const srcIndex = geo.index;
    if (srcIndex) {
      const idxArr = srcIndex.array;
      const idxCount = srcIndex.count;
      for (let i = 0; i < idxCount; i++) {
        indices[iOffset + i] = idxArr[i] + vOffset;
      }
      iOffset += idxCount;
    } else {
      for (let i = 0; i < count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += count;
    }

    vOffset += count;
    if (item.dispose !== false) {
      geo.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  if (uvs) {
    merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

/** Merges multiple positioned primitive geometries into one lightweight indexed hit-proxy geometry */
function mergeProxyGeometries(
  geometries: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let p = 0; p < geometries.length; p++) {
    const g = geometries[p];
    const count = g.attributes.position.count;
    totalVerts += count;
    totalIndices += g.index ? g.index.count : count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
  const indices = new IndexArray(totalIndices);
  let vOffset = 0;
  let iOffset = 0;
  for (let p = 0; p < geometries.length; p++) {
    const g = geometries[p];
    const pos = g.attributes.position;
    const count = pos.count;
    if (
      pos.array instanceof Float32Array &&
      !(pos as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ) {
      positions.set(pos.array.subarray(0, count * 3), vOffset * 3);
    } else {
      for (let i = 0; i < count; i++) {
        const o = (vOffset + i) * 3;
        positions[o] = pos.getX(i);
        positions[o + 1] = pos.getY(i);
        positions[o + 2] = pos.getZ(i);
      }
    }
    const srcIndex = g.index;
    if (srcIndex) {
      const idxArr = srcIndex.array;
      const idxCount = srcIndex.count;
      for (let i = 0; i < idxCount; i++) {
        indices[iOffset + i] = idxArr[i] + vOffset;
      }
      iOffset += idxCount;
    } else {
      for (let i = 0; i < count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += count;
    }
    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Appends a laser-cut rectangular mounting/cable slot hole in robot (x, z) coordinates */
function addDeckSlotHole(
  shape: THREE.Shape,
  cx: number,
  cz: number,
  width: number,
  depth: number,
): void {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const x0 = cx - hw;
  const x1 = cx + hw;
  const y0 = -(cz + hd);
  const y1 = -(cz - hd);

  const slot = new THREE.Path();
  slot.moveTo(x0, y0);
  slot.lineTo(x1, y0);
  slot.lineTo(x1, y1);
  slot.lineTo(x0, y1);
  slot.closePath();
  shape.holes.push(slot);
}

/** Builds the filleted outer Freenove 4WD acrylic deck 2D Shape (in shape (x, -z) space before rotateX(-PI/2)). */
function createFreenoveDeckOuterShape(isUpper: boolean): THREE.Shape {
  const shape = new THREE.Shape();
  const pt = (x: number, z: number): [number, number] => [x, -z];

  const pts: [number, number][] = isUpper
    ? [
        pt(-0.056, -0.134),
        pt(0.056, -0.134),
        pt(0.074, -0.114),
        pt(0.074, -0.042),
        pt(0.068, -0.025),
        pt(0.068, 0.042),
        pt(0.074, 0.062),
        pt(0.074, 0.118),
        pt(0.058, 0.142),
        pt(-0.058, 0.142),
        pt(-0.074, 0.118),
        pt(-0.074, 0.062),
        pt(-0.068, 0.042),
        pt(-0.068, -0.025),
        pt(-0.074, -0.042),
        pt(-0.074, -0.114),
      ]
    : [
        pt(-0.058, -0.138),
        pt(0.058, -0.138),
        pt(0.076, -0.116),
        pt(0.076, -0.104),
        pt(0.058, -0.098),
        pt(0.058, -0.046),
        pt(0.076, -0.036),
        pt(0.076, 0.034),
        pt(0.058, 0.044),
        pt(0.058, 0.098),
        pt(0.084, 0.118),
        pt(0.084, 0.142),
        pt(0.064, 0.158),
        pt(-0.064, 0.158),
        pt(-0.084, 0.142),
        pt(-0.084, 0.118),
        pt(-0.058, 0.098),
        pt(-0.058, 0.044),
        pt(-0.076, 0.034),
        pt(-0.076, -0.036),
        pt(-0.058, -0.046),
        pt(-0.058, -0.098),
        pt(-0.076, -0.104),
        pt(-0.076, -0.116),
      ];

  // Smoothly fillet every outer acrylic corner with quadraticCurveTo for authentic laser-cut finish
  const cornerRadius = 0.0052;
  const nPts = pts.length;
  for (let i = 0; i < nPts; i++) {
    const prev = pts[(i - 1 + nPts) % nPts];
    const curr = pts[i];
    const next = pts[(i + 1) % nPts];

    const vPrevX = prev[0] - curr[0];
    const vPrevY = prev[1] - curr[1];
    const dPrev = Math.hypot(vPrevX, vPrevY);

    const vNextX = next[0] - curr[0];
    const vNextY = next[1] - curr[1];
    const dNext = Math.hypot(vNextX, vNextY);

    const r = Math.min(cornerRadius, dPrev * 0.36, dNext * 0.36);
    const ax = curr[0] + (vPrevX / dPrev) * r;
    const ay = curr[1] + (vPrevY / dPrev) * r;
    const bx = curr[0] + (vNextX / dNext) * r;
    const by = curr[1] + (vNextY / dNext) * r;

    if (i === 0) {
      shape.moveTo(ax, ay);
    } else {
      shape.lineTo(ax, ay);
    }
    shape.quadraticCurveTo(curr[0], curr[1], bx, by);
  }
  shape.closePath();
  return shape;
}

const cachedDeckOuterShapes = new Map<boolean, THREE.Shape>();
function getCachedFreenoveDeckOuterShape(isUpper: boolean): THREE.Shape {
  let shape = cachedDeckOuterShapes.get(isUpper);
  if (!shape) {
    shape = createFreenoveDeckOuterShape(isUpper);
    cachedDeckOuterShapes.set(isUpper, shape);
  }
  return shape;
}

/**
 * Creates a single-draw-call dual-crest beveled acrylic perimeter edge-catch rail pair (top + bottom 45°
 * chamfer crests) hugging the exact filleted Freenove 4WD deck silhouette so both smoked PMMA plates
 * separate crisply against pure #000000 in hero and close-up views without extra draw calls.
 */
function createDeckBeveledEdgeRailsGeometry(
  isUpper: boolean,
  topYOffset = 0.00526,
  bottomYOffset = -0.00066,
  outwardOffset = 0.00080,
  railRadiusX = 0.00040,
  railRadiusY = 0.00028,
  mobile = false,
): THREE.BufferGeometry {
  const shape = getCachedFreenoveDeckOuterShape(isUpper);
  const rawPts = shape.getPoints(mobile ? 2 : 4);

  // Deduplicate coinciding curve endpoints so normals stay finite around every corner
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    if (
      pts.length === 0 ||
      Math.hypot(p.x - pts[pts.length - 1].x, p.y - pts[pts.length - 1].y) > 1e-5
    ) {
      pts.push(p);
    }
  }
  if (
    pts.length > 2 &&
    Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <
      1e-5
  ) {
    pts.pop();
  }

  const count = pts.length;
  // Determine signed area in shape (x, y) to orient outward normal consistently
  let area2 = 0;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    area2 += a.x * b.y - b.x * a.y;
  }
  const outwardSign = area2 >= 0 ? 1 : -1;

  // Desktop: 6-sided chamfered bevel cross-section rotated by PI/6; Mobile: 4-sided 45° diamond bevel (3× fewer tris)
  const radialSegs = mobile ? 4 : 6;
  const angleOffset = mobile ? 0 : Math.PI / 6;
  const cosA = new Float32Array(radialSegs);
  const sinA = new Float32Array(radialSegs);
  for (let j = 0; j < radialSegs; j++) {
    const ang = (j / radialSegs) * Math.PI * 2 + angleOffset;
    cosA[j] = Math.cos(ang);
    sinA[j] = Math.sin(ang);
  }

  const railYOffsets = [topYOffset, bottomYOffset] as const;
  const vertsPerRail = count * radialSegs;
  const totalVerts = vertsPerRail * railYOffsets.length;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
  const indices = new IndexArray(vertsPerRail * railYOffsets.length * 6);

  // Precompute contour center & outward 2D unit normals once for both rails
  const contourCx = new Float32Array(count);
  const contourCz = new Float32Array(count);
  const contourOutX = new Float32Array(count);
  const contourOutZ = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const prev = pts[(i - 1 + count) % count];
    const curr = pts[i];
    const next = pts[(i + 1) % count];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tLen = Math.hypot(tx, ty) || 1;
    // Outward 2D normal for CCW (area2 > 0) is (ty, -tx)
    const nx = (ty / tLen) * outwardSign;
    const ny = (-tx / tLen) * outwardSign;
    // Map shape (x, y) through rotateX(-PI/2) -> robot (x, 0, -y)
    contourCx[i] = curr.x + nx * outwardOffset;
    contourCz[i] = -(curr.y + ny * outwardOffset);
    contourOutX[i] = nx;
    contourOutZ[i] = -ny;
  }

  let pOff = 0;
  let idxOff = 0;
  for (let r = 0; r < railYOffsets.length; r++) {
    const yBase = railYOffsets[r];
    const baseVert = r * vertsPerRail;

    for (let i = 0; i < count; i++) {
      const cx = contourCx[i];
      const cz = contourCz[i];
      const outX = contourOutX[i];
      const outZ = contourOutZ[i];

      for (let j = 0; j < radialSegs; j++) {
        const ca = cosA[j];
        const sa = sinA[j];
        const nxScaled = ca / railRadiusX;
        const nyScaled = sa / railRadiusY;
        const nLen = Math.hypot(nxScaled, nyScaled) || 1;
        const nHoriz = nxScaled / nLen;
        const nVert = nyScaled / nLen;

        normals[pOff] = outX * nHoriz;
        normals[pOff + 1] = nVert;
        normals[pOff + 2] = outZ * nHoriz;
        positions[pOff] = cx + outX * ca * railRadiusX;
        positions[pOff + 1] = yBase + sa * railRadiusY;
        positions[pOff + 2] = cz + outZ * ca * railRadiusX;
        pOff += 3;
      }
    }

    for (let i = 0; i < count; i++) {
      const r0 = baseVert + i * radialSegs;
      const r1 = baseVert + ((i + 1) % count) * radialSegs;
      for (let j = 0; j < radialSegs; j++) {
        const jNext = (j + 1) % radialSegs;
        const a = r0 + j;
        const b = r1 + j;
        const c = r1 + jNext;
        const d = r0 + jNext;
        indices[idxOff++] = a;
        indices[idxOff++] = b;
        indices[idxOff++] = d;
        indices[idxOff++] = b;
        indices[idxOff++] = c;
        indices[idxOff++] = d;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a classic Freenove 4WD laser-cut acrylic deck shape with smooth beveled edges
 * and authentic laser-cut mounting slots, motor strap slots, and cable pass-through cutouts.
 * Coordinates are written directly in robot (x, z) space (+Z = front)
 * and mapped to shape (x, -z) before rotateX(-PI/2) so +Z stays front and extrusion rises along +Y.
 */
function createFreenoveDeckGeometry(
  isUpper: boolean,
  thickness = 0.0046,
  mobile = false,
): THREE.ExtrudeGeometry {
  const baseOuter = getCachedFreenoveDeckOuterShape(isUpper);
  const shape = new THREE.Shape();
  shape.curves.push(...baseOuter.curves);
  shape.currentPoint.copy(baseOuter.currentPoint);

  if (isUpper) {
    // Center cable pass-through grommet cutout
    addDeckSlotHole(shape, 0, -0.018, 0.032, 0.018);
    // Front CSI camera & ultrasonic cable pass-through slot
    addDeckSlotHole(shape, 0, 0.084, 0.028, 0.008);
    // Longitudinal side laser-cut mounting rails
    for (const sx of [-0.056, 0.056]) {
      addDeckSlotHole(shape, sx, 0.054, 0.0052, 0.028);
      addDeckSlotHole(shape, sx, -0.046, 0.0052, 0.028);
    }
    // Front sensor mounting slots & rear cable pass-through slots
    for (const fx of [-0.044, 0.044]) {
      addDeckSlotHole(shape, fx, 0.106, 0.012, 0.0046);
    }
    for (const rx of [-0.034, 0.034]) {
      addDeckSlotHole(shape, rx, -0.082, 0.012, 0.0048);
    }
  } else {
    // Center wire harness pass-through cutout
    addDeckSlotHole(shape, 0, -0.018, 0.032, 0.018);
    // 4× dual TT motor T-bracket & strap mounting slots
    for (const mz of [0.072, -0.074]) {
      for (const side of [-1, 1]) {
        addDeckSlotHole(shape, side * 0.05, mz, 0.0042, 0.018);
        addDeckSlotHole(shape, side * 0.038, mz, 0.0042, 0.018);
      }
    }
    // Front IR tracker & RGB wire pass-through slot
    addDeckSlotHole(shape, 0, 0.118, 0.034, 0.01);
    // Rear battery retention strap slots
    for (const bx of [-0.022, 0.022]) {
      addDeckSlotHole(shape, bx, -0.106, 0.014, 0.0046);
    }
    // Mid-bay shield ventilation / routing slots
    for (const vx of [-0.022, 0.022]) {
      addDeckSlotHole(shape, vx, 0.026, 0.018, 0.0055);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0011,
    bevelSize: 0.00105,
    bevelSegments: 1,
    curveSegments: mobile ? 2 : 5,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Creates a precision double-flat TT motor D-shaft extruded along the X axis and centered at origin */
function createDoubleFlatDShaftGeometry(
  radius: number,
  flatHalfHeight: number,
  length: number,
  mobile = false,
): THREE.ExtrudeGeometry {
  const h = Math.min(flatHalfHeight, radius * 0.92);
  const alpha = Math.asin(h / radius);
  const shape = new THREE.Shape();
  // Right curved arc (-alpha .. +alpha)
  shape.absarc(0, 0, radius, -alpha, alpha, false);
  // Top flat -> Left curved arc (PI - alpha .. PI + alpha) -> Bottom flat
  shape.absarc(0, 0, radius, Math.PI - alpha, Math.PI + alpha, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.00035,
    bevelSize: 0.00028,
    bevelSegments: 1,
    curveSegments: mobile ? 6 : 12,
  });
  geo.translate(0, 0, -length * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/** Precomputed 96×16 Float32Array of chevron tread & shoulder-wrap lug matrices shared across all 4 wheels */
let cachedWheelLugMatrices: Float32Array | null = null;
function getCachedWheelLugMatrices(): Float32Array {
  if (cachedWheelLugMatrices) return cachedWheelLugMatrices;
  const lugCount = 24;
  const lugDepth = 0.0028;
  const lugOrbitRadius = WHEEL_RADIUS - lugDepth * 0.5;
  const shoulderScaleX = 0.0052 / 0.0124;
  const shoulderScaleY = 0.0032 / lugDepth;
  const shoulderScaleZ = 0.0046 / 0.0052;
  const halfPitch = Math.PI / lugCount;

  const out = new Float32Array(lugCount * 4 * 16);
  let idx = 0;
  const writeLug = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
  ) => {
    _scratchPos.set(x, y, z);
    _scratchEuler.set(rx, ry, rz, "XYZ");
    _scratchQuat.setFromEuler(_scratchEuler);
    _scratchScale.set(sx, sy, sz);
    _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale);
    out.set(_scratchMat4.elements, idx * 16);
    idx++;
  };

  for (let i = 0; i < lugCount; i++) {
    const angleL = (i * Math.PI * 2) / lugCount;
    const angleR = angleL + halfPitch;
    const cosL = Math.cos(angleL);
    const sinL = Math.sin(angleL);
    const cosR = Math.cos(angleR);
    const sinR = Math.sin(angleR);

    writeLug(-0.0076, cosL * lugOrbitRadius, sinL * lugOrbitRadius, angleL, 0.26, 0, 1, 1, 1);
    writeLug(-0.014, cosL * 0.0299, sinL * 0.0299, angleL, 0.18, 0.56, shoulderScaleX, shoulderScaleY, shoulderScaleZ);
    writeLug(0.0076, cosR * lugOrbitRadius, sinR * lugOrbitRadius, angleR, -0.26, 0, 1, 1, 1);
    writeLug(0.014, cosR * 0.0299, sinR * 0.0299, angleR, -0.18, -0.56, shoulderScaleX, shoulderScaleY, shoulderScaleZ);
  }

  cachedWheelLugMatrices = out;
  return out;
}

type CachedCanvasSource = HTMLCanvasElement | OffscreenCanvas;
type CachedCanvas2DContext =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D;

interface SharedTextureEntry {
  texture: THREE.Texture;
  refCount: number;
}

interface AcquiredSharedTexture {
  texture: THREE.Texture;
  release: () => void;
}

interface SharedGeometryEntry {
  geometry: THREE.BufferGeometry;
  refCount: number;
}

interface AcquiredSharedGeometry<T extends THREE.BufferGeometry = THREE.BufferGeometry> {
  geometry: T;
  release: () => void;
}

/**
 * Module-scoped ref-counted cache of static parametric BufferGeometries & Canvas/DataTexture sources.
 * Expensive extrusions/lathes/cloth meshes and 2D artwork are generated once and shared across rebuilds;
 * GPU resources dispose cleanly when the last referencing robot instance calls dispose().
 */
const sharedGeometryCache = new Map<string, SharedGeometryEntry>();
const sharedCanvasSourceCache = new Map<string, CachedCanvasSource>();
const sharedCanvasTextureCache = new Map<string, SharedTextureEntry>();
const sharedDataTextureCache = new Map<string, SharedTextureEntry>();

function acquireSharedGeometry<T extends THREE.BufferGeometry>(
  key: string,
  create: () => T,
): AcquiredSharedGeometry<T> {
  let entry = sharedGeometryCache.get(key);
  if (!entry) {
    entry = { geometry: create(), refCount: 0 };
    sharedGeometryCache.set(key, entry);
  }
  entry.refCount += 1;
  const capturedEntry = entry;
  let released = false;
  return {
    geometry: capturedEntry.geometry as T,
    release: () => {
      if (released) return;
      released = true;
      capturedEntry.refCount -= 1;
      if (capturedEntry.refCount <= 0) {
        if (sharedGeometryCache.get(key) === capturedEntry) {
          sharedGeometryCache.delete(key);
        }
        capturedEntry.geometry.dispose();
      }
    },
  };
}

function acquireSharedDataTexture(
  key: string,
  width: number,
  height: number,
  fillRgba: (data: Uint8Array, w: number, h: number) => void,
  options?: {
    srgb?: boolean;
  },
): AcquiredSharedTexture {
  const srgb = options?.srgb ?? true;
  const texKey = `${key}:${srgb ? "srgb" : "lin"}`;
  let entry = sharedDataTextureCache.get(texKey);
  if (!entry) {
    const data = new Uint8Array(width * height * 4);
    fillRgba(data, width, height);
    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.needsUpdate = true;
    entry = { texture, refCount: 0 };
    sharedDataTextureCache.set(texKey, entry);
  }
  entry.refCount += 1;
  const capturedEntry = entry;
  let released = false;
  return {
    texture: capturedEntry.texture,
    release: () => {
      if (released) return;
      released = true;
      capturedEntry.refCount -= 1;
      if (capturedEntry.refCount <= 0) {
        if (sharedDataTextureCache.get(texKey) === capturedEntry) {
          sharedDataTextureCache.delete(texKey);
        }
        capturedEntry.texture.dispose();
      }
    },
  };
}

function makeProceduralCanvas(
  width: number,
  height: number,
): { canvas: CachedCanvasSource; ctx: CachedCanvas2DContext } | null {
  if (typeof OffscreenCanvas !== "undefined") {
    try {
      const off = new OffscreenCanvas(width, height);
      const offCtx = off.getContext("2d");
      if (offCtx) return { canvas: off, ctx: offCtx };
    } catch {
      // Fall back to HTMLCanvasElement when OffscreenCanvas 2D is unavailable
    }
  }
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  return { canvas, ctx };
}

function acquireSharedCanvasTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CachedCanvas2DContext, w: number, h: number) => void,
  options?: {
    srgb?: boolean;
    maxAnisotropy?: number;
  },
): AcquiredSharedTexture | null {
  const srgb = options?.srgb ?? true;
  const aniso =
    options?.maxAnisotropy !== undefined
      ? Math.min(Math.max(Math.round(options.maxAnisotropy), 1), 16)
      : 1;
  const texKey = `${key}:a${aniso}:${srgb ? "srgb" : "lin"}`;

  let entry = sharedCanvasTextureCache.get(texKey);
  if (!entry) {
    let source = sharedCanvasSourceCache.get(key);
    if (!source) {
      const created = makeProceduralCanvas(width, height);
      if (!created) return null;
      draw(created.ctx, width, height);
      source = created.canvas;
      sharedCanvasSourceCache.set(key, source);
    }
    const texture = new THREE.CanvasTexture(source);
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = aniso;
    texture.needsUpdate = true;
    entry = { texture, refCount: 0 };
    sharedCanvasTextureCache.set(texKey, entry);
  }

  entry.refCount += 1;
  const capturedEntry = entry;
  let released = false;
  return {
    texture: capturedEntry.texture,
    release: () => {
      if (released) return;
      released = true;
      capturedEntry.refCount -= 1;
      if (capturedEntry.refCount <= 0) {
        if (sharedCanvasTextureCache.get(texKey) === capturedEntry) {
          sharedCanvasTextureCache.delete(texKey);
        }
        capturedEntry.texture.dispose();
      }
    },
  };
}

/** Creates a cached molded 3-arrow clockwise twist-release decal for the E-Stop crimson dome */
function createEstopTwistArrowsTexture(
  maxAnisotropy: number,
  mobile = false,
): AcquiredSharedTexture | null {
  const texSize = mobile ? 128 : 256;
  return acquireSharedCanvasTexture(
    mobile ? "estop-twist-arrows-v1-m" : "estop-twist-arrows-v1",
    texSize,
    texSize,
    (ctx) => {
      if (mobile) {
        ctx.save();
        ctx.scale(0.5, 0.5);
      }
      ctx.clearRect(0, 0, 256, 256);
      const cx = 128;
      const cy = 128;
      const arcR = 72;

      for (let i = 0; i < 3; i++) {
        const startA = (i * Math.PI * 2) / 3 - Math.PI / 2 + 0.22;
        const endA = startA + Math.PI * 0.44;

        // Crisp dark recessed engraved edge shadow offset
        ctx.strokeStyle = "rgba(42, 2, 6, 0.80)";
        ctx.lineWidth = 8.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx + 1.9, cy + 1.9, arcR, startA, endA, false);
        ctx.stroke();

        // Crisp dark recessed groove border immediately beneath engraved ivory fill
        ctx.strokeStyle = "rgba(36, 2, 5, 0.68)";
        ctx.lineWidth = 7.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx, cy, arcR, startA, endA, false);
        ctx.stroke();

        // Crisp engraved crimson-ivory twist-release arc
        ctx.strokeStyle = "rgba(255, 245, 245, 0.88)";
        ctx.lineWidth = 5.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(cx, cy, arcR, startA, endA, false);
        ctx.stroke();

        // Crisp clockwise arrowhead at endA
        const tipX = cx + Math.cos(endA + 0.14) * arcR;
        const tipY = cy + Math.sin(endA + 0.14) * arcR;
        const baseOuterX = cx + Math.cos(endA - 0.06) * (arcR + 11.5);
        const baseOuterY = cy + Math.sin(endA - 0.06) * (arcR + 11.5);
        const baseInnerX = cx + Math.cos(endA - 0.06) * (arcR - 11.5);
        const baseInnerY = cy + Math.sin(endA - 0.06) * (arcR - 11.5);

        ctx.fillStyle = "rgba(42, 2, 6, 0.80)";
        ctx.beginPath();
        ctx.moveTo(tipX + 1.9, tipY + 1.9);
        ctx.lineTo(baseOuterX + 1.9, baseOuterY + 1.9);
        ctx.lineTo(baseInnerX + 1.9, baseInnerY + 1.9);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(36, 2, 5, 0.72)";
        ctx.lineWidth = 2.4;
        ctx.lineJoin = "round";
        ctx.fillStyle = "rgba(255, 245, 245, 0.88)";
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseOuterX, baseOuterY);
        ctx.lineTo(baseInnerX, baseInnerY);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
      }
      if (mobile) {
        ctx.restore();
      }
    },
    { srgb: true, maxAnisotropy },
  );
}

/** Creates a cached etched satin bead-blasted titanium shield lid texture for the Qualcomm Dragonwing QRB2210 SoC */
function createDragonwingLidTexture(
  maxAnisotropy: number,
  mobile = false,
): AcquiredSharedTexture | null {
  const texSize = mobile ? 256 : 512;
  return acquireSharedCanvasTexture(
    mobile ? "dragonwing-qrb2210-lid-v3-m" : "dragonwing-qrb2210-lid-v3",
    texSize,
    texSize,
    (ctx) => {
      if (mobile) {
        ctx.save();
        ctx.scale(0.5, 0.5);
      }
      // GPU-accelerated satin titanium gradient + tiny 32×32 bead-blast grain pattern (eliminates 262k-pixel JS loop)
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0.0, "#f4f7fb");
      grad.addColorStop(0.48, "#ffffff");
      grad.addColorStop(1.0, "#e2e8f0");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      const grainTile = makeProceduralCanvas(32, 32);
      if (grainTile) {
        const gImg = grainTile.ctx.createImageData(32, 32);
        const gData = gImg.data;
        for (let y = 0; y < 32; y++) {
          const gy = y >> 2;
          for (let x = 0; x < 32; x++) {
            const gx = x >> 2;
            const n = ((gx * 37 + gy * 73) ^ (gx * 19 - gy * 41)) & 31;
            const idx = (y * 32 + x) * 4;
            if (n < 7) {
              gData[idx] = 0;
              gData[idx + 1] = 0;
              gData[idx + 2] = 0;
              gData[idx + 3] = 14;
            } else if (n > 26) {
              gData[idx] = 255;
              gData[idx + 1] = 255;
              gData[idx + 2] = 255;
              gData[idx + 3] = 16;
            } else {
              gData[idx + 3] = 0;
            }
          }
        }
        grainTile.ctx.putImageData(gImg, 0, 0);
        const pat =
          typeof ctx.createPattern === "function"
            ? ctx.createPattern(grainTile.canvas as CanvasImageSource, "repeat")
            : null;
        if (pat) {
          ctx.fillStyle = pat;
          ctx.fillRect(0, 0, 512, 512);
        }
      }

      // Double precision laser-etched perimeter frame & Pin-1 chamfer triangle
      ctx.strokeStyle = "rgba(11, 17, 32, 0.84)";
      ctx.lineWidth = 7;
      ctx.strokeRect(22, 22, 468, 468);

      ctx.strokeStyle = "rgba(30, 41, 59, 0.36)";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(38, 38, 436, 436);

      ctx.fillStyle = "rgba(11, 17, 32, 0.92)";
      ctx.beginPath();
      ctx.moveTo(40, 40);
      ctx.lineTo(100, 40);
      ctx.lineTo(40, 100);
      ctx.closePath();
      ctx.fill();

      // Subtle fiducial corner ticks
      ctx.fillStyle = "rgba(15, 23, 42, 0.52)";
      ctx.fillRect(432, 46, 30, 5);
      ctx.fillRect(457, 46, 5, 30);
      ctx.fillRect(46, 457, 30, 5);
      ctx.fillRect(46, 432, 5, 30);

      // High-contrast laser-etched Qualcomm Dragonwing QRB2210 typography
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#060911";
      ctx.font = "800 50px system-ui, -apple-system, sans-serif";
      ctx.fillText("QUALCOMM", 256, 166);

      ctx.fillStyle = "#162033";
      ctx.font = "700 38px system-ui, -apple-system, sans-serif";
      ctx.fillText("DRAGONWING", 256, 228);

      // Crisp etched copper-accent divider rule
      ctx.fillStyle = "rgba(15, 23, 42, 0.48)";
      ctx.fillRect(96, 268, 320, 4);

      ctx.fillStyle = "#03060c";
      ctx.font = "800 64px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("QRB2210", 256, 326);

      ctx.fillStyle = "#1e293b";
      ctx.font = "700 28px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("UNO Q · AI SOC", 256, 406);
      if (mobile) {
        ctx.restore();
      }
    },
    { srgb: true, maxAnisotropy },
  );
}

/** Creates a cached laser-marked epoxy QFP top texture for the companion STM32U585 RT-MCU on UNO Q */
function createStm32LidTexture(
  maxAnisotropy: number,
): AcquiredSharedTexture | null {
  return acquireSharedCanvasTexture(
    "stm32u585-mcu-lid-v1",
    128,
    128,
    (ctx) => {
      ctx.fillStyle = "#141923";
      ctx.fillRect(0, 0, 128, 128);

      ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
      ctx.lineWidth = 2;
      ctx.strokeRect(6, 6, 116, 116);

      // Pin-1 recessed laser dot
      ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
      ctx.beginPath();
      ctx.arc(20, 20, 5.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(226, 232, 240, 0.88)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "800 18px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("STM32", 64, 52);

      ctx.fillStyle = "rgba(203, 213, 225, 0.84)";
      ctx.font = "700 16px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("U585", 64, 74);

      ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
      ctx.font = "700 11px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("RT-MCU", 64, 98);
    },
    { srgb: true, maxAnisotropy },
  );
}

function createHcSr04SilkscreenTexture(
  maxAnisotropy: number,
): AcquiredSharedTexture | null {
  return acquireSharedCanvasTexture(
    "hcsr04-silkscreen-v1",
    256,
    128,
    (ctx) => {
      ctx.clearRect(0, 0, 256, 128);

      // Subtle white PCB silkscreen perimeter rule
      ctx.strokeStyle = "rgba(241, 245, 249, 0.72)";
      ctx.lineWidth = 2;
      ctx.strokeRect(5, 5, 246, 118);

      // Four corner mounting pad rings (gold/tinned copper)
      const corners: Array<[number, number]> = [
        [14, 14],
        [242, 14],
        [14, 114],
        [242, 114],
      ];
      for (const [cx, cy] of corners) {
        ctx.strokeStyle = "rgba(230, 188, 76, 0.9)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crisp silkscreen transducer outline rings (left T, right R)
      const leftCx = Math.round(256 * (0.5 - 0.016 / 0.0565));
      const rightCx = Math.round(256 * (0.5 + 0.016 / 0.0565));
      const ringR = Math.round(256 * (0.0102 / 0.0565));
      ctx.strokeStyle = "rgba(248, 250, 252, 0.88)";
      ctx.lineWidth = 2.2;
      for (const cx of [leftCx, rightCx]) {
        ctx.beginPath();
        ctx.arc(cx, 64, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crisp silkscreen typography: HC-SR04 legend, T/R markers & pin labels
      ctx.fillStyle = "rgba(248, 250, 252, 0.92)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 11px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("HC-SR04", 128, 36);

      ctx.font = "700 13px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("T", 20, 96);
      ctx.fillText("R", 236, 96);

      ctx.font = "600 8px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText("VCC  TRIG  ECHO  GND", 128, 113);
    },
    { srgb: true, maxAnisotropy },
  );
}

/** Creates a zero-Canvas2D cached radial glow sprite DataTexture tinted dynamically by UNO Q 8×13 matrix mode */
function createMatrixGlowSpriteTexture(): AcquiredSharedTexture {
  return acquireSharedDataTexture(
    "uno-matrix-glow-sprite-v2",
    64,
    64,
    (data, size) => {
      const half = (size - 1) * 0.5;
      for (let y = 0; y < size; y++) {
        const dy = (y - half) / half;
        for (let x = 0; x < size; x++) {
          const dx = (x - half) / half;
          const r = Math.hypot(dx, dy);
          let alpha = 0;
          if (r < 1) {
            const t = Math.max(0, (r - 0.06) / 0.94);
            alpha =
              t < 0.28
                ? 0.96 - (t / 0.28) * 0.34
                : t < 0.62
                  ? 0.62 - ((t - 0.28) / 0.34) * 0.40
                  : 0.22 * Math.max(0, 1 - (t - 0.62) / 0.38);
          }
          const idx = (y * size + x) * 4;
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = Math.round(alpha * 255);
        }
      }
    },
    { srgb: true },
  );
}

/** Creates a zero-Canvas2D cached anisotropic glossy reflection sheen DataTexture for the obsidian deck beside the UNO Q matrix */
function createDeckSheenDecalTexture(): AcquiredSharedTexture {
  return acquireSharedDataTexture(
    "deck-sheen-decal-v2",
    64,
    64,
    (data, size) => {
      for (let y = 0; y < size; y++) {
        const v = y / (size - 1);
        const dy = (v - 0.5) * 2.0;
        for (let x = 0; x < size; x++) {
          const u = x / (size - 1);
          // Peak reflection right beside the -X UNO Q lightpipe edge (u = 0.88), tapering smoothly to 0 on all 4 edges
          const dx = u < 0.88 ? (0.88 - u) / 0.88 : (u - 0.88) / 0.12;
          const r2 = dx * dx + dy * dy;
          const alpha = r2 >= 1 ? 0 : Math.pow(1 - r2, 2.2);
          const idx = (y * size + x) * 4;
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = Math.round(alpha * 255);
        }
      }
    },
    { srgb: true },
  );
}

/** Creates a cached laser-marked "220" ferrite buck inductor top decal texture (128x128) */
function createInductor220Texture(
  maxAnisotropy: number,
): AcquiredSharedTexture | null {
  return acquireSharedCanvasTexture(
    "inductor-220-v1",
    128,
    128,
    (ctx) => {
      ctx.fillStyle = "#1c212b";
      ctx.fillRect(0, 0, 128, 128);

      // Subtle circular shielded ferrite drum groove
      ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(64, 64, 48, 0, Math.PI * 2);
      ctx.stroke();

      // Laser-etched "220" inductance marking
      ctx.fillStyle = "#e2e8f0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '800 44px "Consolas", "Courier New", monospace';
      ctx.fillText("220", 64, 66);
    },
    { srgb: true, maxAnisotropy },
  );
}

/** Creates a zero-Canvas2D 32×1 linear roughness DataTexture for 0603 SMD parts (glossy tinned end caps + matte ceramic center) */
function createSmd0603RoughnessTexture(): AcquiredSharedTexture {
  return acquireSharedDataTexture(
    "smd-0603-roughness-v2",
    32,
    1,
    (data, w) => {
      for (let x = 0; x < w; x++) {
        // Glossy metallic solder terminations at X ends (0.14), matte ceramic/epoxy body in center (0.58)
        const val = x >= 7 && x < 25 ? 148 : 36;
        const idx = x * 4;
        data[idx] = val;
        data[idx + 1] = val;
        data[idx + 2] = val;
        data[idx + 3] = 255;
      }
    },
    { srgb: false },
  );
}

const ROBOT_BUILD_PHASE_COUNT = 7;
const ASYNC_SLICE_BUDGET_DESKTOP_MS = 8;
const ASYNC_SLICE_BUDGET_MOBILE_MS = 3.5;
const ASYNC_HARD_CEILING_DESKTOP_MS = 13;
const ASYNC_HARD_CEILING_MOBILE_MS = 7.0;
const ASYNC_PAINT_CADENCE_MS = 14;
const ASYNC_RAF_SAFETY_TIMEOUT_MS = 32;

interface BuildStepCheckpoint {
  readonly name: string;
  readonly major: boolean;
  readonly heavy?: boolean;
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function isMobileBuildEnv(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const narrowViewport = window.innerWidth <= 960;
  const coarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;
  const lowCores =
    typeof nav?.hardwareConcurrency === "number" &&
    nav.hardwareConcurrency <= 4;
  const lowMemory =
    typeof nav?.deviceMemory === "number" &&
    nav.deviceMemory <= 4;
  return narrowViewport || (coarsePointer && (lowCores || lowMemory));
}

/**
 * Yields to a fresh macrotask immediately (sub-millisecond MessageChannel turn in browsers,
 * setTimeout(0) fallback in Node.js) so Chromium breaks up main-thread tasks well below
 * the 50ms TBT threshold without paying a full 16.67ms vsync stall on every sub-slice.
 */
function yieldToMacrotask(): Promise<void> {
  if (typeof window !== "undefined" && typeof MessageChannel === "function") {
    return new Promise<void>((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  }
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Yields to a fresh animation frame in foreground browsers (with a bounded setTimeout guard
 * and macrotask fallback for Node.js tests or backgrounded tabs where rAF is throttled).
 */
function yieldToNextFrame(): Promise<void> {
  if (
    typeof requestAnimationFrame === "function" &&
    (typeof document === "undefined" || document.visibilityState !== "hidden")
  ) {
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const rafId = requestAnimationFrame(done);
      const timer = setTimeout(() => {
        if (typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
        done();
      }, ASYNC_RAF_SAFETY_TIMEOUT_MS);
    });
  }
  return yieldToMacrotask();
}

function* buildFreenovePyroBotSteps(
  maxAnisotropy = 16,
  options?: BuildRobotOptions,
): Generator<BuildStepCheckpoint, BuiltFreenoveRobot, void> {
  const baseMats = createRobotMaterials(maxAnisotropy);
  // Isolate material/texture creation in its own yielded slice before any geometry synthesis runs
  yield { name: "materials", major: true, heavy: true };

  const root = new THREE.Group();
  root.name = "PyroBot_Freenove4WD_Root";

  const components: ComponentRig[] = [];
  const hitProxies: THREE.Mesh[] = [];
  const localTextures: THREE.Texture[] = [];
  const sharedTextureReleases: Array<() => void> = [];
  const sharedGeometryReleases: Array<() => void> = [];
  const sharedGeometrySet = new Set<THREE.BufferGeometry>();
  const mobile = isMobileBuildEnv();
  const seg = (desktop: number, mobileVal: number): number =>
    mobile ? mobileVal : desktop;
  const useSharedTexture = (
    acquired: AcquiredSharedTexture | null,
  ): THREE.Texture | null => {
    if (!acquired) return null;
    sharedTextureReleases.push(acquired.release);
    return acquired.texture;
  };
  const useSharedGeo = <T extends THREE.BufferGeometry>(
    key: string,
    create: () => T,
  ): T => {
    const cacheKey = mobile ? `m:${key}` : key;
    const acquired = acquireSharedGeometry(cacheKey, create);
    sharedGeometryReleases.push(acquired.release);
    sharedGeometrySet.add(acquired.geometry);
    return acquired.geometry;
  };
  const sharedRoundedBox = (
    width: number,
    height: number,
    depth: number,
    radius = 0.0014,
    segments = 2,
  ): THREE.BoxGeometry =>
    useSharedGeo(
      `rb:${Math.round(width * 1e5)}:${Math.round(height * 1e5)}:${Math.round(depth * 1e5)}:${Math.round(radius * 1e5)}:${segments}`,
      () =>
        createRoundedBoxGeometry(width, height, depth, radius, segments, mobile),
    );
  // Route all direct roundedBox() calls inside buildFreenovePyroBot through the ref-counted geometry cache
  const roundedBox = sharedRoundedBox;
  const extraAnchors = new Map<string, THREE.Object3D>();
  let isDisposed = false;

  // Respect prefers-reduced-motion: freeze matrix waves & power/status LED breathing when reduced motion is active
  let prefersReducedMotion = false;
  let motionMediaQuery: MediaQueryList | null = null;
  const onMotionPreferenceChange = (e: MediaQueryListEvent) => {
    prefersReducedMotion = e.matches;
  };
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function"
  ) {
    motionMediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    prefersReducedMotion = motionMediaQuery.matches;
    if (typeof motionMediaQuery.addEventListener === "function") {
      motionMediaQuery.addEventListener("change", onMotionPreferenceChange);
    } else if (typeof motionMediaQuery.addListener === "function") {
      motionMediaQuery.addListener(onMotionPreferenceChange);
    }
  }

  const wiringHarnessGroup = new THREE.Group();
  wiringHarnessGroup.name = "WiringHarness_Group";
  const explodedSignalGroup = new THREE.Group();
  explodedSignalGroup.name = "ExplodedSignalFlow_Group";
  explodedSignalGroup.visible = false;
  const signalHitProxies: THREE.Mesh[] = [];

  let activeHarness: WiringHarnessRig | null = null;
  let wiringHarnessModulePromise: Promise<typeof import("./wiringHarness")> | null =
    null;
  let wiringHarnessLoadPromise: Promise<boolean> | null = null;
  let wiringHarnessGeneration = 0;
  let pendingExplodedSignals = false;
  let dataFlowReveal = 1.0;
  let rawUpdateSignalFlow: (
    elapsed: number,
    enabled: boolean,
    explodeProgress?: number,
  ) => void = () => {};
  let rawUpdateExplodedSignalFlow: (
    elapsed: number,
    enabled: boolean,
    explodeProgress: number,
    getAnchorPos: ComponentAnchorGetter,
    highlightedBus?: SignalBusHighlight,
    wifiActive?: boolean,
    drawProgress?: number,
  ) => void = () => {};
  let rawGetBusTelemetryAnchor: (
    bus: SignalBusId,
    out: THREE.Vector3,
  ) => boolean = () => false;
  let rawDisposeWiringHarness: () => void = () => {};

  const mountWiringHarnessModule = (
    mod: typeof import("./wiringHarness"),
    includeExplodedSignals: boolean,
  ): boolean => {
    if (isDisposed) return false;
    const wantExploded =
      includeExplodedSignals ||
      pendingExplodedSignals ||
      options?.deferExplodedSignals === false;
    if (!activeHarness) {
      const harness = mod.buildWiringHarness(baseMats, {
        deferExplodedSignals: !wantExploded,
        deferStaticHarness: false,
        targetGroup: wiringHarnessGroup,
        targetExplodedSignalGroup: explodedSignalGroup,
        targetSignalHitProxies: signalHitProxies,
      });
      activeHarness = harness;
      rawUpdateSignalFlow = harness.updateSignalFlow;
      rawUpdateExplodedSignalFlow = harness.updateExplodedSignalFlow;
      rawGetBusTelemetryAnchor = harness.getBusTelemetryAnchor;
      rawDisposeWiringHarness = harness.dispose;
      harness.setDataFlowReveal(dataFlowReveal);
    } else if (wantExploded) {
      activeHarness.ensureExplodedSignals();
    }
    return true;
  };

  const ensureWiringHarnessAsync = (
    includeExplodedSignals = true,
  ): Promise<boolean> => {
    if (isDisposed) return Promise.resolve(false);
    if (includeExplodedSignals) {
      pendingExplodedSignals = true;
    }
    if (activeHarness) {
      if (includeExplodedSignals) {
        activeHarness.ensureExplodedSignals();
      }
      return Promise.resolve(true);
    }
    if (wiringHarnessLoadPromise) {
      return wiringHarnessLoadPromise;
    }
    const gen = wiringHarnessGeneration;
    const promise = (async (): Promise<boolean> => {
      try {
        if (!wiringHarnessModulePromise) {
          wiringHarnessModulePromise = import("./wiringHarness");
        }
        const mod = await wiringHarnessModulePromise;
        if (isDisposed || gen !== wiringHarnessGeneration) {
          return false;
        }
        return mountWiringHarnessModule(mod, includeExplodedSignals);
      } catch {
        wiringHarnessModulePromise = null;
        return false;
      } finally {
        if (gen === wiringHarnessGeneration) {
          wiringHarnessLoadPromise = null;
        }
      }
    })();
    wiringHarnessLoadPromise = promise;
    return promise;
  };

  const ensureWiringHarness = (includeExplodedSignals = true): boolean => {
    if (isDisposed) return false;
    if (includeExplodedSignals) {
      pendingExplodedSignals = true;
    }
    if (activeHarness) {
      if (includeExplodedSignals) {
        activeHarness.ensureExplodedSignals();
      }
      return true;
    }
    void ensureWiringHarnessAsync(includeExplodedSignals);
    return false;
  };

  const disposeWiringHarness = (): void => {
    wiringHarnessGeneration += 1;
    wiringHarnessLoadPromise = null;
    pendingExplodedSignals = false;
    if (!activeHarness) return;
    rawDisposeWiringHarness();
    activeHarness = null;
    rawUpdateSignalFlow = () => {};
    rawUpdateExplodedSignalFlow = () => {};
    rawGetBusTelemetryAnchor = () => false;
    rawDisposeWiringHarness = () => {};
    explodedSignalGroup.visible = false;
    signalHitProxies.length = 0;
  };

  const isWiringHarnessBuilt = (): boolean =>
    activeHarness !== null && !isDisposed;

  const setDataFlowReveal = (progress: number): void => {
    dataFlowReveal = Number.isFinite(progress)
      ? THREE.MathUtils.clamp(progress, 0, 1)
      : 1;
    activeHarness?.setDataFlowReveal(dataFlowReveal);
  };

  const getDataFlowReveal = (): number => dataFlowReveal;

  const updateSignalFlow = (
    elapsed: number,
    enabled: boolean,
    explodeProgress?: number,
  ): void => {
    if (isDisposed) return;
    if (!activeHarness) {
      if (!enabled || (explodeProgress !== undefined && explodeProgress > 0.28)) {
        return;
      }
      if (!ensureWiringHarness(false)) {
        return;
      }
    }
    rawUpdateSignalFlow(elapsed, enabled, explodeProgress);
  };

  const getBusTelemetryAnchor = (
    bus: SignalBusId,
    out: THREE.Vector3,
  ): boolean => {
    if (isDisposed || !activeHarness) return false;
    return rawGetBusTelemetryAnchor(bus, out);
  };
  const wheelSpins: THREE.Group[] = [];
  const wheelPivots: AxlePivotRecord[] = [];
  const motorGroups: AxlePivotRecord[] = [];
  const wheelPivotSet = new Set<THREE.Object3D>();
  const motorGroupSet = new Set<THREE.Object3D>();
  const standoffInstanceSet = new Set<THREE.Object3D>();
  const pullTabStrapRefs: Array<{
    strapMesh: THREE.Mesh;
    phase: number;
    sign: -1 | 1;
  }> = [];
  let headPanGroup!: THREE.Group;
  let cameraTiltGroup!: THREE.Group;
  let armShoulderGroup!: THREE.Group;
  let armElbowGroup!: THREE.Group;
  let wristGroup!: THREE.Group;
  let upperJawGroup!: THREE.Group;
  let lowerJawGroup!: THREE.Group;
  let blanketPivotGroup!: THREE.Group;
  let blanketMesh!: THREE.Mesh;
  let blanketCenterAnchor!: THREE.Object3D;
  let estopCapGroup!: THREE.Group;
  const rgbLedMats: THREE.MeshStandardMaterial[] = [];
  let unoStatusLed!: THREE.MeshStandardMaterial;
  let unoLedMatrixMat!: THREE.MeshStandardMaterial;
  let ledDotsMesh: THREE.InstancedMesh | null = null;
  let sideLedDotsMesh: THREE.InstancedMesh | null = null;
  let cobaltDiffuserMat: THREE.MeshStandardMaterial | null = null;
  let glowSpriteMat: THREE.SpriteMaterial | null = null;
  let sideGlowSpriteMat: THREE.SpriteMaterial | null = null;
  let deckSheenMat: THREE.MeshBasicMaterial | null = null;
  let deckSheenBaseOpacity = 0.22;

  // Live power/status LED material records pulsed gently when reduced-motion is off
  const liveLedRecords = new Map<string, ComponentMaterialRecord>();
  const registerLiveLedRecord = (
    key: string,
    mat: THREE.MeshStandardMaterial,
    records: ComponentMaterialRecord[],
  ): THREE.MeshStandardMaterial => {
    const rec: ComponentMaterialRecord = {
      mat,
      baseColor: mat.color.clone(),
      baseEmissive: mat.emissive.clone(),
      baseEmissiveIntensity: mat.emissiveIntensity,
    };
    records.push(rec);
    liveLedRecords.set(key, rec);
    return mat;
  };

  // Track acrylic deck materials & meshes for smooth X-Ray transparency mode
  const xrayPlateMats: THREE.MeshStandardMaterial[] = [];
  const xrayTrimMats: THREE.MeshStandardMaterial[] = [];
  const xrayEtchMats: THREE.MeshStandardMaterial[] = [];
  const xrayDeckMeshes: THREE.Mesh[] = [];

  const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false });

  // Shared unit primitives & reusable fastener / SMD / LED-die geometry pool across all 14 components
  const unitBoxGeo = useSharedGeo("unit-box-1", () => new THREE.BoxGeometry(1, 1, 1));
  const sharedSmd0603Geo = useSharedGeo("smd-0603-v1", () =>
    createRoundedBoxGeometry(0.0023, 0.0010, 0.00125, 0.00018, 1, mobile),
  );
  const sharedSmdLedDieGeo = useSharedGeo("smd-led-die-v1", () =>
    createRoundedBoxGeometry(0.0023, 0.00122, 0.0015, 0.00026, 1, mobile),
  );
  const sharedM2ScrewGeo = useSharedGeo("m2-screw-cap-16", () =>
    new THREE.CylinderGeometry(0.0021, 0.0021, 0.0014, seg(16, 10)),
  );
  const sharedHexSocketTinyGeo = useSharedGeo("m2-hex-recess-6", () =>
    new THREE.CylinderGeometry(0.0008, 0.0008, 0.0008, 6),
  );
  yield { name: "shared-geos:primitives", major: false };

  const finalizeInstancedMesh = (
    inst: THREE.InstancedMesh,
    noShadow = true,
    bounds?: readonly [number, number, number, number],
  ): THREE.InstancedMesh => {
    inst.instanceMatrix.needsUpdate = true;
    // Raycasting targets only hitProxies; renderer frustum culling uses boundingSphere only (skip redundant computeBoundingBox)
    if (bounds) {
      inst.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(bounds[0], bounds[1], bounds[2]),
        bounds[3],
      );
    } else {
      inst.computeBoundingSphere();
    }
    if (noShadow) inst.userData.noShadow = true;
    return inst;
  };

  /** Batches all laser-cut deck slot collar trims on a deck into ONE InstancedMesh draw call */
  const addInstancedDeckSlotTrims = (
    parent: THREE.Object3D,
    y: number,
    mat: THREE.Material,
    slots: ReadonlyArray<readonly [number, number, number, number]>,
    name: string,
  ): THREE.InstancedMesh => {
    const rimThick = 0.0011;
    const rimH = 0.0048;
    const inst = new THREE.InstancedMesh(unitBoxGeo, mat, slots.length * 4);
    inst.name = name;
    let idx = 0;
    for (const [cx, cz, w, d] of slots) {
      for (const s of [-1, 1]) {
        writeInstTranslateScale(
          inst,
          idx++,
          cx,
          y,
          cz + s * (d * 0.5 + rimThick * 0.4),
          w + rimThick * 2,
          rimH,
          rimThick,
        );
        writeInstTranslateScale(
          inst,
          idx++,
          cx + s * (w * 0.5 + rimThick * 0.4),
          y,
          cz,
          rimThick,
          rimH,
          d,
        );
      }
    }
    finalizeInstancedMesh(inst, true, [0, y, 0.005, 0.175]);
    parent.add(inst);
    xrayDeckMeshes.push(inst);
    return inst;
  };

  // Reusable precision A2-70 stainless M3 DIN 912 hex socket-head cap screw boss merged into 2 shared geometries
  // (machined stainless washer rim + socket cap + inner hex-throat chamfer, and recessed counterbore + relief collar + 6-point hex drive)
  const m3SteelMergedGeo = useSharedGeo("m3-steel-merged-v3", () => {
    const rad = seg(18, 10);
    const washer = new THREE.CylinderGeometry(0.00465, 0.00495, 0.00088, rad);
    washer.translate(0, 0.00056, 0);
    const cap = new THREE.CylinderGeometry(0.00338, 0.00352, 0.00208, rad);
    cap.translate(0, 0.00194, 0);
    const bevel = new THREE.TorusGeometry(0.00296, 0.00042, seg(8, 4), rad);
    bevel.rotateX(Math.PI / 2);
    bevel.translate(0, 0.00292, 0);
    const parts: Array<{ geo: THREE.BufferGeometry }> = [
      { geo: washer },
      { geo: cap },
      { geo: bevel },
    ];
    if (!mobile) {
      const washerRim = new THREE.TorusGeometry(0.00455, 0.00026, 6, 18);
      washerRim.rotateX(Math.PI / 2);
      washerRim.translate(0, 0.00094, 0);
      const hexThroat = new THREE.TorusGeometry(0.00192, 0.00022, 6, 6);
      hexThroat.rotateX(Math.PI / 2);
      hexThroat.translate(0, 0.00308, 0);
      parts.push({ geo: washerRim }, { geo: hexThroat });
    }
    return mergeStaticGeometries(parts);
  });
  const m3SocketMergedGeo = useSharedGeo("m3-socket-merged-v3", () => {
    const rad = seg(18, 10);
    const seatCollar = new THREE.CylinderGeometry(0.00535, 0.00545, 0.00046, rad);
    seatCollar.translate(0, 0.00023, 0);
    const underHeadRelief = new THREE.CylinderGeometry(0.00385, 0.00385, 0.00032, rad);
    underHeadRelief.translate(0, 0.00108, 0);
    const hexRecess = new THREE.CylinderGeometry(0.00178, 0.00168, 0.00105, 6);
    hexRecess.translate(0, 0.00288, 0);
    return mergeStaticGeometries([
      { geo: seatCollar },
      { geo: underHeadRelief },
      { geo: hexRecess },
    ]);
  });

  /** Batches N recessed M3 hex socket-head cap screws into 2 InstancedMeshes (vs 5*N Meshes) */
  const addInstancedM3Screws = (
    parent: THREE.Object3D,
    coords: ReadonlyArray<readonly [number, number]>,
    y: number,
    steelMat: THREE.MeshStandardMaterial,
    socketMat: THREE.MeshStandardMaterial,
    flipDown = false,
  ) => {
    const n = coords.length;
    if (n === 0) return;
    const sign = flipDown ? -1 : 1;
    const steelInst = new THREE.InstancedMesh(m3SteelMergedGeo, steelMat, n);
    const socketInst = new THREE.InstancedMesh(m3SocketMergedGeo, socketMat, n);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const [sx, sz] = coords[i];
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sz < minZ) minZ = sz;
      if (sz > maxZ) maxZ = sz;

      writeInstTranslateFlipX(steelInst, i, sx, y, sz, flipDown);
      writeInstTranslateFlipX(socketInst, i, sx, y, sz, flipDown);
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const r = Math.hypot((maxX - minX) * 0.5, (maxZ - minZ) * 0.5) + 0.008;
    const screwBounds: readonly [number, number, number, number] = [cx, y + sign * 0.0016, cz, r];

    parent.add(
      finalizeInstancedMesh(steelInst, true, screwBounds),
      finalizeInstancedMesh(socketInst, true, screwBounds),
    );
  };

  const beginComponent = (id: string) => {
    const meta = COMPONENT_BY_ID.get(id);
    if (!meta) throw new Error(`Missing component metadata for ${id}`);

    const group = new THREE.Group();
    group.name = `Comp_${id}`;

    // True centroid pivot group at meta.anchorLocal so rotations & hover scales orbit the component's own center
    const pivotGroup = new THREE.Group();
    pivotGroup.name = `Pivot_${id}`;
    pivotGroup.position.set(...meta.anchorLocal);
    group.add(pivotGroup);

    const contentOffset = new THREE.Group();
    contentOffset.name = `Content_${id}`;
    contentOffset.position.set(
      -meta.anchorLocal[0],
      -meta.anchorLocal[1],
      -meta.anchorLocal[2],
    );
    pivotGroup.add(contentOffset);

    const materialRecords: ComponentMaterialRecord[] = [];
    const cloneCache = new Map<
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial
    >();

    const trackMat = (
      mat: THREE.MeshStandardMaterial,
    ): THREE.MeshStandardMaterial => {
      materialRecords.push({
        mat,
        baseColor: mat.color.clone(),
        baseEmissive: mat.emissive.clone(),
        baseEmissiveIntensity: mat.emissiveIntensity,
      });
      return mat;
    };

    const useMat = (
      m: THREE.MeshStandardMaterial,
    ): THREE.MeshStandardMaterial => {
      const cached = cloneCache.get(m);
      if (cached) return cached;
      const cloned = m.clone();
      cloneCache.set(m, cloned);
      return trackMat(cloned);
    };

    const addHitProxy = (
      geo: THREE.BufferGeometry,
      pos: [number, number, number] = [0, 0, 0],
      rot: [number, number, number] = [0, 0, 0],
      parent: THREE.Object3D = contentOffset,
    ): THREE.Mesh => {
      const proxy = new THREE.Mesh(geo, hitProxyMat);
      proxy.name = `HitProxy_${id}`;
      proxy.position.set(...pos);
      proxy.rotation.set(...rot);
      proxy.castShadow = false;
      proxy.receiveShadow = false;
      proxy.userData.componentId = id;
      proxy.userData.isHitProxy = true;
      parent.add(proxy);
      hitProxies.push(proxy);
      return proxy;
    };

    const trackLiveLed = (
      key: string,
      mat: THREE.MeshStandardMaterial,
    ): THREE.MeshStandardMaterial =>
      registerLiveLedRecord(key, mat, materialRecords);

    const finish = (): ComponentRig => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.userData.componentId = id;
          if (mesh.userData.isHitProxy) {
            mesh.castShadow = false;
            mesh.receiveShadow = false;
          } else {
            const mat = Array.isArray(mesh.material)
              ? mesh.material[0]
              : mesh.material;
            mesh.castShadow = !mat?.transparent && mesh.userData.noShadow !== true;
            mesh.receiveShadow = !mat?.transparent;
          }
        }
      });

      const anchor = new THREE.Object3D();
      anchor.name = `Anchor_${id}`;
      anchor.position.set(0, 0, 0);
      pivotGroup.add(anchor);

      root.add(group);

      const rig: ComponentRig = {
        meta,
        group,
        pivotGroup,
        anchor,
        materials: materialRecords,
        hoverAmount: 0,
        currentScale: 1,
      };
      components.push(rig);
      return rig;
    };

    return { contentOffset, useMat, addHitProxy, trackMat, trackLiveLed, finish };
  };

  const registerComponent = (
    id: string,
    buildFn: (
      group: THREE.Group,
      useMat: (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial,
      addHitProxy: (
        geo: THREE.BufferGeometry,
        pos?: [number, number, number],
        rot?: [number, number, number],
        parent?: THREE.Object3D,
      ) => THREE.Mesh,
      trackMat: (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial,
      trackLiveLed: (
        key: string,
        m: THREE.MeshStandardMaterial,
      ) => THREE.MeshStandardMaterial,
    ) => void,
  ): ComponentRig => {
    const ctx = beginComponent(id);
    buildFn(ctx.contentOffset, ctx.useMat, ctx.addHitProxy, ctx.trackMat, ctx.trackLiveLed);
    return ctx.finish();
  };

  // Shared unit primitives, M3 merged fasteners & wiring-harness host ready
  yield { name: "shared-geos", major: false };

  // =========================================================================
  // PHASE 2: LOWER & UPPER SMOKED ACRYLIC CHASSIS DECKS (`lower-deck`, `upper-deck`)
  // =========================================================================
  // =========================================================================
  // 1. LOWER FLARED ACRYLIC CHASSIS DECK (`lower-deck`)
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("lower-deck");
    const acrylic = useMat(baseMats.acrylicBlack);
    // Deeper cool-steel flame-polished bevel separates lower deck optically beneath upper deck without washing out
    const edgeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#43556e",
        emissive: "#1a283d",
        emissiveIntensity: 0.17,
        metalness: 0.22,
        roughness: 0.07,
        envMapIntensity: 2.25,
      }),
    );
    const rimHighlightMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#8ba3c2",
        emissive: "#2c405c",
        emissiveIntensity: 0.19,
        metalness: 0.40,
        roughness: 0.11,
        envMapIntensity: 2.35,
      }),
    );
    const slotDark = useMat(baseMats.icChipBlack);
    const screwSteel = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#f4f7fb",
        metalness: 0.96,
        roughness: 0.12,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.18, 0.18),
        envMapIntensity: 2.15,
      }),
    );
    const cradleDark = useMat(baseMats.darkAnodized);
    xrayPlateMats.push(acrylic);
    xrayTrimMats.push(edgeMat, rimHighlightMat, slotDark);

    const lowerPlateGeo = useSharedGeo("deck-plate-lower-v4", () =>
      createFreenoveDeckGeometry(false, 0.0046, mobile),
    );
    const plate = new THREE.Mesh(lowerPlateGeo, [acrylic, edgeMat]);
    plate.position.y = 0.062;
    g.add(plate);
    xrayDeckMeshes.push(plate);
    yield { name: "decks:lower-plate", major: false, heavy: true };

    // Single-draw-call dual-crest beveled acrylic perimeter edge-catch rails (top + bottom 45° chamfer crests)
    const lowerRailsGeo = useSharedGeo("deck-beveled-edge-rails-lower-v4", () =>
      createDeckBeveledEdgeRailsGeometry(false, 0.00526, -0.00066, 0.00080, 0.00040, 0.00028, mobile),
    );
    const lowerEdgeRails = new THREE.Mesh(lowerRailsGeo, rimHighlightMat);
    lowerEdgeRails.name = "LowerDeck_BeveledEdgeRails";
    lowerEdgeRails.position.y = 0.062;
    lowerEdgeRails.userData.noShadow = true;
    g.add(lowerEdgeRails);
    xrayDeckMeshes.push(lowerEdgeRails);

    // Razor-thin laser-etched frosted silver aerospace silkscreen overlay on lower obsidian deck
    const lowerEtchTex = createAcrylicDeckEtchTexture(false, maxAnisotropy);
    if (lowerEtchTex) {
      localTextures.push(lowerEtchTex);
      const lowerEtchMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: "#e2e8f0",
          map: lowerEtchTex,
          emissive: "#cbd5e1",
          emissiveIntensity: 0.16,
          transparent: true,
          opacity: 0.76,
          roughness: 0.48,
          metalness: 0.12,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      xrayEtchMats.push(lowerEtchMat);
      const lowerEtchMesh = new THREE.Mesh(
        useSharedGeo("deck-etch-plane-lower", () => new THREE.PlaneGeometry(0.164, 0.292)),
        lowerEtchMat,
      );
      lowerEtchMesh.name = "LowerDeck_LaserEtchedMarkings";
      lowerEtchMesh.rotation.x = -Math.PI / 2;
      lowerEtchMesh.position.set(0, 0.06775, 0.01);
      lowerEtchMesh.renderOrder = 1;
      lowerEtchMesh.userData.noShadow = true;
      g.add(lowerEtchMesh);
    }
    yield { name: "decks:lower-rails", major: false, heavy: true };

    const ribGeo = roundedBox(0.006, 0.0032, 0.21, 0.0009, 2);
    for (const rx of [-0.044, 0.044]) {
      const rib = new THREE.Mesh(ribGeo, edgeMat);
      rib.position.set(rx, 0.0612, 0.004);
      rib.userData.noShadow = true;
      g.add(rib);
      xrayDeckMeshes.push(rib);
    }

    // Dark anodized front & rear under-chassis motor cross-cradles clamping the 4 yellow TT gearboxes cleanly to lower-deck
    const cradleFlangeGeo = roundedBox(0.114, 0.0044, 0.032, 0.001, 2);
    const cradleCrossWebGeo = roundedBox(0.106, 0.0138, 0.024, 0.0014, 2);
    const cradleCheekGeo = roundedBox(0.005, 0.023, 0.032, 0.001, 2);
    const cradleSaddleCapGeo = roundedBox(0.024, 0.0038, 0.028, 0.0009, 2);
    const cradleBoltGeo = useSharedGeo("lower-cradle-bolt", () =>
      new THREE.CylinderGeometry(0.0016, 0.0016, 0.0024, seg(14, 8)),
    );
    for (const cz of [0.064, -0.066]) {
      const topFlange = new THREE.Mesh(cradleFlangeGeo, cradleDark);
      topFlange.position.set(0, 0.0596, cz);
      g.add(topFlange);

      const crossWeb = new THREE.Mesh(cradleCrossWebGeo, cradleDark);
      crossWeb.position.set(0, 0.0508, cz);
      g.add(crossWeb);

      for (const side of [-1, 1] as const) {
        const cheek = new THREE.Mesh(cradleCheekGeo, cradleDark);
        cheek.position.set(side * 0.0528, 0.0484, cz);
        g.add(cheek);

        const saddleCap = new THREE.Mesh(cradleSaddleCapGeo, cradleDark);
        saddleCap.position.set(side * 0.0655, 0.0456, cz);
        g.add(saddleCap);

        const bolt = new THREE.Mesh(cradleBoltGeo, screwSteel);
        bolt.position.set(side * 0.044, 0.0434, cz);
        bolt.userData.noShadow = true;
        g.add(bolt);
      }
    }

    // Crisp recessed dark-edge laser-cut collar frames batched into ONE InstancedMesh draw call
    const lowerSlots: Array<[number, number, number, number]> = [
      [0, -0.018, 0.032, 0.018],
      [0, 0.118, 0.034, 0.01],
    ];
    for (const mz of [0.072, -0.074]) {
      for (const side of [-1, 1]) {
        lowerSlots.push([side * 0.05, mz, 0.0042, 0.018]);
        lowerSlots.push([side * 0.038, mz, 0.0042, 0.018]);
      }
    }
    addInstancedDeckSlotTrims(
      g,
      0.0643,
      slotDark,
      lowerSlots,
      "LowerDeck_SlotTrims_Instanced",
    );

    // 6 underside inverted M3 standoff screws + 8 topside recessed M3 deck fastener heads (2 InstancedMeshes each)
    const lowerStandoffScrewCoords: [number, number][] = [
      [-0.062, 0.095],
      [0.062, 0.095],
      [-0.066, -0.005],
      [0.066, -0.005],
      [-0.058, -0.106],
      [0.058, -0.106],
    ];
    addInstancedM3Screws(g, lowerStandoffScrewCoords, 0.0614, screwSteel, slotDark, true);

    const lowerTopFastenerCoords: [number, number][] = [
      [-0.064, 0.014],
      [0.064, 0.014],
      [-0.064, -0.022],
      [0.064, -0.022],
      [-0.056, 0.128],
      [0.056, 0.128],
      [-0.054, -0.120],
      [0.054, -0.120],
    ];
    addInstancedM3Screws(g, lowerTopFastenerCoords, 0.06725, screwSteel, slotDark, false);

    // Plate-hugging lower-deck proxy clears wheels (|x|>=0.0885), TT motors (y<=0.0535), front RGB/IR bar & AI camera
    addHitProxy(new THREE.BoxGeometry(0.156, 0.010, 0.282), [0, 0.0642, 0.003]);
    finish();
  }
  yield { name: "decks:lower", major: false };

  // =========================================================================
  // 2. UPPER LASER-CUT ACRYLIC DECK (`upper-deck`)
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("upper-deck");
    const acrylic = useMat(baseMats.acrylicBlack);
    // Crisper cool silver-slate flame-polished upper bevel catches overhead studio rim for clear 2-deck separation
    const edgeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#607694",
        emissive: "#24354f",
        emissiveIntensity: 0.20,
        metalness: 0.28,
        roughness: 0.06,
        envMapIntensity: 2.60,
      }),
    );
    const rimHighlightMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#b4c7e0",
        emissive: "#3b5272",
        emissiveIntensity: 0.22,
        metalness: 0.48,
        roughness: 0.09,
        envMapIntensity: 2.75,
      }),
    );
    const aluminum = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#f4f7fb",
        metalness: 0.96,
        roughness: 0.12,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.18, 0.18),
        envMapIntensity: 2.15,
      }),
    );
    const socketDark = useMat(baseMats.icChipBlack);
    xrayPlateMats.push(acrylic);
    xrayTrimMats.push(edgeMat, rimHighlightMat, socketDark);

    const upperPlateGeo = useSharedGeo("deck-plate-upper-v4", () =>
      createFreenoveDeckGeometry(true, 0.0046, mobile),
    );
    const plate = new THREE.Mesh(upperPlateGeo, [acrylic, edgeMat]);
    plate.position.y = 0.128;
    g.add(plate);
    xrayDeckMeshes.push(plate);

    // Single-draw-call dual-crest beveled acrylic perimeter edge-catch rails (top + bottom 45° chamfer crests)
    const upperRailsGeo = useSharedGeo("deck-beveled-edge-rails-upper-v4", () =>
      createDeckBeveledEdgeRailsGeometry(true, 0.00526, -0.00066, 0.00080, 0.00040, 0.00028, mobile),
    );
    const upperEdgeRails = new THREE.Mesh(upperRailsGeo, rimHighlightMat);
    upperEdgeRails.name = "UpperDeck_BeveledEdgeRails";
    upperEdgeRails.position.y = 0.128;
    upperEdgeRails.userData.noShadow = true;
    g.add(upperEdgeRails);
    xrayDeckMeshes.push(upperEdgeRails);
    yield { name: "decks:upper-plate", major: false, heavy: true };

    // Razor-thin laser-etched frosted silver aerospace silkscreen overlay on upper obsidian deck
    const upperEtchTex = createAcrylicDeckEtchTexture(true, maxAnisotropy);
    if (upperEtchTex) {
      localTextures.push(upperEtchTex);
      const upperEtchMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: "#e2e8f0",
          map: upperEtchTex,
          emissive: "#cbd5e1",
          emissiveIntensity: 0.16,
          transparent: true,
          opacity: 0.76,
          roughness: 0.48,
          metalness: 0.12,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      xrayEtchMats.push(upperEtchMat);
      const upperEtchMesh = new THREE.Mesh(
        useSharedGeo("deck-etch-plane-upper", () => new THREE.PlaneGeometry(0.146, 0.274)),
        upperEtchMat,
      );
      upperEtchMesh.name = "UpperDeck_LaserEtchedMarkings";
      upperEtchMesh.rotation.x = -Math.PI / 2;
      upperEtchMesh.position.set(0, 0.13375, 0.004);
      upperEtchMesh.renderOrder = 1;
      upperEtchMesh.userData.noShadow = true;
      g.add(upperEtchMesh);
    }
    yield { name: "decks:upper-etch", major: false, heavy: true };

    // Recessed dark-edge laser-cut mounting rails & cable pass-through collars batched into ONE InstancedMesh
    const upperSlots: Array<[number, number, number, number]> = [
      [0, 0.084, 0.028, 0.008],
      [-0.056, 0.054, 0.0052, 0.028],
      [-0.056, -0.046, 0.0052, 0.028],
      [0.056, 0.054, 0.0052, 0.028],
      [0.056, -0.046, 0.0052, 0.028],
      [-0.044, 0.106, 0.012, 0.0046],
      [0.044, 0.106, 0.012, 0.0046],
      [-0.034, -0.082, 0.012, 0.0048],
      [0.034, -0.082, 0.012, 0.0048],
    ];
    addInstancedDeckSlotTrims(
      g,
      0.1303,
      socketDark,
      upperSlots,
      "UpperDeck_SlotTrims_Instanced",
    );

    const grommet = new THREE.Mesh(
      useSharedGeo("upper-grommet-outer", () =>
        new THREE.TorusGeometry(0.014, 0.0018, seg(10, 6), seg(32, 18)),
      ),
      aluminum,
    );
    grommet.rotation.x = Math.PI / 2;
    grommet.position.set(0, 0.1332, -0.018);
    grommet.userData.noShadow = true;
    g.add(grommet);

    const grommetInner = new THREE.Mesh(
      useSharedGeo("upper-grommet-inner", () =>
        new THREE.TorusGeometry(0.0124, 0.0012, seg(8, 5), seg(32, 18)),
      ),
      socketDark,
    );
    grommetInner.rotation.x = Math.PI / 2;
    grommetInner.position.set(0, 0.133, -0.018);
    grommetInner.userData.noShadow = true;
    g.add(grommetInner);

    // Recessed M3 hex socket-head cap screws across upper deck mounting & rail-end points (2 merged InstancedMeshes)
    const upperDeckScrewCoords: [number, number][] = [
      [-0.062, 0.095],
      [0.062, 0.095],
      [-0.066, -0.005],
      [0.066, -0.005],
      [-0.058, -0.106],
      [0.058, -0.106],
      [-0.044, 0.122],
      [0.044, 0.122],
      [-0.052, -0.078],
      [0.052, -0.078],
      [-0.056, 0.032],
      [0.056, 0.032],
      [-0.056, -0.026],
      [0.056, -0.026],
    ];
    addInstancedM3Screws(g, upperDeckScrewCoords, 0.1332, aluminum, socketDark);

    // Zero-cost specular reflection sheen decal on glossy obsidian top deck beside the UNO Q -X LED matrix
    const deckSheenTex = useSharedTexture(createDeckSheenDecalTexture());
    if (deckSheenTex) {
      deckSheenMat = new THREE.MeshBasicMaterial({
        map: deckSheenTex,
        color: "#3b82f6",
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const deckSheenMesh = new THREE.Mesh(
        useSharedGeo("upper-deck-sheen-plane", () => new THREE.PlaneGeometry(0.048, 0.062)),
        deckSheenMat,
      );
      deckSheenMesh.name = "UpperDeck_UnoMatrixReflectionSheen";
      deckSheenMesh.rotation.x = -Math.PI / 2;
      deckSheenMesh.position.set(-0.064, 0.13395, -0.030);
      deckSheenMesh.renderOrder = 1;
      deckSheenMesh.userData.noShadow = true;
      g.add(deckSheenMesh);
    }

    // Plate-hugging upper-deck proxy clears ultrasonic-head below (y<=0.118) & UNO Q / E-Stop above (y>=0.1355)
    addHitProxy(new THREE.BoxGeometry(0.152, 0.010, 0.278), [0, 0.1305, 0.004]);
    finish();
  }
  yield { name: "decks", major: true };

  // =========================================================================
  // PHASE 3: BRASS HEX STANDOFFS, 4× TT MOTORS & 4× TRACTION WHEELS
  // =========================================================================
  // =========================================================================
  // 3. 6× KNURLED BRASS HEX STANDOFF PILLARS (`brass-standoffs`)
  // =========================================================================
  {
    const { contentOffset: g, addHitProxy, trackMat, finish } =
      beginComponent("brass-standoffs");
    // High-contrast machined C36000 hex brass catching crisp golden speculars against #000000
    const brass = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#d49c2e",
        metalness: 0.95,
        roughness: 0.20,
        normalMap: baseMats.knurledBrass.normalMap,
        normalScale: new THREE.Vector2(0.42, 0.42),
        envMapIntensity: 1.55,
      }),
    );
    // Oil-darkened recessed knurl groove troughs carving deep tactile striations
    const brassGrooveMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#5e400e",
        metalness: 0.80,
        roughness: 0.44,
        envMapIntensity: 0.72,
      }),
    );
    // Precision stainless M3 lock washers seated cleanly at top & bottom deck interfaces
    const lockWasherSteel = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#eef2f7",
        metalness: 0.96,
        roughness: 0.14,
        envMapIntensity: 2.05,
      }),
    );

    // Merge all static sub-geometries of one brass standoff into 3 cached shared BufferGeometries (one per material):
    // eliminates 30 InstancedMeshes & 36 draw calls while keeping each pillar's root Mesh at r >= 0.01 for radial horology splay.
    const mergedBrassPillarGeo = useSharedGeo("standoff-brass-merged-v2", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const rad = seg(20, 12);
      parts.push({ geo: new THREE.CylinderGeometry(0.0036, 0.0036, 0.0604, 6) });
      parts.push({ geo: new THREE.CylinderGeometry(0.00415, 0.00415, 0.0144, rad) });

      // 45° chamfered upper & lower knurl transition tapers + turned brass shoulder beads framing the knurled band
      const topCh = new THREE.CylinderGeometry(0.0036, 0.00415, 0.0020, rad);
      topCh.translate(0, 0.0082, 0);
      parts.push({ geo: topCh });

      const botCh = new THREE.CylinderGeometry(0.00415, 0.0036, 0.0020, rad);
      botCh.translate(0, -0.0082, 0);
      parts.push({ geo: botCh });

      if (!mobile) {
        for (const by of [0.0072, -0.0072]) {
          const bead = new THREE.TorusGeometry(0.00412, 0.00024, 6, 20);
          bead.rotateX(Math.PI / 2);
          bead.translate(0, by, 0);
          parts.push({ geo: bead });
        }
      }

      // Machined deck-seat flanges + 45° hex-to-flange chamfer collars catching crisp golden speculars at both ends
      for (const fy of [0.0282, -0.0282]) {
        const sgn = Math.sign(fy);
        const flange = new THREE.CylinderGeometry(0.0043, 0.0043, 0.0020, rad);
        flange.translate(0, fy, 0);
        parts.push({ geo: flange });

        const hexCollar = new THREE.CylinderGeometry(
          sgn > 0 ? 0.00415 : 0.0036,
          sgn > 0 ? 0.0036 : 0.00415,
          0.0014,
          6,
        );
        hexCollar.translate(0, sgn * 0.0265, 0);
        parts.push({ geo: hexCollar });

        if (!mobile) {
          const flangeBevel = new THREE.TorusGeometry(0.00422, 0.00022, 6, 20);
          flangeBevel.rotateX(Math.PI / 2);
          flangeBevel.translate(0, sgn * 0.0291, 0);
          parts.push({ geo: flangeBevel });
        }
      }

      // 16-flute (8-flute on mobile) precision diamond-crossed CNC knurl ridges around the central grip barrel
      const flutesPerPillar = seg(16, 8);
      for (let f = 0; f < flutesPerPillar; f++) {
        const a = (f * Math.PI * 2) / flutesPerPillar;
        const flute = new THREE.BoxGeometry(0.00038, 0.0128, 0.00038);
        flute.rotateY(-a + Math.PI / 4);
        flute.translate(Math.cos(a) * 0.00415, 0, Math.sin(a) * 0.00415);
        parts.push({ geo: flute });
      }
      return mergeStaticGeometries(parts);
    });
    yield { name: "drivetrain:standoffs-geo", major: false };

    const mergedGroovesGeo = useSharedGeo("standoff-grooves-merged-v2", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const rad = seg(20, 12);
      const tub = seg(7, 4);
      for (const gy of [-0.0044, 0, 0.0044]) {
        const g = new THREE.TorusGeometry(0.00412, 0.00034, tub, rad);
        g.rotateX(Math.PI / 2);
        g.translate(0, gy, 0);
        parts.push({ geo: g });
      }
      // Oil-darkened micro-relief undercuts flanking the knurl chamfers and flange necks
      if (!mobile) {
        for (const ry of [0.0094, -0.0094]) {
          const g = new THREE.TorusGeometry(0.00362, 0.00024, 6, 18);
          g.rotateX(Math.PI / 2);
          g.translate(0, ry, 0);
          parts.push({ geo: g });
        }
      }
      for (const cy of [0.0271, -0.0271]) {
        const g = new THREE.TorusGeometry(0.00415, 0.00032, tub, seg(18, 12));
        g.rotateX(Math.PI / 2);
        g.translate(0, cy, 0);
        parts.push({ geo: g });
      }
      return mergeStaticGeometries(parts);
    });

    const mergedWashersGeo = useSharedGeo("standoff-washers-merged-v2", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const rad = seg(18, 12);
      for (const wy of [0.02935, -0.02935]) {
        const sgn = Math.sign(wy);
        const g = new THREE.CylinderGeometry(0.0046, 0.0046, 0.00065, rad);
        g.translate(0, wy, 0);
        parts.push({ geo: g });

        if (!mobile) {
          // Crisp chamfered stainless lock-washer outer rim catchlight at top & bottom deck seats
          const rim = new THREE.TorusGeometry(0.00452, 0.00020, 6, 18);
          rim.rotateX(Math.PI / 2);
          rim.translate(0, wy + sgn * 0.00034, 0);
          parts.push({ geo: rim });
        }
      }
      return mergeStaticGeometries(parts);
    });

    const coords: [number, number][] = [
      [-0.062, 0.095],
      [0.062, 0.095],
      [-0.066, -0.005],
      [0.066, -0.005],
      [-0.058, -0.106],
      [0.058, -0.106],
    ];

    // Tightened standoff hit proxy (r=8.2 mm, h=54 mm -> y ∈ [0.070, 0.124]) clears lower-deck, upper-deck & battery-pack with zero overlap
    const pillarHitGeo = useSharedGeo("standoff-hit-cyl-v3", () =>
      new THREE.CylinderGeometry(0.0082, 0.0082, 0.054, 10),
    );

    // Parent sub-meshes & hit proxy at local (0,0,0) under each pillar mesh (at r >= 0.01)
    // so PyroBotExperience's radial horology splay translates each complete standoff rigidly
    for (const [x, z] of coords) {
      const pillar = new THREE.Mesh(mergedBrassPillarGeo, brass);
      pillar.position.set(x, 0.0973, z);

      const grooves = new THREE.Mesh(mergedGroovesGeo, brassGrooveMat);
      grooves.userData.noShadow = true;
      pillar.add(grooves);

      const washers = new THREE.Mesh(mergedWashersGeo, lockWasherSteel);
      washers.userData.noShadow = true;
      pillar.add(washers);

      addHitProxy(pillarHitGeo, [0, -0.0003, 0], [0, 0, 0], pillar);
      standoffInstanceSet.add(pillar);
      g.add(pillar);
    }
    finish();
  }
  yield { name: "drivetrain:standoffs", major: false };

  // =========================================================================
  // 4. 4× YELLOW TT GEARED DC MOTORS (`tt-motors`)
  // =========================================================================
  let ttMotorsRig!: ComponentRig;
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("tt-motors");
    const yellow = useMat(baseMats.freenoveYellow);
    const aluminum = useMat(baseMats.brushedAluminum);
    const bracketDark = useMat(baseMats.darkAnodized);
    const motorCanDark = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#232a35",
        metalness: 0.72,
        roughness: 0.42,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        envMapIntensity: 0.62,
      }),
    );
    const motorShroudMat = useMat(baseMats.batteryHolderBlack);
    const shaftWhite = useMat(baseMats.servoHornWhite);
    const brass = useMat(baseMats.knurledBrass);
    const wireRed = useMat(baseMats.wireRed);
    const wireBlack = useMat(baseMats.wireBlack);

    const gearboxGeo = useSharedGeo("tt-gearbox", () =>
      createRoundedBoxGeometry(0.0224, 0.0228, 0.056, 0.0024, 2, mobile),
    );
    const seamLipGeo = useSharedGeo("tt-seam-lip", () =>
      createRoundedBoxGeometry(0.0234, 0.0022, 0.0568, 0.0007, 1, mobile),
    );
    const motorCanGeo = useSharedGeo("tt-motor-can", () =>
      new THREE.CylinderGeometry(0.0098, 0.0098, 0.028, seg(28, 16)),
    );
    const motorShroudGeo = useSharedGeo("tt-motor-shroud", () =>
      new THREE.CylinderGeometry(0.01025, 0.01025, 0.022, seg(24, 16)),
    );
    const motorEndbellGeo = useSharedGeo("tt-motor-endbell", () =>
      new THREE.CylinderGeometry(0.0095, 0.0088, 0.0044, seg(24, 14)),
    );
    const axleBossGeo = useSharedGeo("tt-axle-boss", () =>
      new THREE.CylinderGeometry(0.0064, 0.0064, 0.0054, seg(24, 14)),
    );
    // Authentic extruded double-flat white nylon TT gearbox D-shaft tucked cleanly to ±0.106 track width
    const axleGeo = useSharedGeo("tt-dshaft-46", () =>
      createDoubleFlatDShaftGeometry(0.0036, 0.0022, 0.046, mobile),
    );
    // Vertical T-bracket reaches cleanly from TT gearbox up into the lower-deck laser-cut motor slots
    const bracketGeo = useSharedGeo("tt-bracket", () =>
      createRoundedBoxGeometry(0.0042, 0.041, 0.024, 0.001, 2, mobile),
    );
    const bracketTabGeo = useSharedGeo("tt-bracket-tab", () =>
      createRoundedBoxGeometry(0.0036, 0.0052, 0.0156, 0.0007, 1, mobile),
    );
    const lugGeo = useSharedGeo("tt-lug", () =>
      createRoundedBoxGeometry(0.0016, 0.0036, 0.0028, 0.0004, 1, mobile),
    );
    const boltGeo = useSharedGeo("tt-bolt", () =>
      new THREE.CylinderGeometry(0.0017, 0.0017, 0.004, seg(14, 8)),
    );
    const wireStubGeo = useSharedGeo("tt-wire-stub", () =>
      new THREE.CylinderGeometry(0.0014, 0.0014, 0.019, seg(10, 6)),
    );
    const motorHitGeo = useSharedGeo("tt-hit-box-v3", () =>
      new THREE.BoxGeometry(0.036, 0.034, 0.086),
    );
    yield { name: "drivetrain:motors-geos", major: false };

    const placements: Array<{
      x: number;
      z: number;
      side: -1 | 1;
      front: number;
    }> = [
      { x: -0.066, z: 0.072, side: -1, front: 1 },
      { x: 0.066, z: 0.072, side: 1, front: 1 },
      { x: -0.066, z: -0.074, side: -1, front: -1 },
      { x: 0.066, z: -0.074, side: 1, front: -1 },
    ];

    for (const p of placements) {
      const mGroup = new THREE.Group();
      mGroup.position.set(p.x, WHEEL_RADIUS, p.z);

      const body = new THREE.Mesh(gearboxGeo, yellow);
      body.position.set(0, 0, -p.front * 0.012);
      mGroup.add(body);

      const seam = new THREE.Mesh(seamLipGeo, yellow);
      seam.position.set(0, 0, -p.front * 0.012);
      seam.userData.noShadow = true;
      mGroup.add(seam);

      const can = new THREE.Mesh(motorCanGeo, motorCanDark);
      can.rotation.x = Math.PI / 2;
      can.position.set(0, 0, -p.front * 0.048);
      mGroup.add(can);

      const canShroud = new THREE.Mesh(motorShroudGeo, motorShroudMat);
      canShroud.rotation.x = Math.PI / 2;
      canShroud.position.set(0, 0, -p.front * 0.048);
      canShroud.userData.noShadow = true;
      mGroup.add(canShroud);

      const endbell = new THREE.Mesh(motorEndbellGeo, bracketDark);
      endbell.rotation.x = Math.PI / 2;
      endbell.position.set(0, 0, -p.front * 0.063);
      mGroup.add(endbell);

      const boss = new THREE.Mesh(axleBossGeo, yellow);
      boss.rotation.z = Math.PI / 2;
      boss.position.set(p.side * 0.0125, 0, 0);
      mGroup.add(boss);

      const axle = new THREE.Mesh(axleGeo, shaftWhite);
      axle.position.set(p.side * 0.021, 0, 0);
      mGroup.add(axle);

      const bracket = new THREE.Mesh(bracketGeo, bracketDark);
      bracket.position.set(-p.side * 0.013, 0.0145, 0);
      mGroup.add(bracket);

      const bracketTab = new THREE.Mesh(bracketTabGeo, bracketDark);
      bracketTab.position.set(-p.side * 0.016, 0.032, 0);
      mGroup.add(bracketTab);

      for (const bz of [-0.007, 0.009]) {
        const bolt = new THREE.Mesh(boltGeo, aluminum);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(-p.side * 0.0145, 0.002, bz);
        bolt.userData.noShadow = true;
        mGroup.add(bolt);
      }

      const lugR = new THREE.Mesh(lugGeo, brass);
      lugR.position.set(-p.side * 0.0055, 0.004, -p.front * 0.063);
      lugR.userData.noShadow = true;
      mGroup.add(lugR);

      const lugB = new THREE.Mesh(lugGeo, brass);
      lugB.position.set(-p.side * 0.001, 0.004, -p.front * 0.063);
      lugB.userData.noShadow = true;
      mGroup.add(lugB);

      const wr = new THREE.Mesh(wireStubGeo, wireRed);
      wr.position.set(-p.side * 0.0055, 0.013, -p.front * 0.058);
      mGroup.add(wr);

      const wb = new THREE.Mesh(wireStubGeo, wireBlack);
      wb.position.set(-p.side * 0.001, 0.013, -p.front * 0.058);
      mGroup.add(wb);

      addHitProxy(
        motorHitGeo,
        [-p.side * 0.002, 0.003, -p.front * 0.0235],
        [0, 0, 0],
        mGroup,
      );

      g.add(mGroup);
      motorGroups.push({ group: mGroup, baseX: p.x, side: p.side });
      motorGroupSet.add(mGroup);
    }
    ttMotorsRig = finish();
  }
  // Lock tt-motors anchor to motorGroups[0].group so hover pin & PWM waveguide follow outward axle slide
  if (motorGroups[0]) {
    ttMotorsRig.anchor.position.set(0, 0.0035, 0);
    motorGroups[0].group.add(ttMotorsRig.anchor);
  }

  // Register 4 exact child anchors directly on motorGroups[0..3] at actual rear brass motor lugs
  const motorAnchorSpecs = [
    { id: "tt-motor-fl", side: -1 as const, front: 1 as const },
    { id: "tt-motor-fr", side: 1 as const, front: 1 as const },
    { id: "tt-motor-rl", side: -1 as const, front: -1 as const },
    { id: "tt-motor-rr", side: 1 as const, front: -1 as const },
  ] as const;
  for (let i = 0; i < motorAnchorSpecs.length; i++) {
    const mg = motorGroups[i];
    const p = motorAnchorSpecs[i];
    if (mg) {
      const mAnchor = new THREE.Object3D();
      mAnchor.name = `Anchor_${p.id}`;
      mAnchor.position.set(-p.side * 0.003, 0.005, -p.front * 0.063);
      mg.group.add(mAnchor);
      extraAnchors.set(p.id, mAnchor);
    }
  }
  yield { name: "drivetrain:motors", major: false };

  // =========================================================================
  // 5. 4× HOLLOW ANNULAR RUBBER TRACTION WHEELS + OPEN-WINDOW 5-SPOKE FREENOVE RIMS (`rubber-wheels`)
  //    Exact Ø65 mm outer radius (WHEEL_RADIUS = 0.0325 m), 32 mm rounded off-road tire width,
  //    thicker beveled outer yellow rim flange (0.0026 m wall) & fuller sculpted 5-spoke star
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("rubber-wheels");
    const tireMat = useMat(baseMats.tireRubber);
    const sidewallHighlight = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#262b36",
        metalness: 0.02,
        roughness: 0.62,
        envMapIntensity: 0.72,
      }),
    );
    const rimYellow = useMat(baseMats.freenoveYellow);
    rimYellow.side = THREE.FrontSide;
    const rimInnerDishMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#1d170c",
        metalness: 0.06,
        roughness: 0.78,
        envMapIntensity: 0.22,
        side: THREE.FrontSide,
      }),
    );
    const hubDark = useMat(baseMats.darkAnodized);
    const boltSilver = useMat(baseMats.brushedAluminum);
    boltSilver.color.set("#edf2f8");
    boltSilver.metalness = 0.95;
    boltSilver.roughness = 0.16;
    boltSilver.envMapIntensity = 2.05;
    const dShaftWhite = useMat(baseMats.servoHornWhite);

    const lugDepth = 0.0028; // embeds into r=0.0306 carcass + protrudes to exact 0.0325 m

    // Wider 32 mm hollow annular rubber tire carcass with rounded off-road shoulders (outer r=0.0306, inner r=0.0226)
    const tireCarcassGeo = useSharedGeo("wheel-tire-carcass-v2", () => {
      const tireProfile: THREE.Vector2[] = [
        new THREE.Vector2(0.0226, 0.0144),
        new THREE.Vector2(0.0226, -0.0144),
        new THREE.Vector2(0.0233, -0.0153),
        new THREE.Vector2(0.0246, -0.0159),
        new THREE.Vector2(0.0264, -0.0160),
        new THREE.Vector2(0.0284, -0.0156),
        new THREE.Vector2(0.0297, -0.0146),
        new THREE.Vector2(0.0304, -0.0132),
        new THREE.Vector2(0.0306, -0.0116),
        new THREE.Vector2(0.0306, 0.0116),
        new THREE.Vector2(0.0304, 0.0132),
        new THREE.Vector2(0.0297, 0.0146),
        new THREE.Vector2(0.0284, 0.0156),
        new THREE.Vector2(0.0264, 0.0160),
        new THREE.Vector2(0.0246, 0.0159),
        new THREE.Vector2(0.0233, 0.0153),
        new THREE.Vector2(0.0226, 0.0144),
      ];
      const geo = new THREE.LatheGeometry(tireProfile, seg(32, 20));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    // Both matte-satin rubber sidewall molding bead rings merged into ONE shared geometry (-4 draw calls across 4 wheels)
    const sidewallRingsPairGeo = useSharedGeo("wheel-sidewall-rings-pair-v3", () => {
      const tub = seg(7, 5);
      const rad = seg(32, 20);
      const left = new THREE.TorusGeometry(0.0268, 0.00058, tub, rad);
      left.rotateY(Math.PI / 2);
      left.translate(-0.0159, 0, 0);
      const right = new THREE.TorusGeometry(0.0268, 0.00058, tub, rad);
      right.rotateY(Math.PI / 2);
      right.translate(0.0159, 0, 0);
      return mergeStaticGeometries([{ geo: left }, { geo: right }]);
    });

    // Single shared chamfered tread-lug geometry instanced 96x per wheel (384 total; plain indexed box on mobile cuts 36,864 tris!)
    const treadLugBaseGeo = useSharedGeo("wheel-tread-lug-v2", () =>
      createRoundedBoxGeometry(0.0124, lugDepth, 0.0052, 0.0011, 1, mobile),
    );

    // Solid beveled annular bright yellow deep-dish rim flange (0.0026 m radial wall: inner r=0.0200, outer r=0.0226)
    const rimBarrelGeo = useSharedGeo("wheel-rim-barrel-v2", () => {
      const rimFlangeProfile: THREE.Vector2[] = [
        new THREE.Vector2(0.0200, 0.0142),
        new THREE.Vector2(0.0200, -0.0142),
        new THREE.Vector2(0.0205, -0.0150),
        new THREE.Vector2(0.0221, -0.0150),
        new THREE.Vector2(0.0226, -0.0144),
        new THREE.Vector2(0.0226, 0.0144),
        new THREE.Vector2(0.0221, 0.0150),
        new THREE.Vector2(0.0205, 0.0150),
        new THREE.Vector2(0.0200, 0.0142),
      ];
      const geo = new THREE.LatheGeometry(rimFlangeProfile, seg(32, 20));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    // Recessed shaded inner dish backing annulus (r = 0.0074..0.0200) carving deep shadow pockets behind the 5 spokes
    const innerDishGeo = useSharedGeo("wheel-inner-dish-v2", () => {
      const innerDishProfile: THREE.Vector2[] = [
        new THREE.Vector2(0.0074, 0.0008),
        new THREE.Vector2(0.0074, -0.0008),
        new THREE.Vector2(0.0200, -0.0008),
        new THREE.Vector2(0.0200, 0.0008),
        new THREE.Vector2(0.0074, 0.0008),
      ];
      const geo = new THREE.LatheGeometry(innerDishProfile, seg(24, 16));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    // Yellow central hub sleeve (r = 0.0076) leaving wide TRUE OPEN AIR windows between all 5 spokes
    const hubSleeveGeo = useSharedGeo("wheel-hub-sleeve-v2", () => {
      const geo = new THREE.CylinderGeometry(0.0076, 0.0076, 0.0172, seg(24, 16));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    yield { name: "drivetrain:wheel-tire-geos", major: false };

    // Bright yellow deep-dish 5-spoke star with flared roots (0.0036 -> 0.0025) matching the Freenove 4WD rim profile
    const spokeGeo = useSharedGeo("wheel-spoke-v3", () => {
      const spokeShape = new THREE.Shape();
      spokeShape.moveTo(-0.0036, 0.0068);
      spokeShape.lineTo(0.0036, 0.0068);
      spokeShape.lineTo(0.00295, 0.0136);
      spokeShape.lineTo(0.0025, 0.0206);
      spokeShape.lineTo(-0.0025, 0.0206);
      spokeShape.lineTo(-0.00295, 0.0136);
      spokeShape.closePath();

      const spokeDepth = 0.0048;
      const geo = new THREE.ExtrudeGeometry(spokeShape, {
        depth: spokeDepth,
        bevelEnabled: true,
        bevelThickness: 0.00045,
        bevelSize: 0.00035,
        bevelSegments: 1,
      });
      geo.translate(0, 0, -spokeDepth * 0.5);
      geo.rotateY(Math.PI / 2);
      return geo;
    });

    // Stepped yellow hub boss + 5 recessed lug dimples + dark D-bore + white D-shaft + silver screw
    const hubCapGeo = useSharedGeo("wheel-hub-cap-v2", () => {
      const geo = new THREE.CylinderGeometry(0.0064, 0.0070, 0.0168, seg(22, 16));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    const lugDimpleGeo = useSharedGeo("wheel-lug-dimple", () => {
      const geo = new THREE.CylinderGeometry(0.00085, 0.00085, 0.0010, seg(8, 6));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    // Dark anodized D-bore collar + recessed outer nyloc center lock-insert & flange shadow ring (+X oriented; mirrored on -X wheels)
    const dBoreCollarGeo = useSharedGeo("wheel-dbore-collar-v3", () => {
      const dBore = createDoubleFlatDShaftGeometry(0.0040, 0.0025, 0.0176, mobile);
      dBore.translate(0.0024, 0, 0);
      const flangeShadow = new THREE.CylinderGeometry(0.0051, 0.0052, 0.00042, seg(22, 14));
      flangeShadow.rotateZ(Math.PI / 2);
      flangeShadow.translate(0.01068, 0, 0);
      const nylocRecess = new THREE.CylinderGeometry(0.00118, 0.00118, 0.00055, 6);
      nylocRecess.rotateZ(Math.PI / 2);
      nylocRecess.translate(0.01442, 0, 0);
      return mergeStaticGeometries([
        { geo: dBore },
        { geo: flangeShadow },
        { geo: nylocRecess },
      ]);
    });
    const dShaftTipGeo = useSharedGeo("wheel-dshaft-tip", () =>
      createDoubleFlatDShaftGeometry(0.0029, 0.0018, 0.0184, mobile),
    );
    yield { name: "drivetrain:wheel-hub-geos", major: false };
    // Machined A2 stainless flanged M4 hex axle retaining nut, chamfered hex crown, threaded stud,
    // 5× perimeter hub lug-bolt caps with chamfered micro-washers & inboard axle retention collar merged into ONE draw call per wheel
    const hubMetalHardwareGeo = useSharedGeo("wheel-hub-metal-hardware-v4", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const flangeSegs = seg(24, 14);

      // Stepped stainless retaining flange washer seated flush on outer yellow hub face
      const flangeWasher = new THREE.CylinderGeometry(0.0046, 0.0049, 0.00095, flangeSegs);
      flangeWasher.rotateZ(Math.PI / 2);
      flangeWasher.translate(0.01105, 0, 0);
      parts.push({ geo: flangeWasher });

      const flangeLip = new THREE.TorusGeometry(0.00455, 0.00032, seg(8, 5), flangeSegs);
      flangeLip.rotateY(Math.PI / 2);
      flangeLip.translate(0.01148, 0, 0);
      parts.push({ geo: flangeLip });

      // Precision 6-point machined hex axle locknut catching crisp directional speculars as wheels roll
      const hexNut = new THREE.CylinderGeometry(0.00335, 0.00350, 0.0025, 6);
      hexNut.rotateZ(Math.PI / 2);
      hexNut.translate(0.01245, 0, 0);
      parts.push({ geo: hexNut });

      // Chamfered 6-point hex nut crown bevel ring
      const hexCrown = new THREE.TorusGeometry(0.00285, 0.00036, seg(7, 4), 6);
      hexCrown.rotateY(Math.PI / 2);
      hexCrown.translate(0.01365, 0, 0);
      parts.push({ geo: hexCrown });

      // Threaded center axle stud tip proud inside the hex nut bore
      const studTip = new THREE.CylinderGeometry(0.00165, 0.00175, 0.0012, seg(16, 10));
      studTip.rotateZ(Math.PI / 2);
      studTip.translate(0.01395, 0, 0);
      parts.push({ geo: studTip });

      // 5× machined stainless M2 lug-bolt socket caps + chamfered washer rings seated cleanly inside the 5 recessed lug wells
      const lugSegs = seg(10, 6);
      for (let i = 0; i < 5; i++) {
        const a = ((i + 0.5) * Math.PI * 2) / 5;
        const ly = Math.cos(a) * 0.0050;
        const lz = Math.sin(a) * 0.0050;
        const lugCap = new THREE.CylinderGeometry(0.00068, 0.00072, 0.00095, lugSegs);
        lugCap.rotateZ(Math.PI / 2);
        lugCap.translate(0.01105, ly, lz);
        parts.push({ geo: lugCap });

        if (!mobile) {
          const lugBevel = new THREE.TorusGeometry(0.00068, 0.00014, 5, 10);
          lugBevel.rotateY(Math.PI / 2);
          lugBevel.translate(0.01148, ly, lz);
          parts.push({ geo: lugBevel });
        }
      }

      // Inboard stainless axle retaining collar on the inner -X hub face
      const innerCollar = new THREE.CylinderGeometry(0.0028, 0.0030, 0.0012, seg(16, 10));
      innerCollar.rotateZ(Math.PI / 2);
      innerCollar.translate(-0.0064, 0, 0);
      parts.push({ geo: innerCollar });

      return mergeStaticGeometries(parts);
    });
    // Silhouette-tight wheel hit cylinder (r = 34.3 mm, width = 34 mm) hugs Ø65 mm tread lugs & 32 mm sidewalls
    // so lower-edge hover/click picking stays rock-solid while clearing lower-deck (11 mm) and TT motors (7 mm)
    const wheelHitCylGeo = useSharedGeo("wheel-hit-cyl-v3", () => {
      const cyl = new THREE.CylinderGeometry(
        WHEEL_RADIUS + 0.0018,
        WHEEL_RADIUS + 0.0018,
        0.034,
        seg(24, 16),
      );
      cyl.rotateZ(Math.PI / 2);
      return cyl;
    });

    const wheelCoords: [number, number][] = [
      [0.106, 0.072],
      [-0.106, 0.072],
      [0.106, -0.074],
      [-0.106, -0.074],
    ];

    const lugMatrixBlob = getCachedWheelLugMatrices();
    const lugInstanceCount = lugMatrixBlob.length / 16;
    yield { name: "drivetrain:wheel-geos", major: false };

    for (let wi = 0; wi < wheelCoords.length; wi++) {
      const [wx, wz] = wheelCoords[wi];
      const side: -1 | 1 = wx < 0 ? -1 : 1;
      const pivot = new THREE.Group();
      pivot.position.set(wx, WHEEL_RADIUS, wz);

      const spin = new THREE.Group();

      spin.add(new THREE.Mesh(tireCarcassGeo, tireMat));

      const sidewallRings = new THREE.Mesh(sidewallRingsPairGeo, sidewallHighlight);
      sidewallRings.userData.noShadow = true;
      spin.add(sidewallRings);

      // Single-draw-call InstancedMesh for all 96 tread & shoulder-wrap lugs populated via one Float32Array memcpy
      const wheelLugs = new THREE.InstancedMesh(
        treadLugBaseGeo,
        tireMat,
        lugInstanceCount,
      );
      wheelLugs.name = "Wheel_TreadLugs_Instanced";
      (wheelLugs.instanceMatrix.array as Float32Array).set(lugMatrixBlob);
      spin.add(finalizeInstancedMesh(wheelLugs, true, [0, 0, 0, WHEEL_RADIUS + 0.004]));

      // Deep-dish bright yellow beveled rim barrel + shaded recessed inner dish + hub sleeve
      spin.add(new THREE.Mesh(rimBarrelGeo, rimYellow));

      const innerDishMesh = new THREE.Mesh(innerDishGeo, rimInnerDishMat);
      innerDishMesh.position.x = -side * 0.0075;
      innerDishMesh.userData.noShadow = true;
      spin.add(innerDishMesh);

      const hubSleeveMesh = new THREE.Mesh(hubSleeveGeo, rimYellow);
      hubSleeveMesh.position.x = side * 0.0018;
      spin.add(hubSleeveMesh);

      // 5 flared-root yellow star spokes + 10 recessed lug dimples batched into 2 InstancedMeshes per wheel
      const spokesInst = new THREE.InstancedMesh(spokeGeo, rimYellow, 5);
      spokesInst.name = "Wheel_Spokes_Instanced";
      const dimplesInst = new THREE.InstancedMesh(lugDimpleGeo, hubDark, 10);
      dimplesInst.name = "Wheel_LugDimples_Instanced";
      let dimpleIdx = 0;
      for (let i = 0; i < 5; i++) {
        writeInstTRS(spokesInst, i, side * 0.0020, 0, 0, (i * Math.PI * 2) / 5, 0, 0);

        const dimpleAngle = ((i + 0.5) * Math.PI * 2) / 5;
        const dy = Math.cos(dimpleAngle) * 0.0050;
        const dz = Math.sin(dimpleAngle) * 0.0050;
        writeInstTranslate(dimplesInst, dimpleIdx++, side * 0.0106, dy, dz);
        writeInstTranslate(dimplesInst, dimpleIdx++, -side * 0.0062, dy, dz);
      }
      spin.add(
        finalizeInstancedMesh(spokesInst, false, [side * 0.0020, 0, 0, 0.023]),
        finalizeInstancedMesh(dimplesInst, true, [side * 0.0022, 0, 0, 0.014]),
      );

      const hubCapMesh = new THREE.Mesh(hubCapGeo, rimYellow);
      hubCapMesh.position.x = side * 0.0022;
      spin.add(hubCapMesh);

      const dBoreMesh = new THREE.Mesh(dBoreCollarGeo, hubDark);
      if (side < 0) dBoreMesh.rotation.y = Math.PI;
      dBoreMesh.userData.noShadow = true;
      spin.add(dBoreMesh);

      const dShaftMesh = new THREE.Mesh(dShaftTipGeo, dShaftWhite);
      dShaftMesh.position.x = side * 0.0026;
      dShaftMesh.userData.noShadow = true;
      spin.add(dShaftMesh);

      const hubHardwareMesh = new THREE.Mesh(hubMetalHardwareGeo, boltSilver);
      hubHardwareMesh.name = "Wheel_MetallicHexHubHardware";
      if (side < 0) hubHardwareMesh.rotation.y = Math.PI;
      hubHardwareMesh.userData.noShadow = true;
      spin.add(hubHardwareMesh);

      pivot.add(spin);

      addHitProxy(wheelHitCylGeo, [0, 0, 0], [0, 0, 0], pivot);

      g.add(pivot);
      wheelSpins.push(spin);
      wheelPivots.push({ group: pivot, baseX: wx, side });
      wheelPivotSet.add(pivot);
      if (wi < wheelCoords.length - 1) {
        yield { name: `drivetrain:wheel-${wi}`, major: false };
      }
    }
    const rubberWheelsRig = finish();
    // Lock rubber-wheels anchor to wheelPivots[0].group so hover pin tracks outward horology axle slide
    if (wheelPivots[0]) {
      rubberWheelsRig.anchor.position.set(0, 0, 0);
      wheelPivots[0].group.add(rubberWheelsRig.anchor);
    }
  }
  yield { name: "drivetrain", major: true };

  // =========================================================================
  // PHASE 4: EXPANSION SHIELD, 18650 BATTERY, RGB/IR BAR & ARDUINO UNO Q
  // =========================================================================
  // =========================================================================
  // 6. FREENOVE 4WD EXPANSION SHIELD + WIRING HARNESS (`freenove-shield`)
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, trackLiveLed, finish } =
      beginComponent("freenove-shield");
    const pcb = useMat(baseMats.freenoveShieldPcb);
    const termGreen = useMat(baseMats.terminalGreen);
    const icBlack = useMat(baseMats.icChipBlack);
    const gold = useMat(baseMats.pcbGold);
    const aluminum = useMat(baseMats.brushedAluminum);
    const brass = useMat(baseMats.knurledBrass);
    const capBlue = useMat(baseMats.batteryCellBlue);
    const jstWhite = useMat(baseMats.qwiicWhite);

    // Seated cleanly on brass hex standoffs directly atop the lower deck in the mid board stack
    const sGroup = new THREE.Group();
    sGroup.position.set(0, 0.077, 0.025);

    const board = new THREE.Mesh(
      roundedBox(0.092, 0.0034, 0.074, 0.001, 2),
      pcb,
    );
    sGroup.add(board);

    const spacerGeo = useSharedGeo("shield-brass-spacer", () =>
      new THREE.CylinderGeometry(0.0031, 0.0031, 0.0094, 6),
    );
    const shieldCorners: ReadonlyArray<readonly [number, number]> = [
      [-0.04, -0.031],
      [0.04, -0.031],
      [-0.04, 0.031],
      [0.04, 0.031],
    ];
    const spacerInst = new THREE.InstancedMesh(spacerGeo, brass, 4);
    const cornerScrewInst = new THREE.InstancedMesh(sharedM2ScrewGeo, aluminum, 4);
    for (let i = 0; i < shieldCorners.length; i++) {
      const [sx, sz] = shieldCorners[i];
      writeInstTranslate(spacerInst, i, sx, -0.006, sz);
      writeInstTranslate(cornerScrewInst, i, sx, 0.0024, sz);
    }
    sGroup.add(
      finalizeInstancedMesh(spacerInst, false, [0, -0.006, 0, 0.056]),
      finalizeInstancedMesh(cornerScrewInst, true, [0, 0.0024, 0, 0.056]),
    );

    const termGeo = useSharedGeo("shield-term-block", () =>
      createRoundedBoxGeometry(0.0115, 0.0125, 0.0185, 0.0012, 2, mobile),
    );
    const screwGeo = useSharedGeo("shield-term-screw", () =>
      new THREE.CylinderGeometry(0.0023, 0.0023, 0.0022, seg(14, 8)),
    );
    const termCoords: ReadonlyArray<readonly [number, number]> = [
      [-0.04, 0.02],
      [-0.04, -0.018],
      [0.04, 0.02],
      [0.04, -0.018],
    ];
    const termScrewInst = new THREE.InstancedMesh(screwGeo, aluminum, 8);
    const termSlotInst = new THREE.InstancedMesh(unitBoxGeo, icBlack, 8);
    let tsIdx = 0;
    for (const [tx, tz] of termCoords) {
      const block = new THREE.Mesh(termGeo, termGreen);
      block.position.set(tx, 0.0076, tz);
      sGroup.add(block);

      for (const dz of [-0.0045, 0.0045]) {
        writeInstTranslate(termScrewInst, tsIdx, tx, 0.014, tz + dz);
        writeInstTranslateScale(termSlotInst, tsIdx, tx, 0.015, tz + dz, 0.0034, 0.0008, 0.0007);
        tsIdx++;
      }
    }
    sGroup.add(
      finalizeInstancedMesh(termScrewInst, true, [0, 0.014, 0, 0.052]),
      finalizeInstancedMesh(termSlotInst, true, [0, 0.015, 0, 0.052]),
    );

    const buzzer = new THREE.Mesh(
      useSharedGeo("shield-buzzer", () => new THREE.CylinderGeometry(0.0072, 0.0072, 0.0112, seg(24, 14))),
      icBlack,
    );
    buzzer.position.set(-0.016, 0.007, -0.016);
    sGroup.add(buzzer);

    const buzzerRing = new THREE.Mesh(
      useSharedGeo("shield-buzzer-ring", () => new THREE.TorusGeometry(0.0029, 0.0008, seg(8, 5), seg(22, 14))),
      aluminum,
    );
    buzzerRing.rotation.x = Math.PI / 2;
    buzzerRing.position.set(-0.016, 0.0127, -0.016);
    sGroup.add(buzzerRing);

    const driverGeo = sharedRoundedBox(0.0165, 0.0042, 0.0125, 0.0008, 1);
    const drv1 = new THREE.Mesh(driverGeo, icBlack);
    drv1.position.set(0.01, 0.0036, 0.008);
    sGroup.add(drv1);

    const drv2 = new THREE.Mesh(driverGeo, icBlack);
    drv2.position.set(0.01, 0.0036, -0.012);
    sGroup.add(drv2);

    // Pin-1 dots & single-draw-call InstancedMesh of 32 metallic gull-wing SOIC leads on both H-bridges
    const pin1DotGeo = useSharedGeo("shield-pin1-dot", () => new THREE.CylinderGeometry(0.0007, 0.0007, 0.0003, seg(10, 6)));
    for (const dz of [0.008, -0.012]) {
      const p1 = new THREE.Mesh(pin1DotGeo, aluminum);
      p1.position.set(0.0042, 0.0058, dz - 0.0038);
      p1.userData.noShadow = true;
      sGroup.add(p1);
    }
    const gullWingGeo = useSharedGeo("shield-gull-wing-v2", () =>
      createRoundedBoxGeometry(0.00072, 0.0012, 0.0022, 0.00018, 1, mobile),
    );
    const gullWingInst = new THREE.InstancedMesh(gullWingGeo, aluminum, 32);
    gullWingInst.name = "Shield_HBridge_GullWingLeads";
    let gwIdx = 0;
    for (const drvZ of [0.008, -0.012]) {
      for (const side of [-1, 1]) {
        for (let p = 0; p < 8; p++) {
          const px = 0.01 + (-0.0061 + (p / 7) * 0.0122);
          writeInstTRS(gullWingInst, gwIdx++, px, 0.00235, drvZ + side * 0.0070, side * 0.28, 0, 0);
        }
      }
    }
    sGroup.add(finalizeInstancedMesh(gullWingInst, true, [0.01, 0.0024, -0.002, 0.024]));

    // Shielded "220" ferrite buck inductor seated cleanly beside electrolytic cap & H-bridge power rail
    const indX = -0.0055;
    const indZ = 0.0165;
    const indBody = new THREE.Mesh(
      roundedBox(0.0092, 0.0046, 0.0092, 0.0011, 2),
      icBlack,
    );
    indBody.name = "Shield_BuckInductor_220";
    indBody.position.set(indX, 0.004, indZ);
    sGroup.add(indBody);

    const indPadGeo = useSharedGeo("shield-ind-pad", () =>
      new THREE.BoxGeometry(0.0014, 0.0014, 0.0054),
    );
    for (const sx of [-0.0048, 0.0048]) {
      const pad = new THREE.Mesh(indPadGeo, aluminum);
      pad.position.set(indX + sx, 0.0023, indZ);
      pad.userData.noShadow = true;
      sGroup.add(pad);
    }

    const ind220Tex = useSharedTexture(createInductor220Texture(maxAnisotropy));
    if (ind220Tex) {
      const indTopMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: ind220Tex,
          roughness: 0.46,
          metalness: 0.14,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const indTopPlate = new THREE.Mesh(
        useSharedGeo("shield-ind-top-plane", () => new THREE.PlaneGeometry(0.0082, 0.0082)),
        indTopMat,
      );
      indTopPlate.rotation.x = -Math.PI / 2;
      indTopPlate.position.set(indX, 0.00648, indZ);
      indTopPlate.userData.noShadow = true;
      sGroup.add(indTopPlate);
    }
    yield { name: "power-and-compute:shield-core", major: false };

    // Single-draw-call InstancedMesh of 36x 0603 SMD capacitors & resistors across the expansion shield (shared geometry)
    const smdRoughTex = useSharedTexture(createSmd0603RoughnessTexture());
    const smd0603Mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        metalness: 0.42,
        roughness: 1.0,
        roughnessMap: smdRoughTex,
        envMapIntensity: 1.05,
      }),
    );
    const smdSpecs: Array<[number, number, number, string]> = [
      // 10x rear decoupling rail capacitors & resistors along z = -0.0235
      [-0.026, -0.0235, 0, "#c89d64"],
      [-0.021, -0.0235, 0, "#2a3342"],
      [-0.015, -0.0235, 0, "#c89d64"],
      [-0.010, -0.0235, 0, "#3b5575"],
      [-0.004, -0.0235, 0, "#c89d64"],
      [0.002, -0.0235, 0, "#2a3342"],
      [0.008, -0.0235, 0, "#c89d64"],
      [0.014, -0.0235, 0, "#3b5575"],
      [0.020, -0.0235, 0, "#c89d64"],
      [0.026, -0.0235, 0, "#2a3342"],
      // 8x H-bridge gate/bootstrap SMDs flanking drv1 & drv2
      [0.0235, 0.012, Math.PI / 2, "#c89d64"],
      [0.0235, 0.007, Math.PI / 2, "#2a3342"],
      [0.0235, 0.002, Math.PI / 2, "#c89d64"],
      [0.0235, -0.004, Math.PI / 2, "#3b5575"],
      [0.0235, -0.009, Math.PI / 2, "#c89d64"],
      [0.0235, -0.014, Math.PI / 2, "#2a3342"],
      [0.0235, -0.019, Math.PI / 2, "#c89d64"],
      [0.0285, -0.002, Math.PI / 2, "#c89d64"],
      // 8x mid-bus decoupling & buck feedback network between buzzer, cap & H-bridges
      [-0.028, 0.002, 0, "#c89d64"],
      [-0.023, 0.002, 0, "#2a3342"],
      [-0.018, 0.002, 0, "#3b5575"],
      [-0.013, 0.002, 0, "#c89d64"],
      [-0.008, 0.002, 0, "#2a3342"],
      [-0.003, 0.002, 0, "#c89d64"],
      [-0.003, -0.005, Math.PI / 2, "#3b5575"],
      [-0.003, -0.012, Math.PI / 2, "#c89d64"],
      // 10x front servo PWM pull-down & LED/IR protection SMD bank along z = 0.0225 / 0.026
      [-0.028, 0.025, 0, "#2a3342"],
      [-0.023, 0.025, 0, "#c89d64"],
      [0.005, 0.0225, 0, "#2a3342"],
      [0.010, 0.0225, 0, "#3b5575"],
      [0.015, 0.0225, 0, "#2a3342"],
      [0.020, 0.0225, 0, "#3b5575"],
      [0.025, 0.0225, 0, "#c89d64"],
      [0.029, 0.0225, 0, "#2a3342"],
      [0.029, 0.016, Math.PI / 2, "#c89d64"],
      [0.029, 0.010, Math.PI / 2, "#3b5575"],
    ];
    const smdInstanced = new THREE.InstancedMesh(
      sharedSmd0603Geo,
      smd0603Mat,
      smdSpecs.length,
    );
    smdInstanced.name = "Shield_SMD0603_Array";
    for (let i = 0; i < smdSpecs.length; i++) {
      const [sx, sz, rotY, hex] = smdSpecs[i];
      if (rotY === 0) {
        writeInstTranslate(smdInstanced, i, sx, 0.00222, sz);
      } else {
        writeInstTRS(smdInstanced, i, sx, 0.00222, sz, 0, rotY, 0);
      }
      _scratchColor.set(hex);
      smdInstanced.setColorAt(i, _scratchColor);
    }
    if (smdInstanced.instanceColor) {
      smdInstanced.instanceColor.needsUpdate = true;
    }
    sGroup.add(finalizeInstancedMesh(smdInstanced, true, [0, 0.0022, 0, 0.044]));

    // Tiny glowing PWR emerald & TX sapphire SMD indicator LEDs sharing sharedSmdLedDieGeo
    const pwrLedMat = trackLiveLed(
      "shield-pwr",
      new THREE.MeshStandardMaterial({
        color: "#34d399",
        emissive: "#10b981",
        emissiveIntensity: 1.65,
        roughness: 0.2,
        metalness: 0.05,
      }),
    );
    const txLedMat = trackLiveLed(
      "shield-tx",
      new THREE.MeshStandardMaterial({
        color: "#60a5fa",
        emissive: "#2563eb",
        emissiveIntensity: 1.35,
        roughness: 0.2,
        metalness: 0.05,
      }),
    );
    const pwrLed = new THREE.Mesh(sharedSmdLedDieGeo, pwrLedMat);
    pwrLed.name = "Shield_PWR_EmeraldLed";
    pwrLed.position.set(-0.0065, 0.00235, -0.0285);
    pwrLed.userData.noShadow = true;
    sGroup.add(pwrLed);

    const txLed = new THREE.Mesh(sharedSmdLedDieGeo, txLedMat);
    txLed.name = "Shield_TX_SapphireLed";
    txLed.position.set(-0.0008, 0.00235, -0.0285);
    txLed.userData.noShadow = true;
    sGroup.add(txLed);

    // Compact 2-pin 7.4V IN JST-XH power header & NC KILL 2-pin header + exact 3D waveguide connector anchors
    const shieldPowerHeader = new THREE.Mesh(
      roundedBox(0.0094, 0.0062, 0.0062, 0.0006, 2),
      jstWhite,
    );
    shieldPowerHeader.name = "Shield_PowerTerm_7V4In";
    shieldPowerHeader.position.set(0.024, 0.0048, -0.031);
    sGroup.add(shieldPowerHeader);

    const shieldPowerAnchor = new THREE.Object3D();
    shieldPowerAnchor.name = "Anchor_shield-power-term";
    shieldPowerAnchor.position.set(0, 0.0012, -0.0032);
    shieldPowerHeader.add(shieldPowerAnchor);
    extraAnchors.set("shield-power-term", shieldPowerAnchor);

    const shieldEstopHeader = new THREE.Mesh(
      roundedBox(0.0082, 0.0058, 0.0058, 0.0006, 2),
      icBlack,
    );
    shieldEstopHeader.name = "Shield_EstopNC_Header";
    shieldEstopHeader.position.set(-0.032, 0.0046, -0.031);
    sGroup.add(shieldEstopHeader);

    const shieldEstopAnchor = new THREE.Object3D();
    shieldEstopAnchor.name = "Anchor_shield-estop-nc";
    shieldEstopAnchor.position.set(0, 0.0022, -0.0018);
    shieldEstopHeader.add(shieldEstopAnchor);
    extraAnchors.set("shield-estop-nc", shieldEstopAnchor);

    const cap = new THREE.Mesh(
      useSharedGeo("shield-cap", () => new THREE.CylinderGeometry(0.0052, 0.0052, 0.0135, seg(22, 14))),
      capBlue,
    );
    cap.position.set(-0.018, 0.0082, 0.018);
    sGroup.add(cap);

    const capTop = new THREE.Mesh(
      useSharedGeo("shield-cap-top", () => new THREE.CylinderGeometry(0.0046, 0.0046, 0.0008, seg(20, 14))),
      aluminum,
    );
    capTop.position.set(-0.018, 0.0151, 0.018);
    sGroup.add(capTop);

    // Power slide switch on board rear-left edge
    const pwrSwitchBody = new THREE.Mesh(
      sharedRoundedBox(0.011, 0.0056, 0.0058, 0.0008, 1),
      aluminum,
    );
    pwrSwitchBody.position.set(-0.022, 0.0044, -0.031);
    sGroup.add(pwrSwitchBody);

    const pwrSwitchToggle = new THREE.Mesh(
      sharedRoundedBox(0.0036, 0.0042, 0.0036, 0.0006, 1),
      icBlack,
    );
    pwrSwitchToggle.position.set(-0.020, 0.0086, -0.031);
    sGroup.add(pwrSwitchToggle);

    const headerBase = new THREE.Mesh(
      sharedRoundedBox(0.045, 0.0038, 0.0084, 0.0008, 1),
      icBlack,
    );
    headerBase.position.set(0.004, 0.0034, 0.03);
    sGroup.add(headerBase);

    const shieldPinInst = new THREE.InstancedMesh(unitBoxGeo, gold, 16);
    shieldPinInst.name = "Shield_HeaderPins_Instanced";
    let spIdx = 0;
    for (let i = 0; i < 8; i++) {
      for (const rz of [-0.0022, 0.0022]) {
        writeInstTranslateScale(
          shieldPinInst,
          spIdx++,
          -0.014 + i * 0.0052,
          0.0076,
          0.03 + rz,
          0.0014,
          0.0086,
          0.0014,
        );
      }
    }
    sGroup.add(finalizeInstancedMesh(shieldPinInst, true, [0.004, 0.0076, 0.03, 0.026]));

    // Exact 3D anchors for shield servo PWM header & front LED/IR data port
    const shieldServoAnchor = new THREE.Object3D();
    shieldServoAnchor.name = "Anchor_shield-servo-pwm";
    shieldServoAnchor.position.set(0.008, 0.0095, 0.03);
    sGroup.add(shieldServoAnchor);
    extraAnchors.set("shield-servo-pwm", shieldServoAnchor);

    const shieldLedIrAnchor = new THREE.Object3D();
    shieldLedIrAnchor.name = "Anchor_shield-led-ir-port";
    shieldLedIrAnchor.position.set(0, 0.0036, 0.0355);
    sGroup.add(shieldLedIrAnchor);
    extraAnchors.set("shield-led-ir-port", shieldLedIrAnchor);

    g.add(sGroup);

    // Mount stable wiring harness & exploded signal groups (populated lazily on demand via dynamic import)
    g.add(wiringHarnessGroup);
    root.add(explodedSignalGroup);
    if (options?.deferWiringHarness === false) {
      void ensureWiringHarnessAsync(options?.deferExplodedSignals === false);
    }

    addHitProxy(new THREE.BoxGeometry(0.100, 0.026, 0.080), [0, 0.0835, 0.025]);
    finish();
  }
  yield { name: "power-and-compute:shield", major: false };

  // =========================================================================
  // 7. DUAL 18650 LI-ION BATTERY TRAY (`battery-pack`)
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("battery-pack");
    const holder = useMat(baseMats.batteryHolderBlack);
    const cellBlue = useMat(baseMats.batteryCellBlue);
    const batteryWrapTex = createBatteryCellWrapTexture(maxAnisotropy, false);
    const batteryWrapTexRev = createBatteryCellWrapTexture(maxAnisotropy, true);
    let cellWrapMat = cellBlue;
    let cellWrapMatRev = cellBlue;
    if (batteryWrapTex) {
      localTextures.push(batteryWrapTex);
      const wrapped = baseMats.batteryCellBlue.clone();
      wrapped.color.set("#ffffff");
      wrapped.map = batteryWrapTex;
      wrapped.roughness = 0.26;
      wrapped.metalness = 0.28;
      wrapped.needsUpdate = true;
      cellWrapMat = trackMat(wrapped);
    }
    if (batteryWrapTexRev) {
      localTextures.push(batteryWrapTexRev);
      const wrappedRev = baseMats.batteryCellBlue.clone();
      wrappedRev.color.set("#ffffff");
      wrappedRev.map = batteryWrapTexRev;
      wrappedRev.roughness = 0.26;
      wrappedRev.metalness = 0.28;
      wrappedRev.needsUpdate = true;
      cellWrapMatRev = trackMat(wrappedRev);
    }
    const silver = useMat(baseMats.brushedAluminum);
    const whiteRing = useMat(baseMats.servoHornWhite);
    const jstWhite = useMat(baseMats.qwiicWhite);
    const socketDark = useMat(baseMats.icChipBlack);
    const wireRed = useMat(baseMats.wireRed);
    const wireBlack = useMat(baseMats.wireBlack);
    yield { name: "power-and-compute:battery-wraps", major: false, heavy: true };

    const bGroup = new THREE.Group();
    bGroup.position.set(0, 0.068, -0.072);

    const trayFloor = new THREE.Mesh(
      roundedBox(0.089, 0.0044, 0.049, 0.0014, 3),
      holder,
    );
    trayFloor.position.y = 0.0022;
    bGroup.add(trayFloor);

    const endWallGeo = roundedBox(0.0048, 0.023, 0.049, 0.0014, 3);
    const leftWall = new THREE.Mesh(endWallGeo, holder);
    leftWall.position.set(-0.0422, 0.0124, 0);
    bGroup.add(leftWall);

    const rightWall = new THREE.Mesh(endWallGeo, holder);
    rightWall.position.set(0.0422, 0.0124, 0);
    bGroup.add(rightWall);

    const sideLipGeo = roundedBox(0.085, 0.011, 0.0028, 0.0009, 2);
    for (const sz of [-0.0235, 0.0235]) {
      const lip = new THREE.Mesh(sideLipGeo, holder);
      lip.position.set(0, 0.0074, sz);
      bGroup.add(lip);
    }

    const centerRib = new THREE.Mesh(
      roundedBox(0.082, 0.0146, 0.0034, 0.001, 2),
      holder,
    );
    centerRib.position.set(0, 0.0092, 0);
    bGroup.add(centerRib);
    yield { name: "power-and-compute:battery-tray", major: false };

    const cellGeo = useSharedGeo("bat-cell-18650", () => {
      const geo = new THREE.CylinderGeometry(0.0102, 0.0102, 0.074, seg(28, 18));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    const wrapLipGeo = useSharedGeo("bat-wrap-lip", () => {
      const geo = new THREE.TorusGeometry(0.0094, 0.0009, seg(8, 5), seg(24, 14));
      geo.rotateY(Math.PI / 2);
      return geo;
    });

    const capGeo = useSharedGeo("bat-pos-cap", () => {
      const geo = new THREE.CylinderGeometry(0.0052, 0.0054, 0.0032, seg(22, 14));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    const insRingGeo = useSharedGeo("bat-ins-ring", () => {
      const geo = new THREE.CylinderGeometry(0.0095, 0.0095, 0.0018, seg(22, 14));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    const springGeo = useSharedGeo("bat-neg-spring", () => {
      const geo = new THREE.CylinderGeometry(0.0045, 0.0066, 0.0052, seg(16, 10));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    for (const [cz, polarity] of [
      [-0.0125, 1],
      [0.0125, -1],
    ]) {
      const cell = new THREE.Mesh(cellGeo, polarity === -1 ? cellWrapMatRev : cellWrapMat);
      cell.position.set(0, 0.0142, cz);
      bGroup.add(cell);

      for (const ex of [-0.0365, 0.0365]) {
        const lip = new THREE.Mesh(wrapLipGeo, cellBlue);
        lip.position.set(ex, 0.0142, cz);
        bGroup.add(lip);
      }

      const ins = new THREE.Mesh(insRingGeo, whiteRing);
      ins.position.set(polarity * 0.0372, 0.0142, cz);
      bGroup.add(ins);

      const posCap = new THREE.Mesh(capGeo, silver);
      posCap.position.set(polarity * 0.0386, 0.0142, cz);
      bGroup.add(posCap);

      const spr = new THREE.Mesh(springGeo, silver);
      spr.position.set(-polarity * 0.0386, 0.0142, cz);
      bGroup.add(spr);
    }

    const leadGeo = useSharedGeo("bat-lead-cyl", () => {
      const geo = new THREE.CylinderGeometry(0.0018, 0.0018, 0.032, seg(14, 8));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const redLead = new THREE.Mesh(leadGeo, wireRed);
    redLead.position.set(0.0212, 0.01, 0.036);
    bGroup.add(redLead);

    const blkLead = new THREE.Mesh(leadGeo, wireBlack);
    blkLead.position.set(0.0158, 0.01, 0.036);
    bGroup.add(blkLead);

    // Molded strain-relief power-exit grommet on front battery-tray lip
    const batteryPowerExit = new THREE.Mesh(
      roundedBox(0.0125, 0.0068, 0.0052, 0.0008, 2),
      holder,
    );
    batteryPowerExit.name = "Battery_PowerExit";
    batteryPowerExit.position.set(0.0185, 0.01, 0.0255);
    bGroup.add(batteryPowerExit);

    // White JST-XH 2-pin plug housing cleanly terminating redLead & blkLead
    const jstPlugGroup = new THREE.Group();
    jstPlugGroup.name = "Battery_JstXh2Pin_Plug";
    jstPlugGroup.position.set(0.0185, 0.01, 0.054);

    const jstHousing = new THREE.Mesh(
      roundedBox(0.0102, 0.0068, 0.0086, 0.0006, 2),
      jstWhite,
    );
    jstPlugGroup.add(jstHousing);

    const jstLockTab = new THREE.Mesh(
      roundedBox(0.0044, 0.0014, 0.0064, 0.0003, 2),
      jstWhite,
    );
    jstLockTab.position.set(0, 0.0038, -0.0004);
    jstLockTab.userData.noShadow = true;
    jstPlugGroup.add(jstLockTab);

    const jstKeyRibGeo = roundedBox(0.0011, 0.0044, 0.0076, 0.00025, 2);
    for (const rx of [-0.0046, 0.0046]) {
      const rib = new THREE.Mesh(jstKeyRibGeo, jstWhite);
      rib.position.set(rx, 0.0004, 0);
      rib.userData.noShadow = true;
      jstPlugGroup.add(rib);
    }

    const jstSocketGeo = useSharedGeo("bat-jst-socket", () =>
      new THREE.BoxGeometry(0.0022, 0.0024, 0.0014),
    );
    const jstCrimpGeo = useSharedGeo("bat-jst-crimp", () =>
      new THREE.BoxGeometry(0.0016, 0.0016, 0.0024),
    );
    for (const px of [-0.0024, 0.0024]) {
      const sock = new THREE.Mesh(jstSocketGeo, socketDark);
      sock.position.set(px, 0, 0.0041);
      sock.userData.noShadow = true;
      jstPlugGroup.add(sock);

      const crimp = new THREE.Mesh(jstCrimpGeo, silver);
      crimp.position.set(px, 0.0016, -0.0012);
      crimp.userData.noShadow = true;
      jstPlugGroup.add(crimp);
    }

    const batteryPowerExitAnchor = new THREE.Object3D();
    batteryPowerExitAnchor.name = "Anchor_battery-power-exit";
    batteryPowerExitAnchor.position.set(0, 0, 0.0044);
    jstPlugGroup.add(batteryPowerExitAnchor);
    extraAnchors.set("battery-power-exit", batteryPowerExitAnchor);

    bGroup.add(jstPlugGroup);

    g.add(bGroup);
    // Tightened tray & JST plug proxy clears lower-deck (y>=0.0705), freenove-shield (z<=-0.017), and rear brass-standoffs (|x|<=0.047)
    const trayHitGeo = new THREE.BoxGeometry(0.094, 0.026, 0.054);
    trayHitGeo.translate(0, 0.0835, -0.072);
    const jstPlugHitGeo = new THREE.BoxGeometry(0.022, 0.016, 0.028);
    jstPlugHitGeo.translate(0.0185, 0.080, -0.031);
    addHitProxy(mergeProxyGeometries([trayHitGeo, jstPlugHitGeo]));
    finish();
  }
  yield { name: "power-and-compute:battery", major: false };

  // =========================================================================
  // 8. FRONT 8-LED RGB BAR & UNDERSIDE 3-CHANNEL IR TRACKER (`led-and-ir`)
  //    8 addressable WS2812B LEDs housed inside a dark anodized channel behind
  //    a continuous smoked polycarbonate optical diffuser lens bar
  // =========================================================================
  registerComponent("led-and-ir", (g, useMat, addHitProxy, trackMat) => {
    const pcbDark = useMat(baseMats.icChipBlack);
    const housingAnodized = useMat(baseMats.darkAnodized);
    const clipSilver = useMat(baseMats.brushedAluminum);
    const brass = useMat(baseMats.knurledBrass);
    const irBlue = useMat(baseMats.irEmitterBlue);
    const irDark = useMat(baseMats.darkAnodized);
    const gold = useMat(baseMats.pcbGold);

    // Dark FR-4 PCB + sleek CNC anodized optical channel shroud recessed flush with front bumper (z = 0.158)
    const ledBar = new THREE.Mesh(
      roundedBox(0.119, 0.0124, 0.0048, 0.0012, 2),
      pcbDark,
    );
    ledBar.position.set(0, 0.064, 0.1532);
    g.add(ledBar);

    const shroudFrame = new THREE.Mesh(
      roundedBox(0.121, 0.0136, 0.0034, 0.0014, 3),
      housingAnodized,
    );
    shroudFrame.position.set(0, 0.064, 0.1552);
    g.add(shroudFrame);

    // Brushed aluminum end-cap retainers clamping the smoked polycarbonate diffuser bar
    const endClipGeo = roundedBox(0.0034, 0.0138, 0.0052, 0.0009, 2);
    for (const ex of [-0.0596, 0.0596]) {
      const clip = new THREE.Mesh(endClipGeo, clipSilver);
      clip.position.set(ex, 0.064, 0.1564);
      g.add(clip);
    }

    // Internal optical baffle dividers (batched into 1 InstancedMesh) + 8 recessed WS2812B LED diodes behind the diffuser
    const ledGeo = useSharedGeo("rgb-ws2812b-die", () =>
      createRoundedBoxGeometry(0.0074, 0.0058, 0.0022, 0.0008, 1, mobile),
    );
    const baffleInst = new THREE.InstancedMesh(unitBoxGeo, pcbDark, 7);
    baffleInst.name = "RgbBar_Baffles_Instanced";
    for (let i = 0; i < 8; i++) {
      const lx = -0.049 + i * 0.014;

      const ledMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color("#ff8a3d"),
          emissive: new THREE.Color("#f97316"),
          emissiveIntensity: 1.9,
          roughness: 0.2,
          metalness: 0.05,
        }),
      );
      rgbLedMats.push(ledMat);

      const ledMesh = new THREE.Mesh(ledGeo, ledMat);
      ledMesh.position.set(lx, 0.064, 0.1564);
      ledMesh.userData.noShadow = true;
      g.add(ledMesh);

      if (i < 7) {
        writeInstTranslateScale(baffleInst, i, lx + 0.007, 0.064, 0.1564, 0.0012, 0.0092, 0.0022);
      }
    }
    g.add(finalizeInstancedMesh(baffleInst, true, [0, 0.064, 0.1564, 0.052]));

    // Low-glare darkened smoked polycarbonate optical diffuser slot seated flush with front bumper edge
    const smokedDiffuserMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#0d121c",
        metalness: 0.08,
        roughness: 0.26,
        transparent: true,
        opacity: 0.60,
        depthWrite: false,
        envMapIntensity: 0.85,
      }),
    );
    const diffuserBar = new THREE.Mesh(
      roundedBox(0.1165, 0.0102, 0.0024, 0.0010, 3),
      smokedDiffuserMat,
    );
    diffuserBar.name = "RgbBar_SmokedPolycarbonateDiffuser";
    diffuserBar.position.set(0, 0.064, 0.1578);
    diffuserBar.renderOrder = 2;
    diffuserBar.userData.noShadow = true;
    g.add(diffuserBar);

    // Front 3-channel IR line-tracker board tucked 3 mm higher flush inside the lower deck belly (y = 0.051, z = 0.112)
    const irBoard = new THREE.Mesh(
      roundedBox(0.073, 0.0034, 0.025, 0.001, 2),
      pcbDark,
    );
    irBoard.position.set(0, 0.051, 0.112);
    g.add(irBoard);

    const ledIrDataAnchor = new THREE.Object3D();
    ledIrDataAnchor.name = "Anchor_ledir-data-port";
    ledIrDataAnchor.position.set(0, 0.0032, -0.011);
    irBoard.add(ledIrDataAnchor);
    extraAnchors.set("ledir-data-port", ledIrDataAnchor);

    const irStandoffGeo = useSharedGeo("ledir-standoff", () =>
      new THREE.CylinderGeometry(0.0024, 0.0024, 0.011, 6),
    );
    for (const sx of [-0.028, 0.028]) {
      const post = new THREE.Mesh(irStandoffGeo, brass);
      post.position.set(sx, 0.0565, 0.112);
      g.add(post);
    }

    const diodeGeo = useSharedGeo("ledir-diode-cyl", () =>
      new THREE.CylinderGeometry(0.0028, 0.0028, 0.0052, seg(24, 12)),
    );
    const diodeDomeGeo = useSharedGeo("ledir-diode-dome", () =>
      new THREE.SphereGeometry(0.0028, seg(24, 12), seg(14, 8)),
    );
    const potGeo = roundedBox(0.0062, 0.0040, 0.0062, 0.0008, 2);
    for (const ix of [-0.022, 0, 0.022]) {
      const emitter = new THREE.Mesh(diodeGeo, irBlue);
      emitter.position.set(ix - 0.004, 0.0472, 0.114);
      g.add(emitter);

      const emitterTip = new THREE.Mesh(diodeDomeGeo, irBlue);
      emitterTip.position.set(ix - 0.004, 0.0444, 0.114);
      g.add(emitterTip);

      const receiver = new THREE.Mesh(diodeGeo, irDark);
      receiver.position.set(ix + 0.004, 0.0472, 0.114);
      g.add(receiver);

      const receiverTip = new THREE.Mesh(diodeDomeGeo, irDark);
      receiverTip.position.set(ix + 0.004, 0.0444, 0.114);
      g.add(receiverTip);

      const pot = new THREE.Mesh(potGeo, gold);
      pot.position.set(ix, 0.0542, 0.108);
      g.add(pot);
    }

    // Separate front RGB diffuser bar & underside IR tracker proxies so both AABB & ray tests stay 100% disjoint from lower-deck & AI camera
    addHitProxy(new THREE.BoxGeometry(0.128, 0.014, 0.016), [0, 0.064, 0.155]);
    addHitProxy(new THREE.BoxGeometry(0.080, 0.018, 0.034), [0, 0.049, 0.112]);
  });
  yield { name: "power-and-compute:led-ir", major: false };

  // =========================================================================
  // 9. QUALCOMM-BASED ARDUINO UNO Q (`arduino-uno-q`)
  //    Center Top Deck (z = -0.028): fully exposed 1024×1024 matte-black/navy
  //    UNO Q PCB with gold ENIG pads & copper traces over a sleek recessed
  //    4.5 mm perimeter bezel underneath — Dragonwing QRB2210 lid, STM32U585,
  //    glowing 8×13 LED matrix, USB-C, Qwiic connector & UNO headers on board
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, trackLiveLed, finish } =
      beginComponent("arduino-uno-q");
    const unoPcb = useMat(baseMats.arduinoUnoQPcb);
    // Elevate copper trace normal relief & ENIG gold specular catchlight on UNO Q PCB
    if (unoPcb.normalScale) {
      unoPcb.normalScale.set(0.62, 0.62);
    }
    unoPcb.envMapIntensity = 1.32;
    const socBlack = useMat(baseMats.icChipBlack);
    const shroudDark = useMat(baseMats.darkAnodized);
    const aluminum = useMat(baseMats.brushedAluminum);
    const gold = useMat(baseMats.pcbGold);
    const qwiicWhite = useMat(baseMats.qwiicWhite);
    const buttonWhite = useMat(baseMats.servoHornWhite);

    const uGroup = new THREE.Group();
    uGroup.position.set(0, 0.148, -0.036);

    // Authentic fully exposed matte-black / deep-navy UNO Q PCB
    const pcb = new THREE.Mesh(
      roundedBox(0.086, 0.0032, 0.072, 0.0012, 3),
      unoPcb,
    );
    uGroup.add(pcb);

    // Crisp ENIG gold perimeter ground-guard micro-rails catching grazing light along PCB edges
    const enigEdgeLongGeo = useSharedGeo("unoq-enig-edge-long", () =>
      new THREE.BoxGeometry(0.0824, 0.00028, 0.00055),
    );
    const enigEdgeShortGeo = useSharedGeo("unoq-enig-edge-short", () =>
      new THREE.BoxGeometry(0.00055, 0.00028, 0.0684),
    );
    for (const ez of [-0.0348, 0.0348]) {
      const rail = new THREE.Mesh(enigEdgeLongGeo, gold);
      rail.position.set(0, 0.00168, ez);
      rail.userData.noShadow = true;
      uGroup.add(rail);
    }
    for (const ex of [-0.0418, 0.0418]) {
      const rail = new THREE.Mesh(enigEdgeShortGeo, gold);
      rail.position.set(ex, 0.00168, 0);
      rail.userData.noShadow = true;
      uGroup.add(rail);
    }

    // Sleek recessed anodized perimeter bezel underneath elevated PCB (0.35 mm reveal off upper deck -> zero X-Ray coplanar z-fighting)
    const bezelY = -0.00785;
    const bezelRailH = 0.0124;
    const bezelLongGeo = roundedBox(0.082, bezelRailH, 0.0038, 0.0008, 2);
    const bezelShortGeo = roundedBox(0.0038, bezelRailH, 0.0604, 0.0008, 2);
    for (const sz of [-0.0321, 0.0321]) {
      const rail = new THREE.Mesh(bezelLongGeo, shroudDark);
      rail.position.set(0, bezelY, sz);
      uGroup.add(rail);
    }
    for (const sx of [-0.0391, 0.0391]) {
      const rail = new THREE.Mesh(bezelShortGeo, shroudDark);
      rail.position.set(sx, bezelY, 0);
      uGroup.add(rail);
    }

    // Subtle chamfered brushed-aluminum lower trim accents on the recessed bezel flanks
    const trimLongGeo = roundedBox(0.076, 0.0011, 0.0012, 0.0003, 2);
    for (const sz of [-0.0342, 0.0342]) {
      const trim = new THREE.Mesh(trimLongGeo, aluminum);
      trim.position.set(0, -0.0128, sz);
      trim.userData.noShadow = true;
      uGroup.add(trim);
    }

    // 4 low-profile standoffs & M2 stainless screws batched into 2 InstancedMeshes aligned to PCB corner mounting pads
    const riserGeo = useSharedGeo("unoq-corner-riser", () =>
      new THREE.CylinderGeometry(0.0026, 0.0026, 0.0126, seg(16, 10)),
    );
    const unoCornerCoords: ReadonlyArray<readonly [number, number]> = [
      [-0.0373, -0.0312],
      [0.0373, -0.0312],
      [-0.0373, 0.0312],
      [0.0373, 0.0312],
    ];
    const unoRiserInst = new THREE.InstancedMesh(riserGeo, socBlack, 4);
    const unoM2Inst = new THREE.InstancedMesh(sharedM2ScrewGeo, aluminum, 4);
    for (let i = 0; i < 4; i++) {
      const [rx, rz] = unoCornerCoords[i];
      writeInstTranslate(unoRiserInst, i, rx, -0.00795, rz);
      writeInstTranslate(unoM2Inst, i, rx, 0.00225, rz);
    }
    uGroup.add(
      finalizeInstancedMesh(unoRiserInst, false, [0, -0.008, 0, 0.052]),
      finalizeInstancedMesh(unoM2Inst, true, [0, 0.0023, 0, 0.052]),
    );

    // Qualcomm Dragonwing QRB2210 SoC: exposed 512×512 laser-etched titanium IHS framed cleanly by flanking CNC heatsink fins (zero z-fighting)
    const qrbX = 0.014;
    const qrbZ = -0.002;
    const qrbSubstrate = new THREE.Mesh(
      roundedBox(0.0198, 0.0014, 0.0170, 0.0004, 2),
      socBlack,
    );
    qrbSubstrate.position.set(qrbX, 0.0023, qrbZ);
    uGroup.add(qrbSubstrate);

    const qrbShieldFrame = new THREE.Mesh(
      roundedBox(0.0186, 0.0014, 0.0158, 0.0004, 2),
      aluminum,
    );
    qrbShieldFrame.position.set(qrbX, 0.0034, qrbZ);
    uGroup.add(qrbShieldFrame);

    const heatsinkMat = useMat(baseMats.heatsinkDark);
    const heatsinkBase = new THREE.Mesh(
      roundedBox(0.0174, 0.0016, 0.0148, 0.00035, 2),
      heatsinkMat,
    );
    heatsinkBase.name = "UnoQ_QRB2210_HeatsinkBase";
    heatsinkBase.position.set(qrbX, 0.0049, qrbZ);
    uGroup.add(heatsinkBase);

    // Recessed center brushed-titanium IHS pedestal lifting the etched QRB2210 badge cleanly above the base with zero coplanar overlap
    const qrbBadgePedestal = new THREE.Mesh(
      roundedBox(0.0152, 0.0007, 0.0086, 0.0002, 2),
      aluminum,
    );
    qrbBadgePedestal.position.set(qrbX, 0.00605, qrbZ);
    qrbBadgePedestal.userData.noShadow = true;
    uGroup.add(qrbBadgePedestal);

    const lidTex = useSharedTexture(createDragonwingLidTexture(maxAnisotropy, mobile));
    const qrbLidMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#d4dde8",
        map: lidTex,
        metalness: 0.64,
        roughness: 0.28,
        envMapIntensity: 1.15,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const qrbLidPlate = new THREE.Mesh(
      useSharedGeo("unoq-qrb-lid-plane", () => new THREE.PlaneGeometry(0.0146, 0.0080)),
      qrbLidMat,
    );
    qrbLidPlate.name = "UnoQ_QRB2210_LaserEtchedLid";
    qrbLidPlate.rotation.x = -Math.PI / 2;
    qrbLidPlate.position.set(qrbX, 0.00656, qrbZ);
    qrbLidPlate.userData.noShadow = true;
    uGroup.add(qrbLidPlate);

    // 4 flanking CNC heatsink fins (2 front + 2 rear) with inset diamond-cut aluminum top caps (zero side-face z-fighting)
    const heatsinkFinGeo = roundedBox(0.0170, 0.0046, 0.0010, 0.0002, 2);
    const heatsinkTopBevelGeo = roundedBox(0.0164, 0.00046, 0.00078, 0.00014, 2);
    for (const fzOff of [-0.0063, -0.0048, 0.0048, 0.0063]) {
      const fin = new THREE.Mesh(heatsinkFinGeo, heatsinkMat);
      fin.position.set(qrbX, 0.0080, qrbZ + fzOff);
      fin.userData.noShadow = true;
      uGroup.add(fin);

      const topBevel = new THREE.Mesh(heatsinkTopBevelGeo, aluminum);
      topBevel.position.set(qrbX, 0.01053, qrbZ + fzOff);
      topBevel.userData.noShadow = true;
      uGroup.add(topBevel);
    }
    yield { name: "power-and-compute:unoq-pcb", major: false, heavy: true };

    // Stamped metallic Wi-Fi / BLE RF shield can + ceramic chip antenna on rear-left PCB bay (clear of -X LED matrix)
    const rfCanX = -0.016;
    const rfCanZ = -0.0185;
    const rfShieldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#bcc5d1",
        metalness: 0.86,
        roughness: 0.30,
        envMapIntensity: 1.05,
      }),
    );
    const rfCanBody = new THREE.Mesh(
      roundedBox(0.0155, 0.0026, 0.0115, 0.0005, 2),
      rfShieldMat,
    );
    rfCanBody.name = "UnoQ_WifiBle_RfShieldCan";
    rfCanBody.position.set(rfCanX, 0.0029, rfCanZ);
    uGroup.add(rfCanBody);

    const wifiCanAnchor = new THREE.Object3D();
    wifiCanAnchor.name = "Anchor_unoq-wifi-can";
    wifiCanAnchor.position.set(0, 0.0016, 0);
    rfCanBody.add(wifiCanAnchor);
    extraAnchors.set("unoq-wifi-can", wifiCanAnchor);

    const rfCanLidInset = new THREE.Mesh(
      roundedBox(0.0128, 0.0004, 0.0088, 0.0002, 2),
      aluminum,
    );
    rfCanLidInset.position.set(rfCanX, 0.00425, rfCanZ);
    rfCanLidInset.userData.noShadow = true;
    uGroup.add(rfCanLidInset);

    // Collect small gold micro-contacts/pins/tabs across UNO Q into ONE InstancedMesh (4 RF tabs + 1 antenna feed + 8 CSI + 4 Qwiic + 26 header holes + 6 ICSP = 49)
    const unoGoldMicroBoxes: Array<readonly [number, number, number, number, number, number]> = [];
    for (const fx of [-0.0045, 0.0045]) {
      for (const fz of [-0.0059, 0.0059]) {
        unoGoldMicroBoxes.push([rfCanX + fx, 0.0019, rfCanZ + fz, 0.0024, 0.0007, 0.0008]);
      }
    }

    const chipAntenna = new THREE.Mesh(
      roundedBox(0.0032, 0.0014, 0.0072, 0.0003, 1),
      qwiicWhite,
    );
    chipAntenna.position.set(-0.0266, 0.0023, rfCanZ);
    chipAntenna.userData.noShadow = true;
    uGroup.add(chipAntenna);

    unoGoldMicroBoxes.push([-0.0266, 0.0030, rfCanZ - 0.0028, 0.0034, 0.0004, 0.0016]);

    // Permanent 3D MIPI-CSI ZIF camera receptacle + white hinged lock latch on front PCB bay
    const csiZ = 0.0235;
    const csiHousing = new THREE.Mesh(
      roundedBox(0.0156, 0.0032, 0.0048, 0.0004, 2),
      socBlack,
    );
    csiHousing.name = "UnoQ_MipiCsi_ZifReceptacle";
    csiHousing.position.set(0, 0.0032, csiZ);
    uGroup.add(csiHousing);

    const csiZifAnchor = new THREE.Object3D();
    csiZifAnchor.name = "Anchor_unoq-csi-zif";
    csiZifAnchor.position.set(0, 0.0002, 0.0024);
    csiHousing.add(csiZifAnchor);
    extraAnchors.set("unoq-csi-zif", csiZifAnchor);

    const csiLockLatch = new THREE.Mesh(
      roundedBox(0.0148, 0.0013, 0.0022, 0.0003, 1),
      qwiicWhite,
    );
    csiLockLatch.name = "UnoQ_MipiCsi_ZifLockLatch";
    csiLockLatch.position.set(0, 0.0051, csiZ - 0.0008);
    csiLockLatch.userData.noShadow = true;
    uGroup.add(csiLockLatch);

    const csiEarGeo = roundedBox(0.0014, 0.0022, 0.0034, 0.0003, 1);
    for (const ex of [-0.0078, 0.0078]) {
      const ear = new THREE.Mesh(csiEarGeo, qwiicWhite);
      ear.position.set(ex, 0.0043, csiZ - 0.0002);
      ear.userData.noShadow = true;
      uGroup.add(ear);
    }

    for (let ci = 0; ci < 8; ci++) {
      unoGoldMicroBoxes.push([-0.00525 + ci * 0.0015, 0.0020, csiZ + 0.0024, 0.0006, 0.0005, 0.0014]);
    }

    // Companion STM32U585 QFP microcontroller + gull-wing lead frames seated cleanly on front-right PCB bay
    const stmX = 0.0155;
    const stmZ = 0.015;
    const stmBody = new THREE.Mesh(
      roundedBox(0.0108, 0.0014, 0.0094, 0.0003, 2),
      socBlack,
    );
    stmBody.position.set(stmX, 0.0023, stmZ);
    uGroup.add(stmBody);

    const stmPin1 = new THREE.Mesh(
      useSharedGeo("unoq-stm-pin1", () => new THREE.CylinderGeometry(0.00065, 0.00065, 0.0003, seg(14, 8))),
      aluminum,
    );
    stmPin1.position.set(stmX - 0.0034, 0.0031, stmZ - 0.0028);
    stmPin1.userData.noShadow = true;
    uGroup.add(stmPin1);

    // Laser-marked STM32U585 RT-MCU epoxy top decal
    const stmLidTex = useSharedTexture(createStm32LidTexture(maxAnisotropy));
    if (stmLidTex) {
      const stmLidMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: stmLidTex,
          roughness: 0.44,
          metalness: 0.12,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const stmLidPlate = new THREE.Mesh(
        useSharedGeo("unoq-stm-lid-plane", () => new THREE.PlaneGeometry(0.0096, 0.0082)),
        stmLidMat,
      );
      stmLidPlate.name = "UnoQ_STM32U585_LaserEtchedLid";
      stmLidPlate.rotation.x = -Math.PI / 2;
      stmLidPlate.position.set(stmX, 0.00312, stmZ);
      stmLidPlate.userData.noShadow = true;
      uGroup.add(stmLidPlate);
    }

    // Brushed metallic 24 MHz quartz crystal oscillator can beside QRB2210 & STM32U585
    const xtalCan = new THREE.Mesh(
      roundedBox(0.0044, 0.0012, 0.0030, 0.0003, 2),
      aluminum,
    );
    xtalCan.name = "UnoQ_QuartzCrystal_24MHz";
    xtalCan.position.set(0.0018, 0.0022, 0.0112);
    xtalCan.userData.noShadow = true;
    uGroup.add(xtalCan);

    // Single-draw-call InstancedMesh of 24x 0603 SMD decoupling capacitors & resistors sharing sharedSmd0603Geo
    const unoSmdRoughTex = useSharedTexture(createSmd0603RoughnessTexture());
    const unoSmdMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        metalness: 0.44,
        roughness: 1.0,
        roughnessMap: unoSmdRoughTex,
        envMapIntensity: 1.12,
      }),
    );
    const unoSmdSpecs: Array<[number, number, number, string]> = [
      // QRB2210 north & east decoupling bank
      [0.006, -0.0145, 0, "#c89d64"],
      [0.010, -0.0145, 0, "#2b3545"],
      [0.014, -0.0145, 0, "#c89d64"],
      [0.018, -0.0145, 0, "#c89d64"],
      [0.022, -0.0145, 0, "#3b5575"],
      [0.0265, -0.0085, Math.PI / 2, "#c89d64"],
      [0.0265, -0.0045, Math.PI / 2, "#2b3545"],
      [0.0265, -0.0005, Math.PI / 2, "#c89d64"],
      [0.0265, 0.0035, Math.PI / 2, "#3b5575"],
      [0.0265, 0.0075, Math.PI / 2, "#c89d64"],
      // STM32U585 & CSI pull-up/bypass passives
      [0.0045, 0.0175, 0, "#c89d64"],
      [0.0045, 0.0205, 0, "#2b3545"],
      [0.0082, 0.0228, 0, "#c89d64"],
      [0.0122, 0.0228, 0, "#3b5575"],
      [0.0162, 0.0228, 0, "#c89d64"],
      [0.0202, 0.0228, 0, "#2b3545"],
      // Power / USB-C ESD & RF matching passives
      [-0.0295, -0.0078, 0, "#c89d64"],
      [-0.0255, -0.0078, 0, "#2b3545"],
      [-0.0035, -0.0178, Math.PI / 2, "#c89d64"],
      [-0.0035, -0.0218, Math.PI / 2, "#3b5575"],
      [-0.0105, 0.0185, 0, "#c89d64"],
      [-0.0145, 0.0185, 0, "#2b3545"],
      [-0.0185, 0.0185, 0, "#c89d64"],
      [-0.0225, 0.0185, 0, "#3b5575"],
    ];
    const unoSmdInst = new THREE.InstancedMesh(
      sharedSmd0603Geo,
      unoSmdMat,
      unoSmdSpecs.length,
    );
    unoSmdInst.name = "UnoQ_SMD0603_Array";
    for (let i = 0; i < unoSmdSpecs.length; i++) {
      const [sx, sz, rotY, hex] = unoSmdSpecs[i];
      if (rotY === 0) {
        writeInstTranslateScale(unoSmdInst, i, sx, 0.00208, sz, 0.92, 0.95, 0.92);
      } else {
        writeInstTRS(unoSmdInst, i, sx, 0.00208, sz, 0, rotY, 0, 0.92, 0.95, 0.92);
      }
      _scratchColor.set(hex);
      unoSmdInst.setColorAt(i, _scratchColor);
    }
    if (unoSmdInst.instanceColor) {
      unoSmdInst.instanceColor.needsUpdate = true;
    }
    uGroup.add(finalizeInstancedMesh(unoSmdInst, true, [0, 0.0021, 0, 0.042]));

    // All 32 STM32U585 QFP gull-wing leads + 4 USB-C shell legs + 2 Qwiic tabs batched into ONE aluminum InstancedMesh (38 instances)
    const unoAlumMicroBoxes: Array<readonly [number, number, number, number, number, number]> = [];
    for (let p = 0; p < 8; p++) {
      const offsetX = -0.0038 + p * 0.00108;
      const offsetZ = -0.0032 + p * 0.00091;
      for (const side of [-1, 1]) {
        unoAlumMicroBoxes.push([stmX + offsetX, 0.0019, stmZ + side * 0.0052, 0.00045, 0.0005, 0.0012]);
        unoAlumMicroBoxes.push([stmX + side * 0.0059, 0.0019, stmZ + offsetZ, 0.0012, 0.0005, 0.00045]);
      }
    }
    yield { name: "power-and-compute:unoq-soc", major: false, heavy: true };

    // Iconic -X camera-facing live multi-mode 8×13 UNO Q LED matrix + proud 3D per-dot instanced array
    unoLedMatrixMat = useMat(baseMats.unoLedMatrixMat);
    unoLedMatrixMat.polygonOffset = true;
    unoLedMatrixMat.polygonOffsetFactor = -2;
    unoLedMatrixMat.polygonOffsetUnits = -2;
    const matX = -0.020;
    const matZ = 0.004;

    const topMatrixBezel = new THREE.Mesh(
      roundedBox(0.0324, 0.0060, 0.0168, 0.0006, 2),
      socBlack,
    );
    topMatrixBezel.position.set(matX, 0.0046, matZ);
    uGroup.add(topMatrixBezel);

    // Crisp gunmetal perimeter trim collar framing the LED matrix cleanly against dark studio lighting
    const topMatrixRim = new THREE.Mesh(
      roundedBox(0.0332, 0.0014, 0.0176, 0.0004, 2),
      shroudDark,
    );
    topMatrixRim.position.set(matX, 0.0072, matZ);
    topMatrixRim.userData.noShadow = true;
    uGroup.add(topMatrixRim);

    // Recessed dark silicon LED matrix pedestal supporting the proud dot array cleanly above the bezel
    const matrixSubstrate = new THREE.Mesh(
      roundedBox(0.0306, 0.0028, 0.0150, 0.0004, 2),
      socBlack,
    );
    matrixSubstrate.position.set(matX, 0.0086, matZ);
    uGroup.add(matrixSubstrate);

    // Live canvas-driven 8×13 LED matrix under-panel (0.24 mm clear of substrate + polygonOffset -> zero z-fighting at any distance)
    const matrixPanelTop = new THREE.Mesh(
      useSharedGeo("unoq-top-matrix-plane", () => new THREE.PlaneGeometry(0.0298, 0.0142)),
      unoLedMatrixMat,
    );
    matrixPanelTop.name = "UnoQ_LedMatrix_Panel";
    matrixPanelTop.userData.noShadow = true;
    matrixPanelTop.rotation.x = -Math.PI / 2;
    matrixPanelTop.position.set(matX, 0.01024, matZ);
    uGroup.add(matrixPanelTop);

    // Proud 3D 8×13 LED dot lens studs (1 draw call via InstancedMesh; toneMapped:false keeps emerald/cobalt vivid)
    const ledDotGeo = useSharedGeo("unoq-matrix-top-dot-v1", () =>
      new THREE.CylinderGeometry(0.00058, 0.00068, 0.0019, seg(8, 6)),
    );
    const ledDotMat = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      toneMapped: false,
    });
    const dotsInstanced = new THREE.InstancedMesh(ledDotGeo, ledDotMat, 13 * 8);
    dotsInstanced.name = "UnoQ_LedMatrix_Dots";
    let dotIdx = 0;
    for (let row = 0; row < 8; row++) {
      const dz = matZ + (-0.0058 + (row / 7) * 0.0116);
      for (let col = 0; col < 13; col++) {
        const dx = matX + (-0.0132 + (col / 12) * 0.0264);
        writeInstTranslate(dotsInstanced, dotIdx++, dx, 0.01122, dz);
      }
    }
    finalizeInstancedMesh(dotsInstanced, true, [matX, 0.0112, matZ, 0.018]);
    ledDotsMesh = dotsInstanced;
    uGroup.add(dotsInstanced);

    // Beveled clear optical diffuser cap cleanly clearing the top dots without z-fighting
    cobaltDiffuserMat = new THREE.MeshStandardMaterial({
      color: "#3b82f6",
      emissive: "#1d4ed8",
      emissiveIntensity: 0.20,
      metalness: 0.12,
      roughness: 0.09,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      envMapIntensity: 1.45,
    });
    const matrixDiffuserCap = new THREE.Mesh(
      sharedRoundedBox(0.0312, 0.0046, 0.0156, 0.0008, 2),
      cobaltDiffuserMat,
    );
    matrixDiffuserCap.name = "UnoQ_LedMatrix_Diffuser";
    matrixDiffuserCap.position.set(matX, 0.0106, matZ);
    matrixDiffuserCap.renderOrder = 2;
    matrixDiffuserCap.userData.noShadow = true;
    uGroup.add(matrixDiffuserCap);

    // Camera-facing -X canted side LED matrix lightpipe readout cleared past PCB overhang & 1.7 mm clear of USB-C shell
    const sideLightpipeZ = matZ + 0.0036;
    const sideLightpipeGroup = new THREE.Group();
    sideLightpipeGroup.name = "UnoQ_LedMatrix_SideLightpipe";
    sideLightpipeGroup.position.set(-0.0438, 0.0096, sideLightpipeZ);
    sideLightpipeGroup.rotation.order = "YXZ";
    sideLightpipeGroup.rotation.set(-0.16, -Math.PI / 2, 0);

    const sideBezel = new THREE.Mesh(
      sharedRoundedBox(0.0284, 0.0152, 0.0030, 0.00055, 1),
      socBlack,
    );
    sideBezel.name = "UnoQ_LedMatrix_SideBezel";
    sideLightpipeGroup.add(sideBezel);

    // 0.30 mm front separation from sideBezel + polygonOffset prevents z-fighting at all distances
    const sideMatrixPanel = new THREE.Mesh(
      useSharedGeo("unoq-side-matrix-plane", () => new THREE.PlaneGeometry(0.0260, 0.0126)),
      unoLedMatrixMat,
    );
    sideMatrixPanel.name = "UnoQ_LedMatrix_SidePanel";
    sideMatrixPanel.position.set(0, 0, 0.00180);
    sideMatrixPanel.userData.noShadow = true;
    sideLightpipeGroup.add(sideMatrixPanel);

    const sideDotGeo = useSharedGeo("unoq-matrix-side-dot-v2", () => {
      const geo = new THREE.CylinderGeometry(0.00074, 0.00074, 0.0011, seg(8, 6));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const sideDotsInstanced = new THREE.InstancedMesh(sideDotGeo, ledDotMat, 13 * 8);
    sideDotsInstanced.name = "UnoQ_LedMatrix_SideDots";
    let sideDotIdx = 0;
    for (let row = 0; row < 8; row++) {
      const dy = 0.0051 - (row / 7) * 0.0102;
      for (let col = 0; col < 13; col++) {
        const dx = -0.0114 + (col / 12) * 0.0228;
        writeInstTranslate(sideDotsInstanced, sideDotIdx++, dx, dy, 0.00236);
      }
    }
    finalizeInstancedMesh(sideDotsInstanced, true, [0, 0, 0.0024, 0.016]);
    sideLedDotsMesh = sideDotsInstanced;
    sideLightpipeGroup.add(sideDotsInstanced);

    const sideDiffuserCap = new THREE.Mesh(
      sharedRoundedBox(0.0268, 0.0134, 0.0016, 0.00045, 1),
      cobaltDiffuserMat,
    );
    sideDiffuserCap.name = "UnoQ_LedMatrix_SideDiffuser";
    sideDiffuserCap.position.set(0, 0, 0.00272);
    sideDiffuserCap.renderOrder = 2;
    sideDiffuserCap.userData.noShadow = true;
    sideLightpipeGroup.add(sideDiffuserCap);

    uGroup.add(sideLightpipeGroup);

    // Lightweight additive radial glow sprite dynamically tinted by updateUnoMatrix(mode, time)
    const matrixGlowTex = useSharedTexture(createMatrixGlowSpriteTexture());
    if (matrixGlowTex) {
      glowSpriteMat = new THREE.SpriteMaterial({
        map: matrixGlowTex,
        color: "#60a5fa",
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const glowSprite = new THREE.Sprite(glowSpriteMat);
      glowSprite.name = "UnoQ_LedMatrix_GlowSprite";
      glowSprite.position.set(matX, 0.0128, matZ);
      glowSprite.scale.set(0.042, 0.024, 1);
      glowSprite.renderOrder = 3;
      uGroup.add(glowSprite);

      // Trimmed soft tinted side glow sprite (opacity 0.16) so individual glowing cobalt dots pop crisply
      sideGlowSpriteMat = new THREE.SpriteMaterial({
        map: matrixGlowTex,
        color: "#60a5fa",
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sideGlowSprite = new THREE.Sprite(sideGlowSpriteMat);
      sideGlowSprite.name = "UnoQ_LedMatrix_SideGlowSprite";
      sideGlowSprite.position.set(-0.0468, 0.0096, sideLightpipeZ);
      sideGlowSprite.scale.set(0.032, 0.019, 1);
      sideGlowSprite.renderOrder = 3;
      uGroup.add(sideGlowSprite);
    }
    yield { name: "power-and-compute:unoq-matrix", major: false, heavy: true };

    // Precision brushed stainless USB-C receptacle flush on -X edge aft of LED matrix (exposed tongue & oval collar, zero z-fighting)
    const usbcShell = new THREE.Mesh(
      roundedBox(0.0104, 0.0038, 0.0094, 0.0011, 3),
      aluminum,
    );
    usbcShell.name = "UnoQ_UsbC_Shell";
    usbcShell.position.set(-0.0392, 0.0035, -0.013);
    uGroup.add(usbcShell);

    // Flared oval metallic front bezel lip & 4 SMD shell anchor legs
    const usbcLip = new THREE.Mesh(
      roundedBox(0.0008, 0.0040, 0.0096, 0.0012, 3),
      aluminum,
    );
    usbcLip.position.set(-0.04425, 0.0035, -0.013);
    usbcLip.userData.noShadow = true;
    uGroup.add(usbcLip);

    for (const lx of [-0.0365, -0.0412]) {
      for (const lz of [-0.0179, -0.0081]) {
        unoAlumMicroBoxes.push([lx, 0.0020, lz, 0.0014, 0.0010, 0.0008]);
      }
    }

    const usbcCavity = new THREE.Mesh(
      roundedBox(0.0010, 0.0022, 0.0074, 0.0008, 2),
      socBlack,
    );
    usbcCavity.position.set(-0.04425, 0.0035, -0.013);
    usbcCavity.userData.noShadow = true;
    uGroup.add(usbcCavity);

    // Visible mid-plate insulator + gleaming gold USB-C contact strip seated cleanly proud of dark throat
    const usbcTongue = new THREE.Mesh(
      useSharedGeo("unoq-usbc-tongue", () => new THREE.BoxGeometry(0.0014, 0.00062, 0.0056)),
      socBlack,
    );
    usbcTongue.position.set(-0.04428, 0.0035, -0.013);
    usbcTongue.userData.noShadow = true;
    uGroup.add(usbcTongue);

    unoGoldMicroBoxes.push([-0.04478, 0.0035, -0.013, 0.0005, 0.00038, 0.0048]);

    // Crisp white 4-pin Qwiic JST-SH connector on +X PCB edge with molded polarizing shroud lip,
    // top retention hood overhang, recessed dark socket cavity, gold pins & SMD hold-down tabs (1 merged draw call)
    const qwiicJstBodyGeo = useSharedGeo("unoq-qwiic-jst-sh-body-v2", () => {
      const mainHousing = createRoundedBoxGeometry(0.0066, 0.0036, 0.0064, 0.00045, 2, mobile);
      const topHoodLip = createRoundedBoxGeometry(0.0012, 0.00072, 0.0066, 0.00022, 1, mobile);
      topHoodLip.translate(0.00335, 0.00158, 0);
      const topLatchKey = createRoundedBoxGeometry(0.0018, 0.00046, 0.0022, 0.00014, 1, mobile);
      topLatchKey.translate(0.0022, 0.00192, 0);
      const bottomLip = createRoundedBoxGeometry(0.0010, 0.00052, 0.0065, 0.00018, 1, mobile);
      bottomLip.translate(0.00325, -0.00154, 0);
      const leftCheekLip = createRoundedBoxGeometry(0.0011, 0.0035, 0.00068, 0.00018, 1, mobile);
      leftCheekLip.translate(0.0033, 0, -0.00296);
      const rightCheekLip = createRoundedBoxGeometry(0.0011, 0.0035, 0.00068, 0.00018, 1, mobile);
      rightCheekLip.translate(0.0033, 0, 0.00296);
      return mergeStaticGeometries([
        { geo: mainHousing },
        { geo: topHoodLip },
        { geo: topLatchKey },
        { geo: bottomLip },
        { geo: leftCheekLip },
        { geo: rightCheekLip },
      ]);
    });
    const qwiicBody = new THREE.Mesh(qwiicJstBodyGeo, qwiicWhite);
    qwiicBody.name = "UnoQ_Qwiic_JstSh";
    qwiicBody.position.set(0.0345, 0.0035, 0.0018);
    uGroup.add(qwiicBody);

    const qwiicCavity = new THREE.Mesh(
      roundedBox(0.0009, 0.0023, 0.0049, 0.00024, 1),
      socBlack,
    );
    qwiicCavity.position.set(0.03772, 0.00342, 0.0018);
    qwiicCavity.userData.noShadow = true;
    uGroup.add(qwiicCavity);

    for (const qz of [-0.00345, 0.00345]) {
      unoAlumMicroBoxes.push([0.0352, 0.0020, 0.0018 + qz, 0.0020, 0.0010, 0.00085]);
      unoAlumMicroBoxes.push([0.0369, 0.0028, 0.0018 + qz, 0.0007, 0.0015, 0.00045]);
    }

    for (let qp = 0; qp < 4; qp++) {
      unoGoldMicroBoxes.push([0.0379, 0.0034, 0.0018 + (-1.5 + qp) * 0.00105, 0.0016, 0.00048, 0.00048]);
    }

    // Taller shrouded Arduino UNO split female pin headers seated over north/south ENIG pad rails (shared 6-pin geometry)
    const hdr6Geo = useSharedGeo("unoq-hdr-6pin", () =>
      createRoundedBoxGeometry(0.024, 0.0086, 0.0042, 0.00055, 2, mobile),
    );
    const hdr8Geo = useSharedGeo("unoq-hdr-8pin", () =>
      createRoundedBoxGeometry(0.032, 0.0086, 0.0042, 0.00055, 2, mobile),
    );
    const hdrSpecs: Array<{ x: number; z: number; len: number; pins: number }> = [
      { x: -0.0168, z: -0.0307, len: 0.024, pins: 6 },
      { x: 0.0148, z: -0.0307, len: 0.032, pins: 8 },
      { x: -0.0178, z: 0.0307, len: 0.024, pins: 6 },
      { x: 0.0176, z: 0.0307, len: 0.024, pins: 6 },
    ];
    for (const h of hdrSpecs) {
      const hdr = new THREE.Mesh(h.pins === 8 ? hdr8Geo : hdr6Geo, socBlack);
      hdr.position.set(h.x, 0.0059, h.z);
      uGroup.add(hdr);

      const step = (h.len - 0.004) / Math.max(h.pins - 1, 1);
      for (let i = 0; i < h.pins; i++) {
        unoGoldMicroBoxes.push([
          h.x - (h.len - 0.004) * 0.5 + i * step,
          0.0103,
          h.z,
          0.0010,
          0.0005,
          0.0010,
        ]);
      }
    }

    // 6-pin gold ICSP / SWD debug header block directly on lower-right pads
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        unoGoldMicroBoxes.push([0.0268 + c * 0.0033, 0.0047, 0.0138 + r * 0.0029, 0.0009, 0.0062, 0.0009]);
      }
    }

    // Emit 2 InstancedMeshes for all 50 gold micro-contacts/pins and 38 aluminum QFP leads/tabs on UNO Q
    const unoGoldInst = new THREE.InstancedMesh(unitBoxGeo, gold, unoGoldMicroBoxes.length);
    unoGoldInst.name = "UnoQ_GoldContactsPins_Instanced";
    for (let i = 0; i < unoGoldMicroBoxes.length; i++) {
      const [px, py, pz, sx, sy, sz] = unoGoldMicroBoxes[i];
      writeInstTranslateScale(unoGoldInst, i, px, py, pz, sx, sy, sz);
    }
    const unoAlumInst = new THREE.InstancedMesh(unitBoxGeo, aluminum, unoAlumMicroBoxes.length);
    unoAlumInst.name = "UnoQ_QfpLeadsTabs_Instanced";
    for (let i = 0; i < unoAlumMicroBoxes.length; i++) {
      const [px, py, pz, sx, sy, sz] = unoAlumMicroBoxes[i];
      writeInstTranslateScale(unoAlumInst, i, px, py, pz, sx, sy, sz);
    }
    uGroup.add(
      finalizeInstancedMesh(unoGoldInst, true, [0, 0.005, 0, 0.056]),
      finalizeInstancedMesh(unoAlumInst, true, [0, 0.0025, 0, 0.052]),
    );

    // Low-profile tactile RESET button directly on rear-right PCB bay
    const rstBase = new THREE.Mesh(
      sharedRoundedBox(0.0048, 0.0020, 0.0048, 0.0005, 1),
      aluminum,
    );
    rstBase.position.set(0.031, 0.0026, -0.018);
    rstBase.userData.noShadow = true;
    uGroup.add(rstBase);

    const rstCap = new THREE.Mesh(
      useSharedGeo("unoq-rst-cap", () => new THREE.CylinderGeometry(0.0014, 0.0014, 0.0015, seg(14, 8))),
      buttonWhite,
    );
    rstCap.position.set(0.031, 0.0040, -0.018);
    rstCap.userData.noShadow = true;
    uGroup.add(rstCap);

    // 4-LED SMD diagnostic bank + proud front-left optical lightpipe collar on `unoStatusLed` so the living heartbeat
    // and diagnostic LEDs stay crisply readable from both Hero (-X/+Z) and What is Pyro angles past the front UNO header
    unoStatusLed = useMat(baseMats.unoHeartbeatGreen);
    const heartbeatBezel = new THREE.Mesh(
      sharedRoundedBox(0.0044, 0.0024, 0.0036, 0.00045, 1),
      shroudDark,
    );
    heartbeatBezel.name = "UnoQ_Status_HeartbeatBezel";
    heartbeatBezel.position.set(-0.0378, 0.0027, 0.0230);
    heartbeatBezel.userData.noShadow = true;
    uGroup.add(heartbeatBezel);

    const ledMesh = new THREE.Mesh(
      sharedRoundedBox(0.0034, 0.0022, 0.0026, 0.0006, 1),
      unoStatusLed,
    );
    ledMesh.name = "UnoQ_Status_HeartbeatLed";
    ledMesh.position.set(-0.0378, 0.0042, 0.0230);
    ledMesh.userData.noShadow = true;
    uGroup.add(ledMesh);

    const unoPwrLedMat = trackLiveLed(
      "uno-pwr",
      new THREE.MeshStandardMaterial({
        color: "#34d399",
        emissive: "#10b981",
        emissiveIntensity: 1.65,
        roughness: 0.22,
        metalness: 0.06,
      }),
    );
    const unoTxLedMat = trackLiveLed(
      "uno-tx",
      new THREE.MeshStandardMaterial({
        color: "#60a5fa",
        emissive: "#2563eb",
        emissiveIntensity: 1.25,
        roughness: 0.22,
        metalness: 0.06,
      }),
    );
    const unoRxLedMat = trackLiveLed(
      "uno-rx",
      new THREE.MeshStandardMaterial({
        color: "#fbbf24",
        emissive: "#d97706",
        emissiveIntensity: 0.95,
        roughness: 0.22,
        metalness: 0.06,
      }),
    );

    const unoTxLed = new THREE.Mesh(sharedSmdLedDieGeo, unoTxLedMat);
    unoTxLed.name = "UnoQ_Diag_TXLed";
    unoTxLed.position.set(-0.0364, 0.00265, 0.018);
    unoTxLed.userData.noShadow = true;
    uGroup.add(unoTxLed);

    const unoRxLed = new THREE.Mesh(sharedSmdLedDieGeo, unoRxLedMat);
    unoRxLed.name = "UnoQ_Diag_RXLed";
    unoRxLed.position.set(-0.0332, 0.00265, 0.018);
    unoRxLed.userData.noShadow = true;
    uGroup.add(unoRxLed);

    const unoPwrLed = new THREE.Mesh(sharedSmdLedDieGeo, unoPwrLedMat);
    unoPwrLed.name = "UnoQ_Diag_PWRLed";
    unoPwrLed.position.set(-0.0300, 0.00265, 0.018);
    unoPwrLed.userData.noShadow = true;
    uGroup.add(unoPwrLed);

    g.add(uGroup);
    addHitProxy(new THREE.BoxGeometry(0.094, 0.031, 0.076), [0, 0.1525, -0.036]);
    finish();
  }
  yield { name: "power-and-compute", major: true };

  // =========================================================================
  // PHASE 5: HC-SR04 ULTRASONIC HEAD, AI VISION CAMERA & HARDWIRED E-STOP
  // =========================================================================
  // =========================================================================
  // 10. FRONT HC-SR04 ULTRASONIC PAN HEAD (`ultrasonic-head`)
  //     Front Nose directly under the upper deck lip (y = 0.102, z = 0.136):
  //     Blue PCB + twin silver cylindrical transducer eyes facing straight +Z
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("ultrasonic-head");
    const servoMatteBlack = useMat(baseMats.batteryHolderBlack);
    const hornDark = useMat(baseMats.servoDark);
    const bracketDark = useMat(baseMats.darkAnodized);
    const hcBlue = useMat(baseMats.hcsr04BluePcb);
    const aluminum = useMat(baseMats.brushedAluminum);
    // Crisp turned-aluminum transducer bezel rim catchlight framing the recessed ultrasonic mesh cavity
    const transducerRimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#f2f6fc",
        metalness: 0.97,
        roughness: 0.105,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.14, 0.14),
        envMapIntensity: 2.38,
      }),
    );
    const meshDark = useMat(baseMats.transducerMesh);
    meshDark.color.set("#1c2533");
    meshDark.metalness = 0.78;
    meshDark.roughness = 0.36;
    if (meshDark.normalScale) {
      meshDark.normalScale.set(0.76, 0.76);
    }
    meshDark.envMapIntensity = 1.22;
    const gold = useMat(baseMats.pcbGold);

    // Compact SG90 pan servo shrouded cleanly in matte black under the upper deck front lip
    const upperBracket = new THREE.Mesh(
      roundedBox(0.036, 0.0032, 0.026, 0.0008, 2),
      bracketDark,
    );
    upperBracket.position.set(0, 0.1252, 0.118);
    g.add(upperBracket);

    const servoBody = new THREE.Mesh(
      roundedBox(0.0148, 0.0158, 0.0238, 0.0014, 3),
      servoMatteBlack,
    );
    servoBody.position.set(0, 0.1165, 0.116);
    g.add(servoBody);

    const servoShroud = new THREE.Mesh(
      roundedBox(0.0174, 0.0166, 0.0258, 0.0014, 2),
      servoMatteBlack,
    );
    servoShroud.position.set(0, 0.1165, 0.116);
    servoShroud.userData.noShadow = true;
    g.add(servoShroud);

    const servoTabs = new THREE.Mesh(
      roundedBox(0.0148, 0.0028, 0.032, 0.0008, 2),
      servoMatteBlack,
    );
    servoTabs.position.set(0, 0.121, 0.116);
    g.add(servoTabs);

    const servoGearCap = new THREE.Mesh(
      useSharedGeo("hcsr04-servo-gear-cap", () =>
        new THREE.CylinderGeometry(0.0058, 0.0058, 0.0044, seg(32, 16)),
      ),
      servoMatteBlack,
    );
    servoGearCap.position.set(0, 0.1072, 0.122);
    g.add(servoGearCap);

    headPanGroup = new THREE.Group();
    headPanGroup.name = "Ultrasonic_HeadPan";
    headPanGroup.position.set(0, 0.102, 0.126);

    const hornHub = new THREE.Mesh(
      useSharedGeo("hcsr04-horn-hub", () =>
        new THREE.CylinderGeometry(0.0038, 0.0038, 0.003, seg(28, 14)),
      ),
      hornDark,
    );
    hornHub.position.set(0, 0.0096, -0.004);
    headPanGroup.add(hornHub);

    const hornArm = new THREE.Mesh(
      roundedBox(0.024, 0.0022, 0.0052, 0.0008, 2),
      hornDark,
    );
    hornArm.position.set(0, 0.0096, -0.004);
    headPanGroup.add(hornArm);

    // Precision machined pan-servo horn spline retainer collar & center M2 flange screw (1 shared merged draw call)
    const panHornSplineCapGeo = useSharedGeo("hcsr04-horn-spline-cap-v1", () => {
      const collar = new THREE.CylinderGeometry(0.0028, 0.0030, 0.0007, seg(16, 10));
      collar.translate(0, 0.00035, 0);
      const screw = new THREE.CylinderGeometry(0.00145, 0.00155, 0.00085, seg(14, 8));
      screw.translate(0, 0.00105, 0);
      const parts: Array<{ geo: THREE.BufferGeometry }> = [{ geo: collar }, { geo: screw }];
      if (!mobile) {
        const bevel = new THREE.TorusGeometry(0.0013, 0.0002, 6, 14);
        bevel.rotateX(Math.PI / 2);
        bevel.translate(0, 0.00145, 0);
        parts.push({ geo: bevel });
      }
      return mergeStaticGeometries(parts);
    });
    const panHornSplineCap = new THREE.Mesh(panHornSplineCapGeo, transducerRimMat);
    panHornSplineCap.name = "Ultrasonic_PanHornSplineCap";
    panHornSplineCap.position.set(0, 0.0111, -0.004);
    panHornSplineCap.userData.noShadow = true;
    headPanGroup.add(panHornSplineCap);

    const mountBase = new THREE.Mesh(
      roundedBox(0.052, 0.022, 0.0086, 0.0012, 2),
      bracketDark,
    );
    mountBase.position.set(0, 0, 0.0032);
    headPanGroup.add(mountBase);

    const hcPcb = new THREE.Mesh(
      roundedBox(0.055, 0.0238, 0.0032, 0.001, 2),
      hcBlue,
    );
    hcPcb.position.set(0, 0, 0.01);
    headPanGroup.add(hcPcb);

    // Subtle crisp white PCB silkscreen markings (HC-SR04, T/R, transducer outline rings & pin legend)
    const hcSilkTex = useSharedTexture(
      createHcSr04SilkscreenTexture(maxAnisotropy),
    );
    if (hcSilkTex) {
      const hcSilkMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: hcSilkTex,
          transparent: true,
          roughness: 0.52,
          metalness: 0.04,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const hcSilkPlane = new THREE.Mesh(
        useSharedGeo("hcsr04-silk-plane", () => new THREE.PlaneGeometry(0.0538, 0.0228)),
        hcSilkMat,
      );
      hcSilkPlane.position.set(0, 0, 0.01178);
      hcSilkPlane.userData.noShadow = true;
      headPanGroup.add(hcSilkPlane);
    }
    yield { name: "sensors-and-safety:ultrasonic-pcb", major: false, heavy: true };

    const canOuterGeo = useSharedGeo("hcsr04-can-outer", () => {
      const geo = new THREE.CylinderGeometry(0.0092, 0.0092, 0.0148, seg(36, 20));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const canRimGeo = useSharedGeo("hcsr04-can-rim-v2", () =>
      new THREE.TorusGeometry(0.00825, 0.00105, seg(14, 8), seg(36, 20)),
    );
    const canFaceGeo = useSharedGeo("hcsr04-can-face", () => {
      const geo = new THREE.CylinderGeometry(0.0077, 0.0077, 0.0022, seg(32, 18));
      geo.rotateX(Math.PI / 2);
      return geo;
    });

    const innerMeshRingGeo = useSharedGeo("hcsr04-inner-ring", () =>
      new THREE.TorusGeometry(0.0044, 0.00042, seg(10, 6), seg(28, 16)),
    );
    const outerMeshRingGeo = useSharedGeo("hcsr04-outer-ring", () =>
      new THREE.TorusGeometry(0.0066, 0.00032, seg(8, 5), seg(28, 16)),
    );
    const centerPiezoCapGeo = useSharedGeo("hcsr04-piezo-cap", () => {
      const geo = new THREE.CylinderGeometry(0.0019, 0.0023, 0.0009, seg(18, 10));
      geo.rotateX(Math.PI / 2);
      return geo;
    });

    // Batch all 12 fine woven aluminum acoustic grille wires across both transducers into ONE InstancedMesh
    // Offset H (z=0.02562) vs V (z=0.02584) wires by 0.22 mm to eliminate wire-crossing z-fighting
    const meshWireInst = new THREE.InstancedMesh(unitBoxGeo, transducerRimMat, 12);
    meshWireInst.name = "Ultrasonic_MeshWires_Instanced";
    let wireIdx = 0;

    for (const tx of [-0.0155, 0.0155]) {
      const can = new THREE.Mesh(canOuterGeo, aluminum);
      can.position.set(tx, 0, 0.0182);
      headPanGroup.add(can);

      // Recessed acoustic mesh substrate cleanly framed behind the rolled aluminum transducer rim
      const face = new THREE.Mesh(canFaceGeo, meshDark);
      face.position.set(tx, 0, 0.02435);
      face.userData.noShadow = true;
      headPanGroup.add(face);

      // Center piezo resonator cone visible cleanly behind the fine wire screen
      const piezoCap = new THREE.Mesh(centerPiezoCapGeo, meshDark);
      piezoCap.position.set(tx, 0, 0.02528);
      piezoCap.userData.noShadow = true;
      headPanGroup.add(piezoCap);

      // Center H & V grille wires
      writeInstTranslateScale(meshWireInst, wireIdx++, tx, 0, 0.02562, 0.0142, 0.00030, 0.00024);
      writeInstTranslateScale(meshWireInst, wireIdx++, tx, 0, 0.02586, 0.00030, 0.0142, 0.00024);

      for (const off of [-0.0034, 0.0034]) {
        writeInstTranslateScale(meshWireInst, wireIdx++, tx, off, 0.02562, 0.0118, 0.00026, 0.00022);
        writeInstTranslateScale(meshWireInst, wireIdx++, tx + off, 0, 0.02586, 0.00026, 0.0118, 0.00022);
      }

      const innerRing = new THREE.Mesh(innerMeshRingGeo, transducerRimMat);
      innerRing.position.set(tx, 0, 0.02592);
      innerRing.userData.noShadow = true;
      headPanGroup.add(innerRing);

      const outerMeshRing = new THREE.Mesh(outerMeshRingGeo, transducerRimMat);
      outerMeshRing.position.set(tx, 0, 0.02592);
      outerMeshRing.userData.noShadow = true;
      headPanGroup.add(outerMeshRing);

      // Rolled spun-aluminum outer transducer rim proudly framing the recessed ultrasonic mesh
      const rim = new THREE.Mesh(canRimGeo, transducerRimMat);
      rim.position.set(tx, 0, 0.02565);
      rim.userData.noShadow = true;
      headPanGroup.add(rim);
    }
    headPanGroup.add(finalizeInstancedMesh(meshWireInst, true, [0, 0, 0.0257, 0.026]));

    const xtal = new THREE.Mesh(
      sharedRoundedBox(0.0088, 0.0038, 0.0038, 0.0012, 1),
      aluminum,
    );
    xtal.position.set(0, 0.0082, 0.0124);
    xtal.userData.noShadow = true;
    headPanGroup.add(xtal);

    const hcPinInst = new THREE.InstancedMesh(unitBoxGeo, gold, 4);
    hcPinInst.name = "Ultrasonic_HeaderPins_Instanced";
    for (let i = 0; i < 4; i++) {
      writeInstTranslateScale(hcPinInst, i, -0.0045 + i * 0.003, -0.0112, 0.0075, 0.0012, 0.0052, 0.0012);
    }
    headPanGroup.add(finalizeInstancedMesh(hcPinInst, true, [0, -0.0112, 0.0075, 0.008]));

    g.add(headPanGroup);
    // Parent ultrasonic hit proxy to headPanGroup so raycasting tracks pan rotation & clears AI camera / upper deck
    addHitProxy(
      new THREE.BoxGeometry(0.062, 0.026, 0.036),
      [0, 0.002, 0.012],
      [0, 0, 0],
      headPanGroup,
    );
    finish();
  }
  yield { name: "sensors-and-safety:ultrasonic", major: false };

  // =========================================================================
  // 11. AI VISION CAMERA MODULE (`ai-camera`)
  //     Front Nose directly beneath HC-SR04 ultrasonic eyes (y = 0.068 base on
  //     lower deck, wide-angle lens module centered cleanly at y = 0.080, z = 0.142)
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, trackLiveLed, finish } =
      beginComponent("ai-camera");
    const housingDark = useMat(baseMats.darkAnodized);
    const aluminum = useMat(baseMats.brushedAluminum);
    // Translucent dark AR multi-coated front wide-angle meniscus revealing genuine optical cavity depth & coating glint
    const outerLensGlass = trackMat(baseMats.cameraLensGlass.clone()) as THREE.MeshPhysicalMaterial;
    outerLensGlass.color.set("#06132a");
    outerLensGlass.roughness = 0.02;
    outerLensGlass.clearcoat = 1.0;
    outerLensGlass.clearcoatRoughness = 0.012;
    outerLensGlass.iridescence = 1.0;
    outerLensGlass.iridescenceIOR = 1.38;
    outerLensGlass.iridescenceThicknessRange = [280, 470];
    outerLensGlass.transparent = true;
    outerLensGlass.opacity = 0.44;
    outerLensGlass.depthWrite = false;
    outerLensGlass.envMapIntensity = 2.35;

    // Deep multi-coated inner objective glass element visible cleanly through the translucent front optic
    const innerLensGlass = trackMat(baseMats.cameraLensGlass.clone()) as THREE.MeshPhysicalMaterial;
    innerLensGlass.color.set("#050e20");
    innerLensGlass.roughness = 0.018;
    innerLensGlass.clearcoat = 1.0;
    innerLensGlass.clearcoatRoughness = 0.015;
    innerLensGlass.iridescence = 1.0;
    innerLensGlass.iridescenceIOR = 1.44;
    innerLensGlass.iridescenceThicknessRange = [340, 540];
    innerLensGlass.envMapIntensity = 2.35;

    // Precision multi-coated sapphire-titanium aperture retainer glint ring recessed inside the hollow optical throat
    const innerBarrelGlintMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#223a60",
        emissive: "#102342",
        emissiveIntensity: 0.22,
        metalness: 0.96,
        roughness: 0.08,
        envMapIntensity: 2.5,
      }),
    );

    const baffleDark = useMat(baseMats.icChipBlack);
    baffleDark.color.set("#04060a");
    baffleDark.roughness = 0.92;
    baffleDark.metalness = 0.06;

    const statusAmber = trackLiveLed(
      "camera-status",
      baseMats.cameraLedAmber.clone(),
    );
    const ember = useMat(baseMats.emberAnodized);

    // Sleek low-profile side yoke brackets bolted cleanly to the lower deck at y = 0.068, z = 0.140
    const baseFootGeo = sharedRoundedBox(0.052, 0.003, 0.016, 0.0008, 1);
    const baseFoot = new THREE.Mesh(baseFootGeo, housingDark);
    baseFoot.position.set(0, 0.0682, 0.14);
    g.add(baseFoot);

    const sideYokeGeo = sharedRoundedBox(0.0044, 0.0195, 0.012, 0.001, 1);
    const pivotCapGeo = useSharedGeo("cam-pivot-cap", () => {
      const geo = new THREE.CylinderGeometry(0.0032, 0.0032, 0.0054, seg(16, 10));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    for (const px of [-0.0235, 0.0235]) {
      const yoke = new THREE.Mesh(sideYokeGeo, housingDark);
      yoke.position.set(px, 0.0775, 0.142);
      g.add(yoke);

      const pivotCap = new THREE.Mesh(pivotCapGeo, aluminum);
      pivotCap.position.set(px, 0.080, 0.142);
      g.add(pivotCap);
    }

    cameraTiltGroup = new THREE.Group();
    cameraTiltGroup.name = "AICamera_Tilt";
    cameraTiltGroup.position.set(0, 0.080, 0.142);

    const body = new THREE.Mesh(
      sharedRoundedBox(0.04, 0.0196, 0.0152, 0.002, 2),
      housingDark,
    );
    cameraTiltGroup.add(body);

    const accentTrim = new THREE.Mesh(
      sharedRoundedBox(0.0406, 0.0024, 0.0158, 0.0007, 1),
      ember,
    );
    accentTrim.position.y = 0.0076;
    cameraTiltGroup.add(accentTrim);

    // Four crisp front faceplate micro-screws batched into ONE InstancedMesh
    const camScrewGeo = useSharedGeo("cam-face-screw", () => {
      const geo = new THREE.CylinderGeometry(0.0013, 0.0013, 0.0014, seg(12, 8));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const camScrewCoords: ReadonlyArray<readonly [number, number]> = [
      [-0.0152, 0.0058],
      [0.0152, 0.0058],
      [-0.0152, -0.0058],
      [0.0152, -0.0058],
    ];
    const camScrewInst = new THREE.InstancedMesh(camScrewGeo, aluminum, 4);
    camScrewInst.name = "AICamera_FaceplateScrews_Instanced";
    for (let i = 0; i < 4; i++) {
      writeInstTranslate(camScrewInst, i, camScrewCoords[i][0], camScrewCoords[i][1], 0.0078);
    }
    cameraTiltGroup.add(finalizeInstancedMesh(camScrewInst, true, [0, 0, 0.0078, 0.018]));

    // Hollow stepped CNC lens barrel LatheGeometry (open front optical bore r=7.4 mm down to z=8.0 mm — zero solid-cap occlusion!)
    const hollowBarrelGeo = useSharedGeo("ai-cam-barrel-hollow-v1", () => {
      // Lathe revolves around +Y -> rotateX(+PI/2) maps +Y -> +Z (front of lens)
      const profile: THREE.Vector2[] = [
        new THREE.Vector2(0.0070, 0.0062),
        new THREE.Vector2(0.0096, 0.0062),
        new THREE.Vector2(0.0095, 0.0086),
        new THREE.Vector2(0.0092, 0.0114),
        new THREE.Vector2(0.0088, 0.0144),
        new THREE.Vector2(0.0084, 0.0148),
        new THREE.Vector2(0.0075, 0.0148),
        new THREE.Vector2(0.0073, 0.0142),
        new THREE.Vector2(0.0072, 0.0080),
        new THREE.Vector2(0.0070, 0.0062),
      ];
      const geo = new THREE.LatheGeometry(profile, seg(32, 20));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const barrelOuter = new THREE.Mesh(hollowBarrelGeo, housingDark);
    barrelOuter.name = "AICamera_HollowLensBarrel";
    barrelOuter.position.set(0, -0.0004, 0);
    cameraTiltGroup.add(barrelOuter);

    // Knurled focus grip ring wrapping the outer anodized barrel (open-ended cylinder avoids inner occlusion)
    const focusGripGeo = useSharedGeo("ai-cam-focus-grip-v2", () => {
      const geo = new THREE.CylinderGeometry(0.00965, 0.00965, 0.0030, seg(32, 20), 1, true);
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const focusGripRing = new THREE.Mesh(focusGripGeo, baffleDark);
    focusGripRing.position.set(0, -0.0004, 0.0094);
    cameraTiltGroup.add(focusGripRing);

    const barrelBezelRing = new THREE.Mesh(
      useSharedGeo("ai-cam-bezel-ring-v2", () => new THREE.TorusGeometry(0.00815, 0.00072, seg(10, 6), seg(32, 20))),
      aluminum,
    );
    barrelBezelRing.position.set(0, -0.0004, 0.0147);
    cameraTiltGroup.add(barrelBezelRing);
    yield { name: "sensors-and-safety:camera-housing", major: false };

    // Hollow 3-step matte-black anti-reflection light-trap baffle LatheGeometry with deep CMOS sensor darkwell
    const steppedBaffleGeo = useSharedGeo("ai-cam-baffle-grooves-v1", () => {
      const profile: THREE.Vector2[] = [
        new THREE.Vector2(0.0001, 0.0083),
        new THREE.Vector2(0.0044, 0.0083),
        new THREE.Vector2(0.0044, 0.0096),
        new THREE.Vector2(0.0055, 0.0102),
        new THREE.Vector2(0.0052, 0.0110),
        new THREE.Vector2(0.0063, 0.0116),
        new THREE.Vector2(0.0060, 0.0124),
        new THREE.Vector2(0.0071, 0.0131),
        new THREE.Vector2(0.0071, 0.0141),
        new THREE.Vector2(0.0074, 0.0141),
        new THREE.Vector2(0.0074, 0.0080),
        new THREE.Vector2(0.0001, 0.0080),
      ];
      const geo = new THREE.LatheGeometry(profile, seg(28, 18));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const innerBaffle = new THREE.Mesh(steppedBaffleGeo, baffleDark);
    innerBaffle.name = "AICamera_RecessedAntiReflectionBaffle";
    innerBaffle.position.set(0, -0.0004, 0);
    innerBaffle.userData.noShadow = true;
    cameraTiltGroup.add(innerBaffle);

    // Recessed multi-coated sapphire-titanium aperture retainer glint ring clearly visible through the front glass
    const apertureRing = new THREE.Mesh(
      useSharedGeo("ai-cam-aperture-glint-v2", () => new THREE.TorusGeometry(0.0050, 0.00042, seg(10, 6), seg(28, 18))),
      innerBarrelGlintMat,
    );
    apertureRing.name = "AICamera_MultiCoatedInnerBarrelGlint";
    apertureRing.position.set(0, -0.0004, 0.0117);
    apertureRing.userData.noShadow = true;
    cameraTiltGroup.add(apertureRing);

    // Deep multi-coated inner objective curved glass meniscus seated cleanly behind apertureRing (z ∈ [9.0, 11.1] mm)
    const innerOptic = new THREE.Mesh(
      useSharedGeo("ai-cam-inner-optic-v2", () => {
        const geo = new THREE.SphereGeometry(0.0046, seg(24, 14), seg(14, 9), 0, Math.PI * 2, 0, Math.PI * 0.42);
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      innerLensGlass,
    );
    innerOptic.name = "AICamera_InnerObjectiveOptic";
    innerOptic.position.set(0, -0.0004, 0.0065);
    innerOptic.userData.noShadow = true;
    cameraTiltGroup.add(innerOptic);

    // Crystal-clear AR-coated curved wide-angle front glass meniscus seated cleanly on the front baffle shelf (z ∈ [13.15, 14.97] mm, zero baffle overlap)
    const outerOptic = new THREE.Mesh(
      useSharedGeo("ai-cam-outer-optic-v3", () => {
        const geo = new THREE.SphereGeometry(0.0145, seg(28, 16), seg(14, 9), 0, Math.PI * 2, 0, 0.506);
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      outerLensGlass,
    );
    outerOptic.name = "AICamera_WideAngleFrontGlass";
    outerOptic.position.set(0, -0.0004, 0.00047);
    outerOptic.renderOrder = 2;
    outerOptic.userData.noShadow = true;
    cameraTiltGroup.add(outerOptic);

    const aiLedBezel = new THREE.Mesh(
      useSharedGeo("ai-cam-led-bezel", () => new THREE.TorusGeometry(0.0017, 0.00038, seg(8, 5), seg(18, 12))),
      aluminum,
    );
    aiLedBezel.position.set(0.0132, 0.001, 0.0078);
    cameraTiltGroup.add(aiLedBezel);

    const aiLed = new THREE.Mesh(
      useSharedGeo("ai-cam-led", () => {
        const geo = new THREE.CylinderGeometry(0.0013, 0.0013, 0.0018, seg(16, 10));
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      statusAmber,
    );
    aiLed.position.set(0.0132, 0.001, 0.0078);
    cameraTiltGroup.add(aiLed);

    // Rear MIPI-CSI ZIF flex connector bar + exact 3D waveguide anchor
    const camCsiBar = new THREE.Mesh(
      roundedBox(0.014, 0.0028, 0.0022, 0.0003, 2),
      baffleDark,
    );
    camCsiBar.name = "AICamera_MipiCsi_Zif";
    camCsiBar.position.set(0, 0, -0.0078);
    camCsiBar.userData.noShadow = true;
    cameraTiltGroup.add(camCsiBar);

    const camCsiAnchor = new THREE.Object3D();
    camCsiAnchor.name = "Anchor_cam-csi-zif";
    camCsiAnchor.position.set(0, 0, -0.0012);
    camCsiBar.add(camCsiAnchor);
    extraAnchors.set("cam-csi-zif", camCsiAnchor);

    g.add(cameraTiltGroup);
    // Parent AI camera hit proxy to cameraTiltGroup so raycasting tracks lens tilt cleanly between RGB bar & ultrasonic head
    addHitProxy(
      new THREE.BoxGeometry(0.056, 0.017, 0.032),
      [0, 0.0005, 0.003],
      [0, 0, 0],
      cameraTiltGroup,
    );
    finish();
  }
  yield { name: "sensors-and-safety:camera", major: false };

  // =========================================================================
  // 12. MANUAL EMERGENCY STOP SWITCH (`manual-stop`)
  //     Rear Top Deck (z = -0.105): Red mushroom E-Stop in yellow safety collar
  //     & industrial yellow switch box seated cleanly at rear-left/center
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("manual-stop");
    const yellow = useMat(baseMats.safetyYellow);
    const yellowCollarTop = useMat(baseMats.safetyYellowCollar);
    const crimson = useMat(baseMats.estopCrimson);
    const dark = useMat(baseMats.darkAnodized);
    const silver = useMat(baseMats.brushedAluminum);
    const socketDark = useMat(baseMats.icChipBlack);

    const eBase = new THREE.Group();
    eBase.position.set(-0.008, 0.133, -0.105);

    // Balanced square industrial gasket & switch enclosure framing the circular legend collar with zero overhang or bolt collision
    const darkBaseBox = new THREE.Mesh(
      roundedBox(0.048, 0.0064, 0.048, 0.0018, 2),
      dark,
    );
    darkBaseBox.position.y = 0.0032;
    eBase.add(darkBaseBox);

    // High-visibility safety-yellow switch enclosure box matching IEC 60947-5-5 industrial E-Stop proportions
    const yellowHousing = new THREE.Mesh(
      roundedBox(0.046, 0.0165, 0.046, 0.0030, 2),
      yellow,
    );
    yellowHousing.position.y = 0.0142;
    eBase.add(yellowHousing);

    // Concentric circular ANSI safety-yellow "EMERGENCY STOP" legend collar seated dead-flush inside the 4 corner lid bolts
    const baseFlange = new THREE.Mesh(
      useSharedGeo("estop-legend-collar-v2", () =>
        new THREE.CylinderGeometry(0.0235, 0.0242, 0.0028, seg(48, 28)),
      ),
      [yellow, yellowCollarTop, yellow],
    );
    baseFlange.name = "ManualStop_LegendCollar";
    baseFlange.position.y = 0.02365;
    eBase.add(baseFlange);

    const collarBevel = new THREE.Mesh(
      useSharedGeo("estop-collar-bevel-v2", () => {
        const geo = new THREE.TorusGeometry(0.02335, 0.00068, seg(10, 6), seg(48, 28));
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      yellow,
    );
    collarBevel.position.y = 0.02495;
    eBase.add(collarBevel);

    // Stepped knurled dark-anodized stem retaining nut (8 radial index lugs, 1 shared merged draw call) leaving legend ring 100% clear
    const estopLockNutGeo = useSharedGeo("estop-lock-nut-v2", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const baseRing = new THREE.CylinderGeometry(0.0108, 0.0117, 0.0032, seg(36, 20));
      baseRing.translate(0, 0.0016, 0);
      parts.push({ geo: baseRing });

      const upperStep = new THREE.CylinderGeometry(0.0094, 0.0102, 0.0010, seg(32, 18));
      upperStep.translate(0, 0.0035, 0);
      parts.push({ geo: upperStep });

      for (let k = 0; k < 8; k++) {
        const ka = (k * Math.PI) / 4;
        const lug = new THREE.BoxGeometry(0.0012, 0.0024, 0.0011);
        lug.rotateY(-ka);
        lug.translate(Math.cos(ka) * 0.01125, 0.0015, Math.sin(ka) * 0.01125);
        parts.push({ geo: lug });
      }
      return mergeStaticGeometries(parts);
    });
    const darkRing = new THREE.Mesh(estopLockNutGeo, dark);
    darkRing.name = "ManualStop_StemLockNut";
    darkRing.position.y = 0.02485;
    eBase.add(darkRing);

    // Thin brushed-aluminum chamfered stem bushing ring seated flush atop the anodized lock nut
    const stemRetainerBevel = new THREE.Mesh(
      useSharedGeo("estop-stem-retainer-bevel-v1", () => {
        const geo = new THREE.TorusGeometry(0.0091, 0.00036, seg(8, 5), seg(32, 20));
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      silver,
    );
    stemRetainerBevel.position.y = 0.02875;
    stemRetainerBevel.userData.noShadow = true;
    eBase.add(stemRetainerBevel);

    // 4 symmetrical corner lid M2.5 cap screws cleanly outside the r=24.2mm legend collar (r=27.15mm -> >1.2mm clear margin)
    const boltGeo = useSharedGeo("estop-corner-bolt-v2", () => {
      const bRad = seg(14, 8);
      const washer = new THREE.CylinderGeometry(0.00215, 0.00225, 0.0005, bRad);
      washer.translate(0, -0.00075, 0);
      const cap = new THREE.CylinderGeometry(0.00155, 0.00162, 0.0018, bRad);
      cap.translate(0, 0.0002, 0);
      return mergeStaticGeometries([{ geo: washer }, { geo: cap }]);
    });
    const estopBoltCoords: ReadonlyArray<readonly [number, number]> = [
      [-0.0192, -0.0192],
      [0.0192, -0.0192],
      [-0.0192, 0.0192],
      [0.0192, 0.0192],
    ];
    const estopBoltInst = new THREE.InstancedMesh(boltGeo, silver, 4);
    const estopHexInst = new THREE.InstancedMesh(sharedHexSocketTinyGeo, socketDark, 4);
    for (let i = 0; i < 4; i++) {
      const [bx, bz] = estopBoltCoords[i];
      writeInstTranslate(estopBoltInst, i, bx, 0.0231, bz);
      writeInstTranslate(estopHexInst, i, bx, 0.0241, bz);
    }
    eBase.add(
      finalizeInstancedMesh(estopBoltInst, true, [0, 0.0231, 0, 0.030]),
      finalizeInstancedMesh(estopHexInst, true, [0, 0.0241, 0, 0.030]),
    );
    yield { name: "sensors-and-safety:estop-base", major: false };

    estopCapGroup = new THREE.Group();
    estopCapGroup.name = "ManualStop_Cap";
    estopCapGroup.position.set(0, 0.0265, 0);

    const stem = new THREE.Mesh(
      useSharedGeo("estop-stem", () => new THREE.CylinderGeometry(0.0076, 0.0076, 0.0074, seg(24, 14))),
      silver,
    );
    stem.position.y = 0.0037;
    estopCapGroup.add(stem);

    const capRim = new THREE.Mesh(
      useSharedGeo("estop-cap-rim", () => new THREE.CylinderGeometry(0.0188, 0.0152, 0.0086, seg(32, 20))),
      crimson,
    );
    capRim.position.y = 0.0108;
    estopCapGroup.add(capRim);

    const capEdgeBevel = new THREE.Mesh(
      useSharedGeo("estop-cap-bevel", () => {
        const geo = new THREE.TorusGeometry(0.0182, 0.0011, seg(10, 6), seg(32, 20));
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      crimson,
    );
    capEdgeBevel.position.y = 0.0150;
    estopCapGroup.add(capEdgeBevel);

    const capDome = new THREE.Mesh(
      useSharedGeo("estop-cap-dome", () =>
        new THREE.SphereGeometry(0.0188, seg(32, 20), seg(16, 10), 0, Math.PI * 2, 0, Math.PI * 0.44),
      ),
      crimson,
    );
    capDome.scale.set(1, 0.46, 1);
    capDome.position.y = 0.0116;
    estopCapGroup.add(capDome);

    // Engraved 3-arrow clockwise twist-release icon conforming to the crimson mushroom dome
    const twistArrowsTex = useSharedTexture(
      createEstopTwistArrowsTexture(maxAnisotropy, mobile),
    );
    if (twistArrowsTex) {
      const twistDomeGeo = useSharedGeo("estop-twist-dome-v1", () => {
        const geo = new THREE.SphereGeometry(
          0.01888,
          seg(32, 20),
          seg(14, 9),
          0,
          Math.PI * 2,
          0,
          Math.PI * 0.36,
        );
        const twistPos = geo.attributes.position;
        const twistUv = geo.attributes.uv;
        const projRadius = 0.01888 * Math.sin(Math.PI * 0.36);
        for (let i = 0; i < twistPos.count; i++) {
          const vx = twistPos.getX(i);
          const vz = twistPos.getZ(i);
          twistUv.setXY(
            i,
            vx / (2 * projRadius) + 0.5,
            0.5 - vz / (2 * projRadius),
          );
        }
        twistUv.needsUpdate = true;
        return geo;
      });

      const twistArrowsMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: twistArrowsTex,
          transparent: true,
          roughness: 0.26,
          metalness: 0.04,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        }),
      );
      const twistArrowsMesh = new THREE.Mesh(twistDomeGeo, twistArrowsMat);
      twistArrowsMesh.name = "ManualStop_TwistReleaseArrows";
      twistArrowsMesh.scale.set(1, 0.46, 1);
      twistArrowsMesh.position.y = 0.01175;
      twistArrowsMesh.userData.noShadow = true;
      estopCapGroup.add(twistArrowsMesh);
    }

    // Exact 3D anchor at bottom NC contact wire exit of E-Stop switch base
    const estopNcExitAnchor = new THREE.Object3D();
    estopNcExitAnchor.name = "Anchor_estop-nc-exit";
    estopNcExitAnchor.position.set(0, 0, 0.004);
    eBase.add(estopNcExitAnchor);
    extraAnchors.set("estop-nc-exit", estopNcExitAnchor);

    eBase.add(estopCapGroup);
    g.add(eBase);
    addHitProxy(
      new THREE.CylinderGeometry(0.030, 0.030, 0.049, 16),
      [-0.008, 0.161, -0.105],
    );
    finish();
  }
  yield { name: "sensors-and-safety", major: true };

  // =========================================================================
  // PHASE 6: SINGLE STRAIGHT 180° CNC ALUMINUM FIRE-BLANKET ARM (`blanket-arm`)
  // =========================================================================
  // =========================================================================
  // 13. SINGLE STRAIGHT 180° CNC ALUMINUM FIRE-BLANKET ARM (`blanket-arm`)
  //     Upper-Deck Center Pedestal (z = +0.056): machined rotary turret,
  //     heavy-duty 180° metal-gear pivot servo, and ONE rigid straight brushed
  //     6061-T6 CNC aluminum boom with milled weight-relief slots, diamond-cut
  //     bevel rails, and a lateral T-spreader crossbar (zero claws/elbows/jaws)
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("blanket-arm");
    // Three-tier aerospace CNC 6061-T6 metal hierarchy for crisp chamfer reflections against #000000
    const darkCnc = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#1b2433",
        metalness: 0.92,
        roughness: 0.21,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        envMapIntensity: 1.82,
      }),
    );
    // Anodized dark-gunmetal stainless steel side-rails & end-clamp bridges flanking the 6061-T6 aluminum core
    const anodizedSteel = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#2b3749",
        metalness: 0.94,
        roughness: 0.17,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.24, 0.24),
        envMapIntensity: 2.15,
      }),
    );
    // Subtle fiber-laser-etched charcoal graduation marks on the 180° rotary shoulder clevis
    const clevisLaserEtch = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#242e3e",
        metalness: 0.66,
        roughness: 0.38,
        envMapIntensity: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const servoHousingDark = useMat(baseMats.servoDark);
    // Satin bead-blasted anodized 6061-T6 flat strut faces framing the mirror-bright 45° chamfers
    const aluminum = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#c8d3e2",
        metalness: 0.90,
        roughness: 0.30,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.36, 0.36),
        envMapIntensity: 1.56,
      }),
    );
    // Razor-sharp diamond-cut 45° anodized chamfer catchlight applied to Group-1 beveled strut edges & slot walls
    const cncEdgeCatchlight = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#fbfdff",
        emissive: "#233044",
        emissiveIntensity: 0.06,
        metalness: 0.99,
        roughness: 0.055,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.04, 0.04),
        envMapIntensity: 2.85,
      }),
    );
    const cncPlateMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
      aluminum,
      cncEdgeCatchlight,
    ];
    const chamferBright = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        emissive: "#1f2b3d",
        emissiveIntensity: 0.05,
        metalness: 0.99,
        roughness: 0.05,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.04, 0.04),
        envMapIntensity: 2.90,
      }),
    );
    const brass = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#d49d30",
        metalness: 0.95,
        roughness: 0.20,
        normalMap: baseMats.knurledBrass.normalMap,
        normalScale: new THREE.Vector2(0.32, 0.32),
        envMapIntensity: 1.55,
      }),
    );
    const socketDark = useMat(baseMats.icChipBlack);

    const armBaseZ = ARM_SHOULDER_Z;

    // Machined CNC aluminum rotary base pedestal forward of UNO Q with diamond-cut perimeter bevel collars
    const rotaryFlange = new THREE.Mesh(
      useSharedGeo("cnc-turret-flange", () =>
        new THREE.CylinderGeometry(0.0315, 0.033, 0.0052, seg(40, 24)),
      ),
      aluminum,
    );
    rotaryFlange.position.set(0, 0.1356, armBaseZ);
    g.add(rotaryFlange);

    const rotaryFlangeBevelGeo = useSharedGeo("cnc-turret-flange-bevel-v2", () => {
      const geo = new THREE.TorusGeometry(0.0317, 0.00062, seg(10, 6), seg(40, 24));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const rotaryFlangeBevel = new THREE.Mesh(rotaryFlangeBevelGeo, chamferBright);
    rotaryFlangeBevel.position.set(0, 0.1381, armBaseZ);
    rotaryFlangeBevel.userData.noShadow = true;
    g.add(rotaryFlangeBevel);

    const rotaryBaseBevel = new THREE.Mesh(rotaryFlangeBevelGeo, chamferBright);
    rotaryBaseBevel.scale.set(1.038, 0.85, 1.038);
    rotaryBaseBevel.position.set(0, 0.1333, armBaseZ);
    rotaryBaseBevel.userData.noShadow = true;
    g.add(rotaryBaseBevel);

    // Machined gunmetal bearing race with 12 radial CNC degree-index flutes + C36000 brass thrust bearing slip-ring
    const rotaryRaceGeo = useSharedGeo("cnc-turret-race-indexed-v1", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      parts.push({ geo: new THREE.CylinderGeometry(0.0278, 0.0278, 0.0044, seg(40, 24)) });
      const tickCount = seg(12, 8);
      for (let i = 0; i < tickCount; i++) {
        const a = (i * Math.PI * 2) / tickCount;
        const tick = new THREE.BoxGeometry(0.0010, 0.0028, 0.00075);
        tick.rotateY(-a);
        tick.translate(Math.cos(a) * 0.02775, 0, Math.sin(a) * 0.02775);
        parts.push({ geo: tick });
      }
      return mergeStaticGeometries(parts);
    });
    const rotaryRace = new THREE.Mesh(rotaryRaceGeo, darkCnc);
    rotaryRace.position.set(0, 0.1404, armBaseZ);
    g.add(rotaryRace);

    const rotaryBrassThrustGeo = useSharedGeo("cnc-turret-brass-thrust-v1", () => {
      const geo = new THREE.TorusGeometry(0.02855, 0.00046, seg(8, 5), seg(40, 24));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const rotaryBrassThrust = new THREE.Mesh(rotaryBrassThrustGeo, brass);
    rotaryBrassThrust.name = "BlanketArm_RotaryBrassThrustRing";
    rotaryBrassThrust.position.set(0, 0.14245, armBaseZ);
    rotaryBrassThrust.userData.noShadow = true;
    g.add(rotaryBrassThrust);

    const rotaryTurret = new THREE.Mesh(
      useSharedGeo("cnc-turret-body", () =>
        new THREE.CylinderGeometry(0.0292, 0.0292, 0.0048, seg(40, 24)),
      ),
      aluminum,
    );
    rotaryTurret.position.set(0, 0.145, armBaseZ);
    g.add(rotaryTurret);

    const rotaryTurretBevelGeo = useSharedGeo("cnc-turret-collar-bevel-v2", () => {
      const geo = new THREE.TorusGeometry(0.0291, 0.00062, seg(10, 6), seg(40, 24));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const rotaryTurretBevel = new THREE.Mesh(rotaryTurretBevelGeo, chamferBright);
    rotaryTurretBevel.position.set(0, 0.1473, armBaseZ);
    rotaryTurretBevel.userData.noShadow = true;
    g.add(rotaryTurretBevel);

    const rotaryTurretLowerBevel = new THREE.Mesh(
      rotaryTurretBevelGeo,
      chamferBright,
    );
    rotaryTurretLowerBevel.position.set(0, 0.14265, armBaseZ);
    rotaryTurretLowerBevel.userData.noShadow = true;
    g.add(rotaryTurretLowerBevel);

    const rotaryScrewCoords: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      rotaryScrewCoords.push([
        Math.cos(a) * 0.0248,
        armBaseZ + Math.sin(a) * 0.0248,
      ]);
    }
    addInstancedM3Screws(g, rotaryScrewCoords, 0.1382, chamferBright, socketDark);
    yield { name: "blanket-arm:turret", major: false };

    // Helper: cached curved-top shoulder clevis stanchion plate with crisp 45° chamfers
    const getClevisStanchionPlateGeo = (thickness: number): THREE.ExtrudeGeometry =>
      useSharedGeo("cnc-stanchion-v3", () => {
        const shape = new THREE.Shape();
        shape.moveTo(-0.017, 0);
        shape.lineTo(0.017, 0);
        shape.quadraticCurveTo(0.016, 0.018, 0.0142, 0.034);
        shape.absarc(0, 0.034, 0.0142, 0, Math.PI, false);
        shape.quadraticCurveTo(-0.016, 0.018, -0.017, 0);
        shape.closePath();

        const reliefHole = new THREE.Path();
        reliefHole.absarc(0, 0.015, 0.0046, 0, Math.PI * 2, true);
        shape.holes.push(reliefHole);

        const depth = Math.max(thickness - 0.0011, 0.002);
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: true,
          bevelThickness: 0.00060,
          bevelSize: 0.00055,
          bevelSegments: 1,
          curveSegments: seg(12, 6),
        });
        geo.translate(0, 0, -depth * 0.5);
        geo.rotateY(-Math.PI / 2);
        return geo;
      });

    // Shared cached perimeter stainless micro-screw boss geometry with dark anodized countersink collars
    const cncBossSeatGeo = useSharedGeo("cnc-boss-seat", () => {
      const geo = new THREE.CylinderGeometry(0.00205, 0.00210, 0.00045, seg(12, 8));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    const cncBossScrewGeo = useSharedGeo("cnc-boss-screw", () => {
      const geo = new THREE.CylinderGeometry(0.00155, 0.00155, 0.0014, seg(12, 8));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    const cncBossSocketGeo = useSharedGeo("cnc-boss-socket", () => {
      const geo = new THREE.CylinderGeometry(0.00075, 0.00075, 0.0006, 6);
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    // Collect & flush perimeter screw bosses per parent into 3 InstancedMeshes (vs 3*2*N individual Meshes)
    type BossEntry = {
      side: -1 | 1;
      seatX: number;
      outX: number;
      y: number;
      z: number;
    };
    const bossBuckets = new Map<THREE.Object3D, BossEntry[]>();
    const queuePerimeterScrewBosses = (
      parent: THREE.Object3D,
      halfSpanX: number,
      plateThickness: number,
      offsets: Array<[number, number]>,
    ) => {
      let list = bossBuckets.get(parent);
      if (!list) {
        list = [];
        bossBuckets.set(parent, list);
      }
      const seatOffset = halfSpanX + plateThickness * 0.5 + 0.00012;
      const outOffset = halfSpanX + plateThickness * 0.5 + 0.00052;
      for (const side of [-1, 1] as const) {
        for (const [oy, oz] of offsets) {
          list.push({
            side,
            seatX: side * seatOffset,
            outX: side * outOffset,
            y: oy,
            z: oz,
          });
        }
      }
    };
    const flushPerimeterScrewBosses = () => {
      for (const [parent, entries] of bossBuckets) {
        const count = entries.length;
        if (count === 0) continue;
        const seatInst = new THREE.InstancedMesh(cncBossSeatGeo, darkCnc, count);
        const screwInst = new THREE.InstancedMesh(cncBossScrewGeo, chamferBright, count);
        const sockInst = new THREE.InstancedMesh(cncBossSocketGeo, socketDark, count);
        for (let i = 0; i < count; i++) {
          const e = entries[i];
          writeInstTranslate(seatInst, i, e.seatX, e.y, e.z);
          writeInstTranslate(screwInst, i, e.outX, e.y, e.z);
          writeInstTranslate(sockInst, i, e.outX + e.side * 0.00055, e.y, e.z);
        }
        parent.add(
          finalizeInstancedMesh(seatInst, true),
          finalizeInstancedMesh(screwInst, true),
          finalizeInstancedMesh(sockInst, true),
        );
      }
      bossBuckets.clear();
    };

    // Twin curved-shoulder CNC brushed aluminum clevis stanchions rising from rotary turret
    const stanchionGeo = getClevisStanchionPlateGeo(0.0046);
    const stanchionHoleRingGeo = useSharedGeo("cnc-stanchion-hole-ring", () => {
      const geo = new THREE.TorusGeometry(0.00478, 0.00034, seg(7, 5), seg(20, 12));
      geo.rotateY(Math.PI / 2);
      return geo;
    });
    const stanchionRingInst = new THREE.InstancedMesh(stanchionHoleRingGeo, chamferBright, 2);
    let srIdx = 0;
    for (const sx of [-0.0205, 0.0205]) {
      const st = new THREE.Mesh(stanchionGeo, cncPlateMats);
      st.position.set(sx, 0.146, armBaseZ);
      g.add(st);

      writeInstTranslate(stanchionRingInst, srIdx++, sx + Math.sign(sx) * 0.00215, 0.161, armBaseZ);
    }
    g.add(finalizeInstancedMesh(stanchionRingInst, true, [0, 0.161, armBaseZ, 0.028]));

    // Subtle fiber-laser-etched 0°–180° degree tick arc on both stationary rotary shoulder clevis crowns (1 draw call)
    const clevisDegreeArcGeo = useSharedGeo("cnc-clevis-degree-arc-v1", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const arcSegs = seg(28, 16);
      const stepDeg = mobile ? 30 : 15;
      for (const side of [-1, 1] as const) {
        const faceX = side * 0.02288;
        // Semicircular laser-etched baseline arc spanning 0° (-Z stowed) over 90° (+Y) to 180° (+Z deployed)
        const arcRing = new THREE.TorusGeometry(0.01265, 0.00013, 4, arcSegs, Math.PI);
        arcRing.rotateY(Math.PI / 2);
        arcRing.scale(0.42, 1, 1);
        arcRing.translate(faceX, ARM_SHOULDER_Y, armBaseZ);
        parts.push({ geo: arcRing });

        // Radial degree graduations every 15° (cardinal 0°/45°/90°/135°/180° ticks longer & bolder)
        for (let deg = 0; deg <= 180; deg += stepDeg) {
          const rad = (deg * Math.PI) / 180;
          const isCardinal = deg % 45 === 0;
          const tickLen = isCardinal ? 0.00175 : 0.00105;
          const tickW = isCardinal ? 0.00038 : 0.00024;
          const rMid = 0.01372 - tickLen * 0.5;
          const tick = new THREE.BoxGeometry(0.00011, tickW, tickLen);
          tick.rotateX(rad);
          tick.translate(
            faceX,
            ARM_SHOULDER_Y + Math.sin(rad) * rMid,
            armBaseZ - Math.cos(rad) * rMid,
          );
          parts.push({ geo: tick });

          // Subtle matching outer-crown rim witness ticks readable from 3/4 overhead angles
          if (isCardinal || (!mobile && deg % 30 === 0)) {
            const rimTick = new THREE.BoxGeometry(
              isCardinal ? 0.0030 : 0.0020,
              isCardinal ? 0.00030 : 0.00022,
              0.00018,
            );
            rimTick.rotateX(rad);
            rimTick.translate(
              side * 0.0205,
              ARM_SHOULDER_Y + Math.sin(rad) * 0.01424,
              armBaseZ - Math.cos(rad) * 0.01424,
            );
            parts.push({ geo: rimTick });
          }
        }
      }
      return mergeStaticGeometries(parts);
    });
    const clevisDegreeArcMesh = new THREE.Mesh(clevisDegreeArcGeo, clevisLaserEtch);
    clevisDegreeArcMesh.name = "BlanketArm_ClevisDegreeArc";
    clevisDegreeArcMesh.userData.noShadow = true;
    g.add(clevisDegreeArcMesh);

    // 4× chamfered CNC aluminum clevis base gusset collars + M2.5 hex socket bolts anchoring stanchions to turret (2 InstancedMeshes)
    const clevisFootCollarGeo = useSharedGeo("cnc-clevis-foot-collar-v1", () => {
      const collar = createRoundedBoxGeometry(0.0068, 0.0024, 0.0064, 0.0007, 1, mobile);
      collar.translate(0, 0.0012, 0);
      const boltHead = new THREE.CylinderGeometry(0.00165, 0.00175, 0.00155, seg(14, 10));
      boltHead.translate(0, 0.0030, 0);
      const parts: Array<{ geo: THREE.BufferGeometry }> = [
        { geo: collar },
        { geo: boltHead },
      ];
      if (!mobile) {
        const boltBevel = new THREE.TorusGeometry(0.00145, 0.00024, 6, 14);
        boltBevel.rotateX(Math.PI / 2);
        boltBevel.translate(0, 0.00375, 0);
        parts.push({ geo: boltBevel });
      }
      return mergeStaticGeometries(parts);
    });
    const clevisFootCoords: ReadonlyArray<readonly [number, number]> = [
      [-0.0205, armBaseZ - 0.0138],
      [-0.0205, armBaseZ + 0.0138],
      [0.0205, armBaseZ - 0.0138],
      [0.0205, armBaseZ + 0.0138],
    ];
    const clevisFootInst = new THREE.InstancedMesh(clevisFootCollarGeo, chamferBright, 4);
    clevisFootInst.name = "BlanketArm_ClevisFootCollars_Instanced";
    const clevisFootHexInst = new THREE.InstancedMesh(sharedHexSocketTinyGeo, socketDark, 4);
    clevisFootHexInst.name = "BlanketArm_ClevisFootSockets_Instanced";
    for (let i = 0; i < 4; i++) {
      const [fx, fz] = clevisFootCoords[i];
      writeInstTranslate(clevisFootInst, i, fx, 0.1471, fz);
      writeInstTranslate(clevisFootHexInst, i, fx, 0.15085, fz);
    }
    g.add(
      finalizeInstancedMesh(clevisFootInst, true, [0, 0.149, armBaseZ, 0.030]),
      finalizeInstancedMesh(clevisFootHexInst, true, [0, 0.151, armBaseZ, 0.030]),
    );

    queuePerimeterScrewBosses(g, 0.0205, 0.0046, [
      [0.153, armBaseZ - 0.011],
      [0.153, armBaseZ + 0.011],
      [0.172, armBaseZ - 0.009],
      [0.172, armBaseZ + 0.009],
    ]);

    // Heavy-duty matte-black metal-gear shoulder servo + machined finned center band reading visibly between U-brackets
    const shoulderServo = new THREE.Mesh(
      roundedBox(0.0355, 0.034, 0.029, 0.002, 3),
      servoHousingDark,
    );
    shoulderServo.name = "BlanketArm_ShoulderServo";
    shoulderServo.position.set(0, 0.172, armBaseZ);
    g.add(shoulderServo);

    const armShoulderServoAnchor = new THREE.Object3D();
    armShoulderServoAnchor.name = "Anchor_arm-shoulder-servo";
    armShoulderServoAnchor.position.set(0.008, -0.009, 0.0146);
    shoulderServo.add(armShoulderServoAnchor);
    extraAnchors.set("arm-shoulder-servo", armShoulderServoAnchor);

    const servoBand = new THREE.Mesh(
      roundedBox(0.0364, 0.0086, 0.0298, 0.0012, 2),
      darkCnc,
    );
    servoBand.position.set(0, 0.172, armBaseZ);
    g.add(servoBand);

    const servoRibGeo = roundedBox(0.0368, 0.0012, 0.0303, 0.0003, 2);
    for (const ry of [-0.0026, 0, 0.0026]) {
      const rib = new THREE.Mesh(servoRibGeo, chamferBright);
      rib.position.set(0, 0.172 + ry, armBaseZ);
      rib.userData.noShadow = true;
      g.add(rib);
    }

    const shoulderAxle = new THREE.Mesh(
      useSharedGeo("cnc-shoulder-axle-v2", () =>
        new THREE.CylinderGeometry(0.005, 0.005, 0.056, seg(36, 16)),
      ),
      brass,
    );
    shoulderAxle.rotation.z = Math.PI / 2;
    shoulderAxle.position.set(0, 0.18, armBaseZ);
    g.add(shoulderAxle);
    yield { name: "blanket-arm:base", major: false };

    // Shoulder pivot at world (0, ARM_SHOULDER_Y = 0.180, ARM_SHOULDER_Z = 0.056)
    armShoulderGroup = new THREE.Group();
    armShoulderGroup.name = "BlanketArm_Shoulder";
    armShoulderGroup.position.set(0, ARM_SHOULDER_Y, armBaseZ);

    // Merged per-material circular machined servo horn & CNC joint pivot bearing collar assemblies
    // (+X oriented; -X mirrored via 180° Y rotation with det=+1) across shoulder/elbow/mid/wrist joints
    const servoHornDiscGeo = useSharedGeo("cnc-horn-disc-v2", () => {
      const geo = new THREE.CylinderGeometry(0.0102, 0.0108, 0.0024, seg(24, 14));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    const servoHornChamferMergedGeo = useSharedGeo("cnc-horn-chamfer-merged-v3", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const outerSeg = seg(28, 14);
      const midSeg = seg(24, 14);
      const innerSeg = seg(18, 10);
      const tubMajor = seg(8, 5);
      const tubMinor = seg(7, 4);
      // Stepped chamfered aluminum clevis-to-cheek adapter collar bridging cleanly onto the arm cheek plate
      const clevisFlange = new THREE.CylinderGeometry(0.0117, 0.0122, 0.00085, outerSeg);
      clevisFlange.rotateZ(Math.PI / 2);
      clevisFlange.translate(-0.00205, 0, 0);
      parts.push({ geo: clevisFlange });

      // Outer CNC pivot bearing collar chamfer catchlight ring framing the gunmetal bearing housing
      const bearingOuterRim = new THREE.TorusGeometry(0.01155, 0.00040, tubMajor, outerSeg);
      bearingOuterRim.rotateY(Math.PI / 2);
      bearingOuterRim.translate(-0.00055, 0, 0);
      parts.push({ geo: bearingOuterRim });

      // Primary diamond-cut servo horn rim bevel
      const rim = new THREE.TorusGeometry(0.0099, 0.00062, tubMajor, midSeg);
      rim.rotateY(Math.PI / 2);
      rim.translate(0.00095, 0, 0);
      parts.push({ geo: rim });

      // Concentric sealed ball-bearing inner race shoulder ring
      const bearingInnerRace = new THREE.TorusGeometry(0.0054, 0.00036, tubMinor, midSeg);
      bearingInnerRace.rotateY(Math.PI / 2);
      bearingInnerRace.translate(0.00118, 0, 0);
      parts.push({ geo: bearingInnerRace });

      // Outer hub boss chamfer bevel framing the recessed brass servo spline
      const bossCh = new THREE.TorusGeometry(0.00385, 0.00036, tubMinor, innerSeg);
      bossCh.rotateY(Math.PI / 2);
      bossCh.translate(0.00232, 0, 0);
      parts.push({ geo: bossCh });

      // Chamfered stainless center pivot cap bolt head seated proudly inside the brass spline bore
      const pivotBoltHead = new THREE.CylinderGeometry(0.00162, 0.00176, 0.00105, innerSeg);
      pivotBoltHead.rotateZ(Math.PI / 2);
      pivotBoltHead.translate(0.00272, 0, 0);
      parts.push({ geo: pivotBoltHead });

      if (!mobile) {
        const pivotBoltCrown = new THREE.TorusGeometry(0.00142, 0.00022, 6, 18);
        pivotBoltCrown.rotateY(Math.PI / 2);
        pivotBoltCrown.translate(0.00322, 0, 0);
        parts.push({ geo: pivotBoltCrown });
      }

      // 4× chamfered M2 rosette cap bolts with micro-bevel crowns
      const boltSeg = seg(10, 6);
      for (let b = 0; b < 4; b++) {
        const a = (b * Math.PI) / 2 + Math.PI / 4;
        const by = Math.sin(a) * 0.0068;
        const bz = Math.cos(a) * 0.0068;
        const bolt = new THREE.CylinderGeometry(0.00115, 0.00118, 0.0014, boltSeg);
        bolt.rotateZ(Math.PI / 2);
        bolt.translate(0.00138, by, bz);
        parts.push({ geo: bolt });

        if (!mobile) {
          const boltBevel = new THREE.TorusGeometry(0.00095, 0.00018, 6, 10);
          boltBevel.rotateY(Math.PI / 2);
          boltBevel.translate(0.00205, by, bz);
          parts.push({ geo: boltBevel });
        }
      }
      return mergeStaticGeometries(parts);
    });
    yield { name: "blanket-arm:horns-chamfer", major: false };
    const servoHornDarkMergedGeo = useSharedGeo("cnc-horn-dark-merged-v3", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const outerSeg = seg(28, 14);
      const innerSeg = seg(18, 10);
      // Precision stepped gunmetal outer pivot bearing housing collar seated cleanly behind the horn disc
      const bearingCollar = new THREE.CylinderGeometry(0.0114, 0.0118, 0.0016, outerSeg);
      bearingCollar.rotateZ(Math.PI / 2);
      bearingCollar.translate(-0.00135, 0, 0);
      parts.push({ geo: bearingCollar });

      // 6 radial CNC bearing-collar lock-ring index notches
      for (let n = 0; n < 6; n++) {
        const na = (n * Math.PI) / 3;
        const notch = new THREE.BoxGeometry(0.00072, 0.00095, 0.00155);
        notch.rotateX(na);
        notch.translate(-0.00075, Math.sin(na) * 0.01135, Math.cos(na) * 0.01135);
        parts.push({ geo: notch });
      }

      const boss = new THREE.CylinderGeometry(0.0038, 0.0042, 0.0032, innerSeg);
      boss.rotateZ(Math.PI / 2);
      boss.translate(0.0008, 0, 0);
      parts.push({ geo: boss });

      // Recessed dark spline throat bore sleeve contrasting cleanly behind the brass spline teeth
      const splineThroat = new THREE.CylinderGeometry(0.0030, 0.00305, 0.0005, innerSeg);
      splineThroat.rotateZ(Math.PI / 2);
      splineThroat.translate(0.00215, 0, 0);
      parts.push({ geo: splineThroat });

      const seatSeg = seg(10, 6);
      for (let b = 0; b < 4; b++) {
        const a = (b * Math.PI) / 2 + Math.PI / 4;
        const seat = new THREE.CylinderGeometry(0.00155, 0.00155, 0.00045, seatSeg);
        seat.rotateZ(Math.PI / 2);
        seat.translate(0.0011, Math.sin(a) * 0.0068, Math.cos(a) * 0.0068);
        parts.push({ geo: seat });
      }
      return mergeStaticGeometries(parts);
    });
    // Precision 16-tooth (8-tooth mobile) machined brass servo output spline collar, chamfered crown ring & inner thrust washer (0 extra draw calls)
    const servoHornSplineCapGeo = useSharedGeo("cnc-horn-spline-v4", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const innerSeg = seg(18, 10);
      const coreCollar = new THREE.CylinderGeometry(0.00238, 0.00252, 0.0024, innerSeg);
      coreCollar.rotateZ(Math.PI / 2);
      coreCollar.translate(0.00115, 0, 0);
      parts.push({ geo: coreCollar });

      const thrustWasher = new THREE.CylinderGeometry(0.00192, 0.00198, 0.00048, seg(16, 10));
      thrustWasher.rotateZ(Math.PI / 2);
      thrustWasher.translate(0.00222, 0, 0);
      parts.push({ geo: thrustWasher });

      if (!mobile) {
        // Chamfered brass spline crown ring catching warm golden rim speculars around the stainless center pivot bolt
        const splineCrown = new THREE.TorusGeometry(0.00242, 0.00022, 6, 18);
        splineCrown.rotateY(Math.PI / 2);
        splineCrown.translate(0.00230, 0, 0);
        parts.push({ geo: splineCrown });
      }

      // Crisp radial servo spline teeth catching micro gold specular ticks in Hero & close-up orbits
      const toothCount = seg(16, 8);
      for (let t = 0; t < toothCount; t++) {
        const ta = (t * Math.PI * 2) / toothCount;
        const tooth = new THREE.BoxGeometry(0.00145, 0.00036, 0.00038);
        tooth.rotateX(ta);
        tooth.translate(0.00162, Math.sin(ta) * 0.00256, Math.cos(ta) * 0.00256);
        parts.push({ geo: tooth });
      }
      return mergeStaticGeometries(parts);
    });
    const servoHornHexMergedGeo = useSharedGeo("cnc-horn-hex-merged-v2", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      // Center 6-point hex socket drive recessed into the stainless pivot cap bolt head
      const centerHex = new THREE.CylinderGeometry(0.00084, 0.00080, 0.00062, 6);
      centerHex.rotateZ(Math.PI / 2);
      centerHex.translate(0.00314, 0, 0);
      parts.push({ geo: centerHex });

      if (!mobile) {
        // Dark contrast root-clearance groove encircling the brass spline
        const splineRootRing = new THREE.TorusGeometry(0.00282, 0.00022, 6, 18);
        splineRootRing.rotateY(Math.PI / 2);
        splineRootRing.translate(0.00202, 0, 0);
        parts.push({ geo: splineRootRing });
      }

      for (let b = 0; b < 4; b++) {
        const a = (b * Math.PI) / 2 + Math.PI / 4;
        const hex = new THREE.CylinderGeometry(0.00058, 0.00058, 0.0006, 6);
        hex.rotateZ(Math.PI / 2);
        hex.translate(0.00198, Math.sin(a) * 0.0068, Math.cos(a) * 0.0068);
        parts.push({ geo: hex });
      }
      return mergeStaticGeometries(parts);
    });
    yield { name: "blanket-arm:horns", major: false };

    type ServoHornSpec = {
      y: number;
      z: number;
      halfSpanX: number;
      scale: number;
    };
    const servoHornBuckets = new Map<THREE.Object3D, ServoHornSpec[]>();
    const addMachinedServoHorn = (
      parent: THREE.Object3D,
      y: number,
      z: number,
      halfSpanX: number,
      scale = 1.0,
    ) => {
      let list = servoHornBuckets.get(parent);
      if (!list) {
        list = [];
        servoHornBuckets.set(parent, list);
      }
      list.push({ y, z, halfSpanX, scale });
    };
    const flushMachinedServoHorns = () => {
      for (const [parent, specs] of servoHornBuckets) {
        const count = specs.length * 2;
        if (count === 0) continue;
        const discInst = new THREE.InstancedMesh(servoHornDiscGeo, aluminum, count);
        const chamferInst = new THREE.InstancedMesh(servoHornChamferMergedGeo, chamferBright, count);
        const darkInst = new THREE.InstancedMesh(servoHornDarkMergedGeo, darkCnc, count);
        const splineInst = new THREE.InstancedMesh(servoHornSplineCapGeo, brass, count);
        const hexInst = new THREE.InstancedMesh(servoHornHexMergedGeo, socketDark, count);

        let sIdx = 0;
        for (const { y, z, halfSpanX, scale } of specs) {
          for (const side of [-1, 1] as const) {
            const hx = side * halfSpanX;
            const mirror = side < 0;
            writeInstTranslateMirrorY(discInst, sIdx, hx, y, z, scale, mirror);
            writeInstTranslateMirrorY(chamferInst, sIdx, hx, y, z, scale, mirror);
            writeInstTranslateMirrorY(darkInst, sIdx, hx, y, z, scale, mirror);
            writeInstTranslateMirrorY(splineInst, sIdx, hx, y, z, scale, mirror);
            writeInstTranslateMirrorY(hexInst, sIdx, hx, y, z, scale, mirror);
            sIdx++;
          }
        }

        parent.add(
          finalizeInstancedMesh(discInst, false),
          finalizeInstancedMesh(chamferInst, true),
          finalizeInstancedMesh(darkInst, true),
          finalizeInstancedMesh(splineInst, true),
          finalizeInstancedMesh(hexInst, true),
        );
      }
      servoHornBuckets.clear();
    };

    // Single rigid straight CNC 6061-T6 aluminum boom arm aligned along stowed elevation (~10.3° up-back behind compute deck).
    // Rotating armShoulderGroup.rotation.x smoothly 0 -> +Math.PI arcs the straight arm over the rover and flat onto the front skillet fire.
    const boomDy = SHOULDER_TO_ELBOW_DY;
    const boomDz = SHOULDER_TO_ELBOW_DZ;
    const boomLen = Math.hypot(boomDy, boomDz);
    const boomElevRad = Math.atan2(boomDy, -boomDz);

    const straightBoomGroup = new THREE.Group();
    straightBoomGroup.name = "BlanketArm_StraightBoom";
    straightBoomGroup.rotation.x = boomElevRad;
    armShoulderGroup.add(straightBoomGroup);

    // Twin outer CNC shoulder yoke cheek arms (x = ±0.0246, 0.2 mm precision bearing clearance outside stationary stanchions -> zero z-fighting)
    const yokeCheekGeo = useSharedGeo("cnc-straight-yoke-cheek-v1", () => {
      const yLen = 0.0225;
      const r0 = 0.0112;
      const r1 = 0.0074;
      const alpha = Math.asin(THREE.MathUtils.clamp((r0 - r1) / yLen, -0.85, 0.85));
      const shape = new THREE.Shape();
      shape.absarc(0, 0, r0, Math.PI / 2 - alpha, Math.PI * 1.5 + alpha, false);
      shape.absarc(yLen, 0, r1, -Math.PI / 2 + alpha, Math.PI / 2 - alpha, false);
      shape.closePath();

      const depth = 0.0022;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: 0.0005,
        bevelSize: 0.00046,
        bevelSegments: 1,
        curveSegments: seg(12, 6),
      });
      geo.translate(0, 0, -depth * 0.5);
      // Map shape +X -> local -Z (along the straight boom away from pivot) and extrusion Z -> ±X
      geo.rotateY(Math.PI / 2);
      return geo;
    });
    const yokePointerGeo = sharedRoundedBox(0.0014, 0.0011, 0.0022, 0.00024, 1);
    for (const sx of [-0.0246, 0.0246]) {
      const cheek = new THREE.Mesh(yokeCheekGeo, cncPlateMats);
      cheek.position.set(sx, 0, 0);
      straightBoomGroup.add(cheek);

      // Subtle diamond-cut index pointer sweeping along the clevis 0°–180° degree tick arc
      const pointer = new THREE.Mesh(yokePointerGeo, chamferBright);
      pointer.position.set(sx - Math.sign(sx) * 0.00055, 0, -0.0118);
      pointer.userData.noShadow = true;
      straightBoomGroup.add(pointer);
    }

    // Circular machined brushed-aluminum servo horns & 16-tooth brass splines on the single 180° shoulder pivot
    addMachinedServoHorn(armShoulderGroup, 0, 0, 0.0266, 1.04);

    // Heavy-duty CNC gunmetal shoulder yoke saddle bridge joining twin yoke cheeks into the single straight rectangular boom
    // Seated cleanly at z = -0.0218 (clears stationary stanchion crown r = 0.0142 across the full 180° swing)
    const yokeBridge = new THREE.Mesh(
      roundedBox(0.0528, 0.0144, 0.0124, 0.0014, 2),
      darkCnc,
    );
    yokeBridge.name = "BlanketArm_ShoulderYokeBridge";
    yokeBridge.position.set(0, 0, -0.0218);
    straightBoomGroup.add(yokeBridge);

    const yokeTrimGeo = sharedRoundedBox(0.0518, 0.00085, 0.0114, 0.00025, 1);
    for (const ty of [-0.0072, 0.0072]) {
      const trim = new THREE.Mesh(yokeTrimGeo, chamferBright);
      trim.position.set(0, ty, -0.0218);
      trim.userData.noShadow = true;
      straightBoomGroup.add(trim);
    }

    const yokeBoltCoords: Array<[number, number]> = [
      [-0.0185, -0.0218],
      [-0.0072, -0.0218],
      [0.0072, -0.0218],
      [0.0185, -0.0218],
    ];
    addInstancedM3Screws(straightBoomGroup, yokeBoltCoords, 0.0076, chamferBright, socketDark);
    yield { name: "blanket-arm:lower-boom", major: false };

    // ONE crisp, straight, rigid brushed CNC 6061-T6 aluminum rectangular boom bar (226 mm)
    // with 5 chamfered stadium lightning slots, recessed dark-anodized inner pockets,
    // and twin bolted anodized steel structural side-rails
    const boomRootZ = -0.020;
    const barLen = boomLen + boomRootZ; // Runs straight from z = -0.020 to z = -boomLen (-0.2460)
    const slotHalfW = 0.0044;
    const slotStraightHalf = 0.0072;
    const slotCenters = [0.034, 0.072, 0.110, 0.148, 0.186];
    const straightBoomBarGeo = useSharedGeo("cnc-straight-boom-bar-v2", () => {
      const halfW = 0.0106;
      const cornerC = 0.0018;
      const shape = new THREE.Shape();
      shape.moveTo(-halfW + cornerC, 0);
      shape.lineTo(halfW - cornerC, 0);
      shape.lineTo(halfW, cornerC);
      shape.lineTo(halfW, barLen - cornerC);
      shape.lineTo(halfW - cornerC, barLen);
      shape.lineTo(-halfW + cornerC, barLen);
      shape.lineTo(-halfW, barLen - cornerC);
      shape.lineTo(-halfW, cornerC);
      shape.closePath();

      // 5 precision-milled CW stadium lightning slots along centerline (each 23.2 mm × 8.8 mm)
      for (const cy of slotCenters) {
        const hole = new THREE.Path();
        hole.absarc(0, cy + slotStraightHalf, slotHalfW, Math.PI, 0, true);
        hole.absarc(0, cy - slotStraightHalf, slotHalfW, 0, Math.PI, true);
        hole.closePath();
        shape.holes.push(hole);
      }

      const depth = 0.0090;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: 0.00085,
        bevelSize: 0.00080,
        bevelSegments: 1,
        curveSegments: seg(10, 6),
      });
      geo.translate(0, 0, -depth * 0.5);
      // Map shape +Y -> local -Z (straight along boom) and extrusion Z -> local +Y (bar thickness = 10.7 mm)
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, boomRootZ);
      return geo;
    });
    const straightBoomBar = new THREE.Mesh(straightBoomBarGeo, cncPlateMats);
    straightBoomBar.name = "BlanketArm_StraightAluminumBar";
    straightBoomGroup.add(straightBoomBar);

    // Recessed dark-anodized CNC inner pocket webs, stepped inner walls & center stiffener ribs inside all 5 lightning slots (1 draw call)
    const slotPocketsGeo = useSharedGeo("cnc-straight-boom-slot-pockets-v1", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      const curveSegs = seg(10, 6);
      for (const cy of slotCenters) {
        // Recessed central stiffening web floor plate creating deep 4.35 mm CNC pockets on both top & bottom faces
        const webShape = new THREE.Shape();
        webShape.absarc(0, cy + slotStraightHalf, 0.00375, 0, Math.PI, false);
        webShape.absarc(0, cy - slotStraightHalf, 0.00375, Math.PI, Math.PI * 2, false);
        webShape.closePath();
        const webGeo = new THREE.ExtrudeGeometry(webShape, {
          depth: 0.0020,
          bevelEnabled: false,
          curveSegments: curveSegs,
        });
        webGeo.translate(0, 0, -0.0010);
        webGeo.rotateX(-Math.PI / 2);
        webGeo.translate(0, 0, boomRootZ);
        parts.push({ geo: webGeo });

        // Stepped dark-anodized inner pocket liner wall seated cleanly below the bright 45° aluminum chamfer lips
        const linerShape = new THREE.Shape();
        linerShape.absarc(0, cy + slotStraightHalf, 0.00364, 0, Math.PI, false);
        linerShape.absarc(0, cy - slotStraightHalf, 0.00364, Math.PI, Math.PI * 2, false);
        linerShape.closePath();
        const linerInner = new THREE.Path();
        linerInner.absarc(0, cy + slotStraightHalf, 0.00308, Math.PI, 0, true);
        linerInner.absarc(0, cy - slotStraightHalf, 0.00308, 0, Math.PI, true);
        linerInner.closePath();
        linerShape.holes.push(linerInner);
        const linerGeo = new THREE.ExtrudeGeometry(linerShape, {
          depth: 0.0074,
          bevelEnabled: false,
          curveSegments: curveSegs,
        });
        linerGeo.translate(0, 0, -0.0037);
        linerGeo.rotateX(-Math.PI / 2);
        linerGeo.translate(0, 0, boomRootZ);
        parts.push({ geo: linerGeo });

        // Slim machined longitudinal center stiffener spine inside the recessed dark pocket web
        const ribGeo = new THREE.BoxGeometry(0.00082, 0.0029, slotStraightHalf * 2 + 0.0014);
        ribGeo.translate(0, 0, boomRootZ - cy);
        parts.push({ geo: ribGeo });
      }
      return mergeStaticGeometries(parts);
    });
    const slotPocketsMesh = new THREE.Mesh(slotPocketsGeo, darkCnc);
    slotPocketsMesh.name = "BlanketArm_LightningSlotPockets";
    slotPocketsMesh.userData.noShadow = true;
    straightBoomGroup.add(slotPocketsMesh);

    // Crisp twin anodized steel structural side-rails flanking the 6061-T6 aluminum core bar
    const boomMidZ = boomRootZ - barLen * 0.5;
    const steelSideRailGeo = sharedRoundedBox(0.0024, 0.0112, barLen - 0.008, 0.00045, 2);
    const sideGrooveGeo = sharedRoundedBox(0.00028, 0.0032, barLen - 0.018, 0.00010, 1);
    const boomRailGeo = sharedRoundedBox(0.00072, 0.00072, barLen - 0.008, 0.00020, 1);
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(steelSideRailGeo, anodizedSteel);
      rail.name = side < 0 ? "BlanketArm_AnodizedSteelRail_L" : "BlanketArm_AnodizedSteelRail_R";
      rail.position.set(side * 0.0124, 0, boomMidZ);
      straightBoomGroup.add(rail);

      // Machined dark relief channel along each anodized steel side-rail
      const groove = new THREE.Mesh(sideGrooveGeo, darkCnc);
      groove.position.set(side * 0.01362, 0, boomMidZ);
      groove.userData.noShadow = true;
      straightBoomGroup.add(groove);

      // Diamond-cut top & bottom chamfer catchlight strips framing each anodized steel side-rail
      for (const ry of [-0.0055, 0.0055]) {
        const edge = new THREE.Mesh(boomRailGeo, chamferBright);
        edge.position.set(side * 0.01335, ry, boomMidZ);
        edge.userData.noShadow = true;
        straightBoomGroup.add(edge);
      }
    }

    // 6× per-side stainless M2 hex rail-clamping fasteners seated cleanly on the solid web ribs between lightning slots
    queuePerimeterScrewBosses(straightBoomGroup, 0.0124, 0.0024, [
      [0, -0.035],
      [0, -0.073],
      [0, -0.111],
      [0, -0.149],
      [0, -0.187],
      [0, -0.225],
    ]);
    yield { name: "blanket-arm:arch1", major: false };

    // Clean front T-spreader crossbar + low-profile aluminum T-bar clamp assembly at the straight arm tip (z = -boomLen)
    // Sleek CNC gunmetal T-junction saddle block seated cleanly behind the blanket clamp zone
    const tJunctionBlock = new THREE.Mesh(
      roundedBox(0.048, 0.0114, 0.0112, 0.0012, 2),
      darkCnc,
    );
    tJunctionBlock.name = "BlanketArm_TSpreaderJunction";
    tJunctionBlock.position.set(0, 0, -boomLen + 0.0092);
    straightBoomGroup.add(tJunctionBlock);

    const tJunctionTrimGeo = sharedRoundedBox(0.0468, 0.00075, 0.0102, 0.00022, 1);
    for (const ty of [-0.00565, 0.00565]) {
      const trim = new THREE.Mesh(tJunctionTrimGeo, chamferBright);
      trim.position.set(0, ty, -boomLen + 0.0092);
      trim.userData.noShadow = true;
      straightBoomGroup.add(trim);
    }

    // Twin chamfered anodized-steel triangular gusset braces tying the steel side-rails cleanly into the T-spreader crossbar
    const tGussetsGeo = useSharedGeo("cnc-t-junction-gussets-v1", () => {
      const parts: Array<{ geo: THREE.BufferGeometry }> = [];
      for (const side of [-1, 1] as const) {
        const s = new THREE.Shape();
        if (side > 0) {
          s.moveTo(0.0128, 0.0050);
          s.lineTo(0.0365, 0.0050);
          s.lineTo(0.0365, 0.0074);
          s.lineTo(0.0156, 0.0235);
          s.lineTo(0.0128, 0.0235);
        } else {
          s.moveTo(-0.0128, 0.0235);
          s.lineTo(-0.0156, 0.0235);
          s.lineTo(-0.0365, 0.0074);
          s.lineTo(-0.0365, 0.0050);
          s.lineTo(-0.0128, 0.0050);
        }
        s.closePath();
        const gPart = new THREE.ExtrudeGeometry(s, {
          depth: 0.0056,
          bevelEnabled: true,
          bevelThickness: 0.00055,
          bevelSize: 0.0005,
          bevelSegments: 1,
          curveSegments: 4,
        });
        gPart.translate(0, 0, -0.0028);
        // Map shape +Y -> local +Z (toward shoulder from -boomLen) and extrusion Z -> local +Y
        gPart.rotateX(Math.PI / 2);
        gPart.translate(0, 0, -boomLen);
        parts.push({ geo: gPart });
      }
      return mergeStaticGeometries(parts);
    });
    const tGussets = new THREE.Mesh(tGussetsGeo, anodizedSteel);
    tGussets.name = "BlanketArm_TSpreaderGussets";
    straightBoomGroup.add(tGussets);

    addInstancedM3Screws(
      straightBoomGroup,
      [
        [-0.0165, -boomLen + 0.0092],
        [0.0165, -boomLen + 0.0092],
        [-0.0068, -boomLen + 0.0114],
        [0.0068, -boomLen + 0.0114],
      ],
      0.0060,
      chamferBright,
      socketDark,
    );

    // Rigid brushed CNC aluminum lateral T-spreader crossbar (228 mm full blanket width)
    const spreaderWidth = 0.228;
    const tSpreaderBar = new THREE.Mesh(
      roundedBox(spreaderWidth, 0.0072, 0.0112, 0.0011, 2),
      aluminum,
    );
    tSpreaderBar.name = "BlanketArm_TSpreaderCrossbar";
    tSpreaderBar.position.set(0, 0, -boomLen);
    straightBoomGroup.add(tSpreaderBar);

    // Dual diamond-cut bright chamfer accent rails running full width along the T-spreader crossbar
    const spreaderBevelGeo = sharedRoundedBox(spreaderWidth - 0.002, 0.00072, 0.00072, 0.00020, 1);
    for (const sy of [-0.0035, 0.0035]) {
      for (const sz of [-0.0054, 0.0054]) {
        const bevel = new THREE.Mesh(spreaderBevelGeo, chamferBright);
        bevel.position.set(0, sy, -boomLen + sz);
        bevel.userData.noShadow = true;
        straightBoomGroup.add(bevel);
      }
    }

    // Dark high-friction elastomer grip pad along the T-spreader top saddle seating the fiberglass blanket hem
    const tSpreaderSaddle = new THREE.Mesh(
      sharedRoundedBox(0.224, 0.0006, 0.0086, 0.00018, 1),
      darkCnc,
    );
    tSpreaderSaddle.position.set(0, 0.00375, -boomLen - 0.0004);
    tSpreaderSaddle.userData.noShadow = true;
    straightBoomGroup.add(tSpreaderSaddle);

    // Sleek low-profile beveled CNC aluminum T-bar clamp plate holding the pre-spread fiberglass blanket flat and taut
    const tClampPlate = new THREE.Mesh(
      roundedBox(0.226, 0.0022, 0.0096, 0.00055, 2),
      aluminum,
    );
    tClampPlate.name = "BlanketArm_TBarClampPlate";
    tClampPlate.position.set(0, 0.0070, -boomLen - 0.0004);
    straightBoomGroup.add(tClampPlate);

    const tClampHighlight = new THREE.Mesh(
      sharedRoundedBox(0.224, 0.00044, 0.0082, 0.00016, 1),
      chamferBright,
    );
    tClampHighlight.position.set(0, 0.00812, -boomLen - 0.0004);
    tClampHighlight.userData.noShadow = true;
    straightBoomGroup.add(tClampHighlight);

    // Matching low-profile anodized-steel underside clamp spine (faces UP toward camera when deployed 180° over the skillet)
    const tUndersideSpine = new THREE.Mesh(
      roundedBox(0.224, 0.0012, 0.0078, 0.00035, 2),
      anodizedSteel,
    );
    tUndersideSpine.name = "BlanketArm_TBarUndersideSpine";
    tUndersideSpine.position.set(0, -0.0040, -boomLen - 0.0004);
    tUndersideSpine.userData.noShadow = true;
    straightBoomGroup.add(tUndersideSpine);

    // Twin anodized-steel end-clamp collars bridging the T-spreader crossbar and upper aluminum T-bar clamp + hex end bolts
    const endCapCollarGeo = roundedBox(0.0046, 0.0124, 0.0124, 0.0010, 2);
    const endCapBoltGeo = useSharedGeo("cnc-spreader-end-bolt-v2", () => {
      const geo = new THREE.CylinderGeometry(0.00185, 0.00192, 0.0015, 6);
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    const endCapHexGeo = useSharedGeo("cnc-spreader-end-hex-v1", () => {
      const geo = new THREE.CylinderGeometry(0.00085, 0.00085, 0.0006, 6);
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    for (const side of [-1, 1] as const) {
      const ex = side * (spreaderWidth * 0.5 + 0.0018);
      const collar = new THREE.Mesh(endCapCollarGeo, anodizedSteel);
      collar.position.set(ex, 0.0019, -boomLen - 0.0002);
      straightBoomGroup.add(collar);

      const bolt = new THREE.Mesh(endCapBoltGeo, chamferBright);
      bolt.position.set(ex + side * 0.00255, 0.0019, -boomLen - 0.0002);
      bolt.userData.noShadow = true;
      straightBoomGroup.add(bolt);

      const hex = new THREE.Mesh(endCapHexGeo, socketDark);
      hex.position.set(ex + side * 0.00315, 0.0019, -boomLen - 0.0002);
      hex.userData.noShadow = true;
      straightBoomGroup.add(hex);
    }

    // 9× precision stainless M2.5 hex fasteners along both top T-bar clamp and deployed underside spine (2 InstancedMeshes)
    const tClampFastenerXs = [-0.104, -0.078, -0.052, -0.026, 0, 0.026, 0.052, 0.078, 0.104];
    const tClampHexHeadGeo = useSharedGeo("cnc-tbar-hex-fastener-v1", () => {
      const washer = new THREE.CylinderGeometry(0.00215, 0.00222, 0.00042, seg(12, 8));
      washer.translate(0, 0.00021, 0);
      const hexHead = new THREE.CylinderGeometry(0.00168, 0.00176, 0.00118, 6);
      hexHead.translate(0, 0.00095, 0);
      const parts: Array<{ geo: THREE.BufferGeometry }> = [
        { geo: washer },
        { geo: hexHead },
      ];
      if (!mobile) {
        const crown = new THREE.TorusGeometry(0.00142, 0.00018, 5, 6);
        crown.rotateX(Math.PI / 2);
        crown.translate(0, 0.00152, 0);
        parts.push({ geo: crown });
      }
      return mergeStaticGeometries(parts);
    });
    const tClampHexSocketGeo = useSharedGeo("cnc-tbar-hex-socket-v1", () => {
      const sock = new THREE.CylinderGeometry(0.00074, 0.00074, 0.00052, 6);
      sock.translate(0, 0.00142, 0);
      return sock;
    });
    const clampFastenerCount = tClampFastenerXs.length * 2;
    const tClampHexInst = new THREE.InstancedMesh(
      tClampHexHeadGeo,
      chamferBright,
      clampFastenerCount,
    );
    tClampHexInst.name = "BlanketArm_TBarHexFasteners_Instanced";
    const tClampSocketInst = new THREE.InstancedMesh(
      tClampHexSocketGeo,
      socketDark,
      clampFastenerCount,
    );
    tClampSocketInst.name = "BlanketArm_TBarHexSockets_Instanced";
    for (let i = 0; i < tClampFastenerXs.length; i++) {
      const fx = tClampFastenerXs[i];
      // Top T-bar clamp hex bolt (+Y, visible when stowed)
      writeInstTranslateFlipX(tClampHexInst, i * 2, fx, 0.00812, -boomLen - 0.0004, false);
      writeInstTranslateFlipX(tClampSocketInst, i * 2, fx, 0.00812, -boomLen - 0.0004, false);
      // Underside lock-nut hex bolt (-Y, flips UP to face camera when deployed 180° over the skillet)
      writeInstTranslateFlipX(tClampHexInst, i * 2 + 1, fx, -0.0046, -boomLen - 0.0004, true);
      writeInstTranslateFlipX(tClampSocketInst, i * 2 + 1, fx, -0.0046, -boomLen - 0.0004, true);
    }
    straightBoomGroup.add(
      finalizeInstancedMesh(tClampHexInst, true, [0, 0.0018, -boomLen, 0.118]),
      finalizeInstancedMesh(tClampSocketInst, true, [0, 0.0018, -boomLen, 0.118]),
    );

    // Flush queued perimeter screw bosses & shoulder servo horns
    flushPerimeterScrewBosses();
    flushMachinedServoHorns();
    yield { name: "blanket-arm:forearm", major: false };

    // Preserve legacy sub-group properties as clean empty identity THREE.Group children of armShoulderGroup
    // (zero claws, zero jaws, zero elbow/wrist joints; armElbowGroup marks straight-boom midpoint for hover pins)
    armElbowGroup = new THREE.Group();
    armElbowGroup.name = "BlanketArm_Elbow";
    armElbowGroup.position.set(0, boomDy * 0.52, boomDz * 0.52);
    armShoulderGroup.add(armElbowGroup);

    wristGroup = new THREE.Group();
    wristGroup.name = "BlanketArm_Wrist";
    armShoulderGroup.add(wristGroup);

    upperJawGroup = new THREE.Group();
    upperJawGroup.name = "BlanketArm_UpperJaw";
    armShoulderGroup.add(upperJawGroup);

    lowerJawGroup = new THREE.Group();
    lowerJawGroup.name = "BlanketArm_LowerJaw";
    armShoulderGroup.add(lowerJawGroup);

    g.add(armShoulderGroup);

    // 2 silhouette-tight, articulation-tracked hit proxies covering rotary turret/servo (g) and
    // the straight CNC aluminum boom + T-spreader clamp crossbar (straightBoomGroup), cleanly clear of fire-blanket (>= 2.5 mm gap)
    const armTurretHitGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.015, 16);
    armTurretHitGeo.translate(0, 0.143, armBaseZ);
    const armStanchionHitGeo = new THREE.BoxGeometry(0.056, 0.048, 0.040);
    armStanchionHitGeo.translate(0, 0.172, armBaseZ);
    addHitProxy(mergeProxyGeometries([armTurretHitGeo, armStanchionHitGeo]));

    const straightBarHitLen = boomLen - 0.012;
    const straightBarHitGeo = new THREE.BoxGeometry(0.032, 0.018, straightBarHitLen);
    straightBarHitGeo.translate(0, 0, -0.012 - straightBarHitLen * 0.5);
    const tSpreaderHitGeo = new THREE.BoxGeometry(spreaderWidth + 0.008, 0.017, 0.015);
    tSpreaderHitGeo.translate(0, 0.0015, -boomLen);
    addHitProxy(
      mergeProxyGeometries([straightBarHitGeo, tSpreaderHitGeo]),
      [0, 0, 0],
      [0, 0, 0],
      straightBoomGroup,
    );
    finish();
  }
  yield { name: "blanket-arm", major: true };

  // =========================================================================
  // PHASE 7: PRE-SPREAD 14×14″ FIBERGLASS FIRE BLANKET & RIG FINALIZATION
  // =========================================================================
  // =========================================================================
  // 14. PRE-SPREAD 14×14″ WOVEN FIBERGLASS FIRE BLANKET (`fire-blanket`)
  //     Already spread-out EN 1869 woven E-glass fiberglass sheet with stitched
  //     hem, PYRO · 14×14″ EN 1869 badge, and crimson heat-resistant corner tabs,
  //     clamped directly along the straight arm's T-spreader rail by a sleek
  //     riveted aluminum retention bar ready to swing 180° flat onto the pan fire
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("fire-blanket");
    // Full 14×14″ EN 1869 woven herringbone fiberglass sheet texture with stitched mitered overlock hem & PYRO badge
    const clothMat = useMat(baseMats.fiberglassBlanket);
    clothMat.vertexColors = true;
    clothMat.polygonOffset = false;
    clothMat.roughness = 0.94;
    clothMat.envMapIntensity = 0.36;
    if (clothMat.normalScale) {
      clothMat.normalScale.set(1.24, 1.24);
    }

    const pullTabMat = useMat(baseMats.pullTabRed);
    if (pullTabMat.normalScale) {
      pullTabMat.normalScale.set(0.76, 0.76);
    }
    pullTabMat.roughness = 0.76;
    pullTabMat.envMapIntensity = 0.60;

    const clampGasketMat = useMat(baseMats.darkAnodized);
    const stitchThreadMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#ede4d4",
        roughness: 0.86,
        metalness: 0.0,
        envMapIntensity: 0.38,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );

    const blanketHalfW = 0.114; // 228 mm full spread width matching T-spreader rail & covering Ø 223 mm skillet
    const blanketLen = 0.218; // 218 mm spread span (square 14×14″ proportion)
    const blanketZStart = -0.0012;
    const blanketBaseY = 0.0049;

    // Shared flat & taut contour evaluation emerging seamlessly from beneath the aluminum T-bar clamp
    const evalSpreadSurfaceY = (xNorm: number, uLen: number): number => {
      const flex = uLen * uLen * (3 - 2 * uLen);
      // Taut low-amplitude crown emerging dead-flat from the bolted aluminum T-bar clamp jaw
      const crown = Math.sin(uLen * Math.PI) * 0.0034 * (1 - 0.34 * xNorm * xNorm);
      // Crisp micro woven-fabric tension undulation catching studio key & kitchen firelight
      const wave =
        flex *
        (Math.cos(xNorm * Math.PI * 1.5) * 0.0013 +
          Math.sin(uLen * Math.PI * 2.1 + xNorm * 2.3) * 0.00075);
      // Subtle natural corner relaxation toward the two free outer corners
      const cornerRelax = -Math.pow(uLen, 1.9) * xNorm * xNorm * 0.0030;
      return blanketBaseY + crown + wave + cornerRelax;
    };

    // Watertight closed 3D pre-spread woven fiberglass cloth mesh with thickened stitched perimeter hem,
    // subtle vertex-color AO near the clamp bar & soft folds, and right-side-up PYRO · 14×14″ EN 1869 UVs on BOTH faces
    const createPreSpreadBlanketGeometry = (): THREE.BufferGeometry => {
      const nx = seg(24, 14);
      const ns = seg(24, 14);
      const cols = nx + 1;
      const rows = ns + 1;
      const faceVerts = cols * rows;

      // Perimeter stitched-hem wall strips: front (+Z), back (-Z), left (-X), right (+X)
      const edgeVerts = (cols * 2) * 2 + (rows * 2) * 2;
      const totalVerts = faceVerts * 2 + edgeVerts;
      const faceIndices = nx * ns * 6;
      const edgeIndices = (nx * 2 + ns * 2) * 6;
      const totalIndices = faceIndices * 2 + edgeIndices;

      const positions = new Float32Array(totalVerts * 3);
      const uvs = new Float32Array(totalVerts * 2);
      const colors = new Float32Array(totalVerts * 3);
      const indices = new Uint16Array(totalIndices);

      const topYGrid = new Float32Array(faceVerts);
      const botYGrid = new Float32Array(faceVerts);
      const aoGrid = new Float32Array(faceVerts);

      for (let is = 0; is <= ns; is++) {
        const sFrac = is / ns;
        const edgeS = Math.min(sFrac, 1 - sFrac);
        const hemMaskS = 1 - THREE.MathUtils.smoothstep(edgeS, 0.0, 0.055);
        // Subtle AO shadow right where cloth emerges from beneath the riveted aluminum retention bar
        const clampAo = THREE.MathUtils.lerp(0.84, 1.0, THREE.MathUtils.smoothstep(sFrac, 0.0, 0.09));

        for (let ix = 0; ix <= nx; ix++) {
          const xFrac = ix / nx;
          const xNorm = xFrac * 2 - 1;
          const edgeX = Math.min(xFrac, 1 - xFrac);
          const hemMaskX = 1 - THREE.MathUtils.smoothstep(edgeX, 0.0, 0.055);
          const hemMask = Math.max(hemMaskX, hemMaskS);
          const halfT = 0.0012 + hemMask * 0.00042; // 2.4 mm sheet body -> 3.24 mm folded stitched hem

          const cy = evalSpreadSurfaceY(xNorm, sFrac);
          const idx = is * cols + ix;
          topYGrid[idx] = cy + halfT;
          botYGrid[idx] = cy - halfT;
          // Gentle fold-trough AO accentuating woven fiberglass texture depth
          const waveAo = 0.965 + 0.035 * Math.cos(xNorm * Math.PI * 1.5);
          aoGrid[idx] = clampAo * waveAo;
        }
      }

      // 1) Top face (+Y outward normal — visible stowed in Hero & overhead inspection; PYRO badge right-side-up)
      for (let is = 0; is <= ns; is++) {
        const sFrac = is / ns;
        const vz = blanketZStart - sFrac * blanketLen;
        for (let ix = 0; ix <= nx; ix++) {
          const xFrac = ix / nx;
          const vx = (xFrac * 2 - 1) * blanketHalfW;
          const idx = is * cols + ix;
          const pOff = idx * 3;
          const uvOff = idx * 2;
          positions[pOff] = vx;
          positions[pOff + 1] = topYGrid[idx];
          positions[pOff + 2] = vz;
          uvs[uvOff] = xFrac;
          uvs[uvOff + 1] = sFrac;
          const ao = aoGrid[idx];
          colors[pOff] = ao;
          colors[pOff + 1] = ao;
          colors[pOff + 2] = ao;
        }
      }

      // 2) Bottom face (-Y outward normal — flips UP to become the top face over the skillet at 180°; PYRO badge right-side-up)
      const botBase = faceVerts;
      for (let is = 0; is <= ns; is++) {
        const sFrac = is / ns;
        const vz = blanketZStart - sFrac * blanketLen;
        for (let ix = 0; ix <= nx; ix++) {
          const xFrac = ix / nx;
          const vx = (xFrac * 2 - 1) * blanketHalfW;
          const idx = is * cols + ix;
          const vIdx = botBase + idx;
          const pOff = vIdx * 3;
          const uvOff = vIdx * 2;
          positions[pOff] = vx;
          positions[pOff + 1] = botYGrid[idx];
          positions[pOff + 2] = vz;
          uvs[uvOff] = 1 - xFrac;
          uvs[uvOff + 1] = sFrac;
          const ao = aoGrid[idx];
          colors[pOff] = ao;
          colors[pOff + 1] = ao;
          colors[pOff + 2] = ao;
        }
      }

      let iOff = 0;
      // Top face triangles: T_x × T_s = (+1,0,0) × (0,0,-1) = +Y (outward)
      for (let is = 0; is < ns; is++) {
        for (let ix = 0; ix < nx; ix++) {
          const a = is * cols + ix;
          const b = a + 1;
          const c = a + cols + 1;
          const d = a + cols;
          indices[iOff++] = a;
          indices[iOff++] = b;
          indices[iOff++] = c;
          indices[iOff++] = a;
          indices[iOff++] = c;
          indices[iOff++] = d;
        }
      }
      // Bottom face triangles: reversed winding for -Y (outward)
      for (let is = 0; is < ns; is++) {
        for (let ix = 0; ix < nx; ix++) {
          const a = botBase + is * cols + ix;
          const b = a + 1;
          const c = a + cols + 1;
          const d = a + cols;
          indices[iOff++] = a;
          indices[iOff++] = c;
          indices[iOff++] = b;
          indices[iOff++] = a;
          indices[iOff++] = d;
          indices[iOff++] = c;
        }
      }

      // 3) Four watertight stitched perimeter hem edge walls with guaranteed outward normals
      let vCursor = faceVerts * 2;
      const emitHemWall = (
        count: number,
        sample: (k: number) => {
          x: number;
          yTop: number;
          yBot: number;
          z: number;
          u: number;
          ao: number;
        },
        flipWinding: boolean,
      ) => {
        const wallBase = vCursor;
        for (let k = 0; k < count; k++) {
          const s = sample(k);
          const topOff = vCursor * 3;
          const topUv = vCursor * 2;
          positions[topOff] = s.x;
          positions[topOff + 1] = s.yTop;
          positions[topOff + 2] = s.z;
          uvs[topUv] = s.u;
          uvs[topUv + 1] = 0.012;
          colors[topOff] = s.ao;
          colors[topOff + 1] = s.ao;
          colors[topOff + 2] = s.ao;
          vCursor++;

          const botOff = vCursor * 3;
          const botUv = vCursor * 2;
          positions[botOff] = s.x;
          positions[botOff + 1] = s.yBot;
          positions[botOff + 2] = s.z;
          uvs[botUv] = s.u;
          uvs[botUv + 1] = 0.024;
          colors[botOff] = s.ao * 0.94;
          colors[botOff + 1] = s.ao * 0.94;
          colors[botOff + 2] = s.ao * 0.94;
          vCursor++;
        }
        for (let k = 0; k < count - 1; k++) {
          const t0 = wallBase + k * 2;
          const b0 = t0 + 1;
          const t1 = t0 + 2;
          const b1 = t0 + 3;
          if (!flipWinding) {
            indices[iOff++] = t0;
            indices[iOff++] = b0;
            indices[iOff++] = t1;
            indices[iOff++] = t1;
            indices[iOff++] = b0;
            indices[iOff++] = b1;
          } else {
            indices[iOff++] = t0;
            indices[iOff++] = t1;
            indices[iOff++] = b0;
            indices[iOff++] = t1;
            indices[iOff++] = b1;
            indices[iOff++] = b0;
          }
        }
      };

      // Clamp edge (+Z normal)
      emitHemWall(
        cols,
        (ix) => {
          const idx = ix;
          return {
            x: ((ix / nx) * 2 - 1) * blanketHalfW,
            yTop: topYGrid[idx],
            yBot: botYGrid[idx],
            z: blanketZStart,
            u: ix / nx,
            ao: aoGrid[idx],
          };
        },
        true,
      );
      // Far free hem edge (-Z normal)
      emitHemWall(
        cols,
        (ix) => {
          const idx = ns * cols + ix;
          return {
            x: ((ix / nx) * 2 - 1) * blanketHalfW,
            yTop: topYGrid[idx],
            yBot: botYGrid[idx],
            z: blanketZStart - blanketLen,
            u: ix / nx,
            ao: aoGrid[idx],
          };
        },
        false,
      );
      // Left edge (-X normal)
      emitHemWall(
        rows,
        (is) => {
          const idx = is * cols;
          return {
            x: -blanketHalfW,
            yTop: topYGrid[idx],
            yBot: botYGrid[idx],
            z: blanketZStart - (is / ns) * blanketLen,
            u: is / ns,
            ao: aoGrid[idx],
          };
        },
        false,
      );
      // Right edge (+X normal)
      emitHemWall(
        rows,
        (is) => {
          const idx = is * cols + nx;
          return {
            x: blanketHalfW,
            yTop: topYGrid[idx],
            yBot: botYGrid[idx],
            z: blanketZStart - (is / ns) * blanketLen,
            u: is / ns,
            ao: aoGrid[idx],
          };
        },
        true,
      );

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.setIndex(new THREE.BufferAttribute(indices, 1));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      return geo;
    };

    // Pivot sits aligned with the straight arm's T-spreader centerline (0, BLANKET_STOWED_Y, BLANKET_STOWED_Z).
    // Stowed blanketPivotGroup.rotation.x = 1.24 is cancelled by blanketPackGroup.rotation.x = -1.24 so net stowed
    // orientation = 0 rad and adding +shoulderX swings the attached spread blanket 1:1 with armShoulderGroup (0 -> +Math.PI).
    const boomElevRad = Math.atan2(SHOULDER_TO_ELBOW_DY, -SHOULDER_TO_ELBOW_DZ);
    blanketPivotGroup = new THREE.Group();
    blanketPivotGroup.name = "FireBlanket_Pivot";
    blanketPivotGroup.position.set(0, BLANKET_STOWED_Y, BLANKET_STOWED_Z);
    blanketPivotGroup.rotation.x = 1.24;

    const blanketPackGroup = new THREE.Group();
    blanketPackGroup.name = "FireBlanket_PackOrientation";
    blanketPackGroup.rotation.x = -1.24;
    blanketPivotGroup.add(blanketPackGroup);

    const blanketMountGroup = new THREE.Group();
    blanketMountGroup.name = "FireBlanket_SpreadMount";
    blanketMountGroup.rotation.x = boomElevRad;
    blanketPackGroup.add(blanketMountGroup);

    // Reinforced dark heat-resistant Nomex binding collar & lock-stitch seam where the woven fiberglass sheet exits the aluminum T-bar clamp
    const clampGasket = new THREE.Mesh(
      sharedRoundedBox(0.226, 0.0029, 0.0032, 0.00042, 1),
      clampGasketMat,
    );
    clampGasket.name = "FireBlanket_NomexEdgeBinding";
    clampGasket.position.set(0, 0.0049, -0.0068);
    clampGasket.userData.noShadow = true;
    blanketMountGroup.add(clampGasket);

    const clampSeamStitch = new THREE.Mesh(
      sharedRoundedBox(0.222, 0.00042, 0.00062, 0.00014, 1),
      stitchThreadMat,
    );
    clampSeamStitch.position.set(0, 0.00642, -0.0072);
    clampSeamStitch.userData.noShadow = true;
    blanketMountGroup.add(clampSeamStitch);

    // Primary pre-spread 14×14″ woven fiberglass fire blanket mesh (cached & shared)
    const spreadBlanketGeo = useSharedGeo("fire-blanket-spread-v2", createPreSpreadBlanketGeometry);
    blanketMesh = new THREE.Mesh(spreadBlanketGeo, clothMat);
    blanketMesh.name = "PreSpread_FireBlanket_Cloth";
    blanketMountGroup.add(blanketMesh);

    blanketCenterAnchor = new THREE.Object3D();
    blanketCenterAnchor.name = "Anchor_fire-blanket-center";
    blanketCenterAnchor.position.set(0, 0.008, blanketZStart - blanketLen * 0.5);
    blanketMountGroup.add(blanketCenterAnchor);
    yield { name: "fire-blanket:cloth", major: false, heavy: true };

    // Shared bar-tack box stitch & reinforced pull-tab hem collar geometries reused across both crimson corner tabs
    const strapHalfW = 0.0072; // 14.4 mm woven crimson heat-resistant Nomex corner tab width
    const strapHalfT = 0.00085;
    const stitchBarGeo = useSharedGeo("corner-tab-stitch-bar-v1", () =>
      createRoundedBoxGeometry(strapHalfW * 1.46, strapHalfT * 2.55, 0.00062, 0.00018, 1, mobile),
    );
    const hemCollarGeo = useSharedGeo("corner-tab-hem-collar-v1", () =>
      createRoundedBoxGeometry(strapHalfW * 1.94, strapHalfT * 2.65, 0.0054, 0.00045, 1, mobile),
    );
    const hemStitchGeo = useSharedGeo("corner-tab-hem-stitch-v1", () =>
      createRoundedBoxGeometry(strapHalfW * 1.52, strapHalfT * 2.88, 0.00058, 0.00016, 1, mobile),
    );

    // Sculpted woven herringbone crimson heat-resistant corner pull tab anchored cleanly to the far outer blanket hem
    const buildCrimsonCornerTab = (
      cacheKey: string,
      cornerX: number,
      splayX: number,
      tabLen: number,
    ): THREE.Group => {
      const tabGroup = new THREE.Group();
      const xNorm = THREE.MathUtils.clamp(cornerX / blanketHalfW, -1, 1);
      const anchorY = evalSpreadSurfaceY(xNorm, 0.985);
      const anchorZ = blanketZStart - blanketLen + 0.004;
      const lengthSegs = seg(14, 8);
      const profileSegs = seg(8, 6);

      // Gentle outward continuation from the stitched corner hem with subtle organic corner softness
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(cornerX, anchorY, anchorZ),
          new THREE.Vector3(cornerX + splayX * 0.25, anchorY - 0.0008, anchorZ - tabLen * 0.32),
          new THREE.Vector3(cornerX + splayX * 0.65, anchorY - 0.0024, anchorZ - tabLen * 0.68),
          new THREE.Vector3(cornerX + splayX, anchorY - 0.0042, anchorZ - tabLen),
        ],
        false,
        "catmullrom",
        0.5,
      );

      const tabGeo = useSharedGeo(cacheKey, () => {
        const ringCols = profileSegs + 1;
        const ringRows = lengthSegs + 1;
        const positions = new Float32Array(ringRows * ringCols * 3);
        const uvs = new Float32Array(ringRows * ringCols * 2);
        const indices = new Uint16Array(lengthSegs * profileSegs * 6);

        const pt = _scratchVecA;
        const tan = _scratchVecB;
        const lateral = _scratchVecC;
        const normal = _scratchVecD;

        let pIdx = 0;
        let uvIdx = 0;
        for (let i = 0; i <= lengthSegs; i++) {
          const u = i / lengthSegs;
          curve.getPoint(u, pt);
          curve.getTangent(u, tan).normalize();

          lateral.set(1, 0, 0).addScaledVector(tan, -tan.x).normalize();
          normal.crossVectors(lateral, tan).normalize();

          const tipT = THREE.MathUtils.clamp((u - 0.90) / 0.10, 0, 1);
          const smoothTip = tipT * tipT * (3 - 2 * tipT);
          const tipScaleW = 1 - 0.15 * smoothTip;
          const tipScaleT = 1 - 0.85 * smoothTip;

          for (let j = 0; j <= profileSegs; j++) {
            const theta = (j / profileSegs) * Math.PI * 2;
            const ca = Math.cos(theta);
            const sa = Math.sin(theta);
            const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * strapHalfW * tipScaleW;
            const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.82) * strapHalfT * tipScaleT;

            positions[pIdx++] = pt.x + lateral.x * sx + normal.x * sy;
            positions[pIdx++] = pt.y + lateral.y * sx + normal.y * sy;
            positions[pIdx++] = pt.z + lateral.z * sx + normal.z * sy;

            uvs[uvIdx++] = j / profileSegs;
            uvs[uvIdx++] = u;
          }
        }

        let iIdx = 0;
        for (let i = 0; i < lengthSegs; i++) {
          const row = i * ringCols;
          const nextRow = (i + 1) * ringCols;
          for (let j = 0; j < profileSegs; j++) {
            const a = row + j;
            const b = nextRow + j;
            const c = nextRow + j + 1;
            const d = row + j + 1;
            indices[iIdx++] = a;
            indices[iIdx++] = b;
            indices[iIdx++] = d;
            indices[iIdx++] = b;
            indices[iIdx++] = c;
            indices[iIdx++] = d;
          }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
        geo.setIndex(new THREE.BufferAttribute(indices, 1));
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
        return geo;
      });

      const anchorLocal: [number, number, number] = [cornerX, anchorY, anchorZ];
      const strapMesh = new THREE.Mesh(tabGeo, pullTabMat);
      strapMesh.name = "FireBlanket_WovenCrimsonPullStrap";
      strapMesh.userData.strapAnchorLocal = anchorLocal;

      const addTabFrameFeature = (uSample: number, build: (frame: THREE.Group) => void) => {
        curve.getPoint(uSample, _scratchVecA);
        curve.getTangent(uSample, _scratchVecB).normalize();
        _scratchVecC.set(1, 0, 0).addScaledVector(_scratchVecB, -_scratchVecB.x).normalize();
        _scratchVecD.crossVectors(_scratchVecC, _scratchVecB).normalize();
        const frame = new THREE.Group();
        frame.position.copy(_scratchVecA);
        // Basis: X = lateral, Y = normal (tab thickness), Z = tangent (along tab)
        _scratchMat4.makeBasis(_scratchVecC, _scratchVecD, _scratchVecB);
        frame.quaternion.setFromRotationMatrix(_scratchMat4);
        build(frame);
        strapMesh.add(frame);
      };

      // Warm-ivory bar-tack anchor stitches locking tab onto stitched blanket hem
      addTabFrameFeature(0.18, (frame) => {
        for (const dz of [-0.0014, 0.0014]) {
          const stitch = new THREE.Mesh(stitchBarGeo, stitchThreadMat);
          stitch.position.set(0, 0, dz);
          stitch.userData.noShadow = true;
          frame.add(stitch);
        }
      });

      // Reinforced folded outer quick-pull hem collar + contrasting bar-tack stitch
      addTabFrameFeature(0.84, (frame) => {
        const collar = new THREE.Mesh(hemCollarGeo, pullTabMat);
        collar.userData.noShadow = true;
        frame.add(collar);

        const stitch = new THREE.Mesh(hemStitchGeo, stitchThreadMat);
        stitch.position.set(0, 0, -0.0018);
        stitch.userData.noShadow = true;
        frame.add(stitch);
      });

      tabGroup.userData.strapAnchorLocal = anchorLocal;
      tabGroup.add(strapMesh);
      pullTabStrapRefs.push({
        strapMesh,
        phase: cornerX < 0 ? 0 : 1.15,
        sign: cornerX < 0 ? -1 : 1,
      });

      return tabGroup;
    };

    blanketMountGroup.add(buildCrimsonCornerTab("fire-blanket-corner-tab-L-v2", -0.088, -0.0045, 0.032));
    yield { name: "fire-blanket:strap-left", major: false };
    blanketMountGroup.add(buildCrimsonCornerTab("fire-blanket-corner-tab-R-v2", 0.088, 0.0045, 0.032));

    g.add(blanketPivotGroup);

    // Silhouette-tight hit proxy on blanketMountGroup tracking the pre-spread blanket & crimson corner tabs
    // Starts cleanly at z = -0.010 (>= 2.5 mm behind blanket-arm's T-spreader hit proxy ending at z = -0.0075 -> zero overlap!)
    addHitProxy(
      new THREE.BoxGeometry(blanketHalfW * 2 + 0.008, 0.022, blanketLen + 0.022),
      [0, 0.007, -0.010 - (blanketLen + 0.022) * 0.5],
      [0, 0, 0],
      blanketMountGroup,
    );
    finish();
  }
  yield { name: "fire-blanket:straps", major: false };

  // Order component rigs to match ROBOT_COMPONENTS canonical ordering and verify completeness
  const rigById = new Map(components.map((rig) => [rig.meta.id, rig]));
  const orderedComponents: ComponentRig[] = ROBOT_COMPONENTS.map((meta) => {
    const rig = rigById.get(meta.id);
    if (!rig) {
      throw new Error(
        `Component "${meta.id}" was not registered in buildFreenovePyroBot()`,
      );
    }
    return rig;
  });

  // Exact per-instance live world anchor resolver for multi-instance hardware parts
  // (`rubber-wheels`, `tt-motors`, `brass-standoffs`) with clean fallback to each component's canonical anchor
  const resolveHitAnchor = (
    componentId: string,
    hitObject: THREE.Object3D | null,
    outWorld: THREE.Vector3,
  ): boolean => {
    if (isDisposed) return false;
    if (hitObject) {
      let instanceSet: Set<THREE.Object3D> | null = null;
      if (componentId === "rubber-wheels") {
        instanceSet = wheelPivotSet;
      } else if (componentId === "tt-motors") {
        instanceSet = motorGroupSet;
      } else if (componentId === "brass-standoffs") {
        instanceSet = standoffInstanceSet;
      }
      if (instanceSet && instanceSet.size > 0) {
        let cur: THREE.Object3D | null = hitObject;
        while (cur && cur !== root) {
          if (instanceSet.has(cur)) {
            cur.updateWorldMatrix(true, false);
            cur.getWorldPosition(outWorld);
            return true;
          }
          cur = cur.parent;
        }
      }
    }
    if (componentId === "fire-blanket" && blanketPivotGroup?.visible && blanketCenterAnchor) {
      blanketCenterAnchor.updateWorldMatrix(true, false);
      blanketCenterAnchor.getWorldPosition(outWorld);
      return true;
    }
    if (componentId === "blanket-arm" && armElbowGroup) {
      armElbowGroup.updateWorldMatrix(true, false);
      armElbowGroup.getWorldPosition(outWorld);
      return true;
    }
    const rig = rigById.get(componentId);
    if (!rig) return false;
    rig.anchor.updateWorldMatrix(true, false);
    rig.anchor.getWorldPosition(outWorld);
    return true;
  };

  // Exploded signal-bus anchor registry covering all 8 buses (9 connected modules)
  const EXPLODED_SIGNAL_ANCHOR_IDS = [
    "battery-pack",
    "freenove-shield",
    "ai-camera",
    "arduino-uno-q",
    "ultrasonic-head",
    "blanket-arm",
    "manual-stop",
    "tt-motors",
    "led-and-ir",
  ] as const;

  const explodedAnchorRigs = new Map<string, ComponentRig>();
  for (const id of EXPLODED_SIGNAL_ANCHOR_IDS) {
    const rig = rigById.get(id);
    if (rig) {
      explodedAnchorRigs.set(id, rig);
    }
  }

  // Live root-local anchor resolver walking nested pivotGroup / horology axle ancestors up to root
  const anchorWalkStack: THREE.Object3D[] = [];
  const getComponentAnchorPos: ComponentAnchorGetter = (
    id,
    out,
    localOffset,
  ) => {
    const anchorNode =
      extraAnchors.get(id) ??
      explodedAnchorRigs.get(id)?.anchor ??
      rigById.get(id)?.anchor;
    if (!anchorNode) return false;
    anchorWalkStack.length = 0;
    let cur: THREE.Object3D | null = anchorNode;
    while (cur && cur !== root) {
      anchorWalkStack.push(cur);
      cur = cur.parent;
    }
    if (localOffset) {
      out.copy(localOffset);
    } else {
      out.set(0, 0, 0);
    }
    for (let i = 0; i < anchorWalkStack.length; i++) {
      const node = anchorWalkStack[i];
      node.updateMatrix();
      out.applyMatrix4(node.matrix);
    }
    return true;
  };

  const updateExplodedSignalFlow = (
    elapsed: number,
    enabled: boolean,
    explodeProgress: number,
    highlightedBus?: SignalBusHighlight,
    wifiActive?: boolean,
    revealProgress?: number,
    drawProgress?: number,
  ) => {
    if (isDisposed) return;
    if (typeof revealProgress === "number" && Number.isFinite(revealProgress)) {
      dataFlowReveal = THREE.MathUtils.clamp(revealProgress, 0, 1);
    } else if (typeof drawProgress === "number" && Number.isFinite(drawProgress)) {
      dataFlowReveal = THREE.MathUtils.clamp(drawProgress, 0, 1);
    }
    const clampedDraw =
      typeof drawProgress === "number" && Number.isFinite(drawProgress)
        ? THREE.MathUtils.clamp(drawProgress, 0, 1)
        : undefined;
    const effectiveReveal =
      clampedDraw !== undefined ? Math.min(dataFlowReveal, clampedDraw) : dataFlowReveal;
    const isSignalActive = enabled && explodeProgress > 0.14 && effectiveReveal > 0.002;
    if (!isSignalActive && !activeHarness?.isExplodedSignalsBuilt()) {
      explodedSignalGroup.visible = false;
      return;
    }
    if (!activeHarness) {
      if (!ensureWiringHarness(true)) {
        explodedSignalGroup.visible = false;
        return;
      }
    } else if (isSignalActive && !activeHarness.isExplodedSignalsBuilt()) {
      activeHarness.ensureExplodedSignals();
    }
    rawUpdateExplodedSignalFlow(
      elapsed,
      enabled,
      explodeProgress,
      getComponentAnchorPos,
      highlightedBus,
      wifiActive,
      effectiveReveal,
    );
  };

  // Live multi-mode UNO Q 8×13 LED matrix updater (canvas + 104 instanced proud dots + diffuser + glow sprite)
  const UNO_CHECKMARK: readonly string[] = [
    ".............",
    ".........##..",
    "........###..",
    ".......###...",
    "..##..###....",
    "..######.....",
    "...####......",
    "....##.......",
  ];
  const UNO_ESTOP_X: readonly string[] = [
    "..##.....##..",
    "...##...##...",
    "....##.##....",
    ".....###.....",
    ".....###.....",
    "....##.##....",
    "...##...##...",
    "..##.....##..",
  ];
  const UNO_FLAME_FRAMES: readonly (readonly string[])[] = [
    [
      "......1......",
      ".....111.....",
      "....11211....",
      "...1122211...",
      "...1223221...",
      "...1233321...",
      "....12221....",
      ".....111.....",
    ],
    [
      ".....1.......",
      ".....111.....",
      "....12211....",
      "...1122211...",
      "...1233221...",
      "...1233321...",
      "....12221....",
      ".....111.....",
    ],
    [
      "......1......",
      ".....111.....",
      "....11211....",
      "...1122211...",
      "...1223221...",
      "...1233321...",
      "....12221....",
      ".....111.....",
    ],
    [
      ".......1.....",
      ".....111.....",
      "....11221....",
      "...1122211...",
      "...1223321...",
      "...1233321...",
      "....12221....",
      ".....111.....",
    ],
  ];
  const tmpDotColor = new THREE.Color();
  const unoLedMintColor = new THREE.Color("#6ee7b7");
  const unoLedHotColor = new THREE.Color("#fde047");
  // Hue-preserving brightness boost: clamps max RGB channel <= 1.0 so toneMapped:false never clips into cyan/yellow shift
  const setHuePreservingDotColor = (hex: string, scale: number) => {
    tmpDotColor.set(hex);
    const maxCh = Math.max(tmpDotColor.r, tmpDotColor.g, tmpDotColor.b, 1e-4);
    const safeScale = Math.min(scale, 1.0 / maxCh);
    tmpDotColor.multiplyScalar(safeScale);
  };
  let lastDotMode: UnoMatrixMode | null = null;
  let lastDotTime = -Infinity;
  let lastReducedMotion = prefersReducedMotion;

  const setLiveLedIntensity = (key: string, intensity: number) => {
    const rec = liveLedRecords.get(key);
    if (!rec) return;
    rec.baseEmissiveIntensity = intensity;
    rec.mat.emissiveIntensity = intensity;
  };

  // Smooth 60 fps quiet-instrument breathing heartbeat on the UNO Q status LED (`unoHeartbeatGreen`)
  // (zero per-frame allocations, soft dual-lobe physiological envelope, reduced-motion safe)
  const updateUnoHeartbeatLed = (mode: UnoMatrixMode, time: number) => {
    if (!unoStatusLed) return;
    if (mode === "estop") {
      unoStatusLed.emissive.setHex(0xdc2626);
      unoStatusLed.color.setHex(0xf87171);
      unoStatusLed.emissiveIntensity = 0.35;
      return;
    }
    const isAlert = mode === "alert";
    const isExtinguished = mode === "extinguished";
    if (prefersReducedMotion) {
      unoStatusLed.emissive.setHex(isAlert ? 0xf97316 : 0x10b981);
      unoStatusLed.color.setHex(isAlert ? 0xfdba74 : 0x34d399);
      unoStatusLed.emissiveIntensity = isAlert ? 1.55 : isExtinguished ? 1.35 : 1.15;
      return;
    }
    if (isExtinguished) {
      // Serene slow-breathing emerald confirmation after blanket suppression
      const phase = ((time / 3.2) % 1 + 1) % 1;
      const calm = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
      unoStatusLed.emissive.setHex(0x059669).lerp(unoLedMintColor, 0.28 + calm * 0.24);
      unoStatusLed.color.setHex(0x10b981).lerp(unoLedMintColor, 0.24 + calm * 0.22);
      unoStatusLed.emissiveIntensity = 1.05 + calm * 0.43;
      return;
    }
    const period = isAlert ? 1.25 : 2.4;
    const phase = ((time / period) % 1 + 1) % 1;
    const breath = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    const s1 = Math.exp(-Math.pow((phase - 0.24) / (isAlert ? 0.085 : 0.105), 2));
    const s2 =
      Math.exp(-Math.pow((phase - 0.44) / (isAlert ? 0.115 : 0.145), 2)) *
      (isAlert ? 0.60 : 0.50);
    const envelope = Math.min(1, breath * 0.36 + Math.max(s1, s2) * 0.68);
    // Smoothstep shoulder keeps modulation gentle without harsh strobe peaks
    const pulse = envelope * envelope * (3 - 2 * envelope);
    if (isAlert) {
      unoStatusLed.emissive.setHex(0xea580c).lerp(unoLedHotColor, pulse * 0.48);
      unoStatusLed.color.setHex(0xff6a1a).lerp(unoLedHotColor, pulse * 0.38);
      unoStatusLed.emissiveIntensity = 0.95 + pulse * 1.03;
    } else {
      unoStatusLed.emissive.setHex(0x059669).lerp(unoLedMintColor, pulse * 0.38);
      unoStatusLed.color.setHex(0x10b981).lerp(unoLedMintColor, pulse * 0.34);
      unoStatusLed.emissiveIntensity = 0.72 + pulse * 0.96;
    }
  };

  // Gentle 60 fps idle micro-tension & opposing woven-webbing micro-torsion on the two crimson pull-tabs
  // Composes orthogonally (rotation.y + Poisson-conserving anchor-centered scale) with PyroBotExperience's pendulum rotation.x/z
  const updatePullTabMicroTension = (mode: UnoMatrixMode, time: number) => {
    if (pullTabStrapRefs.length === 0) return;
    const calm = prefersReducedMotion || mode === "estop";
    for (let i = 0; i < pullTabStrapRefs.length; i++) {
      const ref = pullTabStrapRefs[i];
      const host = ref.strapMesh.parent;
      if (!host) continue;
      const isPendulumPivot = host.name.startsWith("FireBlanket_StrapPendulumPivot_");
      if (calm) {
        if (isPendulumPivot) {
          host.rotation.y = 0;
          host.scale.set(1, 1, 1);
        } else {
          ref.strapMesh.rotation.y = 0;
        }
        continue;
      }
      const tensionWave =
        0.5 +
        0.34 * Math.sin(time * 1.18 + ref.phase) +
        0.16 * Math.sin(time * 2.15 + ref.phase * 1.6);
      const twist =
        ref.sign *
        (Math.sin(time * 0.78 + ref.phase) * 0.014 +
          Math.cos(time * 1.42 + ref.phase * 1.4) * 0.005);
      if (isPendulumPivot) {
        const stretch = 0.006 * tensionWave;
        const lateralContract = 1 - stretch * 0.25;
        host.rotation.y = twist;
        host.scale.set(lateralContract, 1 + stretch, lateralContract);
      } else {
        ref.strapMesh.rotation.y = twist;
      }
    }
  };

  const updateLiveStatusLeds = (mode: UnoMatrixMode, time: number) => {
    if (mode === "estop") {
      setLiveLedIntensity("shield-pwr", 0.34);
      setLiveLedIntensity("shield-tx", 0.14);
      setLiveLedIntensity("uno-pwr", 0.36);
      setLiveLedIntensity("uno-tx", 0.14);
      setLiveLedIntensity("uno-rx", 0.12);
      setLiveLedIntensity("camera-status", 0.28);
      return;
    }

    if (prefersReducedMotion) {
      // Calm, static precision-instrument illumination under prefers-reduced-motion: reduce
      setLiveLedIntensity("shield-pwr", 1.65);
      setLiveLedIntensity("shield-tx", 1.35);
      setLiveLedIntensity("uno-pwr", 1.65);
      setLiveLedIntensity("uno-tx", 1.25);
      setLiveLedIntensity("uno-rx", 0.95);
      setLiveLedIntensity("camera-status", 1.25);
      return;
    }

    const isAlert = mode === "alert";
    const pwrBreath = 0.5 + 0.5 * Math.sin(time * 2.4);
    const txRate = isAlert ? 7.4 : 3.8;
    const rxRate = isAlert ? 6.2 : 2.9;
    const txBlip = Math.pow(0.5 + 0.5 * Math.sin(time * txRate + 0.35), 5);
    const rxBlip = Math.pow(0.5 + 0.5 * Math.sin(time * rxRate + 1.85), 7);
    const camBreath = 0.5 + 0.5 * Math.sin(time * (isAlert ? 5.0 : 2.1));

    setLiveLedIntensity("shield-pwr", 1.52 + pwrBreath * 0.28);
    setLiveLedIntensity("shield-tx", 0.88 + txBlip * 0.96);
    setLiveLedIntensity("uno-pwr", 1.56 + pwrBreath * 0.22);
    setLiveLedIntensity("uno-tx", 0.82 + txBlip * 1.04);
    setLiveLedIntensity("uno-rx", 0.64 + rxBlip * 0.86);
    setLiveLedIntensity("camera-status", 1.12 + camBreath * 0.34);
  };

  const syncUnoMatrixVisuals = (
    mode: UnoMatrixMode,
    time: number,
    skipCanvasRedraw = false,
  ) => {
    const effectiveTime = prefersReducedMotion ? 0 : time;
    // Drive silky 60 fps UNO Q status heartbeat & blanket pull-tab micro-tension before the 15 fps dot-matrix throttle
    updateUnoHeartbeatLed(mode, effectiveTime);
    updatePullTabMicroTension(mode, effectiveTime);

    if (!skipCanvasRedraw) {
      baseMats.unoMatrixDisplay.update(mode, effectiveTime);
    }

    if (
      mode === lastDotMode &&
      prefersReducedMotion === lastReducedMotion &&
      (prefersReducedMotion || Math.abs(time - lastDotTime) < 1 / 15)
    ) {
      return;
    }
    lastDotMode = mode;
    lastDotTime = time;
    lastReducedMotion = prefersReducedMotion;

    updateLiveStatusLeds(mode, effectiveTime);

    if (mode === "extinguished") {
      const pulse = 1.38 + 0.12 * Math.sin(effectiveTime * 2.6);
      const borderPulse = 0.54 + 0.08 * Math.sin(effectiveTime * 2.6);
      if (ledDotsMesh || sideLedDotsMesh) {
        let idx = 0;
        for (let r = 0; r < 8; r++) {
          const rowStr = UNO_CHECKMARK[r];
          for (let c = 0; c < 13; c++) {
            const isCheck = rowStr[c] === "#";
            const isBorder = r === 0 || r === 7 || c === 0 || c === 12;
            if (isCheck) {
              const isCore =
                r > 0 &&
                r < 7 &&
                c > 0 &&
                c < 12 &&
                (UNO_CHECKMARK[r - 1][c] === "#" || UNO_CHECKMARK[r + 1][c] === "#") &&
                (rowStr[c - 1] === "#" || rowStr[c + 1] === "#");
              setHuePreservingDotColor(isCore ? "#d1fae5" : "#34d399", pulse);
            } else if (isBorder) {
              setHuePreservingDotColor("#10b981", borderPulse);
            } else {
              tmpDotColor.set("#051610");
            }
            if (ledDotsMesh) ledDotsMesh.setColorAt(idx, tmpDotColor);
            if (sideLedDotsMesh) sideLedDotsMesh.setColorAt(idx, tmpDotColor);
            idx++;
          }
        }
        if (ledDotsMesh?.instanceColor) {
          ledDotsMesh.instanceColor.needsUpdate = true;
        }
        if (sideLedDotsMesh?.instanceColor) {
          sideLedDotsMesh.instanceColor.needsUpdate = true;
        }
      }
      if (cobaltDiffuserMat) {
        cobaltDiffuserMat.color.set("#22d38a");
        cobaltDiffuserMat.emissive.set("#10b981");
        cobaltDiffuserMat.emissiveIntensity = 0.22;
        cobaltDiffuserMat.opacity = 0.09;
      }
      if (glowSpriteMat) {
        glowSpriteMat.color.set("#22d38a");
        glowSpriteMat.opacity = 0.34;
      }
      if (sideGlowSpriteMat) {
        sideGlowSpriteMat.color.set("#22d38a");
        sideGlowSpriteMat.opacity = 0.24;
      }
      if (deckSheenMat) {
        deckSheenMat.color.set("#22d38a");
        deckSheenBaseOpacity = 0.64 + 0.04 * Math.sin(effectiveTime * 2.6);
        deckSheenMat.opacity = deckSheenBaseOpacity * (1 - xrayCurrent * 0.88);
      }
    } else if (mode === "alert") {
      const flameGrid =
        UNO_FLAME_FRAMES[
          Math.floor(Math.max(0, effectiveTime) * 8) % UNO_FLAME_FRAMES.length
        ];
      const shimmer = 0.92 + 0.12 * Math.sin(effectiveTime * 11.0);
      if (ledDotsMesh || sideLedDotsMesh) {
        let idx = 0;
        for (let r = 0; r < 8; r++) {
          const rowStr = flameGrid[r];
          for (let c = 0; c < 13; c++) {
            const ch = rowStr[c];
            if (ch === "3") {
              setHuePreservingDotColor("#fbbf24", 1.16 * shimmer);
            } else if (ch === "2") {
              setHuePreservingDotColor("#f97316", 1.22 * shimmer);
            } else if (ch === "1") {
              setHuePreservingDotColor("#ef4444", 1.18 * shimmer);
            } else {
              tmpDotColor.set("#140806");
            }
            if (ledDotsMesh) ledDotsMesh.setColorAt(idx, tmpDotColor);
            if (sideLedDotsMesh) sideLedDotsMesh.setColorAt(idx, tmpDotColor);
            idx++;
          }
        }
        if (ledDotsMesh?.instanceColor) {
          ledDotsMesh.instanceColor.needsUpdate = true;
        }
        if (sideLedDotsMesh?.instanceColor) {
          sideLedDotsMesh.instanceColor.needsUpdate = true;
        }
      }
      if (cobaltDiffuserMat) {
        cobaltDiffuserMat.color.set("#f97316");
        cobaltDiffuserMat.emissive.set("#ef4444");
        cobaltDiffuserMat.emissiveIntensity =
          0.22 + 0.05 * Math.sin(effectiveTime * 8.0);
        cobaltDiffuserMat.opacity = 0.09;
      }
      if (glowSpriteMat) {
        glowSpriteMat.color.set("#f97316");
        glowSpriteMat.opacity = 0.32 + 0.08 * Math.sin(effectiveTime * 8.0);
      }
      if (sideGlowSpriteMat) {
        sideGlowSpriteMat.color.set("#f97316");
        sideGlowSpriteMat.opacity = 0.16 + 0.04 * Math.sin(effectiveTime * 8.0);
      }
      if (deckSheenMat) {
        deckSheenMat.color.set("#f97316");
        deckSheenBaseOpacity = 0.34 + 0.08 * Math.sin(effectiveTime * 8.0);
        deckSheenMat.opacity = deckSheenBaseOpacity * (1 - xrayCurrent * 0.88);
      }
    } else if (mode === "estop") {
      const pulse = 1.18 + 0.28 * Math.abs(Math.sin(effectiveTime * 4.5));
      if (ledDotsMesh || sideLedDotsMesh) {
        let idx = 0;
        for (let r = 0; r < 8; r++) {
          const rowStr = UNO_ESTOP_X[r];
          for (let c = 0; c < 13; c++) {
            if (rowStr[c] === "#") {
              setHuePreservingDotColor("#dc2626", pulse);
            } else {
              tmpDotColor.set("#140609");
            }
            if (ledDotsMesh) ledDotsMesh.setColorAt(idx, tmpDotColor);
            if (sideLedDotsMesh) sideLedDotsMesh.setColorAt(idx, tmpDotColor);
            idx++;
          }
        }
        if (ledDotsMesh?.instanceColor) {
          ledDotsMesh.instanceColor.needsUpdate = true;
        }
        if (sideLedDotsMesh?.instanceColor) {
          sideLedDotsMesh.instanceColor.needsUpdate = true;
        }
      }
      if (cobaltDiffuserMat) {
        cobaltDiffuserMat.color.set("#dc2626");
        cobaltDiffuserMat.emissive.set("#b91c1c");
        cobaltDiffuserMat.emissiveIntensity =
          0.22 + 0.06 * Math.abs(Math.sin(effectiveTime * 4.5));
        cobaltDiffuserMat.opacity = 0.09;
      }
      if (glowSpriteMat) {
        glowSpriteMat.color.set("#dc2626");
        glowSpriteMat.opacity =
          0.3 + 0.1 * Math.abs(Math.sin(effectiveTime * 4.5));
      }
      if (sideGlowSpriteMat) {
        sideGlowSpriteMat.color.set("#dc2626");
        sideGlowSpriteMat.opacity =
          0.16 + 0.04 * Math.abs(Math.sin(effectiveTime * 4.5));
      }
      if (deckSheenMat) {
        deckSheenMat.color.set("#dc2626");
        deckSheenBaseOpacity =
          0.32 + 0.09 * Math.abs(Math.sin(effectiveTime * 4.5));
        deckSheenMat.opacity = deckSheenBaseOpacity * (1 - xrayCurrent * 0.88);
      }
    } else {
      // "patrol": rich multi-row cobalt telemetry matrix block with animated wave & scanner dots
      const scanX = (Math.sin(effectiveTime * 1.5) * 0.5 + 0.5) * 12;
      if (ledDotsMesh || sideLedDotsMesh) {
        let idx = 0;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 13; c++) {
            const waveY = 3.5 + Math.sin(c * 0.58 - effectiveTime * 2.4) * 1.65;
            const distWave = Math.abs(r - waveY);
            const distScan = Math.abs(c - scanX);
            const inCoreBlock = r >= 1 && r <= 6 && c >= 1 && c <= 11;
            if (distWave < 0.85) {
              const boost = 1.24 + (distScan < 2.4 ? 0.14 : 0);
              setHuePreservingDotColor("#93c5fd", boost);
            } else if (distWave < 1.85 && inCoreBlock) {
              setHuePreservingDotColor("#60a5fa", 1.18);
            } else if (
              inCoreBlock &&
              ((r >= 2 && r <= 5) || ((r + c) & 1) === 0 || distScan < 2.6)
            ) {
              setHuePreservingDotColor("#3b82f6", 1.08);
            } else {
              tmpDotColor.set("#070e1c");
            }
            if (ledDotsMesh) ledDotsMesh.setColorAt(idx, tmpDotColor);
            if (sideLedDotsMesh) sideLedDotsMesh.setColorAt(idx, tmpDotColor);
            idx++;
          }
        }
        if (ledDotsMesh?.instanceColor) {
          ledDotsMesh.instanceColor.needsUpdate = true;
        }
        if (sideLedDotsMesh?.instanceColor) {
          sideLedDotsMesh.instanceColor.needsUpdate = true;
        }
      }
      if (cobaltDiffuserMat) {
        cobaltDiffuserMat.color.set("#3b82f6");
        cobaltDiffuserMat.emissive.set("#1d4ed8");
        cobaltDiffuserMat.emissiveIntensity = 0.22;
        cobaltDiffuserMat.opacity = 0.09;
      }
      if (glowSpriteMat) {
        glowSpriteMat.color.set("#60a5fa");
        glowSpriteMat.opacity = 0.3;
      }
      if (sideGlowSpriteMat) {
        sideGlowSpriteMat.color.set("#60a5fa");
        sideGlowSpriteMat.opacity = 0.16;
      }
      if (deckSheenMat) {
        deckSheenMat.color.set("#3b82f6");
        deckSheenBaseOpacity = 0.28;
        deckSheenMat.opacity = deckSheenBaseOpacity * (1 - xrayCurrent * 0.88);
      }
    }
  };

  const updateUnoMatrix = (mode: UnoMatrixMode, time: number) => {
    syncUnoMatrixVisuals(mode, time, false);
  };

  // Unified X-Ray transparency stepping driven externally by PyroBotExperience's single rAF loop
  let xrayTarget = 0;
  let xrayCurrent = 0;
  // Hydrate 3D LED dot instances & sheen for initial patrol state without redundant CanvasTexture redraw
  syncUnoMatrixVisuals("patrol", 0, true);

  const applyXRayAlpha = (t: number) => {
    const transparent = t > 0.01;
    const plateOpacity = THREE.MathUtils.lerp(1, 0.24, t);
    const trimOpacity = THREE.MathUtils.lerp(1, 0.36, t);

    for (const mat of xrayPlateMats) {
      if (mat.transparent !== transparent) {
        mat.transparent = transparent;
        mat.depthWrite = !transparent;
        mat.needsUpdate = true;
      }
      mat.opacity = plateOpacity;
    }
    for (const mat of xrayTrimMats) {
      if (mat.transparent !== transparent) {
        mat.transparent = transparent;
        mat.depthWrite = !transparent;
        mat.needsUpdate = true;
      }
      mat.opacity = trimOpacity;
    }
    const etchOpacity = THREE.MathUtils.lerp(0.76, 0.12, t);
    for (const mat of xrayEtchMats) {
      mat.opacity = etchOpacity;
    }
    if (deckSheenMat) {
      deckSheenMat.opacity = deckSheenBaseOpacity * (1 - t * 0.88);
    }
    for (const mesh of xrayDeckMeshes) {
      mesh.castShadow = !transparent && mesh.userData.noShadow !== true;
    }
  };

  const setXRayMode = (enabled: boolean) => {
    if (isDisposed) return;
    xrayTarget = enabled ? 1 : 0;
  };

  const stepXRay = (dt: number): boolean => {
    if (isDisposed) return false;
    if (Math.abs(xrayTarget - xrayCurrent) < 0.0001) {
      return false;
    }
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    const factor = 1 - Math.exp(-12 * clampedDt);
    xrayCurrent += (xrayTarget - xrayCurrent) * factor;

    if (Math.abs(xrayTarget - xrayCurrent) < 0.004) {
      xrayCurrent = xrayTarget;
      applyXRayAlpha(xrayCurrent);
      return true;
    }
    applyXRayAlpha(xrayCurrent);
    return true;
  };

  // Real GPU resource cleanup traversing root + disposing local textures & shared base materials/textures
  const dispose = () => {
    if (isDisposed) return;
    isDisposed = true;
    disposeWiringHarness();

    if (motionMediaQuery) {
      if (typeof motionMediaQuery.removeEventListener === "function") {
        motionMediaQuery.removeEventListener("change", onMotionPreferenceChange);
      } else if (typeof motionMediaQuery.removeListener === "function") {
        motionMediaQuery.removeListener(onMotionPreferenceChange);
      }
      motionMediaQuery = null;
    }

    const geometries = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();

    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
        const renderable = obj as THREE.Mesh | THREE.Line;
        if (renderable.geometry) {
          geometries.add(renderable.geometry);
        }
        if (Array.isArray(renderable.material)) {
          for (const m of renderable.material) {
            if (m) mats.add(m);
          }
        } else if (renderable.material) {
          mats.add(renderable.material);
        }
      } else if ((obj as THREE.Sprite).isSprite) {
        const sprite = obj as THREE.Sprite;
        if (sprite.material) {
          mats.add(sprite.material);
        }
      }
    });

    for (const geo of geometries) {
      if (!sharedGeometrySet.has(geo)) {
        geo.dispose();
      }
    }
    for (const release of sharedGeometryReleases) {
      release();
    }
    sharedGeometryReleases.length = 0;
    sharedGeometrySet.clear();
    for (const mat of mats) {
      mat.dispose();
    }
    for (const tex of localTextures) {
      tex.dispose();
    }
    localTextures.length = 0;
    for (const release of sharedTextureReleases) {
      release();
    }
    sharedTextureReleases.length = 0;
    liveLedRecords.clear();
    pullTabStrapRefs.length = 0;
    wheelPivotSet.clear();
    motorGroupSet.clear();
    standoffInstanceSet.clear();
    hitProxyMat.dispose();
    baseMats.dispose();
    root.clear();
  };

  return {
    root,
    components: orderedComponents,
    hitProxies,
    materials: baseMats,
    wiringHarnessGroup,
    explodedSignalGroup,
    signalHitProxies,
    wheelSpins,
    wheelPivots,
    motorGroups,
    headPanGroup,
    cameraTiltGroup,
    armShoulderGroup,
    armElbowGroup,
    wristGroup,
    upperJawGroup,
    lowerJawGroup,
    blanketPivotGroup,
    blanketMesh,
    estopCapGroup,
    rgbLedMats,
    unoStatusLed,
    unoLedMatrixMat,
    updateUnoMatrix,
    setXRayMode,
    stepXRay,
    updateSignalFlow,
    updateExplodedSignalFlow,
    setDataFlowReveal,
    getDataFlowReveal,
    ensureWiringHarness,
    ensureWiringHarnessAsync,
    disposeWiringHarness,
    isWiringHarnessBuilt,
    getBusTelemetryAnchor,
    resolveHitAnchor,
    dispose,
  };
}

/**
 * Synchronous PyroBot 4WD robot builder (retained intact for tests & synchronous callers).
 * Shares the exact same internal phase sub-builders as buildFreenovePyroBotAsync() so
 * geometry, transforms, anchors, hitProxies, and getBusTelemetryAnchor are bit-identical.
 */
export function buildFreenovePyroBot(
  maxAnisotropy = 16,
  options?: BuildRobotOptions,
): BuiltFreenoveRobot {
  const steps = buildFreenovePyroBotSteps(maxAnisotropy, options);
  let phaseIndex = 0;
  while (true) {
    const step = steps.next();
    if (step.done) {
      options?.onPhaseComplete?.(
        ROBOT_BUILD_PHASE_COUNT,
        ROBOT_BUILD_PHASE_COUNT,
        "fire-blanket-and-finalize",
      );
      return step.value;
    }
    if (step.value.major) {
      phaseIndex += 1;
      options?.onPhaseComplete?.(phaseIndex, ROBOT_BUILD_PHASE_COUNT, step.value.name);
    }
  }
}

/**
 * Deadline-budgeted time-sliced async PyroBot 4WD robot builder tuned for 4x-throttled mobile CPUs.
 * Splits every sub-assembly checkpoint across sub-millisecond macrotask turns (MessageChannel)
 * with periodic requestAnimationFrame paint boundaries so every sub-assembly slice stays <= 12ms
 * on mobile (minimizing Mobile Lighthouse TBT) without adding unnecessary 16.67ms vsync stalls
 * to mobile heroMs. Shares the exact same internal phase sub-builders as buildFreenovePyroBot().
 */
export async function buildFreenovePyroBotAsync(
  maxAnisotropy = 16,
  options?: BuildRobotOptions,
): Promise<BuiltFreenoveRobot> {
  const steps = buildFreenovePyroBotSteps(maxAnisotropy, options);
  const mobile = isMobileBuildEnv();
  const rawBudget = options?.sliceBudgetMs;
  const hasExplicitBudget =
    typeof rawBudget === "number" && Number.isFinite(rawBudget) && rawBudget > 0;
  const sliceBudgetMs = hasExplicitBudget
    ? rawBudget
    : mobile
      ? ASYNC_SLICE_BUDGET_MOBILE_MS
      : ASYNC_SLICE_BUDGET_DESKTOP_MS;
  const hardCeilingMs = hasExplicitBudget
    ? Math.max(sliceBudgetMs * 1.5, sliceBudgetMs)
    : mobile
      ? ASYNC_HARD_CEILING_MOBILE_MS
      : ASYNC_HARD_CEILING_DESKTOP_MS;
  const hasPhaseCallback = typeof options?.onPhaseComplete === "function";

  let sliceStartMs = nowMs();
  let lastPaintYieldMs = sliceStartMs;
  let emaStepMs = 0;
  let phaseIndex = 0;
  try {
    while (true) {
      const stepStartMs = nowMs();
      const step = steps.next();
      const stepEndMs = nowMs();
      if (step.done) {
        options?.onPhaseComplete?.(
          ROBOT_BUILD_PHASE_COUNT,
          ROBOT_BUILD_PHASE_COUNT,
          "fire-blanket-and-finalize",
        );
        return step.value;
      }
      if (step.value.major) {
        phaseIndex += 1;
        options?.onPhaseComplete?.(phaseIndex, ROBOT_BUILD_PHASE_COUNT, step.value.name);
      }

      const stepDurationMs = stepEndMs - stepStartMs;
      emaStepMs = emaStepMs === 0 ? stepDurationMs : emaStepMs * 0.55 + stepDurationMs * 0.45;
      const elapsedMs = stepEndMs - sliceStartMs;
      const predictedNextMs = Math.max(stepDurationMs * 0.75, emaStepMs * 0.85);
      // Always yield cleanly across every major sub-assembly boundary (materials, decks+standoffs,
      // wheels+TT motors, electronics/UNO Q/battery, sensors+E-Stop, aluminum arm+gripper, blanket)
      // and heavy texture/extrusion checkpoints so no synchronous turn exceeds ~35ms on 4x-throttled mobile CPU.
      const shouldYield =
        step.value.major === true ||
        step.value.heavy === true ||
        elapsedMs >= sliceBudgetMs ||
        (elapsedMs > 0.5 && elapsedMs + predictedNextMs >= hardCeilingMs);

      if (shouldYield) {
        const needsPaintFrame =
          (hasPhaseCallback && step.value.major) ||
          stepEndMs - lastPaintYieldMs >= ASYNC_PAINT_CADENCE_MS;
        if (needsPaintFrame) {
          await yieldToNextFrame();
          lastPaintYieldMs = nowMs();
        } else {
          await yieldToMacrotask();
        }
        sliceStartMs = nowMs();
      }
    }
  } catch (err) {
    steps.return(undefined as unknown as BuiltFreenoveRobot);
    throw err;
  }
}