// Shift handoff: a short note for the next crew or the owner, built straight
// from the incident log (no AI, so the facts are always right).

import { incidents as demoIncidents, robot, zones, type Incident } from "@/lib/demo-data";
import type { Lang } from "@/lib/pyro-lang";

export type Handoff = { title: string; sections: { label: string; lines: string[] }[]; text: string };

const ZONE_ES: Record<string, string> = {
  Grill: "Parrilla",
  Fryers: "Freidoras",
  Prep: "Preparación",
  Pass: "Pase",
  Dish: "Lavado",
  "Walk-in": "Cámara fría",
};

const zoneName = (name: string, lang: Lang) => (lang === "es" ? ZONE_ES[name] ?? name : name);

function describe(i: Incident, lang: Lang): string {
  const where = zoneName(i.zone, lang);
  if (lang === "es") {
    const what = { Fire: "fuego pequeño", Smoke: "humo", Spill: "derrame" }[i.kind];
    const done =
      i.status === "Dismissed"
        ? "descartado (falsa alarma)"
        : i.kind === "Fire" && i.action.startsWith("Fire blanket")
          ? `apagado con la manta contra incendios después de que ${i.confirmedBy} confirmó`
          : i.kind === "Fire"
            ? `brazo detenido con el paro manual por ${i.confirmedBy}`
            : i.kind === "Spill"
              ? "limpiado"
              : i.status === "Watching"
                ? "en observación"
                : "resuelto";
    return `${i.time}, ${where}: ${what}, ${done}.`;
  }
  const what = { Fire: "small fire", Smoke: "smoke", Spill: "spill" }[i.kind];
  const done =
    i.status === "Dismissed"
      ? "dismissed (false alarm)"
      : i.kind === "Fire" && i.action.startsWith("Fire blanket")
        ? `smothered with the fire blanket after ${i.confirmedBy} confirmed`
        : i.kind === "Fire"
          ? `arm stopped with the manual stop by ${i.confirmedBy}`
          : i.kind === "Spill"
            ? "cleaned up"
            : i.status === "Watching"
              ? "still watching"
              : "resolved";
  return `${i.time}, ${where}: ${what}, ${done}.`;
}

export function buildHandoff(lang: Lang, live: Incident[], author: string): Handoff {
  const today = [...live, ...demoIncidents.filter((i) => i.day === "Today")];
  const fires = today.filter((i) => i.kind === "Fire");
  const blanketUses = fires.filter((i) => i.action.startsWith("Fire blanket"));
  const watching = [
    ...zones.filter((z) => z.status !== "clear").map((z) => zoneName(z.name, lang)),
    ...today.filter((i) => i.status === "Watching").map((i) => zoneName(i.zone, lang)),
  ].filter((v, idx, all) => all.indexOf(v) === idx);
  const es = lang === "es";

  const counts = (kind: Incident["kind"]) => today.filter((i) => i.kind === kind).length;
  const summary = es
    ? `Hoy: ${counts("Fire")} fuego(s), ${counts("Smoke")} alerta(s) de humo, ${counts("Spill")} derrame(s). ` +
      (watching.length ? `En observación: ${watching.join(", ")}.` : "Todo despejado.")
    : `Today: ${counts("Fire")} fire(s), ${counts("Smoke")} smoke alert(s), ${counts("Spill")} spill(s). ` +
      (watching.length ? `Watching: ${watching.join(", ")}.` : "Everything is clear.");

  const todo: string[] = [];
  if (blanketUses.length) {
    todo.push(
      es
        ? `Revisar y volver a cargar la manta contra incendios (se usó ${blanketUses.length} vez/veces).`
        : `Check and reload the fire blanket (used ${blanketUses.length} time${blanketUses.length > 1 ? "s" : ""}).`,
    );
  }
  if (watching.length) {
    todo.push(es ? `Vigilar: ${watching.join(", ")}.` : `Keep an eye on: ${watching.join(", ")}.`);
  }
  if (robot.battery < 50) todo.push(es ? `Cargar a Pyro (batería ${robot.battery}%).` : `Charge Pyro (battery ${robot.battery}%).`);
  if (!todo.length) todo.push(es ? "Nada pendiente." : "Nothing to follow up.");

  const sections = [
    { label: es ? "Resumen" : "Summary", lines: [summary] },
    { label: es ? "Lo que pasó" : "What happened", lines: today.map((i) => describe(i, lang)) },
    { label: es ? "Para el siguiente turno" : "For the next shift", lines: todo },
    {
      label: "Pyro",
      lines: [
        es
          ? `Batería ${robot.battery}%. Manta: ${blanketUses.length ? "necesita revisión" : "cargada"}.`
          : `Battery ${robot.battery}%. Blanket: ${blanketUses.length ? "needs a check" : "loaded"}.`,
      ],
    },
  ];
  const title = es ? `Entrega de turno · de ${author}` : `Shift handoff · from ${author}`;
  const text = [title, ...sections.flatMap((s) => [`\n${s.label}`, ...s.lines.map((l) => `- ${l}`)])].join("\n");
  return { title, sections, text };
}
