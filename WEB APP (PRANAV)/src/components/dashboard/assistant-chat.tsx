"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import { VoiceBeam, useMicrophone } from "voice-glow";
import {
  ArrowUp,
  Plus,
  ShieldCheck,
  Bot,
  Flame,
  Camera,
  Cpu,
  Wifi,
  WifiOff,
  SlidersHorizontal,
  CornerDownRight,
  CircleCheck,
  CircleDashed,
  Mic,
  Square,
  ClipboardList,
  Volume2,
  BellRing,
  History,
  Trash2,
  GraduationCap,
  BarChart3,
  ArrowUpRight,
  BookMarked,
} from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { incidents as demoIncidents, robot as demoRobot, stationName, zones, type DemoUser, type Incident } from "@/lib/demo-data";
import { useDataMode } from "@/lib/data-mode";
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
import { ReportCard } from "@/components/dashboard/report-card";
import { QuizCard } from "@/components/dashboard/quiz-card";
import { VoiceSettings } from "@/components/dashboard/voice-settings";
import { PyroBadge, PyroPresence, usePyroMood } from "@/components/dashboard/pyro-avatar";
import { buildOwnerReport, type OwnerReport } from "@/lib/owner-report";
import { answerActions, answerSources, type AnswerAction, type SourceTag } from "@/lib/pyro-actions";
import { afterFire, briefing, robotEvent, tip } from "@/lib/pyro-proactive";
import {
  ASKS_TO_FORGET,
  ASKS_WHAT_YOU_REMEMBER,
  addKitchenNote,
  clearKitchenNotes,
  deleteChat,
  getKitchenNotes,
  loadChats,
  noteToRemember,
  notesForPrompt,
  removeKitchenNote,
  saveChat,
  useKitchenNotes,
  type SavedChat,
} from "@/lib/pyro-memory";
import { speakAllEnabled } from "@/lib/pyro-voice";
import { useRobot } from "@/lib/robot";
import {
  buildLiveFireReply,
  buildUnoQOfflineReply,
  executeUnoQChatCommand,
  fetchUnoQSnapshot,
  formatUnoQContext,
  getActiveUnoQModels,
  isUnoQChatCommand,
  isUnoQLiveStatusQuery,
  type UnoQLiveSnapshot,
} from "@/lib/uno-q-live";

/* ------------------------------------------------------------------ */
/* Live Arduino UNO Q assistant & local Qwen3 browser AI.             */
/* Live kitchen, camera, Atharv model, and robot control questions    */
/* always use real hardware data from the UNO Q (never simulated).    */
/* ------------------------------------------------------------------ */

type ScriptId = "kitchen-clear" | "close-check" | "send-fryers" | "grill-sensitivity";

type PlanStep = { title: string; done: boolean; sub: string[] };
type Reply = {
  heading?: string;
  paragraphs: string[];
  snapshotUrl?: string;
  status?: { icon: "ok" | "warn"; text: string }[];
  plan?: PlanStep[];
  link?: { href: string; label: string };
  followUps?: { id: ScriptId; label: string }[];
};

type Message =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      reply: Reply;
      demo: boolean;
      ai?: boolean;
      safety?: boolean;
      proactive?: boolean;
      sources?: SourceTag[];
      actions?: AnswerAction[];
    }
  | { id: string; role: "alert"; lang: Lang; spoken: boolean }
  | { id: string; role: "handoff"; handoff: Handoff; lang: Lang }
  | { id: string; role: "report"; report: OwnerReport; lang: Lang }
  | { id: string; role: "quiz"; lang: Lang; spoken: boolean };

// Things Pyro does itself instead of asking the AI (English and Spanish).
const ASKS_FOR_FIRE_DEMO =
  /(simulat\w*|simula\w*|demo|prueba|test|show me).{0,40}(fire|fuego|incendio|alert|alerta)|(live|real|en vivo|real-life|real life).{0,12}demo|demo.{0,20}(en vivo|real|live)/i;
const ASKS_FOR_HANDOFF =
  /hand ?off|shift (report|summary|notes)|end[- ]of[- ](shift|night)|resumen del turno|entrega de turno|cambio de turno|reporte del turno/i;

const ASKS_FOR_REPORT = /owner(?:'s)? report|weekly report|report for the owner|week(?:ly)? summary|reporte semanal|reporte para el due[ñn]o|resumen semanal/i;
const ASKS_FOR_TRAINING = /\btraining\b|\bquiz\b|train me|test me|capacitaci[oó]n|entrenamiento|examen|pr[uú]ebame/i;

type Action = "fire-demo" | "handoff" | "report" | "training";
const actions: Record<Lang, { id: Action; icon: React.ElementType; title: string; sub: string }[]> = {
  en: [
    { id: "fire-demo", icon: Flame, title: "Simulate a small fire at the grill", sub: "See a sample alert from spotting to smothering" },
    { id: "handoff", icon: ClipboardList, title: "Write the shift handoff", sub: "Tonight's events and to-dos, ready to copy" },
    { id: "report", icon: BarChart3, title: "Weekly owner report", sub: "Fires caught, false alarms, what to fix" },
    { id: "training", icon: GraduationCap, title: "Start staff training", sub: "A two-minute fire-safety quiz" },
  ],
  es: [
    { id: "fire-demo", icon: Flame, title: "Simular un fuego en la parrilla", sub: "Ve una alerta de muestra, de la detección a la manta" },
    { id: "handoff", icon: ClipboardList, title: "Escribir la entrega de turno", sub: "Lo que pasó hoy y lo pendiente, listo para copiar" },
    { id: "report", icon: BarChart3, title: "Reporte semanal para el dueño", sub: "Fuegos, falsas alarmas y qué mejorar" },
    { id: "training", icon: GraduationCap, title: "Empezar la capacitación", sub: "Un quiz de dos minutos sobre fuego" },
  ],
};

const liveQuestions: Record<Lang, { icon: React.ElementType; title: string; sub: string }[]> = {
  en: [
    { icon: ShieldCheck, title: "Is the kitchen clear right now?", sub: "Live Arduino UNO Q fire, obstacle & v5 verifier check" },
    { icon: Camera, title: "What does the camera see right now?", sub: "Live snapshot, fire/obstacle detections & danger %" },
    { icon: Cpu, title: "What is the AI model status on UNO Q?", sub: "Active Atharv Fire, Obstacle & v5 Scene Verifier models" },
    { icon: Bot, title: "Where should Pyro move right now?", sub: "Live navigation vector, motors & person-clear status" },
  ],
  es: [
    { icon: ShieldCheck, title: "¿La cocina está despejada ahora?", sub: "Lectura en vivo de cámara, fuego y verificador v5 en UNO Q" },
    { icon: Camera, title: "¿Qué ve la cámara en este momento?", sub: "Captura en vivo, detecciones de fuego/obstáculos y riesgo %" },
    { icon: Cpu, title: "¿Cuál es el estado de los modelos IA en UNO Q?", sub: "Modelos activos de Atharv (Fuego, Obstáculos y Verificador v5)" },
    { icon: Bot, title: "¿Dónde debe moverse Pyro ahora?", sub: "Guía de movimiento en vivo, motores y zona segura" },
  ],
};

function buildLiveOperatorContext(user: DemoUser, live: Incident[]): string {
  const who =
    user.role === "Supervisor"
      ? `Operator: ${user.name} (Supervisor — can clear E-STOP and adjust robot settings).`
      : user.role === "Guest"
        ? "Operator: Guest (viewing the PyroBot dashboard — only a supervisor can clear E-STOP or change robot settings)."
        : `Operator: ${user.name} (Chef at ${stationName(user.station)} — keep answers concise).`;
  const sessionEvents =
    live.length > 0
      ? live
          .map(
            (i) =>
              `- ${i.day} ${i.time}, ${i.zone}: ${i.kind} (${Math.round(i.confidence * 100)}% confidence). ${i.action}. ${i.status}.`,
          )
          .join("\n")
      : "- None recorded in this session (do NOT invent or cite simulated/demo incidents).";
  return `OPERATOR & LIVE SESSION CONTEXT\n${who}\nRecorded live incidents this session:\n${sessionEvents}`;
}

function buildLiveBriefing(lang: Lang, user: DemoUser, snap: UnoQLiveSnapshot | null, noteCount: number): string {
  const notesTail =
    noteCount > 0
      ? lang === "es"
        ? ` · ${noteCount} nota(s) guardada(s).`
        : ` · ${noteCount} kitchen note${noteCount === 1 ? "" : "s"} saved.`
      : "";
  if (!snap) {
    return lang === "es"
      ? `Hola ${user.firstName} — el Arduino UNO Q está desconectado ahora. Conéctalo en UNO Q AI Studio para recibir detecciones en vivo de fuego, obstáculos y verificador v5 (sin datos simulados).${notesTail}`
      : `Hi ${user.firstName} — the Arduino UNO Q is currently offline. Connect it in UNO Q AI Studio for real live camera, Atharv model, and fire telemetry (no simulated data is shown).${notesTail}`;
  }
  const models = getActiveUnoQModels(snap);
  const ver = snap.scene_verifier;
  const verNote = ver
    ? ` v5 verifier: ${ver.scene_class} (${ver.fire_level}, ${Math.round(ver.is_dangerous_prob * 100)}% danger).`
    : "";
  if (snap.safety.manual_stop) {
    return lang === "es"
      ? `Arduino UNO Q en línea (${snap.fps.toFixed(1)} FPS) — PARO DE EMERGENCIA ACTIVO. Todos los motores 4WD están detenidos.${notesTail}`
      : `Arduino UNO Q online (${snap.fps.toFixed(1)} FPS) — E-STOP is latched. All 4WD drive motors are halted.${notesTail}`;
  }
  if (snap.navigation.is_dangerous_fire) {
    return lang === "es"
      ? `🔥 Alerta en vivo en Arduino UNO Q: fuego peligroso detectado (${Math.round(snap.navigation.confidence * 100)}%).${verNote} ${snap.navigation.direction_text}`
      : `🔥 Live Arduino UNO Q alert: dangerous fire detected (${Math.round(snap.navigation.confidence * 100)}%).${verNote} ${snap.navigation.direction_text}`;
  }
  return lang === "es"
    ? `Arduino UNO Q en línea (${snap.fps.toFixed(1)} FPS · ${models.activeCount}/3 modelos de Atharv activos). Cocina despejada.${verNote}${notesTail}`
    : `Arduino UNO Q online (${snap.fps.toFixed(1)} FPS · ${models.activeCount}/3 Atharv models active). Area clear.${verNote}${notesTail}`;
}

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
    reportIntro: "Here's this week's report for the owner:",
    reportTitle: "Owner report",
    trainingIntro: "Let's practice. Pick the best answer:",
    trainingTitle: "Staff training",
    remembered: (n: string) => `Got it. I'll remember: “${n}”.`,
    noNotes: "I don't have any kitchen notes yet. Say “remember that…” to add one.",
    notesList: "Here's what I'm keeping in mind:",
    forgot: "Done. I cleared all kitchen notes.",
    speaksFirst: "Speaks first",
    speaksFirstHint: "Pyro briefs you and speaks up when something happens",
    voice: "Voice",
    history: "History",
    recent: "Recent chats",
    noChats: "No saved chats yet.",
    notes: "Kitchen notes",
    clearNotes: "Clear all notes",
    sources: "Sources",
    readAloud: "Read aloud",
    spokeFirst: "Pyro spoke first",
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
    reportIntro: "Aquí está el reporte de esta semana para el dueño:",
    reportTitle: "Reporte para el dueño",
    trainingIntro: "Vamos a practicar. Elige la mejor respuesta:",
    trainingTitle: "Capacitación",
    remembered: (n: string) => `Listo. Voy a recordar: “${n}”.`,
    noNotes: "Todavía no tengo notas de la cocina. Di “recuerda que…” para agregar una.",
    notesList: "Esto es lo que tengo en cuenta:",
    forgot: "Listo. Borré todas las notas de la cocina.",
    speaksFirst: "Habla primero",
    speaksFirstHint: "Pyro te da un resumen y avisa cuando pasa algo",
    voice: "Voz",
    history: "Historial",
    recent: "Chats recientes",
    noChats: "Todavía no hay chats guardados.",
    notes: "Notas de la cocina",
    clearNotes: "Borrar todas las notas",
    sources: "Fuentes",
    readAloud: "Leer en voz alta",
    spokeFirst: "Pyro habló primero",
  },
};

const sampleSuggestions: { id: ScriptId; icon: React.ElementType; title: string; sub: string }[] = [
  { id: "kitchen-clear", icon: ShieldCheck, title: "Is the kitchen clear right now?", sub: "Check every station for fire and smoke" },
  { id: "close-check", icon: CircleCheck, title: "Run tonight's close-down check", sub: "Check every station and log it for the morning crew" },
  { id: "send-fryers", icon: Bot, title: "Send Pyro to the fryer station", sub: "Drive over and check the fryer station" },
  { id: "grill-sensitivity", icon: SlidersHorizontal, title: "Change alert sensitivity for the grill", sub: "Fewer false alarms from searing smoke" },
];

const spanishSampleQuestions = [
  { icon: ShieldCheck, title: "¿La cocina está despejada ahora?", sub: "Revisa cada estación" },
  { icon: Bot, title: "¿Qué pasó en la parrilla esta noche?", sub: "Del registro de incidentes" },
];

const sampleScript: Record<ScriptId, { prompt: string; title: string; reply: Reply }> = {
  "kitchen-clear": {
    prompt: "Is the kitchen clear right now?",
    title: "Kitchen status check",
    reply: {
      paragraphs: ["Mostly, yes. Five of six stations are clear. I'm keeping an eye on the grill: smoke is up from searing, but it's within the normal range."],
      status: zones.map((z) => ({
        icon: z.status === "watch" ? "warn" : "ok",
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
        { title: "Walk the hot line", done: true, sub: ["Grill: flat-top off, no smoke", "Fryers: oil cooled, burners off"] },
        { title: "Check the rest of the kitchen", done: false, sub: ["Prep: nothing left on a burner", "Pass: heat lamps off"] },
        { title: "Check the cold side", done: false, sub: ["Walk-in door closed", "Dish: no open flame"] },
        { title: "Dock and report", done: false, sub: ["Inspect the AEGIS-DRAG passive fire blanket sled", "Send the shift report to Dana"] },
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
        "On my way. Pyro is in the center aisle, so the fryers are about 15 seconds away. I'll watch the fryer station with the Logitech C925e camera for flame and smoke.",
        "If I'm more than 50% sure it's a fire, I'll drive up to a 1.0 ft (30.5 cm) standoff, drag the AEGIS-DRAG passive fire blanket smoothly across the flames on operator command (zero arm motors), and alert the fryer station. Hit Stop Pyro any time to halt all 4WD motors immediately.",
      ],
      status: [{ icon: "ok", text: "Fryers: no events tonight" }],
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
  link: { href: "/dashboard/uno-q", label: lang === "es" ? "Abrir UNO Q AI Studio" : "Open UNO Q AI Studio" },
});


let uid = 0;
const nextId = () => `m${Date.now().toString(36)}${++uid}`;

const PROACTIVE_KEY = "pyro-speaks-first";
function readProactive() {
  try {
    return window.localStorage.getItem(PROACTIVE_KEY) !== "off"; // on by default
  } catch {
    return true;
  }
}

/** Chats are saved without live cards that can't resume (a running fire alert) or auto-speaking quizzes. */
function forSaving(m: Message): Message {
  if (m.role === "alert") return { id: m.id, role: "assistant", reply: { paragraphs: [m.lang === "es" ? "Demo de fuego en vivo (terminada)." : "Live fire demo (finished)."] }, demo: false };
  if (m.role === "quiz") return { ...m, spoken: false };
  return m;
}
function sanitizeRestoredMessages(list: Message[]): Message[] {
  return list.map((m) => (m.role === "quiz" && m.spoken ? { ...m, spoken: false } : m));
}
const RESUME_WITHIN_MS = 12 * 60 * 60 * 1000;

export function AssistantChat() {
  const { user } = useDemoUser();
  const { dataMode } = useDataMode();
  const isSample = dataMode === "sample";
  const { lang, setLang } = useLang();
  const t = ui[lang];
  const live = useLiveIncidents();
  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState("New chat");
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const welcomeRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [loadStatus, setLoadStatus] = useState<string | null>(null);
  const aiHistory = useRef<ChatTurn[]>([]); // what the free AI remembers of this chat
  const chatGen = useRef(0); // bumps on New chat so stale replies are ignored
  const [currentChatId, setCurrentChatId] = useState<string>(() => nextId());
  const chatId = useRef(currentChatId);
  const sendRef = useRef<(text: string, scriptId?: ScriptId, spoken?: boolean) => void>(() => {});
  const kitchenNotes = useKitchenNotes();
  const robot = useRobot();
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyRef = useRef<HTMLDivElement>(null);
  const [savedChats, setSavedChats] = useState<SavedChat<Message>[]>([]);
  const [proactive, setProactiveState] = useState(true);
  const [demoAlertActive, setDemoAlertActive] = useState(false);
  const [unoqAlertActive, setUnoqAlertActive] = useState(false);
  const [unoqLive, setUnoqLive] = useState<UnoQLiveSnapshot | null>(null);
  const langRef = useRef(lang);
  const proactiveRef = useRef(proactive);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  useEffect(() => {
    proactiveRef.current = proactive;
  }, [proactive]);
  const say = (text: string, l?: string) => speak(text, l ?? speechLang(langRef.current));

  useEffect(() => {
    if (!historyOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!historyRef.current?.contains(e.target as Node)) setHistoryOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHistoryOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [historyOpen]);

  function setProactive(on: boolean) {
    setProactiveState(on);
    try {
      window.localStorage.setItem(PROACTIVE_KEY, on ? "on" : "off");
    } catch {
      // not remembered in private mode
    }
  }

  // Memory: bring back this person's last chat after a refresh, and keep saving it.
  useEffect(() => {
    // Read browser storage after mount (the static HTML has no storage).
    const restore = window.setTimeout(() => {
      window.clearTimeout(timer.current);
      setThinking(false);
      setLoadStatus(null);
      setProactiveState(readProactive());
      const chats = loadChats<Message>(user.id);
      setSavedChats(chats);
      const last = chats[0];
      chatGen.current += 1;
      if (last && Date.now() - last.updated < RESUME_WITHIN_MS) {
        const restored = sanitizeRestoredMessages(last.messages);
        chatId.current = last.id;
        setCurrentChatId(last.id);
        setMessages(restored);
        setTitle(last.title);
        aiHistory.current = restored.flatMap((m): ChatTurn[] =>
          m.role === "user" ? [{ role: "user", content: m.text }] : m.role === "assistant" && (m.ai || m.safety) ? [{ role: "assistant", content: m.reply.paragraphs.join("\n\n") }] : [],
        );
      } else {
        const freshId = nextId();
        chatId.current = freshId;
        setCurrentChatId(freshId);
        setMessages([]);
        aiHistory.current = [];
      }
    }, 0);
    return () => window.clearTimeout(restore);
  }, [user.id]);
  useEffect(() => {
    if (messages.length === 0 || thinking) return;
    const id = window.setTimeout(() => {
      saveChat<Message>(user.id, { id: chatId.current, title, updated: Date.now(), messages: messages.map(forSaving) });
      setSavedChats(loadChats<Message>(user.id));
    }, 400);
    return () => window.clearTimeout(id);
  }, [messages, thinking, title, user.id]);

  // Pyro speaks first: follow-ups after a fire, robot alerts, and one tip when things go quiet.
  const post = (text: string) => {
    setMessages((m) => [...m, { id: nextId(), role: "assistant", reply: { paragraphs: [text] }, demo: false, proactive: true }]);
    if (speakAllEnabled()) speak(text, speechLang(langRef.current));
  };
  const seenLive = useRef(live.length);
  useEffect(() => {
    if (live.length <= seenLive.current) return;
    const newest = live[0];
    seenLive.current = live.length;
    if (!isSample || !proactiveRef.current) return;
    const id = window.setTimeout(() => {
      if (!proactiveRef.current) return;
      post(afterFire(langRef.current, newest));
    }, 4200);
    return () => window.clearTimeout(id);
  }, [live, isSample]);
  const alertsHydratedRef = useRef(false);
  const seenAlerts = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!alertsHydratedRef.current) {
      if (robot.alerts.length > 0 || robot.roverConnected) {
        robot.alerts.forEach((a) => seenAlerts.current.add(a.id));
        alertsHydratedRef.current = true;
      }
      return;
    }
    const fresh = robot.alerts.filter((a) => !seenAlerts.current.has(a.id));
    fresh.forEach((a) => seenAlerts.current.add(a.id));
    if (isSample || !proactiveRef.current || !fresh.length) return;
    const newest = fresh[0];
    const text = robotEvent(langRef.current, newest.level, newest.message);
    if (text) post(text);
  }, [isSample, robot.alerts, robot.roverConnected]);
  const seenUnoQFire = useRef(false);
  useEffect(() => {
    if (isSample) {
      seenUnoQFire.current = false;
      const clearId = window.setTimeout(() => {
        setUnoqLive(null);
        setUnoqAlertActive(false);
      }, 0);
      return () => window.clearTimeout(clearId);
    }
    let active = true;
    let inFlight = false;
    const poll = async () => {
      if (!active || inFlight || (typeof document !== "undefined" && document.hidden)) return;
      inFlight = true;
      let snap: UnoQLiveSnapshot | null = null;
      try {
        snap = await fetchUnoQSnapshot(3200);
      } finally {
        inFlight = false;
      }
      if (!active) return;
      setUnoqLive(snap);
      if (!snap) {
        if (seenUnoQFire.current) {
          seenUnoQFire.current = false;
          setUnoqAlertActive(false);
        }
        return;
      }
      const onFire = Boolean(snap.navigation.is_dangerous_fire);
      if (onFire && !seenUnoQFire.current && proactiveRef.current) {
        seenUnoQFire.current = true;
        setUnoqAlertActive(true);
        const curLang = langRef.current;
        const liveReply = buildLiveFireReply(snap, curLang);
        setMessages((m) => [
          ...m,
          {
            id: nextId(),
            role: "assistant",
            reply: { ...liveReply, link: { href: "/dashboard/uno-q", label: curLang === "es" ? "Abrir UNO Q AI Studio" : "Open UNO Q AI Studio" } },
            demo: false,
            proactive: true,
            sources: [{ id: "unoq", label: "Arduino UNO Q (live)" }],
          },
        ]);
        if (speakAllEnabled()) speak(liveReply.paragraphs.join(" "), speechLang(curLang));
      } else if (!onFire && seenUnoQFire.current) {
        seenUnoQFire.current = false;
        setUnoqAlertActive(false);
      }
    };
    const onVisibility = () => {
      if (!document.hidden) void poll();
    };
    void poll();
    const id = window.setInterval(() => void poll(), 2500);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isSample]);

  const tips = useRef(0);
  useEffect(() => {
    if (!proactive || thinking || messages.length === 0 || tips.current >= 1) return;
    const id = window.setTimeout(() => {
      if (!proactiveRef.current) return;
      post(tip(langRef.current, Math.floor(Math.random() * 4)));
      tips.current += 1;
    }, 75_000);
    return () => window.clearTimeout(id);
  }, [messages, thinking, proactive]);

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
      sendRef.current(said, undefined, true);
    },
    speechLang(lang),
  );
  const activeUnoQ = isSample ? null : unoqLive;
  const listening = voice.state === "listening";
  const mood = usePyroMood({ listening, thinking, alert: demoAlertActive || (!isSample && unoqAlertActive) });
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
    const titles = { "fire-demo": t.fireTitle, handoff: t.handoffTitle, report: t.reportTitle, training: t.trainingTitle };
    const intros = { "fire-demo": t.demoStart, handoff: t.handoffIntro, report: t.reportIntro, training: t.trainingIntro };
    if (messages.length === 0) setTitle(titles[action]);
    setInput("");
    const talk = spoken || speakAllEnabled();
    const liveBatteryPct =
      activeUnoQ?.battery?.measured && activeUnoQ.battery.percent != null
        ? activeUnoQ.battery.percent
        : robot.telemetry.batteryPct;
    const card: Message =
      action === "fire-demo"
        ? { id: nextId(), role: "alert", lang, spoken: talk }
        : action === "handoff"
          ? {
              id: nextId(),
              role: "handoff",
              handoff: buildHandoff(lang, isSample ? getLiveIncidents() : [], user.firstName, {
                isSample,
                batteryPct: isSample ? demoRobot.battery : liveBatteryPct,
              }),
              lang,
            }
          : action === "report"
            ? {
                id: nextId(),
                role: "report",
                report: buildOwnerReport(
                  lang,
                  isSample ? [...getLiveIncidents(), ...demoIncidents] : [],
                  isSample ? demoRobot.battery : liveBatteryPct,
                  isSample,
                ),
                lang,
              }
            : { id: nextId(), role: "quiz", lang, spoken: talk };
    if (action === "fire-demo") setDemoAlertActive(true);
    setMessages((m) => [
      ...m,
      { id: nextId(), role: "user", text: said },
      { id: nextId(), role: "assistant", reply: { paragraphs: [intros[action]] }, demo: false },
      card,
    ]);
    if (talk && card.role === "handoff") say(card.handoff.sections[0].lines[0]);
    if (talk && card.role === "report") say(card.report.sections[0].lines[0]);
  }

  /** Kitchen notes: "remember that…", "what do you remember?", "forget everything". */
  function memoryReply(clean: string, spoken: boolean): boolean {
    const note = noteToRemember(clean);
    let reply: string | null = null;
    if (note) {
      addKitchenNote(note, user.firstName);
      reply = t.remembered(note);
    } else if (ASKS_WHAT_YOU_REMEMBER.test(clean)) {
      const list = getKitchenNotes();
      reply = list.length ? `${t.notesList}\n\n${list.map((n) => `• ${n.text} (${n.by})`).join("\n")}` : t.noNotes;
    } else if (ASKS_TO_FORGET.test(clean)) {
      clearKitchenNotes();
      reply = t.forgot;
    }
    if (reply === null) return false;
    if (messages.length === 0) setTitle(t.notes);
    setInput("");
    setMessages((m) => [
      ...m,
      { id: nextId(), role: "user", text: clean },
      { id: nextId(), role: "assistant", reply: { paragraphs: toParagraphs(reply) }, demo: false, sources: [{ id: "notes", label: t.notes }] },
    ]);
    if (spoken || speakAllEnabled()) say(reply.replace(/•/g, ""));
    return true;
  }

  function send(text: string, scriptId?: ScriptId, spoken = false) {
    const clean = text.trim();
    if (!clean || thinking) return;
    if (!scriptId && ASKS_FOR_FIRE_DEMO.test(clean)) return runAction("fire-demo", clean, spoken);
    if (!scriptId && ASKS_FOR_HANDOFF.test(clean)) return runAction("handoff", clean, spoken);
    if (!scriptId && ASKS_FOR_REPORT.test(clean)) return runAction("report", clean, spoken);
    if (!scriptId && ASKS_FOR_TRAINING.test(clean)) return runAction("training", clean, spoken);
    if (!scriptId && memoryReply(clean, spoken)) return;
    stopSpeaking();
    if (messages.length === 0) setTitle(scriptId ? sampleScript[scriptId].title : clean.slice(0, 40));
    setMessages((m) => [...m, { id: nextId(), role: "user", text: clean }]);
    setInput("");
    setThinking(true);
    if (isSample && scriptId) {
      // Sample mode scripted reply (only enabled when user switches to Sample mode)
      const gen = chatGen.current;
      timer.current = window.setTimeout(() => {
        if (gen !== chatGen.current) return;
        setMessages((m) => [...m, { id: nextId(), role: "assistant", reply: sampleScript[scriptId].reply, demo: true }]);
        setThinking(false);
        if (spoken || speakAllEnabled()) say(sampleScript[scriptId].reply.paragraphs[0], "en-US");
      }, 2200);
      return;
    }
    void askFreeAi(clean, spoken, isSample ? scriptId : undefined);
  }

  async function askFreeAi(text: string, spoken: boolean, fallbackScriptId?: ScriptId) {
    const gen = chatGen.current;
    const current = () => gen === chatGen.current;
    const turns: ChatTurn[] = [...aiHistory.current, { role: "user", content: text }];
    const replyId = nextId();
    let shown = false;
    let safety = false;
    const show = (answer: string, extra?: { sources: SourceTag[]; actions: AnswerAction[] }) => {
      const reply = { paragraphs: toParagraphs(answer) };
      if (!shown) {
        shown = true;
        setThinking(false);
        setLoadStatus(null);
        setMessages((m) => [...m, { id: replyId, role: "assistant", reply, demo: false, ai: !safety, safety, ...extra }]);
      } else {
        setMessages((m) => m.map((msg) => (msg.id === replyId ? { ...msg, reply, ...extra } : msg)));
      }
    };
    try {
      const { safetyCheck } = await import("@/lib/pyro-safety");
      if (!current()) return;
      const hit = safetyCheck(text, lang); // dangerous fire-safety questions always get the fixed verified answer
      safety = hit !== null;

      if (!safety) {
        let unoq: UnoQLiveSnapshot | null = null;

        if (isSample) {
          // Sample mode MUST NEVER send live hardware commands or fetch/leak live UNO Q hardware telemetry
          if (!fallbackScriptId && isUnoQChatCommand(text)) {
            const sampleMsg =
              lang === "es"
                ? "Estás en modo Muestra — no se envían comandos físicos al robot. Cambia a Live UNO Q en la barra superior para controlar el PyroBot real."
                : "You're in Sample preview mode — hardware drive and E-STOP commands are disabled. Switch to Live UNO Q in the top bar to control the real robot.";
            show(sampleMsg, {
              sources: [{ id: "sample", label: lang === "es" ? "Modo muestra" : "Sample preview mode" }],
              actions: [{ id: "robot", kind: "link", label: lang === "es" ? "Abrir control del robot" : "Open robot control", href: "/dashboard/robot" }],
            });
            aiHistory.current = [...turns, { role: "assistant", content: sampleMsg }];
            if (spoken || speakAllEnabled()) say(sampleMsg);
            return;
          }
          if (fallbackScriptId) {
            setThinking(false);
            setLoadStatus(null);
            setMessages((m) => [...m, { id: replyId, role: "assistant", reply: sampleScript[fallbackScriptId].reply, demo: true }]);
            if (spoken || speakAllEnabled()) say(sampleScript[fallbackScriptId].reply.paragraphs[0], "en-US");
            return;
          }
        } else {
          // Live mode: route commands via Pyro Connect relay when connected, otherwise direct Arduino UNO Q
          const useRelayControl = robot.relayConnected;

          // Direct hardware robot commands from Abhi's chatbot (drive, turn, reverse, pause, E-STOP, clear E-STOP)
          if (!fallbackScriptId && isUnoQChatCommand(text)) {
            if (!useRelayControl) {
              unoq = await fetchUnoQSnapshot(3500);
              if (!current()) return;
              setUnoqLive(unoq);
            }
            const relayTransport = useRelayControl
              ? {
                  estop: () => robot.estop(),
                  clearEstop: () => robot.clearEstop(),
                  drive: (throttle: number, steer: number, durationMs: number) =>
                    robot.drive(throttle, steer, undefined, durationMs),
                  stop: () => robot.stopMotors(),
                }
              : undefined;
            const hardwareOnline = useRelayControl ? robot.roverConnected || robot.relayConnected : Boolean(unoq);
            const cmdRes = await executeUnoQChatCommand(
              text,
              lang,
              user.role === "Supervisor",
              hardwareOnline,
              relayTransport,
            );
            if (!current()) return;
            if (cmdRes?.handled) {
              show(cmdRes.reply, {
                sources: [
                  {
                    id: "unoq",
                    label: useRelayControl
                      ? "Pyro Connect relay (live control)"
                      : unoq
                        ? "Arduino UNO Q (live control)"
                        : "Arduino UNO Q (offline)",
                  },
                ],
                actions: [
                  {
                    id: useRelayControl ? "robot" : "unoq",
                    kind: "link",
                    label: useRelayControl
                      ? lang === "es"
                        ? "Abrir control del robot"
                        : "Open robot control"
                      : lang === "es"
                        ? "Abrir UNO Q AI Studio"
                        : "Open UNO Q AI Studio",
                    href: useRelayControl ? "/dashboard/robot" : "/dashboard/uno-q",
                  },
                ],
              });
              aiHistory.current = [...turns, { role: "assistant", content: cmdRes.reply }];
              if (spoken || speakAllEnabled()) say(cmdRes.reply);
              return;
            }
          }

          unoq = await fetchUnoQSnapshot(3500);
          if (!current()) return;
          setUnoqLive(unoq);

          // Live Arduino UNO Q camera & Atharv model fire/obstacle/verifier/model/movement check
          const asksLive = fallbackScriptId === "kitchen-clear" || isUnoQLiveStatusQuery(text);
          if (asksLive) {
            if (unoq) {
              const liveReply = buildLiveFireReply(unoq, lang, text);
              setThinking(false);
              setLoadStatus(null);
              setMessages((m) => [
                ...m,
                {
                  id: replyId,
                  role: "assistant",
                  reply: liveReply,
                  demo: false,
                  sources: [{ id: "unoq", label: "Arduino UNO Q (live Atharv models)" }],
                  actions: [
                    { id: "unoq", kind: "link", label: lang === "es" ? "Abrir UNO Q AI Studio" : "Open UNO Q AI Studio", href: "/dashboard/uno-q" },
                    { id: "robot", kind: "link", label: lang === "es" ? "Abrir control del robot" : "Open robot control", href: "/dashboard/robot" },
                  ],
                },
              ]);
              aiHistory.current = [...turns, { role: "assistant", content: liveReply.paragraphs.join("\n\n") }];
              if (spoken || speakAllEnabled()) say(liveReply.paragraphs.join(" "));
              return;
            }

            // Live mode (default): never simulate when UNO Q is offline — report plainly
            const offlineReply = buildUnoQOfflineReply(lang);
            setThinking(false);
            setLoadStatus(null);
            setMessages((m) => [
              ...m,
              {
                id: replyId,
                role: "assistant",
                reply: offlineReply,
                demo: false,
                sources: [{ id: "unoq", label: "Arduino UNO Q (offline)" }],
                actions: [
                  { id: "unoq", kind: "link", label: lang === "es" ? "Abrir UNO Q AI Studio" : "Open UNO Q AI Studio", href: "/dashboard/uno-q" },
                ],
              },
            ]);
            aiHistory.current = [...turns, { role: "assistant", content: offlineReply.paragraphs.join("\n\n") }];
            if (spoken || speakAllEnabled()) say(offlineReply.paragraphs.join(" "));
            return;
          }
        }

        const { answerPyro, isLoaded } = await import("@/lib/pyro-llm");
        if (!current()) return;
        if (!isLoaded()) setLoadStatus(t.starting);
        const notes = getKitchenNotes();
        const promptContext = isSample
          ? [kitchenContext(user, live), notesForPrompt(notes)].filter(Boolean).join("\n\n")
          : [formatUnoQContext(unoq), buildLiveOperatorContext(user, []), notesForPrompt(notes)].filter(Boolean).join("\n\n");
        const { text: answer, docIds } = await answerPyro(
          turns,
          promptContext,
          (partial) => current() && show(partial),
          ({ progress }) => {
            if (current() && progress < 1) setLoadStatus(t.downloading(Math.round(progress * 100)));
          },
          lang,
        );
        if (!current()) return;
        const final = answer || t.noAnswer;
        const baseSources = answerSources(lang, { question: text, docIds, safety: false, usedNotes: notes.length > 0 });
        const sources = !isSample && unoq ? [{ id: "unoq", label: "Arduino UNO Q (live)" }, ...baseSources].slice(0, 4) : baseSources;
        show(final, {
          sources,
          actions: answerActions(lang, text, final),
        });
        aiHistory.current = [...turns, { role: "assistant", content: final }];
        if (spoken || speakAllEnabled()) say(final, speechLang(lang));
        return;
      }

      const { answerPyro } = await import("@/lib/pyro-llm");
      if (!current()) return;
      const { text: answer, docIds } = await answerPyro(turns, "", (partial) => current() && show(partial), undefined, lang);
      if (!current()) return;
      const final = answer || t.noAnswer;
      show(final, {
        sources: answerSources(lang, { question: text, docIds, safety: true, usedNotes: false }),
        actions: answerActions(lang, text, final),
      });
      aiHistory.current = [...turns, { role: "assistant", content: final }];
      if (spoken || speakAllEnabled()) say(final, speechLang(hit?.lang ?? lang));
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

  useEffect(() => {
    sendRef.current = send;
  });

  function newChat() {
    window.clearTimeout(timer.current);
    chatGen.current += 1;
    const freshId = nextId();
    chatId.current = freshId;
    setCurrentChatId(freshId);
    aiHistory.current = [];
    tips.current = 0;
    setDemoAlertActive(false);
    setUnoqAlertActive(false);
    stopSpeaking();
    setLoadStatus(null);
    setMessages([]);
    setThinking(false);
    setTitle(t.newChat);
    setInput("");
  }

  function openChat(c: SavedChat<Message>) {
    newChat();
    const restored = sanitizeRestoredMessages(c.messages);
    chatId.current = c.id;
    setCurrentChatId(c.id);
    setMessages(restored);
    setTitle(c.title);
    aiHistory.current = restored.flatMap((m): ChatTurn[] =>
      m.role === "user" ? [{ role: "user", content: m.text }] : m.role === "assistant" && (m.ai || m.safety) ? [{ role: "assistant", content: m.reply.paragraphs.join("\n\n") }] : [],
    );
    setHistoryOpen(false);
  }

  function doAction(a: AnswerAction) {
    if (a.kind === "fire-demo") runAction("fire-demo", a.label, false);
    else if (a.kind === "handoff") runAction("handoff", a.label, false);
    else if (a.kind === "report") runAction("report", a.label, false);
    else if (a.kind === "training") runAction("training", a.label, false);
  }

  const empty = messages.length === 0;

  // Apple exponential power4.out staggered entrance on the welcome stage
  useEffect(() => {
    if (!empty) return;
    const container = welcomeRef.current;
    if (!container) return;
    const targets = container.querySelectorAll<HTMLElement>("[data-pyro-welcome]");
    if (targets.length === 0) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      gsap.set(targets, { clearProps: "all" });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: 18, scale: 0.985 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.76,
          stagger: 0.042,
          ease: "power4.out",
          clearProps: "transform,opacity",
        },
      );
    }, container);

    return () => ctx.revert();
  }, [empty]);

  // Pointer-tracked Apple Liquid Glass specular sheen on [data-specular] suggestion cards
  useEffect(() => {
    if (!empty) return;
    const container = welcomeRef.current;
    if (!container) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    let raf = 0;
    let lastEvent: PointerEvent | null = null;

    const updateSpecular = () => {
      raf = 0;
      const e = lastEvent;
      if (!e) return;
      const card = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-specular]");
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      card.style.setProperty("--mx", `${x.toFixed(1)}%`);
      card.style.setProperty("--my", `${y.toFixed(1)}%`);
    };

    const onMove = (e: PointerEvent) => {
      lastEvent = e;
      if (!raf) raf = window.requestAnimationFrame(updateSpecular);
    };

    container.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      container.removeEventListener("pointermove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [empty]);

  const brief = isSample
    ? briefing(lang, user, zones, [...live, ...demoIncidents], demoRobot.battery, kitchenNotes.length)
    : buildLiveBriefing(lang, user, activeUnoQ, kitchenNotes.length);
  const unoqModels = activeUnoQ ? getActiveUnoQModels(activeUnoQ) : null;
  const unoqPillTitle = isSample
    ? "Sample preview mode — switch to Live UNO Q in the top bar for live hardware"
    : activeUnoQ
      ? `${unoqModels?.summaryLine ?? ""}${activeUnoQ.scene_verifier ? ` · v5: ${activeUnoQ.scene_verifier.scene_class} (${activeUnoQ.scene_verifier.fire_level})` : ""} · ${activeUnoQ.fps.toFixed(1)} FPS`
      : "Arduino UNO Q offline — click to open UNO Q AI Studio";

  return (
    <div className="flex h-full">
      {/* Chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="relative flex min-h-[62px] shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/[0.07] bg-surface/35 px-6 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <PyroBadge mood={mood} lang={lang} />
            <span aria-hidden className="hidden h-4 w-px bg-white/[0.08] sm:inline-block" />
            <h1 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">{empty ? t.newChat : title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/dashboard/uno-q"
              title={unoqPillTitle}
              className={cn(
                "press tabular inline-flex max-w-[260px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium tracking-[0.005em]",
                isSample
                  ? "border-ember/35 bg-ember-soft text-ember"
                  : !activeUnoQ
                    ? "obsidian-pill text-ink-2 hover:text-ink"
                    : activeUnoQ.safety.manual_stop
                      ? "border-estop/55 bg-alert-soft text-alert"
                      : activeUnoQ.navigation.is_dangerous_fire
                        ? "border-ember/55 bg-ember-soft text-ember"
                        : "border-brand/35 bg-brand/[0.09] text-ink hover:border-brand/60 hover:bg-brand/[0.14]",
              )}
            >
              {activeUnoQ ? (
                <Wifi
                  className={cn(
                    "size-3.5 shrink-0",
                    activeUnoQ.safety.manual_stop
                      ? "text-estop"
                      : activeUnoQ.navigation.is_dangerous_fire
                        ? "text-ember"
                        : "text-brand",
                  )}
                />
              ) : (
                <WifiOff className={cn("size-3.5 shrink-0", isSample ? "text-ember" : "text-ink-3")} />
              )}
              <span className="truncate">
                {isSample
                  ? "Sample preview"
                  : !activeUnoQ
                    ? "UNO Q Offline"
                    : activeUnoQ.safety.manual_stop
                      ? "UNO Q · E-STOP"
                      : activeUnoQ.navigation.is_dangerous_fire
                        ? `UNO Q · Fire${unoqModels?.primaryName ? ` · ${unoqModels.primaryName}` : ""}`
                        : unoqModels?.primaryName
                          ? `UNO Q · ${unoqModels.primaryName}${unoqModels.activeCount > 1 ? ` +${unoqModels.activeCount - 1}` : ""}`
                          : "UNO Q Online · No model"}
              </span>
            </Link>
            <button
              onClick={() => setProactive(!proactive)}
              aria-pressed={proactive}
              title={t.speaksFirstHint}
              className={cn(
                "press inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium",
                proactive
                  ? "border-ember/40 bg-ember-soft text-ember hover:border-ember/60"
                  : "obsidian-pill text-ink-2 hover:text-ink",
              )}
            >
              <BellRing className="size-3.5" /> {t.speaksFirst}
            </button>
            <button
              onClick={() => setVoiceOpen(true)}
              className="press obsidian-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hover:text-ink"
            >
              <Volume2 className="size-3.5" /> {t.voice}
            </button>
            <button
              onClick={() => setHistoryOpen((v) => !v)}
              aria-expanded={historyOpen}
              className={cn(
                "press obsidian-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium",
                historyOpen ? "border-white/[0.18] bg-fill-strong/80 text-ink" : "text-ink-2 hover:text-ink",
              )}
            >
              <History className="size-3.5" /> {t.history}
            </button>
            <LangToggle lang={lang} onChange={setLang} />
            {!empty && (
              <button
                onClick={newChat}
                className="press obsidian-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink hover:border-brand/40"
              >
                <Plus className="size-3.5" /> {t.newChat}
              </button>
            )}
          </div>
          {historyOpen && (
            <div ref={historyRef} className="obsidian-popover absolute right-5 top-full z-30 mt-2.5 w-[min(390px,92vw)] space-y-4 rounded-2xl p-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-3">{t.recent}</p>
                {savedChats.length === 0 ? (
                  <p className="mt-1.5 text-[13.5px] text-ink-3">{t.noChats}</p>
                ) : (
                  <ul className="mt-2 max-h-[220px] space-y-0.5 overflow-y-auto">
                    {savedChats.map((c) => (
                      <li key={c.id} className="flex items-center gap-1">
                        <button
                          onClick={() => openChat(c)}
                          className={cn(
                            "min-w-0 flex-1 truncate rounded-xl px-2.5 py-2 text-left text-[13.5px] transition-colors hover:bg-white/[0.05]",
                            c.id === currentChatId ? "bg-white/[0.04] font-semibold text-ink" : "text-ink/90",
                          )}
                        >
                          {c.title}
                          <span className="tabular ml-2 text-[11.5px] font-normal text-ink-3">
                            {new Date(c.updated).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}
                          </span>
                        </button>
                        <button
                          onClick={() => {
                            const wasCurrent = c.id === currentChatId;
                            deleteChat(user.id, c.id);
                            setSavedChats(loadChats<Message>(user.id));
                            if (wasCurrent) newChat();
                          }}
                          aria-label={`Delete ${c.title}`}
                          className="press grid size-7 place-items-center rounded-full text-ink-3 hover:bg-white/[0.06] hover:text-ink"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="border-t border-white/[0.07] pt-4">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-3">
                  <BookMarked className="size-3.5" /> {t.notes}
                </p>
                {kitchenNotes.length === 0 ? (
                  <p className="mt-1.5 text-[13.5px] text-ink-3">{t.noNotes}</p>
                ) : (
                  <>
                    <ul className="mt-2 space-y-1.5">
                      {kitchenNotes.map((n) => (
                        <li key={n.id} className="flex items-start gap-2 rounded-xl bg-white/[0.025] px-2.5 py-1.5 text-[13.5px]">
                          <span className="min-w-0 flex-1 text-ink/90">
                            {n.text} <span className="text-[11.5px] text-ink-3">· {n.by}</span>
                          </span>
                          <button
                            onClick={() => removeKitchenNote(n.id)}
                            aria-label={`Forget: ${n.text}`}
                            className="press grid size-6 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/[0.06] hover:text-ink"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button onClick={clearKitchenNotes} className="mt-2.5 text-[12.5px] font-medium text-ember underline decoration-ember/40 underline-offset-4 hover:decoration-ember">
                      {t.clearNotes}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </header>
        <VoiceSettings lang={lang} open={voiceOpen} onClose={() => setVoiceOpen(false)} />

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          {empty ? (
            <div
              ref={welcomeRef}
              className="ios-flame-hero relative mx-auto flex min-h-full max-w-[820px] flex-col justify-center overflow-hidden rounded-[22px] px-6 py-12"
            >
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 select-none overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/renders/pyro-studio-hero.png"
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full object-cover object-top opacity-[0.22] [mask-image:radial-gradient(68%_62%_at_50%_28%,#000_0%,rgba(0,0,0,0.52)_48%,transparent_84%)] [-webkit-mask-image:radial-gradient(68%_62%_at_50%_28%,#000_0%,rgba(0,0,0,0.52)_48%,transparent_84%)]"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-app/20 via-surface/35 to-surface/90" />
              </div>

              <div className="relative z-10 flex flex-col items-center">
                <div
                  data-pyro-welcome
                  className="mb-4 rounded-[32px] border border-ember/30 bg-ember/15 p-3 shadow-[0_14px_40px_-8px_rgba(232,69,44,0.65)] backdrop-blur-xl"
                >
                  <PyroPresence mood={mood} stream={mic.stream} lang={lang} />
                </div>
                <span data-pyro-welcome className="ios-hero-badge mb-3">
                  <span className={cn("size-2 rounded-full", activeUnoQ ? "bg-ok" : isSample ? "bg-ember" : "bg-ink-3")} />
                  {activeUnoQ ? "Live · Arduino UNO Q" : isSample ? "Sample preview" : "Ready"}
                </span>
                <h2 data-pyro-welcome className="ios-hero-title text-balance text-center text-[clamp(2.1rem,4vw,3.15rem)]">
                  {t.greet(user.firstName)}
                </h2>
              </div>
              {proactive && (
                <div
                  data-pyro-welcome
                  className="relative z-10 mx-auto mt-4 flex max-w-[620px] items-center gap-3 rounded-2xl border border-white/[0.13] bg-surface/60 px-4 py-2.5 text-[13.5px] leading-relaxed text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_18px_38px_-22px_rgba(0,0,0,0.88)] backdrop-blur-2xl"
                >
                  <p className="min-w-0 flex-1">{brief}</p>
                  <button
                    onClick={() => say(brief)}
                    aria-label={t.readAloud}
                    className="press obsidian-pill grid size-7 shrink-0 place-items-center rounded-full text-ink-2 hover:text-ink"
                  >
                    <Volume2 className="size-3.5" />
                  </button>
                </div>
              )}
              <div data-pyro-welcome className="relative z-10 mt-8">
                <Composer value={input} onChange={setInput} onSend={() => send(input)} thinking={thinking} voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }} lang={lang} big />
              </div>
              <ul className="relative z-10 mt-6 grid gap-2.5 sm:grid-cols-2">
                {actions[lang].map((a) => (
                  <li key={a.id} data-pyro-welcome>
                    <SuggestionButton icon={a.icon} title={a.title} sub={a.sub} accent="ember" onClick={() => runAction(a.id, a.title, false)} />
                  </li>
                ))}
              </ul>
              {isSample ? (
                <ul className="relative z-10 mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  {lang === "es" &&
                    spanishSampleQuestions.map((q) => (
                      <li key={q.title} data-pyro-welcome>
                        <SuggestionButton icon={q.icon} title={q.title} sub={q.sub} accent="brand" onClick={() => send(q.title)} />
                      </li>
                    ))}
                  {lang === "en" &&
                    sampleSuggestions.map((s) => (
                      <li key={s.id} data-pyro-welcome>
                        <SuggestionButton icon={s.icon} title={s.title} sub={s.sub} accent="brand" onClick={() => send(s.title, s.id)} />
                      </li>
                    ))}
                </ul>
              ) : (
                <ul className="relative z-10 mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  {liveQuestions[lang].map((q) => (
                    <li key={q.title} data-pyro-welcome>
                      <SuggestionButton icon={q.icon} title={q.title} sub={q.sub} accent="brand" onClick={() => send(q.title)} />
                    </li>
                  ))}
                </ul>
              )}
              <p data-pyro-welcome className="relative z-10 mt-7 text-center text-[12px] tracking-[0.005em] text-ink-3">{t.note}</p>
            </div>
          ) : (
            <div className="mx-auto max-w-[820px] space-y-8 px-6 py-9">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div
                    key={m.id}
                    className="msg-in ml-auto w-fit max-w-[78%] rounded-2xl rounded-br-sm border border-white/[0.09] bg-fill/85 px-4 py-2.5 text-[15px] leading-relaxed text-ink shadow-[inset_0_1px_0_rgba(238,243,246,0.05),0_10px_28px_-18px_rgba(0,0,0,0.8)]"
                  >
                    {m.text}
                  </div>
                ) : m.role === "alert" ? (
                  <div key={m.id} className="msg-in pl-10">
                    <FireAlert
                      lang={m.lang}
                      user={user}
                      narrate={m.spoken}
                      recordIncident={isSample}
                      onDone={() => setDemoAlertActive(false)}
                    />
                  </div>
                ) : m.role === "handoff" ? (
                  <div key={m.id} className="msg-in pl-10">
                    <HandoffCard handoff={m.handoff} lang={m.lang} />
                  </div>
                ) : m.role === "report" ? (
                  <div key={m.id} className="msg-in pl-10">
                    <ReportCard report={m.report} lang={m.lang} />
                  </div>
                ) : m.role === "quiz" ? (
                  <div key={m.id} className="msg-in pl-10">
                    <QuizCard lang={m.lang} narrate={m.spoken} />
                  </div>
                ) : (
                  <AssistantMessage
                    key={m.id}
                    reply={m.reply}
                    demo={m.demo}
                    ai={m.ai}
                    safety={m.safety}
                    proactive={m.proactive}
                    sources={m.sources}
                    actions={m.actions}
                    lang={lang}
                    onFollowUp={(id) => send(sampleScript[id].prompt, isSample ? id : undefined)}
                    onAction={doAction}
                    onRead={() => say(m.reply.paragraphs.join(" "))}
                  />
                ),
              )}
              {thinking && (
                <div className="msg-in flex items-center gap-3 pl-1 text-[13.5px] text-ink-2" role="status" aria-live="polite">
                  <ThinkingOrb state="composing" size={20} theme="dark" />
                  <span>{loadStatus ?? t.thinking}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {!empty && (
          <div className="mx-auto w-full max-w-[860px] px-6 pb-5 pt-2">
            <Composer value={input} onChange={setInput} onSend={() => send(input)} thinking={thinking} voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }} lang={lang} />
          </div>
        )}
      </section>
    </div>
  );
}

function SuggestionButton({
  icon: Icon,
  title,
  sub,
  accent = "brand",
  onClick,
}: {
  icon: React.ElementType;
  title: string;
  sub: string;
  accent?: "brand" | "ember";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-specular
      onClick={onClick}
      className="apple-glass-card press group flex w-full items-start gap-3.5 px-4 py-3.5 text-left hover:-translate-y-0.5"
    >
      <span
        className={cn(
          "mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-[border-color,color,background-color,box-shadow,transform] duration-200 group-hover:scale-[1.04]",
          accent === "ember"
            ? "border-ember/25 bg-ember/[0.12] text-ember group-hover:border-ember/55 group-hover:bg-ember/[0.2] group-hover:shadow-[0_0_22px_-4px_rgba(252,115,77,0.55)]"
            : "border-brand/25 bg-brand/[0.11] text-brand group-hover:border-brand/55 group-hover:bg-brand/[0.18] group-hover:shadow-[0_0_22px_-4px_rgba(2,151,222,0.55)]",
        )}
      >
        <Icon className="size-[17px]" strokeWidth={1.85} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium tracking-[-0.01em] text-ink transition-colors group-hover:text-white">{title}</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{sub}</span>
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
      <BorderBeam active={thinking} size="md" colorVariant="ocean" theme="dark" strength={0.65} className="rounded-2xl">
        <VoiceBeam stream={voice.stream} active={listening} theme="dark" colorVariant="sunset">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSend();
            }}
            className="obsidian-composer rounded-2xl"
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
              className="relative z-[5] block w-full resize-none bg-transparent px-5 pt-4 text-[15.5px] leading-relaxed text-ink outline-none placeholder:text-ink-3"
            />
            <div className="relative z-[5] flex items-center justify-between px-3.5 pb-3 pt-1.5">
              <div className="ml-auto flex items-center gap-2">
                {voice.supported && (
                  <button
                    type="button"
                    onClick={voice.onToggle}
                    disabled={thinking}
                    aria-pressed={listening}
                    aria-label={listening ? "Stop listening" : "Talk to Pyro"}
                    className={cn(
                      "press grid size-9 place-items-center rounded-full transition-[transform,color,background-color,border-color,box-shadow] duration-200 disabled:opacity-50",
                      listening
                        ? "bg-ember text-on-ink shadow-[0_6px_18px_-4px_rgba(252,115,77,0.55)]"
                        : "obsidian-pill text-ink-2 hover:text-ink",
                    )}
                  >
                    {listening ? <Square className="size-3.5 fill-current" /> : <Mic className="size-[17px]" />}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send message"
                  className={cn(
                    "press grid size-9 place-items-center rounded-full transition-[transform,color,background-color,border-color,box-shadow] duration-200",
                    canSend
                      ? "bg-brand text-on-brand shadow-[0_6px_18px_-4px_rgba(2,151,222,0.5)] hover:brightness-110"
                      : "border border-white/[0.06] bg-fill/50 text-ink-3/70",
                  )}
                >
                  <ArrowUp className="size-[17px]" strokeWidth={2.2} />
                </button>
              </div>
            </div>
          </form>
        </VoiceBeam>
      </BorderBeam>
      <p role="status" aria-live="polite" className="min-h-[1.25rem] px-2 pt-1.5 text-[12.5px] text-ink-2">
        {voiceStatus[lang][voice.state]}
      </p>
    </div>
  );
}

function AssistantMessage({
  reply,
  demo,
  ai,
  safety,
  proactive,
  sources,
  actions,
  lang,
  onFollowUp,
  onAction,
  onRead,
}: {
  reply: Reply;
  demo: boolean;
  ai?: boolean;
  safety?: boolean;
  proactive?: boolean;
  sources?: SourceTag[];
  actions?: AnswerAction[];
  lang: Lang;
  onFollowUp: (id: ScriptId) => void;
  onAction: (a: AnswerAction) => void;
  onRead: () => void;
}) {
  const t = ui[lang];
  return (
    <article className="msg-in flex gap-3.5">
      <LogoMark className="mt-0.5 size-7 shrink-0 opacity-95" />
      <div className="min-w-0 flex-1 space-y-4 text-[15px] leading-[1.7] text-ink/95">
        {(demo || ai || proactive || safety) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {demo && (
              <span className="inline-flex rounded-full border border-white/[0.08] bg-fill/60 px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-ink-2">
                Demo reply
              </span>
            )}
            {ai && (
              <span className="inline-flex rounded-full border border-white/[0.08] bg-fill/60 px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-ink-2">
                {lang === "es" ? "IA gratuita · Qwen3, en tu navegador" : "Free AI · Qwen3, in your browser"}
              </span>
            )}
            {proactive && (
              <span className="inline-flex items-center gap-1 rounded-full border border-ember/25 bg-ember-soft px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-ember">
                <BellRing className="size-3" /> {t.spokeFirst}
              </span>
            )}
            {safety && (
              <span className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand/[0.1] px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-ink">
                <ShieldCheck className="size-3 text-brand" /> {lang === "es" ? "Respuesta de seguridad" : "Safety answer"}
              </span>
            )}
          </div>
        )}

        {reply.plan && (
          <div className="obsidian-card max-w-[540px] rounded-2xl px-5 py-4">
            <ol className="space-y-3.5">
              {reply.plan.map((step) => (
                <li key={step.title}>
                  <p className="flex items-center gap-2.5 text-[14.5px] font-semibold tracking-[-0.01em] text-ink">
                    {step.done ? <CircleCheck className="size-4 text-ok" /> : <CircleDashed className="size-4 text-ink-3" />}
                    {step.title}
                  </p>
                  <ul className="mt-1.5 space-y-1 pl-[26px]">
                    {step.sub.map((s) => (
                      <li key={s} className="flex items-center gap-2 text-[14px] text-ink-2">
                        <span aria-hidden className="mb-1.5 h-2 w-2 rounded-bl-[3px] border-b border-l border-ink-3/70" />
                        {s}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        )}

        {reply.heading && <h3 className="pt-1 text-[18px] font-semibold tracking-[-0.015em] text-ink">{reply.heading}</h3>}
        {reply.snapshotUrl && (
          <div className="max-w-[460px] overflow-hidden rounded-2xl border border-white/[0.1] bg-app shadow-[0_16px_40px_-20px_rgba(0,0,0,0.85)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={reply.snapshotUrl} alt="Live frame from Arduino UNO Q camera" className="aspect-video w-full object-contain" />
          </div>
        )}
        {reply.paragraphs.map((p, i) => (
          <p key={i} className="max-w-[66ch]">{p}</p>
        ))}

        {reply.status && (
          <ul className="space-y-2 text-[14px]">
            {reply.status.map((s) => (
              <li key={s.text} className="flex items-center gap-2.5 text-ink/90">
                {s.icon === "ok" && <CircleCheck className="size-4 shrink-0 text-ok" />}
                {s.icon === "warn" && <Flame className="size-4 shrink-0 text-warn" />}
                <span>{s.text}</span>
              </li>
            ))}
          </ul>
        )}

        {(sources?.length || actions?.length || ai || safety || proactive) && (
          <div className="space-y-3 pt-0.5">
            {sources && sources.length > 0 && (
              <p className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-3">
                <span className="font-medium text-ink-2">{t.sources}</span>
                {sources.map((src) => (
                  <span key={src.id} className="rounded-full border border-white/[0.08] bg-fill/45 px-2.5 py-0.5 text-ink-2">
                    {src.label}
                  </span>
                ))}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {actions?.map((a) =>
                a.kind === "link" && a.href ? (
                  <Link
                    key={a.id}
                    href={a.href}
                    className="press obsidian-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink"
                  >
                    {a.label} <ArrowUpRight className="size-3.5 text-ink-2" />
                  </Link>
                ) : (
                  <button
                    key={a.id}
                    onClick={() => onAction(a)}
                    className="press obsidian-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink"
                  >
                    {a.label}
                  </button>
                ),
              )}
              {(ai || safety || proactive) && (
                <button
                  onClick={onRead}
                  className="press inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-ink-2 hover:bg-white/[0.05] hover:text-ink"
                >
                  <Volume2 className="size-3.5" /> {t.readAloud}
                </button>
              )}
            </div>
          </div>
        )}

        {reply.link && (
          <Link
            href={reply.link.href}
            className="inline-flex items-center gap-1 text-[14px] font-medium text-ink underline decoration-brand/50 underline-offset-[5px] transition-colors hover:text-brand hover:decoration-brand"
          >
            {reply.link.label}
            <ArrowUpRight className="size-3.5" />
          </Link>
        )}

        {reply.followUps && (
          <div className="pt-2">
            <h4 className="pb-2 text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-3">Follow-ups</h4>
            <ul className="divide-y divide-white/[0.06] border-y border-white/[0.07]">
              {reply.followUps.map((f) => (
                <li key={f.id}>
                  <button
                    onClick={() => onFollowUp(f.id)}
                    className="group flex w-full items-center gap-2.5 px-2 py-2.5 text-left text-[14.5px] text-ink/90 transition-colors hover:bg-white/[0.035] hover:text-ink"
                  >
                    <CornerDownRight className="size-3.5 text-ink-3 transition-colors group-hover:text-brand" />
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
