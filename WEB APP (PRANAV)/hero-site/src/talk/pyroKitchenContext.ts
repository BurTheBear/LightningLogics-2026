/**
 * Live PyroBot kitchen & rover context builder for Qwen3 1.7B and the instant
 * Pyro responder.
 *
 * Silently probes the local Connect Your Pyro backend (`GET /api/state`, with
 * `/api/health` fallback) under a strict 1200ms timeout and degrades to a
 * clear, non-hallucinatory prototype demo briefing whenever no backend is
 * reachable. Zero uncaught errors, zero noisy console output, and zero invented
 * sensor values when disconnected.
 */

export interface PyroAlertSummary {
  level: string;
  title: string;
  detail?: string;
  timestamp?: string;
}

export interface LivePyroSnapshot {
  connected: boolean;
  roverConnected: boolean;
  fireDetected: boolean;
  status: string;
  armAngleDeg: number | null;
  recentAlerts: Array<{
    level: string;
    title: string;
    detail?: string;
    timestamp?: string;
  }>;
  /** Optional real telemetry populated only when reported by a live backend. */
  simulationRunning?: boolean;
  manualStop?: boolean;
  manualStopReason?: string | null;
  confidence?: number | null;
  peakTempC?: number | null;
  ambientTempC?: number | null;
  standoffCm?: number | null;
  batteryPct?: number | null;
  blanketLoaded?: boolean | null;
  passiveDragReady?: boolean | null;
  inferenceMs?: number | null;
}

const FETCH_TIMEOUT_MS = 1200;
const MAX_RECENT_ALERTS = 6;
const MAX_BRIEFING_ALERTS = 5;

function createDisconnectedSnapshot(): LivePyroSnapshot {
  return {
    connected: false,
    roverConnected: false,
    fireDetected: false,
    status: "disconnected",
    armAngleDeg: null,
    recentAlerts: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function toFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeArmAngle(value: unknown): number | null {
  const num = toFiniteNumber(value);
  if (num === null) return null;
  return Math.round(Math.max(0, Math.min(180, num)));
}

function normalizeAlerts(raw: unknown, reverseOrder: boolean): PyroAlertSummary[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const slice = reverseOrder
    ? raw.slice(-MAX_RECENT_ALERTS).reverse()
    : raw.slice(0, MAX_RECENT_ALERTS);

  const alerts: PyroAlertSummary[] = [];
  for (const item of slice) {
    if (!isRecord(item)) continue;
    const level = cleanText(item.level, 24).toLowerCase() || "info";
    const title = cleanText(item.title, 160);
    const detail = cleanText(item.detail, 240);
    const timestamp = cleanText(item.timestamp, 48);
    if (!title && !detail) continue;

    const entry: PyroAlertSummary = {
      level,
      title: title || detail,
    };
    if (detail && detail !== entry.title) {
      entry.detail = detail;
    }
    if (timestamp) {
      entry.timestamp = timestamp;
    }
    alerts.push(entry);
  }
  return alerts;
}

function parseStatePayload(payload: Record<string, unknown>): LivePyroSnapshot | null {
  const looksLikePyroPayload =
    payload.ok === true ||
    "roverConnected" in payload ||
    "telemetry" in payload ||
    "fireDetected" in payload ||
    "service" in payload;
  if (!looksLikePyroPayload) return null;

  const telemetry = isRecord(payload.telemetry) ? payload.telemetry : null;
  const actuators = isRecord(payload.actuators) ? payload.actuators : null;

  const roverConnected = Boolean(payload.roverConnected);
  const manualStop = payload.manualStop === true;
  const simulationRunning =
    typeof payload.simulationRunning === "boolean" ? payload.simulationRunning : undefined;

  const fireDetected =
    typeof telemetry?.fireActive === "boolean"
      ? telemetry.fireActive
      : typeof payload.fireDetected === "boolean"
        ? payload.fireDetected
        : typeof payload.fireActive === "boolean"
          ? payload.fireActive
          : false;

  const telemetryStatus = cleanText(telemetry?.status, 64);
  const topStatus = cleanText(payload.status, 64);
  let status = telemetryStatus || topStatus;
  if (!status || (status === "disconnected" && roverConnected)) {
    if (manualStop) {
      status = "estopped";
    } else if (roverConnected) {
      status = fireDetected ? "fire_detected" : "online";
    } else {
      status = "waiting_for_rover";
    }
  } else if (manualStop && status !== "estopped") {
    status = "estopped";
  }

  // AEGIS-DRAG uses a 100% passive floor-dragging fire blanket (0 arm motors);
  // keep armAngleDeg nullable for backward-compatible snapshot shape without fabricating angles.
  const armAngleDeg =
    normalizeArmAngle(telemetry?.armAngleDeg) ??
    normalizeArmAngle(payload.armAngleDeg) ??
    null;

  const recentAlerts = Array.isArray(payload.alerts)
    ? normalizeAlerts(payload.alerts, true)
    : Array.isArray(payload.recentAlerts)
      ? normalizeAlerts(payload.recentAlerts, false)
      : [];

  const snapshot: LivePyroSnapshot = {
    connected: true,
    roverConnected,
    fireDetected,
    status,
    armAngleDeg,
    recentAlerts,
  };

  if (typeof telemetry?.passiveDragReady === "boolean") {
    snapshot.passiveDragReady = telemetry.passiveDragReady;
  } else if (typeof actuators?.passiveDragReady === "boolean") {
    snapshot.passiveDragReady = actuators.passiveDragReady;
  }

  if (simulationRunning !== undefined) {
    snapshot.simulationRunning = simulationRunning;
  }
  if (typeof payload.manualStop === "boolean") {
    snapshot.manualStop = payload.manualStop;
  }
  const stopReason = cleanText(payload.manualStopReason, 160);
  if (stopReason) {
    snapshot.manualStopReason = stopReason;
  }

  if (roverConnected && telemetry) {
    const confidence = toFiniteNumber(telemetry.confidence);
    if (confidence !== null) snapshot.confidence = Math.round(confidence * 10) / 10;

    const peakTempC = toFiniteNumber(telemetry.peakTempC);
    if (peakTempC !== null) snapshot.peakTempC = Math.round(peakTempC * 10) / 10;

    const ambientTempC = toFiniteNumber(telemetry.ambientTempC);
    if (ambientTempC !== null) snapshot.ambientTempC = Math.round(ambientTempC * 10) / 10;

    const standoffCm = toFiniteNumber(telemetry.standoffCm);
    if (standoffCm !== null) snapshot.standoffCm = Math.round(standoffCm * 10) / 10;

    const batteryPct = toFiniteNumber(telemetry.batteryPct);
    if (batteryPct !== null) snapshot.batteryPct = Math.round(batteryPct);

    if (typeof telemetry.blanketLoaded === "boolean") {
      snapshot.blanketLoaded = telemetry.blanketLoaded;
    }

    const inferenceMs = toFiniteNumber(telemetry.inferenceMs);
    if (inferenceMs !== null) snapshot.inferenceMs = Math.round(inferenceMs);
  }

  return snapshot;
}

const OFFLINE_COOLDOWN_MS = 15_000;
let offlineUntilMs = 0;
let cachedPairingCode = "";
let pairingDiscoveryAttempted = false;

export function resetPyroSnapshotCooldown(): void {
  offlineUntilMs = 0;
  pairingDiscoveryAttempted = false;
  cachedPairingCode = "";
}

function isLoopbackHost(): boolean {
  try {
    const host = (globalThis.location?.hostname ?? "").toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

function getStoredPairingCode(): string {
  try {
    const fromStorage =
      typeof globalThis.sessionStorage?.getItem === "function"
        ? (globalThis.sessionStorage.getItem("pyro.pairingCode") ?? "").trim()
        : "";
    if (fromStorage) {
      cachedPairingCode = fromStorage;
      return fromStorage;
    }
  } catch {
    // ignore storage access restrictions
  }
  return cachedPairingCode;
}

function storePairingCode(code: string): void {
  const cleaned = code.trim();
  if (!cleaned) return;
  cachedPairingCode = cleaned;
  try {
    if (typeof globalThis.sessionStorage?.setItem === "function") {
      globalThis.sessionStorage.setItem("pyro.pairingCode", cleaned);
    }
  } catch {
    // ignore storage access restrictions
  }
}

async function discoverLoopbackPairingCode(timeoutMs: number): Promise<string> {
  if (
    pairingDiscoveryAttempted ||
    !isLoopbackHost() ||
    timeoutMs <= 80 ||
    typeof globalThis.fetch !== "function"
  ) {
    return getStoredPairingCode();
  }
  pairingDiscoveryAttempted = true;

  const controller =
    typeof globalThis.AbortController === "function" ? new globalThis.AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    if (controller) {
      timer = globalThis.setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // ignore abort race
        }
      }, timeoutMs);
    }
    const res = await globalThis.fetch("/api/pairing", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res || !res.ok) return getStoredPairingCode();
    const parsed: unknown = await res.json();
    if (isRecord(parsed) && typeof parsed.pairingCode === "string" && parsed.pairingCode.trim()) {
      storePairingCode(parsed.pairingCode);
      return parsed.pairingCode.trim();
    }
    return getStoredPairingCode();
  } catch {
    return getStoredPairingCode();
  } finally {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  }
}

interface ProbeOutcome {
  snapshot: LivePyroSnapshot | null;
  statusCode: number | null;
}

async function probeEndpoint(url: string, timeoutMs: number): Promise<ProbeOutcome> {
  if (timeoutMs <= 0 || typeof globalThis.fetch !== "function") {
    return { snapshot: null, statusCode: null };
  }

  const controller =
    typeof globalThis.AbortController === "function" ? new globalThis.AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    if (controller) {
      timer = globalThis.setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // ignore abort race
        }
      }, timeoutMs);
    }

    const headers: Record<string, string> = { Accept: "application/json" };
    const pairingCode = getStoredPairingCode();
    if (pairingCode) {
      headers["X-Pyro-Pairing-Code"] = pairingCode;
    }

    const res = await globalThis.fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!res || !res.ok) {
      return { snapshot: null, statusCode: typeof res?.status === "number" ? res.status : null };
    }

    const contentType =
      typeof res.headers?.get === "function" ? (res.headers.get("content-type") ?? "") : "";
    if (contentType && !contentType.toLowerCase().includes("json")) {
      return { snapshot: null, statusCode: res.status };
    }

    const parsed: unknown = await res.json();
    if (!isRecord(parsed)) {
      return { snapshot: null, statusCode: res.status };
    }

    return { snapshot: parseStatePayload(parsed), statusCode: res.status };
  } catch {
    return { snapshot: null, statusCode: null };
  } finally {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  }
}

/**
 * Silently probes the local Pyro backend (`GET /api/state`, auto-discovering
 * `/api/pairing` once on loopback hosts when no pairing code is stored, and
 * falling back to `GET /api/health` on 401/404/405) within a 1200ms budget,
 * backed by a 15-second offline cooldown so offline chats never spam repeated
 * errors on every send.
 */
export async function fetchLivePyroSnapshot(): Promise<LivePyroSnapshot> {
  try {
    if (typeof globalThis.fetch !== "function") {
      return createDisconnectedSnapshot();
    }
    if (
      typeof globalThis.location === "object" &&
      globalThis.location !== null &&
      globalThis.location.protocol === "file:"
    ) {
      return createDisconnectedSnapshot();
    }
    if (Date.now() < offlineUntilMs) {
      return createDisconnectedSnapshot();
    }

    const deadline = Date.now() + FETCH_TIMEOUT_MS;
    if (!getStoredPairingCode() && isLoopbackHost() && !pairingDiscoveryAttempted) {
      await discoverLoopbackPairingCode(Math.min(450, deadline - Date.now()));
    }

    let stateProbe = await probeEndpoint("/api/state", Math.max(80, deadline - Date.now()));
    if (stateProbe.snapshot) {
      offlineUntilMs = 0;
      return stateProbe.snapshot;
    }

    // If /api/state rejected a stale/missing code with 401 on loopback, retry once after /api/pairing
    if (stateProbe.statusCode === 401 && isLoopbackHost() && !pairingDiscoveryAttempted) {
      const remainingBeforePair = deadline - Date.now();
      const discovered = await discoverLoopbackPairingCode(Math.min(350, remainingBeforePair));
      const remainingAfterPair = deadline - Date.now();
      if (discovered && remainingAfterPair > 80) {
        stateProbe = await probeEndpoint("/api/state", remainingAfterPair);
        if (stateProbe.snapshot) {
          offlineUntilMs = 0;
          return stateProbe.snapshot;
        }
      }
    }

    // Fall back to /api/health on 401/404/405; skip on network failures, timeouts, or 5xx errors
    if (
      stateProbe.statusCode === 401 ||
      stateProbe.statusCode === 404 ||
      stateProbe.statusCode === 405
    ) {
      const remainingMs = deadline - Date.now();
      if (remainingMs > 80) {
        const healthProbe = await probeEndpoint("/api/health", remainingMs);
        if (healthProbe.snapshot) {
          offlineUntilMs = 0;
          return healthProbe.snapshot;
        }
      }
    }

    offlineUntilMs = Date.now() + OFFLINE_COOLDOWN_MS;
    return createDisconnectedSnapshot();
  } catch {
    offlineUntilMs = Date.now() + OFFLINE_COOLDOWN_MS;
    return createDisconnectedSnapshot();
  }
}

function describePassiveDragState(live: LivePyroSnapshot): string {
  if (live.passiveDragReady === false || live.blanketLoaded === false) {
    return "AEGIS-DRAG passive floor-dragging fire blanket deployed/smothered (0 arm motors)";
  }
  if (live.passiveDragReady === true || live.blanketLoaded === true) {
    return "AEGIS-DRAG passive floor-dragging fire blanket ready (0 arm motors, >20% fire lock, 0.25 ft / 7.62 cm camera-to-fire stop)";
  }
  return "AEGIS-DRAG passive floor-dragging fire blanket (0 arm motors, >20% fire lock, 0.25 ft / 7.62 cm camera-to-fire stop)";
}

function formatRecentAlerts(alerts: LivePyroSnapshot["recentAlerts"]): string {
  if (!alerts.length) return "Recent alerts: none.";
  const lines = alerts.slice(0, MAX_BRIEFING_ALERTS).map((alert) => {
    const level = cleanText(alert.level, 24) || "info";
    const title = cleanText(alert.title, 140) || "Pyro alert";
    const detail = cleanText(alert.detail, 180);
    const timestamp = cleanText(alert.timestamp, 48);
    const detailPart = detail && detail !== title ? ` - ${detail}` : "";
    const timePart = timestamp ? ` (${timestamp})` : "";
    return `- [${level}] ${title}${detailPart}${timePart}`;
  });
  return `Recent alerts (newest first):\n${lines.join("\n")}`;
}

/**
 * Turns either a live backend snapshot or a disconnected/null state into a
 * concise, strictly factual context briefing for Qwen3 1.7B and the instant
 * Pyro responder. Never invents sensor values when disconnected.
 */
export function buildKitchenContextBriefing(live: LivePyroSnapshot | null): string {
  if (!live || !live.connected) {
    return [
      "KITCHEN & PYRO CONTEXT (Prototype Demo Mode — no live backend or rover connected)",
      "Connection: Offline. No live PyroBot backend or rover is connected right now.",
      "Live sensors: Unavailable. Do NOT invent, guess, or report live temperatures, battery levels, fire confidence, standoff distances, or active alerts.",
      "If asked for live kitchen status or current sensor readings, state clearly that Pyro is currently in prototype demo mode with no live rover connected, and suggest opening Connect Your Pyro to pair a UNO Q rover or start the built-in simulated rover.",
      "Prototype facts only: PyroBot P1 is a 4WD kitchen-safety rover prototype (Qualcomm Arduino UNO Q on-board YOLO26n AI camera, fixed front HC-SR04 standoff sensor, AEGIS-DRAG passive floor-dragging 14×14 in yellow fiberglass fire blanket with 0 arm motors, >20% fire lock, exact 0.25 ft / 7.62 cm camera-to-fire stop so the front yellow fire blanket covers the fire directly, hardware Emergency Stop button) built for small single-pan fires only. It never replaces extinguishers, sprinklers, or hood suppression systems.",
    ].join("\n");
  }

  const alertsBlock = formatRecentAlerts(live.recentAlerts);

  if (!live.roverConnected) {
    const lines = [
      "KITCHEN & PYRO CONTEXT (Live backend online — no rover connected yet)",
      "Connection: Local Pyro backend is reachable, but no physical UNO Q rover or simulated rover is currently connected.",
      `Status: ${cleanText(live.status, 64) || "waiting_for_rover"}${live.manualStop ? " (manual E-stop active)" : ""}.`,
      `Fire detected: ${live.fireDetected ? "yes" : "no"}. Suppression: ${describePassiveDragState(live)}.`,
      "Live sensors: Unavailable until a rover connects. Strictly do NOT invent temperatures, battery levels, standoff distances, or confidence percentages. Point the user to Connect Your Pyro to pair a rover or start the simulated rover.",
      alertsBlock,
    ];
    return lines.join("\n");
  }

  const roverKind =
    live.simulationRunning === true
      ? "simulated rover via local backend"
      : "live rover via local backend";

  const statusText = cleanText(live.status, 64) || (live.fireDetected ? "fire_detected" : "online");
  const stopSuffix = live.manualStop
    ? ` (MANUAL E-STOP ACTIVE${live.manualStopReason ? `: ${cleanText(live.manualStopReason, 100)}` : ""})`
    : "";

  const fireConfidenceSuffix =
    typeof live.confidence === "number" && Number.isFinite(live.confidence)
      ? ` (${live.confidence}% confidence)`
      : "";

  const liveMetrics: string[] = [];
  if (typeof live.blanketLoaded === "boolean") {
    liveMetrics.push(`blanket ${live.blanketLoaded ? "loaded" : "deployed"}`);
  }
  if (typeof live.peakTempC === "number" && Number.isFinite(live.peakTempC)) {
    liveMetrics.push(`peak temp ${live.peakTempC}°C`);
  }
  if (typeof live.ambientTempC === "number" && Number.isFinite(live.ambientTempC)) {
    liveMetrics.push(`ambient ${live.ambientTempC}°C`);
  }
  if (typeof live.standoffCm === "number" && Number.isFinite(live.standoffCm)) {
    liveMetrics.push(`standoff ${live.standoffCm} cm`);
  }
  if (typeof live.batteryPct === "number" && Number.isFinite(live.batteryPct)) {
    liveMetrics.push(`battery ${live.batteryPct}%`);
  }
  if (typeof live.inferenceMs === "number" && Number.isFinite(live.inferenceMs)) {
    liveMetrics.push(`inference ${live.inferenceMs} ms`);
  }

  const lines = [
    `KITCHEN & PYRO CONTEXT (LIVE telemetry from ${roverKind} — use ONLY these exact facts; never invent missing sensor readings)`,
    `Connection: Backend online, rover connected. Status: ${statusText}${stopSuffix}.`,
    `Fire detected: ${live.fireDetected ? "yes" : "no"}${fireConfidenceSuffix}. Suppression: ${describePassiveDragState(live)}.`,
  ];

  if (liveMetrics.length > 0) {
    lines.push(`Reported telemetry: ${liveMetrics.join(", ")}.`);
  } else {
    lines.push("Reported telemetry: Only status, fire flag, and AEGIS-DRAG passive blanket state above were reported; do not invent other sensor readings.");
  }

  lines.push(alertsBlock);
  return lines.join("\n");
}
