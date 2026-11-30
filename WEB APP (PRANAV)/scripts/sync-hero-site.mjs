// Copies Shreyansh's website (../TempShreyansh) into ./hero-site so it lives INSIDE
// the web app folder. Deploys (Vercel / Cloudflare Pages) build only this folder, so
// they can't see ../TempShreyansh — they build ./hero-site instead.
//
// Runs before `npm run dev` / `npm run build`. If ../TempShreyansh isn't there (a deploy
// server), it does nothing and the committed copy in ./hero-site is used.
//
// Edit his site in ../TempShreyansh, never in ./hero-site (it gets overwritten).
import fs from "node:fs";
import path from "node:path";

const here = process.cwd();
const from = path.resolve(here, "..", "TempShreyansh");
const to = path.resolve(here, "hero-site");

// Only what the Vite build needs (no tests, server, scripts or node_modules)
const FILES = ["index.html", "connect.html", "talk.html", "package.json", "package-lock.json", "vite.config.ts", "tsconfig.json", ".gitignore"];
const DIRS = ["src", "public"];

if (!fs.existsSync(path.join(from, "index.html"))) {
  console.log(`[hero-site] ../TempShreyansh not found: using the copy in ./hero-site${fs.existsSync(to) ? "" : " (MISSING!)"}.`);
  process.exit(0);
}

fs.mkdirSync(to, { recursive: true });
let changed = 0;

for (const f of FILES) changed += copyFile(path.join(from, f), path.join(to, f));
for (const d of DIRS) changed += syncDir(path.join(from, d), path.join(to, d));

console.log(changed ? `[hero-site] Updated ${changed} file(s) from ../TempShreyansh.` : "[hero-site] Already up to date.");

function copyFile(src, dest) {
  if (!fs.existsSync(src)) return 0;
  const a = fs.readFileSync(src);
  if (fs.existsSync(dest) && Buffer.compare(a, fs.readFileSync(dest)) === 0) return 0;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, a);
  return 1;
}

/** Mirror a folder: copy new/changed files and delete ones that no longer exist. */
function syncDir(src, dest) {
  let n = 0;
  fs.mkdirSync(dest, { recursive: true });
  const names = new Set(fs.readdirSync(src));
  for (const name of fs.readdirSync(dest)) {
    if (!names.has(name)) {
      fs.rmSync(path.join(dest, name), { recursive: true, force: true });
      n++;
    }
  }
  for (const name of names) {
    const s = path.join(src, name);
    const d = path.join(dest, name);
    n += fs.statSync(s).isDirectory() ? syncDir(s, d) : copyFile(s, d);
  }
  return n;
}
