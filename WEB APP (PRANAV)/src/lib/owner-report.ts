// Weekly report for the restaurant owner, in plain language. Built straight
// from the incident log (demo data + fires from this visit), no AI, so the
// numbers are exact. No imports beyond types, so Node tests can load it.

import type { Incident } from "./demo-data";

export type OwnerReport = {
  title: string;
  period: string;
  stats: { label: string; value: string }[];
  sections: { label: string; lines: string[] }[];
  text: string;
};

const ZONE_ES: Record<string, string> = { Grill: "Parrilla", Fryers: "Freidoras", Prep: "Preparación", Pass: "Pase", Dish: "Lavado", "Walk-in": "Cámara fría" };

export function buildOwnerReport(lang: "en" | "es", all: Incident[], battery: number | null, isSample = true): OwnerReport {
  const es = lang === "es";
  const zn = (z: string) => (es ? ZONE_ES[z] ?? z : z);
  const fires = all.filter((i) => i.kind === "Fire");
  const handled = fires.filter((i) => i.action.startsWith("Fire blanket"));
  const smoke = all.filter((i) => i.kind === "Smoke");
  const dismissed = all.filter((i) => i.status === "Dismissed");
  const watching = all.filter((i) => i.status === "Watching");
  const byZone = new Map<string, number>();
  for (const i of all) byZone.set(i.zone, (byZone.get(i.zone) ?? 0) + 1);
  const busiest = [...byZone.entries()].sort((a, b) => b[1] - a[1])[0];
  const avgConf = fires.length ? Math.round((fires.reduce((s, i) => s + i.confidence, 0) / fires.length) * 100) : null;
  const days = new Set(all.map((i) => i.day)).size;

  const stats = es
    ? [
        { label: "Fuegos detectados", value: String(fires.length) },
        { label: "Apagados con la manta", value: String(handled.length) },
        { label: "Alertas de humo", value: String(smoke.length) },
        { label: "Falsas alarmas", value: String(dismissed.length) },
      ]
    : [
        { label: "Fires caught", value: String(fires.length) },
        { label: "Smothered with the blanket", value: String(handled.length) },
        { label: "Smoke alerts", value: String(smoke.length) },
        { label: "False alarms", value: String(dismissed.length) },
      ];

  const summary =
    all.length === 0
      ? es
        ? "No se han registrado fuegos ni alertas de humo en esta sesión en vivo."
        : "No fires or smoke alerts have been recorded yet in this live session."
      : es
        ? `En los últimos ${days} días con actividad, Pyro detectó ${fires.length} fuego(s) y apagó ${handled.length} con la manta, sin usar agua. ` +
          (handled.length ? "Ningún fuego pasó de la sartén." : "") +
          (busiest ? ` La estación con más actividad fue ${zn(busiest[0])} (${busiest[1]} eventos).` : "")
        : `Over the last ${days} active days, Pyro caught ${fires.length} fire(s) and smothered ${handled.length} with the blanket, with no water. ` +
          (handled.length ? "No fire spread past the pan." : "") +
          (busiest ? ` The busiest station was the ${busiest[0].toLowerCase()} (${busiest[1]} events).` : "");

  const highlights = fires.map((i) =>
    es
      ? `${i.day === "Today" ? "Hoy" : i.day === "Yesterday" ? "Ayer" : i.day} ${i.time}, ${zn(i.zone)}: ${i.status === "Resolved" ? "fuego apagado" : i.status === "Dismissed" ? "descartado" : "en observación"} (${Math.round(i.confidence * 100)}% seguro).`
      : `${i.day} ${i.time}, ${i.zone}: ${i.status === "Resolved" ? "fire smothered" : i.status === "Dismissed" ? "dismissed" : "watching"} (${Math.round(i.confidence * 100)}% sure).`,
  );

  const recs: string[] = [];
  if (busiest && /grill/i.test(busiest[0]))
    recs.push(es ? "La parrilla genera más alertas: revisen la limpieza de la campana y los filtros de grasa." : "The grill causes the most alerts: check the hood and grease filters are cleaned on schedule.");
  if (smoke.length >= 2)
    recs.push(es ? "Varias alertas de humo: consideren bajar la sensibilidad de la parrilla a Media en horas pico." : "Several smoke alerts: consider grill sensitivity Medium during the rush.");
  if (handled.length) recs.push(es ? `Inspeccionar o reponer la manta pasiva AEGIS-DRAG (${handled.length} uso/s).` : `Inspect or replace the AEGIS-DRAG passive fire blanket (${handled.length} use${handled.length > 1 ? "s" : ""}).`);
  if (dismissed.length) recs.push(es ? "Revisar las falsas alarmas con el equipo para mejorar la detección." : "Go over the false alarms with Atharv's vision model to cut them down.");
  if (watching.length) recs.push(es ? "Hay eventos aún en observación: confirmen que se resolvieron." : "Some events are still marked watching: confirm they were resolved.");
  if (battery != null) {
    recs.push(es ? `Batería de Pyro: ${battery}%. Cargar al cierre.` : `Pyro's battery: ${battery}%. Charge it at close.`);
  } else {
    recs.push(
      es
        ? "Energía de Pyro: alimentación externa/USB-C (sin divisor de voltaje en pin A1)."
        : "Pyro's power: running on external/USB-C power (no pack voltage sensor wired on pin A1).",
    );
  }
  recs.push(es ? "Pyro no reemplaza extintores ni el sistema de la campana: manténganlos inspeccionados." : "Pyro doesn't replace extinguishers or the hood system: keep them inspected.");

  const value = es
    ? [
        "Cada fuego pequeño apagado a tiempo evita comida perdida, cierres y lesiones.",
        `Confianza promedio de detección: ${avgConf != null ? `${avgConf}%` : "sin fuegos registrados"}.`,
      ]
    : [
        "Every small fire stopped early avoids lost food, closures and injuries, and gives you a log to show inspectors and your insurer.",
        `Average detection confidence: ${avgConf != null ? `${avgConf}%` : "no fires recorded yet"}.`,
      ];

  const sections = [
    { label: es ? "Resumen" : "Summary", lines: [summary] },
    { label: es ? "Fuegos" : "Fires", lines: highlights.length ? highlights : [es ? "Ningún fuego esta semana." : "No fires this week."] },
    { label: es ? "Recomendaciones" : "Recommendations", lines: recs },
    { label: es ? "Por qué importa" : "Why it matters", lines: value },
  ];
  const title = es ? "Reporte semanal para el dueño" : "Weekly owner report";
  const period = isSample
    ? es
      ? "Esta semana · datos de muestra"
      : "This week · sample data"
    : es
      ? "Esta semana · datos en vivo (UNO Q)"
      : "This week · live UNO Q data";
  const text = [
    `${title} (${period})`,
    stats.map((s) => `${s.label}: ${s.value}`).join(" · "),
    ...sections.flatMap((s) => [`\n${s.label}`, ...s.lines.map((l) => `- ${l}`)]),
  ].join("\n");
  return { title, period, stats, sections, text };
}
