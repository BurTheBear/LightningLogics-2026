/**
 * Cloudflare Pages Function: POST /api/telegram-alert
 * Posts a PyroBot alert into the "PyroBot Alerts" Telegram group.
 *
 * Secrets (set once with `npx wrangler pages secret put NAME --project-name pyrobot`):
 *   TELEGRAM_BOT_TOKEN  from @BotFather
 *   TELEGRAM_CHAT_ID    the group's id (negative number)
 *   PYRO_ALERT_KEY      shared key; callers send it in the x-pyro-alert-key header
 *
 * Body: { "alert": { level, title, detail, confidence, zone, ... }, "simulator": false }
 *   or  { "test": true } to send a test message.
 * Full contract: AI ASSISTANT (ABHI)/telegram/TELEGRAM-ALERTS.md
 */
import {
  formatTelegramAlert,
  shouldSendToTelegram,
} from "../../AI ASSISTANT (ABHI)/telegram/formatAlert.mjs";

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

export async function onRequestPost({ request, env }) {
  const { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, PYRO_ALERT_KEY } = env;
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID || !PYRO_ALERT_KEY) {
    return json(503, { ok: false, error: "Telegram secrets are not set on Cloudflare yet" });
  }
  if (request.headers.get("x-pyro-alert-key") !== PYRO_ALERT_KEY) {
    return json(401, { ok: false, error: "wrong or missing x-pyro-alert-key" });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, error: "body must be JSON" });
  }

  let text;
  if (body && body.test === true) {
    text = "✅ PyroBot is connected. Fire alerts will show up here.";
  } else {
    const alert = body && typeof body.alert === "object" ? body.alert : null;
    if (!shouldSendToTelegram(alert)) {
      return json(200, { ok: true, sent: false, reason: "level not sent to Telegram" });
    }
    text = formatTelegramAlert(alert, { simulator: Boolean(body.simulator) });
  }

  const tg = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  });
  if (!tg.ok) {
    const detail = await tg.text().catch(() => "");
    return json(502, { ok: false, error: `Telegram said ${tg.status}`, detail: detail.slice(0, 300) });
  }
  return json(200, { ok: true, sent: true });
}

export function onRequest() {
  return json(405, { ok: false, error: "use POST" });
}
