"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import { VoiceBeam, useMicrophone } from "voice-glow";
import {
  ArrowUp,
  Plus,
  Search,
  ListFilter,
  Wrench,
  PanelLeft,
  ShieldCheck,
  Bot,
  Flame,
  SlidersHorizontal,
  CornerDownRight,
  CircleCheck,
  CircleDashed,
  Droplets,
  MoreHorizontal,
  Share2,
  Mic,
  Square,
} from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { zones } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";
import type { ChatTurn } from "@/lib/pyro-llm";
import { kitchenContext } from "@/lib/pyro-kitchen-context";
import { speak, stopSpeaking, useVoiceInput, type VoiceState } from "@/lib/use-voice";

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
  | { id: string; role: "assistant"; reply: Reply; demo: boolean; ai?: boolean; safety?: boolean };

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
      link: { href: "/dashboard/map", label: "Watch Pyro on the kitchen map" },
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

const aiUnavailable = (why: string): Reply => ({
  paragraphs: [why, "You can still try the suggestions, which play sample replies."],
  followUps: [
    { id: "kitchen-clear", label: "Is the kitchen clear right now?" },
    { id: "close-check", label: "Run tonight's close-down check" },
  ],
});

const history = {
  Today: ["Fryer spill, 7:42 pm", "Grill flare-up follow-up"],
  "Last 7 days": ["Weekend patrol schedule", "Getting started with Pyro"],
};

let uid = 0;
const nextId = () => `m${++uid}`;

export function AssistantChat() {
  const { user } = useDemoUser();
  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState("New chat");
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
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

  function send(text: string, scriptId?: ScriptId, spoken = false) {
    const clean = text.trim();
    if (!clean || thinking) return;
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
    const live = () => gen === chatGen.current;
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
      safety = safetyCheck(text) !== null; // dangerous questions get a fixed, checked answer
      if (!isLoaded() && !safety) setLoadStatus("Starting Pyro's free AI. The first time, it downloads about 1 GB…");
      const { text: answer } = await answerPyro(
        turns,
        kitchenContext(user),
        (partial) => live() && show(partial),
        ({ progress }) => {
          if (live() && progress < 1) {
            setLoadStatus(`Downloading Pyro's free AI (first time only)… ${Math.round(progress * 100)}%`);
          }
        },
      );
      if (!live()) return;
      const final = answer || "Sorry, I don't have an answer for that.";
      show(final);
      aiHistory.current = [...turns, { role: "assistant", content: final }];
      if (spoken) speak(final);
    } catch (err) {
      console.error("Pyro free AI failed:", err);
      if (!live()) return;
      const { LocalAiUnsupported } = await import("@/lib/pyro-llm");
      const why =
        err instanceof LocalAiUnsupported
          ? err.message
          : "Pyro's free AI couldn't start. Check your internet connection (the first time downloads the model), and use Chrome or Edge on a laptop or desktop with a few GB of free memory.";
      setMessages((m) => [...m, { id: nextId(), role: "assistant", reply: aiUnavailable(why), demo: false }]);
    } finally {
      if (live()) {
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
    setTitle("New chat");
    setInput("");
  }

  const empty = messages.length === 0;

  return (
    <div className="flex h-full">
      {/* Conversation list */}
      <aside
        aria-label="Conversations"
        className={cn("hidden w-[300px] shrink-0 flex-col border-r border-line lg:flex", !sidebarOpen && "lg:hidden")}
      >
        <div className="flex h-[60px] items-center justify-between px-6">
          <h2 className="text-[20px] font-semibold tracking-[-0.015em]">Pyro</h2>
          <button aria-label="Filter conversations" className="press grid size-8 place-items-center rounded-md text-ink-2 hover:bg-black/5 hover:text-ink">
            <ListFilter className="size-[18px]" />
          </button>
        </div>
        <div className="px-4">
          <label className="flex h-10 items-center gap-2.5 rounded-full border border-line px-3.5 text-ink-3 focus-within:border-[#cfc6ba]">
            <Search className="size-4" />
            <input placeholder="Search" aria-label="Search conversations" className="w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3" />
          </label>
          <div className="mt-3 space-y-0.5">
            <button onClick={newChat} className="press flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[14.5px] text-ink hover:bg-black/[0.04]">
              <Plus className="size-4" /> New chat
            </button>
            <Link href="/dashboard/settings" className="press flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[14.5px] text-ink hover:bg-black/[0.04]">
              <Wrench className="size-4" /> Customize
            </Link>
          </div>
        </div>
        <div className="mx-4 my-4 h-px bg-line" />
        <nav className="flex-1 space-y-5 overflow-y-auto px-4 pb-6">
          {!empty && (
            <div>
              <p className="px-3 pb-1.5 text-[13px] text-ink-3">Now</p>
              <p className="truncate rounded-lg bg-[#f1eee9] px-3 py-2 text-[14px] text-ink">{title}</p>
            </div>
          )}
          {Object.entries(history).map(([group, items]) => (
            <div key={group}>
              <p className="px-3 pb-1.5 text-[13px] text-ink-3">{group}</p>
              {items.map((t) => (
                <button
                  key={t}
                  onClick={() => send(t.includes("spill") ? "Send Pyro to the fryer station" : "Is the kitchen clear right now?", t.includes("spill") ? "send-fryers" : "kitchen-clear")}
                  className="block w-full truncate rounded-lg px-3 py-2 text-left text-[14px] text-ink hover:bg-black/[0.04]"
                >
                  {t}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* Chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-dashed border-line px-5">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? "Hide conversations" : "Show conversations"}
              className="press hidden size-8 place-items-center rounded-md text-ink hover:bg-black/5 lg:grid"
            >
              <PanelLeft className="size-[18px]" />
            </button>
            <h1 className="truncate text-[20px] font-semibold tracking-[-0.015em]">{title}</h1>
          </div>
          {!empty && (
            <div className="flex items-center gap-1.5">
              <button aria-label="More options" className="press grid size-9 place-items-center rounded-full border border-line text-ink hover:bg-black/[0.03]"><MoreHorizontal className="size-4" /></button>
              <button aria-label="Share conversation" className="press grid size-9 place-items-center rounded-full border border-line text-ink hover:bg-black/[0.03]"><Share2 className="size-4" /></button>
            </div>
          )}
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          {empty ? (
            <div className="mx-auto flex min-h-full max-w-[880px] flex-col justify-center px-5 py-12">
              <h2 className="text-balance text-center font-display text-[clamp(2rem,3.4vw,2.6rem)] leading-tight tracking-[-0.02em] text-ink">
                Where shall we start, {user.firstName}?
              </h2>
              <div className="mt-9">
                <Composer value={input} onChange={setInput} onSend={() => send(input)} thinking={thinking} voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }} big />
              </div>
              <ul className="mt-8 space-y-3">
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      onClick={() => send(s.title, s.id)}
                      className="press group flex w-full items-start gap-3.5 rounded-2xl border border-line bg-surface px-5 py-4 text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-[#d6cfc4] hover:shadow-[0_6px_16px_-10px_rgba(27,25,22,0.25)]"
                    >
                      <s.icon className="mt-0.5 size-[18px] shrink-0 text-ink" strokeWidth={1.9} />
                      <span>
                        <span className="block text-[15px] font-medium text-ink">{s.title}</span>
                        <span className="mt-0.5 block text-[14px] text-ink-2">{s.sub}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-center text-[13px] text-ink-3">Suggestions play sample replies. Type or tap the mic to ask Pyro&apos;s free AI (Qwen3) anything: it knows this kitchen&apos;s stations, incidents and robot status, and runs right in your browser. The first question downloads it, about 1 GB.</p>
            </div>
          ) : (
            <div className="mx-auto max-w-[900px] space-y-7 px-5 py-8">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="msg-in ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-[#f1eee9] px-4 py-2.5 text-[15px] text-ink">
                    {m.text}
                  </div>
                ) : (
                  <AssistantMessage key={m.id} reply={m.reply} demo={m.demo} ai={m.ai} safety={m.safety} onFollowUp={(id) => send(script[id].prompt, id)} />
                ),
              )}
              {thinking && (
                <div className="msg-in flex items-center gap-3 text-[14px] text-ink-2" role="status" aria-live="polite">
                  <ThinkingOrb state="composing" size={32} theme="light" />
                  {loadStatus ?? "Pyro is thinking…"}
                </div>
              )}
            </div>
          )}
        </div>

        {!empty && (
          <div className="mx-auto w-full max-w-[940px] px-5 pb-5 pt-2">
            <Composer value={input} onChange={setInput} onSend={() => send(input)} thinking={thinking} voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }} />
          </div>
        )}
      </section>
    </div>
  );
}

type ComposerVoice = {
  supported: boolean;
  state: VoiceState;
  onToggle: () => void;
  stream: MediaStream | null;
};

const voiceStatus: Record<VoiceState, string> = {
  idle: "",
  listening: "Listening… ask Pyro, then pause and it sends.",
  denied: "Microphone blocked. Allow it in your browser's site settings to talk to Pyro.",
  error: "Couldn't hear that. Tap the mic and try again.",
};

function Composer({
  value,
  onChange,
  onSend,
  thinking,
  voice,
  big,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  thinking: boolean;
  voice: ComposerVoice;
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
            className="rounded-2xl border border-[#ddd7ce] bg-surface shadow-[0_8px_24px_-12px_rgba(27,25,22,0.22),0_1px_2px_rgba(27,25,22,0.06)] focus-within:border-[#cbc3b7]"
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
              placeholder={listening ? "Listening…" : "Ask anything..."}
              aria-label="Message Pyro"
              className="relative z-[5] block w-full resize-none bg-transparent px-5 pt-4 text-[15.5px] text-ink outline-none placeholder:text-ink-3"
            />
            <div className="relative z-[5] flex items-center justify-between px-3 pb-3 pt-1.5">
              <button type="button" aria-label="Attach a photo or file" className="press grid size-9 place-items-center rounded-full bg-[#f4f2ee] text-ink hover:bg-[#ebe7e0]">
                <Plus className="size-[18px]" />
              </button>
              <div className="flex items-center gap-2">
                {voice.supported && (
                  <button
                    type="button"
                    onClick={voice.onToggle}
                    disabled={thinking}
                    aria-pressed={listening}
                    aria-label={listening ? "Stop listening" : "Talk to Pyro"}
                    className={cn(
                      "press grid size-9 place-items-center rounded-full transition-colors disabled:opacity-50",
                      listening ? "bg-ember text-white" : "bg-[#f4f2ee] text-ink hover:bg-[#ebe7e0]",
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
                    canSend ? "bg-ink text-white hover:bg-[#2c2925]" : "bg-[#f4f2ee] text-ink-3",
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
        {voiceStatus[voice.state]}
      </p>
    </div>
  );
}

function AssistantMessage({ reply, demo, ai, safety, onFollowUp }: { reply: Reply; demo: boolean; ai?: boolean; safety?: boolean; onFollowUp: (id: ScriptId) => void }) {
  return (
    <article className="msg-in flex gap-3">
      <LogoMark className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1 space-y-4 text-[15px] leading-[1.65] text-ink">
        {demo && (
          <span className="inline-flex rounded-full bg-[#f1eee9] px-2 py-0.5 text-[11.5px] font-medium text-ink-2">Demo reply</span>
        )}
        {ai && (
          <span className="inline-flex rounded-full bg-[#f1eee9] px-2 py-0.5 text-[11.5px] font-medium text-ink-2">Free AI · Qwen3, in your browser</span>
        )}
        {safety && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#f1eee9] px-2 py-0.5 text-[11.5px] font-medium text-ink">
            <ShieldCheck className="size-3.5" /> Safety answer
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
