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
    const what = { Fire: "fuego pequeño", Smoke: "humo" }[i.kind];
    const done =
      i.status === "Dismissed"
        ? "descartado (falsa alarma)"
        : i.kind === "Fire" && i.action.startsWith("Fire blanket")
          ? `Pyro lo apagó solo con la manta contra incendios; ${i.confirmedBy} lo revisó`
          : i.kind === "Fire"
            ? `brazo detenido con el paro manual por ${i.confirmedBy}`
            : i.status === "Watching"
              ? "en observación"
              : "resuelto";
    return `${i.time}, ${where}: ${what}, ${done}.`;
  }
  const what = { Fire: "small fire", Smoke: "smoke" }[i.kind];
  const done =
    i.status === "Dismissed"
      ? "dismissed (false alarm)"
      : i.kind === "Fire" && i.action.startsWith("Fire blanket")
        ? `smothered by Pyro with the fire blanket on its own, checked by ${i.confirmedBy}`
        : i.kind === "Fire"
          ? `arm stopped with the manual stop by ${i.confirmedBy}`
          : i.status === "Watching"
            ? "still watching"
            : "resolved";
  return `${i.time}, ${where}: ${what}, ${done}.`;
}

export type HandoffOptions = {
  isSample?: boolean;
  batteryPct?: number | null;
  blanketLoaded?: boolean | null;
};

export function buildHandoff(lang: Lang, live: Incident[], author: string, opts?: HandoffOptions): Handoff {
  const isSample = opts?.isSample ?? false;
  const today = isSample ? [...live, ...demoIncidents.filter((i) => i.day === "Today")] : [...live];
  const fires = today.filter((i) => i.kind === "Fire");
  const blanketUses = fires.filter((i) => i.action.startsWith("Fire blanket"));
  const watching = [
    ...(isSample ? zones.filter((z) => z.status !== "clear").map((z) => zoneName(z.name, lang)) : []),
    ...today.filter((i) => i.status === "Watching").map((i) => zoneName(i.zone, lang)),
  ].filter((v, idx, all) => all.indexOf(v) === idx);
  const es = lang === "es";

  const batteryPct = isSample
    ? (opts?.batteryPct ?? robot.battery)
    : opts?.batteryPct ?? null;

  const counts = (kind: Incident["kind"]) => today.filter((i) => i.kind === kind).length;
  const summary = es
    ? `Hoy: ${counts("Fire")} fuego(s), ${counts("Smoke")} alerta(s) de humo. ` +
      (watching.length ? `En observación: ${watching.join(", ")}.` : "Todo despejado.")
    : `Today: ${counts("Fire")} fire(s), ${counts("Smoke")} smoke alert(s). ` +
      (watching.length ? `Watching: ${watching.join(", ")}.` : "Everything is clear.");

  const todo: string[] = [];
  if (blanketUses.length) {
    todo.push(
      es
        ? `Revisar y volver a cargar la manta contra incendios (se usó ${blanketUses.length} vez/veces).`
        : `Check and reload the fire blanket (used ${blanketUses.length} time${blanketUses.length > 1 ? "s" : ""}).`,
    );
  } else if (opts?.blanketLoaded === false) {
    todo.push(
      es
        ? "Volver a cargar la manta contra incendios en el brazo (0°)."
        : "Reload the fire blanket onto the arm (0°).",
    );
  }
  if (watching.length) {
    todo.push(es ? `Vigilar: ${watching.join(", ")}.` : `Keep an eye on: ${watching.join(", ")}.`);
  }
  if (batteryPct != null && batteryPct < 50) {
    todo.push(es ? `Cargar a Pyro (batería ${Math.round(batteryPct)}%).` : `Charge Pyro (battery ${Math.round(batteryPct)}%).`);
  }
  if (!todo.length) todo.push(es ? "Nada pendiente." : "Nothing to follow up.");

  const batteryText =
    batteryPct != null
      ? es
        ? `Batería ${Math.round(batteryPct)}%.`
        : `Battery ${Math.round(batteryPct)}%.`
      : es
        ? "Energía: alimentación externa/USB-C (sin sensor de voltaje en pin A1)."
        : "Power: external/USB-C (no pack voltage sensor on pin A1).";

  const blanketText =
    opts?.blanketLoaded === false || blanketUses.length > 0
      ? es
        ? "Manta: necesita revisión / recarga."
        : "Blanket: needs a check / reload."
      : opts?.blanketLoaded === true || isSample
        ? es
          ? "Manta: cargada."
          : "Blanket: loaded."
        : es
          ? "Manta: verificar estado en UNO Q."
          : "Blanket: verify status on UNO Q.";

  const whatHappened = today.length
    ? today.map((i) => describe(i, lang))
    : [es ? "No se registraron incidentes en este turno." : "No incidents recorded this shift."];

  const sections = [
    { label: es ? "Resumen" : "Summary", lines: [summary] },
    { label: es ? "Lo que pasó" : "What happened", lines: whatHappened },
    { label: es ? "Para el siguiente turno" : "For the next shift", lines: todo },
    {
      label: "Pyro",
      lines: [`${batteryText} ${blanketText}`],
    },
  ];
  const title = es
    ? `Entrega de turno · de ${author}${isSample ? " (muestra)" : ""}`
    : `Shift handoff · from ${author}${isSample ? " (sample)" : ""}`;
  const text = [title, ...sections.flatMap((s) => [`\n${s.label}`, ...s.lines.map((l) => `- ${l}`)])].join("\n");
  return { title, sections, text };
}
