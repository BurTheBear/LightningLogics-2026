"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { animate, createDrawable, createScope, createTimeline, onScroll, stagger, utils } from "animejs";
import { Flame, Eye, Hand } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

const tags = [
  { icon: Flame, label: "AEGIS-DRAG passive blanket" },
  { icon: Eye, label: "Logitech C925e AI vision" },
  { icon: Hand, label: "Manual 4WD E-stop" },
];

/**
 * Breakdown callouts on the real prototype photo (a frame of the demo video).
 * x/y = the part, in % of the photo. lx/ly = where its label sits. side = which way the label reads.
 */
const callouts = [
  { name: "AEGIS-DRAG blanket", sub: "14×14 in passive", x: 27, y: 20, lx: 9, ly: 36, side: "left" },
  { name: '2"×3" power bank', sub: "Zero arm motors", x: 55, y: 16, lx: 80, ly: 22, side: "right" },
  { name: "Arduino UNO Q", sub: "On-board AI", x: 47, y: 37, lx: 9, ly: 52, side: "left" },
  { name: "Logitech C925e", sub: "Elevated HD mast", x: 72, y: 44, lx: 86, ly: 38, side: "right" },
  { name: "Manual E-stop", sub: "4WD hard cutoff", x: 62, y: 50, lx: 86, ly: 52, side: "right" },
  { name: "Ultrasonic", sub: "1.0 ft standoff", x: 71, y: 70, lx: 86, ly: 66, side: "right" },
  { name: "Freenove 4WD", sub: "Geared motors", x: 22, y: 64, lx: 9, ly: 68, side: "left" },
] as const;

// Photo is 16:9; the SVG uses a 1600 × 900 box so % maps straight across.
const px = (x: number) => x * 16;
const py = (y: number) => y * 9;

/** Product hero: the real PyroBot, with an animated parts breakdown. */
export function DeviceHero() {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let pingAnim: ReturnType<typeof animate> | null = null;
    let inView = true;

    const syncPingPlayback = () => {
      if (!pingAnim) return;
      if (document.hidden || !inView) pingAnim.pause();
      else pingAnim.play();
    };

    const scope = createScope({ root: el }).add(() => {
      if (reduce) {
        utils.set("[data-hero-anim]", { opacity: 1 });
        return;
      }

      // 1 · Entrance: photo settles in (no expensive blur keyframe), name rises, then each part is called out
      const lines = createDrawable("[data-line]");
      utils.set(lines, { draw: "0 0" });
      const tl = createTimeline({ defaults: { ease: "outExpo" } });
      tl.add("[data-photo]", { opacity: [0, 1], scale: [1.06, 1], duration: 1400 }, 0)
        .add("[data-letter]", { opacity: [0, 1], translateY: [40, 0], duration: 1100, delay: stagger(70) }, 150)
        .add("[data-copy]", { opacity: [0, 1], translateY: [16, 0], duration: 900, delay: stagger(120) }, 500)
        .add("[data-dot]", { opacity: [0, 1], scale: [0, 1], duration: 500, delay: stagger(140), ease: "outBack(2)" }, 900)
        .add(lines, { opacity: [0, 1], draw: ["0 0", "0 1"], duration: 700, delay: stagger(140), ease: "inOutQuad" }, 1000)
        .add("[data-label]", { opacity: [0, 1], translateY: [8, 0], duration: 600, delay: stagger(140) }, 1350);

      // 2 · Idle: a soft ping on every part (paused off-screen & when tab is hidden for <=70% GPU budget)
      pingAnim = animate("[data-ping]", {
        scale: [1, 2.4],
        opacity: [0.55, 0],
        duration: 2400,
        delay: stagger(320, { start: 2600 }),
        loop: true,
        ease: "outQuad",
      });

      // 3 · Scroll: the photo pushes in and the callouts clear away as you leave the hero
      const scroll = () =>
        onScroll({ target: el, enter: { target: "top", container: "top" }, leave: { target: "bottom", container: "top" }, sync: true });
      animate("[data-stage]", { scale: [1, 1.14], translateY: ["0%", "6%"], ease: "linear", autoplay: scroll() });
      animate("[data-callouts]", { opacity: [1, 0], ease: "linear", autoplay: scroll() });
      animate("[data-letter]", { translateY: [0, -60], opacity: [1, 0.2], delay: stagger(30), ease: "linear", autoplay: scroll() });
    });

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        ([entry]) => {
          inView = Boolean(entry?.isIntersecting);
          syncPingPlayback();
        },
        { threshold: 0.02 },
      );
      io.observe(el);
    }
    document.addEventListener("visibilitychange", syncPingPlayback);
    syncPingPlayback();

    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", syncPingPlayback);
      scope.revert();
    };
  }, []);

  return (
    <section ref={root} className="relative isolate h-[min(100svh-1rem,980px)] min-h-[660px] overflow-hidden rounded-[28px] bg-[#101012] text-white">
      {/* Nav */}
      <header className="relative z-30 flex items-center justify-between px-6 pt-5 text-[12px] font-medium uppercase tracking-[0.08em] text-white/80 md:px-8">
        <nav aria-label="Main" className="flex gap-5">
          <a href="#demo" className="inline-flex min-h-11 items-center hover:text-white">Demo</a>
          <a href="#anatomy" className="hidden min-h-11 items-center hover:text-white md:inline-flex">Inside</a>
          <a href="#safety" className="hidden min-h-11 items-center hover:text-white md:inline-flex">Safety</a>
          <Link href="/dashboard" className="hidden min-h-11 items-center hover:text-white md:inline-flex">Dashboard</Link>
        </nav>
        <Link href="/" aria-label="PyroBot home" className="absolute left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center normal-case tracking-normal"><Logo tone="light" /></Link>
        <Link href="/dashboard" className="inline-flex min-h-11 items-center text-[#ff7a3d] hover:text-[#ff9a66]">Go to dashboard</Link>
      </header>

      {/* Name, spaced across the top */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[9%] z-0 flex justify-between px-[6%] text-[clamp(4rem,13vw,11rem)] font-extralight leading-none text-[#e4e8ef]">
        {"PYRO".split("").map((c, i) => (
          <span key={i} data-letter data-hero-anim className="inline-block" style={{ textShadow: "0 0 50px rgba(170,200,255,0.18)" }}>
            {c}
          </span>
        ))}
      </div>

      {/* The real robot + breakdown callouts (same box, so % positions line up) */}
      <div className="absolute inset-x-0 bottom-[30%] top-[18%] z-10 flex items-center justify-center md:bottom-[4%] md:top-[19%] md:items-end">
        <div data-stage className="relative aspect-video w-[190%] max-w-none shrink-0 origin-bottom md:w-[min(100%,calc((100svh-11rem)*1.7778))] md:max-h-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            data-photo
            data-hero-anim
            src="/images/pyro-demo-poster.jpg"
            alt="The PyroBot Freenove 4WD rover with Qualcomm Arduino UNO Q, Logitech C925e webcam, 2x3 inch power bank bay, red E-stop, and passive AEGIS-DRAG floor-dragging fire blanket"
            className="absolute inset-0 size-full object-cover"
            style={{
              maskImage: "linear-gradient(to bottom, transparent 0%, #000 18%), radial-gradient(ellipse 52% 60% at 50% 55%, #000 50%, transparent 100%)",
              WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, #000 18%), radial-gradient(ellipse 52% 60% at 50% 55%, #000 50%, transparent 100%)",
              maskComposite: "intersect",
              WebkitMaskComposite: "source-in",
            }}
            draggable={false}
          />

          <div data-callouts className="absolute inset-0">
            <svg viewBox="0 0 1600 900" className="absolute inset-0 hidden size-full overflow-visible md:block" aria-hidden>
              {callouts.map((c) => {
                const ex = c.side === "left" ? c.lx + 6 : c.lx - 2;
                return (
                  <polyline
                    key={c.name}
                    data-line
                    data-hero-anim
                    points={`${px(c.x)},${py(c.y)} ${px(ex)},${py(c.ly)} ${px(c.side === "left" ? c.lx + 1 : c.lx)},${py(c.ly)}`}
                    fill="none"
                    stroke="rgba(255,154,102,0.85)"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            </svg>

            {callouts.map((c) => (
              <div key={c.name} className="absolute" style={{ left: `${c.x}%`, top: `${c.y}%` }}>
                <span data-ping className="absolute -left-2 -top-2 size-4 rounded-full bg-[#ff7a3d]/60" />
                <span data-dot data-hero-anim className="absolute -left-[5px] -top-[5px] block size-2.5 rounded-full bg-[#ff7a3d] ring-2 ring-[#101012]" />
              </div>
            ))}

            {callouts.map((c, i) => (
              <div
                key={c.name}
                data-label
                data-hero-anim
                className={cn("absolute hidden -translate-y-1/2 md:block", c.side === "left" && "-translate-x-full text-right")}
                style={{ left: `${c.side === "left" ? c.lx + 1 : c.lx}%`, top: `${c.ly}%` }}
              >
                <div className={cn("whitespace-nowrap px-2", c.side === "left" ? "pr-2" : "pl-2")}>
                  <p className="text-[13px] font-semibold leading-tight text-white">
                    <span className="mr-1.5 font-mono text-[11px] font-normal text-[#ff9a66]">{String(i + 1).padStart(2, "0")}</span>
                    {c.name}
                  </p>
                  <p className="text-[11.5px] uppercase tracking-[0.06em] text-white/50">{c.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Fade the photo into the copy */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[40%] bg-gradient-to-t from-[#101012] via-[#101012]/80 to-transparent md:h-[26%]" />

      {/* Product line */}
      <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-6 px-6 pb-7 md:flex-row md:items-end md:justify-between md:px-10 md:pb-9">
        <div data-copy data-hero-anim>
          <h1 className="text-[clamp(2rem,4.2vw,3.6rem)] font-semibold leading-[0.95] tracking-[-0.055em]">The kitchen safety robot</h1>
          <ul className="mt-4 flex flex-wrap gap-2">
            {tags.map((t) => (
              <li key={t.label} className="flex items-center gap-1.5 border border-white/25 px-2.5 py-1.5 text-[11.5px] font-medium uppercase tracking-[0.04em] text-white/80">
                <t.icon className="size-3.5 text-[#ff9a66]" strokeWidth={1.8} /> {t.label}
              </li>
            ))}
          </ul>
        </div>
        <div data-copy data-hero-anim className="flex items-end gap-5">
          <p className="hidden text-right text-[13px] leading-snug text-white/60 lg:block">
            Pilot program<br />for independent restaurants
          </p>
          <div className="flex flex-col">
            <span className="border border-b-0 border-[#ff7a3d] px-4 py-1 text-center text-[12.5px] font-medium text-[#ff9a66]">Working prototype · Gaicom 2026</span>
            <Link href="/dashboard" className="press bg-ember px-6 py-3.5 text-center text-[15px] font-medium uppercase tracking-[0.02em] text-on-ink hover:bg-[#a9380a]">
              Try the dashboard
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
