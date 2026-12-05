import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createBlanketClothSim } from "./clothSim";

export type FireScenario = "fire" | "decoy_plate" | "steam_plume";

export interface FireCooktopRig {
  group: THREE.Group;
  setVisible: (visible: boolean) => void;
  setBlanketDrape: (progress: number) => void;
  triggerSteamPuff: () => void;
  setSmotherAge: (ageSec: number) => void;
  getPostSmotherAge: () => number;
  setScenario: (scenario: FireScenario) => void;
  setZoneStation: (zoneId: string) => void;
  setPixelRatio: (dpr: number) => void;
  setViewportMobile: (isMobile: boolean) => void;
  setEmberVisible: (visible: boolean) => void;
  setEmberScale: (scale: number) => void;
  stepClothPrewarm: (budgetMs?: number) => boolean;
  isClothPrewarmed: () => boolean;
  getWorldFeatureAnchors: (scenario?: FireScenario) => {
    flameCenter: THREE.Vector3 | null;
    decoyCenter: THREE.Vector3 | null;
    steamCenter: THREE.Vector3 | null;
    panCenter: THREE.Vector3 | null;
    flameRadius: number;
    flameHeight: number;
    panRadius: number;
    panHeight: number;
  };
  update: (dt: number, elapsed: number, fireIntensity: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

// World-space flush-mounted induction cooktop + stainless skillet layout constants (meters)
// Brushed stainless commercial countertop datum sits at y = 0.000 (kitchenCounter.ts)
const RIG_WORLD_Z = 0.46;
const COOKTOP_W = 0.40;
const COOKTOP_D = 0.36;
const COOKTOP_GASKET_RIM = 0.0015; // Crisp 1.5 mm dark silicone expansion gasket groove
const COOKTOP_BEZEL_RIM = 0.0025; // Ultra-sleek 2.5 mm flush chamfered hairline bezel
const COOKTOP_FRAME_H = 0.0046;
const COOKTOP_GLASS_W = COOKTOP_W - COOKTOP_BEZEL_RIM * 2;
const COOKTOP_GLASS_D = COOKTOP_D - COOKTOP_BEZEL_RIM * 2;
const COOKTOP_GLASS_H = 0.0044;
const GLASS_RADIUS = 0.12; // Ø 0.24 m active ceramic induction zone
const GLASS_TOP_Y = 0.005; // Recessed black ceramic induction glass top surface
const PAN_BASE_Y = GLASS_TOP_Y; // Skillet rests cleanly on black ceramic glass at y = 0.005 m
const PAN_RIM_RADIUS = 0.1115; // Ø 0.223 m commercial stainless skillet
const SKILLET_COLLIDER_R = 0.118; // Matches clothSim.ts SKILLET_R for pull-tab cylinder pushout
const PAN_RIM_Y = PAN_BASE_Y + 0.068; // 0.073 m rolled lip (0.068 m wall height) directly under cloth SKILLET_RIM_Y = 0.0748
const PAN_OIL_Y = PAN_BASE_Y + 0.018; // 0.0230 m heated cooking oil surface
const FLAME_BASE_Y = PAN_OIL_Y - 0.0015; // 0.0215 m volumetric flame root
const FLAME_HEIGHT = 0.155; // Realistic wider pan flare-up height (m)
const FLAME_RADIUS = 0.086; // Active flare-up radius inside Ø 0.223 m skillet (m)
const HANDLE_ANGLE = -2.48; // (-0.79, 0, +0.61) sweeping boldly to screen upper-right (matches clothSim.ts)

const FLAME_PLANES_DESKTOP = 5;
const FLAME_PLANES_MOBILE = 4;
const FLAME_SEG_X = 14;
const FLAME_SEG_Y = 24;
const FLAME_INDICES_PER_PLANE = FLAME_SEG_X * FLAME_SEG_Y * 6;
const FLAME_LIGHT_PEAK_DESKTOP = 0.92;
const FLAME_LIGHT_PEAK_MOBILE = 0.58;
const GOLDEN_ANGLE = 2.399963229728653;
const GOLDEN_RATIO_CONJ = 0.6180339887498949;

const EMBER_COUNT = 36;
const EMBER_COUNT_MOBILE = 14;
const GREASE_SMOKE_COUNT = 20;
const GREASE_SMOKE_COUNT_MOBILE = 10;
const STEAM_COUNT = 17;
const STEAM_COUNT_MOBILE = 10;
const POST_SMOTHER_WISP_COUNT = 21;
const POST_SMOTHER_WISP_COUNT_MOBILE = 10;
const BOILING_STEAM_COUNT = 18;
const BOILING_STEAM_COUNT_MOBILE = 10;
const STEAM_DURATION = 2.65;
const COOL_EMBER_DURATION = 4.5;
const BLANKET_SIZE = 0.266; // 45°-rotated drape exposing 45-50% of gleaming lower stainless skillet belly (y ~= 0.044 m)
const CLOTH_HALF_THICKNESS = 0.0018; // 3.6 mm closed 3D extruded woven fiberglass shell
const CLOTH_LIFT_Y = 0.22;
const CLOTH_FIXED_DT = 1 / 150;
const CLOTH_TOTAL_STEPS = 200;
const CLOTH_CACHE_SLOTS = 45;
const CLOTH_PREWARM_SLICE_MS_DESKTOP = 6.5;
const CLOTH_PREWARM_SLICE_MS_MOBILE = 4.0;
const CLOTH_PREWARM_HARD_CAP_MS = 9.5; // Strictly <= 9.5ms per chunked slice
const CLOTH_PREWARM_MAX_STEPS_DESKTOP = 10;
const CLOTH_PREWARM_MAX_STEPS_MOBILE = 4;
const PULL_TAB_SEGMENTS = 16;
const PULL_TAB_WIDTH = 0.024;
const PULL_TAB_THICKNESS = 0.002;
const PULL_TAB_LENGTH = 0.040;
const PULL_TAB_MAX_GROUNDED_RUN = 0.0025;

// Single straight 180° arm swing-down entry constants (rig-local coordinates; rover sits on -Z side,
// skillet rim centered at (0, PAN_RIM_Y, 0)): blanket remains hidden on the stowed arm for
// progress <= 0.02, sweeps cleanly along the downward arc from -Z across 0.02 -> 0.55,
// then drapes snugly with pure Verlet skirt physics across 0.55 -> 1.00.
const BLANKET_HIDE_PROGRESS = 0.02;
const ARM_SWING_SETTLE_PROGRESS = 0.55;
const ARM_SWING_ARC_RADIUS = 0.34;
const ARM_SWING_START_RAD = 1.06;
const ARM_SWING_PITCH_GAIN = 0.66;
const ARM_SWING_CREST_LIFT_Y = 0.052;
const CLOTH_PROGRESS_LINEAR = 0.16;
const CLOTH_PROGRESS_QUAD = 1 - CLOTH_PROGRESS_LINEAR;
const FLAME_SWIRL_SPEED = 0.86;

function mapDrapeToClothProgress(progress: number): number {
  const p = THREE.MathUtils.clamp(progress, 0, 1);
  if (p <= BLANKET_HIDE_PROGRESS) return 0;
  const u = (p - BLANKET_HIDE_PROGRESS) / (1 - BLANKET_HIDE_PROGRESS);
  return CLOTH_PROGRESS_LINEAR * u + CLOTH_PROGRESS_QUAD * u * u;
}

function invertClothProgressToDrape(clothProgress: number): number {
  const cp = THREE.MathUtils.clamp(clothProgress, 0, 1);
  if (cp <= 0) return 0;
  const u =
    (-CLOTH_PROGRESS_LINEAR +
      Math.sqrt(CLOTH_PROGRESS_LINEAR * CLOTH_PROGRESS_LINEAR + 4 * CLOTH_PROGRESS_QUAD * cp)) /
    (2 * CLOTH_PROGRESS_QUAD);
  return BLANKET_HIDE_PROGRESS + u * (1 - BLANKET_HIDE_PROGRESS);
}

// ---------------------------------------------------------------------------
// GLSL Program 1/6: Volumetric Multi-Layer Pan Flame (blue-white/amber oil-meniscus
// combustion root -> incandescent yellow-white heart -> helically separated --flame
// #FF6A1A convective tongues -> silky detached amber tips; curved dome zero-protrusion)
// ---------------------------------------------------------------------------
const FLAME_VERTEX_SHADER = /* glsl */ `
attribute float aSeed;

uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uBlanketSeal;

varying vec2 vUv;
varying float vSeed;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;
varying float vCompress;
varying float vHorizR;
varying float vHelixTwist;

void main() {
  vUv = uv;
  vSeed = aSeed;

  float motionScale = mix(1.0, 0.14, uReducedMotion);
  float t = uTime * ${FLAME_SWIRL_SPEED.toFixed(2)} * motionScale;
  float h = clamp(uv.y, 0.0, 1.0);
  float hSqrt = sqrt(h);
  float intensity = clamp(uIntensity, 0.0, 1.25);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  float sealIn = smoothstep(0.04, 0.88, seal);
  float domeCurveMask = smoothstep(0.01, 0.44, seal);
  float buoyancyAccel = h * mix(1.0, hSqrt, 0.64);
  float swayWeight = h * h * intensity;

  vec3 pos = position;
  // Scale vertical reach smoothly with fire intensity while compressing cleanly beneath the sealing blanket
  float intensityCurve = mix(intensity, sqrt(intensity), 0.56);
  float heightScale = mix(0.24, 1.12, intensityCurve) * mix(1.0, 0.28, sealIn);
  const float FLAME_BASE_Y = ${FLAME_BASE_Y.toFixed(4)};
  float naturalTop = ${(FLAME_HEIGHT * 1.14).toFixed(4)} * heightScale;
  float baseHorizR = length(pos.xz);
  // Curved quadratic + quartic radial dome ceiling follows the descending 14x14" blanket over
  // the skillet rim so outer flame vertices pull inward & downward with zero shoulder protrusion
  float baseR2 = baseHorizR * baseHorizR;
  float domeDrop = (baseR2 * 3.85 + baseR2 * baseR2 * 42.0) * domeCurveMask;
  float maxLocalH = max(0.0, uCeilingY - domeDrop - FLAME_BASE_Y);
  float compressRatio = min(1.0, maxLocalH / max(naturalTop, 0.001));
  vCompress = compressRatio;

  // Smooth C1 soft-roll vertical compression under the descending 14x14" blanket (zero flat cutoff seam)
  float compressSoft = mix(compressRatio, sqrt(compressRatio), 0.22);
  float targetY = pos.y * heightScale * mix(compressRatio, compressSoft, 0.34);
  float headroom = max(maxLocalH, 0.001);
  float normH = targetY / headroom;
  if (normH > 0.74) {
    float over = (normH - 0.74) * 3.846;
    pos.y = headroom * (0.74 + 0.26 * (over / (1.0 + over)));
  } else {
    pos.y = targetY;
  }
  pos.y = min(pos.y, maxLocalH);

  // Coupled Rayleigh-Taylor buoyant necking + organic convective pulse + inward collapse under blanket seal
  float squash = 1.0 - compressRatio;
  float buoyantNeck = 1.0 - 0.15 * sin(h * 3.14159) * (1.0 - squash * 0.75);
  float breathPulse = 1.0
    + (0.056 * sin(t * 7.4 - h * 5.4 + aSeed * 1.9)
      + 0.028 * cos(t * 12.2 - h * 8.4 + aSeed * 3.3)
      + 0.016 * sin(t * 15.8 - h * 11.2 + aSeed * 5.1) * smoothstep(0.22, 0.84, h))
      * smoothstep(0.05, 0.78, h);
  float blanketDrawIn = mix(1.0 + squash * 0.08 * smoothstep(0.08, 0.68, h), 0.42, sealIn);
  float radialScale = buoyantNeck * breathPulse * blanketDrawIn;
  pos.x *= radialScale;
  pos.z *= radialScale;

  // Two-stage counter-braiding helical buoyancy vorticity & sinuous rising tongue separation
  float swayCompress = mix(0.10, 1.0, compressRatio) * (1.0 - smoothstep(0.06, 0.86, seal) * 0.88);
  float vortexSign = sin(aSeed * 1.73) >= 0.0 ? 1.0 : -1.0;
  float primaryHelix = sin(t * 3.4 - h * 3.6 + aSeed * 1.37) + 0.44 * cos(t * 6.1 - h * 5.4 + aSeed * 2.41);
  float vortexAngle = buoyancyAccel * 0.62 * vortexSign * primaryHelix * swayCompress;
  vHelixTwist = vortexAngle;
  float vc = cos(vortexAngle);
  float vs = sin(vortexAngle);
  vec2 spunXZ = vec2(pos.x * vc - pos.z * vs, pos.x * vs + pos.z * vc);
  pos.x = spunXZ.x;
  pos.z = spunXZ.y;

  // Per-ribbon helical S-braid offset separates adjacent mid-plume tongues in 3D volume
  float helixRibbonOffset = smoothstep(0.16, 0.78, h) * 0.0085 * swayCompress * clamp(intensity, 0.0, 1.15);
  pos.x += cos(h * 5.4 * vortexSign - t * 4.4 + aSeed * 2.1) * helixRibbonOffset;
  pos.z += sin(h * 5.4 * vortexSign - t * 4.4 + aSeed * 2.1) * helixRibbonOffset;

  float swayX = sin(t * 5.1 - h * 6.4 + aSeed * 1.7) * 0.0115
              + cos(t * 8.9 - h * 10.4 + aSeed * 3.1) * 0.0052;
  float swayZ = cos(t * 4.7 - h * 6.8 + aSeed * 2.3) * 0.0115
              + sin(t * 8.2 - h * 9.6 + aSeed * 1.1) * 0.0052;
  float curlTip = smoothstep(0.30, 1.0, h) * 0.0112 * swayCompress * clamp(intensity, 0.0, 1.15);
  pos.x += swayX * swayWeight * swayCompress + cos(t * 6.8 + aSeed * 2.9 - h * 5.4) * curlTip;
  pos.z += swayZ * swayWeight * swayCompress + sin(t * 6.2 + aSeed * 1.8 - h * 5.6) * curlTip;

  // Keep active flame inside the Ø 0.223 m skillet interior and draw inward as the blanket drapes over the rim
  float maxSkilletInnerR = mix(0.088, 0.038, sealIn);
  float horizR = length(pos.xz);
  if (horizR > maxSkilletInnerR) {
    pos.xz *= maxSkilletInnerR / horizR;
    horizR = maxSkilletInnerR;
  }

  // Final post-sway curved dome clamp using exact displaced horizR guarantees zero cloth protrusion
  float finalR2 = horizR * horizR;
  float finalDomeDrop = (finalR2 * 3.85 + finalR2 * finalR2 * 42.0) * domeCurveMask;
  float finalMaxLocalH = max(0.0, uCeilingY - finalDomeDrop - FLAME_BASE_Y);
  pos.y = min(pos.y, finalMaxLocalH);

  vHorizR = horizR;
  vRigY = FLAME_BASE_Y + pos.y;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);

  gl_Position = projectionMatrix * mvPosition;
}
`;

const FLAME_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uRibbonGain;
uniform float uBlanketSeal;

varying vec2 vUv;
varying float vSeed;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;
varying float vCompress;
varying float vHorizR;
varying float vHelixTwist;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.35);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  // Uniform-only early discard before texture2D taps (zero ANGLE HLSL X3595 gradient warnings)
  if (intensity <= 0.002 || seal >= 0.96) discard;

  float motionScale = mix(1.0, 0.16, uReducedMotion);
  float t = uTime * ${FLAME_SWIRL_SPEED.toFixed(2)} * motionScale;

  float x = (vUv.x - 0.5) * 2.0;
  float y = clamp(vUv.y, 0.0, 1.0);
  float ySqrt = sqrt(y);

  // Per-ribbon asymmetric helical buoyancy shear & counter-rotating convective curl
  float ribbonHand = sin(vSeed * 1.73) >= 0.0 ? 1.0 : -1.0;
  float yBuoy = y * (0.94 - 0.14 * y);
  float curlWave = sin(y * 6.4 - t * 4.8 + vSeed * 2.13) * 0.22 * (y * mix(1.0, y, 0.18)) * ribbonHand
                 + cos(y * 10.8 - t * 7.8 + vSeed * 3.47) * 0.092 * y * y
                 + vHelixTwist * 0.18;
  float upwardShear = curlWave * mix(0.24, 1.0, vCompress) * (1.0 - seal * 0.52);

  // 3 cohesive fluid-advected domain-warped octaves strictly in uniform control flow
  vec2 uv1 = vec2(vUv.x * 1.08 + upwardShear + vSeed * 0.137, yBuoy * 0.78 - t * 0.90);
  vec4 n1 = texture2D(uNoiseTex, uv1);
  vec2 warp1 = (n1.rg - 0.5) * vec2(0.52, 0.28) * (0.14 + 1.15 * y);

  vec2 uv2 = vec2(vUv.x * 2.05 + warp1.x + upwardShear * 0.76 + vSeed * 0.271, yBuoy * 1.68 - t * 1.78 + warp1.y);
  vec4 n2 = texture2D(uNoiseTex, uv2);
  vec2 warp2 = (n2.gb - 0.5) * vec2(0.29, 0.18) * smoothstep(0.10, 0.94, y);

  vec2 uv3 = vec2(vUv.x * 3.16 + warp2.x - warp1.x * 0.42 + vSeed * 0.419, yBuoy * 2.60 - t * 2.66 + warp2.y);
  vec4 n3 = texture2D(uNoiseTex, uv3);

  // Exact curved quadratic + quartic radial dome ceiling matching descending blanket sag over skillet rim
  float r2 = vHorizR * vHorizR;
  float domeDrop = (r2 * 3.85 + r2 * r2 * 42.0) * smoothstep(0.01, 0.44, seal);
  float localCeilingY = uCeilingY - domeDrop;
  if (vRigY >= localCeilingY) discard;

  // Fluid cohesive convective turbulence (silky licking grease-fire tongues, zero dusty high-freq speckling)
  float turb = (n1.r - 0.5) * 0.92 + (n2.r - 0.5) * 1.14 + (n3.b - 0.5) * 0.42;
  float ridge = clamp(n2.a * 0.62 + n3.a * 0.38, 0.0, 1.0);
  float ridgeSharp = ridge * sqrt(ridge);
  float fineFilament = clamp(n2.a * 0.52 + n3.a * 0.48, 0.0, 1.0);
  fineFilament *= fineFilament;

  // Sculpted organic pan-fire envelope: broad luminous oil root -> fluid helical tongues -> wispy tapered tips
  float lateralDrift = (n1.g - 0.5) * 0.42 * y + (n2.g - 0.5) * 0.28 * y * y + upwardShear * 0.92;
  float widthProfile = mix(0.96, 0.13, mix(ySqrt, y, 0.38)) * (0.86 + 0.14 * smoothstep(0.0, 0.08, y));
  widthProfile *= 0.84 + 0.32 * n1.r;
  float radial = abs(x + lateralDrift) / max(widthProfile, 0.062);
  float baseEnvelope = 1.0 - radial * radial;

  // Cohesive helical flame-tongue separation (broad sculptural rising tongues, zero cross-hatch striping)
  float helixPhase1 = x * 2.8 + y * 2.1 * ribbonHand - t * 4.2 + vSeed * 2.15 + (n1.r - 0.5) * 2.6 + upwardShear * 2.0;
  float helixPrimary = 0.5 + 0.5 * cos(helixPhase1);
  float helixPhase2 = x * 3.8 + y * 1.4 * ribbonHand - t * 5.8 + vSeed * 3.70 + n2.b * 2.2;
  float helixFork = 0.5 + 0.5 * sin(helixPhase2);
  float midSeparationMask = smoothstep(0.16, 0.44, y);
  float tongueCrest = smoothstep(0.28, 0.84, helixPrimary * 0.72 + helixFork * 0.28);
  float troughCut = smoothstep(0.34, 0.04, helixPrimary) * smoothstep(0.26, 0.64, y) * (1.0 - smoothstep(0.82, 1.0, y));
  float lobeCarve = mix(
    0.0,
    (helixPrimary - 0.48) * 0.94 + (ridgeSharp - 0.44) * 0.58 + (helixFork - 0.50) * 0.24 * y - troughCut * 0.18,
    midSeparationMask
  );

  float tongueField = baseEnvelope + lobeCarve + turb * (0.34 + 0.72 * y) - y * 0.36;
  // Soft contoured oil-meniscus root fade melts curved ribbon bases seamlessly into the burning oil pool
  float baseFade = smoothstep(0.0, 0.090, y) * smoothstep(0.0, 0.135, y + (1.0 - abs(x)) * 0.10);
  float tipFade = 1.0 - smoothstep(0.66, 1.0, y);
  // Generous side feather eliminates planar ribbon borders on both desktop (7 planes) & mobile (4 planes)
  float sideFade = 1.0 - smoothstep(0.64, 0.98, abs(x));

  // Crisp luminous tongue silhouettes through mid-body, silky fluid feathering at curling tips
  float edgeLo = mix(0.16, 0.36, y);
  float edgeHi = mix(0.32, 0.64, y);
  float bodyDensity = smoothstep(edgeLo, edgeHi, tongueField) * baseFade * tipFade * sideFade;

  // Delicate detached glowing amber flame licks pinching off above the plume (snuffed first as blanket seals)
  float tipZone = smoothstep(0.48, 0.68, y) * (1.0 - smoothstep(0.86, 1.0, y));
  float tipRadial = 1.0 - smoothstep(0.10, 0.70, abs(x + lateralDrift * 1.10));
  float pinchNoise = n1.r * 0.46 + n2.a * 0.54 + (n2.b - 0.46) * 0.28;
  float tipCompressMask = smoothstep(0.32, 0.80, vCompress) * (1.0 - smoothstep(0.05, 0.46, seal));
  float detachedTips = smoothstep(0.48, 0.78, pinchNoise) * tipZone * tipRadial * sideFade * 0.72 * tipCompressMask;

  float density = clamp(max(bodyDensity, detachedTips), 0.0, 1.0);
  // Soft physical contact feather under descending curved blanket dome (zero harsh clip line)
  float ceilingFeather = mix(0.018, 0.036, 1.0 - vCompress);
  float ceilingFade = 1.0 - smoothstep(localCeilingY - ceilingFeather, localCeilingY, vRigY);
  density *= ceilingFade;

  // Soften grazing ribbon angles so curved/twisted radial ribbons read as seamless 3D volume
  float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
  float viewSoft = mix(0.14, 1.0, smoothstep(0.08, 0.52, ndv));
  density *= viewSoft;

  if (density <= 0.004) discard;

  // Smooth physical oxygen-deprivation cooling & quench across blanket drape (0.05..0.88 -> 0 at >= 0.96)
  float starve = smoothstep(0.05, 0.88, seal);
  float smotherCool = clamp((1.0 - vCompress) * 0.34 + starve * 0.96, 0.0, 1.0);
  float smotherSputter = mix(1.0, 0.72 + 0.28 * smoothstep(0.18, 0.82, n2.b * 0.65 + n1.r * 0.35), starve);
  float smotherDim = (1.0 - smoothstep(0.42, 0.955, seal)) * mix(0.42, 1.0, vCompress) * smotherSputter;

  // Volumetric 3-zone blackbody grease-fire layering:
  // 1) Sculpted incandescent warm-white heart (peak 255 brightest point in frame, y = 0.05..0.52)
  // 2) Helically separated --flame #FF6A1A warm core tongues with living golden-to-orange internal eddies
  // 3) Deep vermilion-amber outer curls & oxygen-starved cherry ember tail under descending blanket
  float xCore = abs(x + lateralDrift * 0.36);
  float shellDepth = 0.82 + 0.18 * (0.5 + 0.5 * sin(vSeed * 0.77));
  float coreReachNoise = (n1.r - 0.48) * 0.24 + (n2.a - 0.48) * 0.16;
  float oilLineBase = smoothstep(0.24, 0.02, y) * (1.0 - smoothstep(0.0, 0.46, xCore));
  // Richer sculpted incandescent amber-gold heart transitioning cleanly into vivid #FF6A1A convective tongues
  float coreHeightMask = smoothstep(0.56 + coreReachNoise, 0.04, y);
  float coreRadialMask = 1.0 - smoothstep(0.0, mix(0.32, 0.15, y), xCore);
  float coreTurbulence = 0.70 + 0.30 * mix(ridge, fineFilament, 0.36);
  float ignitionCore = coreHeightMask * coreRadialMask * coreTurbulence * shellDepth;
  float orangeTongueSpine =
    smoothstep(0.14, 0.68, y) * (1.0 - smoothstep(0.70, 0.97, y)) *
    (1.0 - smoothstep(0.03, 0.68, xCore)) * (fineFilament * 0.26 + tongueCrest * 0.30) * (1.0 - smotherCool * 0.82);
  float tipCoolBias = smoothstep(0.54, 0.96, y) * 0.40 + detachedTips * 0.20;

  float temp = clamp(
    density * 0.24 + ignitionCore * 0.90 + oilLineBase * 0.16 + turb * 0.14 + orangeTongueSpine - y * mix(1.0, ySqrt, 0.42) * 0.29 - tipCoolBias,
    0.0,
    1.0
  );
  // Oxygen starvation shifts blackbody curve smoothly down: amber-gold -> #FF6A1A -> vermilion -> deep amber-cherry
  temp *= mix(1.0, 0.20, smotherCool);

  vec3 colStarvedCherry = vec3(0.460, 0.048, 0.008) * 1.05; // deep oxygen-starved amber-cherry under blanket
  vec3 colAmberEdge     = vec3(0.760, 0.165, 0.022) * 1.24; // warm burnt-amber outer contour
  vec3 colDetachedTip   = vec3(1.000, 0.392, 0.088) * 1.54; // luminous translucent #FF6A1A upper flame tips
  vec3 colFlameOrange   = vec3(1.000, 0.416, 0.102) * 1.72; // --flame #FF6A1A rich mid-plume warm core tongues
  vec3 colSolarGold     = vec3(1.000, 0.735, 0.215) * 2.18; // rich incandescent amber-gold inner mantle
  vec3 colWhiteGold     = vec3(1.000, 0.945, 0.760) * 2.75; // sculpted warm incandescent amber-white-gold heart

  vec3 color = mix(colStarvedCherry, colAmberEdge, smoothstep(0.02, 0.14, temp));
  color = mix(color, colDetachedTip, smoothstep(0.11, 0.27, temp));
  color = mix(color, colFlameOrange, smoothstep(0.24, 0.50, temp));
  color = mix(color, colSolarGold, smoothstep(0.50, 0.76, temp));
  color = mix(color, colWhiteGold, smoothstep(0.79, 0.95, temp));

  // Rich --flame #FF6A1A helical tongue core belt giving volumetric ridge contrast around the amber-gold heart
  float midTongueBelt = smoothstep(0.14, 0.40, y) * (1.0 - smoothstep(0.66, 0.94, y));
  float tongueRimMask = smoothstep(0.12, 0.44, xCore) * (1.0 - smoothstep(0.58, 0.95, xCore));
  float helicalCoreBoost = midTongueBelt * (tongueRimMask * 0.48 + tongueCrest * 0.28) * (1.0 - smotherCool * 0.70);
  color = mix(color, colFlameOrange * (1.08 + 0.16 * tongueCrest), clamp(helicalCoreBoost, 0.0, 0.64));

  // Clean luminous #FF6A1A transition on curling upper & detached tips
  float upperTipMask = clamp(smoothstep(0.62, 0.95, y) + detachedTips * 0.68, 0.0, 1.0);
  vec3 tipFlameCol = mix(colFlameOrange * 1.06, colDetachedTip * 1.06, smoothstep(0.76, 0.98, y));
  color = mix(color, tipFlameCol, upperTipMask * 0.56 * (1.0 - smotherCool * 0.58));

  // Deep oxygen-starvation cherry shift as blanket seals off draft (drapeProgress 0.35..0.88)
  color = mix(color, colStarvedCherry * (0.92 + 0.38 * n2.r), smoothstep(0.45, 0.94, starve) * 0.78);

  // Physically grounded blue-white / amber CH*/C2* hydrocarbon oil-meniscus combustion root
  // Organic convective wave reach lets the lower blue-white/amber reaction zone dance along the oil line
  // and starves out first as oxygen supply drops under descending blanket (seal 0.04..0.36)
  float blueOxygen = 1.0 - smoothstep(0.04, 0.36, seal);
  float meniscusWave = 0.062 * (n2.a - 0.30) + 0.036 * (n1.r - 0.40);
  float baseMeniscus = smoothstep(0.28 + meniscusWave, 0.02, y);
  float amberMeniscusBand = smoothstep(0.06, 0.17, y) * (1.0 - smoothstep(0.17, 0.34 + meniscusWave, y))
                          * smoothstep(0.14, 0.78, xCore);
  float baseInnerBand = smoothstep(0.14 + meniscusWave * 0.5, 0.0, y) * (1.0 - smoothstep(0.0, 0.42, xCore));
  float baseOuterShear = baseMeniscus * smoothstep(0.18, 0.74, xCore);
  float blueFlicker = 0.76 + 0.24 * smoothstep(0.18, 0.84, n2.r * 0.64 + n3.b * 0.36);

  vec3 colMeniscusWhiteBlue = vec3(0.52, 0.84, 1.00) * 2.15; // electric blue-white CH* inner ignition line
  vec3 colHydroBlue         = vec3(0.14, 0.54, 1.00) * 1.92; // sapphire hydrocarbon entrainment root
  vec3 colHydroViolet       = vec3(0.30, 0.30, 1.00) * 1.62; // outer radical shear fringe
  vec3 colAmberVaporBelt    = vec3(1.00, 0.58, 0.15) * 1.88; // warm amber vapor-to-soot transition above meniscus

  vec3 combustionBaseCol = mix(colMeniscusWhiteBlue, colHydroBlue, smoothstep(0.16, 0.52, xCore));
  combustionBaseCol = mix(combustionBaseCol, colHydroViolet, smoothstep(0.52, 0.86, xCore));
  color = mix(color, colAmberVaporBelt, clamp(amberMeniscusBand * 0.52 * blueOxygen, 0.0, 0.52));
  float blueBlend = clamp((baseInnerBand * 0.34 + baseOuterShear * 0.86) * blueFlicker * blueOxygen, 0.0, 0.84);
  color = mix(color, combustionBaseCol, blueBlend);

  float flickerAmp = mix(0.056, 0.010, uReducedMotion);
  float flicker = (1.0 - flickerAmp)
                + flickerAmp * (0.72 * sin(t * 11.4 + vSeed * 4.3 + y * 6.4)
                              + 0.28 * cos(t * 16.2 + vSeed * 2.7 - y * 4.8));
  float vis = smoothstep(0.0, 0.20, intensity) * smotherDim;
  float alpha = clamp(density * mix(0.60, 0.38, y) * vis * uRibbonGain, 0.0, 0.76);
  if (alpha <= 0.003) discard;

  // Emissive premultiplied output (One, OneMinusSrcAlpha): luminous incandescent emission with ultra-low
  // darkening alpha in outer tongues so overlapping helical ribbons blend cleanly with zero dark streaks
  float coreGlowBoost = mix(1.04, 1.98, smoothstep(0.58, 0.94, temp));
  float glowGain = mix(coreGlowBoost, 0.86, starve * 0.82);
  vec3 outRgb = color * alpha * glowGain * flicker * mix(0.84, 1.20, clamp(intensity, 0.0, 1.2));
  float outAlpha = alpha * mix(0.09, 0.02, smoothstep(0.22, 0.88, temp)) * smoothstep(0.08, 0.42, density);

  gl_FragColor = vec4(outRgb, outAlpha);
}
`;

// ---------------------------------------------------------------------------
// GLSL Program 2/6: Velocity-Aligned Buoyant Micro-Ember Sparks (asymmetric hot
// leading head + tapered #FF6A1A comet wake; strictly inside Ø 0.223 m skillet
// column and smoothly choked as 14x14" blanket closes)
// ---------------------------------------------------------------------------
const EMBER_VERTEX_SHADER = /* glsl */ `
attribute vec4 aSeed; // x: phase, y: speed, z: spiralRadius, w: pointSize

uniform float uTime;
uniform float uIntensity;
uniform float uPixelRatio;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uBlanketSeal;
uniform float uEmberQuench;

varying float vLife;
varying float vTwinkle;
varying float vSparkFlash;
varying float vCeilingFade;
varying float vQuench;
varying float vStreakStretch;
varying vec2 vStreakDir;

void main() {
  float motionScale = mix(1.0, 0.12, uReducedMotion);
  float t = uTime * motionScale;
  float life = fract(t * aSeed.y + aSeed.x);
  vLife = life;

  float intensity = clamp(uIntensity, 0.0, 1.25);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  // Smoothly choke ember buoyancy & luminosity as blanket drape descends and seals
  float quench = clamp(uEmberQuench, 0.0, 1.0) * (1.0 - smoothstep(0.03, 0.38, seal));
  vQuench = quench;

  // Two organic grease-fire spark archetypes derived from phase seed (zero extra attributes):
  //   0 (68%): delicate buoyant thermal micro-embers meandering high into the warm updraft
  //   1 (32%): snappy oil-pop sparks launching briskly with crisp velocity-aligned comet tails
  float isPopSpark = step(0.68, fract(aSeed.x * 7.91));
  float riseRand = fract(aSeed.x * 13.37);
  float maxRise = mix(0.21 + 0.17 * riseRand, 0.17 + 0.13 * riseRand, isPopSpark)
                * mix(0.42, 1.12, intensity) * mix(0.24, 1.0, quench);
  float sqrtLife = sqrt(max(life, 0.0001));
  float riseCurve = mix(mix(life, sqrtLife, 0.42), pow(max(life, 0.0001), 0.62), isPopSpark);
  float rise = riseCurve * maxRise;

  float swirlPhase = life * mix(7.6, 5.2, isPopSpark) + aSeed.x * 31.4159 + t * 1.45;
  float swirlAmp = aSeed.z * mix(0.32 + 1.18 * life, 0.24 + 0.85 * sqrtLife, isPopSpark) * mix(0.34, 1.0, quench);
  float eddyX = sin(life * 13.2 + aSeed.x * 43.7) * 0.0085 * life * quench;
  float eddyZ = cos(life * 11.4 + aSeed.x * 29.3) * 0.0085 * life * quench;

  vec3 pos = position;
  pos.x += cos(swirlPhase) * swirlAmp + eddyX;
  pos.z += sin(swirlPhase * 1.12) * swirlAmp + eddyZ;
  pos.y += rise;

  // Analytic instantaneous local velocity (motion-invariant direction under reducedMotion)
  float dRiseFactor = mix(
    mix(1.0, 0.5 / max(sqrtLife, 0.14), 0.42),
    0.62 * pow(max(life, 0.04), -0.38),
    isPopSpark
  );
  float dRise = maxRise * dRiseFactor * aSeed.y;
  float dSwirl = mix(7.6, 5.2, isPopSpark) * aSeed.y + 1.45 * motionScale;
  float dAmp = aSeed.z * mix(1.18, 0.425 / max(sqrtLife, 0.14), isPopSpark) * aSeed.y * quench;
  vec3 velLocal = vec3(
    -sin(swirlPhase) * swirlAmp * dSwirl + cos(swirlPhase) * dAmp,
    dRise,
    cos(swirlPhase * 1.12) * swirlAmp * dSwirl * 1.12 + sin(swirlPhase * 1.12) * dAmp
  );
  vec3 velView = (modelViewMatrix * vec4(velLocal, 0.0)).xyz;
  vec2 vel2d = vec2(velView.x, -velView.y);
  float v2Len = length(vel2d);
  vStreakDir = v2Len > 1e-4 ? (vel2d / v2Len) : vec2(0.0, -1.0);
  // Fast early launch draws slender crisp comet streaks; slow high embers settle to delicate pinpoints
  vStreakStretch = clamp(v2Len * 2.2 + isPopSpark * 0.35 * (1.0 - life), 0.25, 1.0);

  // Strictly contain every buoyant micro-ember inside the Ø 0.223 m (r = 0.1115 m) stainless skillet column
  float aboveRim = smoothstep(${(PAN_RIM_Y - 0.008).toFixed(4)}, ${(PAN_RIM_Y + 0.052).toFixed(4)}, pos.y);
  float maxEmberR = mix(0.084, 0.104, aboveRim);
  float emberR = length(pos.xz);
  if (emberR > maxEmberR) {
    pos.xz *= maxEmberR / emberR;
    emberR = maxEmberR;
  }

  float emberR2 = emberR * emberR;
  float domeDrop = (emberR2 * 3.85 + emberR2 * emberR2 * 42.0) * smoothstep(0.02, 0.55, seal);
  float localCeilingY = uCeilingY - domeDrop;
  vCeilingFade = 1.0 - smoothstep(localCeilingY - 0.024, localCeilingY, pos.y);
  float twinkleAmp = mix(0.26, 0.05, uReducedMotion);
  vTwinkle = (1.0 - twinkleAmp) + twinkleAmp * sin(t * 18.5 + aSeed.x * 62.83);
  float rawFlash = clamp(0.5 + 0.5 * sin(t * 16.5 + aSeed.x * 91.7) * cos(t * 10.8 + aSeed.x * 47.3), 0.0, 1.0);
  vSparkFlash = rawFlash * rawFlash * rawFlash * mix(1.0, 0.14, uReducedMotion) * quench * (0.78 + 0.45 * isPopSpark);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  float sizeLife = sin(clamp(life, 0.0, 1.0) * 3.14159265);
  float rawSize = aSeed.w * uPixelRatio * (0.46 + 0.54 * sizeLife + 0.28 * vSparkFlash) * (0.76 / max(-mvPosition.z, 0.15));
  float pointScale = clamp(intensity, 0.0, 1.08) * vCeilingFade * quench;
  gl_PointSize = clamp(rawSize * pointScale, 0.0, 14.5);
  gl_Position = (vCeilingFade <= 0.002 || quench <= 0.003 || intensity <= 0.003)
    ? vec4(2.0, 2.0, 2.0, 1.0)
    : projectionMatrix * mvPosition;
}
`;

const EMBER_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;

varying float vLife;
varying float vTwinkle;
varying float vSparkFlash;
varying float vCeilingFade;
varying float vQuench;
varying float vStreakStretch;
varying vec2 vStreakDir;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.25);
  if (intensity <= 0.003 || vQuench <= 0.003 || vCeilingFade <= 0.002) discard;

  vec2 d = gl_PointCoord - vec2(0.5);
  // Rotate point coordinates into instantaneous velocity frame: +along = hot leading head, -along = tapered wake
  vec2 perpDir = vec2(-vStreakDir.y, vStreakDir.x);
  float along = dot(d, vStreakDir);
  float across = dot(d, perpDir);

  // Leading pinpoint head sits slightly forward (+0.12) along trajectory; tail tapers smoothly behind it
  float headOffset = 0.12 * vStreakStretch;
  float alongHead = along - headOffset;
  float isTail = step(alongHead, 0.0);
  float tailT = clamp(-alongHead / max(0.36 + 0.20 * vStreakStretch, 0.12), 0.0, 1.0);
  float widthScale = mix(1.72, 1.72 + 1.18 * tailT, isTail);
  float alongScale = mix(1.58, mix(0.96, 0.58, vStreakStretch), isTail);
  vec2 shaped = vec2(across * widthScale, alongHead * alongScale);
  float dist = length(shaped) * 2.0;
  if (dist > 1.0) discard;

  float headDist = length(vec2(across * 1.85, alongHead * 1.80)) * 2.0;
  float headCore = exp(-headDist * headDist * 8.5);
  float tailWake = (1.0 - smoothstep(0.0, 1.0, dist)) * exp(-abs(across) * (5.6 + 4.8 * tailT)) * (1.0 - tailT * 0.68) * isTail;
  float glintCross = (exp(-abs(across) * 22.0) * exp(-abs(alongHead) * 8.0) + exp(-abs(alongHead) * 20.0) * exp(-abs(across) * 11.0)) * (0.20 + 0.80 * vSparkFlash);
  float haloBase = 1.0 - smoothstep(0.08, 1.0, dist);
  float halo = haloBase * haloBase;

  float fadeIn = smoothstep(0.0, 0.08, vLife);
  float fadeOutBase = 1.0 - smoothstep(0.38, 0.98, vLife);
  float fadeOut = fadeOutBase * sqrt(fadeOutBase);
  float alpha = clamp((headCore * 1.28 + tailWake * 0.72 + glintCross * 0.56 + halo * 0.36) * fadeIn * fadeOut * vTwinkle * vCeilingFade * vQuench * clamp(intensity, 0.0, 1.0), 0.0, 1.0);
  if (alpha <= 0.003) discard;

  // Blackbody micro-ember ramp: crisp white-gold leading pinpoint -> vivid --flame #FF6A1A wake -> cooling ruby tip
  vec3 whiteHot  = vec3(2.40, 2.18, 1.70);
  vec3 solarGold = vec3(1.88, 1.22, 0.30);
  vec3 flameOrg  = vec3(1.64, 0.68, 0.16); // --flame #FF6A1A scaled luminous
  vec3 coolRuby  = vec3(0.84, 0.16, 0.028);

  float effectiveCool = clamp(vLife + tailT * 0.42 + (1.0 - vQuench) * 0.78, 0.0, 1.0);
  vec3 lifeCol = mix(solarGold, flameOrg, smoothstep(0.12, 0.48, effectiveCool));
  lifeCol = mix(lifeCol, coolRuby, smoothstep(0.48, 0.90, effectiveCool));
  float hotCoreMix = smoothstep(0.55, 0.0, headDist) * (0.86 + 0.14 * (1.0 - vLife)) + glintCross * 0.44 * vQuench;
  vec3 col = mix(lifeCol, whiteHot, clamp(hotCoreMix, 0.0, 1.0));

  gl_FragColor = vec4(col, alpha);
}
`;

// ---------------------------------------------------------------------------
// GLSL Program 3/6: Dual-Mode Thermal Convection Heat-Shimmer
//   uCoolMode = 0.0: 3 curved radial shells above active 482 C flame plume
//   uCoolMode = 1.0: delicate low-alpha cool neutral-silver perimeter-seam heat-shimmer
//                    rising around the draped 14x14" fiberglass blanket during cool-down
// All texture2D taps execute strictly in uniform control flow (zero HLSL X3595 warnings)
// ---------------------------------------------------------------------------
const HEAT_SHIMMER_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCoolMode;

varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;

void main() {
  vUv = uv;
  float t = uTime * mix(1.0, 0.14, uReducedMotion);
  float h = clamp(uv.y, 0.0, 1.0);
  vec3 pos = position;
  float swayScale = uCoolMode > 0.5 ? 0.0042 : 0.0060;
  float waveSpeed = uCoolMode > 0.5 ? 4.2 : 7.2;
  float sway = mix(1.0, 0.12, uReducedMotion) * clamp(uIntensity, 0.0, 1.1) * h;
  pos.x += sin(t * waveSpeed - h * 7.4 + position.z * 24.0) * swayScale * sway;
  pos.z += cos(t * (waveSpeed * 0.91) - h * 6.8 + position.x * 24.0) * swayScale * sway;
  vRigY = (uCoolMode > 0.5 ? 0.042 : ${(PAN_RIM_Y + 0.052).toFixed(4)}) + pos.y;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const HEAT_SHIMMER_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uCoolMode;

varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.2);
  if (intensity <= 0.008) discard;

  float t = uTime * mix(1.0, 0.12, uReducedMotion);
  float x = (vUv.x - 0.5) * 2.0;
  float y = vUv.y;

  // Compute UVs in uniform mode control flow before all 3 texture2D taps (zero ANGLE X3595 warnings)
  vec2 baseUv1;
  vec2 uv2Scale;
  float uv2Speed;
  if (uCoolMode > 0.5) {
    baseUv1 = vec2(vUv.x * 3.0, y * 1.15 - t * 0.62);
    uv2Scale = vec2(6.0, 2.25);
    uv2Speed = 1.08;
  } else {
    baseUv1 = vec2(vUv.x * 2.1, y * 1.45 - t * 1.75);
    uv2Scale = vec2(4.4, 2.65);
    uv2Speed = 2.85;
  }

  vec4 n1 = texture2D(uNoiseTex, baseUv1);
  vec2 baseUv2 = vec2(vUv.x * uv2Scale.x + (n1.r - 0.5) * 0.34, y * uv2Scale.y - t * uv2Speed);
  vec4 n2 = texture2D(uNoiseTex, baseUv2);
  vec4 n2Shift = texture2D(uNoiseTex, baseUv2 + vec2(0.032, 0.018));

  if (uCoolMode < 0.5 && vRigY >= uCeilingY) discard;

  // Crisp thermal density-gradient filaments (schlieren-like upward-rippling refraction waves)
  float schlierenGrad = abs(n2.r - n2Shift.r) * 4.0 + abs(n2.g - n2Shift.b) * 1.4;
  float rippleWave = uCoolMode > 0.5
    ? (0.82 + 0.18 * sin(y * 9.5 - t * 3.0 + n1.r * 4.2))
    : (0.76 + 0.24 * sin(y * 15.0 - t * 8.4 + n1.g * 5.4));
  float waveRibbon = smoothstep(0.30, 0.78, schlierenGrad) * (0.62 + 0.38 * n2.a) * rippleWave;
  float softConvection = smoothstep(0.46, 0.88, abs(n1.g - n2.b) * 1.7 + n2.a * 0.32) * 0.24;
  float shimmerField = clamp(waveRibbon + softConvection, 0.0, 1.0);

  float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
  float calmScale = mix(1.0, 0.20, uReducedMotion);

  if (uCoolMode > 0.5) {
    // Delicate low-alpha cool neutral-silver perimeter-seam heat-shimmer during 482 C -> 68 C cooldown
    // Zero warm orange/yellow pixels (guarantees residualBrightFirePixels === 0)
    float seamVertFade = smoothstep(0.0, 0.22, y) * (1.0 - smoothstep(0.46, 1.0, y));
    // Soft Fresnel envelope fades both harsh cylindrical silhouettes and dead-on center seam
    float ringViewFade = smoothstep(0.14, 0.58, ndv);
    float alpha = clamp(shimmerField * seamVertFade * ringViewFade * 0.050 * intensity * calmScale, 0.0, 0.052);
    if (alpha <= 0.002) discard;

    vec3 coolSilverLow = vec3(0.70, 0.75, 0.81);
    vec3 coolSilverHi  = vec3(0.84, 0.88, 0.92);
    vec3 coolCol = mix(coolSilverLow, coolSilverHi, clamp(smoothstep(0.08, 0.72, y) * 0.65 + waveRibbon * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(coolCol, alpha);
    return;
  }

  float horizFade = 1.0 - smoothstep(0.18, 0.88, abs(x));
  float vertFade = smoothstep(0.0, 0.24, y) * (1.0 - smoothstep(0.50, 1.0, y));
  float ceilingFade = 1.0 - smoothstep(uCeilingY - 0.028, uCeilingY, vRigY);
  float viewFade = smoothstep(0.16, 0.60, ndv);

  // Subtle, crisp translucent hot-air refraction sheen (capped <= 0.082; calm 0.20x in reducedMotion)
  float alpha = clamp(shimmerField * horizFade * vertFade * ceilingFade * viewFade * 0.080 * intensity * calmScale, 0.0, 0.082);
  if (alpha <= 0.002) discard;

  vec3 warmAirLow = vec3(1.00, 0.56, 0.22);
  vec3 crispAirHi = vec3(1.00, 0.94, 0.84);
  vec3 shimmerCol = mix(warmAirLow, crispAirHi, clamp(smoothstep(0.10, 0.72, y) * 0.70 + waveRibbon * 0.38, 0.0, 1.0));
  gl_FragColor = vec4(shimmerCol, alpha);
}
`;

// ---------------------------------------------------------------------------
// GLSL Program 4/6: Consolidated Instanced Vapor & Smoke Plume Program
// Shared by ALL 4 billboard systems (burst smother steam, delicate post-smother
// rim-edge heat-vapor wisps, active backlit grease smoke, boiling water steam)
// -> cuts 3 distinct ANGLE D3D11 programs down to 1 single linked program.
// ---------------------------------------------------------------------------
const VAPOR_PLUME_VERTEX_SHADER = /* glsl */ `
attribute vec3 aOrigin;
attribute vec3 aVelocity;
attribute vec4 aParams; // burst: (delay, lifetime, startSize, endSize); cyclic: (phase, cycleRate, startSize, endSize)
attribute vec3 aSpin;   // (initAngle, spinRate, noiseSeed)

uniform float uTime;
uniform float uSteamAge;
uniform float uStrength;
uniform float uReducedMotion;
uniform float uBurstMode;
uniform float uPeakAlpha;
uniform vec2 uAspect;
uniform vec4 uMotionParams; // x: radialPower, y: driftAmp, z: curlFreq, w: spinTimeScale
uniform vec4 uClipRange;    // x: lowerLo, y: lowerHi, z: ceilingY, w: clipEnable (0 or 1)

varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying float vLife;

void main() {
  vUv = uv;
  vSeed = aSpin.z;

  float strength = clamp(uStrength, 0.0, 1.25);
  if (strength <= 0.002) {
    vAlpha = 0.0;
    vLife = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float life = 0.0;
  float spinElapsed = 0.0;
  float motionScale = 1.0;

  if (uBurstMode > 0.5) {
    float localTime = uSteamAge - aParams.x;
    life = clamp(localTime / max(aParams.y, 0.01), 0.0, 1.0);
    if (localTime <= 0.0 || life >= 1.0) {
      vAlpha = 0.0;
      vLife = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    motionScale = mix(1.0, 0.42, uReducedMotion);
    spinElapsed = localTime * 0.35;
  } else {
    motionScale = mix(1.0, 0.22, uReducedMotion);
    life = fract(uTime * aParams.y * motionScale + aParams.x);
    spinElapsed = life * uMotionParams.w + uTime * 0.16;
  }
  vLife = life;

  float radialEase = uMotionParams.x > 0.5
    ? (1.0 - pow(1.0 - life, uMotionParams.x))
    : pow(life, 0.90);
  float riseEase = pow(life, uMotionParams.x > 0.5 ? 0.98 : 0.90);
  float curlPhase = life * uMotionParams.z + aSpin.z * 6.2831 + uTime * (uBurstMode > 0.5 ? 0.0 : 0.52 * motionScale);

  vec3 center = aOrigin + vec3(
    aVelocity.x * radialEase,
    aVelocity.y * riseEase,
    aVelocity.z * radialEase
  );
  center.x += sin(curlPhase) * uMotionParams.y * life * motionScale;
  center.z += cos(curlPhase * 0.88) * uMotionParams.y * life * motionScale;

  float clipMask = 1.0;
  if (uClipRange.w > 0.5) {
    float lowerClip = smoothstep(uClipRange.x, uClipRange.y, center.y);
    float ceilingMask = 1.0 - smoothstep(uClipRange.z - 0.028, uClipRange.z, center.y);
    clipMask = lowerClip * ceilingMask;
    if (clipMask <= 0.002) {
      vAlpha = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
  }

  float size = mix(aParams.z, aParams.w, pow(life, 0.70));
  float angle = aSpin.x * 0.24 + aSpin.y * spinElapsed * motionScale;
  float c = cos(angle);
  float s = sin(angle);

  vec2 stretched = vec2(position.x * uAspect.x, position.y * uAspect.y);
  vec2 corner = vec2(
    stretched.x * c - stretched.y * s,
    stretched.x * s + stretched.y * c
  ) * size;

  vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
  mvCenter.xy += corner;

  float fadeIn = smoothstep(0.0, 0.22, life);
  float fadeOut = pow(1.0 - smoothstep(0.36, 1.0, life), 1.55);
  vAlpha = fadeIn * fadeOut * uPeakAlpha * clamp(strength, 0.0, 1.0) * clipMask;

  gl_Position = projectionMatrix * mvCenter;
}
`;

const VAPOR_PLUME_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uNoiseTex;
uniform float uStrength;
uniform vec2 uCurlRange;
uniform float uWarmTint;
uniform vec3 uBaseColor;
uniform vec3 uBrightColor;
uniform vec3 uWarmColor;
uniform float uFilamentMix;

varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying float vLife;

void main() {
  // Uniform early exit + texture2D taps strictly in uniform control flow (zero ANGLE HLSL X3595 warnings)
  if (uStrength <= 0.002) discard;

  vec2 uvA = vec2(vUv.x * 1.12 + vSeed * 0.71, vUv.y * 0.92 - vLife * 0.68 + vSeed * 0.31);
  vec4 nA = texture2D(uNoiseTex, uvA);
  vec2 warp = (nA.rg - 0.5) * 0.32;
  vec4 nB = texture2D(uNoiseTex, uvA * 1.48 + warp + vec2(0.0, -vLife * 0.38));

  if (vAlpha <= 0.002) discard;

  vec2 centered = (vUv - 0.5) * 2.0;
  float r = length(centered);
  if (r > 1.0) discard;

  // Smooth velvety turbulence + height-evolving sinuous curls + strict border vignette (zero billboard edges)
  float curlGrow = mix(0.22, 0.34, clamp(vUv.y * 0.62 + vLife * 0.38, 0.0, 1.0));
  float sWavePrimary = sin(vUv.y * 5.4 + vSeed * 6.2831 - vLife * 3.8) * curlGrow;
  float sWaveCounter = cos(vUv.y * 8.0 - vSeed * 4.7124 - vLife * 2.9) * (curlGrow * 0.56);
  float dx1 = centered.x + sWavePrimary + (nA.g - 0.5) * 0.38;
  float dx2 = centered.x - sWaveCounter + (nB.r - 0.5) * 0.30;
  float filament = max(exp(-dx1 * dx1 * 3.5), exp(-dx2 * dx2 * 4.6) * 0.78);
  float softPuff = exp(-r * r * 2.30);
  float vertMask = smoothstep(-1.0, -0.32, centered.y) * (1.0 - smoothstep(0.12, 1.0, centered.y));
  float boxFeather = (1.0 - smoothstep(0.54, 0.98, abs(centered.x))) * (1.0 - smoothstep(0.52, 0.98, abs(centered.y)));
  float silkyFbm = nA.r * 0.46 + nB.g * 0.28 + nB.r * 0.14 + nB.a * 0.12;

  float curl = silkyFbm;
  float shapeMask = mix(softPuff, filament * 0.64 + softPuff * 0.36, uFilamentMix);
  float radial = shapeMask * vertMask * boxFeather * (1.0 - smoothstep(0.36, 0.98, r));
  float wisp = radial * smoothstep(uCurlRange.x, uCurlRange.y, curl + 0.28 * mix(1.0 - r, filament, uFilamentMix));

  float alpha = wisp * vAlpha;
  if (alpha <= 0.003) discard;

  float rimSheen = smoothstep(0.18, 0.68, r) * (1.0 - smoothstep(0.68, 0.96, r)) * curl * 0.26;
  float highlight = clamp(curl * 0.48 + (0.34 - centered.y * 0.20) * uFilamentMix + filament * 0.28 * uFilamentMix + rimSheen, 0.0, 0.90);
  vec3 color = mix(uBaseColor, uBrightColor, highlight);

  // Subtle warm amber under-kiss right above hot skillet rim/oil (strictly zeroed for post-smother silver wisps)
  float lowerWarmMask = clamp(uWarmTint, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.64, vLife)) * smoothstep(0.42, -0.82, centered.y);
  color = mix(color, uWarmColor, clamp(lowerWarmMask * (0.48 + 0.32 * curl), 0.0, 0.72));
  // Hard cool-white upper cap prevents chalky clipped white pixels even across overlapping wisps
  color = min(color, vec3(0.94, 0.96, 0.98));

  gl_FragColor = vec4(color, alpha);
}
`;

// ---------------------------------------------------------------------------
// GLSL Program 5/6: Consolidated Thermal & Caustic Glow Program
// Shared by ALL 5 glow surfaces (glass caustic, perimeter counter caustic,
// cooling induction thermal ring, post-smother pan-oil ember perimeter under
// the fiberglass blanket hem, and blanket twill weave heat soak)
// -> cuts 5 distinct ANGLE D3D11 programs down to 1 single linked program.
// ---------------------------------------------------------------------------
const THERMAL_GLOW_VERTEX_SHADER = /* glsl */ `
uniform float uNormalLift;

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vLocalPos = position;
  vec3 lifted = uNormalLift > 0.0 ? (position + normal * uNormalLift) : position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(lifted, 1.0);
}
`;

const THERMAL_GLOW_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uCoolProgress;
uniform float uReducedMotion;
uniform float uGlowMode; // 0: glass caustic, 1: counter perimeter caustic, 2: induction ring, 3: pan-oil perimeter ember, 4: blanket weave heat soak

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.35);
  if (intensity <= 0.002) discard;

  float t = uTime * mix(1.0, 0.16, uReducedMotion);

  // Compute noise UV coordinates in uniform mode control flow before texture2D taps (zero ANGLE X3595 warnings)
  vec2 uv1;
  vec2 uv2;
  if (uGlowMode < 0.5) {
    uv1 = vUv * 2.0 + vec2(t * 0.16, -t * 0.14);
    uv2 = vUv * 3.5 + vec2(-t * 0.21, t * 0.18);
  } else if (uGlowMode < 1.5) {
    uv1 = vUv * 2.2 + vec2(t * 0.12, -t * 0.10);
    uv2 = vUv * 3.6 + vec2(-t * 0.15, t * 0.13);
  } else if (uGlowMode < 2.5) {
    uv1 = vUv * 2.4 + vec2(t * 0.07, -t * 0.05);
    uv2 = vUv * 4.6 + vec2(-t * 0.09, t * 0.08);
  } else if (uGlowMode < 3.5) {
    uv1 = vec2(vUv.x * 3.0 + t * 0.05, vUv.y * 1.4 - t * 0.04);
    uv2 = vec2(vUv.x * 6.0 - t * 0.07, vUv.y * 2.2 + t * 0.05);
  } else {
    uv1 = vLocalPos.xz * 3.8 + vec2(t * 0.06, -t * 0.05);
    uv2 = vLocalPos.xz * 7.2 + vec2(-t * 0.05, t * 0.06);
  }

  vec4 s1 = texture2D(uNoiseTex, uv1);
  vec4 s2 = texture2D(uNoiseTex, uv2);

  if (uGlowMode < 0.5) {
    // Mode 0: Warm firelight bounce onto black Schott Ceran glass & stainless skillet rim
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float touchFade = 1.0 - smoothstep(0.72, 0.94, vUv.y) * 0.55;
    float ripple = 0.80 + 0.20 * mix(s1.r, s2.b, 0.48);
    float flicker = 0.90 + 0.07 * sin(t * 13.4 + r * 4.5) + 0.03 * cos(t * 21.8 + s1.r * 3.2);

    float radialGlow = exp(-r * r * 2.65) * (1.0 - smoothstep(0.62, 1.0, r));
    float dBounce = (r - 0.54) / 0.24;
    float rimBounce = exp(-dBounce * dBounce) * 0.44 * (0.72 + 0.28 * s1.r);
    float boxFeather = (1.0 - smoothstep(0.84, 1.0, abs(p.x))) * (1.0 - smoothstep(0.84, 1.0, abs(p.y)));
    float mask = clamp((radialGlow + rimBounce) * ripple * flicker * boxFeather * touchFade, 0.0, 1.0);

    vec3 colFireOrange = vec3(1.000, 0.416, 0.102);
    vec3 colWarmAmber  = vec3(1.000, 0.640, 0.220);
    vec3 color = mix(colFireOrange, colWarmAmber, smoothstep(0.78, 0.18, r));

    float alpha = clamp(mask * 0.40 * smoothstep(0.0, 0.32, intensity), 0.0, 0.42);
    if (alpha <= 0.002) discard;
    gl_FragColor = vec4(color, alpha);
    return;
  }

  if (uGlowMode < 1.5) {
    // Mode 1: Warm perimeter firelight bounce ring outside cooktop bezel on stainless counter
    vec2 localXZ = vec2((vUv.x - 0.5) * 2.0 * 0.38, -(vUv.y - 0.5) * 2.0 * 0.38);
    float r = length(localXZ) / 0.38;
    if (r > 1.0) discard;

    vec2 q = abs(localXZ) - vec2(0.194, 0.174);
    float bezelDist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.008;
    if (bezelDist <= 0.0) discard;

    float backFade = 1.0 - smoothstep(0.192, 0.236, localXZ.y);
    if (backFade <= 0.002) discard;

    float ripple = 0.85 + 0.15 * mix(s1.r, s2.b, 0.45);
    float flicker = 0.92 + 0.08 * sin(t * 11.4 + r * 4.0);
    float innerFeather = smoothstep(0.0, 0.016, bezelDist);
    float outerFalloff = exp(-bezelDist * 13.5) * (1.0 - smoothstep(0.70, 1.0, r));
    float mask = clamp(innerFeather * outerFalloff * ripple * flicker * backFade, 0.0, 1.0);

    vec3 color = mix(vec3(1.00, 0.68, 0.24), vec3(0.98, 0.44, 0.09), smoothstep(0.01, 0.14, bezelDist));
    float alpha = clamp(mask * 0.12 * smoothstep(0.0, 0.35, intensity), 0.0, 0.12);
    if (alpha <= 0.002) discard;
    gl_FragColor = vec4(color, alpha);
    return;
  }

  if (uGlowMode < 2.5) {
    // Mode 2: SCHOTT CERAN induction thermal ring cooling monotonically (482 C -> 68 C)
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.44) discard;

    float coolP = clamp(uCoolProgress, 0.0, 1.0);
    float thermalVar = mix(s1.r, s2.b, 0.42);
    float ringRadius = mix(0.80, 0.77, coolP);
    float ringWidth = mix(0.112, 0.078, coolP);
    float dRing = (r - ringRadius) / ringWidth;
    float dInner = (r - 0.64) / 0.13;
    float dOuter = (r - 0.84) / mix(0.17, 0.10, coolP);
    float ringCore = exp(-dRing * dRing);
    float innerBleed = exp(-dInner * dInner) * 0.34 * (1.0 - coolP * 0.45);
    float outerHalo = exp(-dOuter * dOuter) * 0.38 * (1.0 - coolP * 0.55);
    float outerFeather = 1.0 - smoothstep(0.85, 1.0, r);
    float innerFeather = smoothstep(0.46, 0.64, r);

    float pulseAmp = mix(0.08, 0.025, coolP);
    float pulse = (1.0 - pulseAmp) + pulseAmp * sin(t * 3.8 + thermalVar * 6.2831);
    float heat = clamp((ringCore + innerBleed + outerHalo) * (0.72 + 0.32 * thermalVar) * innerFeather * outerFeather * intensity * pulse, 0.0, 1.0);
    if (heat <= 0.003) discard;

    vec3 colCharCoal = vec3(0.28, 0.024, 0.004);
    vec3 colCherry   = vec3(0.72, 0.082, 0.014);
    vec3 colVermil   = vec3(1.16, 0.280, 0.042);
    vec3 colHotFlame = vec3(1.48, 0.500, 0.095);
    float temp = clamp(intensity * 0.86 + ringCore * 0.30 * (1.0 - coolP * 0.72) + thermalVar * 0.12 * intensity, 0.0, 1.0);
    vec3 col = mix(colCharCoal, colCherry, smoothstep(0.06, 0.34, temp));
    col = mix(col, colVermil, smoothstep(0.34, 0.66, temp));
    col = mix(col, colHotFlame, smoothstep(0.66, 0.94, temp));

    float alpha = clamp(heat * 0.48, 0.0, 0.48);
    gl_FragColor = vec4(col * alpha, alpha);
    return;
  }

  if (uGlowMode < 3.5) {
    // Mode 3: Under-hem pan-oil ember glow peeking softly beneath the scalloped fiberglass blanket hem
    float coolP = clamp(uCoolProgress, 0.0, 1.0);
    float bandPos = (vUv.y - 0.64) / 0.24;
    float verticalBand = exp(-bandPos * bandPos) * smoothstep(0.04, 0.30, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
    float emberNoise = mix(s1.r, s2.g, 0.42);
    // Subtle 4-fold azimuthal scallop modulation echoing the 45°-rotated 14x14" fiberglass corner folds
    float hemScallop = 0.84 + 0.16 * cos(vUv.x * 25.1327 + 0.7854);
    float pocket = smoothstep(0.14, 0.86, emberNoise + 0.24 * (1.0 - coolP));
    float breathe = mix(0.91, 0.98, coolP) + mix(0.09, 0.02, coolP) * sin(t * 3.4 + s1.g * 6.2831);

    float heat = clamp(verticalBand * hemScallop * (0.68 + 0.48 * pocket) * intensity * breathe, 0.0, 1.0);
    if (heat <= 0.004) discard;

    // Monotonic blackbody ember cooling under fiberglass hem (482 C -> 68 C): warm amber -> --flame #FF6A1A -> deep cherry -> charcoal
    vec3 colChar   = vec3(0.28, 0.024, 0.004);
    vec3 colCherry = vec3(0.72, 0.092, 0.014);
    vec3 colVermil = vec3(1.12, 0.280, 0.040);
    vec3 colFlame  = vec3(1.42, 0.560, 0.125);
    float temp = clamp(heat * (0.94 - coolP * 0.60) + (1.0 - coolP) * 0.32 * pocket, 0.0, 1.0);
    vec3 col = mix(colChar, colCherry, smoothstep(0.05, 0.30, temp));
    col = mix(col, colVermil, smoothstep(0.30, 0.64, temp));
    col = mix(col, colFlame, smoothstep(0.64, 0.94, temp));

    float alpha = clamp(heat * 0.54, 0.0, 0.54);
    gl_FragColor = vec4(col * alpha, alpha);
    return;
  }

  // Mode 4: Post-smother silky thermal conduction heat soak on top blanket surface (zero Nyquist grid moire)
  float progress = clamp(uCoolProgress, 0.0, 1.0);
  if (progress >= 0.998) discard;

  float r = length(vLocalPos.xz) / 0.136;
  if (r >= 1.0) discard;
  float radialGlow = exp(-r * r * 2.55) * (1.0 - smoothstep(0.62, 1.0, r));
  float rimLeak = exp(-pow((r - 0.80) / 0.13, 2.0)) * 0.38 * (1.0 - progress * 0.55);

  // Smooth organic FBM conduction variance (replaces screen-aliasing high-freq sine weave)
  float organicVar = 0.76 + 0.24 * mix(s1.r, s2.g, 0.38);

  float spatial = clamp((radialGlow + rimLeak) * organicVar, 0.0, 1.0);
  float soakIn = smoothstep(0.0, 0.045, progress);
  float rem = max(0.0, 1.0 - progress);
  float coolDecay = rem * sqrt(rem);
  float pulse = 0.92 + 0.08 * sin(t * 3.6 + s1.r * 3.14);
  float heat = spatial * soakIn * coolDecay * pulse * intensity;
  if (heat <= 0.004) discard;

  vec3 colDeepEmber = vec3(0.54, 0.088, 0.012);
  vec3 colWarmAmber = vec3(0.98, 0.335, 0.044);
  vec3 colSoftCore  = vec3(1.18, 0.510, 0.088);
  float temp = clamp(heat * (1.12 - progress * 0.56) + radialGlow * 0.20 * (1.0 - progress), 0.0, 1.0);

  vec3 col = mix(colDeepEmber, colWarmAmber, smoothstep(0.08, 0.52, temp));
  col = mix(col, colSoftCore, smoothstep(0.52, 0.94, temp));

  float alpha = clamp(heat * 0.22, 0.0, 0.22);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

// ---------------------------------------------------------------------------
// GLSL Program 6/6: Consolidated Skillet Interior Surface Program
// Shared by ALL 3 skillet bowl discs (sizzling dark-amber oil caustics,
// burning flame-root oil pool, and 95 C simmering boiling water surface)
// -> cuts 3 distinct ANGLE D3D11 programs down to 1 single linked program.
// ---------------------------------------------------------------------------
const SKILLET_SURFACE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKILLET_SURFACE_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uBlanketSeal;
uniform float uSurfaceMode; // 0: heated oil caustics, 1: burning flame-root pool, 2: simmering boiling water

varying vec2 vUv;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.3);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  if (uSurfaceMode < 1.5 && intensity <= 0.003) discard;
  if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5 && seal >= 0.96) discard;

  float t = uTime * ${FLAME_SWIRL_SPEED.toFixed(2)} * mix(1.0, 0.18, uReducedMotion);

  // Sample 3 texture2D taps strictly in uniform control flow before varying radial discard (zero ANGLE X3595 warnings)
  vec4 nA = texture2D(uNoiseTex, vUv * 2.4 + vec2(t * 0.17, -t * 0.22));
  vec4 nB = texture2D(uNoiseTex, vUv * 4.5 + vec2(-t * 0.24, t * 0.19));
  vec4 nC = texture2D(uNoiseTex, vUv * 12.2 + vec2(t * 0.32, -t * 0.34));

  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  if (uSurfaceMode < 0.5) {
    // Mode 0: Heated dark-amber oil shimmer & sizzling micro-bubble speculars
    float causticBase = clamp(1.0 - abs(nA.r - nB.b) * 2.55, 0.0, 1.0);
    float causticWeb = causticBase * causticBase;
    float oilSheen = smoothstep(0.52, 0.88, nA.g * 0.50 + nB.r * 0.50);

    float popPhase1 = 0.5 + 0.5 * sin(t * 12.0 + nC.r * 21.0 + nB.g * 8.0);
    float popPhase2 = 0.5 + 0.5 * cos(t * 16.5 + nC.b * 24.0 - nA.g * 10.0);
    float bubbleRing = smoothstep(0.58, 0.80, nC.a) * (1.0 - smoothstep(0.80, 0.96, nC.a)) * (0.42 + 0.58 * popPhase1);
    float popSpecRaw = smoothstep(0.75, 0.96, nC.a * 0.62 + nC.b * 0.38);
    float microPopSpec = popSpecRaw * popSpecRaw * smoothstep(0.48, 0.98, popPhase2);

    float searRing = smoothstep(0.56, 0.94, r) * smoothstep(0.32, 0.78, nA.g * 0.62 + nB.r * 0.38);
    float rimMeniscus = smoothstep(0.68, 0.96, r) * (1.0 - smoothstep(0.95, 1.0, r));
    float centerCore = 1.0 - smoothstep(0.0, 0.76, r);
    float flicker = 0.90 + 0.10 * sin(t * 15.8 + nA.r * 4.6 + nC.r * 2.6);

    vec3 searChar     = vec3(0.13, 0.036, 0.005);
    vec3 darkAmber    = vec3(0.34, 0.112, 0.016);
    vec3 flameReflect = vec3(1.28, 0.520, 0.115);
    vec3 goldShimmer  = vec3(1.88, 1.320, 0.460);
    vec3 popSpec      = vec3(2.30, 2.120, 1.620);

    vec3 col = mix(darkAmber, flameReflect, clamp(centerCore * 0.66 + causticWeb * 0.78, 0.0, 1.0));
    col = mix(col, searChar, searRing * 0.38);
    col = mix(col, goldShimmer, clamp(causticWeb * 0.62 + oilSheen * 0.44 + bubbleRing * 0.68, 0.0, 1.0) * (0.38 + 0.68 * intensity));
    col += popSpec * microPopSpec * (0.28 + 1.05 * intensity);
    col += vec3(0.94, 0.40, 0.09) * rimMeniscus * (0.42 + 0.88 * intensity);

    float edgeSoft = 1.0 - smoothstep(0.91, 1.0, r);
    float heatVis = smoothstep(0.0, 0.25, intensity);
    float alpha = clamp((0.38 + causticWeb * 0.48 + oilSheen * 0.24 + bubbleRing * 0.30 + microPopSpec * 0.38 + rimMeniscus * 0.26) * heatVis * (0.44 + 0.62 * intensity) * flicker * edgeSoft, 0.0, 0.95);
    if (alpha <= 0.003) discard;

    gl_FragColor = vec4(col, alpha);
    return;
  }

  if (uSurfaceMode < 1.5) {
    // Mode 1: Burning oil surface flame-root pool (premultiplied One, OneMinusSrcAlpha)
    float starve = smoothstep(0.05, 0.88, seal);
    float n = (nA.r + nB.b) - 1.0;
    float ringMask = 1.0 - smoothstep(0.30, 0.98, r + n * 0.18);
    float hotCore = (1.0 - smoothstep(0.0, 0.46, r - n * 0.14)) * mix(1.0, 0.20, starve);

    vec3 col = mix(vec3(0.460, 0.052, 0.008) * 1.08, vec3(1.000, 0.416, 0.102) * 1.70, smoothstep(0.06, 0.38, hotCore + n * 0.18));
    col = mix(col, vec3(1.000, 0.735, 0.215) * 2.04, smoothstep(0.38, 0.72, hotCore + n * 0.16));
    col = mix(col, vec3(1.000, 0.945, 0.760) * 2.45, smoothstep(0.72, 0.95, hotCore));

    float amberBelt = smoothstep(0.22, 0.56, r + n * 0.09) * (1.0 - smoothstep(0.58, 0.86, r));
    col = mix(col, vec3(1.000, 0.416, 0.102) * 1.72, amberBelt * 0.56 * (1.0 - starve * 0.72));
    col = mix(col, vec3(0.420, 0.044, 0.007), smoothstep(0.48, 0.92, starve) * 0.78);

    float blueMeniscus = smoothstep(0.48, 0.78, r + n * 0.09) * (1.0 - smoothstep(0.84, 0.99, r));
    float blueOxygen = 1.0 - smoothstep(0.04, 0.36, seal);
    vec3 poolBlueWhite = mix(vec3(0.46, 0.78, 1.00), vec3(0.14, 0.50, 1.00), smoothstep(0.50, 0.76, r)) * 1.76;
    vec3 poolBlueViolet = mix(poolBlueWhite, vec3(0.32, 0.26, 0.98) * 1.50, smoothstep(0.74, 0.94, r));
    col = mix(col, poolBlueViolet, blueMeniscus * 0.70 * blueOxygen);

    float smotherDim = 1.0 - smoothstep(0.34, 0.955, seal);
    float alpha = clamp(ringMask * 0.64 * smoothstep(0.0, 0.22, intensity) * smotherDim, 0.0, 0.72);
    if (alpha <= 0.003) discard;
    float poolGain = mix(1.36, 0.86, starve * 0.82);
    gl_FragColor = vec4(col * alpha * poolGain, alpha * mix(0.84, 0.36, hotCore));
    return;
  }

  // Mode 2: Clear simmering boiling water surface (steam_plume 95 C false-alarm scenario)
  // Organic concentric capillary ripples + convective simmer boil cells (zero grid artifacts, zero warm tint)
  float capillary = sin(r * 26.0 - t * 5.2 + nA.r * 2.4 + nB.g * 1.1) * 0.5 + 0.5;
  float swell = sin(r * 13.5 - t * 3.1 - nB.r * 2.0) * 0.5 + 0.5;
  float ripple = mix(capillary, swell, 0.42);

  float boilPulse1 = 0.5 + 0.5 * sin(t * 7.4 + nB.r * 16.0 + nA.g * 7.0);
  float boilPulse2 = 0.5 + 0.5 * cos(t * 9.8 - nC.g * 19.0 + nA.r * 9.0);
  float simmerRing = smoothstep(0.54, 0.78, nC.a) * (1.0 - smoothstep(0.78, 0.96, nC.a)) * (0.45 + 0.55 * boilPulse1);
  float microBubble = smoothstep(0.74, 0.95, nC.b * 0.55 + nB.a * 0.45) * smoothstep(0.38, 0.96, boilPulse2);
  float centerConvect = (1.0 - smoothstep(0.10, 0.86, r)) * smoothstep(0.45, 0.88, nA.r * 0.6 + nB.b * 0.4);
  float rimMeniscus = smoothstep(0.76, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));

  vec3 deepWater  = vec3(0.32, 0.46, 0.58);
  vec3 sheenWater = vec3(0.68, 0.80, 0.90);
  vec3 foamWhite  = vec3(0.90, 0.95, 0.99);

  vec3 col = mix(deepWater, sheenWater, clamp(0.32 + 0.44 * ripple * (1.0 - r * 0.28) + centerConvect * 0.24, 0.0, 1.0));
  col = mix(col, foamWhite, clamp(simmerRing * 0.52 + microBubble * 0.48 + rimMeniscus * 0.36, 0.0, 0.86));

  float edgeSoft = 1.0 - smoothstep(0.92, 1.0, r);
  gl_FragColor = vec4(col, 0.92 * edgeSoft);
}
`;

/** Deterministic PRNG so spark and steam layouts are consistent every load */
function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cachedTileableNoiseData: Uint8Array | null = null;

function buildNoiseOctaveGrid(period: number, seed: number): Float32Array {
  const grid = new Float32Array(period * period);
  for (let y = 0; y < period; y++) {
    for (let x = 0; x < period; x++) {
      let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      grid[y * period + x] = ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    }
  }
  return grid;
}

function accumulatePeriodicOctave(
  out: Float32Array,
  size: number,
  period: number,
  seed: number,
  weight: number,
  ridged: boolean,
): void {
  const grid = buildNoiseOctaveGrid(period, seed);
  const ixArr = new Int32Array(size);
  const ix1Arr = new Int32Array(size);
  const sxArr = new Float32Array(size);
  const scale = period / size;
  for (let i = 0; i < size; i++) {
    const p = i * scale;
    const idx0 = Math.floor(p);
    const f = p - idx0;
    ixArr[i] = idx0 % period;
    ix1Arr[i] = (idx0 + 1) % period;
    sxArr[i] = f * f * f * (f * (f * 6 - 15) + 10);
  }
  for (let y = 0; y < size; y++) {
    const y0 = ixArr[y] * period;
    const y1 = ix1Arr[y] * period;
    const sy = sxArr[y];
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const x0 = ixArr[x];
      const x1 = ix1Arr[x];
      const sx = sxArr[x];
      const n00 = grid[y0 + x0];
      const n10 = grid[y0 + x1];
      const n01 = grid[y1 + x0];
      const n11 = grid[y1 + x1];
      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      let val = nx0 + (nx1 - nx0) * sy;
      if (ridged) {
        val = 1 - Math.abs(val * 2 - 1);
      }
      out[rowOff + x] += val * weight;
    }
  }
}

function wrapTileableNoiseTexture(data: Uint8Array, size: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural tileable 128x128 RGBA smooth-noise DataTexture for fast flame,
 * caustic, steam & smoke GPU shaders (cached across rig rebuilds; >5 texels/period
 * under LinearFilter so visually indistinguishable from 256x256 at 4x faster startup).
 * R: macro FBM, G: warp FBM, B: fine curl FBM, A: ridged tongue breakup mask.
 */
function createTileableNoiseTexture(): THREE.DataTexture {
  const size = 128;
  let data = cachedTileableNoiseData;

  if (!data) {
    data = new Uint8Array(size * size * 4);
    const pixCount = size * size;
    const chR = new Float32Array(pixCount);
    const chG = new Float32Array(pixCount);
    const chB = new Float32Array(pixCount);
    const chA = new Float32Array(pixCount);

    accumulatePeriodicOctave(chR, size, 4, 11, 0.56, false);
    accumulatePeriodicOctave(chR, size, 8, 30, 0.29, false);
    accumulatePeriodicOctave(chR, size, 16, 54, 0.15, false);

    accumulatePeriodicOctave(chG, size, 3, 97, 0.56, false);
    accumulatePeriodicOctave(chG, size, 6, 116, 0.29, false);
    accumulatePeriodicOctave(chG, size, 12, 140, 0.15, false);

    accumulatePeriodicOctave(chB, size, 8, 211, 0.56, false);
    accumulatePeriodicOctave(chB, size, 16, 230, 0.29, false);
    accumulatePeriodicOctave(chB, size, 32, 254, 0.15, false);

    accumulatePeriodicOctave(chA, size, 6, 331, 0.54, true);
    accumulatePeriodicOctave(chA, size, 12, 419, 0.30, true);
    accumulatePeriodicOctave(chA, size, 24, 547, 0.16, true);

    for (let i = 0; i < pixCount; i++) {
      const idx = i * 4;
      data[idx] = Math.min(255, Math.max(0, Math.round(chR[i] * 255)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(chG[i] * 255)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(chB[i] * 255)));
      data[idx + 3] = Math.min(255, Math.max(0, Math.round(chA[i] * 255)));
    }
    cachedTileableNoiseData = data;
  }

  return wrapTileableNoiseTexture(data, size);
}

/** Time-sliced async version of createTileableNoiseTexture yielding between FBM channels on cold cache */
async function createTileableNoiseTextureAsync(
  yieldNow: () => Promise<void>,
): Promise<THREE.DataTexture> {
  const size = 128;
  let data = cachedTileableNoiseData;

  if (!data) {
    data = new Uint8Array(size * size * 4);
    const pixCount = size * size;
    const chR = new Float32Array(pixCount);
    const chG = new Float32Array(pixCount);
    const chB = new Float32Array(pixCount);
    const chA = new Float32Array(pixCount);

    accumulatePeriodicOctave(chR, size, 4, 11, 0.56, false);
    accumulatePeriodicOctave(chR, size, 8, 30, 0.29, false);
    accumulatePeriodicOctave(chR, size, 16, 54, 0.15, false);
    await yieldNow();

    accumulatePeriodicOctave(chG, size, 3, 97, 0.56, false);
    accumulatePeriodicOctave(chG, size, 6, 116, 0.29, false);
    accumulatePeriodicOctave(chG, size, 12, 140, 0.15, false);
    await yieldNow();

    accumulatePeriodicOctave(chB, size, 8, 211, 0.56, false);
    accumulatePeriodicOctave(chB, size, 16, 230, 0.29, false);
    accumulatePeriodicOctave(chB, size, 32, 254, 0.15, false);
    await yieldNow();

    accumulatePeriodicOctave(chA, size, 6, 331, 0.54, true);
    accumulatePeriodicOctave(chA, size, 12, 419, 0.30, true);
    accumulatePeriodicOctave(chA, size, 24, 547, 0.16, true);
    await yieldNow();

    for (let i = 0; i < pixCount; i++) {
      const idx = i * 4;
      data[idx] = Math.min(255, Math.max(0, Math.round(chR[i] * 255)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(chG[i] * 255)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(chB[i] * 255)));
      data[idx + 3] = Math.min(255, Math.max(0, Math.round(chA[i] * 255)));
    }
    cachedTileableNoiseData = data;
  }

  return wrapTileableNoiseTexture(data, size);
}

/**
 * Builds 7 gently curved & helically twisted radial flame ribbons merged into ONE BufferGeometry
 * with per-vertex `aSeed`. First 4 planes cover 180° evenly in 45° steps so mobile can drop to
 * 4 planes via setDrawRange() with zero blind angles and zero geometry reallocation.
 */
function createVolumetricFlameGeometry(planeCount: number): THREE.BufferGeometry {
  const count = Math.max(FLAME_PLANES_MOBILE, Math.min(FLAME_PLANES_DESKTOP, planeCount));
  const segX = FLAME_SEG_X;
  const segY = FLAME_SEG_Y;
  const baseWidth = 0.168;
  const baseHeight = FLAME_HEIGHT;

  const vertsPerPlane = (segX + 1) * (segY + 1);
  const indicesPerPlane = FLAME_INDICES_PER_PLANE;

  const positions = new Float32Array(count * vertsPerPlane * 3);
  const normals = new Float32Array(count * vertsPerPlane * 3);
  const uvs = new Float32Array(count * vertsPerPlane * 2);
  const seeds = new Float32Array(count * vertsPerPlane);
  const indices = new Uint32Array(count * indicesPerPlane);

  // Interleaved yaw ordering: indices 0..3 span [0, pi) evenly every ~45° (mobile 4-plane drawRange);
  // indices 4..6 fill the midpoints for desktop 7-plane volumetric density.
  const yawAngles = [0.06, 0.85, 1.63, 2.42, 0.45, 1.24, 2.03];
  const seedValues = [1.4, 14.3, 29.2, 44.5, 7.9, 21.7, 36.8];
  const widthScales = [1.04, 0.98, 0.96, 0.93, 0.92, 0.88, 0.85];
  const heightScales = [1.06, 1.01, 0.97, 0.94, 0.90, 0.86, 0.83];
  const radialOffsets: readonly [number, number][] = [
    [0.002, -0.002],
    [-0.008, 0.006],
    [0.007, 0.008],
    [-0.006, -0.008],
    [0.009, -0.006],
    [0.008, 0.004],
    [-0.005, 0.009],
  ];
  const billowAmps = [0.016, 0.015, 0.017, 0.015, -0.018, -0.016, -0.014];
  const tongueCurls = [0.014, 0.015, 0.016, 0.012, -0.017, -0.013, -0.014];
  const twistRates = [0.42, 0.36, 0.50, 0.45, -0.48, -0.44, -0.38];
  const arcCurvatures = [0.014, 0.015, 0.011, 0.013, -0.012, -0.013, -0.015];

  for (let p = 0; p < count; p++) {
    const baseYaw = yawAngles[p];
    const vOffset = p * vertsPerPlane;
    const iOffset = p * indicesPerPlane;
    const width = baseWidth * widthScales[p];
    const height = baseHeight * heightScales[p];
    const [offX, offZ] = radialOffsets[p];
    const billowAmp = billowAmps[p];
    const tongueCurl = tongueCurls[p];
    const twistRate = twistRates[p];
    const arcCurv = arcCurvatures[p];

    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY;
      const taper = 1.0 - 0.24 * v * v;
      const tipBend = Math.pow(v, 1.75) * tongueCurl;
      // Gentle helical twist as each ribbon rises kills flat planar intersections from every viewing angle
      const yaw = baseYaw + v * twistRate;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const uCentered = u - 0.5;
        const idx = vOffset + iy * (segX + 1) + ix;

        const localX = uCentered * width * taper + tipBend * (p % 2 === 0 ? 0.65 : -0.55);
        const localY = v * height;
        // Parabolic ribbon arc curvature + S-billow depth kills flat cross-plane seams
        const arcZ = (0.25 - uCentered * uCentered) * 4.0 * arcCurv * (0.45 + 0.55 * Math.sin(v * Math.PI));
        const localZ =
          arcZ +
          Math.sin(v * Math.PI * 1.15 + p * 0.64) *
            Math.cos(uCentered * Math.PI) *
            billowAmp +
          tipBend;

        const rx = localX * cosY + localZ * sinY + offX;
        const rz = -localX * sinY + localZ * cosY + offZ;

        positions[idx * 3] = rx;
        positions[idx * 3 + 1] = localY;
        positions[idx * 3 + 2] = rz;

        // Curved normal incorporating ribbon arc slope & helical yaw for seamless Fresnel attenuation
        const dZdX = -uCentered * (arcCurv * 6.5) / Math.max(width, 0.04);
        const nLen = Math.hypot(dZdX, 1.0) || 1.0;
        const nLocalX = -dZdX / nLen;
        const nLocalZ = 1.0 / nLen;
        normals[idx * 3] = nLocalX * cosY + nLocalZ * sinY;
        normals[idx * 3 + 1] = 0;
        normals[idx * 3 + 2] = -nLocalX * sinY + nLocalZ * cosY;

        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
        seeds[idx] = seedValues[p];
      }
    }

    let write = iOffset;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = vOffset + iy * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        indices[write++] = a;
        indices[write++] = b;
        indices[write++] = d;
        indices[write++] = a;
        indices[write++] = d;
        indices[write++] = c;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

/** Smooth 64-segment lathe shell for All-Clad stainless skillet (Ø 0.223 m, 0.068 m wall height, thin 2.2 mm lip) */
function createSkilletOuterGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.086, 0.0),
    new THREE.Vector2(0.091, 0.0022),
    new THREE.Vector2(0.0955, 0.0080),
    new THREE.Vector2(0.1000, 0.0185),
    new THREE.Vector2(0.1040, 0.0335),
    new THREE.Vector2(0.1076, 0.0495),
    new THREE.Vector2(0.1098, 0.0618),
    // Crisp 2.2 mm rolled stainless chef pouring lip (rim height 0.0680 m -> world 0.0730 m)
    new THREE.Vector2(0.1116, 0.0656),
    new THREE.Vector2(0.1122, 0.0672),
    new THREE.Vector2(0.1112, 0.0680),
    new THREE.Vector2(0.1098, 0.0674),
    new THREE.Vector2(0.1086, 0.0654),
    new THREE.Vector2(0.1074, 0.0595),
  ];
  return new THREE.LatheGeometry(pts, 64);
}

/** Smooth 64-segment lathe interior bowl matching the 0.068 m rolled stainless rim */
function createSkilletInteriorGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.1074, 0.0595),
    new THREE.Vector2(0.1038, 0.0450),
    new THREE.Vector2(0.0982, 0.0285),
    new THREE.Vector2(0.0920, 0.0170),
    new THREE.Vector2(0.0860, 0.0135),
    new THREE.Vector2(0.001, 0.0135),
  ];
  return new THREE.LatheGeometry(pts, 64);
}

/**
 * Sculpted concave U-trough All-Clad stainless handle shaft (lofted along +X from 0 to 0.126 m)
 * with raised ergonomic side rails, recessed thumb trough, and smooth domed underside.
 */
function createConcaveAllCladHandleGeometry(): THREE.BufferGeometry {
  const lenSegs = 18;
  const profilePts = 14;
  const handleLen = 0.126;

  // Cross-section in normalized (zNorm in [-1, 1], yNorm) forming a concave U-channel on top & convex bottom
  const sectionZ = [
    -1.0, -0.92, -0.72, -0.40, 0.0, 0.40, 0.72, 0.92, 1.0,
    0.88, 0.55, 0.0, -0.55, -0.88,
  ];
  const sectionY = [
    0.15, 0.62, 0.52, -0.10, -0.26, -0.10, 0.52, 0.62, 0.15,
    -0.55, -0.88, -1.0, -0.88, -0.55,
  ];

  const ringCount = lenSegs + 1;
  const ringVerts = profilePts + 1;
  const positions = new Float32Array(ringCount * ringVerts * 3);
  const uvs = new Float32Array(ringCount * ringVerts * 2);
  const indices: number[] = [];

  for (let i = 0; i <= lenSegs; i++) {
    const t = i / lenSegs;
    const x = t * handleLen;
    // Slight ergonomic width waist near bolster & gentle flare toward hanging eyelet
    const halfW = 0.0094 + 0.0018 * Math.sin(t * Math.PI * 0.92) + (1 - t) * (1 - t) * 0.0022;
    const halfH = 0.0038 + (1 - t) * 0.0011;
    // Gentle ergonomic upward sweep while staying strictly inside clothSim handle capsule
    const sweepY = Math.sin(t * Math.PI * 0.55) * 0.0022;

    for (let j = 0; j <= profilePts; j++) {
      const pIdx = j % profilePts;
      const idx = i * ringVerts + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = sectionY[pIdx] * halfH + sweepY;
      positions[idx * 3 + 2] = sectionZ[pIdx] * halfW;
      uvs[idx * 2] = t * 2.0;
      uvs[idx * 2 + 1] = j / profilePts;
    }
  }

  for (let i = 0; i < lenSegs; i++) {
    for (let j = 0; j < profilePts; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sleek flush Y-forked All-Clad handle tang hugging ONLY the outer stainless pan wall (r >= 0.1022 m)
 * with twin swept exterior prongs converging cleanly from the two rivet pads into the concave shaft.
 */
function createYForkedTangGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Sleek curved exterior saddle hugging outer skillet wall (r = 0.1076..0.1100 m, strictly outside inner wall)
  const arcSegs = 14;
  const hSegs = 4;
  const thetaHalf = 0.145;
  const yMin = 0.0475;
  const yMax = 0.0565;
  const outerWallR = (y: number) => 0.1076 + ((y - 0.0495) / 0.0123) * 0.0022;

  const saddlePositions: number[] = [];
  const saddleIndices: number[] = [];
  const rowCols = arcSegs + 1;
  const ringVerts = (hSegs + 1) * rowCols;

  for (let layer = 0; layer < 2; layer++) {
    for (let iy = 0; iy <= hSegs; iy++) {
      const ty = iy / hSegs;
      const y = yMin + ty * (yMax - yMin);
      const baseR = outerWallR(y) + 0.0004;
      for (let ia = 0; ia <= arcSegs; ia++) {
        const ta = ia / arcSegs;
        const theta = -thetaHalf + ta * thetaHalf * 2;
        const edgeFade = Math.sin(ta * Math.PI) * Math.sin(ty * Math.PI);
        const thick = layer === 0 ? 0 : 0.0011 + 0.0017 * Math.pow(Math.max(0, edgeFade), 0.55);
        const r = baseR + thick;
        saddlePositions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      }
    }
  }
  for (let iy = 0; iy < hSegs; iy++) {
    for (let ia = 0; ia < arcSegs; ia++) {
      const oA = ringVerts + iy * rowCols + ia;
      const oB = oA + 1;
      const oC = oA + rowCols;
      const oD = oC + 1;
      saddleIndices.push(oA, oC, oB, oB, oC, oD);

      const iA = iy * rowCols + ia;
      const iB = iA + 1;
      const iC = iA + rowCols;
      const iD = iC + 1;
      saddleIndices.push(iA, iB, iC, iB, iD, iC);
    }
  }
  const saddleGeo = new THREE.BufferGeometry();
  saddleGeo.setAttribute("position", new THREE.Float32BufferAttribute(saddlePositions, 3));
  saddleGeo.setIndex(saddleIndices);
  saddleGeo.computeVertexNormals();
  parts.push(saddleGeo);

  // 2. Twin swept Y-forked exterior tang prongs converging smoothly from outer rivet pads to shaft root
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.1086, 0.0518, side * 0.0118),
      new THREE.Vector3(0.1126, 0.0532, side * 0.0094),
      new THREE.Vector3(0.1174, 0.0548, side * 0.0048),
      new THREE.Vector3(0.1220, 0.0564, side * 0.0022),
    ]);
    const prong = new THREE.TubeGeometry(curve, 12, 0.0034, 10, false);
    const pAttr = prong.attributes.position as THREE.BufferAttribute;
    // Gently flatten tang prong vertically into a sleek forged stainless Y-fork profile
    for (let i = 0; i < pAttr.count; i++) {
      const py = pAttr.getY(i);
      const px = pAttr.getX(i);
      const midY = 0.0518 + Math.min(1, Math.max(0, (px - 0.1086) / 0.0134)) * 0.0036;
      pAttr.setY(i, midY + (py - midY) * 0.72);
    }
    pAttr.needsUpdate = true;
    prong.computeVertexNormals();
    parts.push(prong);
  }

  // Strip non-matching attributes (uv) so mergeGeometries succeeds cleanly
  const normalized = parts.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx.attributes.uv) nonIdx.deleteAttribute("uv");
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    if (nonIdx !== g) g.dispose();
    return nonIdx;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged ?? new THREE.BufferGeometry();
}

/** Realistic 48-segment lathe glazed ceramic dinner/side plate (decoy false-alarm prop) */
function createCeramicPlateGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0016),
    new THREE.Vector2(0.037, 0.0016),
    new THREE.Vector2(0.039, 0.0), // Unglazed foot ring resting cleanly on y = 0
    new THREE.Vector2(0.042, 0.0),
    new THREE.Vector2(0.044, 0.0022),
    new THREE.Vector2(0.056, 0.0058),
    new THREE.Vector2(0.0665, 0.0112),
    new THREE.Vector2(0.0685, 0.0132), // Rolled glazed lip
    new THREE.Vector2(0.0672, 0.0146),
    new THREE.Vector2(0.0642, 0.0140),
    new THREE.Vector2(0.053, 0.0082),
    new THREE.Vector2(0.042, 0.0046),
    new THREE.Vector2(0.035, 0.0038),
    new THREE.Vector2(0.001, 0.0036),
  ];
  return new THREE.LatheGeometry(pts, 48);
}

let cachedRadialBrushedCanvas: HTMLCanvasElement | null = null;
let cachedLowerBowlBounceData: Uint8Array | null = null;
let cachedSkilletRimBounceData: Uint8Array | null = null;
let cachedBrushedNormalData: Uint8Array | null = null;
let cachedSkilletAoData: Uint8Array | null = null;
let cachedPlateAoData: Uint8Array | null = null;
let cachedCrosshairCanvas: HTMLCanvasElement | null = null;
let cachedTouchAtlasCanvas: HTMLCanvasElement | null = null;
let cachedFireBloomCanvas: HTMLCanvasElement | null = null;
let cachedDecoyPlateGlazeCanvas: HTMLCanvasElement | null = null;
let cachedPullTabCanvas: HTMLCanvasElement | null = null;
let cachedPullTabNormalData: Uint8Array | null = null;

/** Cached 64x64 radial skillet contact-AO DataTexture (uses built-in MeshBasicMaterial -> 0 custom GLSL links) */
function createSkilletAoTexture(): THREE.DataTexture {
  const size = 64;
  let data = cachedSkilletAoData;
  if (!data) {
    data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const py = ((y + 0.5) / size - 0.5) * 2.0;
      for (let x = 0; x < size; x++) {
        const px = ((x + 0.5) / size - 0.5) * 2.0;
        const r = Math.hypot(px, py);
        let alpha = 0;
        if (r <= 1.0) {
          const underFoot = (1 - THREE.MathUtils.smoothstep(r, 0.68, 0.86)) * 0.62;
          const dRim = (r - 0.76) / 0.082;
          const dPen = Math.max(0, r - 0.74) / 0.18;
          const rimContact = Math.exp(-dRim * dRim) * 0.78;
          const softPenumbra = Math.exp(-dPen * dPen) * 0.34;
          const edgeFade = 1 - THREE.MathUtils.smoothstep(r, 0.84, 1.0);
          alpha = THREE.MathUtils.clamp((underFoot + rimContact + softPenumbra) * edgeFade, 0, 0.86);
        }
        const idx = (y * size + x) * 4;
        data[idx] = 1;
        data[idx + 1] = 2;
        data[idx + 2] = 3;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    cachedSkilletAoData = data;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Cached 64x64 radial decoy-plate Gaussian contact-AO DataTexture (uses built-in MeshBasicMaterial -> 0 custom GLSL links) */
function createPlateAoTexture(): THREE.DataTexture {
  const size = 64;
  let data = cachedPlateAoData;
  if (!data) {
    data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const py = ((y + 0.5) / size - 0.5) * 2.0;
      for (let x = 0; x < size; x++) {
        const px = ((x + 0.5) / size - 0.5) * 2.0;
        const r = Math.hypot(px, py);
        let alpha = 0;
        if (r <= 1.0) {
          const footContact = Math.exp(-r * r * 6.8) * 0.72;
          const softPenumbra = Math.exp(-r * r * 2.6) * 0.42;
          const edgeFade = 1 - THREE.MathUtils.smoothstep(r, 0.62, 1.0);
          alpha = THREE.MathUtils.clamp((footContact + softPenumbra) * edgeFade * 0.34, 0, 1);
        }
        const idx = (y * size + x) * 4;
        data[idx] = 10;
        data[idx + 1] = 25;
        data[idx + 2] = 47;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    cachedPlateAoData = data;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Slender 48-segment curved perimeter ember collar hugging the exposed upper stainless skillet
 * wall immediately beneath the scalloped 14x14" fiberglass blanket hem for subtle post-smother
 * pan-oil ember glow & under-hem bounce.
 */
function createPanPerimeterEmberGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.1045, 0.015),
    new THREE.Vector2(0.1088, 0.025),
    new THREE.Vector2(0.1140, 0.034),
    new THREE.Vector2(0.1205, 0.041),
    new THREE.Vector2(0.1275, 0.046),
  ];
  return new THREE.LatheGeometry(pts, 48);
}

/** Three gently curved radial shells (60° spacing, 1 draw call) above the flame plume for crisp GPU heat shimmer */
function createHeatShimmerGeometry(): THREE.BufferGeometry {
  const segX = 6;
  const segY = 10;
  const width = 0.172;
  const height = 0.21;
  const planes = 3;
  const vertsPerPlane = (segX + 1) * (segY + 1);
  const indicesPerPlane = segX * segY * 6;
  const positions = new Float32Array(planes * vertsPerPlane * 3);
  const normals = new Float32Array(planes * vertsPerPlane * 3);
  const uvs = new Float32Array(planes * vertsPerPlane * 2);
  const indices = new Uint16Array(planes * indicesPerPlane);

  const yaws = [0.24, 0.24 + Math.PI / 3, 0.24 + (2 * Math.PI) / 3];
  for (let p = 0; p < planes; p++) {
    const cosY = Math.cos(yaws[p]);
    const sinY = Math.sin(yaws[p]);
    const vBase = p * vertsPerPlane;
    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY;
      const expand = 1.0 + 0.22 * v;
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const uc = u - 0.5;
        const lx = uc * width * expand;
        const ly = v * height;
        const lz = (0.25 - uc * uc) * 0.034;
        const idx = vBase + iy * (segX + 1) + ix;
        positions[idx * 3] = lx * cosY + lz * sinY;
        positions[idx * 3 + 1] = ly;
        positions[idx * 3 + 2] = -lx * sinY + lz * cosY;
        normals[idx * 3] = sinY;
        normals[idx * 3 + 1] = 0;
        normals[idx * 3 + 2] = cosY;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
    let write = p * indicesPerPlane;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = vBase + iy * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        indices[write++] = a;
        indices[write++] = b;
        indices[write++] = d;
        indices[write++] = a;
        indices[write++] = d;
        indices[write++] = c;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

/**
 * Lightweight 24x6 flared open cylindrical perimeter veil hugging the draped 14x14"
 * fiberglass blanket hem seam (r = 0.126 -> 0.156 m, h = 0.155 m) for delicate cool
 * neutral-silver post-smother heat-shimmer (reuses HEAT_SHIMMER Program 3/6; 0 extra shaders).
 */
function createPostSmotherShimmerGeometry(): THREE.BufferGeometry {
  const segX = 24;
  const segY = 6;
  const baseR = 0.126;
  const topR = 0.156;
  const height = 0.155;

  const cols = segX + 1;
  const rows = segY + 1;
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices = new Uint16Array(segX * segY * 6);

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const radius = baseR + (topR - baseR) * Math.pow(v, 0.85);
    const y = v * height;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      // Subtle 4-fold azimuthal modulation following the 45°-rotated square fiberglass hem pleats
      const pleatR = radius + Math.cos(theta * 4 + Math.PI * 0.25) * 0.0065 * (1 - v * 0.72);
      const idx = iy * cols + ix;
      positions[idx * 3] = cosT * pleatR;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = sinT * pleatR;
      normals[idx * 3] = cosT;
      normals[idx * 3 + 1] = 0;
      normals[idx * 3 + 2] = sinT;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  let write = 0;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[write++] = a;
      indices[write++] = c;
      indices[write++] = b;
      indices[write++] = b;
      indices[write++] = c;
      indices[write++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

/** Procedural bright spun stainless texture for All-Clad interior bowl (cached lean 128x128 canvas) */
function createRadialBrushedTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  let canvas = cachedRadialBrushedCanvas;
  if (!canvas) {
    const size = 128;
    canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#dce3ec";
    ctx.fillRect(0, 0, size, size);

    const rand = createSeededRandom(733199);
    for (let y = 0; y < size; y++) {
      const shade = 208 + Math.floor(rand() * 24);
      ctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 11})`;
      ctx.fillRect(0, y, size, 1);
    }
    for (let i = 0; i < 160; i++) {
      const y = rand() * size;
      const x = rand() * size;
      const w = 12 + rand() * 52;
      const bright = rand() > 0.45;
      ctx.fillStyle = bright ? "rgba(255, 255, 255, 0.20)" : "rgba(148, 160, 176, 0.16)";
      ctx.fillRect(x, y, w, 1);
    }
    cachedRadialBrushedCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.needsUpdate = true;
  return tex;
}

/** Helper to build a cached 2x64 1D vertical gradient DataTexture (zero Canvas2D overhead) */
function buildVerticalGradientData(
  stops: readonly [number, number, number, number][],
): Uint8Array {
  const w = 2;
  const h = 64;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (v >= stops[k][0] && v <= stops[k + 1][0]) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const span = Math.max(1e-5, s1[0] - s0[0]);
    const f = (v - s0[0]) / span;
    const r = Math.round(s0[1] + (s1[1] - s0[1]) * f);
    const g = Math.round(s0[2] + (s1[2] - s0[2]) * f);
    const b = Math.round(s0[3] + (s1[3] - s0[3]) * f);
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return data;
}

/** Vertical 1D gradient emissiveMap DataTexture (zero Canvas2D; cached) for spun interior bowl + upper rim graze */
function createLowerBowlWarmBounceMap(): THREE.DataTexture {
  const w = 2;
  const h = 64;
  let data = cachedLowerBowlBounceData;
  if (!data) {
    // DataTexture flipY=false: y=0 -> UV v=0 (upper inner shoulder just under lip); y=h-1 -> UV v=1 (oil meniscus bowl)
    data = buildVerticalGradientData([
      [0.0, 96, 42, 8],
      [0.14, 18, 8, 2],
      [0.32, 24, 10, 2],
      [0.54, 112, 50, 10],
      [0.78, 236, 134, 28],
      [1.0, 255, 194, 76],
    ]);
    cachedLowerBowlBounceData = data;
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Vertical 1D gradient emissiveMap DataTexture for brushed-steel skillet outer rolled lip heat reflection.
 * Outer LatheGeometry UV v runs 0 (base) -> ~0.54 (upper outer wall) -> 0.62..0.85 (rolled lip) -> 1.0 (inner lip drop).
 * Keeps the gleaming lower stainless belly pure cool silver while grazing the rolled pouring lip with warm firelight.
 */
function createSkilletRimBounceMap(): THREE.DataTexture {
  const w = 2;
  const h = 64;
  let data = cachedSkilletRimBounceData;
  if (!data) {
    data = buildVerticalGradientData([
      [0.0, 0, 0, 0],
      [0.50, 0, 0, 0],
      [0.60, 44, 18, 3],
      [0.72, 136, 56, 12],
      [0.84, 212, 92, 20],
      [0.94, 248, 126, 30],
      [1.0, 168, 72, 16],
    ]);
    cachedSkilletRimBounceData = data;
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Lightweight cached 128x128 kiln-fired glazed terracotta-orange texture for the ambient 27 C decoy ceramic plate */
function createCeramicPlateGlazeTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  let canvas = cachedDecoyPlateGlazeCanvas;
  if (!canvas) {
    const size = 128;
    canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Subtle vertical lathe glaze bands (foot -> rim -> well) matching authentic stoneware glaze pooling
    const grad = ctx.createLinearGradient(0, size, 0, 0);
    grad.addColorStop(0.0, "#d8cbb8"); // unglazed warm stoneware foot ring
    grad.addColorStop(0.22, "#d8cbb8");
    grad.addColorStop(0.26, "#d94e0a"); // deep fiery-orange glaze break
    grad.addColorStop(0.54, "#ea580c"); // saturated glazed orange rim
    grad.addColorStop(0.64, "#f97316"); // slightly lighter pooled lip sheen
    grad.addColorStop(0.76, "#e8540b"); // inner well slope
    grad.addColorStop(1.0, "#dc4c08"); // rich center glaze pool
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const rand = createSeededRandom(842107);
    for (let i = 0; i < 90; i++) {
      const y = rand() * size * 0.72;
      ctx.fillStyle = rand() > 0.5 ? "rgba(255, 190, 128, 0.08)" : "rgba(124, 32, 4, 0.08)";
      ctx.fillRect(0, y, size, 1.2);
    }
    cachedDecoyPlateGlazeCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Fine circumferential brushed tangent-space normalMap for gleaming All-Clad stainless (cached lean 128x128) */
function createCircumferentialBrushedNormalMap(): THREE.DataTexture {
  const size = 128;
  let data = cachedBrushedNormalData;
  if (!data) {
    data = new Uint8Array(size * size * 4);
    const rand = createSeededRandom(551923);

    const rowH = new Float32Array(size);
    for (let y = 0; y < size; y++) {
      rowH[y] = (rand() - 0.5) * 0.75 + Math.sin(y * 1.15) * 0.25;
    }

    for (let y = 0; y < size; y++) {
      const yPrev = (y - 1 + size) % size;
      const yNext = (y + 1) % size;
      const baseDy = (rowH[yNext] - rowH[yPrev]) * 0.55;

      for (let x = 0; x < size; x++) {
        const microX = Math.sin(x * 0.42 + y * 1.37) * 0.06;
        const nx = microX;
        const ny = baseDy;
        const nz = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny));

        const idx = (y * size + x) * 4;
        data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    cachedBrushedNormalData = data;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Camera-facing cached 512x512 (anisotropy: 8) silver-white induction burner crosshairs on black ceramic glass */
function createInductionCrosshairTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  let canvas = cachedCrosshairCanvas;
  if (!canvas) {
    const size = 512;
    canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const pxPerMeterX = size / COOKTOP_GLASS_W;
    const pxPerMeterY = size / COOKTOP_GLASS_D;
    const rx = GLASS_RADIUS * pxPerMeterX;
    const ry = GLASS_RADIUS * pxPerMeterY;

    // Fine screen-printed silver-white induction zone ring (segmented cleanly at cardinal crosshairs)
    ctx.strokeStyle = "rgba(236, 242, 250, 0.74)";
    ctx.lineWidth = 2.2;
    const gapRad = 0.072;
    for (let q = 0; q < 4; q++) {
      const startA = (q * Math.PI) / 2 + gapRad;
      const endA = ((q + 1) * Math.PI) / 2 - gapRad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, startA, endA);
      ctx.stroke();
    }

    // Subtle dashed inner concentric cookware alignment ring
    ctx.save();
    ctx.strokeStyle = "rgba(220, 230, 244, 0.42)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Crisp cardinal crosshair alignment ticks
    ctx.strokeStyle = "rgba(242, 247, 254, 0.84)";
    ctx.lineWidth = 2.1;
    const outerTickIn = 0.88;
    const outerTickOut = 1.09;
    ctx.beginPath();
    ctx.moveTo(cx - rx * outerTickOut, cy);
    ctx.lineTo(cx - rx * outerTickIn, cy);
    ctx.moveTo(cx + rx * outerTickIn, cy);
    ctx.lineTo(cx + rx * outerTickOut, cy);
    ctx.moveTo(cx, cy - ry * outerTickOut);
    ctx.lineTo(cx, cy - ry * outerTickIn);
    ctx.moveTo(cx, cy + ry * outerTickIn);
    ctx.lineTo(cx, cy + ry * outerTickOut);
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();

    // Minimal hairline corner zone registration marks
    ctx.strokeStyle = "rgba(212, 222, 236, 0.30)";
    ctx.lineWidth = 1.4;
    const mx = 26;
    const my = 26;
    const bl = 14;
    const corners: readonly [number, number, number, number][] = [
      [mx, my, 1, 1],
      [size - mx, my, -1, 1],
      [mx, size - my - 32, 1, -1],
      [size - mx, size - my - 32, -1, -1],
    ];
    for (const [x0, y0, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x0 + sx * bl, y0);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0, y0 + sy * bl);
      ctx.stroke();
    }
    cachedCrosshairCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deduplicated cached 512x256 touch-control atlas combining active ("9") on top row
 * (offset.y = 0.5) and residual-heat ("H") on bottom row (offset.y = 0.0) with zero shadowBlur overhead.
 */
function createTouchControlAtlasTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  let canvas = cachedTouchAtlasCanvas;
  if (!canvas) {
    const w = 512;
    const rowH = 128;
    const h = rowH * 2;
    canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.clearRect(0, 0, w, h);

    const drawTouchRow = (yOffset: number, isResidual: boolean) => {
      // Subtle top hairline divider separating touch strip from cooking zone
      ctx.strokeStyle = "rgba(220, 230, 242, 0.28)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(28, yOffset + 16);
      ctx.lineTo(w - 28, yOffset + 16);
      ctx.stroke();

      const cy = yOffset + 72;
      const iconColor = isResidual ? "rgba(226, 232, 240, 0.72)" : "#ffffff";
      const haloColor = isResidual ? "rgba(226, 232, 240, 0.16)" : "rgba(255, 255, 255, 0.24)";

      const strokeIcon = (drawPath: () => void) => {
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = 8.0;
        drawPath();
        ctx.stroke();
        ctx.strokeStyle = iconColor;
        ctx.lineWidth = 4.6;
        drawPath();
        ctx.stroke();
        ctx.restore();
      };

      // 1) Power icon
      const px = 88;
      strokeIcon(() => {
        ctx.beginPath();
        ctx.arc(px, cy + 2, 17, -Math.PI * 0.28, Math.PI * 1.28);
        ctx.moveTo(px, cy - 18);
        ctx.lineTo(px, cy - 1);
      });

      // Vertical tick divider
      ctx.strokeStyle = "rgba(226, 232, 240, 0.34)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(152, cy - 16);
      ctx.lineTo(152, cy + 18);
      ctx.stroke();

      // 2) Decrement icon (−)
      const mx = 212;
      strokeIcon(() => {
        ctx.beginPath();
        ctx.moveTo(mx - 14, cy + 1);
        ctx.lineTo(mx + 14, cy + 1);
      });

      // 3) Backlit digital heat-level indicator ("9" red active -> amber residual "H")
      const nx = 306;
      const digitChar = isResidual ? "H" : "9";
      const digitColor = isResidual ? "#ff9e1a" : "#ff2614";
      const digitHalo = isResidual ? "rgba(255, 158, 26, 0.30)" : "rgba(255, 38, 20, 0.32)";
      ctx.save();
      ctx.font = '800 64px "Consolas", "SF Mono", "Inter", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 8;
      ctx.strokeStyle = digitHalo;
      ctx.strokeText(digitChar, nx, cy + 2);
      ctx.fillStyle = digitColor;
      ctx.fillText(digitChar, nx, cy + 2);
      ctx.fillStyle = digitHalo;
      ctx.fillRect(nx - 19, cy + 32, 38, 8);
      ctx.fillStyle = digitColor;
      ctx.fillRect(nx - 17, cy + 34, 34, 4);
      ctx.restore();

      // 4) Increment icon (+)
      const plusX = 402;
      strokeIcon(() => {
        ctx.beginPath();
        ctx.moveTo(plusX - 14, cy + 1);
        ctx.lineTo(plusX + 14, cy + 1);
        ctx.moveTo(plusX, cy - 13);
        ctx.lineTo(plusX, cy + 15);
      });
    };

    // Top half (UV v: 0.5..1.0) = active "9"; Bottom half (UV v: 0.0..0.5) = residual "H"
    drawTouchRow(0, false);
    drawTouchRow(rowH, true);
    cachedTouchAtlasCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(1, 0.5);
  tex.offset.set(0, 0.5);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Lightweight cached 128x128 multi-octave radial photographic optical fire bloom sprite texture */
function createFireBloomSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  let canvas = cachedFireBloomCanvas;
  if (!canvas) {
    const size = 128;
    const half = size * 0.5;
    canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);

    // Octave 1: Wide soft photographic warm-amber lens atmospheric scatter
    const outerGrad = ctx.createRadialGradient(half, half, 0, half, half, half);
    outerGrad.addColorStop(0.0, "rgba(255, 210, 110, 0.44)");
    outerGrad.addColorStop(0.24, "rgba(255, 138, 32, 0.28)");
    outerGrad.addColorStop(0.54, "rgba(236, 76, 12, 0.11)");
    outerGrad.addColorStop(0.80, "rgba(186, 40, 4, 0.025)");
    outerGrad.addColorStop(1.0, "rgba(160, 28, 0, 0.0)");
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, size, size);

    // Octave 2: Tighter golden-orange optical bloom halo hugging the flame heart
    ctx.globalCompositeOperation = "lighter";
    const midGrad = ctx.createRadialGradient(half, half * 1.04, 0, half, half * 1.04, half * 0.62);
    midGrad.addColorStop(0.0, "rgba(255, 238, 178, 0.58)");
    midGrad.addColorStop(0.32, "rgba(255, 166, 48, 0.30)");
    midGrad.addColorStop(0.68, "rgba(255, 92, 14, 0.07)");
    midGrad.addColorStop(1.0, "rgba(255, 60, 8, 0.0)");
    ctx.fillStyle = midGrad;
    ctx.fillRect(0, 0, size, size);

    // Octave 3: Crisp incandescent golden-white core flare
    const coreGrad = ctx.createRadialGradient(half, half * 1.08, 0, half, half * 1.08, half * 0.30);
    coreGrad.addColorStop(0.0, "rgba(255, 250, 224, 0.68)");
    coreGrad.addColorStop(0.45, "rgba(255, 206, 92, 0.24)");
    coreGrad.addColorStop(1.0, "rgba(255, 140, 24, 0.0)");
    ctx.fillStyle = coreGrad;
    ctx.fillRect(0, 0, size, size);

    cachedFireBloomCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Deeply ribbed woven crimson grosgrain nylon webbing (#c41b1e), cached lean 128x64 canvas */
function createPullTabTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  let canvas = cachedPullTabCanvas;
  if (!canvas) {
    const w = 128;
    const h = 64;
    canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#c41b1e";
    ctx.fillRect(0, 0, w, h);

    const ribPitch = 3;
    for (let x = 0; x < w; x += ribPitch) {
      ctx.fillStyle = "rgba(86, 8, 12, 0.44)";
      ctx.fillRect(x, 0, 1.2, h);
      ctx.fillStyle = "rgba(248, 86, 82, 0.24)";
      ctx.fillRect(x + 1.2, 0, 1.1, h);
    }

    ctx.fillStyle = "rgba(74, 8, 10, 0.14)";
    for (let y = 4; y < h - 4; y += 3) {
      ctx.fillRect(0, y, w, 0.8);
    }

    ctx.fillStyle = "rgba(88, 10, 12, 0.56)";
    ctx.fillRect(0, 0, w, 4);
    ctx.fillRect(0, h - 4, w, 4);
    ctx.fillStyle = "rgba(255, 198, 198, 0.18)";
    ctx.fillRect(0, 4, w, 1);
    ctx.fillRect(0, h - 5, w, 1);

    const bx = 6;
    const by = 9;
    const bw = 23;
    const bh = h - 18;
    ctx.save();
    ctx.strokeStyle = "rgba(92, 10, 14, 0.65)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2.5, 2]);
    ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh);
    ctx.strokeStyle = "rgba(255, 224, 226, 0.34)";
    ctx.lineWidth = 1.1;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.beginPath();
    ctx.moveTo(bx + 2, by + 2);
    ctx.lineTo(bx + bw - 2, by + bh - 2);
    ctx.moveTo(bx + bw - 2, by + 2);
    ctx.lineTo(bx + 2, by + bh - 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "rgba(86, 10, 12, 0.50)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(w - 7, 6);
    ctx.lineTo(w - 7, h - 6);
    ctx.stroke();
    ctx.restore();

    cachedPullTabCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Matching cached lean 128x32 tangent-space normalMap for ribbed crimson grosgrain webbing pull straps */
function createPullTabNormalMap(): THREE.DataTexture {
  const w = 128;
  const h = 32;
  let data = cachedPullTabNormalData;
  if (!data) {
    data = new Uint8Array(w * h * 4);
    const ribPitch = 3;

    for (let y = 0; y < h; y++) {
      const warpWave = Math.cos((y / 3) * Math.PI * 2) * 0.14;
      for (let x = 0; x < w; x++) {
        const phase = ((x % ribPitch) / ribPitch) * Math.PI * 2;
        const nx = -Math.cos(phase) * 0.72;
        const ny = warpWave;
        const nz = Math.sqrt(Math.max(0.08, 1 - nx * nx - ny * ny));
        const idx = (y * w + x) * 4;
        data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    cachedPullTabNormalData = data;
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Pre-allocated closed box-strip BufferGeometry (0.002 m physical strip thickness) for crimson pull tabs */
function createPullTabStripGeometry(segments: number): THREE.BufferGeometry {
  const cols = segments + 1;
  const vertCount = cols * 8 + 4;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let ix = 0; ix < cols; ix++) {
    const u = ix / segments;
    // Outer face: row 0 (+W, v=1), row 1 (-W, v=0)
    uvs[ix * 2] = u;
    uvs[ix * 2 + 1] = 1;
    uvs[(cols + ix) * 2] = u;
    uvs[(cols + ix) * 2 + 1] = 0;
    // Inner face
    uvs[(2 * cols + ix) * 2] = u;
    uvs[(2 * cols + ix) * 2 + 1] = 1;
    uvs[(3 * cols + ix) * 2] = u;
    uvs[(3 * cols + ix) * 2 + 1] = 0;
    // Right edge (+W)
    uvs[(4 * cols + ix) * 2] = u;
    uvs[(4 * cols + ix) * 2 + 1] = 0.04;
    uvs[(5 * cols + ix) * 2] = u;
    uvs[(5 * cols + ix) * 2 + 1] = 0.0;
    // Left edge (-W)
    uvs[(6 * cols + ix) * 2] = u;
    uvs[(6 * cols + ix) * 2 + 1] = 0.96;
    uvs[(7 * cols + ix) * 2] = u;
    uvs[(7 * cols + ix) * 2 + 1] = 1.0;
  }
  const capBase = cols * 8;
  uvs[capBase * 2] = 1;
  uvs[capBase * 2 + 1] = 1;
  uvs[(capBase + 1) * 2] = 1;
  uvs[(capBase + 1) * 2 + 1] = 0;
  uvs[(capBase + 2) * 2] = 1;
  uvs[(capBase + 2) * 2 + 1] = 0;
  uvs[(capBase + 3) * 2] = 1;
  uvs[(capBase + 3) * 2 + 1] = 1;

  for (let ix = 0; ix < segments; ix++) {
    // Outer face (+fn)
    const oa = ix;
    const ob = cols + ix;
    indices.push(oa, ob, oa + 1, ob, ob + 1, oa + 1);
    // Inner face (-fn)
    const ia = 2 * cols + ix;
    const ib = 3 * cols + ix;
    indices.push(ia, ia + 1, ib, ib, ia + 1, ib + 1);
    // Right edge (+W)
    const ra = 4 * cols + ix;
    const rb = 5 * cols + ix;
    indices.push(ra, ra + 1, rb, rb, ra + 1, rb + 1);
    // Left edge (-W)
    const la = 6 * cols + ix;
    const lb = 7 * cols + ix;
    indices.push(la, lb, la + 1, lb, lb + 1, la + 1);
  }
  // Tip end cap (+seg)
  indices.push(capBase, capBase + 1, capBase + 2, capBase, capBase + 2, capBase + 3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a closed 3D extruded woven-fiberglass cloth shell BufferGeometry:
 *   - Top surface: gridVertCount vertices (pos + N * halfThick)
 *   - Bottom inner lining: gridVertCount vertices (pos - N * halfThick, flipped winding)
 *   - Stitched 3.6 mm physical perimeter bevel rim: 4 * segments border quads (8 * cols vertices) with outward edge normals
 */
interface ExtrudedClothShellData {
  geo: THREE.BufferGeometry;
  rimGridIndices: Uint16Array; // 4 sides * cols ordered CCW perimeter indices (E x N points outward)
}

function createExtrudedClothShellGeometry(
  segments: number,
  baseUvAttr: THREE.BufferAttribute,
): ExtrudedClothShellData {
  const cols = segments + 1;
  const gridVertCount = cols * cols;
  const rimVertsPerSide = cols * 2;
  const totalVerts = gridVertCount * 2 + rimVertsPerSide * 4;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  // Top & bottom surface UVs mirror baseUvAttr 1:1
  for (let i = 0; i < gridVertCount; i++) {
    const u = baseUvAttr.getX(i);
    const v = baseUvAttr.getY(i);
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
    const bi = gridVertCount + i;
    uvs[bi * 2] = u;
    uvs[bi * 2 + 1] = v;
  }

  // Ordered CCW perimeter edge vertex lists so (E x N) points strictly outward on all 4 sides
  const rimGridIndices = new Uint16Array(4 * cols);
  for (let k = 0; k < cols; k++) {
    // Side 0: iz = 0, ix = segments -> 0 (outward -Z before yaw)
    rimGridIndices[k] = segments - k;
    // Side 1: ix = 0, iz = 0 -> segments (outward -X before yaw, camera-facing front hem)
    rimGridIndices[cols + k] = k * cols;
    // Side 2: iz = segments, ix = 0 -> segments (outward +Z before yaw)
    rimGridIndices[2 * cols + k] = segments * cols + k;
    // Side 3: ix = segments, iz = segments -> 0 (outward +X before yaw)
    rimGridIndices[3 * cols + k] = (segments - k) * cols + segments;
  }

  // Rim UVs wrap directly from each perimeter vertex's overlock hem UV
  const rimBaseOffset = gridVertCount * 2;
  for (let side = 0; side < 4; side++) {
    const sideVBase = rimBaseOffset + side * rimVertsPerSide;
    for (let k = 0; k < cols; k++) {
      const gIdx = rimGridIndices[side * cols + k];
      const u = baseUvAttr.getX(gIdx);
      const v = baseUvAttr.getY(gIdx);
      const tIdx = sideVBase + k;
      const bIdx = sideVBase + cols + k;
      uvs[tIdx * 2] = u;
      uvs[tIdx * 2 + 1] = v;
      uvs[bIdx * 2] = u;
      uvs[bIdx * 2 + 1] = v;
    }
  }

  const indices: number[] = [];

  // 1. Top surface (CCW upward +Y front face)
  for (let iz = 0; iz < segments; iz++) {
    const rowOff = iz * cols;
    for (let ix = 0; ix < segments; ix++) {
      const a = rowOff + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // 2. Bottom inner lining (flipped winding for downward -N outward face)
  for (let iz = 0; iz < segments; iz++) {
    const rowOff = gridVertCount + iz * cols;
    for (let ix = 0; ix < segments; ix++) {
      const a = rowOff + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // 3. Stitched 3.6 mm physical perimeter bevel rim (4 * segments quads, outward winding)
  for (let side = 0; side < 4; side++) {
    const sideVBase = rimBaseOffset + side * rimVertsPerSide;
    for (let k = 0; k < segments; k++) {
      const t0 = sideVBase + k;
      const t1 = t0 + 1;
      const b0 = sideVBase + cols + k;
      const b1 = b0 + 1;
      indices.push(t0, b0, t1, b0, b1, t1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return { geo, rimGridIndices };
}

/** Updates closed 3D cloth shell (top +N, bottom -N, stitched 3.6 mm perimeter bevel rim) in-place with zero GC */
function syncExtrudedClothShell(
  midGeo: THREE.PlaneGeometry,
  shellGeo: THREE.BufferGeometry,
  rimGridIndices: Uint16Array,
  segments: number,
  halfThick: number,
): void {
  const cols = segments + 1;
  const gridVertCount = cols * cols;
  const rimVertsPerSide = cols * 2;
  const rimBaseOffset = gridVertCount * 2;

  const midPos = (midGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
  const midNorm = (midGeo.attributes.normal as THREE.BufferAttribute).array as Float32Array;
  const outPosAttr = shellGeo.attributes.position as THREE.BufferAttribute;
  const outNormAttr = shellGeo.attributes.normal as THREE.BufferAttribute;
  const outPos = outPosAttr.array as Float32Array;
  const outNorm = outNormAttr.array as Float32Array;

  // 1. Extrude top surface (+N * halfThick) and bottom inner lining (-N * halfThick)
  for (let i = 0; i < gridVertCount; i++) {
    const i3 = i * 3;
    const b3 = (gridVertCount + i) * 3;
    const px = midPos[i3];
    const py = midPos[i3 + 1];
    const pz = midPos[i3 + 2];
    const nx = midNorm[i3];
    const ny = midNorm[i3 + 1];
    const nz = midNorm[i3 + 2];
    const ox = nx * halfThick;
    const oy = ny * halfThick;
    const oz = nz * halfThick;

    outPos[i3] = px + ox;
    outPos[i3 + 1] = py + oy;
    outPos[i3 + 2] = pz + oz;
    outNorm[i3] = nx;
    outNorm[i3 + 1] = ny;
    outNorm[i3 + 2] = nz;

    outPos[b3] = px - ox;
    outPos[b3 + 1] = py - oy;
    outPos[b3 + 2] = pz - oz;
    outNorm[b3] = -nx;
    outNorm[b3 + 1] = -ny;
    outNorm[b3 + 2] = -nz;
  }

  // 2. Stitch 4 * segments perimeter bevel rim quads with outward edge normals (E x N)
  for (let side = 0; side < 4; side++) {
    const rimSideOff = side * cols;
    const sideVBase = rimBaseOffset + side * rimVertsPerSide;
    for (let k = 0; k < cols; k++) {
      const gIdx = rimGridIndices[rimSideOff + k];
      const gPrev = rimGridIndices[rimSideOff + (k > 0 ? k - 1 : 0)];
      const gNext = rimGridIndices[rimSideOff + (k < segments ? k + 1 : segments)];

      const i3 = gIdx * 3;
      const b3 = (gridVertCount + gIdx) * 3;
      const pPrev3 = gPrev * 3;
      const pNext3 = gNext * 3;

      // Edge tangent E along CCW perimeter & cloth surface normal N -> outward edge normal = normalize(E x N)
      const ex = midPos[pNext3] - midPos[pPrev3];
      const ey = midPos[pNext3 + 1] - midPos[pPrev3 + 1];
      const ez = midPos[pNext3 + 2] - midPos[pPrev3 + 2];
      const nx = midNorm[i3];
      const ny = midNorm[i3 + 1];
      const nz = midNorm[i3 + 2];

      let ox = ey * nz - ez * ny;
      let oy = ez * nx - ex * nz;
      let oz = ex * ny - ey * nx;
      const oLen = Math.hypot(ox, oy, oz);
      if (oLen > 1e-6) {
        const inv = 1 / oLen;
        ox *= inv;
        oy *= inv;
        oz *= inv;
      } else {
        ox = 0;
        oy = 1;
        oz = 0;
      }

      // Subtle rolled bevel normal tilt (+0.38 N on top lip, -0.38 N on bottom lip) for tactile stitched rim highlight
      let tnx = ox * 0.925 + nx * 0.38;
      let tny = oy * 0.925 + ny * 0.38;
      let tnz = oz * 0.925 + nz * 0.38;
      const tnInv = 1 / (Math.hypot(tnx, tny, tnz) || 1);
      tnx *= tnInv;
      tny *= tnInv;
      tnz *= tnInv;

      let bnx = ox * 0.925 - nx * 0.38;
      let bny = oy * 0.925 - ny * 0.38;
      let bnz = oz * 0.925 - nz * 0.38;
      const bnInv = 1 / (Math.hypot(bnx, bny, bnz) || 1);
      bnx *= bnInv;
      bny *= bnInv;
      bnz *= bnInv;

      const topV3 = (sideVBase + k) * 3;
      const botV3 = (sideVBase + cols + k) * 3;

      outPos[topV3] = outPos[i3];
      outPos[topV3 + 1] = outPos[i3 + 1];
      outPos[topV3 + 2] = outPos[i3 + 2];
      outNorm[topV3] = tnx;
      outNorm[topV3 + 1] = tny;
      outNorm[topV3 + 2] = tnz;

      outPos[botV3] = outPos[b3];
      outPos[botV3 + 1] = outPos[b3 + 1];
      outPos[botV3 + 2] = outPos[b3 + 2];
      outNorm[botV3] = bnx;
      outNorm[botV3 + 1] = bny;
      outNorm[botV3 + 2] = bnz;
    }
  }

  outPosAttr.needsUpdate = true;
  outNormAttr.needsUpdate = true;
}

const defaultYieldSlice = (): Promise<void> => {
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (sched && typeof sched.yield === "function") {
    return sched.yield();
  }
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
};

const readClockMs = (): number =>
  typeof performance !== "undefined" ? performance.now() : Date.now();

/**
 * Budget-aware async slice yielder: yields cleanly whenever a cold build step consumes
 * >= budgetMs (or on forced heavy geometry boundaries), while skipping redundant timer
 * gaps when cached DataTextures/Canvases complete in <0.2 ms.
 */
function createTimeSlicedYielder(
  yieldNow: () => Promise<void>,
  budgetMs = 3.8,
): (force?: boolean) => Promise<void> {
  let sliceStart = readClockMs();
  return async (force = false) => {
    if (force || readClockMs() - sliceStart >= budgetMs) {
      await yieldNow();
      sliceStart = readClockMs();
    }
  };
}

interface FireRigResourceTracker {
  isMobileViewport: boolean;
  blanketSegments: number;
  ownedGeometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  ownedTextures: THREE.Texture[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  disposeAll: () => void;
}

function createFireRigResourceTracker(): FireRigResourceTracker {
  const isMobileViewport = typeof window !== "undefined" && window.innerWidth <= 960;
  const blanketSegments = isMobileViewport ? 20 : 24;
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return t;
  };
  const disposeAll = () => {
    for (const geo of new Set(ownedGeometries)) {
      geo.dispose();
    }
    for (const mat of new Set(ownedMaterials)) {
      mat.dispose();
    }
    for (const tex of new Set(ownedTextures)) {
      tex.dispose();
    }
    ownedGeometries.length = 0;
    ownedMaterials.length = 0;
    ownedTextures.length = 0;
  };

  return {
    isMobileViewport,
    blanketSegments,
    ownedGeometries,
    ownedMaterials,
    ownedTextures,
    trackGeo,
    trackMat,
    trackTex,
    disposeAll,
  };
}

interface FireRigTextures {
  flameNoiseTex: THREE.DataTexture;
  lowerBowlBounceTex: THREE.DataTexture;
  skilletRimBounceTex: THREE.DataTexture;
  skilletBrushedNormal: THREE.DataTexture;
  skilletAoTex: THREE.DataTexture;
  plateAoTex: THREE.DataTexture;
  radialBrushedTex: THREE.CanvasTexture | null;
  crosshairTex: THREE.CanvasTexture | null;
  touchControlAtlasTex: THREE.CanvasTexture | null;
  fireBloomTex: THREE.CanvasTexture | null;
  decoyPlateGlazeTex: THREE.CanvasTexture | null;
  pullTabTex: THREE.CanvasTexture | null;
  pullTabNormalTex: THREE.DataTexture;
}

function buildFireRigTexturesSync(tracker: FireRigResourceTracker): FireRigTextures {
  const { trackTex } = tracker;
  const flameNoiseTex = trackTex(createTileableNoiseTexture());
  const lowerBowlBounceTex = trackTex(createLowerBowlWarmBounceMap());
  const skilletRimBounceTex = trackTex(createSkilletRimBounceMap());
  const skilletBrushedNormal = trackTex(createCircumferentialBrushedNormalMap());
  const skilletAoTex = trackTex(createSkilletAoTexture());
  const plateAoTex = trackTex(createPlateAoTexture());
  const radialBrushedTex = createRadialBrushedTexture();
  if (radialBrushedTex) trackTex(radialBrushedTex);
  const crosshairTex = createInductionCrosshairTexture();
  if (crosshairTex) trackTex(crosshairTex);
  const touchControlAtlasTex = createTouchControlAtlasTexture();
  if (touchControlAtlasTex) trackTex(touchControlAtlasTex);
  const fireBloomTex = createFireBloomSpriteTexture();
  if (fireBloomTex) trackTex(fireBloomTex);
  const decoyPlateGlazeTex = createCeramicPlateGlazeTexture();
  if (decoyPlateGlazeTex) trackTex(decoyPlateGlazeTex);
  const pullTabTex = createPullTabTexture();
  if (pullTabTex) trackTex(pullTabTex);
  const pullTabNormalTex = trackTex(createPullTabNormalMap());

  return {
    flameNoiseTex,
    lowerBowlBounceTex,
    skilletRimBounceTex,
    skilletBrushedNormal,
    skilletAoTex,
    plateAoTex,
    radialBrushedTex,
    crosshairTex,
    touchControlAtlasTex,
    fireBloomTex,
    decoyPlateGlazeTex,
    pullTabTex,
    pullTabNormalTex,
  };
}

/**
 * Generates every procedural DataTexture & CanvasTexture across budget-aware yieldSlice()
 * checkpoints so cold Ch. 4 assembly stays under ~4 ms/slice while warm caches finish immediately.
 */
async function buildFireRigTexturesAsync(
  tracker: FireRigResourceTracker,
  yieldIfNeeded: (force?: boolean) => Promise<void>,
): Promise<FireRigTextures> {
  const { trackTex } = tracker;

  const flameNoiseTex = trackTex(await createTileableNoiseTextureAsync(() => yieldIfNeeded(true)));
  await yieldIfNeeded();

  const lowerBowlBounceTex = trackTex(createLowerBowlWarmBounceMap());
  const skilletRimBounceTex = trackTex(createSkilletRimBounceMap());
  const skilletAoTex = trackTex(createSkilletAoTexture());
  const plateAoTex = trackTex(createPlateAoTexture());
  await yieldIfNeeded();

  const skilletBrushedNormal = trackTex(createCircumferentialBrushedNormalMap());
  await yieldIfNeeded();

  const radialBrushedTex = createRadialBrushedTexture();
  if (radialBrushedTex) trackTex(radialBrushedTex);
  await yieldIfNeeded();

  const crosshairTex = createInductionCrosshairTexture();
  if (crosshairTex) trackTex(crosshairTex);
  await yieldIfNeeded();

  const touchControlAtlasTex = createTouchControlAtlasTexture();
  if (touchControlAtlasTex) trackTex(touchControlAtlasTex);
  await yieldIfNeeded();

  const fireBloomTex = createFireBloomSpriteTexture();
  if (fireBloomTex) trackTex(fireBloomTex);
  await yieldIfNeeded();

  const decoyPlateGlazeTex = createCeramicPlateGlazeTexture();
  if (decoyPlateGlazeTex) trackTex(decoyPlateGlazeTex);
  await yieldIfNeeded();

  const pullTabTex = createPullTabTexture();
  if (pullTabTex) trackTex(pullTabTex);
  const pullTabNormalTex = trackTex(createPullTabNormalMap());
  await yieldIfNeeded(true);

  return {
    flameNoiseTex,
    lowerBowlBounceTex,
    skilletRimBounceTex,
    skilletBrushedNormal,
    skilletAoTex,
    plateAoTex,
    radialBrushedTex,
    crosshairTex,
    touchControlAtlasTex,
    fireBloomTex,
    decoyPlateGlazeTex,
    pullTabTex,
    pullTabNormalTex,
  };
}

function buildCooktopDeckPhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
  aluminumMaterial: THREE.MeshStandardMaterial,
) {
  const { trackGeo, trackMat, trackTex } = tracker;
  const { flameNoiseTex, skilletAoTex, crosshairTex, touchControlAtlasTex } = textures;

  // =========================================================================
  // 1. FLUSH-MOUNTED RECESSED INDUCTION COOKTOP (0.40 x 0.36 m on y = 0.000 counter)
  //    Dark 1.5 mm silicone gasket groove + 2.5 mm stainless hairline bezel + ceramic glass
  // =========================================================================
  let frameNormalMap: THREE.Texture | null = null;
  if (aluminumMaterial.normalMap) {
    frameNormalMap = trackTex(aluminumMaterial.normalMap.clone());
    frameNormalMap.wrapS = THREE.RepeatWrapping;
    frameNormalMap.wrapT = THREE.RepeatWrapping;
    frameNormalMap.repeat.set(3, 3);
    frameNormalMap.needsUpdate = true;
  }

  // Dark 1.5 mm EPDM silicone expansion gasket groove framing the flush stainless bezel
  const gasketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#111418"),
      metalness: 0.02,
      roughness: 0.90,
      envMapIntensity: 0.35,
    }),
  );
  const gasketH = 0.0034;
  const gasketGeo = trackGeo(
    new RoundedBoxGeometry(
      COOKTOP_W + COOKTOP_GASKET_RIM * 2,
      gasketH,
      COOKTOP_D + COOKTOP_GASKET_RIM * 2,
      2,
      0.0008,
    ),
  );
  const gasketMesh = new THREE.Mesh(gasketGeo, gasketMat);
  gasketMesh.name = "Induction_Cooktop_SiliconeGasket";
  gasketMesh.position.y = gasketH * 0.5 + 0.0002;
  gasketMesh.castShadow = false;
  gasketMesh.receiveShadow = true;
  group.add(gasketMesh);

  // ONE ultra-sleek 2.5 mm flush chamfered stainless hairline bezel framing the recessed ceramic glass
  const flushFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#aeb8c4"),
      metalness: 0.90,
      roughness: 0.26,
      normalMap: frameNormalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      envMapIntensity: 1.02,
    }),
  );

  const flushFrameGeo = trackGeo(
    new RoundedBoxGeometry(COOKTOP_W, COOKTOP_FRAME_H, COOKTOP_D, 2, 0.0014),
  );
  const flushFrameMesh = new THREE.Mesh(flushFrameGeo, flushFrameMat);
  flushFrameMesh.name = "Induction_Cooktop_HairlineBezel";
  flushFrameMesh.position.y = COOKTOP_FRAME_H * 0.5;
  flushFrameMesh.castShadow = false;
  flushFrameMesh.receiveShadow = true;
  group.add(flushFrameMesh);

  // Flush recessed jet-black SCHOTT CERAN induction glass deck (0.395 x 0.355 m, top surface at y = 0.005 m)
  const ceramicGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#05070a"),
      metalness: 0.08,
      roughness: 0.08,
      envMapIntensity: 0.44,
    }),
  );
  const ceramicGeo = trackGeo(
    new RoundedBoxGeometry(COOKTOP_GLASS_W, COOKTOP_GLASS_H, COOKTOP_GLASS_D, 2, 0.0008),
  );
  const ceramicMesh = new THREE.Mesh(ceramicGeo, ceramicGlassMat);
  ceramicMesh.name = "Induction_Ceramic_Glass";
  ceramicMesh.position.y = GLASS_TOP_Y - COOKTOP_GLASS_H * 0.5;
  ceramicMesh.receiveShadow = true;
  group.add(ceramicMesh);

  // Camera-facing cached 512x512 (anisotropy: 8) screen-printed silver/white induction crosshairs
  const crosshairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#ffffff"),
      map: crosshairTex ?? null,
      emissive: new THREE.Color("#dce6f4"),
      emissiveMap: crosshairTex ?? null,
      emissiveIntensity: 0.26,
      metalness: 0.28,
      roughness: 0.30,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const crosshairGeo = trackGeo(new THREE.PlaneGeometry(COOKTOP_GLASS_W, COOKTOP_GLASS_D));
  const crosshairMesh = new THREE.Mesh(crosshairGeo, crosshairMat);
  crosshairMesh.name = "Induction_Glass_Crosshairs";
  crosshairMesh.rotation.set(-Math.PI / 2, 0, Math.PI);
  crosshairMesh.position.y = GLASS_TOP_Y + 0.00014;
  group.add(crosshairMesh);

  // Flush camera-facing backlit capacitive touch icons (⏻, −, 9 active / amber H residual, +) via single 512x256 atlas
  const touchControlMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#000000"),
      map: touchControlAtlasTex ?? null,
      emissive: new THREE.Color("#ffffff"),
      emissiveMap: touchControlAtlasTex ?? null,
      emissiveIntensity: 1.0,
      metalness: 0.0,
      roughness: 0.55,
      envMapIntensity: 0.0,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const touchControlGeo = trackGeo(new THREE.PlaneGeometry(0.19, 0.052));
  const touchControlMesh = new THREE.Mesh(touchControlGeo, touchControlMat);
  touchControlMesh.name = "Induction_Touch_Icons";
  touchControlMesh.rotation.set(-Math.PI / 2, 0, Math.PI);
  touchControlMesh.position.set(0, GLASS_TOP_Y + 0.0005, -COOKTOP_GLASS_D * 0.5 + 0.029);
  touchControlMesh.renderOrder = 4;
  group.add(touchControlMesh);

  // Subtle dark contact-AO ring directly under the stainless skillet base (MeshBasicMaterial -> 0 custom GLSL links)
  const skilletAoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: skilletAoTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const skilletAoGeo = trackGeo(new THREE.CircleGeometry(0.116, 48));
  const skilletAoMesh = new THREE.Mesh(skilletAoGeo, skilletAoMat);
  skilletAoMesh.name = "Skillet_Base_ContactAO";
  skilletAoMesh.rotation.x = -Math.PI / 2;
  skilletAoMesh.position.set(0, GLASS_TOP_Y + 0.00024, 0);
  skilletAoMesh.renderOrder = 3;
  group.add(skilletAoMesh);

  // Warm desktop + mobile firelight counter glow plane (y = 0.00535) + warm perimeter bounce ring
  // Both share consolidated THERMAL_GLOW program (modes 0 & 1) with shared dynamic uniforms
  const floorCausticUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uCoolProgress: { value: 0 },
    uReducedMotion: { value: 0 },
    uNormalLift: { value: 0 },
  };
  const floorCausticMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        ...floorCausticUniforms,
        uGlowMode: { value: 0.0 },
      },
      vertexShader: THERMAL_GLOW_VERTEX_SHADER,
      fragmentShader: THERMAL_GLOW_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    }),
  );
  const perimeterCausticMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        ...floorCausticUniforms,
        uGlowMode: { value: 1.0 },
      },
      vertexShader: THERMAL_GLOW_VERTEX_SHADER,
      fragmentShader: THERMAL_GLOW_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    }),
  );
  const floorCausticGeo = trackGeo(new THREE.CircleGeometry(0.38, 64));
  const floorCausticMesh = new THREE.Mesh(floorCausticGeo, perimeterCausticMat);
  floorCausticMesh.name = "Fire_Warm_FloorCaustic";
  floorCausticMesh.rotation.x = -Math.PI / 2;
  floorCausticMesh.position.set(0, 0.0012, 0);
  floorCausticMesh.visible = false;
  floorCausticMesh.renderOrder = 2;
  group.add(floorCausticMesh);

  const glassCausticGeo = trackGeo(new THREE.PlaneGeometry(COOKTOP_W + 0.012, COOKTOP_D + 0.012));
  const glassCausticMesh = new THREE.Mesh(glassCausticGeo, floorCausticMat);
  glassCausticMesh.name = "Fire_Warm_GlassCaustic";
  glassCausticMesh.rotation.x = -Math.PI / 2;
  glassCausticMesh.position.set(0, 0.00535, 0);
  glassCausticMesh.visible = false;
  glassCausticMesh.renderOrder = 2;
  group.add(glassCausticMesh);

  return {
    flushFrameMat,
    crosshairMat,
    touchControlMat,
    skilletAoMat,
    floorCausticUniforms,
    floorCausticMesh,
    glassCausticMesh,
  };
}

function buildSkilletMeshPhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
) {
  const { trackGeo, trackMat } = tracker;
  const {
    flameNoiseTex,
    skilletBrushedNormal,
    radialBrushedTex,
    lowerBowlBounceTex,
    skilletRimBounceTex,
  } = textures;

  // =========================================================================
  // 2. TRUE MIRROR ALL-CLAD STAINLESS SKILLET PAN (thin 2.2 mm lip, concave riveted handle)
  // =========================================================================
  const skilletGroup = new THREE.Group();
  skilletGroup.name = "Stainless_Skillet_Pan";
  skilletGroup.position.y = PAN_BASE_Y;
  group.add(skilletGroup);

  // High-contrast mirror All-Clad brushed stainless exterior with subtle rolled-lip firelight rim reflection
  const skilletExteriorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#8d99a8"),
      emissive: new THREE.Color("#ff7820"),
      emissiveMap: skilletRimBounceTex,
      emissiveIntensity: 0.0,
      metalness: 0.96,
      roughness: 0.15,
      normalMap: skilletBrushedNormal,
      normalScale: new THREE.Vector2(0.14, 0.14),
      envMapIntensity: 1.18,
    }),
  );

  // Matching brushed All-Clad stainless for concave riveted handle bolster, shaft & eyelet
  const skilletHandleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#96a3b3"),
      metalness: 0.95,
      roughness: 0.20,
      normalMap: skilletBrushedNormal,
      normalScale: new THREE.Vector2(0.07, 0.07),
      envMapIntensity: 1.08,
    }),
  );

  const panOuterGeo = trackGeo(createSkilletOuterGeometry());
  const panOuterMesh = new THREE.Mesh(panOuterGeo, skilletExteriorMat);
  panOuterMesh.castShadow = true;
  panOuterMesh.receiveShadow = true;
  skilletGroup.add(panOuterMesh);

  // Spun stainless interior bowl with warm firelight bounce along oil line & grazed upper shoulder
  const panInteriorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#ccd4de"),
      map: radialBrushedTex ?? null,
      emissive: new THREE.Color("#ff8424"),
      emissiveMap: lowerBowlBounceTex,
      emissiveIntensity: 0.0,
      metalness: 0.94,
      roughness: 0.24,
      normalMap: skilletBrushedNormal,
      normalScale: new THREE.Vector2(0.07, 0.07),
      envMapIntensity: 1.18,
    }),
  );
  const panInnerGeo = trackGeo(createSkilletInteriorGeometry());
  const panInnerMesh = new THREE.Mesh(panInnerGeo, panInteriorMat);
  panInnerMesh.receiveShadow = true;
  skilletGroup.add(panInnerMesh);

  // Gleaming hot dark-amber cooking oil pool + animated shimmering firelight caustics
  const oilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2b1305"),
      emissive: new THREE.Color("#8a2b04"),
      emissiveIntensity: 0.22,
      metalness: 0.14,
      roughness: 0.06,
      envMapIntensity: 1.55,
    }),
  );
  const oilGeo = trackGeo(new THREE.CircleGeometry(0.089, 48));
  const oilMesh = new THREE.Mesh(oilGeo, oilMat);
  oilMesh.rotation.x = -Math.PI / 2;
  oilMesh.position.y = PAN_OIL_Y - PAN_BASE_Y;
  oilMesh.receiveShadow = true;
  skilletGroup.add(oilMesh);

  const oilCausticsUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uReducedMotion: { value: 0 },
    uBlanketSeal: { value: 0 },
    uSurfaceMode: { value: 0.0 },
  };
  const oilCausticsMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: oilCausticsUniforms,
      vertexShader: SKILLET_SURFACE_VERTEX_SHADER,
      fragmentShader: SKILLET_SURFACE_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    }),
  );
  const oilCausticsMesh = new THREE.Mesh(oilGeo, oilCausticsMat);
  oilCausticsMesh.name = "Skillet_HotOil_Caustics";
  oilCausticsMesh.rotation.x = -Math.PI / 2;
  oilCausticsMesh.position.y = PAN_OIL_Y - PAN_BASE_Y + 0.00045;
  oilCausticsMesh.renderOrder = 2;
  skilletGroup.add(oilCausticsMesh);

  // Shimmering simmering water disc (visible only in `steam_plume` false-alarm scenario; shares SKILLET_SURFACE program)
  const simmerWaterUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
    uReducedMotion: { value: 0 },
    uBlanketSeal: { value: 0 },
    uSurfaceMode: { value: 2.0 },
  };
  const simmerWaterMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: simmerWaterUniforms,
      vertexShader: SKILLET_SURFACE_VERTEX_SHADER,
      fragmentShader: SKILLET_SURFACE_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    }),
  );
  const simmerWaterMesh = new THREE.Mesh(oilGeo, simmerWaterMat);
  simmerWaterMesh.name = "Boiling_Water_Surface";
  simmerWaterMesh.rotation.x = -Math.PI / 2;
  simmerWaterMesh.position.y = PAN_OIL_Y - PAN_BASE_Y + 0.0012;
  simmerWaterMesh.visible = false;
  simmerWaterMesh.renderOrder = 2;
  skilletGroup.add(simmerWaterMesh);

  // Sculpted concave riveted All-Clad stainless handle angled at -2.48 rad (sweeping boldly to screen upper-right)
  const handleRoot = new THREE.Group();
  handleRoot.rotation.y = HANDLE_ANGLE;
  skilletGroup.add(handleRoot);

  // Sleek flush Y-forked All-Clad tang hugging ONLY the outer stainless pan wall (zero interior intrusion)
  const yTangGeo = trackGeo(createYForkedTangGeometry());
  const yTangMesh = new THREE.Mesh(yTangGeo, skilletHandleMat);
  yTangMesh.name = "Skillet_YForked_AllClad_Tang";
  yTangMesh.castShadow = true;
  yTangMesh.receiveShadow = true;
  handleRoot.add(yTangMesh);

  // Paired flush interior + exterior domed stainless All-Clad rivets
  const rivetGeo = trackGeo(new THREE.SphereGeometry(0.0030, 14, 10));
  for (const rz of [-0.0118, 0.0118]) {
    const outerRivet = new THREE.Mesh(rivetGeo, skilletHandleMat);
    outerRivet.scale.set(0.45, 1.0, 1.0);
    outerRivet.position.set(0.1112, 0.0518, rz);
    handleRoot.add(outerRivet);

    const innerRivet = new THREE.Mesh(rivetGeo, skilletHandleMat);
    innerRivet.scale.set(0.36, 1.0, 1.0);
    innerRivet.position.set(0.1050, 0.0516, rz);
    handleRoot.add(innerRivet);
  }

  // Ergonomic 15° upturned concave U-trough stainless shaft + teardrop hanging eyelet (matches pyro-kitchen-1-detect.png)
  const handleArm = new THREE.Group();
  handleArm.position.set(0.117, 0.0552, 0);
  handleArm.rotation.z = 0.26;
  handleRoot.add(handleArm);

  const shaftGeo = trackGeo(createConcaveAllCladHandleGeometry());
  const shaftMesh = new THREE.Mesh(shaftGeo, skilletHandleMat);
  shaftMesh.castShadow = true;
  shaftMesh.receiveShadow = true;
  handleArm.add(shaftMesh);

  const eyeletGeo = trackGeo(new THREE.TorusGeometry(0.0080, 0.0023, 10, 22));
  const eyeletMesh = new THREE.Mesh(eyeletGeo, skilletHandleMat);
  eyeletMesh.rotation.x = Math.PI / 2;
  eyeletMesh.scale.set(1.18, 0.92, 1.0);
  eyeletMesh.position.set(0.130, 0.0018, 0);
  eyeletMesh.castShadow = true;
  handleArm.add(eyeletMesh);

  return {
    skilletExteriorMat,
    skilletHandleMat,
    panInteriorMat,
    oilMat,
    oilMesh,
    oilCausticsUniforms,
    oilCausticsMesh,
    simmerWaterUniforms,
    simmerWaterMesh,
  };
}

function buildScenarioPropsPhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
  aluminumMaterial: THREE.MeshStandardMaterial,
  isDisposed: () => boolean,
) {
  const { trackGeo, trackMat } = tracker;
  const { decoyPlateGlazeTex, plateAoTex } = textures;

  // =========================================================================
  // 2B. FALSE-ALARM DECOY PROP (Ambient 27 C Kiln-Glazed Orange Ceramic Plate) & ZONE PROPS
  // =========================================================================
  // Glossy fiery-orange glazed stoneware plate sitting cleanly beside the cool skillet
  const decoyPlateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(decoyPlateGlazeTex ? "#ffffff" : "#ea580c"),
      map: decoyPlateGlazeTex ?? null,
      metalness: 0.03,
      roughness: 0.11,
      envMapIntensity: 1.38,
    }),
  );
  const decoyPlateAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#fb923c"),
      metalness: 0.04,
      roughness: 0.13,
      envMapIntensity: 1.28,
    }),
  );
  const decoyPlateGeo = trackGeo(createCeramicPlateGeometry());
  const decoyPlateMesh = new THREE.Mesh(decoyPlateGeo, decoyPlateMat);
  decoyPlateMesh.name = "Decoy_Orange_Ceramic_Plate";
  decoyPlateMesh.position.set(-0.282, 0, 0.06);
  decoyPlateMesh.castShadow = true;
  decoyPlateMesh.receiveShadow = true;
  decoyPlateMesh.visible = false;
  group.add(decoyPlateMesh);

  // Subtle decorative glazed inner rim band & soft radial Gaussian contact-AO shadow on decoy plate
  const plateBandGeo = trackGeo(new THREE.TorusGeometry(0.055, 0.0012, 8, 48));
  const plateBand = new THREE.Mesh(plateBandGeo, decoyPlateAccentMat);
  plateBand.rotation.x = Math.PI / 2;
  plateBand.position.y = 0.0094;
  decoyPlateMesh.add(plateBand);

  const plateAoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: plateAoTex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const plateAoGeo = trackGeo(new THREE.PlaneGeometry(0.18, 0.18));
  const plateAoMesh = new THREE.Mesh(plateAoGeo, plateAoMat);
  plateAoMesh.name = "Decoy_Plate_GaussianAO";
  plateAoMesh.rotation.x = -Math.PI / 2;
  plateAoMesh.position.set(0, 0.001, 0);
  plateAoMesh.renderOrder = 1;
  decoyPlateMesh.add(plateAoMesh);

  // Compact commercial stainless wire-mesh fryer basket prop (`zone === "fryers"`),
  // lazily populated on first entry into fryers zone so cooktop creation stays <15ms.
  const fryerBasketGroup = new THREE.Group();
  fryerBasketGroup.name = "Stainless_Fryer_Basket_Prop";
  fryerBasketGroup.position.set(0, PAN_RIM_Y - 0.031 + 0.003, 0);
  fryerBasketGroup.rotation.y = HANDLE_ANGLE;
  fryerBasketGroup.visible = false;
  group.add(fryerBasketGroup);

  let fryerBasketBuilt = false;
  const ensureFryerBasketBuilt = () => {
    if (fryerBasketBuilt || isDisposed()) return;
    fryerBasketBuilt = true;

    const wireRadius = 0.0016;
    const basketW = 0.116;
    const basketD = 0.088;
    const basketH = 0.031;

    const basketWireXBase = new THREE.CylinderGeometry(wireRadius, wireRadius, basketW, 6);
    basketWireXBase.rotateZ(Math.PI / 2);
    const basketWireZBase = new THREE.CylinderGeometry(wireRadius, wireRadius, basketD, 6);
    basketWireZBase.rotateX(Math.PI / 2);
    const basketPostBase = new THREE.CylinderGeometry(wireRadius, wireRadius, basketH, 6);

    const wireParts: THREE.BufferGeometry[] = [];
    const addWirePart = (src: THREE.BufferGeometry, x: number, y: number, z: number) => {
      const g = src.clone();
      g.translate(x, y, z);
      wireParts.push(g);
    };

    for (const wy of [0.002, basketH * 0.52, basketH]) {
      for (const wz of [-basketD * 0.5, basketD * 0.5]) {
        addWirePart(basketWireXBase, 0, wy, wz);
      }
      for (const wx of [-basketW * 0.5, basketW * 0.5]) {
        addWirePart(basketWireZBase, wx, wy, 0);
      }
    }
    for (const wx of [-basketW * 0.5, -basketW * 0.25, 0, basketW * 0.25, basketW * 0.5]) {
      for (const wz of [-basketD * 0.5, basketD * 0.5]) {
        addWirePart(basketPostBase, wx, basketH * 0.5, wz);
      }
    }
    for (const wz of [-basketD * 0.25, 0, basketD * 0.25]) {
      for (const wx of [-basketW * 0.5, basketW * 0.5]) {
        addWirePart(basketPostBase, wx, basketH * 0.5, wz);
      }
      addWirePart(basketWireXBase, 0, 0.002, wz);
    }
    for (const wx of [-basketW * 0.3, -basketW * 0.1, basketW * 0.1, basketW * 0.3]) {
      addWirePart(basketWireZBase, wx, 0.002, 0);
    }

    const mergedBasketWiresGeo = mergeGeometries(wireParts, false);
    basketWireXBase.dispose();
    basketWireZBase.dispose();
    basketPostBase.dispose();
    for (const part of wireParts) {
      part.dispose();
    }
    if (mergedBasketWiresGeo) {
      trackGeo(mergedBasketWiresGeo);
      const mergedBasketWiresMesh = new THREE.Mesh(mergedBasketWiresGeo, aluminumMaterial);
      mergedBasketWiresMesh.name = "Fryer_Basket_Merged_Wires";
      mergedBasketWiresMesh.castShadow = false;
      mergedBasketWiresMesh.receiveShadow = true;
      fryerBasketGroup.add(mergedBasketWiresMesh);
    }

    const hookGeo = trackGeo(new RoundedBoxGeometry(0.014, 0.012, 0.024, 2, 0.002));
    const hookMesh = new THREE.Mesh(hookGeo, aluminumMaterial);
    hookMesh.position.set(-basketW * 0.5 - 0.006, basketH - 0.004, 0);
    fryerBasketGroup.add(hookMesh);

    const fryerGripMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#1d4ed8"),
        metalness: 0.06,
        roughness: 0.32,
        envMapIntensity: 0.95,
      }),
    );
    const fryerRodGeo = trackGeo(new THREE.CylinderGeometry(0.0019, 0.0019, 0.105, 6));
    fryerRodGeo.rotateZ(Math.PI / 2);
    const fryerHandleGroup = new THREE.Group();
    fryerHandleGroup.position.set(basketW * 0.5, basketH - 0.003, 0);
    fryerHandleGroup.rotation.z = 0.22;
    fryerBasketGroup.add(fryerHandleGroup);

    for (const hz of [-0.011, 0.011]) {
      const rod = new THREE.Mesh(fryerRodGeo, aluminumMaterial);
      rod.position.set(0.052, 0, hz);
      rod.castShadow = false;
      fryerHandleGroup.add(rod);
    }
    const fryerGripGeo = trackGeo(new RoundedBoxGeometry(0.068, 0.0095, 0.025, 2, 0.003));
    const fryerGrip = new THREE.Mesh(fryerGripGeo, fryerGripMat);
    fryerGrip.position.set(0.088, 0, 0);
    fryerGrip.castShadow = true;
    fryerHandleGroup.add(fryerGrip);
  };

  return {
    decoyPlateMat,
    plateAoMat,
    decoyPlateMesh,
    fryerBasketGroup,
    ensureFryerBasketBuilt,
  };
}

function buildFlameCorePhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
  externalFlameLight?: THREE.PointLight,
) {
  const { isMobileViewport, trackGeo, trackMat } = tracker;
  const { flameNoiseTex, fireBloomTex } = textures;

  // =========================================================================
  // 3. FAST DATATEXTURE MULTI-TONGUE FLAME (7 desktop / 4 mobile planes via setDrawRange, ONE premultiplied pass)
  // =========================================================================
  const flameUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
    uReducedMotion: { value: 0 },
    uCeilingY: { value: 1.0 },
    uRibbonGain: { value: isMobileViewport ? 1.24 : 1.0 },
    uBlanketSeal: { value: 0 },
  };

  // Single merged premultiplied/semi-translucent flame pass (Program 1/6)
  const flameMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: flameUniforms,
      vertexShader: FLAME_VERTEX_SHADER,
      fragmentShader: FLAME_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const flameGeo = trackGeo(createVolumetricFlameGeometry(FLAME_PLANES_DESKTOP));
  flameGeo.setDrawRange(
    0,
    (isMobileViewport ? FLAME_PLANES_MOBILE : FLAME_PLANES_DESKTOP) * FLAME_INDICES_PER_PLANE,
  );

  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.name = "Volumetric_GLSL_Flame";
  flameMesh.position.y = FLAME_BASE_Y;
  flameMesh.renderOrder = 4;
  group.add(flameMesh);

  // Single premultiplied flame-root oil-line pool (shares consolidated SKILLET_SURFACE Program 6/6)
  const poolMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uNoiseTex: flameUniforms.uNoiseTex,
        uTime: flameUniforms.uTime,
        uIntensity: flameUniforms.uIntensity,
        uReducedMotion: flameUniforms.uReducedMotion,
        uBlanketSeal: flameUniforms.uBlanketSeal,
        uSurfaceMode: { value: 1.0 },
      },
      vertexShader: SKILLET_SURFACE_VERTEX_SHADER,
      fragmentShader: SKILLET_SURFACE_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    }),
  );
  const poolGeo = trackGeo(new THREE.CircleGeometry(0.084, 36));
  const poolPos = poolGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < poolPos.count; i++) {
    const px = poolPos.getX(i);
    const py = poolPos.getY(i);
    const rn = Math.min(1, Math.hypot(px, py) / 0.084);
    poolPos.setZ(i, (1 - rn * rn) * 0.011);
  }
  poolPos.needsUpdate = true;

  const poolMesh = new THREE.Mesh(poolGeo, poolMat);
  poolMesh.rotation.x = -Math.PI / 2;
  poolMesh.position.y = PAN_OIL_Y + 0.0024;
  poolMesh.renderOrder = 3;
  group.add(poolMesh);

  // Lightweight additive radial multi-octave optical fire bloom glow sprite centered on flame core
  const fireBloomMat = trackMat(
    new THREE.SpriteMaterial({
      map: fireBloomTex ?? null,
      color: new THREE.Color("#ffb85c"),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    }),
  );
  const fireBloomSprite = new THREE.Sprite(fireBloomMat);
  fireBloomSprite.name = "Fire_Optical_BloomHalo";
  fireBloomSprite.position.set(0, FLAME_BASE_Y + FLAME_HEIGHT * 0.44, 0);
  fireBloomSprite.scale.set(0.25, 0.28, 1);
  fireBloomSprite.visible = false;
  fireBloomSprite.renderOrder = 5;
  group.add(fireBloomSprite);

  // =========================================================================
  // 5. FOCUSED WARM FIRELIGHT (#ff6a1a, distance 1.05, decay 2.0, peak 0.92 desktop / 0.58 mobile)
  //    Uses pre-mounted externalFlameLight when supplied so lazy mount adds 0 new lights to the scene.
  // =========================================================================
  const usesExternalFlameLight = Boolean(externalFlameLight);
  const flameLightBasePos = new THREE.Vector3(0, PAN_RIM_Y + 0.085, -0.012);
  const flameLightWorldPos = new THREE.Vector3();
  const flameLightBaseColor = new THREE.Color("#ff6a1a");
  const flameLightHotColor = new THREE.Color("#ff8428");
  const flameLightEmberColor = new THREE.Color("#a82006");
  const flameLight = externalFlameLight ?? new THREE.PointLight("#ff6a1a", 0, 1.05, 2.0);
  flameLight.color.copy(flameLightBaseColor);
  flameLight.intensity = 0;
  flameLight.distance = 1.05;
  flameLight.decay = 2.0;

  const syncFlameLightPosition = (lx: number, ly: number, lz: number) => {
    if (!usesExternalFlameLight) {
      flameLight.position.set(lx, ly, lz);
      return;
    }
    // Drive pre-mounted scene light in world space from group transform + pan offset
    if (group.parent) {
      group.updateMatrixWorld();
      flameLightWorldPos.set(lx, ly, lz);
      group.localToWorld(flameLightWorldPos);
      if (flameLight.parent && flameLight.parent !== group.parent) {
        flameLight.parent.updateMatrixWorld();
        flameLight.parent.worldToLocal(flameLightWorldPos);
      }
      flameLight.position.copy(flameLightWorldPos);
    } else {
      flameLight.position.set(
        group.position.x + lx,
        group.position.y + ly,
        group.position.z + lz,
      );
    }
  };

  if (!usesExternalFlameLight) {
    flameLight.name = "Fire_Dynamic_BounceLight";
    flameLight.position.copy(flameLightBasePos);
    group.add(flameLight);
  } else {
    syncFlameLightPosition(flameLightBasePos.x, flameLightBasePos.y, flameLightBasePos.z);
  }

  return {
    flameUniforms,
    flameGeo,
    flameMesh,
    poolMesh,
    fireBloomMat,
    fireBloomSprite,
    usesExternalFlameLight,
    flameLight,
    flameLightBasePos,
    flameLightBaseColor,
    flameLightHotColor,
    flameLightEmberColor,
    syncFlameLightPosition,
  };
}

function buildEmberAndSmokePhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
) {
  const { isMobileViewport, trackGeo, trackMat } = tracker;
  const { flameNoiseTex } = textures;

  // =========================================================================
  // 4. DELICATE RISING MICRO-EMBERS (52 desktop / 14 mobile via setDrawRange; strictly inside Ø 0.223 m pan wall)
  // =========================================================================
  const randEmber = createSeededRandom(20261128);
  const emberPositions = new Float32Array(EMBER_COUNT * 3);
  const emberSeeds = new Float32Array(EMBER_COUNT * 4);

  for (let i = 0; i < EMBER_COUNT; i++) {
    // Golden-angle & golden-ratio stratification keeps the mobile prefix [0..14) balanced in 360° & phase
    const theta = i * GOLDEN_ANGLE + (randEmber() - 0.5) * 0.35;
    const rad = Math.sqrt(randEmber()) * 0.058;
    emberPositions[i * 3] = Math.cos(theta) * rad;
    emberPositions[i * 3 + 1] = PAN_OIL_Y + 0.020 + randEmber() * 0.030;
    emberPositions[i * 3 + 2] = Math.sin(theta) * rad;

    emberSeeds[i * 4] = (i * GOLDEN_RATIO_CONJ + randEmber() * 0.12) % 1; // phase 0..1
    emberSeeds[i * 4 + 1] = 0.36 + randEmber() * 0.44; // buoyant cycles/sec (lingers visibly above plume)
    emberSeeds[i * 4 + 2] = 0.012 + randEmber() * 0.024; // contained convection spiral radius
    emberSeeds[i * 4 + 3] = 5.4 + randEmber() * 4.8; // delicate velocity-streaked micro-ember size
  }

  const emberGeo = trackGeo(new THREE.BufferGeometry());
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPositions, 3));
  emberGeo.setAttribute("aSeed", new THREE.BufferAttribute(emberSeeds, 4));
  emberGeo.setDrawRange(0, isMobileViewport ? EMBER_COUNT_MOBILE : EMBER_COUNT);

  const emberUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
    uPixelRatio: { value: Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2) },
    uReducedMotion: { value: 0 },
    uCeilingY: { value: 1.0 },
    uBlanketSeal: { value: 0 },
    uEmberQuench: { value: 1.0 },
  };
  const emberMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: emberUniforms,
      vertexShader: EMBER_VERTEX_SHADER,
      fragmentShader: EMBER_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.name = "Rising_Ember_Sparks";
  emberPoints.frustumCulled = false;
  emberPoints.renderOrder = 5;
  group.add(emberPoints);

  // =========================================================================
  // 4B. BACKLIT TRANSLUCENT SMOKE CURLS ABOVE FLAME TIPS (28 desktop / 10 mobile)
  //     Shares consolidated VAPOR_PLUME Program 4/6 with all steam/vapor layers
  // =========================================================================
  const randGrease = createSeededRandom(31415927);
  const greaseBaseQuad = new THREE.PlaneGeometry(1, 1);
  const greaseSmokeGeo = trackGeo(new THREE.InstancedBufferGeometry());
  greaseSmokeGeo.index = greaseBaseQuad.index;
  greaseSmokeGeo.setAttribute("position", greaseBaseQuad.attributes.position);
  greaseSmokeGeo.setAttribute("uv", greaseBaseQuad.attributes.uv);
  greaseSmokeGeo.instanceCount = isMobileViewport ? GREASE_SMOKE_COUNT_MOBILE : GREASE_SMOKE_COUNT;
  greaseBaseQuad.dispose();

  const greaseOrigins = new Float32Array(GREASE_SMOKE_COUNT * 3);
  const greaseVelocities = new Float32Array(GREASE_SMOKE_COUNT * 3);
  const greaseParams = new Float32Array(GREASE_SMOKE_COUNT * 4);
  const greaseSpins = new Float32Array(GREASE_SMOKE_COUNT * 3);

  for (let i = 0; i < GREASE_SMOKE_COUNT; i++) {
    const theta = i * GOLDEN_ANGLE + (randGrease() - 0.5) * 0.35;
    const rad = 0.008 + Math.sqrt(randGrease()) * 0.036;
    greaseOrigins[i * 3] = Math.cos(theta) * rad;
    greaseOrigins[i * 3 + 1] = PAN_RIM_Y + 0.045 + randGrease() * 0.032;
    greaseOrigins[i * 3 + 2] = Math.sin(theta) * rad;

    greaseVelocities[i * 3] = (randGrease() - 0.5) * 0.022;
    greaseVelocities[i * 3 + 1] = 0.12 + randGrease() * 0.075;
    greaseVelocities[i * 3 + 2] = (randGrease() - 0.5) * 0.022;

    greaseParams[i * 4] = (i * GOLDEN_RATIO_CONJ + randGrease() * 0.06) % 1; // phase
    greaseParams[i * 4 + 1] = 0.34 + randGrease() * 0.18; // cycle rate
    greaseParams[i * 4 + 2] = 0.026 + randGrease() * 0.015; // start wisp size
    greaseParams[i * 4 + 3] = 0.078 + randGrease() * 0.038; // expanded curl size

    greaseSpins[i * 3] = (randGrease() - 0.5) * 0.7;
    greaseSpins[i * 3 + 1] = (randGrease() - 0.5) * 0.65;
    greaseSpins[i * 3 + 2] = randGrease();
  }

  greaseSmokeGeo.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(greaseOrigins, 3));
  greaseSmokeGeo.setAttribute("aVelocity", new THREE.InstancedBufferAttribute(greaseVelocities, 3));
  greaseSmokeGeo.setAttribute("aParams", new THREE.InstancedBufferAttribute(greaseParams, 4));
  greaseSmokeGeo.setAttribute("aSpin", new THREE.InstancedBufferAttribute(greaseSpins, 3));

  const greaseSmokeUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uSteamAge: { value: 0 },
    uStrength: { value: 0 },
    uReducedMotion: { value: 0 },
    uBurstMode: { value: 0.0 },
    uPeakAlpha: { value: isMobileViewport ? 0.15 : 0.12 },
    uAspect: { value: new THREE.Vector2(0.56, 1.65) },
    uMotionParams: { value: new THREE.Vector4(0.0, 0.020, 5.8, 1.8) },
    uClipRange: { value: new THREE.Vector4(PAN_RIM_Y + 0.048, PAN_RIM_Y + 0.092, 1.0, 1.0) },
    uCurlRange: { value: new THREE.Vector2(0.24, 0.82) },
    uWarmTint: { value: 0.92 },
    uBaseColor: { value: new THREE.Color(0.24, 0.26, 0.30) },
    uBrightColor: { value: new THREE.Color(0.54, 0.57, 0.62) },
    uWarmColor: { value: new THREE.Color(1.22, 0.52, 0.14) },
    uFilamentMix: { value: 0.28 },
  };
  const greaseSmokeMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: greaseSmokeUniforms,
      vertexShader: VAPOR_PLUME_VERTEX_SHADER,
      fragmentShader: VAPOR_PLUME_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const greaseSmokeMesh = new THREE.Mesh(greaseSmokeGeo, greaseSmokeMat);
  greaseSmokeMesh.name = "Active_Grease_Smoke_Tendrils";
  greaseSmokeMesh.frustumCulled = false;
  greaseSmokeMesh.visible = false;
  greaseSmokeMesh.renderOrder = 5;
  group.add(greaseSmokeMesh);

  // Subtle thermal convection heat-shimmer veil above active flame plume (Program 3/6; desktop only)
  const heatShimmerUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uReducedMotion: { value: 0 },
    uCeilingY: { value: 1.0 },
    uCoolMode: { value: 0.0 },
  };
  const heatShimmerMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: heatShimmerUniforms,
      vertexShader: HEAT_SHIMMER_VERTEX_SHADER,
      fragmentShader: HEAT_SHIMMER_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const heatShimmerGeo = trackGeo(createHeatShimmerGeometry());
  const heatShimmerMesh = new THREE.Mesh(heatShimmerGeo, heatShimmerMat);
  heatShimmerMesh.name = "Fire_Heat_Shimmer";
  heatShimmerMesh.position.set(0, PAN_RIM_Y + 0.052, 0);
  heatShimmerMesh.visible = false;
  heatShimmerMesh.renderOrder = 5;
  group.add(heatShimmerMesh);

  return {
    emberGeo,
    emberUniforms,
    emberPoints,
    greaseSmokeGeo,
    greaseSmokeUniforms,
    greaseSmokeMesh,
    heatShimmerUniforms,
    heatShimmerMesh,
  };
}

function buildSteamAndCoolingPhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
) {
  const { isMobileViewport, trackGeo, trackMat } = tracker;
  const { flameNoiseTex } = textures;

  // =========================================================================
  // 6. RIM-HUGGING VAPOR CURLS (24 desktop / 10 mobile, rad 0.095..0.125, y 0.032..0.058, alpha 0.34)
  //    + SLOW CONTINUOUS POST-SMOTHER WISP (22 desktop / 8 mobile)
  // =========================================================================
  const randSteam = createSeededRandom(98765431);
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const steamGeo = trackGeo(new THREE.InstancedBufferGeometry());
  steamGeo.index = baseQuad.index;
  steamGeo.setAttribute("position", baseQuad.attributes.position);
  steamGeo.setAttribute("uv", baseQuad.attributes.uv);
  steamGeo.instanceCount = isMobileViewport ? STEAM_COUNT_MOBILE : STEAM_COUNT;
  baseQuad.dispose();

  const steamOrigins = new Float32Array(STEAM_COUNT * 3);
  const steamVelocities = new Float32Array(STEAM_COUNT * 3);
  const steamParams = new Float32Array(STEAM_COUNT * 4);
  const steamSpins = new Float32Array(STEAM_COUNT * 3);

  for (let i = 0; i < STEAM_COUNT; i++) {
    const theta = i * GOLDEN_ANGLE + (randSteam() - 0.5) * 0.24;
    const rad = 0.098 + randSteam() * 0.028; // 0.098..0.126 m hugging the rolled stainless skillet rim
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    steamOrigins[i * 3] = cosT * rad;
    steamOrigins[i * 3 + 1] = 0.040 + randSteam() * 0.024; // 0.040..0.064 m upper skillet rim seam
    steamOrigins[i * 3 + 2] = sinT * rad;

    const radialOut = 0.022 + randSteam() * 0.020; // 0.022..0.042 m crisp rim-vent outward curl
    steamVelocities[i * 3] = cosT * radialOut + (randSteam() - 0.5) * 0.012;
    steamVelocities[i * 3 + 1] = 0.13 + randSteam() * 0.08; // 0.13..0.21 m/s buoyant cooling steam rise
    steamVelocities[i * 3 + 2] = sinT * radialOut + (randSteam() - 0.5) * 0.012;

    const delay = randSteam() * 0.34;
    const lifetime = Math.min(STEAM_DURATION - delay, 1.85 + randSteam() * 0.55);
    steamParams[i * 4] = delay;
    steamParams[i * 4 + 1] = lifetime;
    steamParams[i * 4 + 2] = 0.032 + randSteam() * 0.016; // crisp slender emerging rim wisp (m)
    steamParams[i * 4 + 3] = 0.098 + randSteam() * 0.040; // airy curled cooling steam plume (m)

    steamSpins[i * 3] = (randSteam() - 0.5) * 0.6;
    steamSpins[i * 3 + 1] = (randSteam() - 0.5) * 0.7;
    steamSpins[i * 3 + 2] = randSteam();
  }

  steamGeo.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(steamOrigins, 3));
  steamGeo.setAttribute("aVelocity", new THREE.InstancedBufferAttribute(steamVelocities, 3));
  steamGeo.setAttribute("aParams", new THREE.InstancedBufferAttribute(steamParams, 4));
  steamGeo.setAttribute("aSpin", new THREE.InstancedBufferAttribute(steamSpins, 3));

  const steamUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uSteamAge: { value: STEAM_DURATION + 1 },
    uStrength: { value: 1.0 },
    uReducedMotion: { value: 0 },
    uBurstMode: { value: 1.0 },
    uPeakAlpha: { value: isMobileViewport ? 0.31 : 0.27 },
    uAspect: { value: new THREE.Vector2(0.68, 1.72) },
    uMotionParams: { value: new THREE.Vector4(2.15, 0.016, 5.2, 1.0) },
    uClipRange: { value: new THREE.Vector4(0, 0, 1.0, 0.0) },
    uCurlRange: { value: new THREE.Vector2(0.24, 0.78) },
    // Strictly crisp cool-white cooling steam with ZERO warm orange/yellow fire tint
    uWarmTint: { value: 0.0 },
    uBaseColor: { value: new THREE.Color(0.76, 0.81, 0.86) },
    uBrightColor: { value: new THREE.Color(0.93, 0.96, 0.99) },
    uWarmColor: { value: new THREE.Color(0.84, 0.88, 0.93) },
    uFilamentMix: { value: 0.82 },
  };
  const steamMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: steamUniforms,
      vertexShader: VAPOR_PLUME_VERTEX_SHADER,
      fragmentShader: VAPOR_PLUME_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const steamMesh = new THREE.Mesh(steamGeo, steamMat);
  steamMesh.name = "Smother_Steam_Puffs";
  steamMesh.frustumCulled = false;
  steamMesh.visible = false;
  steamMesh.renderOrder = 6;
  group.add(steamMesh);

  // Soft translucent white-silver cooling steam wisps rising gently around the perimeter seam
  // of the draped 14x14" fiberglass blanket during the Newton's-law cool-down window (482°C -> 68°C)
  const randWisp = createSeededRandom(77335511);
  const wispBaseQuad = new THREE.PlaneGeometry(1, 1);
  const postSmotherWispGeo = trackGeo(new THREE.InstancedBufferGeometry());
  postSmotherWispGeo.index = wispBaseQuad.index;
  postSmotherWispGeo.setAttribute("position", wispBaseQuad.attributes.position);
  postSmotherWispGeo.setAttribute("uv", wispBaseQuad.attributes.uv);
  postSmotherWispGeo.instanceCount = isMobileViewport
    ? POST_SMOTHER_WISP_COUNT_MOBILE
    : POST_SMOTHER_WISP_COUNT;
  wispBaseQuad.dispose();

  const wispOrigins = new Float32Array(POST_SMOTHER_WISP_COUNT * 3);
  const wispVelocities = new Float32Array(POST_SMOTHER_WISP_COUNT * 3);
  const wispParams = new Float32Array(POST_SMOTHER_WISP_COUNT * 4);
  const wispSpins = new Float32Array(POST_SMOTHER_WISP_COUNT * 3);

  // Handle neck azimuth in rig-local XZ: handleArm points along (cos(-2.48), -sin(-2.48)) => atan2(+0.614, -0.789) ~= 2.48 rad
  const handleGapAzimuth = Math.atan2(-Math.sin(HANDLE_ANGLE), Math.cos(HANDLE_ANGLE));
  for (let i = 0; i < POST_SMOTHER_WISP_COUNT; i++) {
    // Golden-angle stratified distribution balanced across both mobile [0..10) and desktop [0..30):
    // ~78% escape crisply from the 360° skillet rim seam & handle-neck vent under the fiberglass hem;
    // ~22% curl smoothly off the warm blanket crown & shoulder pleats so wisps read cohesively across the pan.
    const isCrownWisp = i % 4 === 1;
    const nearHandleGap = !isCrownWisp && i % 5 === 0;
    const tPrimary = (i * GOLDEN_RATIO_CONJ) % 1;
    const theta = nearHandleGap
      ? handleGapAzimuth + (tPrimary - 0.5) * 0.96 + (randWisp() - 0.5) * 0.14
      : i * GOLDEN_ANGLE + (randWisp() - 0.5) * 0.22;
    const pleatMod = Math.cos(theta * 4 + Math.PI * 0.25) * 0.0065;
    const rad = isCrownWisp
      ? 0.028 + Math.sqrt(randWisp()) * 0.056
      : 0.104 + pleatMod + randWisp() * 0.021;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    wispOrigins[i * 3] = cosT * rad;
    wispOrigins[i * 3 + 1] = isCrownWisp
      ? 0.074 + randWisp() * 0.010
      : 0.044 + randWisp() * 0.018;
    wispOrigins[i * 3 + 2] = sinT * rad;

    const radialOut = isCrownWisp
      ? 0.009 + randWisp() * 0.012
      : 0.024 + randWisp() * 0.018; // Crisp outward rim-seam curl before rising into hood draft
    // Subtle asymmetric kitchen exhaust hood draft (+0.009 X, +0.007 Z) curls rising wisps naturally
    wispVelocities[i * 3] = cosT * radialOut + 0.009 + (randWisp() - 0.5) * 0.014;
    wispVelocities[i * 3 + 1] = (isCrownWisp ? 0.118 : 0.140) + randWisp() * 0.068; // Crisp buoyant white steam rise
    wispVelocities[i * 3 + 2] = sinT * radialOut + 0.007 + (randWisp() - 0.5) * 0.014;

    wispParams[i * 4] = (i * GOLDEN_RATIO_CONJ + randWisp() * 0.05) % 1;
    wispParams[i * 4 + 1] = 0.17 + randWisp() * 0.08; // graceful rising cooling steam cadence
    wispParams[i * 4 + 2] = 0.026 + randWisp() * 0.014; // slender crisp emerging white wisp (zero foggy blobs)
    wispParams[i * 4 + 3] = 0.088 + randWisp() * 0.034; // silky diffusing translucent white cooling ribbon

    wispSpins[i * 3] = (randWisp() - 0.5) * 0.42;
    wispSpins[i * 3 + 1] = (randWisp() - 0.5) * 0.30;
    wispSpins[i * 3 + 2] = randWisp();
  }

  postSmotherWispGeo.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(wispOrigins, 3));
  postSmotherWispGeo.setAttribute("aVelocity", new THREE.InstancedBufferAttribute(wispVelocities, 3));
  postSmotherWispGeo.setAttribute("aParams", new THREE.InstancedBufferAttribute(wispParams, 4));
  postSmotherWispGeo.setAttribute("aSpin", new THREE.InstancedBufferAttribute(wispSpins, 3));

  const postSmotherWispUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uSteamAge: { value: 0 },
    uStrength: { value: 0 },
    uReducedMotion: { value: 0 },
    uBurstMode: { value: 0.0 },
    uPeakAlpha: { value: isMobileViewport ? 0.30 : 0.26 },
    uAspect: { value: new THREE.Vector2(0.64, 1.80) },
    uMotionParams: { value: new THREE.Vector4(2.15, 0.028, 5.4, 1.35) },
    uClipRange: { value: new THREE.Vector4(0, 0, 1.0, 0.0) },
    uCurlRange: { value: new THREE.Vector2(0.24, 0.78) },
    // Strictly crisp cool-white cooling steam with ZERO warm orange/yellow/bright fire pixels
    uWarmTint: { value: 0.0 },
    uBaseColor: { value: new THREE.Color(0.80, 0.85, 0.90) },
    uBrightColor: { value: new THREE.Color(0.95, 0.97, 1.00) },
    uWarmColor: { value: new THREE.Color(0.86, 0.90, 0.94) },
    uFilamentMix: { value: 0.84 },
  };
  const postSmotherWispMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: postSmotherWispUniforms,
      vertexShader: VAPOR_PLUME_VERTEX_SHADER,
      fragmentShader: VAPOR_PLUME_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const postSmotherWispMesh = new THREE.Mesh(postSmotherWispGeo, postSmotherWispMat);
  postSmotherWispMesh.name = "PostSmother_Continuous_VaporWisp";
  postSmotherWispMesh.frustumCulled = false;
  postSmotherWispMesh.visible = false;
  postSmotherWispMesh.renderOrder = 6;
  group.add(postSmotherWispMesh);

  // Delicate low-alpha cool neutral-silver perimeter-seam heat-shimmer rising around the draped
  // 14x14" blanket during the 482°C -> 68°C cool-down (reuses Program 3/6; desktop only; NormalBlending)
  const postSmotherShimmerUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uReducedMotion: { value: 0 },
    uCeilingY: { value: 1.0 },
    uCoolMode: { value: 1.0 },
  };
  const postSmotherShimmerMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: postSmotherShimmerUniforms,
      vertexShader: HEAT_SHIMMER_VERTEX_SHADER,
      fragmentShader: HEAT_SHIMMER_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const postSmotherShimmerGeo = trackGeo(createPostSmotherShimmerGeometry());
  const postSmotherShimmerMesh = new THREE.Mesh(postSmotherShimmerGeo, postSmotherShimmerMat);
  postSmotherShimmerMesh.name = "PostSmother_Perimeter_HeatShimmer";
  postSmotherShimmerMesh.position.set(0, 0.042, 0);
  postSmotherShimmerMesh.visible = false;
  postSmotherShimmerMesh.renderOrder = 6;
  group.add(postSmotherShimmerMesh);

  // =========================================================================
  // 6A. GLOWING INDUCTION ZONE THERMAL RING + POST-SMOTHER PAN-OIL PERIMETER EMBER
  //     Both share consolidated THERMAL_GLOW Program 5/6 (modes 2 & 3 -> 0 extra GLSL links)
  // =========================================================================
  const coolEmberUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uIntensity: { value: 0.0 },
    uCoolProgress: { value: 1.0 },
    uTime: { value: 0 },
    uReducedMotion: { value: 0 },
    uNormalLift: { value: 0 },
    uGlowMode: { value: 2.0 },
  };
  const coolEmberMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: coolEmberUniforms,
      vertexShader: THERMAL_GLOW_VERTEX_SHADER,
      fragmentShader: THERMAL_GLOW_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    }),
  );
  const coolEmberGeo = trackGeo(new THREE.CircleGeometry(GLASS_RADIUS + 0.012, 64));
  const coolEmberMesh = new THREE.Mesh(coolEmberGeo, coolEmberMat);
  coolEmberMesh.name = "PostSmother_Cooling_EmberRing";
  coolEmberMesh.rotation.x = -Math.PI / 2;
  coolEmberMesh.position.y = GLASS_TOP_Y + 0.00045;
  coolEmberMesh.visible = false;
  coolEmberMesh.renderOrder = 4;
  group.add(coolEmberMesh);

  // Subtle glowing pan-oil ember fade peeking softly beneath the fiberglass blanket perimeter hem
  const panPerimeterEmberUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uIntensity: { value: 0.0 },
    uCoolProgress: { value: 1.0 },
    uTime: { value: 0 },
    uReducedMotion: { value: 0 },
    uNormalLift: { value: 0 },
    uGlowMode: { value: 3.0 },
  };
  const panPerimeterEmberMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: panPerimeterEmberUniforms,
      vertexShader: THERMAL_GLOW_VERTEX_SHADER,
      fragmentShader: THERMAL_GLOW_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    }),
  );
  const panPerimeterEmberGeo = trackGeo(createPanPerimeterEmberGeometry());
  const panPerimeterEmberMesh = new THREE.Mesh(panPerimeterEmberGeo, panPerimeterEmberMat);
  panPerimeterEmberMesh.name = "PostSmother_PanOil_PerimeterEmber";
  panPerimeterEmberMesh.visible = false;
  panPerimeterEmberMesh.renderOrder = 5;
  group.add(panPerimeterEmberMesh);

  return {
    steamGeo,
    steamUniforms,
    steamMesh,
    postSmotherWispGeo,
    postSmotherWispUniforms,
    postSmotherWispMesh,
    postSmotherShimmerUniforms,
    postSmotherShimmerMesh,
    coolEmberUniforms,
    coolEmberMesh,
    panPerimeterEmberUniforms,
    panPerimeterEmberMesh,
  };
}

function buildBoilingSteamPhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
) {
  const { isMobileViewport, trackGeo, trackMat } = tracker;
  const { flameNoiseTex } = textures;

  // =========================================================================
  // 6B. CONTINUOUS GENTLE BOILING WATER STEAM PLUME (`steam_plume` 95 C: 28 desktop / 10 mobile)
  // =========================================================================
  const randBoil = createSeededRandom(44556677);
  const boilBaseQuad = new THREE.PlaneGeometry(1, 1);
  const boilSteamGeo = trackGeo(new THREE.InstancedBufferGeometry());
  boilSteamGeo.index = boilBaseQuad.index;
  boilSteamGeo.setAttribute("position", boilBaseQuad.attributes.position);
  boilSteamGeo.setAttribute("uv", boilBaseQuad.attributes.uv);
  boilSteamGeo.instanceCount = isMobileViewport ? BOILING_STEAM_COUNT_MOBILE : BOILING_STEAM_COUNT;
  boilBaseQuad.dispose();

  const boilOrigins = new Float32Array(BOILING_STEAM_COUNT * 3);
  const boilVelocities = new Float32Array(BOILING_STEAM_COUNT * 3);
  const boilParams = new Float32Array(BOILING_STEAM_COUNT * 4);
  const boilSpins = new Float32Array(BOILING_STEAM_COUNT * 3);

  for (let i = 0; i < BOILING_STEAM_COUNT; i++) {
    const theta = i * GOLDEN_ANGLE + (randBoil() - 0.5) * 0.35;
    const rad = Math.sqrt(randBoil()) * 0.056;
    boilOrigins[i * 3] = Math.cos(theta) * rad;
    boilOrigins[i * 3 + 1] = PAN_OIL_Y + 0.006 + randBoil() * 0.01;
    boilOrigins[i * 3 + 2] = Math.sin(theta) * rad;

    boilVelocities[i * 3] = (randBoil() - 0.5) * 0.030;
    boilVelocities[i * 3 + 1] = 0.175 + randBoil() * 0.095;
    boilVelocities[i * 3 + 2] = (randBoil() - 0.5) * 0.030;

    boilParams[i * 4] = (i * GOLDEN_RATIO_CONJ + randBoil() * 0.06) % 1; // phase
    boilParams[i * 4 + 1] = 0.34 + randBoil() * 0.16; // gentle cycle rate
    boilParams[i * 4 + 2] = 0.034 + randBoil() * 0.018; // start size
    boilParams[i * 4 + 3] = 0.122 + randBoil() * 0.052; // expanded wisp size

    boilSpins[i * 3] = randBoil() * Math.PI * 2;
    boilSpins[i * 3 + 1] = (randBoil() - 0.5) * 0.65;
    boilSpins[i * 3 + 2] = randBoil();
  }

  boilSteamGeo.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(boilOrigins, 3));
  boilSteamGeo.setAttribute("aVelocity", new THREE.InstancedBufferAttribute(boilVelocities, 3));
  boilSteamGeo.setAttribute("aParams", new THREE.InstancedBufferAttribute(boilParams, 4));
  boilSteamGeo.setAttribute("aSpin", new THREE.InstancedBufferAttribute(boilSpins, 3));

  const boilingSteamUniforms = {
    uNoiseTex: { value: flameNoiseTex as THREE.Texture | null },
    uTime: { value: 0 },
    uSteamAge: { value: 0 },
    uStrength: { value: 0 },
    uReducedMotion: { value: 0 },
    uBurstMode: { value: 0.0 },
    uPeakAlpha: { value: isMobileViewport ? 0.36 : 0.31 },
    uAspect: { value: new THREE.Vector2(0.76, 1.62) },
    uMotionParams: { value: new THREE.Vector4(2.2, 0.017, 4.8, 1.35) },
    uClipRange: { value: new THREE.Vector4(0, 0, 1.0, 0.0) },
    uCurlRange: { value: new THREE.Vector2(0.20, 0.80) },
    uWarmTint: { value: 0.0 },
    uBaseColor: { value: new THREE.Color(0.72, 0.80, 0.89) },
    uBrightColor: { value: new THREE.Color(0.90, 0.95, 0.99) },
    uWarmColor: { value: new THREE.Color(0.84, 0.90, 0.96) },
    uFilamentMix: { value: 0.66 },
  };
  const boilingSteamMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: boilingSteamUniforms,
      vertexShader: VAPOR_PLUME_VERTEX_SHADER,
      fragmentShader: VAPOR_PLUME_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const boilingSteamMesh = new THREE.Mesh(boilSteamGeo, boilingSteamMat);
  boilingSteamMesh.name = "Boiling_Water_Steam_Plume";
  boilingSteamMesh.frustumCulled = false;
  boilingSteamMesh.visible = false;
  boilingSteamMesh.renderOrder = 6;
  group.add(boilingSteamMesh);

  return {
    boilSteamGeo,
    boilingSteamUniforms,
    boilingSteamMesh,
  };
}

function buildClothPhase(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
  blanketMaterial: THREE.MeshStandardMaterial,
  coolEmberUniforms: ReturnType<typeof buildSteamAndCoolingPhase>["coolEmberUniforms"],
) {
  const { blanketSegments, trackGeo, trackMat } = tracker;
  const { pullTabTex, pullTabNormalTex } = textures;

  // =========================================================================
  // 7. VERLET-DRAPED 14x14" DEPLOYED FIRE BLANKET (3.6 mm closed 3D extruded cloth shell, 300 steps pre-warmed)
  // =========================================================================
  const clothMidGeo = trackGeo(
    new THREE.PlaneGeometry(BLANKET_SIZE, BLANKET_SIZE, blanketSegments, blanketSegments),
  );
  clothMidGeo.rotateX(-Math.PI / 2);

  const midPosAttr = clothMidGeo.attributes.position as THREE.BufferAttribute;
  const midUvAttr = clothMidGeo.attributes.uv as THREE.BufferAttribute;
  const vertexCount = midPosAttr.count;
  const maxHalf = BLANKET_SIZE * 0.5;

  for (let i = 0; i < vertexCount; i++) {
    const x = midPosAttr.getX(i);
    const z = midPosAttr.getZ(i);

    // Orient blanket UVs so "PYRO · 14×14″ EN 1869" reads right-side-up left-to-right
    // cleanly centered on the 45°-rotated front skirt face facing the -135° hero camera
    const uOriented = (z + maxHalf) / BLANKET_SIZE;
    const vOriented = (x + maxHalf) / BLANKET_SIZE;
    midUvAttr.setXY(i, uOriented, vOriented);
  }
  midUvAttr.needsUpdate = true;

  const { geo: blanketGeo, rimGridIndices } = createExtrudedClothShellGeometry(
    blanketSegments,
    midUvAttr,
  );
  trackGeo(blanketGeo);

  const clothSim = createBlanketClothSim(BLANKET_SIZE, blanketSegments);
  clothSim.resetOverhead(CLOTH_LIFT_Y);
  clothSim.writeToGeometry(clothMidGeo);
  syncExtrudedClothShell(
    clothMidGeo,
    blanketGeo,
    rimGridIndices,
    blanketSegments,
    CLOTH_HALF_THICKNESS,
  );

  const blanketPos = blanketGeo.attributes.position as THREE.BufferAttribute;
  const blanketNorm = blanketGeo.attributes.normal as THREE.BufferAttribute;

  const writeClothToShell = () => {
    clothSim.writeToGeometry(clothMidGeo);
    syncExtrudedClothShell(
      clothMidGeo,
      blanketGeo,
      rimGridIndices,
      blanketSegments,
      CLOTH_HALF_THICKNESS,
    );
  };

  const blanketGroup = new THREE.Group();
  blanketGroup.name = "Deployed_FireBlanket_Group";
  blanketGroup.visible = false;
  group.add(blanketGroup);

  const blanketMesh = new THREE.Mesh(blanketGeo, blanketMaterial);
  blanketMesh.name = "Deployed_FireBlanket_Cloth";
  blanketMesh.castShadow = true;
  blanketMesh.receiveShadow = true;
  blanketGroup.add(blanketMesh);

  // Delicate AdditiveBlending weave-modulated residual ember glow (shares consolidated THERMAL_GLOW Program 5/6 mode 4)
  const thermalHeatSoakMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uNoiseTex: coolEmberUniforms.uNoiseTex,
        uIntensity: { value: 1.0 },
        uCoolProgress: coolEmberUniforms.uCoolProgress,
        uTime: coolEmberUniforms.uTime,
        uReducedMotion: coolEmberUniforms.uReducedMotion,
        uNormalLift: { value: 0.0009 },
        uGlowMode: { value: 4.0 },
      },
      vertexShader: THERMAL_GLOW_VERTEX_SHADER,
      fragmentShader: THERMAL_GLOW_FRAGMENT_SHADER,
      transparent: true,
      premultipliedAlpha: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  // Restrict thermalHeatSoakMesh strictly to top cloth surface (0..segments*segments*6) via shared-attribute wrapper
  const thermalHeatSoakGeo = trackGeo(new THREE.BufferGeometry());
  thermalHeatSoakGeo.setAttribute("position", blanketGeo.attributes.position);
  thermalHeatSoakGeo.setAttribute("normal", blanketGeo.attributes.normal);
  thermalHeatSoakGeo.setAttribute("uv", blanketGeo.attributes.uv);
  thermalHeatSoakGeo.setIndex(blanketGeo.getIndex());
  thermalHeatSoakGeo.setDrawRange(0, blanketSegments * blanketSegments * 6);

  const thermalHeatSoakMesh = new THREE.Mesh(thermalHeatSoakGeo, thermalHeatSoakMat);
  thermalHeatSoakMesh.name = "PostSmother_Blanket_ThermalHeatSoak";
  thermalHeatSoakMesh.frustumCulled = false;
  thermalHeatSoakMesh.visible = false;
  thermalHeatSoakMesh.renderOrder = 5;
  blanketGroup.add(thermalHeatSoakMesh);

  // Two wide (24 mm) deeply ribbed crimson quick-pull tab straps with 0.002 m physical strip thickness
  // anchored symmetrically across the camera-facing (-X, -Z) front rim quadrant (matching pyro-kitchen-3-smothered.png)
  const pullTabMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(pullTabTex ? "#ffffff" : "#c41b1e"),
      map: pullTabTex ?? null,
      normalMap: pullTabNormalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      metalness: 0.02,
      roughness: 0.78,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  interface DynamicPullTab {
    mesh: THREE.Mesh;
    geo: THREE.BufferGeometry;
    posAttr: THREE.BufferAttribute;
    corner: "frontLeft" | "frontRight";
    targetAzimuth: number;
    anchorVertexIndex: number;
    anchorInnerIndex: number;
    hemVertexIndex: number;
  }

  const clothCols = blanketSegments + 1;
  // Dynamically select left & right front hem vertices symmetrically at ±52° around the
  // camera-facing front normal (-0.78, -0.63) high on the curved outer skillet shoulders
  // (ay ~= 0.044 m) so BOTH full 38-42 mm ribbed crimson straps hang steeply down the outer
  // flanks framing the wide chrome belly with <= 2.5 mm grounded run (zero flippers).
  const FRONT_NORMAL_AZIMUTH = Math.atan2(-0.63, -0.78);
  const PULL_TAB_AZIMUTH_SPREAD = (52 * Math.PI) / 180;

  const findHemAnchorByAzimuth = (
    targetAzimuth: number,
  ): { anchorIdx: number; innerIdx: number; hemIdx: number } => {
    let bestIx = 0;
    let bestIz = 0;
    let bestDiff = Infinity;

    for (let iz = 0; iz <= blanketSegments; iz++) {
      for (let ix = 0; ix <= blanketSegments; ix++) {
        if (ix !== 0 && ix !== blanketSegments && iz !== 0 && iz !== blanketSegments) {
          continue;
        }
        const idx = iz * clothCols + ix;
        const x = blanketPos.getX(idx);
        const z = blanketPos.getZ(idx);
        const az = Math.atan2(z, x);
        const diff = Math.abs(Math.atan2(Math.sin(az - targetAzimuth), Math.cos(az - targetAzimuth)));
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIx = ix;
          bestIz = iz;
        }
      }
    }

    const hemIdx = bestIz * clothCols + bestIx;
    const innerIx =
      bestIx === 0
        ? Math.min(blanketSegments, 2)
        : bestIx === blanketSegments
          ? Math.max(0, blanketSegments - 2)
          : bestIx;
    const innerIz =
      bestIz === 0
        ? Math.min(blanketSegments, 2)
        : bestIz === blanketSegments
          ? Math.max(0, blanketSegments - 2)
          : bestIz;
    return {
      anchorIdx: hemIdx,
      innerIdx: innerIz * clothCols + innerIx,
      hemIdx,
    };
  };

  // Symmetric pair at ±52° around the camera-facing front normal (-0.78, -0.63)
  const tabSpecs: readonly {
    name: string;
    corner: "frontLeft" | "frontRight";
    targetAzimuth: number;
  }[] = [
    {
      name: "Blanket_PullTab_Left",
      corner: "frontLeft",
      targetAzimuth: FRONT_NORMAL_AZIMUTH + PULL_TAB_AZIMUTH_SPREAD,
    },
    {
      name: "Blanket_PullTab_Right",
      corner: "frontRight",
      targetAzimuth: FRONT_NORMAL_AZIMUTH - PULL_TAB_AZIMUTH_SPREAD,
    },
  ];

  const pullTabs: DynamicPullTab[] = [];
  for (const spec of tabSpecs) {
    const tabGeo = trackGeo(createPullTabStripGeometry(PULL_TAB_SEGMENTS));
    const tabMesh = new THREE.Mesh(tabGeo, pullTabMat);
    tabMesh.name = spec.name;
    tabMesh.castShadow = true;
    tabMesh.receiveShadow = true;
    tabMesh.frustumCulled = false;
    blanketGroup.add(tabMesh);
    const { anchorIdx, innerIdx, hemIdx } = findHemAnchorByAzimuth(spec.targetAzimuth);
    pullTabs.push({
      mesh: tabMesh,
      geo: tabGeo,
      posAttr: tabGeo.attributes.position as THREE.BufferAttribute,
      corner: spec.corner,
      targetAzimuth: spec.targetAzimuth,
      anchorVertexIndex: anchorIdx,
      anchorInnerIndex: innerIdx,
      hemVertexIndex: hemIdx,
    });
  }
  return {
    clothMidGeo,
    blanketGeo,
    rimGridIndices,
    clothSim,
    blanketPos,
    blanketNorm,
    writeClothToShell,
    blanketGroup,
    thermalHeatSoakMat,
    thermalHeatSoakMesh,
    pullTabMat,
    pullTabs,
    findHemAnchorByAzimuth,
  };
}

function assembleFireCooktopRig(
  group: THREE.Group,
  tracker: FireRigResourceTracker,
  textures: FireRigTextures,
  cooktop: ReturnType<typeof buildCooktopDeckPhase>,
  skillet: ReturnType<typeof buildSkilletMeshPhase>,
  scenarioProps: ReturnType<typeof buildScenarioPropsPhase>,
  flameCore: ReturnType<typeof buildFlameCorePhase>,
  emberAndSmoke: ReturnType<typeof buildEmberAndSmokePhase>,
  steamAndCooling: ReturnType<typeof buildSteamAndCoolingPhase>,
  boilingSteam: ReturnType<typeof buildBoilingSteamPhase>,
  cloth: ReturnType<typeof buildClothPhase>,
  isDisposed: () => boolean,
  markDisposed: () => void,
): FireCooktopRig {
  let isMobileViewport = tracker.isMobileViewport;
  const { ownedGeometries, ownedMaterials, ownedTextures } = tracker;
  const { touchControlAtlasTex } = textures;
  const {
    flushFrameMat,
    crosshairMat,
    touchControlMat,
    skilletAoMat,
    floorCausticUniforms,
    floorCausticMesh,
    glassCausticMesh,
  } = cooktop;
  const {
    skilletExteriorMat,
    skilletHandleMat,
    panInteriorMat,
    oilMat,
    oilMesh,
    oilCausticsUniforms,
    oilCausticsMesh,
    simmerWaterUniforms,
    simmerWaterMesh,
  } = skillet;
  const {
    decoyPlateMat,
    plateAoMat,
    decoyPlateMesh,
    fryerBasketGroup,
    ensureFryerBasketBuilt,
  } = scenarioProps;
  const {
    flameUniforms,
    flameGeo,
    flameMesh,
    poolMesh,
    fireBloomMat,
    fireBloomSprite,
    usesExternalFlameLight,
    flameLight,
    flameLightBasePos,
    flameLightBaseColor,
    flameLightHotColor,
    flameLightEmberColor,
    syncFlameLightPosition,
  } = flameCore;
  const {
    emberGeo,
    emberUniforms,
    emberPoints,
    greaseSmokeGeo,
    greaseSmokeUniforms,
    greaseSmokeMesh,
    heatShimmerUniforms,
    heatShimmerMesh,
  } = emberAndSmoke;
  const {
    steamGeo,
    steamUniforms,
    steamMesh,
    postSmotherWispGeo,
    postSmotherWispUniforms,
    postSmotherWispMesh,
    postSmotherShimmerUniforms,
    postSmotherShimmerMesh,
    coolEmberUniforms,
    coolEmberMesh,
    panPerimeterEmberUniforms,
    panPerimeterEmberMesh,
  } = steamAndCooling;
  const {
    boilSteamGeo,
    boilingSteamUniforms,
    boilingSteamMesh,
  } = boilingSteam;
  const {
    clothSim,
    blanketPos,
    blanketNorm,
    writeClothToShell,
    blanketGroup,
    thermalHeatSoakMat,
    thermalHeatSoakMesh,
    pullTabMat,
    pullTabs,
    findHemAnchorByAzimuth,
  } = cloth;

  // ~45-keyframe cloth scrub cache (pos + normal + centerHeight) populated on forward drape
  // so backward and repeated timeline scrubbing runs at locked 120 fps with zero Verlet recompute
  interface ClothKeyframeSnapshot {
    pos: Float32Array;
    normal: Float32Array;
    centerHeight: number;
  }
  const cacheStepOfSlot = new Int32Array(CLOTH_CACHE_SLOTS);
  for (let k = 0; k < CLOTH_CACHE_SLOTS; k++) {
    cacheStepOfSlot[k] = Math.round((k / (CLOTH_CACHE_SLOTS - 1)) * CLOTH_TOTAL_STEPS);
  }
  const clothCache: (ClothKeyframeSnapshot | null)[] = new Array(CLOTH_CACHE_SLOTS).fill(null);
  const captureClothSlot = (slot: number) => {
    if (clothCache[slot]) return;
    clothCache[slot] = {
      pos: new Float32Array(blanketPos.array as Float32Array),
      normal: new Float32Array(blanketNorm.array as Float32Array),
      centerHeight: clothSim.getCenterHeight(),
    };
  };
  captureClothSlot(0);
  let highestCachedSlot = 0;
  let activeCenterHeight = clothSim.getCenterHeight();

  const applyCachedClothFrame = (progress: number): void => {
    const slotF = progress * (CLOTH_CACHE_SLOTS - 1);
    const lo = Math.min(highestCachedSlot, Math.floor(slotF));
    const hi = Math.min(highestCachedSlot, Math.ceil(slotF));
    const snapA = clothCache[lo];
    const snapB = clothCache[hi];
    if (!snapA) return;

    const posArr = blanketPos.array as Float32Array;
    const normArr = blanketNorm.array as Float32Array;

    if (!snapB || lo === hi) {
      posArr.set(snapA.pos);
      normArr.set(snapA.normal);
      activeCenterHeight = snapA.centerHeight;
    } else {
      const alpha = slotF - lo;
      const invAlpha = 1 - alpha;
      const aPos = snapA.pos;
      const bPos = snapB.pos;
      const aNorm = snapA.normal;
      const bNorm = snapB.normal;
      const len = posArr.length;
      for (let i = 0; i < len; i += 3) {
        posArr[i] = aPos[i] * invAlpha + bPos[i] * alpha;
        posArr[i + 1] = aPos[i + 1] * invAlpha + bPos[i + 1] * alpha;
        posArr[i + 2] = aPos[i + 2] * invAlpha + bPos[i + 2] * alpha;

        const nx = aNorm[i] * invAlpha + bNorm[i] * alpha;
        const ny = aNorm[i + 1] * invAlpha + bNorm[i + 1] * alpha;
        const nz = aNorm[i + 2] * invAlpha + bNorm[i + 2] * alpha;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen > 1e-6) {
          const invLen = 1 / nLen;
          normArr[i] = nx * invLen;
          normArr[i + 1] = ny * invLen;
          normArr[i + 2] = nz * invLen;
        } else {
          normArr[i] = 0;
          normArr[i + 1] = 1;
          normArr[i + 2] = 0;
        }
      }
      activeCenterHeight = snapA.centerHeight * invAlpha + snapB.centerHeight * alpha;
    }

    blanketPos.needsUpdate = true;
    blanketNorm.needsUpdate = true;
  };

  let settledTabAnchorsLocked = false;
  const resolveSettledPullTabAnchors = () => {
    for (const tab of pullTabs) {
      const { anchorIdx, innerIdx, hemIdx } = findHemAnchorByAzimuth(tab.targetAzimuth);
      tab.anchorVertexIndex = anchorIdx;
      tab.anchorInnerIndex = innerIdx;
      tab.hemVertexIndex = hemIdx;
    }
    settledTabAnchorsLocked = true;
  };

  // Internal animation & scenario state
  let disposed = isDisposed();
  let isVisible = false;
  let currentScenario: FireScenario = "fire";
  let currentZoneId = "cooktop";
  let drapeProgress = 0;
  let pendingDrapeProgress: number | null = null;
  let clothSimSteps = 0;
  let arcCenterYOffset = 0;
  let arcCenterZ = 0;
  let arcPitchX = 0;
  let steamAge = STEAM_DURATION + 1;
  let steamActive = false;
  let coolEmberAge = COOL_EMBER_DURATION + 1;
  let coolEmberActive = false;
  let smotherFrozen = false;
  let postSmotherAge = 0;
  let boilingPlumeSmooth = 0;
  let postSmotherWispSmooth = 0;
  let postSmotherShimmerSmooth = 0;
  let burnerHeatSmooth = 0.85;
  let inductionHeatSmooth = 0.72;
  let emberVisibleAllowed = true;
  let basePixelRatio = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
  let emberScale = 1.0;
  let showingResidualH = false;

  const crosshairCoolColor = new THREE.Color("#94a3b8");
  const crosshairWarmColor = new THREE.Color("#ffb472");
  const crosshairHotColor = new THREE.Color("#ff8438");

  const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

  const computeThermalCoolDecay = (ageSec: number): number => {
    // Strictly monotonic Newton cooling aligned with robotEyeCam.ts (482°C -> 68°C via exp(-0.65 * t))
    const safeAge = Math.max(0, ageSec);
    return Math.exp(-safeAge * 0.65);
  };

  const getPostSettleWispTaper = (): number => {
    // Strictly monotonic residual cooling vapor synchronized with the 482°C -> 68°C Newton cooling curve
    // (exp(-0.65 * t)), curling smoothly off the 14×14″ blanket before settling gently to zero.
    const safeAge = Math.max(0, postSmotherAge);
    const thermalNorm = computeThermalCoolDecay(safeAge);
    const vaporCurve = Math.pow(thermalNorm, 0.52);
    const tailFade = 1 - THREE.MathUtils.smoothstep(safeAge, 5.8, 9.6);
    return THREE.MathUtils.clamp(vaporCurve * tailFade, 0, 1);
  };

  const getPostSettleShimmerTaper = (): number => {
    // Delicate low-alpha cool perimeter heat-shimmer synchronized to Newton's-law cool-down (482°C -> 68°C)
    const safeAge = Math.max(0, postSmotherAge);
    const thermalNorm = computeThermalCoolDecay(safeAge);
    const shimmerCurve = Math.pow(thermalNorm, 0.62);
    const tailFade = 1 - THREE.MathUtils.smoothstep(safeAge, 4.8, 8.2);
    return THREE.MathUtils.clamp(shimmerCurve * tailFade, 0, 1);
  };

  // Shared bidirectional phase masks so forward/backward scroll scrubbing, setSmotherAge, and live update stay in lockstep
  const getDrapeCoolingSteamMask = (p: number): number => THREE.MathUtils.smoothstep(p, 0.52, 0.84);
  const getDrapeShimmerMask = (p: number): number => THREE.MathUtils.smoothstep(p, 0.55, 0.90);
  const getDrapePerimeterEmberMask = (p: number): number =>
    THREE.MathUtils.smoothstep(p, 0.46, 0.64) *
    THREE.MathUtils.lerp(1.0, 0.42, THREE.MathUtils.smoothstep(p, 0.66, 1.0));
  const getDrapeHeatSoakMask = (p: number): number => THREE.MathUtils.smoothstep(p, 0.50, 0.76);
  const getDrapeBurstSteamGate = (p: number): number => THREE.MathUtils.smoothstep(p, 0.18, 0.58);

  const syncInductionCrosshairGlow = (heat01: number) => {
    const clamped = THREE.MathUtils.clamp(heat01, 0, 1);
    if (clamped < 0.55) {
      crosshairMat.emissive.copy(crosshairCoolColor).lerp(crosshairWarmColor, clamped / 0.55);
    } else {
      crosshairMat.emissive.copy(crosshairWarmColor).lerp(crosshairHotColor, (clamped - 0.55) / 0.45);
    }
    crosshairMat.emissiveIntensity = THREE.MathUtils.lerp(0.10, 0.42, clamped);
  };

  const syncTouchControlMode = () => {
    const shouldShowResidual = drapeProgress > 0.85;
    if (shouldShowResidual === showingResidualH) return;
    showingResidualH = shouldShowResidual;
    if (touchControlAtlasTex) {
      // Top half (offset.y = 0.5) = active "9"; Bottom half (offset.y = 0.0) = residual "H"
      touchControlAtlasTex.offset.y = showingResidualH ? 0.0 : 0.5;
    }
  };

  let idlePrewarmHandle: number | null = null;
  let idlePrewarmIsRic = false;

  const cancelIdleClothPrewarm = () => {
    if (idlePrewarmHandle === null || typeof window === "undefined") {
      idlePrewarmHandle = null;
      idlePrewarmIsRic = false;
      return;
    }
    const win = window as Window & { cancelIdleCallback?: (id: number) => void };
    if (idlePrewarmIsRic && typeof win.cancelIdleCallback === "function") {
      win.cancelIdleCallback(idlePrewarmHandle);
    } else {
      window.clearTimeout(idlePrewarmHandle);
    }
    idlePrewarmHandle = null;
    idlePrewarmIsRic = false;
  };

  const isClothPrewarmed = (): boolean =>
    highestCachedSlot >= CLOTH_CACHE_SLOTS - 1 && clothSimSteps >= CLOTH_TOTAL_STEPS;

  /**
   * Advances Verlet cloth prewarm cache within a strict wall-clock time slice (<= 10 ms,
   * never monopolizing the main thread > 12 ms). Returns true once all 45 keyframes are ready.
   */
  const stepClothPrewarm = (budgetMs?: number): boolean => {
    if (disposed || isClothPrewarmed()) {
      cancelIdleClothPrewarm();
      return true;
    }

    const defaultBudget = isMobileViewport
      ? CLOTH_PREWARM_SLICE_MS_MOBILE
      : CLOTH_PREWARM_SLICE_MS_DESKTOP;
    const requestedBudget =
      typeof budgetMs === "number" && Number.isFinite(budgetMs) ? budgetMs : defaultBudget;
    const safeBudgetMs = Math.min(Math.max(requestedBudget, 1.0), CLOTH_PREWARM_HARD_CAP_MS);
    const maxSteps = isMobileViewport
      ? CLOTH_PREWARM_MAX_STEPS_MOBILE
      : CLOTH_PREWARM_MAX_STEPS_DESKTOP;

    const sliceStart = nowMs();
    let stepsDone = 0;

    while (clothSimSteps < CLOTH_TOTAL_STEPS && stepsDone < maxSteps) {
      if (stepsDone > 0) {
        const elapsedMs = nowMs() - sliceStart;
        const avgStepMs = elapsedMs / stepsDone;
        // Stop before starting a step predicted to exceed the slice budget or 9.5ms hard cap
        if (elapsedMs >= safeBudgetMs || elapsedMs + avgStepMs > CLOTH_PREWARM_HARD_CAP_MS) {
          break;
        }
      }
      clothSimSteps++;
      stepsDone++;
      clothSim.step(CLOTH_FIXED_DT, clothSimSteps / CLOTH_TOTAL_STEPS);

      while (
        highestCachedSlot + 1 < CLOTH_CACHE_SLOTS &&
        clothSimSteps >= cacheStepOfSlot[highestCachedSlot + 1]
      ) {
        writeClothToShell();
        highestCachedSlot++;
        captureClothSlot(highestCachedSlot);
      }

      if (nowMs() - sliceStart >= safeBudgetMs) {
        break;
      }
    }

    if (isClothPrewarmed()) {
      cancelIdleClothPrewarm();
      applyCachedClothFrame(mapDrapeToClothProgress(drapeProgress));
      applyBlanketArmArcPose(drapeProgress);
      if (blanketGroup.visible) {
        updatePullTabRibbons(drapeProgress);
        syncFlameCeiling();
      }
      return true;
    }

    return false;
  };

  const scheduleIdleClothPrewarm = (initialDelayMs = 0) => {
    if (
      disposed ||
      isClothPrewarmed() ||
      idlePrewarmHandle !== null ||
      typeof window === "undefined" ||
      (typeof document !== "undefined" && document.hidden)
    ) {
      return;
    }
    const win = window as Window & {
      requestIdleCallback?: (
        cb: (deadline: { timeRemaining: () => number; didTimeout: boolean }) => void,
        opts?: { timeout?: number },
      ) => number;
    };

    const runSlice = (budgetMs: number) => {
      idlePrewarmHandle = null;
      idlePrewarmIsRic = false;
      if (disposed || isClothPrewarmed()) return;
      if (typeof document !== "undefined" && document.hidden) return;
      if (!blanketGroup.visible) {
        stepClothPrewarm(budgetMs);
      }
      if (!disposed && !isClothPrewarmed() && !(typeof document !== "undefined" && document.hidden)) {
        scheduleIdleClothPrewarm(0);
      }
    };

    if (initialDelayMs <= 0 && typeof win.requestIdleCallback === "function") {
      idlePrewarmIsRic = true;
      idlePrewarmHandle = win.requestIdleCallback(
        (deadline) => {
          const remaining = Math.max(0, deadline.timeRemaining() - 2);
          const cap = isMobileViewport
            ? CLOTH_PREWARM_SLICE_MS_MOBILE
            : CLOTH_PREWARM_SLICE_MS_DESKTOP;
          runSlice(Math.min(Math.max(remaining, 1.5), cap));
        },
        { timeout: 140 },
      );
    } else {
      idlePrewarmIsRic = false;
      idlePrewarmHandle = window.setTimeout(
        () => {
          const cap = isMobileViewport
            ? CLOTH_PREWARM_SLICE_MS_MOBILE
            : CLOTH_PREWARM_SLICE_MS_DESKTOP;
          runSlice(cap);
        },
        initialDelayMs > 0 ? initialDelayMs : 32,
      );
    }
  };

  const handleClothPrewarmVisibility = () => {
    if (disposed || isClothPrewarmed()) return;
    if (typeof document !== "undefined" && document.hidden) {
      cancelIdleClothPrewarm();
    } else {
      scheduleIdleClothPrewarm(32);
    }
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleClothPrewarmVisibility);
  }

  const anchorFlame = new THREE.Vector3();
  const anchorDecoy = new THREE.Vector3();
  const anchorSteam = new THREE.Vector3();
  const anchorPan = new THREE.Vector3();
  const worldFeatureAnchorsResult: ReturnType<FireCooktopRig["getWorldFeatureAnchors"]> = {
    flameCenter: null,
    decoyCenter: null,
    steamCenter: null,
    panCenter: anchorPan,
    flameRadius: FLAME_RADIUS,
    flameHeight: FLAME_HEIGHT,
    panRadius: PAN_RIM_RADIUS,
    panHeight: PAN_RIM_Y - PAN_BASE_Y,
  };

  const applyBlanketArmArcPose = (progress: number) => {
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    const u = THREE.MathUtils.clamp(
      (p - BLANKET_HIDE_PROGRESS) / (ARM_SWING_SETTLE_PROGRESS - BLANKET_HIDE_PROGRESS),
      0,
      1,
    );
    if (p <= BLANKET_HIDE_PROGRESS || u >= 1) {
      arcCenterYOffset = 0;
      arcCenterZ = 0;
      arcPitchX = 0;
      blanketGroup.position.set(0, 0, 0);
      blanketGroup.rotation.set(0, 0, 0);
      return;
    }

    // Single straight 180° arm swing-down arc from rover (-Z) cleanly onto skillet rim (0, PAN_RIM_Y, 0)
    // across progress 0.02 -> 0.55 with C1-smooth landing velocity into pure Verlet rim drape (0.55 -> 1.00)
    const remain = Math.pow(1 - u, 1.55);
    const theta = ARM_SWING_START_RAD * remain;
    arcCenterZ = -ARM_SWING_ARC_RADIUS * (1 - Math.cos(theta));
    arcCenterYOffset = ARM_SWING_CREST_LIFT_Y * Math.sin(theta);
    // Negative X pitch aligns the pre-spread fiberglass blanket with the descending straight arm
    arcPitchX = -theta * ARM_SWING_PITCH_GAIN;

    const cY = activeCenterHeight;
    const targetY = cY + arcCenterYOffset;
    const cosPitch = Math.cos(arcPitchX);
    const sinPitch = Math.sin(arcPitchX);

    // Pivot pitch around live cloth center (0, cY, 0) -> rig-space (0, targetY, arcCenterZ)
    blanketGroup.rotation.set(arcPitchX, 0, 0);
    blanketGroup.position.set(
      0,
      targetY - cY * cosPitch,
      arcCenterZ - cY * sinPitch,
    );
  };

  // Pre-allocated chain buffers for zero-GC pull-tab ribbon updates
  const tabChainX = new Float32Array(PULL_TAB_SEGMENTS + 1);
  const tabChainY = new Float32Array(PULL_TAB_SEGMENTS + 1);
  const tabChainZ = new Float32Array(PULL_TAB_SEGMENTS + 1);

  const updatePullTabRibbons = (progress: number) => {
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    if (!settledTabAnchorsLocked && p >= 0.92) {
      resolveSettledPullTabAnchors();
    }
    const airborne = Math.sin(p * Math.PI);
    const swingTrail = Math.max(
      0,
      1 -
        THREE.MathUtils.clamp(
          (p - BLANKET_HIDE_PROGRESS) / (ARM_SWING_SETTLE_PROGRESS - BLANKET_HIDE_PROGRESS),
          0,
          1,
        ),
    );

    // Wide (24 mm) ribbed crimson pull tabs anchored dynamically at ±30° around the camera-facing
    // front normal (-0.78, -0.63) high on the skillet shoulders (ay ~= 0.044 m), hanging steeply
    // (~78-82°) down the gleaming stainless belly and kissing the glass with <= 6 mm grounded run
    // (zero flat flippers, zero sideways zAvoid kink, 100% clear of ⏻ − H +).
    const counterRestY = 0.0044;
    const glassRestY = 0.0064;
    const bezelClearY = 0.0056;
    const glassHalfX = COOKTOP_GLASS_W * 0.5;
    const glassHalfZ = COOKTOP_GLASS_D * 0.5;
    const maxGlassX = glassHalfX - 0.012;
    const maxGlassZ = glassHalfZ - 0.012;
    const minTabZ = -0.128; // Clears touch-strip divider (z = -0.129) & ⏻ − H + icons (z = -0.144)
    const frameHalfSpan = COOKTOP_BEZEL_RIM;
    const bevelRampSpan = frameHalfSpan + 0.004;
    const skilletRimTopClearY = PAN_RIM_Y + 0.006;

    // Tapered stainless skillet belly pushout matching visual lathe wall (0.0955..0.1122 m) + margin
    const sampleSkilletWallPushR = (y: number): number => {
      const hFrac = THREE.MathUtils.clamp((y - PAN_BASE_Y) / (PAN_RIM_Y - PAN_BASE_Y), 0, 1);
      return THREE.MathUtils.lerp(0.103, SKILLET_COLLIDER_R + 0.001, hFrac);
    };

    const sampleSurfaceRestY = (x: number, z: number): number => {
      const dx = Math.max(0, Math.abs(x) - glassHalfX);
      const dz = Math.max(0, Math.abs(z) - glassHalfZ);
      const distOut = Math.hypot(dx, dz);
      if (distOut <= 0) return glassRestY;
      if (distOut >= bevelRampSpan) return counterRestY;
      if (distOut <= frameHalfSpan) {
        const u = distOut / frameHalfSpan;
        return THREE.MathUtils.lerp(glassRestY, bezelClearY, u * u * (3 - 2 * u));
      }
      const u = (distOut - frameHalfSpan) / (bevelRampSpan - frameHalfSpan);
      return THREE.MathUtils.lerp(bezelClearY, counterRestY, u * u * (3 - 2 * u));
    };

    const halfTabW = PULL_TAB_WIDTH * 0.5;
    const halfThick = PULL_TAB_THICKNESS * 0.5;
    const cols = PULL_TAB_SEGMENTS + 1;
    const capBase = cols * 8;

    for (const tab of pullTabs) {
      const ax = blanketPos.getX(tab.anchorVertexIndex);
      const ay = blanketPos.getY(tab.anchorVertexIndex);
      const az = blanketPos.getZ(tab.anchorVertexIndex);

      const ix0 = blanketPos.getX(tab.anchorInnerIndex);
      const iy0 = blanketPos.getY(tab.anchorInnerIndex);
      const iz0 = blanketPos.getZ(tab.anchorInnerIndex);

      // Local cloth outward tangent from inner rim toward flank hem
      let tx = ax - ix0;
      let ty = ay - iy0;
      let tz = az - iz0;
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-5) {
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;
      } else {
        tx = 0;
        ty = -0.85;
        tz = 0;
      }

      // Outward radial direction from skillet center (0, 0) through the flank hem anchor
      const anchorR = Math.hypot(ax, az);
      const outX = anchorR > 1e-4 ? ax / anchorR : -0.707;
      const outZ = anchorR > 1e-4 ? az / anchorR : -0.707;

      // Pure outward radial direction for the <= 6 mm grounded kiss on black glass (zero sideways zAvoid kink)
      const computeSmoothGroundDir = (px: number, pz: number): [number, number] => {
        const curR = Math.hypot(px, pz);
        let dirX = curR > 1e-4 ? (px / curR) * 0.72 + outX * 0.28 : outX;
        let dirZ = curR > 1e-4 ? (pz / curR) * 0.72 + outZ * 0.28 : outZ;

        const edgeX = THREE.MathUtils.smoothstep(Math.abs(px), maxGlassX - 0.024, maxGlassX);
        if (edgeX > 0.001) {
          dirX *= 1 - edgeX * 0.85;
        }
        const edgeZ = THREE.MathUtils.smoothstep(Math.abs(pz), maxGlassZ - 0.024, maxGlassZ);
        if (edgeZ > 0.001) {
          dirZ *= 1 - edgeZ * 0.85;
        }

        const len = Math.hypot(dirX, dirZ);
        return len > 1e-5 ? [dirX / len, dirZ / len] : [outX, outZ];
      };

      // Tuck ribbon origin cleanly beneath the 3.6 mm hem lip — zero mid-skirt piercing!
      let cx = ax + outX * 0.0012;
      let cy = Math.max(sampleSurfaceRestY(cx, az) + halfThick, ay - 0.0018);
      let cz = Math.max(minTabZ, az + outZ * 0.0012);
      if (cy < skilletRimTopClearY) {
        const wallR = sampleSkilletWallPushR(cy);
        const r0 = Math.hypot(cx, cz);
        if (r0 < wallR && r0 > 1e-5) {
          const s0 = wallR / r0;
          cx *= s0;
          cz = Math.max(minTabZ, cz * s0);
        }
      }
      cx = THREE.MathUtils.clamp(cx, -maxGlassX, maxGlassX);
      cz = THREE.MathUtils.clamp(cz, minTabZ, maxGlassZ);

      // Adapt total strap length to shoulder height & cap grounded glass run to <= 6 mm (kills flat "ski feet")
      const verticalDrop = Math.max(0, cy - (glassRestY + halfThick));
      const maxLenForGroundedCap = verticalDrop * 1.03 + PULL_TAB_MAX_GROUNDED_RUN;
      const adaptiveLength = Math.max(
        0.012,
        Math.min(PULL_TAB_LENGTH, (ay - glassRestY) * 1.12, maxLenForGroundedCap),
      );
      const segLen = adaptiveLength / PULL_TAB_SEGMENTS;

      tabChainX[0] = cx;
      tabChainY[0] = cy;
      tabChainZ[0] = cz;

      let grounded = cy <= sampleSurfaceRestY(cx, cz) + halfThick + 0.0005;
      let groundedRun = 0;

      for (let ix = 1; ix <= PULL_TAB_SEGMENTS; ix++) {
        const s = ix / PULL_TAB_SEGMENTS;
        const [radSteerX, radSteerZ] = computeSmoothGroundDir(cx, cz);
        let dx: number;
        let dy: number;
        let dz: number;
        let stepLen = segLen;

        if (!grounded) {
          // Hang steeply (~78-82°) down the tapered gleaming stainless wall with gentle inward belly hug,
          // trailing smoothly backward in the straight-arm swing slipstream while airborne
          const gravW = THREE.MathUtils.smoothstep(s, 0.0, 0.12);
          const airSway = airborne * 0.035 * Math.sin(s * Math.PI);
          const slipstreamZ = -swingTrail * 0.24 * Math.sin(s * Math.PI * 0.85);
          dx = THREE.MathUtils.lerp(tx * 0.08, -outX * 0.17 - airSway, gravW);
          dy = THREE.MathUtils.lerp(Math.min(ty, -0.92), -0.985, gravW);
          dz = THREE.MathUtils.lerp(tz * 0.08, -outZ * 0.17 + slipstreamZ, gravW);
        } else {
          // Clean <= 6 mm radial tip kiss on the jet-black glass (zero flat flippers)
          const remainingRun = Math.max(0, PULL_TAB_MAX_GROUNDED_RUN - groundedRun);
          stepLen = Math.min(segLen, remainingRun);
          groundedRun += stepLen;
          dx = radSteerX;
          dy = 0;
          dz = radSteerZ;
        }

        const dLen = Math.hypot(dx, dy, dz) || 1;
        cx += (dx / dLen) * stepLen;
        cy += (dy / dLen) * stepLen;
        cz += (dz / dLen) * stepLen;

        // Tapered stainless belly pushout guarantees zero pan-wall clipping while hugging the silhouette
        if (cy < skilletRimTopClearY) {
          const r = Math.hypot(cx, cz);
          const minR = sampleSkilletWallPushR(cy);
          if (r < minR && r > 1e-5) {
            const pushScale = minR / r;
            cx *= pushScale;
            cz *= pushScale;
          }
        }

        // Strict glass & touch-strip guard (keeps tabs 100% clear of divider & ⏻ − H +)
        cx = THREE.MathUtils.clamp(cx, -maxGlassX, maxGlassX);
        cz = THREE.MathUtils.clamp(cz, minTabZ, maxGlassZ);

        // Clamp cleanly above jet-black induction glass
        const floorY = sampleSurfaceRestY(cx, cz) + halfThick;
        if (cy <= floorY + 0.0004) {
          cy = floorY + Math.pow(s, 2.4) * 0.0004;
          grounded = true;
        }

        tabChainX[ix] = cx;
        tabChainY[ix] = cy;
        tabChainZ[ix] = cz;
      }

      // Build extruded 0.002 m thick box-strip cross-sections (outer, inner, left/right edges, tip cap)
      for (let ix = 0; ix <= PULL_TAB_SEGMENTS; ix++) {
        const px = tabChainX[ix];
        const py = tabChainY[ix];
        const pz = tabChainZ[ix];

        const prevIdx = ix > 0 ? ix - 1 : 0;
        const nextIdx = ix < PULL_TAB_SEGMENTS ? ix + 1 : PULL_TAB_SEGMENTS;
        let segX = tabChainX[nextIdx] - tabChainX[prevIdx];
        let segY = tabChainY[nextIdx] - tabChainY[prevIdx];
        let segZ = tabChainZ[nextIdx] - tabChainZ[prevIdx];
        const sLen = Math.hypot(segX, segY, segZ);
        if (sLen > 1e-6) {
          segX /= sLen;
          segY /= sLen;
          segZ /= sLen;
        } else {
          segX = 0;
          segY = -1;
          segZ = 0;
        }

        const rCurr = Math.hypot(px, pz);
        const radX = rCurr > 1e-5 ? px / rCurr : outX;
        const radZ = rCurr > 1e-5 ? pz / rCurr : outZ;

        // Smooth normal blend: outward radial when hanging vertically, +Y only right as tip kisses glass
        const flatW = 1 - THREE.MathUtils.smoothstep(py, glassRestY + halfThick + 0.0006, glassRestY + halfThick + 0.008);
        let fnX = radX * (1 - flatW);
        let fnY = flatW;
        let fnZ = radZ * (1 - flatW);
        const fnLen = Math.hypot(fnX, fnY, fnZ) || 1;
        fnX /= fnLen;
        fnY /= fnLen;
        fnZ /= fnLen;

        // Width axis W = normalize(faceNormal x segTangent) stays twist-free through the hang
        let wx = fnY * segZ - fnZ * segY;
        let wy = fnZ * segX - fnX * segZ;
        let wz = fnX * segY - fnY * segX;
        const wLen = Math.hypot(wx, wy, wz);
        if (wLen > 1e-5) {
          wx /= wLen;
          wy /= wLen;
          wz /= wLen;
        } else {
          wx = -radZ;
          wy = 0;
          wz = radX;
        }

        // Push both strap edges strictly outside tapered skillet belly, minTabZ, & above glass
        let lx = px - wx * halfTabW;
        let ly = py - wy * halfTabW;
        let lz = Math.max(minTabZ, pz - wz * halfTabW);
        let rx = px + wx * halfTabW;
        let ry = py + wy * halfTabW;
        let rz = Math.max(minTabZ, pz + wz * halfTabW);

        if (ly < skilletRimTopClearY) {
          const minRL = sampleSkilletWallPushR(ly);
          const rL = Math.hypot(lx, lz);
          if (rL < minRL && rL > 1e-5) {
            const sc = minRL / rL;
            lx *= sc;
            lz = Math.max(minTabZ, lz * sc);
          }
        }
        if (ry < skilletRimTopClearY) {
          const minRR = sampleSkilletWallPushR(ry);
          const rR = Math.hypot(rx, rz);
          if (rR < minRR && rR > 1e-5) {
            const sc = minRR / rR;
            rx *= sc;
            rz = Math.max(minTabZ, rz * sc);
          }
        }

        ly = Math.max(sampleSurfaceRestY(lx, lz) + halfThick, ly);
        ry = Math.max(sampleSurfaceRestY(rx, rz) + halfThick, ry);

        const ox = fnX * halfThick;
        const oy = fnY * halfThick;
        const oz = fnZ * halfThick;

        const topRx = rx + ox;
        const topRy = ry + oy;
        const topRz = Math.max(minTabZ, rz + oz);
        const topLx = lx + ox;
        const topLy = ly + oy;
        const topLz = Math.max(minTabZ, lz + oz);

        const botRx = rx - ox;
        const botRy = Math.max(sampleSurfaceRestY(rx, rz), ry - oy);
        const botRz = Math.max(minTabZ, rz - oz);
        const botLx = lx - ox;
        const botLy = Math.max(sampleSurfaceRestY(lx, lz), ly - oy);
        const botLz = Math.max(minTabZ, lz - oz);

        // Outer face (+fn)
        tab.posAttr.setXYZ(ix, topRx, topRy, topRz);
        tab.posAttr.setXYZ(cols + ix, topLx, topLy, topLz);
        // Inner face (-fn)
        tab.posAttr.setXYZ(2 * cols + ix, botRx, botRy, botRz);
        tab.posAttr.setXYZ(3 * cols + ix, botLx, botLy, botLz);
        // Right edge (+W)
        tab.posAttr.setXYZ(4 * cols + ix, topRx, topRy, topRz);
        tab.posAttr.setXYZ(5 * cols + ix, botRx, botRy, botRz);
        // Left edge (-W)
        tab.posAttr.setXYZ(6 * cols + ix, topLx, topLy, topLz);
        tab.posAttr.setXYZ(7 * cols + ix, botLx, botLy, botLz);

        if (ix === PULL_TAB_SEGMENTS) {
          tab.posAttr.setXYZ(capBase, topRx, topRy, topRz);
          tab.posAttr.setXYZ(capBase + 1, topLx, topLy, topLz);
          tab.posAttr.setXYZ(capBase + 2, botLx, botLy, botLz);
          tab.posAttr.setXYZ(capBase + 3, botRx, botRy, botRz);
        }
      }

      tab.posAttr.needsUpdate = true;
      tab.geo.computeVertexNormals();
    }
  };

  const syncFlameCeiling = () => {
    const effectiveCenterY = activeCenterHeight + arcCenterYOffset;
    const pitchDrop =
      Math.sin(Math.abs(arcPitchX)) *
      Math.max(0, Math.min(FLAME_RADIUS, FLAME_RADIUS + arcCenterZ));
    // Smoothly lower the curved cloth ceiling from 1.0 across 0.02 -> 0.24 (zero jump on high embers/smoke)
    // and compress the flame tightly beneath the descending woven fiberglass blanket across 0.30 -> 0.88
    const sealCompressDrop = THREE.MathUtils.smoothstep(drapeProgress, 0.30, 0.88) * 0.034;
    const clothCeilingY = Math.max(
      PAN_OIL_Y + 0.008,
      effectiveCenterY - pitchDrop - 0.012 - sealCompressDrop,
    );
    const ceilingEngage = THREE.MathUtils.smoothstep(drapeProgress, BLANKET_HIDE_PROGRESS, 0.24);
    const ceilingY =
      drapeProgress > BLANKET_HIDE_PROGRESS
        ? THREE.MathUtils.lerp(1.0, clothCeilingY, ceilingEngage)
        : 1.0;

    // Smooth bidirectional blanket-seal ramp aligned to 0.02 -> 0.55 (arc approach compression)
    // and 0.55 -> 1.00 (snug Verlet rim seal reaching full quench >= 0.96 cleanly by ~0.85 with ZERO poke-through)
    const approachSeal =
      drapeProgress > BLANKET_HIDE_PROGRESS
        ? THREE.MathUtils.smoothstep(drapeProgress, 0.06, ARM_SWING_SETTLE_PROGRESS) * 0.38
        : 0;
    const drapeSeal = THREE.MathUtils.smoothstep(drapeProgress, 0.48, 0.88) * 0.52;
    const heightSeal =
      drapeProgress > BLANKET_HIDE_PROGRESS
        ? (1 - THREE.MathUtils.smoothstep(effectiveCenterY, PAN_RIM_Y + 0.004, PAN_RIM_Y + 0.105)) *
          THREE.MathUtils.smoothstep(drapeProgress, 0.34, 0.78) *
          0.08
        : 0;
    const finalQuench = THREE.MathUtils.smoothstep(drapeProgress, 0.82, 0.90) * 0.12;
    const blanketSeal = THREE.MathUtils.clamp(
      approachSeal + drapeSeal + heightSeal + finalQuench,
      0,
      1,
    );

    // Smooth buoyant micro-ember choke as the pre-spread blanket arrives and seals over the skillet rim (0.24 -> 0.62)
    const emberQuench = 1 - THREE.MathUtils.smoothstep(drapeProgress, 0.24, 0.62);

    flameUniforms.uCeilingY.value = ceilingY;
    flameUniforms.uBlanketSeal.value = blanketSeal;
    emberUniforms.uCeilingY.value = ceilingY;
    emberUniforms.uBlanketSeal.value = blanketSeal;
    emberUniforms.uEmberQuench.value = emberQuench;
    greaseSmokeUniforms.uClipRange.value.z = ceilingY;
    heatShimmerUniforms.uCeilingY.value = ceilingY;
  };

  // =========================================================================
  // PUBLIC RIG API
  // =========================================================================
  const syncPropVisibility = () => {
    const isDecoy = currentScenario === "decoy_plate";
    const isSteam = currentScenario === "steam_plume";
    const zoneLower = currentZoneId.toLowerCase();

    decoyPlateMesh.visible = isDecoy;
    simmerWaterMesh.visible = isSteam;
    oilMesh.visible = !isSteam;
    oilCausticsMesh.visible = !isSteam && !isDecoy;
    const isFryer = zoneLower.includes("fryer");
    if (isFryer) {
      ensureFryerBasketBuilt();
    }
    fryerBasketGroup.visible = isFryer;
  };

  const applyMobileQuality = (mobile: boolean) => {
    isMobileViewport = Boolean(mobile);
    const activeFlamePlanes = isMobileViewport ? FLAME_PLANES_MOBILE : FLAME_PLANES_DESKTOP;
    flameGeo.setDrawRange(0, activeFlamePlanes * FLAME_INDICES_PER_PLANE);
    flameUniforms.uRibbonGain.value = isMobileViewport ? 1.24 : 1.0;

    emberGeo.setDrawRange(0, isMobileViewport ? EMBER_COUNT_MOBILE : EMBER_COUNT);
    greaseSmokeGeo.instanceCount = isMobileViewport
      ? GREASE_SMOKE_COUNT_MOBILE
      : GREASE_SMOKE_COUNT;
    greaseSmokeUniforms.uPeakAlpha.value = isMobileViewport ? 0.15 : 0.12;
    steamGeo.instanceCount = isMobileViewport ? STEAM_COUNT_MOBILE : STEAM_COUNT;
    steamUniforms.uPeakAlpha.value = isMobileViewport ? 0.31 : 0.27;
    postSmotherWispGeo.instanceCount = isMobileViewport
      ? POST_SMOTHER_WISP_COUNT_MOBILE
      : POST_SMOTHER_WISP_COUNT;
    postSmotherWispUniforms.uPeakAlpha.value = isMobileViewport ? 0.30 : 0.26;
    boilSteamGeo.instanceCount = isMobileViewport
      ? BOILING_STEAM_COUNT_MOBILE
      : BOILING_STEAM_COUNT;
    boilingSteamUniforms.uPeakAlpha.value = isMobileViewport ? 0.36 : 0.31;

    if (isMobileViewport) {
      flameLight.intensity = Math.min(flameLight.intensity, FLAME_LIGHT_PEAK_MOBILE);
      floorCausticMesh.visible = false;
      heatShimmerMesh.visible = false;
      postSmotherShimmerMesh.visible = false;
    }
  };

  const setVisible = (visible: boolean) => {
    if (disposed) return;
    isVisible = visible;
    group.visible = visible;
    if (!visible) {
      flameLight.intensity = 0;
      heatShimmerMesh.visible = false;
      postSmotherShimmerMesh.visible = false;
    }
  };

  const setScenario = (scenario: FireScenario) => {
    if (disposed) return;
    currentScenario = scenario;
    syncPropVisibility();
    if (scenario !== "steam_plume") {
      boilingPlumeSmooth = 0;
      boilingSteamUniforms.uStrength.value = 0;
      boilingSteamMesh.visible = false;
    } else {
      // Prime convection steam immediately on switching to boiling-water scenario (zero flame light)
      boilingPlumeSmooth = Math.max(boilingPlumeSmooth, 0.42);
      boilingSteamUniforms.uStrength.value = boilingPlumeSmooth;
      boilingSteamMesh.visible = true;
    }
    if (scenario !== "fire") {
      flameMesh.visible = false;
      poolMesh.visible = false;
      fireBloomSprite.visible = false;
      emberPoints.visible = false;
      greaseSmokeMesh.visible = false;
      heatShimmerMesh.visible = false;
      floorCausticMesh.visible = false;
      glassCausticMesh.visible = false;
      steamActive = false;
      steamAge = STEAM_DURATION + 1;
      steamUniforms.uSteamAge.value = steamAge;
      steamUniforms.uWarmTint.value = 0;
      steamMesh.visible = false;
      postSmotherWispMesh.visible = false;
      postSmotherWispSmooth = 0;
      postSmotherShimmerMesh.visible = false;
      postSmotherShimmerSmooth = 0;
      postSmotherShimmerUniforms.uIntensity.value = 0;
      postSmotherAge = 0;
      coolEmberActive = false;
      coolEmberAge = COOL_EMBER_DURATION + 1;
      const nextRingHeat = scenario === "steam_plume" ? 0.24 : 0;
      inductionHeatSmooth = nextRingHeat;
      coolEmberUniforms.uIntensity.value = nextRingHeat;
      coolEmberUniforms.uCoolProgress.value = scenario === "steam_plume" ? 0.55 : 1.0;
      coolEmberMesh.visible = nextRingHeat > 0.008;
      panPerimeterEmberUniforms.uIntensity.value = 0.0;
      panPerimeterEmberUniforms.uCoolProgress.value = 1.0;
      panPerimeterEmberMesh.visible = false;
      syncInductionCrosshairGlow(nextRingHeat);
      thermalHeatSoakMesh.visible = false;
      skilletExteriorMat.emissiveIntensity = 0;
      panInteriorMat.emissiveIntensity = 0;
      oilMat.emissiveIntensity = 0;
      oilCausticsUniforms.uIntensity.value = 0;
      oilCausticsMesh.visible = false;
      burnerHeatSmooth = scenario === "steam_plume" ? 0.45 : 0;
      flameLight.intensity = 0;
    }
  };

  const setZoneStation = (zoneId: string) => {
    if (disposed) return;
    currentZoneId = zoneId || "cooktop";
    syncPropVisibility();
  };

  const setPixelRatio = (dpr: number) => {
    if (disposed) return;
    basePixelRatio = Math.min(Math.max(dpr || 1, 0.15), 2);
    emberUniforms.uPixelRatio.value = basePixelRatio * emberScale;
  };

  const setViewportMobile = (mobile: boolean) => {
    if (disposed) return;
    applyMobileQuality(mobile);
  };

  const setEmberVisible = (visible: boolean) => {
    if (disposed) return;
    emberVisibleAllowed = visible;
    if (!visible) {
      emberPoints.visible = false;
    }
  };

  const setEmberScale = (scale: number) => {
    if (disposed) return;
    emberScale = Math.min(Math.max(Number.isFinite(scale) ? scale : 1, 0), 2);
    emberUniforms.uPixelRatio.value = basePixelRatio * emberScale;
  };

  const getWorldFeatureAnchors = (scenario?: FireScenario) => {
    const activeScenario = scenario ?? currentScenario;
    group.updateMatrixWorld();

    let flameCenter: THREE.Vector3 | null = null;
    let decoyCenter: THREE.Vector3 | null = null;
    let steamCenter: THREE.Vector3 | null = null;

    if (activeScenario === "fire") {
      const halfFlameH = FLAME_HEIGHT * 0.5;
      const effectiveCenterY = activeCenterHeight + arcCenterYOffset;
      const flameY =
        drapeProgress > 0.05
          ? Math.min(
              FLAME_BASE_Y + halfFlameH,
              Math.max(PAN_RIM_Y, Math.min(effectiveCenterY, flameUniforms.uCeilingY.value)),
            )
          : FLAME_BASE_Y + halfFlameH;
      group.localToWorld(anchorFlame.set(0, flameY, 0));
      flameCenter = anchorFlame;
    } else if (activeScenario === "decoy_plate") {
      group.localToWorld(
        anchorDecoy.set(
          decoyPlateMesh.position.x,
          decoyPlateMesh.position.y + 0.008,
          decoyPlateMesh.position.z,
        ),
      );
      decoyCenter = anchorDecoy;
    } else if (activeScenario === "steam_plume") {
      group.localToWorld(anchorSteam.set(0, PAN_RIM_Y + 0.075, 0));
      steamCenter = anchorSteam;
    }

    group.localToWorld(
      anchorPan.set(0, PAN_BASE_Y + (PAN_RIM_Y - PAN_BASE_Y) * 0.5, 0),
    );

    worldFeatureAnchorsResult.flameCenter = flameCenter;
    worldFeatureAnchorsResult.decoyCenter = decoyCenter;
    worldFeatureAnchorsResult.steamCenter = steamCenter;
    worldFeatureAnchorsResult.panCenter = anchorPan;
    return worldFeatureAnchorsResult;
  };

  const setBlanketDrape = (progress: number) => {
    if (disposed) return;
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    if (clamped <= BLANKET_HIDE_PROGRESS) {
      pendingDrapeProgress = null;
      if (
        drapeProgress > 0 ||
        blanketGroup.visible ||
        steamActive ||
        steamMesh.visible ||
        coolEmberActive ||
        postSmotherWispMesh.visible ||
        postSmotherShimmerMesh.visible ||
        panPerimeterEmberMesh.visible ||
        thermalHeatSoakMesh.visible ||
        postSmotherAge > 0
      ) {
        drapeProgress = 0;
        smotherFrozen = false;
        applyCachedClothFrame(0);
        applyBlanketArmArcPose(0);
        blanketGroup.visible = false;
        steamActive = false;
        steamAge = STEAM_DURATION + 1;
        steamUniforms.uSteamAge.value = steamAge;
        steamUniforms.uStrength.value = 0;
        steamUniforms.uWarmTint.value = 0;
        steamMesh.visible = false;
        coolEmberActive = false;
        coolEmberAge = COOL_EMBER_DURATION + 1;
        thermalHeatSoakMat.uniforms.uIntensity.value = 0;
        thermalHeatSoakMesh.visible = false;
        panPerimeterEmberUniforms.uIntensity.value = 0.0;
        panPerimeterEmberUniforms.uCoolProgress.value = 1.0;
        panPerimeterEmberMesh.visible = false;
        postSmotherWispSmooth = 0;
        postSmotherWispUniforms.uStrength.value = 0;
        postSmotherWispMesh.visible = false;
        postSmotherShimmerSmooth = 0;
        postSmotherShimmerUniforms.uIntensity.value = 0;
        postSmotherShimmerMesh.visible = false;
        postSmotherAge = 0;
        syncTouchControlMode();
        syncFlameCeiling();
        if (!isClothPrewarmed()) {
          scheduleIdleClothPrewarm(32);
        }
      }
      return;
    }

    const wasHidden = !blanketGroup.visible;
    blanketGroup.visible = true;
    const prevProgress = drapeProgress;
    const targetClothP = mapDrapeToClothProgress(clamped);
    const targetSteps = Math.max(1, Math.round(targetClothP * CLOTH_TOTAL_STEPS));
    const slotF = targetClothP * (CLOTH_CACHE_SLOTS - 1);
    const neededHiSlot = Math.min(CLOTH_CACHE_SLOTS - 1, Math.ceil(slotF));

    // Serve backward scrubs and pre-warmed frames directly from the 45-keyframe cache (locked 120 fps)
    if (neededHiSlot <= highestCachedSlot && clothCache[neededHiSlot]) {
      pendingDrapeProgress = null;
      drapeProgress = clamped;
      if (wasHidden || Math.abs(clamped - prevProgress) > 0.0001) {
        applyCachedClothFrame(targetClothP);
        applyBlanketArmArcPose(drapeProgress);
        updatePullTabRibbons(drapeProgress);
      }
    } else {
      // Advance forward simulation monotonically, time-slicing large browser jumps <= 9.5 ms
      // so main-thread tasks never spike before background prewarm finishes.
      const uncachedDelta = targetSteps - clothSimSteps;
      const shouldTimeSlice = typeof window !== "undefined" && uncachedDelta > 8;
      const sliceStart = shouldTimeSlice ? nowMs() : 0;
      const sliceBudgetMs = isMobileViewport ? 6.0 : 8.5;

      let geometryDirty = false;
      let stepsThisCall = 0;
      while (clothSimSteps < targetSteps) {
        if (shouldTimeSlice && stepsThisCall > 0) {
          const elapsedMs = nowMs() - sliceStart;
          const avgStepMs = elapsedMs / stepsThisCall;
          if (elapsedMs >= sliceBudgetMs || elapsedMs + avgStepMs > CLOTH_PREWARM_HARD_CAP_MS) {
            break;
          }
        }
        clothSimSteps++;
        stepsThisCall++;
        clothSim.step(CLOTH_FIXED_DT, clothSimSteps / CLOTH_TOTAL_STEPS);
        geometryDirty = true;

        while (
          highestCachedSlot + 1 < CLOTH_CACHE_SLOTS &&
          clothSimSteps >= cacheStepOfSlot[highestCachedSlot + 1]
        ) {
          writeClothToShell();
          highestCachedSlot++;
          captureClothSlot(highestCachedSlot);
        }
      }

      if (clothSimSteps < targetSteps) {
        pendingDrapeProgress = clamped;
        drapeProgress = THREE.MathUtils.clamp(
          invertClothProgressToDrape(clothSimSteps / CLOTH_TOTAL_STEPS),
          0,
          clamped,
        );
      } else {
        pendingDrapeProgress = null;
        drapeProgress = clamped;
      }

      if (geometryDirty) {
        writeClothToShell();
        activeCenterHeight = clothSim.getCenterHeight();
        applyBlanketArmArcPose(drapeProgress);
        updatePullTabRibbons(drapeProgress);
      } else if (wasHidden || Math.abs(drapeProgress - prevProgress) > 0.0002) {
        applyCachedClothFrame(mapDrapeToClothProgress(drapeProgress));
        applyBlanketArmArcPose(drapeProgress);
        updatePullTabRibbons(drapeProgress);
      }
    }

    syncTouchControlMode();
    syncFlameCeiling();

    const scrubbingBackward = drapeProgress < prevProgress - 0.0001;
    const burstGate = getDrapeBurstSteamGate(drapeProgress);
    if (steamActive) {
      steamUniforms.uStrength.value = burstGate;
      if (scrubbingBackward && !smotherFrozen && drapeProgress <= 0.18) {
        steamActive = false;
        steamAge = STEAM_DURATION + 1;
        steamUniforms.uSteamAge.value = steamAge;
        steamUniforms.uStrength.value = 0;
        steamMesh.visible = false;
      } else {
        steamMesh.visible = currentScenario === "fire" && steamAge < STEAM_DURATION && burstGate > 0.002;
      }
    }

    if (scrubbingBackward && !smotherFrozen && drapeProgress <= 0.50) {
      // Cooling steam/ember masks are already exact 0 at <= 0.50, so resetting cooling timers is invisible
      postSmotherAge = 0;
      coolEmberActive = false;
      coolEmberAge = COOL_EMBER_DURATION + 1;
      thermalHeatSoakMat.uniforms.uIntensity.value = 0;
      thermalHeatSoakMesh.visible = false;
    }

    if (drapeProgress >= 0.88 || flameUniforms.uBlanketSeal.value >= 0.96) {
      flameLight.intensity = 0;
      flameMesh.visible = false;
      poolMesh.visible = false;
      fireBloomSprite.visible = false;
      emberPoints.visible = false;
      greaseSmokeMesh.visible = false;
      heatShimmerMesh.visible = false;
    }

    if (currentScenario === "fire") {
      const targetWisp = getDrapeCoolingSteamMask(drapeProgress) * getPostSettleWispTaper();
      const targetShimmer = getDrapeShimmerMask(drapeProgress) * getPostSettleShimmerTaper();
      const heatSoakMask = getDrapeHeatSoakMask(drapeProgress);
      thermalHeatSoakMat.uniforms.uIntensity.value = heatSoakMask;

      if (smotherFrozen) {
        postSmotherWispSmooth = targetWisp;
        postSmotherWispUniforms.uStrength.value = postSmotherWispSmooth;
        postSmotherWispUniforms.uWarmTint.value = 0.0;
        postSmotherWispMesh.visible = postSmotherWispSmooth > 0.006;

        postSmotherShimmerSmooth = targetShimmer;
        postSmotherShimmerUniforms.uIntensity.value = postSmotherShimmerSmooth;
        postSmotherShimmerMesh.visible = !isMobileViewport && postSmotherShimmerSmooth > 0.008;

        const perimeterHeat =
          getDrapePerimeterEmberMask(drapeProgress) *
          computeThermalCoolDecay(postSmotherAge) *
          (1 - THREE.MathUtils.smoothstep(postSmotherAge, COOL_EMBER_DURATION * 0.92, COOL_EMBER_DURATION * 1.50));
        panPerimeterEmberUniforms.uIntensity.value = perimeterHeat;
        panPerimeterEmberMesh.visible = perimeterHeat > 0.006;
        thermalHeatSoakMesh.visible =
          coolEmberActive && heatSoakMask > 0.004 && coolEmberUniforms.uCoolProgress.value < 0.998;
      } else if (scrubbingBackward) {
        // Clamp cooling steam & shimmer downward immediately on reverse scrub so nothing lingers over re-igniting flames
        postSmotherWispSmooth = Math.min(postSmotherWispSmooth, targetWisp);
        postSmotherWispUniforms.uStrength.value = postSmotherWispSmooth;
        postSmotherWispMesh.visible = postSmotherWispSmooth > 0.006;

        postSmotherShimmerSmooth = Math.min(postSmotherShimmerSmooth, targetShimmer);
        postSmotherShimmerUniforms.uIntensity.value = postSmotherShimmerSmooth;
        postSmotherShimmerMesh.visible = !isMobileViewport && postSmotherShimmerSmooth > 0.008;

        if (heatSoakMask <= 0.004) {
          thermalHeatSoakMesh.visible = false;
        }
      }
    }
  };

  const setSmotherAge = (ageSec: number) => {
    if (disposed) return;
    if (!Number.isFinite(ageSec) || ageSec < 0) {
      steamAge = STEAM_DURATION + 1;
      steamActive = false;
      smotherFrozen = false;
      postSmotherAge = 0;
      steamUniforms.uSteamAge.value = steamAge;
      steamUniforms.uStrength.value = 0;
      steamUniforms.uWarmTint.value = 0;
      steamMesh.visible = false;

      coolEmberAge = COOL_EMBER_DURATION + 1;
      coolEmberActive = false;
      coolEmberUniforms.uCoolProgress.value = 1.0;
      coolEmberUniforms.uIntensity.value = 0.0;
      coolEmberMesh.visible = false;
      panPerimeterEmberUniforms.uCoolProgress.value = 1.0;
      panPerimeterEmberUniforms.uIntensity.value = 0.0;
      panPerimeterEmberMesh.visible = false;
      postSmotherWispSmooth = 0;
      postSmotherWispUniforms.uStrength.value = 0;
      postSmotherWispMesh.visible = false;
      postSmotherShimmerSmooth = 0;
      postSmotherShimmerUniforms.uIntensity.value = 0;
      postSmotherShimmerMesh.visible = false;
      thermalHeatSoakMat.uniforms.uIntensity.value = 0;
      thermalHeatSoakMesh.visible = false;
      return;
    }

    // Freeze steamAge & coolEmberAge at the scrubbed timestamp until live triggerSteamPuff resumes playback
    smotherFrozen = true;
    postSmotherAge = Math.max(0, ageSec);
    steamAge = ageSec;
    const burstGate = getDrapeBurstSteamGate(drapeProgress);
    steamActive = currentScenario === "fire" && ageSec < STEAM_DURATION;
    steamUniforms.uSteamAge.value = ageSec;
    steamUniforms.uStrength.value = burstGate;
    steamMesh.visible = steamActive && burstGate > 0.002;

    if (currentScenario === "fire") {
      coolEmberAge = ageSec;
      coolEmberActive = ageSec < COOL_EMBER_DURATION;
      const coolP = THREE.MathUtils.clamp(ageSec / COOL_EMBER_DURATION, 0, 1);
      const coolDecay = computeThermalCoolDecay(ageSec);
      // Strictly cool neutral-grey/silver post-smother vapor (zero warm orange/yellow pixels)
      steamUniforms.uWarmTint.value = 0.0;
      postSmotherWispUniforms.uWarmTint.value = 0.0;

      const ringTailFade =
        1 - THREE.MathUtils.smoothstep(ageSec, COOL_EMBER_DURATION * 0.95, COOL_EMBER_DURATION * 1.55);
      inductionHeatSmooth = 0.88 * coolDecay * ringTailFade;
      coolEmberUniforms.uCoolProgress.value = coolP;
      coolEmberUniforms.uIntensity.value = inductionHeatSmooth;
      coolEmberMesh.visible = inductionHeatSmooth > 0.008;

      // Subtle glowing pan-oil ember fade under the fiberglass perimeter hem (482°C -> 68°C)
      const perimeterHeat =
        getDrapePerimeterEmberMask(drapeProgress) *
        coolDecay *
        (1 - THREE.MathUtils.smoothstep(ageSec, COOL_EMBER_DURATION * 0.92, COOL_EMBER_DURATION * 1.50));
      panPerimeterEmberUniforms.uCoolProgress.value = coolP;
      panPerimeterEmberUniforms.uIntensity.value = perimeterHeat;
      panPerimeterEmberUniforms.uTime.value = Math.max(0, ageSec);
      panPerimeterEmberMesh.visible = perimeterHeat > 0.006;

      syncInductionCrosshairGlow(inductionHeatSmooth);
      const heatSoakMask = getDrapeHeatSoakMask(drapeProgress);
      thermalHeatSoakMat.uniforms.uIntensity.value = heatSoakMask;
      thermalHeatSoakMesh.visible = coolEmberActive && heatSoakMask > 0.004 && coolP < 0.998;
      // Derive post-smother cool white cooling steam wisps & perimeter heat-shimmer deterministically on scrub
      postSmotherWispSmooth = getDrapeCoolingSteamMask(drapeProgress) * getPostSettleWispTaper();
      postSmotherWispUniforms.uTime.value = Math.max(0, ageSec);
      postSmotherWispUniforms.uStrength.value = postSmotherWispSmooth;
      postSmotherWispMesh.visible = postSmotherWispSmooth > 0.006;

      postSmotherShimmerSmooth = getDrapeShimmerMask(drapeProgress) * getPostSettleShimmerTaper();
      postSmotherShimmerUniforms.uTime.value = Math.max(0, ageSec);
      postSmotherShimmerUniforms.uIntensity.value = postSmotherShimmerSmooth;
      postSmotherShimmerMesh.visible = !isMobileViewport && postSmotherShimmerSmooth > 0.008;
    } else {
      coolEmberAge = COOL_EMBER_DURATION + 1;
      coolEmberActive = false;
      const keepSteamRing = currentScenario === "steam_plume" ? 0.24 : 0;
      inductionHeatSmooth = keepSteamRing;
      coolEmberUniforms.uCoolProgress.value = currentScenario === "steam_plume" ? 0.55 : 1.0;
      coolEmberUniforms.uIntensity.value = keepSteamRing;
      coolEmberMesh.visible = keepSteamRing > 0.008;
      panPerimeterEmberUniforms.uCoolProgress.value = 1.0;
      panPerimeterEmberUniforms.uIntensity.value = 0.0;
      panPerimeterEmberMesh.visible = false;
      syncInductionCrosshairGlow(keepSteamRing);
      thermalHeatSoakMesh.visible = false;
      postSmotherWispSmooth = 0;
      postSmotherWispUniforms.uStrength.value = 0;
      postSmotherWispUniforms.uWarmTint.value = 0;
      steamUniforms.uWarmTint.value = 0;
      postSmotherWispMesh.visible = false;
      postSmotherShimmerSmooth = 0;
      postSmotherShimmerUniforms.uIntensity.value = 0;
      postSmotherShimmerMesh.visible = false;
    }
  };

  const triggerSteamPuff = () => {
    if (disposed) return;
    setSmotherAge(0);
    smotherFrozen = false;
  };

  const update = (dt: number, elapsed: number, fireIntensity: number, reducedMotion: boolean) => {
    if (disposed) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const isFireScenario = currentScenario === "fire";
    const isSteamScenario = currentScenario === "steam_plume";
    const isDecoyScenario = currentScenario === "decoy_plate";
    const clampedFire = isFireScenario ? THREE.MathUtils.clamp(fireIntensity, 0, 1.35) : 0;
    const reducedFlag = reducedMotion ? 1.0 : 0.0;

    // Non-blocking chunked cloth prewarm & deferred catch-up (strictly <= 9.5 ms per slice)
    if (pendingDrapeProgress !== null) {
      setBlanketDrape(pendingDrapeProgress);
    } else if (!blanketGroup.visible && !isClothPrewarmed()) {
      stepClothPrewarm(isMobileViewport ? 3.5 : 5.5);
    }

    if (!isVisible) {
      flameLight.intensity = 0;
      fireBloomSprite.visible = false;
      heatShimmerMesh.visible = false;
      postSmotherShimmerMesh.visible = false;
      return;
    }

    // 1. Fast DataTexture multi-tongue flame (7 desktop / 4 mobile planes via setDrawRange, ONE premultiplied pass)
    flameUniforms.uTime.value = elapsed;
    flameUniforms.uIntensity.value = clampedFire;
    flameUniforms.uReducedMotion.value = reducedFlag;
    syncFlameCeiling();

    const sealed = drapeProgress >= 0.88 || flameUniforms.uBlanketSeal.value >= 0.96;
    const hasFlame = isFireScenario && clampedFire > 0.003 && !sealed;
    flameMesh.visible = hasFlame;
    poolMesh.visible = hasFlame;

    // 2. Crisp velocity-aligned micro-embers (strictly inside Ø 0.223 m pan wall; smoothly choked on drape), smoke curls & heat shimmer
    emberUniforms.uTime.value = elapsed;
    emberUniforms.uIntensity.value = clampedFire;
    emberUniforms.uReducedMotion.value = reducedFlag;
    emberPoints.visible = hasFlame && emberVisibleAllowed && emberUniforms.uEmberQuench.value > 0.004;

    const smokeStrength = hasFlame
      ? clampedFire * (1 - THREE.MathUtils.smoothstep(drapeProgress, 0.24, 0.58))
      : 0;
    greaseSmokeUniforms.uTime.value = elapsed;
    greaseSmokeUniforms.uStrength.value = smokeStrength;
    greaseSmokeUniforms.uReducedMotion.value = reducedFlag;
    greaseSmokeMesh.visible = smokeStrength > 0.004;

    const shimmerStrength = hasFlame
      ? Math.min(clampedFire, 1.15) * (1 - THREE.MathUtils.smoothstep(drapeProgress, 0.20, 0.54))
      : 0;
    heatShimmerUniforms.uTime.value = elapsed;
    heatShimmerUniforms.uIntensity.value = shimmerStrength;
    heatShimmerUniforms.uReducedMotion.value = reducedFlag;
    heatShimmerMesh.visible = !isMobileViewport && shimmerStrength > 0.015;

    // 3. Flush induction capacitive touch icons (red "9" -> amber residual "H" past drapeProgress > 0.85)
    syncTouchControlMode();
    const activeCoolingAge = coolEmberActive ? Math.max(coolEmberAge, postSmotherAge) : postSmotherAge;
    const coolFraction = THREE.MathUtils.clamp(activeCoolingAge / COOL_EMBER_DURATION, 0, 1);
    const monotonicCoolDecay = computeThermalCoolDecay(activeCoolingAge);
    const targetHeat = hasFlame
      ? 0.45 + 0.55 * Math.min(clampedFire, 1)
      : isSteamScenario
        ? 0.45
        : isDecoyScenario
          ? 0.0
          : 0.16 * monotonicCoolDecay;
    burnerHeatSmooth += (targetHeat - burnerHeatSmooth) * (1.0 - Math.exp(-3.4 * safeDt));
    if (showingResidualH) {
      const residualScale = THREE.MathUtils.lerp(1.0, 0.62, coolFraction);
      touchControlMat.emissiveIntensity =
        (reducedMotion ? 0.88 : 0.78 + 0.20 * Math.sin(elapsed * 2.2)) * residualScale;
    } else {
      const smotherDim = 1 - drapeProgress * 0.38;
      touchControlMat.emissiveIntensity =
        (hasFlame ? 1.08 : isSteamScenario ? 0.86 : 0.38) * smotherDim;
    }
    oilMat.emissiveIntensity = hasFlame
      ? 0.10 + 0.30 * Math.min(clampedFire, 1) * (1 - flameUniforms.uBlanketSeal.value * 0.75)
      : isDecoyScenario || isSteamScenario
        ? 0.0
        : 0.04 * monotonicCoolDecay;

    const oilShimmerIntensity = hasFlame
      ? Math.min(clampedFire, 1.2) * 1.16 * (1 - THREE.MathUtils.smoothstep(drapeProgress, 0.32, 0.85))
      : isDecoyScenario || isSteamScenario || sealed
        ? 0.0
        : burnerHeatSmooth * 0.20;
    oilCausticsUniforms.uTime.value = elapsed;
    oilCausticsUniforms.uIntensity.value = oilShimmerIntensity;
    oilCausticsUniforms.uReducedMotion.value = reducedFlag;
    oilCausticsMesh.visible =
      !isSteamScenario && !isDecoyScenario && !sealed && oilShimmerIntensity > 0.005;

    // 4. Focused warm dynamic firelight (#ff6a1a, peak 0.92 desktop / 0.58 mobile), brushed-steel rim heat reflection & optical bloom
    let causticIntensity = 0;
    const sealVal = THREE.MathUtils.clamp(flameUniforms.uBlanketSeal.value, 0, 1);
    const blanketSealAtten = sealed
      ? 0
      : (1 - THREE.MathUtils.smoothstep(drapeProgress, 0.30, 0.86)) *
        (1 - THREE.MathUtils.smoothstep(sealVal, 0.45, 0.95));
    const peakFlameLight = isMobileViewport ? FLAME_LIGHT_PEAK_MOBILE : FLAME_LIGHT_PEAK_DESKTOP;

    if (hasFlame && !sealed) {
      const flicker = reducedMotion
        ? 1.0
        : 0.905 +
          0.052 * Math.sin(elapsed * 10.6) +
          0.032 * Math.sin(elapsed * 17.8 + 1.4) +
          0.014 * Math.cos(elapsed * 26.4 + 2.6);
      const activeStrength = Math.min(clampedFire, 1.0) * blanketSealAtten;
      flameLight.color
        .copy(flameLightBaseColor)
        .lerp(flameLightHotColor, THREE.MathUtils.clamp((flicker - 0.86) * 2.2, 0, 0.65) * (1 - sealVal))
        .lerp(flameLightEmberColor, THREE.MathUtils.smoothstep(sealVal, 0.12, 0.82) * 0.85);
      flameLight.distance = THREE.MathUtils.lerp(0.84, 1.12, activeStrength);
      flameLight.intensity = peakFlameLight * activeStrength * flicker;
      causticIntensity = Math.min(clampedFire, 1.2) * (0.92 + 0.08 * flicker) * blanketSealAtten;
      panInteriorMat.emissiveIntensity = Math.min(
        0.72,
        (0.12 + 0.56 * Math.min(clampedFire, 1.15)) * flicker * blanketSealAtten,
      );
      // Realistic brushed-steel rolled-lip heat reflection catching flickering firelight
      skilletExteriorMat.emissiveIntensity = Math.min(
        0.52,
        (0.08 + 0.38 * Math.min(clampedFire, 1.15)) * flicker * blanketSealAtten,
      );
      // Keep flameLight strictly underneath the descending blanket ceiling so the top of the
      // fiberglass blanket is never illuminated from above during mid-drape transition
      const safeLightBaseY = Math.min(
        flameLightBasePos.y,
        Math.max(PAN_OIL_Y + 0.014, flameUniforms.uCeilingY.value - 0.016),
      );
      if (reducedMotion) {
        syncFlameLightPosition(flameLightBasePos.x, safeLightBaseY, flameLightBasePos.z);
      } else {
        syncFlameLightPosition(
          flameLightBasePos.x + Math.sin(elapsed * 8.0) * 0.008 * blanketSealAtten,
          safeLightBaseY + Math.sin(elapsed * 12.0 + 0.8) * 0.006 * blanketSealAtten,
          flameLightBasePos.z + Math.cos(elapsed * 9.2) * 0.007 * blanketSealAtten,
        );
      }

      // Update additive radial multi-octave optical fire bloom glow sprite centered on flame core
      const maxLocalH = Math.max(0.02, flameUniforms.uCeilingY.value - FLAME_BASE_Y);
      const compressRatio = Math.min(1, maxLocalH / (FLAME_HEIGHT * 1.06));
      const bloomScale = (0.76 + 0.30 * Math.min(clampedFire, 1.15)) * (0.94 + 0.06 * flicker);
      const peakBloomOpacity = isMobileViewport ? 0.23 : 0.21;
      const bloomSealQuench = 1 - THREE.MathUtils.smoothstep(drapeProgress, 0.28, 0.68);
      fireBloomSprite.position.set(
        reducedMotion ? 0 : Math.sin(elapsed * 6.5) * 0.004,
        FLAME_BASE_Y + FLAME_HEIGHT * 0.42 * compressRatio,
        reducedMotion ? 0 : Math.cos(elapsed * 7.0) * 0.004,
      );
      fireBloomSprite.scale.set(
        0.25 * bloomScale,
        0.29 * bloomScale * Math.max(0.32, compressRatio),
        1,
      );
      fireBloomMat.opacity = Math.min(
        peakBloomOpacity,
        peakBloomOpacity * Math.min(clampedFire, 1.15) * flicker * blanketSealAtten * bloomSealQuench,
      );
      fireBloomSprite.visible = fireBloomMat.opacity > 0.01;
    } else if (coolEmberActive && isFireScenario && !sealed) {
      const coolDecay = computeThermalCoolDecay(coolEmberAge);
      flameLight.color.copy(flameLightEmberColor);
      flameLight.distance = 0.72;
      flameLight.intensity = (isMobileViewport ? 0.06 : 0.11) * coolDecay * blanketSealAtten;
      syncFlameLightPosition(0, 0.045, 0);
      causticIntensity = 0.06 * coolDecay * blanketSealAtten;
      panInteriorMat.emissiveIntensity = 0.10 * coolDecay * blanketSealAtten;
      skilletExteriorMat.emissiveIntensity = 0.07 * coolDecay * blanketSealAtten;
      fireBloomSprite.visible = false;
    } else {
      flameLight.intensity = 0;
      causticIntensity = 0;
      const residualPanDecay =
        isFireScenario && (coolEmberActive || drapeProgress > 0.50)
          ? 0.08 * monotonicCoolDecay * THREE.MathUtils.smoothstep(drapeProgress, 0.50, 0.68)
          : 0.0;
      panInteriorMat.emissiveIntensity = residualPanDecay;
      skilletExteriorMat.emissiveIntensity = residualPanDecay * 0.50;
      fireBloomSprite.visible = false;
    }

    floorCausticUniforms.uTime.value = elapsed;
    floorCausticUniforms.uIntensity.value = causticIntensity;
    floorCausticUniforms.uReducedMotion.value = reducedFlag;
    const showCaustic = causticIntensity > 0.003;
    floorCausticMesh.visible = showCaustic && !isMobileViewport;
    glassCausticMesh.visible = showCaustic;

    // 5. Cool translucent-white rim-seam cooling wisps + low-alpha perimeter heat-shimmer (482°C -> 68°C)
    if (steamActive) {
      if (!smotherFrozen) {
        steamAge += safeDt;
      }
      const burstGate = getDrapeBurstSteamGate(drapeProgress);
      steamUniforms.uSteamAge.value = steamAge;
      steamUniforms.uStrength.value = burstGate;
      steamUniforms.uWarmTint.value = 0.0;
      steamUniforms.uReducedMotion.value = reducedFlag;
      if (steamAge >= STEAM_DURATION || !isFireScenario) {
        steamActive = false;
        steamUniforms.uStrength.value = 0;
        steamMesh.visible = false;
      } else {
        steamMesh.visible = burstGate > 0.002;
      }
    }

    // Advance unified post-smother cooling clock strictly monotonically (zero backward jump when coolEmberActive ends)
    if (coolEmberActive && !smotherFrozen) {
      coolEmberAge += safeDt;
      if (coolEmberAge >= COOL_EMBER_DURATION) {
        coolEmberActive = false;
        thermalHeatSoakMesh.visible = false;
      }
    }

    if (smotherFrozen) {
      postSmotherWispSmooth = isFireScenario
        ? getDrapeCoolingSteamMask(drapeProgress) * getPostSettleWispTaper()
        : 0.0;
      postSmotherShimmerSmooth = isFireScenario
        ? getDrapeShimmerMask(drapeProgress) * getPostSettleShimmerTaper()
        : 0.0;
    } else {
      if (isFireScenario && (coolEmberActive || drapeProgress >= 0.80)) {
        postSmotherAge = Math.max(postSmotherAge + safeDt, coolEmberActive ? coolEmberAge : 0);
      } else if (!isFireScenario || drapeProgress <= 0.50) {
        // Only reset once drapeProgress <= 0.50 where cooling steam/shimmer masks are already 0 (zero pop on backward scrub)
        postSmotherAge = 0;
      }
      const targetPostWisp = isFireScenario
        ? getDrapeCoolingSteamMask(drapeProgress) * getPostSettleWispTaper()
        : 0.0;
      const wispRate = targetPostWisp < postSmotherWispSmooth ? 12.0 : 4.6;
      postSmotherWispSmooth += (targetPostWisp - postSmotherWispSmooth) * (1.0 - Math.exp(-wispRate * safeDt));

      const targetPostShimmer = isFireScenario
        ? getDrapeShimmerMask(drapeProgress) * getPostSettleShimmerTaper()
        : 0.0;
      const shimmerRate = targetPostShimmer < postSmotherShimmerSmooth ? 11.0 : 3.6;
      postSmotherShimmerSmooth +=
        (targetPostShimmer - postSmotherShimmerSmooth) * (1.0 - Math.exp(-shimmerRate * safeDt));
    }
    postSmotherWispUniforms.uWarmTint.value = 0.0;
    postSmotherWispUniforms.uTime.value = smotherFrozen ? Math.max(0, steamAge) : elapsed;
    postSmotherWispUniforms.uStrength.value = postSmotherWispSmooth;
    postSmotherWispUniforms.uReducedMotion.value = reducedFlag;
    postSmotherWispMesh.visible = postSmotherWispSmooth > 0.006;

    postSmotherShimmerUniforms.uTime.value = smotherFrozen ? Math.max(0, steamAge) : elapsed;
    postSmotherShimmerUniforms.uIntensity.value = postSmotherShimmerSmooth;
    postSmotherShimmerUniforms.uReducedMotion.value = reducedFlag;
    postSmotherShimmerMesh.visible = !isMobileViewport && postSmotherShimmerSmooth > 0.008;

    const activeCoolAgeForRing = coolEmberActive
      ? Math.max(coolEmberAge, postSmotherAge)
      : drapeProgress > 0.50
        ? postSmotherAge
        : 0.0;
    const activeCoolP = THREE.MathUtils.clamp(activeCoolAgeForRing / COOL_EMBER_DURATION, 0, 1);

    let targetInductionHeat = 0;
    let ringCoolProgress = 0;
    if (isFireScenario) {
      if (hasFlame && drapeProgress <= 0.52) {
        targetInductionHeat = 0.58 + 0.42 * Math.min(clampedFire, 1.0);
        ringCoolProgress = 0.0;
      } else if (drapeProgress > 0.52 || coolEmberActive) {
        // Strictly monotonic Newton cooling curve synchronized with 482°C -> 68°C radiometric cooldown
        const coolDecay = computeThermalCoolDecay(activeCoolAgeForRing);
        const ringTailFade =
          1 - THREE.MathUtils.smoothstep(activeCoolAgeForRing, COOL_EMBER_DURATION * 0.95, COOL_EMBER_DURATION * 1.55);
        targetInductionHeat = 0.88 * coolDecay * ringTailFade;
        ringCoolProgress = activeCoolP;
      }
    } else if (isSteamScenario) {
      targetInductionHeat = 0.24 * Math.max(0, 1 - drapeProgress * 0.85);
      ringCoolProgress = 0.55;
    }

    if (smotherFrozen) {
      inductionHeatSmooth = targetInductionHeat;
    } else {
      inductionHeatSmooth +=
        (targetInductionHeat - inductionHeatSmooth) * (1.0 - Math.exp(-3.6 * safeDt));
    }

    coolEmberUniforms.uIntensity.value = inductionHeatSmooth;
    coolEmberUniforms.uCoolProgress.value = ringCoolProgress;
    coolEmberUniforms.uTime.value = elapsed;
    coolEmberUniforms.uReducedMotion.value = reducedFlag;
    coolEmberMesh.visible = inductionHeatSmooth > 0.008;
    syncInductionCrosshairGlow(inductionHeatSmooth);

    // Subtle glowing pan-oil ember fade peeking beneath the fiberglass perimeter hem across 0.55 -> 1.00 (482°C -> 68°C)
    const perimeterCoolDecay = computeThermalCoolDecay(activeCoolAgeForRing);
    const perimeterTailFade =
      1 - THREE.MathUtils.smoothstep(activeCoolAgeForRing, COOL_EMBER_DURATION * 0.92, COOL_EMBER_DURATION * 1.50);
    const targetPerimeterHeat =
      isFireScenario && drapeProgress > 0.46
        ? getDrapePerimeterEmberMask(drapeProgress) * perimeterCoolDecay * perimeterTailFade
        : 0.0;
    panPerimeterEmberUniforms.uIntensity.value = targetPerimeterHeat;
    panPerimeterEmberUniforms.uCoolProgress.value = activeCoolP;
    panPerimeterEmberUniforms.uTime.value = elapsed;
    panPerimeterEmberUniforms.uReducedMotion.value = reducedFlag;
    panPerimeterEmberMesh.visible = targetPerimeterHeat > 0.006;

    const heatSoakMask = getDrapeHeatSoakMask(drapeProgress);
    thermalHeatSoakMat.uniforms.uIntensity.value = heatSoakMask;
    thermalHeatSoakMesh.visible =
      isFireScenario && coolEmberActive && heatSoakMask > 0.004 && activeCoolP < 0.998;

    // 5B. Continuous gentle boiling water steam plume (`steam_plume` false-alarm scenario)
    const targetBoilPlume = isSteamScenario ? Math.max(0, 1 - drapeProgress * 1.4) : 0;
    boilingPlumeSmooth += (targetBoilPlume - boilingPlumeSmooth) * (1.0 - Math.exp(-5.0 * safeDt));
    boilingSteamUniforms.uTime.value = elapsed;
    boilingSteamUniforms.uStrength.value = boilingPlumeSmooth;
    boilingSteamUniforms.uReducedMotion.value = reducedFlag;
    boilingSteamMesh.visible = boilingPlumeSmooth > 0.005;

    if (isSteamScenario) {
      simmerWaterUniforms.uTime.value = elapsed;
      simmerWaterUniforms.uReducedMotion.value = reducedFlag;
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    markDisposed();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleClothPrewarmVisibility);
    }
    cancelIdleClothPrewarm();
    pendingDrapeProgress = null;
    isVisible = false;
    group.visible = false;

    flameLight.intensity = 0;
    if (!usesExternalFlameLight) {
      flameLight.dispose();
    }

    // Release texture references on owned materials & shader uniforms before GPU disposal
    flushFrameMat.normalMap = null;
    crosshairMat.map = null;
    crosshairMat.emissiveMap = null;
    touchControlMat.map = null;
    touchControlMat.emissiveMap = null;
    skilletExteriorMat.normalMap = null;
    skilletExteriorMat.emissiveMap = null;
    skilletHandleMat.normalMap = null;
    panInteriorMat.map = null;
    panInteriorMat.emissiveMap = null;
    panInteriorMat.normalMap = null;
    decoyPlateMat.map = null;
    skilletAoMat.map = null;
    plateAoMat.map = null;
    fireBloomMat.map = null;
    pullTabMat.map = null;
    pullTabMat.normalMap = null;

    flameUniforms.uNoiseTex.value = null;
    floorCausticUniforms.uNoiseTex.value = null;
    oilCausticsUniforms.uNoiseTex.value = null;
    simmerWaterUniforms.uNoiseTex.value = null;
    greaseSmokeUniforms.uNoiseTex.value = null;
    heatShimmerUniforms.uNoiseTex.value = null;
    steamUniforms.uNoiseTex.value = null;
    postSmotherWispUniforms.uNoiseTex.value = null;
    postSmotherShimmerUniforms.uNoiseTex.value = null;
    coolEmberUniforms.uNoiseTex.value = null;
    panPerimeterEmberUniforms.uNoiseTex.value = null;
    boilingSteamUniforms.uNoiseTex.value = null;

    for (const geo of new Set(ownedGeometries)) {
      geo.dispose();
    }
    for (const mat of new Set(ownedMaterials)) {
      mat.dispose();
    }
    // Dispose GPU texture wrappers while keeping module-level cached canvases intact for <15ms rebuilds
    for (const tex of new Set(ownedTextures)) {
      tex.dispose();
    }

    group.clear();
    ownedGeometries.length = 0;
    ownedMaterials.length = 0;
    ownedTextures.length = 0;
    pullTabs.length = 0;
    clothCache.length = 0;
  };

  const getPostSmotherAge = () => postSmotherAge;

  // Kick off non-blocking background chunked cloth prewarm shortly after rig creation
  scheduleIdleClothPrewarm(64);

  return {
    group,
    setVisible,
    setBlanketDrape,
    triggerSteamPuff,
    setSmotherAge,
    getPostSmotherAge,
    setScenario,
    setZoneStation,
    setPixelRatio,
    setViewportMobile,
    setEmberVisible,
    setEmberScale,
    stepClothPrewarm,
    isClothPrewarmed,
    getWorldFeatureAnchors,
    update,
    dispose,
  };
}

export function createFireCooktopRig(
  blanketMaterial: THREE.MeshStandardMaterial,
  aluminumMaterial: THREE.MeshStandardMaterial,
  darkMaterial: THREE.MeshStandardMaterial,
  externalFlameLight?: THREE.PointLight,
): FireCooktopRig {
  void darkMaterial;
  const tracker = createFireRigResourceTracker();
  let disposed = false;
  const group = new THREE.Group();
  group.name = "Kitchen_FireCooktop_Rig";
  group.position.set(0, 0, RIG_WORLD_Z);
  group.visible = false;

  const textures = buildFireRigTexturesSync(tracker);
  const cooktop = buildCooktopDeckPhase(group, tracker, textures, aluminumMaterial);
  const skillet = buildSkilletMeshPhase(group, tracker, textures);
  const scenarioProps = buildScenarioPropsPhase(
    group,
    tracker,
    textures,
    aluminumMaterial,
    () => disposed,
  );
  const flameCore = buildFlameCorePhase(group, tracker, textures, externalFlameLight);
  const emberAndSmoke = buildEmberAndSmokePhase(group, tracker, textures);
  const steamAndCooling = buildSteamAndCoolingPhase(group, tracker, textures);
  const boilingSteam = buildBoilingSteamPhase(group, tracker, textures);
  const cloth = buildClothPhase(
    group,
    tracker,
    textures,
    blanketMaterial,
    steamAndCooling.coolEmberUniforms,
  );

  return assembleFireCooktopRig(
    group,
    tracker,
    textures,
    cooktop,
    skillet,
    scenarioProps,
    flameCore,
    emberAndSmoke,
    steamAndCooling,
    boilingSteam,
    cloth,
    () => disposed,
    () => {
      disposed = true;
    },
  );
}

/**
 * Time-sliced asynchronous FireCooktopRig builder.
 * Splits every procedural texture draw (noise channels, skillet rim/bowl bounce maps,
 * brushed steel, induction crosshair, touch atlas, fire bloom sprite, decoy plate glaze,
 * pull tab) and every geometry/shader assembly phase across yieldSlice() checkpoints
 * so post-hero Chapter 3/4 rig assembly produces zero long-task spikes.
 */
export async function createFireCooktopRigAsync(
  blanketMaterial: THREE.MeshStandardMaterial,
  aluminumMaterial: THREE.MeshStandardMaterial,
  darkMaterial: THREE.MeshStandardMaterial,
  externalFlameLight?: THREE.PointLight,
  yieldSlice?: () => Promise<void>,
): Promise<FireCooktopRig> {
  void darkMaterial;
  const yieldNow = typeof yieldSlice === "function" ? yieldSlice : defaultYieldSlice;
  const yieldIfNeeded = createTimeSlicedYielder(yieldNow, 2.5);
  const tracker = createFireRigResourceTracker();
  let disposed = false;
  const group = new THREE.Group();
  group.name = "Kitchen_FireCooktop_Rig";
  group.position.set(0, 0, RIG_WORLD_Z);
  group.visible = false;

  try {
    const textures = await buildFireRigTexturesAsync(tracker, yieldIfNeeded);

    const cooktop = buildCooktopDeckPhase(group, tracker, textures, aluminumMaterial);
    await yieldIfNeeded(true);

    const skillet = buildSkilletMeshPhase(group, tracker, textures);
    await yieldIfNeeded(true);

    const scenarioProps = buildScenarioPropsPhase(
      group,
      tracker,
      textures,
      aluminumMaterial,
      () => disposed,
    );
    await yieldIfNeeded();

    const flameCore = buildFlameCorePhase(group, tracker, textures, externalFlameLight);
    await yieldIfNeeded(true);

    const emberAndSmoke = buildEmberAndSmokePhase(group, tracker, textures);
    await yieldIfNeeded();

    const steamAndCooling = buildSteamAndCoolingPhase(group, tracker, textures);
    await yieldIfNeeded();

    const boilingSteam = buildBoilingSteamPhase(group, tracker, textures);
    await yieldIfNeeded(true);

    const cloth = buildClothPhase(
      group,
      tracker,
      textures,
      blanketMaterial,
      steamAndCooling.coolEmberUniforms,
    );
    await yieldIfNeeded(true);

    return assembleFireCooktopRig(
      group,
      tracker,
      textures,
      cooktop,
      skillet,
      scenarioProps,
      flameCore,
      emberAndSmoke,
      steamAndCooling,
      boilingSteam,
      cloth,
      () => disposed,
      () => {
        disposed = true;
      },
    );
  } catch (err) {
    disposed = true;
    tracker.disposeAll();
    group.clear();
    throw err;
  }
}
