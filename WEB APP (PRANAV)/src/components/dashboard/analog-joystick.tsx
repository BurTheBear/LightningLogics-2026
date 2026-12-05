"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import gsap from "gsap";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, OctagonX } from "lucide-react";
import {
  LiquidGlassPill,
  LiquidSegmentedControl,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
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
  const vectorCoreRef = useRef<SVGLineElement | null>(null);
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
    if (vectorCoreRef.current) {
      vectorCoreRef.current.setAttribute("x2", x2);
      vectorCoreRef.current.setAttribute("y2", y2);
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
    const scaleDelta = Math.abs(visualPosRef.current.scale - 1);
    if (reducedMotionRef.current || (dist <= 1.5 && scaleDelta <= 0.005)) {
      snapVisualCenter();
      return;
    }
    killVisualTweens();
    springTweenRef.current = gsap.to(visualPosRef.current, {
      x: 0,
      y: 0,
      scale: 1,
      duration: dist <= 1.5 ? 0.2 : 0.72,
      ease: dist <= 1.5 ? "power2.out" : "elastic.out(1.12, 0.42)",
      onUpdate: syncVisualDom,
      onComplete: () => {
        visualPosRef.current = { x: 0, y: 0, scale: 1 };
        syncVisualDom();
        springTweenRef.current = null;
      },
    });
    const pulse = detentPulseRef.current;
    if (pulse && dist > 4) {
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
      const targetScale = reducedMotionRef.current ? 1 : 1.05;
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

  const thrPosRatio = activeReadout.thr > 0 ? Math.min(1, activeReadout.thr) : 0;
  const thrNegRatio = activeReadout.thr < 0 ? Math.min(1, -activeReadout.thr) : 0;
  const strPosRatio = activeReadout.str > 0 ? Math.min(1, activeReadout.str) : 0;
  const strNegRatio = activeReadout.str < 0 ? Math.min(1, -activeReadout.str) : 0;

  const leftDrive = Math.max(-1, Math.min(1, activeReadout.thr + activeReadout.str)) * activeSpeed;
  const rightDrive = Math.max(-1, Math.min(1, activeReadout.thr - activeReadout.str)) * activeSpeed;

  const activeSpeedId = (SPEED_PRESETS.find((opt) => Math.abs(activeSpeed - opt.limit) < 0.08)?.id ??
    "") as SpeedPreset["id"];

  const speedOptions = useMemo<ReadonlyArray<LiquidSegmentOption<SpeedPreset["id"]>>>(
    () =>
      SPEED_PRESETS.map((opt) => ({
        value: opt.id,
        disabled: !online,
        tone: opt.limit >= 1.0 ? "ember" : "brand",
        label: (
          <span className="flex flex-col items-center py-0.5 leading-none tabular-nums">
            <span className="text-[11px] font-bold tracking-[-0.01em]">{opt.label}</span>
            <span className="mt-1 font-mono text-[10px] font-semibold">{opt.pct}</span>
          </span>
        ),
      })),
    [online],
  );

  const thrHot = isHotAccent || Math.abs(activeReadout.thr) >= 0.85;

  return (
    <div
      ref={cardRef}
      data-specular=""
      onPointerMove={handleCardPointerMove}
      className={cn(
        "lg-panel relative flex flex-col items-center gap-4 p-5",
        locked && "border-estop/45",
      )}
    >
      {/* Crisp top light catch rim */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-10 top-0 h-px transition-colors duration-200 motion-reduce:transition-none",
          locked
            ? "bg-gradient-to-r from-transparent via-estop/80 to-transparent"
            : activeDragging && isHotAccent
              ? "bg-gradient-to-r from-transparent via-ember/75 to-transparent"
              : activeDragging
                ? "bg-gradient-to-r from-transparent via-brand/75 to-transparent"
                : "bg-gradient-to-r from-transparent via-white/22 to-transparent",
        )}
      />

      {/* Instrument Header */}
      <div className="flex w-full items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[16px] font-bold tracking-[-0.02em] text-ink">Drive Controller</h3>
          <p className="text-[12px] text-ink-2">Drag joystick or use WASD · release to stop instantly</p>
        </div>
        <LiquidGlassPill
          tone={wsConnected && isReady ? "ok" : locked ? "alert" : "neutral"}
          dot
          pulse={wsConnected && isReady && !reducedMotion}
          size="xs"
          className={cn(
            "shrink-0 font-mono text-[10.5px] font-semibold tracking-[0.04em] tabular-nums",
            !online && !locked && "text-ink-2",
          )}
        >
          {locked ? "LOCKED" : useRelay && online ? "RELAY WS" : wsConnected ? "ZERO-LAG WS" : online ? "HTTP" : "OFFLINE"}
        </LiquidGlassPill>
      </div>

      {/* Sculpted Obsidian Well × iOS 26 Liquid Glass Analog Joystick */}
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
        {/* Clean single machined bezel ring with specular top light catch */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 rounded-full border transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none",
            "bg-[linear-gradient(160deg,#1d232a_0%,#0f1419_52%,#05090d_100%)]",
            locked
              ? "border-estop/55 shadow-[0_18px_38px_-16px_rgba(229,72,77,0.45),inset_0_1px_0_rgba(255,255,255,0.20)]"
              : activeDragging && isHotAccent
                ? "border-ember/55 shadow-[0_22px_44px_-14px_rgba(252,115,77,0.40),inset_0_1px_0_rgba(255,255,255,0.22)]"
                : activeDragging
                  ? "border-brand/55 shadow-[0_22px_44px_-14px_rgba(2,151,222,0.44),inset_0_1px_0_rgba(255,255,255,0.22)]"
                  : "border-white/[0.11] shadow-[0_20px_42px_-20px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.18)]",
          )}
        />

        {/* Whisper-quiet brushed radial specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[1px] rounded-full bg-[conic-gradient(from_215deg,rgba(255,255,255,0.075)_0deg,transparent_54deg,rgba(255,255,255,0.025)_140deg,transparent_215deg,rgba(255,255,255,0.07)_300deg,transparent_360deg)]"
        />

        {/* Recessed Radial Obsidian Glass Well */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-[10px] rounded-full border transition-[border-color,background-image] duration-200 motion-reduce:transition-none",
            "shadow-[inset_0_10px_26px_rgba(0,0,0,0.92),inset_0_1px_2px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.10)]",
            locked
              ? "border-estop/45 bg-[radial-gradient(circle_at_50%_46%,rgba(229,72,77,0.22)_0%,#0e1216_58%,#02070a_100%)]"
              : activeDragging && isHotAccent
                ? "border-ember/38 bg-[radial-gradient(circle_at_50%_46%,rgba(252,115,77,0.20)_0%,#0e1318_58%,#02070a_100%)]"
                : activeDragging
                  ? "border-brand/40 bg-[radial-gradient(circle_at_50%_46%,rgba(2,151,222,0.22)_0%,#0d141a_58%,#02070a_100%)]"
                  : "border-white/[0.06] bg-[radial-gradient(circle_at_50%_45%,rgba(20,28,36,0.72)_0%,#0a1015_58%,#02070a_100%)]",
          )}
        />

        {/* Subtle sapphire upper-lens crescent reflection */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[11px] rounded-full bg-[radial-gradient(64%_38%_at_34%_14%,rgba(255,255,255,0.07),transparent_72%)]"
        />

        {/* Precision SVG Instrument Dial: Whisper-Quiet Bezel Ticks + Glowing Pyro Blue Thrust Beam */}
        <svg
          viewBox={`0 0 ${OUTER_SIZE} ${OUTER_SIZE}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
        >
          <defs>
            <filter id={`${uid}-glow`} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* 60-division Wayfinder bezel graduations (~35% quieter at rest so thrust beam & dome pop) */}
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
                        : "rgba(255,255,255,0.18)"
                    : tick.major
                      ? "rgba(255,255,255,0.21)"
                      : tick.mid
                        ? "rgba(255,255,255,0.12)"
                        : "rgba(255,255,255,0.06)";
              const strokeOpacity =
                lit > 0.05
                  ? Number((0.42 + lit * 0.58).toFixed(2))
                  : isNorthIndex
                    ? 0.65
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
                  strokeWidth={isNorthIndex ? 2.1 : tick.major ? 1.4 : tick.mid ? 1.1 : 0.8}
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
            stroke="rgba(255,255,255,0.05)"
            strokeWidth={1.75}
          />

          {/* 50% precision range ring */}
          <circle
            cx={PAD_CENTER}
            cy={PAD_CENTER}
            r={56}
            fill="none"
            stroke="rgba(255,255,255,0.055)"
            strokeWidth={1}
            strokeDasharray="2.5 6"
          />

          {/* 10% deadzone center detent ring */}
          <circle
            cx={PAD_CENTER}
            cy={PAD_CENTER}
            r={14}
            fill="none"
            stroke={activeDragging ? accentHex : "rgba(255,255,255,0.09)"}
            strokeOpacity={activeDragging ? 0.5 : 1}
            strokeWidth={1}
          />

          {/* Split optical crosshairs (~35% softer at rest) */}
          <g stroke="rgba(255,255,255,0.045)" strokeWidth={1}>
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
                strokeOpacity={0.42}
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

          {/* GSAP-synchronized glowing Pyro Blue vector thrust beam */}
          <g ref={vectorGroupRef} opacity={0}>
            <line
              ref={vectorGlowRef}
              x1={PAD_CENTER}
              y1={PAD_CENTER}
              x2={PAD_CENTER}
              y2={PAD_CENTER}
              stroke={accentHex}
              strokeOpacity={0.44}
              strokeWidth={7}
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
              strokeWidth={2.8}
              strokeLinecap="round"
            />
            <line
              ref={vectorCoreRef}
              x1={PAD_CENTER}
              y1={PAD_CENTER}
              x2={PAD_CENTER}
              y2={PAD_CENTER}
              stroke="#ffffff"
              strokeOpacity={0.55}
              strokeWidth={0.9}
              strokeLinecap="round"
            />
            <circle cx={PAD_CENTER} cy={PAD_CENTER} r={3.4} fill={accentHex} filter={`url(#${uid}-glow)`} />
            <circle cx={PAD_CENTER} cy={PAD_CENTER} r={1.3} fill="#ffffff" fillOpacity={0.85} />
          </g>
        </svg>

        {/* Directional Axis Chevrons (quiet at rest, luminous when driving) */}
        <ChevronUp
          className={cn(
            "pointer-events-none absolute left-1/2 top-[21px] size-4 -translate-x-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.thr > 0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3/60",
          )}
        />
        <ChevronDown
          className={cn(
            "pointer-events-none absolute bottom-[21px] left-1/2 size-4 -translate-x-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.thr < -0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3/60",
          )}
        />
        <ChevronLeft
          className={cn(
            "pointer-events-none absolute left-[21px] top-1/2 size-4 -translate-y-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.str < -0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3/60",
          )}
        />
        <ChevronRight
          className={cn(
            "pointer-events-none absolute right-[21px] top-1/2 size-4 -translate-y-1/2 transition-colors duration-150 motion-reduce:transition-none",
            activeReadout.str > 0.2 ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-3/60",
          )}
        />

        {/* Sculpted Liquid Glass Refractive Thumb Puck (transform owned exclusively by GSAP) */}
        <div
          ref={puckRef}
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            marginLeft: -(KNOB_SIZE / 2),
            marginTop: -(KNOB_SIZE / 2),
          }}
          className={cn(
            "pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border-[1.5px] backdrop-blur-lg will-change-transform",
            "transition-[border-color,box-shadow,background-color] duration-150 motion-reduce:transition-none",
            locked
              ? "border-estop bg-[radial-gradient(circle_at_35%_26%,rgba(255,255,255,0.28)_0%,rgba(229,72,77,0.44)_36%,rgba(32,12,14,0.84)_84%)] text-white shadow-[0_12px_28px_-6px_rgba(229,72,77,0.68),inset_0_1.5px_1.5px_rgba(255,255,255,0.42)]"
              : activeDragging && isHotAccent
                ? "border-[#ffa182]/85 bg-[radial-gradient(circle_at_34%_24%,rgba(255,255,255,0.40)_0%,rgba(252,115,77,0.34)_38%,rgba(32,16,14,0.64)_74%,rgba(16,8,8,0.80)_100%)] shadow-[0_16px_32px_-6px_rgba(252,115,77,0.68),0_0_20px_-4px_rgba(252,115,77,0.46),inset_0_1.5px_2px_rgba(255,255,255,0.72),inset_0_-3px_8px_rgba(36,10,6,0.70)]"
                : activeDragging
                  ? "border-[#5cc8fa]/85 bg-[radial-gradient(circle_at_34%_24%,rgba(255,255,255,0.42)_0%,rgba(2,151,222,0.34)_38%,rgba(10,24,36,0.62)_74%,rgba(4,12,20,0.78)_100%)] shadow-[0_16px_32px_-6px_rgba(2,151,222,0.68),0_0_20px_-4px_rgba(2,151,222,0.46),inset_0_1.5px_2px_rgba(255,255,255,0.74),inset_0_-3px_8px_rgba(2,18,30,0.70)]"
                  : "border-white/35 bg-[radial-gradient(circle_at_34%_24%,rgba(255,255,255,0.34)_0%,rgba(190,224,244,0.14)_30%,rgba(24,36,46,0.56)_66%,rgba(8,14,20,0.76)_100%)] shadow-[0_14px_28px_-6px_rgba(0,0,0,0.88),inset_0_1.5px_2px_rgba(255,255,255,0.62),inset_0_-3px_8px_rgba(2,7,10,0.68),inset_0_0_0_1px_rgba(255,255,255,0.10)]",
          )}
        >
          {/* Outer concentric optical specular rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[3px] rounded-full border border-white/25 [mask-image:linear-gradient(160deg,black_0%,rgba(0,0,0,0.22)_48%,black_100%)]"
          />
          {/* Soft upper curved optical dome sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[10px] top-[5px] h-[22px] rounded-full bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,255,255,0.52)_0%,rgba(255,255,255,0.12)_55%,transparent_100%)]"
          />
          {/* Bottom refractive caustic bounce tint */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-[5px] rounded-full transition-opacity duration-150 motion-reduce:transition-none",
              locked
                ? "bg-[radial-gradient(60%_32%_at_50%_100%,rgba(229,72,77,0.34),transparent_80%)]"
                : activeDragging && isHotAccent
                  ? "bg-[radial-gradient(60%_32%_at_50%_100%,rgba(252,115,77,0.38),transparent_80%)]"
                  : "bg-[radial-gradient(60%_32%_at_50%_100%,rgba(2,151,222,0.30),transparent_80%)]",
            )}
          />
          {/* Inner concave thumb dish with concentric glass edge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[9px] rounded-full border border-white/[0.20] bg-[radial-gradient(circle_at_50%_62%,rgba(255,255,255,0.08),transparent_65%)] shadow-[inset_0_3px_7px_rgba(0,0,0,0.52),inset_0_-1px_1px_rgba(255,255,255,0.28)]"
          />

          {/* Center optical core jewel */}
          {locked ? (
            <OctagonX className="relative z-10 size-6 text-white" strokeWidth={2.2} />
          ) : (
            <div
              className={cn(
                "relative z-10 flex size-4 items-center justify-center rounded-full border transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none",
                activeDragging && isHotAccent
                  ? "border-white/75 bg-ember shadow-[0_0_14px_rgba(252,115,77,0.95)]"
                  : activeDragging
                    ? "border-white/75 bg-brand shadow-[0_0_14px_rgba(2,151,222,0.95)]"
                    : "border-white/45 bg-white/90 shadow-[0_0_12px_rgba(2,151,222,0.50)]",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  activeDragging ? "bg-white" : "bg-surface/65",
                )}
              />
            </div>
          )}
        </div>
      </div>

      {/* Live Throttle, Steer & Differential L / R Telemetry */}
      <div className="w-full space-y-2">
        <div className="grid w-full grid-cols-2 gap-2">
          <div className="lg-well px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.10em] text-ink-2">
                THR
              </span>
              <span
                className={cn(
                  "font-mono text-[14px] font-bold tabular-nums",
                  locked
                    ? "text-[#ff8a8e]"
                    : activeReadout.thr !== 0
                      ? thrHot
                        ? "text-ember"
                        : "text-brand"
                      : "text-ink",
                )}
              >
                {signedPct(activeReadout.thr)}
              </span>
            </div>
            <div className="relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-app/90 ring-1 ring-inset ring-white/[0.08]">
              <div aria-hidden="true" className="absolute inset-y-0 left-1/2 z-10 w-px -translate-x-1/2 bg-white/30" />
              <div
                style={{
                  transform: `scaleX(${thrNegRatio.toFixed(3)})`,
                  opacity: thrNegRatio > 0 ? 1 : 0,
                }}
                className={cn(
                  "absolute inset-y-0 left-0 w-1/2 origin-right rounded-l-full will-change-transform transition-[transform,opacity] duration-75 ease-out motion-reduce:transition-none",
                  locked ? "bg-estop" : thrHot ? "bg-ember" : "bg-brand",
                )}
              />
              <div
                style={{
                  transform: `scaleX(${thrPosRatio.toFixed(3)})`,
                  opacity: thrPosRatio > 0 ? 1 : 0,
                }}
                className={cn(
                  "absolute inset-y-0 left-1/2 w-1/2 origin-left rounded-r-full will-change-transform transition-[transform,opacity] duration-75 ease-out motion-reduce:transition-none",
                  locked ? "bg-estop" : thrHot ? "bg-ember" : "bg-brand",
                )}
              />
            </div>
          </div>

          <div className="lg-well px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.10em] text-ink-2">
                STR
              </span>
              <span
                className={cn(
                  "font-mono text-[14px] font-bold tabular-nums",
                  locked
                    ? "text-[#ff8a8e]"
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
            <div className="relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-app/90 ring-1 ring-inset ring-white/[0.08]">
              <div aria-hidden="true" className="absolute inset-y-0 left-1/2 z-10 w-px -translate-x-1/2 bg-white/30" />
              <div
                style={{
                  transform: `scaleX(${strNegRatio.toFixed(3)})`,
                  opacity: strNegRatio > 0 ? 1 : 0,
                }}
                className={cn(
                  "absolute inset-y-0 left-0 w-1/2 origin-right rounded-l-full will-change-transform transition-[transform,opacity] duration-75 ease-out motion-reduce:transition-none",
                  locked ? "bg-estop" : isMaxCap ? "bg-ember" : "bg-brand",
                )}
              />
              <div
                style={{
                  transform: `scaleX(${strPosRatio.toFixed(3)})`,
                  opacity: strPosRatio > 0 ? 1 : 0,
                }}
                className={cn(
                  "absolute inset-y-0 left-1/2 w-1/2 origin-left rounded-r-full will-change-transform transition-[transform,opacity] duration-75 ease-out motion-reduce:transition-none",
                  locked ? "bg-estop" : isMaxCap ? "bg-ember" : "bg-brand",
                )}
              />
            </div>
          </div>
        </div>

        {/* Differential L / R mix & vector status readout */}
        <div className="lg-well flex items-center justify-between gap-2 px-3 py-1.5 font-mono text-[11px] tabular-nums">
          {locked ? (
            <span className="w-full text-center font-semibold tracking-[0.04em] text-[#ff8a8e]">
              E-STOP ENGAGED · CONTROLS LOCKED
            </span>
          ) : !online ? (
            <span className="w-full text-center font-semibold tracking-[0.04em] text-ink-2">
              OFFLINE · CONNECT TO ARDUINO UNO Q
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-ink-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-ink-3">L / R</span>
                <span
                  className={cn(
                    "font-semibold",
                    activeDragging ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink",
                  )}
                >
                  {signedPct(leftDrive)} / {signedPct(rightDrive)}
                </span>
              </span>
              <span
                className={cn(
                  "font-semibold tracking-[0.04em]",
                  activeDragging ? (isHotAccent ? "text-ember" : "text-brand") : "text-ink-2",
                )}
              >
                {activeDragging
                  ? `HDG ${String(Math.round(compassDeg)).padStart(3, "0")}° · CAP ${Math.round(activeSpeed * 100)}%`
                  : "WASD · SPACE STOP"}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Gliding iOS 26 Liquid Glass Speed-Cap Selector: Slow 30% / Normal 50% / Fast 80% / Max 100% */}
      <div className="w-full space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.09em] text-ink-2">Speed Cap</span>
          <span
            className={cn(
              "font-mono text-[11px] font-semibold tabular-nums",
              !online ? "text-ink-3" : isMaxCap ? "text-ember" : "text-brand",
            )}
          >
            {Math.round(activeSpeed * 100)}% LIMIT
          </span>
        </div>

        <LiquidSegmentedControl
          value={activeSpeedId}
          onValueChange={(id) => {
            const preset = SPEED_PRESETS.find((opt) => opt.id === id);
            if (preset) selectSpeed(preset.limit);
          }}
          options={speedOptions}
          ariaLabel="Speed cap presets"
          size="xs"
          fullWidth
          className={cn(!online && "opacity-55")}
        />
      </div>

      {onEstop && !locked && (
        <button
          type="button"
          onClick={() => {
            stopNow();
            onEstop();
          }}
          className="press flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/20 bg-gradient-to-b from-[#d9363c] to-[#be272d] text-[12px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_24px_-8px_rgba(217,54,60,0.68),inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-2px_4px_rgba(82,8,12,0.45)] hover:brightness-110"
        >
          <OctagonX className="size-4" strokeWidth={2.3} /> Instant Brake / E-STOP
        </button>
      )}
    </div>
  );
}
