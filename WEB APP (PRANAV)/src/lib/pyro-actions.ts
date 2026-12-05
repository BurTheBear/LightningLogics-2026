// What goes under each of Pyro's answers:
// - sources: where the answer came from (repo files, tonight's kitchen data,
//   kitchen notes, the safety rules), so people can trust it
// - actions: buttons to do the obvious next thing (open the log, the map,
//   robot control, run the demo, write the handoff...)
// No imports, so Node tests can load it.

export type SourceTag = { id: string; label: string };
export type ActionKind = "link" | "fire-demo" | "handoff" | "report" | "training";
export type AnswerAction = { id: string; kind: ActionKind; label: string; href?: string };

type L = "en" | "es";

const DOC_SOURCE: Record<string, Record<L, string>> = {
  hackathon: { en: "AGENTS.md", es: "AGENTS.md" },
  team: { en: "README.md", es: "README.md" },
  scope: { en: "README.md", es: "README.md" },
  how: { en: "Parts list & story", es: "Lista de piezas e historia" },
  blanket: { en: "Parts list", es: "Lista de piezas" },
  "aegis-drag": { en: "Parts list", es: "Lista de piezas" },
  brain: { en: "Parts list", es: "Lista de piezas" },
  sensors: { en: "Parts list", es: "Lista de piezas" },
  body: { en: "Parts list", es: "Lista de piezas" },
  estop: { en: "Parts list", es: "Lista de piezas" },
  webapp: { en: "Web app guide", es: "Guía de la app" },
  assistant: { en: "About Pyro's assistant", es: "Sobre el asistente" },
  connect: { en: "Connect console README", es: "README de la consola" },
  video: { en: "Demo video", es: "Video de demo" },
  safety: { en: "Safety rules", es: "Reglas de seguridad" },
};

export const KITCHEN_QUESTION =
  /clear|tonight|today|now|battery|station|grill|fryer|prep|dish|pass|walk-?in|incident|log|happened|watch|status|blanket loaded|despejad|hoy|esta noche|bater[ií]a|estaci[oó]n|parrilla|freidora|registro|pas[oó]/i;

/** Source tags for an answer. `docIds` are the project-notes cards the AI was given. */
export function answerSources(lang: L, o: { question: string; docIds: string[]; safety: boolean; usedNotes: boolean }): SourceTag[] {
  if (o.safety) return [{ id: "safety", label: lang === "es" ? "Reglas de seguridad de PyroBot" : "PyroBot safety rules" }];
  const tags: SourceTag[] = [];
  if (KITCHEN_QUESTION.test(o.question)) tags.push({ id: "kitchen", label: lang === "es" ? "Datos de la cocina de hoy" : "Tonight's kitchen data" });
  if (o.usedNotes) tags.push({ id: "notes", label: lang === "es" ? "Notas de la cocina" : "Kitchen notes" });
  const seen = new Set<string>();
  for (const id of o.docIds) {
    const label = DOC_SOURCE[id]?.[lang];
    if (label && !seen.has(label)) {
      seen.add(label);
      tags.push({ id: `doc-${id}`, label });
    }
  }
  return tags.slice(0, 4);
}

const A = {
  en: { log: "Open the incident log", map: "Show the kitchen map", robot: "Open robot control", unoq: "Open UNO Q AI Studio", settings: "Robot settings", demo: "Run the live fire demo", handoff: "Write the shift handoff", report: "Weekly owner report", training: "Start staff training" },
  es: { log: "Abrir el registro", map: "Ver el mapa de la cocina", robot: "Abrir control del robot", unoq: "Abrir UNO Q AI Studio", settings: "Ajustes del robot", demo: "Ver la demo de fuego", handoff: "Escribir la entrega de turno", report: "Reporte semanal", training: "Empezar capacitación" },
};

/** Up to 3 next-step buttons that fit the question and answer. */
export function answerActions(lang: L, question: string, answer: string): AnswerAction[] {
  const t = A[lang];
  const both = `${question} ${answer}`;
  const out: AnswerAction[] = [];
  const add = (a: AnswerAction) => {
    if (out.length < 3 && !out.some((x) => x.id === a.id)) out.push(a);
  };
  if (/arduino|uno ?q|onnx|model|where.*move|movement|navigation|camera|webcam|modelo|c[aá]mara/i.test(both))
    add({ id: "unoq", kind: "link", label: t.unoq, href: "/dashboard/uno-q" });
  if (/e-?stop|stop (pyro|the robot)|camera|live|connect|robot control|aegis|drag|paro|c[aá]mara|en vivo/i.test(question))
    add({ id: "robot", kind: "link", label: t.robot, href: "/dashboard/robot" });
  if (/incident|log|happened|fire at|tonight|confirmed|registro|pas[oó]|esta noche/i.test(both))
    add({ id: "log", kind: "link", label: t.log, href: "/dashboard/incidents" });
  if (/clear|station|map|where|zone|grill|fryer|prep|despejad|estaci[oó]n|mapa|d[oó]nde|parrilla|freidora/i.test(question))
    add({ id: "map", kind: "link", label: t.map, href: "/dashboard/overview" });
  if (/sensitiv|setting|alert level|zone|sensibilidad|ajuste/i.test(both))
    add({ id: "settings", kind: "link", label: t.settings, href: "/dashboard/settings" });
  if (/how (does|do) (it|pyro|pyrobot)|sees a fire|what happens|demo|blanket|aegis|drag|20|standoff|c[oó]mo funciona|qu[eé] hace|manta/i.test(question))
    add({ id: "demo", kind: "fire-demo", label: t.demo });
  if (/shift|close|closing|handoff|next crew|turno|cierre/i.test(both)) add({ id: "handoff", kind: "handoff", label: t.handoff });
  if (/owner|week|report|insurance|cost|money|dueño|semana|reporte|seguro|dinero/i.test(question)) add({ id: "report", kind: "report", label: t.report });
  if (/train|new (staff|cook|hire)|learn|quiz|what should i do|extinguisher|capacita|aprender|nuevo|extintor/i.test(question))
    add({ id: "training", kind: "training", label: t.training });
  return out;
}
