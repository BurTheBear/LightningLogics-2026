#!/usr/bin/env node
/**
 * One-command Telegram alerts setup for PyroBot.
 *   cd "WEB APP (PRANAV)" && npm run telegram:setup
 *
 * Before running: make the bot with @BotFather (/newbot) and copy its token.
 * The script gives you a link that adds the bot to your team's group.
 *
 * This script:
 *   1. asks for the bot token (hidden, never saved to git)
 *   2. adds the bot to a group via a link and finds the chat id by itself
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

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** Keeps track of the groups the bot is in, from every kind of update. */
function trackGroups(groups, updates) {
  for (const u of updates) {
    const member = u.my_chat_member;
    const msg = u.message || u.edited_message;
    const chat = member?.chat || msg?.chat;
    if (!chat || (chat.type !== "group" && chat.type !== "supergroup")) continue;
    if (member && ["left", "kicked"].includes(member.new_chat_member?.status)) {
      groups.delete(chat.id); // bot was removed
      continue;
    }
    if (msg?.migrate_to_chat_id) {
      // group became a supergroup: it has a new id from now on
      groups.delete(chat.id);
      groups.set(msg.migrate_to_chat_id, chat.title || "");
      continue;
    }
    if (msg?.migrate_from_chat_id) groups.delete(msg.migrate_from_chat_id);
    groups.set(chat.id, chat.title || "");
  }
}

async function findChatId(token, botUsername) {
  // Manual way: set TELEGRAM_CHAT_ID (from https://api.telegram.org/bot<TOKEN>/getUpdates, "chat":{"id":-100...}).
  if (process.env.TELEGRAM_CHAT_ID) return { id: Number(process.env.TELEGRAM_CHAT_ID), title: GROUP_NAME };
  // A webhook blocks getUpdates; this bot is send-only, so remove any.
  await telegram(token, "deleteWebhook").catch(() => {});
  const groups = new Map();
  let offset = 0;
  let shownLink = false;
  const deadline = Date.now() + 10 * 60_000;
  while (Date.now() < deadline) {
    const updates = await telegram(token, "getUpdates", { timeout: shownLink ? 20 : 1, offset });
    if (updates.length) offset = updates[updates.length - 1].update_id + 1;
    trackGroups(groups, updates);

    const list = [...groups].map(([id, title]) => ({ id, title }));
    if (list.length === 1) return list[0];
    if (list.length > 1) {
      const named = list.filter((g) => g.title.toLowerCase() === GROUP_NAME.toLowerCase());
      if (named.length === 1) return named[0];
      say("The bot is in more than one group:");
      list.forEach((g, i) => say(`  ${i + 1}. ${g.title} (${g.id})`));
      const n = Number(await ask("Which one gets the alerts? Type its number: "));
      if (list[n - 1]) return list[n - 1];
      fail("That number isn't on the list. Run again.");
    }
    if (!shownLink) {
      say("\n👉 Add the bot to your team's group. Open this link on your phone or computer:");
      say(`\n     https://t.me/${botUsername}?startgroup=pyro\n`);
      say(`   Pick "Create a new group" (name it "${GROUP_NAME}") or an existing group, then add your team.`);
      say(`   Already added it? In that group, send: /start@${botUsername}  (bots ignore normal messages)`);
      say("⏳ Waiting for the bot to join (up to 10 min)... Don't click inside this window: on Windows that pauses the script (press Enter if it did).");
      shownLink = true;
    }
  }
  fail(`The bot never joined a group. Run \`npm run telegram:setup\` again and open the link.`);
}

function wrangler(wranglerArgs, input) {
  const r = spawnSync("npx", ["wrangler", ...wranglerArgs], {
    shell: process.platform === "win32", // Windows runs npx.cmd, which needs a shell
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

const saved = fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")) : {};
// Re-running? Reuse the group from last time if the bot is still in it.
const savedChat = saved.chatId ? await telegram(token, "getChat", { chat_id: saved.chatId }).catch(() => null) : null;
const group = savedChat
  ? { id: savedChat.id, title: savedChat.title || "" }
  : await findChatId(token, me.username);
say(`✅ Found group "${group.title}" (chat id ${group.id})`);

await telegram(token, "setMyDescription", {
  description: "PyroBot, the kitchen safety robot. Posts fire, blanket and E-stop alerts to your team.",
}).catch(() => {});
await telegram(token, "setMyShortDescription", { short_description: "Kitchen fire alerts from PyroBot" }).catch(() => {});

const alertKey = saved.alertKey || crypto.randomBytes(24).toString("hex");
fs.writeFileSync(CONFIG_FILE, JSON.stringify({ alertKey, url: ALERT_URL, chatId: group.id }, null, 2) + "\n", { mode: 0o600 });
say(`✅ Alert key saved in .pyro-telegram.json (git-ignored)`);
// The robot (UNO Q app) sends its own fire alerts too: give it the same key.
const ROBOT_CONFIG = path.join(ROOT, "..", "HARDWARE (VIVAN)", "uno_q_pyrobot", "uno_q_fire_app", "python", "pyro_telegram.json");
if (fs.existsSync(path.dirname(ROBOT_CONFIG))) {
  fs.writeFileSync(ROBOT_CONFIG, JSON.stringify({ alertKey, url: ALERT_URL }, null, 2) + "\n", { mode: 0o600 });
  say("✅ Robot app gets the key too (uno_q_fire_app/python/pyro_telegram.json, git-ignored)");
}

say("\n☁️  Cloudflare: if a browser opens, log in (one time).");
const who = spawnSync("npx", ["wrangler", "whoami"], { cwd: ROOT, encoding: "utf8", shell: process.platform === "win32" });
if (who.status !== 0 && !who.stdout) fail("wrangler isn't working. Run `npm install` in this folder, then `npx wrangler login`.");
if (/not authenticated/i.test(`${who.stdout}${who.stderr}`)) {
  say("🔑 Not logged in to Cloudflare yet: a browser will open, log in and click Allow.");
  if (!wrangler(["login"])) fail("Cloudflare login didn't finish. Run `npx wrangler login`, then run this again.");
}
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
  const r = spawnSync("npm", ["run", "deploy"], { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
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
say("   Re-upload the UNO Q app (Arduino App Lab) so the robot itself sends fire alerts too.");
say("   Optional: @BotFather → /setuserpic → your bot → send the PyroBot logo.");
