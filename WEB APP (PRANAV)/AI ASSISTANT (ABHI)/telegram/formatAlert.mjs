/**
 * PyroBot → Telegram: turns a Pyro Connect `alert` into the text posted in
 * the "PyroBot Alerts" group. Shared by the Cloudflare function
 * (functions/api/telegram-alert.js) and the Pyro Connect server.
 * Contract: see TELEGRAM-ALERTS.md next to this file.
 */

/** Alert levels that go to Telegram. "info" stays on the dashboard only. */
export const TELEGRAM_LEVELS = new Set(["fire", "deploy", "clear", "estop"]);

const ICON = { fire: "🔥", deploy: "🧯", clear: "✅", estop: "🛑", info: "ℹ️" };

function clean(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Confidence may arrive as 0–1 (vision event) or 0–100 (server alert). */
function percent(conf) {
  if (typeof conf !== "number" || !Number.isFinite(conf)) return null;
  const pct = conf <= 1 ? conf * 100 : conf;
  return Math.round(Math.min(100, Math.max(0, pct)));
}

export function shouldSendToTelegram(alert) {
  return Boolean(alert && TELEGRAM_LEVELS.has(alert.level));
}

/**
 * @param {object} alert  { level, title, detail, confidence, zone, autonomous, timestamp }
 * @param {object} [opts] { simulator: boolean }
 */
export function formatTelegramAlert(alert = {}, opts = {}) {
  const level = ICON[alert.level] ? alert.level : "info";
  const title = clean(alert.title, 120) || "Pyro alert";
  const lines = [`${ICON[level]} PyroBot: ${title}`];

  const facts = [];
  const zone = clean(alert.zone ?? alert.detection?.zone, 40);
  if (zone) facts.push(`Zone: ${zone}`);
  const pct = percent(alert.confidence ?? alert.detection?.confidence);
  if (pct !== null && (level === "fire" || level === "deploy")) facts.push(`${pct}% sure`);
  if (alert.autonomous && level === "deploy") facts.push("laid automatically");
  if (facts.length) lines.push(facts.join(" · "));

  const detail = clean(alert.detail, 300);
  if (detail) lines.push(detail);

  if (level === "fire") lines.push("Check the kitchen now. Use the extinguisher if it spreads.");
  if (level === "deploy") lines.push("Confirm the fire is out in the PyroBot app.");
  if (level === "estop") lines.push("A supervisor must clear the stop before Pyro moves again.");

  if (opts.simulator) lines.push("(demo: simulated rover)");
  return lines.join("\n").slice(0, 1000);
}
