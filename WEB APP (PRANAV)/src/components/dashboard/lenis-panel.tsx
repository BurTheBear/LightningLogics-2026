"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import Lenis from "lenis";
import { cn } from "@/lib/utils";

interface LenisPanelProps {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  /** Re-runs staggered entrance reveals when key changes (e.g. Live <-> Sample switch). */
  revealKey?: string;
}

/**
 * Apple-grade kinetic scroll panel powered by Lenis (synced to GSAP ticker)
 * with GSAP staggered entrances (`[data-pyro-reveal]`) and pointer-tracked
 * specular Liquid Glass highlights (`[data-specular]`).
 */
export function LenisPanel({ children, className, contentClassName, revealKey }: LenisPanelProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Scoped Lenis smooth scrolling synced to GSAP ticker
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const content = contentRef.current;
    if (!wrapper || !content) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    const lenis = new Lenis({
      wrapper,
      content,
      duration: 1.08,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.2,
    });

    const tick = (time: number) => {
      if (document.hidden) return;
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const ro = new ResizeObserver(() => lenis.resize());
    ro.observe(wrapper);
    ro.observe(content);

    return () => {
      ro.disconnect();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  // GSAP choreographed staggered entrances for [data-pyro-reveal] sections
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const targets = content.querySelectorAll<HTMLElement>("[data-pyro-reveal]");
    if (targets.length === 0) return;

    if (reduced) {
      gsap.set(targets, { clearProps: "all" });
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: 18, scale: 0.992 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.72,
          stagger: 0.055,
          ease: "power4.out",
          clearProps: "transform,opacity",
        },
      );
    }, content);

    return () => ctx.revert();
  }, [revealKey]);

  // Subtle Apple Liquid Glass pointer specular reflection across [data-specular] cards
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    let raf = 0;
    let lastEvent: PointerEvent | null = null;

    const updateSpecular = () => {
      raf = 0;
      const e = lastEvent;
      if (!e) return;
      const card = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-specular]");
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      card.style.setProperty("--mx", `${x.toFixed(1)}%`);
      card.style.setProperty("--my", `${y.toFixed(1)}%`);
    };

    const onMove = (e: PointerEvent) => {
      lastEvent = e;
      if (!raf) raf = window.requestAnimationFrame(updateSpecular);
    };

    wrapper.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      wrapper.removeEventListener("pointermove", onMove);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={wrapperRef} className={cn("min-h-0 flex-1 overflow-y-auto", className)}>
      <div ref={contentRef} className={cn("min-h-full", contentClassName)}>
        {children}
      </div>
    </div>
  );
}
