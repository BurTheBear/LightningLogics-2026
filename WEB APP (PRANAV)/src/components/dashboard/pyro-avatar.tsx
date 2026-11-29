"use client";

// Pyro's face: an animated bot (bot-avatars) inside a voice ring (voice-ring)
// that follows the conversation: idle, listening to you, thinking, speaking
// (moves with Pyro's voice), or alert during a fire.

import { BotAvatar } from "bot-avatars";
import { VoiceRing } from "voice-ring";
import { speakingLevel, useVoiceState } from "@/lib/pyro-voice";
import { cn } from "@/lib/utils";

export type PyroMood = "idle" | "listening" | "thinking" | "speaking" | "alert";

const label = {
  en: { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking", alert: "Fire alert" },
  es: { idle: "Listo", listening: "Escuchando", thinking: "Pensando", speaking: "Hablando", alert: "Alerta de fuego" },
};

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
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative grid place-items-center" style={{ width: size, height: size }}>
        <VoiceRing
          size={size}
          state={ringState}
          stream={mood === "listening" ? stream ?? undefined : undefined}
          level={mood === "speaking" ? speakingLevel : undefined}
          emotion={mood === "alert" ? "negative" : mood === "speaking" ? "positive" : "calm"}
          theme="light"
          hoverBend
          aria-label={`Pyro: ${label[lang][mood]}`}
          className="absolute inset-0"
        />
        <BotAvatar type="mech" state={mood === "idle" || mood === "listening" ? "default" : "working"} size={Math.round(size * 0.42)} />
      </div>
      <p className={cn("text-[13px] font-medium", mood === "alert" ? "text-ember" : "text-ink-2")} aria-live="polite">
        {label[lang][mood]}
      </p>
    </div>
  );
}

/** Small version for the chat header. */
export function PyroBadge({ mood, lang = "en" }: { mood: PyroMood; lang?: "en" | "es" }) {
  return (
    <span className="inline-flex items-center gap-2">
      <BotAvatar type="mech" state={mood === "idle" || mood === "listening" ? "default" : "working"} size={32} />
      <span className={cn("hidden text-[13px] font-medium sm:inline", mood === "alert" ? "text-ember" : "text-ink-2")}>
        {label[lang][mood]}
      </span>
    </span>
  );
}
