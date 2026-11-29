export type Vec3Tuple = readonly [number, number, number];

export type ChapterCameraId =
  | "meet-pyro"
  | "what-is-pyro"
  | "how-built"
  | "in-action"
  | "why-pyro";

export type ViewportClass = "desktop" | "portrait-mobile" | "landscape-mobile";

export type ActionFramingMode = "3d" | "film" | "vision";

export type CameraPresetId =
  | "hero"
  | "uno-q-macro"
  | "blanket-arm"
  | "undercarriage"
  | "blueprint-top"
  | "skillet-smother";

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  shortLabel: string;
  yawRad: number;
  pitchRad: number;
  distanceScale: number;
  targetOffset: [number, number, number];
}

export interface CameraPresetState {
  yawRad: number;
  pitchRad: number;
  distanceScale: number;
  targetOffset: [number, number, number];
}

export interface PresetTransitionOptions {
  /** Exponential damping rate in 1/s (lower = heavier studio mass). Default: CAMERA_DAMPING.presetLambda (2.55) */
  lambda?: number;
  /** Snap immediately to the target preset (e.g., prefers-reduced-motion). */
  instant?: boolean;
  /** Settling threshold across angular, scale, and offset channels. Default: 1e-4 */
  epsilon?: number;
  /** Maximum per-step delta clamp in seconds to avoid post-hitch camera jumps. Default: 0.05 */
  maxDt?: number;
}

export interface ScrollCameraKeyframe {
  /** Normalized scroll progress in [0, 1] across 51 evenly spaced spline control points (step 0.02). */
  u: number;
  chapter: ChapterCameraId;
  position: Vec3Tuple;
  lookAt: Vec3Tuple;
}

export interface ScrollCameraSample {
  position: [number, number, number];
  lookAt: [number, number, number];
}

export interface ChapterFramingInput {
  scrollProgress: number;
  viewportWidth: number;
  viewportHeight: number;
  actionMode?: ActionFramingMode;
  explodeProgress?: number;
  drawerWeight?: number;
}

export interface ChapterFramingResult {
  chapter: ChapterCameraId;
  viewportClass: ViewportClass;
  baseFov: number;
  distanceScale: number;
  targetTruckNdc: number;
  viewOffsetYPx: number;
  cameraPosition: [number, number, number];
  lookAt: [number, number, number];
}

/**
 * Heavy industrial cinema-dolly camera damping rates (1/s) using pure first-order
 * exponential decay (`1 - Math.exp(-lambda * dt)`), which is strictly monotonic
 * and mathematically guaranteed to settle with zero overshoot at any frame rate.
 * Rates are weighted to cascade cleanly with Lenis (`lerp: 0.115`) and GSAP
 * ScrollTrigger (`scrub: 0.6`) so Hero orbit, preset transitions, and chapter
 * dolly moves carry poised studio mass while settling within the 2 s idle budget
 * (SPEC §3.13).
 */
export const CAMERA_DAMPING = {
  /** Heavy cinema motion-control preset glide (~1.17 s to 95%, zero overshoot). */
  presetLambda: 2.55,
  /** Heavy cinema fluid-head hero orbit damping & drag release (~1.22 s to 95%, zero overshoot). */
  orbitLambda: 2.45,
  /** Weighted cinema-dolly scroll spline smoothing (~0.67 s to 95%) harmonized with Lenis & scrub. */
  scrollLambda: 4.5,
  /** Poised horizontal NDC framing truck (~1.02 s to 95%) across all 5 chapters. */
  truckLambda: 2.95,
  /** Calm weighted pointer parallax drift (~1.54 s to 95%). */
  pointerLambda: 1.95,
  /** Composed scroll-velocity FOV breath settle (~1.15 s to 95%). */
  fovBreathLambda: 2.6,
  /** Deliberate rover POV optical blend transition (~0.97 s to 95%). */
  povBlendLambda: 3.1,
  /** Silky weighted mechanical disassembly smoothing (~0.67 s to 95%) for slow 1-by-1 scrub precision. */
  explodeLambda: 4.5,
  /** Smooth studio-to-kitchen counter reveal damping (~0.68 s to 95%) paired with scrollLambda. */
  counterRevealLambda: 4.4,
  /** Per-frame dt ceiling (seconds) to keep motion jump-free after tab switches or GC pauses. */
  maxDtSeconds: 0.05,
  /** Default settling epsilon across angular, scale, and offset channels. */
  settleEpsilon: 1e-4,
} as const;

/**
 * Preserved opening hero dolly-in camera configuration (Section 3.13 / 4.3).
 * Starts at the elevated -X/+Z 3/4 framing and settles cleanly onto the hero
 * spline point within the < 2.5 s intro budget with zero overshoot.
 */
export const INTRO_CAMERA_CONFIG = {
  startPosition: [-0.94, 0.47, 1.24] as readonly [number, number, number],
  durationSec: 2.1,
  easeExponent: 10,
  scrollReleaseEnd: 0.08,
} as const;

const INTRO_EXPO_NORM = 1 - Math.pow(2, -INTRO_CAMERA_CONFIG.easeExponent);

/**
 * Returns a framerate-independent exponential damping factor in `[0, 1)`.
 * Strictly monotonic — never overshoots regardless of refresh rate or frame spikes.
 */
export function dampingAlpha(
  lambda: number,
  dt: number,
  maxDt: number = CAMERA_DAMPING.maxDtSeconds,
): number {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(lambda) || lambda <= 0) {
    return 0;
  }
  const safeMaxDt = Number.isFinite(maxDt) && maxDt > 0 ? maxDt : CAMERA_DAMPING.maxDtSeconds;
  const clampedDt = Math.min(dt, safeMaxDt);
  return 1 - Math.exp(-lambda * clampedDt);
}

/**
 * Advances a scalar value toward `target` using heavy zero-overshoot exponential
 * damping, snapping cleanly once within `epsilon` (or immediately if `instant`).
 */
export function dampScalar(
  current: number,
  target: number,
  lambda: number,
  dt: number,
  epsilon: number = CAMERA_DAMPING.settleEpsilon,
  instant = false,
): number {
  if (!Number.isFinite(target)) {
    return Number.isFinite(current) ? current : 0;
  }
  if (instant || !Number.isFinite(current)) {
    return target;
  }
  const safeEps = Number.isFinite(epsilon) && epsilon > 0 ? epsilon : CAMERA_DAMPING.settleEpsilon;
  const delta = target - current;
  if (Math.abs(delta) <= safeEps) {
    return target;
  }
  const alpha = dampingAlpha(lambda, dt);
  if (alpha <= 0) {
    return current;
  }
  if (alpha >= 1) {
    return target;
  }
  const rawNext = current + delta * alpha;
  const clampedNext =
    delta > 0 ? Math.min(rawNext, target) : Math.max(rawNext, target);
  return Math.abs(target - clampedNext) <= safeEps ? target : clampedNext;
}

/**
 * Normalized exponential ease-out for the intro camera dolly-in:
 * starts deliberately, decelerates smoothly to exact 1.0 at `t = 1` with zero overshoot.
 */
export function easeIntroDolly(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return (1 - Math.pow(2, -INTRO_CAMERA_CONFIG.easeExponent * t)) / INTRO_EXPO_NORM;
}

/**
 * Canonical 51-point scroll-interpolated camera keyframes (`u = 0.00..1.00`, step 0.02)
 * synced to the unified 1650vh scroll timeline and calibrated for centripetal
 * Catmull-Rom (`alpha = 0.5`) across all 5 chapters:
 *   0.00–0.08 meet-pyro     Hero rover + straight 180° arm & pre-spread fire blanket overlapping lower third of "Meet Pyro"
 *   0.08–0.17 what-is-pyro  Smooth -X glide framing rover on right half / upper mobile window
 *   0.17–0.62 how-built     Assembled (0.17–0.21) -> slow 1-by-1 disassemble (0.21–0.45) -> data-flow (0.45–0.53) -> full smooth reassemble (0.53–0.62)
 *   0.62–0.91 in-action     4-beat slow cinematic choreography strictly beneath range hood (y <= 0.44 m) & in front of backsplash (z <= 0.14 m):
 *                             0.62–0.68 Wide cinematic 3/4 establishing shot of reassembled Pyro rolling onto stainless counter & subway tile wall (zero back-wall edge)
 *                             0.68–0.75 Dramatic low side-3/4 view of Pyro poised before roaring skillet with stowed straight 180° blanket arm behind
 *                             0.75–0.84 Sweeping dynamic hero angle elevating slightly to showcase the full 180° overhead straight-arm swing onto the flames
 *                             0.84–0.91 Intimate product-film close-up gliding across the woven fiberglass blanket sealed over steaming skillet & rested arm
 *   0.91–1.00 why-pyro      Outer -X crane arc as counter recedes -> calm feathered studio 3/4 gallery pose
 */
export const SCROLL_CAMERA_KEYFRAMES: readonly ScrollCameraKeyframe[] = [
  // Chapter 1: meet-pyro (0.00..0.08)
  { u: 0.00, chapter: "meet-pyro", position: [-0.880, 0.275, 1.000], lookAt: [0.000, 0.175, 0.045] },
  { u: 0.02, chapter: "meet-pyro", position: [-0.880, 0.275, 1.000], lookAt: [0.000, 0.175, 0.045] },
  { u: 0.04, chapter: "meet-pyro", position: [-0.880, 0.275, 1.000], lookAt: [0.000, 0.175, 0.045] },
  { u: 0.06, chapter: "meet-pyro", position: [-0.884, 0.279, 0.975], lookAt: [0.000, 0.172, 0.043] },

  // Chapter 2: what-is-pyro (0.08..0.17)
  { u: 0.08, chapter: "what-is-pyro", position: [-0.890, 0.285, 0.940], lookAt: [0.000, 0.166, 0.039] },
  { u: 0.10, chapter: "what-is-pyro", position: [-0.896, 0.291, 0.895], lookAt: [0.000, 0.158, 0.033] },
  { u: 0.12, chapter: "what-is-pyro", position: [-0.900, 0.296, 0.845], lookAt: [0.000, 0.150, 0.026] },
  { u: 0.14, chapter: "what-is-pyro", position: [-0.896, 0.302, 0.805], lookAt: [0.000, 0.143, 0.021] },
  { u: 0.16, chapter: "what-is-pyro", position: [-0.884, 0.307, 0.790], lookAt: [0.000, 0.140, 0.019] },

  // Chapter 3: how-built — assembled (0.17..0.21)
  { u: 0.18, chapter: "how-built", position: [-0.855, 0.312, 0.810], lookAt: [0.000, 0.142, 0.017] },
  { u: 0.20, chapter: "how-built", position: [-0.810, 0.318, 0.855], lookAt: [0.000, 0.145, 0.015] },

  // Chapter 3: how-built — slow 1-by-1 disassemble (0.21..0.45)
  { u: 0.22, chapter: "how-built", position: [-0.745, 0.332, 0.940], lookAt: [-0.003, 0.152, 0.013] },
  { u: 0.24, chapter: "how-built", position: [-0.665, 0.352, 1.060], lookAt: [-0.007, 0.162, 0.011] },
  { u: 0.26, chapter: "how-built", position: [-0.575, 0.374, 1.200], lookAt: [-0.012, 0.173, 0.009] },
  { u: 0.28, chapter: "how-built", position: [-0.480, 0.398, 1.355], lookAt: [-0.017, 0.184, 0.007] },
  { u: 0.30, chapter: "how-built", position: [-0.390, 0.420, 1.505], lookAt: [-0.022, 0.194, 0.005] },
  { u: 0.32, chapter: "how-built", position: [-0.315, 0.440, 1.640], lookAt: [-0.026, 0.203, 0.004] },
  { u: 0.34, chapter: "how-built", position: [-0.255, 0.456, 1.755], lookAt: [-0.030, 0.211, 0.003] },
  { u: 0.36, chapter: "how-built", position: [-0.215, 0.470, 1.845], lookAt: [-0.033, 0.218, 0.002] },
  { u: 0.38, chapter: "how-built", position: [-0.190, 0.482, 1.915], lookAt: [-0.035, 0.223, 0.001] },
  { u: 0.40, chapter: "how-built", position: [-0.176, 0.493, 1.970], lookAt: [-0.036, 0.227, 0.001] },
  { u: 0.42, chapter: "how-built", position: [-0.170, 0.502, 2.005], lookAt: [-0.035, 0.230, 0.000] },
  { u: 0.44, chapter: "how-built", position: [-0.175, 0.508, 2.030], lookAt: [-0.033, 0.232, 0.000] },

  // Chapter 3: how-built — data-flow (0.45..0.53)
  { u: 0.46, chapter: "how-built", position: [-0.192, 0.512, 2.045], lookAt: [-0.029, 0.234, 0.000] },
  { u: 0.48, chapter: "how-built", position: [-0.225, 0.512, 2.050], lookAt: [-0.024, 0.234, 0.000] },
  { u: 0.50, chapter: "how-built", position: [-0.275, 0.508, 2.030], lookAt: [-0.020, 0.232, 0.002] },
  { u: 0.52, chapter: "how-built", position: [-0.345, 0.500, 1.985], lookAt: [-0.016, 0.228, 0.007] },

  // Chapter 3: how-built — full smooth reassemble (0.53..0.62)
  { u: 0.54, chapter: "how-built", position: [-0.500, 0.480, 1.680], lookAt: [-0.010, 0.215, 0.022] },
  { u: 0.56, chapter: "how-built", position: [-0.740, 0.448, 1.150], lookAt: [0.000, 0.195, 0.068] },
  { u: 0.58, chapter: "how-built", position: [-0.880, 0.415, 0.540], lookAt: [0.012, 0.176, 0.130] },
  { u: 0.60, chapter: "how-built", position: [-0.860, 0.382, -0.040], lookAt: [0.024, 0.162, 0.192] },

  // Chapter 4: in-action Beat 1 (0.62..0.68) — Wide 3/4 establishing shot of reassembled Pyro on kitchen counter
  { u: 0.62, chapter: "in-action", position: [-0.720, 0.352, -0.580], lookAt: [0.040, 0.152, 0.240] },
  { u: 0.64, chapter: "in-action", position: [-0.740, 0.336, -0.640], lookAt: [0.036, 0.146, 0.252] },
  { u: 0.66, chapter: "in-action", position: [-0.770, 0.312, -0.660], lookAt: [0.028, 0.138, 0.258] },

  // Chapter 4: in-action Beat 2 (0.68..0.75) — Dramatic low side-3/4 lock-on before blazing skillet & stowed 180° arm
  { u: 0.68, chapter: "in-action", position: [-0.820, 0.278, -0.620], lookAt: [0.018, 0.130, 0.255] },
  { u: 0.70, chapter: "in-action", position: [-0.850, 0.248, -0.570], lookAt: [0.014, 0.128, 0.250] },
  { u: 0.72, chapter: "in-action", position: [-0.860, 0.236, -0.530], lookAt: [0.012, 0.130, 0.255] },
  { u: 0.74, chapter: "in-action", position: [-0.860, 0.248, -0.500], lookAt: [0.012, 0.140, 0.268] },

  // Chapter 4: in-action Beat 3 (0.75..0.84) — Sweeping dynamic hero elevation showcasing full 180° overhead straight-arm swing
  { u: 0.76, chapter: "in-action", position: [-0.840, 0.312, -0.480], lookAt: [0.012, 0.168, 0.278] },
  { u: 0.78, chapter: "in-action", position: [-0.800, 0.376, -0.440], lookAt: [0.010, 0.188, 0.295] },
  { u: 0.80, chapter: "in-action", position: [-0.760, 0.388, -0.380], lookAt: [0.010, 0.190, 0.315] },
  { u: 0.82, chapter: "in-action", position: [-0.700, 0.368, -0.280], lookAt: [0.010, 0.165, 0.345] },

  // Chapter 4: in-action Beat 4 (0.84..0.91) — Intimate product-film close-up across sealed blanket, cooling steam & rested arm
  { u: 0.84, chapter: "in-action", position: [-0.620, 0.332, -0.180], lookAt: [0.012, 0.136, 0.375] },
  { u: 0.86, chapter: "in-action", position: [-0.540, 0.292, -0.120], lookAt: [0.014, 0.118, 0.398] },
  { u: 0.88, chapter: "in-action", position: [-0.470, 0.272, -0.090], lookAt: [0.016, 0.112, 0.412] },
  { u: 0.90, chapter: "in-action", position: [-0.510, 0.282, -0.100], lookAt: [0.014, 0.120, 0.396] },

  // Chapter 5: why-pyro (0.91..1.00) — Outer -X crane arc back to calm studio gallery 3/4
  { u: 0.92, chapter: "why-pyro", position: [-0.640, 0.306, -0.020], lookAt: [0.008, 0.132, 0.365] },
  { u: 0.94, chapter: "why-pyro", position: [-0.900, 0.342, 0.360], lookAt: [0.002, 0.142, 0.165] },
  { u: 0.96, chapter: "why-pyro", position: [-0.980, 0.348, 0.700], lookAt: [0.000, 0.148, 0.062] },
  { u: 0.98, chapter: "why-pyro", position: [-0.960, 0.340, 0.835], lookAt: [0.000, 0.147, 0.041] },
  { u: 1.00, chapter: "why-pyro", position: [-0.940, 0.335, 0.880], lookAt: [0.000, 0.146, 0.036] },
] as const;

let cachedPortraitViewportHeight: number | null = null;
let portraitViewportListenersBound = false;

/**
 * Smooth compact-height adaptation weight in `[0, 1]` for short portrait phones:
 * - `0` for standard tall portrait mobile (`vh >= 820`, e.g. 390×844)
 * - `1` for compact portrait mobile (`vh <= 700`, e.g. 390×700)
 * Uses a passive resize-cached height when accessed via CHAPTER_FRAMING_CONFIG
 * so hot render frames never force synchronous layout.
 */
function resolveCompactPortraitWeight(viewportHeight: number): number {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return 0;
  }
  return smoothstepRange(820 - viewportHeight, 0, 120);
}

const PORTRAIT_MOBILE_BASE = {
  /** Paired with 40° portrait FOV (~1.20) so What is Pyro & Chapter 3 Assembled fill ~20–25% more of the upper mobile window. */
  baseDistanceScale: 1.20,
  /** Compensated for 40° mobile FOV so Hero frames the full rover, straight 180° arm & pre-spread fire blanket cleanly with zero side clipping. */
  heroDistanceScale: 1.16,
  heroTruckNdc: -0.024,
  heroLookAtY: 0.132,
  heroLookAtZ: 0.048,
  /** Subtle upward lens lift so the straight 180° arm & pre-spread blanket overlap the lower third of "Meet Pyro" on 390×844. */
  heroViewOffsetYRatio: 0.052,
  whatIsPyroViewOffsetYRatio: 0.120,
  /** Chapter 3 mobile framing: 1.20 assembled for bold presence, pulling cleanly to 1.38 exploded / data-flow headroom on 390×844 (adapting up to 1.86 on compact 390×700) so all 14 parts and 6 signal buses float clear of the 56 px header and cleanly above #build-stage. */
  howBuiltAssembledDistanceScale: 1.20,
  howBuiltExplodedDistanceScale: 1.38,
  howBuiltExplodedDistanceScaleCompact: 1.86,
  howBuiltDataFlowDistanceScale: 1.38,
  howBuiltDataFlowDistanceScaleCompact: 1.86,
  howBuiltAssembledViewOffsetYRatio: 0.182,
  howBuiltExplodedViewOffsetYRatio: 0.242,
  howBuiltExplodedViewOffsetYRatioCompact: 0.278,
  howBuiltDataFlowViewOffsetYRatio: 0.245,
  howBuiltDataFlowViewOffsetYRatioCompact: 0.280,
  /** Calibrated for 40° mobile FOV so rover, 180° straight arm sweep, pre-spread blanket & full burning skillet + handle stay centered in the upper 52% viewport above the phone sheet while staying strictly beneath the range-hood lip (y <= 0.44 m even after mobile distance pullback). */
  inActionCamY: 0.275,
  inActionLookAt: [-0.024, 0.142, 0.252] as Vec3Tuple,
  inActionMinDistanceScale: 1.68,
  inActionMinDistanceScaleCompact: 1.76,
  inActionAspectFactor: 0.785,
  inActionMinAspect: 0.44,
  inActionViewOffsetYRatio: 0.186,
  inActionViewOffsetYRatioCompact: 0.214,
  /** Lifts rover cleanly above the `.why-showcase` mobile bottom card on 390×844 (+42 px wheel clearance, zero header clip) and smoothly adapts on compact 390×700 so all 4 yellow-hubbed wheels stay cleanly visible above `.why-showcase`. */
  whyPyroViewOffsetYRatio: 0.264,
  whyPyroViewOffsetYRatioCompact: 0.328,
  whyPyroDistanceScale: 1.74,
  whyPyroDistanceScaleCompact: 2.82,
} as const;

interface PortraitViewportCache {
  howBuiltExplodedDistanceScale: number;
  howBuiltDataFlowDistanceScale: number;
  howBuiltExplodedViewOffsetYRatio: number;
  howBuiltDataFlowViewOffsetYRatio: number;
  inActionMinDistanceScale: number;
  inActionViewOffsetYRatio: number;
  whyPyroViewOffsetYRatio: number;
  whyPyroDistanceScale: number;
}

const portraitViewportCache: PortraitViewportCache = {
  howBuiltExplodedDistanceScale: PORTRAIT_MOBILE_BASE.howBuiltExplodedDistanceScale,
  howBuiltDataFlowDistanceScale: PORTRAIT_MOBILE_BASE.howBuiltDataFlowDistanceScale,
  howBuiltExplodedViewOffsetYRatio: PORTRAIT_MOBILE_BASE.howBuiltExplodedViewOffsetYRatio,
  howBuiltDataFlowViewOffsetYRatio: PORTRAIT_MOBILE_BASE.howBuiltDataFlowViewOffsetYRatio,
  inActionMinDistanceScale: PORTRAIT_MOBILE_BASE.inActionMinDistanceScale,
  inActionViewOffsetYRatio: PORTRAIT_MOBILE_BASE.inActionViewOffsetYRatio,
  whyPyroViewOffsetYRatio: PORTRAIT_MOBILE_BASE.whyPyroViewOffsetYRatio,
  whyPyroDistanceScale: PORTRAIT_MOBILE_BASE.whyPyroDistanceScale,
};

function syncPortraitViewportCache(height: number): void {
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 844;
  if (cachedPortraitViewportHeight === safeHeight) {
    return;
  }
  cachedPortraitViewportHeight = safeHeight;
  const compactT = resolveCompactPortraitWeight(safeHeight);
  portraitViewportCache.howBuiltExplodedDistanceScale = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltExplodedDistanceScale,
    PORTRAIT_MOBILE_BASE.howBuiltExplodedDistanceScaleCompact,
    compactT,
  );
  portraitViewportCache.howBuiltDataFlowDistanceScale = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowDistanceScale,
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowDistanceScaleCompact,
    compactT,
  );
  portraitViewportCache.howBuiltExplodedViewOffsetYRatio = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltExplodedViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.howBuiltExplodedViewOffsetYRatioCompact,
    compactT,
  );
  portraitViewportCache.howBuiltDataFlowViewOffsetYRatio = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowViewOffsetYRatioCompact,
    compactT,
  );
  portraitViewportCache.inActionMinDistanceScale = lerpScalar(
    PORTRAIT_MOBILE_BASE.inActionMinDistanceScale,
    PORTRAIT_MOBILE_BASE.inActionMinDistanceScaleCompact,
    compactT,
  );
  portraitViewportCache.inActionViewOffsetYRatio = lerpScalar(
    PORTRAIT_MOBILE_BASE.inActionViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.inActionViewOffsetYRatioCompact,
    compactT,
  );
  portraitViewportCache.whyPyroViewOffsetYRatio = lerpScalar(
    PORTRAIT_MOBILE_BASE.whyPyroViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.whyPyroViewOffsetYRatioCompact,
    compactT,
  );
  portraitViewportCache.whyPyroDistanceScale = lerpScalar(
    PORTRAIT_MOBILE_BASE.whyPyroDistanceScale,
    PORTRAIT_MOBILE_BASE.whyPyroDistanceScaleCompact,
    compactT,
  );
}

function getPortraitViewportCache(): PortraitViewportCache {
  if (typeof window === "undefined") {
    return portraitViewportCache;
  }
  if (!portraitViewportListenersBound) {
    portraitViewportListenersBound = true;
    const initialHeight = window.innerHeight;
    if (initialHeight > 0) {
      syncPortraitViewportCache(initialHeight);
    }
    if (typeof window.addEventListener === "function") {
      const updateHeight = (): void => {
        const nextHeight = window.innerHeight;
        if (nextHeight > 0) {
          syncPortraitViewportCache(nextHeight);
        }
      };
      window.addEventListener("resize", updateHeight, { passive: true });
      window.addEventListener("orientationchange", updateHeight, { passive: true });
      if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
        window.visualViewport.addEventListener("resize", updateHeight, { passive: true });
      }
    }
  } else if (cachedPortraitViewportHeight === null) {
    // Fast pre-baked boot can reach Frame 1 before an initial 0px layout settles;
    // retry once until non-zero, then stay strictly event-driven with zero layout reads.
    const nextHeight = window.innerHeight;
    if (nextHeight > 0) {
      syncPortraitViewportCache(nextHeight);
    }
  }
  return portraitViewportCache;
}

/**
 * Responsive desktop (`1280×720`, `1440×900`, `1920×1080`) and mobile (`390×844`)
 * framing parameters across all 5 chapters.
 */
export const CHAPTER_FRAMING_CONFIG = {
  breakpoints: {
    desktopMinWidth: 961,
    compactMaxWidth: 819,
    landscapeMobileMaxHeight: 520,
    mobileFovMaxWidth: 767,
    tabletFovMaxWidth: 1099,
  },
  baseFov: {
    /** Sculptural 40° portrait studio lens (+11% optical telephoto clarity over 44° with reduced wide-angle distortion). */
    mobile: 40,
    tablet: 34,
    desktop: 31,
  },
  desktop: {
    truckNdc: {
      meetPyro: 0,
      whatIsPyro: -0.34,
      howBuiltCenter: 0,
      dataFlow: 0.18,
      reassemble: -0.05,
      inAction3d: 0.35,
      inActionVision: 0.39,
      inActionFilm: -0.34,
      whyPyro: -0.39,
    },
    narrowEditorialWidthStart: 1240,
    narrowEditorialWidthEnd: 960,
    narrowEditorialMaxExtraPullback: 0.22,
    kitchenTargetAspect: 1.58,
    kitchenMinAspectClamp: 0.9,
    kitchenMaxPullbackScale: 1.32,
  },
  portraitMobile: {
    baseDistanceScale: PORTRAIT_MOBILE_BASE.baseDistanceScale,
    heroDistanceScale: PORTRAIT_MOBILE_BASE.heroDistanceScale,
    heroTruckNdc: PORTRAIT_MOBILE_BASE.heroTruckNdc,
    heroLookAtY: PORTRAIT_MOBILE_BASE.heroLookAtY,
    heroLookAtZ: PORTRAIT_MOBILE_BASE.heroLookAtZ,
    heroViewOffsetYRatio: PORTRAIT_MOBILE_BASE.heroViewOffsetYRatio,
    whatIsPyroViewOffsetYRatio: PORTRAIT_MOBILE_BASE.whatIsPyroViewOffsetYRatio,
    howBuiltAssembledDistanceScale: PORTRAIT_MOBILE_BASE.howBuiltAssembledDistanceScale,
    get howBuiltExplodedDistanceScale(): number {
      return getPortraitViewportCache().howBuiltExplodedDistanceScale;
    },
    get howBuiltDataFlowDistanceScale(): number {
      return getPortraitViewportCache().howBuiltDataFlowDistanceScale;
    },
    howBuiltAssembledViewOffsetYRatio: PORTRAIT_MOBILE_BASE.howBuiltAssembledViewOffsetYRatio,
    get howBuiltExplodedViewOffsetYRatio(): number {
      return getPortraitViewportCache().howBuiltExplodedViewOffsetYRatio;
    },
    get howBuiltDataFlowViewOffsetYRatio(): number {
      return getPortraitViewportCache().howBuiltDataFlowViewOffsetYRatio;
    },
    inActionCamY: PORTRAIT_MOBILE_BASE.inActionCamY,
    inActionLookAt: PORTRAIT_MOBILE_BASE.inActionLookAt,
    get inActionMinDistanceScale(): number {
      return getPortraitViewportCache().inActionMinDistanceScale;
    },
    inActionAspectFactor: PORTRAIT_MOBILE_BASE.inActionAspectFactor,
    inActionMinAspect: PORTRAIT_MOBILE_BASE.inActionMinAspect,
    get inActionViewOffsetYRatio(): number {
      return getPortraitViewportCache().inActionViewOffsetYRatio;
    },
    get whyPyroViewOffsetYRatio(): number {
      return getPortraitViewportCache().whyPyroViewOffsetYRatio;
    },
    get whyPyroDistanceScale(): number {
      return getPortraitViewportCache().whyPyroDistanceScale;
    },
  },
  landscapeMobile: {
    baseDistanceScale: 1.08,
    truckNdc: {
      whatIsPyro: -0.24,
      howBuilt: -0.24,
      inAction3d: 0.26,
      inActionAlt: -0.24,
      whyPyro: -0.24,
    },
  },
  kitchenGuards: {
    maxCameraZ: 0.14,
    maxCameraY: 0.44,
    desktopYawRange: [-0.62, 0.44] as readonly [number, number],
    portraitMobileYawRange: [-0.36, 0.26] as readonly [number, number],
  },
} as const;

function clampUnit(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function smoothstepRange(x: number, edge0: number, edge1: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampToward(current: number, next: number, target: number): number {
  const delta = target - current;
  if (delta > 0) return Math.min(next, target);
  if (delta < 0) return Math.max(next, target);
  return target;
}

export function resolveChapterForScroll(u: number): ChapterCameraId {
  if (u < 0.08) return "meet-pyro";
  if (u < 0.17) return "what-is-pyro";
  if (u < 0.62) return "how-built";
  if (u < 0.91) return "in-action";
  return "why-pyro";
}

function vec3DistSq(a: Vec3Tuple, b: Vec3Tuple): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

// Module-level scratch tuples for endpoint phantom control points during spline
// evaluation so boundary sampling never allocates temporary arrays per frame.
const SCRATCH_EXTRAP_POS: [number, number, number] = [0, 0, 0];
const SCRATCH_EXTRAP_LOOK: [number, number, number] = [0, 0, 0];

function extrapolatePointInto(
  anchor: Vec3Tuple,
  neighbor: Vec3Tuple,
  out: [number, number, number],
): [number, number, number] {
  out[0] = anchor[0] + (anchor[0] - neighbor[0]);
  out[1] = anchor[1] + (anchor[1] - neighbor[1]);
  out[2] = anchor[2] + (anchor[2] - neighbor[2]);
  return out;
}

/**
 * Evaluates one segment of a centripetal Catmull-Rom curve (`alpha = 0.5`)
 * directly into `out`, matching `THREE.CatmullRomCurve3(..., false, "centripetal", 0.5)`
 * on moving segments while clamping flat hold segments (`p1 === p2`) to zero overshoot.
 * Zero heap allocations per call.
 */
function evalCentripetalCatmullRomInto(
  p0: Vec3Tuple,
  p1: Vec3Tuple,
  p2: Vec3Tuple,
  p3: Vec3Tuple,
  t: number,
  out: [number, number, number],
): void {
  const d1Sq = vec3DistSq(p1, p2);
  if (d1Sq < 1e-12) {
    out[0] = p1[0];
    out[1] = p1[1];
    out[2] = p1[2];
    return;
  }

  let dt0 = Math.sqrt(Math.sqrt(vec3DistSq(p0, p1)));
  let dt1 = Math.sqrt(Math.sqrt(d1Sq));
  let dt2 = Math.sqrt(Math.sqrt(vec3DistSq(p2, p3)));

  if (dt1 < 1e-4) dt1 = 1.0;
  if (dt0 < 1e-4) dt0 = dt1;
  if (dt2 < 1e-4) dt2 = dt1;

  const invDt0 = 1 / dt0;
  const invDt1 = 1 / dt1;
  const invDt01 = 1 / (dt0 + dt1);
  const invDt12 = 1 / (dt1 + dt2);
  const invDt2 = 1 / dt2;

  const u = clampUnit(t);
  const u2 = u * u;
  const u3 = u2 * u;

  // Evaluate x, y, z with hoisted reciprocals and zero closures
  const t1x = ((p1[0] - p0[0]) * invDt0 - (p2[0] - p0[0]) * invDt01 + (p2[0] - p1[0]) * invDt1) * dt1;
  const t2x = ((p2[0] - p1[0]) * invDt1 - (p3[0] - p1[0]) * invDt12 + (p3[0] - p2[0]) * invDt2) * dt1;
  out[0] =
    p1[0] +
    t1x * u +
    (-3 * p1[0] + 3 * p2[0] - 2 * t1x - t2x) * u2 +
    (2 * p1[0] - 2 * p2[0] + t1x + t2x) * u3;

  const t1y = ((p1[1] - p0[1]) * invDt0 - (p2[1] - p0[1]) * invDt01 + (p2[1] - p1[1]) * invDt1) * dt1;
  const t2y = ((p2[1] - p1[1]) * invDt1 - (p3[1] - p1[1]) * invDt12 + (p3[1] - p2[1]) * invDt2) * dt1;
  out[1] =
    p1[1] +
    t1y * u +
    (-3 * p1[1] + 3 * p2[1] - 2 * t1y - t2y) * u2 +
    (2 * p1[1] - 2 * p2[1] + t1y + t2y) * u3;

  const t1z = ((p1[2] - p0[2]) * invDt0 - (p2[2] - p0[2]) * invDt01 + (p2[2] - p1[2]) * invDt1) * dt1;
  const t2z = ((p2[2] - p1[2]) * invDt1 - (p3[2] - p1[2]) * invDt12 + (p3[2] - p2[2]) * invDt2) * dt1;
  out[2] =
    p1[2] +
    t1z * u +
    (-3 * p1[2] + 3 * p2[2] - 2 * t1z - t2z) * u2 +
    (2 * p1[2] - 2 * p2[2] + t1z + t2z) * u3;
}

/**
 * Samples the canonical 51-point scroll-interpolated camera keyframes at
 * normalized `scrollProgress` in `[0, 1]` directly into caller-owned 3-tuples
 * with zero heap allocations.
 */
export function sampleScrollCameraKeyframesInto(
  scrollProgress: number,
  outPosition: [number, number, number],
  outLookAt: [number, number, number],
): void {
  const keys = SCROLL_CAMERA_KEYFRAMES;
  const lastIdx = keys.length - 1;
  const u = clampUnit(scrollProgress);

  if (u <= 0) {
    const first = keys[0];
    outPosition[0] = first.position[0];
    outPosition[1] = first.position[1];
    outPosition[2] = first.position[2];
    outLookAt[0] = first.lookAt[0];
    outLookAt[1] = first.lookAt[1];
    outLookAt[2] = first.lookAt[2];
    return;
  }
  if (u >= 1) {
    const last = keys[lastIdx];
    outPosition[0] = last.position[0];
    outPosition[1] = last.position[1];
    outPosition[2] = last.position[2];
    outLookAt[0] = last.lookAt[0];
    outLookAt[1] = last.lookAt[1];
    outLookAt[2] = last.lookAt[2];
    return;
  }

  const scaled = u * lastIdx;
  const i1 = Math.min(Math.floor(scaled), lastIdx - 1);
  const localT = scaled - i1;
  const i2 = i1 + 1;

  const p0Pos =
    i1 > 0
      ? keys[i1 - 1].position
      : extrapolatePointInto(keys[0].position, keys[1].position, SCRATCH_EXTRAP_POS);
  const p3Pos =
    i2 < lastIdx
      ? keys[i2 + 1].position
      : extrapolatePointInto(keys[lastIdx].position, keys[lastIdx - 1].position, SCRATCH_EXTRAP_POS);

  const p0Look =
    i1 > 0
      ? keys[i1 - 1].lookAt
      : extrapolatePointInto(keys[0].lookAt, keys[1].lookAt, SCRATCH_EXTRAP_LOOK);
  const p3Look =
    i2 < lastIdx
      ? keys[i2 + 1].lookAt
      : extrapolatePointInto(keys[lastIdx].lookAt, keys[lastIdx - 1].lookAt, SCRATCH_EXTRAP_LOOK);

  evalCentripetalCatmullRomInto(
    p0Pos,
    keys[i1].position,
    keys[i2].position,
    p3Pos,
    localT,
    outPosition,
  );
  evalCentripetalCatmullRomInto(
    p0Look,
    keys[i1].lookAt,
    keys[i2].lookAt,
    p3Look,
    localT,
    outLookAt,
  );
}

/**
 * Samples the canonical 51-point scroll-interpolated camera keyframes at
 * normalized `scrollProgress` in `[0, 1]` using centripetal Catmull-Rom interpolation.
 * Pass a reusable `out` object to avoid per-frame allocations.
 */
export function sampleScrollCameraKeyframes(
  scrollProgress: number,
  out?: ScrollCameraSample,
): ScrollCameraSample {
  const target: ScrollCameraSample = out ?? {
    position: [0, 0, 0],
    lookAt: [0, 0, 0],
  };
  sampleScrollCameraKeyframesInto(scrollProgress, target.position, target.lookAt);
  return target;
}

/**
 * Resolves a smooth, step-free vertical base FOV (degrees) across mobile (`390 px` → `40°`),
 * tablet / landscape-mobile (`844 px` → `34°`), and desktop (`1280/1440/1920 px` → `31°`)
 * with narrow smoothstep ramps centered on the breakpoint thresholds so resizing never jumps.
 */
export function resolveViewportBaseFov(viewportWidth: number): number {
  const cfg = CHAPTER_FRAMING_CONFIG;
  const vw = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1440;
  const mobileToTablet = smoothstepRange(vw, 720, 800);
  const tabletToDesktop = smoothstepRange(vw, 1040, 1140);
  const mobileTabletFov = lerpScalar(cfg.baseFov.mobile, cfg.baseFov.tablet, mobileToTablet);
  return lerpScalar(mobileTabletFov, cfg.baseFov.desktop, tabletToDesktop);
}

/**
 * Evaluates calibrated desktop (`1280×720`, `1440×900`, `1920×1080`) and mobile
 * (`390×844` portrait / `844×390` landscape) chapter framing from normalized scroll
 * progress and viewport metrics. Chapter weights form an exact partition of unity
 * across every boundary and drawer blend so framing never dips or snaps mid-transition.
 * Pass a reusable `out` object to evaluate with zero per-frame heap allocations.
 */
export function evaluateChapterFraming(
  input: ChapterFramingInput,
  out?: ChapterFramingResult,
): ChapterFramingResult {
  const u = clampUnit(input.scrollProgress);
  const vw = Number.isFinite(input.viewportWidth) && input.viewportWidth > 0 ? input.viewportWidth : 1440;
  const vh = Number.isFinite(input.viewportHeight) && input.viewportHeight > 0 ? input.viewportHeight : 900;
  const aspect = vw / vh;
  const actionMode: ActionFramingMode = input.actionMode ?? "3d";
  const explodeProgress = clampUnit(input.explodeProgress ?? 0);
  const drawerWeight = clampUnit(input.drawerWeight ?? 0);

  const cfg = CHAPTER_FRAMING_CONFIG;
  const isDesktop = vw >= cfg.breakpoints.desktopMinWidth;
  const isCompact = vw <= cfg.breakpoints.compactMaxWidth;
  const isLandscapeMobile = !isDesktop && vh <= cfg.breakpoints.landscapeMobileMaxHeight;
  const isPortraitMobile = !isDesktop && !isLandscapeMobile;
  const viewportClass: ViewportClass = isDesktop
    ? "desktop"
    : isLandscapeMobile
      ? "landscape-mobile"
      : "portrait-mobile";

  const baseFov = resolveViewportBaseFov(vw);

  const cameraPosition: [number, number, number] = out ? out.cameraPosition : [0, 0, 0];
  const lookAt: [number, number, number] = out ? out.lookAt : [0, 0, 0];
  sampleScrollCameraKeyframesInto(u, cameraPosition, lookAt);

  // Disjoint monotonic smoothstep transitions synced to the unified 1650vh timeline
  // (0.08 / 0.17 / 0.62 / 0.91) guarantee exact partition-of-unity chapter weights
  // (heroW + whatIsW + howBuiltW + inActionW + whyPyroW === 1) across every scroll
  // position so truck, pullback, and mobile lens shift never dip.
  const tWhat = smoothstepRange(u, 0.055, 0.105);
  const tBuild = smoothstepRange(u, 0.145, 0.195);
  const tAction = smoothstepRange(u, 0.59, 0.65);
  const tWhy = smoothstepRange(u, 0.91, 0.955);

  const heroBaseW = 1 - tWhat;
  const whatIsBaseW = tWhat * (1 - tBuild);
  const howBuiltBaseW = tBuild * (1 - tAction);
  const inActionBaseW = tAction * (1 - tWhy);
  const whyPyroBaseW = tWhy;

  const nonDrawerScale = 1 - drawerWeight;
  const heroW = heroBaseW * nonDrawerScale;
  const whatIsW = whatIsBaseW * nonDrawerScale;
  const howBuiltW = howBuiltBaseW * nonDrawerScale;
  const whyPyroW = whyPyroBaseW * nonDrawerScale;
  const effectiveActionW = inActionBaseW + (1 - inActionBaseW) * drawerWeight;

  const dataFlowW =
    smoothstepRange(u, 0.43, 0.47) * (1 - smoothstepRange(u, 0.51, 0.55));
  const mobileDataFlowW =
    smoothstepRange(u, 0.44, 0.47) * (1 - smoothstepRange(u, 0.52, 0.55));
  const reassembleW =
    smoothstepRange(u, 0.53, 0.56) * (1 - smoothstepRange(u, 0.59, 0.62));

  const compactPortraitT = isPortraitMobile ? resolveCompactPortraitWeight(vh) : 0;
  const portraitExplodedDist = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltExplodedDistanceScale,
    PORTRAIT_MOBILE_BASE.howBuiltExplodedDistanceScaleCompact,
    compactPortraitT,
  );
  const portraitDataFlowDist = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowDistanceScale,
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowDistanceScaleCompact,
    compactPortraitT,
  );
  const portraitExplodedViewOffsetY = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltExplodedViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.howBuiltExplodedViewOffsetYRatioCompact,
    compactPortraitT,
  );
  const portraitDataFlowViewOffsetY = lerpScalar(
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.howBuiltDataFlowViewOffsetYRatioCompact,
    compactPortraitT,
  );
  const portraitActionMinDist = lerpScalar(
    PORTRAIT_MOBILE_BASE.inActionMinDistanceScale,
    PORTRAIT_MOBILE_BASE.inActionMinDistanceScaleCompact,
    compactPortraitT,
  );
  const portraitActionViewOffsetY = lerpScalar(
    PORTRAIT_MOBILE_BASE.inActionViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.inActionViewOffsetYRatioCompact,
    compactPortraitT,
  );
  const portraitWhyDist = lerpScalar(
    PORTRAIT_MOBILE_BASE.whyPyroDistanceScale,
    PORTRAIT_MOBILE_BASE.whyPyroDistanceScaleCompact,
    compactPortraitT,
  );
  const portraitWhyViewOffsetY = lerpScalar(
    PORTRAIT_MOBILE_BASE.whyPyroViewOffsetYRatio,
    PORTRAIT_MOBILE_BASE.whyPyroViewOffsetYRatioCompact,
    compactPortraitT,
  );

  let distanceScale = isLandscapeMobile
    ? cfg.landscapeMobile.baseDistanceScale
    : isCompact
      ? PORTRAIT_MOBILE_BASE.baseDistanceScale
      : 1.0;

  if (isPortraitMobile) {
    const mobileExplodedDistanceScale = lerpScalar(
      portraitExplodedDist,
      portraitDataFlowDist,
      mobileDataFlowW,
    );
    const mobileBuildDistanceScale = lerpScalar(
      PORTRAIT_MOBILE_BASE.howBuiltAssembledDistanceScale,
      mobileExplodedDistanceScale,
      explodeProgress,
    );
    const mobileActionPullback = Math.max(
      portraitActionMinDist,
      PORTRAIT_MOBILE_BASE.inActionAspectFactor /
        Math.max(aspect, PORTRAIT_MOBILE_BASE.inActionMinAspect),
    );
    distanceScale =
      heroW * PORTRAIT_MOBILE_BASE.heroDistanceScale +
      whatIsW * PORTRAIT_MOBILE_BASE.baseDistanceScale +
      howBuiltW * mobileBuildDistanceScale +
      effectiveActionW * mobileActionPullback +
      whyPyroW * portraitWhyDist;

    if (heroW > 1e-4) {
      lookAt[1] = lerpScalar(lookAt[1], PORTRAIT_MOBILE_BASE.heroLookAtY, heroW);
      lookAt[2] = lerpScalar(lookAt[2], PORTRAIT_MOBILE_BASE.heroLookAtZ, heroW);
    }
    if (effectiveActionW > 1e-4) {
      cameraPosition[1] = lerpScalar(
        cameraPosition[1],
        PORTRAIT_MOBILE_BASE.inActionCamY,
        effectiveActionW,
      );
      lookAt[0] = lerpScalar(lookAt[0], PORTRAIT_MOBILE_BASE.inActionLookAt[0], effectiveActionW);
      lookAt[1] = lerpScalar(lookAt[1], PORTRAIT_MOBILE_BASE.inActionLookAt[1], effectiveActionW);
      lookAt[2] = lerpScalar(lookAt[2], PORTRAIT_MOBILE_BASE.inActionLookAt[2], effectiveActionW);
    }
  } else if (isDesktop) {
    const narrowEditorialW = whatIsW + whyPyroW;
    if (vw < cfg.desktop.narrowEditorialWidthStart && narrowEditorialW > 1e-4) {
      const narrowT = clampUnit(
        (cfg.desktop.narrowEditorialWidthStart - vw) /
          (cfg.desktop.narrowEditorialWidthStart - cfg.desktop.narrowEditorialWidthEnd),
      );
      const narrowPullback = 1.0 + narrowT * cfg.desktop.narrowEditorialMaxExtraPullback;
      distanceScale *= lerpScalar(1.0, narrowPullback, narrowEditorialW);
    }
    if (aspect < cfg.desktop.kitchenTargetAspect && effectiveActionW > 1e-4) {
      const aspectZoom = Math.min(
        cfg.desktop.kitchenMaxPullbackScale,
        Math.max(
          1.0,
          cfg.desktop.kitchenTargetAspect /
            Math.max(aspect, cfg.desktop.kitchenMinAspectClamp),
        ),
      );
      distanceScale *= lerpScalar(1.0, aspectZoom, effectiveActionW);
    }
  }

  let targetTruckNdc = 0;
  if (isDesktop) {
    const actionTruckNdc =
      actionMode === "film"
        ? cfg.desktop.truckNdc.inActionFilm
        : actionMode === "vision"
          ? cfg.desktop.truckNdc.inActionVision
          : cfg.desktop.truckNdc.inAction3d;
    const howBuiltTruckNdc =
      dataFlowW * cfg.desktop.truckNdc.dataFlow +
      reassembleW * cfg.desktop.truckNdc.reassemble;
    targetTruckNdc =
      whatIsW * cfg.desktop.truckNdc.whatIsPyro +
      howBuiltW * howBuiltTruckNdc +
      effectiveActionW * actionTruckNdc +
      whyPyroW * cfg.desktop.truckNdc.whyPyro;
  } else if (isPortraitMobile) {
    targetTruckNdc = cfg.portraitMobile.heroTruckNdc * heroW;
  } else {
    const landscapeActionTruckNdc =
      actionMode === "3d"
        ? cfg.landscapeMobile.truckNdc.inAction3d
        : cfg.landscapeMobile.truckNdc.inActionAlt;
    targetTruckNdc =
      whatIsW * cfg.landscapeMobile.truckNdc.whatIsPyro +
      howBuiltW * cfg.landscapeMobile.truckNdc.howBuilt +
      effectiveActionW * landscapeActionTruckNdc +
      whyPyroW * cfg.landscapeMobile.truckNdc.whyPyro;
  }

  const mobileExplodedViewOffsetYRatio = lerpScalar(
    portraitExplodedViewOffsetY,
    portraitDataFlowViewOffsetY,
    mobileDataFlowW,
  );
  const viewOffsetYPx = isPortraitMobile
    ? Math.round(
        (heroW * PORTRAIT_MOBILE_BASE.heroViewOffsetYRatio +
          whatIsW * PORTRAIT_MOBILE_BASE.whatIsPyroViewOffsetYRatio +
          howBuiltW *
            lerpScalar(
              PORTRAIT_MOBILE_BASE.howBuiltAssembledViewOffsetYRatio,
              mobileExplodedViewOffsetYRatio,
              explodeProgress,
            ) +
          effectiveActionW * portraitActionViewOffsetY +
          whyPyroW * portraitWhyViewOffsetY) *
          vh,
      )
    : 0;

  const chapter = resolveChapterForScroll(u);
  if (out) {
    out.chapter = chapter;
    out.viewportClass = viewportClass;
    out.baseFov = baseFov;
    out.distanceScale = distanceScale;
    out.targetTruckNdc = targetTruckNdc;
    out.viewOffsetYPx = viewOffsetYPx;
    return out;
  }

  return {
    chapter,
    viewportClass,
    baseFov,
    distanceScale,
    targetTruckNdc,
    viewOffsetYPx,
    cameraPosition,
    lookAt,
  };
}

/** Alias for `evaluateChapterFraming` for callers referencing `computeChapterFraming`. */
export const computeChapterFraming = evaluateChapterFraming;

/**
 * Six studio inspection camera presets calibrated to PyroBot 4WD's world
 * coordinate frame (+Z forward, +Y up, cooktop skillet at z = +0.46 m,
 * cantilevered range hood canopy bottom at y = +0.445 m) relative to the
 * -X/+Z right-facing 3/4 Hero & Chapter 3 Assembled baseline azimuth.
 * Each preset keeps generous breathing room clear of `#hud-top`,
 * `.build-header`, `#camera-preset-bar`, and `.build-bottom-dock` across
 * 1280×720, 1440×900, and 1920×1080 viewports.
 * Pitch follows PyroBotExperience's orbit convention: negative pitches higher
 * (looking down), positive pitches lower (skimming the studio floor).
 */
export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: "hero",
    label: "Hero 3/4 studio",
    shortLabel: "Hero",
    yawRad: 0,
    pitchRad: 0,
    distanceScale: 1.0,
    targetOffset: [0, 0, 0],
  },
  {
    id: "uno-q-macro",
    label: "Arduino UNO Q macro",
    shortLabel: "UNO Q",
    yawRad: -0.22,
    pitchRad: -0.62,
    distanceScale: 0.58,
    targetOffset: [0, 0.014, -0.052],
  },
  {
    id: "blanket-arm",
    label: "Fire-blanket arm",
    shortLabel: "Arm",
    yawRad: -0.38,
    pitchRad: -0.16,
    distanceScale: 0.82,
    targetOffset: [0, 0.058, 0.068],
  },
  {
    id: "undercarriage",
    label: "4WD undercarriage",
    shortLabel: "Chassis",
    yawRad: -0.44,
    pitchRad: 0.055,
    distanceScale: 0.92,
    targetOffset: [0, -0.022, -0.012],
  },
  {
    id: "blueprint-top",
    label: "Blueprint overhead",
    shortLabel: "Top",
    yawRad: 0.48,
    pitchRad: -1.32,
    distanceScale: 1.08,
    targetOffset: [0, 0.010, 0.038],
  },
  {
    id: "skillet-smother",
    label: "Skillet smother stage",
    shortLabel: "Smother",
    yawRad: -1.54,
    pitchRad: -0.045,
    distanceScale: 1.24,
    targetOffset: [0, 0.005, 0.205],
  },
];

const PRESET_BY_ID: Record<CameraPresetId, CameraPreset> = {
  hero: CAMERA_PRESETS[0],
  "uno-q-macro": CAMERA_PRESETS[1],
  "blanket-arm": CAMERA_PRESETS[2],
  undercarriage: CAMERA_PRESETS[3],
  "blueprint-top": CAMERA_PRESETS[4],
  "skillet-smother": CAMERA_PRESETS[5],
};

/** Returns the studio inspection camera preset for the given ID. */
export function getCameraPreset(id: CameraPresetId): CameraPreset {
  return PRESET_BY_ID[id] ?? PRESET_BY_ID.hero;
}

/** Creates an isolated mutable state snapshot from a preset or preset ID. */
export function createCameraPresetState(
  source: CameraPresetId | CameraPreset = "hero",
): CameraPresetState {
  const preset = typeof source === "string" ? getCameraPreset(source) : source;
  return {
    yawRad: preset.yawRad,
    pitchRad: preset.pitchRad,
    distanceScale: preset.distanceScale,
    targetOffset: [
      preset.targetOffset[0],
      preset.targetOffset[1],
      preset.targetOffset[2],
    ],
  };
}

/** Shortest signed angular delta in [-PI, PI] so yaw never spins the long way around. */
function shortestAngleDelta(fromRad: number, toRad: number): number {
  const twoPi = Math.PI * 2;
  let delta = (toRad - fromRad) % twoPi;
  if (delta > Math.PI) delta -= twoPi;
  if (delta < -Math.PI) delta += twoPi;
  return delta;
}

function snapStateToTarget(
  current: CameraPresetState,
  target: CameraPreset | CameraPresetState,
): void {
  current.yawRad = target.yawRad;
  current.pitchRad = target.pitchRad;
  current.distanceScale = target.distanceScale;
  current.targetOffset[0] = target.targetOffset[0];
  current.targetOffset[1] = target.targetOffset[1];
  current.targetOffset[2] = target.targetOffset[2];
}

/**
 * Advances `current` toward `target` using heavy, framerate-independent
 * exponential damping and shortest-arc yaw interpolation (zero overshoot).
 * Mutates `current` in place and returns `true` when values changed (or snapped),
 * or `false` once settled.
 */
export function stepPresetTransition(
  current: CameraPresetState,
  target: CameraPreset | CameraPresetState,
  dt: number,
  options?: number | PresetTransitionOptions,
): boolean {
  let rawLambda: number = CAMERA_DAMPING.presetLambda;
  let rawEpsilon: number = CAMERA_DAMPING.settleEpsilon;
  let maxDt: number = CAMERA_DAMPING.maxDtSeconds;
  let instant = false;

  if (typeof options === "number") {
    if (Number.isFinite(options)) {
      rawLambda = options;
    }
  } else if (options !== undefined) {
    if (typeof options.lambda === "number" && Number.isFinite(options.lambda)) {
      rawLambda = options.lambda;
    }
    if (typeof options.epsilon === "number" && Number.isFinite(options.epsilon)) {
      rawEpsilon = options.epsilon;
    }
    if (typeof options.maxDt === "number" && Number.isFinite(options.maxDt) && options.maxDt > 0) {
      maxDt = options.maxDt;
    }
    if (options.instant !== undefined) {
      instant = options.instant;
    }
  }

  const lambda = Math.max(rawLambda, 0.01);
  const epsilon = Math.max(rawEpsilon, 1e-7);

  if (
    !Number.isFinite(target.yawRad) ||
    !Number.isFinite(target.pitchRad) ||
    !Number.isFinite(target.distanceScale) ||
    !Number.isFinite(target.targetOffset[0]) ||
    !Number.isFinite(target.targetOffset[1]) ||
    !Number.isFinite(target.targetOffset[2])
  ) {
    return false;
  }

  if (
    !Number.isFinite(current.yawRad) ||
    !Number.isFinite(current.pitchRad) ||
    !Number.isFinite(current.distanceScale) ||
    !Number.isFinite(current.targetOffset[0]) ||
    !Number.isFinite(current.targetOffset[1]) ||
    !Number.isFinite(current.targetOffset[2])
  ) {
    snapStateToTarget(current, target);
    return true;
  }

  const dYaw = shortestAngleDelta(current.yawRad, target.yawRad);
  const dPitch = target.pitchRad - current.pitchRad;
  const dDist = target.distanceScale - current.distanceScale;
  const dTx = target.targetOffset[0] - current.targetOffset[0];
  const dTy = target.targetOffset[1] - current.targetOffset[1];
  const dTz = target.targetOffset[2] - current.targetOffset[2];

  const maxDelta = Math.max(
    Math.abs(dYaw),
    Math.abs(dPitch),
    Math.abs(dDist),
    Math.abs(dTx),
    Math.abs(dTy),
    Math.abs(dTz),
  );

  if (maxDelta <= epsilon) {
    const needsCanonicalSnap =
      current.yawRad !== target.yawRad ||
      current.pitchRad !== target.pitchRad ||
      current.distanceScale !== target.distanceScale ||
      current.targetOffset[0] !== target.targetOffset[0] ||
      current.targetOffset[1] !== target.targetOffset[1] ||
      current.targetOffset[2] !== target.targetOffset[2];
    if (needsCanonicalSnap) {
      snapStateToTarget(current, target);
      return true;
    }
    return false;
  }

  if (instant) {
    snapStateToTarget(current, target);
    return true;
  }

  const alpha = dampingAlpha(lambda, dt, maxDt);
  if (alpha <= 0) {
    return false;
  }
  if (alpha >= 1) {
    snapStateToTarget(current, target);
    return true;
  }

  current.yawRad =
    alpha >= 1 - 1e-12 ? target.yawRad : current.yawRad + dYaw * alpha;
  current.pitchRad = clampToward(
    current.pitchRad,
    current.pitchRad + dPitch * alpha,
    target.pitchRad,
  );
  current.distanceScale = clampToward(
    current.distanceScale,
    current.distanceScale + dDist * alpha,
    target.distanceScale,
  );
  current.targetOffset[0] = clampToward(
    current.targetOffset[0],
    current.targetOffset[0] + dTx * alpha,
    target.targetOffset[0],
  );
  current.targetOffset[1] = clampToward(
    current.targetOffset[1],
    current.targetOffset[1] + dTy * alpha,
    target.targetOffset[1],
  );
  current.targetOffset[2] = clampToward(
    current.targetOffset[2],
    current.targetOffset[2] + dTz * alpha,
    target.targetOffset[2],
  );

  const remaining = Math.max(
    Math.abs(shortestAngleDelta(current.yawRad, target.yawRad)),
    Math.abs(target.pitchRad - current.pitchRad),
    Math.abs(target.distanceScale - current.distanceScale),
    Math.abs(target.targetOffset[0] - current.targetOffset[0]),
    Math.abs(target.targetOffset[1] - current.targetOffset[1]),
    Math.abs(target.targetOffset[2] - current.targetOffset[2]),
  );

  if (remaining <= epsilon) {
    snapStateToTarget(current, target);
  }

  return true;
}
