"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Check, ClipboardList, Copy, Volume2 } from "lucide-react";
import { useReducedMotion } from "@/components/dashboard/motion-primitives";
import type { Handoff } from "@/lib/handoff";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

function semanticSectionStyle(label: string): { dot: string; heading: string } {
  const lower = label.toLowerCase();
  if (/what happened|lo que pas|fire|fuego|incident|alert/i.test(lower)) {
    return { dot: "bg-ember", heading: "text-ember" };
  }
  if (/next shift|siguiente turno|todo|follow|action|pendiente/i.test(lower)) {
    return { dot: "bg-warn", heading: "text-warn" };
  }
  if (/pyro|robot|battery|bater|hardware|status|estado/i.test(lower)) {
    return { dot: "bg-ok", heading: "text-ok" };
  }
  if (/summary|resumen|overview/i.test(lower)) {
    return { dot: "bg-brand", heading: "text-[#38bdf8]" };
  }
  return { dot: "bg-ink-2", heading: "text-ink-2" };
}

/** The shift handoff note, with Copy (to paste in a text or group chat) and Read aloud. */
export function HandoffCard({ handoff, lang }: { handoff: Handoff; lang: Lang }) {
  const [copied, setCopied] = useState(false);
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

  // Staggered GPU entrance (respects prefers-reduced-motion)
  useEffect(() => {
    const el = cardRef.current;
    if (!el || reducedMotion) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-ho-enter]",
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
  }, [handoff.title, reducedMotion]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(handoff.text);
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
    <div ref={cardRef} className="lg-panel max-w-[640px] overflow-hidden">
      {/* Header */}
      <div
        data-ho-enter
        className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 pb-4 pt-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-ember/30 bg-ember-soft text-ember"
          >
            <ClipboardList className="size-4" />
          </span>
          <p className="truncate text-[16.5px] font-semibold tracking-[-0.015em] text-ink">
            {handoff.title}
          </p>
        </div>
        <span className="lg-pill shrink-0 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-ink-2">
          {es ? `${handoff.sections.length} secciones` : `${handoff.sections.length} sections`}
        </span>
      </div>

      {/* Editorial sections with hairline dividers */}
      <div className="divide-y divide-white/[0.08] px-5 py-1">
        {handoff.sections.map((s, sIdx) => {
          const tone = semanticSectionStyle(s.label);
          return (
            <section key={`${s.label}-${sIdx}`} data-ho-enter className="py-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3
                  className={cn(
                    "flex items-center gap-2 font-mono text-[11.5px] font-semibold uppercase tracking-[0.08em]",
                    tone.heading,
                  )}
                >
                  <span aria-hidden="true" className={cn("size-1.5 rounded-full", tone.dot)} />
                  {s.label}
                </h3>
                {s.lines.length > 1 && (
                  <span className="font-mono text-[11px] tabular-nums text-ink-3">
                    {s.lines.length}
                  </span>
                )}
              </div>
              <ul className="mt-2 space-y-1.5 text-[14.5px] leading-[1.55] text-ink">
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
        data-ho-enter
        className="flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] px-5 py-3.5"
      >
        <button
          ref={copyBtnRef}
          type="button"
          onClick={copy}
          className={cn(
            "lg-pill lg-specular-sweep press inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-semibold text-ink",
            copied ? "lg-tint-ok" : "lg-tint-brand",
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
            {copied ? (es ? "Copiado" : "Copied") : es ? "Copiar para el siguiente turno" : "Copy for the next shift"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => speak(handoff.sections.map((s) => s.lines.join(" ")).join(" "), speechLang(lang))}
          className="lg-pill press inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium text-ink"
        >
          <Volume2 className="size-4 text-ink-2" aria-hidden="true" />
          <span>{es ? "Leer en voz alta" : "Read aloud"}</span>
        </button>
      </div>
    </div>
  );
}

