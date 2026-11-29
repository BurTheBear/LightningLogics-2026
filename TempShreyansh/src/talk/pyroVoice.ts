// Web Speech API voice input (speech-to-text) and speech synthesis
// (text-to-speech) ported cleanly to vanilla TypeScript.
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
  return getSpeechSynthesis() !== null && getUtteranceCtor() !== null;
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

/** Read text aloud, replacing any utterance currently in progress. */
export function speakText(text: string): void {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return;
  const synth = getSpeechSynthesis();
  const UtteranceCtor = getUtteranceCtor();
  if (!synth || !UtteranceCtor) return;
  try {
    synth.cancel();
    const utterance = new UtteranceCtor(trimmed);
    utterance.rate = 1.05;
    synth.speak(utterance);
  } catch {
    // Ignore browser speech synthesis errors in restricted contexts
  }
}

/** Stop any speech currently being spoken. */
export function stopSpeaking(): void {
  const synth = getSpeechSynthesis();
  if (!synth) return;
  try {
    synth.cancel();
  } catch {
    // Ignore browser speech synthesis errors in restricted contexts
  }
}
