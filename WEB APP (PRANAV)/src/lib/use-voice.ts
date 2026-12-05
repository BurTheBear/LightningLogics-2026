"use client";

// Voice for Pyro's chat: talk instead of type (busy chefs, greasy hands), and
// hear the answer back. Uses the browser's built-in speech recognition and
// speech synthesis. Recognition works in Chrome and Edge (they send the audio
// to their own speech service); other browsers just don't show the mic.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { pyroSpeak, pyroStop } from "@/lib/pyro-voice";

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { results: { length: number; [i: number]: SpeechResult } };
type Recognizer = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognizerCtor = new () => Recognizer;

function recognizerCtor(): RecognizerCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognizerCtor; webkitSpeechRecognition?: RecognizerCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noSubscribe = () => () => {};

export type VoiceState = "idle" | "listening" | "denied" | "error";

/**
 * Speech to text. `onHeard` gets the words so far while you talk;
 * `onDone` gets the final words when you stop (after a short pause).
 */
export function useVoiceInput(onHeard: (text: string) => void, onDone: (text: string) => void, lang = "en-US") {
  const supported = useSyncExternalStore(noSubscribe, () => recognizerCtor() !== null, () => false);
  const [state, setState] = useState<VoiceState>("idle");
  const rec = useRef<Recognizer | null>(null);
  const handlers = useRef({ onHeard, onDone, lang });
  useEffect(() => {
    handlers.current = { onHeard, onDone, lang };
  });
  useEffect(
    () => () => {
      const r = rec.current;
      if (r) {
        r.onend = null;
        r.onresult = null;
        r.onerror = null;
        rec.current = null;
        r.abort();
      }
    },
    [],
  );

  /** Call from a click: browsers only allow the mic inside a user gesture. */
  const start = useCallback(() => {
    const Ctor = recognizerCtor();
    if (!Ctor || rec.current) return;
    const r = new Ctor();
    r.lang = handlers.current.lang;
    r.interimResults = true;
    r.continuous = false; // stops by itself after a pause
    let finalText = "";
    r.onresult = (e) => {
      let interim = "";
      finalText = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      handlers.current.onHeard((finalText + interim).trim());
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setState("denied");
      else if (e.error !== "no-speech" && e.error !== "aborted") setState("error");
    };
    r.onend = () => {
      rec.current = null;
      setState((s) => (s === "listening" ? "idle" : s));
      if (finalText.trim()) handlers.current.onDone(finalText.trim());
    };
    rec.current = r;
    setState("listening");
    try {
      r.start();
    } catch {
      rec.current = null;
      setState("error");
    }
  }, []);

  const stop = useCallback(() => rec.current?.stop(), []);

  return { supported, state, start, stop };
}

/** Read text aloud in Pyro's chosen voice (see pyro-voice.ts). Replaces anything being said. */
export function speak(text: string, lang = "en-US") {
  pyroSpeak(text, lang);
}

export function stopSpeaking() {
  pyroStop();
}
