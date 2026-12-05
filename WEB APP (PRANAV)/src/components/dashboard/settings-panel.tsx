"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Check, Lock, MapPin, Pause, Play, ShieldCheck } from "lucide-react";
import { zones, stationName } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

const levels = ["Low", "Medium", "High"] as const;

export function SettingsPanel() {
  const { user, isSupervisor } = useDemoUser();
  const isGuest = user.role === "Guest";
  const [saved, setSaved] = useState(false);
  const saveTimer = useRef<number | null>(null);
  const roleSectionsRef = useRef<HTMLDivElement | null>(null);
  const lastUserIdRef = useRef<string>(user.id);

  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, []);

  // Smooth kinetic entrance when switching roles (initial mount is animated by LenisPanel)
  useEffect(() => {
    if (lastUserIdRef.current === user.id) return;
    lastUserIdRef.current = user.id;

    const container = roleSectionsRef.current;
    if (!container) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    const targets = container.querySelectorAll<HTMLElement>("[data-pyro-reveal]");
    if (targets.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: 14, scale: 0.992 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.62,
          stagger: 0.055,
          ease: "power4.out",
          clearProps: "transform,opacity",
        },
      );
    }, container);

    return () => ctx.revert();
  }, [user.id]);

  function save() {
    setSaved(true);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => setSaved(false), 2200);
  }

  const scopeLabel = stationName(user.station);
  const rolePillClass = isSupervisor
    ? "bg-brand text-on-brand shadow-[0_6px_18px_-4px_rgba(2,151,222,0.58)]"
    : isGuest
      ? "obsidian-pill text-ink-2"
      : "bg-ember text-on-ink shadow-[0_6px_18px_-4px_rgba(252,115,77,0.55)]";

  return (
    <div className="mx-auto max-w-[880px] p-6 pb-10">
      {/* Apple macOS/iOS Settings Header Card */}
      <section data-pyro-reveal className="apple-glass-hero p-6 sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-0 w-full select-none overflow-hidden sm:w-[46%]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/renders/pyro-closeup-unoq.png"
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center opacity-[0.42] [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.52)_34%,#000_78%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.52)_34%,#000_78%)]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0e141a] via-[#0e141a]/50 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0a0e12]/70 via-transparent to-transparent" />
        </div>

        <div className="relative z-10 max-w-[540px]">
          <div className="flex items-center gap-4">
            <div
              aria-hidden="true"
              className={cn(
                "grid size-13 shrink-0 place-items-center rounded-2xl border text-[16px] font-bold tracking-[-0.02em] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_14px_28px_-14px_rgba(0,0,0,0.9)] backdrop-blur-xl",
                isSupervisor
                  ? "border-brand/45 bg-brand/[0.16] text-brand"
                  : isGuest
                    ? "border-white/[0.14] bg-white/[0.06] text-ink-2"
                    : "border-ember/45 bg-ember/[0.16] text-ember",
              )}
            >
              {user.initials}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[22px] font-bold tracking-[-0.03em] text-ink">
                {user.name}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[12px] font-semibold tracking-[0.005em]",
                    rolePillClass,
                  )}
                >
                  <ShieldCheck className="size-3.5" strokeWidth={2.1} />
                  {user.role}
                </span>
                <span className="obsidian-pill inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[12px] font-medium text-ink">
                  <MapPin className="size-3 text-ink-2" />
                  {scopeLabel}
                </span>
              </div>
            </div>
          </div>

          <p className="mt-4 text-[14px] leading-relaxed text-ink-2">
            {isSupervisor
              ? `${user.firstName}, as supervisor you set how Pyro behaves across the whole kitchen.`
              : isGuest
                ? "You're viewing in Guest mode. Switch to Dana (Supervisor) in the top bar to adjust kitchen-wide settings, or Priya (Chef) for station controls."
                : `${user.firstName}, these settings are for your station (${scopeLabel}). Kitchen-wide settings belong to the supervisor.`}
          </p>
        </div>
      </section>

      <div ref={roleSectionsRef}>
        {isSupervisor ? <SupervisorSettings /> : isGuest ? <GuestSettings /> : <ChefSettings />}
      </div>

      {!isGuest && (
        <div className="pointer-events-none sticky bottom-4 z-20 mt-8">
          <div className="obsidian-bar pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-full py-2 pl-5 pr-2">
            <span
              aria-live="polite"
              className={cn(
                "flex items-center gap-1.5 text-[13px] font-medium transition-colors duration-200",
                saved ? "text-ok" : "text-ink-3",
              )}
            >
              {saved ? (
                <>
                  <Check className="size-4 shrink-0" />
                  Saved (demo only, not sent to the robot)
                </>
              ) : (
                "Demo controls — changes stay in this session"
              )}
            </span>
            <button
              type="button"
              onClick={save}
              className="ios-cta-primary press px-5 py-2 text-[13.5px]"
            >
              Save changes
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section data-pyro-reveal className="mt-7">
      <div className="px-1">
        <h2 className="text-[16.5px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
        {desc && <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{desc}</p>}
      </div>
      <div data-specular className="apple-glass-card mt-3.5 divide-y divide-white/[0.08]">
        {children}
      </div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 px-5 py-4 transition-colors duration-200 hover:bg-white/[0.025] sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-[14.5px] font-medium tracking-[-0.01em] text-ink">{label}</p>
        {hint && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ defaultOn = false, locked = false, label }: { defaultOn?: boolean; locked?: boolean; label: string }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={locked}
      onClick={() => setOn((v) => !v)}
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full border transition-[background-color,border-color,box-shadow] duration-300 ease-[var(--ease-out-quint)] motion-reduce:transition-none",
        on
          ? "border-brand/60 bg-brand shadow-[inset_0_1px_1px_rgba(0,0,0,0.16),0_0_20px_-4px_rgba(2,151,222,0.65)]"
          : "border-white/[0.14] bg-white/[0.08] shadow-[inset_0_2px_5px_rgba(0,0,0,0.45)]",
        locked && "cursor-not-allowed opacity-85",
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 top-0.5 grid size-[22px] place-items-center rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.9)] transition-transform duration-300 ease-[var(--ease-out-quint)] motion-reduce:transition-none",
          on ? "translate-x-5" : "translate-x-0",
        )}
      >
        {locked && <Lock className="size-3 text-on-ink" strokeWidth={2.3} />}
      </span>
    </button>
  );
}

function Segmented({ defaultValue, label }: { defaultValue: (typeof levels)[number]; label: string }) {
  const [v, setV] = useState(defaultValue);
  const activeIdx = levels.indexOf(v);

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="relative inline-grid shrink-0 grid-cols-3 rounded-full border border-white/[0.12] bg-app/75 p-1 shadow-[inset_0_2px_6px_rgba(0,0,0,0.52)] backdrop-blur-xl"
    >
      <span
        aria-hidden="true"
        style={{ transform: `translateX(${activeIdx * 100}%)` }}
        className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-full border border-white/[0.22] bg-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_16px_-6px_rgba(0,0,0,0.8)] transition-transform duration-300 ease-[var(--ease-out-quint)] motion-reduce:transition-none"
      />
      {levels.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={v === l}
          onClick={() => setV(l)}
          className={cn(
            "relative z-10 min-w-[74px] rounded-full px-3 py-1 text-[12.5px] font-semibold transition-colors duration-200",
            v === l ? "text-ink" : "text-ink-2 hover:text-ink",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function SupervisorSettings() {
  return (
    <>
      <Section
        title="Safety"
        desc="Above 50% fire confidence, PyroBot drives up to the fire to a 1.0 ft (30.5 cm) standoff with its AEGIS-DRAG passive floor-dragging fire blanket (zero arm motors)."
      >
        <Row
          label="Autonomous fire approach & AEGIS-DRAG passive positioning"
          hint="Anyone can hit Stop Pyro or the red E-STOP to halt all 4WD drive motors immediately."
        >
          <Toggle defaultOn locked label="Autonomous fire approach & AEGIS-DRAG passive positioning" />
        </Row>
      </Section>

      <Section title="Zones" desc="How sensitive Pyro is at each station. Higher catches more, with more false alarms.">
        {zones.map((z) => (
          <Row key={z.id} label={z.name}>
            <Segmented label={`${z.name} sensitivity`} defaultValue={z.id === "grill" ? "High" : z.id === "fryers" ? "High" : "Medium"} />
          </Row>
        ))}
      </Section>

    </>
  );
}

function GuestSettings() {
  return (
    <Section title="Safety (view-only)" desc="Kitchen-wide settings require the Supervisor role.">
      <Row
        label="Autonomous fire approach & AEGIS-DRAG passive positioning"
        hint="Above 50% fire confidence at 1.0 ft (30.5 cm) with zero arm motors. Anyone can hit Stop Pyro or the red E-STOP to halt all 4WD motors."
      >
        <Toggle defaultOn locked label="Autonomous fire approach & AEGIS-DRAG passive positioning" />
      </Row>
      {zones.map((z) => (
        <Row key={z.id} label={z.name}>
          <span className="obsidian-pill rounded-full px-3 py-1 text-[12.5px] font-medium text-ink-2">
            {z.id === "grill" || z.id === "fryers" ? "High" : "Medium"}
          </span>
        </Row>
      ))}
    </Section>
  );
}

function ChefSettings() {
  const { user } = useDemoUser();
  const [paused, setPaused] = useState(false);
  return (
    <>
      <Section title={`My station: ${stationName(user.station)}`}>
        <Row label={paused ? "Pyro is paused at your station" : "Pause Pyro at my station"} hint="Keeps the robot out of your way during a rush. Resumes after 20 minutes.">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className={cn(
              "press inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[13.5px] font-semibold transition-[color,background-color,border-color,box-shadow] duration-200",
              paused
                ? "border-warn/35 bg-warn-soft text-warn shadow-[0_6px_18px_-6px_rgba(255,180,94,0.45)]"
                : "obsidian-pill text-ink hover:border-white/25",
            )}
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
            {paused ? "Resume" : "Pause for 20 min"}
          </button>
        </Row>
      </Section>
    </>
  );
}
