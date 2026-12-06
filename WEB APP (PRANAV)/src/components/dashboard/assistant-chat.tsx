"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ThinkingOrb } from "thinking-orbs";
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
import { LiquidSegmentedControl } from "@/components/dashboard/liquid-glass";
import { SPRING_EASE, useReducedMotion } from "@/components/dashboard/motion-primitives";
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
  DEFAULT_FIRE_THRESHOLD_PCT,
  DEFAULT_TARGET_STANDOFF_CM,
  executeUnoQChatCommand,
  fetchUnoQSnapshot,
  formatUnoQContext,
  formatUnoQNavAction,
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
    { icon: ShieldCheck, title: "Is the kitchen clear right now?", sub: "Live Arduino UNO Q fire (≥20%), obstacle & v5 verifier check" },
    { icon: Camera, title: "What does the camera see right now?", sub: "Live snapshot, calibrated fire distance & danger %" },
    { icon: Cpu, title: "What is the AI model status on UNO Q?", sub: "Active Atharv Fire, Obstacle & v5 Scene Verifier models" },
    { icon: Bot, title: "Where should Pyro move right now?", sub: "Live UNO Q action, bearing, motors L/R% & 0.25 ft stop" },
  ],
  es: [
    { icon: ShieldCheck, title: "¿La cocina está despejada ahora?", sub: "Lectura en vivo de fuego (≥20%), obstáculos y verificador v5 en UNO Q" },
    { icon: Camera, title: "¿Qué ve la cámara en este momento?", sub: "Captura en vivo, distancia calibrada al fuego y riesgo %" },
    { icon: Cpu, title: "¿Cuál es el estado de los modelos IA en UNO Q?", sub: "Modelos activos de Atharv (Fuego, Obstáculos y Verificador v5)" },
    { icon: Bot, title: "¿Dónde debe moverse Pyro ahora?", sub: "Acción UNO Q en vivo, rumbo, motores I/D% y parada a 0.25 ft" },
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
      ? `Hola ${user.firstName} — el Arduino UNO Q está desconectado ahora. Conéctalo en UNO Q AI Studio para recibir detecciones en vivo de fuego (≥20%), parada a 0.25 ft (7.62 cm), rumbo y motores (sin datos simulados).${notesTail}`
      : `Hi ${user.firstName} — the Arduino UNO Q is currently offline. Connect it in UNO Q AI Studio for real live camera, fire lock (≥20%), 0.25 ft (7.62 cm) stop, bearing, and motor telemetry (no simulated data is shown).${notesTail}`;
  }
  const models = getActiveUnoQModels(snap);
  const nav = snap.navigation;
  const targetCm =
    typeof nav.target_standoff_cm === "number" && Number.isFinite(nav.target_standoff_cm)
      ? nav.target_standoff_cm
      : DEFAULT_TARGET_STANDOFF_CM;
  const targetFt = (targetCm / 30.48).toFixed(2);
  const confPct =
    typeof snap.config?.conf_threshold === "number" && Number.isFinite(snap.config.conf_threshold)
      ? Math.round(snap.config.conf_threshold * 100)
      : DEFAULT_FIRE_THRESHOLD_PCT;
  const actionLabel = formatUnoQNavAction(nav.action, targetCm);
  const bearingLabel = `${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°`;
  const motorLabel =
    lang === "es"
      ? `I ${nav.motor_left_pct}% / D ${nav.motor_right_pct}%`
      : `L ${nav.motor_left_pct}% / R ${nav.motor_right_pct}%`;
  const ver = snap.scene_verifier;
  const verNote = ver
    ? ` v5 verifier: ${ver.scene_class} (${ver.fire_level}, ${Math.round(ver.is_dangerous_prob * 100)}% danger).`
    : "";
  if (snap.safety.manual_stop) {
    return lang === "es"
      ? `Arduino UNO Q en línea (${snap.fps.toFixed(1)} FPS) — PARO DE EMERGENCIA ACTIVO. Todos los motores 4WD están detenidos (${motorLabel}).${notesTail}`
      : `Arduino UNO Q online (${snap.fps.toFixed(1)} FPS) — E-STOP is latched. All 4WD drive motors are halted (${motorLabel}).${notesTail}`;
  }
  if (nav.is_dangerous_fire) {
    const distPart =
      nav.standoff_cm != null
        ? ` ~${(nav.standoff_cm / 30.48).toFixed(2)} ft (${Math.round(nav.standoff_cm)} cm)`
        : "";
    return lang === "es"
      ? `🔥 Alerta UNO Q en vivo: ${actionLabel} (${Math.round(nav.confidence * 100)}% fuego · umbral ${confPct}% · rumbo ${bearingLabel} · ${motorLabel}${distPart} → parada ${targetFt} ft / ${targetCm.toFixed(2)} cm).${verNote} ${nav.direction_text}`
      : `🔥 Live UNO Q alert: ${actionLabel} (${Math.round(nav.confidence * 100)}% fire · ≥${confPct}% gate · bearing ${bearingLabel} · ${motorLabel}${distPart} → ${targetFt} ft / ${targetCm.toFixed(2)} cm stop).${verNote} ${nav.direction_text}`;
  }
  return lang === "es"
    ? `Arduino UNO Q en línea (${snap.fps.toFixed(1)} FPS · ${actionLabel} · rumbo ${bearingLabel} · ${motorLabel} · fuego ≥${confPct}% · parada ${targetFt} ft / ${targetCm.toFixed(2)} cm · ${models.activeCount}/3 modelos). Cocina despejada.${verNote}${notesTail}`
    : `Arduino UNO Q online (${snap.fps.toFixed(1)} FPS · ${actionLabel} · bearing ${bearingLabel} · ${motorLabel} · fire ≥${confPct}% · stop ${targetFt} ft / ${targetCm.toFixed(2)} cm · ${models.activeCount}/3 models). Area clear.${verNote}${notesTail}`;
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
    tabQuick: "Quick actions",
    tabLive: "Live checks",
    tabSample: "Sample checks",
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
    tabQuick: "Acciones rápidas",
    tabLive: "Consultas en vivo",
    tabSample: "Consultas de muestra",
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
        "If I'm more than 20% sure it's a fire, I'll drive straight to an exact 0.25 ft (7.62 cm) camera-to-fire stop so the front yellow fire blanket covers the fire directly (zero arm motors), and alert the fryer station. Hit Stop Pyro any time to halt all 4WD motors immediately.",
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
  const [welcomeTab, setWelcomeTab] = useState<"quick" | "live">("quick");
  const historyRef = useRef<HTMLDivElement>(null);
  const historyBtnRef = useRef<HTMLButtonElement>(null);
  const isNearBottomRef = useRef(true);
  const isStreamingRef = useRef(false);
  const prevCountRef = useRef(0);
  const reducedMotion = useReducedMotion();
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
    const el = historyRef.current;
    if (el && !reducedMotion && typeof el.animate === "function") {
      el.animate(
        [
          { opacity: 0, transform: "translateY(-8px) scale(0.97)" },
          { opacity: 1, transform: "translateY(0) scale(1)" },
        ],
        { duration: 240, easing: SPRING_EASE },
      );
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!historyRef.current?.contains(target) && !historyBtnRef.current?.contains(target)) {
        setHistoryOpen(false);
      }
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
  }, [historyOpen, reducedMotion]);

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

  function handleThreadScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
  }

  useEffect(() => {
    if (messages.length === 0) {
      prevCountRef.current = 0;
      isNearBottomRef.current = true;
      return;
    }
    const el = scrollRef.current;
    if (!el) return;
    const countChanged = messages.length !== prevCountRef.current;
    prevCountRef.current = messages.length;
    const streamingUpdate = isStreamingRef.current || !countChanged;

    if (!isNearBottomRef.current) return;

    el.scrollTo({
      top: el.scrollHeight,
      behavior: streamingUpdate || reducedMotion ? "auto" : "smooth",
    });
  }, [messages, thinking, reducedMotion]);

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
    isNearBottomRef.current = true;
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
    isNearBottomRef.current = true;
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
    isNearBottomRef.current = true;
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
        isStreamingRef.current = true;
        const { text: answer, docIds } = await answerPyro(
          turns,
          promptContext,
          (partial) => current() && show(partial),
          ({ progress }) => {
            if (current() && progress < 1) setLoadStatus(t.downloading(Math.round(progress * 100)));
          },
          lang,
        );
        isStreamingRef.current = false;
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
      isStreamingRef.current = true;
      const { text: answer, docIds } = await answerPyro(turns, "", (partial) => current() && show(partial), undefined, lang);
      isStreamingRef.current = false;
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
        isStreamingRef.current = false;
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
    isStreamingRef.current = false;
    isNearBottomRef.current = true;
    prevCountRef.current = 0;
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

    if (reducedMotion) {
      gsap.set(targets, { clearProps: "all" });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: 16, scale: 0.988 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.68,
          stagger: 0.04,
          ease: "power4.out",
          clearProps: "transform,opacity",
        },
      );
    }, container);

    return () => ctx.revert();
  }, [empty, reducedMotion]);

  // Pointer-tracked Apple Liquid Glass specular sheen on [data-specular] suggestion cards
  useEffect(() => {
    if (!empty || reducedMotion) return;
    const container = welcomeRef.current;
    if (!container) return;

    let raf = 0;
    let lastEvent: PointerEvent | null = null;

    const updateSpecular = () => {
      raf = 0;
      const e = lastEvent;
      if (!e || e.pointerType === "touch") return;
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
  }, [empty, reducedMotion]);

  const brief = isSample
    ? briefing(lang, user, zones, [...live, ...demoIncidents], demoRobot.battery, kitchenNotes.length)
    : buildLiveBriefing(lang, user, activeUnoQ, kitchenNotes.length);
  const unoqModels = activeUnoQ ? getActiveUnoQModels(activeUnoQ) : null;
  const unoqTargetCm =
    typeof activeUnoQ?.navigation.target_standoff_cm === "number" &&
    Number.isFinite(activeUnoQ.navigation.target_standoff_cm)
      ? activeUnoQ.navigation.target_standoff_cm
      : DEFAULT_TARGET_STANDOFF_CM;
  const unoqTargetFt = (unoqTargetCm / 30.48).toFixed(2);
  const unoqConfPct =
    typeof activeUnoQ?.config?.conf_threshold === "number" &&
    Number.isFinite(activeUnoQ.config.conf_threshold)
      ? Math.round(activeUnoQ.config.conf_threshold * 100)
      : DEFAULT_FIRE_THRESHOLD_PCT;
  const unoqActionLabel = activeUnoQ ? formatUnoQNavAction(activeUnoQ.navigation.action, unoqTargetCm) : null;
  const unoqPillTitle = isSample
    ? "Sample preview mode — switch to Live UNO Q in the top bar for live hardware"
    : activeUnoQ
      ? `${unoqActionLabel} · Bearing ${activeUnoQ.navigation.bearing_deg > 0 ? "+" : ""}${activeUnoQ.navigation.bearing_deg}° · L ${activeUnoQ.navigation.motor_left_pct}% / R ${activeUnoQ.navigation.motor_right_pct}% · Stop ${unoqTargetFt} ft (${unoqTargetCm.toFixed(1)} cm) · Fire ≥${unoqConfPct}% · ${unoqModels?.summaryLine ?? ""}${activeUnoQ.scene_verifier ? ` · v5: ${activeUnoQ.scene_verifier.scene_class} (${activeUnoQ.scene_verifier.fire_level})` : ""} · ${activeUnoQ.fps.toFixed(1)} FPS`
      : "Arduino UNO Q offline — click to open UNO Q AI Studio";

  const liveTabCount = isSample
    ? lang === "es"
      ? spanishSampleQuestions.length
      : sampleSuggestions.length
    : liveQuestions[lang].length;

  return (
    <div className="flex h-full">
      {/* Chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="lg-chrome relative z-20 mx-3 mt-3 flex min-h-[56px] shrink-0 flex-wrap items-center justify-between gap-2 rounded-[18px] px-3 py-2 sm:mx-4 sm:mt-3.5 sm:h-[56px] sm:flex-nowrap sm:gap-2.5 sm:px-4 sm:py-0">
          <div className="flex min-w-0 shrink items-center gap-2.5">
            <PyroBadge mood={mood} lang={lang} />
            <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-white/[0.10] lg:inline-block" />
            <h1 className="truncate text-[15px] font-semibold tracking-[-0.02em] text-ink">
              {empty ? t.newChat : title}
            </h1>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap">
            <Link
              href="/dashboard/uno-q"
              title={unoqPillTitle}
              className={cn(
                "press tabular inline-flex h-8 max-w-[170px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium tracking-[0.005em] sm:max-w-[210px]",
                isSample
                  ? "lg-tint-ember text-[#ffb097]"
                  : !activeUnoQ
                    ? "lg-pill text-ink-2 hover:text-ink"
                    : activeUnoQ.safety.manual_stop
                      ? "lg-tint-alert text-[#ff9da0]"
                      : activeUnoQ.navigation.is_dangerous_fire
                        ? "lg-tint-ember text-[#ffb097]"
                        : "lg-tint-brand text-ink",
              )}
            >
              {activeUnoQ ? (
                <Wifi
                  className={cn(
                    "size-3.5 shrink-0",
                    activeUnoQ.safety.manual_stop
                      ? "text-[#ff9da0]"
                      : activeUnoQ.navigation.is_dangerous_fire
                        ? "text-[#ffb097]"
                        : "text-[#7dd3fc]",
                  )}
                />
              ) : (
                <WifiOff className={cn("size-3.5 shrink-0", isSample ? "text-[#ffb097]" : "text-ink-3")} />
              )}
              <span className="hidden truncate sm:inline">
                {isSample
                  ? "Sample preview"
                  : !activeUnoQ
                    ? "UNO Q Offline"
                    : activeUnoQ.safety.manual_stop
                      ? "UNO Q · E-STOP"
                      : activeUnoQ.navigation.is_dangerous_fire
                        ? `UNO Q · ${unoqActionLabel}`
                        : unoqModels?.primaryName
                          ? `UNO Q · ${unoqActionLabel ?? unoqModels.primaryName}`
                          : "UNO Q Online · No model"}
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.10] bg-white/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => setProactive(!proactive)}
                aria-pressed={proactive}
                aria-label={t.speaksFirst}
                title={t.speaksFirstHint}
                className={cn(
                  "press inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors",
                  proactive
                    ? "lg-tint-ember text-[#ffb097]"
                    : "text-ink-2 hover:bg-white/[0.08] hover:text-ink",
                )}
              >
                <BellRing className="size-3.5 shrink-0" />
                <span className="hidden xl:inline">{t.speaksFirst}</span>
              </button>

              <button
                type="button"
                onClick={() => setVoiceOpen(true)}
                aria-label={t.voice}
                title={t.voice}
                className="press inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-ink-2 transition-colors hover:bg-white/[0.08] hover:text-ink"
              >
                <Volume2 className="size-3.5 shrink-0" />
                <span className="hidden lg:inline">{t.voice}</span>
              </button>

              <button
                ref={historyBtnRef}
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                aria-expanded={historyOpen}
                aria-haspopup="dialog"
                aria-label={`${t.history} (${savedChats.length})`}
                title={t.history}
                className={cn(
                  "press inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors",
                  historyOpen
                    ? "bg-white/[0.14] text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
                    : "text-ink-2 hover:bg-white/[0.08] hover:text-ink",
                )}
              >
                <History className="size-3.5 shrink-0" />
                <span className="hidden lg:inline">{t.history}</span>
                <span
                  className={cn(
                    "tabular inline-flex min-w-[1.15rem] items-center justify-center rounded-full px-1.5 py-[1px] text-[10.5px] font-semibold leading-none",
                    savedChats.length > 0
                      ? "bg-white/[0.14] text-ink"
                      : "bg-white/[0.07] text-ink-3",
                  )}
                >
                  {savedChats.length}
                </span>
              </button>
            </div>

            <div className="shrink-0">
              <LangToggle lang={lang} onChange={setLang} />
            </div>

            {!empty && (
              <button
                type="button"
                onClick={newChat}
                aria-label={t.newChat}
                title={t.newChat}
                className="press lg-pill inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-ink hover:border-brand/45"
              >
                <Plus className="size-3.5 shrink-0" />
                <span className="hidden md:inline">{t.newChat}</span>
              </button>
            )}
          </div>

          {historyOpen && (
            <div
              ref={historyRef}
              role="dialog"
              aria-label={t.history}
              className="lg-sheet absolute right-0 top-full z-30 mt-2.5 w-[min(390px,calc(100vw-2rem))] rounded-[22px] p-4"
            >
              <div>
                <div className="flex items-center justify-between px-1">
                  <p className="text-[12.5px] font-semibold text-ink-2">{t.recent}</p>
                  <span className="tabular text-[11.5px] text-ink-3">{savedChats.length}</span>
                </div>
                {savedChats.length === 0 ? (
                  <p className="lg-well mt-2 px-3.5 py-3 text-[13px] text-ink-3">{t.noChats}</p>
                ) : (
                  <ul className="lg-well mt-2 max-h-[224px] divide-y divide-white/[0.06] overflow-y-auto">
                    {savedChats.map((c) => (
                      <li key={c.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openChat(c)}
                          className={cn(
                            "flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left text-[13.5px] transition-colors hover:bg-white/[0.05]",
                            c.id === currentChatId ? "bg-white/[0.045] font-semibold text-ink" : "text-ink/90",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-1.5 shrink-0 rounded-full",
                              c.id === currentChatId ? "bg-brand" : "bg-white/[0.18]",
                            )}
                          />
                          <span className="min-w-0 flex-1 truncate">{c.title}</span>
                          <span className="tabular shrink-0 text-[11px] font-normal text-ink-3">
                            {new Date(c.updated).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const wasCurrent = c.id === currentChatId;
                            deleteChat(user.id, c.id);
                            setSavedChats(loadChats<Message>(user.id));
                            if (wasCurrent) newChat();
                          }}
                          aria-label={`Delete ${c.title}`}
                          className="press mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/[0.08] hover:text-ink"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <hr className="lg-divider my-3.5" />

              <div>
                <div className="flex items-center justify-between px-1">
                  <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2">
                    <BookMarked className="size-3.5 text-ink-3" /> {t.notes}
                  </p>
                  {kitchenNotes.length > 0 && (
                    <button
                      type="button"
                      onClick={clearKitchenNotes}
                      className="text-[12px] font-medium text-[#ffb097] underline decoration-[#ffb097]/40 underline-offset-4 hover:decoration-[#ffb097]"
                    >
                      {t.clearNotes}
                    </button>
                  )}
                </div>
                {kitchenNotes.length === 0 ? (
                  <p className="lg-well mt-2 px-3.5 py-3 text-[13px] text-ink-3">{t.noNotes}</p>
                ) : (
                  <ul className="lg-well mt-2 max-h-[180px] divide-y divide-white/[0.06] overflow-y-auto">
                    {kitchenNotes.map((n) => (
                      <li key={n.id} className="flex items-start gap-2 px-3 py-2 text-[13px]">
                        <span className="min-w-0 flex-1 text-ink/90">
                          {n.text} <span className="text-[11.5px] text-ink-3">· {n.by}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => removeKitchenNote(n.id)}
                          aria-label={`Forget: ${n.text}`}
                          className="press grid size-6 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/[0.08] hover:text-ink"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </header>
        <VoiceSettings lang={lang} open={voiceOpen} onClose={() => setVoiceOpen(false)} />

        <div ref={scrollRef} onScroll={handleThreadScroll} className="min-h-0 flex-1 overflow-y-auto">
          {empty ? (
            <div
              ref={welcomeRef}
              className="ios-flame-hero relative flex min-h-full w-full flex-col justify-center overflow-hidden px-5 py-8 sm:px-8 sm:py-10"
            >
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 select-none overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/renders/pyro-studio-hero.png"
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full object-cover object-top opacity-[0.18] [mask-image:radial-gradient(62%_56%_at_50%_24%,#000_0%,rgba(0,0,0,0.44)_46%,transparent_82%)] [-webkit-mask-image:radial-gradient(62%_56%_at_50%_24%,#000_0%,rgba(0,0,0,0.44)_46%,transparent_82%)]"
                />
                <div className="absolute left-1/2 top-[6%] h-[280px] w-[520px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(252,115,77,0.22)_0%,rgba(2,151,222,0.10)_48%,transparent_76%)] blur-2xl" />
                <div className="absolute inset-0 bg-gradient-to-b from-app/15 via-surface/30 to-surface/85" />
              </div>

              <div className="relative z-10 mx-auto w-full max-w-[780px]">
              <div className="flex flex-col items-center">
                <div data-pyro-welcome className="mb-3">
                  <PyroPresence mood={mood} stream={mic.stream} size={152} lang={lang} />
                </div>
                <h2
                  data-pyro-welcome
                  className="text-balance text-center text-[clamp(1.85rem,3.4vw,2.65rem)] font-bold leading-[1.1] tracking-[-0.03em] text-ink [text-shadow:0_4px_24px_rgba(0,0,0,0.48)]"
                >
                  {t.greet(user.firstName)}
                </h2>
              </div>

              {proactive && (
                <div
                  data-pyro-welcome
                  className="lg-panel relative z-10 mx-auto mt-4 flex w-full max-w-[640px] items-center gap-3 rounded-[18px] px-4 py-2.5 text-[13.5px] leading-relaxed text-ink-2"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      activeUnoQ
                        ? activeUnoQ.safety.manual_stop
                          ? "bg-estop"
                          : activeUnoQ.navigation.is_dangerous_fire
                            ? "bg-ember lg-live-pulse"
                            : "bg-ok lg-live-pulse"
                        : isSample
                          ? "bg-ember"
                          : "bg-ink-3",
                    )}
                  />
                  <p className="min-w-0 flex-1">{brief}</p>
                  <button
                    type="button"
                    onClick={() => say(brief)}
                    aria-label={t.readAloud}
                    className="press lg-pill grid size-7 shrink-0 place-items-center rounded-full text-ink-2 hover:text-ink"
                  >
                    <Volume2 className="size-3.5" />
                  </button>
                </div>
              )}

              <div data-pyro-welcome className="relative z-10 mt-6">
                <Composer
                  value={input}
                  onChange={setInput}
                  onSend={() => send(input)}
                  thinking={thinking}
                  paused={voiceOpen}
                  voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }}
                  lang={lang}
                  big
                />
              </div>

              <div data-pyro-welcome className="relative z-10 mt-5 flex justify-center">
                <LiquidSegmentedControl
                  value={welcomeTab}
                  onValueChange={setWelcomeTab}
                  ariaLabel={lang === "es" ? "Categorías de sugerencias" : "Prompt categories"}
                  size="sm"
                  options={[
                    {
                      value: "quick",
                      label: t.tabQuick,
                      icon: <Flame className="size-3.5" />,
                      badge: actions[lang].length,
                      tone: "ember",
                    },
                    {
                      value: "live",
                      label: isSample ? t.tabSample : t.tabLive,
                      icon: <ShieldCheck className="size-3.5" />,
                      badge: liveTabCount,
                      tone: "brand",
                    },
                  ]}
                />
              </div>

              {welcomeTab === "quick" ? (
                <ul key="quick" className="msg-in relative z-10 mt-3.5 grid gap-2.5 sm:grid-cols-2">
                  {actions[lang].map((a) => (
                    <li key={a.id} data-pyro-welcome>
                      <SuggestionButton
                        icon={a.icon}
                        title={a.title}
                        sub={a.sub}
                        accent="ember"
                        onClick={() => runAction(a.id, a.title, false)}
                      />
                    </li>
                  ))}
                </ul>
              ) : isSample ? (
                <ul key="sample" className="msg-in relative z-10 mt-3.5 grid gap-2.5 sm:grid-cols-2">
                  {lang === "es" &&
                    spanishSampleQuestions.map((q) => (
                      <li key={q.title}>
                        <SuggestionButton
                          icon={q.icon}
                          title={q.title}
                          sub={q.sub}
                          accent="brand"
                          onClick={() => send(q.title)}
                        />
                      </li>
                    ))}
                  {lang === "en" &&
                    sampleSuggestions.map((s) => (
                      <li key={s.id}>
                        <SuggestionButton
                          icon={s.icon}
                          title={s.title}
                          sub={s.sub}
                          accent="brand"
                          onClick={() => send(s.title, s.id)}
                        />
                      </li>
                    ))}
                </ul>
              ) : (
                <ul key="live" className="msg-in relative z-10 mt-3.5 grid gap-2.5 sm:grid-cols-2">
                  {liveQuestions[lang].map((q) => (
                    <li key={q.title}>
                      <SuggestionButton
                        icon={q.icon}
                        title={q.title}
                        sub={q.sub}
                        accent="brand"
                        onClick={() => send(q.title)}
                      />
                    </li>
                  ))}
                </ul>
              )}

              <p data-pyro-welcome className="relative z-10 mt-5 text-center text-[12px] tracking-[0.005em] text-ink-3">
                {t.note}
              </p>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-[820px] space-y-7 px-5 py-7 sm:px-6 sm:py-9">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div
                    key={m.id}
                    className="msg-in lg-tint-brand ml-auto w-fit max-w-[78%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-[6px] px-4 py-2.5 text-[15px] leading-relaxed text-ink"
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
                  <ThinkingOrb
                    aria-hidden="true"
                    state={loadStatus ? "connecting" : "composing"}
                    size={20}
                    theme="dark"
                    paused={reducedMotion}
                  />
                  <span>{loadStatus ?? t.thinking}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {!empty && (
          <div className="mx-auto w-full max-w-[860px] shrink-0 px-4 pb-4 pt-2 sm:px-6">
            <Composer
              value={input}
              onChange={setInput}
              onSend={() => send(input)}
              thinking={thinking}
              paused={voiceOpen}
              voice={{ ...voice, onToggle: toggleVoice, stream: mic.stream }}
              lang={lang}
            />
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
      className="lg-panel press group flex w-full items-start gap-3.5 px-4 py-3.5 text-left hover:-translate-y-0.5 hover:border-white/[0.18] hover:bg-[#191f25]/95"
    >
      <span
        className={cn(
          "mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-[border-color,color,background-color,box-shadow,transform] duration-200 group-hover:scale-[1.04]",
          accent === "ember"
            ? "border-ember/30 bg-ember/[0.13] text-[#ffb097] group-hover:border-ember/55 group-hover:bg-ember/[0.22] group-hover:shadow-[0_0_22px_-4px_rgba(252,115,77,0.52)]"
            : "border-brand/30 bg-brand/[0.12] text-[#7dd3fc] group-hover:border-brand/55 group-hover:bg-brand/[0.20] group-hover:shadow-[0_0_22px_-4px_rgba(2,151,222,0.52)]",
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

function thinkingBeamLevel(): number {
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return 0.24;
  }
  return 0.22 + 0.16 * (0.5 + 0.5 * Math.sin(performance.now() * 0.0028));
}

function Composer({
  value,
  onChange,
  onSend,
  thinking,
  paused,
  voice,
  lang,
  big,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  thinking: boolean;
  paused: boolean;
  voice: ComposerVoice;
  lang: Lang;
  big?: boolean;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const canSend = value.trim().length > 0 && !thinking;
  const listening = voice.state === "listening";

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 132);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 132 ? "auto" : "hidden";
  }, [value, big]);

  return (
    <div>
      <VoiceBeam
        stream={listening ? voice.stream : null}
        level={thinking && !listening ? thinkingBeamLevel : 0}
        active={listening || thinking}
        paused={paused}
        theme="dark"
        colorVariant={listening ? "sunset" : "ice"}
        borderRadius={22}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSend();
          }}
          className="obsidian-composer relative z-10 rounded-[22px]"
        >
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            rows={big ? 2 : 1}
            placeholder={
              listening
                ? lang === "es"
                  ? "Escuchando…"
                  : "Listening…"
                : lang === "es"
                  ? "Pregunta lo que sea..."
                  : "Ask anything..."
            }
            aria-label={lang === "es" ? "Mensaje para Pyro" : "Message Pyro"}
            className={cn(
              "block max-h-[132px] w-full resize-none bg-transparent px-5 pt-3.5 text-[15.5px] leading-[1.48] text-ink outline-none placeholder:text-ink-3",
              big ? "min-h-[60px]" : "min-h-[44px]",
            )}
          />
          <div className="flex items-center justify-between gap-2 px-3.5 pb-3 pt-1.5">
            <span className="hidden pl-1.5 text-[11.5px] text-ink-3 sm:inline">
              {listening
                ? lang === "es"
                  ? "Habla ahora · pausa para enviar"
                  : "Speak now · pause to send"
                : lang === "es"
                  ? "Enter para enviar · Shift+Enter nueva línea"
                  : "Enter to send · Shift+Enter for new line"}
            </span>
            <div className="ml-auto flex items-center gap-2">
              {voice.supported && (
                <button
                  type="button"
                  onClick={voice.onToggle}
                  disabled={thinking}
                  aria-pressed={listening}
                  aria-label={
                    listening
                      ? lang === "es"
                        ? "Dejar de escuchar"
                        : "Stop listening"
                      : lang === "es"
                        ? "Hablar con Pyro"
                        : "Talk to Pyro"
                  }
                  className={cn(
                    "press grid size-9 place-items-center rounded-full transition-[transform,color,background-color,border-color,box-shadow] duration-200 disabled:opacity-50",
                    listening
                      ? "bg-ember text-on-ink shadow-[0_6px_18px_-4px_rgba(252,115,77,0.55)]"
                      : "lg-pill text-ink-2 hover:text-ink",
                  )}
                >
                  {listening ? <Square className="size-3.5 fill-current" /> : <Mic className="size-[17px]" />}
                </button>
              )}
              <button
                type="submit"
                disabled={!canSend}
                aria-label={lang === "es" ? "Enviar mensaje" : "Send message"}
                className={cn(
                  "press grid size-9 place-items-center rounded-full transition-[transform,color,background-color,border-color,box-shadow] duration-200",
                  canSend
                    ? "bg-brand text-on-brand shadow-[0_6px_18px_-4px_rgba(2,151,222,0.5)] hover:brightness-110"
                    : "border border-white/[0.08] bg-white/[0.04] text-ink-3/70",
                )}
              >
                <ArrowUp className="size-[17px]" strokeWidth={2.2} />
              </button>
            </div>
          </div>
        </form>
      </VoiceBeam>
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
              <span className="lg-pill inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-ink-2">
                Demo reply
              </span>
            )}
            {ai && (
              <span className="lg-pill inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-ink-2">
                {lang === "es" ? "IA gratuita · Qwen3, en tu navegador" : "Free AI · Qwen3, in your browser"}
              </span>
            )}
            {proactive && (
              <span className="lg-tint-ember inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-[#ffb097]">
                <BellRing className="size-3" /> {t.spokeFirst}
              </span>
            )}
            {safety && (
              <span className="lg-tint-brand inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[0.015em] text-ink">
                <ShieldCheck className="size-3 text-[#7dd3fc]" /> {lang === "es" ? "Respuesta de seguridad" : "Safety answer"}
              </span>
            )}
          </div>
        )}

        {reply.plan && (
          <div className="lg-panel max-w-[560px] px-5 py-4">
            <ol className="divide-y divide-white/[0.06]">
              {reply.plan.map((step) => (
                <li key={step.title} className="py-3 first:pt-0 last:pb-0">
                  <p className="flex items-center gap-2.5 text-[14.5px] font-semibold tracking-[-0.01em] text-ink">
                    {step.done ? <CircleCheck className="size-4 shrink-0 text-ok" /> : <CircleDashed className="size-4 shrink-0 text-ink-3" />}
                    {step.title}
                  </p>
                  <ul className="mt-1.5 space-y-1 pl-[26px]">
                    {step.sub.map((s) => (
                      <li key={s} className="flex items-center gap-2 text-[14px] text-ink-2">
                        <span aria-hidden="true" className="mb-1.5 h-2 w-2 shrink-0 rounded-bl-[3px] border-b border-l border-ink-3/70" />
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
          <div className="lg-panel max-w-[480px] overflow-hidden p-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={reply.snapshotUrl}
              alt="Live frame from Arduino UNO Q camera"
              className="aspect-video w-full rounded-[16px] bg-app object-contain"
            />
          </div>
        )}
        {reply.paragraphs.map((p, i) => (
          <p key={i} className="max-w-[66ch]">{p}</p>
        ))}

        {reply.status && (
          <ul className="lg-well max-w-[540px] divide-y divide-white/[0.06] px-4 py-1 text-[14px]">
            {reply.status.map((s) => (
              <li key={s.text} className="flex items-center gap-2.5 py-2 text-ink/90">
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
                  <span key={src.id} className="rounded-full border border-white/[0.10] bg-white/[0.04] px-2.5 py-0.5 text-ink-2">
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
                    className="press lg-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink"
                  >
                    {a.label} <ArrowUpRight className="size-3.5 text-ink-2" />
                  </Link>
                ) : (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onAction(a)}
                    className="press lg-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink"
                  >
                    {a.label}
                  </button>
                ),
              )}
              {(ai || safety || proactive) && (
                <button
                  type="button"
                  onClick={onRead}
                  className="press lg-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hover:text-ink"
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
            className="inline-flex items-center gap-1 text-[14px] font-medium text-ink underline decoration-brand/55 underline-offset-[5px] transition-colors hover:text-[#7dd3fc] hover:decoration-[#7dd3fc]"
          >
            {reply.link.label}
            <ArrowUpRight className="size-3.5" />
          </Link>
        )}

        {reply.followUps && (
          <div
            role="group"
            aria-label={lang === "es" ? "Seguimientos" : "Follow-ups"}
            className="flex flex-wrap gap-2 pt-1"
          >
            {reply.followUps.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onFollowUp(f.id)}
                className="press lg-pill group inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-left text-[13.5px] font-medium text-ink/90 hover:text-ink"
              >
                <CornerDownRight className="size-3.5 shrink-0 text-[#7dd3fc] transition-transform duration-150 group-hover:translate-x-0.5" />
                <span>{f.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
