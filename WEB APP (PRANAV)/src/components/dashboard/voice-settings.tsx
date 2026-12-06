"use client";

// Pick Pyro's voice: a persona (style), the exact voice (best ones first,
// with a Preview button on each), speed / pitch / volume, and whether Pyro
// reads every answer out loud.

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Check, Play, Sparkles, Square, Volume2, X } from "lucide-react";
import { VoiceRing } from "voice-ring";
import { ThinkingOrb } from "thinking-orbs";
import {
  ELEVEN_VOICES,
  PERSONAS,
  applyPersona,
  pyroSpeak,
  pyroStop,
  rankedVoices,
  setPrefs,
  speakingLevel,
  useVoiceState,
  voiceLabel,
  type VoiceLang,
} from "@/lib/pyro-voice";
import { cn } from "@/lib/utils";
import {
  LiquidGlassPill,
  LiquidGlassSlider,
  LiquidSwitch,
} from "./liquid-glass";
import { usePointerGlow, useReducedMotion } from "./motion-primitives";

const SAMPLE: Record<VoiceLang, string> = {
  en: "Hi, I'm Pyro. The grill is on watch, everything else is clear, and the AEGIS-DRAG passive fire blanket is ready.",
  es: "Hola, soy Pyro. La parrilla está en observación, todo lo demás está despejado y la manta pasiva AEGIS-DRAG está lista.",
};

const RING_EMOTION_COLORS = {
  positive: { r: 61, g: 190, b: 139 },
  calm: { r: 2, g: 151, b: 222 },
} as const;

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

function formatMultiplier(value: number): string {
  const rounded = Math.round(value * 100);
  return `${(rounded / 100).toFixed(rounded % 10 === 0 ? 1 : 2)}×`;
}

function PersonaCapsule({
  name,
  blurb,
  active,
  onSelect,
}: {
  name: string;
  blurb: string;
  active: boolean;
  onSelect: () => void;
}) {
  const { ref, handlers } = usePointerGlow<HTMLButtonElement>();

  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      {...handlers}
      className={cn(
        "lg-pill press relative flex flex-col items-start overflow-hidden rounded-[20px] px-3.5 py-2.5 text-left",
        active && "lg-tint-brand",
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="text-[13.5px] font-semibold tracking-[-0.01em] text-ink">
          {name}
        </span>
        {active && (
          <span className="grid size-4.5 shrink-0 place-items-center rounded-full bg-[#0297de] text-[#02070a] shadow-[0_0_12px_-2px_rgba(2,151,222,0.75)]">
            <Check className="size-2.5" strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <span
        className={cn(
          "mt-0.5 block text-[12px] leading-snug",
          active ? "text-[#cbd5dd]" : "text-ink-2",
        )}
      >
        {blurb}
      </span>
    </button>
  );
}

export function VoiceSettings({
  lang,
  open,
  onClose,
}: {
  lang: VoiceLang;
  open: boolean;
  onClose: () => void;
}) {
  const { prefs, voices, speaking, eleven } = useVoiceState();
  const elevenOn = prefs.engine === "eleven";
  const reducedMotion = useReducedMotion();
  const [showAll, setShowAll] = useState(false);
  const [previewingUri, setPreviewingUri] = useState<string | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  const speakingBadgeRef = useRef<HTMLSpanElement>(null);
  const sheetTweenRef = useRef<gsap.core.Tween | null>(null);
  const openRef = useRef(open);
  const reducedMotionRef = useRef(reducedMotion);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  const s = t[lang];
  const ranked = rankedVoices(voices, lang);
  const chosen = prefs.voice[lang] ?? ranked[0]?.voice.voiceURI;
  const list = showAll ? ranked : ranked.slice(0, 6);
  const activePreviewUri = speaking ? previewingUri : null;
  const volumePct = Math.round(prefs.volume * 100);

  const handleRequestClose = useCallback(() => {
    pyroStop();
    setPreviewingUri(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;

    if (open) {
      sheetTweenRef.current?.kill();
      sheetTweenRef.current = null;

      if (!d.open) {
        d.showModal();
      }

      if (reducedMotionRef.current) {
        gsap.set(d, { clearProps: "transform,opacity" });
      } else {
        sheetTweenRef.current = gsap.fromTo(
          d,
          { scale: 0.94, y: 12, opacity: 0 },
          {
            scale: 1,
            y: 0,
            opacity: 1,
            duration: 0.28,
            ease: "power3.out",
            force3D: true,
            clearProps: "transform,opacity",
            onComplete: () => {
              sheetTweenRef.current = null;
            },
          },
        );
      }
      return;
    }

    pyroStop();
    if (!d.open) return;

    sheetTweenRef.current?.kill();
    sheetTweenRef.current = null;

    if (reducedMotionRef.current) {
      gsap.set(d, { clearProps: "transform,opacity" });
      d.close();
    } else {
      sheetTweenRef.current = gsap.to(d, {
        scale: 0.94,
        y: 12,
        opacity: 0,
        duration: 0.16,
        ease: "power2.in",
        force3D: true,
        onComplete: () => {
          sheetTweenRef.current = null;
          gsap.set(d, { clearProps: "transform,opacity" });
          if (d.open) d.close();
        },
      });
    }
  }, [open]);

  useEffect(() => {
    return () => {
      sheetTweenRef.current?.kill();
      sheetTweenRef.current = null;
      if (openRef.current) {
        pyroStop();
      }
    };
  }, []);

  useEffect(() => {
    const badge = speakingBadgeRef.current;
    if (!speaking || !badge || reducedMotion) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        badge,
        { scale: 0.9, opacity: 0 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.26,
          ease: "power3.out",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    }, badge);
    return () => ctx.revert();
  }, [speaking, reducedMotion]);

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        handleRequestClose();
      }}
      onClose={() => {
        pyroStop();
        setPreviewingUri(null);
        if (openRef.current) {
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target === dialog.current && open) {
          handleRequestClose();
        }
      }}
      aria-labelledby="voice-title"
      className="lg-sheet lg-chromatic relative m-auto max-h-[88svh] w-[min(600px,94vw)] overflow-hidden rounded-[28px] p-0 text-ink backdrop:bg-black/65 backdrop:backdrop-blur-md"
    >
      {/* Crisp top optical specular rim */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-8 top-0 z-20 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
      />

      <div className="flex max-h-[88svh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[radial-gradient(58%_120%_at_14%_0%,rgba(2,151,222,0.12)_0%,transparent_72%)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="lg-tint-brand grid size-9 shrink-0 place-items-center rounded-[14px] text-[#7dd3fc]">
              <Volume2 className="size-4.5" aria-hidden />
            </span>
            <h2
              id="voice-title"
              className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink"
            >
              {s.title}
            </h2>
            {speaking && (
              <span ref={speakingBadgeRef} className="inline-flex shrink-0">
                <LiquidGlassPill tone="ok" dot pulse size="xs">
                  {s.speaking}
                </LiquidGlassPill>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label={s.close}
            className="lg-pill press grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">
                {s.engine}
              </h3>
              {elevenOn && eleven === "ok" && (
                <LiquidGlassPill tone="ok" dot size="xs">
                  {s.elevenOk}
                </LiquidGlassPill>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <PersonaCapsule
                name={s.eleven}
                blurb={s.elevenSub}
                active={elevenOn}
                onSelect={() => setPrefs({ engine: "eleven" })}
              />
              <PersonaCapsule
                name={s.device}
                blurb={s.deviceSub}
                active={!elevenOn}
                onSelect={() => setPrefs({ engine: "browser" })}
              />
            </div>
            {elevenOn && eleven === "down" && (
              <p className="lg-well mt-2.5 rounded-[20px] px-4 py-3 text-[12.5px] leading-relaxed text-ink-2">
                {s.elevenDown}
              </p>
            )}
          </section>

          {elevenOn && eleven !== "down" && (
            <section>
              <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">
                {s.elevenVoices}
              </h3>
              <ul className="lg-well mt-2.5 divide-y divide-white/[0.07] overflow-hidden rounded-[20px]">
                {ELEVEN_VOICES.map((v) => {
                  const selected = prefs.elevenVoice === v.id;
                  const isPreviewing = activePreviewUri === `eleven:${v.id}`;
                  return (
                    <li
                      key={v.id}
                      className={cn(
                        "flex items-center gap-3 px-3.5 py-2.5 transition-colors duration-150 hover:bg-white/[0.04]",
                        isPreviewing
                          ? "bg-[#3dbe8b]/[0.09]"
                          : selected && "bg-[#0297de]/[0.09]",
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
                              ? "border-[#0297de] bg-[#0297de] text-[#02070a] shadow-[0_0_14px_-2px_rgba(2,151,222,0.72)]"
                              : "border-white/[0.22] bg-white/[0.04]",
                          )}
                        >
                          {selected && (
                            <Check className="size-3" strokeWidth={3} aria-hidden />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium text-ink">
                            {v.name}
                          </span>
                          <span className="block truncate text-[12px] text-ink-3">
                            {v.blurb[lang]} · EN + ES
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isPreviewing) {
                            pyroStop();
                            setPreviewingUri(null);
                          } else {
                            setPreviewingUri(`eleven:${v.id}`);
                            pyroSpeak(SAMPLE[lang], lang, { elevenVoice: v.id });
                          }
                        }}
                        aria-label={isPreviewing ? `${s.stop}: ${v.name}` : `${s.preview}: ${v.name}`}
                        aria-pressed={isPreviewing}
                        className={cn(
                          "press grid size-8 shrink-0 place-items-center rounded-full transition-[background-color,border-color,box-shadow,color] duration-150",
                          isPreviewing
                            ? "border border-[#ffb45e]/45 bg-[#fc734d] text-[#02070a] shadow-[inset_0_1px_0_rgba(255,255,255,0.40),0_6px_16px_-4px_rgba(252,115,77,0.62)]"
                            : "lg-pill text-ink",
                        )}
                      >
                        {isPreviewing ? (
                          <Square className="size-3 fill-current" aria-hidden />
                        ) : (
                          <Play className="size-3.5 translate-x-[0.5px] fill-current" aria-hidden />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">
                {s.style}
              </h3>
              {prefs.persona === "custom" && (
                <LiquidGlassPill tone="brand" size="xs">
                  {s.custom}
                </LiquidGlassPill>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {PERSONAS.map((p) => (
                <PersonaCapsule
                  key={p.id}
                  name={p.name[lang]}
                  blurb={p.blurb[lang]}
                  active={prefs.persona === p.id}
                  onSelect={() => {
                    applyPersona(p.id);
                    setPreviewingUri(chosen ?? null);
                    pyroSpeak(SAMPLE[lang], lang, {
                      rate: p.rate,
                      pitch: p.pitch,
                      volume: p.volume,
                    });
                  }}
                />
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-[13px] font-semibold tracking-[-0.005em] text-ink-2">
              {elevenOn ? s.deviceVoices : s.voice}
            </h3>
            {ranked.length === 0 ? (
              <p className="lg-well mt-2.5 rounded-[20px] px-4 py-3 text-[13.5px] leading-relaxed text-ink-2">
                {s.none}
              </p>
            ) : (
              <ul className="lg-well mt-2.5 divide-y divide-white/[0.07] overflow-hidden rounded-[20px]">
                {list.map(({ voice, quality }) => {
                  const selected = chosen === voice.voiceURI;
                  const isPreviewing = activePreviewUri === voice.voiceURI;
                  return (
                    <li
                      key={voice.voiceURI}
                      className={cn(
                        "flex items-center gap-3 px-3.5 py-2.5 transition-colors duration-150 hover:bg-white/[0.04]",
                        isPreviewing
                          ? "bg-[#3dbe8b]/[0.09]"
                          : selected && "bg-[#0297de]/[0.09]",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPrefs({ voice: { [lang]: voice.voiceURI } })
                        }
                        aria-pressed={selected}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-full border transition-[background-color,border-color,box-shadow] duration-150",
                            selected
                              ? "border-[#0297de] bg-[#0297de] text-[#02070a] shadow-[0_0_14px_-2px_rgba(2,151,222,0.72)]"
                              : "border-white/[0.22] bg-white/[0.04]",
                          )}
                        >
                          {selected && (
                            <Check className="size-3" strokeWidth={3} aria-hidden />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-medium text-ink">
                            {voiceLabel(voice)}
                          </span>
                          <span className="block truncate text-[12px] text-ink-3">
                            {voice.lang}
                            {voice.localService ? "" : " · online"}
                          </span>
                        </span>
                      </button>

                      {isPreviewing && (
                        <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#3dbe8b]/[0.14] p-0.5 ring-1 ring-inset ring-[#3dbe8b]/30">
                          <ThinkingOrb
                            state="listening"
                            size={20}
                            theme="dark"
                            color="#3dbe8b"
                            paused={!open}
                            aria-hidden="true"
                          />
                        </span>
                      )}

                      {quality !== "basic" && (
                        <LiquidGlassPill
                          tone={quality === "best" ? "ember" : "neutral"}
                          size="xs"
                          className="shrink-0 font-semibold"
                        >
                          {quality === "best" && (
                            <Sparkles className="size-3" aria-hidden />
                          )}
                          {quality === "best" ? s.best : s.good}
                        </LiquidGlassPill>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (isPreviewing) {
                            pyroStop();
                            setPreviewingUri(null);
                          } else {
                            setPreviewingUri(voice.voiceURI);
                            pyroSpeak(SAMPLE[lang], lang, {
                              voiceURI: voice.voiceURI,
                            });
                          }
                        }}
                        aria-label={
                          isPreviewing
                            ? `${s.stop}: ${voiceLabel(voice)}`
                            : `${s.preview}: ${voiceLabel(voice)}`
                        }
                        aria-pressed={isPreviewing}
                        className={cn(
                          "press grid size-8 shrink-0 place-items-center rounded-full transition-[background-color,border-color,box-shadow,color] duration-150",
                          isPreviewing
                            ? "border border-[#ffb45e]/45 bg-[#fc734d] text-[#02070a] shadow-[inset_0_1px_0_rgba(255,255,255,0.40),0_6px_16px_-4px_rgba(252,115,77,0.62)]"
                            : "lg-pill text-ink",
                        )}
                      >
                        {isPreviewing ? (
                          <Square className="size-3 fill-current" aria-hidden />
                        ) : (
                          <Play
                            className="size-3.5 translate-x-[0.5px] fill-current"
                            aria-hidden
                          />
                        )}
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
                className="lg-pill press mt-2.5 inline-flex items-center rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink"
              >
                {showAll ? s.fewer : s.more(ranked.length - 6)}
              </button>
            )}
          </section>

          <section className="lg-well space-y-4 rounded-[20px] p-4">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-medium text-ink-2">
                  {s.speed}
                </span>
                <span className="lg-pill rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-ink">
                  {formatMultiplier(prefs.rate)}
                </span>
              </div>
              <LiquidGlassSlider
                value={prefs.rate}
                min={0.6}
                max={1.6}
                step={0.05}
                unit="×"
                tone="brand"
                ariaLabel={s.speed}
                onChange={(next) =>
                  setPrefs({
                    rate: Number(next.toFixed(2)),
                    persona: "custom",
                  })
                }
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-medium text-ink-2">
                  {s.pitch}
                </span>
                <span className="lg-pill rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-ink">
                  {formatMultiplier(prefs.pitch)}
                </span>
              </div>
              <LiquidGlassSlider
                value={prefs.pitch}
                min={0.5}
                max={1.6}
                step={0.05}
                unit="×"
                tone="brand"
                ariaLabel={s.pitch}
                onChange={(next) =>
                  setPrefs({
                    pitch: Number(next.toFixed(2)),
                    persona: "custom",
                  })
                }
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-medium text-ink-2">
                  {s.volume}
                </span>
                <span className="lg-pill rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-ink">
                  {volumePct}%
                </span>
              </div>
              <LiquidGlassSlider
                value={volumePct}
                min={20}
                max={100}
                step={5}
                unit="%"
                tone="brand"
                ariaLabel={s.volume}
                onChange={(nextPct) =>
                  setPrefs({
                    volume: Number((nextPct / 100).toFixed(2)),
                    persona: "custom",
                  })
                }
              />
            </div>
          </section>

          <div className="lg-well flex items-center justify-between gap-4 rounded-[20px] px-4 py-3.5">
            <div className="min-w-0">
              <span className="block text-[14px] font-semibold text-ink">
                {s.speakAll}
              </span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">
                {s.speakAllSub}
              </span>
            </div>
            <LiquidSwitch
              checked={prefs.speakAll}
              onCheckedChange={(checked) => setPrefs({ speakAll: checked })}
              tone="brand"
              label={s.speakAll}
            />
          </div>

          <p className="rounded-2xl border border-white/[0.07] bg-[#040a0e]/45 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink-3">
            {s.tip}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] bg-[#080d12]/72 px-5 py-3.5 backdrop-blur-lg">
          <div className="flex min-w-0 items-center gap-3">
            <div
              aria-hidden="true"
              className={cn(
                "relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border bg-[#040a0e]/80 transition-[border-color,box-shadow] duration-200",
                speaking
                  ? "border-[#3dbe8b]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_18px_-4px_rgba(61,190,139,0.55)]"
                  : "border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]",
              )}
            >
              <VoiceRing
                type="mono"
                size={44}
                state={speaking ? "speaking" : "idle"}
                level={speaking ? speakingLevel : 0}
                emotion={speaking ? "positive" : "calm"}
                emotionColors={RING_EMOTION_COLORS}
                paused={!open}
                theme="dark"
                aria-hidden="true"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (speaking) {
                  pyroStop();
                  setPreviewingUri(null);
                } else {
                  setPreviewingUri(chosen ?? null);
                  pyroSpeak(SAMPLE[lang], lang);
                }
              }}
              className={cn(
                "press inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px]",
                speaking
                  ? "border border-[#ffb45e]/45 bg-[#fc734d] font-semibold text-[#02070a] shadow-[inset_0_1px_0_rgba(255,255,255,0.40),0_8px_22px_-6px_rgba(252,115,77,0.62)] transition-[background-color,border-color,box-shadow,filter] duration-150 hover:brightness-105"
                  : "lg-pill font-medium text-ink",
              )}
            >
              {speaking ? (
                <Square className="size-3 fill-current" aria-hidden />
              ) : (
                <Play
                  className="size-3.5 fill-current text-[#0297de]"
                  aria-hidden
                />
              )}
              {speaking ? s.stop : s.test}
            </button>
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            className="ios-cta-primary press lg-specular-sweep shrink-0 px-5 py-2 text-[13.5px]"
          >
            {s.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}
