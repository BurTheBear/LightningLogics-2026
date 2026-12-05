"use client";

import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isFinePointerEvent(event: React.PointerEvent<HTMLElement>): boolean {
  if (event.pointerType === "touch") return false;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return event.pointerType === "mouse";
  }
  if (event.pointerType === "mouse") return true;
  return window.matchMedia("(pointer: fine)").matches;
}

/* ============================================================================
   1. LiquidGlassFilterDefs — Reusable SVG Optical Defs (mount once in shell)
   ============================================================================ */

export function LiquidGlassFilterDefs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none fixed left-0 top-0 h-0 w-0 overflow-hidden"
    >
      <defs>
        {/* Subtle physical specular + refractive rim curve for decorative glass edge layers */}
        <filter
          id="ios-liquid-glass-refract"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.018"
            numOctaves={2}
            seed={7}
            result="glassNoise"
          />
          <feGaussianBlur
            in="glassNoise"
            stdDeviation={1.5}
            result="smoothField"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="smoothField"
            scale={3}
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feSpecularLighting
            in="smoothField"
            surfaceScale={1.6}
            specularConstant={0.45}
            specularExponent={28}
            lightingColor="#ffffff"
            result="specular"
          >
            <fePointLight x={-120} y={-160} z={260} />
          </feSpecularLighting>
          <feComposite
            in="specular"
            in2="SourceAlpha"
            operator="in"
            result="clippedSpecular"
          />
          <feBlend in="refracted" in2="clippedSpecular" mode="screen" />
        </filter>

        <linearGradient id="ios-flame-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffb45e" />
          <stop offset="52%" stopColor="#fc734d" />
          <stop offset="100%" stopColor="#e8452c" />
        </linearGradient>

        <linearGradient id="ios-brand-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0297de" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/* ============================================================================
   2. LiquidGlassSurface — Tiered iOS 26 Glass Material & Specular Container
   ============================================================================ */

export interface LiquidGlassSurfaceProps
  extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "section" | "article" | "aside" | "header" | "footer" | "nav";
  tier?: "panel" | "chrome" | "clear" | "well" | "sheet" | "hero";
  tone?: "neutral" | "brand" | "ember" | "ok" | "alert";
  chromatic?: boolean;
  interactive?: boolean;
  children?: React.ReactNode;
}

const SURFACE_TIER_CLASSES: Record<
  NonNullable<LiquidGlassSurfaceProps["tier"]>,
  string
> = {
  panel: "lg-panel",
  chrome: "lg-chrome",
  clear: "lg-pill",
  well: "lg-well",
  sheet: "lg-sheet",
  hero: "apple-glass-hero",
};

const SURFACE_TONE_CLASSES: Record<
  NonNullable<LiquidGlassSurfaceProps["tone"]>,
  string
> = {
  neutral: "",
  brand: "lg-tint-brand",
  ember: "lg-tint-ember",
  ok: "lg-tint-ok",
  alert: "lg-tint-alert",
};

export function LiquidGlassSurface({
  as = "div",
  tier = "panel",
  tone = "neutral",
  chromatic = false,
  interactive = false,
  className,
  onPointerMove,
  onPointerLeave,
  children,
  ...rest
}: LiquidGlassSurfaceProps) {
  const rafRef = useRef<number>(0);
  const pendingRef = useRef<{
    target: HTMLElement;
    clientX: number;
    clientY: number;
  } | null>(null);

  useEffect(() => {
    if (!interactive && rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      pendingRef.current = null;
    }
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      pendingRef.current = null;
    };
  }, [interactive]);

  const handlePointerMove: React.PointerEventHandler<HTMLElement> = (event) => {
    onPointerMove?.(event);
    if (!interactive || prefersReducedMotion() || !isFinePointerEvent(event)) {
      return;
    }

    pendingRef.current = {
      target: event.currentTarget,
      clientX: event.clientX,
      clientY: event.clientY,
    };

    if (!rafRef.current) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;
        const next = pendingRef.current;
        if (!next) return;
        const rect = next.target.getBoundingClientRect();
        const x = clamp(
          ((next.clientX - rect.left) / Math.max(1, rect.width)) * 100,
          0,
          100,
        );
        const y = clamp(
          ((next.clientY - rect.top) / Math.max(1, rect.height)) * 100,
          0,
          100,
        );
        next.target.style.setProperty("--lx", `${x.toFixed(1)}%`);
        next.target.style.setProperty("--ly", `${y.toFixed(1)}%`);
        next.target.style.setProperty("--lo", "1");
      });
    }
  };

  const handlePointerLeave: React.PointerEventHandler<HTMLElement> = (
    event,
  ) => {
    onPointerLeave?.(event);
    if (!interactive) return;

    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    pendingRef.current = null;

    if (!prefersReducedMotion() && isFinePointerEvent(event)) {
      event.currentTarget.style.setProperty("--lo", "0");
    }
  };

  const Tag = as;

  return (
    <Tag
      {...rest}
      className={cn(
        SURFACE_TIER_CLASSES[tier],
        SURFACE_TONE_CLASSES[tone],
        chromatic && "lg-chromatic",
        className,
      )}
      onPointerMove={interactive ? handlePointerMove : onPointerMove}
      onPointerLeave={interactive ? handlePointerLeave : onPointerLeave}
    >
      {children}
    </Tag>
  );
}

/* ============================================================================
   3. LiquidSegmentedControl — iOS 26 StepPicker with Sliding Spring Capsule
   ============================================================================ */

export interface LiquidSegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: string | number;
  disabled?: boolean;
  tone?: "ink" | "brand" | "ember" | "ok" | "alert";
}

export interface LiquidSegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<LiquidSegmentOption<T>>;
  ariaLabel: string;
  size?: "xs" | "sm" | "md";
  fullWidth?: boolean;
  className?: string;
}

type SegmentTone = NonNullable<LiquidSegmentOption<string>["tone"]>;

const SEGMENT_SIZE_CLASSES: Record<
  NonNullable<LiquidSegmentedControlProps<string>["size"]>,
  string
> = {
  xs: "gap-1 px-2.5 py-0.5 text-[11px] leading-[1.35]",
  sm: "gap-1.5 px-3 py-1 text-[12px] leading-[1.35]",
  md: "gap-1.5 px-3.5 py-1.5 text-[13px] leading-[1.35]",
};

const SEGMENT_CAPSULE_TONES: Record<SegmentTone, string> = {
  ink: "bg-[#f5f5f7] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_4px_14px_-3px_rgba(245,245,247,0.45),0_1px_3px_rgba(0,0,0,0.35)]",
  brand:
    "bg-gradient-to-b from-[#1fb0f5] to-[#0297de] shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_6px_18px_-4px_rgba(2,151,222,0.62),0_1px_3px_rgba(0,0,0,0.35)]",
  ember:
    "bg-gradient-to-b from-[#ff8f6b] via-[#fc734d] to-[#e8452c] shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_6px_18px_-4px_rgba(252,115,77,0.62),0_1px_3px_rgba(0,0,0,0.35)]",
  ok: "bg-gradient-to-b from-[#55d4a0] to-[#3dbe8b] shadow-[inset_0_1px_0_rgba(255,255,255,0.40),0_6px_18px_-4px_rgba(61,190,139,0.55),0_1px_3px_rgba(0,0,0,0.35)]",
  alert:
    "bg-gradient-to-b from-[#d8353b] to-[#be272d] shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_6px_18px_-4px_rgba(229,72,77,0.60),0_1px_3px_rgba(0,0,0,0.40)]",
};

const SEGMENT_ACTIVE_TEXT_TONES: Record<SegmentTone, string> = {
  ink: "text-on-ink",
  brand: "text-on-brand",
  ember: "text-on-ink",
  ok: "text-on-ink",
  alert: "text-white",
};

const SEGMENT_ACTIVE_BADGE_TONES: Record<SegmentTone, string> = {
  ink: "bg-black/12 text-on-ink",
  brand: "bg-black/15 text-on-brand",
  ember: "bg-black/15 text-on-ink",
  ok: "bg-black/15 text-on-ink",
  alert: "bg-white/20 text-white",
};

const SEGMENT_SPRING_TRANSITION =
  "transform 380ms cubic-bezier(0.22, 1.15, 0.36, 1), width 340ms cubic-bezier(0.22, 1.15, 0.36, 1), height 340ms cubic-bezier(0.22, 1.15, 0.36, 1), background-color 220ms ease, box-shadow 220ms ease, opacity 140ms ease";

export function LiquidSegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  size = "sm",
  fullWidth = false,
  className,
}: LiquidSegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const buttonMapRef = useRef<Map<T, HTMLButtonElement>>(new Map());
  const prevRectRef = useRef<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const activeIndex = options.findIndex((opt) => opt.value === value);
  const activeOption = activeIndex >= 0 ? options[activeIndex] : undefined;
  const activeTone: SegmentTone = activeOption?.tone ?? "ink";
  const firstEnabledIndex = options.findIndex((opt) => !opt.disabled);
  const optionsSignature = options.map((opt) => opt.value).join("\u0000");

  useIsomorphicLayoutEffect(() => {
    const track = trackRef.current;
    const indicator = indicatorRef.current;
    if (!track || !indicator) return;

    const applyGeometry = (animate: boolean) => {
      const activeBtn = buttonMapRef.current.get(value);
      if (!activeBtn) {
        track.dataset.ready = "false";
        prevRectRef.current = null;
        return;
      }

      const x = activeBtn.offsetLeft;
      const y = activeBtn.offsetTop;
      const w = activeBtn.offsetWidth;
      const h = activeBtn.offsetHeight;
      const prev = prevRectRef.current;

      if (
        prev &&
        prev.x === x &&
        prev.y === y &&
        prev.w === w &&
        prev.h === h &&
        track.dataset.ready === "true"
      ) {
        return;
      }

      const shouldAnimate =
        animate && prev !== null && !prefersReducedMotion();

      indicator.style.transition = shouldAnimate
        ? SEGMENT_SPRING_TRANSITION
        : "none";
      indicator.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      indicator.style.width = `${w}px`;
      indicator.style.height = `${h}px`;

      prevRectRef.current = { x, y, w, h };
      track.dataset.ready = "true";
    };

    applyGeometry(true);

    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      applyGeometry(false);
    });
    observer.observe(track);
    for (const btn of buttonMapRef.current.values()) {
      observer.observe(btn);
    }

    return () => {
      observer.disconnect();
    };
  }, [value, optionsSignature, size, fullWidth]);

  function selectAndFocus(targetOption: LiquidSegmentOption<T>) {
    if (targetOption.disabled) return;
    if (targetOption.value !== value) {
      onValueChange(targetOption.value);
    }
    buttonMapRef.current.get(targetOption.value)?.focus();
  }

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    const count = options.length;
    if (count === 0) return;

    let direction: 1 | -1 | "home" | "end" | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      direction = 1;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      direction = -1;
    } else if (event.key === "Home") {
      direction = "home";
    } else if (event.key === "End") {
      direction = "end";
    }

    if (direction === null) return;
    event.preventDefault();

    if (direction === "home") {
      const first = options.find((opt) => !opt.disabled);
      if (first) selectAndFocus(first);
      return;
    }

    if (direction === "end") {
      for (let i = count - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) {
          selectAndFocus(options[i]);
          return;
        }
      }
      return;
    }

    for (let step = 1; step <= count; step += 1) {
      const nextIndex = (currentIndex + direction * step + count) % count;
      const candidate = options[nextIndex];
      if (!candidate.disabled) {
        selectAndFocus(candidate);
        return;
      }
    }
  }

  return (
    <div
      ref={trackRef}
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "group/track lg-track relative items-center rounded-full border border-white/[0.12] bg-[#060a0e]/75 p-[3px] shadow-[inset_0_1px_2px_rgba(0,0,0,0.55),0_1px_0_rgba(255,255,255,0.06)]",
        fullWidth ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      {/* Floating GPU-composited sliding spring capsule */}
      <span
        ref={indicatorRef}
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute left-0 top-0 z-0 rounded-full opacity-0 will-change-[transform,width] group-data-[ready=true]/track:opacity-100",
          SEGMENT_CAPSULE_TONES[activeTone],
        )}
      />

      {options.map((option, index) => {
        const isActive = option.value === value;
        const optionTone: SegmentTone = option.tone ?? "ink";
        const isTabTarget =
          (isActive && !option.disabled) ||
          ((activeIndex < 0 || activeOption?.disabled) &&
            index === firstEnabledIndex);

        return (
          <button
            key={option.value}
            ref={(el) => {
              if (el) {
                buttonMapRef.current.set(option.value, el);
              } else {
                buttonMapRef.current.delete(option.value);
              }
            }}
            type="button"
            role="radio"
            aria-checked={isActive}
            disabled={option.disabled}
            tabIndex={option.disabled ? -1 : isTabTarget ? 0 : -1}
            onClick={() => {
              if (!option.disabled && option.value !== value) {
                onValueChange(option.value);
              }
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "relative z-10 inline-flex select-none items-center justify-center rounded-full font-semibold tracking-[0.005em] transition-colors duration-200 focus-visible:z-20",
              SEGMENT_SIZE_CLASSES[size],
              fullWidth && "min-w-0 flex-1",
              isActive
                ? cn(
                    SEGMENT_ACTIVE_TEXT_TONES[optionTone],
                    SEGMENT_CAPSULE_TONES[optionTone],
                    "group-data-[ready=true]/track:bg-none group-data-[ready=true]/track:bg-transparent group-data-[ready=true]/track:shadow-none",
                    option.disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                  )
                : option.disabled
                  ? "cursor-not-allowed text-ink-3 opacity-45"
                  : "cursor-pointer text-ink-2 hover:text-ink",
            )}
          >
            {option.icon && (
              <span
                aria-hidden="true"
                className="inline-flex shrink-0 items-center"
              >
                {option.icon}
              </span>
            )}
            <span className="truncate">{option.label}</span>
            {option.badge !== undefined && (
              <span
                className={cn(
                  "inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-[1px] text-[10px] font-bold leading-none tabular-nums transition-colors duration-200",
                  isActive
                    ? SEGMENT_ACTIVE_BADGE_TONES[optionTone]
                    : "bg-white/[0.10] text-ink-2",
                )}
              >
                {option.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================================
   4. LiquidSwitch — Authentic iOS 26 Tactile Spring Glass Switch
   ============================================================================ */

export interface LiquidSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  locked?: boolean;
  tone?: "brand" | "ember" | "ok";
  label: string;
  className?: string;
}

const SWITCH_CHECKED_TRACK: Record<
  NonNullable<LiquidSwitchProps["tone"]>,
  string
> = {
  brand:
    "border-[#38bdf8]/50 bg-gradient-to-b from-[#0ea5e9]/90 to-[#0284c7]/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.32),0_0_20px_-4px_rgba(2,151,222,0.62)]",
  ember:
    "border-[#ffb45e]/50 bg-gradient-to-b from-[#fc734d]/95 to-[#e8452c]/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.32),0_0_20px_-4px_rgba(252,115,77,0.62)]",
  ok: "border-[#6ee7b7]/45 bg-gradient-to-b from-[#3dbe8b]/95 to-[#2da374]/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.32),0_0_20px_-4px_rgba(61,190,139,0.58)]",
};

export function LiquidSwitch({
  checked,
  onCheckedChange,
  disabled = false,
  locked = false,
  tone = "brand",
  label,
  className,
}: LiquidSwitchProps) {
  const isBlocked = disabled || locked;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={isBlocked || undefined}
      disabled={isBlocked}
      data-checked={checked ? "true" : "false"}
      data-locked={locked ? "true" : undefined}
      onClick={() => {
        if (!isBlocked) {
          onCheckedChange(!checked);
        }
      }}
      className={cn(
        "group/switch relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border backdrop-blur-lg transition-[background-color,border-color,box-shadow,opacity] duration-[250ms] ease-out motion-reduce:transition-none",
        checked
          ? SWITCH_CHECKED_TRACK[tone]
          : "border-white/[0.16] bg-white/[0.09] shadow-[inset_0_2px_4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.08)]",
        !isBlocked &&
          !checked &&
          "hover:border-white/[0.24] hover:bg-white/[0.14]",
        isBlocked
          ? locked
            ? "cursor-not-allowed border-dashed opacity-65 saturate-75"
            : "cursor-not-allowed opacity-45"
          : "cursor-pointer",
        className,
      )}
    >
      {/* Subtle inner top glass highlight along the switch well */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-1 top-[1px] h-[42%] rounded-full bg-gradient-to-b from-white/[0.16] to-transparent"
      />

      {/* Optical specular thumb with horizontal press stretch (pins outer edge cleanly) */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute left-[2px] top-[2px] flex h-[22px] w-[22px] items-center justify-center rounded-full bg-gradient-to-b from-white via-[#f5f7fa] to-[#dce3ea] shadow-[0_3px_8px_rgba(0,0,0,0.42),0_1px_2px_rgba(0,0,0,0.28),inset_0_1px_1px_rgba(255,255,255,1)] transition-[translate,width,box-shadow] duration-[280ms] ease-[cubic-bezier(0.22,1.18,0.36,1)] motion-reduce:transition-none",
          checked ? "translate-x-[20px]" : "translate-x-0",
          !isBlocked &&
            (checked
              ? "group-active/switch:w-[26px] group-active/switch:translate-x-[16px]"
              : "group-active/switch:w-[26px] group-active/switch:translate-x-0"),
        )}
      >
        {/* Crisp optical specular highlight crescent */}
        <span className="pointer-events-none absolute inset-[1.5px] rounded-full ring-1 ring-inset ring-white/85" />
        {locked && (
          <svg
            viewBox="0 0 12 12"
            fill="none"
            className="relative z-10 size-2.5 text-[#14181c]/75"
            aria-hidden="true"
          >
            <path
              d="M3.75 5.25V4a2.25 2.25 0 1 1 4.5 0v1.25M3 5.25h6a.75.75 0 0 1 .75.75v3.25A.75.75 0 0 1 9 10H3a.75.75 0 0 1-.75-.75V6A.75.75 0 0 1 3 5.25Z"
              stroke="currentColor"
              strokeWidth={1.35}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
    </button>
  );
}

/* ============================================================================
   5. LiquidGlassSlider — Recessed Glass Track, Loupe Pill & Preset Detents
   ============================================================================ */

export interface LiquidGlassSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  presets?: ReadonlyArray<{ value: number; label: string }>;
  unit?: string;
  ariaLabel: string;
  disabled?: boolean;
  tone?: "brand" | "ember";
  className?: string;
}

function getStepPrecision(step: number | undefined): number {
  if (typeof step !== "number" || !Number.isFinite(step) || step <= 0) {
    return 0;
  }
  const str = step.toString();
  if (str.includes("e-")) {
    const exp = Number(str.split("e-")[1]);
    return Number.isFinite(exp) ? Math.min(6, exp) : 0;
  }
  const dot = str.indexOf(".");
  return dot >= 0 ? Math.min(6, str.length - dot - 1) : 0;
}

function formatSliderDisplay(
  value: number,
  step: number | undefined,
  unit: string | undefined,
): string {
  const valueDecimals = Number.isInteger(value)
    ? 0
    : Math.min(4, (value.toString().split(".")[1] ?? "").length);
  const decimals = Math.max(getStepPrecision(step), valueDecimals);
  const rounded = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  if (!unit) return rounded;
  if (unit.startsWith("%") || unit.startsWith("°") || unit.startsWith(" ")) {
    return `${rounded}${unit}`;
  }
  return `${rounded} ${unit}`;
}

const SLIDER_FILL_TONES: Record<
  NonNullable<LiquidGlassSliderProps["tone"]>,
  string
> = {
  brand:
    "bg-gradient-to-r from-[#0284c7] via-[#0297de] to-[#38bdf8] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]",
  ember:
    "bg-gradient-to-r from-[#e8452c] via-[#fc734d] to-[#ffb45e] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]",
};

const SLIDER_GLOW_TONES: Record<
  NonNullable<LiquidGlassSliderProps["tone"]>,
  string
> = {
  brand: "bg-[#0297de]/45",
  ember: "bg-[#fc734d]/45",
};

const SLIDER_PRESET_ACTIVE: Record<
  NonNullable<LiquidGlassSliderProps["tone"]>,
  string
> = {
  brand:
    "border-[#38bdf8]/55 bg-brand text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_14px_-4px_rgba(2,151,222,0.62)]",
  ember:
    "border-[#ffb45e]/55 bg-ember text-on-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_14px_-4px_rgba(252,115,77,0.62)]",
};

const SLIDER_RING_TONES: Record<
  NonNullable<LiquidGlassSliderProps["tone"]>,
  string
> = {
  brand: "ring-[#38bdf8]/65",
  ember: "ring-[#fc734d]/65",
};

const SLIDER_THUMB_PX = 22;

export function LiquidGlassSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  onCommit,
  presets,
  unit,
  ariaLabel,
  disabled = false,
  tone = "brand",
  className,
}: LiquidGlassSliderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const clampedValue = clamp(Number.isFinite(value) ? value : min, min, max);
  const span = max - min;
  const ratio = span > 0 ? clamp((clampedValue - min) / span, 0, 1) : 0;
  const pct = ratio * 100;
  const thumbOffsetPx = (0.5 - ratio) * SLIDER_THUMB_PX;
  const thumbLeft = `calc(${pct.toFixed(3)}% + ${thumbOffsetPx.toFixed(2)}px)`;
  const displayValue = formatSliderDisplay(clampedValue, step, unit);
  const showLoupe = (isDragging || isFocused) && !disabled;

  const dragActiveRef = useRef(false);
  const latestValueRef = useRef(clampedValue);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    latestValueRef.current = clampedValue;
  }, [clampedValue]);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  const finishDrag = () => {
    if (!dragActiveRef.current) return;
    dragActiveRef.current = false;
    setIsDragging(false);
    onCommitRef.current?.(latestValueRef.current);
  };

  useEffect(() => {
    if (!isDragging) return;
    const handlePointerRelease = () => {
      if (!dragActiveRef.current) return;
      dragActiveRef.current = false;
      setIsDragging(false);
      onCommitRef.current?.(latestValueRef.current);
    };
    window.addEventListener("pointerup", handlePointerRelease);
    window.addEventListener("pointercancel", handlePointerRelease);
    return () => {
      window.removeEventListener("pointerup", handlePointerRelease);
      window.removeEventListener("pointercancel", handlePointerRelease);
    };
  }, [isDragging]);

  return (
    <div
      className={cn(
        "w-full select-none",
        disabled && "opacity-50",
        className,
      )}
    >
      <div className="relative flex h-9 items-center">
        {/* Ambient under-glow following the GPU-scaled fill */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-visible"
        >
          <div
            className={cn(
              "h-full w-full origin-left rounded-full opacity-55 blur-[7px] will-change-transform",
              SLIDER_GLOW_TONES[tone],
            )}
            style={{ transform: `scaleX(${ratio})` }}
          />
        </div>

        {/* Recessed Liquid Glass capsule track */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative h-3 w-full overflow-hidden rounded-full border border-white/[0.12] bg-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.55),0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md"
        >
          {/* Glowing refractive fill bar (GPU scaleX) */}
          <div
            className={cn(
              "h-full w-full origin-left rounded-full will-change-transform",
              SLIDER_FILL_TONES[tone],
            )}
            style={{ transform: `scaleX(${ratio})` }}
          />

          {/* Optional magnetic detent tick dots */}
          {presets &&
            presets.length > 0 &&
            span > 0 &&
            presets.map((preset) => {
              const pClamped = clamp(preset.value, min, max);
              const pRatio = clamp((pClamped - min) / span, 0, 1);
              const pOffset = (0.5 - pRatio) * SLIDER_THUMB_PX;
              const isPassed = pClamped <= clampedValue;
              return (
                <span
                  key={`${preset.value}-${preset.label}`}
                  style={{
                    left: `calc(${(pRatio * 100).toFixed(3)}% + ${pOffset.toFixed(2)}px)`,
                  }}
                  className={cn(
                    "absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-150",
                    isPassed
                      ? "bg-[#02070a]/55 ring-1 ring-white/50"
                      : "bg-white/35",
                  )}
                />
              );
            })}
        </div>

        {/* Floating value loupe pill above thumb when dragging or focused */}
        <div
          aria-hidden="true"
          style={{ left: thumbLeft }}
          className={cn(
            "pointer-events-none absolute bottom-full z-30 mb-1 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/[0.20] bg-[#0c1116]/92 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_24px_-6px_rgba(0,0,0,0.85)] backdrop-blur-lg transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none",
            showLoupe
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-1 scale-95 opacity-0",
          )}
        >
          {displayValue}
        </div>

        {/* Sculpted Liquid Glass thumb with inner specular ring */}
        <div
          aria-hidden="true"
          style={{ left: thumbLeft }}
          className={cn(
            "pointer-events-none absolute top-1/2 z-10 flex size-[22px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/70 bg-[radial-gradient(circle_at_32%_26%,rgba(255,255,255,0.98)_0%,rgba(232,240,248,0.92)_52%,rgba(196,212,226,0.84)_100%)] shadow-[0_4px_12px_rgba(0,0,0,0.50),inset_0_1px_1.5px_rgba(255,255,255,1),inset_0_-1.5px_2px_rgba(2,7,10,0.18)] transition-[transform,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
            isDragging && "scale-110",
            isFocused && cn("ring-2 ring-offset-1 ring-offset-[#02070a]", SLIDER_RING_TONES[tone]),
          )}
        >
          <span className="pointer-events-none absolute inset-[2px] rounded-full ring-1 ring-inset ring-white/80" />
        </div>

        {/* Accessible native range input covering the full hit area */}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clampedValue}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-valuetext={displayValue}
          onChange={(event) => {
            const next = clamp(Number(event.target.value), min, max);
            latestValueRef.current = next;
            onChange(next);
          }}
          onPointerDown={() => {
            if (disabled) return;
            dragActiveRef.current = true;
            setIsDragging(true);
          }}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onKeyUp={(event) => {
            if (
              event.key === "ArrowLeft" ||
              event.key === "ArrowRight" ||
              event.key === "ArrowUp" ||
              event.key === "ArrowDown" ||
              event.key === "Home" ||
              event.key === "End" ||
              event.key === "PageUp" ||
              event.key === "PageDown"
            ) {
              const committed = clamp(Number(event.currentTarget.value), min, max);
              latestValueRef.current = committed;
              onCommit?.(committed);
            }
          }}
          className="absolute inset-0 z-20 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </div>

      {/* Optional clickable preset pills */}
      {presets && presets.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {presets.map((preset) => {
            const targetVal = clamp(preset.value, min, max);
            const isSelected = Math.abs(clampedValue - targetVal) <= 1e-4;
            return (
              <button
                key={`${preset.value}-${preset.label}`}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => {
                  if (disabled) return;
                  latestValueRef.current = targetVal;
                  onChange(targetVal);
                  onCommit?.(targetVal);
                }}
                className={cn(
                  "press inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums backdrop-blur-md transition-colors duration-150 disabled:cursor-not-allowed",
                  isSelected
                    ? SLIDER_PRESET_ACTIVE[tone]
                    : "cursor-pointer border-white/[0.12] bg-white/[0.06] text-ink-2 hover:border-white/[0.22] hover:bg-white/[0.12] hover:text-ink",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   6. LiquidMetricNumber — Smooth Ease-Out rAF Interpolated Tabular Metric
   ============================================================================ */

export interface LiquidMetricNumberProps {
  value: number | string;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
}

interface ParsedMetric {
  numeric: number | null;
  prefix: string;
  suffix: string;
  decimals: number;
  useGrouping: boolean;
  explicitPlus: boolean;
  raw: string;
}

const METRIC_PATTERN =
  /^(.*?)([+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+))(.*)$/;

function parseMetricInput(
  value: number | string,
  explicitDecimals: number | undefined,
): ParsedMetric {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return {
        numeric: null,
        prefix: "",
        suffix: "",
        decimals: 0,
        useGrouping: false,
        explicitPlus: false,
        raw: String(value),
      };
    }
    const inferredDecimals = Number.isInteger(value)
      ? 0
      : Math.min(6, (value.toString().split(".")[1] ?? "").length);
    const decimals =
      typeof explicitDecimals === "number"
        ? Math.max(0, Math.floor(explicitDecimals))
        : inferredDecimals;
    return {
      numeric: value,
      prefix: "",
      suffix: "",
      decimals,
      useGrouping: false,
      explicitPlus: false,
      raw: value.toFixed(decimals),
    };
  }

  const match = METRIC_PATTERN.exec(value);
  if (!match) {
    return {
      numeric: null,
      prefix: "",
      suffix: "",
      decimals: 0,
      useGrouping: false,
      explicitPlus: false,
      raw: value,
    };
  }

  const [, parsedPrefix, numToken, parsedSuffix] = match;
  const parsedNumeric = Number(numToken.replace(/,/g, ""));
  if (!Number.isFinite(parsedNumeric)) {
    return {
      numeric: null,
      prefix: "",
      suffix: "",
      decimals: 0,
      useGrouping: false,
      explicitPlus: false,
      raw: value,
    };
  }

  const dotIndex = numToken.indexOf(".");
  const inferredDecimals = dotIndex >= 0 ? numToken.length - dotIndex - 1 : 0;
  const decimals =
    typeof explicitDecimals === "number"
      ? Math.max(0, Math.floor(explicitDecimals))
      : inferredDecimals;

  return {
    numeric: parsedNumeric,
    prefix: parsedPrefix,
    suffix: parsedSuffix,
    decimals,
    useGrouping: numToken.includes(","),
    explicitPlus: numToken.startsWith("+"),
    raw: value,
  };
}

function formatMetricDisplay(
  value: number,
  decimals: number,
  useGrouping: boolean,
  explicitPlus: boolean,
  fullPrefix: string,
  fullSuffix: string,
): string {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  const safe = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  const sign = safe < 0 ? "-" : explicitPlus ? "+" : "";
  const fixed = Math.abs(safe).toFixed(decimals);

  let numberStr = fixed;
  if (useGrouping) {
    const [intPart, fracPart] = fixed.split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    numberStr = fracPart !== undefined ? `${grouped}.${fracPart}` : grouped;
  }

  return `${fullPrefix}${sign}${numberStr}${fullSuffix}`;
}

export function LiquidMetricNumber({
  value,
  decimals,
  prefix,
  suffix,
  duration = 420,
  className,
}: LiquidMetricNumberProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const currentNumericRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);

  const parsed = useMemo(
    () => parseMetricInput(value, decimals),
    [value, decimals],
  );
  const fullPrefix = `${prefix ?? ""}${parsed.prefix}`;
  const fullSuffix = `${parsed.suffix}${suffix ?? ""}`;

  const formattedTarget = useMemo(() => {
    if (parsed.numeric === null) {
      return `${prefix ?? ""}${parsed.raw}${suffix ?? ""}`;
    }
    return formatMetricDisplay(
      parsed.numeric,
      parsed.decimals,
      parsed.useGrouping,
      parsed.explicitPlus,
      fullPrefix,
      fullSuffix,
    );
  }, [
    parsed.numeric,
    parsed.decimals,
    parsed.useGrouping,
    parsed.explicitPlus,
    parsed.raw,
    fullPrefix,
    fullSuffix,
    prefix,
    suffix,
  ]);

  useIsomorphicLayoutEffect(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }

    const el = spanRef.current;
    if (parsed.numeric === null) {
      currentNumericRef.current = null;
      if (el) el.textContent = formattedTarget;
      return;
    }

    const target = parsed.numeric;
    const from = currentNumericRef.current;

    if (
      from === null ||
      from === target ||
      duration <= 0 ||
      prefersReducedMotion()
    ) {
      currentNumericRef.current = target;
      if (el) el.textContent = formattedTarget;
      return;
    }

    // Hold previous rendered value before first paint so there is zero frame flash
    if (el) {
      el.textContent = formatMetricDisplay(
        from,
        parsed.decimals,
        parsed.useGrouping,
        parsed.explicitPlus,
        fullPrefix,
        fullSuffix,
      );
    }

    const startTime = performance.now();
    const delta = target - from;

    const tick = (now: number) => {
      const progress = clamp((now - startTime) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      const current = progress >= 1 ? target : from + delta * eased;
      currentNumericRef.current = current;

      if (spanRef.current) {
        spanRef.current.textContent =
          progress >= 1
            ? formattedTarget
            : formatMetricDisplay(
                current,
                parsed.decimals,
                parsed.useGrouping,
                parsed.explicitPlus,
                fullPrefix,
                fullSuffix,
              );
      }

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [
    parsed.numeric,
    parsed.decimals,
    parsed.useGrouping,
    parsed.explicitPlus,
    fullPrefix,
    fullSuffix,
    formattedTarget,
    duration,
  ]);

  return (
    <span ref={spanRef} className={cn("tabular-nums", className)}>
      {formattedTarget}
    </span>
  );
}

/* ============================================================================
   7. LiquidGlassPill — High-Contrast Translucent Status Pill with Pulse Dot
   ============================================================================ */

export interface LiquidGlassPillProps
  extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: "neutral" | "brand" | "ember" | "ok" | "alert" | "warn";
  dot?: boolean;
  pulse?: boolean;
  size?: "xs" | "sm";
  children?: React.ReactNode;
}

type PillTone = NonNullable<LiquidGlassPillProps["tone"]>;

const PILL_TONE_CLASSES: Record<PillTone, string> = {
  neutral: "border-white/[0.16] bg-white/[0.08] text-ink",
  brand: "border-[#38bdf8]/35 bg-[#0297de]/[0.16] text-[#7dd3fc]",
  ember: "border-[#fc734d]/40 bg-[#fc734d]/[0.16] text-[#ffb097]",
  ok: "border-[#3dbe8b]/38 bg-[#3dbe8b]/[0.15] text-[#7ee8be]",
  alert: "border-[#e5484d]/42 bg-[#e5484d]/[0.18] text-[#ff9da0]",
  warn: "border-[#ffb45e]/40 bg-[#ffb45e]/[0.15] text-[#ffd194]",
};

const PILL_DOT_CLASSES: Record<PillTone, string> = {
  neutral: "bg-ink-2",
  brand: "bg-[#38bdf8]",
  ember: "bg-[#fc734d]",
  ok: "bg-[#3dbe8b]",
  alert: "bg-[#e5484d]",
  warn: "bg-[#ffb45e]",
};

const PILL_SIZE_CLASSES: Record<
  NonNullable<LiquidGlassPillProps["size"]>,
  string
> = {
  xs: "gap-1.5 px-2.5 py-0.5 text-[11px] leading-[1.35]",
  sm: "gap-1.5 px-3 py-1 text-[12px] leading-[1.35]",
};

export function LiquidGlassPill({
  tone = "neutral",
  dot,
  pulse = false,
  size = "sm",
  className,
  children,
  ...rest
}: LiquidGlassPillProps) {
  const showDot = dot ?? pulse;

  return (
    <span
      {...rest}
      className={cn(
        "lg-pill inline-flex items-center rounded-full border font-medium tracking-[0.005em] shadow-[inset_0_1px_0_rgba(255,255,255,0.20),0_4px_14px_-6px_rgba(0,0,0,0.65)]",
        PILL_SIZE_CLASSES[size],
        PILL_TONE_CLASSES[tone],
        className,
      )}
    >
      {showDot && (
        <span
          aria-hidden="true"
          className="relative inline-flex size-2 shrink-0 items-center justify-center"
        >
          {pulse && (
            <span
              className={cn(
                "absolute inline-flex size-full rounded-full opacity-75 motion-safe:animate-ping",
                PILL_DOT_CLASSES[tone],
              )}
            />
          )}
          <span
            className={cn(
              "relative inline-flex size-1.5 rounded-full",
              PILL_DOT_CLASSES[tone],
            )}
          />
        </span>
      )}
      {children}
    </span>
  );
}
