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
import {
  DEFAULT_FIRE_THRESHOLD_PCT,
  DEFAULT_TARGET_STANDOFF_CM,
  LAN_UNOQ_URL,
  PUBLIC_UNOQ_TUNNEL_URL,
  buildLiveFireReply,
  formatUnoQContext,
  formatUnoQNavAction,
} from "../src/lib/uno-q-live.ts";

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
  const fireQ = QUIZ.find((q) => /20%/.test(q.q.en));
  assert.ok(fireQ && /0\.25 ft \(7\.62 cm\)/.test(fireQ.why.en), "quiz must state 20% threshold and 0.25 ft (7.62 cm) camera-to-fire stop");
  assert.match(scoreLine("en", QUIZ.length, QUIZ.length), /Perfect/);
});
check("UNO Q live telemetry defaults & formatting (20% threshold, 0.25 ft / 7.62 cm stop)", () => {
  assert.equal(DEFAULT_FIRE_THRESHOLD_PCT, 20);
  assert.equal(DEFAULT_TARGET_STANDOFF_CM, 7.62);
  assert.equal(PUBLIC_UNOQ_TUNNEL_URL, "https://holder-stopped-performing-microphone.trycloudflare.com");
  assert.equal(LAN_UNOQ_URL, "http://10.0.0.24:7000");
  assert.equal(formatUnoQNavAction("TURN_LEFT"), "TURN LEFT");
  assert.equal(formatUnoQNavAction("TURN_RIGHT"), "TURN RIGHT");
  assert.equal(formatUnoQNavAction("MOVE_FORWARD"), "MOVE FORWARD");
  assert.equal(formatUnoQNavAction("FIRE_STANDOFF_HOLD"), "STOPPED 0.25 FT");
  const sampleSnap = {
    board: "Qualcomm Arduino UNO Q",
    camera_source: "/dev/video0",
    frame_count: 42,
    fps: 28.4,
    battery: { measured: true, percent: 84, voltage_v: 7.92, source: "STM32 A1", status: "ok", low_battery: false, note: "" },
    inference_ms: { fire: 18, obstacle: 22 },
    fire_model: { name: "PyroBot-Fire-Spotter-YOLO26n.onnx", backend: "onnxruntime", imgsz: 320, classes: { "0": "dangerous_fire" } },
    obstacle_model: null,
    available_models: [],
    config: { conf_threshold: 0.2, deploy_threshold: 0.5, zone: "Grill", motors_armed: true },
    safety: { manual_stop: false, stm32_bridge_connected: true, stm32_last_error: null },
    fire_detections: [{ class_id: 0, label: "dangerous_fire", confidence: 0.62, bbox_xyxy: [100, 100, 200, 200], center_xy: [150, 150], area_ratio: 0.05, distance_cm: 24.4, distance_ft: 0.8 }],
    obstacle_detections: [],
    navigation: {
      action: "TURN_LEFT",
      arrow: "↖",
      direction_text: "STEER LEFT 12° toward fire (~0.80 ft / 24 cm → stop at 0.25 ft)",
      motor_left_pct: 12,
      motor_right_pct: 78,
      bearing_deg: -12,
      standoff_cm: 24.4,
      target_standoff_cm: 7.62,
      ultrasonic_cm: 25,
      person_clear: true,
      obstacle_blocking: false,
      ready_to_deploy: false,
      is_dangerous_fire: true,
      confidence: 0.62,
      timestamp: new Date().toISOString(),
    },
    timestamp: new Date().toISOString(),
  };
  const reply = buildLiveFireReply(sampleSnap, "en", "Is there a fire?");
  assert.match(reply.paragraphs.join(" "), /20%/);
  assert.match(reply.paragraphs.join(" "), /0\.25 ft \/ 7\.62 cm/);
  assert.match(reply.status[0].text, /TURN LEFT/);
  assert.match(reply.status[0].text, /Ultrasonic 25 cm/);
  const ctx = formatUnoQContext(sampleSnap);
  assert.match(ctx, /Fire threshold: 20%/);
  assert.match(ctx, /target 0\.25 ft \/ 7\.62 cm/);
  assert.match(ctx, /ultrasonic 25 cm/);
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
