// Plain-English incident summaries (2–3 sentences): what happened, who
// confirmed it, and how fast.
//
// summarizeIncident() first tries a free local AI model through Ollama
// (https://ollama.com). If Ollama isn't running — like on the deployed site —
// it falls back to a template summary, so the page always works.
//
// The site is a static export (no server), so this runs in the browser.
// Settings (see README): NEXT_PUBLIC_OLLAMA_URL, NEXT_PUBLIC_OLLAMA_MODEL.

import type { Incident } from "@/lib/demo-data";

export const OLLAMA_URL = (process.env.NEXT_PUBLIC_OLLAMA_URL || "http://localhost:11434").replace(/\/+$/, "");
// Same model as Pyro's assistant chat (Qwen3 1.7B, see src/lib/pyro-llm.ts), in Ollama's naming.
export const OLLAMA_MODEL = process.env.NEXT_PUBLIC_OLLAMA_MODEL || "qwen3:1.7b";

export type IncidentSummary = { text: string; source: "ollama" | "template" };

// ---- Template (always works) ----------------------------------------------

function speed(seconds?: number) {
  if (seconds === undefined) return "";
  return seconds === 1 ? " 1 second later" : ` ${seconds} seconds later`;
}

function when(i: Incident) {
  const day = i.day === "Today" ? "today" : i.day === "Yesterday" ? "yesterday" : `on ${i.day}`;
  return `at ${i.time} ${day}`;
}

function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** The no-AI summary. Used when Ollama isn't available. */
export function templateSummary(i: Incident): string {
  const sure = `${Math.round(i.confidence * 100)}% sure`;
  const what = i.kind === "Fire" ? "a small fire" : "smoke";
  const first = `Pyro's camera spotted ${what} at the ${i.zone} ${when(i)} and was ${sure}.`;

  if (i.status === "Dismissed") {
    // Strip a leading "Dismissed — " so the reason reads naturally.
    const reason = i.action.replace(/^dismissed\s*[—-]?\s*/i, "");
    return `${first} ${i.confirmedBy} checked it${speed(i.responseSeconds)} and dismissed the alert${reason && !/^by staff$/i.test(reason) ? `: ${lowerFirst(reason)}` : ""}. No blanket was used.`;
  }
  if (i.kind === "Fire" && i.status === "Resolved") {
    return `${first} ${i.confirmedBy} tapped Confirm${speed(i.responseSeconds)}, and only then did the arm act: ${lowerFirst(i.action)}. The fire is out and the incident is closed.`;
  }
  const answered = `${i.confirmedBy} answered the alert${speed(i.responseSeconds)} (${lowerFirst(i.action)}).`;
  return i.status === "Watching"
    ? `${first} ${answered} Pyro is still keeping an eye on the ${i.zone}.`
    : `${first} ${answered} It was handled and the incident is closed.`;
}

// ---- Ollama (local AI, optional) ------------------------------------------

let ollamaUp: Promise<boolean> | null = null;

/** Checks once per page load whether Ollama is reachable (fast timeout). */
function ollamaAvailable(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  ollamaUp ??= fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(1500) })
    .then((r) => r.ok)
    .catch(() => false);
  return ollamaUp;
}

function promptFor(i: Incident) {
  return [
    "You write incident notes for a restaurant kitchen safety robot called Pyro.",
    "Pyro never lays its fire blanket on its own: a person must tap Confirm first.",
    "Write a 2 to 3 sentence summary in plain, simple English for kitchen staff.",
    "Say what happened, who confirmed or answered the alert, and how fast they did.",
    "Use only the facts below. Do not invent anything. No headings, no lists, no quotes.",
    "",
    `Type: ${i.kind}`,
    `Station: ${i.zone}`,
    `When: ${i.day}, ${i.time}`,
    `AI confidence: ${Math.round(i.confidence * 100)}%`,
    `What Pyro did: ${i.action}`,
    `Confirmed or answered by: ${i.confirmedBy}`,
    `Time until a person responded: ${i.responseSeconds !== undefined ? `${i.responseSeconds} seconds` : "unknown"}`,
    `Status now: ${i.status}`,
  ].join("\n");
}

const cache = new Map<string, Promise<IncidentSummary>>();

/**
 * 2–3 sentence plain-English summary of an incident.
 * Tries the local Ollama model; falls back to the template if it's not running.
 */
export function summarizeIncident(incident: Incident): Promise<IncidentSummary> {
  const key = `${incident.id}|${incident.status}|${incident.confirmedBy}`;
  let result = cache.get(key);
  if (!result) {
    result = (async (): Promise<IncidentSummary> => {
      const fallback: IncidentSummary = { text: templateSummary(incident), source: "template" };
      if (!(await ollamaAvailable())) return fallback;
      try {
        const res = await fetch(`${OLLAMA_URL}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: OLLAMA_MODEL,
            prompt: promptFor(incident),
            stream: false,
            think: false, // Qwen3: answer directly, no reasoning text
            options: { temperature: 0.2, num_predict: 160 },
          }),
          signal: AbortSignal.timeout(30000),
        });
        if (!res.ok) return fallback;
        const data = (await res.json()) as { response?: string };
        const text = data.response
          // Strip any <think> reasoning that slips through, like the chat does.
          ?.replace(/<think>[\s\S]*?<\/think>/g, "")
          .replace(/<think>[\s\S]*$/, "")
          .trim()
          .replace(/^["']|["']$/g, "");
        return text ? { text, source: "ollama" } : fallback;
      } catch {
        return fallback;
      }
    })();
    cache.set(key, result);
  }
  return result;
}
