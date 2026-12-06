"use client";

import { useEffect, useRef } from "react";
import { animate, createDrawable, createScope, onScroll, stagger, utils } from "animejs";

/** The three moments of the demo video, each revealed by anime.js as it scrolls into view. */
const steps = [
  {
    img: "/images/demo-detect.jpg",
    alt: "Demo still: the on-board AI draws a red 'fire detected' box around flames in a pan",
    title: "Spots the flame",
    tag: "On-board AI vision",
    body: "The Logitech C925e camera feeds the Arduino UNO Q, which flags dangerous flames locally. No cloud, no delay.",
  },
  {
    img: "/images/demo-confirm.jpg",
    alt: "Demo still: PyroBot drives straight to an exact 0.25 ft camera-to-fire stop while alerting the companion app",
    title: "Moves in at 20%+ confidence.",
    tag: "Over 20% sure",
    body: "Above 20% confidence, PyroBot drives straight to an exact 0.25 ft (7.62 cm) camera-to-fire stop so its front yellow fire blanket covers the fire directly, and alerts the station. Anyone can hit E-STOP to halt all 4WD motors immediately.",
  },
  {
    img: "/images/demo-smother.jpg",
    alt: "Demo still: PyroBot's AEGIS-DRAG passive floor-dragging fire blanket smothers the flames with zero arm motors",
    title: "No water. Zero arm motors.",
    tag: "AEGIS-DRAG passive blanket",
    body: "PyroBot drags its 100% passive 14×14 in fiberglass fire blanket smoothly across the flames to cut off oxygen. Every step is logged.",
  },
];

export function DemoSteps() {
  const root = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scope = createScope({ root: el }).add(() => {
      if (reduce) {
        utils.set("[data-step-anim]", { opacity: 1 });
        return;
      }
      el.querySelectorAll<HTMLElement>("[data-step]").forEach((step) => {
        const enter = () => onScroll({ target: step, enter: { target: "top", container: "bottom" }, repeat: false });
        // Photo wipes open from the bottom while it settles
        animate(step.querySelector("[data-step-img]")!, {
          opacity: [0, 1],
          clipPath: ["inset(100% 0% 0% 0% round 16px)", "inset(0% 0% 0% 0% round 16px)"],
          scale: [1.06, 1],
          duration: 1100,
          ease: "outExpo",
          autoplay: enter(),
        });
        animate(step.querySelectorAll("[data-step-text]"), {
          opacity: [0, 1],
          translateY: [18, 0],
          duration: 800,
          delay: stagger(90, { start: 250 }),
          ease: "outQuint",
          autoplay: enter(),
        });
      });
      // The thread that links the three steps draws itself as you scroll past
      const line = createDrawable(el.querySelector("[data-thread]")!);
      utils.set(line, { draw: "0 0" });
      animate(line, {
        draw: ["0 0", "0 1"],
        ease: "linear",
        autoplay: onScroll({ target: el, enter: { target: "top", container: "bottom" }, leave: { target: "top", container: "center" }, sync: true }),
      });
    });
    return () => scope.revert();
  }, []);

  return (
    <ol ref={root} className="relative grid gap-10 md:grid-cols-3 md:gap-6">
      <svg aria-hidden className="pointer-events-none absolute left-0 top-[-14px] hidden h-2 w-full md:block" viewBox="0 0 100 2" preserveAspectRatio="none">
        <line data-thread x1="0" y1="1" x2="100" y2="1" stroke="var(--ember)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {steps.map((s, i) => (
        <li key={s.title} data-step className="flex flex-col">
          <div data-step-img data-step-anim className="relative aspect-video overflow-hidden rounded-2xl bg-[#101012]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.img} alt={s.alt} loading="lazy" className="absolute inset-0 size-full object-cover" />
          </div>
          <p data-step-text data-step-anim className="mt-5 font-mono text-[12px] uppercase tracking-[0.06em] text-ember">
            {String(i + 1).padStart(2, "0")} · {s.tag}
          </p>
          <h3 data-step-text data-step-anim className="mt-2 text-[22px] font-semibold leading-tight tracking-[-0.03em]">{s.title}</h3>
          <p data-step-text data-step-anim className="mt-2 max-w-[40ch] text-[15px] leading-[1.6] text-ink-2">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}
