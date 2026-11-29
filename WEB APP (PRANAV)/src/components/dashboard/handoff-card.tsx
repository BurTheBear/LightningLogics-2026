"use client";

import { useState } from "react";
import { Copy, Check, Volume2 } from "lucide-react";
import type { Handoff } from "@/lib/handoff";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak } from "@/lib/use-voice";

/** The shift handoff note, with Copy (to paste in a text or group chat) and Read aloud. */
export function HandoffCard({ handoff, lang }: { handoff: Handoff; lang: Lang }) {
  const [copied, setCopied] = useState(false);
  const es = lang === "es";

  async function copy() {
    try {
      await navigator.clipboard.writeText(handoff.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="max-w-[620px] space-y-4 rounded-2xl border border-line px-5 py-4">
      <p className="text-[16px] font-semibold text-ink">{handoff.title}</p>
      {handoff.sections.map((s) => (
        <div key={s.label}>
          <p className="font-mono text-[12px] uppercase tracking-[0.06em] text-ember">{s.label}</p>
          <ul className="mt-1 space-y-1 text-[14.5px] text-ink">
            {s.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 pt-1">
        <button onClick={copy} className="press inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[13.5px] font-medium text-white hover:bg-[#2c2925]">
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? (es ? "Copiado" : "Copied") : es ? "Copiar para el siguiente turno" : "Copy for the next shift"}
        </button>
        <button
          onClick={() => speak(handoff.sections.map((s) => s.lines.join(" ")).join(" "), speechLang(lang))}
          className="press inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-[13.5px] font-medium text-ink hover:bg-black/[0.03]"
        >
          <Volume2 className="size-4" /> {es ? "Leer en voz alta" : "Read aloud"}
        </button>
      </div>
    </div>
  );
}
