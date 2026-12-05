import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  createKitchenCounterAsync,
  type KitchenCounterRig,
} from "../scene/kitchenCounter";
import {
  createFireCooktopRig,
  type FireCooktopRig,
} from "../scene/fireEffect";
import {
  createPBRTextures,
  flushDeferredProceduralTextures,
  getDeferredProceduralTextureCount,
  prewarmDeferredBlanketTextures,
  type PBRTextureSet,
} from "../scene/textures";
import {
  createInstantPlaceholderCubeUvTexture,
  prefetchPrebakedIbl,
  supportsHalfFloatCubeUv,
} from "../scene/prebakedIbl";

export interface SimCameraState {
  standoffCm: number; // 18..130 (default 42)
  xOffsetCm: number; // -40..+40 lateral shift from steering
  throttle: number; // -1..1
  steer: number; // -1..1
  fireActive: boolean;
  blanketLoaded: boolean;
  deployProgress: number; // 0..1 (0 = stowed upright, 0..0.58 = 180° arm swing down, 0.45..1 = blanket drape & smother)
  peakTempC: number;
  armAngleDeg: number; // 0..180
  ledBarOn: boolean;
  visionMode: "rgb" | "thermal" | "detection";
  palette: "ironbow" | "white_hot" | "arctic";
  manualStop: boolean;
  reducedMotion: boolean;
}

export interface ProjectedFireBox {
  visible: boolean;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export interface SimKitchenCameraController {
  mount: (container: HTMLElement) => Promise<void>;
  setState: (next: Partial<SimCameraState>) => void;
  setActive: (active: boolean) => void;
  getProjectedFireBox: () => ProjectedFireBox;
  getFps: () => number;
  dispose: () => void;
}

type ThermalPaletteKey = SimCameraState["palette"];

const DEFAULT_STATE: SimCameraState = {
  standoffCm: 42,
  xOffsetCm: 0,
  throttle: 0,
  steer: 0,
  fireActive: true,
  blanketLoaded: true,
  deployProgress: 0,
  peakTempC: 482,
  armAngleDeg: 0,
  ledBarOn: false,
  visionMode: "rgb",
  palette: "ironbow",
  manualStop: false,
  reducedMotion: false,
};

// Cooktop & skillet world anchor from kitchenCounter.ts / fireEffect.ts
const SKILLET_WORLD_Z = 0.46;
const CAMERA_BASE_Y = 0.235;
const CAMERA_LOOK_Y = 0.095;
const BASE_V_FOV_DEG = 48;
const MIN_V_FOV_DEG = 35;
const MAX_V_FOV_DEG = 62;
const MAX_H_FOV_RAD = THREE.MathUtils.degToRad(88);
const MIN_H_FOV_RAD = THREE.MathUtils.degToRad(62);
const COOLING_DURATION_SEC = 4.5;
const BLANKET_HANDOFF_START = 0.49;
const BLANKET_HANDOFF_END = 0.57;
const BLANKET_TOUCHDOWN_THRESHOLD = 0.58;
const COOKTOP_DRAPE_HANDOFF_MIN = 0.46;

// Single straight 180° pivoting boom arm + front T-spreader rail kinematics (world space)
// Seated T-spreader bar at y = 0.0815 m places the 3.6 mm pre-spread fiberglass blanket underside
// at y = 0.0749 m — flush rim contact with the rolled stainless skillet rim (SKILLET_RIM_Y = 0.0748 m).
const ARM_PIVOT_OFFSET_Y = 0.03;
const ARM_PIVOT_OFFSET_Z = 0.125;
const ARM_REST_TARGET_Y = 0.0815;
const ARM_REST_SETTLE_DROP = 0.0012;
const ARM_DEFAULT_PIVOT_Z = 0.04 + ARM_PIVOT_OFFSET_Z; // 0.165 m at default 42 cm standoff
const ARM_DEFAULT_DZ = SKILLET_WORLD_Z - ARM_DEFAULT_PIVOT_Z; // 0.295 m
const ARM_DEFAULT_DY = ARM_REST_TARGET_Y - (CAMERA_BASE_Y + ARM_PIVOT_OFFSET_Y); // -0.1835 m
const ARM_BOOM_LENGTH = Math.hypot(ARM_DEFAULT_DZ, ARM_DEFAULT_DY); // 0.3474 m
const ATTACHED_BLANKET_SIZE = 0.266; // Exact match to fireEffect.ts 14×14″ EN 1869 fiberglass blanket

// ---------------------------------------------------------------------------
// FLIR Palette LUT Generator (Ironbow, White Hot, Arctic) — 256×1 DataTexture
// ---------------------------------------------------------------------------
type ColorStop = readonly [number, number, number, number];

const IRONBOW_STOPS: readonly ColorStop[] = [
  [0.0, 2, 3, 14],
  [0.13, 12, 8, 56],
  [0.25, 36, 10, 104],
  [0.43, 106, 17, 136],
  [0.53, 184, 30, 112],
  [0.63, 232, 66, 38],
  [0.72, 248, 116, 18],
  [0.83, 255, 196, 46],
  [0.93, 255, 240, 150],
  [1.0, 255, 254, 248],
];

const WHITE_HOT_STOPS: readonly ColorStop[] = [
  [0.0, 0, 0, 0],
  [0.14, 18, 20, 25],
  [0.25, 44, 48, 55],
  [0.43, 102, 106, 113],
  [0.53, 138, 142, 148],
  [0.63, 174, 177, 182],
  [0.72, 200, 202, 206],
  [0.83, 228, 230, 233],
  [0.94, 246, 247, 249],
  [1.0, 255, 255, 255],
];

const ARCTIC_STOPS: readonly ColorStop[] = [
  [0.0, 3, 8, 26],
  [0.14, 8, 30, 84],
  [0.25, 14, 64, 134],
  [0.43, 28, 152, 212],
  [0.53, 78, 208, 242],
  [0.625, 218, 246, 255],
  [0.72, 254, 232, 142],
  [0.83, 255, 176, 42],
  [0.92, 248, 88, 26],
  [1.0, 228, 24, 48],
];

function createPaletteLutTexture(stops: readonly ColorStop[]): THREE.DataTexture {
  const data = new Uint8Array(256 * 4);
  const lastIdx = stops.length - 1;

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let seg = lastIdx - 1;
    for (let k = 0; k < lastIdx; k++) {
      if (t <= stops[k + 1][0]) {
        seg = k;
        break;
      }
    }
    const a = stops[seg];
    const b = stops[seg + 1];
    const span = Math.max(1e-5, b[0] - a[0]);
    const u = THREE.MathUtils.clamp((t - a[0]) / span, 0, 1);
    const s = u * u * (3 - 2 * u); // Smooth C1 Hermite transition

    const dst = i * 4;
    data[dst] = Math.round(a[1] + (b[1] - a[1]) * s);
    data[dst + 1] = Math.round(a[2] + (b[2] - a[2]) * s);
    data[dst + 2] = Math.round(a[3] + (b[3] - a[3]) * s);
    data[dst + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, 256, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Branch-Free Fullscreen GPU Thermal Shader (ZERO ANGLE HLSL X3595 Warnings)
// ---------------------------------------------------------------------------
const THERMAL_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const THERMAL_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D uSceneTex;
uniform sampler2D uPaletteLut;
uniform vec2 uInvResolution;
uniform vec2 uHotCenter;
uniform vec2 uHotRadius;
uniform float uFireHeat;
uniform float uResidualHeat;
uniform float uTime;
uniform float uReducedMotion;

varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  // Unconditional texture fetches keep derivatives uniform (zero X3595 warnings)
  vec3 c = texture2D(uSceneTex, vUv).rgb;
  vec2 dx = vec2(uInvResolution.x * 1.5, 0.0);
  vec2 dy = vec2(0.0, uInvResolution.y * 1.5);
  vec3 cL = texture2D(uSceneTex, vUv - dx).rgb;
  vec3 cR = texture2D(uSceneTex, vUv + dx).rgb;
  vec3 cD = texture2D(uSceneTex, vUv - dy).rgb;
  vec3 cU = texture2D(uSceneTex, vUv + dy).rgb;

  // Perceptual luminance and subtle thermal silhouette gradient (MSX-style edge clarity)
  const vec3 LUMA_W = vec3(0.2126, 0.7152, 0.0722);
  float luma = dot(c, LUMA_W);
  float lumaL = dot(cL, LUMA_W);
  float lumaR = dot(cR, LUMA_W);
  float lumaD = dot(cD, LUMA_W);
  float lumaU = dot(cU, LUMA_W);
  float lumaAvg = 0.25 * (lumaL + lumaR + lumaD + lumaU);
  float edge = clamp(abs(lumaR - lumaL) + abs(lumaU - lumaD), 0.0, 1.0);

  // Warm combustion signature from RGB flame/ember/coil channels
  float warmCenter = clamp((c.r - c.b) * 1.48 + max(0.0, c.r - c.g) * 0.62, 0.0, 1.0);
  vec3 avgRgb = 0.25 * (cL + cR + cD + cU);
  float warmHalo = clamp((avgRgb.r - avgRgb.b) * 1.35 + max(0.0, avgRgb.r - avgRgb.g) * 0.55, 0.0, 1.0);
  float combustion = max(warmCenter, warmHalo * 0.86);

  // 3D-projected skillet & flame radiant envelope in screen UV
  vec2 safeRad = max(uHotRadius, vec2(0.035));
  vec2 rel = (vUv - uHotCenter) / safeRad;
  float r2 = dot(rel, rel);
  float plumeMask = exp(-r2 * 1.15);
  float coreMask = exp(-r2 * 2.85);
  float panHalo = exp(-r2 * 0.42);

  // Base kitchen radiometric field (~20..35 C -> 0.09..0.30 LUT band)
  float baseTemp = 0.085 + sqrt(clamp(luma, 0.0, 1.0)) * 0.215 + edge * 0.065;

  // Active combustion flame + hot skillet rim (up to 482 C -> 0.85..1.00 LUT band)
  float flameCoreSignal = clamp(
    combustion * (0.58 + 0.62 * sqrt(clamp(luma, 0.0, 1.0))) * (0.55 + 0.65 * panHalo),
    0.0,
    1.0
  );
  float hotBoost = uFireHeat * (flameCoreSignal * 0.78 + coreMask * (0.28 + 0.34 * lumaAvg) + plumeMask * 0.16);

  // Residual thermal soak under draped blanket / cooling induction coil (482 C -> 68 C)
  float residualBoost = uResidualHeat * (plumeMask * 0.36 + panHalo * 0.12 + warmCenter * 0.20);

  float heat = clamp(baseTemp + hotBoost + residualBoost, 0.0, 1.0);

  // Authentic micro-bolometer sensor grain (suppressed under reducedMotion)
  float motionMask = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
  float grain = (hash12(floor(vUv / max(uInvResolution, vec2(1e-4))) + vec2(floor(uTime * 18.0) * 0.137, 0.71)) - 0.5) * 0.015 * motionMask;
  heat = clamp(heat + grain, 0.0, 1.0);

  // FLIR palette LUT lookup
  vec3 thermalCol = texture2D(uPaletteLut, vec2(heat, 0.5)).rgb;

  // Subtle cos^4 LWIR optical vignette on cool ambient pixels only (preserves hot core radiometry)
  vec2 centered = vUv * 2.0 - 1.0;
  float vigR2 = dot(centered, centered);
  float cos2 = 1.0 / (1.0 + 0.055 * vigR2);
  float vig = mix(cos2 * cos2, 1.0, smoothstep(0.32, 0.68, heat));
  thermalCol *= vig;

  gl_FragColor = vec4(thermalCol, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Architectural Side-Wall Enclosure & Instant Frame-1 Commercial Counter Shell
// Guarantees zero side-wall void on ultrawide/phone aspect ratios and sharp
// <50 ms first paint before the full detailed kitchenCounter finishes upgrading.
// ---------------------------------------------------------------------------
interface KitchenShellRig {
  enclosureGroup: THREE.Group;
  instantCounterGroup: THREE.Group;
  setDetailedCounterReady: (ready: boolean) => void;
  dispose: () => void;
}

function createKitchenShellRig(brushedNormalTex: THREE.Texture): KitchenShellRig {
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    ownedGeos.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    ownedMats.push(mat);
    return mat;
  };

  // Permanent side return walls, outer wing extensions, overhead soffit & lower apron
  // eliminate any possibility of exposing dark scene void at extreme ultrawide or phone aspects.
  const enclosureGroup = new THREE.Group();
  enclosureGroup.name = "SimKitchen_Architectural_Enclosure";

  const sideWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#1b212a",
      metalness: 0.36,
      roughness: 0.54,
      normalMap: brushedNormalTex,
      normalScale: new THREE.Vector2(0.08, 0.14),
      envMapIntensity: 0.65,
    }),
  );
  const soffitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#12161d",
      metalness: 0.22,
      roughness: 0.72,
      envMapIntensity: 0.4,
    }),
  );

  // Left & right return walls right inside kitchenCounter's ±4.40 m span
  const sideWallGeo = trackGeo(new THREE.PlaneGeometry(1.42, 2.28));
  for (const side of [-1, 1] as const) {
    const wall = new THREE.Mesh(sideWallGeo, sideWallMat);
    wall.position.set(side * 4.34, 0.38, 0.12);
    wall.rotation.y = side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5;
    enclosureGroup.add(wall);
  }

  // Outer rear wing extensions behind ±4.34..±7.4 m in case extreme grazing views look past wall trim
  const wingGeo = trackGeo(new THREE.PlaneGeometry(3.2, 2.28));
  for (const side of [-1, 1] as const) {
    const wing = new THREE.Mesh(wingGeo, sideWallMat);
    wing.position.set(side * 5.9, 0.38, 0.732);
    wing.rotation.y = Math.PI;
    enclosureGroup.add(wing);
  }

  // Overhead ceiling soffit & deep lower floor closure
  const soffitGeo = trackGeo(new THREE.PlaneGeometry(15.0, 1.48));
  const ceilingMesh = new THREE.Mesh(soffitGeo, soffitMat);
  ceilingMesh.position.set(0, 1.448, 0.12);
  ceilingMesh.rotation.x = Math.PI * 0.5;
  enclosureGroup.add(ceilingMesh);

  const floorMesh = new THREE.Mesh(soffitGeo, soffitMat);
  floorMesh.position.set(0, -0.728, 0.12);
  floorMesh.rotation.x = -Math.PI * 0.5;
  enclosureGroup.add(floorMesh);

  // Lightweight instant brushed-stainless counter + dark glazed backsplash for <50 ms first frame
  const instantCounterGroup = new THREE.Group();
  instantCounterGroup.name = "SimKitchen_Instant_Frame1_Counter";

  const instantSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#808c9a",
      metalness: 0.88,
      roughness: 0.28,
      normalMap: brushedNormalTex,
      normalScale: new THREE.Vector2(0.14, 0.28),
      envMapIntensity: 1.12,
    }),
  );
  const instantTileWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#1b222c",
      metalness: 0.18,
      roughness: 0.34,
      envMapIntensity: 0.78,
    }),
  );

  // Positioned 1.2 mm below y = 0.000 so it never z-fights with fireCooktop's flush induction deck
  const counterTopMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(8.8, 0.048, 1.18)),
    instantSteelMat,
  );
  counterTopMesh.position.set(0, -0.0252, 0.13);
  instantCounterGroup.add(counterTopMesh);

  const coveStripMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(8.8, 0.082, 0.024)),
    instantSteelMat,
  );
  coveStripMesh.position.set(0, 0.04, 0.712);
  instantCounterGroup.add(coveStripMesh);

  const backsplashMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(8.86, 1.48)),
    instantTileWallMat,
  );
  backsplashMesh.position.set(0, 0.76, 0.724);
  backsplashMesh.rotation.y = Math.PI;
  instantCounterGroup.add(backsplashMesh);

  const setDetailedCounterReady = (ready: boolean): void => {
    instantCounterGroup.visible = !ready;
  };

  const dispose = (): void => {
    enclosureGroup.removeFromParent();
    enclosureGroup.clear();
    instantCounterGroup.removeFromParent();
    instantCounterGroup.clear();
    for (const geo of ownedGeos) geo.dispose();
    for (const mat of ownedMats) mat.dispose();
    ownedGeos.length = 0;
    ownedMats.length = 0;
  };

  return { enclosureGroup, instantCounterGroup, setDetailedCounterReady, dispose };
}

// ---------------------------------------------------------------------------
// Single Straight 180° Pivoting Boom Arm + Front T-Spreader Rail + Pre-Spread
// EN 1869 Fiberglass Fire Blanket (anchored at rover front/upper pivot)
// ---------------------------------------------------------------------------
interface StraightArmUpdateParams {
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  chassisRoll: number;
  armSwing: number; // 0 = stowed 180° upright/back, 1 = flush rim contact over skillet center
  deployProgress: number; // 0..1
  fireIntensity: number; // 0..1.25 live flame intensity for rail firelight bounce
  blanketLoaded: boolean;
  retracting: boolean;
  elapsedSec: number;
  reducedMotion: boolean;
}

interface StraightArmRig {
  root: THREE.Group;
  update: (params: StraightArmUpdateParams) => void;
  dispose: () => void;
}

function createPreSpreadBlanketGeometry(size: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size, 14, 14);
  // Orient flat in XZ plane with front +Y normal, u running screen-left (+X) -> screen-right (-X),
  // and v=0 ("PYRO · 14×14″ EN 1869" stitched badge edge) facing toward the POV camera (-Z).
  geo.rotateX(-Math.PI * 0.5);
  geo.rotateY(Math.PI);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const half = size * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / half;
    const nz = z / half;
    const edgeDrop = -(nx * nx * 0.0042 + nz * nz * 0.0068);
    const weavePillow = Math.cos(nx * Math.PI * 0.5) * Math.cos(nz * Math.PI * 0.5) * 0.0028;
    pos.setY(i, edgeDrop + weavePillow);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createStraightArmRig(texSet: PBRTextureSet): StraightArmRig {
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    ownedGeos.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    ownedMats.push(mat);
    return mat;
  };

  // Dedicated CNC arm materials so warm firelight bounce on the descending rails
  // never mutates fireCooktop's shared cooktop materials.
  const armAluminumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#eef4fa",
      emissive: new THREE.Color("#ff6e1a"),
      emissiveIntensity: 0,
      metalness: 0.94,
      roughness: 0.16,
      normalMap: texSet.brushedNormal,
      normalScale: new THREE.Vector2(0.12, 0.34),
      envMapIntensity: 1.68,
    }),
  );

  // Polished chamfered bevel edge rails along boom & T-spreader catch sharp orange firelight streaks
  const armChamferRailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#f7fbff",
      emissive: new THREE.Color("#ff8428"),
      emissiveIntensity: 0,
      metalness: 0.97,
      roughness: 0.095,
      envMapIntensity: 1.98,
    }),
  );

  // Underside machined soffit rails directly facing the upward flame plume
  const armUnderBounceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#f3f8fd",
      emissive: new THREE.Color("#ff6212"),
      emissiveIntensity: 0,
      metalness: 0.95,
      roughness: 0.12,
      envMapIntensity: 1.78,
    }),
  );

  const armDarkAnodizedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#2a384c",
      emissive: new THREE.Color("#c94a0c"),
      emissiveIntensity: 0,
      metalness: 0.89,
      roughness: 0.21,
      normalMap: texSet.brushedNormal,
      normalScale: new THREE.Vector2(0.13, 0.3),
      envMapIntensity: 1.48,
    }),
  );

  const accentOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#d9561a",
      emissive: new THREE.Color("#ff6e1a"),
      emissiveIntensity: 0,
      metalness: 0.5,
      roughness: 0.3,
      envMapIntensity: 1.05,
    }),
  );

  const fastenerSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#dce4ee",
      metalness: 0.96,
      roughness: 0.14,
      envMapIntensity: 1.65,
    }),
  );

  // Dedicated fiberglass blanket material for the arm-mounted pre-spread sheet so handoff opacity
  // transitions never alter fireCooktop's opaque Verlet cloth material or cause z-fighting
  const attachedBlanketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#dad2c2",
      emissive: new THREE.Color("#ff6214"),
      emissiveIntensity: 0,
      map: texSet.blanketMap,
      roughnessMap: texSet.blanketRoughness,
      normalMap: texSet.blanketNormal,
      normalScale: new THREE.Vector2(1.06, 1.06),
      metalness: 0.0,
      roughness: 0.94,
      side: THREE.DoubleSide,
      envMapIntensity: 0.34,
      transparent: true,
      opacity: 1.0,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );

  // Woven crimson nylon corner pull-tabs + lock-stitch bar-tacks
  const crimsonTabMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#c41b1e",
      metalness: 0.0,
      roughness: 0.78,
      envMapIntensity: 0.35,
      transparent: true,
      opacity: 1.0,
    }),
  );
  const stitchThreadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#f4ead7",
      metalness: 0.0,
      roughness: 0.88,
      envMapIntensity: 0.2,
      transparent: true,
      opacity: 1.0,
    }),
  );

  const root = new THREE.Group();
  root.name = "Rover_StraightArm_PivotBase";

  // 1. Stationary rover upper-front pivot stanchion & anodized CNC servo clevis
  const browRailMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.132, 0.012, 0.022, 2, 0.0028)),
    armDarkAnodizedMat,
  );
  browRailMesh.position.set(0, 0.009, -0.006);
  root.add(browRailMesh);

  const clevisEarGeo = trackGeo(new RoundedBoxGeometry(0.011, 0.026, 0.028, 2, 0.0024));
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(clevisEarGeo, armDarkAnodizedMat);
    ear.position.set(side * 0.022, 0.002, 0);
    root.add(ear);
  }

  const axleBarrelMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0082, 0.0082, 0.062, 18)),
    armAluminumMat,
  );
  axleBarrelMesh.rotation.z = Math.PI * 0.5;
  root.add(axleBarrelMesh);

  const bearingRingGeo = trackGeo(new THREE.CylinderGeometry(0.0098, 0.0098, 0.0045, 18));
  for (const side of [-1, 1] as const) {
    const ring = new THREE.Mesh(bearingRingGeo, accentOrangeMat);
    ring.rotation.z = Math.PI * 0.5;
    ring.position.set(side * 0.029, 0, 0);
    root.add(ring);
  }

  // 2. Rotating Single Straight 180° Pivoting Brushed-Aluminum Boom Arm
  const armSwingGroup = new THREE.Group();
  armSwingGroup.name = "Rover_StraightArm_Boom180";
  root.add(armSwingGroup);

  const hubYokeMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.028, 0.026, 0.022, 2, 0.0038)),
    armAluminumMat,
  );
  hubYokeMesh.position.set(0, 0.006, 0);
  armSwingGroup.add(hubYokeMesh);

  // Separately scalable straight shaft group keeps T-spreader & blanket at exact 1:1 proportions
  const boomShaftGroup = new THREE.Group();
  boomShaftGroup.name = "Rover_StraightArm_BoomShaft";
  armSwingGroup.add(boomShaftGroup);

  // Main straight machined 6061-T6 aluminum boom spar
  const mainBoomMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.022, ARM_BOOM_LENGTH, 0.0115, 2, 0.0024)),
    armAluminumMat,
  );
  mainBoomMesh.position.set(0, ARM_BOOM_LENGTH * 0.5, 0);
  boomShaftGroup.add(mainBoomMesh);

  // Dark anodized longitudinal weight-relief channel + twin gleaming polished chamfer rails
  const reliefSpineMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.008, ARM_BOOM_LENGTH * 0.76, 0.0124, 2, 0.0012)),
    armDarkAnodizedMat,
  );
  reliefSpineMesh.position.set(0, ARM_BOOM_LENGTH * 0.49, 0);
  boomShaftGroup.add(reliefSpineMesh);

  // Twin high-polish chamfered outer aluminum rails catching rich firelight highlights during descent
  const bevelRailGeo = trackGeo(
    new RoundedBoxGeometry(0.0038, ARM_BOOM_LENGTH * 0.88, 0.0132, 2, 0.0009),
  );
  for (const side of [-1, 1] as const) {
    const rail = new THREE.Mesh(bevelRailGeo, armChamferRailMat);
    rail.position.set(side * 0.0104, ARM_BOOM_LENGTH * 0.495, 0);
    boomShaftGroup.add(rail);
  }

  // Underside machined firelight-bounce rail strip (local -Z faces downward toward skillet during sweep)
  const boomUnderRailMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.0175, ARM_BOOM_LENGTH * 0.84, 0.0024, 2, 0.0007)),
    armUnderBounceMat,
  );
  boomUnderRailMesh.position.set(0, ARM_BOOM_LENGTH * 0.5, -0.0056);
  boomShaftGroup.add(boomUnderRailMesh);

  // Orange anodized torque calibration collar + mid-span dark anodized cable clamp collars + M3 bolts
  const torqueBandMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.024, 0.006, 0.0142, 2, 0.0012)),
    accentOrangeMat,
  );
  torqueBandMesh.position.set(0, 0.044, 0);
  boomShaftGroup.add(torqueBandMesh);

  const clampCollarGeo = trackGeo(new RoundedBoxGeometry(0.025, 0.009, 0.0148, 2, 0.0016));
  const m3BoltGeo = trackGeo(new THREE.CylinderGeometry(0.0016, 0.0016, 0.016, 10));
  for (const yPos of [0.118, 0.232]) {
    const clamp = new THREE.Mesh(clampCollarGeo, armDarkAnodizedMat);
    clamp.position.set(0, yPos, 0);
    boomShaftGroup.add(clamp);

    for (const side of [-1, 1] as const) {
      const bolt = new THREE.Mesh(m3BoltGeo, fastenerSteelMat);
      bolt.rotation.x = Math.PI * 0.5;
      bolt.position.set(side * 0.0076, yPos, 0);
      boomShaftGroup.add(bolt);
    }
  }

  // 3. Front T-Spreader Rail (clean perpendicular brushed-aluminum crossbar at boom tip)
  const tSpreaderGroup = new THREE.Group();
  tSpreaderGroup.name = "Rover_StraightArm_TSpreader";
  tSpreaderGroup.position.set(0, ARM_BOOM_LENGTH, 0);
  armSwingGroup.add(tSpreaderGroup);

  const tGussetMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.044, 0.014, 0.022, 2, 0.0025)),
    armDarkAnodizedMat,
  );
  tSpreaderGroup.add(tGussetMesh);

  const tReleaseBandMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.032, 0.004, 0.0235, 2, 0.0008)),
    accentOrangeMat,
  );
  tReleaseBandMesh.position.set(0, 0.0036, 0);
  tSpreaderGroup.add(tReleaseBandMesh);

  // Wide front brushed-aluminum T-spreader crossbar spanning the full 14×14″ blanket width
  const spreaderBarMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.278, 0.0095, 0.0115, 2, 0.0025)),
    armAluminumMat,
  );
  tSpreaderGroup.add(spreaderBarMesh);

  // Polished chamfered front/rear specular rails & underside firelight-bounce strip on T-spreader
  const spreaderChamferGeo = trackGeo(new RoundedBoxGeometry(0.272, 0.0026, 0.0028, 2, 0.0007));
  for (const sz of [-1, 1] as const) {
    const edgeRail = new THREE.Mesh(spreaderChamferGeo, armChamferRailMat);
    edgeRail.position.set(0, 0.0028, sz * 0.0054);
    tSpreaderGroup.add(edgeRail);
  }
  const spreaderUnderRail = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.268, 0.0022, 0.0095, 2, 0.0006)),
    armUnderBounceMat,
  );
  spreaderUnderRail.position.set(0, -0.0044, 0);
  tSpreaderGroup.add(spreaderUnderRail);

  const endCapGeo = trackGeo(new RoundedBoxGeometry(0.009, 0.0112, 0.0128, 2, 0.002));
  for (const side of [-1, 1] as const) {
    const cap = new THREE.Mesh(endCapGeo, armDarkAnodizedMat);
    cap.position.set(side * 0.141, 0, 0);
    tSpreaderGroup.add(cap);
  }

  // Twin brushed-aluminum CNC diagonal gusset cheeks joining boom to T-spreader bar
  const cheekGeo = trackGeo(new RoundedBoxGeometry(0.025, 0.0056, 0.0185, 2, 0.0012));
  for (const side of [-1, 1] as const) {
    const cheek = new THREE.Mesh(cheekGeo, armChamferRailMat);
    cheek.position.set(side * 0.028, 0.001, -0.009);
    cheek.rotation.y = side * 0.42;
    tSpreaderGroup.add(cheek);
  }

  // 4 low-profile magnetic quick-release blanket retention clips across the T-spreader rail
  const clipGeo = trackGeo(new RoundedBoxGeometry(0.012, 0.0066, 0.015, 2, 0.0015));
  for (const xPos of [-0.118, -0.046, 0.046, 0.118]) {
    const clip = new THREE.Mesh(clipGeo, armDarkAnodizedMat);
    clip.position.set(xPos, -0.003, 0.001);
    tSpreaderGroup.add(clip);
  }

  // 4. Pre-Spread Woven Fiberglass Fire Blanket (PYRO · 14×14″ EN 1869 + stitched border + 4 crimson corner tabs)
  const attachedBlanketGroup = new THREE.Group();
  attachedBlanketGroup.name = "Rover_StraightArm_PreSpreadBlanket";
  attachedBlanketGroup.position.set(0, -0.0048, 0);
  tSpreaderGroup.add(attachedBlanketGroup);

  const blanketSheetMesh = new THREE.Mesh(
    trackGeo(createPreSpreadBlanketGeometry(ATTACHED_BLANKET_SIZE)),
    attachedBlanketMat,
  );
  attachedBlanketGroup.add(blanketSheetMesh);

  // 4 stitched crimson nylon corner pull-tabs anchored cleanly at all 4 corners of the spread blanket
  const cornerTabGeo = trackGeo(new RoundedBoxGeometry(0.021, 0.0022, 0.036, 2, 0.0008));
  const barTackGeo = trackGeo(new RoundedBoxGeometry(0.015, 0.0028, 0.0036, 1, 0.0005));
  const cornerOffset = ATTACHED_BLANKET_SIZE * 0.5 - 0.009;
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const tabPivot = new THREE.Group();
      tabPivot.position.set(sx * cornerOffset, -0.0105, sz * cornerOffset);
      tabPivot.rotation.set(sz * 0.32, Math.atan2(sx, sz) * 0.25, -sx * 0.2);

      const tabMesh = new THREE.Mesh(cornerTabGeo, crimsonTabMat);
      tabMesh.position.set(0, -0.003, sz * 0.013);
      tabPivot.add(tabMesh);

      const tackMesh = new THREE.Mesh(barTackGeo, stitchThreadMat);
      tackMesh.position.set(0, -0.001, sz * 0.002);
      tabPivot.add(tackMesh);

      attachedBlanketGroup.add(tabPivot);
    }
  }

  const update = (params: StraightArmUpdateParams): void => {
    const {
      pivotX,
      pivotY,
      pivotZ,
      chassisRoll,
      armSwing,
      deployProgress,
      fireIntensity,
      blanketLoaded,
      retracting,
      elapsedSec,
      reducedMotion,
    } = params;

    const clampedSwing = THREE.MathUtils.clamp(armSwing, 0, 1);

    // Live skillet-center vector guarantees flush center contact at (0, SKILLET_RIM_Y, 0.46)
    // across default 42 cm standoff as well as steered or driven rover offsets
    const postTouchSettle = THREE.MathUtils.smoothstep(deployProgress, BLANKET_TOUCHDOWN_THRESHOLD, 0.78);
    const targetRestY = ARM_REST_TARGET_Y - postTouchSettle * ARM_REST_SETTLE_DROP;
    const targetDx = -pivotX;
    const targetDz = Math.max(0.11, SKILLET_WORLD_Z - pivotZ);
    const targetDy = targetRestY - pivotY;
    const horizDist = Math.hypot(targetDx, targetDz);

    const deployedAngle = Math.atan2(horizDist, targetDy);
    const stowedAngle = deployedAngle - Math.PI; // Exact 180° straight sweep
    const armAngle = THREE.MathUtils.lerp(stowedAngle, deployedAngle, clampedSwing);

    const yawAlignWeight = THREE.MathUtils.smoothstep(clampedSwing, 0.14, 0.72);
    const targetYaw = THREE.MathUtils.clamp(Math.atan2(targetDx, targetDz), -0.34, 0.34);

    const reachBlend = THREE.MathUtils.smoothstep(clampedSwing, 0.0, 0.36);
    const desiredReachScale = THREE.MathUtils.clamp(
      Math.hypot(horizDist, targetDy) / ARM_BOOM_LENGTH,
      0.78,
      1.32,
    );
    const reachScale = THREE.MathUtils.lerp(1.0, desiredReachScale, reachBlend);

    root.position.set(pivotX, pivotY, pivotZ);
    root.rotation.set(0, targetYaw * yawAlignWeight, chassisRoll * 0.45);
    armSwingGroup.rotation.x = armAngle;
    boomShaftGroup.scale.set(1, reachScale, 1);
    tSpreaderGroup.position.set(0, ARM_BOOM_LENGTH * reachScale, 0);

    // Keep T-spreader & pre-spread blanket taut along the straight boom during the upper arc,
    // then level cleanly horizontal right before flush skillet rim touchdown
    const levelBlend = THREE.MathUtils.smoothstep(clampedSwing, 0.64, 0.985);
    const targetSpreaderRx = THREE.MathUtils.lerp(-Math.PI * 0.5, -deployedAngle, levelBlend);
    // Subtle aerodynamic air-resistance flutter during mid-sweep, damped to 0 before rim contact
    const swingMidMask = Math.sin(clampedSwing * Math.PI) * (1 - THREE.MathUtils.smoothstep(clampedSwing, 0.86, 0.98));
    const aeroTrail =
      !reducedMotion && swingMidMask > 0.03
        ? Math.sin(elapsedSec * 16.5) * 0.018 * swingMidMask
        : 0;
    tSpreaderGroup.rotation.x = targetSpreaderRx + aeroTrail;

    // Rich physically grounded firelight bounce on the descending brushed-aluminum rails & underside
    const inFrameExposure = THREE.MathUtils.smoothstep(clampedSwing, 0.28, 0.86);
    const flameQuench = 1 - THREE.MathUtils.smoothstep(deployProgress, 0.54, 0.90);
    const flicker = reducedMotion
      ? 1.0
      : 0.88 + 0.075 * Math.sin(elapsedSec * 15.7) + 0.045 * Math.cos(elapsedSec * 29.3);
    const railFireBounce =
      THREE.MathUtils.clamp(fireIntensity, 0, 1.25) * inFrameExposure * flameQuench * flicker;

    armAluminumMat.emissiveIntensity = railFireBounce * 0.24;
    armChamferRailMat.emissiveIntensity = railFireBounce * 0.48;
    armUnderBounceMat.emissiveIntensity = railFireBounce * 0.74;
    armDarkAnodizedMat.emissiveIntensity = railFireBounce * 0.14;
    accentOrangeMat.emissiveIntensity = railFireBounce * 0.22;

    // Seamless cross-dissolve handoff between the arm's pre-spread blanket and fireCooktop's Verlet cloth
    let blanketAlpha = 0;
    if (blanketLoaded) {
      if (retracting) {
        // Smoothly re-attach / lift the pre-spread blanket as the straight arm swings 180° back up
        blanketAlpha = 1 - THREE.MathUtils.smoothstep(clampedSwing, 0.72, 0.96);
      } else {
        // 100% opaque throughout downward sweep, then dissolves smoothly on top of the flush Verlet cloth
        blanketAlpha =
          1 - THREE.MathUtils.smoothstep(deployProgress, BLANKET_HANDOFF_START, BLANKET_HANDOFF_END);
      }
    }

    const showBlanket = blanketAlpha > 0.01;
    attachedBlanketGroup.visible = showBlanket;
    if (showBlanket) {
      attachedBlanketMat.opacity = blanketAlpha;
      attachedBlanketMat.depthWrite = blanketAlpha > 0.88;
      attachedBlanketMat.emissiveIntensity = railFireBounce * 0.16 * blanketAlpha;
      crimsonTabMat.opacity = blanketAlpha;
      stitchThreadMat.opacity = blanketAlpha;
      // Gentle aerodynamic trailing billow during upper-mid descent, zeroed cleanly at rim touchdown
      attachedBlanketGroup.rotation.x =
        !reducedMotion && swingMidMask > 0.03
          ? -0.042 * swingMidMask + Math.cos(elapsedSec * 13.0) * 0.012 * swingMidMask
          : 0;
    }
  };

  const dispose = (): void => {
    root.removeFromParent();
    root.clear();
    for (const geo of ownedGeos) geo.dispose();
    for (const mat of ownedMats) mat.dispose();
    ownedGeos.length = 0;
    ownedMats.length = 0;
  };

  return { root, update, dispose };
}

// ---------------------------------------------------------------------------
// Arm Swing, Cooktop Drape & Responsive Aspect Framing Helpers
// ---------------------------------------------------------------------------
function computeArmSwingTarget(deployProgress: number, armAngleDeg: number): number {
  const dp = THREE.MathUtils.clamp(deployProgress, 0, 1);
  if (dp > 0.005) {
    // 0.0 -> 0.58 completes the full 180° downward sweep onto flush skillet rim contact.
    // Brisk overhead un-stow brings the straight CNC aluminum rails into the top of POV early
    // (~dp 0.18), then sweeps weightily & legibly across the burning skillet with damped touchdown.
    const u = THREE.MathUtils.clamp(dp / BLANKET_TOUCHDOWN_THRESHOLD, 0, 1);
    const launch = THREE.MathUtils.smoothstep(u, 0, 0.07);
    const shaped = 1 - Math.pow(1 - u, 2.35);
    return THREE.MathUtils.lerp(u * 1.4, shaped, launch);
  }
  // At deployProgress === 0, keep cleanly stowed at idle (<= 24°); allow full 0..180° preview range
  const clampedDeg = THREE.MathUtils.clamp(armAngleDeg, 0, 180);
  if (clampedDeg <= 24) return 0;
  return THREE.MathUtils.smoothstep(clampedDeg, 24, 180) * 0.42;
}

function computeCooktopDrapeProgress(deployProgress: number): number {
  const dp = THREE.MathUtils.clamp(deployProgress, 0, 1);
  if (dp < BLANKET_HANDOFF_START) return 0;
  const u = THREE.MathUtils.clamp(
    (dp - BLANKET_HANDOFF_START) / (1 - BLANKET_HANDOFF_START),
    0,
    1,
  );
  return THREE.MathUtils.lerp(COOKTOP_DRAPE_HANDOFF_MIN, 1.0, u);
}

function computeResponsiveFov(aspect: number): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 16 / 9;
  const baseHalfTanV = Math.tan(THREE.MathUtils.degToRad(BASE_V_FOV_DEG * 0.5));
  const baseHalfTanH = baseHalfTanV * safeAspect;
  const maxHalfTanH = Math.tan(MAX_H_FOV_RAD * 0.5);
  const minHalfTanH = Math.tan(MIN_H_FOV_RAD * 0.5);

  let vFovDeg = BASE_V_FOV_DEG;
  if (baseHalfTanH > maxHalfTanH) {
    // Ultrawide: cap horizontal FOV so perspective stays rectilinear with wide wall margin
    vFovDeg = THREE.MathUtils.radToDeg(2 * Math.atan(maxHalfTanH / safeAspect));
  } else if (baseHalfTanH < minHalfTanH) {
    // Phone / portrait: lift vertical FOV so full skillet + 278 mm T-spreader stay cleanly framed
    vFovDeg = THREE.MathUtils.radToDeg(2 * Math.atan(minHalfTanH / safeAspect));
  }

  return THREE.MathUtils.clamp(vFovDeg, MIN_V_FOV_DEG, MAX_V_FOV_DEG);
}

function computeResponsiveLookY(aspect: number): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 16 / 9;
  // Subtle headroom lift on extreme ultrawides (21:9..32:9) keeps roaring flame & arm descent framed
  const ultrawideLift = THREE.MathUtils.smoothstep(safeAspect, 2.05, 3.2) * 0.014;
  return CAMERA_LOOK_Y + ultrawideLift;
}

function createFastMacrotaskYield(): { yieldSlice: () => Promise<void>; close: () => void } {
  if (typeof MessageChannel !== "undefined") {
    const channel = new MessageChannel();
    let closed = false;
    let pendingResolve: (() => void) | null = null;
    channel.port1.onmessage = () => {
      const resolve = pendingResolve;
      pendingResolve = null;
      if (resolve) resolve();
    };
    return {
      yieldSlice: () => {
        if (closed) return Promise.resolve();
        return new Promise<void>((resolve) => {
          pendingResolve = resolve;
          channel.port2.postMessage(null);
        });
      },
      close: () => {
        if (closed) return;
        closed = true;
        const resolve = pendingResolve;
        pendingResolve = null;
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
        if (resolve) resolve();
      },
    };
  }
  return {
    yieldSlice: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
    close: () => {},
  };
}

// ---------------------------------------------------------------------------
// Helper: Map rover standoff (18..130 cm) smoothly to Z in [-0.35, +0.12]
// Guarantees exact z = 0.04 m (= 0.46 - 0.42) at default 42 cm standoff!
// ---------------------------------------------------------------------------
function computeCameraTargetZ(standoffCm: number): number {
  const s = THREE.MathUtils.clamp(standoffCm, 18, 130);
  if (s <= 42) {
    // 18 cm -> +0.12 m, 42 cm -> +0.04 m (0.46 - 0.42)
    return 0.04 + ((42 - s) / 24) * 0.08;
  }
  // 42 cm -> +0.04 m, 130 cm -> -0.35 m (inside stainless front bullnose at -0.46 m)
  return 0.04 - ((s - 42) / 88) * 0.39;
}

function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  const narrow = window.innerWidth <= 960;
  const coarse =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return narrow || coarse;
}

const MIN_FRAME_MS = 22;

function getCappedDpr(_mobile: boolean): number {
  const raw =
    typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1;
  return Math.min(Math.max(raw, 1), 1.5);
}

// ---------------------------------------------------------------------------
// Main Factory: createSimKitchenCamera
// ---------------------------------------------------------------------------
export function createSimKitchenCamera(): SimKitchenCameraController {
  const state: SimCameraState = { ...DEFAULT_STATE };

  let disposed = false;
  let mounted = false;
  let active = true;
  let contextLost = false;
  let mountGen = 0;

  let containerEl: HTMLElement | null = null;
  let canvasEl: HTMLCanvasElement | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let resizeObserver: ResizeObserver | null = null;

  let pbrTextures: PBRTextureSet | null = null;
  let fiberglassBlanketMat: THREE.MeshStandardMaterial | null = null;
  let brushedAluminumMat: THREE.MeshStandardMaterial | null = null;
  let darkAnodizedMat: THREE.MeshStandardMaterial | null = null;

  let kitchenCounter: KitchenCounterRig | null = null;
  let kitchenShell: KitchenShellRig | null = null;
  let fireCooktop: FireCooktopRig | null = null;
  let armRig: StraightArmRig | null = null;
  let counterYieldClose: (() => void) | null = null;

  // Lighting handles
  let hemiLight: THREE.HemisphereLight | null = null;
  let hoodSpotLight: THREE.SpotLight | null = null;
  let rimDirLight: THREE.DirectionalLight | null = null;
  let flameLight: THREE.PointLight | null = null;
  let fireBounceLight: THREE.PointLight | null = null;
  let armFireBounceLight: THREE.PointLight | null = null;
  let ledBarSpotLight: THREE.SpotLight | null = null;
  let placeholderIblTex: THREE.DataTexture | null = null;
  let kitchenIblReady = false;

  // Thermal GPU post-processing pipeline
  let thermalRT: THREE.WebGLRenderTarget | null = null;
  let thermalScene: THREE.Scene | null = null;
  let thermalCamera: THREE.OrthographicCamera | null = null;
  let thermalQuadGeo: THREE.PlaneGeometry | null = null;
  let thermalMat: THREE.ShaderMaterial | null = null;
  let paletteTextures: Record<ThermalPaletteKey, THREE.DataTexture> | null = null;

  // Simulation animation & smoothing state
  let rafId = 0;
  let lastFrameMs = 0;
  let lastRenderedMs = -Infinity;
  let elapsedSec = 0;
  let fpsSmoothed = 0;
  let fpsFrames = 0;
  let fpsWindowStartMs = 0;

  let smoothCamX = 0;
  let smoothCamY = CAMERA_BASE_Y;
  let smoothCamZ = computeCameraTargetZ(DEFAULT_STATE.standoffCm);
  let smoothLookX = 0;
  let smoothRoll = 0;
  let smoothPitch = 0;
  let smoothArmDeg = DEFAULT_STATE.armAngleDeg;
  let smoothArmSwing = 0;
  let armRetracting = false;
  let smoothLedIntensity = 0;

  let smoothDeployProgress = DEFAULT_STATE.deployProgress;
  let smoothFireIntensity = DEFAULT_STATE.fireActive ? 1.0 : 0.0;
  let smotherAge = 0;
  let steamPuffTriggered = false;
  let blanketPrewarmTriggered = false;
  let lastAppliedDrape = -1;

  // Reusable scratch objects (zero per-frame heap allocations)
  const scratchLookTarget = new THREE.Vector3(0, CAMERA_LOOK_Y, SKILLET_WORLD_Z);
  const scratchCorner = new THREE.Vector3();
  const scratchHotUv = new THREE.Vector2(0.5, 0.5);
  const scratchHotRad = new THREE.Vector2(0.18, 0.24);
  const hoodActiveColor = new THREE.Color("#ffe0ba");
  const hoodSmotherColor = new THREE.Color("#e4edf7");
  const projectedFireBox: ProjectedFireBox = {
    visible: false,
    leftPct: 0,
    topPct: 0,
    widthPct: 0,
    heightPct: 0,
  };

  let viewportWidth = 640;
  let viewportHeight = 360;
  let currentMobile = isMobileViewport();
  let currentDpr = getCappedDpr(currentMobile);

  function shouldRunLoop(): boolean {
    if (disposed || !mounted || !active || contextLost) return false;
    if (typeof document !== "undefined" && document.hidden) return false;
    return true;
  }

  function stopLoop(): void {
    if (rafId !== 0 && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
    }
    rafId = 0;
    lastFrameMs = 0;
    fpsFrames = 0;
    fpsWindowStartMs = 0;
  }

  function startLoop(): void {
    if (!shouldRunLoop() || rafId !== 0 || typeof requestAnimationFrame !== "function") {
      return;
    }
    lastFrameMs = 0;
    fpsFrames = 0;
    fpsWindowStartMs = performance.now();
    rafId = requestAnimationFrame(onAnimationFrame);
  }

  function updateViewportSize(): void {
    if (disposed || !containerEl || !renderer || !camera) return;

    const rect = containerEl.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(rect.width || containerEl.clientWidth || 640));
    const nextH = Math.max(1, Math.round(rect.height || containerEl.clientHeight || 360));
    const nextMobile = isMobileViewport();
    const nextDpr = getCappedDpr(nextMobile);

    const sizeChanged =
      nextW !== viewportWidth ||
      nextH !== viewportHeight ||
      nextDpr !== currentDpr ||
      nextMobile !== currentMobile;

    viewportWidth = nextW;
    viewportHeight = nextH;
    currentMobile = nextMobile;
    currentDpr = nextDpr;

    if (!sizeChanged) return;

    renderer.setPixelRatio(currentDpr);
    renderer.setSize(viewportWidth, viewportHeight, false);

    const nextAspect = viewportWidth / viewportHeight;
    camera.aspect = nextAspect;
    camera.fov = computeResponsiveFov(nextAspect);
    camera.updateProjectionMatrix();

    if (thermalRT) {
      const rtW = Math.max(1, Math.round(viewportWidth * currentDpr));
      const rtH = Math.max(1, Math.round(viewportHeight * currentDpr));
      thermalRT.setSize(rtW, rtH);
      if (thermalMat) {
        (thermalMat.uniforms.uInvResolution.value as THREE.Vector2).set(1 / rtW, 1 / rtH);
      }
    }

    fireCooktop?.setPixelRatio(currentDpr);
    fireCooktop?.setViewportMobile(currentMobile);
    kitchenCounter?.setViewportMobile(currentMobile);
  }

  function updateProjectedFireAndThermalAnchors(effectiveFireIntensity: number): void {
    if (!camera || !fireCooktop) {
      projectedFireBox.visible = false;
      projectedFireBox.leftPct = 0;
      projectedFireBox.topPct = 0;
      projectedFireBox.widthPct = 0;
      projectedFireBox.heightPct = 0;
      return;
    }

    camera.updateMatrixWorld();
    const anchors = fireCooktop.getWorldFeatureAnchors("fire");
    const flameCenter = anchors.flameCenter;
    const panCenter = anchors.panCenter;

    // Update thermal hot center UV using flameCenter (active) or panCenter (smothered)
    const thermalAnchor =
      effectiveFireIntensity > 0.08 && flameCenter ? flameCenter : panCenter ?? flameCenter;
    if (thermalAnchor) {
      scratchCorner.copy(thermalAnchor).project(camera);
      scratchHotUv.set(
        THREE.MathUtils.clamp(scratchCorner.x * 0.5 + 0.5, 0.05, 0.95),
        THREE.MathUtils.clamp(scratchCorner.y * 0.5 + 0.5, 0.05, 0.95),
      );
    }

    // Project 8 corners of the 3D flame bounding volume into normalized viewport percentages
    const isFireVisible =
      state.fireActive &&
      effectiveFireIntensity > 0.06 &&
      smoothDeployProgress < 0.9 &&
      flameCenter !== null;

    if (!isFireVisible || !flameCenter) {
      projectedFireBox.visible = false;
      projectedFireBox.leftPct = 0;
      projectedFireBox.topPct = 0;
      projectedFireBox.widthPct = 0;
      projectedFireBox.heightPct = 0;
      scratchHotRad.set(0.17, 0.17);
      return;
    }

    const rx = anchors.flameRadius * 1.18;
    const heightScale =
      THREE.MathUtils.clamp(effectiveFireIntensity, 0.3, 1.15) *
      (1 - THREE.MathUtils.smoothstep(smoothDeployProgress, 0.1, 0.85) * 0.62);
    const halfH = Math.max(0.035, anchors.flameHeight * 0.55 * heightScale);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let inFrontCount = 0;

    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          scratchCorner
            .set(
              flameCenter.x + sx * rx,
              flameCenter.y + sy * halfH,
              flameCenter.z + sz * rx,
            )
            .project(camera);

          if (scratchCorner.z >= -1 && scratchCorner.z <= 1) {
            inFrontCount++;
          }
          const pctX = (scratchCorner.x * 0.5 + 0.5) * 100;
          const pctY = (0.5 - scratchCorner.y * 0.5) * 100;
          if (pctX < minX) minX = pctX;
          if (pctX > maxX) maxX = pctX;
          if (pctY < minY) minY = pctY;
          if (pctY > maxY) maxY = pctY;
        }
      }
    }

    if (inFrontCount === 0 || !Number.isFinite(minX) || !Number.isFinite(minY)) {
      projectedFireBox.visible = false;
      projectedFireBox.leftPct = 0;
      projectedFireBox.topPct = 0;
      projectedFireBox.widthPct = 0;
      projectedFireBox.heightPct = 0;
      return;
    }

    const left = THREE.MathUtils.clamp(minX, 0, 100);
    const right = THREE.MathUtils.clamp(maxX, 0, 100);
    const top = THREE.MathUtils.clamp(minY, 0, 100);
    const bottom = THREE.MathUtils.clamp(maxY, 0, 100);
    const width = right - left;
    const height = bottom - top;

    if (width < 1.5 || height < 1.5) {
      projectedFireBox.visible = false;
      projectedFireBox.leftPct = 0;
      projectedFireBox.topPct = 0;
      projectedFireBox.widthPct = 0;
      projectedFireBox.heightPct = 0;
      return;
    }

    projectedFireBox.visible = true;
    projectedFireBox.leftPct = left;
    projectedFireBox.topPct = top;
    projectedFireBox.widthPct = width;
    projectedFireBox.heightPct = height;

    scratchHotRad.set(
      THREE.MathUtils.clamp((width / 100) * 0.65, 0.08, 0.42),
      THREE.MathUtils.clamp((height / 100) * 0.72, 0.1, 0.46),
    );
  }

  function stepSimulation(dt: number): void {
    if (disposed || !scene || !camera || !renderer) return;

    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    elapsedSec += safeDt;

    // Drain deferred procedural texture upgrades & cloth cache incrementally AFTER first sharp paint
    if (safeDt > 0) {
      if (!blanketPrewarmTriggered) {
        blanketPrewarmTriggered = true;
        prewarmDeferredBlanketTextures(currentMobile ? 1.4 : 2.2);
      }
      if (getDeferredProceduralTextureCount() > 0) {
        flushDeferredProceduralTextures(currentMobile ? 1.4 : 2.5);
      }
      if (fireCooktop && !fireCooktop.isClothPrewarmed()) {
        fireCooktop.stepClothPrewarm(currentMobile ? 1.0 : 2.0);
      }
    }

    // 1. Blanket deployment, 180° straight-arm swing & smothering state machine
    const targetDeploy = THREE.MathUtils.clamp(state.deployProgress, 0, 1);

    // Detect clean reset ("Test fire" / "Reset": deployProgress back to 0)
    // Immediately re-ignite pan fire & clear draped cloth while smoothly swinging straight arm 180° back up!
    if (targetDeploy <= 0.005 && (smoothDeployProgress > 0.01 || steamPuffTriggered)) {
      smoothDeployProgress = 0;
      smotherAge = 0;
      steamPuffTriggered = false;
      lastAppliedDrape = 0;
      armRetracting = smoothArmSwing > 0.02;
      fireCooktop?.setBlanketDrape(0);
      fireCooktop?.setSmotherAge(-1);
      kitchenCounter?.setInductionCooling?.(state.fireActive ? 0 : 1);
    } else {
      if (targetDeploy > 0.005) {
        armRetracting = false;
      }

      const deployEase =
        state.reducedMotion || safeDt === 0 ? 1 : 1 - Math.exp(-12.5 * safeDt);
      smoothDeployProgress += (targetDeploy - smoothDeployProgress) * deployEase;
      if (Math.abs(targetDeploy - smoothDeployProgress) < 0.001) {
        smoothDeployProgress = targetDeploy;
      }

      // Engage fireCooktop's Verlet blanket drape cleanly at flush rim handoff (0.49 -> 1.0)
      const cooktopDrape = computeCooktopDrapeProgress(smoothDeployProgress);
      if (fireCooktop && Math.abs(cooktopDrape - lastAppliedDrape) > 0.0005) {
        fireCooktop.setBlanketDrape(cooktopDrape);
        lastAppliedDrape = cooktopDrape;
      }

      if (smoothDeployProgress >= BLANKET_TOUCHDOWN_THRESHOLD) {
        if (!steamPuffTriggered) {
          steamPuffTriggered = true;
          smotherAge = 0;
          // Trigger live un-frozen steam puff + continuous curling post-smother wisps
          fireCooktop?.triggerSteamPuff();
        } else {
          smotherAge += safeDt;
        }
      }
    }

    // 2. Compute smooth fire intensity & cooling progression
    const tempScale =
      Number.isFinite(state.peakTempC) && state.peakTempC > 60
        ? THREE.MathUtils.clamp((state.peakTempC - 60) / 385, 0.35, 1.12)
        : 1.0;
    const smotherAtten = 1 - THREE.MathUtils.smoothstep(smoothDeployProgress, 0.36, 0.9);
    const targetFireIntensity =
      state.fireActive && smoothDeployProgress < 0.94 ? tempScale * smotherAtten : 0;

    const fireEase =
      state.reducedMotion || safeDt === 0 ? 1 : 1 - Math.exp(-8.0 * safeDt);
    smoothFireIntensity += (targetFireIntensity - smoothFireIntensity) * fireEase;
    if (targetFireIntensity === 0 && smoothFireIntensity < 0.002) {
      smoothFireIntensity = 0;
    }

    // Drive induction glass cooling on kitchenCounter
    if (kitchenCounter?.setInductionCooling) {
      if (smoothDeployProgress >= BLANKET_TOUCHDOWN_THRESHOLD) {
        kitchenCounter.setInductionCooling(
          THREE.MathUtils.clamp(smotherAge / COOLING_DURATION_SEC, 0, 1),
        );
      } else if (!state.fireActive) {
        kitchenCounter.setInductionCooling(1);
      } else {
        kitchenCounter.setInductionCooling(0);
      }
    }

    // 3. First-person Rover POV camera motion, driving suspension & 180° straight arm swing
    const clampedXOffset = THREE.MathUtils.clamp(state.xOffsetCm, -40, 40);
    const targetCamX = clampedXOffset * 0.006;
    const targetCamZ = computeCameraTargetZ(state.standoffCm);
    const targetLookX = clampedXOffset * 0.002;

    const throttle = state.manualStop ? 0 : THREE.MathUtils.clamp(state.throttle, -1, 1);
    const steer = state.manualStop ? 0 : THREE.MathUtils.clamp(state.steer, -1, 1);
    const speedMag = Math.min(1, Math.hypot(throttle, steer * 0.55));

    // Tiny rover tire suspension pitch, roll & micro-vibration when driving
    const motionEnabled = !state.reducedMotion && !state.manualStop;
    const driveRippleY = motionEnabled
      ? Math.sin(elapsedSec * 22.0) * 0.0014 * speedMag +
        Math.sin(elapsedSec * 1.9) * 0.00035
      : 0;
    const targetCamY = CAMERA_BASE_Y + driveRippleY;
    const targetPitch = motionEnabled ? throttle * 0.022 : 0;
    const targetRoll = motionEnabled
      ? -steer * (0.018 + 0.02 * Math.abs(throttle))
      : 0;

    const camEase =
      state.reducedMotion || safeDt === 0 ? 1 : 1 - Math.exp(-9.5 * safeDt);
    smoothCamX += (targetCamX - smoothCamX) * camEase;
    smoothCamY += (targetCamY - smoothCamY) * camEase;
    smoothCamZ += (targetCamZ - smoothCamZ) * camEase;
    smoothLookX += (targetLookX - smoothLookX) * camEase;
    smoothPitch += (targetPitch - smoothPitch) * camEase;
    smoothRoll += (targetRoll - smoothRoll) * camEase;

    const currentAspect = viewportWidth / Math.max(1, viewportHeight);
    camera.position.set(smoothCamX, smoothCamY, smoothCamZ);
    scratchLookTarget.set(
      smoothLookX,
      computeResponsiveLookY(currentAspect) + smoothPitch * 0.35,
      SKILLET_WORLD_Z,
    );
    camera.lookAt(scratchLookTarget);
    if (Math.abs(smoothRoll) > 1e-5) {
      camera.rotateZ(smoothRoll);
    }

    // Smooth arm preview range (0..180° without artificial 110° clamp)
    const targetArmDeg = THREE.MathUtils.clamp(state.armAngleDeg, 0, 180);
    const armDegEase =
      state.reducedMotion || safeDt === 0 ? 1 : 1 - Math.exp(-10.0 * safeDt);
    smoothArmDeg += (targetArmDeg - smoothArmDeg) * armDegEase;

    const targetArmSwing = armRetracting
      ? 0
      : computeArmSwingTarget(smoothDeployProgress, smoothArmDeg);
    const swingRate = armRetracting ? 5.6 : 14.5;
    const swingEase =
      state.reducedMotion || safeDt === 0 ? 1 : 1 - Math.exp(-swingRate * safeDt);
    smoothArmSwing += (targetArmSwing - smoothArmSwing) * swingEase;
    if (Math.abs(targetArmSwing - smoothArmSwing) < 0.0015) {
      smoothArmSwing = targetArmSwing;
      if (armRetracting && smoothArmSwing <= 0.005) {
        armRetracting = false;
      }
    }

    armRig?.update({
      pivotX: smoothCamX,
      pivotY: smoothCamY + ARM_PIVOT_OFFSET_Y,
      pivotZ: smoothCamZ + ARM_PIVOT_OFFSET_Z,
      chassisRoll: smoothRoll,
      armSwing: smoothArmSwing,
      deployProgress: smoothDeployProgress,
      fireIntensity: smoothFireIntensity,
      blanketLoaded: state.blanketLoaded,
      retracting: armRetracting,
      elapsedSec,
      reducedMotion: state.reducedMotion,
    });

    // 4. Dynamic lighting polish (range hood pivot, warm fire bounce on stainless, subway tiles & descending CNC rails, LED bar)
    const smotherMix = THREE.MathUtils.smoothstep(smoothDeployProgress, 0.48, 0.92);
    const flicker = state.reducedMotion
      ? 1.0
      : 0.9 + 0.068 * Math.sin(elapsedSec * 14.3) + 0.032 * Math.cos(elapsedSec * 27.1);
    if (hoodSpotLight) {
      hoodSpotLight.color.copy(hoodActiveColor).lerp(hoodSmotherColor, smotherMix);
      hoodSpotLight.intensity = THREE.MathUtils.lerp(2.4, 2.75, smotherMix);
    }
    if (fireBounceLight) {
      const bounceIntensity = smoothFireIntensity * 0.78 * flicker;
      fireBounceLight.intensity = bounceIntensity;
      fireBounceLight.visible = bounceIntensity > 0.004;
    }
    if (armFireBounceLight) {
      const armApproach = THREE.MathUtils.smoothstep(smoothArmSwing, 0.28, 0.92);
      const armQuench = 1 - THREE.MathUtils.smoothstep(smoothDeployProgress, 0.54, 0.90);
      const armBounce = smoothFireIntensity * armApproach * armQuench * 1.48 * flicker;
      armFireBounceLight.position.set(
        smoothCamX * 0.35,
        THREE.MathUtils.lerp(0.175, 0.125, smoothArmSwing),
        THREE.MathUtils.lerp(0.43, 0.34, smoothArmSwing),
      );
      armFireBounceLight.intensity = armBounce;
      armFireBounceLight.visible = armBounce > 0.006;
    }
    if (kitchenIblReady) {
      scene.environmentIntensity = THREE.MathUtils.lerp(0.88, 0.96, smotherMix);
    }
    if (ledBarSpotLight) {
      const targetLed = state.ledBarOn ? 2.15 : 0;
      const ledEase =
        state.reducedMotion || safeDt === 0 ? 1 : 1 - Math.exp(-14.0 * safeDt);
      smoothLedIntensity += (targetLed - smoothLedIntensity) * ledEase;
      ledBarSpotLight.intensity = smoothLedIntensity;
      ledBarSpotLight.visible = smoothLedIntensity > 0.005;
    }

    // 5. Update real 3D kitchen counter & burning skillet / blanket cloth rig
    kitchenCounter?.setRobotZ(smoothCamZ);
    kitchenCounter?.update(elapsedSec, smoothFireIntensity);
    fireCooktop?.update(safeDt, elapsedSec, smoothFireIntensity, state.reducedMotion);

    // 6. Project 3D flame bounding box & thermal hot anchor
    updateProjectedFireAndThermalAnchors(smoothFireIntensity);

    // 7. Render frame (direct sharp WebGL for rgb/detection, GPU FLIR shader pass for thermal)
    if (
      state.visionMode === "thermal" &&
      thermalRT &&
      thermalScene &&
      thermalCamera &&
      thermalMat &&
      paletteTextures
    ) {
      thermalMat.uniforms.uPaletteLut.value =
        paletteTextures[state.palette] ?? paletteTextures.ironbow;
      (thermalMat.uniforms.uHotCenter.value as THREE.Vector2).copy(scratchHotUv);
      (thermalMat.uniforms.uHotRadius.value as THREE.Vector2).copy(scratchHotRad);

      const fireHeatVal = THREE.MathUtils.clamp(
        smoothFireIntensity * 0.95,
        0,
        1.15,
      );
      const residualCool =
        smoothDeployProgress >= BLANKET_TOUCHDOWN_THRESHOLD
          ? Math.exp(-smotherAge * 0.34)
          : state.fireActive
            ? 0.45
            : 0.0;
      const tempFactor = THREE.MathUtils.clamp((state.peakTempC - 26) / 456, 0, 1);
      thermalMat.uniforms.uFireHeat.value = fireHeatVal;
      thermalMat.uniforms.uResidualHeat.value = Math.max(
        residualCool * 0.85,
        tempFactor * 0.45 * (1 - fireHeatVal),
      );
      thermalMat.uniforms.uTime.value = elapsedSec;
      thermalMat.uniforms.uReducedMotion.value = state.reducedMotion ? 1.0 : 0.0;

      renderer.setRenderTarget(thermalRT);
      renderer.clear();
      renderer.render(scene, camera);

      renderer.setRenderTarget(null);
      renderer.render(thermalScene, thermalCamera);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
  }

  function onAnimationFrame(nowMs: number): void {
    rafId = 0;
    if (!shouldRunLoop()) return;

    // Smooth GPU duty-cycle pacing (~45 FPS max, <= 70% GPU/CPU budget)
    if (lastRenderedMs > 0 && nowMs - lastRenderedMs < MIN_FRAME_MS) {
      if (shouldRunLoop()) {
        rafId = requestAnimationFrame(onAnimationFrame);
      }
      return;
    }
    lastRenderedMs = nowMs;

    const dt = lastFrameMs > 0 ? Math.min(Math.max((nowMs - lastFrameMs) / 1000, 0), 0.1) : 1 / 45;
    lastFrameMs = nowMs;

    // Rolling FPS tracking
    fpsFrames++;
    if (fpsWindowStartMs === 0) {
      fpsWindowStartMs = nowMs;
    } else {
      const spanMs = nowMs - fpsWindowStartMs;
      if (spanMs >= 450) {
        const instantFps = (fpsFrames * 1000) / spanMs;
        fpsSmoothed = fpsSmoothed > 0 ? fpsSmoothed * 0.6 + instantFps * 0.4 : instantFps;
        fpsFrames = 0;
        fpsWindowStartMs = nowMs;
      }
    }

    stepSimulation(dt);

    if (shouldRunLoop()) {
      rafId = requestAnimationFrame(onAnimationFrame);
    }
  }

  const handleVisibilityChange = (): void => {
    if (typeof document !== "undefined" && document.hidden) {
      stopLoop();
    } else if (shouldRunLoop()) {
      startLoop();
    }
  };

  const handleWindowResize = (): void => {
    updateViewportSize();
  };

  const handleContextLost = (event: Event): void => {
    event.preventDefault();
    contextLost = true;
    stopLoop();
  };

  const handleContextRestored = (): void => {
    contextLost = false;
    updateViewportSize();
    if (shouldRunLoop()) {
      startLoop();
    }
  };

  function cleanupMountedResources(): void {
    stopLoop();
    mounted = false;

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", handleWindowResize);
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (canvasEl) {
      canvasEl.removeEventListener("webglcontextlost", handleContextLost);
      canvasEl.removeEventListener("webglcontextrestored", handleContextRestored);
    }

    if (counterYieldClose) {
      counterYieldClose();
      counterYieldClose = null;
    }

    if (kitchenCounter) {
      kitchenCounter.group.removeFromParent();
      kitchenCounter.dispose();
      kitchenCounter = null;
    }
    if (kitchenShell) {
      kitchenShell.dispose();
      kitchenShell = null;
    }
    if (fireCooktop) {
      fireCooktop.group.removeFromParent();
      fireCooktop.dispose();
      fireCooktop = null;
    }
    if (armRig) {
      armRig.dispose();
      armRig = null;
    }

    if (hemiLight) {
      hemiLight.removeFromParent();
      hemiLight.dispose();
      hemiLight = null;
    }
    if (hoodSpotLight) {
      hoodSpotLight.target.removeFromParent();
      hoodSpotLight.removeFromParent();
      hoodSpotLight.dispose();
      hoodSpotLight = null;
    }
    if (rimDirLight) {
      rimDirLight.target.removeFromParent();
      rimDirLight.removeFromParent();
      rimDirLight.dispose();
      rimDirLight = null;
    }
    if (flameLight) {
      flameLight.removeFromParent();
      flameLight.dispose();
      flameLight = null;
    }
    if (fireBounceLight) {
      fireBounceLight.removeFromParent();
      fireBounceLight.dispose();
      fireBounceLight = null;
    }
    if (armFireBounceLight) {
      armFireBounceLight.removeFromParent();
      armFireBounceLight.dispose();
      armFireBounceLight = null;
    }
    if (ledBarSpotLight) {
      ledBarSpotLight.target.removeFromParent();
      ledBarSpotLight.removeFromParent();
      ledBarSpotLight.dispose();
      ledBarSpotLight = null;
    }

    if (scene) {
      // Do NOT dispose shared cached texture returned by prefetchPrebakedIbl("kitchen")
      scene.environment = null;
      scene.clear();
      scene = null;
    }
    kitchenIblReady = false;

    if (placeholderIblTex) {
      placeholderIblTex.dispose();
      placeholderIblTex = null;
    }

    if (fiberglassBlanketMat) {
      fiberglassBlanketMat.dispose();
      fiberglassBlanketMat = null;
    }
    if (brushedAluminumMat) {
      brushedAluminumMat.dispose();
      brushedAluminumMat = null;
    }
    if (darkAnodizedMat) {
      darkAnodizedMat.dispose();
      darkAnodizedMat = null;
    }
    if (pbrTextures) {
      pbrTextures.dispose();
      pbrTextures = null;
    }

    if (thermalQuadGeo) {
      thermalQuadGeo.dispose();
      thermalQuadGeo = null;
    }
    if (thermalMat) {
      thermalMat.dispose();
      thermalMat = null;
    }
    if (thermalRT) {
      thermalRT.dispose();
      thermalRT = null;
    }
    if (thermalScene) {
      thermalScene.clear();
      thermalScene = null;
    }
    thermalCamera = null;

    if (paletteTextures) {
      paletteTextures.ironbow.dispose();
      paletteTextures.white_hot.dispose();
      paletteTextures.arctic.dispose();
      paletteTextures = null;
    }

    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
    if (canvasEl) {
      canvasEl.remove();
      canvasEl = null;
    }

    camera = null;
    containerEl = null;
    fpsSmoothed = 0;
  }

  async function mount(container: HTMLElement): Promise<void> {
    if (disposed || typeof document === "undefined") return;

    const myGen = ++mountGen;
    if (mounted || renderer) {
      cleanupMountedResources();
    }

    containerEl = container;
    currentMobile = isMobileViewport();
    currentDpr = getCappedDpr(currentMobile);

    const rect = container.getBoundingClientRect();
    viewportWidth = Math.max(1, Math.round(rect.width || container.clientWidth || 640));
    viewportHeight = Math.max(1, Math.round(rect.height || container.clientHeight || 360));

    // Create dedicated 100%-fill simulator canvas (zero pillarboxes)
    const stale = container.querySelector<HTMLCanvasElement>("#sim-camera-canvas");
    if (stale) stale.remove();

    const canvas = document.createElement("canvas");
    canvas.id = "sim-camera-canvas";
    canvas.className = "sim-camera-canvas";
    canvas.setAttribute("aria-label", "Pyro Rover First-Person Kitchen Camera Feed");
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "0";
    container.prepend(canvas);
    canvasEl = canvas;

    let webglRenderer: THREE.WebGLRenderer;
    try {
      webglRenderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: "high-performance",
        alpha: false,
        preserveDrawingBuffer: false,
      });
    } catch {
      canvas.remove();
      canvasEl = null;
      containerEl = null;
      return;
    }

    webglRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    webglRenderer.toneMappingExposure = 1.1;
    webglRenderer.outputColorSpace = THREE.SRGBColorSpace;
    webglRenderer.shadowMap.enabled = false;
    webglRenderer.setPixelRatio(currentDpr);
    webglRenderer.setSize(viewportWidth, viewportHeight, false);
    renderer = webglRenderer;

    canvas.addEventListener("webglcontextlost", handleContextLost, false);
    canvas.addEventListener("webglcontextrestored", handleContextRestored, false);

    // Scene & First-Person Rover POV Camera
    const newScene = new THREE.Scene();
    newScene.background = new THREE.Color("#07090d");
    scene = newScene;

    const initialAspect = viewportWidth / Math.max(1, viewportHeight);
    const newCamera = new THREE.PerspectiveCamera(
      computeResponsiveFov(initialAspect),
      initialAspect,
      0.03,
      18,
    );
    smoothCamX = THREE.MathUtils.clamp(state.xOffsetCm, -40, 40) * 0.006;
    smoothCamY = CAMERA_BASE_Y;
    smoothCamZ = computeCameraTargetZ(state.standoffCm);
    smoothLookX = THREE.MathUtils.clamp(state.xOffsetCm, -40, 40) * 0.002;
    smoothArmDeg = THREE.MathUtils.clamp(state.armAngleDeg, 0, 180);
    smoothDeployProgress = THREE.MathUtils.clamp(state.deployProgress, 0, 1);
    smoothArmSwing = computeArmSwingTarget(smoothDeployProgress, smoothArmDeg);
    armRetracting = false;
    smoothFireIntensity = state.fireActive && smoothDeployProgress < 0.94 ? 1.0 : 0.0;
    newCamera.position.set(smoothCamX, smoothCamY, smoothCamZ);
    newCamera.lookAt(smoothLookX, computeResponsiveLookY(initialAspect), SKILLET_WORLD_Z);
    // Add camera to scene so camera-attached LED spotlight renders cleanly
    newScene.add(newCamera);
    camera = newCamera;

    // Instant placeholder IBL prevents black PBR flashes before kitchen CubeUV IBL resolves
    const canUseHalfFloatIbl = supportsHalfFloatCubeUv(webglRenderer);
    if (canUseHalfFloatIbl) {
      placeholderIblTex = createInstantPlaceholderCubeUvTexture(64);
      newScene.environment = placeholderIblTex;
      newScene.environmentIntensity = 0.88;
    }

    // Commercial Kitchen Lighting Rig
    hemiLight = new THREE.HemisphereLight("#b8cde8", "#1d1816", 0.38);
    newScene.add(hemiLight);

    hoodSpotLight = new THREE.SpotLight("#ffe0ba", 2.4, 3.4, Math.PI * 0.35, 0.64, 1.4);
    hoodSpotLight.position.set(0.14, 0.92, 0.34);
    hoodSpotLight.target.position.set(0, 0.04, SKILLET_WORLD_Z);
    newScene.add(hoodSpotLight);
    newScene.add(hoodSpotLight.target);

    rimDirLight = new THREE.DirectionalLight("#a8cbf4", 0.84);
    rimDirLight.position.set(-1.35, 0.82, -0.88);
    rimDirLight.target.position.set(0, 0.08, SKILLET_WORLD_Z);
    newScene.add(rimDirLight);
    newScene.add(rimDirLight.target);

    // Dedicated flame PointLight driven dynamically by fireCooktop.update()
    flameLight = new THREE.PointLight("#ff6a1a", 0, 1.12, 2.0);
    flameLight.position.set(0, 0.14, SKILLET_WORLD_Z);
    newScene.add(flameLight);

    // Warm firelight bounce onto the dark subway tiles & brushed stainless countertop
    fireBounceLight = new THREE.PointLight("#ff7426", 0, 1.85, 1.8);
    fireBounceLight.position.set(0.02, 0.24, 0.6);
    fireBounceLight.visible = false;
    newScene.add(fireBounceLight);

    // Dynamic upward firelight bounce tracking the descending CNC aluminum rails & T-spreader
    armFireBounceLight = new THREE.PointLight("#ff7420", 0, 1.2, 1.6);
    armFireBounceLight.position.set(0, 0.16, 0.4);
    armFireBounceLight.visible = false;
    newScene.add(armFireBounceLight);

    // Toggleable high-CRI rover LED-bar SpotLight attached to camera optic rig
    ledBarSpotLight = new THREE.SpotLight("#f2f7ff", 0, 2.3, Math.PI * 0.24, 0.56, 1.5);
    ledBarSpotLight.position.set(0, -0.042, -0.015);
    ledBarSpotLight.target.position.set(0, -0.075, -0.68);
    ledBarSpotLight.visible = false;
    newCamera.add(ledBarSpotLight);
    newCamera.add(ledBarSpotLight.target);

    // GPU Thermal RenderTarget & Branch-Free FLIR Post-Process Quad
    const rtW = Math.max(1, Math.round(viewportWidth * currentDpr));
    const rtH = Math.max(1, Math.round(viewportHeight * currentDpr));
    thermalRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    paletteTextures = {
      ironbow: createPaletteLutTexture(IRONBOW_STOPS),
      white_hot: createPaletteLutTexture(WHITE_HOT_STOPS),
      arctic: createPaletteLutTexture(ARCTIC_STOPS),
    };
    thermalMat = new THREE.ShaderMaterial({
      vertexShader: THERMAL_VERTEX_SHADER,
      fragmentShader: THERMAL_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      blending: THREE.NoBlending,
      uniforms: {
        uSceneTex: { value: thermalRT.texture },
        uPaletteLut: { value: paletteTextures[state.palette] ?? paletteTextures.ironbow },
        uInvResolution: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
        uHotCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uHotRadius: { value: new THREE.Vector2(0.18, 0.24) },
        uFireHeat: { value: 0.9 },
        uResidualHeat: { value: 0.25 },
        uTime: { value: 0 },
        uReducedMotion: { value: state.reducedMotion ? 1.0 : 0.0 },
      },
    });
    thermalQuadGeo = new THREE.PlaneGeometry(2, 2);
    const thermalQuad = new THREE.Mesh(thermalQuadGeo, thermalMat);
    thermalQuad.frustumCulled = false;
    thermalScene = new THREE.Scene();
    thermalScene.add(thermalQuad);
    thermalCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // Procedural PBR textures & authentic materials for counter, cooktop, fiberglass blanket & arm
    const maxAnisotropy = Math.min(
      16,
      Math.max(1, webglRenderer.capabilities.getMaxAnisotropy()),
    );
    const texSet = createPBRTextures(maxAnisotropy);
    pbrTextures = texSet;

    const brushedNormalTex = texSet.brushedNormal;
    fiberglassBlanketMat = new THREE.MeshStandardMaterial({
      color: "#d6cfc0",
      map: texSet.blanketMap,
      roughnessMap: texSet.blanketRoughness,
      normalMap: texSet.blanketNormal,
      normalScale: new THREE.Vector2(1.08, 1.08),
      metalness: 0.0,
      roughness: 0.98,
      side: THREE.FrontSide,
      envMapIntensity: 0.29,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    brushedAluminumMat = new THREE.MeshStandardMaterial({
      color: "#ecf2f8",
      metalness: 0.94,
      roughness: 0.17,
      normalMap: brushedNormalTex,
      normalScale: new THREE.Vector2(0.12, 0.34),
      envMapIntensity: 1.6,
    });
    darkAnodizedMat = new THREE.MeshStandardMaterial({
      color: "#2c3c52",
      metalness: 0.9,
      roughness: 0.21,
      normalMap: brushedNormalTex,
      normalScale: new THREE.Vector2(0.13, 0.31),
      envMapIntensity: 1.48,
    });

    blanketPrewarmTriggered = false;
    if (smoothDeployProgress > 0.05) {
      blanketPrewarmTriggered = true;
      prewarmDeferredBlanketTextures(2);
      flushDeferredProceduralTextures(2);
    }

    // Architectural side-wall enclosures + instant brushed-stainless frame-1 shell (<0.5 ms)
    kitchenShell = createKitchenShellRig(brushedNormalTex);
    newScene.add(kitchenShell.enclosureGroup);
    newScene.add(kitchenShell.instantCounterGroup);

    // Machined brushed-aluminum single straight 180° pivoting boom arm + front T-spreader rail
    // with pre-spread EN 1869 fiberglass fire blanket mounted at rover front/upper pivot
    armRig = createStraightArmRig(texSet);
    newScene.add(armRig.root);
    armRig.update({
      pivotX: smoothCamX,
      pivotY: smoothCamY + ARM_PIVOT_OFFSET_Y,
      pivotZ: smoothCamZ + ARM_PIVOT_OFFSET_Z,
      chassisRoll: 0,
      armSwing: smoothArmSwing,
      deployProgress: smoothDeployProgress,
      fireIntensity: smoothFireIntensity,
      blanketLoaded: state.blanketLoaded,
      retracting: false,
      elapsedSec: 0,
      reducedMotion: state.reducedMotion,
    });

    // Build real burning skillet + induction cooktop + volumetric flame + Verlet cloth synchronously
    // (zero setTimeout clamping or network blocking -> renders first sharp frame in <50 ms!)
    const builtCooktop = createFireCooktopRig(
      fiberglassBlanketMat,
      brushedAluminumMat,
      darkAnodizedMat,
      flameLight,
    );
    builtCooktop.setPixelRatio(currentDpr);
    builtCooktop.setViewportMobile(currentMobile);
    builtCooktop.setScenario("fire");
    builtCooktop.setZoneStation("grill");
    builtCooktop.setVisible(true);
    const initialCooktopDrape = computeCooktopDrapeProgress(smoothDeployProgress);
    if (initialCooktopDrape > 0.005) {
      builtCooktop.stepClothPrewarm(4);
      builtCooktop.setBlanketDrape(initialCooktopDrape);
      lastAppliedDrape = initialCooktopDrape;
      if (smoothDeployProgress >= BLANKET_TOUCHDOWN_THRESHOLD && !state.fireActive) {
        steamPuffTriggered = true;
        smotherAge = COOLING_DURATION_SEC;
        builtCooktop.setSmotherAge(smotherAge);
      }
    }
    newScene.add(builtCooktop.group);
    fireCooktop = builtCooktop;

    // Responsive container ResizeObserver + visibility lifecycle
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        updateViewportSize();
      });
      resizeObserver.observe(container);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("resize", handleWindowResize, { passive: true });
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    mounted = true;
    updateViewportSize();

    // Render crisp initial frame IMMEDIATELY (<50 ms) before kicking off rAF loop & background upgrades
    stepSimulation(0);
    if (shouldRunLoop()) {
      startLoop();
    }

    // Non-blocking background upgrade #1: Pre-baked Kitchen CubeUV IBL hot-swap
    if (canUseHalfFloatIbl) {
      void prefetchPrebakedIbl("kitchen", currentMobile)
        .then((kitchenIblTex) => {
          if (disposed || myGen !== mountGen || !scene || !kitchenIblTex) return;
          scene.environment = kitchenIblTex;
          scene.environmentIntensity = 0.88;
          kitchenIblReady = true;
          if (placeholderIblTex) {
            placeholderIblTex.dispose();
            placeholderIblTex = null;
          }
        })
        .catch(() => {
          // Retain crisp placeholder IBL cleanly if prebaked asset fetch fails
        });
    }

    // Non-blocking background upgrade #2: Full commercial stainless kitchen counter, subway tiles,
    // Type-I range hood, utility shelf & culinary props (fast MessageChannel yield, zero 4 ms clamp)
    const fastYield = createFastMacrotaskYield();
    counterYieldClose = fastYield.close;
    void createKitchenCounterAsync(brushedNormalTex, fastYield.yieldSlice)
      .then((builtCounter) => {
        fastYield.close();
        if (counterYieldClose === fastYield.close) {
          counterYieldClose = null;
        }
        if (disposed || myGen !== mountGen || !scene || !renderer) {
          builtCounter.dispose();
          return;
        }
        builtCounter.setMaxAnisotropy?.(maxAnisotropy);
        builtCounter.setViewportMobile(currentMobile);
        builtCounter.setRevealProgress(1);
        builtCounter.setZone("grill");
        builtCounter.setRobotZ(smoothCamZ);
        if (smoothDeployProgress >= BLANKET_TOUCHDOWN_THRESHOLD) {
          builtCounter.setInductionCooling?.(
            THREE.MathUtils.clamp(smotherAge / COOLING_DURATION_SEC, 0, 1),
          );
        } else {
          builtCounter.setInductionCooling?.(state.fireActive ? 0 : 1);
        }
        scene.add(builtCounter.group);
        kitchenCounter = builtCounter;
        kitchenShell?.setDetailedCounterReady(true);
      })
      .catch(() => {
        fastYield.close();
        if (counterYieldClose === fastYield.close) {
          counterYieldClose = null;
        }
      });
  }

  function setState(next: Partial<SimCameraState>): void {
    if (disposed || !next) return;

    if (typeof next.standoffCm === "number" && Number.isFinite(next.standoffCm)) {
      state.standoffCm = THREE.MathUtils.clamp(next.standoffCm, 18, 130);
    }
    if (typeof next.xOffsetCm === "number" && Number.isFinite(next.xOffsetCm)) {
      state.xOffsetCm = THREE.MathUtils.clamp(next.xOffsetCm, -40, 40);
    }
    if (typeof next.throttle === "number" && Number.isFinite(next.throttle)) {
      state.throttle = THREE.MathUtils.clamp(next.throttle, -1, 1);
    }
    if (typeof next.steer === "number" && Number.isFinite(next.steer)) {
      state.steer = THREE.MathUtils.clamp(next.steer, -1, 1);
    }
    if (typeof next.fireActive === "boolean") {
      state.fireActive = next.fireActive;
    }
    if (typeof next.blanketLoaded === "boolean") {
      state.blanketLoaded = next.blanketLoaded;
    }
    if (typeof next.deployProgress === "number" && Number.isFinite(next.deployProgress)) {
      state.deployProgress = THREE.MathUtils.clamp(next.deployProgress, 0, 1);
    }
    if (typeof next.peakTempC === "number" && Number.isFinite(next.peakTempC)) {
      state.peakTempC = Math.max(0, next.peakTempC);
    }
    if (typeof next.armAngleDeg === "number" && Number.isFinite(next.armAngleDeg)) {
      state.armAngleDeg = THREE.MathUtils.clamp(next.armAngleDeg, 0, 180);
    }
    if (typeof next.ledBarOn === "boolean") {
      state.ledBarOn = next.ledBarOn;
    }
    if (
      next.visionMode === "rgb" ||
      next.visionMode === "thermal" ||
      next.visionMode === "detection"
    ) {
      state.visionMode = next.visionMode;
    }
    if (
      next.palette === "ironbow" ||
      next.palette === "white_hot" ||
      next.palette === "arctic"
    ) {
      state.palette = next.palette;
    }
    if (typeof next.manualStop === "boolean") {
      state.manualStop = next.manualStop;
    }
    if (typeof next.reducedMotion === "boolean") {
      state.reducedMotion = next.reducedMotion;
    }
  }

  function setActive(nextActive: boolean): void {
    if (disposed) return;
    active = Boolean(nextActive);
    if (active) {
      if (shouldRunLoop()) {
        startLoop();
      }
    } else {
      stopLoop();
      fpsSmoothed = 0;
    }
  }

  function getProjectedFireBox(): ProjectedFireBox {
    return { ...projectedFireBox };
  }

  function getFps(): number {
    if (!active || !mounted || disposed) return 0;
    return Math.round(fpsSmoothed);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    mountGen++;
    cleanupMountedResources();
  }

  return {
    mount,
    setState,
    setActive,
    getProjectedFireBox,
    getFps,
    dispose,
  };
}
