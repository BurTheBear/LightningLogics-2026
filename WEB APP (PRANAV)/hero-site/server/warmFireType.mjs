#!/usr/bin/env node
/**
 * `npm run warm-fire-type` — download and cache the fire-type model ONCE (do this at home,
 * before the demo; venue Wi-Fi can fail). Prints the time taken and the cache size.
 */
import fs from "node:fs";
import path from "node:path";
import { fireTypeConfigFromEnv, MODEL_CACHE_DIR } from "./fireType.mjs";
import { loadZeroShot } from "./fireTypeModel.mjs";

function dirSize(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return total;
}

const { model } = fireTypeConfigFromEnv();
console.log(`Fire type model: ${model}`);
console.log(`Cache folder:    ${MODEL_CACHE_DIR}`);
const t0 = Date.now();
try {
  const classify = await loadZeroShot({ model });
  const loadedMs = Date.now() - t0;
  // One dummy run (a plain grey JPEG) so the first real fire is fast.
  const { default: sharp } = await import("sharp");
  const jpeg = await sharp({ create: { width: 640, height: 360, channels: 3, background: { r: 90, g: 90, b: 90 } } })
    .jpeg()
    .toBuffer();
  const t1 = Date.now();
  await classify(jpeg, "image/jpeg");
  const mb = (dirSize(MODEL_CACHE_DIR) / 1024 / 1024).toFixed(1);
  console.log(`Loaded in ${(loadedMs / 1000).toFixed(1)} s, one test image in ${Date.now() - t1} ms.`);
  console.log(`Cache size: ${mb} MB. Ready: the server will work offline now.`);
} catch (err) {
  console.error(`Could not load the model: ${err?.message || err}`);
  console.error("Check your internet connection and try again. The server still runs; fire type will say \"unknown\".");
  process.exit(1);
}
