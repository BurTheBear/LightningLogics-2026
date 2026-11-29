"use client";

// Pick Pyro's voice: a persona (style), the exact voice (best ones first,
// with a Preview button on each), speed / pitch / volume, and whether Pyro
// reads every answer out loud.

import { useEffect, useRef, useState } from "react";
import { Check, Play, Sparkles, Volume2, X } from "lucide-react";
import {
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
  en: "Hi, I'm Pyro. The grill is on watch, everything else is clear, and the fire blanket is loaded.",
  es: "Hola, soy Pyro. La parrilla está en observación, todo lo demás está despejado y la manta está cargada.",
};

const t = {
  en: {
    title: "Pyro's voice",
    style: "Style",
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
    tip: "Tip: Edge has the most natural voices (Microsoft “Natural”). On a Mac, add Premium voices in System Settings › Accessibility › Spoken Content.",
    close: "Done",
    preview: "Preview",
  },
  es: {
    title: "Voz de Pyro",
    style: "Estilo",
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
    tip: "Consejo: Edge tiene las voces más naturales (Microsoft “Natural”). En Mac, agrega voces Premium en Configuración › Accesibilidad › Contenido hablado.",
    close: "Listo",
    preview: "Escuchar",
  },
};

export function VoiceSettings({ lang, open, onClose }: { lang: VoiceLang; open: boolean; onClose: () => void }) {
  const { prefs, voices, speaking } = useVoiceState();
  const [showAll, setShowAll] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const s = t[lang];
  const ranked = rankedVoices(voices, lang);
  const chosen = prefs.voice[lang] ?? ranked[0]?.voice.voiceURI;
  const list = showAll ? ranked : ranked.slice(0, 6);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const slider = (key: "rate" | "pitch" | "volume", label: string, min: number, max: number) => (
    <label className="block">
      <span className="flex justify-between text-[13.5px] text-ink-2">
        {label} <span className="tabular-nums text-ink">{prefs[key].toFixed(2)}×</span>
      </span>
      <input
        id={`voice-${key}`}
        type="range"
        min={min}
        max={max}
        step={0.05}
        value={prefs[key]}
        onChange={(e) => setPrefs({ [key]: Number(e.target.value), persona: "custom" })}
        className="mt-1 w-full accent-[var(--ember)]"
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
      aria-labelledby="voice-title"
      className="m-auto max-h-[88svh] w-[min(560px,94vw)] overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/30"
    >
      <div className="flex max-h-[88svh] flex-col">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="voice-title" className="flex items-center gap-2 text-[17px] font-semibold">
            <Volume2 className="size-5" /> {s.title}
          </h2>
          <button onClick={onClose} aria-label={s.close} className="press grid size-8 place-items-center rounded-full hover:bg-black/5">
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <section>
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.05em] text-ink-2">{s.style}</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PERSONAS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    applyPersona(p.id);
                    pyroSpeak(SAMPLE[lang], lang, { rate: p.rate, pitch: p.pitch, volume: p.volume });
                  }}
                  aria-pressed={prefs.persona === p.id}
                  className={cn(
                    "press rounded-xl border px-3 py-2 text-left transition-colors",
                    prefs.persona === p.id ? "border-ink bg-[#eef2f7]" : "border-line hover:border-[#cdd6e2]",
                  )}
                >
                  <span className="block text-[14px] font-medium">{p.name[lang]}</span>
                  <span className="block text-[12.5px] text-ink-2">{p.blurb[lang]}</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.05em] text-ink-2">{s.voice}</h3>
            {ranked.length === 0 ? (
              <p className="mt-2 text-[14px] text-ink-2">{s.none}</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {list.map(({ voice, quality }) => (
                  <li key={voice.voiceURI} className="flex items-center gap-3 px-3 py-2">
                    <button
                      onClick={() => setPrefs({ voice: { [lang]: voice.voiceURI } })}
                      aria-pressed={chosen === voice.voiceURI}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", chosen === voice.voiceURI ? "border-ink bg-ink text-white" : "border-line")}>
                        {chosen === voice.voiceURI && <Check className="size-3" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[14.5px] font-medium">{voiceLabel(voice)}</span>
                        <span className="block truncate text-[12.5px] text-ink-3">{voice.lang}{voice.localService ? "" : " · online"}</span>
                      </span>
                    </button>
                    {quality !== "basic" && (
                      <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium", quality === "best" ? "bg-ember-soft text-ember" : "bg-[#eef2f7] text-ink-2")}>
                        {quality === "best" && <Sparkles className="size-3" />}
                        {quality === "best" ? s.best : s.good}
                      </span>
                    )}
                    <button
                      onClick={() => pyroSpeak(SAMPLE[lang], lang, { voiceURI: voice.voiceURI })}
                      aria-label={`${s.preview}: ${voiceLabel(voice)}`}
                      className="press grid size-8 shrink-0 place-items-center rounded-full bg-[#f1f4f8] hover:bg-[#e6ebf2]"
                    >
                      <Play className="size-3.5 fill-current" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {ranked.length > 6 && (
              <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-[13.5px] font-medium text-ink underline underline-offset-4">
                {showAll ? s.fewer : s.more(ranked.length - 6)}
              </button>
            )}
          </section>

          <section className="space-y-3">
            {slider("rate", s.speed, 0.6, 1.6)}
            {slider("pitch", s.pitch, 0.5, 1.6)}
            {slider("volume", s.volume, 0.2, 1)}
          </section>

          <label className="flex items-start gap-3">
            <input
              id="voice-speak-all"
              type="checkbox"
              checked={prefs.speakAll}
              onChange={(e) => setPrefs({ speakAll: e.target.checked })}
              className="mt-1 size-4 accent-[var(--ember)]"
            />
            <span>
              <span className="block text-[14.5px] font-medium">{s.speakAll}</span>
              <span className="block text-[13px] text-ink-2">{s.speakAllSub}</span>
            </span>
          </label>

          <p className="text-[12.5px] text-ink-3">{s.tip}</p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
          <button
            onClick={() => (speaking ? pyroStop() : pyroSpeak(SAMPLE[lang], lang))}
            className="press inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-[13.5px] font-medium hover:bg-black/[0.03]"
          >
            <Play className="size-3.5 fill-current" /> {s.test}
          </button>
          <button onClick={onClose} className="press rounded-full bg-ink px-4 py-1.5 text-[13.5px] font-medium text-white hover:bg-[#2c2925]">
            {s.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}
