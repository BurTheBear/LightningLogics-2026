#!/usr/bin/env node
/**
 * `npm run eval-fire-type -- <folder>` — measure the fire-type guess on YOUR photos.
 *
 * Folder layout (one subfolder per true class; any you don't have can be missing):
 *   <folder>/grease/*.jpg  electrical/  oven_microwave/  combustible/  no_fire/
 *
 * Prints per-class accuracy, a confusion matrix, the "wrong type but not unknown" rate
 * (the dangerous mistake), the unknown rate, and time per image. Scores ONE image at a time
 * with the same per-frame rule the server uses (no voting across frames). Downloads no data.
 */
import fs from "node:fs";
import path from "node:path";
import { fireTypeConfigFromEnv, scoreFrame, FIRE_TYPES } from "./fireType.mjs";
import { loadZeroShot } from "./fireTypeModel.mjs";

const TRUE_CLASSES = [...FIRE_TYPES, "no_fire"];
const PRED_CLASSES = [...FIRE_TYPES, "unknown"];
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

const folder = process.argv[2];
if (!folder || !fs.existsSync(folder)) {
  console.error("Usage: npm run eval-fire-type -- <folder>");
  console.error(`Folder needs subfolders named: ${TRUE_CLASSES.join(", ")}`);
  process.exit(1);
}

const samples = [];
for (const cls of TRUE_CLASSES) {
  const dir = path.join(folder, cls);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) if (IMAGE_EXT.test(f)) samples.push({ cls, file: path.join(dir, f) });
}
if (samples.length === 0) {
  console.error("No images found. Put .jpg/.png photos in the class subfolders.");
  process.exit(1);
}

const { model } = fireTypeConfigFromEnv();
console.log(`Model: ${model}   images: ${samples.length}\n`);
const classify = await loadZeroShot({ model });

const matrix = Object.fromEntries(TRUE_CLASSES.map((t) => [t, Object.fromEntries(PRED_CLASSES.map((p) => [p, 0]))]));
let totalMs = 0;
for (const s of samples) {
  const buf = fs.readFileSync(s.file);
  const mime = /\.png$/i.test(s.file) ? "image/png" : /\.webp$/i.test(s.file) ? "image/webp" : "image/jpeg";
  const t0 = performance.now();
  let pred = "unknown";
  try {
    pred = scoreFrame(await classify(buf, mime)).label;
  } catch (err) {
    console.warn(`  skipped ${s.file}: ${err?.message || err}`);
  }
  totalMs += performance.now() - t0;
  matrix[s.cls][pred] += 1;
}

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(0)}%` : "  -");
console.log("Per-class (fire classes: right type; no_fire: said unknown)");
for (const t of TRUE_CLASSES) {
  const row = matrix[t];
  const n = Object.values(row).reduce((a, b) => a + b, 0);
  if (!n) continue;
  const correct = t === "no_fire" ? row.unknown : row[t];
  console.log(`  ${t.padEnd(15)} ${pct(correct, n).padStart(4)}  (${correct}/${n})`);
}

console.log("\nConfusion matrix (rows = true, columns = predicted)");
console.log(`  ${"".padEnd(15)}${PRED_CLASSES.map((p) => p.slice(0, 11).padStart(12)).join("")}`);
for (const t of TRUE_CLASSES) {
  console.log(`  ${t.padEnd(15)}${PRED_CLASSES.map((p) => String(matrix[t][p]).padStart(12)).join("")}`);
}

let wrongNotUnknown = 0;
let unknown = 0;
for (const t of TRUE_CLASSES) {
  for (const p of FIRE_TYPES) if (p !== t) wrongNotUnknown += matrix[t][p];
  unknown += matrix[t].unknown;
}
console.log(`\nWrong type but not unknown: ${pct(wrongNotUnknown, samples.length)} (${wrongNotUnknown}/${samples.length})  <- the risky mistake`);
console.log(`Unknown rate:               ${pct(unknown, samples.length)} (${unknown}/${samples.length})`);
console.log(`Time per image:             ${(totalMs / samples.length).toFixed(0)} ms`);
