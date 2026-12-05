export type ComplianceEventType =
  | "detection"
  | "false_alarm_rejected"
  | "human_confirm"
  | "blanket_deployed"
  | "manual_estop"
  | "system_reset"
  | "zone_change";

export const COMPLIANCE_EVENT_TYPES: readonly ComplianceEventType[] = [
  "detection",
  "false_alarm_rejected",
  "human_confirm",
  "blanket_deployed",
  "manual_estop",
  "system_reset",
  "zone_change",
] as const;

export type ComplianceMetadataValue = string | number | boolean | null;

export interface ComplianceEvent {
  id: string;
  timestamp: string;
  type: ComplianceEventType;
  zone: string;
  detail: string;
  confidence?: number;
  peakTempC?: number;
  inferenceMs?: number;
  operator?: string;
  metadata?: Record<string, ComplianceMetadataValue>;
}

export type ComplianceEventInput = Omit<
  ComplianceEvent,
  "id" | "timestamp" | "detail"
> & {
  id?: string;
  timestamp?: string;
  detail?: string;
};

export interface ShiftSummary {
  totalDetections: number;
  falseAlarmsRejected: number;
  confirmedDeployments: number;
  estopActivations: number;
  avgInferenceMs: number;
  humanConfirmations: number;
  systemResets: number;
  zoneChanges: number;
  totalEvents: number;
  shiftStartedAt: string;
  lastEventAt: string | null;
}

export interface ComplianceEventFilter {
  type?: ComplianceEventType;
  zone?: string;
  since?: string;
  limit?: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface TelemetryStoreOptions {
  storageKey?: string;
  maxEvents?: number;
  maxPersistedBytes?: number;
  storage?: StorageLike | null;
  shiftId?: string;
  shiftStartedAt?: string;
}

export const TELEMETRY_STORE_LIMITS = {
  defaultMaxEvents: 500,
  maxAllowedEvents: 1000,
  defaultMaxPersistedBytes: 256 * 1024,
  minPersistedBytes: 4 * 1024,
  maxPersistedBytes: 512 * 1024,
  maxIdLength: 128,
  maxShiftIdLength: 128,
  maxZoneLength: 128,
  maxDetailLength: 512,
  maxOperatorLength: 96,
  maxMetadataKeys: 24,
  maxMetadataKeyLength: 64,
  maxMetadataStringLength: 256,
  minTempC: -50,
  maxTempC: 2000,
  maxInferenceMs: 600_000,
} as const;

export interface ComplianceExportSystemInfo {
  readonly product: string;
  readonly stage: string;
  readonly controller: string;
  readonly chassis: string;
  readonly suppression: string;
  readonly safetyModel: string;
  readonly scopeNotice: string;
}

export const COMPLIANCE_EXPORT_SYSTEM_INFO: ComplianceExportSystemInfo =
  Object.freeze({
    product: "Pyro (PyroBot 4WD)",
    stage: "Hackathon prototype — Team LightningLogics (Gaicom AI Hackathon)",
    controller: "Qualcomm Arduino UNO Q",
    chassis: "Freenove 4WD",
    suppression:
      "AEGIS-DRAG 100% passive floor-dragging 14×14″ dry fiberglass fire blanket (0 arm motors)",
    safetyModel:
      "Autonomous >20% local vision lock (0.25\u00A0ft / 7.62\u00A0cm camera-to-fire stop) with instant hardware NC E-Stop and app E-Stop override",
    scopeNotice:
      "Small, contained kitchen fires only. Zero water, no spill cleanup. Prototype demonstration — not a UL-listed extinguisher, hood suppression system, or evacuation substitute.",
  });

export interface ComplianceExportPayload {
  schemaVersion: "1.0";
  exportedAt: string;
  system: ComplianceExportSystemInfo;
  summary: ShiftSummary;
  events: readonly ComplianceEvent[];
}

export type TelemetryScenario = "fire" | "steam" | "decoy" | "clear" | "smothered";

export type TelemetryScenarioInput =
  | TelemetryScenario
  | "steam_plume"
  | "decoy_plate"
  | "extinguished";

export type LiveTempTone = "is-alert" | "is-deploy" | "is-ok";

export const TELEMETRY_DEFAULTS = {
  firePeakTempC: 482,
  steamPeakTempC: 95,
  decoyPeakTempC: 27,
  clearPeakTempC: 27,
  smotheredPeakTempC: 68,
  fireConfidencePct: 96.4,
  clearConfidencePct: 0,
  autoDeployThresholdPct: 20,
  autoDeployArmAngleDeg: 0,
  standoffCm: 42,
  standoffSafeMinCm: 35,
  standoffSafeMaxCm: 60,
  latencyMs: 18,
  coolingSettledThresholdC: 72,
  coolingTauSec: 1.65,
  coolingSnapDeltaC: 0.45,
  coolingTickMs: 100,
  defaultZone: "Grill, pan 2",
} as const;

export interface AutonomousDeploymentInput {
  zone: string;
  /** Confidence as fractional [0, 1] (e.g. 0.88) or percentage (1, 100] (e.g. 88). Must be strictly > 20%. */
  confidence: number;
  peakTempC?: number;
  inferenceMs?: number;
  standoffCm?: number;
  detail?: string;
  detectionDetail?: string;
  timestamp?: string;
  detectionTimestamp?: string;
  /** When true, logs a paired `detection` event immediately before `blanket_deployed`. */
  recordDetection?: boolean;
  metadata?: Record<string, ComplianceMetadataValue>;
}

export interface AutonomousDeploymentResult {
  triggered: boolean;
  reason?: "estop_latched" | "below_threshold";
  detectionEvent?: ComplianceEvent;
  deploymentEvent?: ComplianceEvent;
}

export interface CoolingCurveOptions {
  /** Settled residual pan temperature in Celsius (default: 68). */
  residualTempC?: number;
  /** Exponential Newton's-law cooling time constant in seconds (default: 1.65). */
  tauSec?: number;
  /** Snap-to-residual threshold in Celsius so cooling converges cleanly (default: 0.45). */
  snapDeltaC?: number;
}

export interface StartCoolingOptions extends CoolingCurveOptions {
  /** Starting pan temperature in Celsius (clamped to [68, 482], default: 482 or current monotonic ceiling). */
  startTempC?: number;
  /** When true, settles immediately to residualTempC (68°C) with zero timers. */
  reducedMotion?: boolean;
  /** Opt-in interval-driven cooling ticks (default: false for external rAF/GSAP ticker drivers). */
  autoTick?: boolean;
  /** Interval cadence in ms when `autoTick` is true (clamped to [16, 1000], default: 100). */
  intervalMs?: number;
}

export interface ReigniteOptions {
  zone?: string;
  peakTempC?: number;
  confidencePct?: number;
  /** Preserves latched NC E-Stop by default; pass true only on explicit operator reset. */
  clearEstop?: boolean;
}

export interface TelemetryScenarioPreset {
  readonly scenario: TelemetryScenario;
  readonly peakTempC: number;
  readonly confidencePct: number;
  readonly fireActive: boolean;
  readonly extinguished: boolean;
}

export const TELEMETRY_SCENARIO_PRESETS: Readonly<
  Record<TelemetryScenario, TelemetryScenarioPreset>
> = Object.freeze({
  fire: Object.freeze({
    scenario: "fire",
    peakTempC: TELEMETRY_DEFAULTS.firePeakTempC,
    confidencePct: TELEMETRY_DEFAULTS.fireConfidencePct,
    fireActive: true,
    extinguished: false,
  }),
  steam: Object.freeze({
    scenario: "steam",
    peakTempC: TELEMETRY_DEFAULTS.steamPeakTempC,
    confidencePct: TELEMETRY_DEFAULTS.clearConfidencePct,
    fireActive: false,
    extinguished: false,
  }),
  decoy: Object.freeze({
    scenario: "decoy",
    peakTempC: TELEMETRY_DEFAULTS.decoyPeakTempC,
    confidencePct: TELEMETRY_DEFAULTS.clearConfidencePct,
    fireActive: false,
    extinguished: false,
  }),
  clear: Object.freeze({
    scenario: "clear",
    peakTempC: TELEMETRY_DEFAULTS.clearPeakTempC,
    confidencePct: TELEMETRY_DEFAULTS.clearConfidencePct,
    fireActive: false,
    extinguished: false,
  }),
  smothered: Object.freeze({
    scenario: "smothered",
    peakTempC: TELEMETRY_DEFAULTS.smotheredPeakTempC,
    confidencePct: TELEMETRY_DEFAULTS.clearConfidencePct,
    fireActive: false,
    extinguished: true,
  }),
});

export interface LiveTelemetryState {
  readonly scenario: TelemetryScenario;
  readonly peakTempC: number;
  readonly confidencePct: number;
  readonly standoffCm: number;
  readonly latencyMs: number;
  readonly fireActive: boolean;
  readonly extinguished: boolean;
  readonly cooling: boolean;
  readonly estopLatched: boolean;
  readonly humanConfirmed: boolean;
  readonly blanketLoaded: boolean;
  readonly zone: string;
  readonly visionTempText: string;
  readonly phoneOpsTempText: string;
  readonly confidenceText: string;
  readonly standoffText: string;
  readonly latencyText: string;
  readonly revision: number;
}

export interface LiveTelemetryPatch {
  scenario?: TelemetryScenarioInput;
  peakTempC?: number;
  confidencePct?: number;
  standoffCm?: number;
  latencyMs?: number;
  fireActive?: boolean;
  extinguished?: boolean;
  estopLatched?: boolean;
  humanConfirmed?: boolean;
  blanketLoaded?: boolean;
  zone?: string;
  /** Allows explicit backward timeline scrubbing while extinguished; default enforces monotonic descent. */
  allowNonMonotonic?: boolean;
}

export type LiveTelemetryListener = (state: LiveTelemetryState) => void;

export interface LiveTelemetryDomElement {
  textContent: string | null;
  firstChild?: { nodeType?: number; data?: string } | null;
  lastChild?: { nodeType?: number; data?: string } | null;
  style?: {
    fontVariantNumeric?: string;
  };
  dataset?: Record<string, string | undefined>;
  classList?: {
    contains(token: string): boolean;
    add(...tokens: string[]): void;
    remove(...tokens: string[]): void;
  };
}

export interface LiveTelemetryDomRoot {
  getElementById(id: string): LiveTelemetryDomElement | null;
}

export interface HardwareTelemetryPacketLike {
  type: "fire" | "clear" | "estop";
  confidence?: number;
  standoff_cm?: number;
  inference_ms?: number;
  peak_temp_c?: number;
  zone?: string;
}

export interface TelemetryListenerCounts {
  compliance: number;
  live: number;
  domBindings: number;
}

export interface TelemetryRingStats {
  count: number;
  capacity: number;
  head: number;
}

export interface TabularTelemetryFields {
  readonly temp: string;
  readonly confidence: string;
  readonly standoff: string;
  readonly latency: string;
  readonly zone: string;
  readonly status: string;
}

export interface ShiftSummaryTabular {
  readonly detections: string;
  readonly falseAlarmsRejected: string;
  readonly confirmedDeployments: string;
  readonly estopActivations: string;
  readonly avgLatency: string;
  readonly totalEvents: string;
}

export type TelemetryListener = (
  events: readonly ComplianceEvent[],
  summary: ShiftSummary,
) => void;

interface PersistedShiftPayload {
  version: 1;
  shiftId: string;
  shiftStartedAt: string;
  events: ComplianceEvent[];
}

const DEFAULT_STORAGE_KEY = "pyrobot.supervisor.telemetry.v1";
const DEFAULT_MAX_EVENTS = TELEMETRY_STORE_LIMITS.defaultMaxEvents;
const CSV_CRLF = "\r\n";
const CSV_NEEDS_QUOTE_RE = /[",\r\n]/;
const CSV_QUOTE_RE = /"/g;
const CSV_FORMULA_INJECTION_RE = /^[\u0000-\u0020\uFEFF]*[=+\-@]|^[\t\r\n]/;
const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const TIMESTAMP_CONTROL_RE = /[\u0000-\u001F\u007F]/;
const MIDDLE_DOT_PAN_RE = /\s*\u00B7\s*pan\s*#?/i;
const MIDDLE_DOT_STATION_RE = /\s*\u00B7\s*station\s*/i;
const MIDDLE_DOT_ANY_RE = /\s*\u00B7\s*/g;
const LIVE_TEMP_TONES: readonly LiveTempTone[] = ["is-alert", "is-deploy", "is-ok"] as const;
const FORBIDDEN_METADATA_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SHARED_TEXT_ENCODER =
  typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

const EVENT_TYPE_SET = new Set<string>(COMPLIANCE_EVENT_TYPES);

function clampInt(value: number, min: number, max: number): number {
  const clamped = Math.round(Math.min(max, Math.max(min, value)));
  return clamped === 0 ? 0 : clamped;
}

export function normalizeTelemetryScenario(
  input: TelemetryScenarioInput | string | null | undefined,
): TelemetryScenario {
  const normalized =
    typeof input === "string" ? input.trim().toLowerCase() : "";
  switch (normalized) {
    case "steam":
    case "steam_plume":
      return "steam";
    case "decoy":
    case "decoy_plate":
      return "decoy";
    case "clear":
      return "clear";
    case "smothered":
    case "extinguished":
      return "smothered";
    case "fire":
    default:
      return "fire";
  }
}

export function getScenarioTelemetryPreset(
  input: TelemetryScenarioInput | string | null | undefined,
): TelemetryScenarioPreset {
  return TELEMETRY_SCENARIO_PRESETS[normalizeTelemetryScenario(input)];
}

export function formatVisionPeakTemp(tempC: number): string {
  const safe = Number.isFinite(tempC)
    ? clampInt(tempC, 0, 999)
    : TELEMETRY_DEFAULTS.firePeakTempC;
  return `${safe}°C`;
}

export function formatPhoneOpsTemp(tempC: number, cooling = false): string {
  const safe = Number.isFinite(tempC)
    ? clampInt(tempC, 0, 999)
    : TELEMETRY_DEFAULTS.firePeakTempC;
  return cooling ? `Pan ${safe}°C ↓` : `Pan ${safe}°C`;
}

/**
 * Normalizes a confidence value (fractional [0, 1] or percentage (1, 100])
 * into a percentage in [0, 100], or returns null when out of range / non-finite.
 */
export function normalizeConfidencePct(
  confidence: number | null | undefined,
): number | null {
  if (typeof confidence !== "number" || !Number.isFinite(confidence)) {
    return null;
  }
  if (confidence < 0 || confidence > 100) {
    return null;
  }
  const pct = confidence <= 1 ? confidence * 100 : confidence;
  return pct === 0 ? 0 : pct;
}

/**
 * Returns true when confidence strictly exceeds the autonomous deployment
 * threshold (>20% by default; supports both fractional >0.20 and percentage >20).
 */
export function isAutonomousDeployConfidence(
  confidence: number | null | undefined,
  thresholdPct: number = TELEMETRY_DEFAULTS.autoDeployThresholdPct,
): boolean {
  const pct = normalizeConfidencePct(confidence);
  return pct !== null && pct > thresholdPct;
}

/**
 * Returns true when a recorded compliance event represents an autonomous (>20%)
 * AEGIS-DRAG passive floor-dragging blanket deployment rather than an operator-confirmed action.
 */
export function isAutonomousDeploymentEvent(event: ComplianceEvent): boolean {
  if (event.type !== "blanket_deployed") {
    return false;
  }
  if (event.metadata?.autonomous === true) {
    return true;
  }
  return !event.operator && isAutonomousDeployConfidence(event.confidence);
}

export function formatConfidencePct(confidencePct: number): string {
  if (!Number.isFinite(confidencePct) || confidencePct <= 0) {
    return "0%";
  }
  const clamped = Math.round(Math.min(100, confidencePct) * 10) / 10;
  return clamped === 0 ? "0%" : `${clamped.toFixed(1)}%`;
}

export function formatStandoffCm(standoffCm: number): string {
  const safe = Number.isFinite(standoffCm)
    ? clampInt(standoffCm, 5, 400)
    : TELEMETRY_DEFAULTS.standoffCm;
  return `${safe}\u00A0cm`;
}

export function formatLatencyMs(latencyMs: number): string {
  const safe = Number.isFinite(latencyMs)
    ? clampInt(latencyMs, 0, 10000)
    : TELEMETRY_DEFAULTS.latencyMs;
  return `~${safe}\u00A0ms`;
}

export function formatAvgLatencyMs(avgInferenceMs: number): string {
  if (!Number.isFinite(avgInferenceMs) || avgInferenceMs <= 0) {
    return "—";
  }
  const clamped = Math.min(10000, Math.round(avgInferenceMs * 10) / 10);
  if (clamped <= 0) {
    return "—";
  }
  const formatted = Number.isInteger(clamped)
    ? String(clamped)
    : clamped.toFixed(1);
  return `~${formatted}\u00A0ms`;
}

/**
 * Formats a kitchen zone label for display without middle-dot separators
 * (normalizing legacy dot-delimited strings into clean comma-separated text).
 */
export function formatZoneDisplayLabel(zone: string | null | undefined): string {
  if (typeof zone !== "string") {
    return TELEMETRY_DEFAULTS.defaultZone;
  }
  const trimmed = zone.trim();
  if (trimmed.length === 0) {
    return TELEMETRY_DEFAULTS.defaultZone;
  }
  const normalized = trimmed
    .replace(MIDDLE_DOT_PAN_RE, ", pan ")
    .replace(MIDDLE_DOT_STATION_RE, ", station ")
    .replace(MIDDLE_DOT_ANY_RE, ", ");
  return boundString(normalized, TELEMETRY_STORE_LIMITS.maxZoneLength);
}

const FROZEN_TABULAR_LIVE_CACHE = new WeakMap<LiveTelemetryState, TabularTelemetryFields>();
const FROZEN_TABULAR_SUMMARY_CACHE = new WeakMap<ShiftSummary, ShiftSummaryTabular>();

/**
 * Produces fixed-field tabular telemetry cells with clean units and zero middle-dot meta strings.
 * Memoizes frozen `LiveTelemetryState` snapshots so repeated steady-state reads allocate zero objects.
 */
export function formatTabularTelemetryFields(
  state: LiveTelemetryState,
): TabularTelemetryFields {
  const isFrozen = Object.isFrozen(state);
  if (isFrozen) {
    const cached = FROZEN_TABULAR_LIVE_CACHE.get(state);
    if (cached !== undefined) {
      return cached;
    }
  }

  const status = state.estopLatched
    ? "E-Stop locked"
    : state.fireActive
      ? "Fire active"
      : state.cooling
        ? "Cooling"
        : state.extinguished
          ? "Smothered"
          : "Standby";

  const result = Object.freeze({
    temp: state.visionTempText,
    confidence: state.confidenceText,
    standoff: state.standoffText,
    latency: state.latencyText,
    zone: formatZoneDisplayLabel(state.zone),
    status,
  });

  if (isFrozen) {
    FROZEN_TABULAR_LIVE_CACHE.set(state, result);
  }
  return result;
}

/**
 * Produces tabular shift-summary KPI cells with zero middle-dot concatenation.
 * Memoizes frozen `ShiftSummary` snapshots so repeated steady-state reads allocate zero objects.
 */
export function formatShiftSummaryTabular(
  summary: ShiftSummary,
): ShiftSummaryTabular {
  const isFrozen = Object.isFrozen(summary);
  if (isFrozen) {
    const cached = FROZEN_TABULAR_SUMMARY_CACHE.get(summary);
    if (cached !== undefined) {
      return cached;
    }
  }

  const safeCount = (n: number): string =>
    Number.isFinite(n) && n > 0 ? String(Math.floor(n)) : "0";

  const result = Object.freeze({
    detections: safeCount(summary.totalDetections),
    falseAlarmsRejected: safeCount(summary.falseAlarmsRejected),
    confirmedDeployments: safeCount(summary.confirmedDeployments),
    estopActivations: safeCount(summary.estopActivations),
    avgLatency: formatAvgLatencyMs(summary.avgInferenceMs),
    totalEvents: safeCount(summary.totalEvents),
  });

  if (isFrozen) {
    FROZEN_TABULAR_SUMMARY_CACHE.set(summary, result);
  }
  return result;
}

/**
 * Formats compliance event telemetry metrics as comma-separated tabular text with zero middle-dots.
 */
export function formatComplianceEventMeta(event: ComplianceEvent): string {
  const parts: string[] = [];
  if (typeof event.zone === "string" && event.zone.trim().length > 0) {
    parts.push(formatZoneDisplayLabel(event.zone));
  }
  if (typeof event.confidence === "number" && Number.isFinite(event.confidence)) {
    const pct = event.confidence <= 1 ? event.confidence * 100 : event.confidence;
    parts.push(formatConfidencePct(pct));
  }
  if (typeof event.peakTempC === "number" && Number.isFinite(event.peakTempC)) {
    parts.push(formatVisionPeakTemp(event.peakTempC));
  }
  if (typeof event.inferenceMs === "number" && Number.isFinite(event.inferenceMs)) {
    const safeMs = clampInt(event.inferenceMs, 0, 10000);
    parts.push(`${safeMs}\u00A0ms`);
  }
  return parts.join(", ");
}

export function resolveLiveTempTone(
  peakTempC: number,
  extinguished: boolean,
  cooling: boolean,
): LiveTempTone {
  if (extinguished) {
    return cooling ? "is-deploy" : "is-ok";
  }
  if (peakTempC >= 200) {
    return "is-alert";
  }
  if (peakTempC >= 80) {
    return "is-deploy";
  }
  return "is-ok";
}

/**
 * Deterministic Newton's-law monotonic cooling step (482°C -> 68°C).
 * Guarantees non-increasing temperatures, safe handling of invalid inputs,
 * and clean settlement at the residual temperature.
 */
export function computeCoolingTempC(
  currentTempC: number,
  dtSec: number,
  options?: CoolingCurveOptions,
): number {
  const residual =
    options?.residualTempC !== undefined && Number.isFinite(options.residualTempC)
      ? Math.max(0, Math.min(999, options.residualTempC))
      : TELEMETRY_DEFAULTS.smotheredPeakTempC;
  const tau =
    options?.tauSec !== undefined && Number.isFinite(options.tauSec) && options.tauSec > 0
      ? options.tauSec
      : TELEMETRY_DEFAULTS.coolingTauSec;
  const snapDelta =
    options?.snapDeltaC !== undefined &&
    Number.isFinite(options.snapDeltaC) &&
    options.snapDeltaC >= 0
      ? options.snapDeltaC
      : TELEMETRY_DEFAULTS.coolingSnapDeltaC;

  if (!Number.isFinite(currentTempC)) {
    return residual;
  }
  const boundedCurrent = Math.max(residual, Math.min(999, currentTempC));
  if (boundedCurrent <= residual + snapDelta) {
    return residual;
  }
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return boundedCurrent;
  }

  const decay = Math.exp(-dtSec / tau);
  const next = residual + (boundedCurrent - residual) * decay;
  const monotonic = Math.min(boundedCurrent, next);
  return monotonic <= residual + snapDelta ? residual : monotonic;
}

/** Computes normalized cooling progress in [0, 1] from active fire (482°C) to smothered floor (68°C). */
export function computeCoolingProgress(
  peakTempC: number,
  options?: { startTempC?: number; residualTempC?: number },
): number {
  const start =
    options?.startTempC !== undefined && Number.isFinite(options.startTempC)
      ? options.startTempC
      : TELEMETRY_DEFAULTS.firePeakTempC;
  const residual =
    options?.residualTempC !== undefined && Number.isFinite(options.residualTempC)
      ? options.residualTempC
      : TELEMETRY_DEFAULTS.smotheredPeakTempC;
  if (!Number.isFinite(peakTempC) || start <= residual) {
    return 1;
  }
  const raw = (start - peakTempC) / (start - residual);
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  return raw;
}

function buildLiveTelemetryState(
  fields: {
    scenario: TelemetryScenario;
    peakTempC: number;
    confidencePct: number;
    standoffCm: number;
    latencyMs: number;
    fireActive: boolean;
    extinguished: boolean;
    estopLatched: boolean;
    humanConfirmed: boolean;
    blanketLoaded: boolean;
    zone: string;
  },
  revision: number,
): LiveTelemetryState {
  const peakTempC = clampInt(fields.peakTempC, 0, 999);
  const rawConf = fields.fireActive
    ? Math.round(Math.min(100, Math.max(0, fields.confidencePct)) * 10) / 10
    : 0;
  const confidencePct = rawConf === 0 ? 0 : rawConf;
  const standoffCm = clampInt(fields.standoffCm, 5, 400);
  const latencyMs = clampInt(fields.latencyMs, 0, 10000);
  const cooling =
    fields.extinguished &&
    peakTempC > TELEMETRY_DEFAULTS.coolingSettledThresholdC;

  return Object.freeze({
    scenario: fields.scenario,
    peakTempC,
    confidencePct,
    standoffCm,
    latencyMs,
    fireActive: fields.fireActive,
    extinguished: fields.extinguished,
    cooling,
    estopLatched: fields.estopLatched,
    humanConfirmed: fields.estopLatched ? false : fields.humanConfirmed,
    blanketLoaded: fields.blanketLoaded,
    zone: fields.zone,
    visionTempText: formatVisionPeakTemp(peakTempC),
    phoneOpsTempText: formatPhoneOpsTemp(peakTempC, cooling),
    confidenceText: formatConfidencePct(confidencePct),
    standoffText: formatStandoffCm(standoffCm),
    latencyText: formatLatencyMs(latencyMs),
    revision,
  });
}

const INITIAL_LIVE_STATE: LiveTelemetryState = buildLiveTelemetryState(
  {
    scenario: "fire",
    peakTempC: TELEMETRY_DEFAULTS.firePeakTempC,
    confidencePct: TELEMETRY_DEFAULTS.fireConfidencePct,
    standoffCm: TELEMETRY_DEFAULTS.standoffCm,
    latencyMs: TELEMETRY_DEFAULTS.latencyMs,
    fireActive: true,
    extinguished: false,
    estopLatched: false,
    humanConfirmed: false,
    blanketLoaded: true,
    zone: TELEMETRY_DEFAULTS.defaultZone,
  },
  0,
);

const DEFAULT_EVENT_DETAILS: Record<ComplianceEventType, string> = {
  detection: "Local vision pan-fire signature detected on Qualcomm Arduino UNO Q",
  false_alarm_rejected: "False alarm rejected by vision and thermal check",
  human_confirm: "Operator confirmed active fire event",
  blanket_deployed:
    "AEGIS-DRAG passive floor-dragging 14×14″ dry fiberglass fire blanket sealed target zone (0 arm motors)",
  manual_estop: "Manual emergency stop engaged",
  system_reset: "System returned to standby",
  zone_change: "Active kitchen zone changed",
};

const AUTONOMOUS_DETECTION_DEFAULT_DETAIL =
  "Pan fire confidence >20% on local Qualcomm Arduino UNO Q — autonomous AEGIS-DRAG pass armed";

const AUTONOMOUS_DEPLOY_DEFAULT_DETAIL =
  "Autonomous >20% AEGIS-DRAG passive yellow 14×14″ dry fiberglass fire blanket pass (0 arm motors)";

function resolveDefaultEventDetail(input: {
  type: ComplianceEventType;
  confidence?: number;
  operator?: string;
  metadata?: Record<string, ComplianceMetadataValue>;
}): string {
  if (
    input.type === "blanket_deployed" &&
    (input.metadata?.autonomous === true ||
      (!input.operator && isAutonomousDeployConfidence(input.confidence)))
  ) {
    return AUTONOMOUS_DEPLOY_DEFAULT_DETAIL;
  }
  if (
    input.type === "detection" &&
    isAutonomousDeployConfidence(input.confidence)
  ) {
    return AUTONOMOUS_DETECTION_DEFAULT_DETAIL;
  }
  return DEFAULT_EVENT_DETAILS[input.type];
}

function ensureDomTabularNums(el: LiveTelemetryDomElement): void {
  const style = el.style;
  if (!style) return;
  const current = style.fontVariantNumeric;
  if (current === "tabular-nums") return;
  const trimmed = (current ?? "").trim();
  if (!trimmed || trimmed === "normal") {
    style.fontVariantNumeric = "tabular-nums";
  } else if (!/\btabular-nums\b/.test(trimmed)) {
    const cleaned = trimmed
      .replace(/\bproportional-nums\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    style.fontVariantNumeric = cleaned ? `${cleaned} tabular-nums` : "tabular-nums";
  }
}

function writeDomTextInPlace(el: LiveTelemetryDomElement, text: string): boolean {
  const first = el.firstChild;
  if (
    first !== null &&
    first !== undefined &&
    first.nodeType === 3 &&
    first === el.lastChild &&
    typeof first.data === "string"
  ) {
    if (first.data === text) {
      return false;
    }
    first.data = text;
    return true;
  }
  if (el.textContent === text) {
    return false;
  }
  el.textContent = text;
  return true;
}

let fallbackSequence = 0;

function generateId(prefix: string): string {
  try {
    const cryptoApi = (
      globalThis as { crypto?: { randomUUID?: () => string } }
    ).crypto;
    if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
      return `${prefix}_${cryptoApi.randomUUID()}`;
    }
  } catch {
    // Fall through to timestamp + counter ID
  }
  fallbackSequence += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${fallbackSequence}_${rand}`;
}

function isComplianceEventType(value: unknown): value is ComplianceEventType {
  return typeof value === "string" && EVENT_TYPE_SET.has(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function boundString(value: string, maxLength: number): string {
  return value.length > maxLength ? value.slice(0, maxLength) : value;
}

function utf8ByteLength(value: string): number {
  if (SHARED_TEXT_ENCODER) {
    return SHARED_TEXT_ENCODER.encode(value).byteLength;
  }
  return value.length * 2;
}

function normalizeIsoTimestamp(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 64 ||
    TIMESTAMP_CONTROL_RE.test(trimmed) ||
    !ISO_TIMESTAMP_RE.test(trimmed)
  ) {
    return null;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? trimmed : null;
}

function sanitizeConfidence(value: unknown): number | undefined {
  if (!isFiniteNumber(value)) {
    return undefined;
  }
  if (value < 0 || value > 100) {
    return undefined;
  }
  return value === 0 ? 0 : value;
}

function sanitizePeakTempC(value: unknown): number | undefined {
  if (!isFiniteNumber(value)) {
    return undefined;
  }
  if (
    value < TELEMETRY_STORE_LIMITS.minTempC ||
    value > TELEMETRY_STORE_LIMITS.maxTempC
  ) {
    return undefined;
  }
  return value === 0 ? 0 : value;
}

function sanitizeInferenceMs(value: unknown): number | undefined {
  if (!isFiniteNumber(value)) {
    return undefined;
  }
  if (value < 0 || value > TELEMETRY_STORE_LIMITS.maxInferenceMs) {
    return undefined;
  }
  return value === 0 ? 0 : value;
}

function sanitizeMetadata(
  value: unknown,
): Record<string, ComplianceMetadataValue> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const clean: Record<string, ComplianceMetadataValue> = {};
  let count = 0;
  for (const [rawKey, entry] of Object.entries(value as Record<string, unknown>)) {
    if (count >= TELEMETRY_STORE_LIMITS.maxMetadataKeys) {
      break;
    }
    if (FORBIDDEN_METADATA_KEYS.has(rawKey) || rawKey.length === 0) {
      continue;
    }
    const key = boundString(rawKey, TELEMETRY_STORE_LIMITS.maxMetadataKeyLength);
    if (FORBIDDEN_METADATA_KEYS.has(key)) {
      continue;
    }
    if (entry === null || typeof entry === "boolean") {
      clean[key] = entry;
      count += 1;
    } else if (typeof entry === "string") {
      clean[key] = boundString(
        entry,
        TELEMETRY_STORE_LIMITS.maxMetadataStringLength,
      );
      count += 1;
    } else if (isFiniteNumber(entry)) {
      clean[key] = entry === 0 ? 0 : entry;
      count += 1;
    }
  }
  return count > 0 ? clean : undefined;
}

function sanitizePersistedEvent(raw: unknown): ComplianceEvent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const id =
    typeof obj.id === "string" && obj.id.length > 0
      ? boundString(obj.id, TELEMETRY_STORE_LIMITS.maxIdLength)
      : null;
  const timestamp = normalizeIsoTimestamp(obj.timestamp);
  if (
    !id ||
    !timestamp ||
    !isComplianceEventType(obj.type) ||
    typeof obj.zone !== "string"
  ) {
    return null;
  }

  const confidence = sanitizeConfidence(obj.confidence);
  const peakTempC = sanitizePeakTempC(obj.peakTempC);
  const inferenceMs = sanitizeInferenceMs(obj.inferenceMs);
  const operator =
    typeof obj.operator === "string" && obj.operator.length > 0
      ? boundString(obj.operator, TELEMETRY_STORE_LIMITS.maxOperatorLength)
      : undefined;
  const metadata = sanitizeMetadata(obj.metadata);

  const event: ComplianceEvent = {
    id,
    timestamp,
    type: obj.type,
    zone: boundString(obj.zone, TELEMETRY_STORE_LIMITS.maxZoneLength),
    detail:
      typeof obj.detail === "string"
        ? boundString(obj.detail, TELEMETRY_STORE_LIMITS.maxDetailLength)
        : resolveDefaultEventDetail({
            type: obj.type,
            confidence,
            operator,
            metadata,
          }),
  };

  if (confidence !== undefined) {
    event.confidence = confidence;
  }
  if (peakTempC !== undefined) {
    event.peakTempC = peakTempC;
  }
  if (inferenceMs !== undefined) {
    event.inferenceMs = inferenceMs;
  }
  if (operator !== undefined) {
    event.operator = operator;
  }
  if (metadata) {
    event.metadata = metadata;
  }

  return event;
}

function cloneEvent(event: ComplianceEvent): ComplianceEvent {
  return {
    ...event,
    ...(event.metadata ? { metadata: { ...event.metadata } } : {}),
  };
}

function freezeEventInPlace(event: ComplianceEvent): ComplianceEvent {
  if (event.metadata) {
    Object.freeze(event.metadata);
  }
  return Object.freeze(event);
}

const EMPTY_FROZEN_EVENTS: readonly ComplianceEvent[] = Object.freeze([]);

function clampMaxEvents(raw?: number): number {
  if (raw === undefined || !isFiniteNumber(raw)) {
    return DEFAULT_MAX_EVENTS;
  }
  const floored = Math.floor(raw);
  if (floored < 1) {
    return 1;
  }
  return Math.min(floored, TELEMETRY_STORE_LIMITS.maxAllowedEvents);
}

function clampMaxPersistedBytes(raw?: number): number {
  if (raw === undefined || !isFiniteNumber(raw)) {
    return TELEMETRY_STORE_LIMITS.defaultMaxPersistedBytes;
  }
  const floored = Math.floor(raw);
  return Math.min(
    TELEMETRY_STORE_LIMITS.maxPersistedBytes,
    Math.max(TELEMETRY_STORE_LIMITS.minPersistedBytes, floored),
  );
}

function resolveSafeStorage(
  customStorage?: StorageLike | null,
): StorageLike | null {
  if (customStorage === null) {
    return null;
  }
  const candidate =
    customStorage !== undefined
      ? customStorage
      : (() => {
          try {
            if (typeof globalThis === "undefined") {
              return null;
            }
            const g = globalThis as {
              window?: unknown;
              localStorage?: StorageLike;
            };
            if (typeof g.window === "undefined") {
              const desc = Object.getOwnPropertyDescriptor(
                globalThis,
                "localStorage",
              );
              if (!desc || !("value" in desc)) {
                return null;
              }
              return (desc.value as StorageLike | undefined) ?? null;
            }
            return g.localStorage ?? null;
          } catch {
            return null;
          }
        })();

  if (
    !candidate ||
    typeof candidate.getItem !== "function" ||
    typeof candidate.setItem !== "function" ||
    typeof candidate.removeItem !== "function"
  ) {
    return null;
  }

  return candidate;
}

export function computeShiftSummary(
  events: readonly ComplianceEvent[],
  shiftStartedAt?: string,
): ShiftSummary {
  let totalDetections = 0;
  let falseAlarmsRejected = 0;
  let confirmedDeployments = 0;
  let estopActivations = 0;
  let humanConfirmations = 0;
  let systemResets = 0;
  let zoneChanges = 0;
  let inferenceSum = 0;
  let inferenceCount = 0;

  let earliestMs = Number.POSITIVE_INFINITY;
  let earliestTimestamp: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;
  let latestTimestamp: string | null = null;

  for (const event of events) {
    switch (event.type) {
      case "detection":
        totalDetections += 1;
        break;
      case "false_alarm_rejected":
        falseAlarmsRejected += 1;
        break;
      case "human_confirm":
        humanConfirmations += 1;
        break;
      case "blanket_deployed":
        confirmedDeployments += 1;
        break;
      case "manual_estop":
        estopActivations += 1;
        break;
      case "system_reset":
        systemResets += 1;
        break;
      case "zone_change":
        zoneChanges += 1;
        break;
    }

    const inferenceMs = sanitizeInferenceMs(event.inferenceMs);
    if (inferenceMs !== undefined) {
      inferenceSum += inferenceMs;
      inferenceCount += 1;
    }

    const eventMs = Date.parse(event.timestamp);
    if (Number.isFinite(eventMs)) {
      if (eventMs < earliestMs) {
        earliestMs = eventMs;
        earliestTimestamp = event.timestamp;
      }
      if (eventMs >= latestMs) {
        latestMs = eventMs;
        latestTimestamp = event.timestamp;
      }
    }
  }

  const rawAvg =
    inferenceCount > 0 ? Math.round((inferenceSum / inferenceCount) * 10) / 10 : 0;
  const avgInferenceMs = rawAvg === 0 ? 0 : rawAvg;

  const fallbackFirst = events.length > 0 ? events[0].timestamp : null;
  const fallbackLast =
    events.length > 0 ? events[events.length - 1].timestamp : null;
  const resolvedShiftStartedAt =
    normalizeIsoTimestamp(shiftStartedAt) ??
    earliestTimestamp ??
    fallbackFirst ??
    new Date().toISOString();

  return {
    totalDetections,
    falseAlarmsRejected,
    confirmedDeployments,
    estopActivations,
    avgInferenceMs,
    humanConfirmations,
    systemResets,
    zoneChanges,
    totalEvents: events.length,
    shiftStartedAt: resolvedShiftStartedAt,
    lastEventAt: latestTimestamp ?? fallbackLast,
  };
}

export function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value === 0 ? 0 : value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }

  let str: string;
  if (typeof value === "object") {
    try {
      str = JSON.stringify(value) ?? "";
    } catch {
      return "";
    }
  } else {
    str = String(value);
  }

  if (CSV_FORMULA_INJECTION_RE.test(str)) {
    str = `'${str}`;
  }

  if (CSV_NEEDS_QUOTE_RE.test(str)) {
    return `"${str.replace(CSV_QUOTE_RE, '""')}"`;
  }
  return str;
}

function sanitizeExportSummary(summary: ShiftSummary): ShiftSummary {
  const safeCount = (n: number): number =>
    isFiniteNumber(n) && n > 0 ? Math.floor(n) : 0;
  const safeAvg =
    isFiniteNumber(summary.avgInferenceMs) && summary.avgInferenceMs > 0
      ? Math.round(summary.avgInferenceMs * 10) / 10
      : 0;

  return {
    totalDetections: safeCount(summary.totalDetections),
    falseAlarmsRejected: safeCount(summary.falseAlarmsRejected),
    confirmedDeployments: safeCount(summary.confirmedDeployments),
    estopActivations: safeCount(summary.estopActivations),
    avgInferenceMs: safeAvg === 0 ? 0 : safeAvg,
    humanConfirmations: safeCount(summary.humanConfirmations),
    systemResets: safeCount(summary.systemResets),
    zoneChanges: safeCount(summary.zoneChanges),
    totalEvents: safeCount(summary.totalEvents),
    shiftStartedAt:
      normalizeIsoTimestamp(summary.shiftStartedAt) ?? new Date().toISOString(),
    lastEventAt:
      summary.lastEventAt === null
        ? null
        : normalizeIsoTimestamp(summary.lastEventAt),
  };
}

function cloneEventForExport(event: ComplianceEvent): ComplianceEvent {
  const clean: ComplianceEvent = {
    id: boundString(String(event.id ?? ""), TELEMETRY_STORE_LIMITS.maxIdLength),
    timestamp:
      normalizeIsoTimestamp(event.timestamp) ?? new Date().toISOString(),
    type: isComplianceEventType(event.type) ? event.type : "detection",
    zone: boundString(String(event.zone ?? ""), TELEMETRY_STORE_LIMITS.maxZoneLength),
    detail: boundString(
      String(event.detail ?? ""),
      TELEMETRY_STORE_LIMITS.maxDetailLength,
    ),
  };

  const confidence = sanitizeConfidence(event.confidence);
  if (confidence !== undefined) {
    clean.confidence = confidence;
  }
  const peakTempC = sanitizePeakTempC(event.peakTempC);
  if (peakTempC !== undefined) {
    clean.peakTempC = peakTempC;
  }
  const inferenceMs = sanitizeInferenceMs(event.inferenceMs);
  if (inferenceMs !== undefined) {
    clean.inferenceMs = inferenceMs;
  }
  if (typeof event.operator === "string" && event.operator.length > 0) {
    clean.operator = boundString(
      event.operator,
      TELEMETRY_STORE_LIMITS.maxOperatorLength,
    );
  }
  const metadata = sanitizeMetadata(event.metadata);
  if (metadata) {
    clean.metadata = metadata;
  }

  return clean;
}

export function formatComplianceJSON(
  events: readonly ComplianceEvent[],
  summary: ShiftSummary,
): string {
  const safeEvents = Array.isArray(events)
    ? events
        .filter(
          (entry): entry is ComplianceEvent =>
            Boolean(entry) && typeof entry === "object",
        )
        .map(cloneEventForExport)
    : [];
  const payload: ComplianceExportPayload = {
    schemaVersion: "1.0",
    exportedAt: new Date().toISOString(),
    system: { ...COMPLIANCE_EXPORT_SYSTEM_INFO },
    summary: sanitizeExportSummary(summary),
    events: safeEvents,
  };
  return JSON.stringify(payload, null, 2);
}

const CSV_COLUMNS = [
  "id",
  "timestamp",
  "type",
  "zone",
  "detail",
  "confidence",
  "peakTempC",
  "inferenceMs",
  "operator",
  "metadata",
] as const;

const CSV_HEADER = CSV_COLUMNS.join(",");

export function formatComplianceCSV(
  events: readonly ComplianceEvent[],
): string {
  const len = events.length;
  if (len === 0) {
    return CSV_HEADER;
  }

  const rows = new Array<string>(len + 1);
  rows[0] = CSV_HEADER;
  for (let i = 0; i < len; i += 1) {
    const event = events[i];
    rows[i + 1] =
      `${escapeCsvField(event.id)},${escapeCsvField(event.timestamp)},${escapeCsvField(event.type)},${escapeCsvField(event.zone)},${escapeCsvField(event.detail)},${escapeCsvField(event.confidence)},${escapeCsvField(event.peakTempC)},${escapeCsvField(event.inferenceMs)},${escapeCsvField(event.operator)},${escapeCsvField(event.metadata)}`;
  }

  return rows.join(CSV_CRLF);
}

export class TelemetryStore {
  private readonly storageKey: string;
  private readonly maxEvents: number;
  private readonly maxPersistedBytes: number;
  private readonly storage: StorageLike | null;
  private readonly listeners = new Set<TelemetryListener>();
  private readonly liveListeners = new Set<LiveTelemetryListener>();
  private readonly domBindings = new Map<LiveTelemetryDomRoot, () => void>();
  private shiftId: string;
  private shiftStartedAt: string;

  // Fixed-capacity O(1) circular ring buffer (strictly bounded to maxEvents)
  private readonly ring: (ComplianceEvent | undefined)[];
  private ringHead = 0;
  private ringCount = 0;

  // Incremental O(1) shift counters (exact parity with computeShiftSummary; resyncs on eviction)
  private countDetections = 0;
  private countFalseAlarms = 0;
  private countDeployments = 0;
  private countEstops = 0;
  private countHumanConfirms = 0;
  private countResets = 0;
  private countZoneChanges = 0;
  private inferenceSum = 0;
  private inferenceCount = 0;
  private latestEventMs = Number.NEGATIVE_INFINITY;
  private latestEventTimestamp: string | null = null;
  private summaryDirty = false;

  // Cached frozen compliance snapshots invalidated only on ring/shift mutation
  private cachedOrdered: readonly ComplianceEvent[] | null = EMPTY_FROZEN_EVENTS;
  private cachedSummary: Readonly<ShiftSummary> | null = null;
  private cachedSummaryTabular: ShiftSummaryTabular | null = null;
  private lastPersistedJson: string | null = null;

  // Single-source frozen live telemetry snapshot (zero hot-path object churn)
  private liveState: LiveTelemetryState = INITIAL_LIVE_STATE;
  private cachedLiveTabular: TabularTelemetryFields | null = null;

  // Monotonic post-deploy cooling curve state (482°C -> 68°C) with tracked zero-leak timer
  private coolingCeilingTempC: number | null = null;
  private coolingContinuousTempC: number | null = null;
  private coolingActive = false;
  private coolingTauSec: number = TELEMETRY_DEFAULTS.coolingTauSec;
  private coolingResidualTempC: number = TELEMETRY_DEFAULTS.smotheredPeakTempC;
  private coolingSnapDeltaC: number = TELEMETRY_DEFAULTS.coolingSnapDeltaC;
  private coolingTimerId: ReturnType<typeof globalThis.setInterval> | null = null;

  constructor(options: TelemetryStoreOptions = {}) {
    this.storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY;
    this.maxEvents = clampMaxEvents(options.maxEvents);
    this.maxPersistedBytes = clampMaxPersistedBytes(options.maxPersistedBytes);
    this.storage = resolveSafeStorage(options.storage);
    this.shiftId = boundString(
      options.shiftId && options.shiftId.length > 0
        ? options.shiftId
        : generateId("shift"),
      TELEMETRY_STORE_LIMITS.maxShiftIdLength,
    );
    this.shiftStartedAt =
      normalizeIsoTimestamp(options.shiftStartedAt) ?? new Date().toISOString();
    this.ring = new Array<ComplianceEvent | undefined>(this.maxEvents);

    this.hydrate();
  }

  isPersistenceAvailable(): boolean {
    return this.storage !== null;
  }

  getMaxEvents(): number {
    return this.maxEvents;
  }

  getMaxPersistedBytes(): number {
    return this.maxPersistedBytes;
  }

  getShiftId(): string {
    return this.shiftId;
  }

  getShiftStartedAt(): string {
    return this.shiftStartedAt;
  }

  getRingStats(): TelemetryRingStats {
    return {
      count: this.ringCount,
      capacity: this.maxEvents,
      head: this.ringHead,
    };
  }

  record(input: ComplianceEventInput): ComplianceEvent {
    if (!isComplianceEventType(input.type)) {
      throw new TypeError(`Invalid compliance event type: ${String(input.type)}`);
    }

    const rawId =
      typeof input.id === "string" && input.id.length > 0
        ? input.id
        : generateId("evt");
    const rawZone = typeof input.zone === "string" ? input.zone : "";
    const confidence = sanitizeConfidence(input.confidence);
    const metadata = sanitizeMetadata(input.metadata);
    const sanitizedOperator =
      typeof input.operator === "string" && input.operator.length > 0
        ? boundString(input.operator, TELEMETRY_STORE_LIMITS.maxOperatorLength)
        : undefined;
    const rawDetail =
      typeof input.detail === "string"
        ? input.detail
        : resolveDefaultEventDetail({
            type: input.type,
            confidence,
            operator: sanitizedOperator,
            metadata,
          });

    const event: ComplianceEvent = {
      id: boundString(rawId, TELEMETRY_STORE_LIMITS.maxIdLength),
      timestamp:
        normalizeIsoTimestamp(input.timestamp) ?? new Date().toISOString(),
      type: input.type,
      zone: boundString(rawZone, TELEMETRY_STORE_LIMITS.maxZoneLength),
      detail: boundString(rawDetail, TELEMETRY_STORE_LIMITS.maxDetailLength),
    };

    if (confidence !== undefined) {
      event.confidence = confidence;
    }
    const peakTempC = sanitizePeakTempC(input.peakTempC);
    if (peakTempC !== undefined) {
      event.peakTempC = peakTempC;
    }
    const inferenceMs = sanitizeInferenceMs(input.inferenceMs);
    if (inferenceMs !== undefined) {
      event.inferenceMs = inferenceMs;
    }
    if (sanitizedOperator !== undefined) {
      event.operator = sanitizedOperator;
    }
    if (metadata) {
      event.metadata = metadata;
    }

    this.pushToRing(event);
    if (this.storage !== null || this.listeners.size > 0) {
      const ordered = this.getOrderedInternal();
      this.persist(ordered);
      this.notify(ordered);
    }

    return cloneEvent(event);
  }

  /**
   * Logs an autonomous >20% local-vision AEGIS-DRAG fire-blanket deployment without requiring
   * human confirmation. Enforces strict >20% confidence (supporting fractional >0.20
   * or percentage >20) and refuses deployment while hardwired/app E-Stop is latched.
   */
  recordAutonomousDeployment(
    input: AutonomousDeploymentInput,
  ): AutonomousDeploymentResult {
    if (this.liveState.estopLatched) {
      return { triggered: false, reason: "estop_latched" };
    }
    if (!isAutonomousDeployConfidence(input.confidence)) {
      return { triggered: false, reason: "below_threshold" };
    }

    const deployTimestamp =
      normalizeIsoTimestamp(input.timestamp) ?? new Date().toISOString();
    let detectionEvent: ComplianceEvent | undefined;

    if (input.recordDetection) {
      detectionEvent = this.record({
        type: "detection",
        zone: input.zone,
        timestamp:
          normalizeIsoTimestamp(input.detectionTimestamp) ?? deployTimestamp,
        confidence: input.confidence,
        peakTempC: input.peakTempC,
        inferenceMs: input.inferenceMs,
        detail: input.detectionDetail ?? AUTONOMOUS_DETECTION_DEFAULT_DETAIL,
        metadata: {
          autonomousThresholdPct: TELEMETRY_DEFAULTS.autoDeployThresholdPct,
          ...(isFiniteNumber(input.standoffCm)
            ? { standoffCm: clampInt(input.standoffCm, 5, 400) }
            : {}),
        },
      });
    }

    const deploymentEvent = this.record({
      type: "blanket_deployed",
      zone: input.zone,
      timestamp: deployTimestamp,
      confidence: input.confidence,
      peakTempC: input.peakTempC,
      inferenceMs: input.inferenceMs,
      detail: input.detail ?? AUTONOMOUS_DEPLOY_DEFAULT_DETAIL,
      metadata: {
        autonomous: true,
        thresholdPct: TELEMETRY_DEFAULTS.autoDeployThresholdPct,
        armAngleDeg: TELEMETRY_DEFAULTS.autoDeployArmAngleDeg,
        blanketPreSpread: true,
        ...(isFiniteNumber(input.standoffCm)
          ? { standoffCm: clampInt(input.standoffCm, 5, 400) }
          : {}),
        ...input.metadata,
      },
    });

    return {
      triggered: true,
      ...(detectionEvent ? { detectionEvent } : {}),
      deploymentEvent,
    };
  }

  getEvents(filter?: ComplianceEventFilter): ComplianceEvent[] {
    const hasLimit =
      filter?.limit !== undefined &&
      isFiniteNumber(filter.limit) &&
      filter.limit >= 0;
    const limit = hasLimit ? Math.floor(filter!.limit!) : -1;
    if (limit === 0) {
      return [];
    }

    const ordered = this.getOrderedInternal();
    const filterType = filter?.type;
    const filterZone = filter?.zone;
    const rawSinceMs = filter?.since ? Date.parse(filter.since) : Number.NaN;
    const hasSince = Number.isFinite(rawSinceMs);

    let matched: readonly ComplianceEvent[];
    if (filterType || filterZone || hasSince) {
      const filtered: ComplianceEvent[] = [];
      for (let i = 0; i < ordered.length; i += 1) {
        const event = ordered[i];
        if (filterType && event.type !== filterType) continue;
        if (filterZone && event.zone !== filterZone) continue;
        if (hasSince) {
          const eventMs = Date.parse(event.timestamp);
          if (!Number.isFinite(eventMs) || eventMs < rawSinceMs) continue;
        }
        filtered.push(event);
      }
      matched = filtered;
    } else {
      matched = ordered;
    }

    const slice = limit > 0 && matched.length > limit ? matched.slice(-limit) : matched;
    return slice.map(cloneEvent);
  }

  /** Returns a frozen, chronological compliance-event snapshot with zero allocations when cached. */
  getEventsSnapshot(): readonly ComplianceEvent[] {
    return this.getOrderedInternal();
  }

  getSummary(): ShiftSummary {
    return { ...this.getSummaryInternal() };
  }

  /** Returns a frozen shift summary snapshot with zero allocations when cached. */
  getSummarySnapshot(): Readonly<ShiftSummary> {
    return this.getSummaryInternal();
  }

  /** Returns frozen tabular KPI strings for the current shift with zero allocations when cached. */
  getSummaryTabular(): ShiftSummaryTabular {
    if (this.cachedSummaryTabular === null) {
      this.cachedSummaryTabular = formatShiftSummaryTabular(this.getSummaryInternal());
    }
    return this.cachedSummaryTabular;
  }

  exportJSON(): string {
    const ordered = this.getOrderedInternal();
    return formatComplianceJSON(ordered, this.getSummaryInternal());
  }

  exportCSV(): string {
    return formatComplianceCSV(this.getOrderedInternal());
  }

  subscribe(listener: TelemetryListener): () => void {
    this.listeners.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this.listeners.delete(listener);
    };
  }

  /** Returns the current frozen single-source live telemetry state with zero allocations. */
  getLiveState(): LiveTelemetryState {
    return this.liveState;
  }

  /** Returns frozen tabular live telemetry fields with zero allocations when steady. */
  getLiveTabular(): TabularTelemetryFields {
    if (this.cachedLiveTabular === null) {
      this.cachedLiveTabular = formatTabularTelemetryFields(this.liveState);
    }
    return this.cachedLiveTabular;
  }

  private commitLiveFields(
    scenario: TelemetryScenario,
    rawPeakTempC: number,
    rawConfidencePct: number,
    rawStandoffCm: number,
    rawLatencyMs: number,
    fireActive: boolean,
    extinguished: boolean,
    estopLatched: boolean,
    rawHumanConfirmed: boolean,
    blanketLoaded: boolean,
    zone: string,
  ): LiveTelemetryState {
    const prev = this.liveState;
    const humanConfirmed = estopLatched ? false : rawHumanConfirmed;
    const peakTempC = clampInt(rawPeakTempC, 0, 999);
    const normalizedConf = fireActive
      ? Math.round(Math.min(100, Math.max(0, rawConfidencePct)) * 10) / 10
      : 0;
    const confidencePct = normalizedConf === 0 ? 0 : normalizedConf;
    const standoffCm = clampInt(rawStandoffCm, 5, 400);
    const latencyMs = clampInt(rawLatencyMs, 0, 10000);
    const cooling =
      extinguished && peakTempC > TELEMETRY_DEFAULTS.coolingSettledThresholdC;

    if (
      scenario === prev.scenario &&
      peakTempC === prev.peakTempC &&
      confidencePct === prev.confidencePct &&
      standoffCm === prev.standoffCm &&
      latencyMs === prev.latencyMs &&
      fireActive === prev.fireActive &&
      extinguished === prev.extinguished &&
      cooling === prev.cooling &&
      estopLatched === prev.estopLatched &&
      humanConfirmed === prev.humanConfirmed &&
      blanketLoaded === prev.blanketLoaded &&
      zone === prev.zone
    ) {
      return prev;
    }

    const next = buildLiveTelemetryState(
      {
        scenario,
        peakTempC,
        confidencePct,
        standoffCm,
        latencyMs,
        fireActive,
        extinguished,
        estopLatched,
        humanConfirmed,
        blanketLoaded,
        zone,
      },
      prev.revision + 1,
    );

    this.liveState = next;
    this.cachedLiveTabular = null;
    this.notifyLive(next);
    return next;
  }

  private clearCoolingTimer(): void {
    if (this.coolingTimerId !== null) {
      globalThis.clearInterval(this.coolingTimerId);
      this.coolingTimerId = null;
    }
  }

  private resetCoolingTracking(): void {
    this.clearCoolingTimer();
    this.coolingActive = false;
    this.coolingCeilingTempC = null;
    this.coolingContinuousTempC = null;
    this.coolingTauSec = TELEMETRY_DEFAULTS.coolingTauSec;
    this.coolingResidualTempC = TELEMETRY_DEFAULTS.smotheredPeakTempC;
    this.coolingSnapDeltaC = TELEMETRY_DEFAULTS.coolingSnapDeltaC;
  }

  /** Stops any active cooling timer cleanly without disturbing current live telemetry readings. */
  stopCoolingCurve(): void {
    this.clearCoolingTimer();
    this.coolingActive = false;
  }

  /** Returns true while a monotonic 482°C -> 68°C post-deploy cooling curve is actively descending. */
  isCoolingActive(): boolean {
    return this.coolingActive;
  }

  /** Diagnostic count of live internal interval timers (always 0 after settle, reset, reignite, E-Stop, or dispose). */
  getActiveTimerCount(): number {
    return this.coolingTimerId !== null ? 1 : 0;
  }

  /**
   * Begins deterministic monotonic post-deploy pan cooling (482°C -> 68°C) across all live
   * subscribers and bound DOM nodes. Cancels any prior cooling timer first to prevent leaks.
   */
  startCoolingCurve(options?: StartCoolingOptions): LiveTelemetryState {
    this.clearCoolingTimer();
    const prev = this.liveState;
    if (prev.estopLatched && !prev.extinguished) {
      return prev;
    }

    const residual =
      options?.residualTempC !== undefined && isFiniteNumber(options.residualTempC)
        ? Math.max(0, Math.min(TELEMETRY_DEFAULTS.firePeakTempC, options.residualTempC))
        : TELEMETRY_DEFAULTS.smotheredPeakTempC;
    const tauSec =
      options?.tauSec !== undefined && isFiniteNumber(options.tauSec) && options.tauSec > 0
        ? options.tauSec
        : TELEMETRY_DEFAULTS.coolingTauSec;
    const snapDeltaC =
      options?.snapDeltaC !== undefined &&
      isFiniteNumber(options.snapDeltaC) &&
      options.snapDeltaC >= 0
        ? options.snapDeltaC
        : TELEMETRY_DEFAULTS.coolingSnapDeltaC;

    this.coolingTauSec = tauSec;
    this.coolingResidualTempC = residual;
    this.coolingSnapDeltaC = snapDeltaC;

    const rawStart =
      options?.startTempC !== undefined && isFiniteNumber(options.startTempC)
        ? options.startTempC
        : prev.extinguished && this.coolingCeilingTempC !== null
          ? this.coolingCeilingTempC
          : TELEMETRY_DEFAULTS.firePeakTempC;

    const targetStart = options?.reducedMotion
      ? residual
      : Math.max(residual, Math.min(TELEMETRY_DEFAULTS.firePeakTempC, rawStart));

    this.coolingCeilingTempC = targetStart;
    this.coolingContinuousTempC = targetStart;
    this.coolingActive = targetStart > residual && !prev.estopLatched;

    const next = this.commitLiveFields(
      "smothered",
      targetStart,
      TELEMETRY_DEFAULTS.clearConfidencePct,
      prev.standoffCm,
      prev.latencyMs,
      false,
      true,
      prev.estopLatched,
      prev.humanConfirmed,
      false,
      prev.zone,
    );

    if (options?.autoTick === true && this.coolingActive) {
      const intervalMs =
        options.intervalMs !== undefined && isFiniteNumber(options.intervalMs)
          ? clampInt(options.intervalMs, 16, 1000)
          : TELEMETRY_DEFAULTS.coolingTickMs;
      let lastTickMs = Date.now();
      this.coolingTimerId = globalThis.setInterval(() => {
        const now = Date.now();
        const elapsedSec = Math.max(0, (now - lastTickMs) / 1000);
        lastTickMs = now;
        this.stepCooling(elapsedSec > 0 ? elapsedSec : intervalMs / 1000);
      }, intervalMs);
    }

    return next;
  }

  /**
   * Advances the active monotonic cooling curve deterministically by `dtSec` seconds.
   * Tracks floating-point decay internally so high-frequency 60fps steps converge smoothly
   * all the way to 68°C without rounding stalls, while emitting zero allocations on steady frames.
   */
  stepCooling(
    dtSec: number,
    options?: { tauSec?: number; reducedMotion?: boolean },
  ): LiveTelemetryState {
    const prev = this.liveState;
    if (!prev.extinguished || prev.fireActive || prev.estopLatched) {
      this.stopCoolingCurve();
      return prev;
    }
    if (!this.coolingActive) {
      return prev;
    }

    const residual = this.coolingResidualTempC;
    if (options?.reducedMotion) {
      this.stopCoolingCurve();
      this.coolingCeilingTempC = residual;
      this.coolingContinuousTempC = residual;
      return this.commitLiveFields(
        "smothered",
        residual,
        TELEMETRY_DEFAULTS.clearConfidencePct,
        prev.standoffCm,
        prev.latencyMs,
        false,
        true,
        prev.estopLatched,
        prev.humanConfirmed,
        prev.blanketLoaded,
        prev.zone,
      );
    }

    const baseTemp =
      this.coolingContinuousTempC ?? this.coolingCeilingTempC ?? prev.peakTempC;
    const tauSec =
      options?.tauSec !== undefined && isFiniteNumber(options.tauSec) && options.tauSec > 0
        ? options.tauSec
        : this.coolingTauSec;
    const nextContinuous = computeCoolingTempC(baseTemp, dtSec, {
      residualTempC: residual,
      tauSec,
      snapDeltaC: this.coolingSnapDeltaC,
    });

    const ceiling = this.coolingCeilingTempC ?? TELEMETRY_DEFAULTS.firePeakTempC;
    const monotonic = Math.min(ceiling, nextContinuous);
    this.coolingContinuousTempC = monotonic;
    this.coolingCeilingTempC = monotonic;

    if (monotonic <= residual) {
      this.stopCoolingCurve();
    }

    return this.commitLiveFields(
      "smothered",
      monotonic,
      TELEMETRY_DEFAULTS.clearConfidencePct,
      prev.standoffCm,
      prev.latencyMs,
      false,
      true,
      prev.estopLatched,
      prev.humanConfirmed,
      prev.blanketLoaded,
      prev.zone,
    );
  }

  /**
   * Resets cleanly for a fresh pan fire (Re-ignite / reload 14×14″ blanket):
   * stops any active cooling timer, clears monotonic ceilings, restores 482°C fire state,
   * and preserves any latched NC E-Stop unless `clearEstop: true` is explicitly passed.
   */
  reignite(options?: ReigniteOptions): LiveTelemetryState {
    this.resetCoolingTracking();
    const prev = this.liveState;
    const peakTempC =
      options?.peakTempC !== undefined && isFiniteNumber(options.peakTempC)
        ? options.peakTempC
        : TELEMETRY_DEFAULTS.firePeakTempC;
    const confidencePct =
      options?.confidencePct !== undefined && isFiniteNumber(options.confidencePct)
        ? options.confidencePct
        : TELEMETRY_DEFAULTS.fireConfidencePct;
    const estopLatched = options?.clearEstop === true ? false : prev.estopLatched;
    const zone =
      typeof options?.zone === "string" && options.zone.trim().length > 0
        ? formatZoneDisplayLabel(options.zone)
        : prev.zone;

    return this.commitLiveFields(
      "fire",
      peakTempC,
      confidencePct,
      prev.standoffCm,
      prev.latencyMs,
      true,
      false,
      estopLatched,
      false,
      true,
      zone,
    );
  }

  /**
   * Atomically updates single-source live telemetry state.
   * Performs strict equality checks first so steady-state ticks allocate zero objects
   * and emit zero redundant subscriber or DOM updates.
   */
  updateLiveState(patch: LiveTelemetryPatch): LiveTelemetryState {
    const prev = this.liveState;
    const scenario =
      patch.scenario !== undefined
        ? normalizeTelemetryScenario(patch.scenario)
        : prev.scenario;
    const estopLatched =
      patch.estopLatched !== undefined ? Boolean(patch.estopLatched) : prev.estopLatched;
    const fireActive =
      patch.fireActive !== undefined ? Boolean(patch.fireActive) : prev.fireActive;
    const extinguished =
      patch.extinguished !== undefined ? Boolean(patch.extinguished) : prev.extinguished;
    const blanketLoaded =
      patch.blanketLoaded !== undefined ? Boolean(patch.blanketLoaded) : prev.blanketLoaded;
    const humanConfirmed =
      patch.humanConfirmed !== undefined
        ? Boolean(patch.humanConfirmed)
        : prev.humanConfirmed;
    let rawPeak =
      patch.peakTempC !== undefined && isFiniteNumber(patch.peakTempC)
        ? patch.peakTempC
        : prev.peakTempC;
    const rawConf =
      patch.confidencePct !== undefined && isFiniteNumber(patch.confidencePct)
        ? patch.confidencePct
        : prev.confidencePct;
    const rawStandoff =
      patch.standoffCm !== undefined && isFiniteNumber(patch.standoffCm)
        ? patch.standoffCm
        : prev.standoffCm;
    const rawLatency =
      patch.latencyMs !== undefined && isFiniteNumber(patch.latencyMs)
        ? patch.latencyMs
        : prev.latencyMs;
    const zone =
      typeof patch.zone === "string" && patch.zone.trim().length > 0
        ? formatZoneDisplayLabel(patch.zone)
        : prev.zone;

    if (estopLatched) {
      this.stopCoolingCurve();
    }
    if (!extinguished || fireActive) {
      this.resetCoolingTracking();
    } else if (patch.peakTempC !== undefined && isFiniteNumber(patch.peakTempC)) {
      const residual = this.coolingResidualTempC;
      if (patch.allowNonMonotonic === true) {
        this.clearCoolingTimer();
        const scrubbed = Math.max(residual, Math.min(TELEMETRY_DEFAULTS.firePeakTempC, rawPeak));
        rawPeak = scrubbed;
        this.coolingCeilingTempC = scrubbed;
        this.coolingContinuousTempC = scrubbed;
      } else {
        const ceiling =
          prev.extinguished && this.coolingCeilingTempC !== null
            ? this.coolingCeilingTempC
            : TELEMETRY_DEFAULTS.firePeakTempC;
        rawPeak = Math.max(residual, Math.min(ceiling, rawPeak));
        this.coolingCeilingTempC = rawPeak;
        this.coolingContinuousTempC = rawPeak;
        if (rawPeak <= residual) {
          this.stopCoolingCurve();
        }
      }
    }

    return this.commitLiveFields(
      scenario,
      rawPeak,
      rawConf,
      rawStandoff,
      rawLatency,
      fireActive,
      extinguished,
      estopLatched,
      humanConfirmed,
      blanketLoaded,
      zone,
    );
  }

  /**
   * Transitions cleanly to a canonical scenario preset:
   * - fire: 482°C, 96.4% confidence
   * - steam / steam_plume: 95°C, 0% confidence
   * - decoy / decoy_plate / clear: 27°C, 0% confidence
   * - smothered / extinguished: 68°C, 0% confidence, extinguished=true
   */
  setScenario(
    scenario: TelemetryScenarioInput,
    overrides?: Omit<LiveTelemetryPatch, "scenario">,
  ): LiveTelemetryState {
    const prev = this.liveState;
    const preset = getScenarioTelemetryPreset(scenario);
    const defaultBlanketLoaded =
      preset.scenario === "smothered"
        ? false
        : preset.scenario === "fire"
          ? true
          : prev.blanketLoaded;

    if (!overrides) {
      if (preset.extinguished) {
        this.stopCoolingCurve();
        this.coolingCeilingTempC = preset.peakTempC;
        this.coolingContinuousTempC = preset.peakTempC;
      } else {
        this.resetCoolingTracking();
      }
      return this.commitLiveFields(
        preset.scenario,
        preset.peakTempC,
        preset.confidencePct,
        prev.standoffCm,
        prev.latencyMs,
        preset.fireActive,
        preset.extinguished,
        prev.estopLatched,
        prev.humanConfirmed,
        defaultBlanketLoaded,
        prev.zone,
      );
    }

    const rawPeak =
      overrides.peakTempC !== undefined && isFiniteNumber(overrides.peakTempC)
        ? overrides.peakTempC
        : preset.peakTempC;
    const rawConf =
      overrides.confidencePct !== undefined && isFiniteNumber(overrides.confidencePct)
        ? overrides.confidencePct
        : preset.confidencePct;
    const rawStandoff =
      overrides.standoffCm !== undefined && isFiniteNumber(overrides.standoffCm)
        ? overrides.standoffCm
        : prev.standoffCm;
    const rawLatency =
      overrides.latencyMs !== undefined && isFiniteNumber(overrides.latencyMs)
        ? overrides.latencyMs
        : prev.latencyMs;
    const fireActive =
      overrides.fireActive !== undefined ? Boolean(overrides.fireActive) : preset.fireActive;
    const extinguished =
      overrides.extinguished !== undefined
        ? Boolean(overrides.extinguished)
        : preset.extinguished;
    const estopLatched =
      overrides.estopLatched !== undefined ? Boolean(overrides.estopLatched) : prev.estopLatched;
    const humanConfirmed =
      overrides.humanConfirmed !== undefined
        ? Boolean(overrides.humanConfirmed)
        : prev.humanConfirmed;
    const blanketLoaded =
      overrides.blanketLoaded !== undefined
        ? Boolean(overrides.blanketLoaded)
        : defaultBlanketLoaded;
    const zone =
      typeof overrides.zone === "string" && overrides.zone.trim().length > 0
        ? formatZoneDisplayLabel(overrides.zone)
        : prev.zone;

    if (extinguished && !fireActive) {
      this.stopCoolingCurve();
      const bounded = Math.max(
        this.coolingResidualTempC,
        Math.min(TELEMETRY_DEFAULTS.firePeakTempC, rawPeak),
      );
      this.coolingCeilingTempC = bounded;
      this.coolingContinuousTempC = bounded;
    } else {
      this.resetCoolingTracking();
    }

    return this.commitLiveFields(
      preset.scenario,
      rawPeak,
      rawConf,
      rawStandoff,
      rawLatency,
      fireActive,
      extinguished,
      estopLatched,
      humanConfirmed,
      blanketLoaded,
      zone,
    );
  }

  /**
   * Updates live radiometric pan temperature and optional extinguished flag from one source
   * (enforcing monotonic 482°C -> 68°C cooling while extinguished unless `allowNonMonotonic` is set).
   */
  setLiveTemperature(
    peakTempC: number,
    extinguished?: boolean,
    options?: { allowNonMonotonic?: boolean },
  ): LiveTelemetryState {
    const prev = this.liveState;
    if (!isFiniteNumber(peakTempC)) {
      return prev;
    }
    const nextExtinguished =
      extinguished !== undefined ? Boolean(extinguished) : prev.extinguished;
    let effectiveTemp = peakTempC;

    if (nextExtinguished) {
      const residual = this.coolingResidualTempC;
      if (options?.allowNonMonotonic === true) {
        this.clearCoolingTimer();
        effectiveTemp = Math.max(
          residual,
          Math.min(TELEMETRY_DEFAULTS.firePeakTempC, peakTempC),
        );
      } else {
        const ceiling =
          prev.extinguished && this.coolingCeilingTempC !== null
            ? this.coolingCeilingTempC
            : TELEMETRY_DEFAULTS.firePeakTempC;
        effectiveTemp = Math.max(residual, Math.min(ceiling, peakTempC));
      }
      this.coolingCeilingTempC = effectiveTemp;
      this.coolingContinuousTempC = effectiveTemp;
      if (effectiveTemp <= residual) {
        this.stopCoolingCurve();
      }
    } else {
      this.resetCoolingTracking();
    }

    return this.commitLiveFields(
      prev.scenario,
      effectiveTemp,
      prev.confidencePct,
      prev.standoffCm,
      prev.latencyMs,
      prev.fireActive,
      nextExtinguished,
      prev.estopLatched,
      prev.humanConfirmed,
      prev.blanketLoaded,
      prev.zone,
    );
  }

  /** Updates hardwired NC E-Stop latch state; engaging E-Stop halts active cooling timers and clears humanConfirmed immediately. */
  setEstopLatched(latched: boolean): LiveTelemetryState {
    const prev = this.liveState;
    const isLatched = Boolean(latched);
    if (isLatched) {
      this.stopCoolingCurve();
    }
    return this.commitLiveFields(
      prev.scenario,
      prev.peakTempC,
      prev.confidencePct,
      prev.standoffCm,
      prev.latencyMs,
      prev.fireActive,
      prev.extinguished,
      isLatched,
      isLatched ? false : prev.humanConfirmed,
      prev.blanketLoaded,
      prev.zone,
    );
  }

  /** Applies a normalized HardwareBridge telemetry packet into the single-source live state (zero-alloc when steady). */
  applyHardwarePacket(packet: HardwareTelemetryPacketLike): LiveTelemetryState {
    const prev = this.liveState;
    if (!packet || typeof packet !== "object") {
      return prev;
    }

    const standoffCm = isFiniteNumber(packet.standoff_cm)
      ? packet.standoff_cm
      : prev.standoffCm;
    const latencyMs = isFiniteNumber(packet.inference_ms)
      ? packet.inference_ms
      : prev.latencyMs;
    const zone =
      typeof packet.zone === "string" && packet.zone.trim().length > 0
        ? formatZoneDisplayLabel(packet.zone)
        : prev.zone;

    if (packet.type === "estop") {
      this.stopCoolingCurve();
      return this.commitLiveFields(
        prev.scenario,
        prev.peakTempC,
        prev.confidencePct,
        standoffCm,
        latencyMs,
        prev.fireActive,
        prev.extinguished,
        true,
        false,
        prev.blanketLoaded,
        zone,
      );
    }

    if (packet.type === "fire") {
      this.resetCoolingTracking();
      const confPct = isFiniteNumber(packet.confidence)
        ? (() => {
            const nonNeg = Math.max(0, packet.confidence);
            return nonNeg <= 1 ? nonNeg * 100 : nonNeg;
          })()
        : TELEMETRY_DEFAULTS.fireConfidencePct;
      const peakTempC = isFiniteNumber(packet.peak_temp_c)
        ? packet.peak_temp_c
        : TELEMETRY_DEFAULTS.firePeakTempC;
      return this.commitLiveFields(
        "fire",
        peakTempC,
        confPct,
        standoffCm,
        latencyMs,
        true,
        false,
        prev.estopLatched,
        prev.humanConfirmed,
        prev.blanketLoaded,
        zone,
      );
    }

    if (packet.type !== "clear") {
      return prev;
    }

    const isSmothered = !prev.blanketLoaded;
    const defaultTemp = isSmothered
      ? TELEMETRY_DEFAULTS.smotheredPeakTempC
      : TELEMETRY_DEFAULTS.clearPeakTempC;
    let peakTempC = isFiniteNumber(packet.peak_temp_c)
      ? packet.peak_temp_c
      : defaultTemp;

    if (isSmothered) {
      const residual = this.coolingResidualTempC;
      const ceiling =
        prev.extinguished && this.coolingCeilingTempC !== null
          ? this.coolingCeilingTempC
          : TELEMETRY_DEFAULTS.firePeakTempC;
      peakTempC = Math.max(residual, Math.min(ceiling, peakTempC));
      this.coolingCeilingTempC = peakTempC;
      this.coolingContinuousTempC = peakTempC;
      if (peakTempC <= residual) {
        this.stopCoolingCurve();
      }
    } else {
      this.resetCoolingTracking();
    }

    return this.commitLiveFields(
      isSmothered ? "smothered" : "clear",
      peakTempC,
      TELEMETRY_DEFAULTS.clearConfidencePct,
      standoffCm,
      latencyMs,
      false,
      isSmothered,
      prev.estopLatched,
      prev.humanConfirmed,
      prev.blanketLoaded,
      zone,
    );
  }

  /** Resets live telemetry state back to the armed initial 482°C grill pan fire defaults with zero timer leaks. */
  resetLiveState(): LiveTelemetryState {
    this.resetCoolingTracking();
    return this.commitLiveFields(
      "fire",
      TELEMETRY_DEFAULTS.firePeakTempC,
      TELEMETRY_DEFAULTS.fireConfidencePct,
      TELEMETRY_DEFAULTS.standoffCm,
      TELEMETRY_DEFAULTS.latencyMs,
      true,
      false,
      false,
      false,
      true,
      TELEMETRY_DEFAULTS.defaultZone,
    );
  }

  /** Subscribes to live telemetry state transitions (Set-deduplicated with idempotent cleanup). */
  subscribeLive(
    listener: LiveTelemetryListener,
    options?: { emitImmediately?: boolean },
  ): () => void {
    const alreadyRegistered = this.liveListeners.has(listener);
    this.liveListeners.add(listener);
    if (options?.emitImmediately && !alreadyRegistered) {
      try {
        listener(this.liveState);
      } catch {
        // Isolate subscriber errors
      }
    }
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this.liveListeners.delete(listener);
    };
  }

  /**
   * Synchronizes #vision-peak-temp, #phone-ops-temp, confidence, standoff, and latency
   * DOM nodes from this single source of truth, writing only when values change.
   */
  syncLiveDom(root?: LiveTelemetryDomRoot | null): boolean {
    const doc =
      root !== undefined
        ? root
        : typeof document !== "undefined"
          ? (document as unknown as LiveTelemetryDomRoot)
          : null;
    if (!doc || typeof doc.getElementById !== "function") {
      return false;
    }

    const s = this.liveState;
    let mutated = false;

    const writeText = (id: string, text: string): LiveTelemetryDomElement | null => {
      const el = doc.getElementById(id);
      if (!el) return null;
      ensureDomTabularNums(el);
      if (writeDomTextInPlace(el, text)) {
        mutated = true;
      }
      return el;
    };

    writeText("vision-peak-temp", s.visionTempText);
    const phoneOpsTemp = writeText("phone-ops-temp", s.phoneOpsTempText);
    if (phoneOpsTemp) {
      if (phoneOpsTemp.dataset) {
        const tempStr = String(s.peakTempC);
        const extStr = s.extinguished ? "true" : "false";
        const coolStr = s.cooling ? "true" : "false";
        if (phoneOpsTemp.dataset.tempC !== tempStr) {
          phoneOpsTemp.dataset.tempC = tempStr;
          mutated = true;
        }
        if (phoneOpsTemp.dataset.extinguished !== extStr) {
          phoneOpsTemp.dataset.extinguished = extStr;
          mutated = true;
        }
        if (phoneOpsTemp.dataset.cooling !== coolStr) {
          phoneOpsTemp.dataset.cooling = coolStr;
          mutated = true;
        }
      }
      if (phoneOpsTemp.classList) {
        const nextTone = resolveLiveTempTone(s.peakTempC, s.extinguished, s.cooling);
        for (const tone of LIVE_TEMP_TONES) {
          if (tone !== nextTone && phoneOpsTemp.classList.contains(tone)) {
            phoneOpsTemp.classList.remove(tone);
            mutated = true;
          }
        }
        if (!phoneOpsTemp.classList.contains(nextTone)) {
          phoneOpsTemp.classList.add(nextTone);
          mutated = true;
        }
      }
    }

    writeText("vision-conf-value", s.confidenceText);
    writeText("vision-standoff-cm", s.standoffText);
    writeText("phone-ops-standoff", s.standoffText);
    writeText("supervisor-standoff-val", s.standoffText);
    writeText("vision-inference-ms", s.latencyText);
    writeText("phone-ops-latency", s.latencyText);

    return mutated;
  }

  /**
   * Synchronizes Supervisor KPI DOM nodes (#kpi-detections, #kpi-rejected,
   * #kpi-deployments, #kpi-latency, #sup-shift-summary) from cached tabular snapshots,
   * writing only when values change.
   */
  syncSupervisorKpisDom(root?: LiveTelemetryDomRoot | null): boolean {
    const doc =
      root !== undefined
        ? root
        : typeof document !== "undefined"
          ? (document as unknown as LiveTelemetryDomRoot)
          : null;
    if (!doc || typeof doc.getElementById !== "function") {
      return false;
    }

    const kpis = this.getSummaryTabular();
    let mutated = false;

    const writeText = (id: string, text: string): void => {
      const el = doc.getElementById(id);
      if (!el) return;
      ensureDomTabularNums(el);
      if (writeDomTextInPlace(el, text)) {
        mutated = true;
      }
    };

    writeText("kpi-detections", kpis.detections);
    writeText("kpi-rejected", kpis.falseAlarmsRejected);
    writeText("kpi-deployments", kpis.confirmedDeployments);
    writeText("kpi-latency", kpis.avgLatency);

    const summaryHost = doc.getElementById("sup-shift-summary");
    if (summaryHost?.dataset && summaryHost.dataset.totalEvents !== kpis.totalEvents) {
      summaryHost.dataset.totalEvents = kpis.totalEvents;
      mutated = true;
    }

    return mutated;
  }

  /**
   * Binds a DOM root to live telemetry and Supervisor KPI updates with automatic
   * deduplication per root so repeated mounts never stack duplicate listeners.
   */
  bindLiveDom(root?: LiveTelemetryDomRoot | null): () => void {
    const doc =
      root !== undefined
        ? root
        : typeof document !== "undefined"
          ? (document as unknown as LiveTelemetryDomRoot)
          : null;
    if (!doc || typeof doc.getElementById !== "function") {
      return () => {};
    }

    const existing = this.domBindings.get(doc);
    if (existing) {
      this.syncLiveDom(doc);
      this.syncSupervisorKpisDom(doc);
      return existing;
    }

    const syncListener: LiveTelemetryListener = () => {
      this.syncLiveDom(doc);
    };
    const syncKpiListener: TelemetryListener = () => {
      this.syncSupervisorKpisDom(doc);
    };
    const unsubscribeLive = this.subscribeLive(syncListener);
    const unsubscribeKpis = this.subscribe(syncKpiListener);
    this.syncLiveDom(doc);
    this.syncSupervisorKpisDom(doc);

    let active = true;
    const unbind = () => {
      if (!active) return;
      active = false;
      unsubscribeLive();
      unsubscribeKpis();
      if (this.domBindings.get(doc) === unbind) {
        this.domBindings.delete(doc);
      }
    };
    this.domBindings.set(doc, unbind);
    return unbind;
  }

  /** Diagnostic listener counts for leak verification in tests and teardown paths. */
  getListenerCounts(): TelemetryListenerCounts {
    return {
      compliance: this.listeners.size,
      live: this.liveListeners.size,
      domBindings: this.domBindings.size,
    };
  }

  /** Removes all compliance listeners, live listeners, DOM bindings, and active cooling timers cleanly. */
  dispose(): void {
    this.resetCoolingTracking();
    for (const unbind of Array.from(this.domBindings.values())) {
      unbind();
    }
    this.domBindings.clear();
    this.listeners.clear();
    this.liveListeners.clear();
  }

  clear(): void {
    if (this.ringCount === 0) {
      return;
    }
    this.clearRing();
    if (this.storage !== null || this.listeners.size > 0) {
      const ordered = this.getOrderedInternal();
      this.persist(ordered);
      this.notify(ordered);
    }
  }

  resetShift(shiftId?: string): void {
    this.shiftId = boundString(
      shiftId && shiftId.length > 0 ? shiftId : generateId("shift"),
      TELEMETRY_STORE_LIMITS.maxShiftIdLength,
    );
    this.shiftStartedAt = new Date().toISOString();
    this.lastPersistedJson = null;
    this.clearRing();
    if (this.storage !== null || this.listeners.size > 0) {
      const ordered = this.getOrderedInternal();
      this.persist(ordered);
      this.notify(ordered);
    }
  }

  private invalidateComplianceCache(): void {
    this.cachedOrdered = this.ringCount === 0 ? EMPTY_FROZEN_EVENTS : null;
    this.cachedSummary = null;
    this.cachedSummaryTabular = null;
  }

  private getOrderedInternal(): readonly ComplianceEvent[] {
    if (this.cachedOrdered === null) {
      this.cachedOrdered = this.readRingChronological();
    }
    return this.cachedOrdered;
  }

  private getSummaryInternal(): Readonly<ShiftSummary> {
    if (this.cachedSummary !== null) {
      return this.cachedSummary;
    }

    if (this.summaryDirty) {
      const recomputed = computeShiftSummary(
        this.getOrderedInternal(),
        this.shiftStartedAt,
      );
      this.cachedSummary = Object.freeze(recomputed);
      return this.cachedSummary;
    }

    const rawAvg =
      this.inferenceCount > 0
        ? Math.round((this.inferenceSum / this.inferenceCount) * 10) / 10
        : 0;
    const avgInferenceMs = rawAvg === 0 ? 0 : rawAvg;

    this.cachedSummary = Object.freeze({
      totalDetections: this.countDetections,
      falseAlarmsRejected: this.countFalseAlarms,
      confirmedDeployments: this.countDeployments,
      estopActivations: this.countEstops,
      avgInferenceMs,
      humanConfirmations: this.countHumanConfirms,
      systemResets: this.countResets,
      zoneChanges: this.countZoneChanges,
      totalEvents: this.ringCount,
      shiftStartedAt: this.shiftStartedAt,
      lastEventAt: this.ringCount > 0 ? this.latestEventTimestamp : null,
    });
    return this.cachedSummary;
  }

  private pushToRing(event: ComplianceEvent): void {
    const frozen = freezeEventInPlace(event);
    if (this.ringCount < this.maxEvents) {
      const tailIndex = (this.ringHead + this.ringCount) % this.maxEvents;
      this.ring[tailIndex] = frozen;
      this.ringCount += 1;
      if (!this.summaryDirty) {
        switch (frozen.type) {
          case "detection":
            this.countDetections += 1;
            break;
          case "false_alarm_rejected":
            this.countFalseAlarms += 1;
            break;
          case "human_confirm":
            this.countHumanConfirms += 1;
            break;
          case "blanket_deployed":
            this.countDeployments += 1;
            break;
          case "manual_estop":
            this.countEstops += 1;
            break;
          case "system_reset":
            this.countResets += 1;
            break;
          case "zone_change":
            this.countZoneChanges += 1;
            break;
        }
        const inferenceMs = sanitizeInferenceMs(frozen.inferenceMs);
        if (inferenceMs !== undefined) {
          this.inferenceSum += inferenceMs;
          this.inferenceCount += 1;
        }
        const eventMs = Date.parse(frozen.timestamp);
        if (Number.isFinite(eventMs)) {
          if (eventMs >= this.latestEventMs) {
            this.latestEventMs = eventMs;
            this.latestEventTimestamp = frozen.timestamp;
          }
        } else {
          this.summaryDirty = true;
        }
      }
    } else {
      // Ring buffer full: overwrite oldest slot in O(1); recompute summary lazily for exact FP parity
      this.ring[this.ringHead] = frozen;
      this.ringHead = (this.ringHead + 1) % this.maxEvents;
      this.summaryDirty = true;
    }
    this.invalidateComplianceCache();
  }

  private clearRing(): void {
    this.ring.fill(undefined);
    this.ringHead = 0;
    this.ringCount = 0;
    this.countDetections = 0;
    this.countFalseAlarms = 0;
    this.countDeployments = 0;
    this.countEstops = 0;
    this.countHumanConfirms = 0;
    this.countResets = 0;
    this.countZoneChanges = 0;
    this.inferenceSum = 0;
    this.inferenceCount = 0;
    this.latestEventMs = Number.NEGATIVE_INFINITY;
    this.latestEventTimestamp = null;
    this.summaryDirty = false;
    this.invalidateComplianceCache();
  }

  private readRingChronological(): readonly ComplianceEvent[] {
    if (this.ringCount === 0) {
      return EMPTY_FROZEN_EVENTS;
    }
    const ordered: ComplianceEvent[] = new Array<ComplianceEvent>(this.ringCount);
    for (let i = 0; i < this.ringCount; i += 1) {
      ordered[i] = this.ring[(this.ringHead + i) % this.maxEvents] as ComplianceEvent;
    }
    return Object.freeze(ordered);
  }

  private hydrate(): void {
    if (!this.storage) {
      return;
    }

    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw || raw.length > this.maxPersistedBytes * 4) {
        return;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return;
      }

      const payload = parsed as Partial<PersistedShiftPayload>;
      if (payload.version !== undefined && payload.version !== 1) {
        return;
      }
      if (
        Object.prototype.hasOwnProperty.call(payload, "shiftId") &&
        typeof payload.shiftId === "string" &&
        payload.shiftId.length > 0
      ) {
        this.shiftId = boundString(
          payload.shiftId,
          TELEMETRY_STORE_LIMITS.maxShiftIdLength,
        );
      }
      const validShiftStart = Object.prototype.hasOwnProperty.call(
        payload,
        "shiftStartedAt",
      )
        ? normalizeIsoTimestamp(payload.shiftStartedAt)
        : null;
      if (validShiftStart) {
        this.shiftStartedAt = validShiftStart;
      }
      if (
        Object.prototype.hasOwnProperty.call(payload, "events") &&
        Array.isArray(payload.events)
      ) {
        this.clearRing();
        const startIdx = Math.max(0, payload.events.length - this.maxEvents * 2);
        for (let i = startIdx; i < payload.events.length; i += 1) {
          const clean = sanitizePersistedEvent(payload.events[i]);
          if (clean) {
            this.pushToRing(clean);
          }
        }
      }
      this.lastPersistedJson = raw;
    } catch {
      // Gracefully ignore unreadable or corrupt persisted telemetry
    }
  }

  private serializeBoundedPayload(events: readonly ComplianceEvent[]): string {
    const buildJson = (slice: readonly ComplianceEvent[]): string => {
      const payload = {
        version: 1 as const,
        shiftId: this.shiftId,
        shiftStartedAt: this.shiftStartedAt,
        events: slice,
      };
      return JSON.stringify(payload);
    };

    const fullJson = buildJson(events);
    if (utf8ByteLength(fullJson) <= this.maxPersistedBytes || events.length === 0) {
      return fullJson;
    }

    // Binary search for the smallest oldest-event drop count that fits within maxPersistedBytes
    let low = 1;
    let high = events.length;
    let bestJson = buildJson([]);
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const candidate = buildJson(events.slice(mid));
      if (utf8ByteLength(candidate) <= this.maxPersistedBytes) {
        bestJson = candidate;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
    return bestJson;
  }

  private persist(ordered: readonly ComplianceEvent[] = this.getOrderedInternal()): void {
    if (!this.storage) {
      return;
    }

    const boundedJson = this.serializeBoundedPayload(ordered);
    if (boundedJson === this.lastPersistedJson) {
      return;
    }

    try {
      this.storage.setItem(this.storageKey, boundedJson);
      this.lastPersistedJson = boundedJson;
      return;
    } catch {
      // Retry with smaller recent tail on QuotaExceededError so newest safety events persist
    }

    if (ordered.length === 0) {
      try {
        this.storage.removeItem(this.storageKey);
        this.lastPersistedJson = null;
      } catch {
        // Ignore restricted storage removal failures
      }
      return;
    }

    const retryCounts = [
      Math.floor(ordered.length / 2),
      Math.min(16, ordered.length),
      1,
    ];
    for (const keepCount of retryCounts) {
      if (keepCount <= 0 || keepCount >= ordered.length) continue;
      try {
        const retryJson = this.serializeBoundedPayload(ordered.slice(-keepCount));
        this.storage.setItem(this.storageKey, retryJson);
        this.lastPersistedJson = retryJson;
        return;
      } catch {
        // Continue shrinking until quota allows or degrade gracefully in memory
      }
    }
  }

  private notify(ordered: readonly ComplianceEvent[] = this.getOrderedInternal()): void {
    if (this.listeners.size === 0) {
      return;
    }
    const summary = this.getSummaryInternal();
    for (const listener of this.listeners) {
      try {
        listener(ordered, summary);
      } catch {
        // Isolate subscriber errors so telemetry recording never breaks
      }
    }
  }

  private notifyLive(state: LiveTelemetryState): void {
    if (this.liveListeners.size === 0) {
      return;
    }
    for (const listener of this.liveListeners) {
      try {
        listener(state);
      } catch {
        // Isolate subscriber errors so live telemetry sync never breaks
      }
    }
  }
}

export function createTelemetryStore(
  options?: TelemetryStoreOptions,
): TelemetryStore {
  return new TelemetryStore(options);
}

export const telemetryStore = new TelemetryStore();
