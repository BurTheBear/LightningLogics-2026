// Copies the demo video from Abhi's presentation folder into the website
// (public/videos/pyro-demo.mp4) before dev/build, so the repo keeps one copy.
import fs from "node:fs";
import path from "node:path";

const src = path.resolve("..", "PRESENTATION (ABHI)", "demo-video", "PyroBot_Demo_2026.mp4");
const dest = path.resolve("public", "videos", "pyro-demo.mp4");

if (!fs.existsSync(src)) {
  console.warn(`[demo-video] Not found: ${src} — the Demo section will show an empty player.`);
  process.exit(0);
}
fs.mkdirSync(path.dirname(dest), { recursive: true });
const same = fs.existsSync(dest) && fs.statSync(dest).size === fs.statSync(src).size;
if (!same) fs.copyFileSync(src, dest);
console.log(`[demo-video] ${same ? "Up to date" : "Copied"}: public/videos/pyro-demo.mp4`);
