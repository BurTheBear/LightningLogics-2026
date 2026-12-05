"use client";

// Pyro's face: an animated bot (bot-avatars) inside a voice ring (voice-ring)
// that follows the conversation: idle, listening to you, thinking, speaking
// (moves with Pyro's voice), or alert during a fire.

import { useEffect, useRef, useSyncExternalStore } from "react";
import gsap from "gsap";
import { BotAvatar } from "bot-avatars";
import { VoiceRing } from "voice-ring";
import { ThermalPulseRing, useReducedMotion } from "@/components/dashboard/motion-primitives";
import { speakingLevel, useVoiceState } from "@/lib/pyro-voice";
import { cn } from "@/lib/utils";

export type PyroMood = "idle" | "listening" | "thinking" | "speaking" | "alert";

const label = {
  en: { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking", alert: "Fire alert" },
  es: { idle: "Listo", listening: "Escuchando", thinking: "Pensando", speaking: "Hablando", alert: "Alerta de fuego" },
};

const MOOD_STYLE: Record<
  PyroMood,
  { pill: string; dot: string; badgeRing: string; pulse: boolean }
> = {
  idle: {
    pill: "border-white/[0.16] bg-white/[0.08] text-ink-2",
    dot: "bg-ok",
    badgeRing: "border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]",
    pulse: false,
  },
  listening: {
    pill: "border-brand/40 bg-brand/[0.16] text-[#7dd3fc]",
    dot: "bg-brand",
    badgeRing:
      "border-brand/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_0_20px_-6px_rgba(2,151,222,0.55)]",
    pulse: true,
  },
  thinking: {
    pill: "border-warn/40 bg-warn/[0.15] text-[#ffd194]",
    dot: "bg-warn",
    badgeRing:
      "border-warn/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_20px_-6px_rgba(255,180,94,0.45)]",
    pulse: true,
  },
  speaking: {
    pill: "border-ok/40 bg-ok/[0.15] text-[#7ee8be]",
    dot: "bg-ok",
    badgeRing:
      "border-ok/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_0_20px_-6px_rgba(61,190,139,0.50)]",
    pulse: true,
  },
  alert: {
    pill: "border-ember/45 bg-ember/[0.18] text-[#ffb097]",
    dot: "bg-ember",
    badgeRing:
      "border-ember/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_24px_-6px_rgba(252,115,77,0.65)]",
    pulse: true,
  },
};

function subscribeDocumentHidden(onStoreChange: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  document.addEventListener("visibilitychange", onStoreChange);
  return () => document.removeEventListener("visibilitychange", onStoreChange);
}

function getDocumentHiddenSnapshot(): boolean {
  return typeof document !== "undefined" ? document.hidden : false;
}

function getDocumentHiddenServerSnapshot(): boolean {
  return false;
}

function useDocumentHidden(): boolean {
  return useSyncExternalStore(
    subscribeDocumentHidden,
    getDocumentHiddenSnapshot,
    getDocumentHiddenServerSnapshot,
  );
}

/** Works out Pyro's mood from what's happening; speaking wins when the voice is on. */
export function usePyroMood(m: { listening: boolean; thinking: boolean; alert: boolean }): PyroMood {
  const { speaking } = useVoiceState();
  if (m.alert) return "alert";
  if (m.listening) return "listening";
  if (speaking) return "speaking";
  if (m.thinking) return "thinking";
  return "idle";
}

/** Big version: the voice ring with the bot in the middle. */
export function PyroPresence({
  mood,
  stream,
  size = 168,
  lang = "en",
}: {
  mood: PyroMood;
  stream?: MediaStream | null;
  size?: number;
  lang?: "en" | "es";
}) {
  const ringState =
    mood === "listening" ? "listening" : mood === "speaking" ? "speaking" : mood === "idle" ? "idle" : "processing";
  const style = MOOD_STYLE[mood];
  const reducedMotion = useReducedMotion();
  const documentHidden = useDocumentHidden();
  const ringPaused = documentHidden || reducedMotion;
  const badgeRef = useRef<HTMLParagraphElement>(null);
  const mountedRef = useRef(false);
  const avatarSize = Math.round(size * 0.44);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const badge = badgeRef.current;
    if (!badge || reducedMotion) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        badge,
        { scale: 0.93, opacity: 0.72 },
        { scale: 1, opacity: 1, duration: 0.34, ease: "power3.out", force3D: true, clearProps: "transform,opacity" },
      );
    }, badge);
    return () => ctx.revert();
  }, [mood, reducedMotion]);

  return (
    <div className="flex flex-col items-center gap-2.5">
      {/* No overflow-hidden: BotAvatar uses a 1.5x overscan canvas for hops & antennae */}
      <div className="relative grid place-items-center rounded-full" style={{ width: size, height: size }}>
        <ThermalPulseRing
          active={mood === "alert" || mood === "listening"}
          tone={mood === "alert" ? "ember" : "brand"}
          className="inset-3"
        />
        <VoiceRing
          size={size}
          state={ringState}
          stream={mood === "listening" ? stream ?? undefined : undefined}
          level={mood === "speaking" ? speakingLevel : undefined}
          emotion={mood === "alert" ? "negative" : mood === "speaking" ? "positive" : "calm"}
          theme="dark"
          hoverBend={!reducedMotion}
          paused={ringPaused}
          aria-label={`Pyro: ${label[lang][mood]}`}
          className="absolute inset-0"
        />
        <div className="relative z-10 grid place-items-center">
          <BotAvatar
            type="mech"
            shading="plastic"
            theme="dark"
            state={mood === "idle" || mood === "listening" ? "default" : "working"}
            size={avatarSize}
            paused={ringPaused}
            aria-hidden="true"
          />
        </div>
      </div>

      <p
        ref={badgeRef}
        className={cn(
          "lg-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[12.5px] font-semibold tracking-[0.01em] transition-colors duration-200",
          style.pill,
        )}
        aria-live="polite"
      >
        <span aria-hidden="true" className="relative inline-flex size-2 shrink-0 items-center justify-center">
          {style.pulse && (
            <span
              className={cn(
                "absolute inline-flex size-full rounded-full opacity-75 motion-safe:animate-ping",
                style.dot,
              )}
            />
          )}
          <span className={cn("relative inline-flex size-1.5 rounded-full", style.dot)} />
        </span>
        {label[lang][mood]}
      </p>
    </div>
  );
}

/** Small version for the chat header. */
export function PyroBadge({ mood, lang = "en" }: { mood: PyroMood; lang?: "en" | "es" }) {
  const style = MOOD_STYLE[mood];
  const reducedMotion = useReducedMotion();
  const documentHidden = useDocumentHidden();
  const badgeRef = useRef<HTMLSpanElement>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const badge = badgeRef.current;
    if (!badge || reducedMotion) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        badge,
        { scale: 0.92, opacity: 0.72 },
        { scale: 1, opacity: 1, duration: 0.3, ease: "power3.out", force3D: true, clearProps: "transform,opacity" },
      );
    }, badge);
    return () => ctx.revert();
  }, [mood, reducedMotion]);

  return (
    <span className="inline-flex items-center gap-2">
      {/* No overflow-hidden so BotAvatar's 1.5x overscan canvas never clips */}
      <span
        className={cn(
          "relative grid size-9 shrink-0 place-items-center rounded-full border bg-fill/70 backdrop-blur-md transition-[border-color,box-shadow] duration-300",
          style.badgeRing,
        )}
      >
        <BotAvatar
          type="mech"
          shading="plastic"
          theme="dark"
          state={mood === "idle" || mood === "listening" ? "default" : "working"}
          size={28}
          paused={documentHidden || reducedMotion}
          aria-hidden="true"
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute -bottom-0.5 -right-0.5 z-10 size-2.5 rounded-full border-2 border-surface",
            style.dot,
            style.pulse && "motion-safe:animate-pulse",
          )}
        />
      </span>
      <span
        ref={badgeRef}
        aria-live="polite"
        className={cn(
          "lg-pill hidden items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold tracking-[0.01em] transition-colors duration-200 sm:inline-flex",
          style.pill,
        )}
      >
        <span aria-hidden="true" className="relative inline-flex size-2 shrink-0 items-center justify-center">
          {style.pulse && (
            <span
              className={cn(
                "absolute inline-flex size-full rounded-full opacity-75 motion-safe:animate-ping",
                style.dot,
              )}
            />
          )}
          <span className={cn("relative inline-flex size-1.5 rounded-full", style.dot)} />
        </span>
        {label[lang][mood]}
      </span>
    </span>
  );
}

