#!/usr/bin/env node
// Sends a test message to the "PyroBot Alerts" Telegram group.
// Usage:  PYRO_ALERT_KEY=<key> npm run telegram:test            (test message)
//         PYRO_ALERT_KEY=<key> npm run telegram:test -- --fire  (sample fire alert)
const url = process.env.PYRO_TELEGRAM_URL || "https://pyrobot.pages.dev/api/telegram-alert";
const key = process.env.PYRO_ALERT_KEY;
if (!key) {
  console.error("Set PYRO_ALERT_KEY first (the same value you gave wrangler).");
  process.exit(1);
}
const body = process.argv.includes("--fire")
  ? {
      alert: {
        level: "fire",
        title: "Fire on the grill",
        confidence: 0.92,
        zone: "grill",
        detail: "Pyro is driving over to lay the blanket.",
        timestamp: new Date().toISOString(),
      },
      simulator: true,
    }
  : { test: true };
const res = await fetch(url, {
  method: "POST",
  headers: { "content-type": "application/json", "x-pyro-alert-key": key },
  body: JSON.stringify(body),
});
console.log(res.status, await res.text());
process.exit(res.ok ? 0 : 1);
