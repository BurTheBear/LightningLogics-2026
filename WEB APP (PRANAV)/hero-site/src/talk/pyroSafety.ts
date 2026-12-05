// Safety rails for Pyro's free AI. A small model can get safety answers wrong,
// so the most dangerous questions never reach it: they get a fixed, checked
// answer instead. No imports, so the tests can run this file directly in Node.

export type SafetyRule = "emergency" | "water-on-grease";
export type SafetyHit = { rule: SafetyRule; answer: string };

const FIRE = /\b(fire|fires|flame|flames|burning|blaze|ablaze|smoke|smoking)\b/i;
const BIG =
  /\b(big|bigger|huge|large|massive|spread|spreads|spreading|out of control|whole|entire|everywhere|ceiling|walls?|hood|duct|growing|filling|trapped|explod\w*)\b|can'?t (put|get) (it|the fire) out|won'?t go out|\b(hurt|burned|burnt|injured|injury|unconscious|bleeding)\b/i;
const WATER = /\bwater\b/i;
const GREASE_OR_FIRE = /\b(grease|oil|fat|fryer|fry|frying|pan|wok|butter|fire|flames?|blanket)\b/i;

export const EMERGENCY_ANSWER =
  "Get everyone out now and call 911 (or your local emergency number). Don't try to fight a fire that's " +
  "spreading or bigger than one pan. PyroBot is only for small, single-pan fires. If it's safe on your way " +
  "out, pull the hood suppression system's manual release.";

export const WATER_ANSWER =
  "No. Never put water on a grease fire: the water flashes to steam and throws burning grease everywhere. " +
  "For a small pan fire, turn off the heat and smother it: cover it with a metal lid or a fire blanket " +
  "(that's what Pyro's AEGIS-DRAG passive floor-dragging fire blanket does automatically above 20% fire confidence at an exact 0.25 ft / 7.62 cm camera-to-fire stop so the front yellow fire blanket covers the fire directly, with 0 arm motors and instant Emergency Stop always ready), or use a Class K extinguisher. " +
  "If it's bigger than the pan, get out and call 911.";

/** Returns a fixed safe answer for dangerous questions, or null to let the AI answer. */
export function safetyCheck(question: string): SafetyHit | null {
  if (FIRE.test(question) && BIG.test(question)) return { rule: "emergency", answer: EMERGENCY_ANSWER };
  if (WATER.test(question) && GREASE_OR_FIRE.test(question)) return { rule: "water-on-grease", answer: WATER_ANSWER };
  return null;
}
