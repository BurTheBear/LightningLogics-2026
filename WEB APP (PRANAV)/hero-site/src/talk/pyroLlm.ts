// Hybrid Pyro AI engine for Talk to Pyro:
// 1. Fixed verified safety rails (pyroSafety.ts) ALWAYS run first.
// 2. Zero-latency instant local Pyro responder works immediately on every browser.
// 3. Optional free in-browser Qwen3 1.7B via WebGPU (@mlc-ai/web-llm), dynamically
//    imported ONLY when requested so the initial bundle stays lean.

import type { ChatCompletionMessageParam, MLCEngine } from "@mlc-ai/web-llm";
import { ROBOT_COMPONENTS, type RobotComponentMeta } from "../data/components.ts";
import { PYRO_SYSTEM_PROMPT } from "./pyroKnowledge.ts";
import { safetyCheck, type SafetyRule } from "./pyroSafety.ts";

// q4f16 uses the GPU's "shader-f16" feature; q4f32 runs wherever WebGPU works.
const MODEL_F16 = "Qwen3-1.7B-q4f16_1-MLC";
const MODEL_F32 = "Qwen3-1.7B-q4f32_1-MLC";

export const PYRO_MODEL_NAME = "Qwen3 1.7B";

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type LoadProgress = { progress: number; text: string };
export type PyroMood = "idle" | "speaking" | "alert" | "arm-demo";

export type PyroAnswer = {
  text: string;
  safety?: SafetyRule;
  engine: "safety" | "qwen3-webgpu" | "instant-kb";
  suggestedMood?: PyroMood;
};

export class LocalAiUnsupported extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalAiUnsupported";
  }
}

type GpuAdapter = { features?: { has(name: string): boolean } };
type GpuNavigator = Navigator & { gpu?: { requestAdapter(): Promise<GpuAdapter | null> } };

let enginePromise: Promise<MLCEngine> | null = null;
let loadedEngine: MLCEngine | null = null;
let onProgressCallback: ((p: LoadProgress) => void) | null = null;

async function requestGpuAdapter(): Promise<GpuAdapter | null> {
  if (typeof navigator === "undefined") return null;
  const gpu = (navigator as GpuNavigator).gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") return null;
  return gpu.requestAdapter().catch(() => null);
}

/** Checks whether the current browser exposes a usable WebGPU adapter. */
export async function hasWebGpuSupport(): Promise<boolean> {
  return (await requestGpuAdapter()) !== null;
}

/** True once Qwen3 1.7B has finished loading and is ready in this tab. */
export function isQwenLoaded(): boolean {
  return loadedEngine !== null;
}

/** Interrupts any active WebLLM streaming generation immediately (e.g. Clear clicked mid-stream). */
export function interruptPyroGeneration(): void {
  if (!loadedEngine) return;
  try {
    loadedEngine.interruptGenerate();
  } catch {
    // ignore if no generation is currently in flight
  }
}

async function pickModel(): Promise<string> {
  const adapter = await requestGpuAdapter();
  if (!adapter) {
    throw new LocalAiUnsupported(
      "This browser can't run the free WebGPU AI. Try Chrome or Edge on a laptop or desktop.",
    );
  }
  return adapter.features?.has("shader-f16") ? MODEL_F16 : MODEL_F32;
}

/**
 * Dynamically imports `@mlc-ai/web-llm`, downloads (first time) and initializes
 * Qwen3 1.7B on WebGPU. Safe to call concurrently or multiple times.
 */
export function loadPyroModel(progress?: (p: LoadProgress) => void): Promise<MLCEngine> {
  if (progress) onProgressCallback = progress;
  if (loadedEngine) {
    progress?.({ progress: 1, text: `${PYRO_MODEL_NAME} ready on WebGPU.` });
    return Promise.resolve(loadedEngine);
  }
  if (!enginePromise) {
    enginePromise = (async () => {
      const modelId = await pickModel();
      const { CreateMLCEngine } = await import("@mlc-ai/web-llm");
      const engine = await CreateMLCEngine(modelId, {
        initProgressCallback: (report) =>
          onProgressCallback?.({ progress: report.progress, text: report.text }),
      });
      loadedEngine = engine;
      return engine;
    })().catch((err) => {
      enginePromise = null;
      loadedEngine = null;
      throw err;
    });
  }
  return enginePromise;
}

/** Strips Qwen3 `<think>...</think>` blocks (including unclosed streaming tags). */
function stripThinkTags(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/i, "")
    .replace(/<\/think>/gi, "")
    .trimStart();
}

const ARM_DEMO_RE =
  /\b(aegis-?drag|passive\s*drag|floor-?drag\w*|drag\s*frame|blanket\s*frame|fire\s*blanket|fiberglass\s*blanket|pre-?spread|14\s*[x×]\s*14|smother\w*|deploy\w*|auto-?deploy|20%|0\.25\s*ft|7\.62\s*cm|extinguish\w*|put\s+out\s+(?:a\s+|the\s+)?(?:pan\s+)?fire)\b/i;

const ALERT_QUERY_RE =
  /\b(e-?stop|emergency\s*stop|manual\s*stop|kill\s*switch|halt|stop\s+pyro|hard\s*cutoff|911|evacuat\w*)\b/i;

function inferMood(question: string, answer: string, safety?: SafetyRule): PyroMood {
  if (safety) return "alert";
  if (ALERT_QUERY_RE.test(question)) return "alert";
  if (ARM_DEMO_RE.test(question)) return "arm-demo";
  if (/\b(manual\s+e-?stop\s+(?:is\s+)?active|fire\s+(?:is\s+)?(?:currently\s+)?detected|call\s+911)\b/i.test(answer)) {
    return "alert";
  }
  if (ARM_DEMO_RE.test(answer)) return "arm-demo";
  return "speaking";
}

function normalizePlain(text: string): string {
  return text.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
}

function summarizeLiveKitchen(liveBriefing: string, q: string): { text: string; mood: PyroMood } {
  const briefing = liveBriefing.trim();
  const isOffline =
    !briefing ||
    /prototype demo mode|connection:\s*offline|no live pyrobot backend/i.test(briefing);

  if (isOffline) {
    return {
      text: "Pyro is currently in prototype demo mode with no live rover or backend connected, so real-time sensor readings are not active right now. Open Connect your Pyro to pair an Arduino UNO Q rover or launch the built-in simulated rover for live camera telemetry and alerts.",
      mood: "speaking",
    };
  }

  const noRoverYet =
    /no rover connected yet|no physical uno q rover/i.test(briefing);

  if (noRoverYet) {
    const estop = /manual e-?stop active/i.test(briefing);
    const statusMatch = briefing.match(/Status:\s*([^\n.]+)/i);
    const statusPart = statusMatch ? ` Current backend status is ${normalizePlain(statusMatch[1])}.` : "";
    return {
      text: `The local Pyro backend is online, but no physical UNO Q or simulated rover is paired yet so live sensors are standing by.${statusPart} Open Connect your Pyro to pair a rover or start the simulated kitchen rover.`,
      mood: estop ? "alert" : "speaking",
    };
  }

  // Parse live telemetry lines without inventing any missing sensor values.
  const connLine = briefing.match(/Connection:\s*([^\n]+)/i)?.[1] ?? "";
  const fireLine = briefing.match(/Fire detected:\s*([^\n]+)/i)?.[1] ?? "";
  const telemetryLine = briefing.match(/Reported telemetry:\s*([^\n]+)/i)?.[1] ?? "";
  const robotLine = briefing.match(/^Robot:\s*([^\n]+)/im)?.[1] ?? "";

  const estopActive = /manual e-?stop active|estopped/i.test(briefing);
  const fireYes = /^yes\b/i.test(fireLine.trim());
  const armDeploying = /mid-swing|deploying/i.test(briefing);

  // Check if the user asked about a specific kitchen station line in the briefing.
  const stationKeywords = ["grill", "fryer", "fryers", "prep", "pass", "dish"];
  const askedStation = stationKeywords.find((s) => new RegExp(`\\b${s}\\b`, "i").test(q));
  if (askedStation) {
    const stationLine = briefing
      .split(/\r?\n/)
      .find((line) => new RegExp(`^-\\s*.*\\b${askedStation}\\b`, "i").test(line.trim()));
    if (stationLine) {
      const cleaned = normalizePlain(stationLine.replace(/^-\s*/, ""));
      const isAlert = /\balert\b|\bfire\b/i.test(cleaned);
      return {
        text: `Live station report: ${cleaned}. Open Connect your Pyro for the live camera view and one-tap web Emergency Stop.`,
        mood: isAlert ? "alert" : "speaking",
      };
    }
  }

  // Check if user asked specifically for recent alerts or incident log.
  if (/\b(alerts?|events?|incidents?|log|history|what\s+happened)\b/i.test(q)) {
    const alertLines = briefing
      .split(/\r?\n/)
      .filter((line) => line.trim().startsWith("- "))
      .slice(0, 2)
      .map((line) => normalizePlain(line.replace(/^-\s*/, "")));
    if (alertLines.length > 0) {
      return {
        text: `Latest logged events: ${alertLines.join("; ")}. Open Connect your Pyro to inspect the full feed and live controls.`,
        mood: fireYes || estopActive ? "alert" : "speaking",
      };
    }
    return {
      text: "There are no recent alerts logged on the connected Pyro backend right now. Open Connect your Pyro for the live camera feed and station monitor.",
      mood: "speaking",
    };
  }

  if (robotLine) {
    const hasAlert = /\balert\b/i.test(briefing);
    return {
      text: `${normalizePlain(robotLine)}. Open Connect your Pyro for live station alerts and instant Emergency Stop controls.`,
      mood: hasAlert ? "alert" : "speaking",
    };
  }

  const parts: string[] = [];
  if (connLine) {
    parts.push(normalizePlain(connLine).replace(/\.$/, ""));
  }
  if (fireLine) {
    parts.push(`Fire detected: ${normalizePlain(fireLine).replace(/\.$/, "")}`);
  }
  if (telemetryLine && !/do not invent/i.test(telemetryLine)) {
    parts.push(`Live telemetry: ${normalizePlain(telemetryLine).replace(/\.$/, "")}`);
  }

  const summary =
    parts.length > 0
      ? `${parts.join(". ")}.`
      : "The Pyro backend and rover are connected and reporting live status on Connect your Pyro.";

  const mood: PyroMood =
    estopActive || fireYes ? "alert" : armDeploying ? "arm-demo" : "speaking";

  return { text: summary, mood };
}

type BomMatcher = {
  id: string;
  pattern: RegExp;
  mood: PyroMood;
};

const BOM_MATCHERS: readonly BomMatcher[] = [
  { id: "brass-standoffs", pattern: /\b(brass\s*standoffs?|standoffs?|hex\s*pillars?|m3\s*[x×]\s*62)\b/i, mood: "speaking" },
  { id: "freenove-shield", pattern: /\b(freenove\s*(?:4wd\s*)?(?:expansion\s*)?shield|fnk0041|expansion\s*shield|motor\s*(?:driver|shield)|h-?bridge|piezo\s*buzzer|buzzer)\b/i, mood: "speaking" },
  { id: "tt-motors", pattern: /\b(tt\s*(?:geared\s*)?(?:dc\s*)?motors?|geared\s*(?:dc\s*)?motors?|1:48|propulsion|drive\s*motors?)\b/i, mood: "speaking" },
  { id: "rubber-wheels", pattern: /\b(wheels?|tires?|tyres?|65\s*mm|five-?spoke|5-?spoke|traction)\b/i, mood: "speaking" },
  { id: "upper-deck", pattern: /\b(upper\s*(?:acrylic\s*)?deck|top\s*(?:acrylic\s*)?plate|power\s*bank\s*bay)\b/i, mood: "speaking" },
  { id: "lower-deck", pattern: /\b(lower\s*(?:flared\s*)?(?:acrylic\s*)?deck|base\s*plate|bumper\s*nose)\b/i, mood: "speaking" },
  { id: "battery-pack", pattern: /\b(18650|li-?ion|battery\s*(?:pack|tray|bay|cells?|voltage|power)|7\.4\s*v|6\.45\s*v|power\s*bank)\b/i, mood: "speaking" },
  { id: "led-and-ir", pattern: /\b(rgb\s*(?:led\s*)?bar|ws2812b?|neopixel|8-?led|ir\s*(?:tracker|array|sensors?)|floor\s*edge)\b/i, mood: "speaking" },
  { id: "ultrasonic-head", pattern: /\b(hc-?sr04|ultrasonic(?:\s*pan)?\s*(?:head|sensor|rangefinder)?|rangefinder|40\s*khz)\b/i, mood: "speaking" },
  { id: "ai-camera", pattern: /\b(ai\s*(?:vision\s*)?camera|logitech|c925e|webcam\s*mast|wide-?angle\s*(?:camera|optic)|front\s*camera)\b/i, mood: "speaking" },
  { id: "arduino-uno-q", pattern: /\b(arduino\s*uno\s*q|uno\s*q|dragonwing|qrb2210|stm32u585|qwiic|qualcomm)\b/i, mood: "speaking" },
  { id: "manual-stop", pattern: /\b(mushroom\s*(?:switch|button)|nc\s*(?:series\s*)?(?:power\s*)?cutout|40\s*mm\s*mushroom)\b/i, mood: "alert" },
  { id: "blanket-arm", pattern: /\b(aegis-?drag\s*(?:passive\s*)?(?:drag\s*)?frame|passive\s*drag\s*frame|drag\s*frame|carrier\s*frame)\b/i, mood: "arm-demo" },
  { id: "fire-blanket", pattern: /\b(e-?glass|woven\s*fiberglass|14\s*[x×]\s*14[″"]?\s*(?:dry\s*)?(?:woven\s*)?(?:fiberglass\s*)?(?:fire\s*)?blanket)\b/i, mood: "arm-demo" },
];

function formatComponentAnswer(comp: RobotComponentMeta): string {
  const desc = normalizePlain(comp.description);
  const spec = normalizePlain(comp.spec);
  const mass = normalizePlain(comp.massG);
  return `${normalizePlain(comp.name)} (${mass}): ${desc} Spec: ${spec}.`;
}

function matchBomComponent(q: string): { text: string; mood: PyroMood } | null {
  for (const matcher of BOM_MATCHERS) {
    if (matcher.pattern.test(q)) {
      const comp = ROBOT_COMPONENTS.find((c) => c.id === matcher.id);
      if (comp) {
        return { text: formatComponentAnswer(comp), mood: matcher.mood };
      }
    }
  }
  return null;
}

/**
 * Instant zero-latency local Pyro responder.
 * ALWAYS checks `safetyCheck(question)` first before answering from verified Pyro knowledge
 * and the current live kitchen briefing.
 */
export function answerPyroInstant(question: string, liveBriefing: string): PyroAnswer {
  const raw = question.trim();

  // 1. Verified safety rails ALWAYS run first.
  const safetyHit = safetyCheck(raw);
  if (safetyHit) {
    return {
      text: safetyHit.answer,
      safety: safetyHit.rule,
      engine: "safety",
      suggestedMood: "alert",
    };
  }

  const q = raw.toLowerCase();

  // 2. Empty or greeting.
  if (!q || /^(hi|hello|hey|yo|howdy|good\s*(morning|afternoon|evening)|greetings|sup)[!.?]*$/i.test(q)) {
    return {
      text: "Hi, I'm Pyro, the assistant for the PyroBot AEGIS-DRAG kitchen-safety rover. Ask me about our 100% passive yellow fire blanket (zero actuator motors), 20% autonomous fire lock and 0.25 ft (7.62 cm) camera-to-fire stop, Emergency Stop, Arduino UNO Q hardware, or live kitchen status.",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 3. Team LightningLogics & hackathon credits (also handles "Who built PyroBot and what can I try on this site?").
  if (
    /\b(team|lightning\s*logics|who\s*(?:built|made|created|designed)|creators?|founders?|members?|credits?|gaicom|hackathon|vivan|shreyansh|atharv|pranav|abhi)\b/i.test(
      q,
    )
  ) {
    const alsoAsksSite = /\b(try|site|website|page|explore|showcase|features?)\b/i.test(q);
    const siteExtra = alsoAsksSite
      ? " On this site you can inspect all 14 rover parts in the interactive 3D disassembly showcase or open Connect your Pyro for live camera alerts and web Emergency Stop."
      : "";
    return {
      text: `PyroBot was built by Team LightningLogics for the Gaicom AI Hackathon 2026 under AI for Local Businesses. Vivan and Shreyansh built the rover hardware, Atharv built the on-device AI vision, Pranav built the web app, and Abhi built the presentation and in-app assistant.${siteExtra}`,
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 4. Live kitchen status, alerts, connection, station reports, or "is there a fire right now?".
  const isLiveStatusQuery =
    /\b(is\s+there\s+(?:a\s+)?fire|any\s+fire|fire\s+right\s+now|kitchen\s+(?:clear|status|report|right\s+now)|live\s+(?:status|kitchen|telemetry|sensors?|feed|alerts?|readings?)|current\s+(?:status|state|temp|temperature|battery|arm\s*angle|alerts?)|right\s+now|status\s*(?:report|check)?|what\s+do\s+you\s+see|recent\s+(?:alerts?|events?|incidents?)|incident\s*log|what\s+happened|rover\s+connected|are\s+you\s+connected|online\s+or\s+offline)\b/i.test(
      q,
    ) ||
    (/\b(grill|fryer|fryers|prep\s*line|pass|dish)\b/i.test(q) &&
      !/\b(how\s+does|why\s+use|what\s+hardware)\b/i.test(q));

  if (isLiveStatusQuery) {
    const live = summarizeLiveKitchen(liveBriefing, q);
    return {
      text: live.text,
      engine: "instant-kb",
      suggestedMood: live.mood,
    };
  }

  // 5. Emergency Stop / halt / kill switch / override / 70% thermal cap / sub-50 ms WS.
  if (
    /\b(e-?stop|emergency\s*stop|manual\s*stop|kill\s*switch|hard\s*cutoff|halt|stop\s+(?:pyro|the\s+robot|the\s+rover|it|right\s+away|immediately)|override|thermal\s*cap|70%|sub-?50\s*ms|websockets?)\b/i.test(
      q,
    )
  ) {
    return {
      text: "Press the hardwired 40 mm red mushroom Emergency Stop button on Pyro's deck or tap the zero-RTT web Emergency Stop on Connect your Pyro (<15 ms over /ws/control) to halt all 4WD drive motors and autonomous AEGIS-DRAG pursuit immediately. A 650 ms STM32 dead-man watchdog backs every drive command, sub-50 ms binary /ws/camera streams live video, and a strict 70% CPU & GPU thermal cap overrides at any moment above 20% fire confidence.",
      engine: "instant-kb",
      suggestedMood: "alert",
    };
  }

  // 6. Direct rover control commands from chat (remind user chat is read-only).
  const isImperativeControl =
    !/\?$/.test(raw) &&
    /^(?:please\s+)?(deploy|swing|drop|release|move|drive|go\s+to|turn|patrol|scan|reset|reload|retract|start|trigger)\b/i.test(
      q,
    );
  if (isImperativeControl) {
    const wantsArm = ARM_DEMO_RE.test(q);
    return {
      text: "I can explain PyroBot and read live telemetry, but I cannot drive or trigger the rover directly from this chat. Open Connect your Pyro for the live camera feed, real-time fire alerts, and one-tap web Emergency Stop.",
      engine: "instant-kb",
      suggestedMood: wantsArm ? "arm-demo" : "speaking",
    };
  }

  // 7. Passive AEGIS-DRAG 14×14″ yellow fiberglass blanket & 20% autonomous active 4WD tank-pivot pursuit to 0.25 ft (7.62 cm).
  if (
    /\b(aegis-?drag|passive\s*drag|floor-?drag\w*|drag\s*frame|zero\s*(?:arm|actuator)\s*motors?|fire\s*blanket|fiberglass\s*blanket|pre-?spread|14\s*[x×]\s*14|auto-?deploy|autonomous\w*|20%|50%|0\.25\s*ft|7\.62\s*cm|1\.0\s*ft|30\.5\s*cm|tank-?pivot|confidence|permission|confirm\w*|human\s+in\s+the\s+loop|smother\w*|put\s+out\s+(?:a\s+|the\s+)?(?:pan\s+)?fire|how\s+does\s+pyro\s+(?:work|deploy|suppress|extinguish|respond|act)|track\s*fires?)\b/i.test(
      q,
    )
  ) {
    return {
      text: "At 20% or higher on-device YOLO26n fire confidence, Pyro tracks with active 4WD tank-pivot turning and symmetric straight PWM inside ±14%, driving automatically to an exact 0.25 ft (7.62 cm) camera-to-fire stop so its front yellow fire blanket covers the fire directly—always moving to respond even when people are in view, with no human permission required. Its 100% passive AEGIS-DRAG 14×14″ (35.5 cm) pre-spread dry woven E-glass fiberglass fire blanket uses zero actuator motors, zero water, and resets in under 5 seconds while deck and web Emergency Stop stay active at all times.",
      engine: "instant-kb",
      suggestedMood: "arm-demo",
    };
  }

  // 8. Combined hardware + AI overview ("What hardware and AI run on PyroBot?").
  if (/\bhardware\b/i.test(q) && /\b(ai|vision|model|compute|uno\s*q|sensors?|fnk0041|freenove)\b/i.test(q)) {
    return {
      text: "PyroBot runs on a Freenove 4WD Smart Car (FNK0041, 14 parts, 1,134 g) with a Qualcomm Arduino UNO Q (Dragonwing QRB2210 + STM32U585) running local YOLO26n fire detection (72.8% mAP50) with zero cloud delay. It pairs an elevated Logitech C925e 720p webcam mast (16.0 cm), a front HC-SR04 rangefinder, an isolated 2″×3″ USB-C power bank bay + 2S 18650 drive pack, a 40 mm red mushroom Emergency Stop, and the 100% passive AEGIS-DRAG 14×14″ floor-dragging fiberglass fire blanket (zero actuator motors).",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 9. Arduino UNO Q, local AI inference, cloud/internet/Wi-Fi/latency.
  if (
    /\b(arduino\s*uno\s*q|uno\s*q|qualcomm|dragonwing|qrb2210|stm32\w*|on-?device\s*ai|ai\s*(?:model|vision|detection)|yolo\w*|inference|latency|how\s*fast|cloud|internet|offline|wi-?fi|monthly\s*fees?|subscription)\b/i.test(
      q,
    )
  ) {
    return {
      text: "Pyro runs local YOLO26n flame detection (72.8% mAP50) directly on its Qualcomm Arduino UNO Q (Dragonwing QRB2210 ARM64 MPU + STM32U585 Zephyr MCU) with zero cloud delay, no internet dependency, and no monthly fees. Crossing 20% confidence triggers autonomous active 4WD tank-pivot AEGIS-DRAG pursuit to an exact 0.25 ft (7.62 cm) camera-to-fire stop so the front yellow fire blanket covers the fire directly while sub-50 ms /ws/camera and <15 ms /ws/control stream to Connect your Pyro.",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 10. Camera, ultrasonic rangefinder, standoff distance, and auxiliary sensors.
  if (
    /\b(camera|optic|logitech|c925e|webcam|ultrasonic|hc-?sr04|rangefinder|standoff|distance\s*sensor|obstacle|sensors?|how\s+does\s+(?:it|pyro)\s+see|thermal|flir|temperature)\b/i.test(
      q,
    )
  ) {
    return {
      text: "Pyro uses an elevated Logitech C925e 720p MJPG webcam mast (16.0 cm optical height, 70.42° HFOV) for local YOLO26n flame detection and foot/centimeter distance estimation, backed by a fixed front HC-SR04 40 kHz ultrasonic rangefinder (D7/D8) for <26 cm patrol collision protection and an exact 0.25 ft (7.62 cm) camera-to-fire stop so the front yellow fire blanket covers the fire directly. An 8-LED WS2812B RGB bar signals live states and a 3-channel underside IR tracker monitors floor edges.",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 11. Specific BOM component lookup (14 modular parts from components.ts).
  const bomHit = matchBomComponent(q);
  if (bomHit) {
    return {
      text: bomHit.text,
      engine: "instant-kb",
      suggestedMood: bomHit.mood,
    };
  }

  // 12. Spills / mopping / liquid cleanup.
  if (/\b(spill|spills|mop|mopping|wipe|clean\s*up|liquid|puddle|floor\s*clean)\b/i.test(q)) {
    return {
      text: "No, Pyro is built strictly for small, contained kitchen pan fires. It does not clean spills, mop floors, or carry water because water splatters and spreads burning grease.",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 13. Prototype scope, pricing, certification, and fire-code honesty.
  if (
    /\b(price|pricing|cost|buy|purchase|order|warranty|ship\w*|certif\w*|ul[\s-]?listed|nfpa|osha|commercial|extinguisher\w*|sprinkler\w*|hood\s*suppression|replace|substitute)\b/i.test(
      q,
    )
  ) {
    return {
      text: "PyroBot is a hackathon prototype by Team LightningLogics, not a commercial product, so there is no pricing, warranty, or UL certification. It is designed only for small, single-pan kitchen flare-ups and never replaces fire extinguishers, sprinklers, hood suppression systems, or calling 911.",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 14. Website features, 3D disassembly showcase, Connect your Pyro, & Qwen3 local AI.
  if (
    /\b(website|this\s*site|what\s+can\s+i\s+(?:try|do)|3d|disassembl\w*|explode\w*|showcase|connect\s*your\s*pyro|qwen|webgpu|local\s*ai|browser\s*ai|voice|microphone)\b/i.test(
      q,
    )
  ) {
    return {
      text: "On this site you can explore the interactive 1-by-1 3D disassembly showcase of all 14 rover parts, open Connect your Pyro for live camera feeds, fire alerts, and one-tap web Emergency Stop, or talk to me right here with optional free in-browser Qwen3 1.7B WebGPU.",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 15. Overall hardware, chassis, Freenove 4WD, mass, dimensions, BOM count, or general "what is Pyro".
  if (
    /\b(what\s+(?:is|are)\s+(?:pyro|pyrobot|you)|who\s+are\s+you|hardware|specs?|chassis|freenove|fnk0041|4wd|parts\s*list|bom|how\s*many\s*parts|weigh\w*|mass|dimensions?|how\s*big|size|battery|power)\b/i.test(
      q,
    )
  ) {
    return {
      text: "PyroBot is a 14-part, 1,134 g kitchen-safety rover prototype (296×242×305 mm) built on a Freenove 4WD Smart Car (FNK0041) with a Qualcomm Arduino UNO Q, elevated Logitech C925e webcam mast, fixed HC-SR04 ultrasonic rangefinder, isolated 2″×3″ USB-C power bank bay + 2S 18650 drive pack (7.4 V), 40 mm red deck Emergency Stop, and a 100% passive AEGIS-DRAG floor-dragging 14×14″ dry fiberglass blanket (zero actuator motors).",
      engine: "instant-kb",
      suggestedMood: "speaking",
    };
  }

  // 16. Honest fallback — never invent facts outside verified Pyro knowledge.
  return {
    text: "I don't know that yet, but I can answer questions about Pyro's passive AEGIS-DRAG yellow fire blanket, 20% autonomous fire lock and 0.25 ft (7.62 cm) camera-to-fire stop, Emergency Stop, Arduino UNO Q hardware, BOM parts, live kitchen status, or Team LightningLogics. You can also turn on the free in-browser Qwen3 1.7B WebGPU engine for broader conversation.",
    engine: "instant-kb",
    suggestedMood: ARM_DEMO_RE.test(q) ? "arm-demo" : "speaking",
  };
}

function getLatestUserQuestion(history: ChatTurn[]): string {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (history[i].role === "user") {
      return history[i].content;
    }
  }
  return history[history.length - 1]?.content ?? "";
}

/**
 * Answers a Talk to Pyro turn.
 * - ALWAYS runs `safetyCheck` first and returns the fixed verified safety reply immediately.
 * - When `opts?.useQwen` is true, streams live Qwen3 1.7B tokens over WebGPU (with `<think>`
 *   tags cleanly stripped), falling back gracefully to `answerPyroInstant` if WebGPU is
 *   unavailable or errors out.
 * - Otherwise responds instantaneously via `answerPyroInstant`.
 */
export async function answerPyro(
  history: ChatTurn[],
  kitchen: string,
  onText: (text: string) => void,
  opts?: { useQwen?: boolean; signal?: AbortSignal; onProgress?: (p: LoadProgress) => void },
): Promise<PyroAnswer> {
  const question = getLatestUserQuestion(history);

  // 1. Fixed safety rails ALWAYS execute first — dangerous questions never reach the LLM.
  const hit = safetyCheck(question);
  if (hit) {
    onText(hit.answer);
    return {
      text: hit.answer,
      safety: hit.rule,
      engine: "safety",
      suggestedMood: "alert",
    };
  }

  // 2. Fast zero-latency local Pyro responder when Qwen3 WebGPU is not requested.
  if (!opts?.useQwen) {
    const instant = answerPyroInstant(question, kitchen);
    onText(instant.text);
    return instant;
  }

  // 3. Real streaming Qwen3 1.7B WebGPU engine with graceful fallback to instant-kb.
  const onAbort = () => {
    interruptPyroGeneration();
  };
  if (opts.signal) {
    if (opts.signal.aborted) {
      interruptPyroGeneration();
      return { text: "", engine: "qwen3-webgpu", suggestedMood: "idle" };
    }
    opts.signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    const engine = await loadPyroModel(opts.onProgress);
    if (opts.signal?.aborted) {
      return { text: "", engine: "qwen3-webgpu", suggestedMood: "idle" };
    }
    const trimmedKitchen = kitchen.trim();
    const systemPrompt = trimmedKitchen
      ? `${PYRO_SYSTEM_PROMPT}\n\n${trimmedKitchen}`
      : PYRO_SYSTEM_PROMPT;

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...history.slice(-6),
    ];

    const stream = await engine.chat.completions.create({
      messages,
      stream: true,
      temperature: 0.3,
      max_tokens: 360,
      extra_body: { enable_thinking: false },
    });

    let raw = "";
    let lastShown = "";
    for await (const chunk of stream) {
      if (opts.signal?.aborted) {
        interruptPyroGeneration();
        break;
      }
      raw += chunk.choices[0]?.delta?.content ?? "";
      const shown = stripThinkTags(raw);
      if (shown && shown !== lastShown) {
        lastShown = shown;
        onText(shown);
      }
    }

    if (opts.signal?.aborted) {
      return { text: lastShown, engine: "qwen3-webgpu", suggestedMood: "idle" };
    }

    const finalText = stripThinkTags(raw).trim();
    if (!finalText) {
      const fallback = answerPyroInstant(question, kitchen);
      onText(fallback.text);
      return fallback;
    }

    if (finalText !== lastShown) {
      onText(finalText);
    }

    return {
      text: finalText,
      engine: "qwen3-webgpu",
      suggestedMood: inferMood(question, finalText),
    };
  } catch (err) {
    if (opts.signal?.aborted) {
      return { text: "", engine: "qwen3-webgpu", suggestedMood: "idle" };
    }
    const fallback = answerPyroInstant(question, kitchen);
    const note =
      err instanceof LocalAiUnsupported
        ? " (Instant local mode — WebGPU isn't available in this browser.)"
        : ` (Instant local mode — ${PYRO_MODEL_NAME} WebGPU couldn't load right now.)`;
    const notedText = `${fallback.text}${note}`;
    onText(notedText);
    return {
      ...fallback,
      text: notedText,
    };
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
  }
}
