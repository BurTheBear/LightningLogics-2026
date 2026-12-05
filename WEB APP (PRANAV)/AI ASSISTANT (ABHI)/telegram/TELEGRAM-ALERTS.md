# Telegram alerts: PyroBot → "PyroBot Alerts" group

When Pyro finds a fire, lays the blanket, or gets E-stopped, everyone in the
**PyroBot Alerts** Telegram group gets a push notification on their phone.

```
rover / sim ─► Pyro Connect server ─► POST pyrobot.pages.dev/api/telegram-alert ─► Telegram bot ─► group
              (team laptop, :8787)    (Cloudflare function, holds the bot token)
```

The bot token only lives on Cloudflare (as a secret), never in git or on the laptop.

## Which alerts are sent

| `alert.level` | Sent? | Message starts with |
|---|---|---|
| `fire` | yes | 🔥 PyroBot: … + zone and % sure |
| `deploy` | yes | 🧯 PyroBot: … (blanket laid) |
| `clear` | yes | ✅ PyroBot: … (fire out) |
| `estop` | yes | 🛑 PyroBot: … |
| `info` | no | dashboard only |

The same alert is sent at most once every 30 s, so the group isn't spammed.
Alerts from the simulated rover end with "(demo: simulated rover)".
Spills don't produce alerts on the robot link yet; once they get a `level`, add it to `TELEGRAM_LEVELS`.

## API

`POST /api/telegram-alert` with header `x-pyro-alert-key: <PYRO_ALERT_KEY>`

```json
{ "alert": { "level": "fire", "title": "Fire on the grill", "confidence": 0.92, "zone": "grill", "detail": "…" }, "simulator": false }
```
or `{ "test": true }` for a test message. Replies `{ "ok": true, "sent": true }`.
Errors: `401` wrong key, `503` secrets not set, `502` Telegram refused (bad token / chat id).

Files: formatter `formatAlert.mjs` (this folder) · function `WEB APP (PRANAV)/functions/api/telegram-alert.js` ·
server hook `forwardAlertToTelegram` in `hero-site/server/index.mjs` · test `scripts/telegram-test.mjs`.

## One-time setup (~10 min)

1. Telegram → **@BotFather** → `/newbot`, name it **PyroBot**. Copy the token. Don't paste it in chat or git.
2. BotFather → `/setuserpic` → PyroBot → send the logo.
3. BotFather → `/setprivacy` → PyroBot → **Disable** (so the bot can see group messages for step 5).
4. Make a group **PyroBot Alerts**, add the team and the bot.
5. Send any message in the group, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` in your browser.
   Find `"chat":{"id":-100…` and copy that number, minus sign included. That's the chat id.
6. Make up a long random alert key (e.g. `openssl rand -hex 24`).
7. From `WEB APP (PRANAV)/`, after `npx wrangler login`:
   ```bash
   npx wrangler pages secret put TELEGRAM_BOT_TOKEN --project-name pyrobot
   npx wrangler pages secret put TELEGRAM_CHAT_ID --project-name pyrobot
   npx wrangler pages secret put PYRO_ALERT_KEY --project-name pyrobot
   ```
8. Redeploy so the function picks them up: `npm run deploy`.
9. Test: `PYRO_ALERT_KEY=<key> npm run telegram:test` → "PyroBot is connected" shows up in the group.
   Add `-- --fire` to send a sample fire alert.
10. On the laptop running Pyro Connect, start it with the key and the alerts flow automatically:
    `PYRO_ALERT_KEY=<key> npm run pair -- --sim`
