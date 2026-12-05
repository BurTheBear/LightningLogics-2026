"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { BarChart3, Check, Copy, Volume2 } from "lucide-react";
import type { OwnerReport } from "@/lib/owner-report";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

const STAT_ACCENT = ["bg-ember", "bg-ok", "bg-warn", "bg-brand"] as const;

/** The weekly owner report, with Copy (for email or text) and Read aloud. */
export function ReportCard({ report, lang }: { report: OwnerReport; lang: "en" | "es" }) {
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const copyBtnRef = useRef<HTMLButtonElement | null>(null);
  const statRefs = useRef<(HTMLElement | null)[]>([]);
  const copyTimerRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);
  const es = lang === "es";

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // GSAP staggered entrance & KPI numeric count-up (respects prefers-reduced-motion)
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    reducedMotionRef.current = reduced;
    if (reduced) return;

    const nodes = statRefs.current.slice();
    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-rp-enter]",
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.56,
          stagger: 0.05,
          ease: "power3.out",
          clearProps: "transform,opacity",
        },
      );

      report.stats.forEach((stat, idx) => {
        const node = nodes[idx];
        const target = Number.parseInt(stat.value, 10);
        if (!node || !Number.isFinite(target) || target <= 0 || String(target) !== stat.value.trim()) return;
        const counter = { val: 0 };
        gsap.to(counter, {
          val: target,
          duration: 0.72,
          delay: 0.08 + idx * 0.05,
          ease: "power3.out",
          onUpdate: () => {
            node.textContent = String(Math.round(counter.val));
          },
          onComplete: () => {
            node.textContent = stat.value;
          },
        });
      });
    }, el);
    return () => {
      ctx.revert();
      report.stats.forEach((stat, idx) => {
        const node = nodes[idx];
        if (node) node.textContent = stat.value;
      });
    };
  }, [report]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(report.text);
      setCopied(true);
      if (!reducedMotionRef.current && copyBtnRef.current) {
        gsap.fromTo(
          copyBtnRef.current,
          { scale: 0.95 },
          { scale: 1, duration: 0.32, ease: "back.out(2.2)", clearProps: "transform" },
        );
      }
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reducedMotionRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    e.currentTarget.style.setProperty("--mx", `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty("--my", `${y.toFixed(1)}%`);
  }

  return (
    <div
      ref={cardRef}
      data-specular
      onPointerMove={handlePointerMove}
      className="apple-glass-card max-w-[680px] space-y-4 px-5 py-5"
    >
      {/* Subtle dual-tone PyroOS ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 -top-20 h-44 w-64 rounded-full bg-ember/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-16 h-40 w-56 rounded-full bg-brand/15 blur-3xl"
      />

      {/* Header */}
      <div data-rp-enter className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-brand/30 bg-brand/[0.12] text-brand"
          >
            <BarChart3 className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{report.title}</p>
            <p className="mt-0.5 text-[12.5px] text-ink-3">{report.period}</p>
          </div>
        </div>
        <span className="obsidian-pill shrink-0 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium text-ink-2">
          PyroOS
        </span>
      </div>

      {/* KPI Metric Tiles */}
      <dl className="relative grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {report.stats.map((s, idx) => (
          <div
            key={s.label}
            data-rp-enter
            className="apple-metric-tile flex flex-col justify-between gap-2.5 px-3.5 py-3"
          >
            <div className="flex items-start justify-between gap-2">
              <dt className="text-[12px] font-medium leading-snug text-ink-2">{s.label}</dt>
              <span
                aria-hidden="true"
                className={cn("mt-1 size-1.5 shrink-0 rounded-full", STAT_ACCENT[idx % STAT_ACCENT.length])}
              />
            </div>
            <dd
              ref={(node) => {
                statRefs.current[idx] = node;
              }}
              className="text-[26px] font-bold leading-none tracking-[-0.03em] tabular-nums text-ink"
            >
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Narrative sections */}
      <div className="relative space-y-2.5">
        {report.sections.map((s) => (
          <div key={s.label} data-rp-enter className="apple-metric-tile px-4 py-3.5">
            <p className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ember">
              {s.label}
            </p>
            <ul className="mt-2 space-y-1.5 text-[14.5px] leading-[1.58] text-ink">
              {s.lines.map((l) => (
                <li key={l} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-3"
                  />
                  <span>{l}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Action bar */}
      <div
        data-rp-enter
        className="relative flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] pt-3.5"
      >
        <button
          ref={copyBtnRef}
          type="button"
          onClick={copy}
          className="ios-cta-flame press inline-flex items-center gap-2 px-4 py-2 text-[13.5px]"
        >
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          <span aria-live="polite">
            {copied ? (es ? "Copiado" : "Copied") : es ? "Copiar el reporte" : "Copy the report"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => speak(report.sections.map((s) => s.lines.join(" ")).join(" "), es ? "es-US" : "en-US")}
          className="obsidian-pill press inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium text-ink"
        >
          <Volume2 className="size-4 text-ink-2" aria-hidden="true" /> {es ? "Leer en voz alta" : "Read aloud"}
        </button>
      </div>
    </div>
  );
}
