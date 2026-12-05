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
PyroBot is fire/smoke only (no spills), so there are no spill alerts.

## API

`POST /api/telegram-alert` with header `x-pyro-alert-key: <PYRO_ALERT_KEY>`

```json
{ "alert": { "level": "fire", "title": "Fire on the grill", "confidence": 0.92, "zone": "grill", "detail": "…" }, "simulator": false }
```
or `{ "test": true }` for a test message. Replies `{ "ok": true, "sent": true }`.
Errors: `401` wrong key, `503` secrets not set, `502` Telegram refused (bad token / chat id).

Files: formatter `formatAlert.mjs` (this folder) · function `WEB APP (PRANAV)/functions/api/telegram-alert.js` ·
server hook `forwardAlertToTelegram` in `hero-site/server/index.mjs` · setup `scripts/telegram-setup.mjs` · test `scripts/telegram-test.mjs`.

## One-time setup (~10 min)

**In Telegram (on your phone):**
1. Message **@BotFather** → `/newbot`, name it **PyroBot**. Copy the token. Don't paste it in chat or git.
2. BotFather → `/setuserpic` → PyroBot → send the logo.
3. BotFather → `/setprivacy` → PyroBot → **Disable** (so the setup can find the group).
4. Make a group **PyroBot Alerts**, add the team and the bot, and send any message in it.

**On the team laptop (one command):**
```bash
cd "WEB APP (PRANAV)"
npm install
npm run telegram:setup
```
Paste the token when asked (it's hidden). The script then finds the group's chat id by itself,
makes the alert key, puts all 3 secrets on Cloudflare (log in if a browser opens), deploys the site,
and sends a test message to the group. The key is saved in `WEB APP (PRANAV)/.pyro-telegram.json`
(git-ignored); the Pyro Connect server reads it, so after this, alerts just work whenever the server runs
on that laptop (e.g. `cd hero-site && npm run pair -- --sim`).

- Sample fire alert: `npm run telegram:test -- --fire`
- Already deployed some other way? `npm run telegram:setup -- --no-deploy`
- Another computer running the server: copy `.pyro-telegram.json` to it, or start the server with `PYRO_ALERT_KEY=<key>`.

**By hand instead** (from `WEB APP (PRANAV)/`, after `npx wrangler login`): get the chat id from
`https://api.telegram.org/bot<TOKEN>/getUpdates` (`"chat":{"id":-100…`, keep the minus), then
`npx wrangler pages secret put TELEGRAM_BOT_TOKEN --project-name pyrobot` (same for `TELEGRAM_CHAT_ID`
and `PYRO_ALERT_KEY`), `npm run deploy`, and start the server with `PYRO_ALERT_KEY=<key>`.
