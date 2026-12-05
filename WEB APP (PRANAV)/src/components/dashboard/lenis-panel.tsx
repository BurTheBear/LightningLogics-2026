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

let activeLenisPanels = 0;

/**
 * Apple-grade kinetic scroll panel powered by Lenis (synced to GSAP ticker)
 * with GSAP staggered entrances (`[data-pyro-reveal]`), scroll CSS var emission
 * (`--lenis-scroll`), and pointer-tracked specular Liquid Glass highlights (`[data-specular]`).
 */
export function LenisPanel({ children, className, contentClassName, revealKey }: LenisPanelProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Scoped Lenis smooth scrolling synced to GSAP ticker + --lenis-scroll custom property
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const content = contentRef.current;
    if (!wrapper || !content) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    wrapper.style.setProperty("--lenis-scroll", `${Math.round(wrapper.scrollTop)}`);

    if (reduced) {
      let lastNative = "";
      const onNativeScroll = () => {
        const next = `${Math.round(wrapper.scrollTop)}`;
        if (next !== lastNative) {
          lastNative = next;
          wrapper.style.setProperty("--lenis-scroll", next);
        }
      };
      wrapper.addEventListener("scroll", onNativeScroll, { passive: true });
      return () => {
        wrapper.removeEventListener("scroll", onNativeScroll);
        wrapper.style.removeProperty("--lenis-scroll");
      };
    }

    const lenis = new Lenis({
      wrapper,
      content,
      duration: 1.08,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.2,
    });

    let lastScroll = "";
    const unsubScroll = lenis.on("scroll", (instance) => {
      const next = instance.scroll.toFixed(1);
      if (next !== lastScroll) {
        lastScroll = next;
        wrapper.style.setProperty("--lenis-scroll", next);
      }
    });

    const tick = (time: number) => {
      if (document.hidden) return;
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    activeLenisPanels += 1;
    if (activeLenisPanels === 1) {
      gsap.ticker.lagSmoothing(0);
    }

    const ro = new ResizeObserver(() => lenis.resize());
    ro.observe(wrapper);
    ro.observe(content);

    return () => {
      unsubScroll();
      ro.disconnect();
      gsap.ticker.remove(tick);
      activeLenisPanels = Math.max(0, activeLenisPanels - 1);
      if (activeLenisPanels === 0) {
        gsap.ticker.lagSmoothing(500, 33);
      }
      lenis.destroy();
      wrapper.style.removeProperty("--lenis-scroll");
    };
  }, []);

  // GSAP choreographed staggered entrances for [data-pyro-reveal] sections
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    const targets = content.querySelectorAll<HTMLElement>("[data-pyro-reveal]");
    if (targets.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.52,
          stagger: 0.045,
          ease: "power3.out",
          clearProps: "transform,opacity",
        },
      );
    }, content);

    return () => ctx.revert();
  }, [revealKey]);

  // Pointer-tracked Apple Liquid Glass specular reflection across [data-specular] cards (fine pointers only)
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const finePointer = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
    if (reduced || !finePointer) return;

    let raf = 0;
    let lastEvent: PointerEvent | null = null;
    let activeCard: HTMLElement | null = null;

    const clearActiveCard = () => {
      if (!activeCard) return;
      activeCard.style.setProperty("--specular-o", "0");
      activeCard = null;
    };

    const updateSpecular = () => {
      raf = 0;
      const e = lastEvent;
      if (!e) return;
      const candidate = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-specular]") ?? null;
      const card = candidate && wrapper.contains(candidate) ? candidate : null;

      if (activeCard && activeCard !== card) {
        activeCard.style.setProperty("--specular-o", "0");
        activeCard = null;
      }
      if (!card) return;

      const rect = card.getBoundingClientRect();
      const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
      const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
      card.style.setProperty("--mx", `${x.toFixed(1)}%`);
      card.style.setProperty("--my", `${y.toFixed(1)}%`);
      card.style.setProperty("--specular-o", "1");
      activeCard = card;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      lastEvent = e;
      if (!raf) raf = window.requestAnimationFrame(updateSpecular);
    };

    const onLeave = () => {
      lastEvent = null;
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      clearActiveCard();
    };

    wrapper.addEventListener("pointermove", onMove, { passive: true });
    wrapper.addEventListener("pointerleave", onLeave, { passive: true });
    wrapper.addEventListener("pointercancel", onLeave, { passive: true });
    window.addEventListener("blur", onLeave);

    return () => {
      wrapper.removeEventListener("pointermove", onMove);
      wrapper.removeEventListener("pointerleave", onLeave);
      wrapper.removeEventListener("pointercancel", onLeave);
      window.removeEventListener("blur", onLeave);
      if (raf) window.cancelAnimationFrame(raf);
      clearActiveCard();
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
