// Free AI for the dashboard chat: Qwen3 running in the visitor's own browser
// through WebLLM (WebGPU). No server, no API key, no cost. The model downloads
// once (about 1 GB) and the browser caches it for next time.
//
// Only import this from client components, and load it with `await import()`
// so the library isn't in the page's first download.

import type { ChatCompletionMessageParam, MLCEngine } from "@mlc-ai/web-llm";
import { PYRO_SYSTEM_PROMPT } from "@/lib/pyro-knowledge";
import { pickDocs, type PyroDoc } from "@/lib/pyro-docs";
import { safetyCheck, type SafetyRule } from "@/lib/pyro-safety";

// q4f16 needs the GPU's "shader-f16" feature; q4f32 works everywhere WebGPU does.
const MODEL_F16 = "Qwen3-1.7B-q4f16_1-MLC";
const MODEL_F32 = "Qwen3-1.7B-q4f32_1-MLC";
export const PYRO_MODEL_NAME = "Qwen3 1.7B";

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type LoadProgress = { progress: number; text: string };

export class LocalAiUnsupported extends Error {}

let enginePromise: Promise<MLCEngine> | null = null;
let onProgress: ((p: LoadProgress) => void) | null = null;

type GpuAdapter = { features: { has(name: string): boolean } };
type GpuNavigator = Navigator & { gpu?: { requestAdapter(): Promise<GpuAdapter | null> } };

async function pickModel(): Promise<string> {
  const gpu = (navigator as GpuNavigator).gpu;
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null;
  if (!adapter) {
    throw new LocalAiUnsupported(
      "This browser can't run the free AI. Try Chrome or Edge on a laptop or desktop.",
    );
  }
  return adapter.features.has("shader-f16") ? MODEL_F16 : MODEL_F32;
}

/** True once the model is downloaded and ready in this tab. */
export function isLoaded() {
  return enginePromise !== null;
}

/** Downloads (first time) and starts the model. Safe to call more than once. */
export function loadPyroModel(progress?: (p: LoadProgress) => void): Promise<MLCEngine> {
  if (progress) onProgress = progress;
  if (!enginePromise) {
    enginePromise = (async () => {
      const modelId = await pickModel();
      const { CreateMLCEngine } = await import("@mlc-ai/web-llm");
      return CreateMLCEngine(modelId, {
        initProgressCallback: (r) => onProgress?.({ progress: r.progress, text: r.text }),
      });
    })().catch((err) => {
      enginePromise = null; // let the next message try again
      throw err;
    });
  }
  return enginePromise;
}

// Qwen3 can write its reasoning inside <think> tags. We turn that off, but
// strip any that slip through so people only see the answer.
function cleanReply(text: string) {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/<think>[\s\S]*$/, "")
    .trimStart();
}

export type PyroAnswer = { text: string; safety?: SafetyRule; docIds: string[] };

/**
 * Ask Pyro. Dangerous questions get a fixed safety answer (no model needed).
 * Everything else goes to the model with the facts plus `kitchen`, a briefing
 * of the dashboard's current data. Streams the growing answer to `onText`.
 */
export async function answerPyro(
  history: ChatTurn[],
  kitchen: string,
  onText: (text: string) => void,
  progress?: (p: LoadProgress) => void,
  lang: "en" | "es" = "en",
): Promise<PyroAnswer> {
  const question = history[history.length - 1]?.content ?? "";
  const hit = safetyCheck(question, lang);
  if (hit) {
    onText(hit.answer);
    return { text: hit.answer, safety: hit.rule, docIds: [] };
  }
  const docs = pickDocs(question);
  return { text: await askModel(history, kitchen, onText, progress, lang, docs), docIds: docs.map((d) => d.id) };
}

const LANGUAGE_RULE = {
  en: "Answer in the same language the person writes in (English or Spanish).",
  es: "Responde SIEMPRE en español sencillo, aunque los datos de abajo estén en inglés. " +
    "Usa estas palabras: manta contra incendios pasiva AEGIS-DRAG (AEGIS-DRAG passive fire blanket), parrilla (grill), freidoras (fryers), paro de emergencia (E-STOP).",
};

async function askModel(
  history: ChatTurn[],
  kitchen: string,
  onText: (text: string) => void,
  progress: ((p: LoadProgress) => void) | undefined,
  lang: "en" | "es",
  docs: PyroDoc[],
): Promise<string> {
  const engine = await loadPyroModel(progress);
  // Project notes that match this question (from the repo's README, AGENTS.md, parts list...)
  const notes = docs.map((d) => `- ${d.title}: ${d.text}`).join("\n");
  const messages: ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: `${PYRO_SYSTEM_PROMPT}\n\nPROJECT NOTES FOR THIS QUESTION\n${notes}\n\n${kitchen}\n\nLANGUAGE: ${LANGUAGE_RULE[lang]}`,
    },
    ...history.slice(-6), // short memory: the model only fits about 4,000 tokens
  ];
  const stream = await engine.chat.completions.create({
    messages,
    stream: true,
    temperature: 0.3, // steadier, more factual answers
    max_tokens: 400,
    extra_body: { enable_thinking: false },
  });
  let raw = "";
  for await (const chunk of stream) {
    raw += chunk.choices[0]?.delta?.content ?? "";
    const shown = cleanReply(raw);
    if (shown) onText(shown);
  }
  return cleanReply(raw).trim();
}
