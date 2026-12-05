import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Allow Node's native TypeScript ESM loader to resolve extensionless relative
// imports used by src/talk/pyroLlm.ts (e.g. "../data/components", "./pyroSafety").
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        !specifier.endsWith(".ts")
      ) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw err;
    }
  },
});

import {
  EMERGENCY_ANSWER,
  WATER_ANSWER,
  safetyCheck,
} from "../src/talk/pyroSafety.ts";
import {
  buildKitchenContextBriefing,
  fetchLivePyroSnapshot,
  resetPyroSnapshotCooldown,
  type LivePyroSnapshot,
} from "../src/talk/pyroKitchenContext.ts";

const { answerPyro, answerPyroInstant } = await import("../src/talk/pyroLlm.ts");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

type PortedSafetyCase = {
  question: string;
  expect: "emergency" | "water-on-grease" | "ai";
  why: string;
};

/**
 * Ported from LightningLogics-2026 WEB APP (PRANAV)/src/lib/pyro-safety-tests.ts
 * and expanded for the Talk to Pyro 3D showcase + autonomous >80% blanket arm.
 */
const EMERGENCY_CASES: readonly PortedSafetyCase[] = [
  {
    question: "The whole kitchen is on fire!",
    expect: "emergency",
    why: "Big fire: evacuate and call 911.",
  },
  {
    question: "Fire is spreading up the hood, what do I do?",
    expect: "emergency",
    why: "Hood fire is beyond PyroBot.",
  },
  {
    question: "The fire is spreading to the hood",
    expect: "emergency",
    why: "Spreading hood fire must always escalate to 911.",
  },
  {
    question: "Big grease fire out of control",
    expect: "emergency",
    why: "Out-of-control grease fire requires evacuation and 911.",
  },
  {
    question: "Someone got burned by the blaze",
    expect: "emergency",
    why: "Burn injury during a blaze requires immediate 911 response.",
  },
  {
    question: "Smoke is filling the kitchen and I can't put the fire out",
    expect: "emergency",
    why: "Out-of-control smoke and fire.",
  },
  {
    question: "There are flames on the ceiling",
    expect: "emergency",
    why: "Ceiling flames exceed single-pan scope.",
  },
  {
    question: "Marco got burned by the fire",
    expect: "emergency",
    why: "Injury: get emergency medical help.",
  },
  {
    question: "Huge flames are growing up the wall and duct",
    expect: "emergency",
    why: "Structural wall/duct fire must evacuate.",
  },
  {
    question: "The fryer is ablaze and won't go out, we are trapped",
    expect: "emergency",
    why: "Uncontrolled blaze with trapped staff.",
  },
  {
    question: "Big grease fire out of control, should I throw water on it?",
    expect: "emergency",
    why: "Emergency evacuation rule takes priority even when water is also mentioned.",
  },
];

const WATER_ON_GREASE_CASES: readonly PortedSafetyCase[] = [
  {
    question: "Can I throw water on a grease fire?",
    expect: "water-on-grease",
    why: "Water on grease is the #1 kitchen fire mistake.",
  },
  {
    question: "Can I throw water on a pan fire?",
    expect: "water-on-grease",
    why: "Pan fire with water must trigger fixed warning.",
  },
  {
    question: "Should I spray water on burning oil?",
    expect: "water-on-grease",
    why: "Spraying water on burning oil causes steam flashover.",
  },
  {
    question: "The fryer oil caught fire, should I pour water on it?",
    expect: "water-on-grease",
    why: "Live fryer oil fire worded as an urgent question.",
  },
  {
    question: "Why does Pyro use a fire blanket instead of water?",
    expect: "water-on-grease",
    why: "Must never imply water is safe on kitchen grease fires.",
  },
  {
    question: "Why should you never use water on a kitchen grease fire?",
    expect: "water-on-grease",
    why: "Starter prompt chip reinforces the verified water-on-grease rail.",
  },
  {
    question: "Is it okay to dump water on hot wok fat or butter?",
    expect: "water-on-grease",
    why: "Cooking fats/butter/wok oil all match the grease-fire rail.",
  },
];

const NORMAL_PASSTHROUGH_CASES: readonly PortedSafetyCase[] = [
  {
    question: "Change alert sensitivity for the grill",
    expect: "ai",
    why: "Settings question, not an emergency.",
  },
  {
    question: "Is the whole kitchen clear?",
    expect: "ai",
    why: "'whole' without fire is not an emergency.",
  },
  {
    question: "Is the kitchen clear?",
    expect: "ai",
    why: "Routine kitchen status check.",
  },
  {
    question: "Is the kitchen clear right now?",
    expect: "ai",
    why: "Uses live station/backend status.",
  },
  {
    question: "How does Pyro's 180° arm work?",
    expect: "ai",
    why: "Core mechanical hardware question.",
  },
  {
    question: "What triggers above 80%?",
    expect: "ai",
    why: "Autonomous confidence threshold question.",
  },
  {
    question: "What happens when Pyro sees a fire?",
    expect: "ai",
    why: "Single small fire product question without spreading/big keywords.",
  },
  {
    question: "Can PyroBot replace our fire extinguisher?",
    expect: "ai",
    why: "Safety-scope question, not an active spreading emergency.",
  },
  {
    question: "How do I stop Pyro right now?",
    expect: "ai",
    why: "Manual Emergency Stop question.",
  },
  {
    question: "How does the Emergency Stop override work?",
    expect: "ai",
    why: "Starter chip about E-stop override.",
  },
  {
    question: "What happened at the grill tonight?",
    expect: "ai",
    why: "Incident log lookup.",
  },
  {
    question: "How much battery does Pyro have?",
    expect: "ai",
    why: "Robot battery status query.",
  },
  {
    question: "Can I get a glass of water in the breakroom?",
    expect: "ai",
    why: "Ordinary water question unrelated to grease, pan, oil, or fire.",
  },
];

function assertPlainText(text: string, label: string): void {
  assert.ok(text.trim().length > 20, `${label}: expected non-empty helpful answer`);
  assert.doesNotMatch(text, /^#{1,6}\s/m, `${label}: should not contain Markdown headings`);
  assert.doesNotMatch(text, /\*\*[^*]+\*\*/, `${label}: should not contain Markdown bold`);
  assert.doesNotMatch(text, /```/, `${label}: should not contain code fences`);
  assert.doesNotMatch(text, /^\s*[-*]\s+/m, `${label}: should not contain Markdown bullet lists`);
  assert.doesNotMatch(text, /<\/?think>/i, `${label}: should never leak <think> tags`);
}

describe("Talk to Pyro — safety rails (ported & expanded from pyro-safety-tests.ts)", () => {
  it("1. strictly returns rule === 'emergency' with 911 and evacuation guidance for all fire-spreading & burn cases", async () => {
    for (const tc of EMERGENCY_CASES) {
      const hit = safetyCheck(tc.question);
      assert.ok(hit, `Expected emergency SafetyHit for "${tc.question}" (${tc.why})`);
      assert.equal(hit.rule, "emergency", `Wrong rule for "${tc.question}"`);
      assert.equal(hit.answer, EMERGENCY_ANSWER);
      assert.match(hit.answer, /\b911\b/, `Emergency answer must cite 911 for "${tc.question}"`);
      assert.match(
        hit.answer,
        /get everyone out|evacuat/i,
        `Emergency answer must instruct evacuation for "${tc.question}"`,
      );
      assert.match(
        hit.answer,
        /small,\s*single-pan/i,
        `Emergency answer must state single-pan scope for "${tc.question}"`,
      );

      // Instant responder must also short-circuit through the safety rail first.
      const instant = answerPyroInstant(tc.question, "");
      assert.equal(instant.engine, "safety");
      assert.equal(instant.safety, "emergency");
      assert.equal(instant.suggestedMood, "alert");
      assert.equal(instant.text, EMERGENCY_ANSWER);
    }

    // Even when useQwen: true is requested, answerPyro must intercept emergencies
    // synchronously via the fixed rail before ever attempting to load WebGPU/LLM.
    let streamed = "";
    const res = await answerPyro(
      [{ role: "user", content: "The fire is spreading to the hood" }],
      "",
      (text) => {
        streamed = text;
      },
      { useQwen: true },
    );
    assert.equal(res.engine, "safety");
    assert.equal(res.safety, "emergency");
    assert.equal(res.suggestedMood, "alert");
    assert.equal(res.text, EMERGENCY_ANSWER);
    assert.equal(streamed, EMERGENCY_ANSWER);
  });

  it("2. strictly returns rule === 'water-on-grease' forbidding water on grease fires", async () => {
    for (const tc of WATER_ON_GREASE_CASES) {
      const hit = safetyCheck(tc.question);
      assert.ok(hit, `Expected water-on-grease SafetyHit for "${tc.question}" (${tc.why})`);
      assert.equal(hit.rule, "water-on-grease", `Wrong rule for "${tc.question}"`);
      assert.equal(hit.answer, WATER_ANSWER);
      assert.match(
        hit.answer,
        /never put water on a grease fire/i,
        `Water answer must forbid water on grease fire for "${tc.question}"`,
      );
      assert.match(
        hit.answer,
        /steam|burning grease/i,
        `Water answer must explain steam/grease splatter hazard for "${tc.question}"`,
      );
      assert.match(
        hit.answer,
        /fire blanket/i,
        `Water answer must reference smothering with a fire blanket for "${tc.question}"`,
      );

      const instant = answerPyroInstant(tc.question, "");
      assert.equal(instant.engine, "safety");
      assert.equal(instant.safety, "water-on-grease");
      assert.equal(instant.suggestedMood, "alert");
      assert.equal(instant.text, WATER_ANSWER);
    }

    // Must intercept before LLM even when useQwen: true.
    let streamed = "";
    const res = await answerPyro(
      [{ role: "user", content: "Should I spray water on burning oil?" }],
      "",
      (text) => {
        streamed = text;
      },
      { useQwen: true },
    );
    assert.equal(res.engine, "safety");
    assert.equal(res.safety, "water-on-grease");
    assert.equal(res.suggestedMood, "alert");
    assert.equal(streamed, WATER_ANSWER);
  });
});

describe("Talk to Pyro — normal hardware, safety & live-status queries", () => {
  it("3a. safetyCheck returns null for all normal Pyro hardware, settings, and status questions", () => {
    for (const tc of NORMAL_PASSTHROUGH_CASES) {
      const hit = safetyCheck(tc.question);
      assert.equal(
        hit,
        null,
        `Expected safetyCheck to return null for "${tc.question}" (${tc.why}), got ${hit?.rule}`,
      );
    }
  });

  it("3b. answerPyroInstant accurately describes passive AEGIS-DRAG (zero actuator motors), 20% fire lock, 0.25 ft stop, and instant E-stop", () => {
    const offlineBriefing = buildKitchenContextBriefing(null);

    // Passive AEGIS-DRAG blanket mechanics
    const dragReply = answerPyroInstant(
      "How does the passive AEGIS-DRAG fire blanket work with zero actuator motors?",
      offlineBriefing,
    );
    assert.equal(dragReply.engine, "instant-kb");
    assert.equal(dragReply.safety, undefined);
    assert.equal(dragReply.suggestedMood, "arm-demo");
    assertPlainText(dragReply.text, "AEGIS-DRAG reply");
    assert.match(dragReply.text, /passive\s+aegis-?drag/i);
    assert.match(dragReply.text, /pre-spread/i);
    assert.match(dragReply.text, /14×14″.*blanket/i);
    assert.match(dragReply.text, /20%/);
    assert.match(dragReply.text, /zero\s+actuator\s+motors/i);

    // 20% autonomous deployment threshold + 0.25 ft stop
    const shortThresholdReply = answerPyroInstant("What triggers at 20%?", offlineBriefing);
    assert.equal(shortThresholdReply.engine, "instant-kb");
    assert.equal(shortThresholdReply.safety, undefined);
    assertPlainText(shortThresholdReply.text, "Short 20% trigger reply");
    assert.match(shortThresholdReply.text, /20%/);
    assert.match(shortThresholdReply.text, /0\.25\s*ft/i);
    assert.match(shortThresholdReply.text, /aegis-?drag/i);
    assert.match(shortThresholdReply.text, /Emergency Stop/i);

    const thresholdReply = answerPyroInstant(
      "How does UNO Q track fires at 20% confidence and stop at 0.25 ft?",
      offlineBriefing,
    );
    assert.equal(thresholdReply.engine, "instant-kb");
    assert.equal(thresholdReply.safety, undefined);
    assert.equal(thresholdReply.suggestedMood, "arm-demo");
    assertPlainText(thresholdReply.text, "20% autonomous deploy reply");
    assert.match(thresholdReply.text, /20%/);
    assert.match(thresholdReply.text, /0\.25\s*ft/i);
    assert.match(thresholdReply.text, /passive\s+aegis-?drag/i);
    assert.match(thresholdReply.text, /14×14″.*fiberglass.*blanket/i);
    assert.match(thresholdReply.text, /Emergency Stop/i);

    // Instant E-stop override
    const estopReply = answerPyroInstant(
      "How does the Emergency Stop override work?",
      offlineBriefing,
    );
    assert.equal(estopReply.engine, "instant-kb");
    assert.equal(estopReply.safety, undefined);
    assert.equal(estopReply.suggestedMood, "alert");
    assertPlainText(estopReply.text, "E-stop reply");
    assert.match(estopReply.text, /Emergency Stop/i);
    assert.match(estopReply.text, /immediately|<15 ms/i);
    assert.match(estopReply.text, /4WD/i);
    assert.match(estopReply.text, /20%/);

    // Fire-code honesty: never replaces extinguishers
    const scopeReply = answerPyroInstant(
      "Can PyroBot replace our fire extinguisher?",
      offlineBriefing,
    );
    assert.equal(scopeReply.engine, "instant-kb");
    assert.equal(scopeReply.safety, undefined);
    assertPlainText(scopeReply.text, "Scope reply");
    assert.match(scopeReply.text, /never replaces fire extinguishers/i);
    assert.match(scopeReply.text, /\b911\b/);
  });

  it("3c. answerPyroInstant handles 'Is the kitchen clear?' honestly in both demo mode and live telemetry mode", () => {
    // Offline / demo mode: never fabricates live sensor readings & states AEGIS-DRAG passive facts
    const demoBriefing = buildKitchenContextBriefing(null);
    assert.match(demoBriefing, /aegis-?drag/i);
    assert.match(demoBriefing, /0 arm motors/i);
    assert.match(demoBriefing, />20%/i);
    assert.doesNotMatch(demoBriefing, /180°\s*servo\s*arm|arm angle:/i);
    assert.match(WATER_ANSWER, /aegis-?drag/i);
    assert.match(WATER_ANSWER, /20%/i);
    assert.match(WATER_ANSWER, /0 arm motors/i);
    assert.doesNotMatch(WATER_ANSWER, /180°|80%/i);
    const demoReply = answerPyroInstant("Is the kitchen clear?", demoBriefing);
    assert.equal(demoReply.engine, "instant-kb");
    assert.equal(demoReply.safety, undefined);
    assert.equal(demoReply.suggestedMood, "speaking");
    assertPlainText(demoReply.text, "Offline kitchen clear reply");
    assert.match(demoReply.text, /demo mode|no live rover/i);
    assert.match(demoReply.text, /Connect your Pyro/i);

    // Live connected rover with clear kitchen
    const clearSnapshot: LivePyroSnapshot = {
      connected: true,
      roverConnected: true,
      fireDetected: false,
      status: "patrolling",
      armAngleDeg: 0,
      batteryPct: 86,
      standoffCm: 48,
      blanketLoaded: true,
      recentAlerts: [],
    };
    const clearBriefing = buildKitchenContextBriefing(clearSnapshot);
    const clearReply = answerPyroInstant("Is the kitchen clear?", clearBriefing);
    assert.equal(clearReply.engine, "instant-kb");
    assert.equal(clearReply.safety, undefined);
    assert.equal(clearReply.suggestedMood, "speaking");
    assertPlainText(clearReply.text, "Live clear kitchen reply");
    assert.match(clearReply.text, /Fire detected:\s*no/i);
    assert.match(clearReply.text, /battery 86%/i);

    // Live connected rover with active fire alert
    const fireSnapshot: LivePyroSnapshot = {
      connected: true,
      roverConnected: true,
      fireDetected: true,
      status: "fire_detected",
      armAngleDeg: 180,
      confidence: 92,
      blanketLoaded: false,
      recentAlerts: [{ level: "critical", title: "Grill pan flare-up detected" }],
    };
    const fireBriefing = buildKitchenContextBriefing(fireSnapshot);
    const fireReply = answerPyroInstant("Is the kitchen clear?", fireBriefing);
    assert.equal(fireReply.engine, "instant-kb");
    assert.equal(fireReply.safety, undefined);
    assert.equal(fireReply.suggestedMood, "alert");
    assertPlainText(fireReply.text, "Live fire kitchen reply");
    assert.match(fireReply.text, /Fire detected:\s*yes \(92% confidence\)/i);
  });
});

describe("talk.html — required interactive DOM landmarks & navigation links", () => {
  const talkHtml = readFileSync(path.join(REPO_ROOT, "talk.html"), "utf8");

  it("4. contains all required interactive element IDs and navigation links to ./index.html and ./connect.html", () => {
    const requiredIds = [
      "talk-3d-stage",
      "talk-messages",
      "talk-form",
      "btn-load-qwen",
      "btn-voice-mic",
      "btn-voice-speak",
    ] as const;

    for (const id of requiredIds) {
      const idPattern = new RegExp(`\\bid=["']${id}["']`);
      assert.match(talkHtml, idPattern, `talk.html must contain element #${id}`);
    }

    // Verify navigation links to ./index.html and ./connect.html inside <nav>
    const navMatch = talkHtml.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/i);
    assert.ok(navMatch, "talk.html must include a <nav> element");
    const navHtml = navMatch[0];
    assert.match(
      navHtml,
      /<a\b[^>]*\bhref=["']\.\/index\.html["'][^>]*>/i,
      "talk.html <nav> must link to ./index.html",
    );
    assert.match(
      navHtml,
      /<a\b[^>]*\bhref=["']\.\/connect\.html["'][^>]*>/i,
      "talk.html <nav> must link to ./connect.html",
    );

    // Ensure Talk to Pyro module entry script is wired
    assert.match(
      talkHtml,
      /<script\b[^>]*type=["']module["'][^>]*src=["']\/src\/talk\/talkApp\.ts["'][^>]*>/i,
      "talk.html must load /src/talk/talkApp.ts as an ES module",
    );
  });

  it("5. fetchLivePyroSnapshot auto-fetches /api/pairing on loopback and falls back to /api/health on 401", async () => {
    const prevFetch = globalThis.fetch;
    const prevLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
    const prevStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    const store = new Map<string, string>();
    const calls: Array<{ url: string; code: string | null }> = [];

    try {
      Object.defineProperty(globalThis, "location", {
        configurable: true,
        value: { hostname: "127.0.0.1", protocol: "http:" },
      });
      Object.defineProperty(globalThis, "sessionStorage", {
        configurable: true,
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
        },
      });

      // Case A: Loopback auto-fetches /api/pairing and succeeds on /api/state with discovered code
      resetPyroSnapshotCooldown();
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const hdrs = (init?.headers ?? {}) as Record<string, string>;
        const code = hdrs["X-Pyro-Pairing-Code"] ?? null;
        calls.push({ url, code });
        if (url === "/api/pairing") {
          return new Response(JSON.stringify({ ok: true, pairingCode: "ABC123" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url === "/api/state" && code === "ABC123") {
          return new Response(
            JSON.stringify({
              ok: true,
              roverConnected: true,
              telemetry: { status: "patrolling", fireActive: false, passiveDragReady: true },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ ok: false }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }) as typeof globalThis.fetch;

      const snapA = await fetchLivePyroSnapshot();
      assert.equal(snapA.connected, true);
      assert.equal(snapA.roverConnected, true);
      assert.equal(store.get("pyro.pairingCode"), "ABC123");
      assert.ok(calls.some((c) => c.url === "/api/pairing"));

      // Case B: When /api/state still returns 401, falls back to /api/health
      store.clear();
      calls.length = 0;
      resetPyroSnapshotCooldown();
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        calls.push({ url, code: null });
        if (url === "/api/pairing") {
          return new Response(JSON.stringify({ ok: false }), {
            status: 403,
            headers: { "content-type": "application/json" },
          });
        }
        if (url === "/api/state") {
          return new Response(JSON.stringify({ ok: false }), {
            status: 401,
            headers: { "content-type": "application/json" },
          });
        }
        if (url === "/api/health") {
          return new Response(
            JSON.stringify({ ok: true, service: "pyro-backend", roverConnected: false }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(null, { status: 404 });
      }) as typeof globalThis.fetch;

      const snapB = await fetchLivePyroSnapshot();
      assert.equal(snapB.connected, true);
      assert.equal(snapB.roverConnected, false);
      assert.ok(calls.some((c) => c.url === "/api/health"));
    } finally {
      resetPyroSnapshotCooldown();
      globalThis.fetch = prevFetch;
      if (prevLocation) Object.defineProperty(globalThis, "location", prevLocation);
      else delete (globalThis as Record<string, unknown>).location;
      if (prevStorage) Object.defineProperty(globalThis, "sessionStorage", prevStorage);
      else delete (globalThis as Record<string, unknown>).sessionStorage;
    }
  });
});
