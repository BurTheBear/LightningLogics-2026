"use client";

/**
 * Robot connection for the dashboard.
 *
 * LIVE: talks to Shreyansh's Pyro Connect server (hero-site/server/index.mjs) as an
 * operator over WebSocket (`/ws?role=operator&code=PAIRING_CODE`). That server relays to
 * the real Arduino UNO Q rover (server/uno_q_client.py) or its built-in simulator.
 * DEMO: when no server is connected, a small in-browser robot answers the same buttons,
 * so the dashboard always works. The UI always says which one you're controlling.
 *
 * Message shapes follow server/index.mjs: status / telemetry / alert / camera_frame /
 * estop / command_ack / confirm_token.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchUnoQSnapshot,
  getSavedUnoQUrl,
  postUnoQCommand,
  type UnoQLiveDetection,
  type UnoQLiveSnapshot,
} from "@/lib/uno-q-live";

export type RobotMode = "demo" | "live";
export type LinkState = "idle" | "connecting" | "connected" | "error";

export type Telemetry = {
  status: string;
  fireActive: boolean;
  confidence: number | null;
  blanketLoaded: boolean | null;
  deploying: boolean;
  deployProgress: number | null;
  batteryPct: number | null;
  ledBarOn: boolean | null;
  armAngleDeg: number | null;
};

export type RobotAlert = { id: string; level: "fire" | "deploy" | "clear" | "estop" | "info"; message: string; timestamp: string };

export type RobotState = {
  mode: RobotMode;
  link: LinkState;
  error: string | null;
  roverConnected: boolean;
  relayConnected: boolean;
  simulationRunning: boolean;
  manualStop: boolean;
  manualStopReason: string | null;
  telemetry: Telemetry;
  camera: { src: string | null; fps: number | null; at: number | null };
  fireDetections: UnoQLiveDetection[];
  obstacleDetections: UnoQLiveDetection[];
  frameSize: [number, number] | null;
  standoffCm: number | null;
  alerts: RobotAlert[];
  serverUrl: string;
  pairingCode: string;
};

type Result = { ok: boolean; error?: string };

type RobotApi = RobotState & {
  connect: (serverUrl: string, pairingCode: string) => void;
  disconnect: () => void;
  estop: () => Promise<Result>;
  clearEstop: () => Promise<Result>;
  drive: (throttle: number, steer: number, speedLimit?: number) => Promise<Result>;
  stopMotors: () => Promise<Result>;
  setLedBar: (on: boolean) => Promise<Result>;
  deployBlanket: () => Promise<Result>;
  reloadBlanket: () => Promise<Result>;
  startSimulator: () => Promise<Result>;
  discoverPairingCode: (serverUrl: string) => Promise<string | null>;
};

const STORAGE = "pyro.robot.link";
const DEFAULT_URL = "http://127.0.0.1:8787";

const offlineTelemetry: Telemetry = {
  status: "disconnected",
  fireActive: false,
  confidence: null,
  blanketLoaded: null,
  deploying: false,
  deployProgress: null,
  batteryPct: null,
  ledBarOn: null,
  armAngleDeg: null,
};

const initial: RobotState = {
  mode: "live",
  link: "connecting",
  error: null,
  roverConnected: false,
  relayConnected: false,
  simulationRunning: false,
  manualStop: false,
  manualStopReason: null,
  telemetry: offlineTelemetry,
  camera: { src: null, fps: null, at: null },
  fireDetections: [],
  obstacleDetections: [],
  frameSize: null,
  standoffCm: null,
  alerts: [],
  serverUrl: DEFAULT_URL,
  pairingCode: "",
};

const Ctx = createContext<RobotApi | null>(null);

let n = 0;
const alert = (level: RobotAlert["level"], message: string): RobotAlert => ({
  id: `a${Date.now()}-${n++}`,
  level,
  message,
  timestamp: new Date().toISOString(),
});

const wsUrlFor = (serverUrl: string, code: string) => {
  const u = new URL(serverUrl);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  u.pathname = "/ws";
  u.search = `?role=operator&code=${encodeURIComponent(code)}`;
  return u.toString();
};

export function RobotProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<RobotState>(initial);
  const ws = useRef<WebSocket | null>(null);
  const unoqOnline = useRef(false);
  const pending = useRef(new Map<string, (r: Result & Record<string, unknown>) => void>());

  const flushPending = useCallback((reason: string) => {
    for (const resolve of pending.current.values()) {
      resolve({ ok: false, error: reason });
    }
    pending.current.clear();
  }, []);

  const patch = useCallback((p: Partial<RobotState> | ((s: RobotState) => Partial<RobotState>)) => {
    setState((s) => ({ ...s, ...(typeof p === "function" ? p(s) : p) }));
  }, []);
  const pushAlert = useCallback((a: RobotAlert) => patch((s) => ({ alerts: [a, ...s.alerts].slice(0, 40) })), [patch]);

  // Remember the last server + code so a refresh reconnects
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE) || "null") as { serverUrl?: string; pairingCode?: string } | null;
      if (saved?.serverUrl) queueMicrotask(() => patch({ serverUrl: saved.serverUrl!, pairingCode: saved.pairingCode ?? "" }));
    } catch {}
  }, [patch]);

  // Direct real-time Arduino UNO Q polling whenever no Pyro Connect WebSocket is open (ZERO simulated data)
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const pollUnoQ = async () => {
      if (!active || inFlight || ws.current) return;
      inFlight = true;
      let snap = null;
      try {
        snap = await fetchUnoQSnapshot(3200);
      } finally {
        inFlight = false;
      }
      if (!active || ws.current) return;
      if (snap) {
        unoqOnline.current = true;
        const nav = snap.navigation;
        const safety = snap.safety;
        const base = getSavedUnoQUrl();
        const streamUrl = `${base}/api/stream.mjpg`;
        const statusText = safety.manual_stop
          ? "estop_latched"
          : safety.deploying
            ? "deploying"
            : nav.is_dangerous_fire
              ? "fire_detected"
              : nav.action.toLowerCase();
        const explicitLedBar = (safety as { led_bar_on?: unknown }).led_bar_on;
        const unoqAlerts = mapUnoQEventLog(snap.event_log);
        patch((s) => ({
          mode: "live",
          link: "connected",
          error: null,
          roverConnected: true,
          relayConnected: false,
          simulationRunning: false,
          manualStop: safety.manual_stop,
          manualStopReason: safety.manual_stop ? "Arduino UNO Q E-STOP latched" : null,
          telemetry: {
            status: statusText,
            fireActive: nav.is_dangerous_fire,
            confidence: Math.round((nav.confidence || 0) * 100),
            blanketLoaded: safety.blanket_loaded,
            deploying: safety.deploying,
            deployProgress: safety.deploying ? Math.round((safety.arm_angle_deg / 180) * 100) : safety.blanket_loaded ? 0 : 100,
            batteryPct: snap.battery?.measured && snap.battery.percent != null ? snap.battery.percent : null,
            ledBarOn: typeof explicitLedBar === "boolean" ? explicitLedBar : null,
            armAngleDeg: safety.arm_angle_deg,
          },
          fireDetections: snap.fire_detections ?? [],
          obstacleDetections: snap.obstacle_detections ?? [],
          frameSize: snap.frame_size ?? null,
          standoffCm: nav.standoff_cm ?? null,
          alerts: mergeUnoQAlerts(s.alerts, unoqAlerts),
          camera:
            snap.frame_count > 0
              ? { src: s.camera.src === streamUrl ? s.camera.src : streamUrl, fps: snap.fps, at: Date.now() }
              : { src: null, fps: 0, at: null },
        }));
      } else {
        unoqOnline.current = false;
        setState((s) => {
          if (
            !s.roverConnected &&
            !s.relayConnected &&
            s.link === "idle" &&
            s.telemetry.status === "disconnected" &&
            !s.manualStop &&
            s.fireDetections.length === 0 &&
            s.obstacleDetections.length === 0 &&
            s.standoffCm === null
          ) {
            return s;
          }
          return {
            ...s,
            mode: "live",
            link: "idle",
            error: null,
            roverConnected: false,
            relayConnected: false,
            simulationRunning: false,
            manualStop: false,
            manualStopReason: null,
            telemetry: offlineTelemetry,
            fireDetections: [],
            obstacleDetections: [],
            frameSize: null,
            standoffCm: null,
            camera: { src: null, fps: null, at: null },
          };
        });
      }
    };
    void pollUnoQ();
    const id = window.setInterval(() => void pollUnoQ(), 1200);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [patch]);

  /* ---------------- LIVE ---------------- */

  const applyStatus = useCallback(
    (st: Record<string, unknown>) => {
      const t = (st.telemetry ?? {}) as Partial<Telemetry>;
      patch((s) => ({
        roverConnected: Boolean(st.roverConnected),
        simulationRunning: Boolean(st.simulationRunning),
        manualStop: Boolean(st.manualStop),
        manualStopReason: (st.manualStopReason as string) ?? null,
        telemetry: { ...s.telemetry, ...pick(t) },
        alerts: Array.isArray(st.alerts) ? (st.alerts as RobotAlert[]).slice().reverse().map(normAlert) : s.alerts,
      }));
    },
    [patch],
  );

  const connect = useCallback(
    (serverUrl: string, pairingCode: string) => {
      flushPending("Reconnecting to the robot server.");
      ws.current?.close();
      let url: string;
      try {
        url = wsUrlFor(serverUrl, pairingCode);
      } catch {
        patch({ link: "error", relayConnected: false, error: "That server address doesn't look right." });
        return;
      }
      try {
        localStorage.setItem(STORAGE, JSON.stringify({ serverUrl, pairingCode }));
      } catch {}
      patch({ link: "connecting", relayConnected: false, error: null, serverUrl, pairingCode });
      const sock = new WebSocket(url);
      let opened = false;
      ws.current = sock;
      sock.onopen = () => {
        if (ws.current !== sock) return;
        opened = true;
        patch({ mode: "live", link: "connected", relayConnected: true, error: null, camera: { src: null, fps: null, at: null } });
      };
      sock.onclose = (e) => {
        if (ws.current !== sock) return;
        ws.current = null;
        flushPending("Connection to the robot server closed.");
        const failedToOpen = !opened && e.code !== 4401 && !e.wasClean;
        patch({
          mode: "live",
          link: e.code === 4401 || failedToOpen ? "error" : "idle",
          relayConnected: false,
          error:
            e.code === 4401
              ? "Wrong pairing code."
              : failedToOpen
                ? "Couldn't reach the robot server. Is it running, and does it allow this site? (see Connect help)"
                : e.wasClean
                  ? null
                  : "Lost the connection to the robot server.",
          telemetry: offlineTelemetry,
          fireDetections: [],
          obstacleDetections: [],
          frameSize: null,
          standoffCm: null,
          manualStop: false,
          roverConnected: false,
          camera: { src: null, fps: null, at: null },
        });
      };
      sock.onerror = () => {
        if (ws.current !== sock) return;
        patch({
          link: "error",
          relayConnected: false,
          error: "Couldn't reach the robot server. Is it running, and does it allow this site? (see Connect help)",
        });
      };
      sock.onmessage = (ev) => {
        if (ws.current !== sock) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        switch (msg.type) {
          case "hello":
          case "status":
            if (msg.status) applyStatus(msg.status as Record<string, unknown>);
            break;
          case "telemetry":
            patch((s) => ({
              telemetry: { ...s.telemetry, ...pick((msg.telemetry ?? {}) as Partial<Telemetry>) },
              manualStop: typeof msg.manualStop === "boolean" ? msg.manualStop : s.manualStop,
            }));
            break;
          case "alert":
            if (msg.alert) pushAlert(normAlert(msg.alert as RobotAlert));
            break;
          case "estop":
            patch({ manualStop: Boolean((msg.estopAck as { engaged?: boolean } | undefined)?.engaged ?? msg.engaged ?? true) });
            break;
          case "camera_frame":
            if (typeof msg.data === "string")
              patch({ camera: { src: `data:${msg.mime || "image/jpeg"};base64,${msg.data}`, fps: (msg.fps as number) ?? null, at: Date.now() } });
            break;
          case "command_ack":
          case "confirm_token": {
            const key = msg.type === "confirm_token" ? "confirm_token" : `cmd:${msg.cmd}`;
            pending.current.get(key)?.(msg as Result & Record<string, unknown>);
            pending.current.delete(key);
            break;
          }
        }
      };
    },
    [applyStatus, flushPending, patch, pushAlert],
  );

  const disconnect = useCallback(() => {
    const s = ws.current;
    ws.current = null;
    flushPending("Disconnected from the robot server.");
    s?.close(1000);
    patch({
      mode: "live",
      link: "idle",
      relayConnected: false,
      error: null,
      roverConnected: false,
      telemetry: offlineTelemetry,
      fireDetections: [],
      obstacleDetections: [],
      frameSize: null,
      standoffCm: null,
      manualStop: false,
      camera: { src: null, fps: null, at: null },
    });
  }, [flushPending, patch]);

  useEffect(
    () => () => {
      flushPending("Component unmounted.");
      ws.current?.close();
    },
    [flushPending],
  );

  /** Send over the socket and wait for the server's ack (or time out). */
  const sendLive = useCallback((payload: Record<string, unknown>, key: string): Promise<Result & Record<string, unknown>> => {
    return new Promise((resolve) => {
      const sock = ws.current;
      if (!sock || sock.readyState !== WebSocket.OPEN) return resolve({ ok: false, error: "Not connected to the robot." });
      let settled = false;
      const t = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        pending.current.delete(key);
        resolve({ ok: false, error: "The robot server didn't answer." });
      }, 5000);
      pending.current.set(key, (r) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(t);
        resolve(r);
      });
      sock.send(JSON.stringify(payload));
    });
  }, []);
  const command = useCallback((cmd: string, extra: Record<string, unknown> = {}) => sendLive({ type: "command", cmd, ...extra }, `cmd:${cmd}`), [sendLive]);

  /* ---------------- Real hardware actions (Pyro Connect WS or direct Arduino UNO Q) ---------------- */

  const estop = useCallback(async (): Promise<Result> => {
    if (ws.current?.readyState === WebSocket.OPEN) return command("estop", { reason: "Dashboard E-stop" });
    // Always attempt direct UNO Q E-STOP even if the last poll briefly blipped
    const res = await postUnoQCommand("/api/estop");
    if (res.ok) {
      unoqOnline.current = true;
      patch({ manualStop: true, manualStopReason: "Dashboard E-stop" });
      pushAlert(alert("estop", "E-STOP latched on Arduino UNO Q. Motors & arm locked."));
      return { ok: true };
    }
    return {
      ok: false,
      error: unoqOnline.current
        ? res.error || "Could not reach Arduino UNO Q for E-STOP."
        : "Arduino UNO Q is offline. Use the physical red E-STOP switch on the robot.",
    };
  }, [command, patch, pushAlert]);

  const clearEstop = useCallback(async (): Promise<Result> => {
    if (ws.current?.readyState === WebSocket.OPEN) return command("clear_estop");
    if (unoqOnline.current) {
      const res = await postUnoQCommand("/api/clear_estop");
      if (res.ok) {
        patch({ manualStop: false, manualStopReason: null });
        pushAlert(alert("info", "E-STOP cleared on Arduino UNO Q."));
      }
      return res.ok ? { ok: true } : { ok: false, error: res.error || "Could not clear E-STOP on Arduino UNO Q." };
    }
    return { ok: false, error: "Arduino UNO Q is offline." };
  }, [command, patch, pushAlert]);

  const drive = useCallback(async (throttle: number, steer: number, speedLimit = 0.5): Promise<Result> => {
    const sock = ws.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(
        JSON.stringify({
          type: "command",
          cmd: "drive",
          throttle,
          steer,
          speedLimit,
          speed_limit: speedLimit,
          duration_ms: 300,
        }),
      );
      return { ok: true };
    }
    if (unoqOnline.current) {
      const res = await postUnoQCommand("/api/drive", {
        throttle,
        steer,
        speed_limit: speedLimit,
        duration_ms: 300,
      });
      return res.ok ? { ok: true } : { ok: false, error: res.error || "Could not send drive command to Arduino UNO Q." };
    }
    return { ok: false, error: "Arduino UNO Q is offline." };
  }, []);

  const stopMotors = useCallback(async (): Promise<Result> => {
    if (ws.current?.readyState === WebSocket.OPEN) return command("stop");
    if (unoqOnline.current) {
      const res = await postUnoQCommand("/api/drive", { throttle: 0, steer: 0, duration_ms: 0 });
      if (res.ok) pushAlert(alert("info", "Drive motors stopped on Arduino UNO Q."));
      return res.ok ? { ok: true } : { ok: false, error: res.error || "Could not stop motors on Arduino UNO Q." };
    }
    return { ok: false, error: "Arduino UNO Q is offline." };
  }, [command, pushAlert]);

  const setLedBar = useCallback(
    async (on: boolean): Promise<Result> => {
      if (ws.current?.readyState === WebSocket.OPEN) return command("led_bar", { enabled: on });
      return { ok: false, error: "LED bar toggle is managed automatically by the Arduino UNO Q." };
    },
    [command],
  );

  const deployBlanket = useCallback(async (): Promise<Result> => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      const tok = await sendLive({ type: "request_confirm_token", action: "deploy_blanket" }, "confirm_token");
      if (!tok.ok || typeof tok.token !== "string") return { ok: false, error: tok.error || "Couldn't get a confirmation token." };
      return command("deploy_blanket", { confirmationToken: tok.token });
    }
    if (unoqOnline.current) {
      const res = await postUnoQCommand("/api/deploy_blanket");
      if (res.ok) pushAlert(alert("deploy", "Deploying 180° fire blanket on Arduino UNO Q."));
      return res.ok
        ? { ok: true }
        : { ok: false, error: res.error || "Could not deploy blanket — verify E-STOP is clear and blanket is loaded." };
    }
    return { ok: false, error: "Arduino UNO Q is offline." };
  }, [sendLive, command, pushAlert]);

  const reloadBlanket = useCallback(async (): Promise<Result> => {
    if (ws.current?.readyState === WebSocket.OPEN) return command("reload_blanket");
    if (unoqOnline.current) {
      const res = await postUnoQCommand("/api/reload_blanket");
      if (res.ok) pushAlert(alert("info", "Fire blanket reloaded (arm stowed at 0°) on Arduino UNO Q."));
      return res.ok ? { ok: true } : { ok: false, error: res.error || "Could not reload blanket on Arduino UNO Q." };
    }
    return { ok: false, error: "Arduino UNO Q is offline." };
  }, [command, pushAlert]);

  const startSimulator = useCallback(async (): Promise<Result> => {
    return { ok: false, error: "Simulator is disabled — PyroBot uses live Arduino UNO Q hardware data only." };
  }, []);

  const discoverPairingCode = useCallback(async (serverUrl: string) => {
    try {
      const r = await fetch(new URL("/api/pairing", serverUrl));
      const j = (await r.json()) as { ok?: boolean; pairingCode?: string };
      return j.ok && j.pairingCode ? j.pairingCode : null;
    } catch {
      return null;
    }
  }, []);

  const api = useMemo<RobotApi>(
    () => ({ ...state, connect, disconnect, estop, clearEstop, drive, stopMotors, setLedBar, deployBlanket, reloadBlanket, startSimulator, discoverPairingCode }),
    [state, connect, disconnect, estop, clearEstop, drive, stopMotors, setLedBar, deployBlanket, reloadBlanket, startSimulator, discoverPairingCode],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useRobot() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRobot must be used inside <RobotProvider>");
  return v;
}

function pick(t: Partial<Telemetry>): Partial<Telemetry> {
  const out: Partial<Telemetry> = {};
  for (const k of ["status", "fireActive", "confidence", "blanketLoaded", "deploying", "deployProgress", "batteryPct", "ledBarOn", "armAngleDeg"] as const) {
    if (t[k] !== undefined) (out as Record<string, unknown>)[k] = t[k];
  }
  // Normalize deployProgress from either 0..1 fraction or 0..100 percentage
  if (typeof out.deployProgress === "number" && Number.isFinite(out.deployProgress)) {
    const v = out.deployProgress;
    out.deployProgress = v <= 1 && v > 0 ? Math.round(v * 100) : Math.round(v);
  }
  return out;
}

function mapUnoQEventLog(log: UnoQLiveSnapshot["event_log"]): RobotAlert[] {
  if (!Array.isArray(log) || log.length === 0) return [];
  const seen = new Map<string, number>();
  return log
    .map((ev) => {
      const lvl = (ev.level || "").toLowerCase();
      const msg = ev.message || "UNO Q event";
      const ts = ev.timestamp || new Date().toISOString();
      const level: RobotAlert["level"] = /e-?stop|manual stop/i.test(msg)
        ? "estop"
        : /blanket|deploy/i.test(msg)
          ? "deploy"
          : /fire/i.test(msg) || lvl === "error" || lvl === "alert" || lvl === "critical" || lvl === "danger"
            ? "fire"
            : lvl === "ok" || lvl === "clear" || lvl === "resolved" || /clear/i.test(msg)
              ? "clear"
              : "info";
      const baseId = `unoq-${ts}-${msg.slice(0, 24)}`;
      const dup = seen.get(baseId) ?? 0;
      seen.set(baseId, dup + 1);
      return {
        id: dup === 0 ? baseId : `${baseId}-${dup}`,
        level,
        message: msg,
        timestamp: ts,
      };
    })
    .sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
}

function mergeUnoQAlerts(existing: RobotAlert[], fromUnoQ: RobotAlert[]): RobotAlert[] {
  if (fromUnoQ.length === 0) return existing;
  const localOnly = existing.filter((a) => !a.id.startsWith("unoq-"));
  const merged = [...localOnly, ...fromUnoQ];
  merged.sort((a, b) => (Date.parse(b.timestamp) || 0) - (Date.parse(a.timestamp) || 0));
  const out: RobotAlert[] = [];
  const ids = new Set<string>();
  for (const a of merged) {
    if (ids.has(a.id)) continue;
    ids.add(a.id);
    out.push(a);
    if (out.length >= 40) break;
  }
  return out;
}

function normAlert(a: Partial<RobotAlert> & { message?: string; text?: string; title?: string; detail?: string }): RobotAlert {
  return {
    id: a.id ?? `s${a.timestamp ?? Date.now()}-${n++}`,
    level: (a.level as RobotAlert["level"]) ?? "info",
    message: a.message ?? a.text ?? ([a.title, a.detail].filter(Boolean).join(". ") || "Pyro alert"),
    timestamp: a.timestamp ?? new Date().toISOString(),
  };
}

/** Plain-language label for the server's status codes. */
export function statusLabel(s: string, manualStop: boolean) {
  if (manualStop) return "E-stop on";
  const map: Record<string, string> = {
    patrolling: "Patrolling",
    idle: "Holding still",
    all_clear: "All clear",
    fire_detected: "Fire detected",
    deploying: "Laying blanket",
    deployed: "Blanket laid",
    smothered: "Fire out",
    extinguished: "Fire out",
    returning: "Heading back",
    deployed_awaiting_confirm: "Blanket laid · check it's out",
    estop_latched: "E-stop on",
    disconnected: "Rover offline",
  };
  return map[s] ?? s.replace(/_/g, " ");
}
