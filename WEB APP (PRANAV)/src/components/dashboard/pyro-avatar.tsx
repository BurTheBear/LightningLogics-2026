"use client";

// Pyro's face: an animated bot (bot-avatars) inside a voice ring (voice-ring)
// that follows the conversation: idle, listening to you, thinking, speaking
// (moves with Pyro's voice), or alert during a fire.

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { BotAvatar } from "bot-avatars";
import { VoiceRing } from "voice-ring";
import { speakingLevel, useVoiceState } from "@/lib/pyro-voice";
import { cn } from "@/lib/utils";

export type PyroMood = "idle" | "listening" | "thinking" | "speaking" | "alert";

const label = {
  en: { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking", alert: "Fire alert" },
  es: { idle: "Listo", listening: "Escuchando", thinking: "Pensando", speaking: "Hablando", alert: "Alerta de fuego" },
};

const MOOD_STYLE: Record<
  PyroMood,
  { pill: string; dot: string; core: string; pulse: boolean }
> = {
  idle: {
    pill: "border-white/[0.14] bg-white/[0.07] text-ink-2",
    dot: "bg-ok",
    core: "border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]",
    pulse: false,
  },
  listening: {
    pill: "border-brand/35 bg-brand/[0.14] text-ink",
    dot: "bg-brand",
    core: "border-brand/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.20),0_0_24px_-6px_rgba(2,151,222,0.55)]",
    pulse: true,
  },
  thinking: {
    pill: "border-warn/30 bg-warn-soft text-warn",
    dot: "bg-warn",
    core: "border-warn/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_24px_-8px_rgba(255,180,94,0.45)]",
    pulse: true,
  },
  speaking: {
    pill: "border-ok/35 bg-ok-soft text-ok",
    dot: "bg-ok",
    core: "border-ok/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.20),0_0_24px_-6px_rgba(61,190,139,0.50)]",
    pulse: true,
  },
  alert: {
    pill: "border-ember/45 bg-ember-soft text-ember",
    dot: "bg-ember",
    core: "border-ember/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_28px_-6px_rgba(252,115,77,0.65)]",
    pulse: true,
  },
};

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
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
export function PyroPresence({ mood, stream, size = 168, lang = "en" }: { mood: PyroMood; stream?: MediaStream | null; size?: number; lang?: "en" | "es" }) {
  const ringState = mood === "listening" ? "listening" : mood === "speaking" ? "speaking" : mood === "idle" ? "idle" : "processing";
  const style = MOOD_STYLE[mood];
  const badgeRef = useRef<HTMLParagraphElement>(null);
  const mountedRef = useRef(false);
  const avatarSize = Math.round(size * 0.42);
  const coreSize = Math.round(size * 0.56);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const badge = badgeRef.current;
    if (!badge || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        badge,
        { scale: 0.93, opacity: 0.7 },
        { scale: 1, opacity: 1, duration: 0.34, ease: "power3.out", clearProps: "transform,opacity" },
      );
    }, badge);
    return () => ctx.revert();
  }, [mood]);

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="relative grid place-items-center" style={{ width: size, height: size }}>
        <VoiceRing
          size={size}
          state={ringState}
          stream={mood === "listening" ? stream ?? undefined : undefined}
          level={mood === "speaking" ? speakingLevel : undefined}
          emotion={mood === "alert" ? "negative" : mood === "speaking" ? "positive" : "calm"}
          theme="dark"
          hoverBend
          aria-label={`Pyro: ${label[lang][mood]}`}
          className="absolute inset-0"
        />
        <div
          style={{ width: coreSize, height: coreSize }}
          className={cn(
            "relative grid place-items-center rounded-full border bg-app/55 backdrop-blur-md transition-[border-color,box-shadow] duration-300",
            style.core,
          )}
        >
          <BotAvatar type="mech" state={mood === "idle" || mood === "listening" ? "default" : "working"} size={avatarSize} />
        </div>
      </div>

      <p
        ref={badgeRef}
        className={cn(
          "obsidian-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[12.5px] font-semibold tracking-[0.01em] transition-colors duration-200",
          style.pill,
        )}
        aria-live="polite"
      >
        <span
          aria-hidden
          className={cn("size-1.5 shrink-0 rounded-full", style.dot, style.pulse && "motion-safe:animate-pulse")}
        />
        {label[lang][mood]}
      </p>
    </div>
  );
}

/** Small version for the chat header. */
export function PyroBadge({ mood, lang = "en" }: { mood: PyroMood; lang?: "en" | "es" }) {
  const style = MOOD_STYLE[mood];
  const badgeRef = useRef<HTMLSpanElement>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const badge = badgeRef.current;
    if (!badge || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        badge,
        { scale: 0.92, opacity: 0.7 },
        { scale: 1, opacity: 1, duration: 0.3, ease: "power3.out", clearProps: "transform,opacity" },
      );
    }, badge);
    return () => ctx.revert();
  }, [mood]);

  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cn(
          "relative grid size-9 shrink-0 place-items-center rounded-full border bg-app/65 backdrop-blur-md transition-[border-color,box-shadow] duration-300",
          style.core,
        )}
      >
        <BotAvatar type="mech" state={mood === "idle" || mood === "listening" ? "default" : "working"} size={28} />
        <span
          aria-hidden
          className={cn(
            "absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#14181c]",
            style.dot,
            style.pulse && "motion-safe:animate-pulse",
          )}
        />
      </span>
      <span
        ref={badgeRef}
        aria-live="polite"
        className={cn(
          "obsidian-pill hidden items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold tracking-[0.01em] transition-colors duration-200 sm:inline-flex",
          style.pill,
        )}
      >
        <span
          aria-hidden
          className={cn("size-1.5 shrink-0 rounded-full", style.dot, style.pulse && "motion-safe:animate-pulse")}
        />
        {label[lang][mood]}
      </span>
    </span>
  );
}
