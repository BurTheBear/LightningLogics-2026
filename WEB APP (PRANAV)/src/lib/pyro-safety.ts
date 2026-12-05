// Safety rails for Pyro's free AI. A small model can get safety answers wrong,
// so the most dangerous questions never reach it: they get a fixed, checked
// answer instead. No imports, so the tests can run this file directly in Node.

export type SafetyRule = "emergency" | "water-on-grease";
export type SafetyHit = { rule: SafetyRule; answer: string; lang: "en" | "es" };

const FIRE = /\b(fire|fires|flame|flames|burning|blaze|ablaze|smoke|smoking)\b/i;
const BIG =
  /\b(big|bigger|huge|large|massive|spread|spreads|spreading|out of control|whole|entire|everywhere|ceiling|walls?|hood|duct|growing|filling|trapped|explod\w*)\b|can'?t (put|get) (it|the fire) out|won'?t go out|\b(hurt|burned|burnt|injured|injury|unconscious|bleeding)\b/i;
const WATER = /\bwater\b/i;
const GREASE_OR_FIRE = /\b(grease|oil|fat|fryer|fry|frying|pan|wok|butter|fire|flames?|blanket)\b/i;

// Spanish (many kitchen crews speak it)
const FIRE_ES = /(fuego|incendio|llamas?|humo|ardiendo|quemando|prendi[óo])/i;
const BIG_ES =
  /(grande|enorme|toda la cocina|todas partes|se (est[áa] )?(extend|propag|expand)\w*|techo|pared|campana|ducto|fuera de control|creciendo|no (puedo|podemos|se puede) apagar|no se apaga|atrapad\w*|herid\w*|quemad[oa]s?|lastimad\w*|inconsciente|sangr\w*)/i;
const WATER_ES = /\bagua\b/i;
const GREASE_OR_FIRE_ES = /(grasa|aceite|manteca|freidora|fre[ií]r|sart[ée]n|wok|mantequilla|fuego|incendio|llamas?|manta)/i;

export const EMERGENCY_ANSWER =
  "Get everyone out now and call 911 (or your local emergency number). Don't try to fight a fire that's " +
  "spreading or bigger than one pan. PyroBot is only for small, single-pan fires. If it's safe on your way " +
  "out, pull the hood suppression system's manual release.";

export const WATER_ANSWER =
  "No. Never put water on a grease fire: the water flashes to steam and throws burning grease everywhere. " +
  "For a small pan fire, turn off the heat and smother it: cover it with a metal lid or a fire blanket " +
  "(that's what PyroBot's AEGIS-DRAG passive fire blanket does), or use a Class K extinguisher. " +
  "If it's bigger than the pan, get out and call 911.";

export const EMERGENCY_ANSWER_ES =
  "Saquen a todos ahora y llamen al 911 (o al número de emergencias local). No intenten apagar un fuego que " +
  "se está extendiendo o que es más grande que una sartén. PyroBot es solo para fuegos pequeños de una sola " +
  "sartén. Si es seguro al salir, jalen la palanca manual del sistema de supresión de la campana.";

export const WATER_ANSWER_ES =
  "No. Nunca eches agua a un fuego de grasa: el agua se vuelve vapor y lanza grasa ardiendo por todas partes. " +
  "Para un fuego pequeño en una sartén, apaga la estufa y sofócalo: tápalo con una tapa de metal o una manta " +
  "contra incendios (eso hace la manta pasiva AEGIS-DRAG de PyroBot), o usa un " +
  "extintor Clase K. Si es más grande que la sartén, sal y llama al 911.";

/**
 * Returns a fixed safe answer for dangerous questions, or null to let the AI answer.
 * Works for English and Spanish questions; the answer is in Spanish when the
 * question is Spanish or `lang` is "es".
 */
export function safetyCheck(question: string, lang: "en" | "es" = "en"): SafetyHit | null {
  // "How big is the fire blanket?" is not a fire: drop equipment and app words first.
  const q = question
    .replace(/fire[- ]?(blankets?|extinguishers?|logs?|alerts?|safety|demo|drills?|codes?|department|inspectors?|marshal)/gi, " ")
    .replace(/(mantas? contra incendios|extintor(es)?( de incendios)?|alarma de incendios|simulacro)/gi, " ");
  const water = question; // water questions keep the equipment words ("water on the fire blanket?")
  const enEmergency = FIRE.test(q) && BIG.test(q);
  const esEmergency = FIRE_ES.test(q) && BIG_ES.test(q);
  const enWater = WATER.test(water) && GREASE_OR_FIRE.test(water);
  const esWater = WATER_ES.test(water) && GREASE_OR_FIRE_ES.test(water);
  const es = lang === "es" || esEmergency || esWater;
  if (enEmergency || esEmergency) {
    return { rule: "emergency", answer: es ? EMERGENCY_ANSWER_ES : EMERGENCY_ANSWER, lang: es ? "es" : "en" };
  }
  if (enWater || esWater) {
    return { rule: "water-on-grease", answer: es ? WATER_ANSWER_ES : WATER_ANSWER, lang: es ? "es" : "en" };
  }
  return null;
}
