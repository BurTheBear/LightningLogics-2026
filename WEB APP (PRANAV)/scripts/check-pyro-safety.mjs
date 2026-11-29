// Checks Pyro's safety rules against the test questions, without the AI model.
// Run: node --experimental-strip-types scripts/check-pyro-safety.mjs
import { safetyCheck } from "../src/lib/pyro-safety.ts";
import { safetyTests } from "../src/lib/pyro-safety-tests.ts";
import { pickDocs } from "../src/lib/pyro-docs.ts";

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
console.log(failed ? `\n${failed} failed` : `\nAll ${safetyTests.length} passed`);
process.exit(failed ? 1 : 0);
