"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import { VoiceBeam, useMicrophone } from "voice-glow";
import {
  ArrowUp,
  Plus,
  ShieldCheck,
  Bot,
  Flame,
  SlidersHorizontal,
  CornerDownRight,
  CircleCheck,
  CircleDashed,
  Droplets,
  Mic,
  Square,
  ClipboardList,
} from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { zones } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";
import type { ChatTurn } from "@/lib/pyro-llm";
import { kitchenContext } from "@/lib/pyro-kitchen-context";
import { speak, stopSpeaking, useVoiceInput, type VoiceState } from "@/lib/use-voice";
import { LangToggle, speechLang, useLang, type Lang } from "@/lib/pyro-lang";
import { getLiveIncidents, useLiveIncidents } from "@/lib/live-events";
import { buildHandoff, type Handoff } from "@/lib/handoff";
import { FireAlert } from "@/components/dashboard/fire-alert";
import { HandoffCard } from "@/components/dashboard/handoff-card";

/* ------------------------------------------------------------------ */
/* Demo script. Suggestions play canned replies. Anything else people  */
/* type goes to Pyro's free AI: Qwen3 running in the visitor's browser  */
/* (src/lib/pyro-llm.ts), with no server or API key.                     */
/* ------------------------------------------------------------------ */

type ScriptId = "kitchen-clear" | "close-check" | "send-fryers" | "grill-sensitivity";

type PlanStep = { title: string; done: boolean; sub: string[] };
type Reply = {
  heading?: string;
  paragraphs: string[];
  status?: { icon: "ok" | "warn" | "spill"; text: string }[];
  plan?: PlanStep[];
  link?: { href: string; label: string };
  followUps?: { id: ScriptId; label: string }[];
};

type Message =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; reply: Reply; demo: boolean; ai?: boolean; safety?: boolean }
  | { id: string; role: "alert"; lang: Lang; spoken: boolean }
  | { id: string; role: "handoff"; handoff: Handoff; lang: Lang };

// Things Pyro does itself instead of asking the AI (English and Spanish).
const ASKS_FOR_FIRE_DEMO =
  /(simulat\w*|simula\w*|demo|prueba|test|show me).{0,40}(fire|fuego|incendio|alert|alerta)|(live|real|en vivo|real-life|real life).{0,12}demo|demo.{0,20}(en vivo|real|live)/i;
const ASKS_FOR_HANDOFF =
  /hand ?off|shift (report|summary|notes)|end[- ]of[- ](shift|night)|resumen del turno|entrega de turno|cambio de turno|reporte del turno/i;

type Action = "fire-demo" | "handoff";
const actions: Record<Lang, { id: Action; icon: React.ElementType; title: string; sub: string }[]> = {
  en: [
    { id: "fire-demo", icon: Flame, title: "Simulate a small fire at the grill", sub: "See a live alert: Pyro stops, asks, and waits for you to confirm" },
    { id: "handoff", icon: ClipboardList, title: "Write the shift handoff", sub: "Tonight's events and to-dos for the next crew, ready to copy" },
  ],
  es: [
    { id: "fire-demo", icon: Flame, title: "Simular un fuego pequeño en la parrilla", sub: "Ve una alerta en vivo: Pyro se detiene, pregunta y espera a que confirmes" },
    { id: "handoff", icon: ClipboardList, title: "Escribir la entrega de turno", sub: "Lo que pasó hoy y lo pendiente para el siguiente equipo, listo para copiar" },
  ],
};

// In Spanish, these go to the AI (which answers in Spanish with the kitchen data).
const spanishQuestions = [
  { icon: ShieldCheck, title: "¿La cocina está despejada ahora?", sub: "Revisa cada estación" },
  { icon: Bot, title: "¿Qué pasó en la parrilla esta noche?", sub: "Del registro de incidentes" },
];

const ui = {
  en: {
    newChat: "New chat",
    greet: (name: string) => `Where shall we start, ${name}?`,
    note: "Type or tap the mic to ask anything. The first question downloads Pyro's AI (about 1 GB).",
    thinking: "Pyro is thinking…",
    starting: "Starting Pyro's free AI. The first time, it downloads about 1 GB…",
    downloading: (p: number) => `Downloading Pyro's free AI (first time only)… ${p}%`,
    noAnswer: "Sorry, I don't have an answer for that.",
    cantStart: "Pyro's free AI couldn't start. Check your internet connection (the first time downloads the model), and use Chrome or Edge on a laptop or desktop with a few GB of free memory.",
    stillTry: "You can still try the suggestions, which play sample replies.",
    demoStart: "Starting the live demo. Pyro just spotted a small fire at the grill:",
    handoffIntro: "Here's the handoff for the next shift:",
    fireTitle: "Live fire demo",
    handoffTitle: "Shift handoff",
  },
  es: {
    newChat: "Nuevo chat",
    greet: (name: string) => `¿Por dónde empezamos, ${name}?`,
    note: "Escribe o toca el micrófono para preguntar. La primera pregunta descarga la IA de Pyro (cerca de 1 GB).",
    thinking: "Pyro está pensando…",
    starting: "Iniciando la IA gratuita de Pyro. La primera vez descarga cerca de 1 GB…",
    downloading: (p: number) => `Descargando la IA gratuita de Pyro (solo la primera vez)… ${p}%`,
    noAnswer: "Lo siento, no tengo una respuesta para eso.",
    cantStart: "La IA gratuita de Pyro no pudo iniciar. Revisa tu conexión a internet (la primera vez descarga el modelo) y usa Chrome o Edge en una computadora con algunos GB de memoria libre.",
    stillTry: "Puedes probar las sugerencias.",
    demoStart: "Iniciando la demo en vivo. Pyro acaba de detectar un fuego pequeño en la parrilla:",
    handoffIntro: "Aquí está la entrega para el siguiente turno:",
    fireTitle: "Demo de fuego en vivo",
    handoffTitle: "Entrega de turno",
  },
};

const suggestions: { id: ScriptId; icon: React.ElementType; title: string; sub: string }[] = [
  { id: "kitchen-clear", icon: ShieldCheck, title: "Is the kitchen clear right now?", sub: "Check every station for fire, smoke and spills" },
  { id: "close-check", icon: CircleCheck, title: "Run tonight's close-down check", sub: "Walk the floor, mop, and log it for the morning crew" },
  { id: "send-fryers", icon: Bot, title: "Send Pyro to the fryer station", sub: "Drive over and check the floor by the fryers" },
  { id: "grill-sensitivity", icon: SlidersHorizontal, title: "Change alert sensitivity for the grill", sub: "Fewer false alarms from searing smoke" },
];

const script: Record<ScriptId, { prompt: string; title: string; reply: Reply }> = {
  "kitchen-clear": {
    prompt: "Is the kitchen clear right now?",
    title: "Kitchen status check",
    reply: {
      paragraphs: ["Mostly, yes. Five of six stations are clear. I'm keeping an eye on the grill: smoke is up from searing, but it's within the normal range."],
      status: zones.map((z) => ({
        icon: z.status === "watch" ? "warn" : z.id === "fryers" ? "spill" : "ok",
        text: `${z.name}: ${z.note}`,
      })),
      followUps: [
        { id: "send-fryers", label: "Send Pyro to double-check the fryers" },
        { id: "grill-sensitivity", label: "Why is the grill on watch?" },
      ],
    },
  },
  "close-check": {
    prompt: "Run tonight's close-down check",
    title: "Close-down safety check",
    reply: {
      paragraphs: ["Here's the plan for tonight's close. I'll drive the route in this order and log each step so the morning crew sees it."],
      plan: [
        { title: "Walk the hot line", done: true, sub: ["Grill: flat-top off, no smoke", "Fryers: floor dry after 7:42 pm spill"] },
        { title: "Mop the wet zones", done: false, sub: ["Dish pit: one pass", "Pass: spot check"] },
        { title: "Check the cold side", done: false, sub: ["Walk-in door closed", "Prep floor clear"] },
        { title: "Dock and report", done: false, sub: ["Reload the fire blanket", "Send the shift report to Dana"] },
      ],
      heading: "Let's close up",
      followUps: [
        { id: "kitchen-clear", label: "Show me what's clear right now" },
        { id: "send-fryers", label: "Start with the fryers instead" },
      ],
    },
  },
  "send-fryers": {
    prompt: "Send Pyro to the fryer station",
    title: "Send Pyro to fryers",
    reply: {
      paragraphs: [
        "On my way. Pyro is in the center aisle, so the fryers are about 15 seconds away. I'll check the floor with the camera and mop if anything's wet.",
        "Spills get mopped straight away. If I see fire, I'll stop and ask the fryer station to confirm before the arm lays the fire blanket.",
      ],
      status: [{ icon: "spill", text: "Fryers: last spill cleared 7:42 pm" }],
      link: { href: "/dashboard/overview", label: "Watch Pyro on the kitchen map" },
      followUps: [{ id: "close-check", label: "Then run the close-down check" }],
    },
  },
  "grill-sensitivity": {
    prompt: "Change alert sensitivity for the grill",
    title: "Grill sensitivity",
    reply: {
      paragraphs: [
        "The grill is set to High, so heavy searing smoke sometimes trips a watch alert. Medium would still catch real flare-ups within a second or two, with fewer false alarms during service.",
        "Only a supervisor can change this. You can do it in Robot settings under Zones.",
      ],
      link: { href: "/dashboard/settings", label: "Open Robot settings" },
      followUps: [{ id: "kitchen-clear", label: "Check the kitchen again" }],
    },
  },
};

const toParagraphs = (text: string) =>
  text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

const aiUnavailable = (why: string, lang: Lang): Reply => ({
  paragraphs: [why, ui[lang].stillTry],
  followUps: [
    { id: "kitchen-clear", label: "Is the kitchen clear right now?" },
    { id: "close-check", label: "Run tonight's close-down check" },
  ],
});


let uid = 0;
const nextId = () => `m${++uid}`;

export function AssistantChat() {
  const { user } = useDemoUser();
  const { lang, setLang } = useLang();
  const t = ui[lang];
  const live = useLiveIncidents();
  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState("New chat");
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [loadStatus, setLoadStatus] = useState<string | null>(null);
  const aiHistory = useRef<ChatTurn[]>([]); // what the free AI remembers of this chat
  const chatGen = useRef(0); // bumps on New chat so stale replies are ignored

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (messages.length === 0) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking]);

  // Voice: talk to Pyro. The glow follows your voice; when you pause, it sends.
  const mic = useMicrophone();
  const voice = useVoiceInput(
    (heard) => setInput(heard),
    (said) => {
      mic.stop();
      send(said, undefined, true);
    },
    speechLang(lang),
  );
  const listening = voice.state === "listening";
  useEffect(() => {
    if (!listening && mic.state === "live") mic.stop();
  }, [listening, mic]);

  function toggleVoice() {
    if (listening) {
      voice.stop();
      mic.stop();
      return;
    }
    stopSpeaking();
    voice.start();
    void mic.start(); // only drives the glow; same click, so the browser allows it
  }

  function runAction(action: Action, said: string, spoken: boolean) {
    stopSpeaking();
    if (messages.length === 0) setTitle(action === "fire-demo" ? t.fireTitle : t.handoffTitle);
    setInput("");
    const intro = action === "fire-demo" ? t.demoStart : t.handoffIntro;
    const card: Message =
      action === "fire-demo"
        ? { id: nextId(), role: "alert", lang, spoken }
        : { id: nextId(), role: "handoff", handoff: buildHandoff(lang, getLiveIncidents(), user.firstName), lang };
    setMessages((m) => [
      ...m,
      { id: nextId(), role: "user", text: said },
      { id: nextId(), role: "assistant", reply: { paragraphs: [intro] }, demo: false },
      card,
    ]);
    if (spoken && card.role === "handoff") speak(card.handoff.sections[0].lines[0], speechLang(lang));
  }

  function send(text: string, scriptId?: ScriptId, spoken = false) {
    const clean = text.trim();
    if (!clean || thinking) return;
    if (!scriptId && ASKS_FOR_FIRE_DEMO.test(clean)) return runAction("fire-demo", clean, spoken);
    if (!scriptId && ASKS_FOR_HANDOFF.test(clean)) return runAction("handoff", clean, spoken);
    stopSpeaking();
    if (messages.length === 0) setTitle(scriptId ? script[scriptId].title : clean.slice(0, 40));
    setMessages((m) => [...m, { id: nextId(), role: "user", text: clean }]);
    setInput("");
    setThinking(true);
    if (!scriptId) {
      void askFreeAi(clean, spoken);
      return;
    }
    // Long enough to read as real work (thinking orbs are not for < 2 s waits).
    timer.current = window.setTimeout(() => {
      setMessages((m) => [...m, { id: nextId(), role: "assistant", reply: script[scriptId].reply, demo: true }]);
      setThinking(false);
      if (spoken) speak(script[scriptId].reply.paragraphs[0]);
    }, 2200);
  }

  async function askFreeAi(text: string, spoken: boolean) {
    const gen = chatGen.current;
    const current = () => gen === chatGen.current;
    const turns: ChatTurn[] = [...aiHistory.current, { role: "user", content: text }];
    const replyId = nextId();
    let shown = false;
    let safety = false;
    const show = (answer: string) => {
      const reply = { paragraphs: toParagraphs(answer) };
      if (!shown) {
        shown = true;
        setThinking(false);
        setLoadStatus(null);
        setMessages((m) => [...m, { id: replyId, role: "assistant", reply, demo: false, ai: !safety, safety }]);
      } else {
        setMessages((m) => m.map((msg) => (msg.id === replyId ? { ...msg, reply } : msg)));
      }
    };
    try {
      const { answerPyro, isLoaded } = await import("@/lib/pyro-llm");
      const { safetyCheck } = await import("@/lib/pyro-safety");
      const hit = safetyCheck(text, lang); // dangerous questions get a fixed, checked answer
      safety = hit !== null;
      if (!isLoaded() && !safety) setLoadStatus(t.starting);
      const { text: answer } = await answerPyro(
        turns,
        kitchenContext(user, live),
        (partial) => current() && show(partial),
        ({ progress }) => {
          if (current() && progress < 1) setLoadStatus(t.downloading(Math.round(progress * 100)));
        },
        lang,
      );
      if (!current()) return;
      const final = answer || t.noAnswer;
      show(final);
      aiHistory.current = [...turns, { role: "assistant", content: final }];
      if (spoken) speak(final, speechLang(hit?.lang ?? lang));
    } catch (err) {
      console.error("Pyro free AI failed:", err);
      if (!current()) return;
      const { LocalAiUnsupported } = await import("@/lib/pyro-llm");
      const why = err instanceof LocalAiUnsupported && lang === "en" ? err.message : t.cantStart;
      setMessages((m) => [...m, { id: nextId(), role: "assistant", reply: aiUnavailable(why, lang), demo: false }]);
    } finally {
      if (current()) {
        setThinking(false);
        setLoadStatus(null);
      }
    }
  }

  function newChat() {
    window.clearTimeout(timer.current);
    chatGen.current += 1;
    aiHistory.current = [];
    stopSpeaking();
    setLoadStatus(null);
    setMessages([]);
    setThinking(false);
    setTitle(t.newChat);
    setInput("");
  }

  const empty = messages.length === 0;

  return (
    <div className="flex h-full">
      {/* Chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-dashed border-line px-5">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="truncate text-[20px] font-semibold tracking-[-0.015em]">{empty ? t.newChat : title}</h1>
          </div>
          <div className="flex items-center gap-2">
            <LangToggle lang={lang} onChange={setLang} />
            {!empty && (
              <button onClick={newChat} className="press inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-[13.5px] font-medium text-ink hover:bg-black/[0.03]">
                <Plus className="size-4" /> {t.newChat}
              </button>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          {empty ? (
            <div className="mx-auto flex min-h-full max-w-[880px] flex-col justify-center px-5 py-12">
              <h2 className="text-balance text-center font-display text-[clamp(2rem,3.4vw,2.6rem)] leading-tight tracking-[-0.02em] text-ink">
                {t.greet(user.firstName)}
              </h2>
              <div className="mt-9">
                <Composer value={input} onChange={setInput} onSend={() => send(input)} thinking={thinking} voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }} lang={lang} big />
              </div>
              <ul className="mt-8 space-y-3">
                {actions[lang].map((a) => (
                  <li key={a.id}>
                    <SuggestionButton icon={a.icon} title={a.title} sub={a.sub} onClick={() => runAction(a.id, a.title, false)} />
                  </li>
                ))}
                {lang === "es" &&
                  spanishQuestions.map((q) => (
                    <li key={q.title}>
                      <SuggestionButton icon={q.icon} title={q.title} sub={q.sub} onClick={() => send(q.title)} />
                    </li>
                  ))}
                {lang === "en" &&
                  suggestions.map((s) => (
                    <li key={s.id}>
                      <SuggestionButton icon={s.icon} title={s.title} sub={s.sub} onClick={() => send(s.title, s.id)} />
                    </li>
                  ))}
              </ul>
              <p className="mt-6 text-center text-[13px] text-ink-3">{t.note}</p>
            </div>
          ) : (
            <div className="mx-auto max-w-[900px] space-y-7 px-5 py-8">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="msg-in ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-[#eef2f7] px-4 py-2.5 text-[15px] text-ink">
                    {m.text}
                  </div>
                ) : m.role === "alert" ? (
                  <div key={m.id} className="msg-in pl-10">
                    <FireAlert lang={m.lang} user={user} narrate={m.spoken} />
                  </div>
                ) : m.role === "handoff" ? (
                  <div key={m.id} className="msg-in pl-10">
                    <HandoffCard handoff={m.handoff} lang={m.lang} />
                  </div>
                ) : (
                  <AssistantMessage key={m.id} reply={m.reply} demo={m.demo} ai={m.ai} safety={m.safety} lang={lang} onFollowUp={(id) => send(script[id].prompt, id)} />
                ),
              )}
              {thinking && (
                <div className="msg-in flex items-center gap-3 text-[14px] text-ink-2" role="status" aria-live="polite">
                  <ThinkingOrb state="composing" size={32} theme="light" />
                  {loadStatus ?? t.thinking}
                </div>
              )}
            </div>
          )}
        </div>

        {!empty && (
          <div className="mx-auto w-full max-w-[940px] px-5 pb-5 pt-2">
            <Composer value={input} onChange={setInput} onSend={() => send(input)} thinking={thinking} voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }} lang={lang} />
          </div>
        )}
      </section>
    </div>
  );
}

function SuggestionButton({ icon: Icon, title, sub, onClick }: { icon: React.ElementType; title: string; sub: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="press group flex w-full items-start gap-3.5 rounded-2xl border border-line bg-surface px-5 py-4 text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-[#cdd6e2] hover:shadow-[0_6px_16px_-10px_rgba(27,25,22,0.25)]"
    >
      <Icon className="mt-0.5 size-[18px] shrink-0 text-ink" strokeWidth={1.9} />
      <span>
        <span className="block text-[15px] font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-[14px] text-ink-2">{sub}</span>
      </span>
    </button>
  );
}

type ComposerVoice = {
  supported: boolean;
  state: VoiceState;
  onToggle: () => void;
  stream: MediaStream | null;
};

const voiceStatus: Record<Lang, Record<VoiceState, string>> = {
  en: {
    idle: "",
    listening: "Listening… ask Pyro, then pause and it sends.",
    denied: "Microphone blocked. Allow it in your browser's site settings to talk to Pyro.",
    error: "Couldn't hear that. Tap the mic and try again.",
  },
  es: {
    idle: "",
    listening: "Escuchando… pregúntale a Pyro y haz una pausa para enviar.",
    denied: "Micrófono bloqueado. Permítelo en la configuración del sitio de tu navegador.",
    error: "No te escuché. Toca el micrófono e inténtalo otra vez.",
  },
};

function Composer({
  value,
  onChange,
  onSend,
  thinking,
  voice,
  lang,
  big,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  thinking: boolean;
  voice: ComposerVoice;
  lang: Lang;
  big?: boolean;
}) {
  const canSend = value.trim().length > 0 && !thinking;
  const listening = voice.state === "listening";
  return (
    <div>
      <BorderBeam active={thinking} size="md" colorVariant="sunset" theme="light" strength={0.8} className="rounded-2xl">
        <VoiceBeam stream={voice.stream} active={listening} theme="light" colorVariant="sunset">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSend();
            }}
            className="rounded-2xl border border-[#d6dee8] bg-surface shadow-[0_8px_24px_-12px_rgba(27,25,22,0.22),0_1px_2px_rgba(27,25,22,0.06)] focus-within:border-[#c2cddb]"
          >
            <textarea
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSend();
                }
              }}
              rows={big ? 2 : 1}
              placeholder={listening ? (lang === "es" ? "Escuchando…" : "Listening…") : lang === "es" ? "Pregunta lo que sea..." : "Ask anything..."}
              aria-label="Message Pyro"
              className="relative z-[5] block w-full resize-none bg-transparent px-5 pt-4 text-[15.5px] text-ink outline-none placeholder:text-ink-3"
            />
            <div className="relative z-[5] flex items-center justify-between px-3 pb-3 pt-1.5">
              <div className="ml-auto flex items-center gap-2">
                {voice.supported && (
                  <button
                    type="button"
                    onClick={voice.onToggle}
                    disabled={thinking}
                    aria-pressed={listening}
                    aria-label={listening ? "Stop listening" : "Talk to Pyro"}
                    className={cn(
                      "press grid size-9 place-items-center rounded-full transition-colors disabled:opacity-50",
                      listening ? "bg-ember text-white" : "bg-[#f1f4f8] text-ink hover:bg-[#e6ebf2]",
                    )}
                  >
                    {listening ? <Square className="size-3.5 fill-current" /> : <Mic className="size-[18px]" />}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send message"
                  className={cn(
                    "press grid size-9 place-items-center rounded-full transition-colors",
                    canSend ? "bg-ink text-white hover:bg-[#2c2925]" : "bg-[#f1f4f8] text-ink-3",
                  )}
                >
                  <ArrowUp className="size-[18px]" />
                </button>
              </div>
            </div>
          </form>
        </VoiceBeam>
      </BorderBeam>
      <p role="status" aria-live="polite" className="min-h-[1.25rem] px-2 pt-1.5 text-[13px] text-ink-2">
        {voiceStatus[lang][voice.state]}
      </p>
    </div>
  );
}

function AssistantMessage({ reply, demo, ai, safety, lang, onFollowUp }: { reply: Reply; demo: boolean; ai?: boolean; safety?: boolean; lang: Lang; onFollowUp: (id: ScriptId) => void }) {
  return (
    <article className="msg-in flex gap-3">
      <LogoMark className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1 space-y-4 text-[15px] leading-[1.65] text-ink">
        {demo && (
          <span className="inline-flex rounded-full bg-[#eef2f7] px-2 py-0.5 text-[11.5px] font-medium text-ink-2">Demo reply</span>
        )}
        {ai && (
          <span className="inline-flex rounded-full bg-[#eef2f7] px-2 py-0.5 text-[11.5px] font-medium text-ink-2">{lang === "es" ? "IA gratuita · Qwen3, en tu navegador" : "Free AI · Qwen3, in your browser"}</span>
        )}
        {safety && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#eef2f7] px-2 py-0.5 text-[11.5px] font-medium text-ink">
            <ShieldCheck className="size-3.5" /> {lang === "es" ? "Respuesta de seguridad" : "Safety answer"}
          </span>
        )}

        {reply.plan && (
          <div className="max-w-[540px] rounded-2xl border border-line px-5 py-4">
            <ol className="space-y-3">
              {reply.plan.map((step) => (
                <li key={step.title}>
                  <p className="flex items-center gap-2.5 font-semibold">
                    {step.done ? <CircleCheck className="size-4 text-ok" /> : <CircleDashed className="size-4 text-ink-3" />}
                    {step.title}
                  </p>
                  <ul className="mt-1 space-y-1 pl-[26px]">
                    {step.sub.map((s) => (
                      <li key={s} className="flex items-center gap-2 text-[14.5px] text-ink">
                        <span aria-hidden className="mb-1.5 h-2 w-2 rounded-bl-[3px] border-b border-l border-ink-3" />
                        {s}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        )}

        {reply.heading && <h3 className="pt-1 text-[19px] font-semibold tracking-[-0.01em]">{reply.heading}</h3>}
        {reply.paragraphs.map((p, i) => (
          <p key={i} className="max-w-[68ch]">{p}</p>
        ))}

        {reply.status && (
          <ul className="space-y-1.5 text-[14.5px]">
            {reply.status.map((s) => (
              <li key={s.text} className="flex items-center gap-2.5">
                {s.icon === "ok" && <CircleCheck className="size-4 text-ok" />}
                {s.icon === "warn" && <Flame className="size-4 text-warn" />}
                {s.icon === "spill" && <Droplets className="size-4 text-ink-2" />}
                {s.text}
              </li>
            ))}
          </ul>
        )}

        {reply.link && (
          <Link href={reply.link.href} className="inline-flex font-medium underline decoration-ember/50 underline-offset-[5px] hover:decoration-ember">
            {reply.link.label}
          </Link>
        )}

        {reply.followUps && (
          <div className="pt-2">
            <h4 className="pb-2 text-[17px] font-semibold tracking-[-0.01em]">Follow-ups</h4>
            <ul className="divide-y divide-line border-y border-line">
              {reply.followUps.map((f) => (
                <li key={f.id}>
                  <button onClick={() => onFollowUp(f.id)} className="flex w-full items-center gap-2.5 px-1.5 py-2.5 text-left text-[15px] text-ink transition-colors hover:bg-black/[0.025]">
                    <CornerDownRight className="size-4 text-ink-2" />
                    {f.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
