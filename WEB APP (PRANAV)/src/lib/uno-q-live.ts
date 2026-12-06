// Live Arduino UNO Q client bridge for Abhi's chatbot (AssistantChat) and the UNO Q AI Studio tab.
// Connects directly to the on-board Arduino UNO Q FastAPI server (port 7000) over USB/Wi-Fi/Tunnel.

export const UNOQ_STORAGE_KEY = "pyro.unoq.url";
export const DEFAULT_UNOQ_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_UNO_Q_URL) || "http://127.0.0.1:7000";
export const DEFAULT_TARGET_STANDOFF_CM = 7.62; // 0.25 ft exact camera-to-fire stop (front yellow blanket covers fire directly)
export const DEFAULT_FIRE_THRESHOLD_PCT = 20; // 20% AI fire detection threshold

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
    speed_limit?: number;
    auto_patrol?: boolean;
  };
  safety: {
    manual_stop: boolean;
    stm32_bridge_connected: boolean;
    stm32_last_error: string | null;
    blanket_mode?: string;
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
    ultrasonic_cm?: number | null;
    front_clearance_cm?: number | null;
    standoff_locked?: boolean;
    spatial_3d?: {
      ultrasonic_cm?: number | null;
      front_clearance_cm?: number | null;
    } | null;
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

export type ChatCommandTransport = {
  estop: () => Promise<UnoQCommandResult>;
  clearEstop: () => Promise<UnoQCommandResult>;
  drive: (throttle: number, steer: number, durationMs: number) => Promise<UnoQCommandResult>;
  stop: () => Promise<UnoQCommandResult>;
};

export const PUBLIC_UNOQ_TUNNEL_URL = "https://statutes-nylon-legendary-vernon.trycloudflare.com";
export const UNOQ_LIVE_BEACON_URL = "https://ntfy.sh/pyrobot-unoq-ll2026-beacon-8e57288e/raw?poll=1&since=all";
const LEGACY_BUILT_IN_TUNNELS = new Set([
  "https://irrigation-cingular-bedrooms-alot.trycloudflare.com",
  "https://beer-ave-resistant-combines.trycloudflare.com",
  "https://holder-stopped-performing-microphone.trycloudflare.com",
]);
export const UNOQ_DEFAULT_TUNNEL_KEY = "pyro.unoq.default_tunnel";
export const LAN_UNOQ_URL = "http://10.0.0.24:7000";
export const UNOQ_URL_CHANGE_EVENT = "pyro-unoq-url-change";

let defaultTunnelSynced = false;
let queryParamApplied = false;
let memorySavedUnoQUrl: string | null = null;

const SNAPSHOT_TTL_MS = 180;
const OFFLINE_SNAPSHOT_TTL_MS = 900;
const DISCOVERY_COOLDOWN_MS = 6_000;

let cachedSnapshot: UnoQLiveSnapshot | null = null;
let cachedSnapshotAt = 0;
let cachedSnapshotUrl = "";
let inFlightSnapshot: Promise<UnoQLiveSnapshot | null> | null = null;
let inFlightDiscovery: Promise<{ url: string; snapshot: UnoQLiveSnapshot } | null> | null = null;
let lastDiscoveryAt = 0;

export function subscribeUnoQUrl(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(UNOQ_URL_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(UNOQ_URL_CHANGE_EVENT, onChange);
  };
}

/** Deterministic SSR-safe default URL (never inspects window.location.protocol). */
export function getDefaultUnoQUrl(): string {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_UNO_Q_URL) {
    return process.env.NEXT_PUBLIC_UNO_Q_URL.replace(/\/+$/, "");
  }
  return LAN_UNOQ_URL;
}

function getClientDefaultUnoQUrl(): string {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_UNO_Q_URL) {
    return process.env.NEXT_PUBLIC_UNO_Q_URL.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    return PUBLIC_UNOQ_TUNNEL_URL;
  }
  return LAN_UNOQ_URL;
}

function stripUnoQQueryParam(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("unoq")) return;
    url.searchParams.delete("unoq");
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next);
  } catch {
    // ignore history errors in restricted frames
  }
}

export function saveUnoQUrl(url: string): string {
  const clean = url.trim().replace(/\/+$/, "") || getClientDefaultUnoQUrl();
  let prev: string | null = memorySavedUnoQUrl;
  if (typeof window !== "undefined") {
    try {
      prev = window.localStorage.getItem(UNOQ_STORAGE_KEY) ?? prev;
    } catch {
      // use memory fallback
    }
  }
  memorySavedUnoQUrl = clean;
  queryParamApplied = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(UNOQ_STORAGE_KEY, clean);
      // Record the built-in default separately so explicit user-entered tunnel URLs are never overwritten
      if (!window.localStorage.getItem(UNOQ_DEFAULT_TUNNEL_KEY) || clean === PUBLIC_UNOQ_TUNNEL_URL) {
        window.localStorage.setItem(UNOQ_DEFAULT_TUNNEL_KEY, PUBLIC_UNOQ_TUNNEL_URL);
      }
    } catch {
      // storage blocked/full: keep clean URL in memorySavedUnoQUrl
    }
    stripUnoQQueryParam();
    cachedSnapshot = null;
    cachedSnapshotAt = 0;
    cachedSnapshotUrl = "";
    if (prev !== clean) {
      inFlightSnapshot = null;
      lastDiscoveryAt = 0;
      window.dispatchEvent(new Event(UNOQ_URL_CHANGE_EVENT));
    }
  }
  return clean;
}

/**
 * Pure read for useSyncExternalStore — NEVER mutates localStorage or dispatches events.
 * Honors ?unoq=... only before initial boot sync / manual save; user edits always win thereafter.
 */
export function getSavedUnoQUrl(): string {
  if (typeof window === "undefined") return getDefaultUnoQUrl();
  const isHttpsPage = window.location.protocol === "https:";
  const sanitizeForPage = (candidate: string): string => {
    const clean = candidate.trim().replace(/\/+$/, "");
    if (LEGACY_BUILT_IN_TUNNELS.has(clean)) {
      return PUBLIC_UNOQ_TUNNEL_URL;
    }
    if (isHttpsPage && clean.startsWith("http://") && !clean.includes("127.0.0.1") && !clean.includes("localhost")) {
      return PUBLIC_UNOQ_TUNNEL_URL;
    }
    return clean;
  };
  try {
    if (!queryParamApplied && memorySavedUnoQUrl === null) {
      const params = new URLSearchParams(window.location.search);
      const qp = params.get("unoq");
      if (qp && qp.trim()) {
        return sanitizeForPage(qp);
      }
    }
    const saved = window.localStorage.getItem(UNOQ_STORAGE_KEY);
    if (saved && saved.trim()) {
      return sanitizeForPage(saved);
    }
  } catch {
    // ignore storage errors; fall through to in-memory fallback
  }
  if (memorySavedUnoQUrl) {
    return sanitizeForPage(memorySavedUnoQUrl);
  }
  return getClientDefaultUnoQUrl();
}

/**
 * Client-side one-time sync: persists explicit ?unoq=... query params once (and strips them from the URL),
 * and upgrades a previously auto-saved built-in tunnel URL if PUBLIC_UNOQ_TUNNEL_URL changed, while
 * preserving any explicit user URL.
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
    queryParamApplied = true;
    const saved = window.localStorage.getItem(UNOQ_STORAGE_KEY)?.trim().replace(/\/+$/, "") || "";
    const lastBuiltIn = window.localStorage.getItem(UNOQ_DEFAULT_TUNNEL_KEY)?.trim().replace(/\/+$/, "") || "";
    if (
      saved &&
      saved !== PUBLIC_UNOQ_TUNNEL_URL &&
      ((lastBuiltIn && lastBuiltIn !== PUBLIC_UNOQ_TUNNEL_URL && saved === lastBuiltIn) ||
        LEGACY_BUILT_IN_TUNNELS.has(saved))
    ) {
      window.localStorage.setItem(UNOQ_DEFAULT_TUNNEL_KEY, PUBLIC_UNOQ_TUNNEL_URL);
      saveUnoQUrl(PUBLIC_UNOQ_TUNNEL_URL);
      return;
    }
    if (!lastBuiltIn) {
      window.localStorage.setItem(UNOQ_DEFAULT_TUNNEL_KEY, PUBLIC_UNOQ_TUNNEL_URL);
    }
  } catch {
    queryParamApplied = true;
  }
}

export function isValidUnoQSnapshot(data: unknown): data is UnoQLiveSnapshot {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  const nav = d.navigation as Record<string, unknown> | null | undefined;
  const safety = d.safety as Record<string, unknown> | null | undefined;
  return Boolean(
    nav &&
      typeof nav === "object" &&
      typeof nav.action === "string" &&
      safety &&
      typeof safety === "object" &&
      typeof safety.manual_stop === "boolean",
  );
}

async function probeUnoQEndpoint(
  baseUrl: string,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<UnoQLiveSnapshot | null> {
  if (externalSignal?.aborted) return null;
  const ctrl = new AbortController();
  const onExternalAbort = () => ctrl.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  const tid = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/status`, { cache: "no-store", signal: ctrl.signal });
    if (!res.ok) return null;
    const data: unknown = await res.json().catch(() => null);
    return isValidUnoQSnapshot(data) ? data : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(tid);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

function isLocalCandidateUrl(url: string): boolean {
  if (url === PUBLIC_UNOQ_TUNNEL_URL || /\.trycloudflare\.com\b/i.test(url)) return false;
  return /^http:\/\/(127\.0\.0\.1|localhost|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|q\.local)/i.test(url);
}

/**
 * Fetches the latest live tunnel + LAN URL published automatically by the UNO Q's
 * systemd boot service (`pyrobot-tunnel.service`) so every board reboot reconnects automatically.
 */
async function fetchLiveBeaconCandidates(timeoutMs = 2500): Promise<string[]> {
  if (typeof window === "undefined") return [];
  const ctrl = new AbortController();
  const tid = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(UNOQ_LIVE_BEACON_URL, { cache: "no-store", signal: ctrl.signal });
    if (!res.ok) return [];
    const text = await res.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const out: string[] = [];
    // Walk newest -> oldest (check up to 4 most recent beacon entries)
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 4); i -= 1) {
      try {
        const parsed = JSON.parse(lines[i]) as { url?: unknown; lan_url?: unknown };
        if (typeof parsed.url === "string") {
          const u = parsed.url.trim().replace(/\/+$/, "");
          if (/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(u) && !out.includes(u)) {
            out.push(u);
          }
        }
        if (typeof parsed.lan_url === "string") {
          const lan = parsed.lan_url.trim().replace(/\/+$/, "");
          if (isLocalCandidateUrl(lan) && !out.includes(lan)) {
            out.push(lan);
          }
        }
      } catch {
        // ignore malformed beacon line
      }
    }
    return out;
  } catch {
    return [];
  } finally {
    window.clearTimeout(tid);
  }
}

async function discoverUnoQWithSnapshot(
  timeoutMs = 3500,
): Promise<{ url: string; snapshot: UnoQLiveSnapshot } | null> {
  if (typeof window === "undefined") return null;
  if (inFlightDiscovery) return inFlightDiscovery;
  const now = Date.now();
  if (lastDiscoveryAt > 0 && now - lastDiscoveryAt < DISCOVERY_COOLDOWN_MS) {
    return null;
  }
  lastDiscoveryAt = now;

  const run = (async (): Promise<{ url: string; snapshot: UnoQLiveSnapshot } | null> => {
    syncUnoQDefaultTunnelOnce();
    const isHttpsPage = window.location.protocol === "https:";
    const saved = getSavedUnoQUrl();
    const envUrl = DEFAULT_UNOQ_URL.replace(/\/+$/, "");
    const beaconUrls = await fetchLiveBeaconCandidates(Math.min(2500, timeoutMs));
    // HTTPS pages MUST use HTTPS tunnel (browsers block mixed-content http://LAN). HTTP pages race beacon + LAN + tunnel + USB.
    const rawList = isHttpsPage
      ? [...beaconUrls, saved, PUBLIC_UNOQ_TUNNEL_URL, envUrl, "http://127.0.0.1:7000"]
      : [...beaconUrls, saved, LAN_UNOQ_URL, "http://q.local:7000", "http://192.168.68.82:7000", PUBLIC_UNOQ_TUNNEL_URL, envUrl, "http://127.0.0.1:7000"];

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
    if (candidates.length === 0) return null;

    type ProbeResult = { index: number; url: string; snapshot: UnoQLiveSnapshot; local: boolean };
    const controllers = candidates.map(() => new AbortController());
    const settledFlags = candidates.map(() => false);

    const probes: Promise<ProbeResult>[] = candidates.map((url, index) => {
      const local = isLocalCandidateUrl(url);
      return probeUnoQEndpoint(url, timeoutMs, controllers[index].signal).then((snapshot) => {
        settledFlags[index] = true;
        if (!snapshot) throw new Error("unreachable");
        return { index, url, snapshot, local };
      });
    });

    try {
      let winner = await Promise.any(probes);

      // If a tunnel beat LAN/USB on an HTTP page while local probes are still in flight, give local probes 200ms to win
      if (!isHttpsPage && !winner.local) {
        const pendingLocal = probes.filter((_, i) => isLocalCandidateUrl(candidates[i]) && !settledFlags[i]);
        if (pendingLocal.length > 0) {
          let graceTimer = 0;
          const localWinner = await Promise.race<ProbeResult | null>([
            Promise.any(pendingLocal).catch(() => null),
            new Promise<null>((resolve) => {
              graceTimer = window.setTimeout(() => resolve(null), 200);
            }),
          ]);
          if (graceTimer) window.clearTimeout(graceTimer);
          if (localWinner) winner = localWinner;
        }
      }

      controllers.forEach((c, i) => {
        if (i !== winner.index) c.abort();
      });
      const savedUrl = saveUnoQUrl(winner.url);
      cachedSnapshot = winner.snapshot;
      cachedSnapshotAt = Date.now();
      cachedSnapshotUrl = savedUrl;
      return { url: savedUrl, snapshot: winner.snapshot };
    } catch {
      controllers.forEach((c) => c.abort());
      return null;
    }
  })();

  inFlightDiscovery = run;
  try {
    return await run;
  } finally {
    if (inFlightDiscovery === run) {
      inFlightDiscovery = null;
    }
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
  const currentUrl = getSavedUnoQUrl();
  const cacheTtl = cachedSnapshot !== null ? SNAPSHOT_TTL_MS : OFFLINE_SNAPSHOT_TTL_MS;
  if (cachedSnapshotUrl === currentUrl && Date.now() - cachedSnapshotAt < cacheTtl) {
    return cachedSnapshot;
  }
  if (inFlightSnapshot) {
    return inFlightSnapshot;
  }

  const run = (async (): Promise<UnoQLiveSnapshot | null> => {
    const primaryUrl = getSavedUnoQUrl();
    const primary = await probeUnoQEndpoint(primaryUrl, timeoutMs);
    if (primary) {
      if (getSavedUnoQUrl() === primaryUrl) {
        cachedSnapshot = primary;
        cachedSnapshotAt = Date.now();
        cachedSnapshotUrl = primaryUrl;
      }
      return primary;
    }
    const discovered = await discoverUnoQWithSnapshot(timeoutMs);
    if (discovered) {
      return discovered.snapshot;
    }
    if (getSavedUnoQUrl() === primaryUrl) {
      cachedSnapshot = null;
      cachedSnapshotAt = Date.now();
      cachedSnapshotUrl = primaryUrl;
    }
    return null;
  })();

  inFlightSnapshot = run;
  try {
    return await run;
  } finally {
    if (inFlightSnapshot === run) {
      inFlightSnapshot = null;
    }
  }
}

const INFORMATIONAL_QUESTION =
  /^\s*(how\s+(do|can|to|does|big|much)|what\s+(happens|is|are|board|sensors|powers|hackathon|kind)|why\s+(does|do|is)|who\s+(made|confirmed)|can\s+pyrobot\s+replace|does\s+pyro|c[oó]mo\s+(puedo|funciona|se)|qu[eé]\s+(pasa|hace)|qui[eé]n\s+hizo)\b/i;

const CMD_CLEAR_STOP =
  /\b(clear|reset|release|resume)\b.{0,18}\b(e-?stop|stop|pyro)\b|\b(start pyro|clear stop)\b|\b(quitar|desactivar)\b.{0,18}\b(paro|e-?stop)\b/i;
const CMD_ESTOP = /\b(e-?stop|emergency stop|stop pyro|halt pyro|stop the robot|freeze|paro de emergencia)\b|det[eé]n a pyro/i;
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

function formatMotorFeedback(data?: Record<string, unknown>, lang: "en" | "es" = "en"): string {
  const l = typeof data?.motor_left_pct === "number" ? data.motor_left_pct : null;
  const r = typeof data?.motor_right_pct === "number" ? data.motor_right_pct : null;
  const ms = typeof data?.duration_ms === "number" ? data.duration_ms : null;
  if (l === null || r === null) return "";
  const fmt = (v: number) => (v > 0 ? `+${v}%` : `${v}%`);
  const secs = ms && ms > 0 ? (ms / 1000).toFixed(2).replace(/0$/, "") : null;
  const dur = secs
    ? lang === "es"
      ? `, freno automático tras ${secs}s`
      : `, auto-brake after ${secs}s`
    : "";
  return lang === "es" ? ` (I ${fmt(l)} / D ${fmt(r)}${dur})` : ` (L ${fmt(l)} / R ${fmt(r)}${dur})`;
}

export async function executeUnoQChatCommand(
  text: string,
  lang: "en" | "es",
  isSupervisor: boolean,
  online = true,
  transport?: ChatCommandTransport,
): Promise<{ handled: boolean; ok: boolean; reply: string } | null> {
  const t = text.trim();
  if (!isUnoQChatCommand(t)) return null;
  const es = lang === "es";

  const doEstop = () => (transport ? transport.estop() : postUnoQCommand("/api/estop"));
  const doClearEstop = () => (transport ? transport.clearEstop() : postUnoQCommand("/api/clear_estop"));
  const doDrive = (throttle: number, steer: number, durationMs: number) =>
    transport
      ? transport.drive(throttle, steer, durationMs)
      : postUnoQCommand("/api/drive", { throttle, steer, duration_ms: durationMs });
  const doStop = () =>
    transport
      ? transport.stop()
      : postUnoQCommand("/api/drive", { throttle: 0.0, steer: 0.0, duration_ms: 0 });

  if (CMD_CLEAR_STOP.test(t)) {
    if (!isSupervisor) {
      return {
        handled: true,
        ok: false,
        reply: es ? "Solo un supervisor puede quitar el paro de emergencia." : "Only a supervisor can clear E-STOP.",
      };
    }
    if (!online) {
      return {
        handled: true,
        ok: false,
        reply: es
          ? "No se pudo quitar el paro de emergencia: el Arduino UNO Q está desconectado."
          : "Could not clear E-STOP — the Arduino UNO Q is offline. Check the connection in UNO Q AI Studio.",
      };
    }
    const res = await doClearEstop();
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? es
          ? "Paro de emergencia desactivado en el Arduino UNO Q. PyroBot está listo."
          : "E-STOP cleared on the Arduino UNO Q. PyroBot is ready."
        : es
          ? `No se pudo quitar el paro de emergencia${res.error ? ` (${res.error})` : ""} — verifica que el botón físico rojo de E-STOP en el robot esté liberado.`
          : `Could not clear E-STOP${res.error ? ` (${res.error})` : ""} — verify the physical red E-STOP button on the robot is released.`,
    };
  }

  if (CMD_ESTOP.test(t)) {
    const res = await doEstop();
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? es
          ? "Paro de emergencia activado en el Arduino UNO Q. Todos los motores 4WD están detenidos."
          : "Emergency stop latched on the Arduino UNO Q. All 4WD drive motors are halted immediately."
        : es
          ? `No se pudo comunicar el E-STOP al Arduino UNO Q${res.error ? ` (${res.error})` : ""} — presiona el botón físico rojo de E-STOP en el robot de inmediato.`
          : `Failed to reach Arduino UNO Q for E-STOP${res.error ? ` (${res.error})` : ""} — press the physical E-STOP switch on the robot immediately.`,
    };
  }

  if (!online) {
    return {
      handled: true,
      ok: false,
      reply: es
        ? "El Arduino UNO Q está desconectado. Conéctalo en UNO Q AI Studio antes de enviar comandos de movimiento."
        : "Arduino UNO Q is offline — command not sent. Connect the robot in UNO Q AI Studio first.",
    };
  }

  if (CMD_FORWARD.test(t)) {
    const res = await doDrive(0.48, 0.0, 900);
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? es
          ? `Moviendo a PyroBot hacia adelante en el Arduino UNO Q${formatMotorFeedback(res.data, "es") || " (freno automático tras 0.9s)"}.`
          : `Moving PyroBot forward on the Arduino UNO Q${formatMotorFeedback(res.data, "en") || " (auto-brake after 0.9s)"}.`
        : es
          ? `No se pudo avanzar — ${res.error || "verifica que el paro de emergencia esté desactivado"}.`
          : `Could not drive forward — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_REVERSE.test(t)) {
    const res = await doDrive(-0.38, 0.0, 850);
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? es
          ? `Retrocediendo a PyroBot en el Arduino UNO Q${formatMotorFeedback(res.data, "es") || " (freno automático tras 0.85s)"}.`
          : `Backing PyroBot up on the Arduino UNO Q${formatMotorFeedback(res.data, "en") || " (auto-brake after 0.85s)"}.`
        : es
          ? `No se pudo retroceder — ${res.error || "verifica que el paro de emergencia esté desactivado"}.`
          : `Could not back up — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_LEFT.test(t)) {
    const res = await doDrive(0.0, -0.58, 650);
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? es
          ? `Girando a PyroBot a la izquierda en el Arduino UNO Q${formatMotorFeedback(res.data, "es")}.`
          : `Turning PyroBot left on the Arduino UNO Q${formatMotorFeedback(res.data, "en")}.`
        : es
          ? `No se pudo girar a la izquierda — ${res.error || "verifica que el paro de emergencia esté desactivado"}.`
          : `Could not turn left — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_RIGHT.test(t)) {
    const res = await doDrive(0.0, 0.58, 650);
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? es
          ? `Girando a PyroBot a la derecha en el Arduino UNO Q${formatMotorFeedback(res.data, "es")}.`
          : `Turning PyroBot right on the Arduino UNO Q${formatMotorFeedback(res.data, "en")}.`
        : es
          ? `No se pudo girar a la derecha — ${res.error || "verifica que el paro de emergencia esté desactivado"}.`
          : `Could not turn right — ${res.error || "check that E-STOP is clear"}.`,
    };
  }

  if (CMD_PAUSE.test(t)) {
    const res = await doStop();
    return {
      handled: true,
      ok: res.ok,
      reply: res.ok
        ? es
          ? "Ruedas detenidas (I 0% / D 0%). PyroBot mantiene su posición."
          : "Wheels stopped (L 0% / R 0%). PyroBot is holding position."
        : es
          ? `No se pudieron detener las ruedas — ${res.error || "no se pudo conectar con el Arduino UNO Q"}.`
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
    cachedSnapshotAt = 0;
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
  if (snap.fire_model) parts.push(`Fire: ${snap.fire_model.name} (${snap.inference_ms?.fire ?? 0} ms)`);
  if (snap.obstacle_model) parts.push(`Obstacle: ${snap.obstacle_model.name} (${snap.inference_ms?.obstacle ?? 0} ms)`);
  const verifierName = snap.verifier_model?.name ?? snap.scene_verifier?.model ?? null;
  const verifierMs = snap.inference_ms?.verifier ?? snap.scene_verifier?.inference_ms;
  if (verifierName) parts.push(`v5 Verifier: ${verifierName}${verifierMs != null ? ` (${verifierMs} ms)` : ""}`);
  const primaryName = snap.fire_model?.name ?? verifierName ?? snap.obstacle_model?.name ?? null;
  return {
    primaryName,
    activeCount: parts.length,
    summaryLine: parts.length > 0 ? parts.join(" · ") : "No Atharv .onnx models loaded",
  };
}

export function extractUltrasonicCm(snap: UnoQLiveSnapshot | null | undefined): number | null {
  if (!snap?.navigation) return null;
  const direct = snap.navigation.ultrasonic_cm;
  if (typeof direct === "number" && Number.isFinite(direct)) return direct;
  const spatial = snap.navigation.spatial_3d?.ultrasonic_cm;
  if (typeof spatial === "number" && Number.isFinite(spatial)) return spatial;
  return null;
}

export function formatUnoQNavAction(
  action: string | null | undefined,
  targetStandoffCm: number = DEFAULT_TARGET_STANDOFF_CM,
): string {
  const stopFt = (
    (Number.isFinite(targetStandoffCm) && targetStandoffCm > 0 ? targetStandoffCm : DEFAULT_TARGET_STANDOFF_CM) / 30.48
  ).toFixed(2);
  const code = (action || "").trim().toUpperCase();
  switch (code) {
    case "TURN_LEFT":
      return "TURN LEFT";
    case "TURN_RIGHT":
      return "TURN RIGHT";
    case "MOVE_FORWARD":
      return "MOVE FORWARD";
    case "BACK_UP_SLIGHTLY":
      return `BACK UP TO ${stopFt} FT`;
    case "FIRE_STANDOFF_HOLD":
      return `STOPPED ${stopFt} FT`;
    case "DRAG_BLANKET_READY":
      return `STOPPED ${stopFt} FT · BLANKET READY`;
    case "CONFIRMING_FIRE":
      return `STOPPED ${stopFt} FT · CONFIRMING`;
    case "STOP_AND_DEPLOY_BLANKET":
      return `STOPPED ${stopFt} FT · DEPLOY READY`;
    case "ESTOP_HALT":
      return "E-STOP HALT";
    case "PATROL_CLEAR":
      return "PATROL CLEAR";
    case "IGNORE_SAFE_FLAME":
      return "SAFE FLAME IGNORED";
    case "":
      return "STANDBY";
    default:
      return code.replace(/_/g, " ");
  }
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
  const targetCm =
    typeof nav.target_standoff_cm === "number" && Number.isFinite(nav.target_standoff_cm)
      ? nav.target_standoff_cm
      : DEFAULT_TARGET_STANDOFF_CM;
  const targetFt = (targetCm / 30.48).toFixed(2);
  const confThresholdPct =
    typeof snap.config?.conf_threshold === "number" && Number.isFinite(snap.config.conf_threshold)
      ? Math.round(snap.config.conf_threshold * 100)
      : DEFAULT_FIRE_THRESHOLD_PCT;
  const ultrasonicCm = extractUltrasonicCm(snap);
  const actionLabel = formatUnoQNavAction(nav.action, targetCm);
  const fireSummary = formatDetections(snap.fire_detections, lang === "es" ? "ninguna" : "none");
  const obstacleSummary = formatDetections(snap.obstacle_detections, lang === "es" ? "despejado (sin personas ni obstáculos)" : "clear (no humans or obstacles)");
  const verifierText = ver
    ? `v5 Scene Verifier: ${ver.scene_class} · level ${ver.fire_level} · fire ${Math.round(ver.fire_present_prob * 100)}% · danger ${Math.round(ver.is_dangerous_prob * 100)}% (${ver.inference_ms} ms)`
    : null;
  const bearingLabel = `${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°`;
  const navBullet: { icon: "ok" | "warn"; text: string } = {
    icon: nav.is_dangerous_fire || safety.manual_stop ? "warn" : "ok",
    text: `Navigation: ${nav.arrow ? `${nav.arrow} ` : ""}${actionLabel} · Bearing ${bearingLabel} · Motors L ${nav.motor_left_pct}% · R ${nav.motor_right_pct}%${
      nav.standoff_cm != null
        ? ` · Fire ~${(nav.standoff_cm / 30.48).toFixed(2)} ft (${Math.round(nav.standoff_cm)} cm vs ${targetFt} ft / ${targetCm.toFixed(2)} cm stop)`
        : ` · Stop target ${targetFt} ft (${targetCm.toFixed(2)} cm)`
    }${ultrasonicCm != null ? ` · Ultrasonic ${Math.round(ultrasonicCm)} cm` : ""} · AI threshold ${confThresholdPct}%`,
  };
  const baseStatus: { icon: "ok" | "warn"; text: string }[] = [
    navBullet,
    ...(verifierText
      ? [{ icon: (ver && ver.is_dangerous_prob >= 0.2 ? "warn" : "ok") as "ok" | "warn", text: verifierText }]
      : []),
    {
      icon: snap.fire_detections.some((d) => d.label === "dangerous_fire" || d.label === "smoke") ? "warn" : "ok",
      text: `Fire detections (≥${confThresholdPct}%): ${fireSummary}`,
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
        ? `E-STOP ACTIVE — all 4WD motors locked · Camera ${(snap.fps ?? 0).toFixed(1)} FPS`
        : `Camera: ${snap.camera_source} (${(snap.fps ?? 0).toFixed(1)} FPS) · STM32 4WD ${safety.stm32_bridge_connected ? "connected" : "standby"} · Stop ${targetFt} ft (${targetCm.toFixed(2)} cm) · AEGIS-DRAG Passive Blanket (0 arm motors)`,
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
          ? `El paro de emergencia está activado en el Arduino UNO Q. Todos los motores 4WD están detenidos. Detecciones actuales — fuego: ${fireSummary}; personas/obstáculos: ${obstacleSummary}.`
          : `E-STOP is latched on the Arduino UNO Q, so all 4WD drive motors are locked out. Live detections — fire: ${fireSummary}; humans/obstacles: ${obstacleSummary}.`,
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
        ? `~${(nav.standoff_cm / 30.48).toFixed(2)} ft (${Math.round(nav.standoff_cm)} cm)`
        : "unknown distance";
    return {
      heading: lang === "es" ? "🔥 Fuego detectado en vivo (Arduino UNO Q)" : "🔥 Live Fire Detected (Arduino UNO Q)",
      paragraphs: [
        lang === "es"
          ? `Sí — el detector de fuego de Atharv en el Arduino UNO Q (${snap.fire_model?.name ?? "modelo local"}, umbral ${confThresholdPct}%) detectó un fuego peligroso con ${pct}% de confianza a ${dist} (${bearingLabel}, parada objetivo ${targetFt} ft / ${targetCm.toFixed(2)} cm).`
          : `Yes — Atharv's on-chip Fire Detector (${snap.fire_model?.name ?? "local model"}, ${confThresholdPct}% threshold) detects a dangerous fire at ${pct}% confidence, ${dist} away (${bearingLabel} bearing, ${targetFt} ft / ${targetCm.toFixed(2)} cm stop target).`,
        ...(ver
          ? [
              `Atharv v5 Scene Verifier confirms ${ver.scene_class} (fire level: ${ver.fire_level}, fire present ${Math.round(ver.fire_present_prob * 100)}%, danger ${Math.round(ver.is_dangerous_prob * 100)}%).`,
            ]
          : []),
        lang === "es"
          ? `Movimiento del robot (${actionLabel} · motores I ${nav.motor_left_pct}% / D ${nav.motor_right_pct}%): ${nav.direction_text}`
          : `Movement guidance (${actionLabel} · motors L ${nav.motor_left_pct}% / R ${nav.motor_right_pct}%): ${nav.direction_text}`,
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
          ? `Guía de movimiento actual (${actionLabel} · rumbo ${bearingLabel} · motores I ${nav.motor_left_pct}% / D ${nav.motor_right_pct}% · parada ${targetFt} ft / ${targetCm.toFixed(2)} cm): ${nav.direction_text}`
          : `Current movement guidance (${actionLabel} · bearing ${bearingLabel} · motors L ${nav.motor_left_pct}% / R ${nav.motor_right_pct}% · stop target ${targetFt} ft / ${targetCm.toFixed(2)} cm): ${nav.direction_text}`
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
    ? `${snap.fire_model.name} (${snap.fire_model.backend}, ${snap.fire_model.imgsz}px, ${snap.inference_ms?.fire ?? 0} ms)`
    : "not loaded";
  const obstacleModelLine = snap.obstacle_model
    ? `${snap.obstacle_model.name} (${snap.obstacle_model.backend}, ${snap.obstacle_model.imgsz}px, ${snap.inference_ms?.obstacle ?? 0} ms)`
    : "not loaded";
  const verifierModelLine = snap.verifier_model
    ? `${snap.verifier_model.name} (${snap.verifier_model.backend}, ${snap.verifier_model.imgsz}px, ${snap.inference_ms?.verifier ?? snap.scene_verifier?.inference_ms ?? 0} ms)`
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

  const targetCm =
    typeof nav.target_standoff_cm === "number" && Number.isFinite(nav.target_standoff_cm)
      ? nav.target_standoff_cm
      : DEFAULT_TARGET_STANDOFF_CM;
  const targetFt = (targetCm / 30.48).toFixed(2);
  const confThresholdPct =
    typeof snap.config?.conf_threshold === "number" && Number.isFinite(snap.config.conf_threshold)
      ? Math.round(snap.config.conf_threshold * 100)
      : DEFAULT_FIRE_THRESHOLD_PCT;
  const ultrasonicCm = extractUltrasonicCm(snap);
  const actionLabel = formatUnoQNavAction(nav.action, targetCm);

  return [
    "LIVE ARDUINO UNO Q HARDWARE TELEMETRY (authoritative real-time state from the robot right now — NEVER fabricate or cite simulated demo incidents or stations):",
    `- Board: ${snap.board} | STM32 4WD motor bridge: ${safety.stm32_bridge_connected ? "connected" : "standby"} | Motors armed: ${snap.config?.motors_armed ? "yes" : "no"}`,
    `- Battery/Power: ${batteryLine}`,
    `- Camera: ${snap.camera_source} (${(snap.fps ?? 0).toFixed(1)} FPS, ${snap.frame_count} frames)`,
    ...(triangulationLine ? [`- 3D Triangulation: ${triangulationLine}`] : []),
    `- Atharv Fire Detector model: ${fireModelLine} | Fire threshold: ${confThresholdPct}%`,
    `- Atharv Obstacle/Human Detector model: ${obstacleModelLine}`,
    `- Atharv v5 Scene Verifier model: ${verifierModelLine}`,
    `- Fire/smoke detections: ${fires}`,
    ...(snap.scene_verifier
      ? [
          `- Atharv v5 scene verifier output: class=${snap.scene_verifier.scene_class}, fire_level=${snap.scene_verifier.fire_level}, fire_present=${Math.round(snap.scene_verifier.fire_present_prob * 100)}%, danger=${Math.round(snap.scene_verifier.is_dangerous_prob * 100)}% (${snap.scene_verifier.inference_ms} ms)`,
        ]
      : []),
    `- Humans/obstacles detected: ${obstacles} (person nearby: ${nav.person_clear ? "no" : "yes — logged for awareness; PyroBot continues moving/pursuing fire without halting for people"}, obstacle blocking: ${nav.obstacle_blocking ? "yes" : "no"})`,
    `- Robot movement guidance: ${nav.action} (${actionLabel}) — ${nav.direction_text}`,
    `- Drive motors: left ${nav.motor_left_pct}%, right ${nav.motor_right_pct}% | bearing ${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg} deg | ultrasonic ${ultrasonicCm != null ? `${Math.round(ultrasonicCm)} cm` : "n/a"} | standoff ${nav.standoff_cm != null ? `~${(nav.standoff_cm / 30.48).toFixed(2)} ft (${Math.round(nav.standoff_cm)} cm)` : "n/a"} (target ${targetFt} ft / ${targetCm.toFixed(2)} cm)`,
    `- Safety: E-STOP ${safety.manual_stop ? "ACTIVE (4WD motors locked)" : "clear"} | Suppression: AEGIS-DRAG passive floor-dragging fire blanket (zero arm motors)`,
    "- Recent hardware events from Arduino UNO Q:",
    ...recentLogs,
  ].join("\n");
}
