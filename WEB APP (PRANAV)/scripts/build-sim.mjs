// Builds the PyroBot Physics Simulator (./sim-lab/apps/web; Vite + pnpm workspace)
// and publishes it to ./public/simulator so both `next dev` and `next build`
// (`out/simulator/index.html`) serve it cleanly for `/` and `/dashboard/simulator`.
//
// Runs automatically before `npm run dev` and `npm run build`. Skips rebuilding
// when nothing in ./sim-lab changed since the last build.
//
// Safety net (so deploys ALWAYS succeed, even on hosts without pnpm or network):
//   1. Build ./sim-lab/apps/web into .sim-dist and mirror it into ./simulator-built
//      (committed to git as the fallback snapshot, just like ./hero-built).
//   2. If the build fails, publish the saved ./simulator-built snapshot instead.
//   3. Only if that is missing too, publish a clean dark-studio stand-in page.
import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = process.cwd();
const simRoot = path.resolve(here, "sim-lab");
const simWebDir = path.resolve(simRoot, "apps/web");
const simWebDistDir = path.join(simWebDir, "dist");
const distDir = path.resolve(here, ".sim-dist");
const publicSimDir = path.resolve(here, "public/simulator");
const snapshotDir = path.resolve(here, "simulator-built"); // last good build, committed to git
const stampFile = path.join(distDir, ".stamp");

if (!fs.existsSync(path.join(simWebDir, "package.json"))) {
  console.warn("[sim] ./sim-lab/apps/web not found.");
  publishSavedCopy();
} else {
  try {
    buildSim();
    saveSnapshot();
  } catch (err) {
    console.warn("[sim] !!! Couldn't build the physics simulator on this machine:");
    console.warn(String(err && err.stack ? err.stack : err));
    publishSavedCopy();
  }
}

/** Build an environment capped for <= 70% CPU and D:-drive caches on Windows. */
function makeBuildEnv() {
  const env = { ...process.env, UV_THREADPOOL_SIZE: "2" };
  if (process.platform === "win32" && fs.existsSync("D:\\")) {
    const keepOrDefault = (current, fallback) =>
      current && /^[dD]:[\\/]/.test(current) ? current : fallback;
    env.PNPM_HOME = keepOrDefault(env.PNPM_HOME, "D:\\Tools\\pnpm");
    env.npm_config_cache = keepOrDefault(env.npm_config_cache, "D:\\npm-cache");
    env.pnpm_config_store_dir = keepOrDefault(env.pnpm_config_store_dir, "D:\\npm-cache\\pnpm-store");
  }
  return env;
}

/** Resolve pnpm from PATH, then D:\Tools\pnpm, then `npx.cmd --yes pnpm@9`. */
function resolvePnpmCommand(env) {
  const pathCheck = spawnSync(process.platform === "win32" ? "pnpm.cmd" : "pnpm", ["--version"], {
    stdio: "ignore",
    env,
    shell: process.platform === "win32",
  });
  if (pathCheck.status === 0) {
    return process.platform === "win32" ? "pnpm.cmd" : "pnpm";
  }

  const localPnpm = "D:\\Tools\\pnpm\\node_modules\\.bin\\pnpm.cmd";
  if (process.platform === "win32" && fs.existsSync(localPnpm)) {
    return `"${localPnpm}"`;
  }

  return process.platform === "win32" ? "npx.cmd --yes pnpm@9" : "npx --yes pnpm@9";
}

/** Newest modification time of files that affect the simulator build. */
function newestMtime(dir) {
  let newest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git"].includes(entry.name)) continue;
    const p = path.join(dir, entry.name);
    const t = entry.isDirectory() ? newestMtime(p) : fs.statSync(p).mtimeMs;
    if (t > newest) newest = t;
  }
  return newest;
}

function buildSim() {
  const sourceTime = newestMtime(simRoot);
  const builtTime = fs.existsSync(stampFile) ? Number(fs.readFileSync(stampFile, "utf8")) : 0;

  if (sourceTime > builtTime || !fs.existsSync(path.join(distDir, "index.html"))) {
    const env = makeBuildEnv();
    const pnpmCmd = resolvePnpmCommand(env);

    const needsInstall =
      !fs.existsSync(path.join(simRoot, "node_modules")) ||
      !fs.existsSync(path.join(simWebDir, "node_modules"));

    if (needsInstall) {
      console.log(`[sim] Installing simulator web workspace dependencies with ${pnpmCmd}…`);
      execSync(`${pnpmCmd} --filter @lab/web... install --child-concurrency=2 --network-concurrency=4`, {
        cwd: simRoot,
        stdio: "inherit",
        env,
      });
    }

    console.log(`[sim] Building PyroBot physics simulator with ${pnpmCmd}…`);
    execSync(`${pnpmCmd} --filter @lab/web exec vite build --base=/simulator/ --logLevel warn`, {
      cwd: simRoot,
      stdio: "inherit",
      env,
    });

    if (!fs.existsSync(path.join(simWebDistDir, "index.html"))) {
      throw new Error(`Expected built simulator at ${path.join(simWebDistDir, "index.html")}`);
    }

    mirror(simWebDistDir, distDir);
    fs.writeFileSync(stampFile, String(sourceTime));
  } else {
    console.log("[sim] Physics simulator is up to date.");
  }

  // Always publish into public/simulator/ (git-ignored) so `next dev` and `next build` serve it.
  mirror(distDir, publicSimDir);
  console.log("[sim] Simulator ready: /simulator/index.html");
}

/** Mirror the fresh build into ./simulator-built so it can be committed as a deploy fallback. */
function saveSnapshot() {
  if (!fs.existsSync(path.join(distDir, "index.html"))) return;
  const n = mirror(distDir, snapshotDir);
  console.log(
    n
      ? `[sim] Saved the build to ./simulator-built (${n} file(s) changed): commit it.`
      : "[sim] ./simulator-built is already up to date.",
  );
}

/** Publish the committed snapshot (./simulator-built); fall back to .sim-dist or a stand-in page. */
function publishSavedCopy() {
  if (fs.existsSync(path.join(snapshotDir, "index.html"))) {
    mirror(snapshotDir, publicSimDir);
    console.warn("[sim] Using the saved snapshot in ./simulator-built. Simulator ready: /simulator/index.html");
  } else if (fs.existsSync(path.join(distDir, "index.html"))) {
    mirror(distDir, publicSimDir);
    console.warn("[sim] Using cached ./.sim-dist build. Simulator ready: /simulator/index.html");
  } else {
    console.warn("[sim] !!! No saved simulator snapshot found: publishing stand-in page.");
    writeFallbackSim();
  }
}

/** Last resort: visible dark-studio stand-in so the embed frame never 404s. */
function writeFallbackSim() {
  fs.mkdirSync(publicSimDir, { recursive: true });
  fs.writeFileSync(
    path.join(publicSimDir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PyroBot Physics Simulator</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:2rem;background:#0c1015;color:#f3f4f6;font-family:system-ui,-apple-system,sans-serif">
<div style="max-width:30rem;text-align:center;border:1px solid rgba(255,255,255,0.1);border-radius:18px;padding:1.75rem;background:#050608">
<h1 style="margin:0 0 0.5rem;font-size:1.25rem;color:#f5f5f7">PyroBot Physics Simulator</h1>
<p style="margin:0 0 1rem;font-size:0.95rem;line-height:1.5;color:#a1a8ae">The simulator bundle wasn't built on this deploy yet (check the build log for "[sim]").</p>
<a href="/dashboard/simulator" target="_top" style="display:inline-block;padding:0.6rem 1.1rem;border-radius:999px;background:#0297de;color:#02070a;font-weight:600;text-decoration:none">Open Dashboard Simulator</a>
</div></body></html>`,
  );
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
