// Builds Shreyansh's PyroBot website (./hero-site, a copy of ../TempShreyansh; Vite) and places it at the
// root of this Next.js site, so one deploy serves both:
//   /            → his 3D showcase (index.html)
//   /connect.html, /talk.html → his other pages
//   /dashboard   → Pranav's dashboard (this Next.js app)
//
// His source is never edited. The only change is to the built copy: a "Dashboard"
// link is added to his nav, mobile nav and footer.
//
// Runs automatically before `npm run dev` and `npm run build`. It skips the rebuild
// when nothing in ./hero-site changed since the last run.
//
// Fallback: if his site can't be built (for example on the deploy server), this
// never fails the whole deploy. It logs the error and puts a small homepage at
// "/" that sends people to /dashboard, so the dashboard and Pyro still go live.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = process.cwd();
// Built from the copy INSIDE this folder (deploys only see this folder). See sync-hero-site.mjs.
const siteDir = path.resolve(here, "hero-site");
const distDir = path.resolve(here, ".site-dist");
const publicDir = path.resolve(here, "public");
const stampFile = path.join(distDir, ".stamp");

if (!fs.existsSync(path.join(siteDir, "index.html"))) {
  console.warn("[site] ./hero-site not found — using the fallback homepage.");
  writeFallbackHome();
  process.exit(0);
}

try {
  buildSite();
} catch (err) {
  console.warn("[site] Couldn't build Shreyansh's site — using the fallback homepage so the dashboard still deploys.");
  console.warn(String(err && err.stack ? err.stack : err));
  writeFallbackHome();
}

/** A tiny homepage that sends visitors to the dashboard (only used when his site didn't build). */
function writeFallbackHome() {
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(
    path.join(publicDir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PyroBot</title><meta http-equiv="refresh" content="0; url=/dashboard"></head>
<body style="font-family:system-ui,sans-serif;padding:2rem"><p>Opening the <a href="/dashboard">PyroBot dashboard</a>…</p></body></html>`,
  );
}

/** Newest modification time of the files that affect his build. */
function newestMtime(dir) {
  let newest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", "tests", ".git"].includes(entry.name)) continue;
    const p = path.join(dir, entry.name);
    const t = entry.isDirectory() ? newestMtime(p) : fs.statSync(p).mtimeMs;
    if (t > newest) newest = t;
  }
  return newest;
}

function buildSite() {
  const sourceTime = newestMtime(siteDir);
  const builtTime = fs.existsSync(stampFile) ? Number(fs.readFileSync(stampFile, "utf8")) : 0;

  if (sourceTime > builtTime || !fs.existsSync(path.join(distDir, "index.html"))) {
    if (!fs.existsSync(path.join(siteDir, "node_modules"))) {
      console.log("[site] Installing Shreyansh's site dependencies…");
      execSync("npm ci --no-audit --no-fund", { cwd: siteDir, stdio: "inherit" });
    }
    console.log("[site] Building Shreyansh's site…");
    execSync(`npx vite build --outDir "${distDir}" --emptyOutDir --logLevel warn`, { cwd: siteDir, stdio: "inherit" });
    addDashboardLinks();
    fs.writeFileSync(stampFile, String(sourceTime));
  } else {
    console.log("[site] Shreyansh's site is up to date.");
  }

  // Copy the built site into public/ (these files are git-ignored).
  copyDir(distDir, publicDir);
  console.log("[site] Homepage ready: / , /connect.html , /talk.html");
}

function addDashboardLinks() {
  for (const file of ["index.html", "connect.html", "talk.html"]) {
    const p = path.join(distDir, file);
    if (!fs.existsSync(p)) continue;
    let html = fs.readFileSync(p, "utf8");
    // Desktop nav: after the "Talk to Pyro" pill
    html = html.replace(
      /(<a\b[^>]*id="nav-talk-pyro"[^>]*>[\s\S]*?<\/a>)/,
      '$1\n<a href="/dashboard" class="nav-pill nav-pill--connect" id="nav-dashboard">Dashboard</a>',
    );
    // Mobile nav sheet
    html = html.replace(
      /(<a\b[^>]*id="mobile-nav-talk-pyro"[^>]*>[\s\S]*?<\/a>)/,
      '$1\n<a href="/dashboard" class="mobile-nav-link mobile-nav-link--connect" id="mobile-nav-dashboard">Dashboard</a>',
    );
    // Footer
    html = html.replace(
      /(<a\b[^>]*class="footer-link"[^>]*>Talk to Pyro<\/a>)/,
      '$1\n<a href="/dashboard" class="footer-link">Dashboard</a>',
    );
    fs.writeFileSync(p, html);
  }
}

function copyDir(from, to) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === ".stamp") continue;
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(dest, { recursive: true });
      copyDir(src, dest);
    } else {
      fs.copyFileSync(src, dest);
    }
  }
}
