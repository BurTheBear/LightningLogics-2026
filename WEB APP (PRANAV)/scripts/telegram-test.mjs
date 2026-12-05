#!/usr/bin/env node
// Sends a test message to the "PyroBot Alerts" Telegram group.
// Usage:  npm run telegram:test            (test message)
//         npm run telegram:test -- --fire  (sample fire alert)
// Uses the key saved by `npm run telegram:setup`, or PYRO_ALERT_KEY.
import fs from "node:fs";
let saved = {};
try {
  saved = JSON.parse(fs.readFileSync(new URL("../.pyro-telegram.json", import.meta.url), "utf8"));
} catch {
  // no saved config: use env vars
}
const url = process.env.PYRO_TELEGRAM_URL || saved.url || "https://pyrobot.pages.dev/api/telegram-alert";
const key = process.env.PYRO_ALERT_KEY || saved.alertKey;
if (!key) {
  console.error("No alert key. Run `npm run telegram:setup` first (or set PYRO_ALERT_KEY).");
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
