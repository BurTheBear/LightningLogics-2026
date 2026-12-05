#!/usr/bin/env node
/**
 * One-command Telegram alerts setup for PyroBot.
 *   cd "WEB APP (PRANAV)" && npm run telegram:setup
 *
 * Before running: make the bot with @BotFather, make the "PyroBot Alerts"
 * group, add the bot, and send any message in the group.
 *
 * This script:
 *   1. asks for the bot token (hidden, never saved to git)
 *   2. finds the group's chat id by itself (getUpdates)
 *   3. makes a random PYRO_ALERT_KEY
 *   4. puts all 3 secrets on Cloudflare (wrangler pages secret put)
 *   5. deploys the site so the secrets take effect
 *   6. sends a test message to the group through the live site
 *   7. saves the alert key in .pyro-telegram.json (git-ignored) so the
 *      Pyro Connect server and `npm run telegram:test` use it automatically
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_FILE = path.join(ROOT, ".pyro-telegram.json");
const PROJECT = process.env.PYRO_PAGES_PROJECT || "pyrobot";
const ALERT_URL = process.env.PYRO_TELEGRAM_URL || `https://${PROJECT}.pages.dev/api/telegram-alert`;
const GROUP_NAME = "PyroBot Alerts";
const args = new Set(process.argv.slice(2));

const say = (msg = "") => console.log(msg);
const fail = (msg) => {
  console.error(`\n❌ ${msg}`);
  process.exit(1);
};

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const write = rl._writeToOutput?.bind(rl);
    rl._writeToOutput = (s) => {
      if (s.includes(question) || !write) write?.(s);
      else write("*".repeat(s.length));
    };
    rl.question(question, (answer) => {
      rl.close();
      say();
      resolve(answer.trim());
    });
  });
}

async function telegram(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(data.description || `Telegram ${method} failed (${res.status})`);
  return data.result;
}

function findGroups(updates) {
  const groups = new Map();
  for (const u of updates) {
    const msg = u.message || u.edited_message || u.channel_post || u.my_chat_member;
    const chat = msg?.chat;
    if (chat && (chat.type === "group" || chat.type === "supergroup")) groups.set(chat.id, chat.title || "");
  }
  return [...groups].map(([id, title]) => ({ id, title }));
}

async function findChatId(token) {
  // A webhook blocks getUpdates; this bot is send-only, so remove any.
  await telegram(token, "deleteWebhook").catch(() => {});
  const deadline = Date.now() + 3 * 60_000;
  let warned = false;
  while (Date.now() < deadline) {
    const groups = findGroups(await telegram(token, "getUpdates", { timeout: 20 }));
    // A group upgraded to a supergroup gets a new id; the -100… one is current.
    groups.sort((a, b) => String(b.id).length - String(a.id).length);
    const named = groups.find((g) => g.title.toLowerCase() === GROUP_NAME.toLowerCase());
    const pick = named || (groups.length === 1 ? groups[0] : null);
    if (pick) return pick;
    if (groups.length > 1) {
      fail(`The bot is in several groups (${groups.map((g) => g.title).join(", ")}). Name yours "${GROUP_NAME}" and run again.`);
    }
    if (!warned) {
      say(`⏳ Waiting for a message in the "${GROUP_NAME}" group (up to 3 min)...`);
      say("   Send any message there now. If nothing happens, in @BotFather send");
      say("   /setprivacy → your bot → Disable, then send another message.");
      warned = true;
    }
  }
  fail(`Never saw a message in a group. Check the bot is in "${GROUP_NAME}", then run again.`);
}

function wrangler(wranglerArgs, input) {
  const r = spawnSync("npx", ["wrangler", ...wranglerArgs], {
    cwd: ROOT,
    input,
    encoding: "utf8",
    stdio: [input === undefined ? "inherit" : "pipe", "inherit", "inherit"],
  });
  return r.status === 0;
}

function putSecret(name, value) {
  say(`🔐 Setting ${name} on Cloudflare...`);
  return wrangler(["pages", "secret", "put", name, "--project-name", PROJECT], value);
}

async function sendTest(key) {
  const res = await fetch(ALERT_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "x-pyro-alert-key": key },
    body: JSON.stringify({ test: true }),
  });
  return { status: res.status, text: await res.text() };
}

// ---------------------------------------------------------------------------
say("🔥 PyroBot Telegram alerts setup\n");

const token = process.env.TELEGRAM_BOT_TOKEN || (await askHidden("Paste the bot token from @BotFather: "));
if (!/^\d+:[\w-]{30,}$/.test(token)) fail("That doesn't look like a BotFather token (it looks like 123456789:ABC...).");

const me = await telegram(token, "getMe").catch((e) => fail(`Telegram rejected the token: ${e.message}`));
say(`✅ Token works: @${me.username}`);

const group = await findChatId(token);
say(`✅ Found group "${group.title}" (chat id ${group.id})`);

await telegram(token, "setMyDescription", {
  description: "PyroBot, the kitchen safety robot. Posts fire, blanket and E-stop alerts to your team.",
}).catch(() => {});
await telegram(token, "setMyShortDescription", { short_description: "Kitchen fire alerts from PyroBot" }).catch(() => {});

const saved = fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")) : {};
const alertKey = saved.alertKey || crypto.randomBytes(24).toString("hex");
fs.writeFileSync(CONFIG_FILE, JSON.stringify({ alertKey, url: ALERT_URL, chatId: group.id }, null, 2) + "\n", { mode: 0o600 });
say(`✅ Alert key saved in .pyro-telegram.json (git-ignored)`);

say("\n☁️  Cloudflare: if a browser opens, log in (one time).");
if (!wrangler(["whoami"])) fail("wrangler isn't working. Run `npm install` in this folder, then `npx wrangler login`.");
for (const [name, value] of [
  ["TELEGRAM_BOT_TOKEN", token],
  ["TELEGRAM_CHAT_ID", String(group.id)],
  ["PYRO_ALERT_KEY", alertKey],
]) {
  if (!putSecret(name, value)) {
    fail(`Couldn't set ${name}. If the Pages project "${PROJECT}" doesn't exist yet, run \`npm run deploy\` once, then run this again.`);
  }
}

if (!args.has("--no-deploy")) {
  say("\n🚀 Deploying the site so the secrets take effect (a few minutes)...");
  const r = spawnSync("npm", ["run", "deploy"], { cwd: ROOT, stdio: "inherit" });
  if (r.status !== 0) fail("Deploy failed. Fix the build error above, then run `npm run deploy` and `npm run telegram:test`.");
}

say("\n📨 Sending a test message through the live site...");
let result = { status: 0, text: "" };
for (let i = 0; i < 6; i++) {
  result = await sendTest(alertKey).catch((e) => ({ status: 0, text: e.message }));
  if (result.status === 200) break;
  await new Promise((r) => setTimeout(r, 10_000)); // new deploys can take a moment
}
if (result.status !== 200) {
  fail(`Test didn't go through (${result.status} ${result.text.slice(0, 200)}). Try \`npm run telegram:test\` in a minute.`);
}

say(`\n🎉 Done! Check "${group.title}" in Telegram for the test message.`);
say("   Alerts now send automatically whenever the Pyro Connect server runs on this computer");
say('   (it reads .pyro-telegram.json). Sample fire alert: npm run telegram:test -- --fire');
say("   Last manual step: @BotFather → /setuserpic → your bot → send the PyroBot logo.");
