"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import gsap from "gsap";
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
  onDrive?: (throttle: number, steer: number, speedLimit: number) => void;
  onStop?: () => void;
};

const OUTER_SIZE = 236;
const PAD_CENTER = OUTER_SIZE / 2;
const PAD_SIZE = 216;
const KNOB_SIZE = 72;
const MAX_RADIUS = (PAD_SIZE - KNOB_SIZE) / 2 - 6;
const VECTOR_RING_RADIUS = 103.5;
const VECTOR_RING_CIRC = 2 * Math.PI * VECTOR_RING_RADIUS;

const PYRO_BLUE = "#0297DE";
const CANTALOUPE_EMBER = "#FC734D";
const STOP_RED = "#E5484D";

type BezelTick = {
  deg: number;
  major: boolean;
  mid: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

// Precomputed 60-division Wayfinder bezel graduations (rounded to avoid SSR/client float drift)
const BEZEL_TICKS: BezelTick[] = Array.from({ length: 60 }, (_, i) => {
  const deg = i * 6;
  const major = deg % 90 === 0;
  const mid = !major && deg % 30 === 0;
  const rInner = major ? 106.5 : mid ? 108.5 : 110.5;
  const rOuter = major ? 114.5 : mid ? 114 : 113.5;
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    deg,
    major,
    mid,
    x1: Number((PAD_CENTER + rInner * Math.cos(rad)).toFixed(2)),
    y1: Number((PAD_CENTER + rInner * Math.sin(rad)).toFixed(2)),
    x2: Number((PAD_CENTER + rOuter * Math.cos(rad)).toFixed(2)),
    y2: Number((PAD_CENTER + rOuter * Math.sin(rad)).toFixed(2)),
  };
});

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

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Web twin of the iOS Liquid Glass `AnalogJoystickView` (pyrobot app/MyApp/ControlView.swift).
 * Supports touch/mouse pointer drag + WASD/Arrow keys + Spacebar instant brake, streaming
 * directly over zero-RTT WebSocket `/ws/control` (or optional Pyro Connect relay callbacks,
 * with serialized HTTP `/api/drive` fallback).
 */
export function AnalogJoystick({
  baseUrl,
  online,
  locked,
  speedLimit = 0.5,
  onSpeedChange,
  onEstop,
  onDrive,
  onStop,
}: Props) {
  const uid = useId().replace(/:/g, "");
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotionSnapshot, () => false);
  const reducedMotionRef = useRef(reducedMotion);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const puckRef = useRef<HTMLDivElement | null>(null);
  const vectorGroupRef = useRef<SVGGElement | null>(null);
  const vectorGlowRef = useRef<SVGLineElement | null>(null);
  const vectorLineRef = useRef<SVGLineElement | null>(null);
  const detentPulseRef = useRef<SVGCircleElement | null>(null);

  const visualPosRef = useRef<{ x: number; y: number; scale: number }>({ x: 0, y: 0, scale: 1 });
  const springTweenRef = useRef<gsap.core.Tween | null>(null);
  const detentTweenRef = useRef<gsap.core.Tween | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const httpAbortRef = useRef<AbortController | null>(null);
  const httpInFlightRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const loopRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const onlineRef = useRef(online);
  const onDriveRef = useRef(onDrive);
  const onStopRef = useRef(onStop);
  const lastImmediateSendRef = useRef(0);
  const vecRef = useRef<{ throttle: number; steer: number }>({ throttle: 0, steer: 0 });
  const speedRef = useRef<number>(speedLimit);
  const keysDown = useRef(new Set<string>());

  const [localSpeed, setLocalSpeed] = useState<number>(speedLimit);
  const [dragging, setDragging] = useState(false);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [readout, setReadout] = useState<{ thr: number; str: number }>({ thr: 0, str: 0 });
  const [wsReady, setWsReady] = useState(false);

  const activeSpeed = onSpeedChange ? speedLimit : localSpeed;
  const useRelay = Boolean(onDrive);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);
  useEffect(() => {
    speedRef.current = activeSpeed;
  }, [activeSpeed]);
  useEffect(() => {
    onlineRef.current = online;
  }, [online]);
  useEffect(() => {
    onDriveRef.current = onDrive;
    onStopRef.current = onStop;
  }, [onDrive, onStop]);
  const isReady = online && !locked;

  // Frame-locked DOM sync for the machined puck & SVG vector tether (owned outside React style.transform)
  const syncVisualDom = useCallback(() => {
    const { x, y, scale } = visualPosRef.current;
    const puck = puckRef.current;
    if (puck) {
      puck.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    }
    const len = Math.hypot(x, y);
    const x2 = (PAD_CENTER + x).toFixed(2);
    const y2 = (PAD_CENTER + y).toFixed(2);
    if (vectorLineRef.current) {
      vectorLineRef.current.setAttribute("x2", x2);
      vectorLineRef.current.setAttribute("y2", y2);
    }
    if (vectorGlowRef.current) {
      vectorGlowRef.current.setAttribute("x2", x2);
      vectorGlowRef.current.setAttribute("y2", y2);
    }
    if (vectorGroupRef.current) {
      const op = len <= 3.5 ? 0 : Math.min(1, (len - 3.5) / 14);
      vectorGroupRef.current.setAttribute("opacity", op.toFixed(3));
    }
  }, []);

  const killVisualTweens = useCallback(() => {
    if (springTweenRef.current) {
      springTweenRef.current.kill();
      springTweenRef.current = null;
    }
    if (detentTweenRef.current) {
      detentTweenRef.current.kill();
      detentTweenRef.current = null;
    }
  }, []);

  const snapVisualCenter = useCallback(() => {
    killVisualTweens();
    visualPosRef.current = { x: 0, y: 0, scale: 1 };
    syncVisualDom();
    if (detentPulseRef.current) {
      detentPulseRef.current.setAttribute("opacity", "0");
    }
  }, [killVisualTweens, syncVisualDom]);

  const springVisualToCenter = useCallback(() => {
    const dist = Math.hypot(visualPosRef.current.x, visualPosRef.current.y);
    if (reducedMotionRef.current || dist <= 1.5) {
      snapVisualCenter();
      return;
    }
    killVisualTweens();
    springTweenRef.current = gsap.to(visualPosRef.current, {
      x: 0,
      y: 0,
      scale: 1,
      duration: 0.72,
      ease: "elastic.out(1.12, 0.42)",
      onUpdate: syncVisualDom,
      onComplete: () => {
        visualPosRef.current = { x: 0, y: 0, scale: 1 };
        syncVisualDom();
        springTweenRef.current = null;
      },
    });
    const pulse = detentPulseRef.current;
    if (pulse) {
      detentTweenRef.current = gsap.fromTo(
        pulse,
        { attr: { r: 10 }, opacity: 0.85 },
        {
          attr: { r: 30 },
          opacity: 0,
          duration: 0.46,
          ease: "power3.out",
          onComplete: () => {
            detentTweenRef.current = null;
          },
        },
      );
    }
  }, [killVisualTweens, snapVisualCenter, syncVisualDom]);

  const setVisualTarget = useCallback(
    (x: number, y: number, animate = false) => {
      killVisualTweens();
      const targetScale = reducedMotionRef.current ? 1 : 1.045;
      if (!animate || reducedMotionRef.current) {
        visualPosRef.current = { x, y, scale: targetScale };
        syncVisualDom();
        return;
      }
      springTweenRef.current = gsap.to(visualPosRef.current, {
        x,
        y,
        scale: targetScale,
        duration: 0.085,
        ease: "power2.out",
        onUpdate: syncVisualDom,
        onComplete: () => {
          springTweenRef.current = null;
        },
      });
    },
    [killVisualTweens, syncVisualDom],
  );

  // Sync initial DOM transform on mount
  useEffect(() => {
    syncVisualDom();
  }, [syncVisualDom]);

  // Persistent zero-RTT WebSocket control channel to UNO Q (skipped when routing via Pyro Connect relay)
  useEffect(() => {
    if (!online || useRelay) {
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
          if (!cancelled && wsRef.current === ws) setWsReady(true);
        };
        ws.onclose = () => {
          if (wsRef.current === ws) wsRef.current = null;
          if (!cancelled) {
            setWsReady(false);
            retry = window.setTimeout(connect, 1200);
          }
        };
        ws.onerror = () => {
          if (wsRef.current === ws) ws.close();
        };
      } catch {
        // ignore
      }
    };
    connect();
    return () => {
      cancelled = true;
      if (retry) window.clearTimeout(retry);
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        ws?.close();
      } catch {
        // ignore
      }
      setWsReady(false);
    };
  }, [baseUrl, online, useRelay]);

  const sendPayload = useCallback(
    (payload: Record<string, unknown>, urgent = false) => {
      const isStop = payload.cmd === "stop";
      if (isStop && onStopRef.current) {
        onStopRef.current();
        return;
      }
      if (!isStop && onDriveRef.current) {
        onDriveRef.current(
          Number(payload.throttle ?? 0),
          Number(payload.steer ?? 0),
          Number(payload.speed_limit ?? speedRef.current),
        );
        return;
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        return;
      }
      if (!onlineRef.current) return;

      // Serialize HTTP fallback: skip overlapping keepalive ticks while one is in flight,
      // but immediately abort any pending request before sending "stop" or a newer drive vector.
      if (!isStop && !urgent && httpInFlightRef.current) return;
      if (httpAbortRef.current) {
        httpAbortRef.current.abort();
        httpAbortRef.current = null;
        httpInFlightRef.current = false;
      }
      const ctrl = new AbortController();
      httpAbortRef.current = ctrl;
      if (!isStop) httpInFlightRef.current = true;

      void fetch(`${baseUrl}/api/drive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
        keepalive: isStop,
      })
        .catch(() => {})
        .finally(() => {
          if (httpAbortRef.current === ctrl) {
            httpAbortRef.current = null;
            httpInFlightRef.current = false;
          }
        });
    },
    [baseUrl],
  );

  const clearDriveLoop = useCallback(() => {
    if (loopRef.current) {
      window.clearInterval(loopRef.current);
      loopRef.current = null;
    }
  }, []);

  const stopNow = useCallback(
    (sendStop = true) => {
      const wasActive =
        draggingRef.current ||
        loopRef.current !== null ||
        vecRef.current.throttle !== 0 ||
        vecRef.current.steer !== 0;
      activePointerIdRef.current = null;
      draggingRef.current = false;
      keysDown.current.clear();
      clearDriveLoop();
      vecRef.current = { throttle: 0, steer: 0 };
      setDragging(false);
      setKnob({ x: 0, y: 0 });
      setReadout({ thr: 0, str: 0 });
      if (sendStop && onlineRef.current && wasActive) {
        sendPayload({ cmd: "stop", throttle: 0, steer: 0, speed_limit: speedRef.current, duration_ms: 0 }, true);
      }
      springVisualToCenter();
    },
    [clearDriveLoop, sendPayload, springVisualToCenter],
  );

  const sendDriveTick = useCallback(
    (urgent = false) => {
      const { throttle, steer } = vecRef.current;
      lastImmediateSendRef.current = performance.now();
      sendPayload(
        {
          cmd: "drive",
          throttle,
          steer,
          speed_limit: speedRef.current,
          duration_ms: 300,
        },
        urgent,
      );
    },
    [sendPayload],
  );

  const startDriveLoop = useCallback(
    (immediate = false) => {
      if (loopRef.current) {
        if (immediate) sendDriveTick(true);
        return;
      }
      sendDriveTick(true);
      loopRef.current = window.setInterval(() => sendDriveTick(false), 95);
    },
    [sendDriveTick],
  );

  useEffect(() => {
    if (locked || !online) {
      const wasMoving = loopRef.current !== null || vecRef.current.throttle !== 0 || vecRef.current.steer !== 0;
      activePointerIdRef.current = null;
      draggingRef.current = false;
      keysDown.current.clear();
      clearDriveLoop();
      vecRef.current = { throttle: 0, steer: 0 };
      snapVisualCenter();
      // Clear React drag/knob state cleanly so clearing E-STOP never restores a stale mid-drag knob
      queueMicrotask(() => {
        setDragging(false);
        setKnob({ x: 0, y: 0 });
        setReadout({ thr: 0, str: 0 });
      });
      if (online && locked && wasMoving) {
        sendPayload({ cmd: "stop", throttle: 0, steer: 0, speed_limit: speedRef.current, duration_ms: 0 }, true);
      }
    }
  }, [clearDriveLoop, locked, online, sendPayload, snapVisualCenter]);

  const wsConnected = online && (useRelay || wsReady);
  const activeKnob = isReady ? knob : { x: 0, y: 0 };
  const activeDragging = isReady && dragging;
  const activeReadout = isReady ? readout : { thr: 0, str: 0 };

  // On unmount: kill animations, clear timers/keys, abort pending HTTP drive, and send stop only if actively driving while online
  useEffect(() => {
    const keys = keysDown.current;
    return () => {
      killVisualTweens();
      const wasMoving = loopRef.current !== null || vecRef.current.throttle !== 0 || vecRef.current.steer !== 0;
      activePointerIdRef.current = null;
      draggingRef.current = false;
      keys.clear();
      clearDriveLoop();
      vecRef.current = { throttle: 0, steer: 0 };
      if (httpAbortRef.current) {
        httpAbortRef.current.abort();
        httpAbortRef.current = null;
        httpInFlightRef.current = false;
      }
      if (onlineRef.current && wasMoving) {
        sendPayload({ cmd: "stop", throttle: 0, steer: 0, speed_limit: speedRef.current, duration_ms: 0 }, true);
      }
    };
  }, [clearDriveLoop, killVisualTweens, sendPayload]);

  const updateFromClientXY = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el || !isReady) return;
      const rect = el.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, MAX_RADIUS);
      const angle = Math.atan2(dy, dx);
      const kx = clamped * Math.cos(angle);
      const ky = clamped * Math.sin(angle);

      const rawSteer = kx / MAX_RADIUS;
      const rawThrottle = -ky / MAX_RADIUS;
      const deadzone = 0.1;
      const thr = Math.abs(rawThrottle) < deadzone ? 0 : Math.round(rawThrottle * 100) / 100;
      const str = Math.abs(rawSteer) < deadzone ? 0 : Math.round(rawSteer * 100) / 100;

      const prev = vecRef.current;
      const changed = Math.abs(thr - prev.throttle) >= 0.04 || Math.abs(str - prev.steer) >= 0.04;

      setVisualTarget(kx, ky, false);
      setKnob({ x: kx, y: ky });
      setReadout({ thr, str });
      vecRef.current = { throttle: thr, steer: str };
      if (thr === 0 && str === 0) {
        clearDriveLoop();
        if (prev.throttle !== 0 || prev.steer !== 0) {
          sendPayload({ cmd: "stop", throttle: 0, steer: 0, speed_limit: speedRef.current, duration_ms: 0 }, true);
        }
      } else {
        const now = performance.now();
        startDriveLoop(changed && now - lastImmediateSendRef.current >= 35);
      }
    },
    [clearDriveLoop, isReady, sendPayload, setVisualTarget, startDriveLoop],
  );

  // Keyboard WASD / Arrow driving + Space instant brake (clears safely on window blur / tab hide)
  useEffect(() => {
    if (!isReady) return;
    const keys = keysDown.current;
    const syncKeys = () => {
      const f = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
      const s = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
      if (f === 0 && s === 0) {
        stopNow();
        return;
      }
      const mag = Math.hypot(f, s) || 1;
      const thr = Math.round((f / mag) * 100) / 100;
      const str = Math.round((s / mag) * 100) / 100;
      const kx = str * MAX_RADIUS;
      const ky = -thr * MAX_RADIUS;
      draggingRef.current = true;
      setDragging(true);
      setVisualTarget(kx, ky, true);
      setKnob({ x: kx, y: ky });
      setReadout({ thr, str });
      vecRef.current = { throttle: thr, steer: str };
      startDriveLoop(true);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (key === " ") {
        if (keys.size > 0 || draggingRef.current) {
          e.preventDefault();
          stopNow();
        }
        return;
      }
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        e.preventDefault();
        if (!keys.has(key)) {
          keys.add(key);
          syncKeys();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (keys.delete(key)) {
        syncKeys();
      }
    };
    const onWindowBlur = () => {
      if (keys.size > 0 || draggingRef.current) {
        stopNow();
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden && (keys.size > 0 || draggingRef.current)) {
        stopNow();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      keys.clear();
    };
  }, [isReady, setVisualTarget, startDriveLoop, stopNow]);

  const handleCardPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotionRef.current) return;
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    card.style.setProperty("--mx", `${x.toFixed(1)}%`);
    card.style.setProperty("--my", `${y.toFixed(1)}%`);
  }, []);

  const signedPct = (v: number) => {
    const p = Math.round(v * 100);
    return p > 0 ? `+${p}%` : `${p}%`;
  };

  const selectSpeed = (limit: number) => {
    speedRef.current = limit;
    setLocalSpeed(limit);
    if (onSpeedChange) {
      onSpeedChange(limit);
      return;
    }
    if (useRelay || !onlineRef.current) return;
    void fetch(`${baseUrl}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speed_limit: limit }),
    }).catch(() => {});
  };

  const vectorLen = Math.hypot(activeKnob.x, activeKnob.y);
  const normMag = Math.min(1, vectorLen / MAX_RADIUS);
  const vectorAngleRad = Math.atan2(activeKnob.y, activeKnob.x);
  const vectorAngleDeg = (vectorAngleRad * 180) / Math.PI;
  const compassDeg = vectorLen > 4 ? ((Math.atan2(activeKnob.x, -activeKnob.y) * 180) / Math.PI + 360) % 360 : 0;

  const isMaxCap = activeSpeed >= 0.95;
  const isHotAccent = isMaxCap || (activeDragging && normMag >= 0.86);
  const accentHex = locked ? STOP_RED : isHotAccent ? CANTALOUPE_EMBER : PYRO_BLUE;

  const showVectorArc = activeDragging && vectorLen > 4 && !locked;
  const arcFraction = 0.08 + normMag * 0.34;
  const arcLen = VECTOR_RING_CIRC * arcFraction;
  const arcStartDeg = vectorAngleDeg - (arcFraction * 360) / 2;
  const pipX = Number((PAD_CENTER + VECTOR_RING_RADIUS * Math.cos(vectorAngleRad)).toFixed(2));
  const pipY = Number((PAD_CENTER + VECTOR_RING_RADIUS * Math.sin(vectorAngleRad)).toFixed(2));

  const thrAbsPct = Math.min(100, Math.abs(activeReadout.thr) * 100);
  const strAbsPct = Math.min(100, Math.abs(activeReadout.str) * 100);

  return (
    <div
      ref={cardRef}
      data-specular=""
      onPointerMove={handleCardPointerMove}
      className={cn(
        "apple-glass-card relative flex flex-col items-center gap-4 p-5",
        locked && "border-estop/45",
      )}
    >
      {/* Chamfered top rim accent */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-10 top-0 h-px transition-colors duration-200 motion-reduce:transition-none",
          locked
            ? "bg-gradient-to-r from-transparent via-estop/80 to-transparent"
            : activeDragging && isHotAccent
              ? "bg-gradient-to-r from-transparent via-ember/80 to-transparent"
              : activeDragging
                ? "bg-gradient-to-r from-transparent via-brand/80 to-transparent"
                : "bg-gradient-to-r from-transparent via-white/25 to-transparent",
        )}
      />

      {/* Instrument Header */}
      <div className="flex w-full items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[16px] font-bold tracking-[-0.02em] text-ink">Drive Controller</h3>
          <p className="text-[12px] text-ink-2">Drag joystick or use WASD · release to stop instantly</p>
        </div>
        <span
          className={cn(
            "obsidian-pill tabular inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-semibold tracking-[0.04em]",
            wsConnected && isReady
              ? "border-ok/35 bg-ok-soft text-ok"
              : locked
                ? "border-estop/45 bg-alert-soft text-alert"
                : "text-ink-2",
          )}
        >
          <span className="relative flex size-1.5">
            {wsConnected && isReady && !reducedMotion && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok/65" />
            )}
            <span
              className={cn(
                "relative inline-flex size-1.5 rounded-full",
                wsConnected && isReady ? "bg-ok" : locked ? "bg-estop" : "bg-ink-3",
              )}
            />
          </span>
          {locked ? "LOCKED" : useRelay && online ? "RELAY WS" : wsConnected ? "ZERO-LAG WS" : online ? "HTTP" : "OFFLINE"}
        </span>
      </div>

      {/* CNC Anodized Aluminum × Liquid Glass Precision Joystick */}
      <div
        ref={padRef}
        role="application"
        aria-label="PyroBot analog drive joystick"
        onPointerDown={(e) => {
          if (!isReady || activePointerIdRef.current !== null) return;
          activePointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          setDragging(true);
          updateFromClientXY(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || !isReady || activePointerIdRef.current !== e.pointerId) return;
          updateFromClientXY(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePointerIdRef.current !== e.pointerId) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          if (draggingRef.current) stopNow();
        }}
        onPointerCancel={(e) => {
          if (activePointerIdRef.current !== e.pointerId) return;
          if (draggingRef.current) stopNow();
        }}
        onLostPointerCapture={(e) => {
          if (activePointerIdRef.current !== e.pointerId) return;
          if (draggingRef.current) stopNow();
        }}
        style={{ width: OUTER_SIZE, height: OUTER_SIZE }}
        className={cn(
          "relative touch-none select-none rounded-full transition-opacity duration-200 motion-reduce:transition-none",
          isReady ? "cursor-grab active:cursor-grabbing" : "cursor-not-allowed opacity-60",
        )}
      >
        {/* Outer CNC-machined anodized titanium/aluminum bezel casing */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 rounded-full border transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none",
            "bg-[linear-gradient(155deg,#2c333b_0%,#151a20_44%,#070b0f_100%)]",
            locked
              ? "border-estop/60 shadow-[0_20px_42px_-16px_rgba(229,72,77,0.45),inset_0_1px_1px_rgba(255,255,255,0.22),inset_0_-2px_4px_rgba(0,0,0,0.9)]"
              : activeDragging && isHotAccent
                ? "border-ember/55 shadow-[0_24px_48px_-14px_rgba(252,115,77,0.42),inset_0_1px_1px_rgba(255,255,255,0.24),inset_0_-2px_4px_rgba(0,0,0,0.9)]"
                : activeDragging
                  ? "border-brand/55 shadow-[0_24px_48px_-14px_rgba(2,151,222,0.45),inset_0_1px_1px_rgba(255,255,255,0.24),inset_0_-2px_4px_rgba(0,0,0,0.9)]"
                  : "border-white/[0.16] shadow-[0_22px_44px_-18px_rgba(0,0,0,0.96),inset_0_1px_1px_rgba(255,255,255,0.22),inset_0_-2px_4px_rgba(0,0,0,0.9)]",
          )}
        />

        {/* Brushed radial CNC metallic specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[1px] rounded-full bg-[conic-gradient(from_215deg,rgba(255,255,255,0.12)_0deg,transparent_52deg,rgba(255,255,255,0.04)_138deg,transparent_215deg,rgba(255,255,255,0.11)_300deg,transparent_360deg)]"
        />

        {/* Recessed Sapphire Liquid Glass Chamber */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-[11px] rounded-full border transition-[border-color,background-image] duration-200 motion-reduce:transition-none",
            "shadow-[inset_0_10px_24px_rgba(0,0,0,0.92),inset_0_1px_2px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.14)]",
            locked
              ? "border-estop/50 bg-[radial-gradient(circle_at_center,rgba(229,72,77,0.20)_0%,#101418_58%,#02070a_100%)]"
              : activeDragging && isHotAccent
                ? "border-ember/40 bg-[radial-gradient(circle_at_center,rgba(252,115,77,0.18)_0%,#11161b_58%,#02070a_100%)]"
                : activeDragging
                  ? "border-brand/40 bg-[radial-gradient(circle_at_center,rgba(2,151,222,0.18)_0%,#11161b_58%,#02070a_100%)]"
                  : "border-white/[0.08] bg-[radial-gradient(circle_at_center,rgba(26,33,40,0.72)_0%,#0e1318_58%,#02070a_100%)]",
          )}
        />

        {/* Sapphire optical top-left crystal reflection */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[12px] rounded-full bg-[radial-gradient(66%_42%_at_34%_14%,rgba(255,255,255,0.085),transparent_72%)]"
        />

        {/* Precision SVG Instrument Dial: Wayfinder Ticks + Glowing Vector Ring + GSAP Vector Beam */}
        <svg
          viewBox={`0 0 ${OUTER_SIZE} ${OUTER_SIZE}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
        >
          <defs>
            <filter id={`${uid}-glow`} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* 60-division machined Wayfinder bezel graduations */}
          <g>
            {BEZEL_TICKS.map((tick) => {
              const diff = Math.abs(((tick.deg - compassDeg + 540) % 360) - 180);
              const lit = showVectorArc && diff <= 26 ? 1 - diff / 26 : 0;
              const isNorthIndex = tick.deg === 0;
              const stroke =
                lit > 0.05
                  ? accentHex
                  : isNorthIndex
                    ? locked
                      ? STOP_RED
                      : online
                        ? CANTALOUPE_EMBER
                        : "rgba(255,255,255,0.28)"
                    : tick.major
                      ? "rgba(255,255,255,0.34)"
                      : tick.mid
                        ? "rgba(255,255,255,0.20)"
                        : "rgba(255,255,255,0.10)";
              const strokeOpacity =
                lit > 0.05
                  ? Number((0.4 + lit * 0.6).toFixed(2))
                  : isNorthIndex
                    ? 0.95
                    : 1;
              return (
                <line
                  key={tick.deg}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  stroke={stroke}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={isNorthIndex ? 2.2 : tick.major ? 1.5 : tick.mid ? 1.15 : 0.85}
                  strokeLinecap="round"
                />
              );
            })}
          </g>

          {/* Recessed perimeter vector track */}
          <circle
            cx={PAD_CENTER}
            cy={PAD_CENTER}
            r={VECTOR_RING_RADIUS}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={2}
          />

          {/* 50% precision range ring */}
          <circle
            cx={PAD_CENTER}
            cy={PAD_CENTER}
            r={56}
            fill="none"
            stroke="rgba(255,255,255,0.09)"
            strokeWidth={1}
            strokeDasharray="2.5 5.5"
          />

          {/* 10% deadzone center detent ring */}
          <circle
            cx={PAD_CENTER}
            cy={PAD_CENTER}
            r={14}
            fill="none"
            stroke={activeDragging ? accentHex : "rgba(255,255,255,0.14)"}
            strokeOpacity={activeDragging ? 0.45 : 1}
            strokeWidth={1}
          />

          {/* Split optical crosshairs (clean gap around center detent & cardinals) */}
          <g stroke="rgba(255,255,255,0.075)" strokeWidth={1}>
            <line x1={PAD_CENTER} y1={38} x2={PAD_CENTER} y2={102} />
            <line x1={PAD_CENTER} y1={134} x2={PAD_CENTER} y2={198} />
            <line x1={38} y1={PAD_CENTER} x2={102} y2={PAD_CENTER} />
            <line x1={134} y1={PAD_CENTER} x2={198} y2={PAD_CENTER} />
          </g>

          {/* Locked perimeter warning ring */}
          {locked && (
            <circle
              cx={PAD_CENTER}
              cy={PAD_CENTER}
              r={VECTOR_RING_RADIUS}
              fill="none"
              stroke={STOP_RED}
              strokeOpacity={0.55}
              strokeWidth={2}
              strokeDasharray="8 6"
            />
          )}

          {/* Dynamic Glowing Precision Vector Ring (Pyro Blue / Cantaloupe Ember) */}
          {showVectorArc && (
            <g>
              <circle
                cx={PAD_CENTER}
                cy={PAD_CENTER}
                r={VECTOR_RING_RADIUS}
                fill="none"
                stroke={accentHex}
                strokeWidth={5.5}
                strokeOpacity={0.38}
                strokeLinecap="round"
                strokeDasharray={`${arcLen.toFixed(2)} ${VECTOR_RING_CIRC.toFixed(2)}`}
                transform={`rotate(${arcStartDeg.toFixed(2)} ${PAD_CENTER} ${PAD_CENTER})`}
                filter={`url(#${uid}-glow)`}
              />
              <circle
                cx={PAD_CENTER}
                cy={PAD_CENTER}
                r={VECTOR_RING_RADIUS}
                fill="none"
                stroke={accentHex}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeDasharray={`${arcLen.toFixed(2)} ${VECTOR_RING_CIRC.toFixed(2)}`}
                transform={`rotate(${arcStartDeg.toFixed(2)} ${PAD_CENTER} ${PAD_CENTER})`}
              />
              {/* Precision bearing indicator jewel */}
              <circle
                cx={pipX}
                cy={pipY}
                r={3.5}
                fill={accentHex}
                filter={`url(#${uid}-glow)`}
              />
              <circle cx={pipX} cy={pipY} r={1.4} fill="#02070A" />
            </g>
          )}

          {/* Mechanical center detent settle pulse (GSAP-driven on thumb release) */}
          <circle
            ref={detentPulseRef}
            cx={PAD_CENTER}
            cy={PAD_CENTER}
            r={12}
            opacity={0}
            fill="none"
            stroke={accentHex}
            strokeWidth={1.6}
          />

          {/* GSAP-synchronized live vector tether beam (tracks thumb smoothly through elastic recoil) */}
          <g ref={vectorGroupRef} opacity={0}>
            <line
              ref={vectorGlowRef}
              x1={PAD_CENTER}
              y1={PAD_CENTER}
              x2={PAD_CENTER}
              y2={PAD_CENTER}
              stroke={accentHex}
              strokeOpacity={0.38}
              strokeWidth={6}
              strokeLinecap="round"
              filter={`url(#${uid}-glow)`}
            />
            <line
              ref={vectorLineRef}
              x1={PAD_CENTER}
              y1={PAD_CENTER}
              x2={PAD_CENTER}
              y2={PAD_CENTER}
              stroke={accentHex}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <circle cx={PAD_CENTER} cy={PAD_CENTER} r={3} fill={accentHex} />
          </g>
        </svg>

        {/* Directional Axis Chevrons */}
        <ChevronUp
          className={cn(
            "pointer-events-none absolute left-1/2 top-[21px] size-4 -translate-x-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.thr > 0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3",
          )}
        />
        <ChevronDown
          className={cn(
            "pointer-events-none absolute bottom-[21px] left-1/2 size-4 -translate-x-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.thr < -0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3",
          )}
        />
        <ChevronLeft
          className={cn(
            "pointer-events-none absolute left-[21px] top-1/2 size-4 -translate-y-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.str < -0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3",
          )}
        />
        <ChevronRight
          className={cn(
            "pointer-events-none absolute right-[21px] top-1/2 size-4 -translate-y-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.str > 0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3",
          )}
        />

        {/* CNC Anodized + Liquid Glass Thumb Puck (transform owned exclusively by GSAP) */}
        <div
          ref={puckRef}
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            marginLeft: -(KNOB_SIZE / 2),
            marginTop: -(KNOB_SIZE / 2),
          }}
          className={cn(
            "pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border-[1.5px] backdrop-blur-xl will-change-transform",
            "transition-[border-color,box-shadow,background-color] duration-150 motion-reduce:transition-none",
            locked
              ? "border-estop bg-[radial-gradient(circle_at_35%_28%,rgba(229,72,77,0.42),rgba(28,12,14,0.92)_72%)] text-white shadow-[0_12px_28px_-6px_rgba(229,72,77,0.65),inset_0_1px_1px_rgba(255,255,255,0.28)]"
              : activeDragging && isHotAccent
                ? "border-ember bg-[radial-gradient(circle_at_35%_25%,rgba(255,255,255,0.22),rgba(252,115,77,0.28)_38%,rgba(14,18,22,0.90)_86%)] shadow-[0_14px_30px_-6px_rgba(252,115,77,0.68),inset_0_1px_1.5px_rgba(255,255,255,0.38),inset_0_-2px_6px_rgba(0,0,0,0.75)]"
                : activeDragging
                  ? "border-brand bg-[radial-gradient(circle_at_35%_25%,rgba(255,255,255,0.22),rgba(2,151,222,0.28)_38%,rgba(14,18,22,0.90)_86%)] shadow-[0_14px_30px_-6px_rgba(2,151,222,0.68),inset_0_1px_1.5px_rgba(255,255,255,0.38),inset_0_-2px_6px_rgba(0,0,0,0.75)]"
                  : "border-white/30 bg-[radial-gradient(circle_at_35%_24%,rgba(255,255,255,0.22),rgba(34,42,50,0.82)_44%,rgba(10,14,18,0.94)_92%)] shadow-[0_14px_28px_-6px_rgba(0,0,0,0.92),inset_0_1px_1.5px_rgba(255,255,255,0.32),inset_0_-2px_6px_rgba(0,0,0,0.82)]",
          )}
        >
          {/* Machined thumb indent dish */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[7px] rounded-full border border-white/[0.14] shadow-[inset_0_3px_8px_rgba(0,0,0,0.7),inset_0_-1px_0_rgba(255,255,255,0.14)]"
          />
          {/* Micro-knurled tactile track */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[14px] rounded-full border border-dashed border-white/[0.11]"
          />

          {/* Center optical core jewel */}
          {locked ? (
            <OctagonX className="relative z-10 size-6 text-white" strokeWidth={2.2} />
          ) : (
            <div
              className={cn(
                "relative z-10 flex size-4 items-center justify-center rounded-full border transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                activeDragging && isHotAccent
                  ? "border-ember/90 bg-ember shadow-[0_0_14px_rgba(252,115,77,0.9)]"
                  : activeDragging
                    ? "border-brand/90 bg-brand shadow-[0_0_14px_rgba(2,151,222,0.9)]"
                    : "border-white/30 bg-white/85 shadow-[0_0_10px_rgba(2,151,222,0.45)]",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  activeDragging ? "bg-app" : "bg-surface/65",
                )}
              />
            </div>
          )}
        </div>
      </div>

      {/* Precision Throttle & Steer Telemetry Readouts */}
      <div className="grid w-full grid-cols-2 gap-2">
        <div className="apple-metric-tile px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.10em] text-ink-3">Throttle</span>
            <span
              className={cn(
                "tabular font-mono text-[14px] font-bold",
                locked
                  ? "text-alert"
                  : activeReadout.thr !== 0
                    ? isHotAccent || Math.abs(activeReadout.thr) >= 0.85
                      ? "text-ember"
                      : "text-brand"
                    : "text-ink",
              )}
            >
              {signedPct(activeReadout.thr)}
            </span>
          </div>
          <div className="relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-app/90 ring-1 ring-inset ring-white/[0.07]">
            <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/25" />
            <div
              style={{
                width: `${(thrAbsPct / 2).toFixed(1)}%`,
                left: activeReadout.thr >= 0 ? "50%" : `${(50 - thrAbsPct / 2).toFixed(1)}%`,
              }}
              className={cn(
                "absolute inset-y-0 rounded-full",
                locked
                  ? "bg-estop"
                  : isHotAccent || Math.abs(activeReadout.thr) >= 0.85
                    ? "bg-ember"
                    : "bg-brand",
              )}
            />
          </div>
        </div>

        <div className="apple-metric-tile px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.10em] text-ink-3">Steer</span>
            <span
              className={cn(
                "tabular font-mono text-[14px] font-bold",
                locked
                  ? "text-alert"
                  : activeReadout.str !== 0
                    ? isMaxCap
                      ? "text-ember"
                      : "text-brand"
                    : "text-ink",
              )}
            >
              {signedPct(activeReadout.str)}
            </span>
          </div>
          <div className="relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-app/90 ring-1 ring-inset ring-white/[0.07]">
            <div aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/25" />
            <div
              style={{
                width: `${(strAbsPct / 2).toFixed(1)}%`,
                left: activeReadout.str >= 0 ? "50%" : `${(50 - strAbsPct / 2).toFixed(1)}%`,
              }}
              className={cn(
                "absolute inset-y-0 rounded-full",
                locked ? "bg-estop" : isMaxCap ? "bg-ember" : "bg-brand",
              )}
            />
          </div>
        </div>
      </div>

      {/* Live vector status line */}
      <p
        className={cn(
          "tabular text-center font-mono text-[11px] font-semibold tracking-[0.04em]",
          locked
            ? "text-alert"
            : activeDragging
              ? isHotAccent
                ? "text-ember"
                : "text-brand"
              : "text-ink-2",
        )}
      >
        {locked
          ? "E-STOP ENGAGED · CONTROLS LOCKED"
          : !online
            ? "OFFLINE · CONNECT TO ARDUINO UNO Q"
            : activeDragging
              ? `THR ${signedPct(activeReadout.thr)} · STR ${signedPct(activeReadout.str)} · HDG ${String(Math.round(compassDeg)).padStart(3, "0")}° · CAP ${Math.round(activeSpeed * 100)}%`
              : "HOLD & DRAG TO DRIVE · SPACE TO STOP"}
      </p>

      {/* Tactile Anodized Speed-Cap Selector: Slow 30% / Normal 50% / Fast 80% / Max 100% */}
      <div className="w-full space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-3">Speed Cap</span>
          <span
            className={cn(
              "tabular font-mono text-[11px] font-semibold",
              !online ? "text-ink-3" : isMaxCap ? "text-ember" : "text-brand",
            )}
          >
            {Math.round(activeSpeed * 100)}% LIMIT
          </span>
        </div>

        <div
          role="group"
          aria-label="Speed cap presets"
          className="grid w-full grid-cols-4 gap-1 rounded-[16px] border border-white/[0.11] bg-app/90 p-1 shadow-[inset_0_2px_6px_rgba(0,0,0,0.82)]"
        >
          {SPEED_PRESETS.map((opt) => {
            const active = Math.abs(activeSpeed - opt.limit) < 0.08;
            const isOverdrive = opt.limit >= 1.0;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!online}
                aria-pressed={active}
                onClick={() => selectSpeed(opt.limit)}
                className={cn(
                  "press tabular flex flex-col items-center justify-center gap-0.5 rounded-[12px] px-1.5 py-2 text-center disabled:cursor-not-allowed disabled:opacity-40",
                  active
                    ? isOverdrive
                      ? "bg-ember text-on-ink shadow-[0_6px_18px_-4px_rgba(252,115,77,0.62),inset_0_1px_0_rgba(255,255,255,0.34)]"
                      : "bg-brand text-on-brand shadow-[0_6px_18px_-4px_rgba(2,151,222,0.62),inset_0_1px_0_rgba(255,255,255,0.34)]"
                    : "border border-transparent bg-white/[0.02] text-ink-2 hover:border-white/[0.12] hover:bg-white/[0.07] hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mb-0.5 h-[2px] w-4 rounded-full",
                    active
                      ? isOverdrive
                        ? "bg-on-ink/55"
                        : "bg-on-brand/55"
                      : "bg-white/[0.14]",
                  )}
                />
                <span className="text-[11px] font-bold leading-none tracking-[-0.01em]">{opt.label}</span>
                <span className="font-mono text-[10px] font-semibold leading-none opacity-85">{opt.pct}</span>
              </button>
            );
          })}
        </div>
      </div>

      {onEstop && !locked && (
        <button
          type="button"
          onClick={() => {
            stopNow();
            onEstop();
          }}
          className="press flex h-10 w-full items-center justify-center gap-2 rounded-full border border-white/20 bg-estop text-[12px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_26px_-8px_rgba(229,72,77,0.68),inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-2px_4px_rgba(90,10,14,0.45)] hover:brightness-110"
        >
          <OctagonX className="size-4" strokeWidth={2.3} /> Instant Brake / E-STOP
        </button>
      )}
    </div>
  );
}
