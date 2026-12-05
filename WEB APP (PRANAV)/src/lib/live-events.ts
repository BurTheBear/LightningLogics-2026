"use client";

// Incidents that happen during this visit (the live fire demo), on top of the
// demo data. The chat, the handoff summary and Pyro's AI all read from here,
// so "What happened at the grill?" includes the fire you just put out.

import { useSyncExternalStore } from "react";
import type { Incident, ZoneId } from "@/lib/demo-data";
import { zones } from "@/lib/demo-data";

let live: Incident[] = []; // newest first
const listeners = new Set<() => void>();
const EMPTY: Incident[] = [];
let nextNumber = 1043;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useLiveIncidents() {
  return useSyncExternalStore(subscribe, () => live, () => EMPTY);
}

export function getLiveIncidents() {
  return live;
}

export function clockTime(d = new Date()) {
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
}

export function logLiveFire(zone: ZoneId, outcome: "out" | "dismissed" | "stopped", by: string, confidence: number) {
  const action = {
    out: "Fire blanket dragged across flames (AEGIS-DRAG)",
    dismissed: "Dismissed by staff",
    stopped: "4WD motors halted with E-STOP",
  }[outcome];
  const incident: Incident = {
    id: `INC-${nextNumber++}`,
    time: clockTime(),
    day: "Today",
    kind: "Fire",
    zone: zones.find((z) => z.id === zone)?.name ?? zone,
    action,
    confirmedBy: by,
    confidence,
    status: outcome === "out" ? "Resolved" : outcome === "dismissed" ? "Dismissed" : "Watching",
  };
  live = [incident, ...live];
  listeners.forEach((l) => l());
  return incident;
}
