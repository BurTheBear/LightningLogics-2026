"use client";

// "Ask Pyro for a live demo": type or say it, and Pyro plays a real fire
// response on the kitchen floor plan. The flame lights at the grill, Pyro
// drives over and stops at a safe distance, the alert asks you to confirm,
// and the blanket comes down. Ends with the real robot's demo video.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { animate } from "animejs";
import { ArrowUp, Flame, Mic, Play, RotateCcw, Square } from "lucide-react";
import { robot, zones } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak, stopSpeaking, useVoiceInput } from "@/lib/use-voice";
import { FireAlert, type AlertOutcome } from "@/components/dashboard/fire-alert";
import { cn } from "@/lib/utils";

type Phase = "idle" | "driving" | "alert" | AlertOutcome;

const grill = zones.find((z) => z.id === "grill")!;
// Floor plan is a 100 x 60 grid; positions below are % of the plan box.
const FLAME = { left: grill.x + grill.w * 0.78, top: ((grill.y + grill.h / 2) / 60) * 100 };
const STANDOFF = { left: FLAME.left, top: ((grill.y + grill.h + 7) / 60) * 100 };
const START = { left: robot.position.x, top: (robot.position.y / 60) * 100 };

const ZONE_ES: Record<string, string> = { Grill: "Parrilla", Fryers: "Freidoras", Prep: "Preparación", Pass: "Pase", Dish: "Lavado", "Walk-in": "Cámara fría" };

const copy = {
  en: {
    eyebrow: "Live demo",
    title: "Ask Pyro for a live demo.",
    body: "Pyro will play a real fire response on the kitchen floor plan. You make the call.",
    placeholder: "Ask Pyro: “Show me a live demo”",
    chip: "Show me a live demo",
    notDemo: "I can show you a live demo here. Try “Show me a live demo”. For other questions, use the Assistant tab.",
    driving: "A pan just flared up at the grill. Pyro spotted it and is driving over…",
    alert: "Pyro stopped at a safe distance. Your call:",
    out: "Fire's out, logged, and the next shift will know. That's PyroBot.",
    dismissed: "Dismissed. Pyro keeps watching. Run it again and try Confirm.",
    stopped: "You hit the manual stop. Pyro froze the arm and keeps watching.",
    again: "Run it again",
    chat: "Ask Pyro more in the Assistant",
    narrate: "Read it out loud",
    video: "Watch the real robot do it",
  },
  es: {
    eyebrow: "Demo en vivo",
    title: "Pídele a Pyro una demo en vivo.",
    body: "Pyro mostrará una respuesta real a un fuego en el plano de la cocina. Tú decides.",
    placeholder: "Pregúntale a Pyro: “Muéstrame una demo en vivo”",
    chip: "Muéstrame una demo en vivo",
    notDemo: "Aquí puedo mostrarte una demo en vivo. Prueba “Muéstrame una demo en vivo”. Para otras preguntas, usa la pestaña Asistente.",
    driving: "Una sartén se prendió en la parrilla. Pyro la detectó y va para allá…",
    alert: "Pyro se detuvo a distancia segura. Tú decides:",
    out: "Fuego apagado, registrado, y el siguiente turno lo sabrá. Eso es PyroBot.",
    dismissed: "Descartado. Pyro sigue vigilando. Inténtalo otra vez y toca Confirmar.",
    stopped: "Usaste el paro manual. Pyro detuvo el brazo y sigue vigilando.",
    again: "Repetir",
    chat: "Pregúntale más a Pyro en el Asistente",
    narrate: "Leer en voz alta",
    video: "Mira al robot real hacerlo",
  },
};

const WANTS_DEMO = /demo|show me|mu[ée]strame|ens[ée]ñame|simula|prueba|fire|fuego/i;

export function LiveDemo({ lang }: { lang: Lang }) {
  const { user } = useDemoUser();
  const t = copy[lang];
  const [phase, setPhase] = useState<Phase>("idle");
  const [run, setRun] = useState(0);
  const [input, setInput] = useState("");
  const [hint, setHint] = useState("");
  const [narrate, setNarrate] = useState(true);
  const robotDot = useRef<HTMLDivElement>(null);
  const alertBox = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  const voice = useVoiceInput(setInput, (said) => ask(said), speechLang(lang));
  const listening = voice.state === "listening";

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    stopSpeaking();
  }, []);

  useEffect(() => {
    if (phase === "alert") alertBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [phase]);

  function say(text: string) {
    if (narrate) speak(text, speechLang(lang));
  }

  function start() {
    window.clearTimeout(timer.current);
    setHint("");
    setInput("");
    setRun((r) => r + 1);
    setPhase("driving");
    say(t.driving);
    const dot = robotDot.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (dot) {
      animate(dot, {
        left: [`${START.left}%`, `${STANDOFF.left}%`],
        top: [`${START.top}%`, `${STANDOFF.top}%`],
        duration: reduce ? 0 : 2600,
        ease: "inOutQuad",
      });
    }
    timer.current = window.setTimeout(() => setPhase("alert"), reduce ? 200 : 2800);
  }

  function ask(text: string) {
    const q = text.trim();
    if (!q) return;
    if (WANTS_DEMO.test(q)) start();
    else {
      setHint(t.notDemo);
      setInput("");
    }
  }

  function reset() {
    window.clearTimeout(timer.current);
    stopSpeaking();
    setPhase("idle");
    if (robotDot.current) {
      robotDot.current.style.left = `${START.left}%`;
      robotDot.current.style.top = `${START.top}%`;
    }
  }

  const fireVisible = phase !== "idle" && phase !== "out";
  const done = phase === "out" || phase === "dismissed" || phase === "stopped";
  const status = phase === "driving" ? t.driving : phase === "alert" ? t.alert : done ? t[phase] : "";

  return (
    <div className="rounded-[24px] border border-line bg-[#faf8f5] p-6 md:p-10">
      <p className="font-mono text-[12.5px] uppercase tracking-[0.07em] text-ember">{t.eyebrow}</p>
      <h2 className="mt-3 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] leading-[1.08] tracking-[-0.025em] text-ink">{t.title}</h2>
      <p className="mt-3 max-w-[52ch] text-[16px] text-ink-2">{t.body}</p>

      {/* Ask Pyro */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="mt-6 flex max-w-[640px] items-center gap-2 rounded-full border border-[#ddd7ce] bg-surface py-1.5 pl-5 pr-1.5 shadow-[0_8px_24px_-12px_rgba(27,25,22,0.22)]"
      >
        <input
          id="live-demo-ask"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? (lang === "es" ? "Escuchando…" : "Listening…") : t.placeholder}
          aria-label={t.placeholder}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
        />
        {voice.supported && (
          <button
            type="button"
            onClick={() => (listening ? voice.stop() : voice.start())}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Ask by voice"}
            className={cn("press grid size-9 shrink-0 place-items-center rounded-full", listening ? "bg-ember text-white" : "bg-[#f4f2ee] text-ink hover:bg-[#ebe7e0]")}
          >
            {listening ? <Square className="size-3.5 fill-current" /> : <Mic className="size-[18px]" />}
          </button>
        )}
        <button type="submit" aria-label="Ask Pyro" className="press grid size-9 shrink-0 place-items-center rounded-full bg-ink text-white hover:bg-[#2c2925]">
          <ArrowUp className="size-[18px]" />
        </button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={start} className="press inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[14px] font-medium text-ink hover:border-[#d6cfc4]">
          <Play className="size-3.5 fill-current" /> {t.chip}
        </button>
        <label className="inline-flex items-center gap-2 text-[14px] text-ink-2">
          <input id="live-demo-narrate" type="checkbox" checked={narrate} onChange={(e) => setNarrate(e.target.checked)} className="size-4 accent-[var(--ember)]" />
          {t.narrate}
        </label>
      </div>
      {hint && <p role="status" className="mt-3 text-[14px] text-ink-2">{hint}</p>}

      {/* Stage */}
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <div className="relative aspect-[100/60] w-full overflow-hidden rounded-2xl border border-line bg-surface">
            {zones.map((z) => (
              <div
                key={z.id}
                className={cn(
                  "absolute grid place-items-center rounded-lg border text-[12px] font-medium",
                  z.id === "grill" && fireVisible ? "border-ember bg-ember-soft text-ember" : "border-line bg-[#f6f3ee] text-ink-2",
                )}
                style={{ left: `${z.x}%`, top: `${(z.y / 60) * 100}%`, width: `${z.w}%`, height: `${(z.h / 60) * 100}%` }}
              >
                {lang === "es" ? ZONE_ES[z.name] ?? z.name : z.name}
              </div>
            ))}
            {/* Fire at the grill */}
            <div
              aria-hidden
              className={cn("absolute -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500", fireVisible ? "opacity-100" : "opacity-0")}
              style={{ left: `${FLAME.left}%`, top: `${FLAME.top}%` }}
            >
              <Flame className="size-7 animate-pulse fill-[#ff7a1a] text-ember" />
            </div>
            {/* The blanket, once confirmed */}
            <div
              aria-hidden
              className={cn(
                "absolute h-[16%] w-[10%] -translate-x-1/2 -translate-y-1/2 rounded-md bg-white shadow-[0_4px_14px_rgba(0,0,0,0.25)] ring-1 ring-black/10 transition-[opacity,transform] duration-700",
                phase === "out" ? "scale-100 opacity-100" : "scale-150 opacity-0",
              )}
              style={{ left: `${FLAME.left}%`, top: `${FLAME.top}%` }}
            />
            {/* Pyro */}
            <div
              ref={robotDot}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${START.left}%`, top: `${START.top}%` }}
            >
              <span className="grid size-8 place-items-center rounded-full bg-ink text-[11px] font-bold text-white shadow-lg ring-4 ring-ink/10">P</span>
            </div>
          </div>
          <p role="status" aria-live="polite" className="mt-3 min-h-[1.5rem] text-[15px] text-ink">
            {status}
          </p>
        </div>

        <div ref={alertBox} className="scroll-mb-6 space-y-4">
          {(phase === "alert" || done) && (
            <FireAlert key={run} lang={lang} user={user} anyoneCanConfirm narrate={narrate} stacked onDone={(o) => setPhase(o)} />
          )}
          {done && (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { reset(); start(); }} className="press inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[14px] font-medium text-white hover:bg-[#2c2925]">
                <RotateCcw className="size-4" /> {t.again}
              </button>
              <Link href="/dashboard" className="press inline-flex items-center rounded-full border border-line px-4 py-2 text-[14px] font-medium text-ink hover:bg-black/[0.03]">
                {t.chat}
              </Link>
            </div>
          )}
          {phase === "out" && (
            <figure className="overflow-hidden rounded-2xl border border-line">
              <video src="/videos/pyro-demo.mp4" poster="/images/pyro-demo-poster.jpg" controls playsInline preload="none" className="aspect-video w-full bg-black" />
              <figcaption className="px-4 py-2 text-[13.5px] text-ink-2">{t.video}</figcaption>
            </figure>
          )}
        </div>
      </div>
    </div>
  );
}
