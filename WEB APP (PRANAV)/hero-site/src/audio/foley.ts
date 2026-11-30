export type FoleyChimeKind =
  | "confirm"
  | "alert"
  | "hold"
  | "estop"
  | "steam"
  | "servo"
  | "servo_retract"
  | "cloth"
  | "detent"
  | "notch";

export type FoleyDetentKind = "stage" | "notch" | "focus";

export type FoleyActionBeat = "idle" | "detect" | "arm-swing" | "smothered";

export interface FoleyEngine {
  setEnabled: (enabled: boolean) => void;
  isEnabled: () => boolean;
  updateContinuous: (
    wheelSpeed: number,
    fireIntensity: number,
    active: boolean,
    scrubVelocity?: number,
  ) => void;
  playChime: (kind: FoleyChimeKind) => void;
  playDetent?: (kind?: FoleyDetentKind, normalizedPosition?: number) => void;
  notifyActionBeat?: (beat: FoleyActionBeat) => void;
  updateScrollProgress?: (
    scrollProgress: number,
    armSwingProgress?: number,
    smotherProgress?: number,
  ) => void;
  dispose: () => void;
}

type AudioContextWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

interface UserActivationLike {
  readonly isActive: boolean;
  readonly hasBeenActive: boolean;
}

type NavigatorWithActivation = Navigator & {
  readonly userActivation?: UserActivationLike;
};

type WindowWithLegacyEvent = Window & {
  readonly event?: Event;
};

interface ManagedVoice {
  stop: (immediate?: boolean) => void;
}

const MASTER_GAIN_LEVEL = 0.85;
const EPSILON_GAIN = 0.0001;
const SILENCE_FLOOR_GAIN = 0.00001;
const MIN_GAIN_RAMP_SEC = 0.015;
const ZERO_CLAMP_OFFSET_SEC = 0.004;
const MUTE_SUSPEND_DELAY_MS = 75;
const HIDE_SUSPEND_DELAY_MS = 70;
const IDLE_SUSPEND_DELAY_MS = 1600;
const IDLE_SUSPEND_FADE_WAIT_MS = 85;
const MUTE_FADE_SEC = 0.032;
const HIDE_FADE_SEC = 0.028;
const IDLE_FADE_SEC = 0.042;
const DISPOSE_FADE_SEC = 0.018;
const WAKE_FADE_SEC = 0.042;
const ZERO_TAIL_SEC = 0.015;
const SERVO_DURATION_SEC = 0.76;
const SERVO_RETRACT_DURATION_SEC = 0.5;
const SERVO_TO_CLOTH_RELEASE_MS = 780;
const CLOTH_WHOOSH_DEDUPE_MS = 900;
const SERVO_CHIME_COOLDOWN_MS = 1100;
const SERVO_RETRACT_CHIME_COOLDOWN_MS = 750;
const STEAM_CHIME_COOLDOWN_MS = 1150;
const ARM_SWING_BEAT_COOLDOWN_MS = 1400;
const SMOTHERED_BEAT_COOLDOWN_MS = 1500;
const SCROLL_ARM_SWING_ENTER = 0.7;
const SCROLL_ARM_SWING_REARM = 0.65;
const SCROLL_SMOTHERED_ENTER = 0.78;
const SCROLL_SMOTHERED_REARM = 0.73;
const SCROLL_BEAT_MAX_JUMP = 0.25;
const ARM_SWING_PROGRESS_ENTER = 0.12;
const ARM_SWING_PROGRESS_REARM = 0.04;
const SMOTHER_PROGRESS_ENTER = 0.72;
const SMOTHER_PROGRESS_REARM = 0.45;
const STAGE_DETENT_COOLDOWN_MS = 48;
const NOTCH_DETENT_COOLDOWN_MS = 32;
const FOCUS_DETENT_COOLDOWN_MS = 28;
const CHAPTER_MILESTONE_COOLDOWN_MS = 220;
const BUILD_STAGE_MILESTONE_COOLDOWN_MS = 180;
const SCRUB_NOTCH_STEP = 0.11;
const MAX_ACTIVE_VOICES = 12;
const SILENCE_SNAP_DELAY_SEC = 0.55;
const ACTIVE_FIRE_TEMP_C = 482;
const COOLED_RESIDUAL_TEMP_C = 68;
const COOLING_THERMAL_TAU_SEC = 1.65;
const TEMP_POLL_INTERVAL_MS = 100;

const UNLOCK_EVENTS: readonly (keyof WindowEventMap)[] = [
  "pointerdown",
  "keydown",
  "click",
  "touchend",
];

const NON_ACTIVATING_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "Escape",
  "Tab",
  "Dead",
]);

const UI_DETENT_SELECTOR = [
  "[data-build-stage]",
  ".build-step-pill",
  "[role='tab']",
  ".supervisor-view-tab",
  ".hw-tool-pill",
  ".action-mode-pill",
  ".vision-mode-btn",
  ".vision-palette-pill",
  ".vision-scenario-pill",
  ".vision-pov-btn",
  ".deploy-slowmo-btn",
  ".deploy-replay-btn",
  ".chapter-dot",
  ".nav-pill",
  ".mobile-nav-link",
  ".role-btn",
  ".phone-role-btn",
  ".supervisor-sens-btn",
  ".phone-disclosure-btn",
  ".cmd-tool-btn",
  ".part-chip",
  "[data-camera-preset]",
  "[data-signal-bus]",
  ".bom-part-btn",
  ".bom-mass-group-btn",
  ".bom-mass-stacked-seg",
  "#btn-nav-more",
  "#btn-view-menu",
  "#btn-toggle-command",
  "#btn-alert-slow-mo",
  "#btn-film-speed",
  "#btn-open-specs",
  "#btn-open-specs-why",
  "#btn-open-shortcuts",
  "#btn-reset-view",
].join(", ");

const UI_DETENT_EXCLUDED_SELECTOR = [
  "#btn-toggle-audio",
  "#btn-estop",
  "#cmd-estop-btn",
  "#btn-confirm-deploy",
  "#btn-hold-dismiss",
  "#btn-reset-blanket-quick",
  "#btn-reignite-quick",
  "[data-mobile-reset]",
  "[data-mobile-reignite]",
  "[data-cmd='deploy_blanket']",
  "[data-cmd='manual_stop']",
  "[data-vision-scenario='fire']",
  "[data-vision-scenario='steam_plume']",
].join(", ");

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as AudioContextWindow;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Checks browser user-activation state before constructing or resuming an
 * AudioContext so programmatic calls never emit Chrome/Safari/Firefox autoplay
 * warnings. On browsers without UserActivation API (older Safari/WebKit), falls
 * back to observed trusted gestures rather than assuming activation on load.
 */
function hasPriorUserActivation(observedTrustedGesture = false): boolean {
  if (typeof navigator === "undefined") {
    return true;
  }
  const ua = (navigator as NavigatorWithActivation).userActivation;
  if (ua) {
    return ua.isActive || ua.hasBeenActive;
  }
  if (observedTrustedGesture) {
    return true;
  }
  if (typeof window !== "undefined") {
    const legacyEvent = (window as WindowWithLegacyEvent).event;
    if (legacyEvent && legacyEvent.isTrusted === true) {
      return true;
    }
  }
  return false;
}

function isTransientUserActivation(observedTrustedGesture = false): boolean {
  if (typeof navigator === "undefined") {
    return true;
  }
  const ua = (navigator as NavigatorWithActivation).userActivation;
  if (ua) {
    return ua.isActive;
  }
  if (typeof window !== "undefined") {
    const legacyEvent = (window as WindowWithLegacyEvent).event;
    if (legacyEvent && legacyEvent.isTrusted === true) {
      return true;
    }
  }
  return observedTrustedGesture;
}

function isNonActivatingKeyEvent(event?: Event): boolean {
  if (!event || event.type !== "keydown") {
    return false;
  }
  const key = (event as KeyboardEvent).key;
  return typeof key === "string" && NON_ACTIVATING_KEYS.has(key);
}

function isDocumentHidden(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return document.visibilityState === "hidden" || document.hidden === true;
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function parseActionBeatAttr(
  raw: string | null | undefined,
): FoleyActionBeat | null {
  if (!raw) {
    return null;
  }
  const token = raw.trim().toLowerCase();
  if (
    token === "arm-swing" ||
    token === "arm_swing" ||
    token === "swing" ||
    token === "180-swing" ||
    token === "deploy" ||
    token === "deploying"
  ) {
    return "arm-swing";
  }
  if (
    token === "smothered" ||
    token === "smother" ||
    token === "extinguished" ||
    token === "covered" ||
    token === "deployed"
  ) {
    return "smothered";
  }
  if (
    token === "detect" ||
    token === "fire" ||
    token === "fire_detected" ||
    token === "approach"
  ) {
    return "detect";
  }
  if (
    token === "idle" ||
    token === "standby" ||
    token === "clear" ||
    token === "reset"
  ) {
    return "idle";
  }
  return null;
}

function readExplodeNormalizedPosition(): number | null {
  if (
    typeof document === "undefined" ||
    typeof document.getElementById !== "function"
  ) {
    return null;
  }
  const el = document.getElementById("hw-explode-scrubber") as
    | HTMLInputElement
    | null;
  if (!el || typeof el.value !== "string") {
    return null;
  }
  const min = Number.parseFloat(el.min || "0");
  const max = Number.parseFloat(el.max || "100");
  const val = Number.parseFloat(el.value || "0");
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    !Number.isFinite(val) ||
    max <= min
  ) {
    return null;
  }
  return Math.min(1, Math.max(0, (val - min) / (max - min)));
}

function isSlowMoActive(): boolean {
  if (
    typeof document === "undefined" ||
    typeof document.getElementById !== "function"
  ) {
    return false;
  }
  const slowBtn = document.getElementById("btn-slow-mo");
  if (slowBtn?.getAttribute("aria-pressed") === "true") {
    return true;
  }
  const alertSlowBtn = document.getElementById("btn-alert-slow-mo");
  return alertSlowBtn?.getAttribute("aria-pressed") === "true";
}

function safeDisconnect(node: AudioNode | null | undefined): void {
  if (!node) {
    return;
  }
  try {
    node.disconnect();
  } catch {
    // Ignore already-disconnected nodes during teardown
  }
}

function unrefTimer(timer: ReturnType<typeof setTimeout>): void {
  const maybeNodeTimer = timer as { unref?: () => void };
  if (typeof maybeNodeTimer.unref === "function") {
    maybeNodeTimer.unref();
  }
}

function safeStopSource(
  node: OscillatorNode | AudioBufferSourceNode | null | undefined,
): void {
  if (!node) {
    return;
  }
  try {
    node.onended = null;
  } catch {
    // Ignore read-only/mock nodes
  }
  try {
    node.stop();
  } catch {
    // Ignore if already stopped or never started
  }
  safeDisconnect(node);
}

/**
 * Cancels pending AudioParam automation while holding the current instantaneous
 * sample value (`cancelAndHoldAtTime` when supported, falling back to
 * `cancelScheduledValues` + explicit value anchor) so rapid mute/unmute, E-Stop,
 * and tab-visibility transitions never introduce step-discontinuity clicks.
 * Returns `true` when the engine natively held the live audio-thread value.
 */
function cancelParamAutomation(
  param: AudioParam | null | undefined,
  now: number,
): boolean {
  if (!param) {
    return false;
  }
  const withHold = param as AudioParam & {
    cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
  };
  if (typeof withHold.cancelAndHoldAtTime === "function") {
    try {
      withHold.cancelAndHoldAtTime(now);
      return true;
    } catch {
      // Fall through to cancelScheduledValues + value anchor
    }
  }
  if (typeof param.cancelScheduledValues === "function") {
    try {
      param.cancelScheduledValues(now);
      const heldValue = Number.isFinite(param.value) ? param.value : 0;
      param.setValueAtTime(heldValue, now);
    } catch {
      // Ignore in minimal/mock AudioParam implementations
    }
  }
  return false;
}

/**
 * Smoothly ramps an AudioParam to `targetValue` over at least `MIN_GAIN_RAMP_SEC`
 * (15 ms) with zero DC step-discontinuity clicks. When `cancelAndHoldAtTime`
 * holds the exact live audio-thread sample, decays via `setTargetAtTime` with
 * `tau = dur / 10.5` (~-91 dBFS at `now + dur`, <-100 dBFS before the zero clamp)
 * so rapid mute/unmute, E-Stop, and tab-visibility changes never click.
 * Otherwise uses anchored zero-safe linear/exponential ramps.
 */
function rampGainExponential(
  param: AudioParam | null | undefined,
  targetValue: number,
  now: number,
  durationSec: number,
  anchorValue?: number,
): void {
  if (!param) {
    return;
  }
  const heldByEngine = cancelParamAutomation(param, now);
  const dur = Math.max(MIN_GAIN_RAMP_SEC, durationSec);
  const heldValue =
    anchorValue !== undefined
      ? anchorValue
      : Number.isFinite(param.value)
        ? param.value
        : 0;

  if (targetValue <= EPSILON_GAIN) {
    if (heldByEngine && anchorValue === undefined) {
      // e^(-10.5) ~= 2.75e-5 (-91.2 dBFS at now + dur; <-100 dBFS at zero clamp)
      param.setTargetAtTime(0, now, dur / 10.5);
      param.setValueAtTime(0, now + dur + ZERO_CLAMP_OFFSET_SEC);
      return;
    }
    if (heldValue <= SILENCE_FLOOR_GAIN) {
      param.setValueAtTime(0, now);
      return;
    }
    param.setValueAtTime(heldValue, now);
    const fadeEnd = now + dur;
    param.exponentialRampToValueAtTime(SILENCE_FLOOR_GAIN, fadeEnd);
    param.linearRampToValueAtTime(0, fadeEnd + ZERO_CLAMP_OFFSET_SEC);
    return;
  }

  if (heldByEngine && anchorValue === undefined) {
    param.setTargetAtTime(targetValue, now, dur / 4.6);
    return;
  }

  if (heldValue <= SILENCE_FLOOR_GAIN) {
    // True zero-DC ramp-up: linear bridge out of exact 0.0 -> exponential settle
    param.setValueAtTime(0, now);
    const bridgeVal = Math.max(EPSILON_GAIN, targetValue * 0.04);
    param.linearRampToValueAtTime(bridgeVal, now + Math.min(0.004, dur * 0.25));
    param.exponentialRampToValueAtTime(targetValue, now + dur);
    return;
  }

  const safeStart = Math.max(EPSILON_GAIN, heldValue);
  param.setValueAtTime(safeStart, now);
  param.exponentialRampToValueAtTime(targetValue, now + dur);
}

/**
 * Finishes an exponential decay tail at `endTime` by gliding exponentially from
 * `-80 dBFS` (`EPSILON_GAIN`) to `-100 dBFS` (`SILENCE_FLOOR_GAIN`) over
 * `ZERO_TAIL_SEC` (15 ms), then linearly ramping to exact `0.0` before returning
 * a safe `stop()` timestamp — guaranteeing zero DC clicks on voice stop.
 */
function finishZeroTail(param: AudioParam, endTime: number): number {
  const zeroAt = endTime + ZERO_TAIL_SEC;
  param.exponentialRampToValueAtTime(SILENCE_FLOOR_GAIN, zeroAt);
  param.linearRampToValueAtTime(0, zeroAt + ZERO_CLAMP_OFFSET_SEC);
  return zeroAt + ZERO_CLAMP_OFFSET_SEC + 0.004;
}

/**
 * Builds an odd-symmetric unity-gain soft-clipping transfer curve
 * `f(x) = ceiling * tanh(x / ceiling)` with exact `f(0) = 0` and `f'(0) = 1`.
 * Transparent for quiet foley signals while gently rounding stacked peaks
 * ahead of the protective bus limiter.
 */
function createSoftClipperCurve(
  samples = 1025,
  ceiling = 0.96,
): Float32Array<ArrayBuffer> {
  const count = samples % 2 === 1 ? samples : samples + 1;
  const curve = new Float32Array(
    new ArrayBuffer(count * Float32Array.BYTES_PER_ELEMENT),
  );
  const invCeiling = 1 / ceiling;
  const mid = (count - 1) / 2;
  for (let i = 0; i < count; i++) {
    const x = (i - mid) / mid;
    curve[i] = ceiling * Math.tanh(x * invCeiling);
  }
  curve[mid] = 0;
  return curve;
}

/**
 * Safely sets a biquad filter gain parameter (for peaking/shelf filters) only
 * when the runtime exposes `BiquadFilterNode.gain`.
 */
function setFilterGainSafe(
  filter: BiquadFilterNode | null | undefined,
  valueDb: number,
  now: number,
  timeConstant?: number,
): void {
  if (!filter || !filter.gain) {
    return;
  }
  if (timeConstant !== undefined) {
    filter.gain.setTargetAtTime(valueDb, now, timeConstant);
  } else {
    filter.gain.setValueAtTime(valueDb, now);
  }
}

function isContextSuspendedLike(audio: AudioContext): boolean {
  const state = audio.state as string;
  return state === "suspended" || state === "interrupted";
}

/**
 * Builds a seamlessly loopable mono AudioBuffer using equal-power overlap-add
 * crossfading: `raw` contains `length + fade` contiguous samples, and the extra
 * tail `[length .. length + fade - 1]` is equal-power blended (`cos`/`sin`)
 * into `[0 .. fade - 1]` so sample `length - 1` connects to sample `0` with
 * zero step discontinuity and constant RMS loudness across the seam.
 */
function finalizeOverlapLoopBuffer(
  ctx: AudioContext,
  raw: Float32Array,
  length: number,
  fadeSamples: number,
  targetPeak: number,
): AudioBuffer {
  const fade = Math.min(fadeSamples, Math.floor(length / 4), raw.length - length);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i++) {
    data[i] = raw[i];
  }

  if (fade > 1) {
    const invFade = 1 / fade;
    for (let i = 0; i < fade; i++) {
      const angle = 0.5 * Math.PI * (i * invFade);
      const headWeight = Math.sin(angle);
      const tailWeight = Math.cos(angle);
      data[i] = raw[i] * headWeight + raw[length + i] * tailWeight;
    }
  }

  let peak = 0.001;
  for (let i = 0; i < length; i++) {
    const abs = Math.abs(data[i]);
    if (abs > peak) {
      peak = abs;
    }
  }
  const norm = Math.min(4, targetPeak / peak);
  if (Math.abs(norm - 1) > 0.001) {
    for (let i = 0; i < length; i++) {
      data[i] *= norm;
    }
  }

  return buffer;
}

function createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const fade = Math.min(Math.floor(ctx.sampleRate * 0.045), Math.floor(length / 4));
  const raw = new Float32Array(length + fade);
  for (let i = 0; i < raw.length; i++) {
    raw[i] = Math.random() * 2 - 1;
  }
  return finalizeOverlapLoopBuffer(ctx, raw, length, fade, 0.92);
}

/**
 * Paul Kellet 7-pole pink noise filter (-3 dB/octave) with warm-up pre-roll and
 * equal-power overlap-add seamless looping for warm fiberglass cloth whooshes,
 * thermal flame convection bed, and soft receding steam hiss.
 */
function createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const fade = Math.min(Math.floor(ctx.sampleRate * 0.068), Math.floor(length / 4));
  const preRoll = 512;
  const raw = new Float32Array(length + fade);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  const total = preRoll + raw.length;
  for (let i = 0; i < total; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    if (i >= preRoll) {
      raw[i - preRoll] = sample;
    }
  }

  return finalizeOverlapLoopBuffer(ctx, raw, length, fade, 0.9);
}

/**
 * Multi-scale organic cast-iron skillet grease sizzle & crackle combining a
 * bandpass-shaped Paul Kellet pink-noise frying bed, subtle oil-film micro-pop
 * impulses (pitch-drooping resonant hot-oil droplets + damped micro-crackles),
 * warm low-mid pan-sear snaps, a tight DC-blocking filter, filter pre-roll,
 * and equal-power overlap-add seamless looping.
 */
function createCrackleNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const fade = Math.min(Math.floor(ctx.sampleRate * 0.064), Math.floor(length / 4));
  const preRoll = 512;
  const raw = new Float32Array(length + fade);

  // Pink-noise state for warm, non-fatiguing bandpass skillet oil sizzle bed
  let p0 = 0;
  let p1 = 0;
  let p2 = 0;
  let p3 = 0;
  let p4 = 0;
  let p5 = 0;
  let p6 = 0;
  let pinkBpHpPrev = 0;
  let pinkBpLpPrev = 0;

  let microDecay = 0;
  let microLpPrev = 0;
  let popDecay = 0;
  let popPhase = 0;
  let popInc = 0.25;
  let deepDecay = 0;
  let deepLpPrev = 0;
  let dcPrevIn = 0;
  let dcPrevOut = 0;

  const total = preRoll + raw.length;
  for (let i = 0; i < total; i++) {
    if (Math.random() < 0.0095) {
      microDecay = Math.max(microDecay, 0.14 + Math.random() * 0.22);
    }
    if (Math.random() < 0.0016) {
      popDecay = 0.34 + Math.random() * 0.38;
      popPhase = 0;
      // Subtle warm hot-oil droplet micro-pop centered between 1.1 kHz and 2.55 kHz
      const popHz = 1100 + Math.random() * 1450;
      popInc = (2 * Math.PI * popHz) / ctx.sampleRate;
    }
    if (Math.random() < 0.00035) {
      deepDecay = 0.42 + Math.random() * 0.3;
    }

    const white = Math.random() * 2 - 1;

    // Bandpass pink-noise oil-film sizzle bed (warm, natural, zero harsh white fizz)
    p0 = 0.99886 * p0 + white * 0.0555179;
    p1 = 0.99332 * p1 + white * 0.0750759;
    p2 = 0.96900 * p2 + white * 0.1538520;
    p3 = 0.86650 * p3 + white * 0.3104856;
    p4 = 0.55000 * p4 + white * 0.5329522;
    p5 = -0.7616 * p5 - white * 0.0168980;
    const pink = (p0 + p1 + p2 + p3 + p4 + p5 + p6 + white * 0.5362) * 0.16;
    p6 = white * 0.115926;

    const pinkHp = pink - pinkBpHpPrev * 0.72;
    pinkBpHpPrev = pink;
    pinkBpLpPrev = pinkBpLpPrev * 0.58 + pinkHp * 0.42;
    const fineSizzle = pinkBpLpPrev * 0.145;

    // Softly low-passed micro-crackles avoid harsh digital click transients
    const microRaw = microDecay > 0.001 ? pink * microDecay * 0.48 : 0;
    microLpPrev = microLpPrev * 0.46 + microRaw * 0.54;

    let pop = 0;
    if (popDecay > 0.001) {
      pop = (pink * 0.36 + Math.sin(popPhase) * 0.64) * popDecay * 0.72;
      popPhase += popInc;
      // Organic pitch droop as each oil bubble collapses
      popInc *= 0.99912;
    }

    const deepRaw = deepDecay > 0.001 ? pink * deepDecay * 0.85 : 0;
    deepLpPrev = deepLpPrev * 0.8 + deepRaw * 0.2;

    microDecay *= 0.825;
    popDecay *= 0.898;
    deepDecay *= 0.952;

    const mixed = fineSizzle + microLpPrev + pop + deepLpPrev;
    const dcBlocked = mixed - dcPrevIn + 0.996 * dcPrevOut;
    dcPrevIn = mixed;
    dcPrevOut = dcBlocked;

    if (i >= preRoll) {
      raw[i - preRoll] = dcBlocked;
    }
  }

  return finalizeOverlapLoopBuffer(ctx, raw, length, fade, 0.88);
}

export function createFoleyEngine(): FoleyEngine {
  let enabled = false;
  let disposed = false;
  let pendingUnlock = false;
  let observedTrustedGesture = false;
  let hasUnlockedAudioContext = false;
  let resumeInFlight = false;
  let uiDetentListenersAttached = false;
  let suspendedForHidden = false;
  let suspendedForIdle = false;
  let idleSuspendFading = false;
  let masterConnected = false;
  let continuousGraphActive = false;

  let suspendTimerId: ReturnType<typeof setTimeout> | null = null;
  let idleSuspendTimerId: ReturnType<typeof setTimeout> | null = null;
  let blanketDropTimerId: ReturnType<typeof setTimeout> | null = null;
  let pendingWakeAction: { fn: () => void; expiresAtMs: number } | null = null;

  // Dynamic fire-to-steam organic crossfade, actuator inertia & micro-detent state
  let prevFireIntensity = 0;
  let recentFirePeak = 0;
  let smotherSteamEnergy = 0;
  let smotherCoolingActive = false;
  let thermalCoolNorm = 0;
  let smotherWhooshFired = false;
  let lastClothWhooshAtMs = -Infinity;
  let lastServoChimeAtMs = -Infinity;
  let lastServoRetractChimeAtMs = -Infinity;
  let lastSteamChimeAtMs = -Infinity;
  let lastArmSwingBeatAtMs = -Infinity;
  let lastSmotheredBeatAtMs = -Infinity;
  let lastActionBeat: FoleyActionBeat = "idle";
  let lastObservedScrollProgress: number | null = null;
  let armSwingBeatArmed = true;
  let smotheredBeatArmed = true;
  let actionBeatObserver: MutationObserver | null = null;
  let scrollBeatListenerAttached = false;
  let lastStageDetentAtMs = -Infinity;
  let lastNotchDetentAtMs = -Infinity;
  let lastFocusDetentAtMs = -Infinity;
  let lastBomFocusDetentAtMs = -Infinity;
  let lastChapterMilestoneAtMs = -Infinity;
  let lastActiveChapterIndex = -1;
  let chapterObserver: MutationObserver | null = null;
  let lastBuildStageMilestoneAtMs = -Infinity;
  let lastActiveBuildStageIndex = -1;
  let buildStageObserver: MutationObserver | null = null;
  let scrubNotchAccumulator = 0;
  let scrubNotchIndex = 0;
  let liveArmScrubVelocity = 0;
  let liveExplodeScrubVelocity = 0;
  let lastContinuousMs = 0;
  let smoothedMotorVelocity = 0;
  let silenceSinceMs = 0;
  let continuousSilentSettled = false;
  let cachedPhoneTempEl: Element | null = null;
  let cachedVisionTempEl: Element | null = null;
  let lastTempPollMs = -Infinity;
  let lastPolledPanTempC: number | null = null;
  const lastRangeNotchMap = new WeakMap<Element, number>();
  const lastRangeInputAtMap = new WeakMap<Element, number>();
  const lastRangeNormMap = new WeakMap<Element, number>();

  let ctx: AudioContext | null = null;
  let masterInput: AudioNode | null = null;
  let masterDcBlocker: BiquadFilterNode | null = null;
  let masterSoftClipper: WaveShaperNode | null = null;
  let masterCompressor: DynamicsCompressorNode | null = null;
  let masterToneFilter: BiquadFilterNode | null = null;
  let masterGain: GainNode | null = null;

  let whiteNoiseBuffer: AudioBuffer | null = null;
  let pinkNoiseBuffer: AudioBuffer | null = null;
  let crackleNoiseBuffer: AudioBuffer | null = null;

  // Continuous TT gearmotor / disassembly servo whir nodes
  let motorOscPrimary: OscillatorNode | null = null;
  let motorOscHarmonic: OscillatorNode | null = null;
  let motorPrimaryMix: GainNode | null = null;
  let motorHarmonicMix: GainNode | null = null;
  let motorHighpass: BiquadFilterNode | null = null;
  let motorFormant: BiquadFilterNode | null = null;
  let motorFilter: BiquadFilterNode | null = null;
  let motorGain: GainNode | null = null;

  // Continuous warm low-pass skillet crackle & thermal flame bed
  let fireCrackleSource: AudioBufferSourceNode | null = null;
  let fireCrackleHighpass: BiquadFilterNode | null = null;
  let fireCrackleLowpass: BiquadFilterNode | null = null;
  let fireCrackleGain: GainNode | null = null;

  let fireBedSource: AudioBufferSourceNode | null = null;
  let fireBedHighpass: BiquadFilterNode | null = null;
  let fireBedFilter: BiquadFilterNode | null = null;
  let fireBedGain: GainNode | null = null;

  // Continuous organic extinguishing steam hiss bed (crossfades in on smother)
  let steamBedSource: AudioBufferSourceNode | null = null;
  let steamBedFilter: BiquadFilterNode | null = null;
  let steamBedWarmLp: BiquadFilterNode | null = null;
  let steamBedGain: GainNode | null = null;

  // Tracked one-shot voices (live + releasing) & active servo voice (cancellable on E-Stop)
  const activeVoices = new Set<ManagedVoice>();
  const releasingVoices = new Set<ManagedVoice>();
  let activeServoVoice: ManagedVoice | null = null;

  const clearSuspendTimer = (): void => {
    idleSuspendFading = false;
    if (suspendTimerId !== null) {
      clearTimeout(suspendTimerId);
      suspendTimerId = null;
    }
  };

  const clearPendingWakeAction = (): void => {
    pendingWakeAction = null;
  };

  const abortIdleSuspendFadeIfNeeded = (): void => {
    if (
      !idleSuspendFading ||
      !enabled ||
      disposed ||
      isDocumentHidden() ||
      !ctx ||
      !masterGain ||
      ctx.state !== "running"
    ) {
      return;
    }
    clearSuspendTimer();
    clearIdleSuspendTimer();
    rampGainExponential(
      masterGain.gain,
      MASTER_GAIN_LEVEL,
      ctx.currentTime,
      WAKE_FADE_SEC,
    );
  };

  const clearIdleSuspendTimer = (): void => {
    if (idleSuspendTimerId !== null) {
      clearTimeout(idleSuspendTimerId);
      idleSuspendTimerId = null;
    }
  };

  const clearBlanketDropTimer = (): void => {
    if (blanketDropTimerId !== null) {
      clearTimeout(blanketDropTimerId);
      blanketDropTimerId = null;
    }
  };

  const canIdleSuspendNow = (): boolean =>
    enabled &&
    !disposed &&
    !suspendedForHidden &&
    !suspendedForIdle &&
    !isDocumentHidden() &&
    ctx !== null &&
    ctx.state === "running" &&
    activeVoices.size === 0 &&
    releasingVoices.size === 0 &&
    blanketDropTimerId === null &&
    smoothedMotorVelocity <= 0.005 &&
    liveArmScrubVelocity <= 0.005 &&
    liveExplodeScrubVelocity <= 0.005 &&
    prevFireIntensity <= 0.06 &&
    smotherSteamEnergy <= 0.0025;

  const scheduleIdleSuspendCheck = (): void => {
    if (idleSuspendTimerId !== null || !canIdleSuspendNow()) {
      return;
    }
    idleSuspendTimerId = setTimeout(() => {
      idleSuspendTimerId = null;
      if (!canIdleSuspendNow()) {
        return;
      }
      scheduleSmoothSuspend(IDLE_SUSPEND_FADE_WAIT_MS, "idle");
    }, IDLE_SUSPEND_DELAY_MS);
    unrefTimer(idleSuspendTimerId);
  };

  const resetSmotherState = (): void => {
    prevFireIntensity = 0;
    recentFirePeak = 0;
    smotherSteamEnergy = 0;
    smotherCoolingActive = false;
    thermalCoolNorm = 0;
    smotherWhooshFired = false;
    lastServoChimeAtMs = -Infinity;
    lastServoRetractChimeAtMs = -Infinity;
    lastSteamChimeAtMs = -Infinity;
    lastArmSwingBeatAtMs = -Infinity;
    lastSmotheredBeatAtMs = -Infinity;
    lastActionBeat = "idle";
    lastObservedScrollProgress = null;
    armSwingBeatArmed = true;
    smotheredBeatArmed = true;
    scrubNotchAccumulator = 0;
    scrubNotchIndex = 0;
    liveArmScrubVelocity = 0;
    liveExplodeScrubVelocity = 0;
    lastContinuousMs = 0;
    smoothedMotorVelocity = 0;
    silenceSinceMs = 0;
    continuousSilentSettled = false;
    lastTempPollMs = -Infinity;
    lastPolledPanTempC = null;
  };

  const readLivePanTempC = (stampMs: number): number | null => {
    if (
      typeof document === "undefined" ||
      typeof document.getElementById !== "function"
    ) {
      return null;
    }
    if (stampMs - lastTempPollMs < TEMP_POLL_INTERVAL_MS) {
      return lastPolledPanTempC;
    }
    lastTempPollMs = stampMs;
    if (!cachedPhoneTempEl || !cachedPhoneTempEl.isConnected) {
      cachedPhoneTempEl = document.getElementById("phone-ops-temp");
    }
    if (!cachedVisionTempEl || !cachedVisionTempEl.isConnected) {
      cachedVisionTempEl = document.getElementById("vision-peak-temp");
    }
    const rawText =
      cachedPhoneTempEl?.textContent ?? cachedVisionTempEl?.textContent ?? null;
    if (!rawText) {
      lastPolledPanTempC = null;
      return null;
    }
    const parsed = Number.parseFloat(rawText);
    lastPolledPanTempC = Number.isFinite(parsed) ? parsed : null;
    return lastPolledPanTempC;
  };

  const detachUnlockListeners = (): void => {
    if (!pendingUnlock) {
      return;
    }
    pendingUnlock = false;
    if (typeof window !== "undefined") {
      for (const evt of UNLOCK_EVENTS) {
        window.removeEventListener(evt, handleFirstGestureUnlock, true);
      }
    }
  };

  const connectMasterToDestination = (): void => {
    if (!ctx || !masterGain || masterConnected || ctx.state === "closed") {
      return;
    }
    try {
      masterGain.connect(ctx.destination);
      masterConnected = true;
    } catch {
      // Ignore connection errors if context closed concurrently
    }
  };

  const disconnectMasterFromDestination = (): void => {
    if (!masterGain || !masterConnected) {
      return;
    }
    safeDisconnect(masterGain);
    masterConnected = false;
  };

  const teardownContinuousGraph = (): void => {
    if (!continuousGraphActive) {
      return;
    }
    continuousGraphActive = false;

    safeStopSource(motorOscPrimary);
    safeStopSource(motorOscHarmonic);
    safeStopSource(fireCrackleSource);
    safeStopSource(fireBedSource);
    safeStopSource(steamBedSource);

    safeDisconnect(motorPrimaryMix);
    safeDisconnect(motorHarmonicMix);
    safeDisconnect(motorHighpass);
    safeDisconnect(motorFormant);
    safeDisconnect(motorFilter);
    safeDisconnect(motorGain);

    safeDisconnect(fireCrackleHighpass);
    safeDisconnect(fireCrackleLowpass);
    safeDisconnect(fireCrackleGain);

    safeDisconnect(fireBedHighpass);
    safeDisconnect(fireBedFilter);
    safeDisconnect(fireBedGain);

    safeDisconnect(steamBedFilter);
    safeDisconnect(steamBedWarmLp);
    safeDisconnect(steamBedGain);

    motorOscPrimary = null;
    motorOscHarmonic = null;
    motorPrimaryMix = null;
    motorHarmonicMix = null;
    motorHighpass = null;
    motorFormant = null;
    motorFilter = null;
    motorGain = null;

    fireCrackleSource = null;
    fireCrackleHighpass = null;
    fireCrackleLowpass = null;
    fireCrackleGain = null;

    fireBedSource = null;
    fireBedHighpass = null;
    fireBedFilter = null;
    fireBedGain = null;

    steamBedSource = null;
    steamBedFilter = null;
    steamBedWarmLp = null;
    steamBedGain = null;
  };

  const ensureContinuousGraph = (): void => {
    if (
      disposed ||
      !ctx ||
      !masterInput ||
      ctx.state === "closed" ||
      continuousGraphActive
    ) {
      return;
    }

    const audio = ctx;
    const output = masterInput;
    const now = audio.currentTime;

    // 1. Subtle precision TT 4WD gearmotor / disassembly servo whir
    //    Dual oscillators into sub-clean HP -> chassis formant -> warm LP
    motorHighpass = audio.createBiquadFilter();
    motorHighpass.type = "highpass";
    motorHighpass.frequency.setValueAtTime(55, now);
    motorHighpass.Q.setValueAtTime(0.7, now);

    motorFormant = audio.createBiquadFilter();
    motorFormant.type = "peaking";
    motorFormant.frequency.setValueAtTime(420, now);
    motorFormant.Q.setValueAtTime(2.2, now);
    setFilterGainSafe(motorFormant, 3.8, now);

    motorFilter = audio.createBiquadFilter();
    motorFilter.type = "lowpass";
    motorFilter.frequency.setValueAtTime(215, now);
    motorFilter.Q.setValueAtTime(1.45, now);

    motorGain = audio.createGain();
    motorGain.gain.setValueAtTime(0, now);

    motorOscPrimary = audio.createOscillator();
    motorOscPrimary.type = "sawtooth";
    motorOscPrimary.frequency.setValueAtTime(68, now);

    motorOscHarmonic = audio.createOscillator();
    motorOscHarmonic.type = "triangle";
    motorOscHarmonic.frequency.setValueAtTime(136.8, now);

    motorPrimaryMix = audio.createGain();
    motorPrimaryMix.gain.setValueAtTime(0.62, now);
    motorHarmonicMix = audio.createGain();
    motorHarmonicMix.gain.setValueAtTime(0.38, now);

    motorOscPrimary.connect(motorPrimaryMix);
    motorOscHarmonic.connect(motorHarmonicMix);
    motorPrimaryMix.connect(motorHighpass);
    motorHarmonicMix.connect(motorHighpass);
    motorHighpass.connect(motorFormant);
    motorFormant.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(output);

    motorOscPrimary.start(now);
    motorOscHarmonic.start(now);

    // 2. Warm low-pass skillet crackle (band-shaped to avoid harshness or rumble)
    if (crackleNoiseBuffer) {
      fireCrackleHighpass = audio.createBiquadFilter();
      fireCrackleHighpass.type = "highpass";
      fireCrackleHighpass.frequency.setValueAtTime(360, now);

      fireCrackleLowpass = audio.createBiquadFilter();
      fireCrackleLowpass.type = "lowpass";
      fireCrackleLowpass.frequency.setValueAtTime(1900, now);
      fireCrackleLowpass.Q.setValueAtTime(0.82, now);

      fireCrackleGain = audio.createGain();
      fireCrackleGain.gain.setValueAtTime(0, now);

      fireCrackleSource = audio.createBufferSource();
      fireCrackleSource.buffer = crackleNoiseBuffer;
      fireCrackleSource.loop = true;
      fireCrackleSource.connect(fireCrackleHighpass);
      fireCrackleHighpass.connect(fireCrackleLowpass);
      fireCrackleLowpass.connect(fireCrackleGain);
      fireCrackleGain.connect(output);
      fireCrackleSource.start(now);
    }

    // 3. Warm low-frequency thermal convection bed (pink noise band-shaped)
    if (pinkNoiseBuffer) {
      fireBedHighpass = audio.createBiquadFilter();
      fireBedHighpass.type = "highpass";
      fireBedHighpass.frequency.setValueAtTime(65, now);

      fireBedFilter = audio.createBiquadFilter();
      fireBedFilter.type = "lowpass";
      fireBedFilter.frequency.setValueAtTime(390, now);
      fireBedFilter.Q.setValueAtTime(0.68, now);

      fireBedGain = audio.createGain();
      fireBedGain.gain.setValueAtTime(0, now);

      fireBedSource = audio.createBufferSource();
      fireBedSource.buffer = pinkNoiseBuffer;
      fireBedSource.loop = true;
      fireBedSource.connect(fireBedHighpass);
      fireBedHighpass.connect(fireBedFilter);
      fireBedFilter.connect(fireBedGain);
      fireBedGain.connect(output);
      fireBedSource.start(now);

      // 4. Organic cooling steam hiss bed (crossfades in smoothly as pan smothers)
      steamBedFilter = audio.createBiquadFilter();
      steamBedFilter.type = "bandpass";
      steamBedFilter.frequency.setValueAtTime(1850, now);
      steamBedFilter.Q.setValueAtTime(1.0, now);

      steamBedWarmLp = audio.createBiquadFilter();
      steamBedWarmLp.type = "lowpass";
      steamBedWarmLp.frequency.setValueAtTime(3900, now);
      steamBedWarmLp.Q.setValueAtTime(0.6, now);

      steamBedGain = audio.createGain();
      steamBedGain.gain.setValueAtTime(0, now);

      steamBedSource = audio.createBufferSource();
      steamBedSource.buffer = pinkNoiseBuffer;
      steamBedSource.loop = true;
      steamBedSource.connect(steamBedFilter);
      steamBedFilter.connect(steamBedWarmLp);
      steamBedWarmLp.connect(steamBedGain);
      steamBedGain.connect(output);
      steamBedSource.start(now, 0.7);
    }

    continuousGraphActive = true;
    continuousSilentSettled = false;
  };

  const ensureContext = (): AudioContext | null => {
    if (disposed) {
      return null;
    }
    if (ctx && ctx.state === "closed") {
      teardownContinuousGraph();
      disconnectMasterFromDestination();
      safeDisconnect(masterDcBlocker);
      safeDisconnect(masterToneFilter);
      safeDisconnect(masterSoftClipper);
      safeDisconnect(masterCompressor);
      safeDisconnect(masterGain);
      ctx = null;
      masterInput = null;
      masterDcBlocker = null;
      masterToneFilter = null;
      masterSoftClipper = null;
      masterCompressor = null;
      masterGain = null;
      whiteNoiseBuffer = null;
      pinkNoiseBuffer = null;
      crackleNoiseBuffer = null;
      hasUnlockedAudioContext = false;
      resumeInFlight = false;
      clearPendingWakeAction();
    }
    if (ctx) {
      return ctx;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return null;
    }

    try {
      ctx = new Ctor();
    } catch {
      return null;
    }

    const now = ctx.currentTime;

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0, now);

    // Subtle mastering chain: subsonic DC blocker (28 Hz) -> gentle warm high-frequency
    // smoothing -> transparent unity-gain tanh soft-clipper -> protective bus limiter -> masterGain
    masterDcBlocker = ctx.createBiquadFilter();
    masterDcBlocker.type = "highpass";
    masterDcBlocker.frequency.setValueAtTime(28, now);
    masterDcBlocker.Q.setValueAtTime(0.707, now);

    masterToneFilter = ctx.createBiquadFilter();
    masterToneFilter.type = "lowpass";
    masterToneFilter.frequency.setValueAtTime(11200, now);
    masterToneFilter.Q.setValueAtTime(0.55, now);

    masterDcBlocker.connect(masterToneFilter);
    let chainTail: AudioNode = masterToneFilter;

    if (typeof ctx.createWaveShaper === "function") {
      masterSoftClipper = ctx.createWaveShaper();
      masterSoftClipper.curve = createSoftClipperCurve(1025, 0.96);
      masterSoftClipper.oversample = "2x";
      chainTail.connect(masterSoftClipper);
      chainTail = masterSoftClipper;
    }

    if (typeof ctx.createDynamicsCompressor === "function") {
      masterCompressor = ctx.createDynamicsCompressor();
      masterCompressor.threshold.setValueAtTime(-12, now);
      masterCompressor.knee.setValueAtTime(14, now);
      masterCompressor.ratio.setValueAtTime(6.0, now);
      masterCompressor.attack.setValueAtTime(0.004, now);
      masterCompressor.release.setValueAtTime(0.13, now);

      chainTail.connect(masterCompressor);
      chainTail = masterCompressor;
    }

    chainTail.connect(masterGain);

    masterInput = masterDcBlocker;

    whiteNoiseBuffer = createWhiteNoiseBuffer(ctx, 2.5);
    pinkNoiseBuffer = createPinkNoiseBuffer(ctx, 3.0);
    crackleNoiseBuffer = createCrackleNoiseBuffer(ctx, 3.2);

    return ctx;
  };

  interface VoiceScope {
    busGain: GainNode;
    sources: Array<OscillatorNode | AudioBufferSourceNode>;
    nodes: AudioNode[];
    voice: ManagedVoice;
    cleanup: () => void;
    finalize: (maxDurationSec: number) => void;
  }

  /**
   * Allocates a self-cleaning one-shot voice bus with bounded polyphony,
   * guaranteed click-free fade-out on early stop, multi-source `onended`
   * completion tracking, and an `.unref()` safety cleanup timer so finished
   * voices never leak Web Audio nodes even if a browser omits `onended`.
   */
  const createManagedVoice = (
    audio: AudioContext,
    output: AudioNode,
    now: number,
    stopFadeSec: number,
    onCleanup?: () => void,
  ): VoiceScope => {
    clearIdleSuspendTimer();
    abortIdleSuspendFadeIfNeeded();

    // Enforce bounded polyphony strictly so rapid bursts never accumulate AudioNodes:
    // evict oldest non-servo active voices (moving them immediately into releasingVoices)
    // and cap total releasing voices too so node count stays bounded under extreme stress.
    while (activeVoices.size >= MAX_ACTIVE_VOICES) {
      let victim: ManagedVoice | null = null;
      for (const existing of activeVoices) {
        if (existing !== activeServoVoice) {
          victim = existing;
          break;
        }
      }
      if (!victim) {
        const first = activeVoices.values().next().value;
        if (!first) {
          break;
        }
        victim = first;
      }
      victim.stop(false);
    }
    while (releasingVoices.size >= MAX_ACTIVE_VOICES) {
      const oldestReleasing = releasingVoices.values().next().value;
      if (!oldestReleasing) {
        break;
      }
      oldestReleasing.stop(true);
    }

    const busGain = audio.createGain();
    busGain.gain.setValueAtTime(1, now);
    busGain.connect(output);

    const sources: Array<OscillatorNode | AudioBufferSourceNode> = [];
    const nodes: AudioNode[] = [busGain];
    let stopTimerId: ReturnType<typeof setTimeout> | null = null;
    let autoCleanTimerId: ReturnType<typeof setTimeout> | null = null;
    let cleaned = false;

    const cleanup = (): void => {
      if (cleaned) {
        return;
      }
      cleaned = true;
      if (stopTimerId !== null) {
        clearTimeout(stopTimerId);
        stopTimerId = null;
      }
      if (autoCleanTimerId !== null) {
        clearTimeout(autoCleanTimerId);
        autoCleanTimerId = null;
      }
      activeVoices.delete(voice);
      releasingVoices.delete(voice);
      onCleanup?.();
      for (const s of sources) {
        safeStopSource(s);
      }
      for (const n of nodes) {
        safeDisconnect(n);
      }
      sources.length = 0;
      nodes.length = 0;
      scheduleIdleSuspendCheck();
    };

    const safeStopFadeSec = Math.max(MIN_GAIN_RAMP_SEC, stopFadeSec);

    const voice: ManagedVoice = {
      stop: (immediate?: boolean) => {
        if (cleaned) {
          return;
        }
        if (immediate || audio.state !== "running") {
          cleanup();
          return;
        }
        activeVoices.delete(voice);
        releasingVoices.add(voice);
        if (stopTimerId === null) {
          rampGainExponential(busGain.gain, 0, audio.currentTime, safeStopFadeSec);
          stopTimerId = setTimeout(cleanup, Math.ceil(safeStopFadeSec * 1000) + 22);
          unrefTimer(stopTimerId);
        }
      },
    };
    activeVoices.add(voice);

    const finalize = (maxDurationSec: number): void => {
      if (cleaned) {
        return;
      }
      let remaining = sources.length;
      if (remaining === 0) {
        cleanup();
        return;
      }
      const handleSourceEnded = (): void => {
        remaining -= 1;
        if (remaining <= 0) {
          cleanup();
        }
      };
      for (const s of sources) {
        try {
          s.onended = handleSourceEnded;
        } catch {
          // Ignore read-only/mock nodes
        }
      }
      if (autoCleanTimerId === null) {
        autoCleanTimerId = setTimeout(
          cleanup,
          Math.ceil((maxDurationSec + 0.12) * 1000),
        );
        unrefTimer(autoCleanTimerId);
      }
    };

    return { busGain, sources, nodes, voice, cleanup, finalize };
  };

  const stopAllOneShotVoices = (immediate: boolean): void => {
    const all = [
      ...Array.from(activeVoices),
      ...Array.from(releasingVoices),
    ];
    for (const voice of all) {
      voice.stop(immediate);
    }
    if (immediate) {
      activeVoices.clear();
      releasingVoices.clear();
    }
    activeServoVoice = null;
  };

  const detachBuildStageObserver = (): void => {
    if (buildStageObserver) {
      buildStageObserver.disconnect();
      buildStageObserver = null;
    }
    lastActiveBuildStageIndex = -1;
  };

  const attachBuildStageObserver = (): void => {
    if (
      buildStageObserver ||
      disposed ||
      typeof document === "undefined" ||
      typeof document.getElementById !== "function" ||
      typeof MutationObserver === "undefined"
    ) {
      return;
    }
    const stepper = document.getElementById("build-stepper");
    if (!stepper) {
      return;
    }
    const readActiveBuildStage = (): { index: number; total: number } => {
      const stages = stepper.querySelectorAll("[data-build-stage]");
      let activeIdx = -1;
      for (let i = 0; i < stages.length; i++) {
        if (stages[i].classList.contains("is-active")) {
          activeIdx = i;
          break;
        }
      }
      return { index: activeIdx, total: stages.length };
    };
    lastActiveBuildStageIndex = readActiveBuildStage().index;

    buildStageObserver = new MutationObserver(() => {
      if (
        !enabled ||
        disposed ||
        !ctx ||
        ctx.state === "closed" ||
        !masterInput ||
        isDocumentHidden()
      ) {
        return;
      }
      const { index, total } = readActiveBuildStage();
      if (index < 0 || index === lastActiveBuildStageIndex) {
        return;
      }
      lastActiveBuildStageIndex = index;
      const stamp = nowMs();
      if (
        stamp - lastBuildStageMilestoneAtMs < BUILD_STAGE_MILESTONE_COOLDOWN_MS ||
        stamp - lastStageDetentAtMs < 140
      ) {
        return;
      }
      lastBuildStageMilestoneAtMs = stamp;
      const normPos = total > 1 ? index / (total - 1) : 0.5;
      runWhenAudioRunning((audio, output) => {
        playMicroDetent(audio, output, "stage", normPos, 0.84);
      });
    });
    buildStageObserver.observe(stepper, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
  };

  const detachChapterObserver = (): void => {
    if (chapterObserver) {
      chapterObserver.disconnect();
      chapterObserver = null;
    }
    lastActiveChapterIndex = -1;
  };

  const attachChapterObserver = (): void => {
    if (
      chapterObserver ||
      disposed ||
      typeof document === "undefined" ||
      typeof document.getElementById !== "function" ||
      typeof MutationObserver === "undefined"
    ) {
      return;
    }
    const nav = document.getElementById("chapter-dots");
    if (!nav) {
      return;
    }
    const readActiveChapterIndex = (): { index: number; total: number } => {
      const dots = nav.querySelectorAll(".chapter-dot");
      let activeIdx = -1;
      for (let i = 0; i < dots.length; i++) {
        if (dots[i].classList.contains("is-active")) {
          activeIdx = i;
          break;
        }
      }
      return { index: activeIdx, total: dots.length };
    };
    lastActiveChapterIndex = readActiveChapterIndex().index;

    chapterObserver = new MutationObserver(() => {
      if (
        !enabled ||
        disposed ||
        !ctx ||
        ctx.state === "closed" ||
        !masterInput ||
        isDocumentHidden()
      ) {
        return;
      }
      const { index, total } = readActiveChapterIndex();
      if (index < 0 || index === lastActiveChapterIndex) {
        return;
      }
      lastActiveChapterIndex = index;
      const stamp = nowMs();
      if (
        stamp - lastChapterMilestoneAtMs < CHAPTER_MILESTONE_COOLDOWN_MS ||
        stamp - lastStageDetentAtMs < 140
      ) {
        return;
      }
      lastChapterMilestoneAtMs = stamp;
      const normPos = total > 1 ? index / (total - 1) : 0.5;
      runWhenAudioRunning((audio, output) => {
        playMicroDetent(audio, output, "stage", normPos, 0.72);
      });
    });
    chapterObserver.observe(nav, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
  };

  const readDomActionBeat = (): FoleyActionBeat | null => {
    if (
      typeof document === "undefined" ||
      typeof document.getElementById !== "function"
    ) {
      return null;
    }
    const stageSticky = document.getElementById("stage-sticky");
    const actionStage = document.getElementById("action-stage");
    const candidates = [stageSticky, actionStage];
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!el) continue;
      const beat =
        parseActionBeatAttr(el.getAttribute("data-action-beat")) ??
        parseActionBeatAttr(el.getAttribute("data-deploy-beat")) ??
        parseActionBeatAttr(el.getAttribute("data-beat")) ??
        parseActionBeatAttr(el.getAttribute("data-phase"));
      if (beat) {
        return beat;
      }
    }
    return null;
  };

  const handleWindowScrollBeats = (): void => {
    if (
      !enabled ||
      disposed ||
      !ctx ||
      ctx.state === "closed" ||
      !masterInput ||
      isDocumentHidden() ||
      typeof window === "undefined" ||
      typeof document === "undefined"
    ) {
      return;
    }
    const docEl = document.documentElement;
    if (!docEl) {
      return;
    }
    const maxScroll = Math.max(0, docEl.scrollHeight - window.innerHeight);
    if (maxScroll <= 0) {
      return;
    }
    const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    // When live DOM declares a chapter attribute, only fire scroll-driven action beats inside in-action
    if (typeof document.getElementById === "function") {
      const stageSticky = document.getElementById("stage-sticky");
      const activeChapter = stageSticky?.getAttribute("data-chapter");
      if (activeChapter && activeChapter !== "in-action") {
        lastObservedScrollProgress = progress;
        if (progress <= SCROLL_ARM_SWING_REARM) {
          armSwingBeatArmed = true;
          smotheredBeatArmed = true;
        }
        return;
      }
    }
    updateScrollProgress(progress);
  };

  const detachActionBeatObserver = (): void => {
    if (actionBeatObserver) {
      actionBeatObserver.disconnect();
      actionBeatObserver = null;
    }
    if (scrollBeatListenerAttached && typeof window !== "undefined") {
      window.removeEventListener("scroll", handleWindowScrollBeats);
      scrollBeatListenerAttached = false;
    }
  };

  const attachActionBeatObserver = (): void => {
    if (disposed || typeof document === "undefined") {
      return;
    }
    if (
      !actionBeatObserver &&
      typeof document.getElementById === "function" &&
      typeof MutationObserver !== "undefined"
    ) {
      const targets = [
        document.getElementById("stage-sticky"),
        document.getElementById("action-stage"),
      ].filter((el): el is HTMLElement => el !== null);
      if (targets.length > 0) {
        const initialBeat = readDomActionBeat();
        if (initialBeat) {
          lastActionBeat = initialBeat;
        }
        actionBeatObserver = new MutationObserver(() => {
          if (
            !enabled ||
            disposed ||
            !ctx ||
            ctx.state === "closed" ||
            !masterInput ||
            isDocumentHidden()
          ) {
            return;
          }
          const nextBeat = readDomActionBeat();
          if (nextBeat) {
            notifyActionBeat(nextBeat);
          }
        });
        for (let i = 0; i < targets.length; i++) {
          actionBeatObserver.observe(targets[i], {
            attributes: true,
            attributeFilter: [
              "data-chapter",
              "data-action-beat",
              "data-deploy-beat",
              "data-beat",
              "data-phase",
            ],
          });
        }
      }
    }
    if (
      !scrollBeatListenerAttached &&
      typeof window !== "undefined" &&
      typeof window.addEventListener === "function"
    ) {
      scrollBeatListenerAttached = true;
      window.addEventListener("scroll", handleWindowScrollBeats, {
        passive: true,
      });
    }
  };

  const detachUiDetentListeners = (): void => {
    detachChapterObserver();
    detachBuildStageObserver();
    detachActionBeatObserver();
    if (!uiDetentListenersAttached) {
      return;
    }
    uiDetentListenersAttached = false;
    if (typeof document !== "undefined") {
      document.removeEventListener("click", handleUiDetentClick, true);
      document.removeEventListener("input", handleUiDetentInput, true);
      document.removeEventListener("pyrobot:spec-part-focus", handleBomPartFocus);
    }
  };

  const attachUiDetentListeners = (): void => {
    attachChapterObserver();
    attachBuildStageObserver();
    attachActionBeatObserver();
    if (
      uiDetentListenersAttached ||
      disposed ||
      typeof document === "undefined" ||
      typeof Element === "undefined"
    ) {
      return;
    }
    uiDetentListenersAttached = true;
    document.addEventListener("click", handleUiDetentClick, {
      capture: true,
      passive: true,
    });
    document.addEventListener("input", handleUiDetentInput, {
      capture: true,
      passive: true,
    });
    document.addEventListener("pyrobot:spec-part-focus", handleBomPartFocus, {
      passive: true,
    });
  };

  const scheduleSmoothSuspend = (
    delayMs: number,
    reason: "mute" | "hidden" | "idle",
  ): void => {
    clearSuspendTimer();
    clearIdleSuspendTimer();
    clearPendingWakeAction();
    if (reason !== "idle") {
      detachUiDetentListeners();
    }
    if (!ctx || !masterGain || ctx.state === "closed") {
      return;
    }

    // If already cleanly suspended and disconnected, skip redundant fade/timer work.
    if (
      isContextSuspendedLike(ctx) &&
      !masterConnected &&
      !continuousGraphActive &&
      activeVoices.size === 0 &&
      releasingVoices.size === 0
    ) {
      if (reason === "idle") {
        suspendedForIdle = true;
      }
      return;
    }

    if (reason === "idle") {
      idleSuspendFading = true;
    }

    const now = ctx.currentTime;
    // Instant glitch-free logarithmic ramp down to -100 dBFS + exact zero clamp
    // finishes well ahead of disconnect/suspend so mute, idle, and tab-hide never click.
    const fadeSec =
      reason === "hidden"
        ? HIDE_FADE_SEC
        : reason === "idle"
          ? IDLE_FADE_SEC
          : MUTE_FADE_SEC;
    rampGainExponential(masterGain.gain, 0, now, fadeSec);
    rampGainExponential(motorGain?.gain, 0, now, fadeSec);
    rampGainExponential(fireCrackleGain?.gain, 0, now, fadeSec);
    rampGainExponential(fireBedGain?.gain, 0, now, fadeSec);
    rampGainExponential(steamBedGain?.gain, 0, now, fadeSec);

    const audioToSuspend = ctx;
    suspendTimerId = setTimeout(() => {
      suspendTimerId = null;
      idleSuspendFading = false;
      if (disposed || audioToSuspend !== ctx) {
        return;
      }
      const shouldSuspend =
        reason === "hidden"
          ? isDocumentHidden() || !enabled
          : reason === "idle"
            ? canIdleSuspendNow()
            : !enabled;
      if (!shouldSuspend) {
        if (
          reason === "idle" &&
          enabled &&
          !isDocumentHidden() &&
          masterGain &&
          audioToSuspend.state === "running"
        ) {
          rampGainExponential(
            masterGain.gain,
            MASTER_GAIN_LEVEL,
            audioToSuspend.currentTime,
            WAKE_FADE_SEC,
          );
        }
        return;
      }

      stopAllOneShotVoices(true);
      teardownContinuousGraph();
      disconnectMasterFromDestination();
      if (reason === "idle") {
        suspendedForIdle = true;
      }

      if (audioToSuspend.state === "running") {
        void audioToSuspend.suspend().catch(() => {});
      }
    }, delayMs);
    unrefTimer(suspendTimerId);
  };

  const wakeIfIdleSuspended = (): boolean => {
    if (
      !suspendedForIdle ||
      !enabled ||
      disposed ||
      isDocumentHidden() ||
      !ctx ||
      !masterGain ||
      !masterInput ||
      ctx.state === "closed"
    ) {
      return false;
    }
    if (!hasPriorUserActivation(observedTrustedGesture)) {
      return false;
    }
    suspendedForIdle = false;
    clearSuspendTimer();
    clearIdleSuspendTimer();
    return activateAudioContext();
  };

  /**
   * Executes a tactile one-shot callback immediately when the AudioContext is
   * running, or defers the single latest cue until an authorized async
   * `AudioContext.resume()` completes (e.g. waking from idle auto-suspend in
   * real Chrome/Firefox/Safari) with a 220 ms freshness window so cues are
   * never silently dropped and stale bursts never stack.
   */
  const runWhenAudioRunning = (
    action: (audio: AudioContext, output: AudioNode) => void,
    allowTransientResume = false,
  ): void => {
    if (
      !enabled ||
      disposed ||
      !ctx ||
      !masterGain ||
      !masterInput ||
      ctx.state === "closed" ||
      isDocumentHidden()
    ) {
      return;
    }

    if (idleSuspendFading) {
      abortIdleSuspendFadeIfNeeded();
    }

    if (suspendedForIdle) {
      if (!wakeIfIdleSuspended()) {
        return;
      }
    } else if (isContextSuspendedLike(ctx)) {
      if (
        !allowTransientResume ||
        (!hasUnlockedAudioContext && !isTransientUserActivation(observedTrustedGesture)) ||
        !hasPriorUserActivation(observedTrustedGesture)
      ) {
        return;
      }
      if (!activateAudioContext()) {
        return;
      }
    }

    if (ctx.state === "running") {
      clearPendingWakeAction();
      action(ctx, masterInput);
      return;
    }

    if (resumeInFlight) {
      pendingWakeAction = {
        fn: () => {
          if (
            !enabled ||
            disposed ||
            !ctx ||
            !masterInput ||
            ctx.state !== "running" ||
            isDocumentHidden()
          ) {
            return;
          }
          action(ctx, masterInput);
        },
        expiresAtMs: nowMs() + 220,
      };
    }
  };

  const activateAudioContext = (): boolean => {
    if (disposed || isDocumentHidden()) {
      return false;
    }
    const audio = ensureContext();
    if (!audio || !masterGain || !masterInput || audio.state === "closed") {
      return false;
    }

    clearSuspendTimer();
    clearIdleSuspendTimer();
    suspendedForIdle = false;

    if (
      isContextSuspendedLike(audio) &&
      !hasPriorUserActivation(observedTrustedGesture)
    ) {
      scheduleUnlockOnGesture();
      return true;
    }

    const wasConnected = masterConnected;
    connectMasterToDestination();
    ensureContinuousGraph();
    attachUiDetentListeners();
    silenceSinceMs = 0;
    continuousSilentSettled = false;

    const now = audio.currentTime;
    const anchor = wasConnected ? undefined : 0;

    if (audio.state === "running") {
      hasUnlockedAudioContext = true;
    } else if (isContextSuspendedLike(audio)) {
      if (!wasConnected) {
        cancelParamAutomation(masterGain.gain, now);
        masterGain.gain.setValueAtTime(0, now);
      }
      // Strictly avoid premature AudioContext.resume() when a brand-new context
      // started suspended without transient activation (prevents Chrome/Safari
      // autoplay warnings); contexts previously unlocked resume cleanly.
      if (!hasUnlockedAudioContext && !isTransientUserActivation(observedTrustedGesture)) {
        scheduleUnlockOnGesture();
        return true;
      }
      if (!isTransientUserActivation(observedTrustedGesture)) {
        scheduleUnlockOnGesture();
      }
      if (!resumeInFlight) {
        resumeInFlight = true;
        void audio
          .resume()
          .then(() => {
            resumeInFlight = false;
            if (audio !== ctx || disposed) {
              clearPendingWakeAction();
              return;
            }
            if (!enabled || isDocumentHidden()) {
              clearPendingWakeAction();
              // Tab hid or user muted while resume() was in flight: smoothly re-suspend
              if (isDocumentHidden() && enabled) {
                suspendedForHidden = true;
              }
              if (audio.state === "running") {
                scheduleSmoothSuspend(
                  isDocumentHidden() ? HIDE_SUSPEND_DELAY_MS : MUTE_SUSPEND_DELAY_MS,
                  isDocumentHidden() ? "hidden" : "mute",
                );
              }
              return;
            }
            if (isContextSuspendedLike(audio)) {
              clearPendingWakeAction();
              scheduleUnlockOnGesture();
              return;
            }
            hasUnlockedAudioContext = true;
            detachUnlockListeners();
            // Re-anchor smooth ramp once audio hardware thread is running
            if (audio.state === "running" && masterGain && masterConnected) {
              const resumedAt = audio.currentTime;
              rampGainExponential(
                masterGain.gain,
                MASTER_GAIN_LEVEL,
                resumedAt,
                WAKE_FADE_SEC,
              );
              const queued = pendingWakeAction;
              pendingWakeAction = null;
              if (queued && nowMs() <= queued.expiresAtMs) {
                queued.fn();
              }
              scheduleIdleSuspendCheck();
            }
          })
          .catch(() => {
            resumeInFlight = false;
            clearPendingWakeAction();
            if (enabled && !disposed) {
              scheduleUnlockOnGesture();
            }
          });
      }
    }

    rampGainExponential(masterGain.gain, MASTER_GAIN_LEVEL, now, WAKE_FADE_SEC, anchor);
    scheduleIdleSuspendCheck();
    return true;
  };

  function handleFirstGestureUnlock(event?: Event): void {
    // Reject untrusted synthetic events when the browser has no user activation
    if (
      event &&
      "isTrusted" in event &&
      event.isTrusted === false &&
      !hasPriorUserActivation(observedTrustedGesture)
    ) {
      return;
    }
    // Modifier keys and Escape do not grant browser autoplay activation
    if (isNonActivatingKeyEvent(event) && !hasPriorUserActivation(observedTrustedGesture)) {
      return;
    }
    // When the UserActivation API is present, never construct/resume until activated
    const hasActivationApi =
      typeof navigator !== "undefined" &&
      Boolean((navigator as NavigatorWithActivation).userActivation);
    if (hasActivationApi && !hasPriorUserActivation(observedTrustedGesture)) {
      return;
    }

    observedTrustedGesture = true;
    detachUnlockListeners();
    if (!enabled || disposed) {
      return;
    }
    if (isDocumentHidden()) {
      suspendedForHidden = true;
      return;
    }
    if (!activateAudioContext()) {
      enabled = false;
    }
  }

  const scheduleUnlockOnGesture = (): void => {
    if (pendingUnlock || disposed || typeof window === "undefined") {
      return;
    }
    pendingUnlock = true;
    for (const evt of UNLOCK_EVENTS) {
      window.addEventListener(evt, handleFirstGestureUnlock, {
        capture: true,
        passive: true,
      });
    }
  };

  const handleVisibilityChange = (): void => {
    if (disposed) {
      return;
    }
    if (isDocumentHidden()) {
      clearIdleSuspendTimer();
      clearBlanketDropTimer();
      clearPendingWakeAction();
      stopAllOneShotVoices(false);
      resetSmotherState();
      suspendedForIdle = false;

      if (enabled) {
        suspendedForHidden = true;
      }
      if (ctx && ctx.state !== "closed") {
        scheduleSmoothSuspend(HIDE_SUSPEND_DELAY_MS, "hidden");
      } else {
        detachUiDetentListeners();
      }
    } else if (enabled && suspendedForHidden) {
      suspendedForHidden = false;
      clearSuspendTimer();
      clearIdleSuspendTimer();

      if (!ctx && !hasPriorUserActivation(observedTrustedGesture)) {
        scheduleUnlockOnGesture();
        return;
      }
      if (hasPriorUserActivation(observedTrustedGesture)) {
        activateAudioContext();
      } else {
        scheduleUnlockOnGesture();
      }
    }
  };

  const handlePageHide = (): void => {
    if (disposed) {
      return;
    }
    clearIdleSuspendTimer();
    clearBlanketDropTimer();
    clearPendingWakeAction();
    detachUiDetentListeners();
    stopAllOneShotVoices(false);
    resetSmotherState();
    suspendedForIdle = false;
    if (enabled) {
      suspendedForHidden = true;
    }
    if (ctx && ctx.state !== "closed") {
      scheduleSmoothSuspend(HIDE_SUSPEND_DELAY_MS, "hidden");
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange, {
      passive: true,
    });
  }
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", handlePageHide, { passive: true });
  }

  /**
   * Sculpted low-Q, ultra-subtle dry mechanical detent ticks for segmented tabs
   * and Chapter 3 Build steppers (`"stage"`), 14-item BOM focus navigation
   * (`"focus"`), and rotary/scrubber notches (`"notch"`). Uses overdamped
   * low-Q bandpass filtering (`Q <= 1.55`) and perceptually linear exponential
   * pitch indexing so every tactile control feels like a precision machined
   * Leica/Braun instrument — dry, crisp, and zero ringing.
   */
  const playMicroDetent = (
    audio: AudioContext,
    output: AudioNode,
    style: FoleyDetentKind,
    normalizedPosition = 0.5,
    velocityScale = 1,
  ): void => {
    const stamp = nowMs();
    const isStage = style === "stage";
    const isFocus = style === "focus";
    const cooldownMs = isStage
      ? STAGE_DETENT_COOLDOWN_MS
      : isFocus
        ? FOCUS_DETENT_COOLDOWN_MS
        : NOTCH_DETENT_COOLDOWN_MS;
    const lastAt = isStage
      ? lastStageDetentAtMs
      : isFocus
        ? lastFocusDetentAtMs
        : lastNotchDetentAtMs;
    if (stamp - lastAt < cooldownMs) {
      return;
    }
    if (isStage) {
      lastStageDetentAtMs = stamp;
    } else if (isFocus) {
      lastFocusDetentAtMs = stamp;
    } else {
      lastNotchDetentAtMs = stamp;
    }

    const pos = Number.isFinite(normalizedPosition)
      ? Math.min(1, Math.max(0, normalizedPosition))
      : 0.5;
    const vel = Number.isFinite(velocityScale)
      ? Math.min(1.12, Math.max(0.45, velocityScale))
      : 1;
    // Perceptually linear octave pitch indexing across tabs, stepper stages, BOM items & scrubbers
    const pitchScale = isStage
      ? Math.pow(2, (pos - 0.5) * 0.42)
      : isFocus
        ? Math.pow(2, (pos - 0.5) * 0.48)
        : Math.pow(2, (pos - 0.5) * 0.56);
    const now = audio.currentTime;

    const { busGain, sources, nodes, finalize } = createManagedVoice(
      audio,
      output,
      now,
      0.016,
    );

    // Layer 1: Dry overdamped machined ball-bearing contact impulse (silky <=3.9 kHz warmth cap)
    const impulseBuffer = whiteNoiseBuffer ?? pinkNoiseBuffer;
    if (impulseBuffer) {
      const clickSrc = audio.createBufferSource();
      clickSrc.buffer = impulseBuffer;
      clickSrc.loop = true;

      const clickHp = audio.createBiquadFilter();
      clickHp.type = "highpass";
      clickHp.frequency.setValueAtTime(
        (isStage ? 1320 : isFocus ? 1680 : 1780) * pitchScale,
        now,
      );

      const clickBp = audio.createBiquadFilter();
      clickBp.type = "bandpass";
      const clickStartHz = (isStage ? 2650 : isFocus ? 3100 : 3350) * pitchScale;
      const clickEndHz = (isStage ? 1420 : isFocus ? 1820 : 1980) * pitchScale;
      const clickDur = isStage ? 0.0115 : isFocus ? 0.0095 : 0.01;
      clickBp.frequency.setValueAtTime(clickStartHz, now);
      clickBp.frequency.exponentialRampToValueAtTime(clickEndHz, now + clickDur);
      // Overdamped low-Q dry mechanical tick — crisp tactile edge with zero narrow ringing
      clickBp.Q.setValueAtTime(isStage ? 1.48 : isFocus ? 1.42 : 1.52, now);

      const clickWarmLp = audio.createBiquadFilter();
      clickWarmLp.type = "lowpass";
      clickWarmLp.frequency.setValueAtTime(isStage ? 3850 : 3900, now);
      clickWarmLp.Q.setValueAtTime(0.62, now);

      const clickPeak = (isStage ? 0.0195 : isFocus ? 0.0135 : 0.0128) * vel;
      const clickAttack = isStage ? 0.0014 : 0.0012;
      const clickEnd = now + clickDur;

      const clickGain = audio.createGain();
      clickGain.gain.setValueAtTime(0, now);
      clickGain.gain.linearRampToValueAtTime(clickPeak, now + clickAttack);
      clickGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, clickEnd);
      const clickStopAt = finishZeroTail(clickGain.gain, clickEnd);

      clickSrc.connect(clickHp);
      clickHp.connect(clickBp);
      clickBp.connect(clickWarmLp);
      clickWarmLp.connect(clickGain);
      clickGain.connect(busGain);

      clickSrc.start(now, Math.random() * 1.1);
      clickSrc.stop(clickStopAt);
      sources.push(clickSrc);
      nodes.push(clickHp, clickBp, clickWarmLp, clickGain);

      // Layer 1b (segmented tabs & stepper detents only): ultra-brief +4.8 ms ball-pocket arrest
      const seatBuffer = pinkNoiseBuffer ?? impulseBuffer;
      if (isStage && seatBuffer) {
        const seatStart = now + 0.0048;
        const seatSrc = audio.createBufferSource();
        seatSrc.buffer = seatBuffer;
        seatSrc.loop = true;

        const seatBp = audio.createBiquadFilter();
        seatBp.type = "bandpass";
        seatBp.frequency.setValueAtTime(1380 * pitchScale, seatStart);
        seatBp.frequency.exponentialRampToValueAtTime(
          860 * pitchScale,
          seatStart + 0.0095,
        );
        seatBp.Q.setValueAtTime(1.38, seatStart);

        const seatEnd = seatStart + 0.0105;
        const seatGain = audio.createGain();
        seatGain.gain.setValueAtTime(0, seatStart);
        seatGain.gain.linearRampToValueAtTime(0.0088 * vel, seatStart + 0.0018);
        seatGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, seatEnd);
        const seatStopAt = finishZeroTail(seatGain.gain, seatEnd);

        seatSrc.connect(seatBp);
        seatBp.connect(seatGain);
        seatGain.connect(busGain);

        seatSrc.start(seatStart, Math.random() * 1.1);
        seatSrc.stop(seatStopAt);
        sources.push(seatSrc);
        nodes.push(seatBp, seatGain);
      }
    }

    // Layer 2: Heavily damped machined-housing mass impulse (dry chassis weight, never tonal)
    const bodyOsc = audio.createOscillator();
    const bodyLp = audio.createBiquadFilter();
    const bodyGain = audio.createGain();

    const bodyDur = isStage ? 0.014 : 0.0105;
    const bodyStartHz = (isStage ? 490 : isFocus ? 640 : 720) * pitchScale;
    const bodyEndHz = (isStage ? 265 : isFocus ? 395 : 460) * pitchScale;
    bodyOsc.type = "sine";
    bodyOsc.frequency.setValueAtTime(bodyStartHz, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(bodyEndHz, now + bodyDur * 0.78);

    bodyLp.type = "lowpass";
    bodyLp.frequency.setValueAtTime(
      (isStage ? 980 : isFocus ? 1380 : 1520) * pitchScale,
      now,
    );
    bodyLp.Q.setValueAtTime(0.62, now);

    const bodyPeak = (isStage ? 0.0135 : isFocus ? 0.0082 : 0.0085) * vel;
    bodyGain.gain.setValueAtTime(0, now);
    bodyGain.gain.linearRampToValueAtTime(
      bodyPeak,
      now + (isStage ? 0.0016 : 0.0014),
    );
    bodyGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + bodyDur);
    const bodyStopAt = finishZeroTail(bodyGain.gain, now + bodyDur);

    bodyOsc.connect(bodyLp);
    bodyLp.connect(bodyGain);
    bodyGain.connect(busGain);
    bodyOsc.start(now);
    bodyOsc.stop(bodyStopAt);
    sources.push(bodyOsc);
    nodes.push(bodyLp, bodyGain);

    // Layer 3: Whisper-dry anodized-aluminum collar micro-transient (2.76x mode, deeply damped)
    const metalOsc = audio.createOscillator();
    const metalLp = audio.createBiquadFilter();
    const metalGain = audio.createGain();

    const metalDur = isStage ? 0.0085 : 0.0075;
    metalOsc.type = "sine";
    metalOsc.frequency.setValueAtTime(bodyStartHz * 2.76, now);
    metalOsc.frequency.exponentialRampToValueAtTime(
      bodyStartHz * 2.02,
      now + metalDur * 0.85,
    );

    metalLp.type = "lowpass";
    metalLp.frequency.setValueAtTime(2850, now);
    metalLp.Q.setValueAtTime(0.62, now);

    const metalPeak = (isStage ? 0.0022 : 0.0016) * vel;
    metalGain.gain.setValueAtTime(0, now);
    metalGain.gain.linearRampToValueAtTime(metalPeak, now + 0.0013);
    metalGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + metalDur);
    const metalStopAt = finishZeroTail(metalGain.gain, now + metalDur);

    metalOsc.connect(metalLp);
    metalLp.connect(metalGain);
    metalGain.connect(busGain);
    metalOsc.start(now);
    metalOsc.stop(metalStopAt);
    sources.push(metalOsc);
    nodes.push(metalLp, metalGain);

    finalize(bodyDur + ZERO_TAIL_SEC + 0.025);
  };

  function handleBomPartFocus(event: Event): void {
    if (
      !enabled ||
      disposed ||
      !ctx ||
      ctx.state === "closed" ||
      !masterInput ||
      isDocumentHidden()
    ) {
      return;
    }
    const detail = (
      event as CustomEvent<{
        componentId?: string | null;
        index?: number;
        total?: number;
      }>
    ).detail;
    if (!detail || !detail.componentId) {
      return;
    }
    const stamp = nowMs();
    // Deduplicate against direct .bom-part-btn clicks so clicking a BOM row ticks once
    if (stamp - lastBomFocusDetentAtMs < 95) {
      return;
    }
    lastBomFocusDetentAtMs = stamp;
    const total =
      typeof detail.total === "number" && detail.total > 1 ? detail.total : 14;
    const idx =
      typeof detail.index === "number" && detail.index >= 0 ? detail.index : 0;
    const normPos = Math.min(1, Math.max(0, idx / (total - 1)));
    runWhenAudioRunning((audio, output) => {
      playMicroDetent(audio, output, "focus", normPos, 0.88);
    }, true);
  }

  function handleUiDetentClick(event: Event): void {
    if (
      !enabled ||
      disposed ||
      !ctx ||
      ctx.state === "closed" ||
      !masterInput ||
      isDocumentHidden() ||
      event.isTrusted === false ||
      typeof Element === "undefined" ||
      !(event.target instanceof Element)
    ) {
      return;
    }

    // Dedicated tactile voice cues for Hold and CNC arm blanket-retract controls
    if (event.target.closest("#btn-hold-dismiss")) {
      playChime("hold");
      return;
    }
    if (event.target.closest("#btn-reset-blanket-quick, [data-mobile-reset]")) {
      playChime("servo_retract");
      return;
    }

    const target = event.target.closest(UI_DETENT_SELECTOR);
    if (!target || target.matches(UI_DETENT_EXCLUDED_SELECTOR)) {
      return;
    }

    let normalizedPos = 0.5;
    const isBomPart = target.classList.contains("bom-part-btn");
    if (isBomPart) {
      const bomTable = target.closest("#spec-bom-body");
      if (bomTable) {
        const bomButtons = bomTable.querySelectorAll(".bom-part-btn");
        if (bomButtons.length > 1) {
          for (let i = 0; i < bomButtons.length; i++) {
            if (bomButtons[i] === target) {
              normalizedPos = i / (bomButtons.length - 1);
              break;
            }
          }
        }
      }
      lastBomFocusDetentAtMs = nowMs();
      runWhenAudioRunning((audio, output) => {
        playMicroDetent(audio, output, "focus", normalizedPos, 0.92);
      }, true);
      return;
    }

    const parent = target.parentElement;
    if (parent) {
      const siblings = parent.querySelectorAll(UI_DETENT_SELECTOR);
      if (siblings.length > 1) {
        let index = 0;
        for (let i = 0; i < siblings.length; i++) {
          if (siblings[i] === target) {
            index = i;
            break;
          }
        }
        normalizedPos = index / (siblings.length - 1);
      }
    }

    const isBuildStage = target.hasAttribute("data-build-stage");
    const isStepper = isBuildStage || target.classList.contains("chapter-dot");
    const isSegmentedTab =
      target.getAttribute("role") === "tab" ||
      target.classList.contains("action-mode-pill") ||
      target.classList.contains("vision-mode-btn") ||
      target.classList.contains("vision-palette-pill") ||
      target.classList.contains("role-btn") ||
      target.classList.contains("supervisor-sens-btn") ||
      target.classList.contains("bom-mass-group-btn") ||
      target.classList.contains("bom-mass-stacked-seg");
    if (isBuildStage) {
      lastBuildStageMilestoneAtMs = nowMs();
    }
    if (target.classList.contains("chapter-dot")) {
      lastChapterMilestoneAtMs = nowMs();
    }
    runWhenAudioRunning((audio, output) => {
      playMicroDetent(
        audio,
        output,
        "stage",
        normalizedPos,
        isStepper ? 0.96 : isSegmentedTab ? 0.9 : 0.82,
      );
    }, true);
  }

  function handleUiDetentInput(event: Event): void {
    if (
      !enabled ||
      disposed ||
      !ctx ||
      ctx.state === "closed" ||
      !masterInput ||
      isDocumentHidden() ||
      event.isTrusted === false ||
      typeof HTMLInputElement === "undefined" ||
      !(event.target instanceof HTMLInputElement) ||
      event.target.type !== "range"
    ) {
      return;
    }

    const input = event.target;
    const min = Number.parseFloat(input.min || "0");
    const max = Number.parseFloat(input.max || "100");
    const val = Number.parseFloat(input.value || "0");
    if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(val) || max <= min) {
      return;
    }
    const norm = Math.min(1, Math.max(0, (val - min) / (max - min)));
    const stamp = nowMs();
    const prevAt = lastRangeInputAtMap.get(input) ?? 0;
    const prevNorm = lastRangeNormMap.get(input) ?? norm;
    lastRangeInputAtMap.set(input, stamp);
    lastRangeNormMap.set(input, norm);

    const dtMs = prevAt > 0 ? Math.max(8, stamp - prevAt) : 120;
    const dtSec = Math.min(0.2, dtMs / 1000);
    const deltaNorm = norm - prevNorm;
    const scrubSpeed = Math.min(1, (Math.abs(deltaNorm) / dtSec) * 0.58);

    // Couple interactive scrubber velocity into brushless arm servo / disassembly glide
    if (input.id === "deploy-scrubber") {
      // Blanket arm articulates during 0..50% swing-out and 66..100% watch-crane retraction
      const inArmArticulation = norm <= 0.5 || norm >= 0.66;
      if (inArmArticulation && scrubSpeed > 0.015) {
        liveArmScrubVelocity = Math.min(
          1,
          Math.max(liveArmScrubVelocity, scrubSpeed),
        );
      }
      // Crossing into 180° arm swing or blanket smother beat forward triggers cooldown-guarded foley
      if (prevNorm < 0.08 && norm >= 0.08 && norm < 0.5) {
        triggerScrollBeat("arm-swing");
      } else if (prevNorm < 0.5 && norm >= 0.5) {
        triggerScrollBeat("smothered");
      } else if (norm < 0.48) {
        smotherCoolingActive = false;
        thermalCoolNorm = 0;
      }
    } else if (input.id === "hw-explode-scrubber") {
      if (scrubSpeed > 0.015) {
        liveExplodeScrubVelocity = Math.min(
          1,
          Math.max(liveExplodeScrubVelocity, scrubSpeed * 0.85),
        );
      }
    }

    // Exact integer notches for discrete step=1 sliders (e.g. 35..60 cm standoff);
    // 20 precision focus-ring notches (every 5% travel) for 0..100% scrubbers
    const stepAttr = Number.parseFloat(input.step || "1");
    const useExactStep =
      Number.isFinite(stepAttr) && stepAttr === 1 && max - min <= 32;
    const bucket = useExactStep ? Math.round(val) : Math.round(norm * 20);
    if (lastRangeNotchMap.get(input) === bucket) {
      return;
    }
    lastRangeNotchMap.set(input, bucket);

    // Subtle velocity-responsive feel: crisp on deliberate single notches, feathered on fast spins
    const velScale = Math.min(0.94, Math.max(0.62, 0.62 + ((dtMs - 35) / 65) * 0.32));

    runWhenAudioRunning((audio, output) => {
      playMicroDetent(audio, output, "notch", norm, velScale);
    }, true);
  }

  /**
   * Soft 14×14″ woven fiberglass fire-blanket unfold whoosh, matte silica-cloth
   * drape, weighted perimeter hem seal, cushioned low-frequency smother thump,
   * and a delicate post-smother cooling steam hiss blooming as the blanket seals
   * the 482°C cast-iron skillet (exact 3 buffer sources + 1 oscillator).
   */
  const playClothWhoosh = (audio: AudioContext, output: AudioNode): void => {
    if (!pinkNoiseBuffer && !whiteNoiseBuffer) {
      return;
    }
    const stamp = nowMs();
    if (stamp - lastClothWhooshAtMs < CLOTH_WHOOSH_DEDUPE_MS) {
      return;
    }
    lastClothWhooshAtMs = stamp;

    const now = audio.currentTime;
    const { busGain, sources, nodes, finalize } = createManagedVoice(
      audio,
      output,
      now,
      0.032,
    );

    // Layer 1: Soft woven fiberglass blanket billow + downward smother cushion (pink noise)
    if (pinkNoiseBuffer) {
      const airSrc = audio.createBufferSource();
      airSrc.buffer = pinkNoiseBuffer;
      airSrc.loop = true;

      const airHp = audio.createBiquadFilter();
      airHp.type = "highpass";
      airHp.frequency.setValueAtTime(56, now);

      const airFilter = audio.createBiquadFilter();
      airFilter.type = "bandpass";
      airFilter.frequency.setValueAtTime(490, now);
      airFilter.frequency.exponentialRampToValueAtTime(780, now + 0.085);
      airFilter.frequency.exponentialRampToValueAtTime(132, now + 0.6);
      airFilter.Q.setValueAtTime(1.08, now);
      airFilter.Q.exponentialRampToValueAtTime(0.72, now + 0.6);

      const airWarmLp = audio.createBiquadFilter();
      airWarmLp.type = "lowpass";
      airWarmLp.frequency.setValueAtTime(1380, now);
      airWarmLp.frequency.exponentialRampToValueAtTime(460, now + 0.6);
      airWarmLp.Q.setValueAtTime(0.62, now);

      const airGain = audio.createGain();
      airGain.gain.setValueAtTime(0, now);
      airGain.gain.linearRampToValueAtTime(0.078, now + 0.088);
      airGain.gain.exponentialRampToValueAtTime(0.048, now + 0.24);
      airGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.62);
      const airStopAt = finishZeroTail(airGain.gain, now + 0.62);

      airSrc.connect(airHp);
      airHp.connect(airFilter);
      airFilter.connect(airWarmLp);
      airWarmLp.connect(airGain);
      airGain.connect(busGain);

      airSrc.start(now, Math.random() * 1.4);
      airSrc.stop(airStopAt);
      sources.push(airSrc);
      nodes.push(airHp, airFilter, airWarmLp, airGain);

      // Layer 3 (dual-branch): Weighted fiberglass perimeter hem drape (+0.22s)
      // layered seamlessly into a delicate post-smother 482°C skillet cooling steam hiss
      const settleStart = now + 0.22;
      const settleSrc = audio.createBufferSource();
      settleSrc.buffer = pinkNoiseBuffer;
      settleSrc.loop = true;

      // Branch 3a: Weighted hem drape & cast-iron rim seal
      const settleHp = audio.createBiquadFilter();
      settleHp.type = "highpass";
      settleHp.frequency.setValueAtTime(42, settleStart);

      const settleFilter = audio.createBiquadFilter();
      settleFilter.type = "lowpass";
      settleFilter.frequency.setValueAtTime(245, settleStart);
      settleFilter.frequency.exponentialRampToValueAtTime(92, settleStart + 0.26);
      settleFilter.Q.setValueAtTime(0.78, settleStart);

      const settleGain = audio.createGain();
      settleGain.gain.setValueAtTime(0, settleStart);
      settleGain.gain.linearRampToValueAtTime(0.052, settleStart + 0.036);
      settleGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, settleStart + 0.28);
      const settleStopAt = finishZeroTail(settleGain.gain, settleStart + 0.28);

      settleSrc.connect(settleHp);
      settleHp.connect(settleFilter);
      settleFilter.connect(settleGain);
      settleGain.connect(busGain);

      // Branch 3b: Delicate post-smother cooling steam hiss venting through woven silica
      const coolStart = settleStart + 0.03;
      const coolSteamHp = audio.createBiquadFilter();
      coolSteamHp.type = "highpass";
      coolSteamHp.frequency.setValueAtTime(680, coolStart);

      const coolSteamBp = audio.createBiquadFilter();
      coolSteamBp.type = "bandpass";
      coolSteamBp.frequency.setValueAtTime(2480, coolStart);
      coolSteamBp.frequency.exponentialRampToValueAtTime(1620, coolStart + 0.28);
      coolSteamBp.frequency.exponentialRampToValueAtTime(760, coolStart + 0.91);
      coolSteamBp.Q.setValueAtTime(1.15, coolStart);
      coolSteamBp.Q.exponentialRampToValueAtTime(0.85, coolStart + 0.91);

      const coolSteamWarmLp = audio.createBiquadFilter();
      coolSteamWarmLp.type = "lowpass";
      coolSteamWarmLp.frequency.setValueAtTime(3650, coolStart);
      coolSteamWarmLp.frequency.exponentialRampToValueAtTime(1400, coolStart + 0.91);
      coolSteamWarmLp.Q.setValueAtTime(0.62, coolStart);

      const coolSteamGain = audio.createGain();
      coolSteamGain.gain.setValueAtTime(0, settleStart);
      coolSteamGain.gain.setValueAtTime(0, coolStart);
      coolSteamGain.gain.linearRampToValueAtTime(0.025, coolStart + 0.11);
      coolSteamGain.gain.exponentialRampToValueAtTime(0.0115, coolStart + 0.36);
      coolSteamGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, coolStart + 0.92);
      const coolSteamStopAt = finishZeroTail(coolSteamGain.gain, coolStart + 0.92);

      settleSrc.connect(coolSteamHp);
      coolSteamHp.connect(coolSteamBp);
      coolSteamBp.connect(coolSteamWarmLp);
      coolSteamWarmLp.connect(coolSteamGain);
      coolSteamGain.connect(busGain);

      settleSrc.start(settleStart, Math.random() * 1.4);
      settleSrc.stop(Math.max(settleStopAt, coolSteamStopAt));
      sources.push(settleSrc);
      nodes.push(
        settleHp,
        settleFilter,
        settleGain,
        coolSteamHp,
        coolSteamBp,
        coolSteamWarmLp,
        coolSteamGain,
      );
    }

    // Layer 2: Dry, matte woven silica-fiberglass textile unfold friction (low-Q white noise)
    if (whiteNoiseBuffer) {
      const weaveSrc = audio.createBufferSource();
      weaveSrc.buffer = whiteNoiseBuffer;
      weaveSrc.loop = true;

      const weaveFilter = audio.createBiquadFilter();
      weaveFilter.type = "bandpass";
      weaveFilter.frequency.setValueAtTime(1820, now);
      weaveFilter.frequency.exponentialRampToValueAtTime(1420, now + 0.09);
      weaveFilter.frequency.exponentialRampToValueAtTime(620, now + 0.46);
      weaveFilter.Q.setValueAtTime(1.32, now);

      const weaveMuffleLp = audio.createBiquadFilter();
      weaveMuffleLp.type = "lowpass";
      weaveMuffleLp.frequency.setValueAtTime(2050, now);
      weaveMuffleLp.frequency.exponentialRampToValueAtTime(740, now + 0.46);
      weaveMuffleLp.Q.setValueAtTime(0.65, now);

      const weaveGain = audio.createGain();
      weaveGain.gain.setValueAtTime(0, now);
      weaveGain.gain.linearRampToValueAtTime(0.021, now + 0.068);
      weaveGain.gain.exponentialRampToValueAtTime(0.0135, now + 0.21);
      weaveGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.47);
      const weaveStopAt = finishZeroTail(weaveGain.gain, now + 0.47);

      weaveSrc.connect(weaveFilter);
      weaveFilter.connect(weaveMuffleLp);
      weaveMuffleLp.connect(weaveGain);
      weaveGain.connect(busGain);

      weaveSrc.start(now, Math.random() * 1.1);
      weaveSrc.stop(weaveStopAt);
      sources.push(weaveSrc);
      nodes.push(weaveFilter, weaveMuffleLp, weaveGain);
    }

    // Layer 4: Heavily damped woven-fiberglass smother seal thump (+0.22s)
    const thumpStart = now + 0.22;
    const smotherThump = audio.createOscillator();
    const smotherLp = audio.createBiquadFilter();
    const smotherGain = audio.createGain();

    smotherThump.type = "sine";
    smotherThump.frequency.setValueAtTime(94, thumpStart);
    smotherThump.frequency.exponentialRampToValueAtTime(36, thumpStart + 0.145);

    smotherLp.type = "lowpass";
    smotherLp.frequency.setValueAtTime(150, thumpStart);
    smotherLp.Q.setValueAtTime(0.75, thumpStart);

    // Rounded 20 ms fiberglass cushion attack — absorbed fabric mass, zero click
    smotherGain.gain.setValueAtTime(0, thumpStart);
    smotherGain.gain.linearRampToValueAtTime(0.052, thumpStart + 0.02);
    smotherGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, thumpStart + 0.175);
    const thumpStopAt = finishZeroTail(smotherGain.gain, thumpStart + 0.175);

    smotherThump.connect(smotherLp);
    smotherLp.connect(smotherGain);
    smotherGain.connect(busGain);
    smotherThump.start(thumpStart);
    smotherThump.stop(thumpStopAt);
    sources.push(smotherThump);
    nodes.push(smotherLp, smotherGain);

    finalize(1.22);
  };

  const setEnabled = (next: boolean): void => {
    if (disposed) {
      return;
    }

    clearSuspendTimer();
    clearIdleSuspendTimer();

    if (next) {
      if (!getAudioContextCtor()) {
        enabled = false;
        return;
      }

      if (isDocumentHidden()) {
        enabled = true;
        suspendedForHidden = true;
        suspendedForIdle = false;
        if (!ctx && !hasPriorUserActivation(observedTrustedGesture)) {
          scheduleUnlockOnGesture();
        }
        return;
      }

      // Avoid creating or resuming AudioContext prior to a real user gesture so
      // Chrome/Safari/Firefox never emit autoplay policy warnings.
      if (!ctx && !hasPriorUserActivation(observedTrustedGesture)) {
        enabled = true;
        scheduleUnlockOnGesture();
        return;
      }

      detachUnlockListeners();
      suspendedForHidden = false;
      suspendedForIdle = false;
      enabled = true;
      if (!activateAudioContext()) {
        enabled = false;
        return;
      }
    } else {
      enabled = false;
      suspendedForHidden = false;
      suspendedForIdle = false;
      clearPendingWakeAction();
      detachUnlockListeners();
      detachUiDetentListeners();
      clearBlanketDropTimer();
      resetSmotherState();

      // Smoothly fade all active one-shots so rapid mute/unmute never replays stale tails
      stopAllOneShotVoices(false);

      if (ctx && masterGain && ctx.state !== "closed") {
        scheduleSmoothSuspend(MUTE_SUSPEND_DELAY_MS, "mute");
      }
    }
  };

  const isEnabled = (): boolean => enabled && !disposed;

  const updateContinuous = (
    wheelSpeed: number,
    fireIntensity: number,
    active: boolean,
    scrubVelocity = 0,
  ): void => {
    if (!enabled || disposed || !ctx || ctx.state === "closed" || isDocumentHidden()) {
      return;
    }

    const safeWheel = Number.isFinite(wheelSpeed) ? Math.abs(wheelSpeed) : 0;
    const safeFire = Number.isFinite(fireIntensity) ? fireIntensity : 0;
    const safeScrub = Number.isFinite(scrubVelocity) ? Math.abs(scrubVelocity) : 0;
    const clampedSpeed = active ? Math.min(1, Math.max(0, safeWheel)) : 0;
    const clampedFire = active ? Math.min(1, Math.max(0, safeFire)) : 0;
    const clampedScrub = active ? Math.min(1, Math.max(0, safeScrub)) : 0;

    // Wake smoothly from idle auto-suspend only when real continuous activity resumes
    if (suspendedForIdle) {
      const hasActivity =
        clampedSpeed > 0.008 ||
        clampedFire > 0.06 ||
        clampedScrub > 0.035 ||
        liveArmScrubVelocity > 0.008 ||
        liveExplodeScrubVelocity > 0.008 ||
        smotherSteamEnergy > 0.003;
      if (!hasActivity) {
        return;
      }
      if (!wakeIfIdleSuspended()) {
        return;
      }
    }

    if (ctx.state !== "running" || !continuousGraphActive) {
      return;
    }

    const now = ctx.currentTime;
    const stamp = nowMs();
    const dtSec =
      lastContinuousMs > 0
        ? Math.min(0.15, Math.max(0.001, (stamp - lastContinuousMs) / 1000))
        : 1 / 60;
    lastContinuousMs = stamp;

    // Smoothly decay interactive scrubber velocities when dragging pauses
    if (liveArmScrubVelocity > 0) {
      liveArmScrubVelocity *= Math.exp(-dtSec * 12);
      if (liveArmScrubVelocity < 0.003) {
        liveArmScrubVelocity = 0;
      }
    }
    if (liveExplodeScrubVelocity > 0) {
      liveExplodeScrubVelocity *= Math.exp(-dtSec * 13);
      if (liveExplodeScrubVelocity < 0.003) {
        liveExplodeScrubVelocity = 0;
      }
    }

    // 1. Velocity-coupled TT 4WD gearmotor, Ch. 3 disassembly actuator & Ch. 4 brushless arm servo
    const effectiveScrub = Math.max(
      clampedScrub,
      liveArmScrubVelocity,
      liveExplodeScrubVelocity,
    );
    const targetVelocity = Math.max(clampedSpeed, effectiveScrub);
    const scrubMix =
      targetVelocity > 0.001 ? Math.min(1, effectiveScrub / targetVelocity) : 0;
    const armServoMix =
      targetVelocity > 0.001
        ? Math.min(1, liveArmScrubVelocity / targetVelocity)
        : 0;

    // Asymmetric mechanical inertia: brisk torque pick-up, heavier damped coast-down
    const prevSmooth = smoothedMotorVelocity;
    const inertiaRate = targetVelocity >= smoothedMotorVelocity ? 16 : 9.5;
    const alpha = 1 - Math.exp(-dtSec * inertiaRate);
    smoothedMotorVelocity += (targetVelocity - smoothedMotorVelocity) * alpha;
    if (smoothedMotorVelocity < 0.002 && targetVelocity === 0) {
      smoothedMotorVelocity = 0;
    }
    const accelBoost = Math.max(
      0,
      Math.min(1, ((smoothedMotorVelocity - prevSmooth) / dtSec) * 0.24),
    );
    const activeVelocity = Math.max(targetVelocity, smoothedMotorVelocity);

    // 1b. Velocity-paced explode scrubber micro-detent notches (zero-cost when idle)
    //     Tracks live #hw-explode-scrubber position so pitch rises 0% -> 100% smoothly.
    if (clampedScrub > 0.035 && masterInput) {
      scrubNotchAccumulator += clampedScrub * dtSec;
      if (scrubNotchAccumulator >= SCRUB_NOTCH_STEP) {
        scrubNotchAccumulator %= SCRUB_NOTCH_STEP;
        scrubNotchIndex = (scrubNotchIndex + 1) % 8;
        const domPos = readExplodeNormalizedPosition();
        const notchPos = domPos !== null ? domPos : scrubNotchIndex / 7;
        const velAttenuation = 0.6 + Math.min(0.36, clampedScrub * 0.36);
        playMicroDetent(ctx, masterInput, "notch", notchPos, velAttenuation);
      }
    } else if (clampedScrub <= 0.01) {
      scrubNotchAccumulator = 0;
    }

    // 2. Track organic fire-to-dry-smother-to-steam cooling synced to 482°C -> 68°C
    if (!active) {
      smotherSteamEnergy = 0;
      smotherCoolingActive = false;
      thermalCoolNorm = 0;
      prevFireIntensity = 0;
      recentFirePeak = 0;
      smotherWhooshFired = false;
      scrubNotchAccumulator = 0;
    } else {
      if (clampedFire > 0.7) {
        smotherWhooshFired = false;
        smotherCoolingActive = false;
        thermalCoolNorm = 0;
      }
      if (clampedFire > recentFirePeak) {
        recentFirePeak = clampedFire;
      } else {
        recentFirePeak = Math.max(clampedFire, recentFirePeak - dtSec * 0.22);
      }

      const fireDrop = prevFireIntensity - clampedFire;
      if (fireDrop > 0.006 && recentFirePeak > 0.45) {
        // Organic crossfade: flame energy dropping under the 14×14″ fiberglass blanket
        // seeds the 482°C -> 68°C thermal cooling steam hiss bed.
        smotherCoolingActive = true;
        thermalCoolNorm = Math.max(thermalCoolNorm, 1);
        smotherSteamEnergy = Math.min(1, smotherSteamEnergy + fireDrop * 2.35);

        if (
          !smotherWhooshFired &&
          recentFirePeak >= 0.55 &&
          clampedFire < 0.88 &&
          stamp - lastSmotheredBeatAtMs >= SMOTHERED_BEAT_COOLDOWN_MS &&
          masterInput
        ) {
          smotherWhooshFired = true;
          lastSmotheredBeatAtMs = stamp;
          playClothWhoosh(ctx, masterInput);
        }
      } else if (smotherCoolingActive && clampedFire < 0.08) {
        // Sync soft steam-cooling hiss decay directly to 482°C -> 68°C thermal curve
        // (matching POST_DEPLOY_COOLING_TAU_SEC = 1.65s and live #phone-ops-temp / #vision-peak-temp).
        thermalCoolNorm *= Math.exp(-dtSec / COOLING_THERMAL_TAU_SEC);
        const liveTempC = readLivePanTempC(stamp);
        if (liveTempC !== null) {
          const domHeat = Math.min(
            1,
            Math.max(
              0,
              (liveTempC - COOLED_RESIDUAL_TEMP_C) /
                (ACTIVE_FIRE_TEMP_C - COOLED_RESIDUAL_TEMP_C),
            ),
          );
          if (liveTempC < ACTIVE_FIRE_TEMP_C - 2) {
            const syncAlpha = 1 - Math.exp(-dtSec * 6.5);
            thermalCoolNorm += (domHeat - thermalCoolNorm) * syncAlpha;
          }
        }
        if (thermalCoolNorm < 0.0035) {
          thermalCoolNorm = 0;
          smotherCoolingActive = false;
        }
        const steamFollowAlpha = 1 - Math.exp(-dtSec * 3.8);
        smotherSteamEnergy += (thermalCoolNorm - smotherSteamEnergy) * steamFollowAlpha;
        if (smotherSteamEnergy < 0.0025 && thermalCoolNorm === 0) {
          smotherSteamEnergy = 0;
        }
      } else {
        const decayRate = clampedFire > 0.7 ? 4.5 : 1.35;
        smotherSteamEnergy *= Math.exp(-dtSec * decayRate);
        if (smotherSteamEnergy < 0.0025) {
          smotherSteamEnergy = 0;
        }
      }

      prevFireIntensity = clampedFire;
    }

    const fireActive = active && clampedFire > 0.06;
    const normalizedFire = fireActive
      ? Math.min(1, (clampedFire - 0.06) / 0.94)
      : 0;

    // Skip redundant AudioParam scheduling once all continuous beds have settled silent,
    // ramping asymptotically-decaying targets cleanly to exact 0.0 over 20 ms (>= 15 ms)
    // and arming idle auto-suspend so quiet scenes consume zero audio-thread CPU.
    const isAllSilent =
      activeVelocity <= 0.005 &&
      normalizedFire === 0 &&
      smotherSteamEnergy <= 0.0025;
    if (isAllSilent) {
      if (continuousSilentSettled) {
        scheduleIdleSuspendCheck();
        return;
      }
      if (silenceSinceMs === 0) {
        silenceSinceMs = stamp;
      } else if ((stamp - silenceSinceMs) / 1000 >= SILENCE_SNAP_DELAY_SEC) {
        rampGainExponential(motorGain?.gain, 0, now, 0.02);
        rampGainExponential(fireCrackleGain?.gain, 0, now, 0.02);
        rampGainExponential(fireBedGain?.gain, 0, now, 0.02);
        rampGainExponential(steamBedGain?.gain, 0, now, 0.02);
        continuousSilentSettled = true;
        scheduleIdleSuspendCheck();
        return;
      }
    } else {
      clearIdleSuspendTimer();
      abortIdleSuspendFadeIfNeeded();
      silenceSinceMs = 0;
      continuousSilentSettled = false;
    }

    if (motorGain && motorOscPrimary && motorOscHarmonic && motorFilter) {
      const targetMotorGain =
        activeVelocity > 0.008
          ? 0.003 +
            activeVelocity *
              (0.021 - scrubMix * 0.0042 + armServoMix * 0.0028)
          : 0;

      // Wheel drive sits in low TT gearbox fundamental (68..164 Hz);
      // Ch. 3 disassembly glides into damped stepper harmonics (146..348 Hz);
      // Ch. 4 blanket-arm scrub tracks velocity-coupled brushless commutation (156..438 Hz)
      const driveBaseHz = 68 + clampedSpeed * 96;
      const explodeBaseHz = 146 + effectiveScrub * 202;
      const armBrushlessHz = 156 + Math.pow(activeVelocity, 0.92) * 282;
      const scrubBaseHz =
        explodeBaseHz * (1 - armServoMix) + armBrushlessHz * armServoMix;
      const baseFreq = driveBaseHz * (1 - scrubMix) + scrubBaseHz * scrubMix;

      // Brushless 3-phase / micro-step harmonic ratio (~3.01x during scrub) vs planetary 2.012x on wheels
      const harmonicRatio =
        2.012 + scrubMix * 0.998 + armServoMix * 0.48 + accelBoost * 0.024;
      const cutoff =
        (178 + activeVelocity * 282) * (1 - scrubMix) +
        (365 + activeVelocity * 620 + armServoMix * 340) * scrubMix +
        accelBoost * 145;
      const formantHz =
        365 + activeVelocity * 365 + scrubMix * 235 + armServoMix * 260;

      motorGain.gain.setTargetAtTime(targetMotorGain, now, 0.044);
      motorOscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.046);
      motorOscHarmonic.frequency.setTargetAtTime(baseFreq * harmonicRatio, now, 0.046);
      motorPrimaryMix?.gain.setTargetAtTime(0.64 - scrubMix * 0.14, now, 0.055);
      motorHarmonicMix?.gain.setTargetAtTime(0.36 + scrubMix * 0.14, now, 0.055);
      motorFilter.frequency.setTargetAtTime(cutoff, now, 0.052);
      motorFilter.Q.setTargetAtTime(
        1.35 + accelBoost * 0.72 + scrubMix * 0.25 + armServoMix * 0.22,
        now,
        0.055,
      );
      motorFormant?.frequency.setTargetAtTime(formantHz, now, 0.06);
      setFilterGainSafe(
        motorFormant,
        3.0 + activeVelocity * 2.8 + scrubMix * 1.4 + armServoMix * 0.9,
        now,
        0.06,
      );
    }

    // Gentle non-repeating organic thermal breath so steady skillet grease sizzle feels alive
    const shimmer =
      1 +
      Math.sin(now * 2.13) * 0.038 +
      Math.sin(now * 5.71) * 0.021 +
      Math.sin(now * 11.3) * 0.01;
    const steamBreath =
      1 + Math.sin(now * 1.37) * 0.048 + Math.sin(now * 3.41) * 0.022;

    // 3. Restrained Ch. 4 cast-iron skillet crackle & warm thermal bed
    //    True equal-power (cos / sin) crossfade under the woven fiberglass blanket
    //    into the cooling steam hiss bed so RMS acoustic energy never dips or steps.
    const xfadeAngle = Math.min(1, Math.max(0, smotherSteamEnergy)) * Math.PI * 0.5;
    const fireCos = Math.cos(xfadeAngle);
    const steamSin = Math.sin(xfadeAngle);
    const smotherAbsorption = 0.56 + 0.44 * fireCos;
    const crackleXfade = Math.max(0.18, fireCos);
    const bedXfade = Math.max(0.22, fireCos);

    if (fireCrackleGain && fireCrackleLowpass) {
      const crackleLevel =
        normalizedFire > 0
          ? (0.0028 + Math.pow(normalizedFire, 1.18) * 0.022) * crackleXfade
          : 0;
      // Closing the low-pass filter smoothly along the cosine curve mimics woven
      // fiberglass absorbing high-frequency grease sizzle as it seals the skillet.
      const crackleCutoff =
        (610 + normalizedFire * 2180) * smotherAbsorption * shimmer;
      fireCrackleGain.gain.setTargetAtTime(crackleLevel, now, 0.072);
      fireCrackleLowpass.frequency.setTargetAtTime(
        Math.max(410, crackleCutoff),
        now,
        0.078,
      );
      fireCrackleLowpass.Q.setTargetAtTime(
        0.66 + normalizedFire * 0.26 * smotherAbsorption,
        now,
        0.08,
      );
      fireCrackleHighpass?.frequency.setTargetAtTime(
        280 + normalizedFire * 90 * smotherAbsorption,
        now,
        0.09,
      );
    }

    if (fireBedGain && fireBedFilter) {
      const bedLevel =
        normalizedFire > 0
          ? (0.0024 + normalizedFire * 0.011) * bedXfade
          : 0;
      const bedCutoff = (200 + normalizedFire * 330) * smotherAbsorption * shimmer;
      fireBedGain.gain.setTargetAtTime(bedLevel, now, 0.105);
      fireBedFilter.frequency.setTargetAtTime(Math.max(145, bedCutoff), now, 0.095);
    }

    // 4. Soft receding cooling steam hiss bed (synced smoothly to 482°C -> 68°C pan decay)
    if (steamBedGain && steamBedFilter) {
      const steamLevel =
        smotherSteamEnergy > 0.0025
          ? 0.0014 + Math.pow(steamSin, 1.08) * 0.029
          : 0;
      // Initial blanket-contact flash-off opens toward ~2.22 kHz at 482°C; residual cooling
      // vapor settles organically downward toward ~720 Hz as the cast-iron pan cools to 68°C.
      const steamCenterHz = (720 + steamSin * 1500) * steamBreath;
      steamBedGain.gain.setTargetAtTime(steamLevel, now, 0.075);
      steamBedFilter.frequency.setTargetAtTime(steamCenterHz, now, 0.095);
      steamBedFilter.Q.setTargetAtTime(
        1.24 - steamSin * 0.34,
        now,
        0.1,
      );
      steamBedWarmLp?.frequency.setTargetAtTime(
        (1420 + steamSin * 2520) * steamBreath,
        now,
        0.1,
      );
    }
  };

  const playChime = (kind: FoleyChimeKind): void => {
    if (!enabled || disposed || !ctx || !masterGain || !masterInput || isDocumentHidden()) {
      return;
    }
    if (ctx.state === "closed") {
      return;
    }
    // Always execute E-Stop cancellation synchronously even if context is waking from idle
    if (kind === "estop") {
      clearBlanketDropTimer();
      if (activeServoVoice) {
        activeServoVoice.stop(false);
        activeServoVoice = null;
      }
      lastServoChimeAtMs = -Infinity;
      lastArmSwingBeatAtMs = -Infinity;
      smoothedMotorVelocity = 0;
      liveArmScrubVelocity = 0;
      liveExplodeScrubVelocity = 0;
      scrubNotchAccumulator = 0;
      if (motorGain && ctx.state === "running") {
        rampGainExponential(motorGain.gain, 0, ctx.currentTime, 0.018);
      }
    }

    runWhenAudioRunning((audio, output) => {
      const now = audio.currentTime;
      dispatchChimeVoice(audio, output, now, kind);
    }, true);
  };

  const dispatchChimeVoice = (
    audio: AudioContext,
    output: AudioNode,
    now: number,
    kind: FoleyChimeKind,
  ): void => {
    switch (kind) {
      case "detent": {
        playMicroDetent(audio, output, "stage", 0.5, 1);
        break;
      }

      case "notch": {
        playMicroDetent(audio, output, "notch", 0.5, 1);
        break;
      }

      case "confirm": {
        // Restrained human-confirmation industrial safety-interlock relay click:
        // 1) Low-Q silver-contact armature closure (0 ms) + gold contact seat (+8 ms)
        // 2) Weighted PCB/DIN relay coil magnetic pull-in thump (0 ms)
        // 3) Quiet, deeply damped studio-instrument status resonance (never an arcade beep)
        const { busGain, sources, nodes, finalize } = createManagedVoice(
          audio,
          output,
          now,
          0.024,
        );

        const toneFilter = audio.createBiquadFilter();
        toneFilter.type = "lowpass";
        toneFilter.frequency.setValueAtTime(1350, now);
        toneFilter.Q.setValueAtTime(0.62, now);
        toneFilter.connect(busGain);
        nodes.push(toneFilter);

        // Mechanical relay armature click + secondary contact-seat settle (low-Q)
        if (whiteNoiseBuffer) {
          const relaySrc = audio.createBufferSource();
          relaySrc.buffer = whiteNoiseBuffer;
          relaySrc.loop = true;

          const relayHp = audio.createBiquadFilter();
          relayHp.type = "highpass";
          relayHp.frequency.setValueAtTime(1650, now);

          const relayBp = audio.createBiquadFilter();
          relayBp.type = "bandpass";
          relayBp.frequency.setValueAtTime(2850, now);
          relayBp.frequency.exponentialRampToValueAtTime(1800, now + 0.016);
          relayBp.Q.setValueAtTime(2.0, now);

          const relayGain = audio.createGain();
          relayGain.gain.setValueAtTime(0, now);
          relayGain.gain.linearRampToValueAtTime(0.048, now + 0.0022);
          relayGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.0165);
          const relayStopAt = finishZeroTail(relayGain.gain, now + 0.0165);

          relaySrc.connect(relayHp);
          relayHp.connect(relayBp);
          relayBp.connect(relayGain);
          relayGain.connect(busGain);
          relaySrc.start(now, Math.random() * 1.1);
          relaySrc.stop(relayStopAt);
          sources.push(relaySrc);
          nodes.push(relayHp, relayBp, relayGain);

          const seatStart = now + 0.008;
          const seatSrc = audio.createBufferSource();
          seatSrc.buffer = whiteNoiseBuffer;
          seatSrc.loop = true;

          const seatBp = audio.createBiquadFilter();
          seatBp.type = "bandpass";
          seatBp.frequency.setValueAtTime(1720, seatStart);
          seatBp.Q.setValueAtTime(1.9, seatStart);

          const seatGain = audio.createGain();
          seatGain.gain.setValueAtTime(0, seatStart);
          seatGain.gain.linearRampToValueAtTime(0.024, seatStart + 0.0024);
          seatGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, seatStart + 0.0155);
          const seatStopAt = finishZeroTail(seatGain.gain, seatStart + 0.0155);

          seatSrc.connect(seatBp);
          seatBp.connect(seatGain);
          seatGain.connect(busGain);
          seatSrc.start(seatStart, Math.random() * 1.1);
          seatSrc.stop(seatStopAt);
          sources.push(seatSrc);
          nodes.push(seatBp, seatGain);
        }

        // Weighted PCB/DIN relay coil magnetic pull-in body thump
        const coilOsc = audio.createOscillator();
        const coilLp = audio.createBiquadFilter();
        const coilGain = audio.createGain();
        coilOsc.type = "sine";
        coilOsc.frequency.setValueAtTime(245, now);
        coilOsc.frequency.exponentialRampToValueAtTime(96, now + 0.019);

        coilLp.type = "lowpass";
        coilLp.frequency.setValueAtTime(520, now);
        coilLp.Q.setValueAtTime(0.7, now);

        coilGain.gain.setValueAtTime(0, now);
        coilGain.gain.linearRampToValueAtTime(0.032, now + 0.0026);
        coilGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.021);
        const coilStopAt = finishZeroTail(coilGain.gain, now + 0.021);

        coilOsc.connect(coilLp);
        coilLp.connect(coilGain);
        coilGain.connect(busGain);
        coilOsc.start(now);
        coilOsc.stop(coilStopAt);
        sources.push(coilOsc);
        nodes.push(coilLp, coilGain);

        // Deeply damped precision-instrument confirmation pulse (quiet warm fifth)
        const confirmStart = now + 0.014;
        const confirmEnd = confirmStart + 0.135;
        const rootOsc = audio.createOscillator();
        const fifthOsc = audio.createOscillator();
        const fifthGain = audio.createGain();
        const confirmGain = audio.createGain();

        rootOsc.type = "sine";
        rootOsc.frequency.setValueAtTime(440.0, confirmStart);
        fifthOsc.type = "sine";
        fifthOsc.frequency.setValueAtTime(659.25, confirmStart);
        fifthGain.gain.setValueAtTime(0.42, confirmStart);

        confirmGain.gain.setValueAtTime(0, confirmStart);
        confirmGain.gain.linearRampToValueAtTime(0.022, confirmStart + 0.016);
        confirmGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, confirmEnd);
        const confirmStopAt = finishZeroTail(confirmGain.gain, confirmEnd);

        rootOsc.connect(confirmGain);
        fifthOsc.connect(fifthGain);
        fifthGain.connect(confirmGain);
        confirmGain.connect(toneFilter);

        rootOsc.start(confirmStart);
        fifthOsc.start(confirmStart);
        rootOsc.stop(confirmStopAt);
        fifthOsc.stop(confirmStopAt);
        sources.push(rootOsc, fifthOsc);
        nodes.push(fifthGain, confirmGain);

        finalize(0.22);
        break;
      }

      case "hold": {
        // Understated standby / Hold detent: low-Q tactile switch tick followed by
        // a calm damped downward mechanical release resonance (blanket stays stowed)
        const { busGain, sources, nodes, finalize } = createManagedVoice(
          audio,
          output,
          now,
          0.024,
        );

        const holdLp = audio.createBiquadFilter();
        holdLp.type = "lowpass";
        holdLp.frequency.setValueAtTime(1250, now);
        holdLp.Q.setValueAtTime(0.65, now);
        holdLp.connect(busGain);
        nodes.push(holdLp);

        if (whiteNoiseBuffer) {
          const tickSrc = audio.createBufferSource();
          tickSrc.buffer = whiteNoiseBuffer;
          tickSrc.loop = true;

          const tickBp = audio.createBiquadFilter();
          tickBp.type = "bandpass";
          tickBp.frequency.setValueAtTime(1780, now);
          tickBp.Q.setValueAtTime(1.85, now);

          const tickGain = audio.createGain();
          tickGain.gain.setValueAtTime(0, now);
          tickGain.gain.linearRampToValueAtTime(0.028, now + 0.0022);
          tickGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.016);
          const tickStopAt = finishZeroTail(tickGain.gain, now + 0.016);

          tickSrc.connect(tickBp);
          tickBp.connect(tickGain);
          tickGain.connect(busGain);
          tickSrc.start(now, Math.random() * 1.1);
          tickSrc.stop(tickStopAt);
          sources.push(tickSrc);
          nodes.push(tickBp, tickGain);
        }

        const releaseStart = now + 0.014;
        const releaseEnd = releaseStart + 0.15;
        const bodyOsc = audio.createOscillator();
        const subOsc = audio.createOscillator();
        const subGain = audio.createGain();
        const releaseGain = audio.createGain();

        bodyOsc.type = "sine";
        bodyOsc.frequency.setValueAtTime(392.0, releaseStart);
        bodyOsc.frequency.exponentialRampToValueAtTime(293.66, releaseStart + 0.11);

        subOsc.type = "sine";
        subOsc.frequency.setValueAtTime(196.0, releaseStart);
        subOsc.frequency.exponentialRampToValueAtTime(146.83, releaseStart + 0.11);
        subGain.gain.setValueAtTime(0.35, releaseStart);

        releaseGain.gain.setValueAtTime(0, releaseStart);
        releaseGain.gain.linearRampToValueAtTime(0.024, releaseStart + 0.016);
        releaseGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, releaseEnd);
        const releaseStopAt = finishZeroTail(releaseGain.gain, releaseEnd);

        bodyOsc.connect(releaseGain);
        subOsc.connect(subGain);
        subGain.connect(releaseGain);
        releaseGain.connect(holdLp);

        bodyOsc.start(releaseStart);
        subOsc.start(releaseStart);
        bodyOsc.stop(releaseStopAt);
        subOsc.stop(releaseStopAt);
        sources.push(bodyOsc, subOsc);
        nodes.push(subGain, releaseGain);

        finalize(0.24);
        break;
      }

      case "alert": {
        // Calm subtle 2-pulse laboratory-instrument thermal telemetry notice (D5)
        const { busGain, sources, nodes, finalize } = createManagedVoice(
          audio,
          output,
          now,
          0.024,
        );

        const alertLp = audio.createBiquadFilter();
        alertLp.type = "lowpass";
        alertLp.frequency.setValueAtTime(1480, now);
        alertLp.Q.setValueAtTime(0.65, now);
        alertLp.connect(busGain);
        nodes.push(alertLp);

        const pulses = [0, 0.19];

        for (const offset of pulses) {
          const start = now + offset;
          const end = start + 0.145;
          const osc = audio.createOscillator();
          const overtone = audio.createOscillator();
          const overtoneGain = audio.createGain();
          const gain = audio.createGain();

          osc.type = "sine";
          osc.frequency.setValueAtTime(587.33, start);
          overtone.type = "sine";
          overtone.frequency.setValueAtTime(881.0, start);
          overtoneGain.gain.setValueAtTime(0.12, start);

          gain.gain.setValueAtTime(0, start);
          gain.gain.linearRampToValueAtTime(0.032, start + 0.018);
          gain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, end);
          const stopAt = finishZeroTail(gain.gain, end);

          osc.connect(gain);
          overtone.connect(overtoneGain);
          overtoneGain.connect(gain);
          gain.connect(alertLp);

          osc.start(start);
          overtone.start(start);
          osc.stop(stopAt);
          overtone.stop(stopAt);
          sources.push(osc, overtone);
          nodes.push(overtoneGain, gain);
        }
        finalize(0.4);
        break;
      }

      case "estop": {
        // Ensure any in-progress arm servo & scheduled blanket drop are halted cleanly
        clearBlanketDropTimer();
        if (activeServoVoice) {
          activeServoVoice.stop(false);
          activeServoVoice = null;
        }
        smoothedMotorVelocity = 0;
        liveArmScrubVelocity = 0;
        liveExplodeScrubVelocity = 0;
        scrubNotchAccumulator = 0;
        if (motorGain) {
          rampGainExponential(motorGain.gain, 0, now, 0.018);
        }

        // Clean, authoritative low-frequency IEC 60947-5-5 NC E-Stop + DIN safety
        // relay contactor dropout thunk (exact 2 buffer sources + 2 oscillators):
        // 1) Tight low-Q positive-opening NC switch contact break (0 ms)
        // 2) Weighted DIN-rail safety contactor enclosure dropout cavity (+12 ms)
        // 3) Authoritative low-frequency bezel & solenoid armature thunk (0 ms)
        // 4) Heavy secondary low-frequency safety relay contactor seat thunk (+12 ms)
        const { busGain, sources, nodes, finalize } = createManagedVoice(
          audio,
          output,
          now,
          0.02,
        );

        // Layer 1: Tight, restrained positive-opening NC switch contact break
        if (whiteNoiseBuffer) {
          const snapSrc = audio.createBufferSource();
          snapSrc.buffer = whiteNoiseBuffer;
          snapSrc.loop = true;

          const snapHp = audio.createBiquadFilter();
          snapHp.type = "highpass";
          snapHp.frequency.setValueAtTime(1400, now);

          const snapBp = audio.createBiquadFilter();
          snapBp.type = "bandpass";
          snapBp.frequency.setValueAtTime(2600, now);
          snapBp.frequency.exponentialRampToValueAtTime(1350, now + 0.015);
          snapBp.Q.setValueAtTime(1.7, now);

          const snapWarmLp = audio.createBiquadFilter();
          snapWarmLp.type = "lowpass";
          snapWarmLp.frequency.setValueAtTime(2200, now);
          snapWarmLp.Q.setValueAtTime(0.65, now);

          const snapGain = audio.createGain();
          snapGain.gain.setValueAtTime(0, now);
          snapGain.gain.linearRampToValueAtTime(0.092, now + 0.0022);
          snapGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.017);
          const snapStopAt = finishZeroTail(snapGain.gain, now + 0.017);

          snapSrc.connect(snapHp);
          snapHp.connect(snapBp);
          snapBp.connect(snapWarmLp);
          snapWarmLp.connect(snapGain);
          snapGain.connect(busGain);
          snapSrc.start(now, Math.random() * 1.1);
          snapSrc.stop(snapStopAt);
          sources.push(snapSrc);
          nodes.push(snapHp, snapBp, snapWarmLp, snapGain);
        }

        // Layer 2: Weighted DIN-rail safety contactor enclosure dropout cavity (+12 ms)
        const latchBuffer = pinkNoiseBuffer ?? whiteNoiseBuffer;
        if (latchBuffer) {
          const latchStart = now + 0.012;
          const latchSrc = audio.createBufferSource();
          latchSrc.buffer = latchBuffer;
          latchSrc.loop = true;

          const latchHp = audio.createBiquadFilter();
          latchHp.type = "highpass";
          latchHp.frequency.setValueAtTime(160, latchStart);

          const latchBp = audio.createBiquadFilter();
          latchBp.type = "bandpass";
          latchBp.frequency.setValueAtTime(980, latchStart);
          latchBp.frequency.exponentialRampToValueAtTime(380, latchStart + 0.038);
          latchBp.Q.setValueAtTime(1.65, latchStart);

          const latchWarmLp = audio.createBiquadFilter();
          latchWarmLp.type = "lowpass";
          latchWarmLp.frequency.setValueAtTime(1550, latchStart);
          latchWarmLp.Q.setValueAtTime(0.7, latchStart);

          const latchGain = audio.createGain();
          latchGain.gain.setValueAtTime(0, latchStart);
          latchGain.gain.linearRampToValueAtTime(0.118, latchStart + 0.0028);
          latchGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, latchStart + 0.042);
          const latchStopAt = finishZeroTail(latchGain.gain, latchStart + 0.042);

          latchSrc.connect(latchHp);
          latchHp.connect(latchBp);
          latchBp.connect(latchWarmLp);
          latchWarmLp.connect(latchGain);
          latchGain.connect(busGain);
          latchSrc.start(latchStart, Math.random() * 1.1);
          latchSrc.stop(latchStopAt);
          sources.push(latchSrc);
          nodes.push(latchHp, latchBp, latchWarmLp, latchGain);
        }

        // Layer 3: Authoritative low-frequency bezel & solenoid armature thunk (0 ms)
        const thud = audio.createOscillator();
        const thudFilter = audio.createBiquadFilter();
        const thudGain = audio.createGain();

        thud.type = "triangle";
        thud.frequency.setValueAtTime(168, now + 0.001);
        thud.frequency.exponentialRampToValueAtTime(74, now + 0.015);
        thud.frequency.exponentialRampToValueAtTime(42, now + 0.084);

        thudFilter.type = "lowpass";
        thudFilter.frequency.setValueAtTime(340, now);
        thudFilter.frequency.exponentialRampToValueAtTime(145, now + 0.095);
        thudFilter.Q.setValueAtTime(1.25, now);

        thudGain.gain.setValueAtTime(0, now);
        thudGain.gain.linearRampToValueAtTime(0.21, now + 0.0032);
        thudGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.118);
        const thudStopAt = finishZeroTail(thudGain.gain, now + 0.118);

        thud.connect(thudFilter);
        thudFilter.connect(thudGain);
        thudGain.connect(busGain);
        thud.start(now);
        thud.stop(thudStopAt);
        sources.push(thud);
        nodes.push(thudFilter, thudGain);

        // Layer 4: Secondary low-frequency safety contactor coil seat thunk (+12 ms)
        const relayStart = now + 0.012;
        const relaySub = audio.createOscillator();
        const relaySubLp = audio.createBiquadFilter();
        const relaySubGain = audio.createGain();
        relaySub.type = "sine";
        relaySub.frequency.setValueAtTime(132, relayStart);
        relaySub.frequency.exponentialRampToValueAtTime(52, relayStart + 0.064);

        relaySubLp.type = "lowpass";
        relaySubLp.frequency.setValueAtTime(260, relayStart);
        relaySubLp.Q.setValueAtTime(0.85, relayStart);

        relaySubGain.gain.setValueAtTime(0, relayStart);
        relaySubGain.gain.linearRampToValueAtTime(0.135, relayStart + 0.0035);
        relaySubGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, relayStart + 0.078);
        const relaySubStopAt = finishZeroTail(relaySubGain.gain, relayStart + 0.078);

        relaySub.connect(relaySubLp);
        relaySubLp.connect(relaySubGain);
        relaySubGain.connect(busGain);
        relaySub.start(relayStart);
        relaySub.stop(relaySubStopAt);
        sources.push(relaySub);
        nodes.push(relaySubLp, relaySubGain);

        finalize(0.165);
        break;
      }

      case "cloth": {
        playClothWhoosh(audio, output);
        break;
      }

      case "steam": {
        // Delicate receding dual-band cooling steam hiss (warm pink vapor body + silky
        // upper flash) synced seamlessly into the 482°C -> 68°C cooling steam bed.
        if (!pinkNoiseBuffer && !whiteNoiseBuffer) {
          break;
        }
        const stamp = nowMs();
        if (stamp - lastSteamChimeAtMs < STEAM_CHIME_COOLDOWN_MS) {
          break;
        }
        lastSteamChimeAtMs = stamp;
        const postSealBlend = stamp - lastClothWhooshAtMs < 1100;
        const gainScale = postSealBlend ? 0.7 : 1.0;
        const bodyAttack = postSealBlend ? 0.13 : 0.095;
        const airAttack = postSealBlend ? 0.082 : 0.056;

        // Seed continuous cooling tail if pan is already extinguished (e.g. non-WebGL fallback)
        if (prevFireIntensity <= 0.06) {
          smotherCoolingActive = true;
          thermalCoolNorm = Math.max(thermalCoolNorm, 0.78);
          smotherSteamEnergy = Math.max(smotherSteamEnergy, 0.62);
        }

        const { busGain, sources, nodes, finalize } = createManagedVoice(
          audio,
          output,
          now,
          0.038,
        );

        // Warm receding cooling vapor body (pink noise sweeping 1820 -> 480 Hz over 1.85s)
        if (pinkNoiseBuffer) {
          const bodySrc = audio.createBufferSource();
          bodySrc.buffer = pinkNoiseBuffer;
          bodySrc.loop = true;

          const bodyFilter = audio.createBiquadFilter();
          bodyFilter.type = "bandpass";
          bodyFilter.frequency.setValueAtTime(1820, now);
          bodyFilter.frequency.exponentialRampToValueAtTime(1020, now + 0.65);
          bodyFilter.frequency.exponentialRampToValueAtTime(480, now + 1.82);
          bodyFilter.Q.setValueAtTime(0.92, now);

          const bodyWarmLp = audio.createBiquadFilter();
          bodyWarmLp.type = "lowpass";
          bodyWarmLp.frequency.setValueAtTime(3450, now);
          bodyWarmLp.frequency.exponentialRampToValueAtTime(1140, now + 1.82);
          bodyWarmLp.Q.setValueAtTime(0.62, now);

          const bodyGain = audio.createGain();
          bodyGain.gain.setValueAtTime(0, now);
          bodyGain.gain.linearRampToValueAtTime(0.05 * gainScale, now + bodyAttack);
          bodyGain.gain.exponentialRampToValueAtTime(0.018 * gainScale, now + 0.78);
          bodyGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 1.85);
          const bodyStopAt = finishZeroTail(bodyGain.gain, now + 1.85);

          bodySrc.connect(bodyFilter);
          bodyFilter.connect(bodyWarmLp);
          bodyWarmLp.connect(bodyGain);
          bodyGain.connect(busGain);

          bodySrc.start(now, Math.random() * 1.4);
          bodySrc.stop(bodyStopAt);
          sources.push(bodySrc);
          nodes.push(bodyFilter, bodyWarmLp, bodyGain);
        }

        // Delicate upper flash-off vapor shimmer (muffled white noise cooling smoothly)
        if (whiteNoiseBuffer) {
          const airSrc = audio.createBufferSource();
          airSrc.buffer = whiteNoiseBuffer;
          airSrc.loop = true;

          const airFilter = audio.createBiquadFilter();
          airFilter.type = "bandpass";
          airFilter.frequency.setValueAtTime(2850, now);
          airFilter.frequency.exponentialRampToValueAtTime(1040, now + 1.0);
          airFilter.Q.setValueAtTime(1.3, now);

          const airWarmLp = audio.createBiquadFilter();
          airWarmLp.type = "lowpass";
          airWarmLp.frequency.setValueAtTime(3800, now);
          airWarmLp.frequency.exponentialRampToValueAtTime(1450, now + 1.0);
          airWarmLp.Q.setValueAtTime(0.65, now);

          const airGain = audio.createGain();
          airGain.gain.setValueAtTime(0, now);
          airGain.gain.linearRampToValueAtTime(0.0185 * gainScale, now + airAttack);
          airGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 1.02);
          const airStopAt = finishZeroTail(airGain.gain, now + 1.02);

          airSrc.connect(airFilter);
          airFilter.connect(airWarmLp);
          airWarmLp.connect(airGain);
          airGain.connect(busGain);

          airSrc.start(now, Math.random() * 1.1);
          airSrc.stop(airStopAt);
          sources.push(airSrc);
          nodes.push(airFilter, airWarmLp, airGain);
        }
        finalize(1.94);
        break;
      }

      case "servo": {
        const stamp = nowMs();
        if (stamp - lastServoChimeAtMs < SERVO_CHIME_COOLDOWN_MS) {
          break;
        }
        lastServoChimeAtMs = stamp;
        playServoSweepVoice(audio, output, now, true);
        break;
      }

      case "servo_retract": {
        const stamp = nowMs();
        if (stamp - lastServoRetractChimeAtMs < SERVO_RETRACT_CHIME_COOLDOWN_MS) {
          break;
        }
        lastServoRetractChimeAtMs = stamp;
        // Dedicated velocity-coupled brushless blanket-arm retraction sweep back to stowed cradle
        clearBlanketDropTimer();
        if (activeServoVoice) {
          activeServoVoice.stop(false);
          activeServoVoice = null;
        }

        const dur = SERVO_RETRACT_DURATION_SEC;
        let retractVoiceRef: ManagedVoice | null = null;
        const { busGain: retractBus, sources, nodes, voice, finalize } =
          createManagedVoice(audio, output, now, 0.022, () => {
            if (activeServoVoice === retractVoiceRef) {
              activeServoVoice = null;
            }
          });
        retractVoiceRef = voice;
        activeServoVoice = voice;

        // Unloaded zero-standstill spin-up -> smooth velocity-coupled PID return glide
        const stator = audio.createOscillator();
        stator.type = "sawtooth";
        stator.frequency.setValueAtTime(148, now);
        stator.frequency.exponentialRampToValueAtTime(386, now + dur * 0.24);
        stator.frequency.exponentialRampToValueAtTime(295, now + dur * 0.56);
        stator.frequency.exponentialRampToValueAtTime(112, now + dur - 0.02);

        const sub = audio.createOscillator();
        sub.type = "triangle";
        sub.frequency.setValueAtTime(74.7, now);
        sub.frequency.exponentialRampToValueAtTime(194.7, now + dur * 0.24);
        sub.frequency.exponentialRampToValueAtTime(148.8, now + dur * 0.56);
        sub.frequency.exponentialRampToValueAtTime(56.5, now + dur - 0.02);

        const subMix = audio.createGain();
        subMix.gain.setValueAtTime(0.58, now);

        const pwm = audio.createOscillator();
        pwm.type = "sine";
        pwm.frequency.setValueAtTime(1560, now);
        pwm.frequency.exponentialRampToValueAtTime(2640, now + dur * 0.24);
        pwm.frequency.exponentialRampToValueAtTime(2040, now + dur * 0.56);
        pwm.frequency.exponentialRampToValueAtTime(1140, now + dur - 0.02);

        const pwmBp = audio.createBiquadFilter();
        pwmBp.type = "bandpass";
        pwmBp.frequency.setValueAtTime(1620, now);
        pwmBp.frequency.exponentialRampToValueAtTime(2600, now + dur * 0.24);
        pwmBp.frequency.exponentialRampToValueAtTime(1180, now + dur);
        pwmBp.Q.setValueAtTime(2.55, now);

        const pwmWarmLp = audio.createBiquadFilter();
        pwmWarmLp.type = "lowpass";
        pwmWarmLp.frequency.setValueAtTime(3600, now);
        pwmWarmLp.frequency.exponentialRampToValueAtTime(1540, now + dur);
        pwmWarmLp.Q.setValueAtTime(0.62, now);

        const pwmMix = audio.createGain();
        pwmMix.gain.setValueAtTime(0.06, now);
        pwmMix.gain.linearRampToValueAtTime(0.21, now + dur * 0.24);
        pwmMix.gain.exponentialRampToValueAtTime(0.05, now + dur - 0.02);

        const retractHp = audio.createBiquadFilter();
        retractHp.type = "highpass";
        retractHp.frequency.setValueAtTime(64, now);

        const retractBp = audio.createBiquadFilter();
        retractBp.type = "bandpass";
        retractBp.frequency.setValueAtTime(490, now);
        retractBp.frequency.exponentialRampToValueAtTime(920, now + dur * 0.24);
        retractBp.frequency.exponentialRampToValueAtTime(330, now + dur);
        retractBp.Q.setValueAtTime(1.62, now);

        const retractChassisPeak = audio.createBiquadFilter();
        retractChassisPeak.type = "peaking";
        retractChassisPeak.frequency.setValueAtTime(660, now);
        retractChassisPeak.frequency.exponentialRampToValueAtTime(1020, now + dur * 0.24);
        retractChassisPeak.frequency.exponentialRampToValueAtTime(490, now + dur);
        retractChassisPeak.Q.setValueAtTime(1.85, now);
        setFilterGainSafe(retractChassisPeak, 2.0, now);

        const retractLp = audio.createBiquadFilter();
        retractLp.type = "lowpass";
        retractLp.frequency.setValueAtTime(1620, now);
        retractLp.frequency.exponentialRampToValueAtTime(880, now + dur);

        const retractEnv = audio.createGain();
        retractEnv.gain.setValueAtTime(0, now);
        retractEnv.gain.linearRampToValueAtTime(0.019, now + 0.042);
        retractEnv.gain.exponentialRampToValueAtTime(0.0145, now + dur * 0.56);
        retractEnv.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + dur);
        const retractStopAt = finishZeroTail(retractEnv.gain, now + dur);

        stator.connect(retractHp);
        sub.connect(subMix);
        subMix.connect(retractHp);
        retractHp.connect(retractBp);
        retractBp.connect(retractChassisPeak);
        retractChassisPeak.connect(retractLp);
        retractLp.connect(retractEnv);
        pwm.connect(pwmBp);
        pwmBp.connect(pwmWarmLp);
        pwmWarmLp.connect(pwmMix);
        pwmMix.connect(retractEnv);
        retractEnv.connect(retractBus);

        stator.start(now);
        sub.start(now);
        pwm.start(now);
        stator.stop(retractStopAt);
        sub.stop(retractStopAt);
        pwm.stop(retractStopAt);
        sources.push(stator, sub, pwm);
        nodes.push(
          subMix,
          pwmBp,
          pwmWarmLp,
          pwmMix,
          retractHp,
          retractBp,
          retractChassisPeak,
          retractLp,
          retractEnv,
        );

        if (pinkNoiseBuffer) {
          const meshSrc = audio.createBufferSource();
          meshSrc.buffer = pinkNoiseBuffer;
          meshSrc.loop = true;

          const meshFilter = audio.createBiquadFilter();
          meshFilter.type = "bandpass";
          meshFilter.frequency.setValueAtTime(800, now);
          meshFilter.frequency.exponentialRampToValueAtTime(1420, now + dur * 0.24);
          meshFilter.frequency.exponentialRampToValueAtTime(480, now + dur);
          meshFilter.Q.setValueAtTime(2.0, now);

          const meshEnv = audio.createGain();
          meshEnv.gain.setValueAtTime(0, now);
          meshEnv.gain.linearRampToValueAtTime(0.0074, now + 0.022);
          meshEnv.gain.exponentialRampToValueAtTime(0.0054, now + dur * 0.56);
          meshEnv.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + dur);
          const meshStopAt = finishZeroTail(meshEnv.gain, now + dur);

          meshSrc.connect(meshFilter);
          meshFilter.connect(meshEnv);
          meshEnv.connect(retractBus);
          meshSrc.start(now, Math.random() * 1.4);
          meshSrc.stop(meshStopAt);
          sources.push(meshSrc);
          nodes.push(meshFilter, meshEnv);
        }

        // Cushioned elastomer home-cradle settle thump
        const cradleStart = now + dur - 0.045;
        const cradleOsc = audio.createOscillator();
        const cradleLp = audio.createBiquadFilter();
        const cradleGain = audio.createGain();
        cradleOsc.type = "sine";
        cradleOsc.frequency.setValueAtTime(110, cradleStart);
        cradleOsc.frequency.exponentialRampToValueAtTime(44, cradleStart + 0.056);

        cradleLp.type = "lowpass";
        cradleLp.frequency.setValueAtTime(235, cradleStart);

        cradleGain.gain.setValueAtTime(0, cradleStart);
        cradleGain.gain.linearRampToValueAtTime(0.018, cradleStart + 0.016);
        cradleGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, cradleStart + 0.06);
        const cradleStopAt = finishZeroTail(cradleGain.gain, cradleStart + 0.06);

        cradleOsc.connect(cradleLp);
        cradleLp.connect(cradleGain);
        cradleGain.connect(retractBus);
        cradleOsc.start(cradleStart);
        cradleOsc.stop(cradleStopAt);
        sources.push(cradleOsc);
        nodes.push(cradleLp, cradleGain);

        finalize(dur + 0.09);
        break;
      }
    }
  };

  function playServoSweepVoice(
    audio: AudioContext,
    output: AudioNode,
    now: number,
    scheduleBlanketDrop: boolean,
  ): void {
    // Cancel any previous servo sweep cleanly before starting a new deployment arc
    clearBlanketDropTimer();
    if (activeServoVoice) {
      activeServoVoice.stop(false);
      activeServoVoice = null;
    }

    // Realistic velocity-coupled twin brushless servo whine during blanket arm deployment:
    // Tracks the arm's easeInOutCubic S-curve angular velocity (standstill -> acceleration ->
    // peak mid-arc angular speed -> cantilever blanket load droop -> PID brake -> silicone stop).
    const slowMo = isSlowMoActive();
    const dur = slowMo ? 1.95 : SERVO_DURATION_SEC;
    const pitchMul = slowMo ? 0.72 : 1.0;
    const releaseDelayMs = slowMo ? 2050 : SERVO_TO_CLOTH_RELEASE_MS;

    let servoVoiceRef: ManagedVoice | null = null;
    const { busGain: servoBus, sources, nodes, voice, finalize } =
      createManagedVoice(audio, output, now, 0.022, () => {
        if (activeServoVoice === servoVoiceRef) {
          activeServoVoice = null;
        }
      });
    servoVoiceRef = voice;
    activeServoVoice = voice;

    // Left-arm primary brushless servo stator (velocity-coupled S-curve commutation pitch)
    const stator = audio.createOscillator();
    stator.type = "sawtooth";
    stator.frequency.setValueAtTime(136 * pitchMul, now);
    stator.frequency.exponentialRampToValueAtTime(318 * pitchMul, now + dur * 0.15);
    stator.frequency.exponentialRampToValueAtTime(496 * pitchMul, now + dur * 0.37);
    stator.frequency.exponentialRampToValueAtTime(448 * pitchMul, now + dur * 0.58);
    stator.frequency.exponentialRampToValueAtTime(328 * pitchMul, now + dur * 0.74);
    stator.frequency.exponentialRampToValueAtTime(118 * pitchMul, now + dur - 0.022);

    // Right-arm twin brushless planetary reduction harmonic (0.5045x slight mechanical detune)
    // creates authentic dual-actuator gear-train beating under the 14×14″ blanket load
    const sub = audio.createOscillator();
    sub.type = "triangle";
    sub.frequency.setValueAtTime(68.6 * pitchMul, now);
    sub.frequency.exponentialRampToValueAtTime(160.4 * pitchMul, now + dur * 0.15);
    sub.frequency.exponentialRampToValueAtTime(250.2 * pitchMul, now + dur * 0.37);
    sub.frequency.exponentialRampToValueAtTime(226.0 * pitchMul, now + dur * 0.58);
    sub.frequency.exponentialRampToValueAtTime(165.5 * pitchMul, now + dur * 0.74);
    sub.frequency.exponentialRampToValueAtTime(59.5 * pitchMul, now + dur - 0.022);

    const subMix = audio.createGain();
    subMix.gain.setValueAtTime(0.58, now);

    // Velocity-coupled brushless ESC / FOC switching carrier whine (silky, restrained,
    // routed cleanly through tracking bandpass + 4.1 kHz warmth cap into motorEnv)
    const pwm = audio.createOscillator();
    pwm.type = "sine";
    pwm.frequency.setValueAtTime(1680 * pitchMul, now);
    pwm.frequency.exponentialRampToValueAtTime(2440 * pitchMul, now + dur * 0.15);
    pwm.frequency.exponentialRampToValueAtTime(3320 * pitchMul, now + dur * 0.37);
    pwm.frequency.exponentialRampToValueAtTime(2980 * pitchMul, now + dur * 0.58);
    pwm.frequency.exponentialRampToValueAtTime(2260 * pitchMul, now + dur * 0.74);
    pwm.frequency.exponentialRampToValueAtTime(1260 * pitchMul, now + dur - 0.022);

    const pwmBp = audio.createBiquadFilter();
    pwmBp.type = "bandpass";
    pwmBp.frequency.setValueAtTime(1740 * pitchMul, now);
    pwmBp.frequency.exponentialRampToValueAtTime(3280 * pitchMul, now + dur * 0.37);
    pwmBp.frequency.exponentialRampToValueAtTime(2920 * pitchMul, now + dur * 0.58);
    pwmBp.frequency.exponentialRampToValueAtTime(1340 * pitchMul, now + dur);
    pwmBp.Q.setValueAtTime(2.6, now);

    const pwmWarmLp = audio.createBiquadFilter();
    pwmWarmLp.type = "lowpass";
    pwmWarmLp.frequency.setValueAtTime(4100, now);
    pwmWarmLp.frequency.exponentialRampToValueAtTime(1780, now + dur);
    pwmWarmLp.Q.setValueAtTime(0.62, now);

    // Carrier amplitude tracks angular velocity: whispers at standstill, blooms at peak arm speed
    const pwmMix = audio.createGain();
    pwmMix.gain.setValueAtTime(0.08, now);
    pwmMix.gain.linearRampToValueAtTime(0.26, now + dur * 0.35);
    pwmMix.gain.exponentialRampToValueAtTime(0.21, now + dur * 0.62);
    pwmMix.gain.exponentialRampToValueAtTime(0.06, now + dur - 0.02);

    const servoHp = audio.createBiquadFilter();
    servoHp.type = "highpass";
    servoHp.frequency.setValueAtTime(66, now);

    const bracketBp = audio.createBiquadFilter();
    bracketBp.type = "bandpass";
    bracketBp.frequency.setValueAtTime(420 * pitchMul, now);
    bracketBp.frequency.exponentialRampToValueAtTime(1120 * pitchMul, now + dur * 0.37);
    bracketBp.frequency.exponentialRampToValueAtTime(920 * pitchMul, now + dur * 0.62);
    bracketBp.frequency.exponentialRampToValueAtTime(340 * pitchMul, now + dur);
    bracketBp.Q.setValueAtTime(1.68, now);

    // Subtle machined aluminum/ABS bracket formant peak coupled to arm torque
    const servoChassisPeak = audio.createBiquadFilter();
    servoChassisPeak.type = "peaking";
    servoChassisPeak.frequency.setValueAtTime(640 * pitchMul, now);
    servoChassisPeak.frequency.exponentialRampToValueAtTime(1240 * pitchMul, now + dur * 0.37);
    servoChassisPeak.frequency.exponentialRampToValueAtTime(980 * pitchMul, now + dur * 0.62);
    servoChassisPeak.frequency.exponentialRampToValueAtTime(490 * pitchMul, now + dur);
    servoChassisPeak.Q.setValueAtTime(1.88, now);
    setFilterGainSafe(servoChassisPeak, 2.3, now);

    const servoWarmLp = audio.createBiquadFilter();
    servoWarmLp.type = "lowpass";
    servoWarmLp.frequency.setValueAtTime(1960, now);
    servoWarmLp.frequency.exponentialRampToValueAtTime(960, now + dur);

    const motorEnv = audio.createGain();
    motorEnv.gain.setValueAtTime(0, now);
    motorEnv.gain.linearRampToValueAtTime(0.022, now + Math.min(0.055, dur * 0.1));
    motorEnv.gain.linearRampToValueAtTime(0.0255, now + dur * 0.37);
    motorEnv.gain.exponentialRampToValueAtTime(0.021, now + dur * 0.62);
    motorEnv.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + dur);
    const motorStopAt = finishZeroTail(motorEnv.gain, now + dur);

    stator.connect(servoHp);
    sub.connect(subMix);
    subMix.connect(servoHp);
    servoHp.connect(bracketBp);
    bracketBp.connect(servoChassisPeak);
    servoChassisPeak.connect(servoWarmLp);
    servoWarmLp.connect(motorEnv);
    pwm.connect(pwmBp);
    pwmBp.connect(pwmWarmLp);
    pwmWarmLp.connect(pwmMix);
    pwmMix.connect(motorEnv);
    motorEnv.connect(servoBus);

    stator.start(now);
    sub.start(now);
    pwm.start(now);
    stator.stop(motorStopAt);
    sub.stop(motorStopAt);
    pwm.stop(motorStopAt);
    sources.push(stator, sub, pwm);
    nodes.push(
      subMix,
      pwmBp,
      pwmWarmLp,
      pwmMix,
      servoHp,
      bracketBp,
      servoChassisPeak,
      servoWarmLp,
      motorEnv,
    );

    // Metal/Delrin planetary gear-mesh friction texture tracking the same S-curve velocity
    if (pinkNoiseBuffer) {
      const meshSrc = audio.createBufferSource();
      meshSrc.buffer = pinkNoiseBuffer;
      meshSrc.loop = true;

      const meshFilter = audio.createBiquadFilter();
      meshFilter.type = "bandpass";
      meshFilter.frequency.setValueAtTime(720 * pitchMul, now);
      meshFilter.frequency.exponentialRampToValueAtTime(1420 * pitchMul, now + dur * 0.15);
      meshFilter.frequency.exponentialRampToValueAtTime(1920 * pitchMul, now + dur * 0.37);
      meshFilter.frequency.exponentialRampToValueAtTime(1660 * pitchMul, now + dur * 0.58);
      meshFilter.frequency.exponentialRampToValueAtTime(490 * pitchMul, now + dur);
      meshFilter.Q.setValueAtTime(2.05, now);

      const meshEnv = audio.createGain();
      meshEnv.gain.setValueAtTime(0, now);
      meshEnv.gain.linearRampToValueAtTime(0.0082, now + 0.022);
      meshEnv.gain.linearRampToValueAtTime(0.0098, now + dur * 0.37);
      meshEnv.gain.exponentialRampToValueAtTime(0.0068, now + dur * 0.65);
      meshEnv.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + dur);
      const meshStopAt = finishZeroTail(meshEnv.gain, now + dur);

      meshSrc.connect(meshFilter);
      meshFilter.connect(meshEnv);
      meshEnv.connect(servoBus);
      meshSrc.start(now, Math.random() * 1.4);
      meshSrc.stop(meshStopAt);
      sources.push(meshSrc);
      nodes.push(meshFilter, meshEnv);
    }

    // Soft silicone-damped mechanical end-stop settle as twin arms reach release angle
    const stopStart = now + dur - 0.052;
    const stopThump = audio.createOscillator();
    const stopLp = audio.createBiquadFilter();
    const stopGain = audio.createGain();
    stopThump.type = "sine";
    stopThump.frequency.setValueAtTime(118, stopStart);
    stopThump.frequency.exponentialRampToValueAtTime(42, stopStart + 0.062);

    stopLp.type = "lowpass";
    stopLp.frequency.setValueAtTime(240, stopStart);

    stopGain.gain.setValueAtTime(0, stopStart);
    stopGain.gain.linearRampToValueAtTime(0.022, stopStart + 0.016);
    stopGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, stopStart + 0.066);
    const stopEndAt = finishZeroTail(stopGain.gain, stopStart + 0.066);

    stopThump.connect(stopLp);
    stopLp.connect(stopGain);
    stopGain.connect(servoBus);
    stopThump.start(stopStart);
    stopThump.stop(stopEndAt);
    sources.push(stopThump);
    nodes.push(stopLp, stopGain);

    finalize(dur + 0.1);

    if (scheduleBlanketDrop) {
      // Schedule muffled fiberglass blanket release + smother hush as arms reach release.
      // Cancellable immediately on E-Stop, mute, tab hidden, or dispose, and deduplicated
      // with the continuous smothering detector so it never double-fires.
      blanketDropTimerId = setTimeout(() => {
        blanketDropTimerId = null;
        if (
          !enabled ||
          disposed ||
          !ctx ||
          ctx.state !== "running" ||
          !masterInput ||
          isDocumentHidden()
        ) {
          return;
        }
        playClothWhoosh(ctx, masterInput);
      }, releaseDelayMs);
      unrefTimer(blanketDropTimerId);
    }
  }

  function triggerScrollBeat(beat: "arm-swing" | "smothered"): void {
    if (
      !enabled ||
      disposed ||
      !ctx ||
      ctx.state === "closed" ||
      !masterInput ||
      isDocumentHidden()
    ) {
      return;
    }
    const stamp = nowMs();
    if (beat === "arm-swing") {
      if (
        stamp - lastArmSwingBeatAtMs < ARM_SWING_BEAT_COOLDOWN_MS ||
        stamp - lastServoChimeAtMs < SERVO_CHIME_COOLDOWN_MS
      ) {
        return;
      }
      lastArmSwingBeatAtMs = stamp;
      lastServoChimeAtMs = stamp;
      runWhenAudioRunning((audio, output) => {
        playServoSweepVoice(audio, output, audio.currentTime, false);
      }, true);
      return;
    }

    if (
      stamp - lastSmotheredBeatAtMs < SMOTHERED_BEAT_COOLDOWN_MS ||
      stamp - lastClothWhooshAtMs < CLOTH_WHOOSH_DEDUPE_MS
    ) {
      return;
    }
    lastSmotheredBeatAtMs = stamp;
    clearBlanketDropTimer();
    if (activeServoVoice) {
      activeServoVoice.stop(false);
      activeServoVoice = null;
    }
    smotherCoolingActive = true;
    thermalCoolNorm = Math.max(thermalCoolNorm, 1);
    smotherSteamEnergy = Math.max(smotherSteamEnergy, 0.82);
    smotherWhooshFired = true;
    runWhenAudioRunning((audio, output) => {
      playClothWhoosh(audio, output);
    }, true);
  }

  function notifyActionBeat(beat: FoleyActionBeat): void {
    if (!enabled || disposed) {
      return;
    }
    if (beat === lastActionBeat) {
      return;
    }
    lastActionBeat = beat;
    if (beat === "arm-swing") {
      triggerScrollBeat("arm-swing");
    } else if (beat === "smothered") {
      triggerScrollBeat("smothered");
    } else if (beat === "idle" || beat === "detect") {
      smotherCoolingActive = false;
      thermalCoolNorm = 0;
    }
  }

  function updateScrollProgress(
    scrollProgress: number,
    armSwingProgress?: number,
    smotherProgress?: number,
  ): void {
    if (!enabled || disposed || !Number.isFinite(scrollProgress)) {
      return;
    }
    const clampedScroll = Math.min(1, Math.max(0, scrollProgress));
    const hasExplicitArm =
      typeof armSwingProgress === "number" && Number.isFinite(armSwingProgress);
    const hasExplicitSmother =
      typeof smotherProgress === "number" && Number.isFinite(smotherProgress);

    if (hasExplicitArm || hasExplicitSmother) {
      if (hasExplicitArm) {
        const armP = Math.min(1, Math.max(0, armSwingProgress));
        if (armP <= ARM_SWING_PROGRESS_REARM) {
          armSwingBeatArmed = true;
        } else if (armSwingBeatArmed && armP >= ARM_SWING_PROGRESS_ENTER) {
          armSwingBeatArmed = false;
          lastActionBeat = "arm-swing";
          triggerScrollBeat("arm-swing");
        }
      }
      if (hasExplicitSmother) {
        const smotherP = Math.min(1, Math.max(0, smotherProgress));
        if (smotherP <= SMOTHER_PROGRESS_REARM) {
          smotheredBeatArmed = true;
          smotherCoolingActive = false;
          thermalCoolNorm = 0;
        } else if (smotheredBeatArmed && smotherP >= SMOTHER_PROGRESS_ENTER) {
          smotheredBeatArmed = false;
          lastActionBeat = "smothered";
          triggerScrollBeat("smothered");
        }
      }
      lastObservedScrollProgress = clampedScroll;
      return;
    }

    const prev = lastObservedScrollProgress;
    lastObservedScrollProgress = clampedScroll;

    if (clampedScroll <= SCROLL_ARM_SWING_REARM) {
      armSwingBeatArmed = true;
    }
    if (clampedScroll <= SCROLL_SMOTHERED_REARM) {
      smotheredBeatArmed = true;
    }
    if (prev === null || clampedScroll <= prev) {
      return;
    }
    // Suppress stray audio cues when jumping across chapters (e.g. nav click Hero -> Why Pyro)
    if (clampedScroll - prev > SCROLL_BEAT_MAX_JUMP) {
      if (clampedScroll >= SCROLL_ARM_SWING_ENTER) {
        armSwingBeatArmed = false;
      }
      if (clampedScroll >= SCROLL_SMOTHERED_ENTER) {
        smotheredBeatArmed = false;
      }
      return;
    }

    if (
      smotheredBeatArmed &&
      prev < SCROLL_SMOTHERED_ENTER &&
      clampedScroll >= SCROLL_SMOTHERED_ENTER &&
      clampedScroll < 0.9
    ) {
      smotheredBeatArmed = false;
      armSwingBeatArmed = false;
      lastActionBeat = "smothered";
      triggerScrollBeat("smothered");
    } else if (
      armSwingBeatArmed &&
      prev < SCROLL_ARM_SWING_ENTER &&
      clampedScroll >= SCROLL_ARM_SWING_ENTER &&
      clampedScroll < 0.88
    ) {
      armSwingBeatArmed = false;
      lastActionBeat = "arm-swing";
      triggerScrollBeat("arm-swing");
    }
  }

  const playDetent = (
    kind: FoleyDetentKind = "stage",
    normalizedPosition = 0.5,
  ): void => {
    runWhenAudioRunning((audio, output) => {
      playMicroDetent(audio, output, kind, normalizedPosition, 1);
    }, true);
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    enabled = false;
    suspendedForHidden = false;
    suspendedForIdle = false;
    hasUnlockedAudioContext = false;
    resumeInFlight = false;
    clearSuspendTimer();
    clearIdleSuspendTimer();
    clearBlanketDropTimer();
    clearPendingWakeAction();
    detachUnlockListeners();
    detachUiDetentListeners();
    resetSmotherState();

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", handlePageHide);
    }

    // Schedule an instant anti-click ramp-to-zero before tearing down & closing context
    if (ctx && ctx.state !== "closed") {
      const now = ctx.currentTime;
      rampGainExponential(masterGain?.gain, 0, now, DISPOSE_FADE_SEC);
      rampGainExponential(motorGain?.gain, 0, now, DISPOSE_FADE_SEC);
      rampGainExponential(fireCrackleGain?.gain, 0, now, DISPOSE_FADE_SEC);
      rampGainExponential(fireBedGain?.gain, 0, now, DISPOSE_FADE_SEC);
      rampGainExponential(steamBedGain?.gain, 0, now, DISPOSE_FADE_SEC);
    }

    stopAllOneShotVoices(true);
    teardownContinuousGraph();
    disconnectMasterFromDestination();

    safeDisconnect(masterDcBlocker);
    safeDisconnect(masterToneFilter);
    safeDisconnect(masterSoftClipper);
    safeDisconnect(masterCompressor);
    safeDisconnect(masterGain);

    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }

    ctx = null;
    masterInput = null;
    masterDcBlocker = null;
    masterToneFilter = null;
    masterSoftClipper = null;
    masterCompressor = null;
    masterGain = null;
    whiteNoiseBuffer = null;
    pinkNoiseBuffer = null;
    crackleNoiseBuffer = null;
    cachedPhoneTempEl = null;
    cachedVisionTempEl = null;
  };

  return {
    setEnabled,
    isEnabled,
    updateContinuous,
    playChime,
    playDetent,
    notifyActionBeat,
    updateScrollProgress,
    dispose,
  };
}
