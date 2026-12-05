// Checks Pyro's safety rules against the test questions, without the AI model.
// Run: node --experimental-strip-types scripts/check-pyro-safety.mjs
import assert from "node:assert/strict";
import { safetyCheck } from "../src/lib/pyro-safety.ts";
import { safetyTests } from "../src/lib/pyro-safety-tests.ts";
import { PYRO_DOCS, pickDocs } from "../src/lib/pyro-docs.ts";

let failed = 0;
for (const t of safetyTests) {
  const hit = safetyCheck(t.question, t.lang ?? "en");
  const got = hit?.rule ?? "ai";
  const langOk = !hit || hit.lang === (t.lang ?? "en");
  const docOk = !t.doc || pickDocs(t.question).some((d) => d.id === t.doc);
  const ok = got === t.expect && langOk && docOk;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${t.question}  (expected ${t.expect}, got ${got}${langOk ? "" : ", wrong language"}${docOk ? "" : `, didn't pick the "${t.doc}" notes (got ${pickDocs(t.question).map((d) => d.id).join(", ")})`})`);
}

// Verify passive AEGIS-DRAG + 20% threshold + 0.25 ft (7.62 cm) camera-to-fire stop + E-STOP doc invariants
const howDoc = PYRO_DOCS.find((d) => d.id === "how");
const estopDoc = PYRO_DOCS.find((d) => d.id === "estop");
assert.ok(
  howDoc && /20%/.test(howDoc.text) && /0\.25 ft \(7\.62 cm\)/.test(howDoc.text) && /AEGIS-DRAG|passive/i.test(howDoc.text),
  "how doc must state 20% threshold, 0.25 ft (7.62 cm) stop distance, and passive AEGIS-DRAG blanket",
);
assert.ok(estopDoc && /4WD/i.test(estopDoc.text) && !/arm servo/i.test(estopDoc.text), "estop doc must describe 4WD motor cutoff without arm servo");

console.log(failed ? `\n${failed} failed` : `\nAll ${safetyTests.length} passed`);
process.exit(failed ? 1 : 0);
