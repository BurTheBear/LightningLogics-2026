// Web Speech API voice input (speech-to-text) and text-to-speech.
// Speech output uses ElevenLabs via /api/tts, with the browser voice as backup.
// Gracefully no-ops when browser speech APIs are unavailable.

export type VoiceState = "idle" | "listening" | "denied" | "error";

export interface VoiceInputOptions {
  onHeard?: (text: string) => void;
  onDone?: (text: string) => void;
  onStateChange?: (state: VoiceState) => void;
}

export interface VoiceInputController {
  readonly supported: boolean;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechResultAlternative = { transcript?: string };
type SpeechResult = { isFinal?: boolean; 0?: SpeechResultAlternative };
type SpeechEvent = { results?: { length: number; [index: number]: SpeechResult | undefined } };
type SpeechErrorEvent = { error?: string };

type SpeechRecognizer = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognizerCtor = new () => SpeechRecognizer;
type UtteranceCtor = new (text?: string) => SpeechSynthesisUtterance;

function getRecognizerCtor(): SpeechRecognizerCtor | null {
  if (typeof window === "undefined") return null;
  try {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognizerCtor;
      webkitSpeechRecognition?: SpeechRecognizerCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
    return typeof Ctor === "function" ? Ctor : null;
  } catch {
    return null;
  }
}

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === "undefined") return null;
  try {
    if (!("speechSynthesis" in window)) return null;
    const synth = window.speechSynthesis;
    if (!synth || typeof synth.speak !== "function" || typeof synth.cancel !== "function") {
      return null;
    }
    return synth;
  } catch {
    return null;
  }
}

function getUtteranceCtor(): UtteranceCtor | null {
  if (typeof window === "undefined") return null;
  try {
    const win = window as unknown as { SpeechSynthesisUtterance?: UtteranceCtor };
    const Ctor =
      win.SpeechSynthesisUtterance ??
      (typeof SpeechSynthesisUtterance !== "undefined" ? SpeechSynthesisUtterance : undefined);
    return typeof Ctor === "function" ? Ctor : null;
  } catch {
    return null;
  }
}

function getPreferredLanguage(): string {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.language === "string" && navigator.language) {
      return navigator.language;
    }
  } catch {
    // Fall back to en-US if navigator is inaccessible
  }
  return "en-US";
}

export function isVoiceInputSupported(): boolean {
  return getRecognizerCtor() !== null;
}

export function isVoiceOutputSupported(): boolean {
  const browser = getSpeechSynthesis() !== null && getUtteranceCtor() !== null;
  const eleven = typeof Audio !== "undefined" && typeof fetch === "function";
  return browser || eleven;
}

/**
 * Speech-to-text controller. `onHeard` receives interim + final transcript
 * while speaking; `onDone` receives the final transcript when recognition ends;
 * `onStateChange` fires whenever the voice state changes.
 */
export function createVoiceInput({
  onHeard,
  onDone,
  onStateChange,
}: VoiceInputOptions = {}): VoiceInputController {
  const supported = isVoiceInputSupported();
  let state: VoiceState = "idle";
  let activeRecognizer: SpeechRecognizer | null = null;

  const setState = (next: VoiceState): void => {
    if (state === next) return;
    state = next;
    onStateChange?.(next);
  };

  const detachRecognizer = (recognizer: SpeechRecognizer): void => {
    recognizer.onresult = null;
    recognizer.onerror = null;
    recognizer.onend = null;
  };

  const start = (): void => {
    const Ctor = getRecognizerCtor();
    if (!Ctor || activeRecognizer) return;

    let recognizer: SpeechRecognizer;
    try {
      recognizer = new Ctor();
      recognizer.lang = getPreferredLanguage();
      recognizer.interimResults = true;
      recognizer.continuous = false;
    } catch {
      setState("error");
      return;
    }

    let finalText = "";

    recognizer.onresult = (event) => {
      if (activeRecognizer !== recognizer || !event?.results) return;
      let interim = "";
      finalText = "";
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? "";
        if (result?.isFinal) finalText += transcript;
        else interim += transcript;
      }
      onHeard?.((finalText + interim).trim());
    };

    recognizer.onerror = (event) => {
      if (activeRecognizer !== recognizer) return;
      const code = event?.error ?? "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        setState("denied");
      } else if (code !== "no-speech" && code !== "aborted") {
        setState("error");
      }
    };

    recognizer.onend = () => {
      if (activeRecognizer !== recognizer) return;
      activeRecognizer = null;
      detachRecognizer(recognizer);
      if (state === "listening") {
        setState("idle");
      }
      const trimmed = finalText.trim();
      if (trimmed) {
        onDone?.(trimmed);
      }
    };

    activeRecognizer = recognizer;
    setState("listening");

    try {
      recognizer.start();
    } catch {
      activeRecognizer = null;
      detachRecognizer(recognizer);
      setState("error");
    }
  };

  const stop = (): void => {
    const current = activeRecognizer;
    if (!current) return;
    try {
      current.stop();
    } catch {
      // Ignore errors when stopping an already-ended recognizer
    }
  };

  const abort = (): void => {
    const current = activeRecognizer;
    if (!current) return;
    activeRecognizer = null;
    detachRecognizer(current);
    try {
      current.abort();
    } catch {
      // Ignore errors when aborting an already-ended recognizer
    }
    if (state === "listening") {
      setState("idle");
    }
  };

  return { supported, start, stop, abort };
}

// ---------------------------------------------------------------------------
// ElevenLabs voice (same /api/tts Cloudflare function Pyro chat uses).
// The API key lives on Cloudflare only. If the function isn't set up, or
// anything fails, we fall back to the browser's own voice.
// ---------------------------------------------------------------------------

const TTS_TIMEOUT_MS = 12_000;
const TTS_MAX_CHARS = 800;
let elevenDown = false;
let audio: HTMLAudioElement | null = null;
let speakSeq = 0;

function ttsUrl(): string {
  try {
    const host = window.location.hostname;
    if (host.endsWith("pyrobot.pages.dev")) return "/api/tts";
  } catch {
    // ignore
  }
  return "https://pyrobot.pages.dev/api/tts";
}

function guessLang(text: string): "en" | "es" {
  if (/[ñ¿¡áéíóú]/i.test(text)) return "es";
  if (/\b(el|la|los|las|está|cocina|fuego|humo|sí|gracias|por favor)\b/i.test(text)) return "es";
  return getPreferredLanguage().toLowerCase().startsWith("es") ? "es" : "en";
}

function browserSpeak(text: string): void {
  const synth = getSpeechSynthesis();
  const UtteranceCtor = getUtteranceCtor();
  if (!synth || !UtteranceCtor) return;
  try {
    synth.cancel();
    const utterance = new UtteranceCtor(text);
    utterance.rate = 1.05;
    synth.speak(utterance);
  } catch {
    // Ignore browser speech synthesis errors in restricted contexts
  }
}

function stopAudio(): void {
  if (!audio) return;
  try {
    audio.pause();
    const src = audio.src;
    audio.removeAttribute("src");
    if (src.startsWith("blob:")) URL.revokeObjectURL(src);
  } catch {
    // ignore
  }
  audio = null;
}

async function elevenSpeak(text: string, my: number): Promise<void> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TTS_TIMEOUT_MS);
  try {
    const res = await fetch(ttsUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, TTS_MAX_CHARS), lang: guessLang(text), voice: "sarah" }),
      signal: ctrl.signal,
    });
    if (res.status === 503 || res.status === 403) elevenDown = true;
    if (!res.ok) throw new Error(`tts ${res.status}`);
    const blob = await res.blob();
    if (my !== speakSeq) return; // a newer answer (or stop) came in
    const url = URL.createObjectURL(blob);
    const el = new Audio(url);
    el.onended = () => {
      if (audio === el) stopAudio();
    };
    audio = el;
    await el.play();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Read text aloud, replacing anything currently being spoken.
 * Uses the natural ElevenLabs voice when it's set up, otherwise the browser voice.
 */
export function speakText(text: string): void {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return;
  const my = ++speakSeq;
  stopAudio();
  getSpeechSynthesis()?.cancel();
  if (elevenDown || typeof fetch !== "function" || typeof Audio === "undefined") {
    browserSpeak(trimmed);
    return;
  }
  elevenSpeak(trimmed, my).catch(() => {
    if (my === speakSeq) browserSpeak(trimmed);
  });
}

/** Stop any speech currently being spoken. */
export function stopSpeaking(): void {
  speakSeq++;
  stopAudio();
  const synth = getSpeechSynthesis();
  if (!synth) return;
  try {
    synth.cancel();
  } catch {
    // Ignore browser speech synthesis errors in restricted contexts
  }
}
