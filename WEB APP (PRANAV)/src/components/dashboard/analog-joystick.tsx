"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, OctagonX } from "lucide-react";
import { cn } from "@/lib/utils";

type SpeedPreset = { id: "slow" | "normal" | "fast" | "max"; label: string; pct: string; limit: number };

const SPEED_PRESETS: SpeedPreset[] = [
  { id: "slow", label: "Slow", pct: "30%", limit: 0.3 },
  { id: "normal", label: "Normal", pct: "50%", limit: 0.5 },
  { id: "fast", label: "Fast", pct: "80%", limit: 0.8 },
  { id: "max", label: "Max", pct: "100%", limit: 1.0 },
];

type Props = {
  baseUrl: string;
  online: boolean;
  locked: boolean; // E-STOP latched
  speedLimit?: number;
  onSpeedChange?: (limit: number) => void;
  onEstop?: () => void;
};

function toWsControlUrl(baseUrl: string): string | null {
  try {
    const u = new URL(baseUrl);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    u.pathname = "/ws/control";
    u.search = "";
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Web twin of the iOS Liquid Glass `AnalogJoystickView` (pyrobot app/MyApp/ControlView.swift).
 * Supports touch/mouse pointer drag + WASD/Arrow keys + Spacebar instant brake, streaming
 * directly over zero-RTT WebSocket `/ws/control` (with HTTP `/api/drive` fallback).
 */
export function AnalogJoystick({
  baseUrl,
  online,
  locked,
  speedLimit = 0.5,
  onSpeedChange,
  onEstop,
}: Props) {
  const padSize = 216;
  const knobSize = 72;
  const maxRadius = (padSize - knobSize) / 2 - 6;

  const padRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const loopRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const vecRef = useRef<{ throttle: number; steer: number }>({ throttle: 0, steer: 0 });
  const speedRef = useRef<number>(speedLimit);

  const [localSpeed, setLocalSpeed] = useState<number>(speedLimit);
  const [dragging, setDragging] = useState(false);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [readout, setReadout] = useState<{ thr: number; str: number }>({ thr: 0, str: 0 });
  const [wsReady, setWsReady] = useState(false);

  const activeSpeed = onSpeedChange ? speedLimit : localSpeed;
  useEffect(() => {
    speedRef.current = activeSpeed;
  }, [activeSpeed]);
  const isReady = online && !locked;

  // Persistent zero-RTT WebSocket control channel to UNO Q
  useEffect(() => {
    if (!online) {
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }
    const wsUrl = toWsControlUrl(baseUrl);
    if (!wsUrl) return;
    let cancelled = false;
    let retry: number | null = null;

    const connect = () => {
      if (cancelled) return;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;
        ws.onopen = () => {
          if (!cancelled) setWsReady(true);
        };
        ws.onclose = () => {
          if (wsRef.current === ws) wsRef.current = null;
          if (!cancelled) {
            setWsReady(false);
            retry = window.setTimeout(connect, 1200);
          }
        };
        ws.onerror = () => ws.close();
      } catch {
        // ignore
      }
    };
    connect();
    return () => {
      cancelled = true;
      if (retry) window.clearTimeout(retry);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, [baseUrl, online]);

  const sendPayload = useCallback(
    (payload: Record<string, unknown>) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        return;
      }
      void fetch(`${baseUrl}/api/drive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    },
    [baseUrl],
  );

  const stopNow = useCallback(() => {
    draggingRef.current = false;
    if (loopRef.current) {
      window.clearInterval(loopRef.current);
      loopRef.current = null;
    }
    vecRef.current = { throttle: 0, steer: 0 };
    setDragging(false);
    setKnob({ x: 0, y: 0 });
    setReadout({ thr: 0, str: 0 });
    sendPayload({ cmd: "stop", throttle: 0, steer: 0, speed_limit: speedRef.current, duration_ms: 0 });
  }, [sendPayload]);

  const startDriveLoop = useCallback(() => {
    if (loopRef.current) return;
    const tick = () => {
      const { throttle, steer } = vecRef.current;
      sendPayload({
        cmd: "drive",
        throttle,
        steer,
        speed_limit: speedRef.current,
        duration_ms: 300,
      });
    };
    tick();
    loopRef.current = window.setInterval(tick, 95);
  }, [sendPayload]);

  useEffect(() => {
    if (locked || !online) {
      if (loopRef.current) {
        window.clearInterval(loopRef.current);
        loopRef.current = null;
      }
      vecRef.current = { throttle: 0, steer: 0 };
      sendPayload({ cmd: "stop", throttle: 0, steer: 0, speed_limit: speedRef.current, duration_ms: 0 });
    }
  }, [locked, online, sendPayload]);

  const wsConnected = online && wsReady;
  const activeKnob = isReady ? knob : { x: 0, y: 0 };
  const activeDragging = isReady && dragging;
  const activeReadout = isReady ? readout : { thr: 0, str: 0 };

  useEffect(() => () => stopNow(), [stopNow]);

  const updateFromClientXY = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el || !isReady) return;
      const rect = el.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const angle = Math.atan2(dy, dx);
      const kx = clamped * Math.cos(angle);
      const ky = clamped * Math.sin(angle);

      const rawSteer = kx / maxRadius;
      const rawThrottle = -ky / maxRadius;
      const deadzone = 0.1;
      const thr = Math.abs(rawThrottle) < deadzone ? 0 : Math.round(rawThrottle * 100) / 100;
      const str = Math.abs(rawSteer) < deadzone ? 0 : Math.round(rawSteer * 100) / 100;

      setKnob({ x: kx, y: ky });
      setReadout({ thr, str });
      vecRef.current = { throttle: thr, steer: str };
      if (thr === 0 && str === 0) {
        sendPayload({ cmd: "stop", throttle: 0, steer: 0, speed_limit: speedRef.current, duration_ms: 0 });
      } else {
        startDriveLoop();
      }
    },
    [isReady, maxRadius, sendPayload, startDriveLoop],
  );

  // Keyboard WASD / Arrow driving + Space instant brake when pad is focused or active
  const keysDown = useRef(new Set<string>());
  useEffect(() => {
    if (!isReady) return;
    const syncKeys = () => {
      const k = keysDown.current;
      const f = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
      const s = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
      if (f === 0 && s === 0) {
        stopNow();
        return;
      }
      const mag = Math.hypot(f, s) || 1;
      const thr = Math.round((f / mag) * 100) / 100;
      const str = Math.round((s / mag) * 100) / 100;
      setDragging(true);
      setKnob({ x: str * maxRadius, y: -thr * maxRadius });
      setReadout({ thr, str });
      vecRef.current = { throttle: thr, steer: str };
      startDriveLoop();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (key === " ") {
        if (keysDown.current.size > 0 || dragging) {
          e.preventDefault();
          keysDown.current.clear();
          stopNow();
        }
        return;
      }
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        e.preventDefault();
        if (!keysDown.current.has(key)) {
          keysDown.current.add(key);
          syncKeys();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (keysDown.current.delete(key)) {
        syncKeys();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [dragging, isReady, maxRadius, startDriveLoop, stopNow]);

  const signedPct = (v: number) => {
    const p = Math.round(v * 100);
    return p > 0 ? `+${p}%` : `${p}%`;
  };

  const selectSpeed = (limit: number) => {
    setLocalSpeed(limit);
    onSpeedChange?.(limit);
    void fetch(`${baseUrl}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speed_limit: limit }),
    }).catch(() => {});
  };

  const vectorLen = Math.hypot(activeKnob.x, activeKnob.y);
  const vectorAngle = (Math.atan2(activeKnob.y, activeKnob.x) * 180) / Math.PI;

  return (
    <div className="flex flex-col items-center gap-4 rounded-[22px] border border-white/[0.10] bg-surface p-5">
      <div className="flex w-full items-center justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-bold tracking-[-0.02em] text-ink">Drive Controller</h3>
          <p className="text-[12px] text-ink-2">Drag joystick or use WASD · release to stop instantly</p>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold",
            wsConnected && isReady
              ? "border-ok/30 bg-ok-soft text-ok"
              : locked
                ? "border-estop/40 bg-alert-soft text-alert"
                : "border-white/[0.10] bg-fill text-ink-2",
          )}
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              wsConnected && isReady ? "bg-ok" : locked ? "bg-estop" : "bg-ink-3",
            )}
          />
          {locked ? "LOCKED" : wsConnected ? "ZERO-LAG WS" : online ? "HTTP" : "OFFLINE"}
        </span>
      </div>

      {/* iOS Liquid Glass Radial Pad */}
      <div
        ref={padRef}
        role="application"
        aria-label="PyroBot analog drive joystick"
        onPointerDown={(e) => {
          if (!isReady) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          setDragging(true);
          updateFromClientXY(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || !isReady) return;
          updateFromClientXY(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          stopNow();
        }}
        onPointerCancel={stopNow}
        style={{ width: padSize, height: padSize }}
        className={cn(
          "relative touch-none select-none rounded-full transition-[border-color,box-shadow] duration-150",
          isReady ? "cursor-grab active:cursor-grabbing" : "cursor-not-allowed opacity-60",
        )}
      >
        {/* Obsidian radial surface */}
        <div
          className={cn(
            "absolute inset-0 rounded-full border",
            locked
              ? "border-estop/60 bg-[radial-gradient(circle_at_center,rgba(229,72,77,0.16),#14181c_62%,#02070a)]"
              : dragging
                ? "border-brand/60 bg-[radial-gradient(circle_at_center,rgba(2,151,222,0.18),#14181c_62%,#02070a)] shadow-[0_0_32px_-8px_rgba(2,151,222,0.45)]"
                : "border-white/[0.14] bg-[radial-gradient(circle_at_center,rgba(31,37,43,0.8),#14181c_62%,#02070a)]",
          )}
        />
        {/* Concentric rings */}
        <div className="pointer-events-none absolute inset-[26px] rounded-full border border-white/[0.06]" />
        <div className="pointer-events-none absolute inset-[62px] rounded-full border border-white/[0.08]" />
        {/* Hairline crosshairs */}
        <div className="pointer-events-none absolute left-1/2 top-5 bottom-5 w-px -translate-x-1/2 bg-white/[0.07]" />
        <div className="pointer-events-none absolute top-1/2 left-5 right-5 h-px -translate-y-1/2 bg-white/[0.07]" />
        {/* Directional chevrons */}
        <ChevronUp className={cn("pointer-events-none absolute left-1/2 top-2.5 size-4 -translate-x-1/2", readout.thr > 0.2 ? "text-brand" : "text-ink-3")} />
        <ChevronDown className={cn("pointer-events-none absolute bottom-2.5 left-1/2 size-4 -translate-x-1/2", readout.thr < -0.2 ? "text-brand" : "text-ink-3")} />
        <ChevronLeft className={cn("pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2", readout.str < -0.2 ? "text-brand" : "text-ink-3")} />
        <ChevronRight className={cn("pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2", readout.str > 0.2 ? "text-brand" : "text-ink-3")} />

        {/* Live vector line */}
        {vectorLen > 4 && (
          <div
            style={{
              width: vectorLen,
              transform: `translateY(-50%) rotate(${vectorAngle}deg)`,
              transformOrigin: "left center",
            }}
            className="pointer-events-none absolute left-1/2 top-1/2 h-[3px] rounded-full bg-gradient-to-r from-brand/25 to-brand"
          />
        )}

        {/* Liquid Glass puck */}
        <div
          style={{
            width: knobSize,
            height: knobSize,
            transform: `translate(calc(-50% + ${activeKnob.x}px), calc(-50% + ${activeKnob.y}px))`,
          }}
          className={cn(
            "pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border-2 backdrop-blur-xl transition-transform",
            activeDragging ? "duration-0" : "duration-200 ease-[var(--ease-out-quint)]",
            locked
              ? "border-estop bg-estop/25 text-white"
              : activeDragging
                ? "border-brand bg-brand/30 text-white shadow-[0_8px_24px_-4px_rgba(2,151,222,0.7)]"
                : "border-white/30 bg-white/12 text-ink shadow-[0_10px_24px_-6px_rgba(0,0,0,0.85)]",
          )}
        >
          {locked ? (
            <OctagonX className="size-6 text-white" />
          ) : (
            <div className="size-3.5 rounded-full bg-white/90 shadow-[0_0_12px_rgba(2,151,222,0.8)]" />
          )}
        </div>
      </div>

      {/* Live vector telemetry readout */}
      <p
        className={cn(
          "font-mono text-[11.5px] font-semibold tracking-[0.04em]",
          locked ? "text-alert" : activeDragging ? "text-brand" : "text-ink-2",
        )}
      >
        {locked
          ? "E-STOP ENGAGED · CONTROLS LOCKED"
          : !online
            ? "OFFLINE · CONNECT TO ARDUINO UNO Q"
            : activeDragging
              ? `THR ${signedPct(activeReadout.thr)} · STR ${signedPct(activeReadout.str)} · CAP ${Math.round(activeSpeed * 100)}%`
              : "HOLD & DRAG TO DRIVE · SPACE TO STOP"}
      </p>

      {/* iOS StepPicker speed selector: Slow 30% / Normal 50% / Fast 80% / Max 100% */}
      <div className="grid w-full grid-cols-4 gap-1.5 rounded-full border border-white/[0.10] bg-app/85 p-1">
        {SPEED_PRESETS.map((opt) => {
          const active = Math.abs(activeSpeed - opt.limit) < 0.08;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={!online}
              onClick={() => selectSpeed(opt.limit)}
              className={cn(
                "press rounded-full px-2 py-1.5 text-center text-[11.5px] font-semibold transition-[background-color,color] duration-150 disabled:opacity-40",
                active
                  ? opt.limit >= 1.0
                    ? "bg-ember text-on-ink"
                    : "bg-brand text-on-brand"
                  : "text-ink-2 hover:text-ink",
              )}
            >
              {opt.label} <span className="font-mono text-[10px] opacity-80">{opt.pct}</span>
            </button>
          );
        })}
      </div>

      {onEstop && !locked && (
        <button
          type="button"
          onClick={() => {
            stopNow();
            onEstop();
          }}
          className="press flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-estop/45 bg-alert-soft text-[12.5px] font-bold uppercase tracking-wider text-alert hover:bg-estop hover:text-white"
        >
          <OctagonX className="size-4" /> Instant Brake / E-STOP
        </button>
      )}
    </div>
  );
}
