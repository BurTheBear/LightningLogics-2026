"use client";

// Pyro's voice.
// 1. ElevenLabs (default): natural speech made by /api/tts, a Cloudflare
//    function that keeps the API key on the server (functions/api/tts.js).
// 2. If that isn't set up, offline or fails, Pyro falls back to the speech
//    voices built into the visitor's browser (free, no key), made to sound
//    their best:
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
  engine: "eleven" | "browser"; // ElevenLabs first, or only this device's voices
  elevenVoice: string; // one of ELEVEN_VOICES
};

/** ElevenLabs voices offered in settings. Ids match VOICES in functions/api/tts.js. Each speaks English and Spanish. */
export const ELEVEN_VOICES: { id: string; name: string; blurb: Record<VoiceLang, string> }[] = [
  { id: "sarah", name: "Sarah", blurb: { en: "Warm and clear", es: "Cálida y clara" } },
  { id: "jessica", name: "Jessica", blurb: { en: "Bright and friendly", es: "Alegre y amable" } },
  { id: "brian", name: "Brian", blurb: { en: "Deep and calm", es: "Grave y tranquila" } },
  { id: "charlie", name: "Charlie", blurb: { en: "Easygoing", es: "Relajada" } },
];

const DEFAULTS: VoicePrefs = { persona: "natural", rate: 1, pitch: 1, volume: 1, voice: {}, speakAll: false, engine: "eleven", elevenVoice: "sarah" };

/** Where /api/tts lives. Same site on Cloudflare Pages; other hosts (Vercel, localhost) call pyrobot.pages.dev. */
function ttsUrl() {
  const fromEnv = process.env.NEXT_PUBLIC_PYRO_TTS_URL;
  if (fromEnv) return fromEnv;
  if (typeof window !== "undefined" && window.location.hostname.endsWith("pyrobot.pages.dev")) return "/api/tts";
  return "https://pyrobot.pages.dev/api/tts";
}
const KEY = "pyro-voice-v1";

// ---------- tiny store ----------
export type ElevenStatus = "unknown" | "ok" | "down";
type VoiceState = { prefs: VoicePrefs; speaking: boolean; voices: SpeechSynthesisVoice[]; eleven: ElevenStatus };
let state: VoiceState = { prefs: DEFAULTS, speaking: false, voices: [], eleven: "unknown" };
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
const SERVER: VoiceState = { prefs: DEFAULTS, speaking: false, voices: [], eleven: "unknown" };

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
    .replace(/\bAEGIS-DRAG\b/g, "Aegis Drag")
    .replace(/\bUNO Q\b/g, "Uno Q")
    .replace(/\bPyroBot\b/g, "Pyro Bot")
    .replace(/https?:\/\/\S+/g, "the link")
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

type Override = { voiceURI?: string; elevenVoice?: string; rate?: number; pitch?: number; volume?: number };

/**
 * Speak in Pyro's chosen voice. `lang` is "en" or "es" (or a tag like
 * "es-US"). Replaces anything being said. `override` is for previews
 * (`voiceURI` previews a device voice, `elevenVoice` an ElevenLabs one).
 */
export function pyroSpeak(text: string, lang: string = "en", override?: Override) {
  if (typeof window === "undefined") return;
  load();
  stopAudio();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  const my = ++token;
  const useEleven =
    !override?.voiceURI && (override?.elevenVoice || state.prefs.engine === "eleven") && state.eleven !== "down";
  if (!useEleven) return browserSpeak(text, lang, override, my);
  elevenSpeak(text, lang, override, my).catch(() => {
    if (my === token) browserSpeak(text, lang, override, my);
  });
}

// ---------- ElevenLabs ----------
const cache = new Map<string, string>(); // request -> object URL of the mp3
let audio: HTMLAudioElement | null = null;
let aborter: AbortController | null = null;
let ctx: AudioContext | null = null;
let raf = 0;

function setSpeaking(on: boolean) {
  if (state.speaking === on) return;
  state = { ...state, speaking: on };
  emit();
}

function stopAudio() {
  aborter?.abort();
  aborter = null;
  if (audio) {
    audio.onended = audio.onerror = null;
    audio.pause();
    audio = null;
  }
  cancelAnimationFrame(raf);
}

type Tone = "calm" | "serious" | "friendly";

/** A delivery hint for ElevenLabs v3 (never spoken): serious for emergencies, calm for safety steps. */
function toneFor(text: string): Tone {
  if (/\b(911|evacuat\w*|get (everyone )?out|emergency|emergencia|evacú\w*|llam\w* al 911|salgan)\b/i.test(text)) return "serious";
  if (/\b(never|don't|do not|nunca|no (use|eches|uses))\b.*\bwater\b|\bagua\b/i.test(text)) return "calm";
  return "friendly";
}

async function fetchClip(text: string, l: VoiceLang, voice: string, speed: number, tone: Tone, signal: AbortSignal) {
  const key = `${voice}|${l}|${speed.toFixed(2)}|${tone}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const res = await fetch(ttsUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, lang: l, voice, speed, tone }),
    signal,
  });
  if (!res.ok) {
    // 503 = no key on the server, 403 = site not allowed: stop trying this visit.
    if (res.status === 503 || res.status === 403) {
      state = { ...state, eleven: "down" };
      emit();
    }
    throw new Error(`tts ${res.status}`);
  }
  const url = URL.createObjectURL(await res.blob());
  cache.set(key, url);
  if (cache.size > 40) {
    const [oldKey, oldUrl] = cache.entries().next().value as [string, string];
    URL.revokeObjectURL(oldUrl);
    cache.delete(oldKey);
  }
  if (state.eleven !== "ok") {
    state = { ...state, eleven: "ok" };
    emit();
  }
  return url;
}

/** Drives the avatar / voice ring from the real loudness of the audio. */
function meter(el: HTMLAudioElement, my: number) {
  try {
    ctx ??= new AudioContext();
    // A suspended context would swallow the sound, so only meter once it runs.
    if (ctx.state !== "running") {
      void ctx.resume();
      return;
    }
    const src = ctx.createMediaElementSource(el);
    const an = ctx.createAnalyser();
    an.fftSize = 256;
    src.connect(an);
    an.connect(ctx.destination);
    const buf = new Uint8Array(an.frequencyBinCount);
    const tick = () => {
      if (my !== token || audio !== el) return;
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      level = Math.max(level, Math.min(1, Math.sqrt(sum / buf.length) * 4));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  } catch {
    // no Web Audio: speakingLevel() still pulses while speaking
  }
}

async function elevenSpeak(text: string, lang: string, override: Override | undefined, my: number) {
  const clean = forSpeech(text);
  if (!clean) return;
  const l: VoiceLang = lang.toLowerCase().startsWith("es") ? "es" : "en";
  const voice = override?.elevenVoice ?? state.prefs.elevenVoice;
  const speed = Math.min(1.2, Math.max(0.7, override?.rate ?? state.prefs.rate));
  const volume = override?.volume ?? state.prefs.volume;
  const tone = toneFor(clean);
  // The first sentence goes on its own so Pyro starts talking in about a second;
  // the rest go in bigger pieces (more natural flow) that are made while the first one plays.
  const parts: string[] = [];
  const all = chunks(clean);
  if (all.length > 1) parts.push(all.shift()!);
  let cur = "";
  for (const c of all) {
    if ((cur + " " + c).length > 450 && cur) {
      parts.push(cur);
      cur = c;
    } else cur = cur ? `${cur} ${c}` : c;
  }
  if (cur) parts.push(cur);
  const ac = new AbortController();
  aborter = ac;
  const timeout = setTimeout(() => ac.abort(), 15_000);
  const urls = parts.map((p) => fetchClip(p, l, voice, speed, tone, ac.signal));
  urls.forEach((u) => u.catch(() => {}));
  try {
    for (let i = 0; i < parts.length; i++) {
      const url = await urls[i];
      clearTimeout(timeout);
      if (my !== token) return;
      const el = new Audio(url);
      el.volume = volume;
      audio = el;
      meter(el, my);
      setSpeaking(true);
      await new Promise<void>((resolve, reject) => {
        el.onended = () => resolve();
        el.onerror = () => reject(new Error("audio"));
        el.play().catch(reject);
      });
    }
  } catch (e) {
    if (replaced(my)) return; // stopped on purpose
    throw e;
  } finally {
    clearTimeout(timeout);
    if (my === token) {
      audio = null;
      setSpeaking(false);
    }
  }
}

/** True when this speech was replaced or stopped (so a failure isn't a reason to fall back). */
function replaced(my: number) {
  return my !== token;
}

// ---------- this device's voices ----------
function browserSpeak(text: string, lang: string, override: Override | undefined, my: number) {
  if (!("speechSynthesis" in window)) return;
  const synth = window.speechSynthesis;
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
  if (typeof window === "undefined") return;
  token++;
  stopAudio();
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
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
