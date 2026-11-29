"use client";

import { useState } from "react";
import { Check, Copy, Volume2 } from "lucide-react";
import type { OwnerReport } from "@/lib/owner-report";
import { speak } from "@/lib/use-voice";

/** The weekly owner report, with Copy (for email or text) and Read aloud. */
export function ReportCard({ report, lang }: { report: OwnerReport; lang: "en" | "es" }) {
  const [copied, setCopied] = useState(false);
  const es = lang === "es";
  async function copy() {
    try {
      await navigator.clipboard.writeText(report.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="max-w-[680px] space-y-4 rounded-2xl border border-line px-5 py-4">
      <div>
        <p className="text-[16px] font-semibold text-ink">{report.title}</p>
        <p className="text-[13px] text-ink-3">{report.period}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {report.stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-[#f1f4f8] px-3 py-2">
            <dt className="text-[12px] text-ink-2">{s.label}</dt>
            <dd className="text-[22px] font-semibold tabular-nums text-ink">{s.value}</dd>
          </div>
        ))}
      </dl>
      {report.sections.map((s) => (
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
          {copied ? (es ? "Copiado" : "Copied") : es ? "Copiar el reporte" : "Copy the report"}
        </button>
        <button
          onClick={() => speak(report.sections.map((s) => s.lines.join(" ")).join(" "), es ? "es-US" : "en-US")}
          className="press inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-[13.5px] font-medium text-ink hover:bg-black/[0.03]"
        >
          <Volume2 className="size-4" /> {es ? "Leer en voz alta" : "Read aloud"}
        </button>
      </div>
    </div>
  );
}
