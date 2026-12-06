#!/usr/bin/env node
/**
 * One-command ElevenLabs voice setup for Pyro chat.
 *   cd "WEB APP (PRANAV)" && npm run voice:setup
 *
 * Before running: make a free account at elevenlabs.io, then
 * Profile → API keys → Create key (Text to Speech access is enough).
 *
 * This script:
 *   1. asks for the key (hidden, never saved to git or to disk)
 *   2. checks it by making a tiny test clip
 *   3. puts it on Cloudflare as ELEVENLABS_API_KEY (wrangler pages secret put)
 *   4. deploys the site so /api/tts starts working
 *   5. checks https://pyrobot.pages.dev/api/tts says "configured"
 */
import readline from "node:readline";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT = process.env.PYRO_PAGES_PROJECT || "pyrobot";
const TTS_URL = process.env.PYRO_TTS_URL || `https://${PROJECT}.pages.dev/api/tts`;
const args = new Set(process.argv.slice(2));
const say = (m = "") => console.log(m);
const fail = (m) => {
  console.error(`\n❌ ${m}`);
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
    rl.question(question, (a) => {
      rl.close();
      say();
      resolve(a.trim());
    });
  });
}

say("🔊 Pyro voice setup (ElevenLabs)\n");
const key = process.env.ELEVENLABS_API_KEY || (await askHidden("Paste your ElevenLabs API key: "));
if (key.length < 20) fail("That doesn't look like an ElevenLabs API key.");

say("🎙  Checking the key with a tiny test clip...");
const test = await fetch("https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL?output_format=mp3_22050_32", {
  method: "POST",
  headers: { "xi-api-key": key, "content-type": "application/json" },
  body: JSON.stringify({ text: "Hi, I'm Pyro.", model_id: "eleven_flash_v2_5" }),
}).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
if (!test.ok) fail(`ElevenLabs refused the key (${test.status}): ${(await test.text()).slice(0, 200)}`);
say("✅ Key works");

say("\n☁️  Cloudflare: if a browser opens, log in (one time).");
const put = spawnSync("npx", ["wrangler", "pages", "secret", "put", "ELEVENLABS_API_KEY", "--project-name", PROJECT], {
  shell: process.platform === "win32", // Windows runs npx.cmd, which needs a shell
  cwd: ROOT,
  input: key,
  encoding: "utf8",
  stdio: ["pipe", "inherit", "inherit"],
});
if (put.status !== 0) fail(`Couldn't set the secret. If the Pages project "${PROJECT}" doesn't exist yet, run \`npm run deploy\` once, then run this again.`);

if (!args.has("--no-deploy")) {
  say("\n🚀 Deploying so the voice goes live (a few minutes)...");
  const r = spawnSync("npm", ["run", "deploy"], { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) fail("Deploy failed. Fix the build error above, then run `npm run deploy`.");
}

let configured = false;
for (let i = 0; i < 6 && !configured; i++) {
  const r = await fetch(TTS_URL).then((x) => x.json()).catch(() => ({}));
  configured = Boolean(r.configured);
  if (!configured) await new Promise((res) => setTimeout(res, 10_000));
}
if (!configured) fail(`${TTS_URL} doesn't say "configured" yet. Wait a minute and open it in a browser.`);
say(`\n🎉 Done! Pyro now talks with ElevenLabs on the dashboard. Open Pyro chat → Voice to pick Sarah, Jessica, Brian or Charlie.`);
