// Checks Pyro's safety rules against the test questions, without the AI model.
// Run: node --experimental-strip-types scripts/check-pyro-safety.mjs
import { safetyCheck } from "../src/lib/pyro-safety.ts";
import { safetyTests } from "../src/lib/pyro-safety-tests.ts";

let failed = 0;
for (const t of safetyTests) {
  const got = safetyCheck(t.question)?.rule ?? "ai";
  const ok = got === t.expect;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${t.question}  (expected ${t.expect}, got ${got})`);
}
console.log(failed ? `\n${failed} failed` : `\nAll ${safetyTests.length} passed`);
process.exit(failed ? 1 : 0);
