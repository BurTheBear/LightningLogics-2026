"use client";

// Voice for Pyro's chat: talk instead of type (busy chefs, greasy hands), and
// hear the answer back. Uses the browser's built-in speech recognition and
// speech synthesis. Recognition works in Chrome and Edge (they send the audio
// to their own speech service); other browsers just don't show the mic.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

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
  useEffect(() => () => rec.current?.abort(), []);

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

/** Read text aloud in `lang` (e.g. "en-US", "es-US"). Replaces anything already being read. */
export function speak(text: string, lang = "en-US") {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const base = lang.slice(0, 2);
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-").startsWith(base));
  if (voice) u.voice = voice;
  u.rate = 1.05;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
