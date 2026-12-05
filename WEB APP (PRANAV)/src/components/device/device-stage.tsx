"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { PyroView } from "./pyro-scene";

gsap.registerPlugin(ScrollTrigger);

const PyroScene = dynamic(() => import("./pyro-scene"), { ssr: false });

/** Loads the 3D robot only in the browser and turns it as its section scrolls by. */
export function DeviceStage({ view = "hero", className }: { view?: PyroView; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const [mounted, setMounted] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // Mount WebGL once near the screen and pause demand rendering whenever scrolled out of view
    const io = new IntersectionObserver(
      ([e]) => {
        const intersecting = Boolean(e?.isIntersecting);
        setInView(intersecting);
        if (intersecting) setMounted(true);
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const st = reduce
      ? null
      : ScrollTrigger.create({
          trigger: el,
          start: view === "hero" ? "top top" : "top bottom",
          end: "bottom top",
          onUpdate: (s) => (progress.current = s.progress),
        });
    return () => {
      io.disconnect();
      st?.kill();
    };
  }, [view]);

  return (
    <div ref={wrap} className={className}>
      {mounted && <PyroScene progress={progress} view={view} paused={!inView} className="!absolute inset-0" />}
    </div>
  );
}
