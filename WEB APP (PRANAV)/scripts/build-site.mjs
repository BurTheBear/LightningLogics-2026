// Builds Shreyansh's PyroBot website (./hero-site; Vite) and places it at the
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
// Safety net (so a deploy ALWAYS shows his homepage, even if the server can't build it):
//   1. Build ./hero-site. On success, save the result to ./hero-built (committed to git).
//   2. If the build fails, publish the saved ./hero-built copy instead.
//   3. Only if that is missing too, publish a small stand-in page (never a silent redirect).
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = process.cwd();
// Built from the copy INSIDE this folder (deploys only see this folder). See sync-hero-site.mjs.
const siteDir = path.resolve(here, "hero-site");
const distDir = path.resolve(here, ".site-dist");
const publicDir = path.resolve(here, "public");
const snapshotDir = path.resolve(here, "hero-built"); // last good build, committed to git
const stampFile = path.join(distDir, ".stamp");

if (!fs.existsSync(path.join(siteDir, "index.html"))) {
  console.warn("[site] ./hero-site not found.");
  publishSavedCopy();
} else {
  try {
    buildSite();
    saveSnapshot();
  } catch (err) {
    console.warn("[site] !!! Couldn't build Shreyansh's site on this machine:");
    console.warn(String(err && err.stack ? err.stack : err));
    publishSavedCopy();
  }
}

/** Publish the saved good build (./hero-built); only if that's missing, the stand-in page. */
function publishSavedCopy() {
  if (fs.existsSync(path.join(snapshotDir, "index.html"))) {
    copyDir(snapshotDir, publicDir);
    console.warn("[site] Using the saved copy in ./hero-built. Homepage ready: / , /connect.html , /talk.html");
  } else {
    console.warn("[site] !!! No saved copy either: publishing the stand-in page.");
    writeFallbackHome();
  }
}

/** Mirror the fresh build into ./hero-built so it can be committed and used as a fallback. */
function saveSnapshot() {
  const n = mirror(distDir, snapshotDir);
  console.log(n ? `[site] Saved the build to ./hero-built (${n} file(s) changed): commit it.` : "[site] ./hero-built is already up to date.");
}

/** Copy new/changed files from `from` to `to` and delete files that no longer exist. */
function mirror(from, to) {
  let n = 0;
  fs.mkdirSync(to, { recursive: true });
  const names = new Set(fs.readdirSync(from).filter((f) => f !== ".stamp"));
  for (const name of fs.readdirSync(to)) {
    if (!names.has(name)) {
      fs.rmSync(path.join(to, name), { recursive: true, force: true });
      n++;
    }
  }
  for (const name of names) {
    const s = path.join(from, name);
    const d = path.join(to, name);
    if (fs.statSync(s).isDirectory()) {
      n += mirror(s, d);
    } else if (!fs.existsSync(d) || Buffer.compare(fs.readFileSync(s), fs.readFileSync(d)) !== 0) {
      fs.copyFileSync(s, d);
      n++;
    }
  }
  return n;
}

/** Last resort: a visible stand-in page (no silent redirect, so a problem is obvious). */
function writeFallbackHome() {
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(
    path.join(publicDir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PyroBot</title></head>
<body style="font-family:system-ui,sans-serif;padding:2rem;background:#050608;color:#f3f4f6"><h1>PyroBot</h1><p>The homepage didn't build on this deploy (check the build log for "[site]").</p><p><a style="color:#ff6a1a" href="/dashboard">Open the dashboard</a></p></body></html>`,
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
      // The site doesn't need the robot server's ML model; don't download its GPU binaries on deploys.
      const env = { ...process.env, ONNXRUNTIME_NODE_INSTALL: "skip" };
      execSync("npm ci --no-audit --no-fund", { cwd: siteDir, stdio: "inherit", env });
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
    // (copies that link's classes so it matches each page's own nav style)
    html = html.replace(
      /(<a\b[^>]*class="([^"]*)"[^>]*id="nav-talk-pyro"[^>]*>[\s\S]*?<\/a>|<a\b[^>]*id="nav-talk-pyro"[^>]*class="([^"]*)"[^>]*>[\s\S]*?<\/a>)/,
      (link, _all, before, after) =>
        `${link}\n<a href="/dashboard" class="${(before ?? after ?? "nav-pill").replace(/\b(is-active|header-back-link)\b/g, "").trim()}" id="nav-dashboard">Dashboard</a>`,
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
