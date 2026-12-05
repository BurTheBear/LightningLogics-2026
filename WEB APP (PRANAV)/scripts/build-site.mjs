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
import { fileURLToPath } from "node:url";

const here = process.cwd();
const scriptFile = fileURLToPath(import.meta.url);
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
    addDashboardLinks(publicDir);
    addSimulatorEmbed(publicDir);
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
  const sourceTime = Math.max(newestMtime(siteDir), fs.statSync(scriptFile).mtimeMs);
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
    addDashboardLinks(distDir);
    addSimulatorEmbed(distDir);
    fs.writeFileSync(stampFile, String(sourceTime));
  } else {
    // Idempotent safety pass in case distDir came from an earlier build without the embed.
    addDashboardLinks(distDir);
    addSimulatorEmbed(distDir);
    console.log("[site] Shreyansh's site is up to date.");
  }

  // Copy the built site into public/ (these files are git-ignored).
  copyDir(distDir, publicDir);
  console.log("[site] Homepage ready: / , /connect.html , /talk.html");
}

function addDashboardLinks(targetDir = distDir) {
  for (const file of ["index.html", "connect.html", "talk.html"]) {
    const p = path.join(targetDir, file);
    if (!fs.existsSync(p)) continue;
    let html = fs.readFileSync(p, "utf8");
    const original = html;

    // Desktop nav: after the "Talk to Pyro" pill (skip if Dashboard link already present)
    if (!html.includes('id="nav-dashboard"') && !html.includes('id="nav-dashboard-cta"')) {
      const next = html.replace(
        /(<a\b[^>]*class="([^"]*)"[^>]*id="nav-talk-pyro"[^>]*>[\s\S]*?<\/a>|<a\b[^>]*id="nav-talk-pyro"[^>]*class="([^"]*)"[^>]*>[\s\S]*?<\/a>)/,
        (link, _all, before, after) =>
          `${link}\n<a href="/dashboard" class="${(before ?? after ?? "nav-pill").replace(/\b(is-active|header-back-link)\b/g, "").trim()}" id="nav-dashboard">Dashboard</a>`,
      );
      if (next !== html) {
        html = next;
      } else {
        // Fallback for pages like talk.html whose "Talk to Pyro" nav link has no id="nav-talk-pyro"
        html = html.replace(
          /(<a\b[^>]*class="([^"]*\btalk-nav-link\b[^"]*)"[^>]*>[\s\S]*?Talk to Pyro[\s\S]*?<\/a>)/,
          (link, _all, cls) =>
            `${link}\n<a href="/dashboard" class="${cls.replace(/\b(is-active|header-back-link)\b/g, "").trim()}" id="nav-dashboard">Dashboard</a>`,
        );
      }
    }

    // Mobile nav sheet (idempotent)
    if (!html.includes('id="mobile-nav-dashboard"')) {
      const next = html.replace(
        /(<a\b[^>]*id="mobile-nav-talk-pyro"[^>]*>[\s\S]*?<\/a>)/,
        '$1\n<a href="/dashboard" class="mobile-nav-link mobile-nav-link--connect" id="mobile-nav-dashboard" data-close-mobile-nav="true">Dashboard</a>',
      );
      if (next !== html) {
        html = next;
      } else {
        html = html.replace(
          /(<nav\b[^>]*class="[^"]*\bmobile-nav-links\b[^"]*"[^>]*>[\s\S]*?)(<\/nav>)/,
          '$1\n<a href="/dashboard" class="mobile-nav-link mobile-nav-link--connect" id="mobile-nav-dashboard" data-close-mobile-nav="true">Dashboard</a>\n$2',
        );
      }
    }

    // Footer (idempotent)
    if (!/<a\b[^>]*href="\/dashboard"[^>]*class="footer-link"|<a\b[^>]*class="footer-link"[^>]*href="\/dashboard"/.test(html)) {
      html = html.replace(
        /(<a\b[^>]*class="footer-link"[^>]*>Talk to Pyro<\/a>)/,
        '$1\n<a href="/dashboard" class="footer-link">Dashboard</a>',
      );
    }

    if (html !== original) fs.writeFileSync(p, html);
  }
}

function addSimulatorEmbed(targetDir = distDir) {
  for (const file of ["index.html", "connect.html", "talk.html"]) {
    const p = path.join(targetDir, file);
    if (!fs.existsSync(p)) continue;
    let html = fs.readFileSync(p, "utf8");
    const original = html;
    const simHref = file === "index.html" ? "#physics-simulator" : "/dashboard/simulator";

    // Desktop nav: right next to #nav-dashboard (or #nav-dashboard-cta on current index.html)
    if (!html.includes('id="nav-simulator"')) {
      const afterDash = html.replace(
        /(<a\b[^>]*class="([^"]*)"[^>]*id="nav-dashboard"[^>]*>[\s\S]*?<\/a>|<a\b[^>]*id="nav-dashboard"[^>]*class="([^"]*)"[^>]*>[\s\S]*?<\/a>)/,
        (link, _all, before, after) =>
          `${link}\n<a href="${simHref}" class="${(before ?? after ?? "nav-pill").replace(/\b(is-active|header-back-link)\b/g, "").trim()}" id="nav-simulator">Simulator</a>`,
      );
      if (afterDash !== html) {
        html = afterDash;
      } else {
        const nextToCta = html.replace(
          /(<a\b[^>]*id="nav-dashboard-cta"[^>]*>[\s\S]*?<\/a>)/,
          (link) =>
            `<a href="${simHref}" class="nav-btn nav-btn--simulator cta-pill" id="nav-simulator">Simulator</a>\n${link}`,
        );
        if (nextToCta !== html) {
          html = nextToCta;
        } else {
          html = html.replace(
            /(<nav\b[^>]*class="[^"]*\bchapter-nav\b[^"]*"[^>]*>[\s\S]*?)(<\/nav>)/,
            `$1\n<a href="${simHref}" class="nav-pill" id="nav-simulator">Simulator</a>\n$2`,
          );
        }
      }
    }

    // Mobile nav sheet: right next to #mobile-nav-dashboard
    if (!html.includes('id="mobile-nav-simulator"')) {
      html = html.replace(
        /(<a\b[^>]*id="mobile-nav-dashboard"[^>]*>[\s\S]*?<\/a>)/,
        `$1\n<a href="${simHref}" class="mobile-nav-link mobile-nav-link--connect" id="mobile-nav-simulator" data-close-mobile-nav="true">Simulator</a>`,
      );
    }

    // Footer: right next to the Dashboard footer link
    if (!/<a\b[^>]*href="\/dashboard\/simulator"[^>]*class="footer-link"|<a\b[^>]*class="footer-link"[^>]*href="\/dashboard\/simulator"/.test(html)) {
      html = html.replace(
        /(<a\b[^>]*href="\/dashboard"[^>]*class="footer-link"[^>]*>Dashboard<\/a>|<a\b[^>]*class="footer-link"[^>]*href="\/dashboard"[^>]*>Dashboard<\/a>)/,
        '$1\n<a href="/dashboard/simulator" class="footer-link">Physics Simulator</a>',
      );
    }

    // Embedded Interactive Physics Simulator Section on index.html (right before </main>)
    if (file === "index.html" && !html.includes('id="physics-simulator"')) {
      html = html.replace("</main>", () => `${getSimulatorSectionHtml()}\n</main>`);
    }

    if (html !== original) fs.writeFileSync(p, html);
  }
}

function getSimulatorSectionHtml() {
  return `
<section id="physics-simulator" class="pyro-sim-section" data-theme="dark" aria-labelledby="pyro-sim-heading">
  <style>
    /* Matching pill link injected next to #nav-dashboard-cta on desktop */
    #nav-simulator.nav-btn--simulator {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 40px;
      padding: 0 16px;
      border-radius: 9999px;
      border: 1px solid rgba(2, 151, 222, 0.44);
      background: linear-gradient(180deg, rgba(2, 151, 222, 0.18) 0%, rgba(12, 16, 21, 0.86) 100%);
      color: #f5f5f7;
      font-size: 0.875rem;
      font-weight: 600;
      letter-spacing: -0.01em;
      text-decoration: none;
      white-space: nowrap;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 8px 22px -10px rgba(2, 151, 222, 0.55);
      transition: border-color 180ms ease, background-color 180ms ease, transform 120ms ease, box-shadow 180ms ease;
    }
    #nav-simulator.nav-btn--simulator::before {
      content: "";
      width: 6px;
      height: 6px;
      border-radius: 9999px;
      background: #0297de;
      box-shadow: 0 0 0 2px rgba(2, 151, 222, 0.28);
      flex-shrink: 0;
    }
    #nav-simulator.nav-btn--simulator:hover,
    #nav-simulator.nav-btn--simulator:focus-visible {
      border-color: rgba(2, 151, 222, 0.8);
      background: linear-gradient(180deg, rgba(2, 151, 222, 0.28) 0%, rgba(16, 22, 30, 0.92) 100%);
      color: #ffffff;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.26), 0 10px 26px -8px rgba(2, 151, 222, 0.68);
    }
    #nav-simulator.nav-btn--simulator:active {
      transform: translate3d(0, 1px, 0);
    }
    @media (max-width: 720px) {
      #nav-simulator.nav-btn--simulator {
        display: none;
      }
    }

    /* Embedded Obsidian Physics Simulator Section */
    .pyro-sim-section {
      position: relative;
      z-index: 20;
      width: 100%;
      scroll-margin-top: 5.5rem;
      background:
        radial-gradient(62% 48% at 14% 0%, rgba(2, 151, 222, 0.10), transparent 70%),
        radial-gradient(50% 42% at 88% 6%, rgba(252, 115, 77, 0.08), transparent 72%),
        #050608;
      border-top: 1px solid rgba(255, 255, 255, 0.10);
      color: #f5f5f7;
      font-family: var(--font-body, "Archivo", system-ui, -apple-system, sans-serif);
      padding: clamp(3.75rem, 6.5vw, 5.5rem) var(--page-gutter, clamp(1.25rem, 3.2vw, 3rem)) clamp(3.5rem, 6vw, 5rem);
    }
    .pyro-sim-inner {
      max-width: 1440px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }
    .pyro-sim-header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 1.25rem 2rem;
    }
    .pyro-sim-copy {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      max-width: 46rem;
    }
    .pyro-sim-eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      width: fit-content;
      padding: 0.3125rem 0.75rem;
      border-radius: 9999px;
      border: 1px solid rgba(2, 151, 222, 0.34);
      background: rgba(2, 151, 222, 0.10);
      color: #7cd4ff;
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .pyro-sim-eyebrow-dot {
      width: 7px;
      height: 7px;
      border-radius: 9999px;
      background: #fc734d;
      box-shadow: 0 0 10px rgba(252, 115, 77, 0.8);
    }
    .pyro-sim-title {
      margin: 0;
      font-size: clamp(1.75rem, 3vw, 2.5rem);
      font-weight: 800;
      font-stretch: 112%;
      letter-spacing: -0.028em;
      line-height: 1.08;
      color: #f5f5f7;
    }
    .pyro-sim-subtitle {
      margin: 0;
      font-size: 0.98rem;
      line-height: 1.55;
      color: #a1a8ae;
      max-width: 62ch;
    }
    .pyro-sim-subtitle strong {
      color: #f5f5f7;
      font-weight: 600;
    }
    .pyro-sim-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem 1rem;
      padding: 0.625rem 0.75rem;
      border-radius: 16px;
      border: 1px solid rgba(255, 255, 255, 0.10);
      background: rgba(12, 16, 21, 0.88);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
    }
    .pyro-sim-tabs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem;
    }
    .pyro-sim-tab {
      appearance: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.5rem 0.9rem;
      border-radius: 9999px;
      border: 1px solid transparent;
      background: transparent;
      color: #a1a8ae;
      font-family: inherit;
      font-size: 0.84rem;
      font-weight: 600;
      letter-spacing: -0.01em;
      transition: color 160ms ease, background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
    }
    .pyro-sim-tab:hover,
    .pyro-sim-tab:focus-visible {
      color: #f5f5f7;
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.12);
      outline: none;
    }
    .pyro-sim-tab.is-active {
      color: #ffffff;
      background: linear-gradient(180deg, rgba(2, 151, 222, 0.24) 0%, rgba(2, 151, 222, 0.12) 100%);
      border-color: rgba(2, 151, 222, 0.52);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 6px 18px -10px rgba(2, 151, 222, 0.7);
    }
    .pyro-sim-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .pyro-sim-status {
      display: inline-flex;
      align-items: center;
      gap: 0.42rem;
      padding: 0.42rem 0.72rem;
      border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.10);
      background: rgba(255, 255, 255, 0.03);
      color: #a1a8ae;
      font-size: 0.76rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .pyro-sim-status-dot {
      width: 6px;
      height: 6px;
      border-radius: 9999px;
      background: #6b7280;
    }
    .pyro-sim-status[data-state="active"] {
      color: #c9f2e1;
      border-color: rgba(61, 190, 139, 0.34);
      background: rgba(61, 190, 139, 0.10);
    }
    .pyro-sim-status[data-state="active"] .pyro-sim-status-dot {
      background: #3dbe8b;
      box-shadow: 0 0 8px rgba(61, 190, 139, 0.75);
    }
    .pyro-sim-status[data-state="paused"] {
      color: #ffd8b0;
      border-color: rgba(252, 115, 77, 0.32);
      background: rgba(252, 115, 77, 0.10);
    }
    .pyro-sim-status[data-state="paused"] .pyro-sim-status-dot {
      background: #fc734d;
    }
    .pyro-sim-btn {
      appearance: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      height: 36px;
      padding: 0 0.9rem;
      border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.05);
      color: #f5f5f7;
      font-family: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      transition: border-color 160ms ease, background-color 160ms ease, transform 120ms ease, box-shadow 160ms ease;
    }
    .pyro-sim-btn:hover,
    .pyro-sim-btn:focus-visible {
      border-color: rgba(255, 255, 255, 0.28);
      background: rgba(255, 255, 255, 0.10);
      outline: none;
    }
    .pyro-sim-btn:active {
      transform: translate3d(0, 1px, 0);
    }
    .pyro-sim-btn--accent {
      border-color: rgba(255, 220, 194, 0.36);
      background: linear-gradient(135deg, #ffb45e 0%, #fc734d 54%, #e8452c 100%);
      color: #02070a;
      font-weight: 700;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42), 0 8px 22px -10px rgba(252, 115, 77, 0.65);
    }
    .pyro-sim-btn--accent:hover,
    .pyro-sim-btn--accent:focus-visible {
      border-color: rgba(255, 236, 218, 0.56);
      background: linear-gradient(135deg, #ffc175 0%, #ff8360 54%, #f05036 100%);
      color: #02070a;
    }
    .pyro-sim-frame {
      position: relative;
      width: 100%;
      height: min(760px, 82vh);
      min-height: 540px;
      border-radius: 24px;
      overflow: hidden;
      background: #0c1015;
      border: 1px solid rgba(255, 255, 255, 0.10);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.12),
        0 32px 84px -24px rgba(0, 0, 0, 0.88),
        0 0 0 1px rgba(2, 151, 222, 0.08);
    }
    .pyro-sim-frame:fullscreen {
      border-radius: 0;
      height: 100vh;
      min-height: 100vh;
      border: 0;
    }
    #pyro-home-sim-iframe {
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
      background: #0c1015;
    }
    .pyro-sim-standby {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1rem;
      padding: 2rem;
      text-align: center;
      background:
        radial-gradient(56% 52% at 50% 38%, rgba(2, 151, 222, 0.16), transparent 72%),
        radial-gradient(42% 40% at 52% 66%, rgba(252, 115, 77, 0.12), transparent 72%),
        #0c1015;
      transition: opacity 260ms ease, visibility 260ms ease;
    }
    .pyro-sim-standby.is-hidden {
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }
    .pyro-sim-standby-badge {
      padding: 0.35rem 0.78rem;
      border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(5, 6, 8, 0.72);
      color: #a1a8ae;
      font-size: 0.76rem;
      font-weight: 600;
      letter-spacing: 0.03em;
    }
    .pyro-sim-standby h3 {
      margin: 0;
      font-size: clamp(1.25rem, 2.2vw, 1.65rem);
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #f5f5f7;
    }
    .pyro-sim-standby p {
      margin: 0;
      max-width: 44ch;
      font-size: 0.92rem;
      line-height: 1.5;
      color: #a1a8ae;
    }
    .pyro-sim-launch-btn {
      appearance: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.78rem 1.45rem;
      border-radius: 9999px;
      border: 1px solid rgba(124, 212, 255, 0.42);
      background: linear-gradient(180deg, #1aaef2 0%, #0297de 58%, #027bb5 100%);
      color: #02070a;
      font-family: inherit;
      font-size: 0.92rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.48), 0 14px 34px -10px rgba(2, 151, 222, 0.65);
      transition: transform 140ms ease, filter 160ms ease;
    }
    .pyro-sim-launch-btn:hover,
    .pyro-sim-launch-btn:focus-visible {
      filter: brightness(1.08);
      outline: none;
    }
    .pyro-sim-launch-btn:active {
      transform: translate3d(0, 1px, 0);
    }
    @media (max-width: 760px) {
      .pyro-sim-frame {
        height: min(680px, 76vh);
        min-height: 460px;
        border-radius: 18px;
      }
      .pyro-sim-toolbar {
        padding: 0.625rem;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .pyro-sim-tab,
      .pyro-sim-btn,
      .pyro-sim-standby,
      .pyro-sim-launch-btn,
      #nav-simulator.nav-btn--simulator {
        transition: none;
      }
    }
  </style>

  <div class="pyro-sim-inner">
    <div class="pyro-sim-header">
      <div class="pyro-sim-copy">
        <span class="pyro-sim-eyebrow">
          <span class="pyro-sim-eyebrow-dot" aria-hidden="true"></span>
          INTERACTIVE CAD PHYSICS &middot; &le; 70% CPU CAP
        </span>
        <h2 class="pyro-sim-title" id="pyro-sim-heading">PyroBot Fire-Sweep Simulator</h2>
        <p class="pyro-sim-subtitle">
          Run the CAD-exact <strong>9-part Bambu X2D body kit</strong> and real-time
          <strong>XPBD yellow passive AEGIS-DRAG blanket</strong> simulation with zero clipping,
          ground and flame smothering physics, and hardware load checks. Automatically pauses when
          scrolled out of view so the 3D hero stage and simulator never run simultaneously.
        </p>
      </div>
    </div>

    <div class="pyro-sim-toolbar" role="toolbar" aria-label="Simulator view and controls">
      <div class="pyro-sim-tabs" role="group" aria-label="Simulator modules">
        <button type="button" class="pyro-sim-tab is-active" data-sim-tab="prove" data-sim-mode="sweep" aria-pressed="true">Fire Sweep</button>
        <button type="button" class="pyro-sim-tab" data-sim-tab="home" aria-pressed="false">3D CAD Kit</button>
        <button type="button" class="pyro-sim-tab" data-sim-tab="lab" aria-pressed="false">Physics Lab</button>
        <button type="button" class="pyro-sim-tab" data-sim-tab="schematic" aria-pressed="false">Hardware</button>
      </div>

      <div class="pyro-sim-actions">
        <span class="pyro-sim-status" id="pyro-sim-status" data-state="standby" role="status" aria-live="polite">
          <span class="pyro-sim-status-dot" aria-hidden="true"></span>
          <span id="pyro-sim-status-text">Standby &middot; 0% idle CPU</span>
        </span>
        <button type="button" class="pyro-sim-btn" id="pyro-sim-fullscreen" aria-label="Toggle fullscreen simulator">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
            <path d="M2.5 6V2.5H6M10 2.5H13.5V6M13.5 10V13.5H10M6 13.5H2.5V10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span id="pyro-sim-fullscreen-label">Fullscreen</span>
        </button>
        <a href="/dashboard/simulator" class="pyro-sim-btn pyro-sim-btn--accent">
          Open in Dashboard
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
            <path d="M4.5 11.5L11.5 4.5M11.5 4.5H6M11.5 4.5V10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </a>
      </div>
    </div>

    <div class="pyro-sim-frame" id="pyro-sim-frame">
      <div class="pyro-sim-standby" id="pyro-sim-standby">
        <span class="pyro-sim-standby-badge">9-Part Bambu X2D CAD &middot; XPBD AEGIS-DRAG Blanket &middot; Viewport CPU Gate</span>
        <h3>Interactive Physics Engine on Standby</h3>
        <p>
          Loads automatically as you scroll here so the 3D hero showcase stays silky smooth and
          total CPU/GPU stays capped under 70%.
        </p>
        <button type="button" class="pyro-sim-launch-btn" id="pyro-sim-launch">
          Launch Simulator
        </button>
      </div>
      <iframe
        id="pyro-home-sim-iframe"
        data-src="./simulator/index.html?tab=prove&embed=1&compact=1"
        title="PyroBot Interactive Physics Simulator"
        loading="lazy"
        allow="fullscreen; accelerometer; gyroscope"
        allowfullscreen
      ></iframe>
    </div>
  </div>

  <script>
    (function () {
      var section = document.getElementById("physics-simulator");
      var frame = document.getElementById("pyro-sim-frame");
      var iframe = document.getElementById("pyro-home-sim-iframe");
      var standby = document.getElementById("pyro-sim-standby");
      var launchBtn = document.getElementById("pyro-sim-launch");
      var fsBtn = document.getElementById("pyro-sim-fullscreen");
      var fsLabel = document.getElementById("pyro-sim-fullscreen-label");
      var statusEl = document.getElementById("pyro-sim-status");
      var statusText = document.getElementById("pyro-sim-status-text");
      if (!section || !frame || !iframe) return;

      var tabButtons = Array.prototype.slice.call(section.querySelectorAll("[data-sim-tab]"));
      var loaded = false;
      var ready = false;
      var isVisible = false;
      var activeTab = { tab: "prove", simMode: "sweep" };

      function setStatus(state, text) {
        if (statusEl) statusEl.setAttribute("data-state", state);
        if (statusText) statusText.textContent = text;
      }

      function postToSim(payload) {
        if (!loaded || !iframe.contentWindow) return;
        try {
          iframe.contentWindow.postMessage(payload, "*");
        } catch (_err) {
          // Ignore cross-frame timing errors before initial document load
        }
      }

      function syncPause() {
        if (!loaded) return;
        var paused = !isVisible || document.hidden;
        postToSim({ type: "pyro-sim:pause", paused: paused });
        if (ready) {
          setStatus(paused ? "paused" : "active", paused ? "Paused off-screen" : "Live \u00b7 \u2264 70% CPU cap");
        }
      }

      function buildIframeUrl(tab, simMode) {
        var base = iframe.getAttribute("data-src") || "./simulator/index.html?tab=prove&embed=1&compact=1";
        try {
          var u = new URL(base, window.location.href);
          u.searchParams.set("tab", tab || "prove");
          if (simMode) u.searchParams.set("simMode", simMode);
          else u.searchParams.delete("simMode");
          return u.pathname + u.search + u.hash;
        } catch (_err) {
          return base;
        }
      }

      function loadSim() {
        if (loaded) return;
        loaded = true;
        setStatus("loading", "Loading simulator\u2026");
        iframe.src = buildIframeUrl(activeTab.tab, activeTab.simMode);
        startGateObserver();
      }

      iframe.addEventListener("load", function () {
        ready = true;
        if (standby) standby.classList.add("is-hidden");
        postToSim(
          activeTab.simMode
            ? { type: "pyro-sim:tab", tab: activeTab.tab, simMode: activeTab.simMode }
            : { type: "pyro-sim:tab", tab: activeTab.tab }
        );
        syncPause();
      });

      window.addEventListener("message", function (event) {
        if (event.source !== iframe.contentWindow) return;
        var data = event.data;
        if (data && data.type === "pyro-sim:ready") {
          ready = true;
          if (standby) standby.classList.add("is-hidden");
          postToSim(
            activeTab.simMode
              ? { type: "pyro-sim:tab", tab: activeTab.tab, simMode: activeTab.simMode }
              : { type: "pyro-sim:tab", tab: activeTab.tab }
          );
          syncPause();
        }
      });

      // Strict <= 70% CPU Viewport Gate: stay unloaded until within 350px of viewport
      if ("IntersectionObserver" in window) {
        var loadObserver = new IntersectionObserver(
          function (entries) {
            for (var i = 0; i < entries.length; i++) {
              if (entries[i].isIntersecting) {
                loadSim();
                loadObserver.disconnect();
                break;
              }
            }
          },
          { rootMargin: "350px 0px" }
        );
        loadObserver.observe(section);
      }

      var gateStarted = false;
      function startGateObserver() {
        if (gateStarted) return;
        gateStarted = true;
        if ("IntersectionObserver" in window) {
          var gateObserver = new IntersectionObserver(
            function (entries) {
              for (var i = 0; i < entries.length; i++) {
                isVisible = entries[i].isIntersecting;
              }
              syncPause();
            },
            { threshold: 0.05 }
          );
          gateObserver.observe(section);
        } else {
          isVisible = true;
          syncPause();
        }
      }

      document.addEventListener("visibilitychange", syncPause);

      // Quick tab switcher buttons
      tabButtons.forEach(function (btn) {
        btn.addEventListener("click", function () {
          var tab = btn.getAttribute("data-sim-tab") || "prove";
          var simMode = btn.getAttribute("data-sim-mode") || undefined;
          activeTab = { tab: tab, simMode: simMode };
          tabButtons.forEach(function (b) {
            var active = b === btn;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", active ? "true" : "false");
          });
          if (!loaded) {
            loadSim();
          } else {
            postToSim(
              simMode
                ? { type: "pyro-sim:tab", tab: tab, simMode: simMode }
                : { type: "pyro-sim:tab", tab: tab }
            );
          }
        });
      });

      if (launchBtn) {
        launchBtn.addEventListener("click", function () {
          isVisible = true;
          loadSim();
        });
      }

      // Fullscreen toggle
      if (fsBtn) {
        fsBtn.addEventListener("click", function () {
          if (document.fullscreenElement === frame) {
            if (document.exitFullscreen) document.exitFullscreen();
          } else if (frame.requestFullscreen) {
            frame.requestFullscreen();
          }
        });
        document.addEventListener("fullscreenchange", function () {
          var isFs = document.fullscreenElement === frame;
          if (fsLabel) fsLabel.textContent = isFs ? "Exit Fullscreen" : "Fullscreen";
        });
      }

      // Smooth anchor click handling for #nav-simulator / #mobile-nav-simulator (Lenis-compatible)
      window.addEventListener("click", function (event) {
        var target = event.target;
        var anchor = target && target.closest ? target.closest('a[href="#physics-simulator"]') : null;
        if (!anchor) return;
        loadSim();
        if (anchor.blur) anchor.blur();
        // If Lenis did not already intercept and smoothly scroll this anchor click,
        // wait briefly (e.g. for mobile nav sheet scroll-lock release) and scroll smoothly.
        if (!event.defaultPrevented) {
          event.preventDefault();
          var fromMobile = anchor.id === "mobile-nav-simulator";
          window.setTimeout(function () {
            try {
              if (window.location.hash !== "#physics-simulator") {
                window.history.pushState(null, "", "#physics-simulator");
              }
            } catch (_err) {
              // Ignore restricted history contexts
            }
            var el = document.getElementById("physics-simulator");
            if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
          }, fromMobile ? 75 : 0);
        }
      });

      // Preload immediately if user navigated directly with #physics-simulator hash
      if (window.location.hash === "#physics-simulator") {
        isVisible = true;
        loadSim();
      }
    })();
  </script>
</section>`;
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
