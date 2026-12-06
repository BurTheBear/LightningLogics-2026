"use client";

// Pick Pyro's voice: a persona (style), the exact voice (best ones first,
// with a Preview button on each), speed / pitch / volume, and whether Pyro
// reads every answer out loud.

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Check, Play, Sparkles, Square, Volume2, X } from "lucide-react";
import {
  ELEVEN_VOICES,
  PERSONAS,
  pyroSpeak,
  pyroStop,
  rankedVoices,
  setPrefs,
  applyPersona,
  useVoiceState,
  voiceLabel,
  type VoiceLang,
} from "@/lib/pyro-voice";
import { cn } from "@/lib/utils";

const SAMPLE: Record<VoiceLang, string> = {
  en: "Hi, I'm Pyro. The grill is on watch, everything else is clear, and the AEGIS-DRAG passive fire blanket is ready.",
  es: "Hola, soy Pyro. La parrilla está en observación, todo lo demás está despejado y la manta pasiva AEGIS-DRAG está lista.",
};

const t = {
  en: {
    title: "Pyro's voice",
    style: "Style",
    custom: "Custom",
    voice: "Voice",
    best: "Best",
    good: "Good",
    more: (n: number) => `More voices (${n})`,
    fewer: "Fewer voices",
    none: "No voices for this language on this device. Try Chrome or Edge, or add a voice in your computer's language settings.",
    speed: "Speed",
    pitch: "Pitch",
    volume: "Volume",
    speakAll: "Read every answer out loud",
    speakAllSub: "Otherwise Pyro only talks back when you ask with the mic.",
    test: "Test this voice",
    stop: "Stop preview",
    speaking: "Speaking",
    tip: "Tip: Edge has the most natural voices (Microsoft “Natural”). On a Mac, add Premium voices in System Settings › Accessibility › Spoken Content.",
    close: "Done",
    preview: "Preview",
    engine: "Voice engine",
    eleven: "ElevenLabs",
    elevenSub: "Most natural. Needs internet.",
    device: "This device",
    deviceSub: "Free, works offline.",
    elevenVoices: "ElevenLabs voice",
    elevenDown: "ElevenLabs isn’t set up on the server yet, so Pyro is using this device’s voices.",
    elevenOk: "Connected",
    deviceVoices: "Backup voice on this device",
  },
  es: {
    title: "Voz de Pyro",
    style: "Estilo",
    custom: "Personalizado",
    voice: "Voz",
    best: "Mejor",
    good: "Buena",
    more: (n: number) => `Más voces (${n})`,
    fewer: "Menos voces",
    none: "No hay voces en este idioma en este equipo. Prueba Chrome o Edge, o agrega una voz en la configuración de idioma.",
    speed: "Velocidad",
    pitch: "Tono",
    volume: "Volumen",
    speakAll: "Leer todas las respuestas en voz alta",
    speakAllSub: "Si no, Pyro solo responde en voz alta cuando preguntas con el micrófono.",
    test: "Probar esta voz",
    stop: "Detener prueba",
    speaking: "Hablando",
    tip: "Consejo: Edge tiene las voces más naturales (Microsoft “Natural”). En Mac, agrega voces Premium en Configuración › Accesibilidad › Contenido hablado.",
    close: "Listo",
    preview: "Escuchar",
    engine: "Motor de voz",
    eleven: "ElevenLabs",
    elevenSub: "La más natural. Necesita internet.",
    device: "Este equipo",
    deviceSub: "Gratis, funciona sin internet.",
    elevenVoices: "Voz de ElevenLabs",
    elevenDown: "ElevenLabs aún no está configurado en el servidor, así que Pyro usa las voces de este equipo.",
    elevenOk: "Conectado",
    deviceVoices: "Voz de respaldo en este equipo",
  },
};

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

export function VoiceSettings({ lang, open, onClose }: { lang: VoiceLang; open: boolean; onClose: () => void }) {
  const { prefs, voices, speaking, eleven } = useVoiceState();
  const elevenOn = prefs.engine === "eleven";
  const [showAll, setShowAll] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const speakingBadgeRef = useRef<HTMLSpanElement>(null);
  const s = t[lang];
  const ranked = rankedVoices(voices, lang);
  const chosen = prefs.voice[lang] ?? ranked[0]?.voice.voiceURI;
  const list = showAll ? ranked : ranked.slice(0, 6);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      if (!prefersReducedMotion()) {
        gsap.fromTo(
          d,
          { opacity: 0, y: 12, scale: 0.975 },
          { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: "power3.out", clearProps: "transform,opacity" },
        );
      }
    }
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    const badge = speakingBadgeRef.current;
    if (!speaking || !badge || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        badge,
        { scale: 0.9, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.28, ease: "power3.out", clearProps: "transform,opacity" },
      );
    }, badge);
    return () => ctx.revert();
  }, [speaking]);

  const slider = (key: "rate" | "pitch" | "volume", label: string, min: number, max: number) => (
    <label className="block">
      <span className="flex items-center justify-between text-[13.5px] font-medium text-ink-2">
        <span>{label}</span>
        <span className="obsidian-pill rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums text-ink">
          {prefs[key].toFixed(2)}×
        </span>
      </span>
      <input
        id={`voice-${key}`}
        type="range"
        min={min}
        max={max}
        step={0.05}
        value={prefs[key]}
        onChange={(e) => setPrefs({ [key]: Number(e.target.value), persona: "custom" })}
        className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/[0.12] accent-[var(--brand)]"
      />
    </label>
  );

  return (
    <dialog
      ref={dialog}
      onClose={() => {
        pyroStop();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      aria-labelledby="voice-title"
      className="obsidian-popover m-auto max-h-[88svh] w-[min(580px,94vw)] overflow-hidden rounded-[24px] p-0 text-ink backdrop:bg-black/60 backdrop:backdrop-blur-md"
    >
      <div className="flex max-h-[88svh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.10] bg-white/[0.02] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.12] bg-white/[0.06] text-brand">
              <Volume2 className="size-4.5" aria-hidden />
            </span>
            <h2 id="voice-title" className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">
              {s.title}
            </h2>
            {speaking && (
              <span
                ref={speakingBadgeRef}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ok/30 bg-ok-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-ok"
              >
                <span className="size-1.5 rounded-full bg-ok motion-safe:animate-pulse" aria-hidden />
                {s.speaking}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={s.close}
            className="press obsidian-pill grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">{s.engine}</h3>
              {elevenOn && eleven === "ok" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/30 bg-ok-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-ok">
                  <span className="size-1.5 rounded-full bg-ok" aria-hidden />
                  {s.elevenOk}
                </span>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              {(
                [
                  ["eleven", s.eleven, s.elevenSub],
                  ["browser", s.device, s.deviceSub],
                ] as const
              ).map(([id, name, sub]) => {
                const active = prefs.engine === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPrefs({ engine: id })}
                    aria-pressed={active}
                    className={cn(
                      "press apple-metric-tile relative flex flex-col items-start px-3.5 py-2.5 text-left transition-[border-color,background-color,box-shadow,transform] duration-150",
                      active &&
                        "border-brand/55 bg-brand/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(2,151,222,0.22)]",
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-ink">{name}</span>
                      {active && (
                        <span className="grid size-4 shrink-0 place-items-center rounded-full bg-brand text-on-brand">
                          <Check className="size-2.5" strokeWidth={3} aria-hidden />
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">{sub}</span>
                  </button>
                );
              })}
            </div>
            {elevenOn && eleven === "down" && (
              <p className="mt-2.5 rounded-xl border border-ember/30 bg-ember-soft px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink-2">
                {s.elevenDown}
              </p>
            )}
          </section>

          {elevenOn && eleven !== "down" && (
            <section>
              <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">{s.elevenVoices}</h3>
              <ul className="mt-2.5 divide-y divide-white/[0.08] overflow-hidden rounded-2xl border border-white/[0.10] bg-app/45">
                {ELEVEN_VOICES.map((v) => {
                  const selected = prefs.elevenVoice === v.id;
                  return (
                    <li
                      key={v.id}
                      className={cn(
                        "flex items-center gap-3 px-3.5 py-2.5 transition-colors duration-150 hover:bg-white/[0.03]",
                        selected && "bg-white/[0.04]",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setPrefs({ elevenVoice: v.id })}
                        aria-pressed={selected}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-full border transition-[background-color,border-color,box-shadow] duration-150",
                            selected
                              ? "border-brand bg-brand text-on-brand shadow-[0_0_12px_-2px_rgba(2,151,222,0.65)]"
                              : "border-white/[0.20] bg-white/[0.03]",
                          )}
                        >
                          {selected && <Check className="size-3" strokeWidth={3} aria-hidden />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium text-ink">{v.name}</span>
                          <span className="block truncate text-[12px] text-ink-3">{v.blurb[lang]} · EN + ES</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => pyroSpeak(SAMPLE[lang], lang, { elevenVoice: v.id })}
                        aria-label={`${s.preview}: ${v.name}`}
                        className="press obsidian-pill grid size-8 shrink-0 place-items-center rounded-full text-ink"
                      >
                        <Play className="size-3.5 fill-current" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">{s.style}</h3>
              {prefs.persona === "custom" && (
                <span className="obsidian-pill rounded-full px-2.5 py-0.5 text-[11.5px] font-medium text-ink-2">
                  {s.custom}
                </span>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {PERSONAS.map((p) => {
                const active = prefs.persona === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      applyPersona(p.id);
                      pyroSpeak(SAMPLE[lang], lang, { rate: p.rate, pitch: p.pitch, volume: p.volume });
                    }}
                    aria-pressed={active}
                    className={cn(
                      "press apple-metric-tile relative flex flex-col items-start px-3.5 py-2.5 text-left transition-[border-color,background-color,box-shadow,transform] duration-150",
                      active &&
                        "border-brand/55 bg-brand/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(2,151,222,0.22)]",
                    )}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-ink">{p.name[lang]}</span>
                      {active && (
                        <span className="grid size-4 shrink-0 place-items-center rounded-full bg-brand text-on-brand">
                          <Check className="size-2.5" strokeWidth={3} aria-hidden />
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">{p.blurb[lang]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">{elevenOn ? s.deviceVoices : s.voice}</h3>
            {ranked.length === 0 ? (
              <p className="apple-metric-tile mt-2.5 px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">{s.none}</p>
            ) : (
              <ul className="mt-2.5 divide-y divide-white/[0.08] overflow-hidden rounded-2xl border border-white/[0.10] bg-app/45">
                {list.map(({ voice, quality }) => {
                  const selected = chosen === voice.voiceURI;
                  return (
                    <li
                      key={voice.voiceURI}
                      className={cn(
                        "flex items-center gap-3 px-3.5 py-2.5 transition-colors duration-150 hover:bg-white/[0.03]",
                        selected && "bg-white/[0.04]",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setPrefs({ voice: { [lang]: voice.voiceURI } })}
                        aria-pressed={selected}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-full border transition-[background-color,border-color,box-shadow] duration-150",
                            selected
                              ? "border-brand bg-brand text-on-brand shadow-[0_0_12px_-2px_rgba(2,151,222,0.65)]"
                              : "border-white/[0.20] bg-white/[0.03]",
                          )}
                        >
                          {selected && <Check className="size-3" strokeWidth={3} aria-hidden />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium text-ink">{voiceLabel(voice)}</span>
                          <span className="block truncate text-[12px] text-ink-3">
                            {voice.lang}
                            {voice.localService ? "" : " · online"}
                          </span>
                        </span>
                      </button>
                      {quality !== "basic" && (
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                            quality === "best"
                              ? "border border-ember/30 bg-ember-soft text-ember"
                              : "obsidian-pill text-ink-2",
                          )}
                        >
                          {quality === "best" && <Sparkles className="size-3" aria-hidden />}
                          {quality === "best" ? s.best : s.good}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => pyroSpeak(SAMPLE[lang], lang, { voiceURI: voice.voiceURI })}
                        aria-label={`${s.preview}: ${voiceLabel(voice)}`}
                        className="press obsidian-pill grid size-8 shrink-0 place-items-center rounded-full text-ink"
                      >
                        <Play className="size-3.5 fill-current" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {ranked.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="press obsidian-pill mt-2.5 inline-flex items-center rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink"
              >
                {showAll ? s.fewer : s.more(ranked.length - 6)}
              </button>
            )}
          </section>

          <section className="apple-metric-tile space-y-4 p-4">
            {slider("rate", s.speed, 0.6, 1.6)}
            {slider("pitch", s.pitch, 0.5, 1.6)}
            {slider("volume", s.volume, 0.2, 1)}
          </section>

          <label className="apple-metric-tile flex cursor-pointer items-center justify-between gap-4 px-4 py-3.5">
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold text-ink">{s.speakAll}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{s.speakAllSub}</span>
            </span>
            <span className="relative inline-flex shrink-0 items-center">
              <input
                id="voice-speak-all"
                type="checkbox"
                checked={prefs.speakAll}
                onChange={(e) => setPrefs({ speakAll: e.target.checked })}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "flex h-6 w-11 items-center rounded-full border p-0.5 transition-colors duration-200 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand",
                  prefs.speakAll
                    ? "border-brand/60 bg-brand"
                    : "border-white/[0.16] bg-white/[0.10]",
                )}
              >
                <span
                  className={cn(
                    "size-4.5 rounded-full bg-ink shadow-[0_2px_6px_rgba(0,0,0,0.45)] motion-safe:transition-transform motion-safe:duration-200",
                    prefs.speakAll ? "translate-x-5" : "translate-x-0",
                  )}
                />
              </span>
            </span>
          </label>

          <p className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink-3">
            {s.tip}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/[0.10] bg-surface/60 px-5 py-3.5 backdrop-blur-xl">
          <button
            type="button"
            onClick={() => (speaking ? pyroStop() : pyroSpeak(SAMPLE[lang], lang))}
            className="press obsidian-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium text-ink"
          >
            {speaking ? (
              <Square className="size-3 fill-current text-ember" aria-hidden />
            ) : (
              <Play className="size-3.5 fill-current" aria-hidden />
            )}
            {speaking ? s.stop : s.test}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ios-cta-primary px-5 py-2 text-[13.5px]"
          >
            {s.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}
