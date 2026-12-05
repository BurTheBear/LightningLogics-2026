# Telegram alerts: PyroBot → "PyroBot Alerts" group

When Pyro finds a fire, lays the blanket, or gets E-stopped, everyone in the
**PyroBot Alerts** Telegram group gets a push notification on their phone.

```
rover / sim ─► Pyro Connect server ─┐
              (team laptop, :8787)  ├─► POST pyrobot.pages.dev/api/telegram-alert ─► Telegram bot ─► group
UNO Q app (on the robot) ───────────┘    (Cloudflare function, holds the bot token)
```

Both senders are on: the Pyro Connect server forwards fire / blanket / clear / E-stop alerts, and the
UNO Q app (`HARDWARE (VIVAN)/uno_q_pyrobot/uno_q_fire_app/python/main.py`, `send_telegram_alert`) sends
"Fire detected" once a fire is confirmed and "E-stop pressed", so alerts arrive even when the web app
talks straight to the robot. Each reads the key from a git-ignored file that `npm run telegram:setup` writes.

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

1. Telegram → message **@BotFather** → `/newbot`, name it **PyroBot**, copy the token.
2. On the team laptop:
   ```bash
   cd "WEB APP (PRANAV)" && npm install && npm run telegram:setup
   ```
   Paste the token (hidden). The script prints a `t.me/...?startgroup` link: open it, pick
   "Create a new group" named **PyroBot Alerts** (or an existing group), and add the team.
   The script finds the group by itself, makes the alert key, puts all 3 secrets on Cloudflare
   (log in if a browser opens), deploys the site, and sends "✅ PyroBot is connected" to the group.

The key is saved in `WEB APP (PRANAV)/.pyro-telegram.json` (git-ignored). The Pyro Connect server
reads it, so alerts just work whenever the server runs on that laptop. Running setup again reuses the same group and key.
Optional: @BotFather → `/setuserpic` → the logo.

- Sample fire alert: `npm run telegram:test -- --fire`
- Already deployed some other way? `npm run telegram:setup -- --no-deploy`
- Another computer running the server: copy `.pyro-telegram.json` to it, or start the server with `PYRO_ALERT_KEY=<key>`.

**By hand instead** (from `WEB APP (PRANAV)/`, after `npx wrangler login`): get the chat id from
`https://api.telegram.org/bot<TOKEN>/getUpdates` (`"chat":{"id":-100…`, keep the minus), then
`npx wrangler pages secret put TELEGRAM_BOT_TOKEN --project-name pyrobot` (same for `TELEGRAM_CHAT_ID`
and `PYRO_ALERT_KEY`), `npm run deploy`, and start the server with `PYRO_ALERT_KEY=<key>`.
