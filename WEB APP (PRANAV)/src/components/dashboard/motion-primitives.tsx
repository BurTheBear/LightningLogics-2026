"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import gsap from "gsap";
import { cn } from "@/lib/utils";

export const SPRING_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
export const SHEET_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
export const BOUNCE_EASE = "cubic-bezier(0.22, 1.18, 0.36, 1)";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  if (typeof mql.addEventListener === "function") {
    mql.addEventListener("change", onStoreChange);
    return () => mql.removeEventListener("change", onStoreChange);
  }
  mql.addListener(onStoreChange);
  return () => mql.removeListener(onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

/**
 * Hydration-safe reduced-motion subscription backed by useSyncExternalStore.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
}

function isFinePointer(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(FINE_POINTER_QUERY).matches;
}

interface PointerGlowState {
  rafId: number;
  lastMs: number;
  initialized: boolean;
  curX: number;
  curY: number;
  curO: number;
  targetX: number;
  targetY: number;
  targetO: number;
  targetEl: HTMLElement | null;
}

/**
 * Smoothly updates Liquid Glass specular variables (--lx, --ly, --lo) via rAF
 * on fine-pointer devices only, fading --lo cleanly back to 0 on pointer leave.
 */
export function usePointerGlow<T extends HTMLElement = HTMLDivElement>(enabled = true) {
  const elRef = useRef<T | null>(null);
  const reducedMotion = useReducedMotion();
  const stateRef = useRef<PointerGlowState>({
    rafId: 0,
    lastMs: 0,
    initialized: false,
    curX: 50,
    curY: 50,
    curO: 0,
    targetX: 50,
    targetY: 50,
    targetO: 0,
    targetEl: null,
  });

  const stepRef = useRef<(nowMs: number) => void>(() => {});

  const setRef = useCallback((node: T | null) => {
    elRef.current = node;
  }, []);

  useEffect(() => {
    const step = (nowMs: number) => {
      const s = stateRef.current;
      s.rafId = 0;

      const el = elRef.current ?? s.targetEl;
      if (!el) return;

      if (document.hidden) {
        s.targetO = 0;
        s.curO = 0;
        el.style.setProperty("--lo", "0");
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - s.lastMs) / 1000));
      s.lastMs = nowMs;

      const kp = 1 - Math.exp(-16 * dt);
      const ko = 1 - Math.exp(-(s.targetO > s.curO ? 14 : 10) * dt);

      s.curX += (s.targetX - s.curX) * kp;
      s.curY += (s.targetY - s.curY) * kp;
      s.curO += (s.targetO - s.curO) * ko;

      const settled =
        Math.abs(s.targetX - s.curX) < 0.08 &&
        Math.abs(s.targetY - s.curY) < 0.08 &&
        Math.abs(s.targetO - s.curO) < 0.005;

      if (settled) {
        s.curX = s.targetX;
        s.curY = s.targetY;
        s.curO = s.targetO;
      }

      el.style.setProperty("--lx", `${s.curX.toFixed(1)}%`);
      el.style.setProperty("--ly", `${s.curY.toFixed(1)}%`);
      el.style.setProperty("--lo", s.curO <= 0.001 ? "0" : s.curO.toFixed(3));

      if (!settled) {
        s.rafId = window.requestAnimationFrame(step);
      }
    };

    stepRef.current = step;
  }, []);

  useEffect(() => {
    const s = stateRef.current;
    const stopAndReset = () => {
      if (s.rafId) {
        window.cancelAnimationFrame(s.rafId);
        s.rafId = 0;
      }
      s.targetO = 0;
      s.curO = 0;
      const el = elRef.current ?? s.targetEl;
      if (el) {
        el.style.setProperty("--lo", "0");
      }
    };

    if (!enabled || reducedMotion) {
      stopAndReset();
    }

    const onVisibility = () => {
      if (document.hidden) {
        stopAndReset();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (s.rafId) {
        window.cancelAnimationFrame(s.rafId);
        s.rafId = 0;
      }
    };
  }, [enabled, reducedMotion]);

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!enabled || reducedMotion || document.hidden) return;
      if (event.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen") return;
      if (!isFinePointer()) return;

      const el = elRef.current ?? event.currentTarget;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const x = Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100));
      const y = Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100));

      const s = stateRef.current;
      s.targetEl = el;
      if (!s.initialized || s.curO <= 0.01) {
        s.curX = x;
        s.curY = y;
        s.initialized = true;
      }
      s.targetX = x;
      s.targetY = y;
      s.targetO = 1;

      if (!s.rafId) {
        s.lastMs = performance.now();
        s.rafId = window.requestAnimationFrame(stepRef.current);
      }
    },
    [enabled, reducedMotion],
  );

  const onPointerLeave = useCallback(() => {
    const s = stateRef.current;
    s.targetO = 0;

    if (!enabled || reducedMotion || document.hidden) {
      if (s.rafId) {
        window.cancelAnimationFrame(s.rafId);
        s.rafId = 0;
      }
      s.curO = 0;
      const el = elRef.current ?? s.targetEl;
      if (el) {
        el.style.setProperty("--lo", "0");
      }
      return;
    }

    if (!s.rafId && s.curO > 0.001) {
      s.lastMs = performance.now();
      s.rafId = window.requestAnimationFrame(stepRef.current);
    }
  }, [enabled, reducedMotion]);

  const handlers = useMemo(
    () => ({ onPointerMove, onPointerLeave }),
    [onPointerMove, onPointerLeave],
  );

  return useMemo(() => ({ ref: setRef, handlers }), [setRef, handlers]);
}

export interface GlassRevealProps {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}

/**
 * GPU-only (transform + opacity) GSAP entrance reveal with automatic prop cleanup.
 */
export function GlassReveal({ children, delay = 0, y = 12, className }: GlassRevealProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (reducedMotion) {
      gsap.set(el, { clearProps: "transform,opacity" });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y },
        {
          opacity: 1,
          y: 0,
          duration: 0.48,
          delay,
          ease: "power3.out",
          force3D: true,
          overwrite: "auto",
          clearProps: "transform,opacity",
        },
      );
    }, el);

    return () => {
      ctx.revert();
    };
  }, [delay, y, reducedMotion]);

  return (
    <div ref={containerRef} className={className}>
      {children}
    </div>
  );
}

export interface LiquidRouteTransitionProps {
  routeKey: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Smooth 260ms iPadOS-style cross-glide transition triggered on routeKey changes.
 */
export function LiquidRouteTransition({ routeKey, className, children }: LiquidRouteTransitionProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (reducedMotion) {
      gsap.set(el, { clearProps: "transform,opacity" });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0.01, y: 8, scale: 0.994 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.26,
          ease: "power3.out",
          force3D: true,
          overwrite: "auto",
          clearProps: "transform,opacity",
        },
      );
    }, el);

    return () => {
      ctx.revert();
    };
  }, [routeKey, reducedMotion]);

  return (
    <div ref={containerRef} className={cn("h-full w-full", className)}>
      {children}
    </div>
  );
}

export type MotionTone = "ember" | "alert" | "brand" | "ok";

export interface ThermalPulseRingProps {
  active: boolean;
  tone?: MotionTone;
  className?: string;
}

const PULSE_TONE_STYLES: Record<MotionTone, { primary: string; secondary: string }> = {
  ember: {
    primary: "border-ember/75 shadow-[0_0_18px_-2px_rgba(252,115,77,0.55)]",
    secondary: "border-[#ffb45e]/55",
  },
  alert: {
    primary: "border-alert/80 shadow-[0_0_20px_-2px_rgba(229,72,77,0.62)]",
    secondary: "border-alert/50",
  },
  brand: {
    primary: "border-brand/75 shadow-[0_0_18px_-2px_rgba(2,151,222,0.55)]",
    secondary: "border-[#7fd8ff]/50",
  },
  ok: {
    primary: "border-ok/75 shadow-[0_0_18px_-2px_rgba(61,190,139,0.50)]",
    secondary: "border-[#8ef0c8]/45",
  },
};

/**
 * Pure GPU expanding optical sonar halo that mounts and animates only when active
 * and motion is permitted.
 */
export function ThermalPulseRing({ active, tone = "ember", className }: ThermalPulseRingProps) {
  const reducedMotion = useReducedMotion();
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const shouldRender = active && !reducedMotion;

  useEffect(() => {
    if (!shouldRender) return;
    const root = rootRef.current;
    if (!root) return;

    const rings = root.querySelectorAll<HTMLElement>("[data-sonar-ring]");
    if (rings.length === 0) return;

    const tweens: gsap.core.Tween[] = [];
    const ctx = gsap.context(() => {
      if (rings[0]) {
        tweens.push(
          gsap.fromTo(
            rings[0],
            { scale: 0.96, opacity: 0.72 },
            {
              scale: 1.48,
              opacity: 0,
              duration: 1.9,
              repeat: -1,
              ease: "power2.out",
              force3D: true,
            },
          ),
        );
      }
      if (rings[1]) {
        tweens.push(
          gsap.fromTo(
            rings[1],
            { scale: 0.96, opacity: 0.48 },
            {
              scale: 1.62,
              opacity: 0,
              duration: 1.9,
              delay: 0.95,
              repeat: -1,
              ease: "power2.out",
              force3D: true,
            },
          ),
        );
      }
    }, root);

    let isOnScreen = true;
    let isTabVisible = !document.hidden;

    const syncPlayback = () => {
      const shouldPlay = isOnScreen && isTabVisible;
      for (const tween of tweens) {
        if (shouldPlay) {
          tween.resume();
        } else {
          tween.pause();
        }
      }
    };

    syncPlayback();

    const onVisibility = () => {
      isTabVisible = !document.hidden;
      syncPlayback();
    };
    document.addEventListener("visibilitychange", onVisibility);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isOnScreen = entry.isIntersecting;
          syncPlayback();
        },
        { threshold: 0 },
      );
      observer.observe(root);
    }

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      ctx.revert();
    };
  }, [shouldRender]);

  if (!shouldRender) return null;

  const palette = PULSE_TONE_STYLES[tone];

  return (
    <span
      ref={rootRef}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 rounded-[inherit]", className)}
    >
      <span
        data-sonar-ring
        className={cn(
          "absolute inset-0 rounded-[inherit] border-[1.5px] opacity-0 will-change-transform",
          palette.primary,
        )}
      />
      <span
        data-sonar-ring
        className={cn(
          "absolute inset-0 rounded-[inherit] border opacity-0 will-change-transform",
          palette.secondary,
        )}
      />
    </span>
  );
}

export interface GlassProgressBarProps {
  progress: number;
  tone?: MotionTone;
  indeterminate?: boolean;
  className?: string;
  label?: string;
}

const PROGRESS_TONE_STYLES: Record<MotionTone, { fill: string; cap: string }> = {
  brand: {
    fill: "bg-gradient-to-r from-[#026da3] via-[#0297de] to-[#56c8ff]",
    cap: "bg-gradient-to-r from-transparent via-[#8ce0ff]/85 to-white shadow-[0_0_12px_rgba(2,151,222,0.85)]",
  },
  ember: {
    fill: "bg-gradient-to-r from-[#d4361f] via-[#fc734d] to-[#ffb45e]",
    cap: "bg-gradient-to-r from-transparent via-[#ffc785]/85 to-white shadow-[0_0_12px_rgba(252,115,77,0.85)]",
  },
  ok: {
    fill: "bg-gradient-to-r from-[#1f8a62] via-[#3dbe8b] to-[#7ce6ba]",
    cap: "bg-gradient-to-r from-transparent via-[#a2f5d3]/85 to-white shadow-[0_0_12px_rgba(61,190,139,0.80)]",
  },
  alert: {
    fill: "bg-gradient-to-r from-[#b8282d] via-[#e5484d] to-[#ff8589]",
    cap: "bg-gradient-to-r from-transparent via-[#ffadb0]/85 to-white shadow-[0_0_12px_rgba(229,72,77,0.85)]",
  },
};

/**
 * GPU-composited (scaleX + translate3d) Liquid Glass refractive progress bar
 * with a non-distorting luminous leading specular cap.
 */
export function GlassProgressBar({
  progress,
  tone = "brand",
  indeterminate = false,
  className,
  label,
}: GlassProgressBarProps) {
  const reducedMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const indeterminateRef = useRef<HTMLDivElement | null>(null);

  const clamped = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0;
  const fraction = clamped / 100;
  const palette = PROGRESS_TONE_STYLES[tone];

  useEffect(() => {
    if (!indeterminate || reducedMotion) return;
    const bar = indeterminateRef.current;
    const track = trackRef.current;
    if (!bar || !track) return;

    let tween: gsap.core.Tween | null = null;
    const ctx = gsap.context(() => {
      tween = gsap.fromTo(
        bar,
        { xPercent: -44, scaleX: 0.36 },
        {
          xPercent: 100,
          scaleX: 0.44,
          duration: 1.35,
          repeat: -1,
          ease: "power2.inOut",
          force3D: true,
        },
      );
    }, bar);

    let isOnScreen = true;
    let isTabVisible = !document.hidden;

    const syncPlayback = () => {
      if (!tween) return;
      if (isOnScreen && isTabVisible) {
        tween.resume();
      } else {
        tween.pause();
      }
    };

    syncPlayback();

    const onVisibility = () => {
      isTabVisible = !document.hidden;
      syncPlayback();
    };
    document.addEventListener("visibilitychange", onVisibility);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isOnScreen = entry.isIntersecting;
          syncPlayback();
        },
        { threshold: 0 },
      );
      observer.observe(track);
    }

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      ctx.revert();
    };
  }, [indeterminate, reducedMotion]);

  const gpuTransition = reducedMotion ? "none" : `transform 320ms ${SPRING_EASE}`;

  return (
    <div
      ref={trackRef}
      role="progressbar"
      aria-label={label || "Progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(clamped)}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-white/[0.08] ring-1 ring-inset ring-white/[0.11] shadow-[inset_0_1px_2px_rgba(0,0,0,0.55)]",
        className,
      )}
    >
      {indeterminate ? (
        <div
          ref={indeterminateRef}
          className={cn(
            "h-full w-full origin-left rounded-full will-change-transform",
            palette.fill,
          )}
          style={
            reducedMotion
              ? { transform: "translate3d(32%, 0, 0) scaleX(0.36)", opacity: 0.85 }
              : undefined
          }
        />
      ) : (
        <>
          <div
            className={cn(
              "h-full w-full origin-left rounded-full will-change-transform",
              palette.fill,
            )}
            style={{
              transform: `scaleX(${fraction})`,
              transition: gpuTransition,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 origin-left will-change-transform"
            style={{
              transform: `translate3d(${clamped - 100}%, 0, 0)`,
              transition: gpuTransition,
              opacity: clamped > 1 ? 1 : 0,
            }}
          >
            <span
              className={cn(
                "absolute right-0 top-0 bottom-0 w-7 rounded-full",
                palette.cap,
              )}
            />
          </div>
        </>
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-white/15 via-white/30 to-white/10"
      />
    </div>
  );
}
