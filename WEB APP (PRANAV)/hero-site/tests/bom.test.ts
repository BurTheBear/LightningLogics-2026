import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { COMPONENT_BY_ID, ROBOT_COMPONENTS } from "../src/data/components.ts";
import {
  BUILD_STAGES,
  ENGINEERING_SPECS,
  HERO_COPY,
  HOW_IT_WORKS_STEPS,
  KITCHEN_ZONES,
  PHONE_COPY,
  PROBLEM_STATEMENT,
  PRODUCT_LINKS,
  ROLE_VIEWS,
  SAFETY_SCOPE,
  SIGNAL_FLOW_STEPS,
  TEAM_CREDITS,
  WHAT_IS_PYRO,
  WHY_CHOOSE_PYRO,
} from "../src/data/story.ts";

function parseMassGrams(massG: string): number {
  const match = /^\s*(\d+(?:\.\d+)?)\s*g\b/i.exec(massG);
  assert.ok(match, `Unable to parse mass in grams from "${massG}"`);
  const grams = Number(match[1]);
  assert.ok(Number.isFinite(grams) && grams > 0, `Mass must be positive finite grams: "${massG}"`);
  return grams;
}

function collectStrings(value: unknown, path: string, out: Array<{ path: string; text: string }>): void {
  if (typeof value === "string") {
    out.push({ path, text: value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectStrings(item, `${path}[${index}]`, out));
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      collectStrings(nested, `${path}.${key}`, out);
    }
  }
}

describe("PyroBot BOM, typography, zones, and safety scope", () => {
  it("1. Has exactly 14 components with unique IDs, valid specs/focusAngles, and total mass between 900 g and 1500 g", () => {
    assert.equal(ROBOT_COMPONENTS.length, 14);
    assert.equal(COMPONENT_BY_ID.size, 14);

    const seenIds = new Set<string>();
    let totalMassG = 0;

    for (const component of ROBOT_COMPONENTS) {
      assert.equal(typeof component.id, "string");
      assert.ok(component.id.trim().length > 0, "Component ID must be non-empty");
      assert.ok(!seenIds.has(component.id), `Duplicate component ID: ${component.id}`);
      seenIds.add(component.id);
      assert.equal(COMPONENT_BY_ID.get(component.id), component);

      assert.ok(component.name.trim().length > 0, `name must be non-empty for ${component.id}`);
      assert.ok(component.shortLabel.trim().length > 0, `shortLabel must be non-empty for ${component.id}`);
      assert.ok(component.subsystem.trim().length > 0, `subsystem must be non-empty for ${component.id}`);
      assert.ok(component.description.trim().length > 0, `description must be non-empty for ${component.id}`);
      assert.ok(component.spec.trim().length > 0, `spec must be non-empty for ${component.id}`);
      assert.ok(component.massG.trim().length > 0, `massG must be non-empty for ${component.id}`);
      assert.ok(component.material.trim().length > 0, `material must be non-empty for ${component.id}`);
      assert.ok(
        component.interfaceSpec.trim().length > 0,
        `interfaceSpec must be non-empty for ${component.id}`,
      );

      for (const [vecName, vec] of [
        ["explodeOffset", component.explodeOffset],
        ["explodeRotation", component.explodeRotation],
        ["anchorLocal", component.anchorLocal],
      ] as const) {
        assert.ok(
          Array.isArray(vec) && vec.length === 3 && vec.every((n) => Number.isFinite(n)),
          `${vecName} must be a finite 3-tuple for ${component.id}`,
        );
      }

      assert.ok(
        Array.isArray(component.focusAngles) && component.focusAngles.length === 2,
        `focusAngles must be a 2-tuple for ${component.id}`,
      );
      const [yaw, pitch] = component.focusAngles;
      assert.ok(Number.isFinite(yaw), `focusAngles yaw must be finite for ${component.id}`);
      assert.ok(Number.isFinite(pitch), `focusAngles pitch must be finite for ${component.id}`);
      assert.ok(Math.abs(yaw) <= Math.PI, `focusAngles yaw out of bounds for ${component.id}: ${yaw}`);
      assert.ok(
        Math.abs(pitch) <= Math.PI / 2,
        `focusAngles pitch out of bounds for ${component.id}: ${pitch}`,
      );

      totalMassG += parseMassGrams(component.massG);
    }

    assert.ok(
      totalMassG > 900 && totalMassG < 1500,
      `Expected total parsed mass between 900 g and 1500 g, got ${totalMassG} g`,
    );
  });

  it("2. Uses Unicode ″ (U+2033) for inches and … (U+2026) for ellipses with zero straight-quote inches or '...' across components.ts and story.ts", () => {
    const componentsStrings: Array<{ path: string; text: string }> = [];
    collectStrings(ROBOT_COMPONENTS, "ROBOT_COMPONENTS", componentsStrings);

    const storyStrings: Array<{ path: string; text: string }> = [];
    collectStrings(
      {
        HERO_COPY,
        PHONE_COPY,
        WHAT_IS_PYRO,
        BUILD_STAGES,
        SIGNAL_FLOW_STEPS,
        WHY_CHOOSE_PYRO,
        KITCHEN_ZONES,
        PRODUCT_LINKS,
        PROBLEM_STATEMENT,
        HOW_IT_WORKS_STEPS,
        ROLE_VIEWS,
        SAFETY_SCOPE,
        TEAM_CREDITS,
        ENGINEERING_SPECS,
      },
      "story",
      storyStrings,
    );

    let componentsUnicodeInches = 0;
    let storyUnicodeInches = 0;
    let unicodeEllipses = 0;

    for (const { path, text } of componentsStrings) {
      assert.doesNotMatch(
        text,
        /\d\s*"/,
        `Straight ASCII double-quote inch mark found in ${path}: ${text}`,
      );
      assert.doesNotMatch(
        text,
        /14\s*[×x]\s*14"/i,
        `Straight ASCII quote in 14×14 dimension in ${path}: ${text}`,
      );
      assert.doesNotMatch(text, /\.\.\./, `ASCII '...' ellipsis found in ${path}: ${text}`);
      if (text.includes("14×14\u2033")) {
        componentsUnicodeInches += 1;
      }
      if (text.includes("\u2026")) {
        unicodeEllipses += 1;
      }
    }

    for (const { path, text } of storyStrings) {
      assert.doesNotMatch(
        text,
        /\d\s*"/,
        `Straight ASCII double-quote inch mark found in ${path}: ${text}`,
      );
      assert.doesNotMatch(
        text,
        /14\s*[×x]\s*14"/i,
        `Straight ASCII quote in 14×14 dimension in ${path}: ${text}`,
      );
      assert.doesNotMatch(text, /\.\.\./, `ASCII '...' ellipsis found in ${path}: ${text}`);
      if (text.includes("14×14\u2033")) {
        storyUnicodeInches += 1;
      }
      if (text.includes("\u2026")) {
        unicodeEllipses += 1;
      }
    }

    assert.ok(componentsUnicodeInches > 0, "Expected 14×14″ (U+2033) in components.ts");
    assert.ok(storyUnicodeInches > 0, "Expected 14×14″ (U+2033) in story.ts");
    assert.ok(unicodeEllipses > 0, "Expected Unicode ellipsis … (U+2026) in story.ts");

    // Also inspect raw source files so comments or unexported constants cannot slip past.
    const componentsSource = readFileSync(
      fileURLToPath(new URL("../src/data/components.ts", import.meta.url)),
      "utf8",
    );
    const storySource = readFileSync(
      fileURLToPath(new URL("../src/data/story.ts", import.meta.url)),
      "utf8",
    );

    for (const [name, source] of [
      ["components.ts", componentsSource],
      ["story.ts", storySource],
    ] as const) {
      assert.doesNotMatch(source, /\.\.\./, `ASCII '...' found in raw ${name}`);
      assert.doesNotMatch(
        source,
        /14\s*[×x]\s*14\\?"/i,
        `Straight ASCII quote in 14×14 inch measurement found in raw ${name}`,
      );
      assert.doesNotMatch(
        source,
        /\d\\"/,
        `Escaped straight ASCII double-quote after digit found in raw ${name}`,
      );
      assert.ok(source.includes("14×14\u2033"), `Expected 14×14″ (U+2033) in raw ${name}`);
    }
  });

  it("3. KITCHEN_ZONES defines 5 distinct zones (grill, fryers, prep, pass, dish) with defaultStandoffCm in 35..60", () => {
    const expectedIds = ["grill", "fryers", "prep", "pass", "dish"];
    assert.equal(KITCHEN_ZONES.length, 5);

    const ids = KITCHEN_ZONES.map((z) => z.id);
    assert.equal(new Set(ids).size, 5, "Zone IDs must be distinct");
    assert.deepEqual(ids, expectedIds);

    for (const zone of KITCHEN_ZONES) {
      assert.ok(zone.label.trim().length > 0, `Zone ${zone.id} must have a non-empty label`);
      assert.ok(zone.shortLabel.trim().length > 0, `Zone ${zone.id} must have a non-empty shortLabel`);
      assert.ok(zone.note.trim().length > 0, `Zone ${zone.id} must have a non-empty note`);
      assert.ok(
        Number.isFinite(zone.defaultStandoffCm) &&
          zone.defaultStandoffCm >= 35 &&
          zone.defaultStandoffCm <= 60,
        `Zone ${zone.id} defaultStandoffCm (${zone.defaultStandoffCm}) must be in 35..60`,
      );
    }
  });

  it("4. SAFETY_SCOPE explicitly confirms small kitchen fires only, zero water, and no spill cleanup", () => {
    assert.ok(SAFETY_SCOPE.title.trim().length > 0);
    assert.ok(SAFETY_SCOPE.summary.trim().length > 0);
    assert.ok(SAFETY_SCOPE.notice.trim().length > 0);
    assert.ok(SAFETY_SCOPE.points.length >= 3);

    const combinedText = [
      SAFETY_SCOPE.summary,
      SAFETY_SCOPE.notice,
      ...SAFETY_SCOPE.points,
    ].join("\n");

    assert.match(SAFETY_SCOPE.summary, /small(?:,\s*contained)?\s+(?:commercial\s+)?(?:kitchen|pan)(?:\s+pan)?\s+fires\s+only/i);
    assert.match(combinedText, /small(?:,\s*contained)?\s+(?:commercial\s+)?kitchen(?:\s+pan)?\s+fires\s+only/i);
    assert.match(SAFETY_SCOPE.summary, /zero water/i);
    assert.match(combinedText, /zero water/i);
    assert.match(combinedText, /(?:no|zero) spill cleanup/i);

    assert.ok(
      SAFETY_SCOPE.points.some((p) => /small(?:,\s*contained)?\s+(?:commercial\s+)?kitchen(?:\s+pan)?\s+fires/i.test(p)),
      "SAFETY_SCOPE.points must confirm small kitchen fires only",
    );
    assert.ok(
      SAFETY_SCOPE.points.some((p) => /zero water/i.test(p)),
      "SAFETY_SCOPE.points must confirm zero water",
    );
    assert.ok(
      SAFETY_SCOPE.points.some((p) => /(?:zero|no) spill cleanup/i.test(p)),
      "SAFETY_SCOPE.points must confirm no/zero spill cleanup",
    );
    assert.match(combinedText, /not a (?:substitute|replacement)/i);
  });

  it("5. blanket-arm describes the 100% passive AEGIS-DRAG floor-drag frame (zero motors/claw/gripper) and fire-blanket describes the pre-spread passive blanket", () => {
    const blanketArm = COMPONENT_BY_ID.get("blanket-arm");
    const fireBlanket = COMPONENT_BY_ID.get("fire-blanket");

    assert.ok(blanketArm, 'Expected "blanket-arm" component in ROBOT_COMPONENTS');
    assert.ok(fireBlanket, 'Expected "fire-blanket" component in ROBOT_COMPONENTS');

    const blanketArmText = [
      blanketArm.name,
      blanketArm.shortLabel,
      blanketArm.subsystem,
      blanketArm.description,
      blanketArm.spec,
      blanketArm.material,
      blanketArm.interfaceSpec,
    ].join(" ");

    assert.match(blanketArmText, /aegis-?drag/i, "blanket-arm must describe the AEGIS-DRAG passive drag frame");
    assert.match(blanketArmText, /\bpassive\b/i, "blanket-arm must specify 100% passive floor-drag carrier");
    assert.match(blanketArmText, /zero\s+(?:actuators?|motors?|motorized\s+arms?)/i, "blanket-arm must confirm zero actuators/motors");
    assert.match(blanketArmText, /20\s*%/, "blanket-arm must specify the 20% fire-confidence trigger");
    assert.doesNotMatch(
      blanketArmText,
      /\b(?:claw|claws|gripper|grippers|pincer|pincers|dual[-\s]?servo|two[-\s]?servo|servo)\b/i,
      'blanket-arm must contain zero "claw", "gripper", "pincer", or servo wording',
    );

    const fireBlanketText = [
      fireBlanket.name,
      fireBlanket.shortLabel,
      fireBlanket.subsystem,
      fireBlanket.description,
      fireBlanket.spec,
      fireBlanket.material,
      fireBlanket.interfaceSpec,
    ].join(" ");

    assert.match(
      fireBlanketText,
      /\bpre[-\s]?spread\b/i,
      "fire-blanket must describe the pre-spread fire blanket",
    );
    assert.match(
      fireBlanketText,
      /\b(?:passive|floor-?drag\w*|aegis-?drag|mounted)\b/i,
      "fire-blanket must describe passive AEGIS-DRAG floor-drag mounting",
    );
    assert.match(
      fireBlanketText,
      /14×14\u2033/,
      "fire-blanket must specify the 14×14″ blanket dimension",
    );
    assert.match(
      fireBlanketText,
      /fire\s+blanket|fiberglass\s+(?:fire\s+)?blanket/i,
      "fire-blanket must describe the fiberglass fire blanket",
    );
    assert.match(
      fireBlanketText,
      /zero\s+water/i,
      "fire-blanket must reinforce zero water",
    );
    assert.doesNotMatch(
      fireBlanketText,
      /\bfolded\b/i,
      'fire-blanket must be pre-spread, not "folded"',
    );

    for (const component of ROBOT_COMPONENTS) {
      const copy = [
        component.name,
        component.shortLabel,
        component.subsystem,
        component.description,
        component.spec,
        component.material,
        component.interfaceSpec,
      ].join(" ");
      assert.doesNotMatch(
        copy,
        /\b(?:claw|claws|gripper|grippers|pincer|pincers|folded)\b/i,
        `Component ${component.id} must contain zero "claw", "gripper", "pincer", or "folded" wording`,
      );
    }
  });

  it("6. All 14 components have strictly increasing sequential stagger windows spanning [0, 1] for one-by-one disassembly", () => {
    assert.equal(ROBOT_COMPONENTS.length, 14);
    assert.equal(
      ROBOT_COMPONENTS[0].stagger[0],
      0,
      "First component stagger window must start at 0",
    );
    assert.equal(
      ROBOT_COMPONENTS[ROBOT_COMPONENTS.length - 1].stagger[1],
      1,
      "Final component stagger window must finish at 1",
    );

    for (let i = 0; i < ROBOT_COMPONENTS.length; i += 1) {
      const component = ROBOT_COMPONENTS[i];
      assert.ok(
        Array.isArray(component.stagger) && component.stagger.length === 2,
        `stagger must be a 2-tuple [start, end] for ${component.id}`,
      );
      const [start, end] = component.stagger;
      assert.ok(
        Number.isFinite(start) && Number.isFinite(end),
        `stagger values must be finite for ${component.id}: [${start}, ${end}]`,
      );
      assert.ok(
        start >= 0 && start < end && end <= 1,
        `stagger must satisfy 0 <= start < end <= 1 for ${component.id}: [${start}, ${end}]`,
      );
      assert.ok(
        end - start >= 0.05,
        `stagger window for ${component.id} must have non-degenerate span >= 0.05 (got ${(end - start).toFixed(4)})`,
      );

      if (i > 0) {
        const prev = ROBOT_COMPONENTS[i - 1];
        const [prevStart, prevEnd] = prev.stagger;
        assert.ok(
          start > prevStart,
          `Expected strictly increasing stagger[0] for one-by-one disassembly: ${prev.id} (${prevStart}) must be < ${component.id} (${start})`,
        );
        assert.ok(
          end > prevEnd,
          `Expected strictly increasing stagger[1] for one-by-one disassembly: ${prev.id} (${prevEnd}) must be < ${component.id} (${end})`,
        );
      }
    }
  });

  it("7. BUILD_STAGES ends with Reassemble cleanly preceding In Action and zero deprecated wording exists in story.ts or components.ts", () => {
    // 7a. BUILD_STAGES exact 4-stage sequential ordering ending in Reassemble
    assert.deepEqual(
      BUILD_STAGES.map((stage) => stage.id),
      ["assembled", "disassemble", "data-flow", "reassemble"],
      "BUILD_STAGES must follow Assembled -> Disassemble -> Data flow -> Reassemble",
    );
    assert.deepEqual(
      BUILD_STAGES.map((stage) => stage.index),
      ["1", "2", "3", "4"],
    );
    assert.deepEqual(
      BUILD_STAGES.map((stage) => stage.title),
      ["Assembled", "Disassemble", "Data flow", "Reassemble"],
    );
    assert.deepEqual(
      BUILD_STAGES.map((stage) => stage.label),
      ["Assembled", "Disassemble", "Data flow", "Reassemble"],
    );

    const [assembled, disassemble, dataFlow, reassemble] = BUILD_STAGES;
    assert.match(
      `${disassemble.summary} ${disassemble.detail}`,
      /\b14\s+(?:modular\s+)?(?:parts|components)\b/i,
    );
    assert.match(
      `${disassemble.summary} ${disassemble.detail}`,
      /\b(?:one\s+(?:by\s+one|at\s+a\s+time)|in\s+sequence)\b/i,
    );
    assert.match(`${dataFlow.summary} ${dataFlow.detail}`, /20\s*%/);
    assert.match(`${dataFlow.summary} ${dataFlow.detail}`, /e-?stop/i);

    const reassembleCopy = `${reassemble.summary} ${reassemble.detail}`;
    assert.equal(BUILD_STAGES[BUILD_STAGES.length - 1].id, "reassemble");
    assert.match(reassembleCopy, /\b(?:seats?\s+back|back\s+together|alignment|align|locks?\s+back)\b/i);
    assert.match(reassembleCopy, /aegis-?drag/i);
    assert.match(reassembleCopy, /14×14\u2033/);
    assert.match(reassembleCopy, /\b(?:kitchen\s+line|standby|ready\s+for\s+the\s+line|0\.25\s*ft)\b/i);
    assert.ok(assembled.summary.trim().length > 0 && assembled.detail.trim().length > 0);

    // 7b. index.html DOM choreography confirms Reassemble cleanly precedes In Action
    const indexHtml = readFileSync(
      fileURLToPath(new URL("../index.html", import.meta.url)),
      "utf8",
    );
    const stagePillOrder = ["assembled", "disassemble", "data-flow", "reassemble"].map((id) => {
      const idx = indexHtml.indexOf(`data-build-stage="${id}"`);
      assert.ok(idx !== -1, `Expected data-build-stage="${id}" in index.html`);
      return idx;
    });
    for (let i = 1; i < stagePillOrder.length; i += 1) {
      assert.ok(
        stagePillOrder[i] > stagePillOrder[i - 1],
        "Build stepper pills in index.html must appear in Assembled -> Disassemble -> Data flow -> Reassemble order",
      );
    }

    const buildStageIdx = indexHtml.indexOf('id="build-stage"');
    const reassemblePillIdx = stagePillOrder[3];
    const actionStageIdx = indexHtml.indexOf('id="action-stage"');
    assert.ok(buildStageIdx !== -1 && actionStageIdx !== -1, "Expected #build-stage and #action-stage in index.html");
    assert.ok(
      buildStageIdx < reassemblePillIdx && reassemblePillIdx < actionStageIdx,
      "Reassemble stage in #build-stage must cleanly precede #action-stage (In Action) in DOM order",
    );

    const navHowBuiltIdx = indexHtml.indexOf('id="nav-how-built"');
    const navInActionIdx = indexHtml.indexOf('id="nav-in-action"');
    assert.ok(
      navHowBuiltIdx !== -1 && navInActionIdx !== -1 && navHowBuiltIdx < navInActionIdx,
      "How it’s built navigation must cleanly precede In action navigation",
    );

    // 7c. Zero deprecated wording across all exported story.ts & components.ts copy
    const allCopy: Array<{ path: string; text: string }> = [];
    collectStrings(
      {
        HERO_COPY,
        PHONE_COPY,
        WHAT_IS_PYRO,
        BUILD_STAGES,
        SIGNAL_FLOW_STEPS,
        WHY_CHOOSE_PYRO,
        KITCHEN_ZONES,
        PROBLEM_STATEMENT,
        HOW_IT_WORKS_STEPS,
        ROLE_VIEWS,
        SAFETY_SCOPE,
        TEAM_CREDITS,
        ENGINEERING_SPECS,
      },
      "story",
      allCopy,
    );
    collectStrings(ROBOT_COMPONENTS, "components", allCopy);

    const deprecatedPatterns: ReadonlyArray<{ label: string; regex: RegExp }> = [
      { label: "claw/gripper/pincer", regex: /\b(?:claw|claws|gripper|grippers|pincer|pincers)\b/i },
      { label: "folded blanket", regex: /\bfolded\b/i },
      { label: "dual/two-servo or articulated arm", regex: /\b(?:dual[-\s]?servo|two[-\s]?servo|articulated\s+arm)\b/i },
      { label: "asks a chef before it acts", regex: /asks\s+a\s+chef\s+before\s+it\s+acts/i },
      { label: "human-confirmed interlock", regex: /human-confirmed\s+interlock/i },
      { label: "requires explicit operator confirmation", regex: /requires\s+explicit\s+operator\s+confirmation/i },
      { label: "waits for human/staff confirmation", regex: /waits\s+for\s+(?:human\s+confirmation|staff\s+to\s+tap|confirmation)/i },
      { label: "human sign-off on every move", regex: /human\s+sign-off\s+on\s+every\s+move/i },
      { label: "a person always confirms", regex: /a\s+person\s+always\s+confirms/i },
      { label: "only after confirmation", regex: /only\s+after\s+(?:a\s+person\s+)?confirm/i },
    ];

    for (const { path, text } of allCopy) {
      for (const { label, regex } of deprecatedPatterns) {
        assert.doesNotMatch(
          text,
          regex,
          `Deprecated wording (${label}) slipped into ${path}: ${text}`,
        );
      }
    }
  });
});
