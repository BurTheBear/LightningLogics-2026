"use client";

// Which language Pyro's chat and Story tab use: English or Spanish (many
// kitchen crews speak Spanish). Saved in the browser like the demo user.

import { useCallback, useSyncExternalStore } from "react";

export type Lang = "en" | "es";

const KEY = "pyro-lang";
const EVENT = "pyro-lang-change";
let memoryLang: Lang = "en";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}
function read(): Lang {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored === "es" || stored === "en") {
      memoryLang = stored;
      return stored;
    }
    return memoryLang;
  } catch {
    return memoryLang;
  }
}

export function useLang() {
  const lang = useSyncExternalStore(subscribe, read, () => "en" as Lang);
  const setLang = useCallback((next: Lang) => {
    memoryLang = next;
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // private mode: keep selection in memory for this session
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { lang, setLang };
}

/** Language tag for speech recognition and text-to-speech. */
export const speechLang = (lang: Lang) => (lang === "es" ? "es-US" : "en-US");

/** Small EN/ES switch. */
export function LangToggle({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div role="group" aria-label="Language / Idioma" className="inline-flex rounded-full border border-line p-0.5 text-[12.5px] font-medium">
      {(["en", "es"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => onChange(l)}
          aria-pressed={lang === l}
          className={
            "press rounded-full px-2.5 py-1 transition-colors " +
            (lang === l ? "bg-brand text-on-brand" : "text-ink-2 hover:text-ink")
          }
        >
          {l === "en" ? "English" : "Español"}
        </button>
      ))}
    </div>
  );
}
