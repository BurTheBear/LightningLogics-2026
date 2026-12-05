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
  DEFAULT_FIRE_THRESHOLD_PCT,
  DEFAULT_TARGET_STANDOFF_CM,
  extractUltrasonicCm,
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
  batteryPct: number | null;
  batteryVoltageV: number | null;
  ledBarOn: boolean | null;
  motorLeftPct: number | null;
  motorRightPct: number | null;
  navAction: string | null;
  directionText: string | null;
  bearingDeg: number | null;
  ultrasonicCm: number | null;
  targetStandoffCm: number | null;
  confThresholdPct: number | null;
  motorsArmed: boolean | null;
  fps: number | null;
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
  drive: (throttle: number, steer: number, speedLimit?: number, durationMs?: number) => Promise<Result>;
  stopMotors: () => Promise<Result>;
  setLedBar: (on: boolean) => Promise<Result>;
  startSimulator: () => Promise<Result>;
  discoverPairingCode: (serverUrl: string) => Promise<string | null>;
};

const STORAGE = "pyro.robot.link";
const DEFAULT_URL = "http://127.0.0.1:8787";

const offlineTelemetry: Telemetry = {
  status: "disconnected",
  fireActive: false,
  confidence: null,
  batteryPct: null,
  batteryVoltageV: null,
  ledBarOn: null,
  motorLeftPct: null,
  motorRightPct: null,
  navAction: null,
  directionText: null,
  bearingDeg: null,
  ultrasonicCm: null,
  targetStandoffCm: DEFAULT_TARGET_STANDOFF_CM,
  confThresholdPct: DEFAULT_FIRE_THRESHOLD_PCT,
  motorsArmed: null,
  fps: null,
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

type PendingEntry = {
  reqId: string;
  key: string;
  resolve: (r: Result & Record<string, unknown>) => void;
  cancel: () => void;
};

export function RobotProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<RobotState>(initial);
  const ws = useRef<WebSocket | null>(null);
  const unoqOnline = useRef(false);
  const reqSeq = useRef(0);
  const pending = useRef(new Map<string, PendingEntry>());

  const flushPending = useCallback((reason: string) => {
    const entries = new Set(pending.current.values());
    pending.current.clear();
    for (const entry of entries) {
      entry.cancel();
      entry.resolve({ ok: false, error: reason });
    }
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
  // Adaptive cadence: 250 ms when online (instant fire/person/obstacle boxes), 1500 ms when offline, paused when hidden.
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let timerId: number | null = null;

    const schedule = (delayMs: number) => {
      if (!active || (typeof document !== "undefined" && document.hidden)) return;
      if (timerId != null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        void pollUnoQ();
      }, delayMs);
    };

    const pollUnoQ = async () => {
      if (!active || inFlight || (typeof document !== "undefined" && document.hidden)) return;
      if (ws.current) {
        schedule(1500);
        return;
      }
      inFlight = true;
      let snap = null;
      try {
        snap = await fetchUnoQSnapshot(3200);
      } finally {
        inFlight = false;
      }
      if (!active) return;
      if (ws.current) {
        schedule(1500);
        return;
      }
      if (snap) {
        unoqOnline.current = true;
        const nav = snap.navigation;
        const safety = snap.safety;
        const base = getSavedUnoQUrl();
        const streamUrl = `${base}/api/stream.mjpg`;
        const statusText = safety.manual_stop
          ? "estop_latched"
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
            batteryPct: snap.battery?.measured && snap.battery.percent != null ? snap.battery.percent : null,
            batteryVoltageV:
              typeof snap.battery?.voltage_v === "number" && Number.isFinite(snap.battery.voltage_v)
                ? snap.battery.voltage_v
                : null,
            ledBarOn: typeof explicitLedBar === "boolean" ? explicitLedBar : null,
            motorLeftPct: typeof nav.motor_left_pct === "number" ? nav.motor_left_pct : null,
            motorRightPct: typeof nav.motor_right_pct === "number" ? nav.motor_right_pct : null,
            navAction: typeof nav.action === "string" && nav.action ? nav.action : null,
            directionText: typeof nav.direction_text === "string" && nav.direction_text ? nav.direction_text : null,
            bearingDeg:
              typeof nav.bearing_deg === "number" && Number.isFinite(nav.bearing_deg) ? nav.bearing_deg : null,
            ultrasonicCm: extractUltrasonicCm(snap),
            targetStandoffCm:
              typeof nav.target_standoff_cm === "number" && Number.isFinite(nav.target_standoff_cm)
                ? nav.target_standoff_cm
                : DEFAULT_TARGET_STANDOFF_CM,
            confThresholdPct:
              typeof snap.config?.conf_threshold === "number" && Number.isFinite(snap.config.conf_threshold)
                ? Math.round(snap.config.conf_threshold * 100)
                : DEFAULT_FIRE_THRESHOLD_PCT,
            motorsArmed: typeof snap.config?.motors_armed === "boolean" ? snap.config.motors_armed : null,
            fps: typeof snap.fps === "number" && Number.isFinite(snap.fps) ? snap.fps : null,
          },
          fireDetections: Array.isArray(snap.fire_detections) ? snap.fire_detections : [],
          obstacleDetections: Array.isArray(snap.obstacle_detections) ? snap.obstacle_detections : [],
          frameSize: snap.frame_size ?? null,
          standoffCm: nav.standoff_cm ?? null,
          alerts: mergeUnoQAlerts(s.alerts, unoqAlerts),
          camera:
            snap.frame_count > 0
              ? { src: s.camera.src === streamUrl ? s.camera.src : streamUrl, fps: snap.fps, at: Date.now() }
              : { src: null, fps: 0, at: null },
        }));
        schedule(250);
      } else {
        unoqOnline.current = false;
        setState((s) => {
          const nextLink: LinkState = s.link === "error" ? "error" : "idle";
          const nextError = s.link === "error" ? s.error : null;
          if (
            !s.roverConnected &&
            !s.relayConnected &&
            s.link === nextLink &&
            s.error === nextError &&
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
            link: nextLink,
            error: nextError,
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
        schedule(1500);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (timerId != null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
      } else {
        if (timerId != null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        void pollUnoQ();
      }
    };

    void pollUnoQ();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      if (timerId != null) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", onVisibility);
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
      unoqOnline.current = false;
      const prevSock = ws.current;
      ws.current = null;
      prevSock?.close();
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
            const reqId = typeof msg.reqId === "string" ? msg.reqId : null;
            const entry = reqId ? pending.current.get(reqId) : pending.current.get(key);
            if (entry) {
              if (pending.current.get(entry.reqId) === entry) pending.current.delete(entry.reqId);
              if (pending.current.get(entry.key) === entry) pending.current.delete(entry.key);
              entry.cancel();
              entry.resolve(msg as Result & Record<string, unknown>);
            }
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
      const sock = ws.current;
      ws.current = null;
      flushPending("Component unmounted.");
      sock?.close();
    },
    [flushPending],
  );

  /** Send over the socket and wait for the server's ack (or time out). */
  const sendLive = useCallback((payload: Record<string, unknown>, key: string): Promise<Result & Record<string, unknown>> => {
    return new Promise((resolve) => {
      const sock = ws.current;
      if (!sock || sock.readyState !== WebSocket.OPEN) return resolve({ ok: false, error: "Not connected to the robot." });
      const prev = pending.current.get(key);
      if (prev) {
        if (pending.current.get(prev.key) === prev) pending.current.delete(prev.key);
        if (pending.current.get(prev.reqId) === prev) pending.current.delete(prev.reqId);
        prev.cancel();
        prev.resolve({ ok: false, error: "Superseded by a newer command." });
      }
      const reqId = `${key}:${++reqSeq.current}`;
      let settled = false;
      const t = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        if (pending.current.get(reqId) === entry) pending.current.delete(reqId);
        if (pending.current.get(key) === entry) pending.current.delete(key);
        resolve({ ok: false, error: "The robot server didn't answer." });
      }, 5000);
      const entry: PendingEntry = {
        reqId,
        key,
        cancel: () => window.clearTimeout(t),
        resolve: (r) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(t);
          resolve(r);
        },
      };
      pending.current.set(reqId, entry);
      pending.current.set(key, entry);
      sock.send(JSON.stringify({ ...payload, reqId }));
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
      pushAlert(alert("estop", "E-STOP latched on Arduino UNO Q. All 4WD drive motors locked."));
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
        pushAlert(alert("clear", "E-STOP cleared on Arduino UNO Q."));
      }
      return res.ok ? { ok: true } : { ok: false, error: res.error || "Could not clear E-STOP on Arduino UNO Q." };
    }
    return { ok: false, error: "Arduino UNO Q is offline." };
  }, [command, patch, pushAlert]);

  const drive = useCallback(
    async (throttle: number, steer: number, speedLimit = 0.5, durationMs?: number): Promise<Result> => {
      const resolvedDurationMs = durationMs ?? 300;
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
            duration_ms: resolvedDurationMs,
          }),
        );
        return { ok: true };
      }
      if (unoqOnline.current) {
        const res = await postUnoQCommand("/api/drive", {
          throttle,
          steer,
          speed_limit: speedLimit,
          duration_ms: resolvedDurationMs,
        });
        return res.ok ? { ok: true } : { ok: false, error: res.error || "Could not send drive command to Arduino UNO Q." };
      }
      return { ok: false, error: "Arduino UNO Q is offline." };
    },
    [],
  );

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
    () => ({ ...state, connect, disconnect, estop, clearEstop, drive, stopMotors, setLedBar, startSimulator, discoverPairingCode }),
    [state, connect, disconnect, estop, clearEstop, drive, stopMotors, setLedBar, startSimulator, discoverPairingCode],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useRobot() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRobot must be used inside <RobotProvider>");
  return v;
}

function pick(
  t: Partial<Telemetry> & {
    motor_left_pct?: number | null;
    motor_right_pct?: number | null;
    nav_action?: string | null;
    direction_text?: string | null;
    bearing_deg?: number | null;
    ultrasonic_cm?: number | null;
    target_standoff_cm?: number | null;
    conf_threshold?: number | null;
    motors_armed?: boolean | null;
    battery_voltage_v?: number | null;
  },
): Partial<Telemetry> {
  const out: Partial<Telemetry> = {};
  for (const k of [
    "status",
    "fireActive",
    "confidence",
    "batteryPct",
    "batteryVoltageV",
    "ledBarOn",
    "motorLeftPct",
    "motorRightPct",
    "navAction",
    "directionText",
    "bearingDeg",
    "ultrasonicCm",
    "targetStandoffCm",
    "confThresholdPct",
    "motorsArmed",
    "fps",
  ] as const) {
    if (t[k] !== undefined) (out as Record<string, unknown>)[k] = t[k];
  }
  if (out.motorLeftPct === undefined && typeof t.motor_left_pct === "number") {
    out.motorLeftPct = t.motor_left_pct;
  }
  if (out.motorRightPct === undefined && typeof t.motor_right_pct === "number") {
    out.motorRightPct = t.motor_right_pct;
  }
  if (out.navAction === undefined && typeof t.nav_action === "string") {
    out.navAction = t.nav_action;
  }
  if (out.directionText === undefined && typeof t.direction_text === "string") {
    out.directionText = t.direction_text;
  }
  if (out.bearingDeg === undefined && typeof t.bearing_deg === "number") {
    out.bearingDeg = t.bearing_deg;
  }
  if (out.ultrasonicCm === undefined && typeof t.ultrasonic_cm === "number") {
    out.ultrasonicCm = t.ultrasonic_cm;
  }
  if (out.targetStandoffCm === undefined && typeof t.target_standoff_cm === "number") {
    out.targetStandoffCm = t.target_standoff_cm;
  }
  if (out.confThresholdPct === undefined && typeof t.conf_threshold === "number") {
    out.confThresholdPct = Math.round(t.conf_threshold * 100);
  }
  if (out.motorsArmed === undefined && typeof t.motors_armed === "boolean") {
    out.motorsArmed = t.motors_armed;
  }
  if (out.batteryVoltageV === undefined && typeof t.battery_voltage_v === "number") {
    out.batteryVoltageV = t.battery_voltage_v;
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
      const level: RobotAlert["level"] =
        lvl === "ok" || lvl === "clear" || lvl === "resolved" || /\bcleared?\b/i.test(msg)
          ? "clear"
          : /e-?stop|manual stop/i.test(msg)
            ? "estop"
            : /blanket|aegis-drag|drag/i.test(msg)
              ? "deploy"
              : /fire/i.test(msg) || lvl === "error" || lvl === "alert" || lvl === "critical" || lvl === "danger"
                ? "fire"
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
    patrol_clear: "Patrol clear",
    idle: "Holding still",
    all_clear: "All clear",
    fire_detected: "Fire detected",
    turn_left: "Turn left",
    turn_right: "Turn right",
    move_forward: "Move forward",
    back_up_slightly: "Back up to 0.25 ft",
    fire_standoff_hold: "Stopped 0.25 ft",
    confirming_fire: "Confirming fire · 0.25 ft",
    drag_blanket_ready: "Stopped 0.25 ft · Blanket ready",
    ignore_safe_flame: "Safe flame ignored",
    deploying: "Positioning blanket",
    deployed: "Blanket positioned",
    smothered: "Fire out",
    extinguished: "Fire out",
    returning: "Heading back",
    deployed_awaiting_confirm: "Blanket positioned · check it's out",
    estop_latched: "E-stop on",
    disconnected: "Rover offline",
  };
  return map[s] ?? s.replace(/_/g, " ");
}
