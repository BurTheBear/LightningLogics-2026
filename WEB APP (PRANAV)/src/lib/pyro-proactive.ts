// "Pyro speaks first": what Pyro says on its own, without being asked.
// Built from the kitchen data and events, no AI, so it's instant and exact.
// No imports beyond types, so Node tests can load it.

import type { DemoUser, Incident, Zone } from "./demo-data";

type L = "en" | "es";
const ZONE_ES: Record<string, string> = { Grill: "Parrilla", Fryers: "Freidoras", Prep: "Preparación", Pass: "Pase", Dish: "Lavado", "Walk-in": "Cámara fría" };
const zn = (z: string, lang: L) => (lang === "es" ? ZONE_ES[z] ?? z : z);

/** The briefing Pyro gives when you open the chat. */
export function briefing(lang: L, user: DemoUser, zones: Zone[], incidents: Incident[], battery: number, noteCount: number): string {
  const today = incidents.filter((i) => i.day === "Today");
  const fires = today.filter((i) => i.kind === "Fire");
  const watch = zones.filter((z) => z.status !== "clear");
  const clear = zones.length - watch.length;
  const hour = new Date().getHours();
  const hi = lang === "es" ? (hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches") : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (user.role === "Chef") {
    const mine = zones.find((z) => z.id === user.station);
    const name = mine ? zn(mine.name, lang) : "";
    if (lang === "es")
      return mine
        ? `${hi}, ${user.firstName}. Tu estación, ${name}, está ${mine.status === "clear" ? "despejada" : "en observación"}: ${mine.note}. Estoy vigilando; si algo se prende, te aviso al momento.`
        : `${hi}, ${user.firstName}. Estoy vigilando la cocina.`;
    return mine
      ? `${hi}, ${user.firstName}. Your station, the ${name.toLowerCase()}, is ${mine.status === "clear" ? "clear" : "on watch"}: ${mine.note.charAt(0).toLowerCase()}${mine.note.slice(1)}. I'm watching it, and I'll tell you the moment anything flares up.`
      : `${hi}, ${user.firstName}. I'm watching the kitchen.`;
  }
  if (lang === "es") {
    return (
      `${hi}, ${user.firstName}. ${clear} de ${zones.length} estaciones están despejadas` +
      (watch.length ? `; en observación: ${watch.map((z) => zn(z.name, lang)).join(", ")}.` : ".") +
      ` Hoy: ${fires.length} fuego(s), todos atendidos. Batería ${battery}%, manta pasiva AEGIS-DRAG lista.` +
      (noteCount ? ` Tengo ${noteCount} nota(s) de la cocina guardada(s).` : "")
    );
  }
  return (
    `${hi}, ${user.firstName}. ${clear} of ${zones.length} stations are clear` +
    (watch.length ? `; on watch: ${watch.map((z) => `${z.name.toLowerCase()} (${z.note.charAt(0).toLowerCase()}${z.note.slice(1)})`).join(", ")}.` : ".") +
    ` Today: ${fires.length} fire${fires.length === 1 ? "" : "s"}, all handled. Battery ${battery}%, AEGIS-DRAG passive fire blanket ready.` +
    (noteCount ? ` I'm keeping ${noteCount} kitchen note${noteCount === 1 ? "" : "s"} in mind.` : "")
  );
}

/** What Pyro says right after a fire is handled. */
export function afterFire(lang: L, i: Incident): string {
  const z = zn(i.zone, lang);
  if (i.status === "Resolved")
    return lang === "es"
      ? `Seguimiento: el fuego en ${z} está apagado. Antes del siguiente pedido, revisen la sartén, retiren la manta pasiva AEGIS-DRAG con cuidado (puede estar caliente) y acomódenla detrás del rover.`
      : `Follow-up: the ${z.toLowerCase()} fire is out. Before the next ticket, check the pan, lift the AEGIS-DRAG passive fire blanket off carefully (it can be hot) and reset the sled behind the rover.`;
  if (i.status === "Dismissed")
    return lang === "es"
      ? `Anoté la alerta en ${z} como falsa alarma. Si pasa seguido, podemos bajar la sensibilidad de esa estación.`
      : `I logged the ${z.toLowerCase()} alert as a false alarm. If it keeps happening, we can lower that station's sensitivity.`;
  return lang === "es"
    ? `Los motores 4WD quedaron detenidos en ${z} con el paro manual. Sigo vigilando; cuando todo esté seguro, un supervisor puede quitar el E-STOP.`
    : `All 4WD drive motors are stopped at the ${z.toLowerCase()}. I'm still watching; once it's safe, a supervisor can clear the E-STOP.`;
}

/** What Pyro says when the real (or demo) robot reports something. */
export function robotEvent(lang: L, level: "fire" | "deploy" | "clear" | "estop" | "info", message: string): string | null {
  const es = lang === "es";
  if (level === "fire") return es ? `¡Atención! El robot detectó fuego: ${message}. Si crece más que una sartén, salgan y llamen al 911.` : `Heads up! The robot sees fire: ${message}. If it grows beyond one pan, get out and call 911.`;
  if (level === "deploy") return es ? `Pyro está posicionando la manta pasiva AEGIS-DRAG: ${message}.` : `Pyro is positioning the AEGIS-DRAG passive fire blanket: ${message}.`;
  if (level === "clear") return es ? `Todo despejado: ${message}.` : `All clear: ${message}.`;
  if (level === "estop") return es ? `Paro de emergencia activado: ${message}. Todos los motores 4WD quedan bloqueados hasta que un supervisor lo quite.` : `Emergency stop is on: ${message}. All 4WD motors stay locked until a supervisor clears it.`;
  return null;
}

const TIPS: Record<L, string[]> = {
  en: [
    "Tip: say “remember that…” and I'll keep a kitchen note, like “remember that the fryer thermostat runs hot.”",
    "Tip: at close, ask me to write the shift handoff. It's ready to paste in the group chat.",
    "Tip: new on the line? Ask me to start staff training for a two-minute fire-safety quiz.",
    "Tip: owners can ask for the weekly owner report: fires caught, false alarms and what to fix.",
  ],
  es: [
    "Consejo: di “recuerda que…” y guardo una nota de la cocina, como “recuerda que la freidora se calienta de más.”",
    "Consejo: al cierre, pídeme la entrega de turno. Queda lista para pegar en el grupo.",
    "Consejo: ¿nuevo en la línea? Pídeme la capacitación: un quiz de dos minutos sobre fuego.",
    "Consejo: los dueños pueden pedir el reporte semanal: fuegos, falsas alarmas y qué mejorar.",
  ],
};
export function tip(lang: L, n: number) {
  return TIPS[lang][n % TIPS[lang].length];
}
