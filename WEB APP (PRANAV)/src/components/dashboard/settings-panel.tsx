"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Check, Pause, Play } from "lucide-react";
import { zones, stationName } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

const levels = ["Low", "Medium", "High"] as const;

export function SettingsPanel() {
  const { user, isSupervisor } = useDemoUser();
  const isGuest = user.role === "Guest";
  const [saved, setSaved] = useState(false);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, []);

  function save() {
    setSaved(true);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => setSaved(false), 2200);
  }

  return (
    <div className="mx-auto max-w-[860px] p-6">
      <p className="text-[14px] text-ink-2">
        {isSupervisor
          ? `${user.firstName}, as supervisor you set how Pyro behaves across the whole kitchen.`
          : isGuest
            ? "You're viewing in Guest mode. Switch to Dana (Supervisor) in the top bar to adjust kitchen-wide settings, or Priya (Chef) for station controls."
            : `${user.firstName}, these settings are for your station (${stationName(user.station)}). Kitchen-wide settings belong to the supervisor.`}
      </p>

      {isSupervisor ? <SupervisorSettings /> : isGuest ? <GuestSettings /> : <ChefSettings />}

      {!isGuest && (
        <div className="sticky bottom-0 mt-8 flex items-center justify-end gap-3 border-t border-line bg-surface/95 py-4 backdrop-blur">
          <span aria-live="polite" className={cn("flex items-center gap-1.5 text-[13.5px] text-ok transition-opacity", saved ? "opacity-100" : "opacity-0")}>
            <Check className="size-4" /> Saved (demo only, not sent to the robot)
          </span>
          <button onClick={save} className="press rounded-full bg-ink px-5 py-2 text-[14px] font-medium text-on-ink hover:bg-ink/85">
            Save changes
          </button>
        </div>
      )}
    </div>
  );
}

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-[16px] font-semibold">{title}</h2>
      {desc && <p className="mt-1 text-[14px] text-ink-2">{desc}</p>}
      <div className="mt-4 divide-y divide-line rounded-2xl border border-line">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-[14.5px] font-medium text-ink">{label}</p>
        {hint && <p className="text-[13.5px] text-ink-2">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ defaultOn = false, locked = false, label }: { defaultOn?: boolean; locked?: boolean; label: string }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={locked}
      onClick={() => setOn((v) => !v)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200",
        on ? "bg-brand" : "bg-fill-strong",
        locked && "cursor-not-allowed opacity-80",
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 top-0.5 grid size-5 place-items-center rounded-full shadow transition-transform duration-200 ease-[var(--ease-out-quint)]",
          on ? "translate-x-5 bg-on-ink" : "bg-white",
        )}
      >
        {locked && <Lock className="size-2.5 text-ink" />}
      </span>
    </button>
  );
}

function Segmented({ defaultValue, label }: { defaultValue: (typeof levels)[number]; label: string }) {
  const [v, setV] = useState(defaultValue);
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-fill p-0.5">
      {levels.map((l) => (
        <button
          key={l}
          role="radio"
          aria-checked={v === l}
          onClick={() => setV(l)}
          className={cn(
            "rounded-md px-3 py-1 text-[13px] font-medium transition-colors",
            v === l ? "bg-surface text-ink shadow-[0_1px_2px_rgba(27,25,22,0.1)]" : "text-ink-2 hover:text-ink",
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
      <Section title="Safety" desc="Above 50% fire confidence, Pyro approaches to 1.0 ft (30.5 cm) and lays the fire blanket on its own.">
        <Row label="Pyro lays the blanket on its own" hint="Anyone can hit Stop Pyro or the red E-stop to halt the arm.">
          <Toggle defaultOn locked label="Pyro lays the blanket on its own" />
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
      <Row label="Pyro lays the blanket on its own" hint="Above 50% fire confidence at 1.0 ft (30.5 cm). Anyone can hit Stop Pyro or the red E-stop.">
        <Toggle defaultOn locked label="Pyro lays the blanket on its own" />
      </Row>
      {zones.map((z) => (
        <Row key={z.id} label={z.name}>
          <span className="rounded-full border border-line bg-fill px-3 py-1 text-[12.5px] font-medium text-ink-2">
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
            onClick={() => setPaused((p) => !p)}
            className={cn(
              "press inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13.5px] font-medium",
              paused ? "bg-warn-soft text-warn" : "border border-line hover:bg-ink/[0.05]",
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
