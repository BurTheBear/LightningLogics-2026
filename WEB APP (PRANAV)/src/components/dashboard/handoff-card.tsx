"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ClipboardList, Copy, Check, Volume2 } from "lucide-react";
import type { Handoff } from "@/lib/handoff";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

const SECTION_DOT = ["bg-brand", "bg-ember", "bg-warn", "bg-ok"] as const;

/** The shift handoff note, with Copy (to paste in a text or group chat) and Read aloud. */
export function HandoffCard({ handoff, lang }: { handoff: Handoff; lang: Lang }) {
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const copyBtnRef = useRef<HTMLButtonElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);
  const es = lang === "es";

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // GSAP staggered Liquid Glass entrance (respects prefers-reduced-motion)
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    reducedMotionRef.current = reduced;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-ho-enter]",
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.56,
          stagger: 0.055,
          ease: "power3.out",
          clearProps: "transform,opacity",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [handoff.title]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(handoff.text);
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
      className="apple-glass-card max-w-[640px] space-y-4 px-5 py-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-16 h-40 w-60 rounded-full bg-ember/14 blur-3xl"
      />

      {/* Header */}
      <div data-ho-enter className="relative flex flex-wrap items-center justify-between gap-3">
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
        <span className="obsidian-pill shrink-0 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-ink-2">
          {es ? `${handoff.sections.length} secciones` : `${handoff.sections.length} sections`}
        </span>
      </div>

      {/* Sections in precision glass tiles */}
      <div className="relative space-y-2.5">
        {handoff.sections.map((s, idx) => (
          <div key={s.label} data-ho-enter className="apple-metric-tile px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-mono text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ember">
                <span
                  aria-hidden="true"
                  className={cn("size-1.5 rounded-full", SECTION_DOT[idx % SECTION_DOT.length])}
                />
                {s.label}
              </p>
              {s.lines.length > 1 && (
                <span className="font-mono text-[11px] tabular-nums text-ink-3">
                  {s.lines.length}
                </span>
              )}
            </div>
            <ul className="mt-2 space-y-1.5 text-[14.5px] leading-[1.55] text-ink">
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
        data-ho-enter
        className="relative flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] pt-3.5"
      >
        <button
          ref={copyBtnRef}
          type="button"
          onClick={copy}
          className="ios-cta-primary press inline-flex items-center gap-2 px-4 py-2 text-[13.5px]"
        >
          {copied ? (
            <Check className="size-4 text-[#0b6e47]" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          <span aria-live="polite">
            {copied ? (es ? "Copiado" : "Copied") : es ? "Copiar para el siguiente turno" : "Copy for the next shift"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => speak(handoff.sections.map((s) => s.lines.join(" ")).join(" "), speechLang(lang))}
          className="obsidian-pill press inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium text-ink"
        >
          <Volume2 className="size-4 text-ink-2" aria-hidden="true" /> {es ? "Leer en voz alta" : "Read aloud"}
        </button>
      </div>
    </div>
  );
}
