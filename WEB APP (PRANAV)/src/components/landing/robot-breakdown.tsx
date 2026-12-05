"use client";

import { useEffect, useRef, useState } from "react";
import { createDrawable, createScope, createTimeline, onScroll, stagger } from "animejs";
import { cn } from "@/lib/utils";

/**
 * Scroll breakdown of the real prototype, built from a frame of the demo video.
 * anime.js drives one timeline synced to scroll: the photo zooms to each part,
 * a ring draws around it, and its card swaps in. The last step zooms out with
 * every part labelled.
 *
 * Part positions are % of the photo (public/images/pyro-demo-poster.jpg, 16:9).
 */
const parts = [
  { id: "blanket", name: 'AEGIS-DRAG 14×14" blanket', spec: "Passive floor-dragging sled · 0 arm motors", body: "100% passive rear-mounted woven fiberglass blanket dragged smoothly across small flames to cut off oxygen. Zero water, zero arm servos.", x: 27, y: 18, s: 2.2 },
  { id: "powerbank", name: '2"×3" USB-C power bank bay', spec: "Top-deck power · zero servo draw", body: "Powers the Arduino UNO Q and Logitech C925e webcam cleanly so PyroBot responds immediately at 20%+ fire confidence.", x: 55, y: 16, s: 2.0 },
  { id: "board", name: "Qualcomm Arduino UNO Q", spec: "Local on-board AI", body: "Runs Pyro's vision on the robot itself, so there's no cloud delay. The blue LED grid shows its status.", x: 47, y: 37, s: 2.6 },
  { id: "camera", name: "Logitech C925e webcam", spec: "Elevated local HD mast", body: "Watches the kitchen line ahead and streams straight to the UNO Q board, not over the internet.", x: 72, y: 44, s: 2.8 },
  { id: "estop", name: "Manual stop button", spec: "Instant 4WD hard cutoff", body: "Built right onto the deck. One press halts all four 4WD drive motors immediately.", x: 62, y: 50, s: 3.0 },
  { id: "sonar", name: "Ultrasonic sensor", spec: "0.25 ft (7.62 cm) stop", body: "Two \"eyes\" measure distance so PyroBot stops at an exact 0.25 ft camera-to-fire distance where the front yellow fire blanket covers the fire directly.", x: 71, y: 70, s: 2.6 },
  { id: "drive", name: "Freenove 4WD drive base", spec: "Four geared TT motors", body: "Rubber wheels on a two-level acrylic chassis, nimble enough to navigate between kitchen stations.", x: 50, y: 83, s: 2.0 },
];

const HOLD = 400;
const STEP = 1600; // move + hold, in timeline ms
const MOVE = 1000;
const startOf = (i: number) => HOLD + (i - 1) * STEP; // step i = 1..parts.length+1

export function RobotBreakdown() {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0); // 0 = overview, 1..7 = part, 8 = summary

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // Labels and dots start hidden only once this script runs, and never under reduced motion
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) el.dataset.anim = "on";
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    // Where the focused part should land, as a fraction of the photo frame
    const cx = mobile ? 0.5 : 0.36;
    const cy = 0.5;
    const focus = (x: number, y: number, s: number) => {
      const clamp = (v: number) => Math.min(0, Math.max((1 - s) * 100, v));
      return { "--tx": clamp((cx - (s * x) / 100) * 100), "--ty": clamp((cy - (s * y) / 100) * 100), "--s": s };
    };

    const scope = createScope({ root: el }).add(() => {
      const tl = createTimeline({
        defaults: { ease: "inOutQuad" },
        autoplay: onScroll({
          target: el,
          enter: { target: "top", container: "top" },
          leave: { target: "bottom", container: "bottom" },
          sync: true,
        }),
        onUpdate: (self) => {
          const t = self.currentTime;
          let step = 0;
          for (let i = 1; i <= parts.length + 1; i++) if (t >= startOf(i) + MOVE * 0.5) step = i;
          setActive((prev) => (prev === step ? prev : step));
        },
      });

      const cam = el.querySelector<HTMLElement>("[data-cam]")!;
      parts.forEach((p, n) => {
        const i = n + 1;
        tl.add(cam, { ...focus(p.x, p.y, p.s), duration: MOVE }, startOf(i));
        tl.add(createDrawable(`[data-ring="${p.id}"]`), { draw: ["0 0", "0 1"], duration: 500, ease: "outQuad" }, startOf(i) + 500);
        if (!reduce) tl.add(`[data-dot="${p.id}"]`, { opacity: [0, 1], scale: [0.4, 1], duration: 300 }, startOf(i) + 600);
      });
      // Summary: back out to the whole robot with every part named
      const end = startOf(parts.length + 1);
      // Desktop: shrink and shift left so the labels clear the text panel
      const overview = mobile ? { "--tx": 0, "--ty": 0, "--s": 1 } : { "--tx": 2, "--ty": 9, "--s": 0.82 };
      tl.add(cam, { ...overview, duration: MOVE }, end);
      if (!reduce) tl.add("[data-tag]", { opacity: [0, 1], translateY: [6, 0], duration: 500, delay: stagger(60) }, end + 600);
      tl.add(cam, { ...overview, duration: 600 }, end + MOVE + 600); // hold on the full view at the end
    });

    return () => {
      scope.revert();
      delete el.dataset.anim;
    };
  }, []);

  return (
    <section ref={root} id="anatomy" aria-label="Inside the PyroBot prototype" className="relative h-[760vh]">
      <div className="sticky top-2 h-[calc(100svh-1rem)] overflow-hidden rounded-[28px] bg-[#0a0b0d] md:top-3 md:h-[calc(100svh-1.5rem)]">
        {/* Photo "camera": zoom and pan are CSS variables animated by anime.js */}
        <div className="absolute left-1/2 top-[3%] h-[58%] aspect-video -translate-x-1/2 md:inset-x-0 md:left-0 md:top-1/2 md:h-auto md:w-full md:-translate-x-0 md:-translate-y-1/2">
          <div className="absolute inset-0 overflow-hidden">
            <div
              data-cam
              className="absolute inset-0 origin-top-left will-change-transform"
              style={
                {
                  "--tx": 0,
                  "--ty": 0,
                  "--s": 1,
                  transform: "translate(calc(var(--tx) * 1%), calc(var(--ty) * 1%)) scale(var(--s))",
                } as React.CSSProperties
              }
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/pyro-demo-poster.jpg"
                alt="The PyroBot Freenove 4WD rover with Qualcomm Arduino UNO Q, Logitech C925e webcam, 2x3 inch power bank bay, red E-stop, ultrasonic sensor and passive AEGIS-DRAG floor-dragging fire blanket"
                className="absolute inset-0 size-full select-none object-cover"
                draggable={false}
              />
              {parts.map((p, n) => (
                <div key={p.id} className="absolute" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
                  {/* Counter-scale so rings and tags stay the same size while the photo zooms */}
                  <div style={{ transform: "translate(-50%, -50%) scale(calc(1 / var(--s)))" }}>
                    <svg width="64" height="64" viewBox="0 0 64 64" className="overflow-visible" aria-hidden>
                      <circle data-ring={p.id} cx="32" cy="32" r="26" fill="none" stroke="#ff7a3d" strokeWidth="2" />
                      <circle data-dot={p.id} cx="32" cy="32" r="4" fill="#ff7a3d" className="[[data-anim]_&]:opacity-0" />
                    </svg>
                    <span
                      data-tag
                      className="absolute left-[58px] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-md bg-black/85 px-2 py-1 text-[12px] font-medium text-white [[data-anim]_&]:opacity-0"
                    >
                      <span className="mr-1.5 font-mono text-[#ff9a66]">{n + 1}</span>
                      {p.name}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(10,11,13,0.7)_100%)]" />
        </div>

        {/* Info panel */}
        <div className="absolute inset-x-0 bottom-0 p-6 md:inset-y-0 md:left-auto md:right-0 md:flex md:w-[400px] md:flex-col md:justify-center md:bg-gradient-to-l md:from-[#0a0b0d] md:via-[#0a0b0d]/90 md:to-transparent md:p-10">
          <div className="relative min-h-[180px] text-white">
            <Card show={active === 0}>
              <h2 className="text-[clamp(1.75rem,3.6vw,3.2rem)] font-semibold leading-[0.98] tracking-[-0.05em]">What&apos;s inside PyroBot</h2>
              <p className="mt-3 text-[15px] leading-[1.55] text-white/65">Scroll to take it apart, piece by piece, as built for the demo.</p>
            </Card>
            {parts.map((p, n) => (
              <Card key={p.id} show={active === n + 1}>
                <p className="font-mono text-[13px] text-[#ff9a66]">
                  {String(n + 1).padStart(2, "0")} / {String(parts.length).padStart(2, "0")}
                </p>
                <h3 className="mt-2 text-[clamp(1.4rem,2.4vw,2rem)] font-semibold leading-[1] tracking-[-0.045em]">{p.name}</h3>
                <p className="mt-2 text-[13px] font-medium uppercase tracking-[0.06em] text-white/50">{p.spec}</p>
                <p className="mt-3 max-w-[34ch] text-[15px] leading-[1.55] text-white/75">{p.body}</p>
              </Card>
            ))}
            <Card show={active === parts.length + 1}>
              <h3 className="text-[clamp(1.4rem,2.4vw,2rem)] font-semibold leading-[1] tracking-[-0.045em]">Seven parts. Zero arm motors.</h3>
              <p className="mt-3 max-w-[34ch] text-[15px] leading-[1.55] text-white/70">
                Everything it needs to spot a pan fire at 20%+ confidence, stop at 0.25 ft (7.62 cm) camera-to-fire so the front yellow fire blanket covers the fire directly — on a base small enough for a busy line.
              </p>
            </Card>
          </div>
          {/* Step rail */}
          <ol className="mt-6 hidden gap-1.5 md:flex" aria-hidden>
            {parts.map((p, n) => (
              <li key={p.id} className={cn("h-1 rounded-full transition-all duration-500", active >= n + 1 ? "w-6 bg-[#ff7a3d]" : "w-3 bg-white/20")} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Card({ show, children }: { show: boolean; children: React.ReactNode }) {
  return (
    <div
      aria-hidden={!show}
      className={cn(
        "absolute inset-x-0 bottom-0 transition-[opacity,transform] duration-500 ease-[var(--ease-out-quint)] md:bottom-auto md:top-1/2 md:-translate-y-1/2",
        show ? "opacity-100" : "pointer-events-none translate-y-3 opacity-0 md:translate-y-[calc(-50%+12px)]",
      )}
    >
      {children}
    </div>
  );
}
