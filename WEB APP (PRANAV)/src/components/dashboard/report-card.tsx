"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { BarChart3, Check, Copy, Volume2 } from "lucide-react";
import { LiquidMetricNumber } from "@/components/dashboard/liquid-glass";
import { useReducedMotion } from "@/components/dashboard/motion-primitives";
import type { OwnerReport } from "@/lib/owner-report";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

const METRIC_NUMBER_RE = /^(.*?)([+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+))(.*)$/;

function zeroedMetric(raw: string): string {
  const match = METRIC_NUMBER_RE.exec(raw);
  if (!match) return raw;
  const [, prefix, token, suffix] = match;
  const dot = token.indexOf(".");
  const decimals = dot >= 0 ? token.length - dot - 1 : 0;
  const zero = decimals > 0 ? `0.${"0".repeat(decimals)}` : "0";
  return `${prefix}${zero}${suffix}`;
}

function statDotClass(label: string): string {
  const lower = label.toLowerCase();
  if (/smother|apagad|blanket|manta|resolved|clear/i.test(lower)) return "bg-ok";
  if (/fire|fuego/i.test(lower)) return "bg-ember";
  if (/smoke|humo/i.test(lower)) return "bg-warn";
  if (/false|falsa|dismiss/i.test(lower)) return "bg-brand";
  return "bg-ink-2";
}

function reportSectionStyle(label: string): { dot: string; heading: string } {
  const lower = label.toLowerCase();
  if (/fire|fuego/i.test(lower)) return { dot: "bg-ember", heading: "text-ember" };
  if (/recommend|recomend/i.test(lower)) return { dot: "bg-warn", heading: "text-warn" };
  if (/why|importa|value|valor/i.test(lower)) return { dot: "bg-ok", heading: "text-ok" };
  if (/summary|resumen/i.test(lower)) return { dot: "bg-brand", heading: "text-[#38bdf8]" };
  return { dot: "bg-ink-2", heading: "text-ink-2" };
}

/** The weekly owner report, with Copy (for email or text) and Read aloud. */
export function ReportCard({ report, lang }: { report: OwnerReport; lang: "en" | "es" }) {
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const copyBtnRef = useRef<HTMLButtonElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const reducedMotion = useReducedMotion();
  const es = lang === "es";

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Kick off LiquidMetricNumber count-up on first frame after mount
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setRevealed(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // Staggered GPU entrance (respects prefers-reduced-motion)
  useEffect(() => {
    const el = cardRef.current;
    if (!el || reducedMotion) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-rp-enter]",
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.48,
          stagger: 0.045,
          ease: "power3.out",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [report, reducedMotion]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(report.text);
      setCopied(true);
      if (!reducedMotion && copyBtnRef.current) {
        gsap.fromTo(
          copyBtnRef.current,
          { scale: 0.96 },
          { scale: 1, duration: 0.3, ease: "back.out(2.2)", force3D: true, clearProps: "transform" },
        );
      }
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div ref={cardRef} className="lg-panel max-w-[680px] overflow-hidden">
      {/* Header */}
      <div
        data-rp-enter
        className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] px-5 pb-4 pt-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-brand/30 bg-brand/[0.12] text-[#38bdf8]"
          >
            <BarChart3 className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{report.title}</p>
            <p className="mt-0.5 text-[12.5px] text-ink-3">{report.period}</p>
          </div>
        </div>
        <span className="lg-pill shrink-0 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium text-ink-2">
          PyroOS
        </span>
      </div>

      {/* Hairline-divided KPI Metric Strip */}
      <div data-rp-enter className="px-5 pt-4">
        <dl className="lg-well grid grid-cols-2 divide-y divide-white/[0.08] overflow-hidden sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {report.stats.map((s, idx) => (
            <div
              key={`${s.label}-${idx}`}
              className={cn(
                "flex flex-col justify-between gap-2.5 px-3.5 py-3.5",
                idx % 2 === 1 && "border-l border-white/[0.08] sm:border-l-0",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <dt className="text-[12px] font-medium leading-snug text-ink-2">{s.label}</dt>
                <span
                  aria-hidden="true"
                  className={cn("mt-1 size-1.5 shrink-0 rounded-full", statDotClass(s.label))}
                />
              </div>
              <dd className="text-[26px] font-bold leading-none tracking-[-0.03em] text-ink">
                <LiquidMetricNumber
                  value={revealed || reducedMotion ? s.value : zeroedMetric(s.value)}
                  duration={680}
                />
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Editorial narrative sections with hairline dividers */}
      <div className="divide-y divide-white/[0.08] px-5 py-1.5">
        {report.sections.map((s, sIdx) => {
          const tone = reportSectionStyle(s.label);
          return (
            <section key={`${s.label}-${sIdx}`} data-rp-enter className="py-3.5">
              <h3
                className={cn(
                  "flex items-center gap-2 font-mono text-[11.5px] font-semibold uppercase tracking-[0.08em]",
                  tone.heading,
                )}
              >
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", tone.dot)} />
                {s.label}
              </h3>
              <ul className="mt-2 space-y-1.5 text-[14.5px] leading-[1.58] text-ink">
                {s.lines.map((l, lIdx) => (
                  <li key={`${s.label}-${sIdx}-${lIdx}-${l.slice(0, 24)}`} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-3"
                    />
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {/* Action bar with tactile Liquid Glass pills */}
      <div
        data-rp-enter
        className="flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] px-5 py-3.5"
      >
        <button
          ref={copyBtnRef}
          type="button"
          onClick={copy}
          className={cn(
            "lg-pill lg-specular-sweep press inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-semibold text-ink",
            copied ? "lg-tint-ok" : "lg-tint-ember",
          )}
        >
          <span className="relative inline-flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
            <Copy
              className={cn(
                "absolute size-4 text-ink transition-[opacity,transform] duration-200 motion-reduce:transition-none",
                copied ? "scale-75 opacity-0" : "scale-100 opacity-100",
              )}
            />
            <Check
              className={cn(
                "absolute size-4 text-ok transition-[opacity,transform] duration-200 motion-reduce:transition-none",
                copied ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
            />
          </span>
          <span aria-live="polite">
            {copied ? (es ? "Copiado" : "Copied") : es ? "Copiar el reporte" : "Copy the report"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => speak(report.sections.map((s) => s.lines.join(" ")).join(" "), es ? "es-US" : "en-US")}
          className="lg-pill press inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium text-ink"
        >
          <Volume2 className="size-4 text-ink-2" aria-hidden="true" />
          <span>{es ? "Leer en voz alta" : "Read aloud"}</span>
        </button>
      </div>
    </div>
  );
}

