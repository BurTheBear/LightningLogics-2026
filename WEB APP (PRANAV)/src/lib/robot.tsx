"use client";

/**
 * Robot connection for the dashboard.
 *
 * LIVE: talks to Shreyansh's Pyro Connect server (TempShreyansh/server/index.mjs) as an
 * operator over WebSocket (`/ws?role=operator&code=PAIRING_CODE`). That server relays to
 * the real Arduino UNO Q rover (server/uno_q_client.py) or its built-in simulator.
 * DEMO: when no server is connected, a small in-browser robot answers the same buttons,
 * so the dashboard always works. The UI always says which one you're controlling.
 *
 * Message shapes follow server/index.mjs: status / telemetry / alert / camera_frame /
 * estop / command_ack / confirm_token.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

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
  simulationRunning: boolean;
  manualStop: boolean;
  manualStopReason: string | null;
  telemetry: Telemetry;
  camera: { src: string | null; fps: number | null; at: number | null };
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
  stopMotors: () => Promise<Result>;
  setLedBar: (on: boolean) => Promise<Result>;
  deployBlanket: () => Promise<Result>;
  reloadBlanket: () => Promise<Result>;
  startSimulator: () => Promise<Result>;
  discoverPairingCode: (serverUrl: string) => Promise<string | null>;
};

const STORAGE = "pyro.robot.link";
const DEFAULT_URL = "http://127.0.0.1:8787";

const demoTelemetry: Telemetry = {
  status: "patrolling",
  fireActive: false,
  confidence: null,
  blanketLoaded: true,
  deploying: false,
  deployProgress: 0,
  batteryPct: 82,
  ledBarOn: true,
  armAngleDeg: 0,
};

const initial: RobotState = {
  mode: "demo",
  link: "idle",
  error: null,
  roverConnected: true,
  simulationRunning: false,
  manualStop: false,
  manualStopReason: null,
  telemetry: demoTelemetry,
  camera: { src: null, fps: null, at: null },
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
  const pending = useRef(new Map<string, (r: Result & Record<string, unknown>) => void>());
  const demoTimer = useRef<number | undefined>(undefined);

  const patch = useCallback((p: Partial<RobotState> | ((s: RobotState) => Partial<RobotState>)) => {
    setState((s) => ({ ...s, ...(typeof p === "function" ? p(s) : p) }));
  }, []);
  const pushAlert = useCallback((a: RobotAlert) => patch((s) => ({ alerts: [a, ...s.alerts].slice(0, 40) })), [patch]);

  // Remember the last server + code so a refresh reconnects
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE) || "null") as { serverUrl?: string; pairingCode?: string } | null;
      // Applied after mount (localStorage only exists in the browser)
      if (saved?.serverUrl) queueMicrotask(() => patch({ serverUrl: saved.serverUrl!, pairingCode: saved.pairingCode ?? "" }));
    } catch {}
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
      ws.current?.close();
      let url: string;
      try {
        url = wsUrlFor(serverUrl, pairingCode);
      } catch {
        patch({ link: "error", error: "That server address doesn't look right." });
        return;
      }
      try {
        localStorage.setItem(STORAGE, JSON.stringify({ serverUrl, pairingCode }));
      } catch {}
      patch({ link: "connecting", error: null, serverUrl, pairingCode });
      const sock = new WebSocket(url);
      ws.current = sock;
      sock.onopen = () => patch({ mode: "live", link: "connected", error: null, camera: { src: null, fps: null, at: null } });
      sock.onclose = (e) => {
        if (ws.current !== sock) return;
        ws.current = null;
        patch({
          mode: "demo",
          link: e.code === 4401 ? "error" : "idle",
          error: e.code === 4401 ? "Wrong pairing code." : e.wasClean ? null : "Lost the connection to the robot server.",
          telemetry: demoTelemetry,
          manualStop: false,
          roverConnected: true,
          camera: { src: null, fps: null, at: null },
        });
      };
      sock.onerror = () =>
        patch({
          link: "error",
          error: "Couldn't reach the robot server. Is it running, and does it allow this site? (see Connect help)",
        });
      sock.onmessage = (ev) => {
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
    [applyStatus, patch, pushAlert],
  );

  const disconnect = useCallback(() => {
    const s = ws.current;
    ws.current = null;
    s?.close(1000);
    patch({ mode: "demo", link: "idle", error: null, telemetry: demoTelemetry, manualStop: false, camera: { src: null, fps: null, at: null } });
  }, [patch]);

  useEffect(() => () => ws.current?.close(), []);

  /** Send over the socket and wait for the server's ack (or time out). */
  const sendLive = useCallback((payload: Record<string, unknown>, key: string): Promise<Result & Record<string, unknown>> => {
    return new Promise((resolve) => {
      const sock = ws.current;
      if (!sock || sock.readyState !== WebSocket.OPEN) return resolve({ ok: false, error: "Not connected to the robot." });
      const t = window.setTimeout(() => {
        pending.current.delete(key);
        resolve({ ok: false, error: "The robot server didn't answer." });
      }, 5000);
      pending.current.set(key, (r) => {
        window.clearTimeout(t);
        resolve(r);
      });
      sock.send(JSON.stringify(payload));
    });
  }, []);
  const command = useCallback((cmd: string, extra: Record<string, unknown> = {}) => sendLive({ type: "command", cmd, ...extra }, `cmd:${cmd}`), [sendLive]);

  /* ---------------- DEMO robot (in the browser) ---------------- */

  const demo = useCallback(
    (fn: (s: RobotState) => Partial<RobotState> | Result, a?: RobotAlert): Result => {
      let res: Result = { ok: true };
      setState((s) => {
        const out = fn(s);
        if ("ok" in out) {
          res = out as Result;
          return s;
        }
        return { ...s, ...out, alerts: a ? [a, ...s.alerts].slice(0, 40) : s.alerts };
      });
      return res;
    },
    [],
  );

  /* ---------------- Actions (same buttons for both) ---------------- */

  const live = state.mode === "live";

  const estop = useCallback(async (): Promise<Result> => {
    if (live) return command("estop", { reason: "Dashboard E-stop" });
    window.clearInterval(demoTimer.current);
    return demo(
      (s) => ({ manualStop: true, manualStopReason: "Dashboard E-stop", telemetry: { ...s.telemetry, status: "estop_latched", deploying: false } }),
      alert("estop", "E-stop pressed from the dashboard. Motors and arm locked."),
    );
  }, [live, command, demo]);

  const clearEstop = useCallback(async (): Promise<Result> => {
    if (live) return command("clear_estop");
    return demo(
      (s) => ({ manualStop: false, manualStopReason: null, telemetry: { ...s.telemetry, status: "patrolling" } }),
      alert("info", "E-stop cleared. Pyro is back on patrol."),
    );
  }, [live, command, demo]);

  const stopMotors = useCallback(async (): Promise<Result> => {
    if (live) return command("stop");
    return demo((s) => ({ telemetry: { ...s.telemetry, status: s.manualStop ? "estop_latched" : "idle" } }), alert("info", "Motors stopped. Pyro is holding still."));
  }, [live, command, demo]);

  const setLedBar = useCallback(
    async (on: boolean): Promise<Result> => {
      if (live) return command("led_bar", { enabled: on });
      return demo((s) => ({ telemetry: { ...s.telemetry, ledBarOn: on } }));
    },
    [live, command, demo],
  );

  const deployBlanket = useCallback(async (): Promise<Result> => {
    if (live) {
      // Server requires a short-lived confirmation token first
      const tok = await sendLive({ type: "request_confirm_token", action: "deploy_blanket" }, "confirm_token");
      if (!tok.ok || typeof tok.token !== "string") return { ok: false, error: tok.error || "Couldn't get a confirmation token." };
      return command("deploy_blanket", { confirmationToken: tok.token });
    }
    const check = demo((s) =>
      s.manualStop
        ? { ok: false, error: "E-stop is on. Clear it before using the arm." }
        : s.telemetry.blanketLoaded === false
          ? { ok: false, error: "The blanket is already out. Reload it first." }
          : { telemetry: { ...s.telemetry, status: "deploying", deploying: true, deployProgress: 0 } },
      alert("deploy", "Fire blanket deploying (arm 0° → 180°)."),
    );
    if (!check.ok) return check;
    let p = 0;
    window.clearInterval(demoTimer.current);
    demoTimer.current = window.setInterval(() => {
      p += 10;
      setState((s) => {
        if (s.manualStop) {
          window.clearInterval(demoTimer.current);
          return s;
        }
        if (p >= 100) {
          window.clearInterval(demoTimer.current);
          return {
            ...s,
            telemetry: { ...s.telemetry, status: "deployed", deploying: false, deployProgress: 100, armAngleDeg: 180, blanketLoaded: false, fireActive: false },
            alerts: [alert("clear", "Blanket laid. Flame smothered."), ...s.alerts].slice(0, 40),
          };
        }
        return { ...s, telemetry: { ...s.telemetry, deployProgress: p, armAngleDeg: Math.round(p * 1.8) } };
      });
    }, 300);
    return { ok: true };
  }, [live, sendLive, command, demo]);

  const reloadBlanket = useCallback(async (): Promise<Result> => {
    if (live) return command("reload_blanket");
    return demo(
      (s) =>
        s.manualStop
          ? { ok: false, error: "E-stop is on. Clear it first." }
          : { telemetry: { ...s.telemetry, status: "patrolling", blanketLoaded: true, deployProgress: 0, armAngleDeg: 0 } },
      alert("info", "Blanket reloaded. Arm back at 0°."),
    );
  }, [live, command, demo]);

  const startSimulator = useCallback(async (): Promise<Result> => {
    try {
      const r = await fetch(new URL("/api/sim/start", state.serverUrl), { method: "POST", headers: { "x-pyro-pairing-code": state.pairingCode } });
      const j = (await r.json()) as Result;
      return j.ok ? { ok: true } : { ok: false, error: j.error || "Couldn't start the simulated rover." };
    } catch {
      return { ok: false, error: "Couldn't reach the robot server." };
    }
  }, [state.serverUrl, state.pairingCode]);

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
    () => ({ ...state, connect, disconnect, estop, clearEstop, stopMotors, setLedBar, deployBlanket, reloadBlanket, startSimulator, discoverPairingCode }),
    [state, connect, disconnect, estop, clearEstop, stopMotors, setLedBar, deployBlanket, reloadBlanket, startSimulator, discoverPairingCode],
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
