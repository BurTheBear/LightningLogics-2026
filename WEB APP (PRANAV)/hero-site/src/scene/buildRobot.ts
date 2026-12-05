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
  let powerBankAnchor: THREE.Object3D | null = null;
  let usbHubAnchor: THREE.Object3D | null = null;
  let latticeCenterAnchor: THREE.Object3D | null = null;
  let powerBankHitProxy: THREE.Mesh | null = null;
  let usbHubHitProxy: THREE.Mesh | null = null;
  let latticeHitProxy: THREE.Mesh | null = null;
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

    // -------------------------------------------------------------------------
    // VISIBLE INCLINED BEIGE/ALABASTER USB-C POWER BANK (66 × 98 × 22 mm)
    // Nestled at ~22° inside the rear crimson red truss bay (z = -0.072, y = 0.105)
    // Oriented laterally (98 mm X span × 66 mm Z × 22 mm thick) so the frosted
    // upper half & FCC/CE markings face up/forward right through the side truss cutouts.
    // -------------------------------------------------------------------------
    const powerBankMat = useMat(baseMats.beigePowerBank);
    const usbHubMat = useMat(baseMats.ribbedUsbHub);
    const wireOrangeMat = useMat(baseMats.wireOrange);

    const powerBankGroup = new THREE.Group();
    powerBankGroup.name = "BatteryPack_InclinedBeigePowerBank";
    powerBankGroup.position.set(0, 0.105, -0.072);
    powerBankGroup.rotation.x = 0.384; // ~22° pitch: rear (-Z) elevated, broad face angled up/forward

    const powerBankBody = new THREE.Mesh(
      roundedBox(0.066, 0.022, 0.098, 0.0052, 2),
      powerBankMat,
    );
    powerBankBody.name = "BatteryPack_BeigePowerBankBody";
    // Rotate 90° around Y so 98 mm spans X across the bay and 66 mm spans Z with FCC/CE top half visible
    powerBankBody.rotation.y = Math.PI / 2;
    powerBankGroup.add(powerBankBody);

    // Recessed USB-C PD output port bezel + 4 subtle white charge indicator dots on front (+Z) lip
    const pbPortBezel = new THREE.Mesh(
      roundedBox(0.011, 0.0056, 0.0032, 0.0008, 1),
      socketDark,
    );
    pbPortBezel.position.set(0.024, 0, 0.0332);
    pbPortBezel.userData.noShadow = true;
    powerBankGroup.add(pbPortBezel);

    const pbUsbCPlug = new THREE.Mesh(
      roundedBox(0.0092, 0.0052, 0.012, 0.001, 1),
      holder,
    );
    pbUsbCPlug.position.set(0.024, 0, 0.0392);
    powerBankGroup.add(pbUsbCPlug);

    const pbLedGeo = useSharedGeo("pb-charge-led-dot", () =>
      new THREE.CylinderGeometry(0.00075, 0.00075, 0.0006, 8),
    );
    const pbLedInst = new THREE.InstancedMesh(pbLedGeo, whiteRing, 4);
    pbLedInst.name = "PowerBank_ChargeDots_Instanced";
    for (let i = 0; i < 4; i++) {
      writeInstTranslate(pbLedInst, i, -0.022 + i * 0.0036, 0.0112, 0.022);
    }
    powerBankGroup.add(finalizeInstancedMesh(pbLedInst, true, [-0.017, 0.0112, 0.022, 0.012]));

    powerBankAnchor = new THREE.Object3D();
    powerBankAnchor.name = "Anchor_battery-power-bank";
    powerBankAnchor.position.set(0, 0.012, 0);
    powerBankGroup.add(powerBankAnchor);
    g.add(powerBankGroup);

    // -------------------------------------------------------------------------
    // BLACK RIBBED-ALUMINUM USB-C HUB DONGLE (26 × 82 × 12 mm)
    // Mounted diagonally on the right bay (x = +0.042, z = +0.028, y = 0.105)
    // fed by the curved burnt-orange PD power lead & black USB host cable.
    // -------------------------------------------------------------------------
    const usbHubGroup = new THREE.Group();
    usbHubGroup.name = "BatteryPack_RibbedUsbCHub";
    usbHubGroup.position.set(0.042, 0.105, 0.028);
    usbHubGroup.rotation.set(0.06, -0.26, 0.14);

    const usbHubBody = new THREE.Mesh(
      roundedBox(0.026, 0.012, 0.082, 0.0022, 2),
      usbHubMat,
    );
    usbHubBody.name = "BatteryPack_RibbedUsbHubBody";
    usbHubGroup.add(usbHubBody);

    // Matte-black chamfered end caps & cable strain-relief boots at both ends of the aluminum extrusion
    const hubCapGeo = roundedBox(0.0245, 0.0112, 0.0034, 0.0012, 1);
    for (const ez of [-0.0412, 0.0412]) {
      const cap = new THREE.Mesh(hubCapGeo, holder);
      cap.position.set(0, 0, ez);
      usbHubGroup.add(cap);
    }

    const hubBootGeo = useSharedGeo("usbhub-strain-boot", () => {
      const geo = new THREE.CylinderGeometry(0.0034, 0.0044, 0.012, seg(12, 8));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const rearBoot = new THREE.Mesh(hubBootGeo, holder);
    rearBoot.position.set(0, 0, -0.0475);
    usbHubGroup.add(rearBoot);

    const frontBoot = new THREE.Mesh(hubBootGeo, holder);
    frontBoot.rotation.x = Math.PI;
    frontBoot.position.set(0, 0, 0.0475);
    usbHubGroup.add(frontBoot);

    // Three recessed USB-A / USB-C side port bays along the outer (+X) flank
    const hubPortInst = new THREE.InstancedMesh(unitBoxGeo, socketDark, 3);
    hubPortInst.name = "UsbHub_SidePorts_Instanced";
    for (let i = 0; i < 3; i++) {
      writeInstTranslateScale(hubPortInst, i, 0.0131, 0, -0.020 + i * 0.019, 0.0012, 0.0056, 0.0124);
    }
    usbHubGroup.add(finalizeInstancedMesh(hubPortInst, true, [0.013, 0, 0, 0.032]));

    usbHubAnchor = new THREE.Object3D();
    usbHubAnchor.name = "Anchor_battery-usb-hub";
    usbHubAnchor.position.set(0, 0.007, 0);
    usbHubGroup.add(usbHubAnchor);
    g.add(usbHubGroup);

    // Signature curved burnt-orange USB-C PD power lead looping from beige power bank -> ribbed USB-C hub
    const orangePdGeo = useSharedGeo("bat-orange-pd-cable-v1", () => {
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0.024, 0.091, -0.035),
          new THREE.Vector3(0.046, 0.085, -0.032),
          new THREE.Vector3(0.056, 0.090, -0.018),
          new THREE.Vector3(0.044, 0.099, -0.014),
          new THREE.Vector3(0.032, 0.104, -0.016),
        ],
        false,
        "catmullrom",
        0.5,
      );
      return new THREE.TubeGeometry(curve, seg(22, 12), 0.0021, seg(10, 6), false);
    });
    const orangePdCable = new THREE.Mesh(orangePdGeo, wireOrangeMat);
    orangePdCable.name = "BatteryPack_OrangePdPowerLead";
    g.add(orangePdCable);

    // Curved black USB-C data pigtail looping from ribbed hub -> forward electronics / UNO Q
    const blackUsbGeo = useSharedGeo("bat-black-usb-pigtail-v1", () => {
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0.053, 0.107, 0.072),
          new THREE.Vector3(0.058, 0.114, 0.088),
          new THREE.Vector3(0.036, 0.116, 0.094),
          new THREE.Vector3(0.014, 0.118, 0.076),
          new THREE.Vector3(0.008, 0.126, 0.042),
        ],
        false,
        "catmullrom",
        0.5,
      );
      return new THREE.TubeGeometry(curve, seg(22, 12), 0.0020, seg(10, 6), false);
    });
    const blackUsbCable = new THREE.Mesh(blackUsbGeo, wireBlack);
    blackUsbCable.name = "BatteryPack_BlackUsbHostCable";
    g.add(blackUsbCable);

    // Compact black coiled cable-tie slack loop tucked near front-left deck beneath the webcam
    const slackCoil = new THREE.Mesh(
      useSharedGeo("bat-cable-slack-coil-v1", () => {
        const geo = new THREE.TorusGeometry(0.014, 0.0024, seg(8, 5), seg(20, 12));
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      wireBlack,
    );
    slackCoil.name = "BatteryPack_DeckCableSlackCoil";
    slackCoil.position.set(-0.028, 0.096, 0.046);
    slackCoil.rotation.z = 0.22;
    slackCoil.userData.noShadow = true;
    g.add(slackCoil);

    // Tightened tray & JST plug hit proxy + dedicated proxies for inclined beige power bank & ribbed USB-C hub
    const trayHitGeo = new THREE.BoxGeometry(0.094, 0.026, 0.054);
    trayHitGeo.translate(0, 0.0835, -0.072);
    const jstPlugHitGeo = new THREE.BoxGeometry(0.022, 0.016, 0.028);
    jstPlugHitGeo.translate(0.0185, 0.080, -0.031);
    addHitProxy(mergeProxyGeometries([trayHitGeo, jstPlugHitGeo]));

    powerBankHitProxy = addHitProxy(
      new THREE.BoxGeometry(0.102, 0.026, 0.070),
      [0, 0, 0],
      [0, 0, 0],
      powerBankGroup,
    );
    usbHubHitProxy = addHitProxy(
      new THREE.BoxGeometry(0.032, 0.018, 0.088),
      [0, 0, 0],
      [0, 0, 0],
      usbHubGroup,
    );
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

    // Rigid fixed anodized CNC mounting bracket bolted directly under the upper deck front lip (zero SG90 pan servo)
    const upperBracket = new THREE.Mesh(
      roundedBox(0.044, 0.0034, 0.024, 0.0008, 2),
      bracketDark,
    );
    upperBracket.name = "Ultrasonic_FixedUpperBracket";
    upperBracket.position.set(0, 0.1252, 0.118);
    g.add(upperBracket);

    const fixedStandoffGeo = roundedBox(0.0046, 0.0215, 0.012, 0.0009, 2);
    const fixedBoltGeo = useSharedGeo("hcsr04-fixed-bolt-v1", () =>
      new THREE.CylinderGeometry(0.0016, 0.0016, 0.0012, seg(12, 8)),
    );
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(fixedStandoffGeo, bracketDark);
      ear.name = side < 0 ? "Ultrasonic_FixedBracketEar_L" : "Ultrasonic_FixedBracketEar_R";
      ear.position.set(side * 0.016, 0.1136, 0.122);
      g.add(ear);

      const bolt = new THREE.Mesh(fixedBoltGeo, transducerRimMat);
      bolt.position.set(side * 0.016, 0.1274, 0.118);
      bolt.userData.noShadow = true;
      g.add(bolt);
    }

    headPanGroup = new THREE.Group();
    headPanGroup.name = "Ultrasonic_HeadPan";
    headPanGroup.position.set(0, 0.102, 0.126);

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
  // 11. ELEVATED FRONT LOGITECH C925e WEBCAM ON CRIMSON-RED PEDESTAL (`ai-camera`)
  //     Mounted forward-facing (+Z) atop a crimson-red 3D-printed front pedestal
  //     with glossy crimson mounting wrap at z = +0.088 m, y = 0.164 m (pitched
  //     slightly downward -8° so it clears the front yellow fire blanket cleanly),
  //     featuring wide panoramic charcoal housing (126×30×28 mm), glossy dark
  //     front glass visor, stereo mic grilles, precision central circular lens,
  //     and iconic glowing emerald-green status LED to the left of the lens.
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, trackLiveLed, finish } =
      beginComponent("ai-camera");
    const redPla = useMat(baseMats.redPlaTruss);
    // Glossy crimson retention tape / mounting wrap hugging the webcam cradle (frame_02/06/10/14)
    const redGlossWrap = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#b9171e",
        metalness: 0.06,
        roughness: 0.18,
        envMapIntensity: 1.45,
      }),
    );
    const webcamCharcoal = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#1b1f26",
        metalness: 0.14,
        roughness: 0.46,
        envMapIntensity: 0.92,
      }),
    );
    const visorGlass = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#090c12",
        metalness: 0.22,
        roughness: 0.075,
        envMapIntensity: 2.05,
      }),
    );
    const housingDark = useMat(baseMats.darkAnodized);
    const aluminum = useMat(baseMats.brushedAluminum);
    const wireBlack = useMat(baseMats.wireBlack);
    // Translucent dark AR coated front wide-angle meniscus
    const outerLensGlass = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#06132a",
        metalness: 0.85,
        roughness: 0.04,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        envMapIntensity: 2.25,
      }),
    );
    // Deep coated inner objective glass element visible through the translucent front optic
    const innerLensGlass = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#050e20",
        metalness: 0.88,
        roughness: 0.035,
        envMapIntensity: 2.2,
      }),
    );
    // Multi-coated sapphire-titanium aperture retainer glint ring recessed inside the optical throat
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

    // Iconic Logitech C925e glowing emerald-green status LED (pulsed gently by updateLiveStatusLeds)
    const statusGreen = trackLiveLed(
      "camera-status",
      baseMats.webcamLedGreen.clone(),
    );

    // 1. Crimson-red 3D-printed raised front pedestal bolted to upper deck at z = +0.088 m
    const pedBasePlate = new THREE.Mesh(
      roundedBox(0.056, 0.0052, 0.038, 0.0012, 2),
      redPla,
    );
    pedBasePlate.name = "WebcamPedestal_RedBaseFlange";
    pedBasePlate.position.set(0, 0.1356, 0.084);
    g.add(pedBasePlate);

    const pedRiserColumn = new THREE.Mesh(
      roundedBox(0.038, 0.022, 0.026, 0.0016, 2),
      redPla,
    );
    pedRiserColumn.name = "WebcamPedestal_RedRiser";
    pedRiserColumn.position.set(0, 0.1468, 0.084);
    g.add(pedRiserColumn);

    // Twin angled crimson forward gusset ribs bracing the pedestal to the upper deck
    const pedGussetGeo = roundedBox(0.0052, 0.018, 0.014, 0.0008, 1);
    for (const side of [-1, 1] as const) {
      const gusset = new THREE.Mesh(pedGussetGeo, redPla);
      gusset.position.set(side * 0.021, 0.1445, 0.088);
      gusset.rotation.x = 0.28;
      g.add(gusset);
    }

    // Two stainless M3 mounting cap screws anchoring the crimson pedestal flange
    addInstancedM3Screws(
      g,
      [
        [-0.021, 0.072],
        [0.021, 0.072],
      ],
      0.1384,
      aluminum,
      baffleDark,
    );

    // Matte-charcoal hinged Logitech C925e folding clip foot tucked behind the crimson riser (frame_02/06)
    const clipFoot = new THREE.Mesh(
      roundedBox(0.044, 0.020, 0.034, 0.0024, 2),
      webcamCharcoal,
    );
    clipFoot.name = "LogitechC925e_RearClipFoot";
    clipFoot.position.set(0, 0.146, 0.068);
    clipFoot.rotation.x = -0.18;
    g.add(clipFoot);

    // Glossy crimson retaining wrap / mounting collar securing the Logitech clip onto the red pedestal
    const crimsonWrapCollar = new THREE.Mesh(
      roundedBox(0.056, 0.014, 0.032, 0.0028, 2),
      redGlossWrap,
    );
    crimsonWrapCollar.name = "WebcamPedestal_GlossyCrimsonWrap";
    crimsonWrapCollar.position.set(0, 0.1535, 0.087);
    crimsonWrapCollar.rotation.x = 0.10;
    g.add(crimsonWrapCollar);

    // Side crimson wrap ears clasping the underside of the panoramic bar
    const wrapEarGeo = roundedBox(0.012, 0.010, 0.029, 0.0018, 1);
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(wrapEarGeo, redGlossWrap);
      ear.position.set(side * 0.034, 0.1538, 0.088);
      ear.rotation.z = -side * 0.14;
      g.add(ear);
    }

    // 2. Elevated Logitech C925e Panoramic Webcam Head inside cameraTiltGroup (z = +0.088, y = 0.164)
    cameraTiltGroup = new THREE.Group();
    cameraTiltGroup.name = "AICamera_Tilt";
    cameraTiltGroup.position.set(0, 0.164, 0.088);

    // Inner fixed -8° downward pitch (+0.14 rad around +X pitches +Z front face downward) so the
    // panoramic webcam stays aimed slightly downward over the yellow blanket during tilt updates
    const webcamPitchGroup = new THREE.Group();
    webcamPitchGroup.name = "LogitechC925e_PitchMount";
    webcamPitchGroup.rotation.x = 0.14;
    cameraTiltGroup.add(webcamPitchGroup);

    // Wide panoramic rounded-capsule charcoal housing (126 × 30 × 28 mm)
    const body = new THREE.Mesh(
      roundedBox(0.126, 0.030, 0.028, 0.0072, 2),
      webcamCharcoal,
    );
    body.name = "LogitechC925e_PanoramicHousing";
    webcamPitchGroup.add(body);

    // Subtle crimson underside wrap band hugging the bottom center of the webcam bar
    const lowerWrapBand = new THREE.Mesh(
      roundedBox(0.072, 0.0065, 0.0288, 0.0016, 1),
      redGlossWrap,
    );
    lowerWrapBand.position.set(0, -0.0132, 0.0004);
    lowerWrapBand.userData.noShadow = true;
    webcamPitchGroup.add(lowerWrapBand);

    // Top-center privacy shutter slider notch (visible in frame_02/06)
    const shutterTrack = new THREE.Mesh(
      roundedBox(0.024, 0.0022, 0.0072, 0.0006, 1),
      baffleDark,
    );
    shutterTrack.position.set(0, 0.0151, 0.002);
    shutterTrack.userData.noShadow = true;
    webcamPitchGroup.add(shutterTrack);

    const shutterKnob = new THREE.Mesh(
      roundedBox(0.0085, 0.0028, 0.0054, 0.0007, 1),
      housingDark,
    );
    shutterKnob.position.set(0.0055, 0.0158, 0.002);
    shutterKnob.userData.noShadow = true;
    webcamPitchGroup.add(shutterKnob);

    // Glossy dark front glass visor spanning the panoramic faceplate
    const frontVisor = new THREE.Mesh(
      roundedBox(0.118, 0.0235, 0.0034, 0.0052, 2),
      visorGlass,
    );
    frontVisor.name = "LogitechC925e_FrontGlassVisor";
    frontVisor.position.set(0, 0, 0.0130);
    webcamPitchGroup.add(frontVisor);

    // Left & right stereo microphone acoustic grille panels + fine vertical slots (1 InstancedMesh)
    const micPanelGeo = roundedBox(0.024, 0.0135, 0.0014, 0.0018, 1);
    for (const side of [-1, 1] as const) {
      const micPanel = new THREE.Mesh(micPanelGeo, housingDark);
      micPanel.position.set(side * 0.041, 0, 0.0146);
      micPanel.userData.noShadow = true;
      webcamPitchGroup.add(micPanel);
    }

    const micSlotCount = 16;
    const micSlotInst = new THREE.InstancedMesh(unitBoxGeo, baffleDark, micSlotCount);
    micSlotInst.name = "LogitechC925e_StereoMicGrilles_Instanced";
    let slotIdx = 0;
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 8; i++) {
        const sx = side * 0.041 + (-0.0088 + i * 0.0025);
        writeInstTranslateScale(micSlotInst, slotIdx++, sx, 0, 0.0154, 0.0010, 0.0092, 0.0005);
      }
    }
    webcamPitchGroup.add(finalizeInstancedMesh(micSlotInst, true, [0, 0, 0.0154, 0.056]));
    yield { name: "sensors-and-safety:camera-housing", major: false };

    // Precision central circular lens barrel & multi-coated glass optics
    const hollowBarrelGeo = useSharedGeo("c925e-lens-barrel-v1", () => {
      const profile: THREE.Vector2[] = [
        new THREE.Vector2(0.0072, 0.0132),
        new THREE.Vector2(0.0102, 0.0132),
        new THREE.Vector2(0.0100, 0.0152),
        new THREE.Vector2(0.0095, 0.0172),
        new THREE.Vector2(0.0086, 0.0175),
        new THREE.Vector2(0.0077, 0.0175),
        new THREE.Vector2(0.0074, 0.0168),
        new THREE.Vector2(0.0073, 0.0136),
        new THREE.Vector2(0.0072, 0.0132),
      ];
      const geo = new THREE.LatheGeometry(profile, seg(32, 20));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const barrelOuter = new THREE.Mesh(hollowBarrelGeo, housingDark);
    barrelOuter.name = "LogitechC925e_CentralLensBarrel";
    webcamPitchGroup.add(barrelOuter);

    const barrelBezelRing = new THREE.Mesh(
      useSharedGeo("c925e-bezel-ring-v1", () =>
        new THREE.TorusGeometry(0.0086, 0.00062, seg(10, 6), seg(32, 20)),
      ),
      aluminum,
    );
    barrelBezelRing.position.set(0, 0, 0.0174);
    webcamPitchGroup.add(barrelBezelRing);

    const steppedBaffleGeo = useSharedGeo("c925e-baffle-grooves-v1", () => {
      const profile: THREE.Vector2[] = [
        new THREE.Vector2(0.0001, 0.0124),
        new THREE.Vector2(0.0044, 0.0124),
        new THREE.Vector2(0.0046, 0.0138),
        new THREE.Vector2(0.0058, 0.0146),
        new THREE.Vector2(0.0056, 0.0154),
        new THREE.Vector2(0.0069, 0.0162),
        new THREE.Vector2(0.0073, 0.0168),
        new THREE.Vector2(0.0074, 0.0122),
        new THREE.Vector2(0.0001, 0.0122),
      ];
      const geo = new THREE.LatheGeometry(profile, seg(28, 18));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const innerBaffle = new THREE.Mesh(steppedBaffleGeo, baffleDark);
    innerBaffle.name = "LogitechC925e_OpticalBaffle";
    innerBaffle.userData.noShadow = true;
    webcamPitchGroup.add(innerBaffle);

    const apertureRing = new THREE.Mesh(
      useSharedGeo("c925e-aperture-glint-v1", () =>
        new THREE.TorusGeometry(0.0050, 0.00042, seg(10, 6), seg(28, 18)),
      ),
      innerBarrelGlintMat,
    );
    apertureRing.position.set(0, 0, 0.0152);
    apertureRing.userData.noShadow = true;
    webcamPitchGroup.add(apertureRing);

    const innerOptic = new THREE.Mesh(
      useSharedGeo("c925e-inner-optic-v1", () => {
        const geo = new THREE.SphereGeometry(0.0048, seg(24, 14), seg(14, 9), 0, Math.PI * 2, 0, Math.PI * 0.42);
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      innerLensGlass,
    );
    innerOptic.position.set(0, 0, 0.0102);
    innerOptic.userData.noShadow = true;
    webcamPitchGroup.add(innerOptic);

    const outerOptic = new THREE.Mesh(
      useSharedGeo("c925e-outer-optic-v1", () => {
        const geo = new THREE.SphereGeometry(0.0150, seg(28, 16), seg(14, 9), 0, Math.PI * 2, 0, 0.506);
        geo.rotateX(Math.PI / 2);
        return geo;
      }),
      outerLensGlass,
    );
    outerOptic.name = "AICamera_WideAngleFrontGlass";
    outerOptic.position.set(0, 0, 0.0036);
    outerOptic.renderOrder = 2;
    outerOptic.userData.noShadow = true;
    webcamPitchGroup.add(outerOptic);

    // Iconic glowing emerald-green Logitech C925e status LED to the left of the central lens (-X)
    const ledBezel = new THREE.Mesh(
      roundedBox(0.0062, 0.0034, 0.0014, 0.0006, 1),
      housingDark,
    );
    ledBezel.position.set(-0.0205, 0.0008, 0.0149);
    ledBezel.userData.noShadow = true;
    webcamPitchGroup.add(ledBezel);

    const aiLed = new THREE.Mesh(
      roundedBox(0.0046, 0.0021, 0.0016, 0.0005, 1),
      statusGreen,
    );
    aiLed.name = "LogitechC925e_EmeraldStatusLed";
    aiLed.position.set(-0.0205, 0.0008, 0.0155);
    aiLed.userData.noShadow = true;
    webcamPitchGroup.add(aiLed);

    // Rear USB strain relief & exact waveguide anchor (`Anchor_cam-csi-zif`) preserved for wiringHarness
    const camUsbExit = new THREE.Mesh(
      roundedBox(0.012, 0.0064, 0.0052, 0.0012, 1),
      baffleDark,
    );
    camUsbExit.name = "LogitechC925e_RearUsbStrainRelief";
    camUsbExit.position.set(0.018, -0.004, -0.0148);
    camUsbExit.userData.noShadow = true;
    webcamPitchGroup.add(camUsbExit);

    const camCsiAnchor = new THREE.Object3D();
    camCsiAnchor.name = "Anchor_cam-csi-zif";
    camCsiAnchor.position.set(0, 0, -0.0028);
    camUsbExit.add(camCsiAnchor);
    extraAnchors.set("cam-csi-zif", camCsiAnchor);

    // Curved black Logitech USB cable dropping cleanly from rear of webcam into the right USB-C hub bay
    const webcamCordGeo = useSharedGeo("c925e-rear-usb-cord-v1", () => {
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0.018, 0.158, 0.073),
          new THREE.Vector3(0.036, 0.154, 0.068),
          new THREE.Vector3(0.048, 0.136, 0.062),
          new THREE.Vector3(0.046, 0.114, 0.056),
        ],
        false,
        "catmullrom",
        0.5,
      );
      return new THREE.TubeGeometry(curve, seg(18, 10), 0.0018, seg(8, 6), false);
    });
    const webcamCord = new THREE.Mesh(webcamCordGeo, wireBlack);
    webcamCord.name = "LogitechC925e_UsbCord";
    g.add(webcamCord);

    g.add(cameraTiltGroup);

    // Hit proxies covering the panoramic 126×30×28 mm webcam head (on cameraTiltGroup) & crimson pedestal
    addHitProxy(
      new THREE.BoxGeometry(0.132, 0.036, 0.036),
      [0, 0, 0.002],
      [0, 0, 0],
      cameraTiltGroup,
    );
    addHitProxy(
      new THREE.BoxGeometry(0.060, 0.028, 0.046),
      [0, 0.146, 0.080],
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
  // PHASE 6: CRIMSON-RED 3D-PRINTED SUPERSTRUCTURE + TWIN PERFORATED SILVER
  //          ALUMINUM STRUTS + SOARING 3×5 RED AERIAL LATTICE RACK (`blanket-arm`)
  //     Rebuilt 1:1 from the newly built PyroBot:
  //       • Twin symmetrical crimson-red 3D-printed side truss walls (x = ±0.074 m)
  //         extruded from THREE.Shape with 3 real Path cutout windows (rear tall
  //         rectangular, mid trapezoidal, front triangular truss), bolted lower
  //         mounting feet & wheel-well legs, rear lower tie-plate (z = -0.114 m),
  //         Ø10 mm red horizontal cylindrical crossbar (y = 0.158, z = -0.012),
  //         and inner red angled 39° guide sleeve channels
  //       • Twin perforated brushed silver machined aluminum struts (x = ±0.062 m,
  //         14 × 4.5 × 270 mm) angling up & backward (-Z, +Y) at 39° with 12
  //         evenly spaced dark recessed mounting holes per strut
  //       • Soaring angled crimson-red 3D-printed 3×5 open-grid aerial lattice rack
  //         (4 longitudinal square rails × 6 transverse cross-rungs + 2 wide solid
  //         crimson fastener saddle plates with stainless M4 socket screw heads)
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, trackMat, finish } =
      beginComponent("blanket-arm");
    const redPla = useMat(baseMats.redPlaTruss);
    const perfAlum = useMat(baseMats.perforatedAluminum);
    const holeDark = useMat(baseMats.icChipBlack);
    holeDark.color.set("#0a0d12");
    holeDark.roughness = 0.85;
    holeDark.metalness = 0.12;
    const screwSteel = trackMat(
      new THREE.MeshStandardMaterial({
        color: "#f2f6fc",
        metalness: 0.96,
        roughness: 0.12,
        normalMap: baseMats.brushedNormal,
        normalScale: new THREE.Vector2(0.14, 0.14),
        envMapIntensity: 2.25,
      }),
    );

    const armBaseZ = ARM_SHOULDER_Z;

    // -------------------------------------------------------------------------
    // 1. TWIN SYMMETRICAL CRIMSON-RED 3D-PRINTED SIDE TRUSS WALLS (x = ±0.074 m)
    //    Extruded from 2D THREE.Shape in (u = z, v = y) with 3 real Path cutouts,
    //    then rotated -PI/2 around Y so (u, v, w) -> (-w, v, +u).
    // -------------------------------------------------------------------------
    const sideTrussWallGeo = useSharedGeo("red-pla-side-truss-wall-v1", () => {
      const shape = new THREE.Shape();
      // Outer truss wall silhouette (CCW in (z, y)): exact 39° diagonal upper spine
      shape.moveTo(-0.118, 0.072); // rear-bottom
      shape.lineTo(0.064, 0.072);  // front-bottom
      shape.lineTo(0.064, 0.144);  // front-vertical corner
      shape.lineTo(0.040, 0.144);  // short front parapet shelf
      shape.lineTo(-0.118, 0.272); // rear-top peak (exact 39.0° slope)
      shape.closePath();

      // Cutout 1: Rear tall rectangular window exposing the inclined beige power bank
      const rearRectHole = new THREE.Path();
      rearRectHole.moveTo(-0.104, 0.100);
      rearRectHole.lineTo(-0.104, 0.194);
      rearRectHole.lineTo(-0.076, 0.194);
      rearRectHole.lineTo(-0.076, 0.100);
      rearRectHole.closePath();
      shape.holes.push(rearRectHole);

      // Cutout 2: Mid trapezoidal window exposing Arduino UNO Q, orange PD wire & USB-C hub
      const midTrapHole = new THREE.Path();
      midTrapHole.moveTo(-0.060, 0.092);
      midTrapHole.lineTo(-0.060, 0.198);
      midTrapHole.lineTo(-0.008, 0.156);
      midTrapHole.lineTo(-0.008, 0.092);
      midTrapHole.closePath();
      shape.holes.push(midTrapHole);

      // Cutout 3: Front triangular truss window
      const frontTriHole = new THREE.Path();
      frontTriHole.moveTo(0.008, 0.092);
      frontTriHole.lineTo(0.008, 0.148);
      frontTriHole.lineTo(0.050, 0.092);
      frontTriHole.closePath();
      shape.holes.push(frontTriHole);

      const wallDepth = 0.0046;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: wallDepth,
        bevelEnabled: true,
        bevelThickness: 0.00045,
        bevelSize: 0.00045,
        bevelSegments: 1,
        curveSegments: 2,
      });
      geo.translate(0, 0, -wallDepth * 0.5);
      geo.rotateY(-Math.PI / 2);
      return geo;
    });

    // Lower deck-hugging L-flange foot, mid wheel-well clamp leg (between front/rear wheels) & rear drop leg
    const lowerFootFlangeGeo = roundedBox(0.016, 0.0052, 0.168, 0.0009, 1);
    const midWheelWellLegGeo = useSharedGeo("red-truss-mid-leg-v1", () => {
      const s = new THREE.Shape();
      s.moveTo(-0.014, 0.044);
      s.lineTo(0.014, 0.044);
      s.lineTo(0.014, 0.074);
      s.lineTo(-0.014, 0.074);
      s.closePath();
      const hole = new THREE.Path();
      hole.moveTo(-0.006, 0.052);
      hole.lineTo(-0.006, 0.066);
      hole.lineTo(0.006, 0.066);
      hole.lineTo(0.006, 0.052);
      hole.closePath();
      s.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: 0.0052,
        bevelEnabled: true,
        bevelThickness: 0.0004,
        bevelSize: 0.0004,
        bevelSegments: 1,
      });
      geo.translate(0, 0, -0.0026);
      geo.rotateY(-Math.PI / 2);
      return geo;
    });
    const rearDropLegGeo = roundedBox(0.0060, 0.032, 0.015, 0.0009, 1);
    const frontApronTabGeo = roundedBox(0.0060, 0.016, 0.032, 0.0009, 1);
    const sideBossCapGeo = useSharedGeo("red-truss-boss-cap", () => {
      const geo = new THREE.CylinderGeometry(0.0076, 0.0080, 0.0046, seg(20, 12));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    const rearPinBossGeo = useSharedGeo("red-truss-rear-boss", () => {
      const geo = new THREE.CylinderGeometry(0.0068, 0.0072, 0.0042, seg(20, 12));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });

    for (const side of [-1, 1] as const) {
      const wallX = side * 0.074;
      const wall = new THREE.Mesh(sideTrussWallGeo, redPla);
      wall.name = side < 0 ? "RedTruss_SideWall_L" : "RedTruss_SideWall_R";
      wall.position.set(wallX, 0, 0);
      g.add(wall);

      // Inward bolted lower mounting foot flange clamping to the lower Freenove deck
      const footFlange = new THREE.Mesh(lowerFootFlangeGeo, redPla);
      footFlange.position.set(side * 0.067, 0.0702, -0.026);
      g.add(footFlange);

      // Mid vertical wheel-well clamp leg with cutout window seated cleanly between front & rear wheels
      const midLeg = new THREE.Mesh(midWheelWellLegGeo, redPla);
      midLeg.position.set(wallX, 0, -0.002);
      g.add(midLeg);

      // Rear vertical drop leg hugging the rear chassis behind the rear wheel
      const rearLeg = new THREE.Mesh(rearDropLegGeo, redPla);
      rearLeg.position.set(wallX, 0.058, -0.111);
      g.add(rearLeg);

      // Front low crimson fender rail extending forward toward the front blanket hood
      const frontTab = new THREE.Mesh(frontApronTabGeo, redPla);
      frontTab.position.set(wallX, 0.072, 0.078);
      g.add(frontTab);

      // Exterior circular crimson end-boss caps for horizontal crossbar & upper rear structural tie
      const midBoss = new THREE.Mesh(sideBossCapGeo, redPla);
      midBoss.position.set(side * 0.0785, 0.158, -0.012);
      midBoss.userData.noShadow = true;
      g.add(midBoss);

      const upperRearBoss = new THREE.Mesh(rearPinBossGeo, redPla);
      upperRearBoss.position.set(side * 0.0782, 0.214, -0.094);
      upperRearBoss.userData.noShadow = true;
      g.add(upperRearBoss);
    }

    // Crimson-red rear lower tie-plate at z = -0.114 m bridging both side walls cleanly above the rear deck
    const rearTiePlate = new THREE.Mesh(
      roundedBox(0.152, 0.026, 0.0056, 0.0009, 1),
      redPla,
    );
    rearTiePlate.name = "RedTruss_RearLowerTiePlate";
    rearTiePlate.position.set(0, 0.085, -0.114);
    g.add(rearTiePlate);

    const rearTieLip = new THREE.Mesh(
      roundedBox(0.148, 0.0052, 0.015, 0.0009, 1),
      redPla,
    );
    rearTieLip.position.set(0, 0.0726, -0.109);
    g.add(rearTieLip);

    // Signature crimson-red horizontal cylindrical crossbar (Ø0.010 m) at y = 0.158, z = -0.012 (frame_06)
    const hCrossbarGeo = useSharedGeo("red-truss-crossbar-cyl-v1", () => {
      const geo = new THREE.CylinderGeometry(0.0050, 0.0050, 0.154, seg(20, 12));
      geo.rotateZ(Math.PI / 2);
      return geo;
    });
    const hCrossbar = new THREE.Mesh(hCrossbarGeo, redPla);
    hCrossbar.name = "RedTruss_HorizontalCrossbar";
    hCrossbar.position.set(0, 0.158, -0.012);
    g.add(hCrossbar);

    // Stainless M3 mounting screws along the bolted lower truss feet
    addInstancedM3Screws(
      g,
      [
        [-0.064, -0.088],
        [0.064, -0.088],
        [-0.064, 0.036],
        [0.064, 0.036],
      ],
      0.0732,
      screwSteel,
      holeDark,
    );

    // Preserve Anchor_arm-shoulder-servo compatibility object for wiringHarness
    const armShoulderServoAnchor = new THREE.Object3D();
    armShoulderServoAnchor.name = "Anchor_arm-shoulder-servo";
    armShoulderServoAnchor.position.set(0.008, 0.138, armBaseZ);
    g.add(armShoulderServoAnchor);
    extraAnchors.set("arm-shoulder-servo", armShoulderServoAnchor);
    yield { name: "blanket-arm:base", major: false };

    // -------------------------------------------------------------------------
    // 2. UNIFIED 39° ANGLED SUPERSTRUCTURE FRAME:
    //    • Inner crimson-red 39° guide sleeve channels gripping the struts
    //    • Twin perforated silver machined aluminum struts (x = ±0.062 m,
    //      14 × 4.5 × 270 mm, 12 dark recessed mounting holes per strut)
    //    • Soaring crimson-red 3D-printed 3×5 open-grid aerial lattice rack
    //      (4 longitudinal square rails × 6 transverse cross-rungs + 2 wide
    //      solid crimson fastener saddle plates with stainless M4 socket screws)
    // -------------------------------------------------------------------------
    const LATTICE_ANGLE_RAD = (39 * Math.PI) / 180; // Exact 39° up & backward (-Z, +Y)
    const latticeFrameGroup = new THREE.Group();
    latticeFrameGroup.name = "RedSuperstructure_39DegFrame";
    // Origin chosen so 270 mm struts pass right through the guide sleeves and the 3×5 lattice
    // spans z ≈ -0.053..-0.290 m, y ≈ 0.198..0.390 m cleanly matching the real PyroBot silhouette!
    latticeFrameGroup.position.set(0, 0.136, 0.012);
    latticeFrameGroup.rotation.x = LATTICE_ANGLE_RAD;
    g.add(latticeFrameGroup);

    // Twin inner crimson-red angled 39° guide sleeve channels hugging each aluminum strut (frame_06)
    const sleeveOuterWallGeo = roundedBox(0.0046, 0.0138, 0.034, 0.0008, 1);
    const sleeveCapPlateGeo = roundedBox(0.022, 0.0042, 0.034, 0.0008, 1);
    const rearBraceBlockGeo = roundedBox(0.018, 0.0132, 0.026, 0.0008, 1);
    for (const side of [-1, 1] as const) {
      const sx = side * 0.062;
      // Front open-box guide sleeve channel at local z = -0.044 (world y ≈ 0.164, z ≈ -0.022)
      const topWall = new THREE.Mesh(sleeveCapPlateGeo, redPla);
      topWall.position.set(sx + side * 0.002, 0.0048, -0.044);
      latticeFrameGroup.add(topWall);

      const botWall = new THREE.Mesh(sleeveCapPlateGeo, redPla);
      botWall.position.set(sx + side * 0.002, -0.0048, -0.044);
      latticeFrameGroup.add(botWall);

      const innerCheek = new THREE.Mesh(sleeveOuterWallGeo, redPla);
      innerCheek.position.set(sx - side * 0.0092, 0, -0.044);
      latticeFrameGroup.add(innerCheek);

      const outerCheek = new THREE.Mesh(sleeveOuterWallGeo, redPla);
      outerCheek.position.set(sx + side * 0.0098, 0, -0.044);
      latticeFrameGroup.add(outerCheek);

      // Rear upper structural sleeve boss tying strut cleanly into the rear peak of the red side wall
      const rearSleeve = new THREE.Mesh(rearBraceBlockGeo, redPla);
      rearSleeve.position.set(sx + side * 0.003, -0.0042, -0.140);
      latticeFrameGroup.add(rearSleeve);
    }

    // Twin Perforated Silver Machined Aluminum Struts (14 × 4.5 × 270 mm at x = ±0.062 m)
    const strutLen = 0.270;
    const strutStartS = 0.005;
    const strutMidZ = -(strutStartS + strutLen * 0.5);
    const alumStrutGeo = roundedBox(0.014, 0.0045, strutLen, 0.0007, 1);
    for (const side of [-1, 1] as const) {
      const strut = new THREE.Mesh(alumStrutGeo, perfAlum);
      strut.name = side < 0 ? "AluminumStrut_Perforated_L" : "AluminumStrut_Perforated_R";
      strut.position.set(side * 0.062, 0, strutMidZ);
      latticeFrameGroup.add(strut);
    }

    // 12 evenly spaced dark recessed circular mounting holes (Ø4.2 mm) along EACH aluminum strut (24 total, 1 InstancedMesh)
    const holesPerStrut = 12;
    const strutHoleGeo = useSharedGeo("alum-strut-hole-v1", () =>
      new THREE.CylinderGeometry(0.0021, 0.0021, 0.0049, seg(12, 8)),
    );
    const strutHoleRimGeo = useSharedGeo("alum-strut-hole-rim-v1", () => {
      const geo = new THREE.TorusGeometry(0.0022, 0.00028, 6, seg(12, 8));
      geo.rotateX(Math.PI / 2);
      return geo;
    });
    const strutHoleInst = new THREE.InstancedMesh(strutHoleGeo, holeDark, holesPerStrut * 2);
    strutHoleInst.name = "AluminumStruts_PerforatedHoles_Instanced";
    const strutRimInst = new THREE.InstancedMesh(strutHoleRimGeo, screwSteel, holesPerStrut * 2);
    strutRimInst.name = "AluminumStruts_HoleChamfers_Instanced";
    let hIdx = 0;
    for (const side of [-1, 1] as const) {
      const hx = side * 0.062;
      for (let i = 0; i < holesPerStrut; i++) {
        const hz = -(strutStartS + 0.015 + (i / (holesPerStrut - 1)) * (strutLen - 0.030));
        writeInstTranslate(strutHoleInst, hIdx, hx, 0, hz);
        writeInstTranslate(strutRimInst, hIdx, hx, 0.00232, hz);
        hIdx++;
      }
    }
    latticeFrameGroup.add(
      finalizeInstancedMesh(strutHoleInst, true, [0, 0, strutMidZ, 0.16]),
      finalizeInstancedMesh(strutRimInst, true, [0, 0.0023, strutMidZ, 0.16]),
    );

    // -------------------------------------------------------------------------
    // 3. SOARING ANGLED CRIMSON-RED 3D-PRINTED 3×5 OPEN-GRID AERIAL LATTICE RACK
    //    4 longitudinal square rails × 6 transverse cross-rungs + 2 wide solid
    //    crimson fastener saddle plates with stainless M4 socket screw heads!
    // -------------------------------------------------------------------------
    const latticeSFront = 0.090;
    const latticeSBack = 0.395;
    const latticeLen = latticeSBack - latticeSFront; // 305 mm (5 open longitudinal bays)
    const latticeMidZ = -(latticeSFront + latticeSBack) * 0.5;
    const latticeY = 0.0056; // Seated cleanly flush atop the 4.5 mm silver struts
    const railXs = [-0.087, -0.029, 0.029, 0.087] as const; // 3 open lateral bays across 174 mm width
    const rungCount = 6; // 6 transverse cross-rungs -> 3×5 open grid!

    // 4 longitudinal square crimson rails (5.6 × 5.6 mm)
    const longRailGeo = roundedBox(0.0056, 0.0056, latticeLen + 0.0056, 0.0008, 1);
    for (let r = 0; r < railXs.length; r++) {
      const rail = new THREE.Mesh(longRailGeo, redPla);
      rail.name = `RedAerialLattice_LongRail_${r}`;
      rail.position.set(railXs[r], latticeY, latticeMidZ);
      latticeFrameGroup.add(rail);
    }

    // 6 transverse crimson cross-rungs (180 mm × 5.6 × 5.6 mm)
    const crossRungGeo = roundedBox(0.180, 0.0056, 0.0056, 0.0008, 1);
    for (let c = 0; c < rungCount; c++) {
      const rz = -(latticeSFront + (c / (rungCount - 1)) * latticeLen);
      const rung = new THREE.Mesh(crossRungGeo, redPla);
      rung.name = `RedAerialLattice_CrossRung_${c}`;
      rung.position.set(0, latticeY, rz);
      latticeFrameGroup.add(rung);
    }

    // 2 wide solid crimson-red fastener saddle plates bridging over the twin aluminum struts (frame_01/14/16)
    const saddleLen = (latticeLen / (rungCount - 1)) * 2 + 0.006; // Spans the lower 2 grid bays (s = 0.090..0.212)
    const saddleMidZ = -(latticeSFront + latticeLen * 0.2);
    const saddlePlateGeo = roundedBox(0.036, 0.0058, saddleLen, 0.0009, 1);
    const saddleScrewCoords: Array<[number, number]> = [];
    for (const side of [-1, 1] as const) {
      const plateX = side * 0.058;
      const saddle = new THREE.Mesh(saddlePlateGeo, redPla);
      saddle.name = side < 0 ? "RedAerialLattice_SaddlePlate_L" : "RedAerialLattice_SaddlePlate_R";
      saddle.position.set(plateX, latticeY + 0.0003, saddleMidZ);
      latticeFrameGroup.add(saddle);

      // 3 stainless M4 socket screw heads per crimson saddle plate fastening directly to the silver struts
      for (const szOff of [-0.042, 0.0, 0.042]) {
        saddleScrewCoords.push([side * 0.062, saddleMidZ + szOff]);
      }
    }
    addInstancedM3Screws(
      latticeFrameGroup,
      saddleScrewCoords,
      latticeY + 0.0033,
      screwSteel,
      holeDark,
    );

    latticeCenterAnchor = new THREE.Object3D();
    latticeCenterAnchor.name = "Anchor_red-aerial-lattice";
    latticeCenterAnchor.position.set(0, latticeY + 0.006, latticeMidZ);
    latticeFrameGroup.add(latticeCenterAnchor);
    yield { name: "blanket-arm:forearm", major: false };

    // Preserve exported armShoulderGroup / armElbowGroup / wristGroup / jaw groups cleanly
    // (static rigid superstructure keeps animation calls in PyroBotExperience & pyroTalkStage 100% safe!)
    armShoulderGroup = new THREE.Group();
    armShoulderGroup.name = "BlanketArm_Shoulder";
    armShoulderGroup.position.set(0, ARM_SHOULDER_Y, armBaseZ);

    armElbowGroup = new THREE.Group();
    armElbowGroup.name = "BlanketArm_Elbow";
    // World anchor sits right on the crimson side truss & aluminum strut spine (0, 0.218, -0.056)
    armElbowGroup.position.set(0, 0.038, -0.112);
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

    // Hit proxies covering both crimson red side truss walls + rear tie-plate + soaring 3×5 lattice & struts
    const leftWallHitGeo = new THREE.BoxGeometry(0.022, 0.190, 0.190);
    leftWallHitGeo.translate(-0.074, 0.166, -0.028);
    const rightWallHitGeo = new THREE.BoxGeometry(0.022, 0.190, 0.190);
    rightWallHitGeo.translate(0.074, 0.166, -0.028);
    const crossbarHitGeo = new THREE.BoxGeometry(0.156, 0.022, 0.022);
    crossbarHitGeo.translate(0, 0.158, -0.012);
    addHitProxy(mergeProxyGeometries([leftWallHitGeo, rightWallHitGeo, crossbarHitGeo]));

    latticeHitProxy = addHitProxy(
      new THREE.BoxGeometry(0.188, 0.028, latticeLen + 0.088),
      [0, latticeY, -(latticeSFront - 0.044 + (latticeLen + 0.088) * 0.5)],
      [0, 0, 0],
      latticeFrameGroup,
    );
    finish();
  }
  yield { name: "blanket-arm", major: true };

  // =========================================================================
  // PHASE 7: FRONT BRIGHT YELLOW WOVEN FIRE BLANKET & FORWARD CANOPY (`fire-blanket`)
  //     Protrudes directly FORWARD (+Z: z = +0.102..+0.284 m canopy hood,
  //     x = ±0.098 m, top y = 0.120 m) beneath the elevated Logitech C925e webcam:
  //       • Internal dark matte skeletal forward deployment hood frame
  //       • Sculpted continuous watertight BufferGeometry bright yellow woven
  //         fire blanket (mats.yellowFireBlanket) draping smoothly over the
  //         boxy rounded-edge hood, hanging down both side skirts with soft
  //         ripples (y = 0.018..0.120 m), and cascading gracefully forward onto
  //         the floor (z = +0.284..+0.382 m, y = 0.004..0.120 m) with realistic
  //         asymmetric draped pleats!
  // =========================================================================
  {
    const { contentOffset: g, useMat, addHitProxy, finish } =
      beginComponent("fire-blanket");
    const clothMat = useMat(baseMats.yellowFireBlanket);
    clothMat.vertexColors = true;
    clothMat.polygonOffset = false;
    clothMat.roughness = 0.88;
    clothMat.envMapIntensity = 0.56;
    if (clothMat.normalScale) {
      clothMat.normalScale.set(1.18, 1.18);
    }

    const hoodFrameDark = useMat(baseMats.darkAnodized);
    hoodFrameDark.color.set("#151921");
    hoodFrameDark.roughness = 0.72;
    hoodFrameDark.metalness = 0.25;
    const redMountRail = useMat(baseMats.redPlaTruss);

    // Position blanketPivotGroup at (0, 0.088, 0.190) with rotation.x = 0 so idle sits
    // dead-accurate in front of the chassis AND Ch. 4 deployment glides it straight forward
    // onto the cooktop fire without any vertical jump!
    const pivotOriginY = 0.088;
    const pivotOriginZ = 0.190;
    blanketPivotGroup = new THREE.Group();
    blanketPivotGroup.name = "FireBlanket_Pivot";
    blanketPivotGroup.position.set(0, pivotOriginY, pivotOriginZ);
    blanketPivotGroup.rotation.x = 0;

    // -------------------------------------------------------------------------
    // 1. INTERNAL DARK MATTE SKELETAL FORWARD DEPLOYMENT HOOD FRAME
    //    Strictly tucked inside the sculpted yellow blanket envelope (z = +0.106..+0.276,
    //    x = ±0.090, y = 0.048..0.114) so zero frame pokes through the woven cloth.
    // -------------------------------------------------------------------------
    const hoodFrameGroup = new THREE.Group();
    hoodFrameGroup.name = "FireBlanket_InternalSkeletalHoodFrame";
    blanketPivotGroup.add(hoodFrameGroup);

    // Front crimson chassis mount crossbar linking the forward hood into the lower Freenove deck
    const frontRedMountBar = new THREE.Mesh(
      roundedBox(0.156, 0.011, 0.010, 0.0014, 1),
      redMountRail,
    );
    frontRedMountBar.position.set(0, 0.072 - pivotOriginY, 0.105 - pivotOriginZ);
    hoodFrameGroup.add(frontRedMountBar);

    // Twin longitudinal top skeletal hood rails + front & rear crossbars
    const topRailGeo = roundedBox(0.007, 0.007, 0.166, 0.0012, 1);
    const sideDropStrutGeo = roundedBox(0.006, 0.064, 0.008, 0.001, 1);
    const lowerSideTieGeo = roundedBox(0.006, 0.006, 0.156, 0.001, 1);
    for (const side of [-1, 1] as const) {
      const fx = side * 0.089;
      const topRail = new THREE.Mesh(topRailGeo, hoodFrameDark);
      topRail.position.set(fx, 0.112 - pivotOriginY, 0.191 - pivotOriginZ);
      hoodFrameGroup.add(topRail);

      const lowerTie = new THREE.Mesh(lowerSideTieGeo, hoodFrameDark);
      lowerTie.position.set(fx, 0.052 - pivotOriginY, 0.191 - pivotOriginZ);
      hoodFrameGroup.add(lowerTie);

      for (const sz of [0.114, 0.268]) {
        const leg = new THREE.Mesh(sideDropStrutGeo, hoodFrameDark);
        leg.position.set(fx, 0.082 - pivotOriginY, sz - pivotOriginZ);
        hoodFrameGroup.add(leg);
      }
    }

    const crossBarGeo = roundedBox(0.184, 0.007, 0.007, 0.0012, 1);
    for (const cz of [0.110, 0.272]) {
      const bar = new THREE.Mesh(crossBarGeo, hoodFrameDark);
      bar.position.set(0, 0.112 - pivotOriginY, cz - pivotOriginZ);
      hoodFrameGroup.add(bar);
    }

    // -------------------------------------------------------------------------
    // 2. HIGH-RESOLUTION SCULPTED CURVED BRIGHT YELLOW WOVEN FIRE BLANKET
    //    One continuous seamless watertight double-sided BufferGeometry sheet
    //    draping over the boxy rounded-edge top hood (z = +0.102..+0.284,
    //    x = ±0.098, y = 0.120), hanging down both left & right side skirts
    //    with organic ripples (y = 0.018..0.120), and cascading gracefully
    //    forward onto the floor (z = +0.284..+0.382, y = 0.004..0.120) with
    //    authentic asymmetric draped pleats (frame_01/10/14/16)!
    // -------------------------------------------------------------------------
    const createDrapedYellowBlanketGeometry = (): THREE.BufferGeometry => {
      const nu = seg(48, 28);
      const nv = seg(48, 28);
      const cols = nu + 1;
      const rows = nv + 1;
      const faceVerts = cols * rows;
      const edgeVerts = cols * 2 * 2 + rows * 2 * 2;
      const totalVerts = faceVerts * 2 + edgeVerts;
      const faceIndices = nu * nv * 6;
      const edgeIndices = (nu * 2 + nv * 2) * 6;
      const totalIndices = faceIndices * 2 + edgeIndices;

      const positions = new Float32Array(totalVerts * 3);
      const uvs = new Float32Array(totalVerts * 2);
      const colors = new Float32Array(totalVerts * 3);
      const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
      const indices = new IndexArray(totalIndices);

      const hoodHalfW = 0.098;
      const hoodBackZ = 0.102;
      const hoodFrontZ = 0.284;
      const hoodLen = hoodFrontZ - hoodBackZ; // 0.182 m
      const hoodTopY = 0.120;
      const rFillet = 0.015;
      const coreW = hoodHalfW - rFillet; // 0.083 m
      const coreL = hoodLen - rFillet;   // 0.167 m
      const arcLen = Math.PI * 0.5 * rFillet;
      const halfSpanS = 0.194; // 96 mm side skirt overhang per side -> hangs to y ≈ 0.020 m
      const spanT = 0.332;     // 182 mm top hood + 150 mm cascading front apron -> z ≈ 0.382 m
      const halfThick = 0.0014; // 2.8 mm plush woven fire blanket thickness

      const midX = new Float32Array(faceVerts);
      const midY = new Float32Array(faceVerts);
      const midZ = new Float32Array(faceVerts);
      const aoGrid = new Float32Array(faceVerts);

      for (let iv = 0; iv <= nv; iv++) {
        const vFrac = iv / nv;
        const t = vFrac * spanT;
        for (let iu = 0; iu <= nu; iu++) {
          const uFrac = iu / nu;
          const u = uFrac * 2 - 1; // -1..+1
          const signU = u < 0 ? -1 : 1;

          // Slightly taper rear-most side skirt edge so it drapes cleanly ahead of front tires (z <= 0.1045)
          const rearSkirtTaper = 1 - 0.10 * (1 - THREE.MathUtils.smoothstep(vFrac, 0.0, 0.14));
          const s = u * halfSpanS * rearSkirtTaper;
          const sAbs = Math.abs(s);

          const ovX = Math.max(0, sAbs - coreW);
          const ovZ = Math.max(0, t - coreL);
          const ov = Math.hypot(ovX, ovZ);

          const baseX = THREE.MathUtils.clamp(s, -coreW, coreW);
          const baseZ = hoodBackZ + Math.min(t, coreL);

          let wx: number;
          let wy: number;
          let wz: number;
          let pleatAo = 1.0;

          if (ov <= 1e-6) {
            // Flat slightly pillowed top canopy over the internal skeletal hood frame
            const sag =
              -0.0028 *
              Math.cos((s / coreW) * Math.PI * 0.5) *
              Math.sin((t / coreL) * Math.PI);
            const microRipple =
              0.0009 * Math.sin(s * 30.0 + t * 18.0) +
              0.0005 * Math.cos(s * 54.0 - t * 24.0);
            // Soft rounded rear tuck lip at z = 0.102 right beneath the Logitech webcam pedestal
            const rearTuck = 1 - THREE.MathUtils.smoothstep(t, 0.0, 0.016);
            wx = baseX;
            wy = hoodTopY + sag + microRipple - rearTuck * 0.0052;
            wz = baseZ - rearTuck * 0.0018;
            pleatAo = 0.985 + 0.015 * Math.cos((s / coreW) * Math.PI * 0.5) - rearTuck * 0.07;
          } else {
            const dirX = signU * (ovX / ov);
            const dirZ = ovZ / ov;
            const frontWeight = THREE.MathUtils.smoothstep(dirZ, 0.04, 0.86);

            const theta = Math.min(ov / rFillet, Math.PI * 0.5);
            const horizShoulder = rFillet * Math.sin(theta);
            const dropShoulder = rFillet * (1 - Math.cos(theta));
            const hang = Math.max(0, ov - arcLen);
            const hangFrac = THREE.MathUtils.clamp(hang / 0.115, 0, 1);

            // Smooth vertical descent cushioned softly onto the floor (strictly y >= 0.0045 m)
            const dropRate = THREE.MathUtils.lerp(0.94, 0.80, frontWeight);
            const yRaw = hoodTopY - dropShoulder - hang * dropRate;
            const yFloorBase = THREE.MathUtils.lerp(0.017, 0.0055, frontWeight);
            const aboveFloor = yRaw - yFloorBase;
            const kFloor = 0.016;
            const ySoftFloor =
              yFloorBase + 0.5 * (aboveFloor + Math.sqrt(aboveFloor * aboveFloor + kFloor * kFloor));
            const yBlended = THREE.MathUtils.lerp(yRaw, ySoftFloor, THREE.MathUtils.smoothstep(hang, 0.0, 0.045));

            // Deflected floor cloth advances smoothly forward & outward
            const verticalStopped = Math.max(0, yBlended - yRaw);
            const horizSweep =
              hang * THREE.MathUtils.lerp(0.10, 0.54, frontWeight) +
              verticalStopped * THREE.MathUtils.lerp(0.32, 0.88, frontWeight);

            wx = baseX + dirX * (horizShoulder + horizSweep);
            wz = baseZ + dirZ * (horizShoulder + horizSweep);
            wy = yBlended;

            // Keep rear-most side skirt hem tucked forward past front yellow wheel outer radius (z = 0.1045)
            const rearClearMask = (1 - THREE.MathUtils.smoothstep(t, 0.0, 0.055)) * (1 - frontWeight);
            wz += rearClearMask * hangFrac * 0.016;
            wy += rearClearMask * hangFrac * 0.012;

            // Organic soft vertical curtain ripples on both hanging side skirts
            const sideWeight = 1 - frontWeight * 0.65;
            const sideWave =
              (0.0054 * Math.sin(t * 40.0 + signU * 1.15) +
                0.0028 * Math.cos(t * 72.0 - 0.55)) *
              Math.pow(hangFrac, 1.15) *
              sideWeight;
            wx += signU * sideWave;

            // Signature asymmetric front cascade flare & draped floor pleats (frame_01/10/14/16)
            const cascadeT = THREE.MathUtils.clamp(hang / 0.132, 0, 1);
            const cascadePow = Math.pow(cascadeT, 1.2);
            const asymFlareX =
              (u < 0 ? -0.036 : 0.025) *
              Math.pow(Math.abs(u), 1.32) *
              cascadePow *
              frontWeight;
            wx += asymFlareX;

            const pleat =
              (0.0112 * Math.sin(u * 5.6 + 0.65) +
                0.0062 * Math.cos(u * 9.8 - 0.55) +
                0.0044 * Math.sin(u * 3.1 - 0.9)) *
              cascadePow *
              frontWeight;
            wy += Math.max(-0.0022, pleat * 0.72 + 0.0038 * cascadeT * frontWeight);
            wz +=
              pleat * 0.92 -
              (u > 0.15 ? 0.012 * Math.sin((u - 0.15) * 2.4) * cascadeT * frontWeight : 0);

            // Guarantee strict floor clearance (y >= 0.0042 m everywhere)
            if (wy < 0.0042) wy = 0.0042;

            // Warm subtle ambient occlusion inside deep pleat troughs & lower hanging folds
            const waveNorm = THREE.MathUtils.clamp((pleat + sideWave * 0.6) / 0.016, -1, 1);
            pleatAo = THREE.MathUtils.clamp(0.91 + 0.09 * waveNorm - 0.04 * hangFrac, 0.80, 1.0);
          }

          const idx = iv * cols + iu;
          midX[idx] = wx;
          midY[idx] = wy - pivotOriginY;
          midZ[idx] = wz - pivotOriginZ;
          aoGrid[idx] = pleatAo;
        }
      }

      // Compute smooth surface normals via central differences to offset outer (+halfThick) & inner (-halfThick) faces
      const botBase = faceVerts;
      for (let iv = 0; iv <= nv; iv++) {
        const ivPrev = Math.max(0, iv - 1);
        const ivNext = Math.min(nv, iv + 1);
        const vFrac = iv / nv;
        for (let iu = 0; iu <= nu; iu++) {
          const iuPrev = Math.max(0, iu - 1);
          const iuNext = Math.min(nu, iu + 1);
          const uFrac = iu / nu;
          const idx = iv * cols + iu;

          const iL = iv * cols + iuPrev;
          const iR = iv * cols + iuNext;
          const iB = ivPrev * cols + iu;
          const iF = ivNext * cols + iu;

          // T_u (along +u) and T_v (along +v); outward normal is T_v × T_u
          const tux = midX[iR] - midX[iL];
          const tuy = midY[iR] - midY[iL];
          const tuz = midZ[iR] - midZ[iL];
          const tvx = midX[iF] - midX[iB];
          const tvy = midY[iF] - midY[iB];
          const tvz = midZ[iF] - midZ[iB];

          let nx = tvy * tuz - tvz * tuy;
          let ny = tvz * tux - tvx * tuz;
          let nz = tvx * tuy - tvy * tux;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          nx /= nLen;
          ny /= nLen;
          nz /= nLen;

          const mx = midX[idx];
          const my = midY[idx];
          const mz = midZ[idx];
          const ao = aoGrid[idx];

          // Outer face (+N * halfThick)
          const tOff = idx * 3;
          const tUv = idx * 2;
          positions[tOff] = mx + nx * halfThick;
          positions[tOff + 1] = my + ny * halfThick;
          positions[tOff + 2] = mz + nz * halfThick;
          uvs[tUv] = uFrac;
          uvs[tUv + 1] = vFrac;
          colors[tOff] = ao;
          colors[tOff + 1] = ao;
          colors[tOff + 2] = ao;

          // Inner underside face (-N * halfThick)
          const bIdx = botBase + idx;
          const bOff = bIdx * 3;
          const bUv = bIdx * 2;
          positions[bOff] = mx - nx * halfThick;
          positions[bOff + 1] = my - ny * halfThick;
          positions[bOff + 2] = mz - nz * halfThick;
          uvs[bUv] = 1 - uFrac;
          uvs[bUv + 1] = vFrac;
          const innerAo = ao * 0.74;
          colors[bOff] = innerAo;
          colors[bOff + 1] = innerAo;
          colors[bOff + 2] = innerAo;
        }
      }

      let iOff = 0;
      // Outer surface triangles: T_v × T_u = outward normal -> (a, d, c), (a, c, b)
      for (let iv = 0; iv < nv; iv++) {
        for (let iu = 0; iu < nu; iu++) {
          const a = iv * cols + iu;
          const b = a + 1;
          const c = a + cols + 1;
          const d = a + cols;
          indices[iOff++] = a;
          indices[iOff++] = d;
          indices[iOff++] = c;
          indices[iOff++] = a;
          indices[iOff++] = c;
          indices[iOff++] = b;
        }
      }

      // Inner underside triangles: reversed winding -> inward normal -> (a, c, d), (a, b, c)
      for (let iv = 0; iv < nv; iv++) {
        for (let iu = 0; iu < nu; iu++) {
          const a = botBase + iv * cols + iu;
          const b = a + 1;
          const c = a + cols + 1;
          const d = a + cols;
          indices[iOff++] = a;
          indices[iOff++] = c;
          indices[iOff++] = d;
          indices[iOff++] = a;
          indices[iOff++] = b;
          indices[iOff++] = c;
        }
      }

      // Four watertight stitched perimeter hem edge walls with guaranteed outward winding
      let vCursor = faceVerts * 2;
      const emitHemWall = (
        count: number,
        getGridIndex: (k: number) => number,
        flipWinding: boolean,
      ) => {
        const wallBase = vCursor;
        for (let k = 0; k < count; k++) {
          const gIdx = getGridIndex(k);
          const uCoord = k / Math.max(1, count - 1);
          const ao = aoGrid[gIdx];

          const srcTop = gIdx * 3;
          const dstTop = vCursor * 3;
          const dstTopUv = vCursor * 2;
          positions[dstTop] = positions[srcTop];
          positions[dstTop + 1] = positions[srcTop + 1];
          positions[dstTop + 2] = positions[srcTop + 2];
          uvs[dstTopUv] = uCoord;
          uvs[dstTopUv + 1] = 0.012;
          colors[dstTop] = ao;
          colors[dstTop + 1] = ao;
          colors[dstTop + 2] = ao;
          vCursor++;

          const srcBot = (botBase + gIdx) * 3;
          const dstBot = vCursor * 3;
          const dstBotUv = vCursor * 2;
          positions[dstBot] = positions[srcBot];
          positions[dstBot + 1] = positions[srcBot + 1];
          positions[dstBot + 2] = positions[srcBot + 2];
          uvs[dstBotUv] = uCoord;
          uvs[dstBotUv + 1] = 0.024;
          colors[dstBot] = ao * 0.90;
          colors[dstBot + 1] = ao * 0.90;
          colors[dstBot + 2] = ao * 0.90;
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

      // Rear tucked hem (-Z outward)
      emitHemWall(cols, (iu) => iu, true);
      // Front floor cascade hem (+Z outward)
      emitHemWall(cols, (iu) => nv * cols + iu, false);
      // Left hanging skirt hem (-Y outward)
      emitHemWall(rows, (iv) => iv * cols, false);
      // Right hanging skirt hem (-Y outward)
      emitHemWall(rows, (iv) => iv * cols + nu, true);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.setIndex(new THREE.BufferAttribute(indices, 1));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      return geo;
    };

    const drapedYellowBlanketGeo = useSharedGeo(
      "fire-blanket-front-yellow-canopy-v1",
      createDrapedYellowBlanketGeometry,
    );
    blanketMesh = new THREE.Mesh(drapedYellowBlanketGeo, clothMat);
    blanketMesh.name = "FrontCanopy_YellowFireBlanket_Cloth";
    blanketPivotGroup.add(blanketMesh);

    // Canonical callout anchor on top-center of the bright yellow fire blanket canopy (world y ≈ 0.120, z ≈ 0.205)
    blanketCenterAnchor = new THREE.Object3D();
    blanketCenterAnchor.name = "Anchor_fire-blanket-center";
    blanketCenterAnchor.position.set(0, 0.120 - pivotOriginY, 0.205 - pivotOriginZ);
    blanketPivotGroup.add(blanketCenterAnchor);
    yield { name: "fire-blanket:cloth", major: false, heavy: true };

    g.add(blanketPivotGroup);

    // Hit proxies parented to blanketPivotGroup covering the forward yellow hood canopy,
    // both hanging side skirts, and the cascading floor pleats (clears front wheels & webcam!)
    const hoodHitGeo = new THREE.BoxGeometry(0.214, 0.104, 0.184);
    hoodHitGeo.translate(0, 0.070 - pivotOriginY, 0.194 - pivotOriginZ);
    const cascadeHitGeo = new THREE.BoxGeometry(0.278, 0.068, 0.108);
    cascadeHitGeo.translate(0, 0.036 - pivotOriginY, 0.334 - pivotOriginZ);
    addHitProxy(
      mergeProxyGeometries([hoodHitGeo, cascadeHitGeo]),
      [0, 0, 0],
      [0, 0, 0],
      blanketPivotGroup,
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
    if (componentId === "ai-camera" && cameraTiltGroup) {
      cameraTiltGroup.updateWorldMatrix(true, false);
      cameraTiltGroup.getWorldPosition(outWorld);
      return true;
    }
    if (componentId === "blanket-arm") {
      const targetAnchor =
        hitObject && latticeHitProxy && hitObject === latticeHitProxy && latticeCenterAnchor
          ? latticeCenterAnchor
          : armElbowGroup;
      if (targetAnchor) {
        targetAnchor.updateWorldMatrix(true, false);
        targetAnchor.getWorldPosition(outWorld);
        return true;
      }
    }
    if (componentId === "battery-pack" && hitObject) {
      if (powerBankHitProxy && hitObject === powerBankHitProxy && powerBankAnchor) {
        powerBankAnchor.updateWorldMatrix(true, false);
        powerBankAnchor.getWorldPosition(outWorld);
        return true;
      }
      if (usbHubHitProxy && hitObject === usbHubHitProxy && usbHubAnchor) {
        usbHubAnchor.updateWorldMatrix(true, false);
        usbHubAnchor.getWorldPosition(outWorld);
        return true;
      }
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
      setLiveLedIntensity("camera-status", 0.32);
      return;
    }

    if (prefersReducedMotion) {
      // Calm, static precision-instrument illumination under prefers-reduced-motion: reduce
      setLiveLedIntensity("shield-pwr", 1.65);
      setLiveLedIntensity("shield-tx", 1.35);
      setLiveLedIntensity("uno-pwr", 1.65);
      setLiveLedIntensity("uno-tx", 1.25);
      setLiveLedIntensity("uno-rx", 0.95);
      setLiveLedIntensity("camera-status", 2.6);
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
    setLiveLedIntensity("camera-status", 2.25 + camBreath * 0.65);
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

    if (!skipCanvasRedraw) {
      baseMats.unoMatrixDisplay.update(mode, effectiveTime);
    }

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
    powerBankAnchor = null;
    usbHubAnchor = null;
    latticeCenterAnchor = null;
    powerBankHitProxy = null;
    usbHubHitProxy = null;
    latticeHitProxy = null;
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