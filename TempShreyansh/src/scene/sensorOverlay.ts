import * as THREE from "three";

export interface SensorOverlayOptions {
  /** Defer cone/frustum/trajectory mesh & shader allocation until first setEnabled(true) or ensureBuilt(). Defaults to true for 0 ms hero boot cost. */
  deferMeshes?: boolean;
}

export interface SensorOverlayRig {
  group: THREE.Group;
  setEnabled: (enabled: boolean) => void;
  setReducedMotion?: (reduced: boolean) => void;
  setFireTargetInRange?: (active: number | boolean) => void;
  setChapter?: (chapter: string | null) => void;
  ensureBuilt: () => void;
  isBuilt: () => boolean;
  attachToRobot: (
    robotRoot: THREE.Object3D,
    headPanGroup?: THREE.Object3D | null,
    cameraTiltGroup?: THREE.Object3D | null,
  ) => void;
  update: (
    elapsed: number,
    standoffM: number,
    headYaw: number,
    visible: boolean,
    robotZ?: number,
    explodeProgress?: number,
    reducedMotion?: boolean,
    fireTargetInRange?: number | boolean,
  ) => void;
  dispose: () => void;
}

const ULTRASONIC_ORIGIN_X = 0;
const ULTRASONIC_ORIGIN_Y = 0.102;
const ULTRASONIC_ORIGIN_Z = 0.136;
const CAMERA_ORIGIN_X = 0;
const CAMERA_ORIGIN_Y = 0.08;
const CAMERA_ORIGIN_Z = 0.142;
// Wide-angle AR glass front bezel extends +14 mm forward of cameraTiltGroup pivot
const CAMERA_APERTURE_X = CAMERA_ORIGIN_X;
const CAMERA_APERTURE_Y = CAMERA_ORIGIN_Y;
const CAMERA_APERTURE_Z = CAMERA_ORIGIN_Z + 0.014;
const SKILLET_WORLD_Z = 0.46;
const STOWED_BAR_Y = 0.289;
const STOWED_BAR_Z = 0.215;
const DROP_BAR_Y = 0.088;
const DEFAULT_STANDOFF_M = 0.42;
const DEFAULT_ARC_SPAN_Z = SKILLET_WORLD_Z - STOWED_BAR_Z;
const DEFAULT_CAMERA_RANGE_Z = SKILLET_WORLD_Z - CAMERA_APERTURE_Z;
const ARC_CP1_Z_RATIO = (0.315 - STOWED_BAR_Z) / DEFAULT_ARC_SPAN_Z;
const ARC_CP2_Z_RATIO = (0.435 - STOWED_BAR_Z) / DEFAULT_ARC_SPAN_Z;

const MIN_STANDOFF_M = 0.35;
const MAX_STANDOFF_M = 0.6;
// HC-SR04 nominal 15° beamwidth (7.5° half-angle) + ±18° pan sector
const ULTRASONIC_HALF_ANGLE_RAD = (7.5 * Math.PI) / 180;
const FLOOR_ARC_HALF_ANGLE_RAD = (18 * Math.PI) / 180;
const BLANKET_HALF_WIDTH = 0.1775; // 14″ (0.355 m) spreader bar half-span

// 16:9 CSI camera optical frustum framing (matches #ai-vision-canvas 768×432, clears floor & cooktop)
const FRUSTUM_ASPECT_H_OVER_W = 9 / 16;
const FRUSTUM_MIN_BOT_Y = 0.018;
const DATA_FLOW_MAX_CAM_RANGE_Z = 0.34;

// Strict GPU draw-call culling & shader discard threshold (eliminates 0-alpha draw calls immediately)
const CULL_OPACITY_THRESHOLD = 0.002;
const TOGGLE_FADE_IN_S = 0.24;
const TOGGLE_FADE_OUT_S = 0.20;
const CHAPTER_FADE_IN_S = 0.22;
const CHAPTER_FADE_OUT_S = 0.18;
const DEFAULT_FRAME_DT = 1 / 60;

// Lazily computed 48-segment unit circle LUT for zero-allocation 3D HC-SR04 standoff wave rings
// 6 phase-locked 10 cm acoustic ring slots span the full 35–60 cm live standoff range with zero stretching
const ACOUSTIC_RING_PITCH_M = 0.10;
const WAVE_RING_MIN_Z = 0.06;
const WAVE_RING_COUNT = 6;
const WAVE_RING_SEGS = 48;
let cachedWaveRingTrig: { cos: Float32Array; sin: Float32Array } | null = null;
function getWaveRingTrig(): { cos: Float32Array; sin: Float32Array } {
  if (!cachedWaveRingTrig) {
    const cos = new Float32Array(WAVE_RING_SEGS + 1);
    const sin = new Float32Array(WAVE_RING_SEGS + 1);
    for (let i = 0; i <= WAVE_RING_SEGS; i++) {
      const angle = (i / WAVE_RING_SEGS) * Math.PI * 2;
      cos[i] = Math.cos(angle);
      sin[i] = Math.sin(angle);
    }
    cachedWaveRingTrig = { cos, sin };
  }
  return cachedWaveRingTrig;
}
const REDUCED_MOTION_RING_FRACS = [0.28, 0.58, 0.88] as const;

function stepLinearEnvelope(
  current: number,
  target: number,
  dt: number,
  fadeInS: number,
  fadeOutS: number,
): number {
  if (current === target) return target;
  if (target > current) {
    return Math.min(target, current + dt / Math.max(fadeInS, 0.001));
  }
  return Math.max(target, current - dt / Math.max(fadeOutS, 0.001));
}

// Floor protractor clears studio floor (0.000), tire AO (0.0022), explodedGuides datum (0.0030..0.0036),
// stainless counter reflection (0.00056), and flush induction cooktop glass + caustic (0.0050..0.00535)
const FLOOR_ARC_Y = 0.0066;

// Calibrated explode fade window (reaches 0 before PyroBotExperience hides ground overlays at 0.15)
const EXPLODE_FADE_START = 0.03;
const EXPLODE_FADE_END = 0.145;

// Quiet industrial instrument palette calibrated for #000000 dark obsidian studio:
// restrained monochrome --ink / --ink-muted with whisper-subtle desaturated cyan-emerald optical differentiation (zero neon bloom);
// --flame (#FF6A1A) activates strictly when an active fire target is inside range
const MONO_DEEP_HEX = "#10141B";
const MONO_MUTED_HEX = "#9AA3AE";
const MONO_INK_HEX = "#F3F4F6";
const SONIC_TINT_HEX = "#A8C9CE"; // Desaturated cool slate-cyan for HC-SR04 40 kHz cone & protractor
const OPTIC_TINT_HEX = "#A2C5B8"; // Desaturated sage-emerald for wide-angle AI camera frustum
const FLAME_ACCENT_HEX = "#FF6A1A";
const NOOP_RAYCAST: THREE.Object3D["raycast"] = () => {};

// Optical field mode IDs packed into aFieldData.x so ONE ShaderMaterial renders Cone, Floor Protractor, and AI Frustum
const FIELD_MODE_CONE = 0;
const FIELD_MODE_FLOOR = 1;
const FIELD_MODE_FRUSTUM = 2;

// Line channel & style profile IDs packed into aLineStyle so ONE ShaderMaterial renders all sensor wireframes & dashed trajectory arcs
const LINE_CH_OPTICAL = 0;
const LINE_CH_FLOOR = 1;
const LINE_CH_TRAJECTORY = 2;

const LINE_PROFILE_SOLID_MONO = 0;
const LINE_PROFILE_SOLID_FIRE_ACCENT = 1;
const LINE_PROFILE_DASH_PRIMARY = 2;
const LINE_PROFILE_DASH_SECONDARY = 3;
const LINE_PROFILE_SOLID_OPTIC = 4;

function writeSegment(
  out: Float32Array,
  offset: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  out[offset] = ax;
  out[offset + 1] = ay;
  out[offset + 2] = az;
  out[offset + 3] = bx;
  out[offset + 4] = by;
  out[offset + 5] = bz;
  return offset + 6;
}

function writeSegmentStyle(
  out: Float32Array,
  segIndex: number,
  alphaWeight: number,
  channel: number,
  profile: number,
): void {
  const o = segIndex * 8;
  out[o] = alphaWeight;
  out[o + 1] = channel;
  out[o + 2] = -1;
  out[o + 3] = profile;
  out[o + 4] = alphaWeight;
  out[o + 5] = channel;
  out[o + 6] = -1;
  out[o + 7] = profile;
}

function writeFrustumTri(
  posOut: Float32Array,
  normOut: Float32Array,
  offset: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  edgeA: THREE.Vector3,
  edgeB: THREE.Vector3,
  normal: THREE.Vector3,
): number {
  posOut[offset] = ax;
  posOut[offset + 1] = ay;
  posOut[offset + 2] = az;
  posOut[offset + 3] = bx;
  posOut[offset + 4] = by;
  posOut[offset + 5] = bz;
  posOut[offset + 6] = cx;
  posOut[offset + 7] = cy;
  posOut[offset + 8] = cz;

  edgeA.set(bx - ax, by - ay, bz - az);
  edgeB.set(cx - ax, cy - ay, cz - az);
  normal.crossVectors(edgeA, edgeB);
  if (normal.lengthSq() > 1e-10) {
    normal.normalize();
  } else {
    normal.set(0, 1, 0);
  }

  normOut[offset] = normal.x;
  normOut[offset + 1] = normal.y;
  normOut[offset + 2] = normal.z;
  normOut[offset + 3] = normal.x;
  normOut[offset + 4] = normal.y;
  normOut[offset + 5] = normal.z;
  normOut[offset + 6] = normal.x;
  normOut[offset + 7] = normal.y;
  normOut[offset + 8] = normal.z;
  return offset + 9;
}

/** Zero-allocation in-place cumulative arc-length update writing directly into both the LUT and aLineStyle.z. */
function computeLineDistancesInto(
  positions: Float32Array,
  vertexCount: number,
  outDistances: Float32Array,
  outStyles: Float32Array,
  styleAttr: THREE.BufferAttribute,
): void {
  outDistances[0] = 0;
  outStyles[2] = 0;
  let accum = 0;
  for (let i = 1; i < vertexCount; i++) {
    const prev = (i - 1) * 3;
    const curr = i * 3;
    const dx = positions[curr] - positions[prev];
    const dy = positions[curr + 1] - positions[prev + 1];
    const dz = positions[curr + 2] - positions[prev + 2];
    accum += Math.hypot(dx, dy, dz);
    outDistances[i] = accum;
    outStyles[i * 4 + 2] = accum;
  }
  styleAttr.needsUpdate = true;
}

/** Zero-allocation constant-speed interpolation along a sampled polyline using its cumulative arc-length LUT. */
function sampleArcLengthPoint(
  positions: Float32Array,
  distances: Float32Array,
  segments: number,
  u: number,
  out: THREE.Vector3,
): void {
  const totalLen = distances[segments];
  if (totalLen <= 1e-6) {
    out.set(positions[0], positions[1], positions[2]);
    return;
  }
  const targetDist = THREE.MathUtils.clamp(u, 0, 1) * totalLen;
  let lo = 0;
  let hi = segments;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (distances[mid] <= targetDist) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const segStart = distances[lo];
  const segSpan = distances[hi] - segStart;
  const frac = segSpan > 1e-6 ? (targetDist - segStart) / segSpan : 0;
  const o0 = lo * 3;
  const o1 = hi * 3;
  out.set(
    positions[o0] + (positions[o1] - positions[o0]) * frac,
    positions[o0 + 1] + (positions[o1 + 1] - positions[o0 + 1]) * frac,
    positions[o0 + 2] + (positions[o1 + 2] - positions[o0 + 2]) * frac,
  );
}

// ---------------------------------------------------------------------------
// Unified Optical Field ShaderMaterial (1 shared program for Cone + Floor Protractor + AI 16:9 Frustum)
// Guarantees 0 ANGLE HLSL X3595 warnings (all fwidth calls at unconditional top-level uniform control flow)
// and 0 HLSL X3571 warnings (strictly positive pow bases)
// ---------------------------------------------------------------------------
const OPTICAL_FIELD_VERT = /* glsl */ `
attribute vec4 aFieldData;

varying vec4 vFieldData;
varying vec3 vLocalPos;
varying vec3 vViewPos;
varying vec3 vViewNormal;
varying vec3 vNormX;
varying vec3 vNormY;
varying vec3 vNormZ;

void main() {
  vFieldData = aFieldData;
  vLocalPos = position;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mvPos.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  vNormX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
  vNormY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
  vNormZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * mvPos;
}
`;

const OPTICAL_FIELD_FRAG = /* glsl */ `
uniform float uTime;
uniform float uPulsePhase;
uniform float uStandoffM;
uniform float uMinStandoffM;
uniform float uSafeStandoffM;
uniform float uMaxStandoffM;
uniform float uConeSlope;
uniform float uHalfSectorRad;
uniform float uBeamHalfRad;
uniform float uCamRangeM;
uniform float uSafePlaneT;
uniform float uStandoffPlaneT;
uniform float uReducedMotion;
uniform float uFireActive;
uniform vec3 uModeOpacity;
uniform vec3 uDeepColor;
uniform vec3 uMidColor;
uniform vec3 uInkColor;
uniform vec3 uSonicColor;
uniform vec3 uOpticColor;
uniform vec3 uFlameColor;

varying vec4 vFieldData;
varying vec3 vLocalPos;
varying vec3 vViewPos;
varying vec3 vViewNormal;
varying vec3 vNormX;
varying vec3 vNormY;
varying vec3 vNormZ;

void main() {
  // Compute ALL screen-space derivatives unconditionally at top-level uniform control flow (0 HLSL X3595 warnings)
  float coneZ = clamp(vLocalPos.z, 0.0, 1.0);
  float coneZFw = max(fwidth(coneZ), 0.0028);
  vec2 radial = vLocalPos.xy;
  float rLen = length(radial);
  vec2 radialDir = rLen > 1e-5 ? (radial / rLen) : vec2(0.0, 1.0);
  float rxFw = max(fwidth(radialDir.x), 0.014);
  float ryFw = max(fwidth(radialDir.y), 0.014);

  float floorDistM = length(vLocalPos.xz);
  float floorAngle = vFieldData.y;
  float floorRFw = max(fwidth(floorDistM), 0.0014);
  float floorAFw = max(fwidth(floorAngle), 0.0022);

  float frT = clamp(vFieldData.y, 0.0, 1.0);
  float frEdgeU = vFieldData.z;
  float frLateralRaw = frEdgeU / max(frT, 0.02);
  float frTFw = max(fwidth(frT), 0.0035);
  float frSFw = max(fwidth(frLateralRaw), 0.005);

  float vLen = length(vViewPos);
  vec3 viewDir = vLen > 1e-5 ? (vViewPos / vLen) : vec3(0.0, 0.0, 1.0);
  float motionActive = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
  float fireLock = clamp(uFireActive, 0.0, 1.0);
  float standoffNorm = clamp(
    (uStandoffM - uMinStandoffM) / max(uMaxStandoffM - uMinStandoffM, 0.001),
    0.0,
    1.0
  );
  // Calibrated fixed 10 cm acoustic wave packet pitch so live standoff shifts (35–60 cm) reveal/recede wave rings cleanly without stretching
  float ringPitch = 0.10;
  float mode = vFieldData.x;

  vec3 finalCol = uInkColor;
  float alpha = 0.0;

  if (mode < 0.5) {
    // -------------------------------------------------------------------------
    // Mode 0: HC-SR04 15° Ultrasonic Cone (ultra-clean Fresnel edge falloff, zero dark-studio haze)
    // -------------------------------------------------------------------------
    float distM = coneZ * uStandoffM;
    float distFw = max(coneZFw * uStandoffM, 0.0020);

    vec3 localNormal = normalize(vec3(radialDir, -uConeSlope));
    vec3 coneViewNorm = normalize(vNormX * localNormal.x + vNormY * localNormal.y + vNormZ * localNormal.z);
    float ndotv = abs(dot(coneViewNorm, viewDir));

    // Crisp grazing-softened optical Fresnel falloff (positive floor avoids log2(0) NaN & X3571)
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 3.15);
    float grazingSoft = smoothstep(0.0, 0.14, ndotv);
    float rimSoft = fresnel * grazingSoft;

    float fadeNear = smoothstep(0.04, 0.18, coneZ);
    float fadeFar = 1.0 - smoothstep(0.84, 1.0, coneZ) * 0.44;
    float acousticAtten = 1.0 / (1.0 + distM * distM * 4.2);
    float axialEnvelope = fadeNear * fadeFar * (0.36 + 0.64 * acousticAtten);

    // Standoff-responsive 40 kHz outgoing range-ring pulse & returning echo crest (sharp narrow sigma, zero fog)
    float outPhase = fract(distM / ringPitch - uPulsePhase) - 0.5;
    float primaryPulse = exp(-(outPhase * outPhase) / (2.0 * 0.048 * 0.048)) * motionActive;

    float echoPhase = fract((uStandoffM - distM) / (ringPitch * 1.18) - uPulsePhase * 0.72) - 0.5;
    float echoProximity = mix(1.0, 0.42, standoffNorm);
    float echoPulse = exp(-(echoPhase * echoPhase) / (2.0 * 0.062 * 0.062))
      * smoothstep(0.28, 0.92, coneZ)
      * (0.16 * echoProximity)
      * motionActive;

    // Quiet 10 cm metric range-ring grid + 35 cm min / 42 cm nominal standoff contours
    float decimeterDist = abs(fract(distM * 10.0 + 0.5) - 0.5) * 0.1;
    float metricContour = (1.0 - smoothstep(distFw * 0.42, distFw * 1.45, decimeterDist))
      * smoothstep(0.07, 0.11, distM)
      * (1.0 - smoothstep(uStandoffM - 0.014, uStandoffM, distM));

    float proximity = 1.0 - smoothstep(uMinStandoffM, uSafeStandoffM + 0.02, uStandoffM);
    float minRingMask = step(uMinStandoffM - 0.004, uStandoffM);
    float minContour = (1.0 - smoothstep(distFw * 0.46, distFw * 1.65, abs(distM - uMinStandoffM)))
      * minRingMask
      * (0.55 + 0.45 * proximity);

    float safeRingMask = step(uSafeStandoffM - 0.004, uStandoffM);
    float safeContour = (1.0 - smoothstep(distFw * 0.50, distFw * 1.75, abs(distM - uSafeStandoffM)))
      * safeRingMask;

    float mouthContour = (1.0 - smoothstep(coneZFw * 0.45, coneZFw * 1.55, abs(coneZ - 0.992)))
      * (0.80 + 0.20 * proximity);

    // 4 branch-cut-free cardinal optical meridians
    float meridianX = 1.0 - smoothstep(rxFw * 0.38, rxFw * 1.40, abs(radialDir.x));
    float meridianY = 1.0 - smoothstep(ryFw * 0.38, ryFw * 1.40, abs(radialDir.y));
    float meridianGrid = max(meridianX, meridianY) * smoothstep(0.14, 0.28, coneZ) * 0.34;

    float facingWeight = gl_FrontFacing ? 1.0 : 0.18;
    float contourMix = clamp(
      metricContour * 0.34 + minContour * 0.52 + safeContour * 0.76 + mouthContour * 0.52 + meridianGrid * 0.22 + primaryPulse * 0.38,
      0.0,
      1.0
    );
    float baseMix = clamp(0.10 + rimSoft * 0.62 + primaryPulse * 0.24, 0.0, 1.0);
    vec3 sonicMid = mix(uMidColor, uSonicColor, 0.42);
    vec3 sonicInk = mix(uInkColor, uSonicColor, 0.24);
    vec3 monoCol = mix(mix(uDeepColor, sonicMid, baseMix), sonicInk, contourMix);
    // Subtle --flame accent strictly on terminal mouth & echo lock when active fire target is inside range
    float flameMask = clamp((mouthContour * 0.78 + echoPulse * 1.6) * fireLock, 0.0, 0.72);
    finalCol = mix(monoCol, uFlameColor, flameMask);

    // Near-zero flat interior veil (0.008) keeps dark studio crystal clean; static Fresnel balance preserves calm legibility under reduced motion
    float staticRimLift = (1.0 - motionActive) * rimSoft * 0.024;
    float fieldDensity = (0.008 + rimSoft * 0.205 + staticRimLift) * axialEnvelope;
    float waveContribution = (primaryPulse * 0.110 + echoPulse * 0.052) * (0.28 + 0.72 * rimSoft) * axialEnvelope;
    float contourContribution = (
      metricContour * 0.092 +
      minContour * 0.135 +
      safeContour * 0.190 +
      mouthContour * (0.105 + 0.055 * max(proximity, fireLock)) +
      meridianGrid * 0.048
    ) * (0.42 + 0.58 * rimSoft) * fadeNear;

    alpha = clamp((fieldDensity + waveContribution + contourContribution) * facingWeight * uModeOpacity.x, 0.0, 0.34);
  } else if (mode < 1.5) {
    // -------------------------------------------------------------------------
    // Mode 1: Calibrated 35-60 cm Floor Range Protractor (monochrome + phase-locked standoff sweep)
    // -------------------------------------------------------------------------
    float absAngle = abs(floorAngle);

    float inActiveRange = smoothstep(0.08, 0.14, floorDistM)
      * (1.0 - smoothstep(uStandoffM - floorRFw, uStandoffM + floorRFw, floorDistM));
    float inCorridor = smoothstep(uMinStandoffM - floorRFw, uMinStandoffM + floorRFw, floorDistM)
      * (1.0 - smoothstep(uMaxStandoffM - floorRFw, uMaxStandoffM + floorRFw, floorDistM));
    float inActiveCorridor = smoothstep(uMinStandoffM - floorRFw, uMinStandoffM + floorRFw, floorDistM)
      * (1.0 - smoothstep(uStandoffM - floorRFw, uStandoffM + floorRFw, floorDistM));

    // Depth-softened radial & ±18° angular edge feathering into #000000 obsidian
    float edgeFeather = 1.0 - smoothstep(uHalfSectorRad * 0.86, uHalfSectorRad, absAngle);
    float outerFeather = 1.0 - smoothstep(uMaxStandoffM - 0.025, uMaxStandoffM, floorDistM) * 0.25;

    float decimeterDist = abs(fract(floorDistM * 10.0 + 0.5) - 0.5) * 0.1;
    float decimeterRing = (1.0 - smoothstep(floorRFw * 0.45, floorRFw * 1.55, decimeterDist))
      * smoothstep(0.16, 0.19, floorDistM)
      * (1.0 - smoothstep(uMaxStandoffM - 0.02, uMaxStandoffM, floorDistM));

    float minArc = 1.0 - smoothstep(floorRFw * 0.48, floorRFw * 1.65, abs(floorDistM - uMinStandoffM));
    float safeArc = 1.0 - smoothstep(floorRFw * 0.50, floorRFw * 1.75, abs(floorDistM - uSafeStandoffM));
    float maxArc = 1.0 - smoothstep(floorRFw * 0.45, floorRFw * 1.55, abs(floorDistM - uMaxStandoffM));
    float proximity = 1.0 - smoothstep(uMinStandoffM, uSafeStandoffM + 0.02, uStandoffM);
    float liveArc = 1.0 - smoothstep(floorRFw * 0.55, floorRFw * 1.90, abs(floorDistM - uStandoffM));

    float beamLine = (1.0 - smoothstep(floorAFw * 0.45, floorAFw * 1.55, abs(absAngle - uBeamHalfRad)))
      * smoothstep(0.10, 0.16, floorDistM);
    float boresightLine = (1.0 - smoothstep(floorAFw * 0.40, floorAFw * 1.40, absAngle))
      * smoothstep(0.10, 0.16, floorDistM)
      * 0.58;

    // Phase-locked with ultrasonic cone range-ring pulse wave (sharp narrow ring, zero floor haze)
    float sweepPhase = fract(floorDistM / ringPitch - uPulsePhase) - 0.5;
    float sweepPulse = exp(-(sweepPhase * sweepPhase) / (2.0 * 0.052 * 0.052))
      * inActiveRange
      * motionActive
      * (0.42 + 0.58 * (1.0 - smoothstep(uBeamHalfRad, uHalfSectorRad, absAngle)));

    float baseFill = (inCorridor * 0.016 + inActiveCorridor * 0.032 + inActiveRange * 0.010)
      * edgeFeather
      * outerFeather;
    float gridContribution = (
      decimeterRing * 0.072 +
      minArc * (0.14 + 0.05 * proximity) +
      safeArc * 0.155 +
      maxArc * 0.095 +
      beamLine * 0.082 +
      boresightLine * 0.068
    ) * (0.35 + 0.65 * edgeFeather);
    float liveContribution = liveArc * (0.30 + 0.09 * max(proximity, fireLock));
    float waveContribution = sweepPulse * 0.075 * edgeFeather;

    float contourMix = clamp(liveArc * 0.88 + safeArc * 0.50 + minArc * 0.42 + decimeterRing * 0.24 + sweepPulse * 0.30, 0.0, 1.0);
    vec3 floorMid = mix(uMidColor, uSonicColor, 0.36);
    vec3 floorInk = mix(uInkColor, uSonicColor, 0.20);
    vec3 monoCol = mix(
      mix(uDeepColor, floorMid, clamp(0.20 + inActiveCorridor * 0.34 + sweepPulse * 0.42, 0.0, 1.0)),
      floorInk,
      contourMix
    );
    // Subtle --flame accent strictly on the live standoff cursor arc when an active fire target is inside range
    float flameMask = clamp(liveArc * 0.72 * fireLock, 0.0, 0.72);
    finalCol = mix(monoCol, uFlameColor, flameMask);

    alpha = clamp((baseFill + gridContribution + liveContribution + waveContribution) * uModeOpacity.y, 0.0, 0.38);
  } else {
    // -------------------------------------------------------------------------
    // Mode 2: AI Camera Wide-Angle 16:9 Optical Frustum (ultra-clean Fresnel glass, zero dark haze)
    // -------------------------------------------------------------------------
    float depthM = frT * uCamRangeM;
    float depthFw = max(frTFw * uCamRangeM, 0.0022);
    float lateralS = clamp(frEdgeU / max(frT, 0.002), 0.0, 1.0);

    float nLen = length(vViewNormal);
    vec3 viewNorm = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float ndotv = abs(dot(viewNorm, viewDir));
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 2.85) * smoothstep(0.0, 0.16, ndotv);

    // Smooth analytical edge-to-center optical falloff so flat frustum panes stay crystal clear in the center
    float edgeDist = min(lateralS, 1.0 - lateralS);
    float edgeFalloff = pow(max(1.0 - clamp(edgeDist * 2.0, 0.0, 1.0), 0.0001), 3.10) * smoothstep(0.04, 0.18, frT);
    float cornerCrease = (1.0 - smoothstep(0.0, 0.056, edgeDist)) * smoothstep(0.04, 0.18, frT);

    // Coplanar 10 cm metric depth rings + live standoff-responsive 35 cm minimum clearance plane + focal border
    float decimeterDist = abs(fract(depthM * 10.0 + 0.5) - 0.5) * 0.1;
    float depthContour = (1.0 - smoothstep(depthFw * 0.45, depthFw * 1.50, decimeterDist))
      * smoothstep(0.075, 0.115, depthM)
      * (1.0 - smoothstep(uCamRangeM - 0.018, uCamRangeM, depthM));

    float safePlaneContour = (1.0 - smoothstep(frTFw * 0.50, frTFw * 1.75, abs(frT - uSafePlaneT)))
      * smoothstep(0.16, 0.26, frT);
    float standoffPlaneContour = (1.0 - smoothstep(frTFw * 0.48, frTFw * 1.65, abs(frT - uStandoffPlaneT)))
      * smoothstep(0.20, 0.32, frT)
      * (1.0 - smoothstep(0.95, 0.995, uStandoffPlaneT));
    float focalBorderContour = (1.0 - smoothstep(frTFw * 0.48, frTFw * 1.65, abs(frT - 0.992))) * 0.72;

    // Restrained Leica viewfinder rule-of-thirds hairlines cleanly masked away from apex
    float thirdDist = min(abs(lateralS - 0.333333), abs(lateralS - 0.666667));
    float thirdsGrid = (1.0 - smoothstep(frSFw * 0.42, frSFw * 1.50, thirdDist))
      * smoothstep(0.22, 0.38, frT)
      * (1.0 - smoothstep(0.92, 1.0, frT))
      * 0.28;

    // Standoff-synchronized optical range pulse traveling along frustum ribs (narrow sharp crest, Fresnel-weighted)
    float scanPhase = fract(depthM / (ringPitch * 1.35) - uPulsePhase * 0.65) - 0.5;
    float scanBand = exp(-(scanPhase * scanPhase) / (2.0 * 0.045 * 0.045))
      * motionActive
      * (0.32 + 0.68 * max(fresnel, edgeFalloff))
      * smoothstep(0.08, 0.22, frT)
      * (1.0 - smoothstep(0.86, 1.0, frT));

    float fadeNear = smoothstep(0.03, 0.20, frT);
    float fadeFar = 1.0 - smoothstep(0.76, 1.0, frT) * 0.34;
    float facingWeight = gl_FrontFacing ? 1.0 : 0.20;

    float staticFrustumLift = (1.0 - motionActive) * fresnel * 0.014;
    float contourEnergy = depthContour * 0.078 + safePlaneContour * 0.145 + standoffPlaneContour * 0.135 + focalBorderContour * 0.105 + thirdsGrid * 0.052;
    float bodyEnergy = (0.005 + fresnel * 0.090 + staticFrustumLift + edgeFalloff * 0.044 + cornerCrease * 0.048 + scanBand * 0.040) * fadeNear * fadeFar;

    vec3 opticMid = mix(uMidColor, uOpticColor, 0.44);
    vec3 opticInk = mix(uInkColor, uOpticColor, 0.26);
    vec3 monoCol = mix(
      mix(uDeepColor, opticMid, clamp(0.18 + fresnel * 0.56 + edgeFalloff * 0.30 + cornerCrease * 0.22, 0.0, 1.0)),
      opticInk,
      clamp(depthContour * 0.38 + safePlaneContour * 0.72 + standoffPlaneContour * 0.76 + focalBorderContour * 0.60 + thirdsGrid * 0.28 + scanBand * 0.45, 0.0, 1.0)
    );
    // Subtle --flame focal-plane lock accent strictly when an active fire target is inside range
    float flameMask = clamp((safePlaneContour * 0.46 + standoffPlaneContour * 0.56 + focalBorderContour * 0.68) * fireLock, 0.0, 0.68);
    finalCol = mix(monoCol, uFlameColor, flameMask);

    alpha = clamp((bodyEnergy + contourEnergy * (0.42 + 0.58 * max(fresnel, edgeFalloff))) * facingWeight * uModeOpacity.z, 0.0, 0.20);
  }

  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(finalCol, alpha);
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Unified Precision Instrument Hairline ShaderMaterial (1 shared program for ALL sensor wireframes & dashed trajectory arcs)
// Replaces 5 LineBasicMaterial/LineDashedMaterial instances with world-space fwidth AA dashes & zero HLSL X3595 warnings
// ---------------------------------------------------------------------------
const SENSOR_LINE_VERT = /* glsl */ `
attribute vec4 aLineStyle;

uniform vec3 uChannelOpacity;

varying float vAlpha;
varying float vDashCoord;
varying float vProfile;
varying float vChannel;

void main() {
  float ch = aLineStyle.y;
  float chOp = uChannelOpacity.x;
  if (ch > 1.5) {
    chOp = uChannelOpacity.z;
  } else if (ch > 0.5) {
    chOp = uChannelOpacity.y;
  }

  vAlpha = aLineStyle.x * chOp;
  vDashCoord = aLineStyle.z;
  vProfile = aLineStyle.w;
  vChannel = ch;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SENSOR_LINE_FRAG = /* glsl */ `
uniform vec3 uInkColor;
uniform vec3 uMutedColor;
uniform vec3 uSonicColor;
uniform vec3 uOpticColor;
uniform vec3 uFlameColor;
uniform float uFireActive;

varying float vAlpha;
varying float vDashCoord;
varying float vProfile;
varying float vChannel;

void main() {
  // Unconditional top-level fwidth preserves uniform control flow (0 ANGLE HLSL X3595 warnings)
  float dashFw = max(fwidth(vDashCoord), 0.0005);
  float isDashed = step(0.0, vDashCoord);
  float isOpticSolid = step(3.5, vProfile);
  float isSecondaryDash = step(2.5, vProfile) * (1.0 - isOpticSolid);
  float period = mix(0.027, 0.025, isSecondaryDash);
  float duty = mix(0.59, 0.40, isSecondaryDash);

  float cycle = fract(max(vDashCoord, 0.0) / period);
  float edgeFw = clamp(dashFw / period, 0.015, 0.18);
  float dashOn = smoothstep(0.0, edgeFw, cycle)
    * (1.0 - smoothstep(duty - edgeFw, duty + edgeFw, cycle));
  float dashMask = mix(1.0, dashOn, isDashed);

  float alpha = clamp(vAlpha * dashMask, 0.0, 1.0);
  if (alpha <= 0.002) discard;

  float fireLock = clamp(uFireActive, 0.0, 1.0);
  float isTrajectoryCh = step(1.5, vChannel);
  vec3 sonicBase = mix(uInkColor, uSonicColor, 0.34);
  vec3 opticBase = mix(uInkColor, uOpticColor, 0.38);
  vec3 trajBase = mix(uInkColor, uMutedColor, isSecondaryDash * 0.65);
  vec3 sensorBase = mix(sonicBase, opticBase, isOpticSolid);
  vec3 quietBase = mix(sensorBase, trajBase, isTrajectoryCh);

  // Restrained monochrome/cyan-emerald at rest; subtle --flame accent strictly on target reticle & trajectory when fire is in range
  float fireEligible = step(0.5, vProfile) * (1.0 - isOpticSolid);
  float accentWeight = fireEligible * mix(0.82, 0.56, isSecondaryDash);
  vec3 finalCol = mix(quietBase, uFlameColor, fireLock * accentWeight);

  gl_FragColor = vec4(finalCol, alpha);
  #include <colorspace_fragment>
}
`;

/** Analytic inverse of easeInOutCubic on [0, 1] used to recover explode progress from component Z offsets. */
function invertEaseInOutCubic(u: number): number {
  const clamped = THREE.MathUtils.clamp(u, 0, 1);
  if (clamped <= 0.5) {
    return Math.cbrt(clamped * 0.25);
  }
  return 1 - Math.cbrt((1 - clamped) * 0.25);
}

export function createSensorOverlay(
  options?: SensorOverlayOptions,
): SensorOverlayRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const group = new THREE.Group();
  group.name = "SensorKinematicOverlay";
  group.visible = false;
  group.matrixWorldAutoUpdate = false;

  // Named pivots exist immediately so callers can safely query/reparent them even before meshes build
  const ultrasonicPivot = new THREE.Group();
  ultrasonicPivot.name = "UltrasonicConePivot";
  ultrasonicPivot.position.set(ULTRASONIC_ORIGIN_X, ULTRASONIC_ORIGIN_Y, ULTRASONIC_ORIGIN_Z);
  group.add(ultrasonicPivot);

  const floorArcPivot = new THREE.Group();
  floorArcPivot.name = "UltrasonicFloorRangeArc";
  floorArcPivot.position.set(ULTRASONIC_ORIGIN_X, FLOOR_ARC_Y, ULTRASONIC_ORIGIN_Z);
  group.add(floorArcPivot);

  const cameraFrustumGroup = new THREE.Group();
  cameraFrustumGroup.name = "AICameraOpticalFrustum";
  group.add(cameraFrustumGroup);

  const trajectoryGroup = new THREE.Group();
  trajectoryGroup.name = "BlanketArmReachTrajectory";
  group.add(trajectoryGroup);

  const CENTER_ARC_SEGMENTS = 56;
  const SIDE_ARC_SEGMENTS = 44;
  const crossInner = 0.0075;
  const crossOuter = 0.021;

  let built = false;
  let disposed = false;
  let enabled = false;
  let lastExternalVisible = true;
  let lastLocalTargetZ = Number.NaN;
  let prevRobotZ = Number.NaN;
  let prevStandoffM = Number.NaN;
  let worldLockedTargetMode = false;
  let fireLockOverride: number | null = null;
  let fireLockSmooth = 0;

  // Phase-continuous standoff-responsive pulse accumulator (zero allocations, zero phase-jump when standoffM changes)
  let pulsePhase = 0;
  let lastPulseElapsed = Number.NaN;
  // Static-equilibrium dirty cache when reduced motion is active
  let lastStaticStandoff = Number.NaN;
  let lastStaticYaw = Number.NaN;
  let lastStaticRobotZ = Number.NaN;
  let lastStaticExplode = Number.NaN;
  let lastStaticFire = Number.NaN;
  let wasReducedStatic = false;

  // Smooth reversible crossfade envelopes for View-menu toggle & chapter boundaries (0..1)
  let toggleRaw = 0;
  let chapterRaw = 0;
  let lastEnvelopeElapsed = Number.NaN;
  let isFadingOutCones = false;
  let selfCulled = true;
  let ultrasonicPivotVis = false;
  let frustumPivotVis = false;
  let floorPivotVis = false;
  let trajPivotVis = false;

  // Chapter bleed guard: zero visual bleed into Hero ("meet-pyro"), What is Pyro ("what-is-pyro"), or Why Pyro ("why-pyro")
  let chapterOverride: string | null = null;
  let cachedStageStickyEl: HTMLElement | null = null;

  const isChapterBlocked = (): boolean => {
    let ch = chapterOverride;
    if (ch === null && typeof document !== "undefined") {
      if (!cachedStageStickyEl || !cachedStageStickyEl.isConnected) {
        cachedStageStickyEl = document.getElementById("stage-sticky");
      }
      ch = cachedStageStickyEl?.dataset?.chapter ?? null;
    }
    return ch === "meet-pyro" || ch === "what-is-pyro" || ch === "why-pyro";
  };

  // Guard pivot .visible so (a) opacity <= 0.002 culling stays authoritative even when host refreshes
  // pivot flags, (b) View-menu toggle OFF completes its 200 ms fade-out without snapping, and
  // (c) external group.visible = false (GLB export / studio closeups / robot eye pass) hides instantly.
  const installPivotVisibilityGuard = (
    pivot: THREE.Group,
    getInternal: () => boolean,
    setInternal: (v: boolean) => void,
    isConePivot: boolean,
  ): void => {
    Object.defineProperty(pivot, "visible", {
      configurable: true,
      enumerable: true,
      get(): boolean {
        if (disposed || !group.visible) {
          return false;
        }
        return getInternal();
      },
      set(next: boolean): void {
        if (disposed) {
          setInternal(false);
          return;
        }
        if (!group.visible) {
          return;
        }
        if (next && !getInternal()) {
          return;
        }
        if (!next && isConePivot && isFadingOutCones) {
          return;
        }
        setInternal(Boolean(next));
      },
    });
  };
  installPivotVisibilityGuard(
    ultrasonicPivot,
    () => ultrasonicPivotVis,
    (v) => {
      ultrasonicPivotVis = v;
    },
    true,
  );
  installPivotVisibilityGuard(
    cameraFrustumGroup,
    () => frustumPivotVis,
    (v) => {
      frustumPivotVis = v;
    },
    true,
  );
  installPivotVisibilityGuard(
    floorArcPivot,
    () => floorPivotVis,
    (v) => {
      floorPivotVis = v;
    },
    false,
  );
  installPivotVisibilityGuard(
    trajectoryGroup,
    () => trajPivotVis,
    (v) => {
      trajPivotVis = v;
    },
    false,
  );

  // Automatic prefers-reduced-motion tracking (instant calm static equilibrium under reduced motion)
  let mediaReducedMotion = false;
  let reducedMotionOverride: boolean | null = null;
  let motionMediaQuery: MediaQueryList | null = null;

  let cachedRobotRoot: THREE.Object3D | null = null;
  let cachedBlanketComp: THREE.Object3D | null = null;
  let cachedUltrasonicComp: THREE.Object3D | null = null;
  let cachedLedIrComp: THREE.Object3D | null = null;
  let cachedLowerDeckComp: THREE.Object3D | null = null;
  let cachedSceneRoot: THREE.Object3D | null = null;
  let cachedCooktopGroup: THREE.Object3D | null = null;
  let cachedFlameMesh: THREE.Mesh | null = null;

  // Strictly 2 custom ShaderMaterials for the entire sensor overlay rig (1 optical field + 1 instrument line shader)
  let opticalFieldMat!: THREE.ShaderMaterial;
  let sensorLineMat!: THREE.ShaderMaterial;
  let ultrasonicConeMesh!: THREE.Mesh;
  let coneOutline!: THREE.LineSegments;
  let ultrasonicWaveRings!: THREE.LineSegments;
  let waveRingsGeo!: THREE.BufferGeometry;
  let waveRingPositions!: Float32Array;
  let waveRingPosAttr!: THREE.BufferAttribute;
  let waveRingStyles!: Float32Array;
  let waveRingStyleAttr!: THREE.BufferAttribute;
  let activeWaveRingSegs = 0;
  let floorSectorMesh!: THREE.Mesh;
  let floorRays!: THREE.LineSegments;
  let frustumWireframe!: THREE.LineSegments;
  let frustumFaces!: THREE.Mesh;
  let frustumLinePositions!: Float32Array;
  let frustumLinePosAttr!: THREE.BufferAttribute;
  let frustumFacePositions!: Float32Array;
  let frustumFacePosAttr!: THREE.BufferAttribute;
  let frustumFaceNormals!: Float32Array;
  let frustumFaceNormAttr!: THREE.BufferAttribute;
  let centerSwingCurve!: THREE.CubicBezierCurve3;
  let centerArcPositions!: Float32Array;
  let centerArcPosAttr!: THREE.BufferAttribute;
  let centerArcStyles!: Float32Array;
  let centerArcStyleAttr!: THREE.BufferAttribute;
  let centerArcDistances!: Float32Array;
  let centerArcLine!: THREE.Line;
  let barDropPositions!: Float32Array;
  let barDropPosAttr!: THREE.BufferAttribute;
  let barDropSegments!: THREE.LineSegments;
  let tracerMat!: THREE.MeshBasicMaterial;
  let tracerDot!: THREE.Mesh;

  const sideArcRigs: Array<{
    curve: THREE.CubicBezierCurve3;
    positions: Float32Array;
    posAttr: THREE.BufferAttribute;
    styles: Float32Array;
    styleAttr: THREE.BufferAttribute;
    distances: Float32Array;
    line: THREE.Line;
  }> = [];

  const tempCurvePt = new THREE.Vector3();
  const tracerPos = new THREE.Vector3();
  const crestPos = new THREE.Vector3();
  const triEdgeA = new THREE.Vector3();
  const triEdgeB = new THREE.Vector3();
  const triNormal = new THREE.Vector3();
  let monoInkColor: THREE.Color | null = null;
  let flameAccentColor: THREE.Color | null = null;
  let activeTracerColor: THREE.Color | null = null;

  const unitConeSlope = Math.tan(ULTRASONIC_HALF_ANGLE_RAD);
  let lastWaveRingStandoff = Number.NaN;
  let lastWaveRingPhase = Number.NaN;
  let lastWaveRingReduced = false;

  /**
   * Updates the 3D HC-SR04 standoff acoustic wave rings in-place (zero GC, zero per-frame trig).
   * - Normal motion: phase-locked 1:1 to the 10 cm shader wavelength (`uPulsePhase`) so rings emerge/recede
   *   seamlessly across live 35–60 cm Supervisor standoff slider updates without stretching, drawing only active rings.
   * - Reduced motion: settles to 3 calm calibrated static intervals spanning [0.06 m .. clampedStandoff].
   */
  const updateWaveRings = (
    clampedStandoff: number,
    phaseValue: number,
    reduced: boolean,
  ): void => {
    if (!built || disposed) {
      return;
    }
    const phaseFrac = reduced ? 0 : (((phaseValue % 1) + 1) % 1);
    if (
      reduced === lastWaveRingReduced &&
      Math.abs(clampedStandoff - lastWaveRingStandoff) <= 1e-4 &&
      (reduced || Math.abs(phaseFrac - lastWaveRingPhase) <= 1e-4)
    ) {
      return;
    }
    lastWaveRingStandoff = clampedStandoff;
    lastWaveRingPhase = phaseFrac;
    lastWaveRingReduced = reduced;

    const minZ = WAVE_RING_MIN_Z;
    const spanZ = Math.max(0.08, clampedStandoff - minZ);
    const segsPerRing = WAVE_RING_SEGS;
    const { cos: waveRingCos, sin: waveRingSin } = getWaveRingTrig();
    let segIdx = 0;

    if (reduced) {
      for (let r = 0; r < REDUCED_MOTION_RING_FRACS.length; r++) {
        const frac = REDUCED_MOTION_RING_FRACS[r];
        const ringZ = minZ + spanZ * frac;
        const ringR = ringZ * unitConeSlope;
        const alphaW = (0.52 + 0.34 * frac) * (0.56 + r * 0.14);
        const profile =
          frac > 0.72 ? LINE_PROFILE_SOLID_FIRE_ACCENT : LINE_PROFILE_SOLID_MONO;

        for (let s = 0; s < segsPerRing; s++) {
          const c0 = waveRingCos[s];
          const s0 = waveRingSin[s];
          const c1 = waveRingCos[s + 1];
          const s1 = waveRingSin[s + 1];
          const po = segIdx * 6;
          waveRingPositions[po] = c0 * ringR;
          waveRingPositions[po + 1] = s0 * ringR;
          waveRingPositions[po + 2] = ringZ;
          waveRingPositions[po + 3] = c1 * ringR;
          waveRingPositions[po + 4] = s1 * ringR;
          waveRingPositions[po + 5] = ringZ;

          writeSegmentStyle(waveRingStyles, segIdx, alphaW, LINE_CH_OPTICAL, profile);
          segIdx++;
        }
      }
    } else {
      for (let k = 0; k < WAVE_RING_COUNT; k++) {
        // Matches OPTICAL_FIELD_FRAG peak crest: fract(distM / 0.10 - uPulsePhase) == 0.5
        const ringZ = (k + 0.5 + phaseFrac) * ACOUSTIC_RING_PITCH_M;
        if (ringZ <= minZ + 0.0005 || ringZ >= clampedStandoff - 0.003) {
          continue;
        }
        const frac = THREE.MathUtils.clamp((ringZ - minZ) / spanZ, 0, 1);
        const nearFade = THREE.MathUtils.smoothstep(ringZ, minZ, minZ + 0.055);
        const farFade =
          1 - THREE.MathUtils.smoothstep(ringZ, clampedStandoff - 0.055, clampedStandoff - 0.003);
        const envFade = nearFade * farFade;
        if (envFade <= 0.01) {
          continue;
        }
        const ringR = ringZ * unitConeSlope;
        const alphaW = (0.52 + 0.36 * frac) * envFade;
        const profile =
          frac > 0.72 ? LINE_PROFILE_SOLID_FIRE_ACCENT : LINE_PROFILE_SOLID_MONO;

        for (let s = 0; s < segsPerRing; s++) {
          const c0 = waveRingCos[s];
          const s0 = waveRingSin[s];
          const c1 = waveRingCos[s + 1];
          const s1 = waveRingSin[s + 1];
          const po = segIdx * 6;
          waveRingPositions[po] = c0 * ringR;
          waveRingPositions[po + 1] = s0 * ringR;
          waveRingPositions[po + 2] = ringZ;
          waveRingPositions[po + 3] = c1 * ringR;
          waveRingPositions[po + 4] = s1 * ringR;
          waveRingPositions[po + 5] = ringZ;

          writeSegmentStyle(waveRingStyles, segIdx, alphaW, LINE_CH_OPTICAL, profile);
          segIdx++;
        }
      }
    }

    activeWaveRingSegs = segIdx;
    waveRingsGeo.setDrawRange(0, segIdx * 2);
    waveRingPosAttr.needsUpdate = true;
    waveRingStyleAttr.needsUpdate = true;
  };

  const applyImmediateReducedMotionState = (): void => {
    if (!built || disposed) {
      return;
    }
    const reduced =
      reducedMotionOverride !== null ? reducedMotionOverride : mediaReducedMotion;
    opticalFieldMat.uniforms.uReducedMotion.value = reduced ? 1 : 0;
    wasReducedStatic = false;
    if (reduced) {
      opticalFieldMat.uniforms.uTime.value = 0;
      opticalFieldMat.uniforms.uPulsePhase.value = 0;
      const curStandoff =
        Number.isFinite(prevStandoffM) ? prevStandoffM : DEFAULT_STANDOFF_M;
      updateWaveRings(curStandoff, 0, true);
      sampleArcLengthPoint(
        centerArcPositions,
        centerArcDistances,
        CENTER_ARC_SEGMENTS,
        0.5,
        tracerPos,
      );
      tracerDot.position.copy(tracerPos);
    }
  };

  let motionQueryInitialized = false;
  const onMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    mediaReducedMotion = Boolean(event.matches);
    applyImmediateReducedMotionState();
  };
  const ensureMotionQuery = (): void => {
    if (motionQueryInitialized || disposed) return;
    motionQueryInitialized = true;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      try {
        motionMediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        mediaReducedMotion = Boolean(motionMediaQuery.matches);
        if (typeof motionMediaQuery.addEventListener === "function") {
          motionMediaQuery.addEventListener("change", onMotionPreferenceChange);
        } else if (typeof motionMediaQuery.addListener === "function") {
          motionMediaQuery.addListener(onMotionPreferenceChange);
        }
      } catch {
        motionMediaQuery = null;
      }
    }
  };

  // Smooth cubic bezier tracing the 14″ spreader bar from stowed (0, 0.289, 0.215)
  // forward over clearance crest down to skillet suppression drop line
  const buildSwingCurve = (xOffset: number): THREE.CubicBezierCurve3 =>
    new THREE.CubicBezierCurve3(
      new THREE.Vector3(xOffset, STOWED_BAR_Y, STOWED_BAR_Z),
      new THREE.Vector3(xOffset, 0.365, 0.315),
      new THREE.Vector3(xOffset, 0.255, 0.435),
      new THREE.Vector3(xOffset, DROP_BAR_Y, SKILLET_WORLD_Z),
    );

  const sampleCurveInto = (
    curve: THREE.CubicBezierCurve3,
    segments: number,
    out: Float32Array,
    attr: THREE.BufferAttribute,
    distances: Float32Array,
    styles: Float32Array,
    styleAttr: THREE.BufferAttribute,
  ): void => {
    for (let i = 0; i <= segments; i++) {
      curve.getPoint(i / segments, tempCurvePt);
      const o = i * 3;
      out[o] = tempCurvePt.x;
      out[o + 1] = tempCurvePt.y;
      out[o + 2] = tempCurvePt.z;
    }
    attr.needsUpdate = true;
    computeLineDistancesInto(out, segments + 1, distances, styles, styleAttr);
  };

  /**
   * Probes the live scene graph (cached O(1) after discovery) to determine whether an active
   * kitchen pan fire is currently burning inside the sensor & blanket reach envelope.
   * Ensures --flame (#FF6A1A) appears strictly when an active fire target is inside range.
   */
  const detectActiveFireInRange = (
    clampedStandoff: number,
    safeHeadYaw: number,
    safeRobotZ: number,
  ): number => {
    const robotParent = group.parent;
    const sceneRoot = robotParent?.parent ?? null;
    if (!sceneRoot) {
      return 0;
    }

    if (sceneRoot !== cachedSceneRoot) {
      cachedSceneRoot = sceneRoot;
      cachedCooktopGroup = null;
      cachedFlameMesh = null;
    }

    if (!cachedCooktopGroup || cachedCooktopGroup.parent !== sceneRoot) {
      cachedCooktopGroup = null;
      cachedFlameMesh = null;
      const children = sceneRoot.children;
      for (let i = 0; i < children.length; i++) {
        if (children[i].name === "Kitchen_FireCooktop_Rig") {
          cachedCooktopGroup = children[i];
          const found = cachedCooktopGroup.getObjectByName("Volumetric_GLSL_Flame");
          cachedFlameMesh = found && (found as THREE.Mesh).isMesh ? (found as THREE.Mesh) : null;
          break;
        }
      }
    }

    if (!cachedCooktopGroup || !cachedCooktopGroup.visible) {
      return 0;
    }
    if (!cachedFlameMesh || !cachedFlameMesh.visible) {
      return 0;
    }

    // Verify active fire target sits inside the rover's forward range & pan sector
    const targetDistM = cachedCooktopGroup.position.z - (safeRobotZ + ULTRASONIC_ORIGIN_Z);
    if (targetDistM < 0.06 || targetDistM > clampedStandoff + 0.18) {
      return 0;
    }
    if (Math.abs(safeHeadYaw) > FLOOR_ARC_HALF_ANGLE_RAD + 0.14) {
      return 0;
    }

    const flameMat = cachedFlameMesh.material as THREE.ShaderMaterial | undefined;
    const rawIntensity = flameMat?.uniforms?.uIntensity?.value;
    if (typeof rawIntensity === "number" && Number.isFinite(rawIntensity)) {
      return THREE.MathUtils.clamp(rawIntensity, 0, 1);
    }
    return 1;
  };

  /**
   * Infers chassis explode progress [0..1] from the live robot scene graph when the caller
   * does not pass explodeProgress explicitly, keeping trajectory & floor arc fade synchronized
   * with How It's Built disassembly without popping.
   */
  const inferExplodeProgress = (robotZ: number): number => {
    const parent = group.parent;
    if (!parent) {
      return 0;
    }
    if (parent !== cachedRobotRoot) {
      cachedRobotRoot = parent;
      cachedBlanketComp = parent.getObjectByName("Comp_fire-blanket") ?? null;
      cachedUltrasonicComp = parent.getObjectByName("Comp_ultrasonic-head") ?? null;
      cachedLedIrComp = parent.getObjectByName("Comp_led-and-ir") ?? null;
      cachedLowerDeckComp = parent.getObjectByName("Comp_lower-deck") ?? null;
    }

    let inferred = 0;

    // Comp_fire-blanket.position.z = 0.13 * easeInOutCubic((p - 0.08) / 0.38) with zero float/hover Z
    if (cachedBlanketComp && cachedBlanketComp.position.z > 1e-6) {
      const t = invertEaseInOutCubic(cachedBlanketComp.position.z / 0.13);
      inferred = Math.max(inferred, 0.08 + t * 0.38);
    }

    // Comp_ultrasonic-head.position.z = 0.15 * easeInOutCubic((p - 0.32) / 0.34) for mid range
    if (cachedUltrasonicComp && cachedUltrasonicComp.position.z > 1e-6) {
      const t = invertEaseInOutCubic(cachedUltrasonicComp.position.z / 0.15);
      inferred = Math.max(inferred, 0.32 + t * 0.34);
    }

    // Comp_led-and-ir.position.z = 0.22 * easeInOutCubic((p - 0.68) / 0.24) for upper-mid range
    if (cachedLedIrComp && cachedLedIrComp.position.z > 1e-6) {
      const t = invertEaseInOutCubic(cachedLedIrComp.position.z / 0.22);
      inferred = Math.max(inferred, 0.68 + t * 0.24);
    }

    // Comp_lower-deck.position.y = -0.06 * easeInOutCubic((p - 0.76) / 0.24) through 100% disassembly
    if (cachedLowerDeckComp && cachedLowerDeckComp.position.y < -1e-6) {
      const t = invertEaseInOutCubic(-cachedLowerDeckComp.position.y / 0.06);
      inferred = Math.max(inferred, 0.76 + t * 0.24);
    }

    // Early ramp [0..0.08] before component stagger begins: robot.root.rotation.y = p * 0.12 when at studio rest
    if (
      inferred < 0.08 &&
      Math.abs(robotZ) < 0.002 &&
      Math.abs(parent.position.y) < 0.0004 &&
      parent.rotation.y > 0.0005 &&
      parent.rotation.y <= 0.015
    ) {
      inferred = Math.max(inferred, THREE.MathUtils.clamp(parent.rotation.y / 0.12, 0, 0.08));
    }

    return THREE.MathUtils.clamp(inferred, 0, 1);
  };

  /**
   * Resolves local target Z in robot space so the camera frustum & blanket trajectory arc:
   * - lock onto the world-space skillet (z = 0.46) during In Action / Kitchen / Deploy, AND
   * - scale 1:1 with live standoffM in Studio / Data Flow (smoothly blended across explode boundaries).
   */
  const resolveLocalTargetZ = (
    clampedStandoff: number,
    robotZ: number,
    effectiveExplode: number,
  ): number => {
    const robotMoved = Number.isFinite(prevRobotZ) && Math.abs(robotZ - prevRobotZ) > 1e-5;
    const standoffChanged =
      Number.isFinite(prevStandoffM) && Math.abs(clampedStandoff - prevStandoffM) > 1e-4;
    const kitchenVisible = Boolean(cachedCooktopGroup && cachedCooktopGroup.visible);

    if (kitchenVisible || Math.abs(robotZ) > 0.0005 || robotMoved) {
      worldLockedTargetMode = true;
    } else if (
      standoffChanged ||
      Math.abs(robotZ) <= 0.0005
    ) {
      worldLockedTargetMode = false;
    }

    prevRobotZ = robotZ;
    prevStandoffM = clampedStandoff;

    if (worldLockedTargetMode && (kitchenVisible || Math.abs(robotZ) > 0.0005)) {
      return SKILLET_WORLD_Z - robotZ;
    }
    const studioTargetZ = SKILLET_WORLD_Z + (clampedStandoff - DEFAULT_STANDOFF_M);
    if (!kitchenVisible && effectiveExplode > 0.08) {
      const cappedTargetZ = Math.min(studioTargetZ, CAMERA_APERTURE_Z + DATA_FLOW_MAX_CAM_RANGE_Z);
      const explodeClampBlend = THREE.MathUtils.smoothstep(effectiveExplode, 0.10, 0.36);
      return THREE.MathUtils.lerp(studioTargetZ, cappedTargetZ, explodeClampBlend);
    }
    return studioTargetZ;
  };

  const updateTargetGeometry = (localTargetZ: number): void => {
    if (!built || disposed) {
      return;
    }
    if (Math.abs(localTargetZ - lastLocalTargetZ) <= 0.0004) {
      return;
    }
    lastLocalTargetZ = localTargetZ;

    // 1. Update wide-angle 16:9 CSI AI camera optical frustum & viewfinder reticle (zero allocations)
    // Calibrated so Ø223 mm skillet (PAN_RIM_RADIUS = 0.1115 m) stays cleanly framed across 35–60 cm standoff & Data Flow
    const camRangeZ = Math.max(0.12, localTargetZ - CAMERA_APERTURE_Z);
    const rangeScale = camRangeZ / DEFAULT_CAMERA_RANGE_Z;
    const halfW = THREE.MathUtils.clamp(0.148 * rangeScale, 0.122, 0.192);
    const halfH = halfW * FRUSTUM_ASPECT_H_OVER_W;
    const centerY = Math.max(
      CAMERA_APERTURE_Y + 0.026 * THREE.MathUtils.clamp(rangeScale, 0.72, 1.35),
      FRUSTUM_MIN_BOT_Y + halfH,
    );
    const topY = centerY + halfH;
    const botY = centerY - halfH;
    const cornerBracket = Math.min(0.022, halfH * 0.30);
    const edgeTick = 0.0065;

    let li = 0;
    const ax = CAMERA_APERTURE_X;
    const ay = CAMERA_APERTURE_Y;
    const az = CAMERA_APERTURE_Z;

    // 4 optical pyramid corner rays from AR lens aperture to 16:9 target image plane
    li = writeSegment(frustumLinePositions, li, ax, ay, az, -halfW, topY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, ax, ay, az, halfW, topY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, ax, ay, az, halfW, botY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, ax, ay, az, -halfW, botY, localTargetZ);

    // 16:9 optical image-plane perimeter frame
    li = writeSegment(frustumLinePositions, li, -halfW, topY, localTargetZ, halfW, topY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, halfW, topY, localTargetZ, halfW, botY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, halfW, botY, localTargetZ, -halfW, botY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, -halfW, botY, localTargetZ, -halfW, topY, localTargetZ);

    // 4 inset photographic viewfinder L-brackets (8 segments)
    const inset = 0.008;
    const inW = Math.max(0.02, halfW - inset);
    const inTopY = topY - inset;
    const inBotY = botY + inset;
    li = writeSegment(frustumLinePositions, li, -inW, inTopY, localTargetZ, -inW + cornerBracket, inTopY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, -inW, inTopY, localTargetZ, -inW, inTopY - cornerBracket, localTargetZ);
    li = writeSegment(frustumLinePositions, li, inW, inTopY, localTargetZ, inW - cornerBracket, inTopY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, inW, inTopY, localTargetZ, inW, inTopY - cornerBracket, localTargetZ);
    li = writeSegment(frustumLinePositions, li, inW, inBotY, localTargetZ, inW - cornerBracket, inBotY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, inW, inBotY, localTargetZ, inW, inBotY + cornerBracket, localTargetZ);
    li = writeSegment(frustumLinePositions, li, -inW, inBotY, localTargetZ, -inW + cornerBracket, inBotY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, -inW, inBotY, localTargetZ, -inW, inBotY + cornerBracket, localTargetZ);

    // 4 subtle mid-edge frame registration ticks
    li = writeSegment(frustumLinePositions, li, 0, topY, localTargetZ, 0, topY - edgeTick, localTargetZ);
    li = writeSegment(frustumLinePositions, li, 0, botY, localTargetZ, 0, botY + edgeTick, localTargetZ);
    li = writeSegment(frustumLinePositions, li, -halfW, centerY, localTargetZ, -halfW + edgeTick, centerY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, halfW, centerY, localTargetZ, halfW - edgeTick, centerY, localTargetZ);

    // Split center optical targeting crosshair (open center aperture; picks up subtle --flame lock only when fire is in range)
    li = writeSegment(frustumLinePositions, li, -crossOuter, centerY, localTargetZ, -crossInner, centerY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, crossInner, centerY, localTargetZ, crossOuter, centerY, localTargetZ);
    li = writeSegment(frustumLinePositions, li, 0, centerY - crossOuter, localTargetZ, 0, centerY - crossInner, localTargetZ);
    writeSegment(frustumLinePositions, li, 0, centerY + crossInner, localTargetZ, 0, centerY + crossOuter, localTargetZ);
    frustumLinePosAttr.needsUpdate = true;

    // 4 well-conditioned planar 16:9 pyramid faces (Top, Right, Bottom, Left) with exact outward unit normals
    let fi = 0;
    fi = writeFrustumTri(
      frustumFacePositions, frustumFaceNormals, fi,
      ax, ay, az,
      halfW, topY, localTargetZ,
      -halfW, topY, localTargetZ,
      triEdgeA, triEdgeB, triNormal,
    );
    fi = writeFrustumTri(
      frustumFacePositions, frustumFaceNormals, fi,
      ax, ay, az,
      halfW, botY, localTargetZ,
      halfW, topY, localTargetZ,
      triEdgeA, triEdgeB, triNormal,
    );
    fi = writeFrustumTri(
      frustumFacePositions, frustumFaceNormals, fi,
      ax, ay, az,
      -halfW, botY, localTargetZ,
      halfW, botY, localTargetZ,
      triEdgeA, triEdgeB, triNormal,
    );
    writeFrustumTri(
      frustumFacePositions, frustumFaceNormals, fi,
      ax, ay, az,
      -halfW, topY, localTargetZ,
      -halfW, botY, localTargetZ,
      triEdgeA, triEdgeB, triNormal,
    );
    frustumFacePosAttr.needsUpdate = true;
    frustumFaceNormAttr.needsUpdate = true;

    // 2. Update 14×14″ blanket suppression trajectory curves & drop gauge scaled accurately with standoff
    const arcTargetZ = Math.max(STOWED_BAR_Z + 0.06, localTargetZ);
    const spanZ = arcTargetZ - STOWED_BAR_Z;
    const spanRatio = spanZ / DEFAULT_ARC_SPAN_Z;
    const deltaRatio = THREE.MathUtils.clamp(spanRatio - 1.0, -0.4, 0.8);

    const cp1Z = STOWED_BAR_Z + spanZ * ARC_CP1_Z_RATIO;
    const cp2Z = STOWED_BAR_Z + spanZ * ARC_CP2_Z_RATIO;
    const cp1Y = THREE.MathUtils.clamp(0.365 - deltaRatio * 0.032, 0.335, 0.388);
    const cp2Y = THREE.MathUtils.clamp(0.255 + deltaRatio * 0.024, 0.232, 0.282);

    centerSwingCurve.v1.set(0, cp1Y, cp1Z);
    centerSwingCurve.v2.set(0, cp2Y, cp2Z);
    centerSwingCurve.v3.set(0, DROP_BAR_Y, arcTargetZ);
    sampleCurveInto(
      centerSwingCurve,
      CENTER_ARC_SEGMENTS,
      centerArcPositions,
      centerArcPosAttr,
      centerArcDistances,
      centerArcStyles,
      centerArcStyleAttr,
    );

    for (let i = 0; i < sideArcRigs.length; i++) {
      const rig = sideArcRigs[i];
      const sideX = rig.curve.v0.x;
      rig.curve.v1.set(sideX, cp1Y, cp1Z);
      rig.curve.v2.set(sideX, cp2Y, cp2Z);
      rig.curve.v3.set(sideX, DROP_BAR_Y, arcTargetZ);
      sampleCurveInto(
        rig.curve,
        SIDE_ARC_SEGMENTS,
        rig.positions,
        rig.posAttr,
        rig.distances,
        rig.styles,
        rig.styleAttr,
      );
    }

    // Spreader-bar landing line + caliper end ticks + center tick + stowed release tick + crest clearance tick
    sampleArcLengthPoint(centerArcPositions, centerArcDistances, CENTER_ARC_SEGMENTS, 0.5, crestPos);
    let bi = 0;
    bi = writeSegment(barDropPositions, bi, -BLANKET_HALF_WIDTH, DROP_BAR_Y, arcTargetZ, BLANKET_HALF_WIDTH, DROP_BAR_Y, arcTargetZ);
    bi = writeSegment(barDropPositions, bi, -BLANKET_HALF_WIDTH, DROP_BAR_Y, arcTargetZ - 0.014, -BLANKET_HALF_WIDTH, DROP_BAR_Y, arcTargetZ + 0.014);
    bi = writeSegment(barDropPositions, bi, BLANKET_HALF_WIDTH, DROP_BAR_Y, arcTargetZ - 0.014, BLANKET_HALF_WIDTH, DROP_BAR_Y, arcTargetZ + 0.014);
    bi = writeSegment(barDropPositions, bi, 0, DROP_BAR_Y, arcTargetZ - 0.011, 0, DROP_BAR_Y, arcTargetZ + 0.011);
    bi = writeSegment(barDropPositions, bi, -0.024, STOWED_BAR_Y, STOWED_BAR_Z, 0.024, STOWED_BAR_Y, STOWED_BAR_Z);
    writeSegment(barDropPositions, bi, -0.014, crestPos.y, crestPos.z, 0.014, crestPos.y, crestPos.z);
    barDropPosAttr.needsUpdate = true;
  };

  const ensureBuilt = (): void => {
    if (built || disposed) {
      return;
    }
    built = true;
    ensureMotionQuery();
    lastLocalTargetZ = Number.NaN;

    const unitConeRadius = Math.tan(ULTRASONIC_HALF_ANGLE_RAD);
    const initialReduced =
      reducedMotionOverride !== null ? reducedMotionOverride : mediaReducedMotion;

    const monoDeep = new THREE.Color(MONO_DEEP_HEX);
    const monoMuted = new THREE.Color(MONO_MUTED_HEX);
    const monoInk = new THREE.Color(MONO_INK_HEX);
    const sonicTint = new THREE.Color(SONIC_TINT_HEX);
    const opticTint = new THREE.Color(OPTIC_TINT_HEX);
    const flameAccent = new THREE.Color(FLAME_ACCENT_HEX);
    monoInkColor = monoInk;
    flameAccentColor = flameAccent;
    activeTracerColor = monoInk.clone();

    // -------------------------------------------------------------------------
    // Shared ShaderMaterial #1: Unified Optical Field (Ultrasonic Cone + Floor Protractor + AI 16:9 Frustum)
    // -------------------------------------------------------------------------
    opticalFieldMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPulsePhase: { value: 0 },
          uStandoffM: { value: DEFAULT_STANDOFF_M },
          uMinStandoffM: { value: MIN_STANDOFF_M },
          uSafeStandoffM: { value: DEFAULT_STANDOFF_M },
          uMaxStandoffM: { value: MAX_STANDOFF_M },
          uConeSlope: { value: unitConeRadius },
          uHalfSectorRad: { value: FLOOR_ARC_HALF_ANGLE_RAD },
          uBeamHalfRad: { value: ULTRASONIC_HALF_ANGLE_RAD },
          uCamRangeM: { value: DEFAULT_CAMERA_RANGE_Z },
          uSafePlaneT: { value: 0.64 },
          uStandoffPlaneT: { value: 0.87 },
          uReducedMotion: { value: initialReduced ? 1 : 0 },
          uFireActive: { value: 0 },
          uModeOpacity: { value: new THREE.Vector3(0.62, 1.0, 0.64) },
          uDeepColor: { value: monoDeep.clone() },
          uMidColor: { value: monoMuted.clone() },
          uInkColor: { value: monoInk.clone() },
          uSonicColor: { value: sonicTint.clone() },
          uOpticColor: { value: opticTint.clone() },
          uFlameColor: { value: flameAccent.clone() },
        },
        vertexShader: OPTICAL_FIELD_VERT,
        fragmentShader: OPTICAL_FIELD_FRAG,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      }),
    );
    opticalFieldMat.customProgramCacheKey = () => "pyrobot-sensor-optical-field-v8";

    // -------------------------------------------------------------------------
    // Shared ShaderMaterial #2: Unified Precision Instrument Hairlines & World-Space AA Dashed Arcs
    // -------------------------------------------------------------------------
    sensorLineMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uInkColor: { value: monoInk.clone() },
          uMutedColor: { value: monoMuted.clone() },
          uSonicColor: { value: sonicTint.clone() },
          uOpticColor: { value: opticTint.clone() },
          uFlameColor: { value: flameAccent.clone() },
          uFireActive: { value: 0 },
          uChannelOpacity: { value: new THREE.Vector3(0.24, 0.22, 0.68) },
        },
        vertexShader: SENSOR_LINE_VERT,
        fragmentShader: SENSOR_LINE_FRAG,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    sensorLineMat.customProgramCacheKey = () => "pyrobot-sensor-hairlines-v6";

    // -------------------------------------------------------------------------
    // 1. HC-SR04 Ultrasonic Cone + Calibrated Floor Range Protractor
    // -------------------------------------------------------------------------
    const coneGeo = trackGeo(new THREE.ConeGeometry(unitConeRadius, 1.0, 64, 16, true));
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, 0.5);
    const coneVertCount = coneGeo.attributes.position.count;
    const coneFieldData = new Float32Array(coneVertCount * 4);
    for (let i = 0; i < coneVertCount; i++) {
      coneFieldData[i * 4] = FIELD_MODE_CONE;
    }
    coneGeo.setAttribute("aFieldData", new THREE.BufferAttribute(coneFieldData, 4));

    ultrasonicConeMesh = new THREE.Mesh(coneGeo, opticalFieldMat);
    ultrasonicConeMesh.scale.setScalar(DEFAULT_STANDOFF_M);
    ultrasonicConeMesh.renderOrder = 12;
    ultrasonicConeMesh.raycast = NOOP_RAYCAST;
    ultrasonicPivot.add(ultrasonicConeMesh);

    const coneOutlinePositions: number[] = [];
    const coneOutlineStyles: number[] = [];
    const ringSegs = 64;
    for (let i = 0; i < ringSegs; i++) {
      const a0 = (i / ringSegs) * Math.PI * 2;
      const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
      coneOutlinePositions.push(
        Math.cos(a0) * unitConeRadius,
        Math.sin(a0) * unitConeRadius,
        1.0,
        Math.cos(a1) * unitConeRadius,
        Math.sin(a1) * unitConeRadius,
        1.0,
      );
      coneOutlineStyles.push(
        0.92, LINE_CH_OPTICAL, -1, LINE_PROFILE_SOLID_FIRE_ACCENT,
        0.92, LINE_CH_OPTICAL, -1, LINE_PROFILE_SOLID_FIRE_ACCENT,
      );
    }
    // 4 cardinal generator rays starting cleanly past transducer grille + terminal caliper ticks
    const rayStartZ = 0.06;
    const tickOuterR = unitConeRadius * 1.12;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      coneOutlinePositions.push(
        ca * unitConeRadius * rayStartZ,
        sa * unitConeRadius * rayStartZ,
        rayStartZ,
        ca * unitConeRadius,
        sa * unitConeRadius,
        1.0,
      );
      coneOutlineStyles.push(
        0.70, LINE_CH_OPTICAL, -1, LINE_PROFILE_SOLID_MONO,
        0.70, LINE_CH_OPTICAL, -1, LINE_PROFILE_SOLID_MONO,
      );
      coneOutlinePositions.push(
        ca * unitConeRadius,
        sa * unitConeRadius,
        1.0,
        ca * tickOuterR,
        sa * tickOuterR,
        1.0,
      );
      coneOutlineStyles.push(
        1.0, LINE_CH_OPTICAL, -1, LINE_PROFILE_SOLID_FIRE_ACCENT,
        1.0, LINE_CH_OPTICAL, -1, LINE_PROFILE_SOLID_FIRE_ACCENT,
      );
    }
    const coneOutlineGeo = trackGeo(new THREE.BufferGeometry());
    coneOutlineGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(coneOutlinePositions, 3),
    );
    coneOutlineGeo.setAttribute(
      "aLineStyle",
      new THREE.Float32BufferAttribute(coneOutlineStyles, 4),
    );
    coneOutline = new THREE.LineSegments(coneOutlineGeo, sensorLineMat);
    coneOutline.renderOrder = 13;
    coneOutline.raycast = NOOP_RAYCAST;
    ultrasonicConeMesh.add(coneOutline);

    // Phase-locked 3D HC-SR04 standoff acoustic wavefront rings (1 draw call, shared sensorLineMat, zero GC)
    const waveRingTotalSegs = WAVE_RING_COUNT * WAVE_RING_SEGS;
    waveRingPositions = new Float32Array(waveRingTotalSegs * 2 * 3);
    waveRingStyles = new Float32Array(waveRingTotalSegs * 2 * 4);
    waveRingPosAttr = new THREE.BufferAttribute(waveRingPositions, 3);
    waveRingStyleAttr = new THREE.BufferAttribute(waveRingStyles, 4);
    waveRingsGeo = trackGeo(new THREE.BufferGeometry());
    waveRingsGeo.setAttribute("position", waveRingPosAttr);
    waveRingsGeo.setAttribute("aLineStyle", waveRingStyleAttr);
    ultrasonicWaveRings = new THREE.LineSegments(waveRingsGeo, sensorLineMat);
    ultrasonicWaveRings.name = "UltrasonicWaveRings";
    ultrasonicWaveRings.frustumCulled = false;
    ultrasonicWaveRings.renderOrder = 13;
    ultrasonicWaveRings.raycast = NOOP_RAYCAST;
    ultrasonicPivot.add(ultrasonicWaveRings);
    lastWaveRingStandoff = Number.NaN;
    lastWaveRingPhase = Number.NaN;
    updateWaveRings(DEFAULT_STANDOFF_M, 0, initialReduced);

    // Calibrated world-meter 35–60 cm floor range protractor (shares opticalFieldMat + sensorLineMat)
    const arcSegments = 48;
    const sectorInnerR = 0.08;
    const sectorOuterR = MAX_STANDOFF_M;
    const sectorPositions: number[] = [];
    const sectorNormals: number[] = [];
    const sectorFieldData: number[] = [];
    for (let i = 0; i < arcSegments; i++) {
      const a0 = THREE.MathUtils.lerp(
        -FLOOR_ARC_HALF_ANGLE_RAD,
        FLOOR_ARC_HALF_ANGLE_RAD,
        i / arcSegments,
      );
      const a1 = THREE.MathUtils.lerp(
        -FLOOR_ARC_HALF_ANGLE_RAD,
        FLOOR_ARC_HALF_ANGLE_RAD,
        (i + 1) / arcSegments,
      );
      const s0 = Math.sin(a0);
      const c0 = Math.cos(a0);
      const s1 = Math.sin(a1);
      const c1 = Math.cos(a1);

      sectorPositions.push(
        s0 * sectorInnerR, 0, c0 * sectorInnerR,
        s0 * sectorOuterR, 0, c0 * sectorOuterR,
        s1 * sectorOuterR, 0, c1 * sectorOuterR,
        s0 * sectorInnerR, 0, c0 * sectorInnerR,
        s1 * sectorOuterR, 0, c1 * sectorOuterR,
        s1 * sectorInnerR, 0, c1 * sectorInnerR,
      );
      for (let n = 0; n < 6; n++) {
        sectorNormals.push(0, 1, 0);
      }
      sectorFieldData.push(
        FIELD_MODE_FLOOR, a0, 0, 0,
        FIELD_MODE_FLOOR, a0, 0, 0,
        FIELD_MODE_FLOOR, a1, 0, 0,
        FIELD_MODE_FLOOR, a0, 0, 0,
        FIELD_MODE_FLOOR, a1, 0, 0,
        FIELD_MODE_FLOOR, a1, 0, 0,
      );
    }
    const floorSectorGeo = trackGeo(new THREE.BufferGeometry());
    floorSectorGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(sectorPositions, 3),
    );
    floorSectorGeo.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(sectorNormals, 3),
    );
    floorSectorGeo.setAttribute(
      "aFieldData",
      new THREE.Float32BufferAttribute(sectorFieldData, 4),
    );
    floorSectorMesh = new THREE.Mesh(floorSectorGeo, opticalFieldMat);
    floorSectorMesh.renderOrder = 11;
    floorSectorMesh.raycast = NOOP_RAYCAST;
    floorArcPivot.scale.set(1, 1, 1);
    floorArcPivot.add(floorSectorMesh);

    const sPan = Math.sin(FLOOR_ARC_HALF_ANGLE_RAD);
    const cPan = Math.cos(FLOOR_ARC_HALF_ANGLE_RAD);
    const sBeam = Math.sin(ULTRASONIC_HALF_ANGLE_RAD);
    const cBeam = Math.cos(ULTRASONIC_HALF_ANGLE_RAD);
    const rayY = 0.0003;
    const floorRayVerts: number[] = [
      // ±18° calibrated pan sector boundary rays (0.08 m .. 0.60 m)
      -sPan * sectorInnerR, rayY, cPan * sectorInnerR, -sPan * sectorOuterR, rayY, cPan * sectorOuterR,
      sPan * sectorInnerR, rayY, cPan * sectorInnerR, sPan * sectorOuterR, rayY, cPan * sectorOuterR,
      // ±18° calibrated range caliper ticks at 35 cm (min), 42 cm (nominal), and 60 cm (max)
      -sPan * (MIN_STANDOFF_M - 0.009), rayY, cPan * (MIN_STANDOFF_M - 0.009), -sPan * (MIN_STANDOFF_M + 0.009), rayY, cPan * (MIN_STANDOFF_M + 0.009),
      sPan * (MIN_STANDOFF_M - 0.009), rayY, cPan * (MIN_STANDOFF_M - 0.009), sPan * (MIN_STANDOFF_M + 0.009), rayY, cPan * (MIN_STANDOFF_M + 0.009),
      -sPan * (DEFAULT_STANDOFF_M - 0.009), rayY, cPan * (DEFAULT_STANDOFF_M - 0.009), -sPan * (DEFAULT_STANDOFF_M + 0.009), rayY, cPan * (DEFAULT_STANDOFF_M + 0.009),
      sPan * (DEFAULT_STANDOFF_M - 0.009), rayY, cPan * (DEFAULT_STANDOFF_M - 0.009), sPan * (DEFAULT_STANDOFF_M + 0.009), rayY, cPan * (DEFAULT_STANDOFF_M + 0.009),
      -sPan * (MAX_STANDOFF_M - 0.012), rayY, cPan * (MAX_STANDOFF_M - 0.012), -sPan * (MAX_STANDOFF_M + 0.010), rayY, cPan * (MAX_STANDOFF_M + 0.010),
      sPan * (MAX_STANDOFF_M - 0.012), rayY, cPan * (MAX_STANDOFF_M - 0.012), sPan * (MAX_STANDOFF_M + 0.010), rayY, cPan * (MAX_STANDOFF_M + 0.010),
      // ±7.5° HC-SR04 nominal beamwidth ticks at 42 cm & 60 cm
      -sBeam * (DEFAULT_STANDOFF_M - 0.012), rayY, cBeam * (DEFAULT_STANDOFF_M - 0.012), -sBeam * (DEFAULT_STANDOFF_M + 0.012), rayY, cBeam * (DEFAULT_STANDOFF_M + 0.012),
      sBeam * (DEFAULT_STANDOFF_M - 0.012), rayY, cBeam * (DEFAULT_STANDOFF_M - 0.012), sBeam * (DEFAULT_STANDOFF_M + 0.012), rayY, cBeam * (DEFAULT_STANDOFF_M + 0.012),
      -sBeam * (MAX_STANDOFF_M - 0.014), rayY, cBeam * (MAX_STANDOFF_M - 0.014), -sBeam * (MAX_STANDOFF_M + 0.008), rayY, cBeam * (MAX_STANDOFF_M + 0.008),
      sBeam * (MAX_STANDOFF_M - 0.014), rayY, cBeam * (MAX_STANDOFF_M - 0.014), sBeam * (MAX_STANDOFF_M + 0.008), rayY, cBeam * (MAX_STANDOFF_M + 0.008),
      // Center boresight reticle ticks at 35 cm, 42 cm & 60 cm
      0, rayY, MIN_STANDOFF_M - 0.010, 0, rayY, MIN_STANDOFF_M + 0.010,
      0, rayY, DEFAULT_STANDOFF_M - 0.014, 0, rayY, DEFAULT_STANDOFF_M + 0.014,
      0, rayY, MAX_STANDOFF_M - 0.018, 0, rayY, MAX_STANDOFF_M + 0.014,
    ];
    // Subtle 5° protractor graduation ticks (-15°, -10°, -5°, +5°, +10°, +15°) on outer 60 cm arc
    const minorDegs: ReadonlyArray<number> = [-15, -10, -5, 5, 10, 15];
    for (let i = 0; i < minorDegs.length; i++) {
      const rad = THREE.MathUtils.degToRad(minorDegs[i]);
      const sa = Math.sin(rad);
      const ca = Math.cos(rad);
      floorRayVerts.push(
        sa * (MAX_STANDOFF_M - 0.012), rayY, ca * (MAX_STANDOFF_M - 0.012),
        sa * (MAX_STANDOFF_M + 0.005), rayY, ca * (MAX_STANDOFF_M + 0.005),
      );
    }
    const floorRayVertCount = floorRayVerts.length / 3;
    const floorRayStyles = new Float32Array(floorRayVertCount * 4);
    for (let i = 0; i < floorRayVertCount; i++) {
      const o = i * 4;
      floorRayStyles[o] = 1.0;
      floorRayStyles[o + 1] = LINE_CH_FLOOR;
      floorRayStyles[o + 2] = -1;
      floorRayStyles[o + 3] = LINE_PROFILE_SOLID_MONO;
    }
    const floorRaysGeo = trackGeo(new THREE.BufferGeometry());
    floorRaysGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(floorRayVerts, 3),
    );
    floorRaysGeo.setAttribute(
      "aLineStyle",
      new THREE.BufferAttribute(floorRayStyles, 4),
    );
    floorRays = new THREE.LineSegments(floorRaysGeo, sensorLineMat);
    floorRays.renderOrder = 13;
    floorRays.raycast = NOOP_RAYCAST;
    floorArcPivot.add(floorRays);

    // -------------------------------------------------------------------------
    // 2. Wide-Angle 16:9 CSI AI Camera Optical Frustum (Depth-Softened Fresnel Viewfinder)
    // -------------------------------------------------------------------------
    const FRUSTUM_SEG_COUNT = 24;
    frustumLinePositions = new Float32Array(FRUSTUM_SEG_COUNT * 2 * 3);
    const frustumLineStyles = new Float32Array(FRUSTUM_SEG_COUNT * 2 * 4);
    for (let s = 0; s < FRUSTUM_SEG_COUNT; s++) {
      const alphaW = s < 4 ? 0.72 : s < 8 ? 0.88 : s < 16 ? 1.0 : s < 20 ? 0.78 : 1.0;
      const profile = s >= 20 ? LINE_PROFILE_SOLID_FIRE_ACCENT : LINE_PROFILE_SOLID_OPTIC;
      writeSegmentStyle(frustumLineStyles, s, alphaW, LINE_CH_OPTICAL, profile);
    }
    const frustumLineGeo = trackGeo(new THREE.BufferGeometry());
    frustumLinePosAttr = new THREE.BufferAttribute(frustumLinePositions, 3);
    frustumLineGeo.setAttribute("position", frustumLinePosAttr);
    frustumLineGeo.setAttribute("aLineStyle", new THREE.BufferAttribute(frustumLineStyles, 4));
    frustumWireframe = new THREE.LineSegments(frustumLineGeo, sensorLineMat);
    frustumWireframe.frustumCulled = false;
    frustumWireframe.renderOrder = 13;
    frustumWireframe.raycast = NOOP_RAYCAST;
    cameraFrustumGroup.add(frustumWireframe);

    frustumFacePositions = new Float32Array(12 * 3);
    frustumFaceNormals = new Float32Array(12 * 3);
    const frustumFaceGeo = trackGeo(new THREE.BufferGeometry());
    frustumFacePosAttr = new THREE.BufferAttribute(frustumFacePositions, 3);
    frustumFaceNormAttr = new THREE.BufferAttribute(frustumFaceNormals, 3);
    frustumFaceGeo.setAttribute("position", frustumFacePosAttr);
    frustumFaceGeo.setAttribute("normal", frustumFaceNormAttr);
    frustumFaceGeo.setAttribute(
      "aFieldData",
      new THREE.BufferAttribute(
        new Float32Array([
          FIELD_MODE_FRUSTUM, 0, 0, 0, FIELD_MODE_FRUSTUM, 1, 0, 0, FIELD_MODE_FRUSTUM, 1, 1, 0,
          FIELD_MODE_FRUSTUM, 0, 0, 0, FIELD_MODE_FRUSTUM, 1, 0, 0, FIELD_MODE_FRUSTUM, 1, 1, 0,
          FIELD_MODE_FRUSTUM, 0, 0, 0, FIELD_MODE_FRUSTUM, 1, 0, 0, FIELD_MODE_FRUSTUM, 1, 1, 0,
          FIELD_MODE_FRUSTUM, 0, 0, 0, FIELD_MODE_FRUSTUM, 1, 0, 0, FIELD_MODE_FRUSTUM, 1, 1, 0,
        ]),
        4,
      ),
    );
    frustumFaces = new THREE.Mesh(frustumFaceGeo, opticalFieldMat);
    frustumFaces.frustumCulled = false;
    frustumFaces.renderOrder = 11;
    frustumFaces.raycast = NOOP_RAYCAST;
    cameraFrustumGroup.add(frustumFaces);

    // -------------------------------------------------------------------------
    // 3. 14×14″ Blanket Suppression Trajectory Arc (monochrome at rest; --flame strictly when fire is in range)
    // -------------------------------------------------------------------------
    centerSwingCurve = buildSwingCurve(0);
    centerArcPositions = new Float32Array((CENTER_ARC_SEGMENTS + 1) * 3);
    centerArcPosAttr = new THREE.BufferAttribute(centerArcPositions, 3);
    centerArcStyles = new Float32Array((CENTER_ARC_SEGMENTS + 1) * 4);
    for (let i = 0; i <= CENTER_ARC_SEGMENTS; i++) {
      const o = i * 4;
      centerArcStyles[o] = 0.88;
      centerArcStyles[o + 1] = LINE_CH_TRAJECTORY;
      centerArcStyles[o + 2] = 0;
      centerArcStyles[o + 3] = LINE_PROFILE_DASH_PRIMARY;
    }
    centerArcStyleAttr = new THREE.BufferAttribute(centerArcStyles, 4);
    centerArcDistances = new Float32Array(CENTER_ARC_SEGMENTS + 1);
    const centerArcGeo = trackGeo(new THREE.BufferGeometry());
    centerArcGeo.setAttribute("position", centerArcPosAttr);
    centerArcGeo.setAttribute("aLineStyle", centerArcStyleAttr);
    centerArcLine = new THREE.Line(centerArcGeo, sensorLineMat);
    centerArcLine.frustumCulled = false;
    centerArcLine.renderOrder = 14;
    centerArcLine.raycast = NOOP_RAYCAST;
    trajectoryGroup.add(centerArcLine);

    for (const sideSign of [-1, 1] as const) {
      const sideCurve = buildSwingCurve(sideSign * BLANKET_HALF_WIDTH);
      const sidePositions = new Float32Array((SIDE_ARC_SEGMENTS + 1) * 3);
      const sidePosAttr = new THREE.BufferAttribute(sidePositions, 3);
      const sideStyles = new Float32Array((SIDE_ARC_SEGMENTS + 1) * 4);
      for (let i = 0; i <= SIDE_ARC_SEGMENTS; i++) {
        const o = i * 4;
        sideStyles[o] = 0.34;
        sideStyles[o + 1] = LINE_CH_TRAJECTORY;
        sideStyles[o + 2] = 0;
        sideStyles[o + 3] = LINE_PROFILE_DASH_SECONDARY;
      }
      const sideStyleAttr = new THREE.BufferAttribute(sideStyles, 4);
      const sideDistances = new Float32Array(SIDE_ARC_SEGMENTS + 1);
      const sideGeo = trackGeo(new THREE.BufferGeometry());
      sideGeo.setAttribute("position", sidePosAttr);
      sideGeo.setAttribute("aLineStyle", sideStyleAttr);
      const sideLine = new THREE.Line(sideGeo, sensorLineMat);
      sideLine.frustumCulled = false;
      sideLine.renderOrder = 13;
      sideLine.raycast = NOOP_RAYCAST;
      trajectoryGroup.add(sideLine);
      sideArcRigs.push({
        curve: sideCurve,
        positions: sidePositions,
        posAttr: sidePosAttr,
        styles: sideStyles,
        styleAttr: sideStyleAttr,
        distances: sideDistances,
        line: sideLine,
      });
    }

    const BAR_DROP_SEGS = 6;
    barDropPositions = new Float32Array(BAR_DROP_SEGS * 2 * 3);
    const barDropStyles = new Float32Array(BAR_DROP_SEGS * 2 * 4);
    for (let s = 0; s < BAR_DROP_SEGS; s++) {
      const alphaW = s === 0 ? 0.78 : s < 4 ? 0.68 : 0.42;
      const profile = s < 4 ? LINE_PROFILE_SOLID_FIRE_ACCENT : LINE_PROFILE_SOLID_MONO;
      writeSegmentStyle(barDropStyles, s, alphaW, LINE_CH_TRAJECTORY, profile);
    }
    barDropPosAttr = new THREE.BufferAttribute(barDropPositions, 3);
    const barDropGeo = trackGeo(new THREE.BufferGeometry());
    barDropGeo.setAttribute("position", barDropPosAttr);
    barDropGeo.setAttribute("aLineStyle", new THREE.BufferAttribute(barDropStyles, 4));
    barDropSegments = new THREE.LineSegments(barDropGeo, sensorLineMat);
    barDropSegments.frustumCulled = false;
    barDropSegments.renderOrder = 14;
    barDropSegments.raycast = NOOP_RAYCAST;
    trajectoryGroup.add(barDropSegments);

    // Initialize frustum & trajectory geometry at nominal standoff (0.42 m / skillet z = 0.46 m)
    updateTargetGeometry(SKILLET_WORLD_Z);

    const tracerGeo = trackGeo(new THREE.SphereGeometry(0.0042, 16, 12));
    tracerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: monoInk.clone(),
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    tracerDot = new THREE.Mesh(tracerGeo, tracerMat);
    sampleArcLengthPoint(
      centerArcPositions,
      centerArcDistances,
      CENTER_ARC_SEGMENTS,
      initialReduced ? 0.5 : 0,
      tracerPos,
    );
    tracerDot.position.copy(tracerPos);
    tracerDot.renderOrder = 15;
    tracerDot.raycast = NOOP_RAYCAST;
    trajectoryGroup.add(tracerDot);
  };

  // Default deferMeshes = true guarantees 0 ms geometry/shader cost on initial hero boot until toggled on
  if (options?.deferMeshes === false) {
    ensureBuilt();
  }

  const setRootVisibility = (vis: boolean): void => {
    group.visible = vis;
    selfCulled = !vis;
    if (group.matrixWorldAutoUpdate !== vis) {
      group.matrixWorldAutoUpdate = vis;
      if (vis) {
        group.updateMatrixWorld(true);
      }
    }
  };

  /**
   * Immediately hides all pivots & inner drawables and zeroes uniforms for zero GPU draw calls.
   */
  const cullAllDrawables = (): void => {
    isFadingOutCones = false;
    ultrasonicPivotVis = false;
    frustumPivotVis = false;
    floorPivotVis = false;
    trajPivotVis = false;
    if (built && !disposed) {
      ultrasonicConeMesh.visible = false;
      coneOutline.visible = false;
      ultrasonicWaveRings.visible = false;
      frustumWireframe.visible = false;
      frustumFaces.visible = false;
      floorSectorMesh.visible = false;
      floorRays.visible = false;
      centerArcLine.visible = false;
      for (let i = 0; i < sideArcRigs.length; i++) {
        sideArcRigs[i].line.visible = false;
      }
      barDropSegments.visible = false;
      tracerDot.visible = false;
      (opticalFieldMat.uniforms.uModeOpacity.value as THREE.Vector3).set(0, 0, 0);
      (sensorLineMat.uniforms.uChannelOpacity.value as THREE.Vector3).set(0, 0, 0);
      tracerMat.opacity = 0;
    }
    setRootVisibility(false);
  };

  const applyVisibility = (): void => {
    if (disposed) {
      cullAllDrawables();
      return;
    }
    const reduced =
      reducedMotionOverride !== null ? reducedMotionOverride : mediaReducedMotion;
    const chapterBlocked = isChapterBlocked();

    if (!lastExternalVisible) {
      toggleRaw = enabled ? toggleRaw : 0;
      cullAllDrawables();
      return;
    }

    if (enabled && !chapterBlocked) {
      isFadingOutCones = false;
      if (reduced) {
        toggleRaw = 1;
        chapterRaw = 1;
        if (!built) {
          ensureBuilt();
        }
        setRootVisibility(true);
        ultrasonicPivotVis = true;
        frustumPivotVis = true;
        floorPivotVis = true;
        trajPivotVis = true;
      } else if (chapterRaw <= 0) {
        // When toggling ON inside an allowed chapter, let toggleRaw own the smooth reveal cleanly
        chapterRaw = 1;
      }
      return;
    }

    // Toggled off or chapter-blocked: snap immediately under reduced motion or when already invisible;
    // otherwise keep root group visible so update() smoothly fades out and culls at opacity <= 0.002.
    if (reduced || !built || toggleRaw <= 0.001 || chapterRaw <= 0.001) {
      if (!enabled) toggleRaw = 0;
      if (chapterBlocked) chapterRaw = 0;
      cullAllDrawables();
      return;
    }

    isFadingOutCones = !enabled || chapterBlocked;
  };

  const setEnabled = (next: boolean): void => {
    if (disposed) {
      return;
    }
    const nextEnabled = Boolean(next);
    enabled = nextEnabled;
    if (enabled) {
      ensureMotionQuery();
      if (!built && !isChapterBlocked()) {
        ensureBuilt();
      }
    }
    wasReducedStatic = false;
    lastEnvelopeElapsed = Number.NaN;
    applyVisibility();
  };

  const setReducedMotion = (reduced: boolean): void => {
    reducedMotionOverride = Boolean(reduced);
    lastEnvelopeElapsed = Number.NaN;
    applyImmediateReducedMotionState();
    applyVisibility();
  };

  const setFireTargetInRange = (active: number | boolean): void => {
    fireLockOverride = typeof active === "boolean" ? (active ? 1 : 0) : THREE.MathUtils.clamp(active, 0, 1);
  };

  const setChapter = (chapter: string | null): void => {
    chapterOverride = chapter;
    wasReducedStatic = false;
    lastEnvelopeElapsed = Number.NaN;
    applyVisibility();
  };

  const attachToRobot = (
    robotRoot: THREE.Object3D,
    headPanGroup?: THREE.Object3D | null,
    cameraTiltGroup?: THREE.Object3D | null,
  ): void => {
    if (disposed) {
      return;
    }
    cachedRobotRoot = null;
    cachedBlanketComp = null;
    cachedUltrasonicComp = null;
    cachedLedIrComp = null;
    cachedLowerDeckComp = null;
    cachedSceneRoot = null;
    cachedCooktopGroup = null;
    cachedFlameMesh = null;
    robotRoot.add(group);
    if (headPanGroup) {
      ultrasonicPivot.position.set(0, 0, 0.01);
      ultrasonicPivot.rotation.set(0, 0, 0);
      headPanGroup.add(ultrasonicPivot);
    }
    if (cameraTiltGroup) {
      cameraFrustumGroup.position.set(0, -0.08, -0.142);
      cameraFrustumGroup.rotation.set(0, 0, 0);
      cameraTiltGroup.add(cameraFrustumGroup);
    }
    applyVisibility();
  };

  const update = (
    elapsed: number,
    standoffM: number,
    headYaw: number,
    visible: boolean,
    robotZ = 0,
    explodeProgress?: number,
    reducedMotion?: boolean,
    fireTargetInRange?: number | boolean,
  ): void => {
    if (disposed) {
      return;
    }
    lastExternalVisible = Boolean(visible);

    // Respect explicit external hiding (GLB export / studio closeups / robot eye pass)
    if (!lastExternalVisible || (!group.visible && !selfCulled)) {
      if (!lastExternalVisible && (group.visible || ultrasonicPivotVis || frustumPivotVis)) {
        cullAllDrawables();
      }
      lastPulseElapsed = Number.NaN;
      lastEnvelopeElapsed = Number.NaN;
      wasReducedStatic = false;
      return;
    }

    const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;
    const chapterBlocked = isChapterBlocked();

    // Zero-work idle skip whenever toggled off & fully culled, or blocked & fully culled
    if ((!enabled && toggleRaw <= 0) || (chapterBlocked && chapterRaw <= 0)) {
      if (!enabled) toggleRaw = 0;
      if (chapterBlocked) chapterRaw = 0;
      if (group.visible || ultrasonicPivotVis || frustumPivotVis || floorPivotVis || trajPivotVis) {
        cullAllDrawables();
      }
      lastPulseElapsed = Number.NaN;
      lastEnvelopeElapsed = Number.NaN;
      wasReducedStatic = false;
      return;
    }

    ensureMotionQuery();
    const effectiveReducedMotion =
      reducedMotion !== undefined
        ? Boolean(reducedMotion)
        : reducedMotionOverride !== null
          ? reducedMotionOverride
          : mediaReducedMotion;

    // Frame-rate-independent dt for smooth View-menu & chapter crossfade envelopes
    let dt = DEFAULT_FRAME_DT;
    if (Number.isFinite(lastEnvelopeElapsed)) {
      const rawDt = safeElapsed - lastEnvelopeElapsed;
      dt = rawDt <= 0.0005 ? DEFAULT_FRAME_DT : THREE.MathUtils.clamp(rawDt, 0.001, 0.05);
    }
    lastEnvelopeElapsed = safeElapsed;

    const toggleTarget = enabled ? 1 : 0;
    const chapterTarget = chapterBlocked ? 0 : 1;

    if (effectiveReducedMotion) {
      toggleRaw = toggleTarget;
      chapterRaw = chapterTarget;
    } else {
      toggleRaw = stepLinearEnvelope(
        toggleRaw,
        toggleTarget,
        dt,
        TOGGLE_FADE_IN_S,
        TOGGLE_FADE_OUT_S,
      );
      if (!built && chapterBlocked) {
        chapterRaw = 0;
      } else {
        chapterRaw = stepLinearEnvelope(
          chapterRaw,
          chapterTarget,
          dt,
          CHAPTER_FADE_IN_S,
          CHAPTER_FADE_OUT_S,
        );
      }
    }

    const toggleEnv = THREE.MathUtils.smoothstep(toggleRaw, 0, 1);
    const chapterEnv = THREE.MathUtils.smoothstep(chapterRaw, 0, 1);
    const masterEnvelope = toggleEnv * chapterEnv;
    isFadingOutCones =
      !effectiveReducedMotion &&
      (!enabled || chapterBlocked) &&
      masterEnvelope > CULL_OPACITY_THRESHOLD;

    // Immediate GPU draw-call culling whenever master opacity drops to or below 0.002
    if (masterEnvelope <= CULL_OPACITY_THRESHOLD) {
      if (group.visible || ultrasonicPivotVis || frustumPivotVis || floorPivotVis || trajPivotVis) {
        cullAllDrawables();
      }
      lastPulseElapsed = Number.NaN;
      wasReducedStatic = false;
      return;
    }

    if (!built) {
      ensureBuilt();
      wasReducedStatic = false;
    }

    const safeHeadYaw = Number.isFinite(headYaw) ? headYaw : 0;
    const safeRobotZ = Number.isFinite(robotZ) ? robotZ : 0;
    const clampedStandoff = THREE.MathUtils.clamp(
      Number.isFinite(standoffM) ? standoffM : DEFAULT_STANDOFF_M,
      MIN_STANDOFF_M,
      MAX_STANDOFF_M,
    );
    const reducedMotionFlag = effectiveReducedMotion ? 1 : 0;

    const effectiveExplode =
      explodeProgress !== undefined && Number.isFinite(explodeProgress)
        ? THREE.MathUtils.clamp(explodeProgress, 0, 1)
        : inferExplodeProgress(safeRobotZ);
    const groundExplodeFade =
      1 - THREE.MathUtils.smoothstep(effectiveExplode, EXPLODE_FADE_START, EXPLODE_FADE_END);
    // Gentle opacity crossfade across 0% <-> 100% disassembly so exploded cones harmonize with the 14 parts
    const coneExplodeMod = THREE.MathUtils.lerp(
      1.0,
      0.78,
      THREE.MathUtils.smoothstep(effectiveExplode, 0.16, 0.58),
    );
    const coneEnvelope = masterEnvelope * coneExplodeMod;
    const groundEnvelope = masterEnvelope * groundExplodeFade;

    // Resolve strict fire-in-range state: --flame (#FF6A1A) activates strictly when an active fire target is inside range
    const rawFireTarget =
      fireTargetInRange !== undefined
        ? typeof fireTargetInRange === "boolean"
          ? fireTargetInRange
            ? 1
            : 0
          : THREE.MathUtils.clamp(fireTargetInRange, 0, 1)
        : fireLockOverride !== null
          ? fireLockOverride
          : detectActiveFireInRange(clampedStandoff, safeHeadYaw, safeRobotZ);

    const envelopesSettled =
      toggleRaw === toggleTarget &&
      chapterRaw === chapterTarget &&
      Math.abs(rawFireTarget - fireLockSmooth) <= 1e-4;

    // Zero-work static equilibrium skip under prefers-reduced-motion when settled & inputs have not changed
    if (
      effectiveReducedMotion &&
      wasReducedStatic &&
      envelopesSettled &&
      group.visible &&
      Math.abs(clampedStandoff - lastStaticStandoff) <= 1e-5 &&
      Math.abs(safeHeadYaw - lastStaticYaw) <= 1e-5 &&
      Math.abs(safeRobotZ - lastStaticRobotZ) <= 1e-5 &&
      Math.abs(effectiveExplode - lastStaticExplode) <= 1e-5 &&
      Math.abs(rawFireTarget - lastStaticFire) <= 1e-5
    ) {
      return;
    }

    fireLockSmooth = effectiveReducedMotion
      ? rawFireTarget
      : fireLockSmooth + (rawFireTarget - fireLockSmooth) * (1 - Math.exp(-11 * dt));
    if (Math.abs(rawFireTarget - fireLockSmooth) < 0.002) {
      fireLockSmooth = rawFireTarget;
    }

    // Keep AI camera frustum & 14×14″ blanket trajectory arc accurately scaled to standoff / world skillet
    const localTargetZ = resolveLocalTargetZ(clampedStandoff, safeRobotZ, effectiveExplode);
    updateTargetGeometry(localTargetZ);

    // Subtle precision scale crossfade envelopes (locked to 1.0 under prefers-reduced-motion;
    // envelopes are already C1 smoothstep curves so using them directly avoids double-eased lag on fade-out)
    const coneScaleT = effectiveReducedMotion ? 1.0 : masterEnvelope;
    const groundScaleT = effectiveReducedMotion ? 1.0 : groundEnvelope;
    const coneScaleFactor = THREE.MathUtils.lerp(0.92, 1.0, coneScaleT);
    const frustumScaleFactor = THREE.MathUtils.lerp(0.94, 1.0, coneScaleT);
    const floorArcScale = THREE.MathUtils.lerp(0.92, 1.0, groundScaleT);
    const trajScale = THREE.MathUtils.lerp(0.95, 1.0, groundScaleT);
    const tracerScale = THREE.MathUtils.lerp(0.55, 1.0, groundScaleT);

    // Update ultrasonic cone length (synced 1:1 to live standoff + subtle reveal scale) & pan yaw
    ultrasonicPivot.rotation.y = ultrasonicPivot.parent === group ? safeHeadYaw : 0;
    ultrasonicConeMesh.scale.setScalar(clampedStandoff * coneScaleFactor);
    ultrasonicWaveRings.scale.setScalar(coneScaleFactor);

    // Pivot-preserving frustum micro-scale anchored strictly at CAMERA_APERTURE lens bezel
    const fInv = 1 - frustumScaleFactor;
    const fOffX = CAMERA_APERTURE_X * fInv;
    const fOffY = CAMERA_APERTURE_Y * fInv;
    const fOffZ = CAMERA_APERTURE_Z * fInv;
    frustumFaces.position.set(fOffX, fOffY, fOffZ);
    frustumFaces.scale.setScalar(frustumScaleFactor);
    frustumWireframe.position.set(fOffX, fOffY, fOffZ);
    frustumWireframe.scale.setScalar(frustumScaleFactor);

    // Integrate standoff-responsive range-ring pulse phase (faster crisp cadence at 35 cm -> calmer at 60 cm, zero phase jump)
    const standoffNorm =
      (clampedStandoff - MIN_STANDOFF_M) / (MAX_STANDOFF_M - MIN_STANDOFF_M);
    const pingRateHz = THREE.MathUtils.lerp(0.62, 0.38, standoffNorm);
    if (effectiveReducedMotion) {
      pulsePhase = 0;
      lastPulseElapsed = safeElapsed;
    } else if (!Number.isFinite(lastPulseElapsed)) {
      pulsePhase = (safeElapsed * pingRateHz) % 1000;
      lastPulseElapsed = safeElapsed;
    } else {
      const rawDt = safeElapsed - lastPulseElapsed;
      lastPulseElapsed = safeElapsed;
      if (rawDt > 0) {
        pulsePhase = (pulsePhase + Math.min(rawDt, 2.0) * pingRateHz) % 1000;
      } else if (rawDt < -0.5) {
        pulsePhase = (safeElapsed * pingRateHz) % 1000;
      }
    }

    // Sync 3D HC-SR04 standoff acoustic wave rings 1:1 with live standoff (35–60 cm) & shader wave phase
    updateWaveRings(clampedStandoff, pulsePhase, effectiveReducedMotion);

    // Update unified optical field uniforms (cone + floor protractor + CSI camera frustum in ONE shader; zero allocations)
    const camRangeZ = Math.max(0.12, localTargetZ - CAMERA_APERTURE_Z);
    // Calibrated 35 cm minimum standoff clearance plane + live standoff working plane inside camera frustum (35–60 cm)
    const safePlaneT = THREE.MathUtils.clamp(
      (MIN_STANDOFF_M - CAMERA_APERTURE_Z) / camRangeZ,
      0.24,
      0.90,
    );
    const standoffPlaneT = THREE.MathUtils.clamp(
      (clampedStandoff - CAMERA_APERTURE_Z) / camRangeZ,
      0.28,
      0.94,
    );
    const coneFieldOp = 0.62 * coneEnvelope;
    const floorFieldOp = groundEnvelope;
    const frustumFieldOp = 0.64 * coneEnvelope;
    const shaderTime = effectiveReducedMotion ? 0 : safeElapsed;
    opticalFieldMat.uniforms.uTime.value = shaderTime;
    opticalFieldMat.uniforms.uPulsePhase.value = effectiveReducedMotion ? 0 : pulsePhase;
    opticalFieldMat.uniforms.uStandoffM.value = clampedStandoff;
    opticalFieldMat.uniforms.uCamRangeM.value = camRangeZ;
    opticalFieldMat.uniforms.uSafePlaneT.value = safePlaneT;
    opticalFieldMat.uniforms.uStandoffPlaneT.value = standoffPlaneT;
    opticalFieldMat.uniforms.uReducedMotion.value = reducedMotionFlag;
    opticalFieldMat.uniforms.uFireActive.value = fireLockSmooth;
    (opticalFieldMat.uniforms.uModeOpacity.value as THREE.Vector3).set(
      coneFieldOp,
      floorFieldOp,
      frustumFieldOp,
    );

    // Update floor protractor pan yaw, subtle radial scale & unified hairline channel opacities
    floorArcPivot.rotation.y = safeHeadYaw;
    floorArcPivot.scale.set(floorArcScale, 1, floorArcScale);

    // Pivot-preserving subtle trajectory crossfade anchored at stowed spreader bar
    const tInv = 1 - trajScale;
    trajectoryGroup.position.set(0, STOWED_BAR_Y * tInv, STOWED_BAR_Z * tInv);
    trajectoryGroup.scale.setScalar(trajScale);

    const breathe = effectiveReducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(safeElapsed * 1.65);
    const opticalWireOp = (0.21 + breathe * 0.04) * coneEnvelope;
    const floorRayOp = (0.19 + breathe * 0.03) * groundEnvelope;
    const trajOp = (0.58 + fireLockSmooth * 0.16) * groundEnvelope;

    sensorLineMat.uniforms.uFireActive.value = fireLockSmooth;
    (sensorLineMat.uniforms.uChannelOpacity.value as THREE.Vector3).set(
      opticalWireOp,
      floorRayOp,
      trajOp,
    );

    // Smooth forward sweep of kinematic tracer bead (zero-allocation arc-length lookup; monochrome -> --flame on fire lock)
    activeTracerColor!.copy(monoInkColor!).lerp(flameAccentColor!, fireLockSmooth * 0.88);
    tracerMat.color.copy(activeTracerColor!);
    let tracerOpacity = 0;
    if (effectiveReducedMotion) {
      sampleArcLengthPoint(centerArcPositions, centerArcDistances, CENTER_ARC_SEGMENTS, 0.5, tracerPos);
      tracerDot.position.copy(tracerPos);
      tracerOpacity = (0.54 + fireLockSmooth * 0.16) * groundEnvelope;
      lastStaticStandoff = clampedStandoff;
      lastStaticYaw = safeHeadYaw;
      lastStaticRobotZ = safeRobotZ;
      lastStaticExplode = effectiveExplode;
      lastStaticFire = rawFireTarget;
      wasReducedStatic = true;
    } else {
      wasReducedStatic = false;
      const sweepT = ((safeElapsed * 0.30) % 1 + 1) % 1;
      const easedT = sweepT < 0.5
        ? 2 * sweepT * sweepT
        : 1 - Math.pow(-2 * sweepT + 2, 2) / 2;
      sampleArcLengthPoint(centerArcPositions, centerArcDistances, CENTER_ARC_SEGMENTS, easedT, tracerPos);
      tracerDot.position.copy(tracerPos);
      const endFade = Math.sin(sweepT * Math.PI);
      tracerOpacity = (0.18 + endFade * (0.48 + fireLockSmooth * 0.16)) * groundEnvelope;
    }
    tracerMat.opacity = tracerOpacity;
    tracerDot.scale.setScalar(tracerScale);

    // Strict per-drawable & per-pivot GPU draw-call culling (visible = false immediately when opacity <= 0.002)
    const showConeMesh = coneFieldOp > CULL_OPACITY_THRESHOLD;
    const showConeOutline = opticalWireOp > CULL_OPACITY_THRESHOLD;
    const showWaveRings = opticalWireOp > CULL_OPACITY_THRESHOLD && activeWaveRingSegs > 0;
    const showFrustumFaces = frustumFieldOp > CULL_OPACITY_THRESHOLD;
    const showFrustumWire = opticalWireOp > CULL_OPACITY_THRESHOLD;
    const showFloorSector = floorFieldOp > CULL_OPACITY_THRESHOLD;
    const showFloorRays = floorRayOp > CULL_OPACITY_THRESHOLD;
    const showCenterArc = trajOp > CULL_OPACITY_THRESHOLD;
    const showSideArcs = trajOp * 0.34 > CULL_OPACITY_THRESHOLD;
    const showBarDrops = trajOp > CULL_OPACITY_THRESHOLD;
    const showTracer = tracerOpacity > CULL_OPACITY_THRESHOLD;

    ultrasonicConeMesh.visible = showConeMesh;
    coneOutline.visible = showConeOutline;
    ultrasonicWaveRings.visible = showWaveRings;
    frustumFaces.visible = showFrustumFaces;
    frustumWireframe.visible = showFrustumWire;
    floorSectorMesh.visible = showFloorSector;
    floorRays.visible = showFloorRays;
    centerArcLine.visible = showCenterArc;
    for (let i = 0; i < sideArcRigs.length; i++) {
      sideArcRigs[i].line.visible = showSideArcs;
    }
    barDropSegments.visible = showBarDrops;
    tracerDot.visible = showTracer;

    ultrasonicPivotVis = showConeMesh || showConeOutline || showWaveRings;
    frustumPivotVis = showFrustumFaces || showFrustumWire;
    floorPivotVis = showFloorSector || showFloorRays;
    trajPivotVis = showCenterArc || showSideArcs || showBarDrops || showTracer;

    const anyVisible =
      ultrasonicPivotVis || frustumPivotVis || floorPivotVis || trajPivotVis;
    setRootVisibility(anyVisible);
  };

  const isBuilt = (): boolean => built && !disposed;

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    built = false;
    enabled = false;
    toggleRaw = 0;
    chapterRaw = 0;
    isFadingOutCones = false;
    selfCulled = true;
    ultrasonicPivotVis = false;
    frustumPivotVis = false;
    floorPivotVis = false;
    trajPivotVis = false;
    activeWaveRingSegs = 0;
    pulsePhase = 0;
    lastPulseElapsed = Number.NaN;
    lastEnvelopeElapsed = Number.NaN;
    lastWaveRingStandoff = Number.NaN;
    lastWaveRingPhase = Number.NaN;
    lastWaveRingReduced = false;
    wasReducedStatic = false;
    group.visible = false;

    if (motionMediaQuery) {
      if (typeof motionMediaQuery.removeEventListener === "function") {
        motionMediaQuery.removeEventListener("change", onMotionPreferenceChange);
      } else if (typeof motionMediaQuery.removeListener === "function") {
        motionMediaQuery.removeListener(onMotionPreferenceChange);
      }
      motionMediaQuery = null;
    }
    monoInkColor = null;
    flameAccentColor = null;
    activeTracerColor = null;

    cachedRobotRoot = null;
    cachedBlanketComp = null;
    cachedUltrasonicComp = null;
    cachedLedIrComp = null;
    cachedLowerDeckComp = null;
    cachedSceneRoot = null;
    cachedCooktopGroup = null;
    cachedFlameMesh = null;
    chapterOverride = null;
    cachedStageStickyEl = null;

    // Detach nested mesh children & reparented pivots cleanly
    if (ultrasonicConeMesh) {
      ultrasonicConeMesh.clear();
    }
    ultrasonicPivot.removeFromParent();
    floorArcPivot.removeFromParent();
    cameraFrustumGroup.removeFromParent();
    trajectoryGroup.removeFromParent();
    group.removeFromParent();

    ultrasonicPivot.clear();
    floorArcPivot.clear();
    cameraFrustumGroup.clear();
    trajectoryGroup.clear();
    group.clear();

    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
    geometries.length = 0;
    materials.length = 0;
    sideArcRigs.length = 0;
  };

  return {
    group,
    setEnabled,
    setReducedMotion,
    setFireTargetInRange,
    setChapter,
    ensureBuilt,
    isBuilt,
    attachToRobot,
    update,
    dispose,
  };
}
