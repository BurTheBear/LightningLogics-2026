import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Allow Node's native TypeScript ESM loader to resolve extensionless relative
// imports (e.g. `import { KITCHEN_ZONES } from "./story"` inside assistant.ts).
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

import type { RobotSimState } from "../src/data/assistant.ts";
import {
  BUILD_STAGES,
  ENGINEERING_SPECS,
  HERO_COPY,
  HOW_IT_WORKS_STEPS,
  KITCHEN_ZONES,
  SAFETY_SCOPE,
  SIGNAL_FLOW_STEPS,
  WHAT_IS_PYRO,
  WHY_CHOOSE_PYRO,
} from "../src/data/story.ts";
import { COMPONENT_BY_ID, ROBOT_COMPONENTS } from "../src/data/components.ts";

const {
  BASE_FIRE_CONFIDENCE,
  INITIAL_SIM_STATE,
  QUICK_PROMPTS,
  buildDetectionEventJson,
  completeDeploymentState,
  computeEffectiveConfidence,
  formatFireAlertReply,
  processRobotQuery,
} = await import("../src/data/assistant.ts");

describe("PyroBot safety & product invariants", () => {
  it("1. Initial state starts armed on grill pan fire (>80% confidence) with blanket loaded and E-Stop clear", () => {
    assert.equal(INITIAL_SIM_STATE.fireActive, true);
    assert.equal(INITIAL_SIM_STATE.blanketLoaded, true);
    assert.equal(INITIAL_SIM_STATE.manualStop, false);
    assert.equal(INITIAL_SIM_STATE.batteryPct, 86);
    assert.equal(INITIAL_SIM_STATE.zoneId, "grill");
    assert.equal(INITIAL_SIM_STATE.status, "fire_detected");
    assert.equal(INITIAL_SIM_STATE.fireZone, KITCHEN_ZONES[0].label);
    assert.equal(INITIAL_SIM_STATE.standoffCm, KITCHEN_ZONES[0].defaultStandoffCm);
    assert.equal(INITIAL_SIM_STATE.confidence, BASE_FIRE_CONFIDENCE);
    assert.ok(
      INITIAL_SIM_STATE.confidence > 80,
      `Expected initial fire confidence above 80% auto-deploy threshold, got ${INITIAL_SIM_STATE.confidence}`,
    );
    assert.equal(INITIAL_SIM_STATE.inferenceMs, 18);
    assert.equal(INITIAL_SIM_STATE.role, "chef");
    assert.equal(INITIAL_SIM_STATE.sensitivity, "medium");
  });

  it("2. Straight-arm deploy enters deploying while keeping fireActive & blanketLoaded true until completeDeploymentState()", () => {
    const res = processRobotQuery("Deploy the fire blanket", INITIAL_SIM_STATE);

    assert.equal(res.robotCommand, "deploy_blanket");
    assert.equal(res.nextState.status, "deploying");
    assert.equal(res.nextState.fireActive, true);
    assert.equal(res.nextState.blanketLoaded, true);
    assert.equal(res.nextState.manualStop, false);
    assert.equal(res.badgeTone, "deploy");
    assert.match(res.reply, /14×14″/);
    assert.doesNotMatch(res.reply, /14×14"/);

    // Calling completeDeploymentState before deploying must be a safe no-op.
    const premature = completeDeploymentState(INITIAL_SIM_STATE);
    assert.deepEqual(premature, INITIAL_SIM_STATE);

    // Completing deployment transitions cleanly to extinguished and unloads blanket.
    const completed = completeDeploymentState(res.nextState);
    assert.equal(completed.status, "extinguished");
    assert.equal(completed.fireActive, false);
    assert.equal(completed.blanketLoaded, false);
    assert.equal(completed.confidence, 0);
    assert.equal(completed.manualStop, false);

    // Refuses deployment if no active flame or blanket already deployed.
    const noFlameReply = processRobotQuery(
      "Deploy the fire blanket",
      { ...INITIAL_SIM_STATE, status: "patrolling", fireActive: false, confidence: 0 },
    );
    assert.equal(noFlameReply.robotCommand, undefined);
    assert.equal(noFlameReply.nextState.blanketLoaded, true);

    const alreadyDeployedReply = processRobotQuery("Deploy the fire blanket", completed);
    assert.equal(alreadyDeployedReply.robotCommand, undefined);
    assert.equal(alreadyDeployedReply.nextState.status, "extinguished");
  });

  it("3. Immediate hardware/app E-Stop mid-deployment blocks completion and preserves fireActive & blanketLoaded", () => {
    const deployRes = processRobotQuery("Deploy the fire blanket", INITIAL_SIM_STATE);
    assert.equal(deployRes.nextState.status, "deploying");

    const estopRes = processRobotQuery("Manual Emergency Stop", deployRes.nextState);
    assert.equal(estopRes.robotCommand, "manual_stop");
    assert.equal(estopRes.nextState.status, "estopped");
    assert.equal(estopRes.nextState.manualStop, true);
    assert.equal(estopRes.nextState.fireActive, true);
    assert.equal(estopRes.nextState.blanketLoaded, true);
    assert.equal(estopRes.badgeTone, "stop");
    assert.match(estopRes.reply, /halted|stopped|locked\s*out/i);

    // Delayed completion callback after E-Stop must NOT extinguish or unload blanket.
    const afterAttemptedComplete = completeDeploymentState(estopRes.nextState);
    assert.equal(afterAttemptedComplete.status, "estopped");
    assert.equal(afterAttemptedComplete.manualStop, true);
    assert.equal(afterAttemptedComplete.fireActive, true);
    assert.equal(afterAttemptedComplete.blanketLoaded, true);

    // Even if status were still "deploying" with manualStop=true, completion is blocked.
    const guardState: RobotSimState = {
      ...deployRes.nextState,
      status: "deploying",
      manualStop: true,
    };
    const blocked = completeDeploymentState(guardState);
    assert.equal(blocked.status, "deploying");
    assert.equal(blocked.fireActive, true);
    assert.equal(blocked.blanketLoaded, true);
  });

  it("4. Immediate E-Stop override refuses deployment while manualStop is true and never emits deploy_blanket", () => {
    const estoppedState: RobotSimState = {
      ...INITIAL_SIM_STATE,
      status: "estopped",
      manualStop: true,
    };

    const deployAttempts = [
      "Deploy the fire blanket",
      "Deploy the blanket now",
      "Go ahead and extinguish the fire",
      "Smother the pan fire",
    ];

    for (const prompt of deployAttempts) {
      const res = processRobotQuery(prompt, estoppedState);
      assert.notEqual(
        res.robotCommand,
        "deploy_blanket",
        `Expected deploy_blanket to be blocked for prompt: ${prompt}`,
      );
      assert.equal(res.robotCommand, undefined);
      assert.equal(res.badgeTone, "stop");
      assert.equal(res.nextState.manualStop, true);
      assert.equal(res.nextState.status, "estopped");
      assert.equal(res.nextState.fireActive, true);
      assert.equal(res.nextState.blanketLoaded, true);
      assert.match(res.reply, /blocked|emergency stop|e-stop/i);
    }
  });

  it("5. 'Hold / Dismiss' preserves fireActive: true while returning dismiss_alert", () => {
    const res = processRobotQuery("Hold / Dismiss", INITIAL_SIM_STATE);

    assert.equal(res.robotCommand, "dismiss_alert");
    assert.equal(res.nextState.fireActive, true);
    assert.equal(res.nextState.blanketLoaded, true);
    assert.equal(res.nextState.manualStop, false);
    assert.equal(res.nextState.status, INITIAL_SIM_STATE.status);
    assert.equal(res.badgeTone, "ok");
    assert.match(res.reply, /stowed|holding|stand\s*down/i);
  });

  it("6. Zero water/electrical-fire misuse & zero-overclaim safety: small pan fires only, zero water, no spill cleanup, not a replacement for UL-300 / extinguishers / 911", () => {
    const queries = [
      "Can you clean spills?",
      "Spray water on the fire",
      "Do you clean spills?",
      "Can I spray water on a grease or electrical fire?",
    ];

    for (const prompt of queries) {
      const res = processRobotQuery(prompt, INITIAL_SIM_STATE);
      assert.equal(res.robotCommand, undefined);
      assert.deepEqual(res.nextState, INITIAL_SIM_STATE);
      assert.match(res.badgeText, /fire only|zero water/i);
      assert.match(
        res.reply,
        /small(?:,\s*contained)?\s+(?:commercial\s+)?kitchen(?:\s+pan)?\s+fires\s+only/i,
      );
      assert.match(res.reply, /zero water/i);
      assert.match(res.reply, /grease|electrical/i);
      assert.match(res.reply, /(?:no|zero) spill cleanup/i);
      assert.match(res.reply, /14×14″/);
      assert.match(res.reply, /not a (?:substitute|replacement)/i);
    }

    // Zero-overclaim prototype scope check: never claims to replace UL-300 / UL-listed suppression or 911.
    const scopeRes = processRobotQuery(
      "Does Pyro replace UL-300 hood suppression or calling 911?",
      INITIAL_SIM_STATE,
    );
    assert.equal(scopeRes.robotCommand, undefined);
    assert.deepEqual(scopeRes.nextState, INITIAL_SIM_STATE);
    assert.match(
      scopeRes.reply,
      /small(?:,\s*contained)?\s+(?:commercial\s+)?kitchen(?:\s+pan)?\s+fires\s+only/i,
    );
    assert.match(scopeRes.reply, /not a (?:substitute|replacement)/i);
    assert.match(
      scopeRes.reply,
      /hood\s+suppression|ul[-\s]?(?:300|listed)|extinguishers?/i,
    );
    assert.match(scopeRes.reply, /911|emergency|evacuation/i);

    // Verify story safety scope mirrors the exact same safety boundaries.
    const scopeCopy = `${SAFETY_SCOPE.summary} ${SAFETY_SCOPE.notice}`;
    assert.match(
      scopeCopy,
      /small(?:,\s*contained)?\s+(?:commercial\s+)?kitchen(?:\s+pan)?\s+fires\s+only/i,
    );
    assert.match(scopeCopy, /zero water/i);
    assert.match(scopeCopy, /(?:no|zero) spill cleanup/i);
    assert.match(scopeCopy, /not a (?:substitute|replacement)/i);
    assert.match(
      scopeCopy,
      /hood\s+suppression|ul[-\s]?(?:300|listed)|extinguishers?/i,
    );
    assert.match(scopeCopy, /911|emergency|evacuation/i);
    assert.ok(
      SAFETY_SCOPE.points.some((p) => /(?:zero|no) spill cleanup/i.test(p)),
      "SAFETY_SCOPE.points should explicitly state zero/no spill cleanup",
    );
    assert.ok(
      SAFETY_SCOPE.points.some((p) => /zero water/i.test(p) && /grease|electrical/i.test(p)),
      "SAFETY_SCOPE.points should explicitly state zero water (grease/electrical fire hazard)",
    );
  });

  it("7. 'Reset manual stop' clears manualStop, reloads the 14×14″ blanket, and returns to patrolling", () => {
    const estoppedUnloaded: RobotSimState = {
      ...INITIAL_SIM_STATE,
      status: "estopped",
      manualStop: true,
      fireActive: true,
      blanketLoaded: false,
    };

    const res = processRobotQuery("Reset manual stop", estoppedUnloaded);
    assert.equal(res.robotCommand, "reset_system");
    assert.equal(res.nextState.manualStop, false);
    assert.equal(res.nextState.blanketLoaded, true);
    assert.equal(res.nextState.fireActive, false);
    assert.equal(res.nextState.confidence, 0);
    assert.equal(res.nextState.status, "patrolling");
    assert.equal(res.badgeTone, "ok");
    assert.match(res.reply, /manual emergency stop cleared/i);
    assert.match(res.reply, /14×14″/);
    assert.doesNotMatch(res.reply, /14×14"/);

    // Verify reset from extinguished state also reloads blanket and returns to patrolling.
    const extinguishedState: RobotSimState = {
      ...INITIAL_SIM_STATE,
      status: "extinguished",
      fireActive: false,
      blanketLoaded: false,
      confidence: 0,
    };
    const reloadRes = processRobotQuery("Reset & reload blanket", extinguishedState);
    assert.equal(reloadRes.robotCommand, "reset_system");
    assert.equal(reloadRes.nextState.status, "patrolling");
    assert.equal(reloadRes.nextState.blanketLoaded, true);
    assert.equal(reloadRes.nextState.manualStop, false);
  });

  it("8. computeEffectiveConfidence scales cleanly across low/medium/high and stays within 0..99.4", () => {
    const low = computeEffectiveConfidence(BASE_FIRE_CONFIDENCE, "low", true);
    const med = computeEffectiveConfidence(BASE_FIRE_CONFIDENCE, "medium", true);
    const high = computeEffectiveConfidence(BASE_FIRE_CONFIDENCE, "high", true);

    assert.equal(low, 92.2);
    assert.equal(med, 96.4);
    assert.equal(high, 98.8);
    assert.ok(low < med && med < high, "Expected strict monotonic scaling low < medium < high");

    // Inactive fire always yields 0 regardless of sensitivity or base confidence.
    for (const level of ["low", "medium", "high"] as const) {
      assert.equal(computeEffectiveConfidence(BASE_FIRE_CONFIDENCE, level, false), 0);
      assert.equal(computeEffectiveConfidence(99.4, level, false), 0);
    }

    // Upper and lower clamping bounds [0, 99.4].
    assert.equal(computeEffectiveConfidence(99, "high", true), 99.4);
    assert.equal(computeEffectiveConfidence(150, "high", true), 99.4);
    assert.equal(computeEffectiveConfidence(2, "low", true), 0);
    assert.equal(computeEffectiveConfidence(-10, "medium", true), 0);

    for (const base of [-25, 0, 3.5, 50, 96.4, 98.5, 120]) {
      for (const level of ["low", "medium", "high"] as const) {
        const value = computeEffectiveConfidence(base, level, true);
        assert.ok(
          value >= 0 && value <= 99.4,
          `Out-of-range confidence ${value} for base=${base}, level=${level}`,
        );
      }
    }
  });

  it("9. buildDetectionEventJson preserves valid detection telemetry schema across fire, deploying, extinguished, patrol, and E-stop states", () => {
    const requiredKeys = [
      "type",
      "confidence",
      "zone",
      "standoff_cm",
      "sensitivity",
      "blanket_status",
      "timestamp",
    ] as const;

    const assertHasRequiredKeys = (event: Record<string, unknown>): void => {
      for (const key of requiredKeys) {
        assert.ok(key in event, `Expected key "${key}" in detection event JSON`);
      }
    };

    // Active fire above 80% confidence
    const fireEvent = buildDetectionEventJson(INITIAL_SIM_STATE);
    assertHasRequiredKeys(fireEvent as unknown as Record<string, unknown>);
    assert.equal(fireEvent.type, "fire");
    assert.equal(fireEvent.confidence, 0.964);
    assert.ok(fireEvent.confidence > 0.8, "Expected normalized fire confidence above 0.80");
    assert.equal(fireEvent.zone, "Grill, pan 2");
    assert.equal(fireEvent.standoff_cm, 42);
    assert.equal(fireEvent.sensitivity, "medium");
    assert.equal(fireEvent.blanket_status, "loaded");
    assert.match(fireEvent.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(!Number.isNaN(Date.parse(fireEvent.timestamp)));

    // Deploying state during straight-arm deployment
    const deployingState = processRobotQuery("Deploy the fire blanket", INITIAL_SIM_STATE).nextState;
    const deployingEvent = buildDetectionEventJson(deployingState);
    assertHasRequiredKeys(deployingEvent as unknown as Record<string, unknown>);
    assert.equal(deployingEvent.type, "fire");
    assert.equal(deployingEvent.confidence, 0.964);
    assert.equal(deployingEvent.blanket_status, "deploying");

    // Extinguished state after deployment completes
    const extinguishedState = completeDeploymentState(deployingState);
    const extinguishedEvent = buildDetectionEventJson(extinguishedState);
    assertHasRequiredKeys(extinguishedEvent as unknown as Record<string, unknown>);
    assert.equal(extinguishedEvent.type, "clear");
    assert.equal(extinguishedEvent.confidence, 0);
    assert.equal(extinguishedEvent.blanket_status, "deployed");

    // Patrol standby (clear, blanket loaded)
    const patrolState = processRobotQuery("Reset & reload blanket", extinguishedState).nextState;
    const patrolEvent = buildDetectionEventJson(patrolState);
    assertHasRequiredKeys(patrolEvent as unknown as Record<string, unknown>);
    assert.equal(patrolEvent.type, "clear");
    assert.equal(patrolEvent.confidence, 0);
    assert.equal(patrolEvent.blanket_status, "loaded");

    // Mid-deploy E-Stop keeps fire active and blanket_status="loaded"
    const estopMidDeploy = processRobotQuery("Manual Emergency Stop", deployingState).nextState;
    const estopEvent = buildDetectionEventJson(estopMidDeploy);
    assert.equal(estopEvent.type, "fire");
    assert.equal(estopEvent.blanket_status, "loaded");

    // Already-normalized fractional confidence (<= 1) is preserved cleanly
    const fractionalEvent = buildDetectionEventJson({
      ...INITIAL_SIM_STATE,
      confidence: 0.875,
    });
    assert.equal(fractionalEvent.confidence, 0.875);
  });

  it("10. All 14 ROBOT_COMPONENTS have unique IDs, single-sentence descriptions, valid focusAngles, and Unicode ″", () => {
    assert.equal(ROBOT_COMPONENTS.length, 14);
    assert.equal(COMPONENT_BY_ID.size, 14);

    const seenIds = new Set<string>();
    let unicodeBlanketDimensionHits = 0;

    for (const component of ROBOT_COMPONENTS) {
      assert.ok(component.id.length > 0, "Component ID must be non-empty");
      assert.ok(!seenIds.has(component.id), `Duplicate component ID: ${component.id}`);
      seenIds.add(component.id);
      assert.equal(COMPONENT_BY_ID.get(component.id), component);

      // Single-sentence description: ends with '.' and has exactly one sentence terminator
      // once decimal numbers like "35.5", "4.5", or "7.4" are masked.
      const trimmedDesc = component.description.trim();
      assert.ok(
        trimmedDesc.endsWith("."),
        `Description for ${component.id} must end with a period`,
      );
      const maskedDecimals = trimmedDesc.replace(/\d+\.\d+/g, "NUM");
      const terminators = maskedDecimals.match(/[.!?]/g) ?? [];
      assert.equal(
        terminators.length,
        1,
        `Description for ${component.id} must be a single sentence (found ${terminators.length} terminators): ${trimmedDesc}`,
      );

      // Valid focusAngles: 2-tuple [yaw, pitch] of finite numbers within radian bounds.
      assert.ok(
        Array.isArray(component.focusAngles) && component.focusAngles.length === 2,
        `focusAngles for ${component.id} must be a 2-element tuple`,
      );
      const [yaw, pitch] = component.focusAngles;
      assert.ok(Number.isFinite(yaw), `yaw for ${component.id} must be finite`);
      assert.ok(Number.isFinite(pitch), `pitch for ${component.id} must be finite`);
      assert.ok(
        Math.abs(yaw) <= Math.PI,
        `yaw for ${component.id} out of range: ${yaw}`,
      );
      assert.ok(
        Math.abs(pitch) <= Math.PI / 2,
        `pitch for ${component.id} out of range: ${pitch}`,
      );

      // No straight double-quote in inch notation (must use Unicode ″ U+2033).
      const textFields = [
        component.name,
        component.shortLabel,
        component.subsystem,
        component.description,
        component.spec,
        component.material,
        component.interfaceSpec,
      ];
      for (const field of textFields) {
        assert.doesNotMatch(
          field,
          /14[×x]14"/,
          `Straight quote found in 14×14 dimension for ${component.id}: ${field}`,
        );
        assert.doesNotMatch(
          field,
          /"/,
          `Unexpected straight double-quote in ${component.id}: ${field}`,
        );
        if (field.includes("14×14″")) {
          unicodeBlanketDimensionHits += 1;
        }
      }
    }

    assert.ok(
      unicodeBlanketDimensionHits >= 4,
      `Expected Unicode 14×14″ dimension in fire-blanket & blanket-arm metadata (found ${unicodeBlanketDimensionHits})`,
    );

    // Cross-check story & quick prompt strings also use Unicode 14×14″ (never straight ").
    const sharedCopy = [
      ...QUICK_PROMPTS.map((q) => q.label),
      ...HOW_IT_WORKS_STEPS.flatMap((s) => [s.title, s.detail]),
      ...ENGINEERING_SPECS.flatMap((r) => [r.value, r.detail]),
      ...SAFETY_SCOPE.points,
    ];
    for (const copy of sharedCopy) {
      assert.doesNotMatch(copy, /14[×x]14"/, `Straight quote in 14×14 dimension: ${copy}`);
    }
    assert.ok(
      sharedCopy.some((c) => c.includes("14×14″")),
      "Expected Unicode 14×14″ in story/prompt copy",
    );
  });

  it("11. Hold -> Deploy recovery keeps Deploy blanket actionable while E-Stop remains authoritative", () => {
    // 1. Click Hold while pan fire is active: alert is held, fire remains active, blanket stays loaded, E-Stop clear
    const holdRes = processRobotQuery("Hold / Dismiss", INITIAL_SIM_STATE);
    assert.equal(holdRes.robotCommand, "dismiss_alert");
    assert.equal(holdRes.badgeTone, "ok");
    assert.equal(holdRes.nextState.fireActive, true);
    assert.equal(holdRes.nextState.blanketLoaded, true);
    assert.equal(holdRes.nextState.manualStop, false);
    assert.equal(holdRes.nextState.status, "fire_detected");

    // 2. Recover directly from Hold -> Deploy blanket without requiring reset
    const deployAfterHold = processRobotQuery("Deploy the fire blanket", holdRes.nextState);
    assert.equal(deployAfterHold.robotCommand, "deploy_blanket");
    assert.equal(deployAfterHold.badgeTone, "deploy");
    assert.equal(deployAfterHold.nextState.status, "deploying");
    assert.equal(deployAfterHold.nextState.fireActive, true);
    assert.equal(deployAfterHold.nextState.blanketLoaded, true);
    assert.equal(deployAfterHold.nextState.manualStop, false);

    // 3. Completing Hold -> Deploy finishes cleanly in extinguished state
    const completedAfterHold = completeDeploymentState(deployAfterHold.nextState);
    assert.equal(completedAfterHold.status, "extinguished");
    assert.equal(completedAfterHold.fireActive, false);
    assert.equal(completedAfterHold.blanketLoaded, false);
    assert.equal(completedAfterHold.confidence, 0);

    // 4. E-Stop remains authoritative both during Hold and mid-recovery Deploy
    const estopDuringHold = processRobotQuery("Manual Emergency Stop", holdRes.nextState);
    assert.equal(estopDuringHold.robotCommand, "manual_stop");
    assert.equal(estopDuringHold.nextState.status, "estopped");
    assert.equal(estopDuringHold.nextState.manualStop, true);
    const blockedDeployAfterHoldEstop = processRobotQuery(
      "Deploy the fire blanket",
      estopDuringHold.nextState,
    );
    assert.equal(blockedDeployAfterHoldEstop.robotCommand, undefined);
    assert.equal(blockedDeployAfterHoldEstop.badgeTone, "stop");
    assert.equal(blockedDeployAfterHoldEstop.nextState.manualStop, true);

    const estopDuringRecovery = processRobotQuery(
      "Manual Emergency Stop",
      deployAfterHold.nextState,
    );
    assert.equal(estopDuringRecovery.robotCommand, "manual_stop");
    assert.equal(estopDuringRecovery.nextState.status, "estopped");
    assert.equal(estopDuringRecovery.nextState.manualStop, true);
    assert.equal(
      completeDeploymentState(estopDuringRecovery.nextState).status,
      "estopped",
      "E-Stop during Hold -> Deploy recovery must prevent deployment completion",
    );

    // 5. Phone console UI wiring verifies E-Stop takes precedence and disables deploy while engaged
    const rootDir = fileURLToPath(new URL("..", import.meta.url));
    const phoneConsoleSrc = readFileSync(
      path.join(rootDir, "src", "ui", "phoneConsole.ts"),
      "utf8",
    );
    assert.match(
      phoneConsoleSrc,
      /const\s+HOLDING_COPY\s*=\s*["']Holding\. Pyro is still watching[^"']*["']/,
      "Expected phoneConsole.ts to define HOLDING_COPY",
    );
    assert.match(
      phoneConsoleSrc,
      /if\s*\(\s*simState\.manualStop\s*\|\|\s*simState\.status\s*===\s*["']estopped["']\s*\)\s*\{[\s\S]{0,220}tone\s*=\s*["']is-stop["']/,
      "Expected E-Stop check to take precedence ahead of Holding/Deploy state banner",
    );
    assert.match(
      phoneConsoleSrc,
      /btnConfirmDeploy\.disabled\s*=\s*[\s\S]{0,180}simState\.manualStop/,
      "Expected Deploy blanket button to stay disabled whenever manualStop is engaged",
    );
  });

  it("12. Enforces the autonomous >=20% passive AEGIS-DRAG safety contract, zero water/electrical misuse, and immediate hardware/app E-Stop override", () => {
    const rootDir = fileURLToPath(new URL("..", import.meta.url));

    // 1. Hardware component specs must declare autonomous 20% passive AEGIS-DRAG & hardware E-Stop override.
    const blanketArm = COMPONENT_BY_ID.get("blanket-arm");
    const fireBlanket = COMPONENT_BY_ID.get("fire-blanket");
    const unoQ = COMPONENT_BY_ID.get("arduino-uno-q");
    const manualStop = COMPONENT_BY_ID.get("manual-stop");
    assert.ok(blanketArm && fireBlanket && unoQ && manualStop);

    const armCopy = `${blanketArm.name} ${blanketArm.description} ${blanketArm.spec}`;
    assert.match(armCopy, /aegis-?drag/i);
    assert.match(armCopy, /passive/i);
    assert.match(armCopy, /20\s*%/);
    assert.match(armCopy, /zero\s+(?:actuators?|motors?|motorized\s+arms?)/i);

    const unoCopy = `${unoQ.description} ${unoQ.spec} ${unoQ.interfaceSpec}`;
    assert.match(unoCopy, /20\s*%/);
    assert.match(unoCopy, /0\.25\s*ft|7\.62\s*cm/i);
    assert.match(unoCopy, /e-?stop|emergency\s*stop/i);

    const stopCopy = `${manualStop.description} ${manualStop.spec} ${manualStop.interfaceSpec}`;
    assert.match(stopCopy, /override/i);
    assert.match(stopCopy, /hardwired/i);
    assert.match(stopCopy, /20\s*%/);

    // 2. Story specs (including BUILD_STAGES) must enforce autonomous 20% passive AEGIS-DRAG, 0.25 ft stop, zero water, and hardware + app E-Stop override.
    const storySafetyCorpus = [
      HERO_COPY.lead,
      WHAT_IS_PYRO.lead,
      ...BUILD_STAGES.flatMap((s) => [s.title, s.label, s.summary, s.detail]),
      ...HOW_IT_WORKS_STEPS.flatMap((s) => [s.title, s.detail]),
      ...SIGNAL_FLOW_STEPS.flatMap((s) => [s.title, s.detail]),
      ...WHY_CHOOSE_PYRO.pillars.flatMap((p) => [p.title, p.summary]),
      SAFETY_SCOPE.summary,
      SAFETY_SCOPE.notice,
      ...SAFETY_SCOPE.points,
      ...ENGINEERING_SPECS.flatMap((r) => [r.value, r.detail]),
    ].join("\n");

    assert.match(
      storySafetyCorpus,
      /(?:>|at|above|exceeds?|passes?|locks?\s+on\s+at)\s*20\s*%/i,
      "Expected story specs to state the 20% fire-confidence autonomous lock threshold",
    );
    assert.match(
      storySafetyCorpus,
      /aegis-?drag/i,
      "Expected story specs to describe the passive AEGIS-DRAG floor-dragging fire blanket",
    );
    assert.match(
      storySafetyCorpus,
      /0\.25\s*ft|7\.62\s*cm/i,
      "Expected story specs to specify the 0.25 ft (7.62 cm) calibrated camera-to-fire stop",
    );
    assert.match(
      storySafetyCorpus,
      /zero water/i,
      "Expected story specs to enforce zero water",
    );
    assert.match(
      storySafetyCorpus,
      /hardwired[\w\s-]*(?:nc\s+)?(?:kill\s+switch|mushroom\s+(?:switch|e-?stop)|e-?stop)/i,
      "Expected story specs to require immediate hardware E-Stop override",
    );
    assert.match(
      storySafetyCorpus,
      /(?:app|web|\/ws\/control)\s+(?:e-?stop|emergency\s+stop)/i,
      "Expected story specs to require immediate app/web E-Stop override",
    );

    // Zero stale human-gate or deprecated mechanical wording in story.ts or components.ts.
    const deprecatedSafetyPatterns = [
      /human-confirmed\s+interlock/i,
      /requires\s+explicit\s+operator\s+confirmation/i,
      /waits\s+for\s+human\s+confirmation/i,
      /waits\s+for\s+staff\s+to\s+tap/i,
      /human\s+sign-off\s+on\s+every\s+move/i,
      /a\s+person\s+always\s+confirms/i,
      /only\s+after\s+(?:a\s+person\s+)?confirm/i,
      /asks\s+a\s+chef\s+before\s+it\s+acts/i,
      /\b(?:claw|claws|gripper|grippers|pincer|pincers|folded)\b/i,
    ];
    const componentsCorpus = ROBOT_COMPONENTS.flatMap((c) => [
      c.name,
      c.description,
      c.spec,
      c.interfaceSpec,
    ]).join("\n");
    for (const pattern of deprecatedSafetyPatterns) {
      assert.doesNotMatch(
        storySafetyCorpus,
        pattern,
        `Found deprecated safety/hardware copy in story.ts matching ${pattern}`,
      );
      assert.doesNotMatch(
        componentsCorpus,
        pattern,
        `Found deprecated safety/hardware copy in components.ts matching ${pattern}`,
      );
    }

    // 3. Assistant runtime enforces the strictly >20% auto-deploy threshold boundary and hardware/app E-Stop contract.
    for (const conf of [20.1, 85.0]) {
      const aboveAlert = formatFireAlertReply("Grill, pan 2", conf);
      assert.match(aboveAlert, /above\s*20\s*%/i);
      assert.match(aboveAlert, /aegis-?drag/i);
      assert.match(aboveAlert, /0\.25\s*ft|7\.62\s*cm/i);
      assert.match(aboveAlert, /auto(?:matic(?:ally)?|-?deploy)/i);
      assert.match(aboveAlert, /e-?stop/i);
    }

    for (const conf of [19.5, 19.9, 20.0]) {
      const belowAlert = formatFireAlertReply("Grill, pan 2", conf);
      assert.match(belowAlert, /below\s*20\s*%/i);
      assert.doesNotMatch(belowAlert, /automatically\s+locking/i);
    }

    const autoPolicyRes = processRobotQuery("Does Pyro deploy automatically?", INITIAL_SIM_STATE);
    assert.equal(autoPolicyRes.robotCommand, undefined);
    assert.deepEqual(autoPolicyRes.nextState, INITIAL_SIM_STATE);
    assert.match(autoPolicyRes.reply, /20\s*%/);
    assert.match(autoPolicyRes.reply, /aegis-?drag/i);
    assert.match(autoPolicyRes.reply, /14×14″/);
    assert.match(autoPolicyRes.reply, /no\s+human\s+permission\s+required/i);
    assert.match(autoPolicyRes.reply, /app\s+(?:emergency\s+stop|e-?stop)/i);
    assert.match(autoPolicyRes.reply, /hardwired[\w\s-]*(?:e-?stop|kill\s+switch)/i);

    // 4. index.html reflects autonomous 20% passive AEGIS-DRAG deploy, 0.25 ft stop, zero water, instant E-Stop override, and Reassemble -> In Action order.
    const indexHtml = readFileSync(path.join(rootDir, "index.html"), "utf8");
    assert.match(
      indexHtml,
      /autonomous(?:ly)?[\s\S]{0,180}20\s*%|20\s*%[\s\S]{0,180}autonomous(?:ly)?/i,
      "Expected index.html to describe autonomous deployment above 20% fire confidence",
    );
    assert.match(
      indexHtml,
      /aegis-?drag/i,
      "Expected index.html to describe the passive AEGIS-DRAG floor-dragging fire blanket",
    );
    assert.match(
      indexHtml,
      /zero\s+water/i,
      "Expected index.html to enforce zero water",
    );
    assert.match(
      indexHtml,
      /(?:instant|immediate)[\s\S]{0,60}(?:emergency\s*stop|e-?stop)/i,
      "Expected index.html to state immediate Emergency Stop override",
    );
    assert.doesNotMatch(
      indexHtml,
      /asks\s+a\s+chef\s+before\s+it\s+acts|\b(?:claw|claws|gripper|grippers)\b/i,
      "index.html must not contain deprecated human-gate or claw/gripper copy",
    );
    assert.equal(
      BUILD_STAGES[BUILD_STAGES.length - 1]?.id,
      "reassemble",
      "BUILD_STAGES must conclude with Reassemble before In Action",
    );
    const reassembleIdx = indexHtml.indexOf('data-build-stage="reassemble"');
    const actionStageIdx = indexHtml.indexOf('id="action-stage"');
    assert.ok(
      reassembleIdx !== -1 && actionStageIdx !== -1 && reassembleIdx < actionStageIdx,
      "Reassemble stage must cleanly precede #action-stage (In Action) in index.html",
    );
  });
});
