// Live Arduino UNO Q client bridge for Abhi's chatbot (AssistantChat) and the UNO Q AI Studio tab.
// Connects directly to the on-board Arduino UNO Q FastAPI server (port 7000) over USB/Wi-Fi/Tunnel.

export const UNOQ_STORAGE_KEY = "pyro.unoq.url";
export const DEFAULT_UNOQ_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_UNO_Q_URL) || "http://127.0.0.1:7000";

export type UnoQLiveDetection = {
  class_id: number;
  label: string;
  confidence: number;
  bbox_xyxy: [number, number, number, number];
  center_xy: [number, number];
  area_ratio: number;
  distance_cm?: number;
  distance_ft?: number;
};

export type UnoQSceneVerifier = {
  model: string;
  scene_class: string;
  fire_level: string;
  fire_present_prob: number;
  is_dangerous_prob: number;
  inference_ms: number;
};

export type UnoQBatteryStatus = {
  measured: boolean;
  percent: number | null;
  voltage_v: number | null;
  source: string;
  status: string;
  low_battery: boolean;
  note: string;
};

export type UnoQTriangulation = {
  mode: string;
  robot_pose?: {
    x_m: number;
    y_m: number;
    heading_deg: number;
    speed_mps: number;
    distance_traveled_m: number;
  };
  external_camera?: {
    connected: boolean;
    source: string;
    url?: string;
    fps: number;
    frame_count: number;
  };
  fire_world_xyz_m: [number, number, number] | null;
  fire_bearing_from_robot_deg: number | null;
  fire_distance_from_robot_cm: number | null;
  ray_residual_cm: number | null;
  external_guided_only?: boolean;
};

export type UnoQLiveSnapshot = {
  board: string;
  camera_source: string;
  frame_size?: [number, number];
  frame_count: number;
  fps: number;
  battery?: UnoQBatteryStatus | null;
  triangulation?: UnoQTriangulation | null;
  inference_ms: { fire: number; obstacle: number; verifier?: number };
  fire_model: { name: string; backend: string; imgsz: number; classes: Record<string, string> } | null;
  obstacle_model?: { name: string; backend: string; imgsz: number; classes: Record<string, string> } | null;
  verifier_model?: { name: string; backend: string; imgsz: number } | null;
  available_models: {
    name: string;
    role: string;
    size_mb: number;
    active?: boolean;
    active_fire: boolean;
    active_obstacle: boolean;
  }[];
  config: {
    conf_threshold: number;
    deploy_threshold: number;
    zone: string;
    motors_armed: boolean;
    auto_deploy_enabled: boolean;
    speed_limit?: number;
  };
  safety: {
    manual_stop: boolean;
    blanket_loaded: boolean;
    deploying: boolean;
    arm_angle_deg: number;
    stm32_bridge_connected: boolean;
    stm32_last_error: string | null;
  };
  fire_detections: UnoQLiveDetection[];
  obstacle_detections: UnoQLiveDetection[];
  scene_verifier?: UnoQSceneVerifier | null;
  navigation: {
    action: string;
    arrow: string;
    direction_text: string;
    motor_left_pct: number;
    motor_right_pct: number;
    bearing_deg: number;
    standoff_cm: number | null;
    target_standoff_cm: number;
    person_clear: boolean;
    obstacle_blocking: boolean;
    ready_to_deploy: boolean;
    is_dangerous_fire: boolean;
    confidence: number;
    timestamp: string;
  };
  event_log?: { level: string; message: string; timestamp: string }[];
  timestamp: string;
};

export type UnoQCommandResult = {
  ok: boolean;
  status?: number;
  error?: string;
  data?: Record<string, unknown>;
};

export const PUBLIC_UNOQ_TUNNEL_URL = "https://irrigation-cingular-bedrooms-alot.trycloudflare.com";
export const UNOQ_DEFAULT_TUNNEL_KEY = "pyro.unoq.default_tunnel";
export const LAN_UNOQ_URL = "http://192.168.68.82:7000";
export const UNOQ_URL_CHANGE_EVENT = "pyro-unoq-url-change";

let defaultTunnelSynced = false;

export function subscribeUnoQUrl(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(UNOQ_URL_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(UNOQ_URL_CHANGE_EVENT, onChange);
  };
}

export function getDefaultUnoQUrl(): string {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_UNO_Q_URL) {
    return process.env.NEXT_PUBLIC_UNO_Q_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    return PUBLIC_UNOQ_TUNNEL_URL;
  }
  return LAN_UNOQ_URL;
}

export function saveUnoQUrl(url: string): string {
  const clean = url.trim().replace(/\/+$/, "") || getDefaultUnoQUrl();
  try {
    const prev = window.localStorage.getItem(UNOQ_STORAGE_KEY);
    window.localStorage.setItem(UNOQ_STORAGE_KEY, clean);
    // Record the built-in default separately so explicit user-entered tunnel URLs are never overwritten
    if (!window.localStorage.getItem(UNOQ_DEFAULT_TUNNEL_KEY) || clean === PUBLIC_UNOQ_TUNNEL_URL) {
      window.localStorage.setItem(UNOQ_DEFAULT_TUNNEL_KEY, PUBLIC_UNOQ_TUNNEL_URL);
    }
    if (prev !== clean) {
      window.dispatchEvent(new Event(UNOQ_URL_CHANGE_EVENT));
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

/**
 * Pure read for useSyncExternalStore — NEVER mutates localStorage or dispatches events.
 * Always honors explicit ?unoq=... params and user-saved URLs.
 */
export function getSavedUnoQUrl(): string {
  if (typeof window === "undefined") return getDefaultUnoQUrl();
  try {
    // One-tap setup via ?unoq=https://... query parameter (pure read)
    const params = new URLSearchParams(window.location.search);
    const qp = params.get("unoq");
    if (qp && qp.trim()) {
      return qp.trim().replace(/\/+$/, "");
    }
    const saved = window.localStorage.getItem(UNOQ_STORAGE_KEY);
    if (saved && saved.trim()) {
      const clean = saved.trim().replace(/\/+$/, "");
      // Avoid stale plain LAN http:// when loaded from an HTTPS website (read-only fallback)
      const isHttpsPage = window.location.protocol === "https:";
      if (isHttpsPage && clean.startsWith("http://") && !clean.includes("127.0.0.1") && !clean.includes("localhost")) {
        return PUBLIC_UNOQ_TUNNEL_URL;
      }
      return clean;
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultUnoQUrl();
}

/**
 * Client-side one-time sync: persists explicit ?unoq=... query params and upgrades a previously
 * auto-saved built-in tunnel URL if PUBLIC_UNOQ_TUNNEL_URL changed, while preserving any explicit user URL.
 */
export function syncUnoQDefaultTunnelOnce(): void {
  if (typeof window === "undefined" || defaultTunnelSynced) return;
  defaultTunnelSynced = true;
  try {
    const params = new URLSearchParams(window.location.search);
    const qp = params.get("unoq");
    if (qp && qp.trim()) {
      saveUnoQUrl(qp);
      return;
    }
    const saved = window.localStorage.getItem(UNOQ_STORAGE_KEY)?.trim().replace(/\/+$/, "") || "";
    const lastBuiltIn = window.localStorage.getItem(UNOQ_DEFAULT_TUNNEL_KEY)?.trim().replace(/\/+$/, "") || "";
    if (saved && lastBuiltIn && lastBuiltIn !== PUBLIC_UNOQ_TUNNEL_URL && saved === lastBuiltIn) {
      window.localStorage.setItem(UNOQ_DEFAULT_TUNNEL_KEY, PUBLIC_UNOQ_TUNNEL_URL);
      saveUnoQUrl(PUBLIC_UNOQ_TUNNEL_URL);
      return;
    }
    if (!lastBuiltIn) {
      window.localStorage.setItem(UNOQ_DEFAULT_TUNNEL_KEY, PUBLIC_UNOQ_TUNNEL_URL);
    }
  } catch {
    // ignore storage errors
  }
}

function isValidSnapshot(data: unknown): data is UnoQLiveSnapshot {
  return Boolean(
    data &&
      typeof data === "object" &&
      "navigation" in data &&
      "safety" in data &&
      (data as UnoQLiveSnapshot).navigation &&
      (data as UnoQLiveSnapshot).safety,
  );
}

async function probeUnoQEndpoint(baseUrl: string, timeoutMs: number): Promise<UnoQLiveSnapshot | null> {
  const ctrl = new AbortController();
  const tid = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/status`, { cache: "no-store", signal: ctrl.signal });
    window.clearTimeout(tid);
    if (!res.ok) return null;
    const data: unknown = await res.json().catch(() => null);
    return isValidSnapshot(data) ? data : null;
  } catch {
    window.clearTimeout(tid);
    return null;
  }
}

async function discoverUnoQWithSnapshot(
  timeoutMs = 3500,
): Promise<{ url: string; snapshot: UnoQLiveSnapshot } | null> {
  if (typeof window === "undefined") return null;
  syncUnoQDefaultTunnelOnce();
  const isHttpsPage = window.location.protocol === "https:";
  const saved = getSavedUnoQUrl();
  const envUrl = DEFAULT_UNOQ_URL.replace(/\/+$/, "");
  // HTTPS pages MUST use HTTPS tunnel (browsers block mixed-content http://LAN). HTTP pages race saved + LAN + tunnel + USB.
  const rawList = isHttpsPage
    ? [saved, PUBLIC_UNOQ_TUNNEL_URL, envUrl, "http://127.0.0.1:7000"]
    : [saved, LAN_UNOQ_URL, "http://q.local:7000", PUBLIC_UNOQ_TUNNEL_URL, envUrl, "http://127.0.0.1:7000"];

  const candidates = Array.from(
    new Set(
      rawList.filter((u) => {
        if (!u) return false;
        if (isHttpsPage && u.startsWith("http://") && !u.includes("127.0.0.1") && !u.includes("localhost")) {
          return false;
        }
        return true;
      }),
    ),
  );
  const probes = candidates.map(async (url) => {
    const snapshot = await probeUnoQEndpoint(url, timeoutMs);
    if (!snapshot) throw new Error("unreachable");
    return { url: saveUnoQUrl(url), snapshot };
  });
  try {
    return await Promise.any(probes);
  } catch {
    return null;
  }
}

/** Instant parallel auto-discovery: connects anyone on wormhole Wi-Fi OR any HTTPS browser with zero USB setup! */
export async function discoverUnoQUrl(timeoutMs = 3500): Promise<string | null> {
  const found = await discoverUnoQWithSnapshot(timeoutMs);
  return found ? found.url : null;
}

export async function fetchUnoQSnapshot(timeoutMs = 3500): Promise<UnoQLiveSnapshot | null> {
  if (typeof window === "undefined") return null;
  syncUnoQDefaultTunnelOnce();
  const primary = await probeUnoQEndpoint(getSavedUnoQUrl(), timeoutMs);
  if (primary) return primary;
  const discovered = await discoverUnoQWithSnapshot(timeoutMs);
  return discovered ? discovered.snapshot : null;
}

const INFORMATIONAL_QUESTION =
  /^\s*(how\s+(do|can|to|does|big|much)|what\s+(happens|is|are|board|sensors|powers|hackathon|kind)|why\s+(does|do|is)|who\s+(made|confirmed)|can\s+pyrobot\s+replace|does\s+pyro|c[oó]mo\s+(puedo|funciona|se)|qu[eé]\s+(pasa|hace)|qui[eé]n\s+hizo)\b/i;

const CMD_CLEAR_STOP =
  /\b(clear|reset|release|resume)\b.{0,18}\b(e-?stop|stop|pyro)\b|\b(start pyro|clear stop)\b|\b(quitar|desactivar)\b.{0,18}\b(paro|e-?stop)\b/i;
const CMD_ESTOP = /\b(e-?stop|emergency stop|stop pyro|halt pyro|stop the robot|freeze|paro de emergencia)\b|det[eé]n a pyro/i;
const CMD_DEPLOY_BLANKET = /\b(deploy|lay|launch|drop|swing)\b.{0,22}\b(blanket|arm|manta)\b|\bdesplegar\b.{0,18}\bmanta\b/i;
const CMD_RELOAD_BLANKET = /\b(reload|stow|retract|reset)\b.{0,20}\b(blanket|arm|manta)\b|\brecargar\b.{0,18}\bmanta\b/i;
const CMD_FORWARD = /\b(move|drive|go)\b.{0,12}\b(forward|ahead|straight)\b|\badelante\b/i;
const CMD_REVERSE = /\b(back up|move back|drive back|reverse)\b|\batr[aá]s\b/i;
const CMD_LEFT = /\b(turn|steer|rotate|move|go)\b.{0,10}\b(left)\b|\bizquierda\b/i;
const CMD_RIGHT = /\b(turn|steer|rotate|move|go)\b.{0,10}\b(right)\b|\bderecha\b/i;
const CMD_PAUSE = /\b(pause|stop moving|stop wheels|halt wheels|hold position)\b|\bpausa\b/i;

export function isUnoQChatCommand(text: string): boolean {
  const t = text.trim();
  if (!t || INFORMATIONAL_QUESTION.test(t)) return false;
  return (
    CMD_CLEAR_STOP.test(t) ||
    CMD_ESTOP.test(t) ||
    CMD_DEPLOY_BLANKET.test(t) ||
    CMD_RELOAD_BLANKET.test(t) ||
    CMD_FORWARD.test(t) ||
    CMD_REVERSE.test(t) ||
    CMD_LEFT.test(t) ||
    CMD_RIGHT.test(t) ||
    CMD_PAUSE.test(t)
  );
}

const NON_LIVE_DOC_QUERY =
  /^\s*(how\s+(does|do|big|much)|what\s+happens\s+when|why\s+(does|do|is)|who\s+(made|confirmed)|what\s+(hackathon|board|sensors|powers|happened\s+at\s+the\s+grill)|can\s+pyrobot\s+replace|does\s+pyro|where\s+is\s+the\s+fire\s+extinguisher|is\s+a\s+large|what'?s\s+my\s+station|qui[eé]n\s+hizo|qu[eé]\s+hace\s+pyro\s+cuando|qu[eé]\s+pas[oó]\s+en\s+la\s+parrilla)\b/i;

/** Matches live questions about fire, kitchen status, camera view, humans/obstacles, Atharv models, or navigation. */
export function isUnoQLiveStatusQuery(text: string): boolean {
  const t = text.trim();
  if (!t || NON_LIVE_DOC_QUERY.test(t)) return false;
  return (
    /(is there (a |any )?fire|any fire|do you see (a )?fire|does (the )?(camera|pyro) see|detect(ing|ed)?.*(fire|smoke|human|person|obstacle)|fire status|fire level|scene (class|verifier|status)|dangerous fire|kitchen clear|kitchen status|is the kitchen (safe|clear|okay|ok)|what.*camera|camera.*see|what (do you|does pyro) see|live (feed|camera|snapshot|status)|show.*camera|(any )?(human|humans|person|people|obstacle|obstacles|pet).*(camera|path|ahead|nearby|detected|see|way|clear)|(is|are) (there )?(any )?(human|humans|person|people|obstacle|obstacles)|path clear|(ai |uno ?q |atharv )?model(s)? (status|loaded|active|running|info)|which model|what model|active model|verifier (status|model)|uno ?q status|where.*(pyro|robot|should).*(move|go|drive|head|turn|steer)|movement guidance|navigation status|robot.*(moving|heading|steering|navigation)|check battery|battery (status|level|percent|voltage|%)|estado de (la )?bater[ií]a|revisar bater[ií]a|hay fuego|ves fuego|nivel de fuego|estado de la cocina|cocina.*despejada|c[aá]mara|hay (personas|humanos|obst[aá]culos)|estado del modelo|modelos activos|d[oó]nde debe moverse|navegaci[oó]n)/i.test(
      t,
    )
  );
}

function formatMotorFeedback(data?: Record<string, unknown>): string {
  const l = typeof data?.motor_left_pct === "number" ? data.motor_left_pct : null;
  const r = typeof data?.motor_right_pct === "number" ? data.motor_right_pct : null;
  const ms = typeof data?.duration_ms === "number" ? data.duration_ms : null;
  if (l === null || r === null) return "";
  const fmt = (v: number) => (v > 0 ? `+${v}%` : `${v}%`);
  const dur = ms && ms > 0 ? `, auto-brake after ${(ms / 1000).toFixed(2).replace(/0$/, "")}s` : "";
  return ` (L ${fmt(l)} / R ${fmt(r)}${dur})`;
}

export async function executeUnoQChatCommand(
  text: string,
  lang: "en" | "es",
  isSupervisor: boolean,
  online = true,
): Promise<{ handled: boolean; ok: boolean; reply: string } | null> {
  const t = text.trim();
  if (!isUnoQChatCommand(t)) return null;

  if (CMD_CLEAR_STOP.test(t)) {
    if (!isSupervisor) {
      return {
        handled: true,
        ok: false,
        reply: lang === "es" ? "Solo un supervisor puede quitar el paro de emergencia." : "Only a supervisor can clear E-STOP.",
      };
    }
    if (!online) {
      return {
        handled: true,
        ok: false,
        reply:
          lang === "es"
            ? "No se pudo quitar el paro de emergencia: el Arduino UNO Q está desconectado."
            : "Could not clear E-STOP — the Arduino UNO Q is offline. Check the connection in UNO Q AI Studio.",
      };
    }
    const res = await postUnoQCommand("/api/clear_estop");
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? lang === "es"
          ? "Paro de emergencia desactivado en el Arduino UNO Q. PyroBot está listo."
          : "E-STOP cleared on the Arduino UNO Q. PyroBot is ready."
        : `Could not clear E-STOP${res.error ? ` (${res.error})` : ""} — verify the physical red E-STOP button on the robot is released.`,
    };
  }

  if (CMD_ESTOP.test(t)) {
    const res = await postUnoQCommand("/api/estop");
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? lang === "es"
          ? "Paro de emergencia activado en el Arduino UNO Q. Motores y brazo detenidos."
          : "Emergency stop latched on the Arduino UNO Q. Drive motors and 180° fire-blanket arm are halted."
        : `Failed to reach Arduino UNO Q for E-STOP${res.error ? ` (${res.error})` : ""} — press the physical E-STOP switch on the robot immediately.`,
    };
  }

  if (!online) {
    return {
      handled: true,
      ok: false,
      reply:
        lang === "es"
          ? "El Arduino UNO Q está desconectado. Conéctalo en UNO Q AI Studio antes de enviar comandos de movimiento o manta."
          : "Arduino UNO Q is offline — command not sent. Connect the robot in UNO Q AI Studio first.",
    };
  }

  if (CMD_DEPLOY_BLANKET.test(t)) {
    const res = await postUnoQCommand("/api/deploy_blanket");
    let reason = res.error;
    if (!res.ok && !reason) {
      if (res.data?.deploying === true) reason = "blanket deployment is already in progress";
      else if (res.data?.blanket_loaded === false) reason = "fire blanket is already deployed — reload it to 0° first";
      else reason = "verify E-STOP is clear and the blanket is loaded";
    }
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? lang === "es"
          ? "Desplegando el brazo de la manta ignífuga (0° → 180°) en el Arduino UNO Q."
          : "Deploying the 180° fire-blanket arm on the Arduino UNO Q (0° → 180°). Say 'stop pyro' anytime to halt."
        : `Could not deploy blanket — ${reason}.`,
    };
  }

  if (CMD_RELOAD_BLANKET.test(t)) {
    const res = await postUnoQCommand("/api/reload_blanket");
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? lang === "es"
          ? "Brazo de la manta recogido a 0° y marcado como recargado."
          : "Fire-blanket arm stowed back to 0° and marked reloaded on the Arduino UNO Q."
        : `Could not reload blanket${res.error ? ` — ${res.error}` : " right now"}.`,
    };
  }

  if (CMD_FORWARD.test(t)) {
    const res = await postUnoQCommand("/api/drive", { throttle: 0.48, steer: 0.0, duration_ms: 900 });
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? `Moving PyroBot forward on the Arduino UNO Q${formatMotorFeedback(res.data) || " (auto-brake after 0.9s)"}.`
        : `Could not drive forward — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_REVERSE.test(t)) {
    const res = await postUnoQCommand("/api/drive", { throttle: -0.38, steer: 0.0, duration_ms: 850 });
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? `Backing PyroBot up on the Arduino UNO Q${formatMotorFeedback(res.data) || " (auto-brake after 0.85s)"}.`
        : `Could not back up — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_LEFT.test(t)) {
    const res = await postUnoQCommand("/api/drive", { throttle: 0.0, steer: -0.58, duration_ms: 650 });
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? `Turning PyroBot left on the Arduino UNO Q${formatMotorFeedback(res.data)}.`
        : `Could not turn left — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_RIGHT.test(t)) {
    const res = await postUnoQCommand("/api/drive", { throttle: 0.0, steer: 0.58, duration_ms: 650 });
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? `Turning PyroBot right on the Arduino UNO Q${formatMotorFeedback(res.data)}.`
        : `Could not turn right — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_PAUSE.test(t)) {
    const res = await postUnoQCommand("/api/drive", { throttle: 0.0, steer: 0.0, duration_ms: 0 });
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? "Wheels stopped (L 0% / R 0%). PyroBot is holding position."
        : `Could not pause wheels — ${res.error || "could not reach Arduino UNO Q"}.`,
    };
  }

  return null;
}

export async function postUnoQCommand(
  path: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 4000,
): Promise<UnoQCommandResult> {
  if (typeof window === "undefined") return { ok: false, error: "Browser environment unavailable" };
  const baseUrl = getSavedUnoQUrl();
  const ctrl = new AbortController();
  const tid = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    window.clearTimeout(tid);
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const detail = typeof data?.detail === "string" ? data.detail : typeof data?.error === "string" ? data.error : `HTTP ${res.status}`;
      return { ok: false, status: res.status, error: detail, data: data ?? undefined };
    }
    if (data && data.ok === false) {
      const err = typeof data.error === "string" ? data.error : "Command rejected by Arduino UNO Q";
      return { ok: false, status: res.status, error: err, data };
    }
    return { ok: true, status: res.status, data: data ?? undefined };
  } catch {
    window.clearTimeout(tid);
    return { ok: false, error: "Arduino UNO Q unreachable" };
  }
}

export async function sendUnoQCommand(path: string, payload: Record<string, unknown> = {}): Promise<boolean> {
  const res = await postUnoQCommand(path, payload);
  return res.ok;
}

export function getUnoQSnapshotUrl(): string {
  return `${getSavedUnoQUrl()}/api/snapshot.jpg?t=${Date.now()}`;
}

export function getActiveUnoQModels(snap: UnoQLiveSnapshot): {
  primaryName: string | null;
  activeCount: number;
  summaryLine: string;
} {
  const parts: string[] = [];
  if (snap.fire_model) parts.push(`Fire: ${snap.fire_model.name} (${snap.inference_ms.fire} ms)`);
  if (snap.obstacle_model) parts.push(`Obstacle: ${snap.obstacle_model.name} (${snap.inference_ms.obstacle} ms)`);
  const verifierName = snap.verifier_model?.name ?? snap.scene_verifier?.model ?? null;
  const verifierMs = snap.inference_ms.verifier ?? snap.scene_verifier?.inference_ms;
  if (verifierName) parts.push(`v5 Verifier: ${verifierName}${verifierMs != null ? ` (${verifierMs} ms)` : ""}`);
  const primaryName = snap.fire_model?.name ?? verifierName ?? snap.obstacle_model?.name ?? null;
  return {
    primaryName,
    activeCount: parts.length,
    summaryLine: parts.length > 0 ? parts.join(" · ") : "No Atharv .onnx models loaded",
  };
}

function formatDetections(dets: UnoQLiveDetection[], emptyText: string): string {
  if (!dets.length) return emptyText;
  return dets.map((d) => `${d.label} (${Math.round(d.confidence * 100)}%)`).join(", ");
}

export function buildLiveFireReply(
  snap: UnoQLiveSnapshot,
  lang: "en" | "es",
  question?: string,
): { heading: string; paragraphs: string[]; status: { icon: "ok" | "warn"; text: string }[]; snapshotUrl?: string } {
  const nav = snap.navigation;
  const safety = snap.safety;
  const ver = snap.scene_verifier;
  const hasFrame = snap.frame_count > 0;
  const snapshotUrl = hasFrame ? getUnoQSnapshotUrl() : undefined;
  const models = getActiveUnoQModels(snap);
  const fireSummary = formatDetections(snap.fire_detections, lang === "es" ? "ninguna" : "none");
  const obstacleSummary = formatDetections(snap.obstacle_detections, lang === "es" ? "despejado (sin personas ni obstáculos)" : "clear (no humans or obstacles)");
  const verifierText = ver
    ? `v5 Scene Verifier: ${ver.scene_class} · level ${ver.fire_level} · fire ${Math.round(ver.fire_present_prob * 100)}% · danger ${Math.round(ver.is_dangerous_prob * 100)}% (${ver.inference_ms} ms)`
    : null;
  const navBullet: { icon: "ok" | "warn"; text: string } = {
    icon: nav.is_dangerous_fire || safety.manual_stop ? "warn" : "ok",
    text: `Navigation: ${nav.arrow ? `${nav.arrow} ` : ""}${nav.action} · Motors L:${nav.motor_left_pct}% / R:${nav.motor_right_pct}%${
      nav.standoff_cm != null ? ` · Standoff ~${(nav.standoff_cm / 30.48).toFixed(1)} ft (${Math.round(nav.standoff_cm)} cm, ${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°)` : ""
    }`,
  };
  const baseStatus: { icon: "ok" | "warn"; text: string }[] = [
    navBullet,
    ...(verifierText
      ? [{ icon: (ver && ver.is_dangerous_prob >= 0.5 ? "warn" : "ok") as "ok" | "warn", text: verifierText }]
      : []),
    {
      icon: snap.fire_detections.some((d) => d.label === "dangerous_fire" || d.label === "smoke") ? "warn" : "ok",
      text: `Fire detections: ${fireSummary}`,
    },
    {
      icon: nav.obstacle_blocking ? "warn" : "ok",
      text: `Humans / obstacles: ${obstacleSummary}${!nav.person_clear ? " — person logged for awareness (PyroBot continues moving)" : ""}`,
    },
    {
      icon: models.activeCount > 0 ? "ok" : "warn",
      text: `Atharv models (${models.activeCount}/3): ${models.summaryLine}`,
    },
    {
      icon: safety.manual_stop ? "warn" : safety.stm32_bridge_connected ? "ok" : "warn",
      text: safety.manual_stop
        ? `E-STOP ACTIVE — motors & arm locked · Camera ${(snap.fps ?? 0).toFixed(1)} FPS`
        : `Camera: ${snap.camera_source} (${(snap.fps ?? 0).toFixed(1)} FPS) · STM32 ${safety.stm32_bridge_connected ? "connected" : "standby"} · Blanket ${safety.arm_angle_deg}° (${safety.blanket_loaded ? "loaded" : "deployed"})`,
    },
  ];

  const q = (question || "").toLowerCase();
  const asksBattery = /\b(battery|power|charge|voltage|juice)\b|bater[ií]a|energ[ií]a/i.test(q);
  const asksModels = /\b(model|models|onnx|verifier|modelo|modelos)\b/i.test(q);
  const asksHumans = /\b(human|humans|person|people|obstacle|obstacles|pet|blocking|personas|humanos|obst[aá]culos)\b/i.test(q);
  const asksMove = /\b(where|move|drive|navigation|steer|turn|guidance|moverse|navegaci[oó]n)\b/i.test(q);

  if (asksBattery) {
    const bat = snap.battery;
    const heading =
      bat?.measured && bat.percent != null
        ? lang === "es"
          ? `🔋 Batería del PyroBot: ${bat.percent}%`
          : `🔋 PyroBot Battery: ${bat.percent}%`
        : lang === "es"
          ? "🔋 Estado de energía del PyroBot (Arduino UNO Q)"
          : "🔋 PyroBot Power Status (Arduino UNO Q)";
    const summary =
      bat?.measured && bat.percent != null
        ? `Live reading from ${bat.source}: ${bat.percent}% charge${bat.voltage_v != null ? ` (${bat.voltage_v.toFixed(2)} V)` : ""}${bat.low_battery ? " — LOW BATTERY, charge soon." : " — healthy pack voltage."}`
        : bat?.note ||
          "Arduino UNO Q is powered, and no 2S 18650 voltage-sense divider is currently detected on STM32 pin A1. Wire a 3:1 divider from the 2S pack to pin A1 for live pack percentage.";
    return {
      heading,
      paragraphs: [summary],
      status: [
        {
          icon: bat?.low_battery ? "warn" : "ok",
          text:
            bat?.measured && bat.percent != null
              ? `Battery: ${bat.percent}%${bat.voltage_v != null ? ` · ${bat.voltage_v.toFixed(2)}V` : ""} (${bat.source})`
              : `Power: ${bat?.note ?? "External / USB-C power (wire A1 divider for pack %)"}`,
        },
        ...baseStatus,
      ],
      snapshotUrl,
    };
  }

  if (safety.manual_stop) {
    return {
      heading: lang === "es" ? "🛑 Paro de emergencia activo (Arduino UNO Q)" : "🛑 E-STOP Active (Arduino UNO Q)",
      paragraphs: [
        lang === "es"
          ? `El paro de emergencia está activado en el Arduino UNO Q. Motores y brazo detenidos. Detecciones actuales — fuego: ${fireSummary}; personas/obstáculos: ${obstacleSummary}.`
          : `E-STOP is latched on the Arduino UNO Q, so all drive motors and the 180° blanket arm are locked out. Live detections — fire: ${fireSummary}; humans/obstacles: ${obstacleSummary}.`,
        ...(verifierText ? [`${verifierText}.`] : []),
      ],
      status: baseStatus,
      snapshotUrl,
    };
  }

  if (nav.is_dangerous_fire) {
    const pct = Math.round(nav.confidence * 100);
    const dist =
      nav.standoff_cm != null
        ? `~${(nav.standoff_cm / 30.48).toFixed(1)} ft (${Math.round(nav.standoff_cm)} cm)`
        : "unknown distance";
    return {
      heading: lang === "es" ? "🔥 Fuego detectado en vivo (Arduino UNO Q)" : "🔥 Live Fire Detected (Arduino UNO Q)",
      paragraphs: [
        lang === "es"
          ? `Sí — el detector de fuego de Atharv en el Arduino UNO Q (${snap.fire_model?.name ?? "modelo local"}) detectó un fuego peligroso con ${pct}% de confianza a ${dist} (${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°).`
          : `Yes — Atharv's on-chip Fire Detector (${snap.fire_model?.name ?? "local model"}) detects a dangerous fire at ${pct}% confidence, ${dist} away (${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}° bearing).`,
        ...(ver
          ? [
              `Atharv v5 Scene Verifier confirms ${ver.scene_class} (fire level: ${ver.fire_level}, fire present ${Math.round(ver.fire_present_prob * 100)}%, danger ${Math.round(ver.is_dangerous_prob * 100)}%).`,
            ]
          : []),
        lang === "es"
          ? `Movimiento del robot: ${nav.direction_text}`
          : `Movement guidance: ${nav.direction_text}`,
      ],
      status: baseStatus,
      snapshotUrl,
    };
  }

  if (!snap.fire_model) {
    return {
      heading: lang === "es" ? "Arduino UNO Q conectado · Esperando modelo IA" : "Arduino UNO Q Connected · Awaiting Fire Model",
      paragraphs: [
        lang === "es"
          ? `El Arduino UNO Q está en línea (cámara: ${snap.camera_source}, STM32: ${safety.stm32_bridge_connected ? "conectado" : "en espera"}), pero todavía no tiene cargado el detector de fuego .onnx.`
          : `The Arduino UNO Q is online (camera: ${snap.camera_source}, STM32 bridge: ${safety.stm32_bridge_connected ? "connected" : "standby"}), and waiting for Atharv's fire detector .onnx model.`,
        lang === "es"
          ? "Sube o activa los modelos .onnx en la pestaña UNO Q AI Studio para activar la detección completa."
          : "Load or activate Atharv's .onnx models in UNO Q AI Studio to enable full live detection and autonomous navigation.",
      ],
      status: baseStatus,
      snapshotUrl,
    };
  }

  if (!nav.person_clear) {
    return {
      heading: lang === "es" ? "👀 Persona detectada · Monitoreando (UNO Q)" : "👀 Person Logged · Active Monitoring (Arduino UNO Q)",
      paragraphs: [
        lang === "es"
          ? `No hay fuego peligroso. El detector de obstáculos/personas registró a una persona cerca solo para visibilidad — PyroBot continúa moviéndose y atendiendo incendios sin detenerse por personas. ${nav.direction_text}`
          : `No dangerous fire. Atharv's Obstacle/Human Detector logged a person nearby for awareness — PyroBot continues moving and pursuing fires without halting for people. ${nav.direction_text}`,
      ],
      status: baseStatus,
      snapshotUrl,
    };
  }

  const smoke = snap.fire_detections.find((d) => d.label === "smoke");
  const candle = snap.fire_detections.find((d) => d.label === "safe_candle_or_flame");
  if (smoke) {
    return {
      heading: lang === "es" ? "Humo detectado en cámara UNO Q" : "Smoke Detected on UNO Q Camera",
      paragraphs: [
        lang === "es"
          ? `No hay llama peligrosa, pero el detector de Atharv (${snap.fire_model.name}) detectó humo (${Math.round(smoke.confidence * 100)}%). ${nav.direction_text}`
          : `No open dangerous fire, but Atharv's Fire Detector (${snap.fire_model.name}) sees smoke (${Math.round(smoke.confidence * 100)}%). ${nav.direction_text}`,
        ...(verifierText ? [`${verifierText}.`] : []),
      ],
      status: baseStatus,
      snapshotUrl,
    };
  }

  const leadParagraph = asksModels
    ? lang === "es"
      ? `Modelos activos en el Arduino UNO Q (${models.activeCount}/3): ${models.summaryLine}.`
      : `Atharv's on-chip AI models currently loaded on the Arduino UNO Q (${models.activeCount}/3): ${models.summaryLine}.`
    : asksHumans
      ? lang === "es"
        ? `Detecciones actuales de personas y obstáculos en la cámara del Arduino UNO Q: ${obstacleSummary}.`
        : `Live human & obstacle detections on the Arduino UNO Q camera: ${obstacleSummary}.`
      : asksMove
        ? lang === "es"
          ? `Guía de movimiento actual (${nav.action}): ${nav.direction_text}`
          : `Current movement guidance (${nav.action}): ${nav.direction_text}`
        : candle
          ? lang === "es"
            ? `No hay fuego peligroso. El detector de Atharv (${snap.fire_model.name}) vio una llama segura/vela (${Math.round(candle.confidence * 100)}%) y la ignoró.`
            : `No dangerous fire. Atharv's Fire Detector (${snap.fire_model.name}) spotted a benign candle/safe flame (${Math.round(candle.confidence * 100)}%) and safely ignored it.`
          : lang === "es"
            ? `Cocina despejada en la cámara en vivo del Arduino UNO Q. Detecciones de fuego: ${fireSummary}; personas/obstáculos: ${obstacleSummary}.`
            : `No fire detected on the live Arduino UNO Q camera feed. Fire detections: ${fireSummary}; humans/obstacles: ${obstacleSummary}.`;

  const heading = asksModels
    ? lang === "es"
      ? "Modelos IA de Atharv en vivo (Arduino UNO Q)"
      : "Atharv On-Chip AI Models · Live Status"
    : asksHumans
      ? lang === "es"
        ? "Personas y obstáculos · Cámara UNO Q en vivo"
        : "Humans & Obstacles · Live UNO Q Camera"
      : asksMove
        ? lang === "es"
          ? "Guía de movimiento · Arduino UNO Q en vivo"
          : "PyroBot Movement Guidance · Live UNO Q"
        : lang === "es"
          ? "Cocina despejada · Cámara Arduino UNO Q en vivo"
          : "Kitchen Clear · Live Arduino UNO Q Camera";

  return {
    heading,
    paragraphs: [
      leadParagraph,
      ...(!asksMove && nav.direction_text ? [`${lang === "es" ? "Movimiento" : "Movement"}: ${nav.direction_text}`] : []),
    ],
    status: baseStatus,
    snapshotUrl,
  };
}

export function buildUnoQOfflineReply(
  lang: "en" | "es",
): { heading: string; paragraphs: string[]; status: { icon: "ok" | "warn"; text: string }[] } {
  const url = typeof window !== "undefined" ? getSavedUnoQUrl() : DEFAULT_UNOQ_URL;
  return {
    heading: lang === "es" ? "Arduino UNO Q desconectado" : "Arduino UNO Q Offline",
    paragraphs: [
      lang === "es"
        ? `No puedo reportar datos en vivo de la cocina, cámara, modelos de Atharv ni estado del robot porque el Arduino UNO Q (${url}) está desconectado.`
        : `I can't report live fire detections, camera status, Atharv model readings, or kitchen status right now because the Arduino UNO Q (${url}) is offline.`,
      lang === "es"
        ? "Conecta el Arduino UNO Q en UNO Q AI Studio para ver lecturas reales en vivo (no se muestran datos simulados)."
        : "Connect the Arduino UNO Q in UNO Q AI Studio to get real live telemetry — no simulated data is shown.",
    ],
    status: [
      { icon: "warn", text: `UNO Q endpoint unreachable: ${url}` },
      { icon: "warn", text: lang === "es" ? "Sin transmisión de cámara ni telemetría en vivo" : "No live camera feed or Atharv model telemetry" },
    ],
  };
}

export function formatUnoQOfflineContext(): string {
  const url = typeof window !== "undefined" ? getSavedUnoQUrl() : DEFAULT_UNOQ_URL;
  return [
    `LIVE ARDUINO UNO Q HARDWARE STATUS: OFFLINE (cannot reach ${url}).`,
    "- Do NOT invent, simulate, or fabricate live kitchen status, fire detections, camera observations, battery numbers, or demo incidents.",
    "- If the user asks about live kitchen, camera, sensor, or robot state right now, state plainly that the Arduino UNO Q is offline and direct them to UNO Q AI Studio (/dashboard/uno-q).",
  ].join("\n");
}

export function formatUnoQContext(snap: UnoQLiveSnapshot | null): string {
  if (!snap) return formatUnoQOfflineContext();
  const nav = snap.navigation;
  const safety = snap.safety;
  const fireModelLine = snap.fire_model
    ? `${snap.fire_model.name} (${snap.fire_model.backend}, ${snap.fire_model.imgsz}px, ${snap.inference_ms.fire} ms)`
    : "not loaded";
  const obstacleModelLine = snap.obstacle_model
    ? `${snap.obstacle_model.name} (${snap.obstacle_model.backend}, ${snap.obstacle_model.imgsz}px, ${snap.inference_ms.obstacle} ms)`
    : "not loaded";
  const verifierModelLine = snap.verifier_model
    ? `${snap.verifier_model.name} (${snap.verifier_model.backend}, ${snap.verifier_model.imgsz}px, ${snap.inference_ms.verifier ?? snap.scene_verifier?.inference_ms ?? 0} ms)`
    : snap.scene_verifier
      ? `${snap.scene_verifier.model} (${snap.scene_verifier.inference_ms} ms)`
      : "not loaded";

  const fires = formatDetections(snap.fire_detections, "none");
  const obstacles = formatDetections(snap.obstacle_detections, "path clear");
  const recentLogs =
    snap.event_log && snap.event_log.length > 0
      ? snap.event_log
          .slice(0, 5)
          .map((e) => `  * [${e.level}] ${e.message} (${e.timestamp})`)
      : ["  * none recorded yet"];

  const batteryLine =
    snap.battery?.measured && snap.battery.percent != null
      ? `${snap.battery.percent}%${snap.battery.voltage_v != null ? ` (${snap.battery.voltage_v.toFixed(2)}V)` : ""} via ${snap.battery.source}${snap.battery.low_battery ? " — LOW BATTERY" : ""}`
      : snap.battery?.note || "external/USB power (pack voltage sensor not wired on pin A1)";
  const pose = snap.triangulation?.robot_pose;
  const triangulationLine = snap.triangulation
    ? `mode=${snap.triangulation.mode}${pose ? `, pose=(${pose.x_m.toFixed(2)}m, ${pose.y_m.toFixed(2)}m, ${Math.round(pose.heading_deg)}deg)` : ""}${snap.triangulation.external_camera?.connected ? ", dual-cam active" : ""}`
    : null;

  return [
    "LIVE ARDUINO UNO Q HARDWARE TELEMETRY (authoritative real-time state from the robot right now — NEVER fabricate or cite simulated demo incidents or stations):",
    `- Board: ${snap.board} | STM32 motor/servo bridge: ${safety.stm32_bridge_connected ? "connected" : "standby"}`,
    `- Battery/Power: ${batteryLine}`,
    `- Camera: ${snap.camera_source} (${(snap.fps ?? 0).toFixed(1)} FPS, ${snap.frame_count} frames)`,
    ...(triangulationLine ? [`- 3D Triangulation: ${triangulationLine}`] : []),
    `- Atharv Fire Detector model: ${fireModelLine}`,
    `- Atharv Obstacle/Human Detector model: ${obstacleModelLine}`,
    `- Atharv v5 Scene Verifier model: ${verifierModelLine}`,
    `- Fire/smoke detections: ${fires}`,
    ...(snap.scene_verifier
      ? [
          `- Atharv v5 scene verifier output: class=${snap.scene_verifier.scene_class}, fire_level=${snap.scene_verifier.fire_level}, fire_present=${Math.round(snap.scene_verifier.fire_present_prob * 100)}%, danger=${Math.round(snap.scene_verifier.is_dangerous_prob * 100)}% (${snap.scene_verifier.inference_ms} ms)`,
        ]
      : []),
    `- Humans/obstacles detected: ${obstacles} (person nearby: ${nav.person_clear ? "no" : "yes — logged for awareness; PyroBot continues moving/pursuing fire without halting for people"}, obstacle blocking: ${nav.obstacle_blocking ? "yes" : "no"})`,
    `- Robot movement guidance: ${nav.action} — ${nav.direction_text}`,
    `- Drive motors: left ${nav.motor_left_pct}%, right ${nav.motor_right_pct}% | bearing ${nav.bearing_deg} deg | standoff ${nav.standoff_cm != null ? `~${(nav.standoff_cm / 30.48).toFixed(1)} ft (${Math.round(nav.standoff_cm)} cm)` : "n/a"} (target 1.0 ft / ${nav.target_standoff_cm ?? 30.5} cm)`,
    `- Safety: E-STOP ${safety.manual_stop ? "ACTIVE (locked)" : "clear"} | 180-deg blanket arm ${safety.arm_angle_deg} deg (${safety.blanket_loaded ? "loaded" : "deployed"})`,
    "- Recent hardware events from Arduino UNO Q:",
    ...recentLogs,
  ].join("\n");
}
