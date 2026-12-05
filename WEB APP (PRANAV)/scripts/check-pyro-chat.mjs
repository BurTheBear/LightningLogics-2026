// Checks the chatbot's non-AI logic: owner report, training quiz, answer
// sources and buttons, memory phrases, "speaks first" briefings, voice ranking.
// Run: node --experimental-strip-types scripts/check-pyro-chat.mjs
import assert from "node:assert/strict";
import { incidents, zones, demoUsers } from "../src/lib/demo-data.ts";
import { buildOwnerReport } from "../src/lib/owner-report.ts";
import { QUIZ, scoreLine } from "../src/lib/training.ts";
import { answerActions, answerSources } from "../src/lib/pyro-actions.ts";
import { briefing, afterFire, robotEvent } from "../src/lib/pyro-proactive.ts";
import { noteToRemember, ASKS_WHAT_YOU_REMEMBER, ASKS_TO_FORGET } from "../src/lib/pyro-memory.ts";
import { rankedVoices } from "../src/lib/pyro-voice.ts";

let n = 0;
const check = (name, fn) => {
  fn();
  n++;
  console.log("PASS ", name);
};

check("owner report counts the demo week", () => {
  const r = buildOwnerReport("en", incidents, 82);
  assert.equal(r.stats[0].value, "1"); // one fire in the demo data
  assert.equal(r.stats[3].value, "1"); // one dismissed false alarm
  assert.match(r.text, /Weekly owner report/);
  assert.match(r.sections[2].lines.join(" "), /blanket/);
  const es = buildOwnerReport("es", incidents, 82);
  assert.match(es.title, /semanal/);
});
check("training quiz is complete in both languages", () => {
  assert.ok(QUIZ.length >= 8);
  for (const q of QUIZ) {
    assert.equal(q.options.en.length, q.options.es.length);
    assert.ok(q.answer >= 0 && q.answer < q.options.en.length);
    assert.ok(q.why.en && q.why.es);
  }
  assert.match(scoreLine("en", QUIZ.length, QUIZ.length), /Perfect/);
});
check("answer buttons fit the question", () => {
  const ids = (q, a = "") => answerActions("en", q, a).map((x) => x.id);
  assert.ok(ids("What happened at the grill tonight?").includes("log"));
  assert.ok(ids("How do I stop Pyro with the E-stop?").includes("robot"));
  assert.ok(ids("How does Pyro work?").includes("demo"));
  assert.ok(ids("What should a new cook know about extinguishers?").includes("training"));
  assert.ok(ids("How much did fires cost the owner this week?").includes("report"));
  assert.ok(answerActions("en", "a", "b").length <= 3);
});
check("answer sources", () => {
  assert.equal(answerSources("en", { question: "x", docIds: [], safety: true, usedNotes: false })[0].id, "safety");
  const s = answerSources("en", { question: "Is the grill clear?", docIds: ["team", "brain"], safety: false, usedNotes: true }).map((x) => x.label);
  assert.deepEqual(s, ["Tonight's kitchen data", "Kitchen notes", "README.md", "Parts list"]);
});
check("memory phrases", () => {
  assert.equal(noteToRemember("Remember that the fryer thermostat runs hot."), "the fryer thermostat runs hot");
  assert.equal(noteToRemember("Pyro, remember: Leo closes on Fridays"), "Leo closes on Fridays");
  assert.equal(noteToRemember("recuerda que la parrilla 2 está rota"), "la parrilla 2 está rota");
  assert.equal(noteToRemember("Do you remember the team?"), null);
  assert.ok(ASKS_WHAT_YOU_REMEMBER.test("What do you remember?"));
  assert.ok(ASKS_TO_FORGET.test("forget everything"));
});
check("speaks-first briefings", () => {
  const dana = demoUsers[0];
  // The grill chef (looked up by role/station, so it survives changes to the demo accounts)
  const marco = demoUsers.find((u) => u.role === "Chef" && u.station === "grill");
  assert.match(briefing("en", dana, zones, incidents, 82, 0), /5 of 6 stations are clear/);
  assert.match(briefing("en", marco, zones, incidents, 82, 0), /your station, the grill/i);
  assert.match(briefing("es", marco, zones, incidents, 82, 2), /Parrilla/);
  assert.match(afterFire("en", { ...incidents.find((i) => i.kind === "Fire"), status: "Resolved" }), /AEGIS-DRAG|reset/i);
  assert.match(afterFire("en", { ...incidents.find((i) => i.kind === "Fire"), status: "Watching" }), /4WD|E-STOP/i);
  assert.match(robotEvent("en", "fire", "Pan fire at burner 2"), /911/);
  assert.match(robotEvent("en", "estop", "E-STOP engaged"), /4WD/i);
});
check("voice ranking puts natural voices first and hides novelty ones", () => {
  const v = (name, lang, localService = true) => ({ name, lang, localService, default: false, voiceURI: name });
  const ranked = rankedVoices(
    [v("Albert", "en-US"), v("Microsoft David - English (United States)", "en-US"), v("Google US English", "en-US", false), v("Microsoft Aria Online (Natural) - English (United States)", "en-US", false), v("Paulina", "es-MX")],
    "en",
  ).map((x) => x.voice.name);
  assert.equal(ranked[0], "Microsoft Aria Online (Natural) - English (United States)");
  assert.equal(ranked[1], "Google US English");
  assert.ok(!ranked.includes("Albert"));
  assert.ok(!ranked.includes("Paulina"));
});
console.log(`\nAll ${n} checks passed`);
