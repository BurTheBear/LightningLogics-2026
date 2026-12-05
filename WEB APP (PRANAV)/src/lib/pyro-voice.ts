"use client";

// Pyro's voice. Uses the speech voices built into the visitor's browser and
// computer (free, no key), and makes them sound their best:
// - ranks every voice so the natural/neural ones come first (Microsoft
//   "Natural" voices in Edge, Google voices in Chrome, Apple Premium/Enhanced
//   and Siri voices on Mac), and hides the novelty ones
// - personas: ready-made speed/pitch styles
// - reads in sentence-sized pieces (Chrome cuts off long speech otherwise)
// - remembers the person's choices per language
// - reports a live speaking level so the avatar and voice ring move with it

import { useSyncExternalStore } from "react";

export type VoiceLang = "en" | "es";

export type Persona = { id: string; rate: number; pitch: number; volume: number; name: Record<VoiceLang, string>; blurb: Record<VoiceLang, string> };

export const PERSONAS: Persona[] = [
  { id: "natural", rate: 1.0, pitch: 1.0, volume: 1, name: { en: "Natural", es: "Natural" }, blurb: { en: "Even and friendly", es: "Tranquila y amable" } },
  { id: "calm", rate: 0.92, pitch: 0.95, volume: 1, name: { en: "Calm guide", es: "Guía tranquila" }, blurb: { en: "Slower, reassuring", es: "Más lenta, da calma" } },
  { id: "upbeat", rate: 1.08, pitch: 1.15, volume: 1, name: { en: "Upbeat", es: "Animada" }, blurb: { en: "Bright and quick", es: "Alegre y ágil" } },
  { id: "kitchen", rate: 0.95, pitch: 0.9, volume: 1, name: { en: "Kitchen loud & clear", es: "Clara para la cocina" }, blurb: { en: "Slow, firm, easy to hear over noise", es: "Lenta y firme, se oye con ruido" } },
  { id: "briefing", rate: 1.25, pitch: 1.0, volume: 1, name: { en: "Fast briefing", es: "Resumen rápido" }, blurb: { en: "For people in a hurry", es: "Para quien tiene prisa" } },
  { id: "deep", rate: 0.97, pitch: 0.75, volume: 1, name: { en: "Deep & steady", es: "Grave y firme" }, blurb: { en: "Lower, serious", es: "Más grave, seria" } },
];

export type VoicePrefs = {
  persona: string;
  rate: number;
  pitch: number;
  volume: number;
  voice: Partial<Record<VoiceLang, string>>; // voiceURI per language
  speakAll: boolean; // read every answer, not only spoken questions
};

const DEFAULTS: VoicePrefs = { persona: "natural", rate: 1, pitch: 1, volume: 1, voice: {}, speakAll: false };
const KEY = "pyro-voice-v1";

// ---------- tiny store ----------
type VoiceState = { prefs: VoicePrefs; speaking: boolean; voices: SpeechSynthesisVoice[] };
let state: VoiceState = { prefs: DEFAULTS, speaking: false, voices: [] };
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let level = 0; // 0-1, decays; bumped on each spoken word

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (saved) state = { ...state, prefs: { ...DEFAULTS, ...saved, voice: { ...saved.voice } } };
  } catch {
    // ignore bad saved data
  }
  if ("speechSynthesis" in window) {
    const refresh = () => {
      state = { ...state, voices: window.speechSynthesis.getVoices() };
      emit();
    };
    refresh();
    window.speechSynthesis.addEventListener?.("voiceschanged", refresh);
  }
}

function subscribe(l: () => void) {
  load();
  listeners.add(l);
  return () => listeners.delete(l);
}
const SERVER: VoiceState = { prefs: DEFAULTS, speaking: false, voices: [] };

export function useVoiceState() {
  return useSyncExternalStore(subscribe, () => (load(), state), () => SERVER);
}

export function setPrefs(patch: Partial<VoicePrefs>) {
  load();
  state = { ...state, prefs: { ...state.prefs, ...patch, voice: { ...state.prefs.voice, ...patch.voice } } };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state.prefs));
  } catch {
    // private mode: not remembered
  }
  emit();
}

export function applyPersona(id: string) {
  const p = PERSONAS.find((x) => x.id === id);
  if (p) setPrefs({ persona: p.id, rate: p.rate, pitch: p.pitch, volume: p.volume });
}

/** Live speaking level 0-1 for the avatar / voice ring. Call every frame. */
export function speakingLevel() {
  level *= 0.92;
  return state.speaking ? Math.max(level, 0.18 + 0.08 * Math.sin(performance.now() / 140)) : level;
}

// ---------- ranking ----------
const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|superstar|trinoids|whisper|wobble|zarvox|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i;

export function voiceScore(v: SpeechSynthesisVoice, lang: VoiceLang): number {
  const tag = v.lang.replace("_", "-").toLowerCase();
  if (!tag.startsWith(lang)) return -1;
  if (NOVELTY.test(v.name)) return -1;
  let s = 0;
  if (/natural|neural/i.test(v.name)) s += 60; // Microsoft Edge neural voices
  if (/premium|enhanced|siri/i.test(v.name)) s += 50; // Apple high-quality voices
  if (/google/i.test(v.name)) s += 40; // Chrome's cloud voices
  if (/online/i.test(v.name)) s += 10;
  if (!v.localService) s += 5;
  if (lang === "en" && /en-(us|gb|au|ca|ie|in)/.test(tag)) s += tag === "en-us" ? 8 : 5;
  if (lang === "es" && /es-(us|mx|419)/.test(tag)) s += 8; // Latin American Spanish first for US kitchens
  if (lang === "es" && tag === "es-es") s += 4;
  if (v.default) s += 3;
  return s;
}

/** Voices for a language, best first. Novelty voices are left out. */
export function rankedVoices(voices: SpeechSynthesisVoice[], lang: VoiceLang) {
  return voices
    .map((v) => ({ v, s: voiceScore(v, lang) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s || a.v.name.localeCompare(b.v.name))
    .map((x) => ({ voice: x.v, quality: x.s >= 40 ? ("best" as const) : x.s >= 10 ? ("good" as const) : ("basic" as const) }));
}

/** A friendly name: "Aria (US English) · Natural" instead of the raw system name. */
export function voiceLabel(v: SpeechSynthesisVoice) {
  const name = v.name
    .replace(/^(Microsoft|Google|Apple)\s+/i, "")
    .replace(/\s*Online\s*/i, " ")
    .replace(/\(Natural\)/i, "")
    .replace(/\s+-\s+.*$/, "")
    .trim();
  return name || v.name;
}

function pickVoice(lang: VoiceLang): SpeechSynthesisVoice | null {
  const chosen = state.prefs.voice[lang];
  const voices = state.voices.length ? state.voices : window.speechSynthesis.getVoices();
  return voices.find((v) => v.voiceURI === chosen) ?? rankedVoices(voices, lang)[0]?.voice ?? null;
}

// ---------- speaking ----------
/** Make text sound right out loud. */
function forSpeech(text: string) {
  return text
    .replace(/(\d+)\s*[x×]\s*(\d+)/g, "$1 by $2")
    .replace(/(\d)\s*°/g, "$1 degrees")
    .replace(/(\d)\s*″/g, "$1 inch")
    .replace(/\bE-stop\b/gi, "E stop")
    .replace(/[*_#`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function chunks(text: string): string[] {
  const sentences = text.match(/[^.!?¿¡]+[.!?]+["')\]]*|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences.map((x) => x.trim()).filter(Boolean)) {
    if ((cur + " " + s).length > 180 && cur) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  return out;
}

let token = 0;

/**
 * Speak in Pyro's chosen voice. `lang` is "en" or "es" (or a tag like
 * "es-US"). Replaces anything being said. `override` is for previews.
 */
export function pyroSpeak(text: string, lang: string = "en", override?: { voiceURI?: string; rate?: number; pitch?: number; volume?: number }) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  load();
  const synth = window.speechSynthesis;
  synth.cancel();
  const my = ++token;
  const l: VoiceLang = lang.toLowerCase().startsWith("es") ? "es" : "en";
  const voices = state.voices.length ? state.voices : synth.getVoices();
  const voice = (override?.voiceURI && voices.find((v) => v.voiceURI === override.voiceURI)) || pickVoice(l);
  const { rate, pitch, volume } = { ...state.prefs, ...override };
  const clean = forSpeech(text);
  if (!clean) return;
  const parts = chunks(clean);
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? (l === "es" ? "es-US" : "en-US");
    u.rate = rate;
    u.pitch = pitch;
    u.volume = volume;
    u.onstart = () => {
      if (my !== token) return;
      state = { ...state, speaking: true };
      level = 0.6;
      emit();
    };
    u.onboundary = () => {
      level = 0.55 + Math.random() * 0.45;
    };
    const done = () => {
      if (my !== token || i !== parts.length - 1) return;
      state = { ...state, speaking: false };
      emit();
    };
    u.onend = done;
    u.onerror = () => {
      if (my !== token) return;
      if (i === parts.length - 1 || (!synth.speaking && !synth.pending)) {
        state = { ...state, speaking: false };
        emit();
      }
    };
    synth.speak(u);
  });
}

export function pyroStop() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  token++;
  window.speechSynthesis.cancel();
  if (state.speaking) {
    state = { ...state, speaking: false };
    emit();
  }
}

/** True when "Read every answer out loud" is on. */
export function speakAllEnabled() {
  load();
  return state.prefs.speakAll;
}
