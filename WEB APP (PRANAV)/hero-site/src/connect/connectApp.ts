import "../styles/connect.css";
import type { HardwareBridge, HardwarePacket } from "../bridge/hardwareBridge";
import type {
  SimCameraState,
  SimKitchenCameraController,
} from "./simKitchenCamera";

type VisionMode = SimCameraState["visionMode"];
type ThermalPalette = SimCameraState["palette"];
type AlertState = "offline" | "clear" | "fire" | "deploying" | "smothered" | "estop";
type AlertBadgeKind = "FIRE" | "AUTO DEPLOY" | "CLEAR" | "E-STOP";
type AlertSeverityAttr = "fire" | "deploy" | "clear" | "estop";

interface DetectionBox {
  x?: number;
  y?: number;
  w?: number;
  width?: number;
  h?: number;
  height?: number;
  leftPct?: number;
  topPct?: number;
  widthPct?: number;
  heightPct?: number;
}

interface TelemetryState {
  status?: string | null;
  fireActive?: boolean | null;
  fireExtinguished?: boolean | null;
  blanketLoaded?: boolean | null;
  passiveDragReady?: boolean | null;
  deploying?: boolean | null;
  confidence?: number | null;
  peakTempC?: number | null;
  standoffCm?: number | null;
  xOffsetCm?: number | null;
  throttle?: number | null;
  steer?: number | null;
  ledBarOn?: boolean | null;
  deployProgress?: number | null;
  autoDeployThresholdPct?: number | null;
  detections?: DetectionBox[] | null;
  updatedAt?: string | null;
}

interface BackendAlert {
  id?: string;
  event?: string;
  alert?: string;
  code?: string;
  level?: string;
  type?: string;
  kind?: string;
  severity?: string;
  badge?: string;
  title?: string;
  detail?: string;
  message?: string;
  text?: string;
  fireDetected?: boolean;
  autonomous?: boolean;
  confidence?: number | null;
  timestamp?: string | number;
}

interface NormalizedAlert {
  key: string;
  badge: AlertBadgeKind;
  severityAttr: AlertSeverityAttr;
  message: string;
  timeText: string;
  timestampMs: number;
  seq: number;
}

interface RoverInfo {
  name?: string;
  board?: string;
  isSimulator?: boolean;
}

interface PublicState {
  roverConnected?: boolean;
  roverInfo?: RoverInfo | null;
  simulationRunning?: boolean;
  simulatorRunning?: boolean;
  manualStop?: boolean;
  manualStopReason?: string | null;
  drive?: { throttle?: number | null; steer?: number | null; speedLimit?: number | null };
  actuators?: { passiveDragReady?: boolean | null; ledBarOn?: boolean | null };
  vision?: { mode?: string; palette?: string };
  telemetry?: TelemetryState;
  camera?: { connected?: boolean; fps?: number | null; width?: number; height?: number };
  alerts?: BackendAlert[];
  lastSeenAt?: string | number | null;
}

const FALLBACK_WS_URL = "ws://127.0.0.1:8787/ws?role=operator";
const FALLBACK_HTTP_BASE = "http://127.0.0.1:8787";
const PAIRING_STORAGE_KEY = "pyro.pairingCode";
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 10_000;
const MAX_RECONNECT_ATTEMPTS = 8;
const ESTOP_ACK_TIMEOUT_MS = 1500;
const PING_INTERVAL_MS = 15_000;
const MAX_ALERTS = 25;

const ESTOP_UNDELIVERED_TITLE = "Stop not delivered";
const ESTOP_UNDELIVERED_REASON =
  "Connect to backend or USB-C serial to send E-stop, or use the physical switch on Pyro.";
const AUTO_DEPLOY_CONFIDENCE_THRESHOLD = 20;
const AUTO_THRESHOLD_NOTE =
  `>${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% confidence \u2014 AEGIS-DRAG passive yellow fire blanket armed (0.25 ft / 7.62 cm camera-to-fire stop, 0 arm motors)`;

const TEXT_ENTRY_INPUT_TYPES = new Set([
  "text",
  "search",
  "url",
  "email",
  "password",
  "tel",
  "number",
]);

export function isTextEntryElement(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (
    el.isContentEditable ||
    el.getAttribute("contenteditable") === "true" ||
    el.getAttribute("contenteditable") === ""
  ) {
    return true;
  }
  if (el.tagName === "INPUT") {
    const inputType = ((el as HTMLInputElement).type || "text").toLowerCase();
    return TEXT_ENTRY_INPUT_TYPES.has(inputType);
  }
  return false;
}

export function isInteractiveSpaceTarget(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (isTextEntryElement(el)) return true;
  return Boolean(el.closest('button, a, summary, select, [role="button"]'));
}

function getEl<T extends Element>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function setText(el: Element | null, text: string): void {
  if (el && el.textContent !== text) {
    el.textContent = text;
  }
}

function setData(el: HTMLElement | null, key: string, value: string): void {
  if (el && el.dataset[key] !== value) {
    el.dataset[key] = value;
  }
}

function setPressed(el: Element | null, pressed: boolean): void {
  if (!el) return;
  const next = pressed ? "true" : "false";
  if (el.getAttribute("aria-pressed") !== next) el.setAttribute("aria-pressed", next);
}

const STATIC_ALERT_COPY: Record<AlertState, readonly [string, string, string, string]> = {
  offline: [
    "Offline",
    "Click Try the simulator or connect your Pyro rover to monitor live fire alerts.",
    "No live feed",
    "Offline",
  ],
  clear: [
    "All clear \u2014 no fire detected",
    `Monitoring live feed \u00b7 ${AUTO_THRESHOLD_NOTE}.`,
    "All clear",
    "All clear",
  ],
  fire: ["Pan fire detected", AUTO_THRESHOLD_NOTE, "Pan fire detected", "Pan fire detected"],
  deploying: [
    "AEGIS-DRAG active \u2014 4WD floor-drag smother pass",
    `100% passive floor-dragging fiberglass fire blanket gliding over the flame (>${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% confidence, zero arm motors).`,
    "AEGIS-DRAG active",
    "Smothering",
  ],
  smothered: [
    "Fire smothered \u2014 AEGIS-DRAG sealed",
    "Front yellow passive fiberglass fire blanket covers the fire directly at 0.25 ft (7.62 cm) camera-to-fire stop. Inspect feed before resetting.",
    "Fire smothered",
    "Fire smothered",
  ],
  estop: [
    "Emergency stop engaged",
    "All 4WD drive motors halted and autonomous AEGIS-DRAG smothering locked until E-stop is cleared.",
    "Emergency stop",
    "E-stop engaged",
  ],
};

function clampNum(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finiteOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === "string" && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return Date.now();
}

function formatClock(ts: number, withSec = false): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return withSec ? "--:--:--" : "--:--";
  const p = (n: number) => String(n).padStart(2, "0");
  return withSec
    ? `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    : `${p(d.getHours())}:${p(d.getMinutes())}`;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function normalizeVisionMode(raw: unknown): VisionMode {
  const lower = String(raw || "")
    .trim()
    .toLowerCase();
  if (lower === "rgb" || lower === "thermal" || lower === "detection") {
    return lower;
  }
  return "detection";
}

function normalizeThermalPalette(raw: unknown): ThermalPalette {
  const lower = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (lower === "ironbow" || lower === "white_hot" || lower === "arctic") {
    return lower;
  }
  return "ironbow";
}

function getWindowHttpLoc(): Location | null {
  if (
    typeof window !== "undefined" &&
    (window.location.protocol === "http:" || window.location.protocol === "https:") &&
    window.location.host
  ) {
    return window.location;
  }
  return null;
}

function getDefaultWsOrigin(): string {
  const loc = getWindowHttpLoc();
  return loc
    ? `${loc.protocol === "https:" ? "wss:" : "ws:"}//${loc.host}`
    : "ws://127.0.0.1:8787";
}

function getDefaultWsUrl(): string {
  const loc = getWindowHttpLoc();
  return loc ? `${getDefaultWsOrigin()}/ws?role=operator` : FALLBACK_WS_URL;
}

function normalizeWsUrl(raw: string, pairingCode = ""): string {
  const trimmed = raw.trim();
  const baseUrl = !trimmed
    ? getDefaultWsUrl()
    : trimmed.startsWith("/")
      ? `${getDefaultWsOrigin()}${trimmed}`
      : trimmed;

  const cleanCode = pairingCode.trim();
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      parsed.protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
    }
    if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") return baseUrl;
    if (!parsed.pathname || parsed.pathname === "/") parsed.pathname = "/ws";
    if (!parsed.searchParams.has("role")) parsed.searchParams.set("role", "operator");
    if (cleanCode) parsed.searchParams.set("code", cleanCode);
    return parsed.toString();
  } catch {
    if (!cleanCode) return baseUrl;
    return `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}code=${encodeURIComponent(cleanCode)}`;
  }
}

function deriveRoverWsUrl(operatorWsUrl: string): string {
  try {
    const parsed = new URL(normalizeWsUrl(operatorWsUrl));
    parsed.searchParams.set("role", "rover");
    parsed.searchParams.delete("code");
    return parsed.toString();
  } catch {
    return "ws://127.0.0.1:8787/ws?role=rover";
  }
}

function deriveHttpBase(wsUrl: string): string {
  try {
    const parsed = new URL(normalizeWsUrl(wsUrl));
    return `${parsed.protocol === "wss:" || parsed.protocol === "https:" ? "https:" : "http:"}//${parsed.host}`;
  } catch {
    return getWindowHttpLoc()?.origin || FALLBACK_HTTP_BASE;
  }
}

const ALERT_META: Record<
  AlertSeverityAttr,
  { badge: AlertBadgeKind; severityAttr: AlertSeverityAttr }
> = {
  fire: { badge: "FIRE", severityAttr: "fire" },
  deploy: { badge: "AUTO DEPLOY", severityAttr: "deploy" },
  clear: { badge: "CLEAR", severityAttr: "clear" },
  estop: { badge: "E-STOP", severityAttr: "estop" },
};

const DIRECT_SEVERITY: Record<string, AlertSeverityAttr> = {
  "e-stop": "estop",
  estop: "estop",
  "auto deploy": "deploy",
  deploy: "deploy",
  fire: "fire",
  clear: "clear",
};

function classifyAlert(raw: BackendAlert): {
  badge: AlertBadgeKind;
  severityAttr: AlertSeverityAttr;
} {
  const direct =
    DIRECT_SEVERITY[String(raw.badge || "").trim().toLowerCase()] ??
    DIRECT_SEVERITY[String(raw.level || raw.severity || "").trim().toLowerCase()];
  if (direct) return ALERT_META[direct];

  const level = String(raw.level || raw.severity || "").toLowerCase();
  const descriptor = [
    raw.code,
    raw.event,
    typeof raw.alert === "string" ? raw.alert : "",
    raw.kind,
    raw.type !== "alert" ? raw.type : "",
    raw.title,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (/(estop_clear|clear_estop|e-?stop cleared|stop cleared)/.test(descriptor)) {
    return ALERT_META.clear;
  }
  if (
    /(e-?stop|manual_stop|emergency_stop|emergency stop)/.test(descriptor) ||
    /(estop|emergency)/.test(level)
  ) {
    return ALERT_META.estop;
  }
  if (/(autonomous_deploy|manual_deploy|auto_deploy|deploy_start|deploying|arm_swing|swinging)/.test(descriptor)) {
    return ALERT_META.deploy;
  }
  if (/(smother|extinguish|all_clear|all clear|\bclear\b|patrol|reload|reset|safe)/.test(descriptor)) {
    return ALERT_META.clear;
  }
  if (
    /(fire|flame|thermal|smoke|hot)/.test(descriptor) ||
    raw.fireDetected === true ||
    /(critical|danger|warn|warning|alert)/.test(level)
  ) {
    return ALERT_META.fire;
  }
  return ALERT_META.clear;
}

let alertOrderSeq = 0;

function normalizeAlert(raw: BackendAlert): NormalizedAlert | null {
  if (!raw || typeof raw !== "object") return null;
  const { badge, severityAttr } = classifyAlert(raw);
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const detail =
    typeof raw.detail === "string"
      ? raw.detail.trim()
      : typeof raw.message === "string"
        ? raw.message.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "";

  let message = "";
  if (title && detail && !detail.toLowerCase().startsWith(title.toLowerCase())) {
    message = `${title} \u2014 ${detail}`;
  } else {
    message = detail || title;
  }

  if (!message) {
    const fallbackByBadge: Record<AlertBadgeKind, string> = {
      FIRE: "Pan fire detected",
      "AUTO DEPLOY": "Autonomous AEGIS-DRAG passive floor-dragging blanket pass started",
      CLEAR: "All clear \u2014 no fire detected",
      "E-STOP": "Emergency stop engaged",
    };
    message = fallbackByBadge[badge];
  }

  const timestampMs = parseTimestampMs(raw.timestamp);
  const key =
    typeof raw.id === "string" && raw.id.trim()
      ? raw.id.trim()
      : `${badge}|${message}|${Math.floor(timestampMs / 1000)}`;

  alertOrderSeq += 1;
  return {
    key,
    badge,
    severityAttr,
    message,
    timeText: formatClock(timestampMs, true),
    timestampMs,
    seq: alertOrderSeq,
  };
}

function setEstopButtonState(btn: HTMLButtonElement | null, latched: boolean): void {
  if (!btn) return;
  setPressed(btn, latched);
  btn.classList.toggle("is-latched", latched);
  setData(btn, "latched", latched ? "true" : "false");
}

function initConnectConsole(): void {
  // Header & 3-step connection indicators
  const roverStatusPill = getEl<HTMLElement>("rover-status-pill");
  const roverStatusDot = getEl<HTMLElement>("rover-status-dot");
  const roverStatusLabel = getEl<HTMLElement>("rover-status-label");

  const stepBackend = getEl<HTMLElement>("step-backend");
  const stepRover = getEl<HTMLElement>("step-rover");
  const stepCamera = getEl<HTMLElement>("step-camera");

  // Simulator & Advanced connection panel
  const btnSimToggle = getEl<HTMLButtonElement>("btn-sim-toggle");
  const connectAdvanced = getEl<HTMLElement>("connect-advanced");
  const wsInput = getEl<HTMLInputElement>("backend-ws-url");
  const pairingCodeInput = getEl<HTMLInputElement>("pairing-code-input");
  const btnWsToggle = getEl<HTMLButtonElement>("btn-ws-toggle");
  const btnSerialConnect = getEl<HTMLButtonElement>("btn-serial-connect");
  const roverCliCmd = getEl<HTMLElement>("rover-cli-cmd");

  // Camera viewport & controls
  const connectToast = getEl<HTMLElement>("connect-toast");
  const connectToastText = getEl<HTMLElement>("connect-toast-text");
  const fireAlertBanner = getEl<HTMLElement>("fire-alert-banner");
  const fireAlertTag =
    getEl<HTMLElement>("fire-alert-tag") ??
    fireAlertBanner?.querySelector<HTMLElement>(".fire-alert-banner-tag") ??
    null;
  const fireAlertSummary = getEl<HTMLElement>("fire-alert-summary");
  const cameraFirePill = getEl<HTMLElement>("camera-fire-pill");
  const paletteGroup = getEl<HTMLElement>("palette-group");
  const btnIgniteTest = getEl<HTMLButtonElement>("btn-ignite-test");
  const btnReloadBlanket = getEl<HTMLButtonElement>("btn-reload-blanket");
  const cameraViewport = getEl<HTMLElement>("camera-viewport");
  const simCameraHost = getEl<HTMLElement>("sim-camera-host");
  const cameraImg = getEl<HTMLImageElement>("camera-feed-img");
  const cameraDetBox = getEl<SVGElement>("camera-det-box");
  const cameraEmpty = getEl<HTMLElement>("camera-empty");

  // Fire status card & live alerts feed
  const fireStatusCard = getEl<HTMLElement>("fire-status-card");
  const freshnessLabel = getEl<HTMLElement>("freshness-label");
  const fireStatusHeadline = getEl<HTMLElement>("fire-status-headline");
  const fireStatusCopy = getEl<HTMLElement>("fire-status-copy");
  const aegisDragBadge = getEl<HTMLElement>("aegis-drag-badge");
  const aegisDragLabel = getEl<HTMLElement>("aegis-drag-label");
  const alertsCount = getEl<HTMLElement>("alerts-count");
  const alertsList = getEl<HTMLElement>("alerts-list");
  const alertsEmpty = getEl<HTMLElement>("alerts-empty");

  // Mobile sticky safety bar
  const mobileFirePill = getEl<HTMLElement>("mobile-fire-pill");
  const mobileFireLabel = getEl<HTMLElement>("mobile-fire-label");

  // Emergency Stop module & buttons
  const estopModule = getEl<HTMLElement>("estop-module");
  const estopStatusText = getEl<HTMLElement>("estop-status-text");
  const estopWarning = getEl<HTMLElement>("estop-warning");
  const estopWarningReason = getEl<HTMLElement>("estop-warning-reason");
  const btnHeaderEstop = getEl<HTMLButtonElement>("btn-connect-estop");
  const btnDeckEstop = getEl<HTMLButtonElement>("btn-deck-estop");
  const btnMobileEstop = getEl<HTMLButtonElement>("btn-mobile-estop");
  const btnClearEstop = getEl<HTMLButtonElement>("btn-clear-estop");

  const initialSimLabel = btnSimToggle?.textContent?.trim() || "Try the simulator";
  const initialSerialLabel = btnSerialConnect?.textContent?.trim() || "USB-C serial E-stop";

  if (wsInput) {
    wsInput.value = getDefaultWsUrl();
  }

  // Pairing code state
  let pairingCode = "";
  try {
    const saved = window.sessionStorage.getItem(PAIRING_STORAGE_KEY)?.trim() || "";
    const fromInput = pairingCodeInput?.value.trim() || "";
    pairingCode = fromInput || saved;
    if (pairingCodeInput && pairingCode) {
      pairingCodeInput.value = pairingCode;
    }
  } catch {
    pairingCode = pairingCodeInput?.value.trim() || "";
  }

  // Connection & runtime state
  let ws: WebSocket | null = null;
  let wsConnected = false;
  let wsConnecting = false;
  let wsEverConnected = false;
  let manualDisconnect = false;
  let authBlocked = false;
  let reconnectAttempt = 0;
  let reconnectPausedForHidden = false;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;

  let roverConnected = false;
  let roverInfo: RoverInfo | null = null;
  let isSimulatorRover = false;
  let simRunning = false;
  let serialConnected = false;
  let serialBridge: HardwareBridge | null = null;
  let serialLoadPromise: Promise<HardwareBridge> | null = null;
  let serialEstopPending = false;

  let manualStop = false;
  let manualStopReason: string | null = null;
  let estopAwaitingAck = false;
  let estopAckTimer: number | null = null;
  let estopWarningVisible = false;

  let currentVisionMode: VisionMode = "detection";
  let currentThermalPalette: ThermalPalette = "ironbow";
  let lastTelemetry: TelemetryState | null = null;
  let lastPublicStateJson: string | null = null;
  let lastPublicStateAt = 0;
  let currentLedBarOn = true;
  let currentThrottle = 0;
  let currentSteer = 0;
  let lastSeenAt: number | null = null;
  let cameraStreaming = false;
  let toastHideTimer: number | null = null;

  function showConnectToast(message: string): void {
    if (toastHideTimer !== null) {
      window.clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    if (!connectToast) return;
    setText(connectToastText ?? connectToast, message);
    connectToast.hidden = false;
    toastHideTimer = window.setTimeout(() => {
      toastHideTimer = null;
      if (connectToast) connectToast.hidden = true;
    }, 6500);
  }

  function hideConnectToast(): void {
    if (toastHideTimer !== null) {
      window.clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    if (connectToast) {
      connectToast.hidden = true;
    }
  }

  let simCamera: SimKitchenCameraController | null = null;
  let simCameraLoadPromise: Promise<void> | null = null;
  let simCameraActive = false;
  let simCameraMountFailed = false;
  let simCameraDisposed = false;
  let simHudRafId: number | null = null;

  let lastDetBoxKey = "";

  const alerts: NormalizedAlert[] = [];
  const alertNodeMap = new Map<string, HTMLElement>();

  function isRoverActive(): boolean {
    return roverConnected || serialConnected;
  }

  function getPairingCode(): string {
    const fromInput = pairingCodeInput?.value.trim();
    if (fromInput !== undefined) {
      pairingCode = fromInput;
    }
    return pairingCode;
  }

  function updateRoverCliCmd(): void {
    if (!roverCliCmd) return;
    const roverUrl = deriveRoverWsUrl(wsInput?.value || getDefaultWsUrl());
    const code = getPairingCode();
    roverCliCmd.textContent = code
      ? `python server/uno_q_client.py --ws ${roverUrl} --code ${code}`
      : `python server/uno_q_client.py --ws ${roverUrl}`;
  }

  function setPairingCode(code: string): void {
    const clean = code.trim();
    pairingCode = clean;
    if (pairingCodeInput && pairingCodeInput.value !== clean) {
      pairingCodeInput.value = clean;
    }
    try {
      if (clean) {
        window.sessionStorage.setItem(PAIRING_STORAGE_KEY, clean);
      } else {
        window.sessionStorage.removeItem(PAIRING_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    updateRoverCliCmd();
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function stopPingLoop(): void {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function clearEstopAckTimer(): void {
    if (estopAckTimer !== null) {
      window.clearTimeout(estopAckTimer);
      estopAckTimer = null;
    }
  }

  function handleAuthFailure(): void {
    authBlocked = true;
    clearReconnectTimer();
    if (connectAdvanced instanceof HTMLDetailsElement) connectAdvanced.open = true;
    syncConnectionUI();
  }

  async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
    const base = deriveHttpBase(wsInput?.value || getDefaultWsUrl());
    const headers = new Headers(init.headers);
    const code = getPairingCode();
    if (code) headers.set("X-Pyro-Pairing-Code", code);
    const res = await fetch(`${base}${path}`, { ...init, headers });
    if (res.status === 401) handleAuthFailure();
    return res;
  }

  async function authedFetchWithFallback(
    primaryPath: string,
    fallbackPath: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const res = await authedFetch(primaryPath, init);
    if (res.status === 404) {
      return authedFetch(fallbackPath, init);
    }
    return res;
  }

  async function tryPrefillPairingCode(): Promise<"ok" | "auth_required" | "unreachable"> {
    if (getPairingCode()) return "ok";
    const base = deriveHttpBase(wsInput?.value || getDefaultWsUrl());
    try {
      const res = await fetch(`${base}/api/pairing`, { method: "GET" });
      if (res.status === 401 || res.status === 403) {
        handleAuthFailure();
        return "auth_required";
      }
      if (!res.ok) return "unreachable";
      const data = (await res.json()) as {
        code?: string;
        pairingCode?: string;
        pairing_code?: string;
      };
      const discovered = data.code || data.pairingCode || data.pairing_code || "";
      if (typeof discovered === "string" && discovered.trim()) {
        setPairingCode(discovered);
        authBlocked = false;
        return "ok";
      }
      return "unreachable";
    } catch {
      return "unreachable";
    }
  }

  function sendWs(payload: Record<string, unknown>): boolean {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  async function sendCommand(
    cmd: string,
    extra: Record<string, unknown> = {},
  ): Promise<boolean> {
    if (sendWs({ type: "command", cmd, ...extra })) return true;
    try {
      const res = await authedFetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cmd, ...extra }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Fire / No-Fire & Autonomous >20% AEGIS-DRAG Status UI (DOM-diffed, zero flicker)
  // -------------------------------------------------------------------------
  function computeAlertState(): AlertState {
    if (manualStop) return "estop";
    if (!isRoverActive()) return "offline";

    const status = String(lastTelemetry?.status || "").toLowerCase();
    if (status === "estop_latched" || status === "manual_stop") return "estop";
    const fireActive = Boolean(lastTelemetry?.fireActive);
    const blanketLoaded = lastTelemetry?.blanketLoaded;
    const passiveReady = lastTelemetry?.passiveDragReady;

    if (
      status === "fire_smothered" ||
      status === "smothered" ||
      status === "extinguished" ||
      status === "deployed" ||
      status === "deployed_awaiting_confirm" ||
      ((blanketLoaded === false || passiveReady === false) && !fireActive && lastTelemetry?.deploying !== true)
    ) {
      return "smothered";
    }
    if (
      lastTelemetry?.deploying === true ||
      status === "deploying" ||
      status === "auto_deploying"
    ) {
      return "deploying";
    }
    if (fireActive || status === "fire_detected") {
      return "fire";
    }
    return "clear";
  }

  function syncFreshnessLabel(): void {
    if (!freshnessLabel) return;
    if (isRoverActive()) {
      setText(
        freshnessLabel,
        lastSeenAt ? `Live \u00b7 ${formatClock(lastSeenAt, true)}` : "Live",
      );
      setData(freshnessLabel, "state", "live");
    } else if (lastSeenAt !== null) {
      setText(freshnessLabel, `Last seen ${formatClock(lastSeenAt)}`);
      setData(freshnessLabel, "state", "stale");
    } else {
      setText(freshnessLabel, "Offline");
      setData(freshnessLabel, "state", "offline");
    }
  }

  function renderFireStatusUI(alertState: AlertState = computeAlertState()): void {
    const isFireOrDeploying = alertState === "fire" || alertState === "deploying";
    const conf = finiteOrNull(lastTelemetry?.confidence);
    const peakTemp = finiteOrNull(lastTelemetry?.peakTempC);
    const [headline, baseCopy, baseCamPill, mobileLabel] = STATIC_ALERT_COPY[alertState];
    const copyText =
      alertState === "fire" && conf !== null
        ? `${conf.toFixed(1)}% confidence \u00b7 ${AUTO_THRESHOLD_NOTE}`
        : alertState === "estop" && manualStopReason
          ? manualStopReason
          : baseCopy;
    const camPillText =
      alertState === "fire" && conf !== null
        ? `Pan fire \u00b7 ${conf.toFixed(0)}%`
        : baseCamPill;

    setData(fireStatusCard, "state", alertState);
    setText(fireStatusHeadline, headline);
    setText(fireStatusCopy, copyText);

    if (aegisDragBadge && aegisDragLabel) {
      const badgeMap: Record<AlertState, readonly [string, string]> = {
        offline: ["offline", "AEGIS-DRAG \u00b7 Passive blanket standby (0 arm motors)"],
        clear: ["ready", "AEGIS-DRAG \u00b7 Passive drag ready (0 servos)"],
        fire: ["fire", "AEGIS-DRAG \u00b7 Passive drag armed (>20% trigger)"],
        deploying: ["deploying", "AEGIS-DRAG \u00b7 4WD floor-drag pass active"],
        smothered: ["smothered", "AEGIS-DRAG \u00b7 Blanket sealed \u00b7 Fire smothered"],
        estop: ["estop", "AEGIS-DRAG \u00b7 4WD motors locked (E-stop)"],
      };
      const [dragState, dragCopy] = badgeMap[alertState];
      setData(aegisDragBadge, "state", dragState);
      setText(aegisDragLabel, dragCopy);
    }

    if (fireAlertBanner) {
      const showBanner =
        alertState === "fire" || alertState === "deploying" || alertState === "estop";
      fireAlertBanner.hidden = !showBanner;
      if (showBanner) {
        setData(fireAlertBanner, "state", alertState);
        const tagText =
          alertState === "estop"
            ? "E-stop engaged"
            : alertState === "deploying"
              ? "AEGIS-DRAG active"
              : "Fire alert";
        setText(fireAlertTag, tagText);
        let summaryText = copyText;
        if (alertState === "fire") {
          const parts: string[] = [];
          if (conf !== null) parts.push(`${conf.toFixed(1)}% confidence`);
          if (peakTemp !== null) parts.push(`${Math.round(peakTemp)}\u00b0C peak`);
          summaryText = parts.length
            ? `Pan fire detected (${parts.join(" \u00b7 ")}) \u2014 AEGIS-DRAG passive floor-dragging blanket armed above ${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}%.`
            : `Pan fire detected \u2014 AEGIS-DRAG passive floor-dragging blanket armed above ${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}%.`;
        } else if (alertState === "deploying") {
          const pct = Math.round(clampNum((finiteOrNull(lastTelemetry?.deployProgress) ?? 0) * 100, 0, 100));
          summaryText = `4WD chassis dragging passive fiberglass fire blanket across the flame (${pct}% pass, zero arm motors).`;
        } else if (alertState === "estop") {
          summaryText = manualStopReason
            ? `${manualStopReason} \u2014 all 4WD drive motors halted until E-stop is cleared.`
            : "Emergency stop engaged \u2014 all 4WD drive motors halted until E-stop is cleared.";
        }
        setText(fireAlertSummary, summaryText);
      }
    }

    if (cameraViewport) {
      setData(cameraViewport, "state", alertState);
      cameraViewport.classList.toggle("is-fire", isFireOrDeploying);
    }
    setData(cameraFirePill, "state", alertState);
    setText(cameraFirePill, camPillText);

    setData(mobileFirePill, "state", alertState);
    setText(mobileFireLabel, mobileLabel);

    syncFreshnessLabel();
  }

  // -------------------------------------------------------------------------
  // Real Alerts Feed (#alerts-list) — newest first, max 25, incremental DOM
  // -------------------------------------------------------------------------
  function createAlertRow(item: NormalizedAlert, useLi: boolean): HTMLElement {
    const row = document.createElement(useLi ? "li" : "div");
    row.className = "alert-item";
    row.dataset.alertItem = "true";
    row.dataset.severity = item.severityAttr;

    const badge = document.createElement("span");
    badge.className = "alert-badge";
    badge.dataset.severity = item.severityAttr;
    badge.textContent = item.badge;

    const msg = document.createElement("span");
    msg.className = "alert-message";
    msg.textContent = item.message;

    const time = document.createElement("time");
    time.className = "alert-time tabular";
    time.dateTime = new Date(item.timestampMs).toISOString();
    time.textContent = item.timeText;

    row.append(badge, msg, time);
    return row;
  }

  function renderAlertsList(): void {
    setText(alertsCount, String(alerts.length));
    if (alertsEmpty) alertsEmpty.hidden = alerts.length > 0;
    if (!alertsList) return;

    const activeKeys = new Set(alerts.map((a) => a.key));
    for (const [key, node] of alertNodeMap) {
      if (!activeKeys.has(key)) {
        node.remove();
        alertNodeMap.delete(key);
      }
    }
    if (alerts.length === 0) return;

    const useLi = alertsList.tagName === "UL" || alertsList.tagName === "OL";
    let cursor: ChildNode | null =
      alertsEmpty && alertsEmpty.parentNode === alertsList
        ? alertsEmpty.nextSibling
        : alertsList.firstChild;

    for (const item of alerts) {
      let node = alertNodeMap.get(item.key);
      if (!node) {
        node = createAlertRow(item, useLi);
        alertNodeMap.set(item.key, node);
      }
      if (node !== cursor) alertsList.insertBefore(node, cursor);
      else cursor = cursor.nextSibling;
    }
  }

  function ingestAlerts(rawList: BackendAlert[]): void {
    let changed = false;
    for (const raw of rawList) {
      const norm = normalizeAlert(raw);
      if (!norm || alerts.some((a) => a.key === norm.key)) continue;
      alerts.push(norm);
      changed = true;
    }
    if (!changed) return;

    alerts.sort((a, b) => b.timestampMs - a.timestampMs || b.seq - a.seq);
    if (alerts.length > MAX_ALERTS) alerts.splice(MAX_ALERTS);
    renderAlertsList();
  }

  // -------------------------------------------------------------------------
  // Header pill, 3-step indicator, simulator controls & view tabs
  // -------------------------------------------------------------------------
  function syncConnectionUI(alertState: AlertState = computeAlertState()): void {
    const live = isRoverActive();

    // 3-step indicator
    setData(
      stepBackend,
      "state",
      wsConnected ? "done" : authBlocked ? "error" : wsConnecting ? "active" : "idle",
    );
    setData(stepRover, "state", live ? "done" : wsConnected ? "active" : "idle");
    setData(
      stepCamera,
      "state",
      roverConnected && (simCameraActive || cameraStreaming)
        ? "done"
        : roverConnected
          ? "active"
          : "idle",
    );

    // Header status pill: Offline / Backend ready / Pyro live
    const pillText = live ? "Pyro live" : wsConnected ? "Backend ready" : "Offline";
    const pillState =
      alertState === "estop"
        ? "estop"
        : alertState === "fire" || alertState === "deploying"
          ? "fire"
          : live
            ? "live"
            : wsConnected
              ? "ready"
              : "offline";

    setText(roverStatusLabel, pillText);
    setData(roverStatusPill, "state", pillState);
    setData(roverStatusDot, "state", pillState);

    setText(
      btnWsToggle,
      wsConnected ? "Disconnect" : wsConnecting ? "Connecting\u2026" : "Connect",
    );

    if (btnSimToggle) {
      setText(btnSimToggle, simRunning ? "Stop simulator" : initialSimLabel);
      setPressed(btnSimToggle, simRunning);
      btnSimToggle.classList.toggle("is-active", simRunning);
    }

    if (btnSerialConnect) {
      setText(btnSerialConnect, serialConnected ? "Disconnect USB-C" : initialSerialLabel);
      setPressed(btnSerialConnect, serialConnected);
    }

    // Simulator Test fire / Reset buttons visible & enabled ONLY when simulator is connected
    const simControlsVisible = roverConnected && isSimulatorRover;
    const simControlsEnabled = simControlsVisible && !manualStop;
    if (btnIgniteTest) {
      btnIgniteTest.hidden = !simControlsVisible;
      btnIgniteTest.disabled = !simControlsEnabled;
    }
    if (btnReloadBlanket) {
      btnReloadBlanket.hidden = !simControlsVisible;
      btnReloadBlanket.disabled = !simControlsEnabled;
    }
  }

  function syncVisionTabsUI(): void {
    document.querySelectorAll<HTMLButtonElement>("[data-vision-mode]").forEach((btn) => {
      const mode = normalizeVisionMode(btn.dataset.visionMode);
      const active = mode === currentVisionMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    document.querySelectorAll<HTMLButtonElement>("[data-thermal-palette]").forEach((btn) => {
      const pal = normalizeThermalPalette(btn.dataset.thermalPalette);
      const active = pal === currentThermalPalette;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    if (paletteGroup) {
      paletteGroup.hidden = currentVisionMode !== "thermal";
    }
    if (cameraViewport) {
      cameraViewport.dataset.visionMode = currentVisionMode;
      cameraViewport.dataset.palette = currentThermalPalette;
    }
  }

  // -------------------------------------------------------------------------
  // Lazy-loaded 3D Kitchen Simulator Camera (ONLY when roverInfo.isSimulator)
  // -------------------------------------------------------------------------
  function buildSimCameraPatch(): Partial<SimCameraState> {
    const fireActive = Boolean(lastTelemetry?.fireActive);
    const blanketLoaded = lastTelemetry?.blanketLoaded !== false;
    const rawProgress = finiteOrNull(lastTelemetry?.deployProgress);
    const rawStandoff = finiteOrNull(lastTelemetry?.standoffCm);
    const rawXOffset = finiteOrNull(lastTelemetry?.xOffsetCm);
    const rawThrottle = finiteOrNull(lastTelemetry?.throttle);
    const rawSteer = finiteOrNull(lastTelemetry?.steer);
    const ledBarOn =
      typeof lastTelemetry?.ledBarOn === "boolean"
        ? lastTelemetry.ledBarOn
        : currentLedBarOn;
    return {
      standoffCm: clampNum(rawStandoff ?? 42, 18, 130),
      xOffsetCm: clampNum(rawXOffset ?? 0, -40, 40),
      throttle: clampNum(rawThrottle ?? currentThrottle, -1, 1),
      steer: clampNum(rawSteer ?? currentSteer, -1, 1),
      fireActive,
      blanketLoaded,
      deployProgress: clampNum(
        rawProgress !== null ? rawProgress : blanketLoaded ? 0 : 1,
        0,
        1,
      ),
      peakTempC: finiteOrNull(lastTelemetry?.peakTempC) ?? (fireActive ? 482 : 27),
      armAngleDeg: 0,
      ledBarOn,
      visionMode: currentVisionMode,
      palette: currentThermalPalette,
      manualStop,
      reducedMotion: prefersReducedMotion(),
    };
  }

  function pushSimCameraState(): void {
    if (!simCamera || simCameraDisposed) return;
    simCamera.setState(buildSimCameraPatch());
  }

  function hideDetectionBox(): void {
    if (!cameraDetBox || lastDetBoxKey === "hidden") return;
    lastDetBoxKey = "hidden";
    cameraDetBox.toggleAttribute("hidden", true);
    cameraDetBox.style.display = "none";
  }

  function showDetectionBox(x: number, y: number, w: number, h: number): void {
    if (!cameraDetBox) return;
    const cx = clampNum(x, 2, 624).toFixed(1);
    const cy = clampNum(y, 2, 344).toFixed(1);
    const cw = clampNum(w, 12, 638 - Number(cx)).toFixed(1);
    const ch = clampNum(h, 12, 358 - Number(cy)).toFixed(1);
    const key = `${cx},${cy},${cw},${ch}`;
    if (key === lastDetBoxKey) return;
    lastDetBoxKey = key;
    cameraDetBox.toggleAttribute("hidden", false);
    cameraDetBox.style.display = "";
    cameraDetBox.setAttribute("x", cx);
    cameraDetBox.setAttribute("y", cy);
    cameraDetBox.setAttribute("width", cw);
    cameraDetBox.setAttribute("height", ch);
  }

  function applySimProjectedDetBox(): void {
    if (!cameraDetBox) return;
    if (
      !simCamera ||
      !simCameraActive ||
      !roverConnected ||
      currentVisionMode !== "detection" ||
      !lastTelemetry?.fireActive
    ) {
      hideDetectionBox();
      return;
    }

    const box = simCamera.getProjectedFireBox();
    if (!box.visible) {
      hideDetectionBox();
      return;
    }

    showDetectionBox(
      (box.leftPct / 100) * 640,
      (box.topPct / 100) * 360,
      (box.widthPct / 100) * 640,
      (box.heightPct / 100) * 360,
    );
  }

  function applyRealRoverDetBox(): void {
    if (!cameraDetBox) return;
    if (
      !roverConnected ||
      isSimulatorRover ||
      currentVisionMode !== "detection" ||
      !lastTelemetry?.fireActive
    ) {
      hideDetectionBox();
      return;
    }

    const first = lastTelemetry.detections?.[0];
    let x = 220;
    let y = 100;
    let w = 200;
    let h = 150;

    if (first) {
      if (
        typeof first.leftPct === "number" &&
        typeof first.topPct === "number" &&
        typeof first.widthPct === "number" &&
        typeof first.heightPct === "number"
      ) {
        x = (first.leftPct / 100) * 640;
        y = (first.topPct / 100) * 360;
        w = (first.widthPct / 100) * 640;
        h = (first.heightPct / 100) * 360;
      } else if (typeof first.x === "number" && typeof first.y === "number") {
        const rawW = first.w ?? first.width ?? 160;
        const rawH = first.h ?? first.height ?? 120;
        if (first.x <= 1 && first.y <= 1 && rawW <= 1 && rawH <= 1) {
          x = first.x * 640;
          y = first.y * 360;
          w = rawW * 640;
          h = rawH * 360;
        } else {
          x = first.x;
          y = first.y;
          w = rawW;
          h = rawH;
        }
      }
    }

    showDetectionBox(x, y, w, h);
  }

  function stopSimHudLoop(): void {
    if (simHudRafId !== null) {
      window.cancelAnimationFrame(simHudRafId);
      simHudRafId = null;
    }
  }

  function stepSimHud(): void {
    simHudRafId = null;
    if (
      !simCameraActive ||
      !simCamera ||
      simCameraDisposed ||
      !roverConnected ||
      !isSimulatorRover
    ) {
      return;
    }

    applySimProjectedDetBox();

    if (!cameraStreaming && simCamera.getFps() > 0) {
      cameraStreaming = true;
      syncConnectionUI();
    }

    if (!document.hidden && simCameraActive) {
      simHudRafId = window.requestAnimationFrame(stepSimHud);
    }
  }

  function startSimHudLoop(): void {
    if (simHudRafId !== null || document.hidden || !simCameraActive || !simCamera) return;
    simHudRafId = window.requestAnimationFrame(stepSimHud);
  }

  function deactivateSimCamera(showEmptyIfDisconnected = false): void {
    simCameraActive = false;
    stopSimHudLoop();
    simCamera?.setActive(false);
    if (simCameraHost) {
      simCameraHost.hidden = true;
    }
    hideDetectionBox();
    if (showEmptyIfDisconnected && !roverConnected) {
      if (cameraImg) {
        cameraImg.hidden = true;
        cameraImg.removeAttribute("src");
      }
      if (cameraEmpty) {
        cameraEmpty.hidden = false;
      }
    }
  }

  function activateSimCamera(): void {
    if (simCameraDisposed || !simCameraHost || simCameraMountFailed) return;
    if (!roverConnected || !isSimulatorRover) return;

    if (simCamera) {
      simCameraHost.hidden = false;
      if (cameraImg) cameraImg.hidden = true;
      if (cameraEmpty) cameraEmpty.hidden = true;
      simCameraActive = true;
      cameraStreaming = true;
      pushSimCameraState();
      simCamera.setActive(true);
      applySimProjectedDetBox();
      startSimHudLoop();
      syncConnectionUI();
      return;
    }

    if (simCameraLoadPromise) return;

    simCameraHost.hidden = false;
    if (cameraImg) cameraImg.hidden = true;
    if (cameraEmpty) cameraEmpty.hidden = true;

    const fallbackFromSimMount = (): void => {
      simCameraMountFailed = true;
      if (simCameraHost) simCameraHost.hidden = true;
      if (roverConnected && cameraImg?.getAttribute("src")) {
        cameraImg.hidden = false;
        if (cameraEmpty) cameraEmpty.hidden = true;
      } else if (!roverConnected && cameraEmpty) {
        cameraEmpty.hidden = false;
      }
    };

    simCameraLoadPromise = (async () => {
      try {
        const mod = await import("./simKitchenCamera");
        if (simCameraDisposed) return;
        const controller = mod.createSimKitchenCamera();
        controller.setState(buildSimCameraPatch());
        await controller.mount(simCameraHost);
        if (simCameraDisposed) {
          controller.dispose();
          return;
        }
        if (!simCameraHost.querySelector("canvas")) {
          controller.dispose();
          fallbackFromSimMount();
          return;
        }
        simCamera = controller;
        if (roverConnected && isSimulatorRover) {
          activateSimCamera();
        } else {
          deactivateSimCamera(true);
        }
      } catch {
        fallbackFromSimMount();
      } finally {
        simCameraLoadPromise = null;
      }
    })();
  }

  function syncCameraSourceMode(): void {
    if (roverConnected && isSimulatorRover && !simCameraMountFailed) {
      activateSimCamera();
    } else if (roverConnected && !isSimulatorRover) {
      deactivateSimCamera(false);
      if (cameraImg && cameraImg.getAttribute("src")) {
        cameraImg.hidden = false;
        if (cameraEmpty) cameraEmpty.hidden = true;
      } else if (cameraEmpty) {
        cameraEmpty.hidden = false;
      }
      applyRealRoverDetBox();
    } else {
      deactivateSimCamera(true);
    }
  }

  // -------------------------------------------------------------------------
  // Immediate Emergency Stop — click/tap + Spacebar, delivery-verified
  // -------------------------------------------------------------------------
  function syncEstopControlsUI(): void {
    setEstopButtonState(btnHeaderEstop, manualStop);
    setEstopButtonState(btnDeckEstop, manualStop);
    setEstopButtonState(btnMobileEstop, manualStop);

    if (btnClearEstop) {
      btnClearEstop.hidden = !manualStop;
      btnClearEstop.disabled = !manualStop;
    }
    setData(
      estopModule,
      "state",
      manualStop ? "latched" : estopWarningVisible ? "warning" : "ready",
    );
    setText(
      estopStatusText,
      manualStop
        ? "Latched \u2014 Pyro halted"
        : estopWarningVisible
          ? ESTOP_UNDELIVERED_TITLE
          : "Ready",
    );
  }

  function commitUI(): void {
    const alertState = computeAlertState();
    syncEstopControlsUI();
    renderFireStatusUI(alertState);
    syncConnectionUI(alertState);
    pushSimCameraState();
  }

  function clearPendingEstop(hideWarn = true): void {
    estopAwaitingAck = false;
    clearEstopAckTimer();
    if (hideWarn) hideEstopWarning(false);
  }

  function failEstopDelivery(): void {
    estopAwaitingAck = false;
    clearEstopAckTimer();
    showEstopWarning();
  }

  function showEstopWarning(): void {
    estopWarningVisible = true;
    if (estopWarning) {
      estopWarning.hidden = false;
      const strongEl = estopWarning.querySelector("strong");
      if (strongEl && estopWarningReason && estopWarning.contains(estopWarningReason)) {
        setText(strongEl, ESTOP_UNDELIVERED_TITLE);
        setText(estopWarningReason, ESTOP_UNDELIVERED_REASON);
      } else {
        setText(estopWarning, `${ESTOP_UNDELIVERED_TITLE} \u2014 ${ESTOP_UNDELIVERED_REASON}`);
      }
    }
    syncEstopControlsUI();
  }

  function hideEstopWarning(sync = true): void {
    estopWarningVisible = false;
    if (estopWarning) {
      estopWarning.hidden = true;
    }
    if (sync) {
      syncEstopControlsUI();
    }
  }

  function setManualStopState(latched: boolean, reason: string | null = null): void {
    lastPublicStateJson = null;
    lastPublicStateAt = 0;
    manualStop = latched;
    manualStopReason = latched ? reason || manualStopReason || "Emergency stop engaged" : null;
  }

  function applyManualStopUI(latched: boolean, reason: string | null = null): void {
    setManualStopState(latched, reason);
    commitUI();
  }

  function triggerEstop(reason = "Operator emergency stop"): void {
    clearEstopAckTimer();

    if (!wsConnected && !serialConnected) {
      hideEstopWarning();
      estopAwaitingAck = true;
      void (async () => {
        try {
          const res = await authedFetch("/api/command", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cmd: "estop", engaged: true, reason }),
          });
          if (res.ok) {
            const data = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              reason?: string;
            };
            if (data.ok !== false) {
              clearPendingEstop();
              hideConnectToast();
              applyManualStopUI(true, data.reason || reason);
              return;
            }
          }
          failEstopDelivery();
        } catch {
          failEstopDelivery();
        }
      })();
      return;
    }

    hideEstopWarning();
    estopAwaitingAck = true;

    let wsSent = false;
    if (wsConnected) {
      wsSent = sendWs({ type: "command", cmd: "estop", reason });
      if (!wsSent && !serialConnected) {
        void (async () => {
          try {
            const res = await authedFetch("/api/command", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ cmd: "estop", engaged: true, reason }),
            });
            if (res.ok) {
              clearPendingEstop();
              applyManualStopUI(true, reason);
              return;
            }
            failEstopDelivery();
          } catch {
            failEstopDelivery();
          }
        })();
        return;
      }
      if (wsSent) {
        estopAckTimer = window.setTimeout(() => {
          estopAckTimer = null;
          if (estopAwaitingAck) failEstopDelivery();
        }, ESTOP_ACK_TIMEOUT_MS);
      }
    }

    if (serialConnected && serialBridge) {
      serialEstopPending = true;
      const bridge = serialBridge;
      void (async () => {
        try {
          await bridge.triggerEstop(reason);
          const st = bridge.getState();
          if (
            st.estopLatched &&
            st.lastErrorCode !== "serial_write_error" &&
            bridge.isConnected()
          ) {
            clearPendingEstop();
            applyManualStopUI(true, reason);
          } else if (!wsSent) {
            failEstopDelivery();
          }
        } catch {
          if (!wsSent) failEstopDelivery();
        } finally {
          serialEstopPending = false;
        }
      })();
    }
  }

  function clearEstop(): void {
    clearPendingEstop();
    syncEstopControlsUI();

    if (serialConnected && serialBridge) {
      serialBridge.clearEstop();
    }

    if (wsConnected) {
      void sendCommand("clear_estop");
      return;
    }

    void (async () => {
      const ok = await sendCommand("clear_estop");
      if (ok) {
        hideConnectToast();
        applyManualStopUI(false, null);
        await fetchInitialState();
      } else if (serialConnected) {
        applyManualStopUI(false, null);
      } else {
        showConnectToast(
          "Could not clear E-stop on backend (offline). Reconnect or start the Pyro backend.",
        );
      }
    })();
  }

  // -------------------------------------------------------------------------
  // Lazy USB-C Web Serial direct E-stop link (inside collapsed Advanced)
  // -------------------------------------------------------------------------
  async function ensureSerialBridge(): Promise<HardwareBridge> {
    if (serialBridge) return serialBridge;
    if (serialLoadPromise) return serialLoadPromise;

    serialLoadPromise = (async () => {
      const { createHardwareBridge } = await import("../bridge/hardwareBridge");
      const bridge = createHardwareBridge({
        onStateChange: (st) => {
          const nextSerial = Boolean(st.connected && st.mode === "web_serial");
          if (nextSerial === serialConnected) return;
          serialConnected = nextSerial;
          if (!isRoverActive()) {
            handleDisconnectedCleanup(false);
          } else {
            lastSeenAt = Date.now();
            commitUI();
          }
        },
        onPacket: (pkt: HardwarePacket) => {
          if (!serialConnected && !bridge.isConnected()) return;
          lastSeenAt = Date.now();
          if (pkt.type === "estop") {
            if (serialEstopPending) return;
            clearPendingEstop();
            applyManualStopUI(true, pkt.reason || "USB-C hardware E-stop");
            ingestAlerts([
              {
                code: "estop_engaged",
                title: "Emergency stop engaged",
                detail: pkt.reason || "USB-C hardware E-stop",
                timestamp: pkt.timestamp ?? Date.now(),
              },
            ]);
            return;
          }
          const confRaw = finiteOrNull(pkt.confidence);
          const confPct =
            confRaw !== null
              ? Math.round((confRaw <= 1 ? confRaw * 100 : confRaw) * 10) / 10
              : null;
          const prevFire = Boolean(lastTelemetry?.fireActive);
          const nextFire = pkt.type === "fire";
          applyTelemetry({
            status: nextFire ? "fire_detected" : "patrolling",
            fireActive: nextFire,
            confidence: confPct,
            peakTempC: finiteOrNull(pkt.peak_temp_c),
          });
          if (nextFire !== prevFire) {
            ingestAlerts([
              {
                code: nextFire ? "fire_detected" : "all_clear",
                title: nextFire ? "Pan fire detected" : "All clear",
                detail: nextFire
                  ? confPct !== null
                    ? `USB-C serial fire alert (${confPct.toFixed(1)}% confidence)`
                    : "USB-C serial fire alert"
                  : "USB-C serial clear reading",
                fireDetected: nextFire,
                timestamp: pkt.timestamp ?? Date.now(),
              },
            ]);
          }
        },
        onEstop: (pkt: HardwarePacket) => {
          if (serialEstopPending) return;
          if (!serialConnected && !bridge.isConnected()) return;
          clearPendingEstop();
          applyManualStopUI(true, pkt.reason || "USB-C hardware E-stop");
        },
      });
      serialBridge = bridge;
      return bridge;
    })();

    try {
      return await serialLoadPromise;
    } finally {
      serialLoadPromise = null;
    }
  }

  // -------------------------------------------------------------------------
  // State / Telemetry application & Disconnect cleanup (atomic, zero flicker)
  // -------------------------------------------------------------------------
  function handleDisconnectedCleanup(resetSim = false): void {
    roverConnected = false;
    isSimulatorRover = false;
    roverInfo = null;
    if (resetSim) {
      simRunning = false;
    }
    cameraStreaming = false;
    lastTelemetry = null;
    currentThrottle = 0;
    currentSteer = 0;

    deactivateSimCamera(true);
    hideDetectionBox();
    commitUI();
  }

  function mergeTelemetryState(raw: TelemetryState | null | undefined): boolean {
    if (!raw || typeof raw !== "object") return false;
    lastSeenAt = Date.now();
    lastTelemetry = { ...(lastTelemetry ?? {}), ...raw };

    if (typeof raw.ledBarOn === "boolean") {
      currentLedBarOn = raw.ledBarOn;
    }
    const thr = finiteOrNull(raw.throttle);
    if (thr !== null) currentThrottle = clampNum(thr, -1, 1);
    const st = finiteOrNull(raw.steer);
    if (st !== null) currentSteer = clampNum(st, -1, 1);
    return true;
  }

  function applyTelemetry(raw: TelemetryState | null | undefined): void {
    if (!mergeTelemetryState(raw)) return;
    lastPublicStateJson = null;
    lastPublicStateAt = 0;

    if (simCameraActive) {
      applySimProjectedDetBox();
    } else if (roverConnected && !isSimulatorRover) {
      applyRealRoverDetBox();
    }
    commitUI();
  }

  function applyPublicState(st: PublicState | null | undefined): void {
    if (!st || typeof st !== "object") return;

    roverConnected = Boolean(st.roverConnected);
    roverInfo = st.roverInfo ?? null;
    isSimulatorRover = Boolean(roverConnected && roverInfo?.isSimulator);
    simRunning = Boolean(st.simulationRunning ?? st.simulatorRunning ?? isSimulatorRover);

    if (st.lastSeenAt) {
      lastSeenAt = parseTimestampMs(st.lastSeenAt);
    } else if (roverConnected) {
      lastSeenAt = Date.now();
    }

    if (st.vision) {
      if (st.vision.mode) currentVisionMode = normalizeVisionMode(st.vision.mode);
      if (st.vision.palette) currentThermalPalette = normalizeThermalPalette(st.vision.palette);
      syncVisionTabsUI();
    }

    if (typeof st.actuators?.ledBarOn === "boolean") {
      currentLedBarOn = st.actuators.ledBarOn;
    }
    if (st.drive) {
      const thr = finiteOrNull(st.drive.throttle);
      const str = finiteOrNull(st.drive.steer);
      if (thr !== null) currentThrottle = clampNum(thr, -1, 1);
      if (str !== null) currentSteer = clampNum(str, -1, 1);
    }

    if (typeof st.manualStop === "boolean") {
      if (st.manualStop) clearPendingEstop();
      setManualStopState(st.manualStop, st.manualStopReason ?? null);
    }

    if (Array.isArray(st.alerts) && st.alerts.length > 0) {
      ingestAlerts(st.alerts);
    }

    if (!roverConnected && !serialConnected) {
      handleDisconnectedCleanup(false);
      return;
    }

    if (st.camera && !simCameraActive) {
      cameraStreaming = Boolean(st.camera.connected);
    }

    if (st.telemetry) {
      mergeTelemetryState(st.telemetry);
    }

    syncCameraSourceMode();
    commitUI();
  }

  async function fetchInitialState(): Promise<void> {
    try {
      const res = await authedFetchWithFallback("/api/state", "/api/status", { method: "GET" });
      if (!res.ok) return;
      const data = (await res.json()) as PublicState & { state?: PublicState; status?: PublicState };
      const stateObj =
        data.state && typeof data.state === "object"
          ? data.state
          : data.status && typeof data.status === "object"
            ? data.status
            : data;
      applyPublicState(stateObj);
    } catch {
      // backend offline — stay cleanly disconnected
    }
  }

  // -------------------------------------------------------------------------
  // WebSocket lifecycle (/ws?role=operator&code=...)
  // -------------------------------------------------------------------------
  function scheduleReconnect(): void {
    if (manualDisconnect || authBlocked) return;
    if (reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      clearReconnectTimer();
      return;
    }
    if (document.hidden) {
      reconnectPausedForHidden = true;
      clearReconnectTimer();
      return;
    }
    clearReconnectTimer();
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * Math.pow(2, reconnectAttempt));
    reconnectAttempt += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      if (document.hidden) {
        reconnectPausedForHidden = true;
        return;
      }
      void connectWebSocket();
    }, delay);
  }

  function handleWsDisconnected(): void {
    lastPublicStateJson = null;
    lastPublicStateAt = 0;
    if (estopAwaitingAck && !serialConnected) failEstopDelivery();
    if (!serialConnected) {
      handleDisconnectedCleanup(true);
    } else {
      roverConnected = false;
      isSimulatorRover = false;
      roverInfo = null;
      simRunning = false;
      cameraStreaming = false;
      deactivateSimCamera(true);
      hideDetectionBox();
      commitUI();
    }
  }

  function disconnectWebSocket(isManual = true): void {
    manualDisconnect = isManual;
    clearReconnectTimer();
    stopPingLoop();
    wsConnecting = false;

    const current = ws;
    ws = null;
    wsConnected = false;

    if (current) {
      try {
        current.onopen = null;
        current.onmessage = null;
        current.onerror = null;
        current.onclose = null;
        current.close(1000, "Operator disconnect");
      } catch {
        // ignore close errors
      }
    }

    handleWsDisconnected();
  }

  async function connectWebSocket(): Promise<void> {
    if (
      wsConnecting ||
      (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING))
    ) {
      return;
    }

    manualDisconnect = false;
    clearReconnectTimer();
    wsConnecting = true;
    syncConnectionUI();

    const prefill = await tryPrefillPairingCode();
    if (prefill === "auth_required" || manualDisconnect || authBlocked || ws) {
      wsConnecting = false;
      syncConnectionUI();
      return;
    }

    const url = normalizeWsUrl(wsInput?.value || getDefaultWsUrl(), getPairingCode());

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      wsConnecting = false;
      syncConnectionUI();
      scheduleReconnect();
      return;
    }

    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      wsConnected = true;
      wsConnecting = false;
      wsEverConnected = true;
      authBlocked = false;
      reconnectAttempt = 0;
      reconnectPausedForHidden = false;
      lastPublicStateJson = null;
      lastPublicStateAt = 0;
      syncConnectionUI();

      stopPingLoop();
      pingTimer = window.setInterval(() => {
        sendWs({ type: "ping", t: Date.now() });
      }, PING_INTERVAL_MS);
    };

    socket.onmessage = (event) => {
      if (ws !== socket || typeof event.data !== "string") return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || "");

      if (type === "hello" || type === "state" || type === "status") {
        const payload = (msg.state ?? msg.status ?? msg) as PublicState;
        const now = Date.now();
        let snapshotKey: string | null = null;
        try {
          snapshotKey = JSON.stringify(payload);
        } catch {
          snapshotKey = null;
        }
        const isDuplicateSnapshot =
          snapshotKey !== null &&
          snapshotKey === lastPublicStateJson &&
          now - lastPublicStateAt < 500;
        if (!isDuplicateSnapshot) {
          lastPublicStateJson = snapshotKey;
          lastPublicStateAt = now;
          applyPublicState(payload);
        }
        if (Array.isArray(msg.alerts) && msg.alerts.length > 0) {
          ingestAlerts(msg.alerts as BackendAlert[]);
        }
        return;
      }

      if (type === "telemetry") {
        if (typeof msg.manualStop === "boolean" && msg.manualStop !== manualStop) {
          setManualStopState(msg.manualStop, null);
        }
        const tel = (msg.telemetry ?? msg.payload ?? msg) as TelemetryState;
        applyTelemetry(tel);
        return;
      }

      if (type === "alert") {
        const alertObj =
          msg.alert && typeof msg.alert === "object"
            ? (msg.alert as BackendAlert)
            : (msg as BackendAlert);
        ingestAlerts([alertObj]);
        let needsCommit = false;
        if (msg.telemetry && typeof msg.telemetry === "object") {
          needsCommit = mergeTelemetryState(msg.telemetry as TelemetryState) || needsCommit;
          if (simCameraActive) applySimProjectedDetBox();
          else if (roverConnected && !isSimulatorRover) applyRealRoverDetBox();
        }
        if (msg.manualStop === true && !manualStop) {
          clearPendingEstop();
          setManualStopState(
            true,
            typeof alertObj.detail === "string"
              ? alertObj.detail
              : typeof alertObj.message === "string"
                ? alertObj.message
                : null,
          );
          needsCommit = true;
        }
        if (needsCommit) {
          commitUI();
        }
        return;
      }

      if (type === "alerts" && Array.isArray(msg.alerts)) {
        ingestAlerts(msg.alerts as BackendAlert[]);
        return;
      }

      if (type === "estop" || type === "estop_ack") {
        const latched = Boolean(msg.manualStop ?? msg.engaged);
        const reason = typeof msg.reason === "string" ? msg.reason : null;
        clearPendingEstop();
        setManualStopState(latched, reason);
        if (msg.state || msg.status) {
          applyPublicState((msg.state ?? msg.status) as PublicState);
        } else {
          commitUI();
        }
        return;
      }

      if (type === "command_ack") {
        const cmd = String(msg.cmd || "").toLowerCase();
        if (cmd === "estop") {
          const isExplicitClear = msg.engaged === false || msg.manualStop === false;
          if (msg.ok === true || msg.delivered === true || msg.manualStop === true) {
            clearPendingEstop();
            applyManualStopUI(
              !isExplicitClear,
              !isExplicitClear
                ? typeof msg.reason === "string"
                  ? msg.reason
                  : "Operator emergency stop"
                : null,
            );
          } else if (!serialConnected) {
            failEstopDelivery();
          }
        } else if (cmd === "clear_estop" && msg.ok === true) {
          applyManualStopUI(false, null);
        }
        return;
      }

      if (type === "vision_update" || type === "vision") {
        const v = (msg.vision ?? msg) as { mode?: string; palette?: string };
        if (v.mode) currentVisionMode = normalizeVisionMode(v.mode);
        if (v.palette) currentThermalPalette = normalizeThermalPalette(v.palette);
        syncVisionTabsUI();
        pushSimCameraState();
        if (simCameraActive) applySimProjectedDetBox();
        else applyRealRoverDetBox();
        return;
      }

      if (type === "actuators_update") {
        const act = msg.actuators as { ledBarOn?: boolean; passiveDragReady?: boolean } | undefined;
        if (typeof act?.ledBarOn === "boolean") {
          currentLedBarOn = act.ledBarOn;
          pushSimCameraState();
        }
        if (typeof act?.passiveDragReady === "boolean" && lastTelemetry) {
          lastTelemetry = { ...lastTelemetry, passiveDragReady: act.passiveDragReady };
          commitUI();
        }
        return;
      }

      if (type === "camera_frame" && typeof msg.data === "string") {
        lastSeenAt = Date.now();
        // Physical rovers (or WebGL fallback) render live JPEG/image frames in #camera-feed-img
        if (roverConnected && (!isSimulatorRover || simCameraMountFailed)) {
          if (simCameraActive) {
            deactivateSimCamera(false);
          }
          const mime = typeof msg.mime === "string" && msg.mime ? msg.mime : "image/jpeg";
          if (cameraImg) {
            cameraImg.src = `data:${mime};base64,${msg.data}`;
            cameraImg.hidden = false;
          }
          if (cameraEmpty) {
            cameraEmpty.hidden = true;
          }
          cameraStreaming = true;
          applyRealRoverDetBox();
          syncConnectionUI();
          syncFreshnessLabel();
        }
      }
    };

    socket.onerror = () => {
      // handled cleanly in onclose
    };

    socket.onclose = (ev) => {
      if (ws !== socket) return;
      ws = null;
      wsConnected = false;
      wsConnecting = false;
      stopPingLoop();

      if (ev.code === 4401) {
        handleAuthFailure();
      }

      handleWsDisconnected();
      scheduleReconnect();
    };
  }

  async function toggleSimulator(): Promise<void> {
    if (btnSimToggle) btnSimToggle.disabled = true;
    try {
      const prefill = await tryPrefillPairingCode();
      if (prefill === "auth_required") {
        showConnectToast(
          "Pairing code required. Open Advanced and enter the 6-character code from the Pyro backend.",
        );
        return;
      }

      if (!wsConnected && !wsConnecting) {
        reconnectAttempt = 0;
        reconnectPausedForHidden = false;
        void connectWebSocket();
      }

      const primary = simRunning ? "/api/simulator/stop" : "/api/simulator/start";
      const fallback = simRunning ? "/api/sim/stop" : "/api/sim/start";
      const res = await authedFetchWithFallback(primary, fallback, { method: "POST" });
      if (res.ok) {
        hideConnectToast();
        const data = (await res.json().catch(() => ({}))) as { running?: boolean };
        if (typeof data.running === "boolean") {
          simRunning = data.running;
        } else {
          simRunning = !simRunning;
        }
        await fetchInitialState();
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        const detail = errData.error || `HTTP ${res.status}`;
        showConnectToast(`Simulator action failed: ${detail}`);
      }
    } catch {
      const base = deriveHttpBase(wsInput?.value || getDefaultWsUrl());
      showConnectToast(
        `Pyro backend unreachable at ${base}. Start it with "npm run server" or check Advanced WebSocket URL.`,
      );
    } finally {
      if (btnSimToggle) btnSimToggle.disabled = false;
      syncConnectionUI();
    }
  }

  // -------------------------------------------------------------------------
  // Event listeners
  // -------------------------------------------------------------------------
  wsInput?.addEventListener("input", updateRoverCliCmd);
  pairingCodeInput?.addEventListener("input", () => {
    setPairingCode(pairingCodeInput.value);
    if (authBlocked) {
      authBlocked = false;
    }
  });

  btnWsToggle?.addEventListener("click", () => {
    if (wsConnected || wsConnecting) {
      disconnectWebSocket(true);
    } else {
      authBlocked = false;
      reconnectAttempt = 0;
      reconnectPausedForHidden = false;
      void connectWebSocket();
    }
  });

  btnSimToggle?.addEventListener("click", () => {
    void toggleSimulator();
  });

  btnSerialConnect?.addEventListener("click", () => {
    void (async () => {
      const bridge = await ensureSerialBridge();
      if (serialConnected || bridge.isConnected()) {
        await bridge.disconnect();
      } else {
        await bridge.connectSerial();
      }
    })();
  });

  // View mode & thermal palette tabs
  document.querySelectorAll<HTMLButtonElement>("[data-vision-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = normalizeVisionMode(btn.dataset.visionMode);
      if (mode === currentVisionMode) return;
      currentVisionMode = mode;
      syncVisionTabsUI();
      pushSimCameraState();
      if (simCameraActive) applySimProjectedDetBox();
      else applyRealRoverDetBox();
      void sendCommand("vision_mode", { mode });
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-thermal-palette]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const palette = normalizeThermalPalette(btn.dataset.thermalPalette);
      if (palette === currentThermalPalette) return;
      currentThermalPalette = palette;
      syncVisionTabsUI();
      pushSimCameraState();
      void sendCommand("thermal_palette", { palette });
    });
  });

  // Simulator Test fire & Reset buttons
  btnIgniteTest?.addEventListener("click", () => {
    if (!roverConnected || !isSimulatorRover || manualStop) return;
    void sendCommand("ignite_test");
  });

  btnReloadBlanket?.addEventListener("click", () => {
    if (!roverConnected || !isSimulatorRover || manualStop) return;
    void sendCommand("reload_blanket");
  });

  // Immediate Emergency Stop (first click/tap)
  const onEstopPress = (): void => {
    triggerEstop("Operator emergency stop");
  };
  btnHeaderEstop?.addEventListener("click", onEstopPress);
  btnDeckEstop?.addEventListener("click", onEstopPress);
  btnMobileEstop?.addEventListener("click", onEstopPress);
  btnClearEstop?.addEventListener("click", () => {
    clearEstop();
  });

  // Immediate Emergency Stop on Spacebar everywhere EXCEPT text inputs and interactive controls
  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (e.code !== "Space" && e.key !== " ") return;
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      const target =
        e.target instanceof HTMLElement
          ? e.target
          : document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
      if (isInteractiveSpaceTarget(target)) return;
      e.preventDefault();
      triggerEstop("Spacebar emergency stop");
    },
    { capture: true },
  );

  // Pause WebGL sim camera & WS reconnect timers when tab is hidden
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopSimHudLoop();
      simCamera?.setActive(false);
      if (reconnectTimer !== null) {
        clearReconnectTimer();
        reconnectPausedForHidden = true;
      }
    } else {
      if (simCameraActive && simCamera && roverConnected && isSimulatorRover) {
        simCamera.setActive(true);
        startSimHudLoop();
      }
      if (
        !wsConnected &&
        !wsConnecting &&
        !manualDisconnect &&
        !authBlocked &&
        (wsEverConnected || reconnectPausedForHidden)
      ) {
        reconnectPausedForHidden = false;
        if (wsEverConnected) {
          reconnectAttempt = 0;
        }
        if (reconnectAttempt < MAX_RECONNECT_ATTEMPTS) {
          void connectWebSocket();
        }
      }
    }
  });

  window.addEventListener("beforeunload", () => {
    simCameraDisposed = true;
    stopSimHudLoop();
    clearReconnectTimer();
    stopPingLoop();
    clearEstopAckTimer();
    simCamera?.dispose();
    simCamera = null;
    void serialBridge?.dispose();
    disconnectWebSocket(true);
  });

  // Initial paint (zero fabricated alerts, clean offline state)
  updateRoverCliCmd();
  syncVisionTabsUI();
  renderAlertsList();
  setManualStopState(false, null);
  hideEstopWarning(false);
  deactivateSimCamera(true);
  commitUI();

  // Attempt auto-connect to backend on page load
  void connectWebSocket();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initConnectConsole, { once: true });
  } else {
    initConnectConsole();
  }
}
