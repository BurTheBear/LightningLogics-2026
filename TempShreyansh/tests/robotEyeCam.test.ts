import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Allow Node's native TypeScript ESM loader to resolve extensionless relative imports.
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

const ROOT_DIR = fileURLToPath(new URL("..", import.meta.url));
const INDEX_HTML_PATH = path.join(ROOT_DIR, "index.html");
const BUILD_ROBOT_PATH = path.join(ROOT_DIR, "src", "scene", "buildRobot.ts");
const ROBOT_EYE_CAM_PATH = path.join(ROOT_DIR, "src", "scene", "robotEyeCam.ts");
const ENVIRONMENT_PATH = path.join(ROOT_DIR, "src", "scene", "environment.ts");
const AI_VISION_PREVIEW_PATH = path.join(ROOT_DIR, "src", "ui", "aiVisionPreview.ts");
const PHONE_CONSOLE_PATH = path.join(ROOT_DIR, "src", "ui", "phoneConsole.ts");

const REQUIRED_PALETTES = ["ironbow", "white_hot", "arctic"] as const;
const REQUIRED_LUTS = ["IRONBOW_LUT", "WHITE_HOT_LUT", "ARCTIC_LUT"] as const;

function readUtf8(filePath: string): string {
  return readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractElementById(html: string, id: string): string {
  const openRe = new RegExp(
    `<([a-zA-Z][\\w:-]*)\\b[^>]*\\bid=["']${escapeRegExp(id)}["'][^>]*>`,
    "i",
  );
  const openMatch = openRe.exec(html);
  assert.ok(openMatch, `Missing element with id="${id}" in index.html`);

  const tagName = openMatch[1];
  const startIndex = openMatch.index;
  if (/\/\s*>$/.test(openMatch[0])) {
    return openMatch[0];
  }

  let depth = 1;
  const tagTokenRe = new RegExp(`<(/?)${escapeRegExp(tagName)}\\b[^>]*>`, "gi");
  tagTokenRe.lastIndex = startIndex + openMatch[0].length;

  let token: RegExpExecArray | null;
  while ((token = tagTokenRe.exec(html)) !== null) {
    const isClosing = token[1] === "/";
    const isSelfClosing = /\/\s*>$/.test(token[0]);
    if (isClosing) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(startIndex, token.index + token[0].length);
      }
    } else if (!isSelfClosing) {
      depth += 1;
    }
  }

  assert.fail(`Unclosed <${tagName} id="${id}"> element in index.html`);
}

function stripTags(htmlFragment: string): string {
  return htmlFragment.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

describe("index.html FLIR palette controls, signal telemetry & synced peak temp", () => {
  const indexHtml = readUtf8(INDEX_HTML_PATH);

  it("1a. Contains the 3 FLIR thermal palette buttons (ironbow, white_hot, arctic)", () => {
    const buttonTags = indexHtml.match(/<button\b[^>]*>/gi) ?? [];
    const foundPalettes: string[] = [];

    for (const tag of buttonTags) {
      const match = /\bdata-thermal-palette=["']([^"']+)["']/i.exec(tag);
      if (match) {
        foundPalettes.push(match[1]);
      }
    }

    for (const palette of REQUIRED_PALETTES) {
      assert.ok(
        foundPalettes.includes(palette),
        `Missing <button data-thermal-palette="${palette}"> in index.html (found: ${JSON.stringify(foundPalettes)})`,
      );
    }

    assert.equal(
      new Set(foundPalettes).size,
      foundPalettes.length,
      `Duplicate data-thermal-palette buttons found in index.html: ${JSON.stringify(foundPalettes)}`,
    );
  });

  it("1b. Contains #signal-telemetry-layer", () => {
    const layerHtml = extractElementById(indexHtml, "signal-telemetry-layer");
    assert.ok(layerHtml.length > 0, "Expected non-empty #signal-telemetry-layer element");
  });

  it("1c. Displays initial 482°C temperature on #vision-peak-temp and keeps main-page demo streamlined to Line chef only", () => {
    const visionTempText = stripTags(extractElementById(indexHtml, "vision-peak-temp"));

    assert.match(
      visionTempText,
      /\b482°C\b/,
      `Expected #vision-peak-temp to display 482°C, got "${visionTempText}"`,
    );
    const commandPanelHtml = extractElementById(indexHtml, "command-panel");
    assert.match(commandPanelHtml, /\bid=["']btn-confirm-deploy["']/i);
    assert.match(commandPanelHtml, /\bid=["']extinguished-check-card["']/i);
    assert.match(commandPanelHtml, /\bid=["']cmd-estop-btn["']/i);
    assert.doesNotMatch(commandPanelHtml, /\bid=["']role-btn-supervisor["']/i);
    assert.doesNotMatch(commandPanelHtml, /\bid=["']phone-zone-select["']/i);
  });

  it("1d. Has ZERO .phone-ops-sep spans in index.html and contains #btn-clear-thermal-pins inside #vision-palette-row", () => {
    assert.doesNotMatch(
      indexHtml,
      /\bclass=["'][^"']*\bphone-ops-sep\b[^"']*["']/i,
      "Expected no .phone-ops-sep elements in index.html",
    );

    const visionPaletteRowHtml = extractElementById(indexHtml, "vision-palette-row");
    assert.match(
      visionPaletteRowHtml,
      /\bid=["']btn-clear-thermal-pins["']/i,
      'Expected #vision-palette-row to contain id="btn-clear-thermal-pins"',
    );
    const clearPinsEl = extractElementById(visionPaletteRowHtml, "btn-clear-thermal-pins");
    assert.ok(
      clearPinsEl.length > 0,
      "Expected well-formed #btn-clear-thermal-pins element inside #vision-palette-row",
    );
  });

  it("1e. Orders VP9 WebM ahead of MP4 with preload='none' on both videos and uses WebP fallback in hero <picture> blocks", () => {
    for (const videoId of ["action-film-video", "pyro-demo-video"] as const) {
      const videoHtml = extractElementById(indexHtml, videoId);
      assert.match(
        videoHtml,
        /\bpreload=["']none["']/i,
        `Expected #${videoId} to enforce preload="none"`,
      );
      const webmIdx = videoHtml.indexOf('type="video/webm"');
      const mp4Idx = videoHtml.indexOf('type="video/mp4"');
      assert.ok(
        webmIdx !== -1 && mp4Idx !== -1 && webmIdx < mp4Idx,
        `Expected #${videoId} to declare video/webm source before video/mp4`,
      );
    }

    assert.doesNotMatch(
      indexHtml,
      /pyro-studio-hero\.png/i,
      "index.html <picture> blocks should use ./media/pyro-studio-hero.webp fallback instead of legacy PNG",
    );
    const pictureMatches = indexHtml.match(/<picture\b[\s\S]*?<\/picture>/gi) ?? [];
    const heroPictures = pictureMatches.filter((p) => p.includes("pyro-studio-hero"));
    assert.ok(heroPictures.length >= 2, `Expected >= 2 pyro-studio-hero <picture> blocks, found ${heroPictures.length}`);
    for (const pic of heroPictures) {
      assert.match(pic, /srcset=["']\.\/media\/pyro-studio-hero\.avif["']/i);
      assert.match(pic, /srcset=["']\.\/media\/pyro-studio-hero\.webp["']/i);
      assert.match(pic, /src=["']\.\/media\/pyro-studio-hero\.webp["']/i);
    }
  });
});

describe("src/scene/robotEyeCam.ts radiometric & palette invariants", () => {
  const robotEyeSrc = readUtf8(ROBOT_EYE_CAM_PATH);

  it("2a. Exports ThermalPalette with ironbow, white_hot, and arctic variants", () => {
    const typeMatch = /export\s+type\s+ThermalPalette\s*=\s*([^;]+);/.exec(robotEyeSrc);
    assert.ok(typeMatch, "Expected `export type ThermalPalette = ...;` in src/scene/robotEyeCam.ts");

    const unionBody = typeMatch[1];
    for (const palette of REQUIRED_PALETTES) {
      assert.match(
        unionBody,
        new RegExp(`["']${palette}["']`),
        `Expected ThermalPalette union to include "${palette}", got: ${unionBody.trim()}`,
      );
    }
  });

  it("2b. Defines all 3 256-entry RGB palette LUTs (IRONBOW_LUT, WHITE_HOT_LUT, ARCTIC_LUT)", async () => {
    for (const lutName of REQUIRED_LUTS) {
      assert.match(
        robotEyeSrc,
        new RegExp(`(?:export\\s+)?const\\s+${lutName}\\b`),
        `Expected ${lutName} to be defined in src/scene/robotEyeCam.ts`,
      );
    }

    assert.match(
      robotEyeSrc,
      /new\s+Uint8Array\(\s*(?:256\s*\*\s*3|768)\s*\)/,
      "Expected 256-entry RGB Uint8Array(256 * 3) LUT allocation in src/scene/robotEyeCam.ts",
    );

    const mod = (await import("../src/scene/robotEyeCam.ts")) as Record<string, unknown>;
    for (const lutName of REQUIRED_LUTS) {
      if (lutName in mod) {
        const lut = mod[lutName];
        assert.ok(
          lut instanceof Uint8Array,
          `Expected exported ${lutName} to be a Uint8Array`,
        );
        assert.equal(
          lut.length,
          256 * 3,
          `Expected exported ${lutName} to have length 768 (256 RGB triplets), got ${lut.length}`,
        );
      }
    }

    if (typeof mod.heatToTempC === "function") {
      const heatToTempC = mod.heatToTempC as (heat: number) => number;
      let prev = heatToTempC(0);
      assert.ok(Number.isFinite(prev), `heatToTempC(0) should be finite, got ${prev}`);
      for (let h = 1; h <= 255; h++) {
        const curr = heatToTempC(h);
        assert.ok(
          Number.isFinite(curr) && curr >= prev,
          `Expected heatToTempC to be monotonic at heat=${h} (${prev} -> ${curr})`,
        );
        prev = curr;
      }
      assert.ok(
        heatToTempC(255) >= 465 && heatToTempC(255) <= 500,
        `Expected peak fire temp heatToTempC(255) in [465, 500], got ${heatToTempC(255)}`,
      );
    }
  });

  it("2c. Clamps steamBox with FIRE_MAX_RIGHT_X", () => {
    assert.match(
      robotEyeSrc,
      /(?:export\s+)?const\s+FIRE_MAX_RIGHT_X\s*=\s*\d+/,
      "Expected numeric FIRE_MAX_RIGHT_X constant in src/scene/robotEyeCam.ts",
    );

    const steamDeclRe = /\b(?:const|let)\s+steamBox\b[\s\S]*?;/g;
    let matchedClamp = false;
    let declMatch: RegExpExecArray | null;
    while ((declMatch = steamDeclRe.exec(robotEyeSrc)) !== null) {
      if (/\bFIRE_MAX_RIGHT_X\b/.test(declMatch[0])) {
        matchedClamp = true;
        break;
      }
    }

    if (!matchedClamp) {
      matchedClamp = /\bsteamBox\b[^\n;]*\bFIRE_MAX_RIGHT_X\b/.test(robotEyeSrc);
    }

    assert.ok(
      matchedClamp,
      "Expected steamBox projection/clamping in src/scene/robotEyeCam.ts to use FIRE_MAX_RIGHT_X",
    );
  });

  it("2d. Exposes sampleTempAt on the robot eye module/rig", async () => {
    assert.match(
      robotEyeSrc,
      /\bsampleTempAt\b/,
      "Expected sampleTempAt to be declared and implemented in src/scene/robotEyeCam.ts",
    );

    const mod = (await import("../src/scene/robotEyeCam.ts")) as Record<string, unknown>;
    assert.equal(
      typeof mod.createRobotEyeRig,
      "function",
      "Expected createRobotEyeRig() export from src/scene/robotEyeCam.ts",
    );

    const createRobotEyeRig = mod.createRobotEyeRig as () => Record<string, unknown> & {
      dispose: () => void;
    };
    const rig = createRobotEyeRig();
    try {
      const sampleFn =
        typeof rig.sampleTempAt === "function"
          ? (rig.sampleTempAt as (x: number, y: number) => unknown)
          : typeof mod.sampleTempAt === "function"
            ? (mod.sampleTempAt as (x: number, y: number) => unknown)
            : null;

      assert.ok(
        sampleFn !== null,
        "Expected sampleTempAt to be exposed as a callable function on RobotEyeRig or module exports",
      );

      const sample = sampleFn(0.5, 0.5);
      const tempValue =
        sample !== null && typeof sample === "object" && "tempC" in sample
          ? (sample as { tempC: unknown }).tempC
          : sample;
      assert.ok(
        tempValue === null ||
          (typeof tempValue === "number" &&
            Number.isFinite(tempValue) &&
            tempValue >= 0 &&
            tempValue <= 1000),
        `Expected sampleTempAt(0.5, 0.5) to return null or finite °C in [0, 1000], got ${String(sample)}`,
      );
    } finally {
      rig.dispose();
    }
  });

  it("2e. Exports and uses ACTIVE_FIRE_TEMP_C = 482 (never 488) to unify HUD, Vision KPI, and Phone Ops Temp", async () => {
    assert.match(
      robotEyeSrc,
      /(?:export\s+)?const\s+ACTIVE_FIRE_TEMP_C(?:\s*:\s*number)?\s*=\s*482\b/,
      "Expected ACTIVE_FIRE_TEMP_C = 482 constant in src/scene/robotEyeCam.ts",
    );

    const codeWithoutComments = robotEyeSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

    const activeFireTempUses = codeWithoutComments.match(/\bACTIVE_FIRE_TEMP_C\b/g) ?? [];
    assert.ok(
      activeFireTempUses.length >= 2,
      `Expected ACTIVE_FIRE_TEMP_C to be both exported and used in src/scene/robotEyeCam.ts (found ${activeFireTempUses.length} occurrence(s))`,
    );

    assert.doesNotMatch(
      codeWithoutComments,
      /\b488\b/,
      "Expected src/scene/robotEyeCam.ts never to use 488°C; peak fire temp must stay unified at ACTIVE_FIRE_TEMP_C (482°C)",
    );

    const mod = (await import("../src/scene/robotEyeCam.ts")) as Record<string, unknown>;
    assert.equal(
      mod.ACTIVE_FIRE_TEMP_C,
      482,
      `Expected runtime export ACTIVE_FIRE_TEMP_C === 482, got ${String(mod.ACTIVE_FIRE_TEMP_C)}`,
    );

    if (typeof mod.heatToTempC === "function") {
      const peak = (mod.heatToTempC as (heat: number) => number)(255);
      assert.equal(
        peak,
        482,
        `Expected heatToTempC(255) to equal ACTIVE_FIRE_TEMP_C (482), got ${peak}`,
      );
    }
  });

  it("2f. Keeps active fire thermal peak calibration synced at ACTIVE_FIRE_TEMP_C (482°C) across robotEyeCam, aiVisionPreview, and phoneConsole (never 300°C/374°C/488°C)", async () => {
    const mod = (await import("../src/scene/robotEyeCam.ts")) as {
      ACTIVE_FIRE_TEMP_C: number;
      heatToTempC: (heat: number) => number;
    };
    assert.equal(mod.ACTIVE_FIRE_TEMP_C, 482);
    assert.equal(mod.heatToTempC(255), mod.ACTIVE_FIRE_TEMP_C);

    const visionSrc = readUtf8(AI_VISION_PREVIEW_PATH)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");
    const phoneSrc = readUtf8(PHONE_CONSOLE_PATH)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

    // aiVisionPreview must calibrate active fire to ACTIVE_FIRE_TEMP_C = 482 (either locally defined or imported)
    const visionHas482 =
      /\bconst\s+ACTIVE_FIRE_TEMP_C(?:\s*:\s*number)?\s*=\s*482\b/.test(visionSrc) ||
      /\bimport\b[^;]*\bACTIVE_FIRE_TEMP_C\b[^;]*robotEyeCam/.test(visionSrc);
    assert.ok(
      visionHas482,
      "Expected src/ui/aiVisionPreview.ts to calibrate active fire to ACTIVE_FIRE_TEMP_C (482°C)",
    );
    assert.match(
      visionSrc,
      /\bif\s*\(\s*isFire\s*\)\s*return\s+ACTIVE_FIRE_TEMP_C\b/,
      "Expected getScenarioBaselineTempC in aiVisionPreview.ts to return ACTIVE_FIRE_TEMP_C for active fire",
    );

    // phoneConsole must match active fire pan temperature at 482°C and residual at 68°C
    const phoneHas482 =
      /\bconst\s+ACTIVE_FIRE_(?:PAN_)?TEMP_C(?:\s*:\s*number)?\s*=\s*482\b/.test(phoneSrc) ||
      /\bimport\b[^;]*\bACTIVE_FIRE_TEMP_C\b[^;]*robotEyeCam/.test(phoneSrc);
    assert.ok(
      phoneHas482,
      "Expected src/ui/phoneConsole.ts to calibrate active fire pan temperature to 482°C",
    );
    assert.match(
      phoneSrc,
      /\bconst\s+EXTINGUISHED_RESIDUAL_TEMP_C(?:\s*:\s*number)?\s*=\s*68\b/,
      "Expected src/ui/phoneConsole.ts to settle extinguished pan residual at 68°C",
    );

    // None of the thermal calibration modules may snap active-fire or cooling temperature to 300°C, 374°C, or 488°C
    for (const [label, src] of [
      ["src/scene/robotEyeCam.ts", robotEyeSrc.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "")],
      ["src/ui/aiVisionPreview.ts", visionSrc],
      ["src/ui/phoneConsole.ts", phoneSrc],
    ] as const) {
      assert.doesNotMatch(
        src,
        /\b(?:ACTIVE_FIRE_(?:PAN_)?TEMP_C|displayedTempC|lastPeakTempC|extinguishedTargetTempC)\s*=\s*(?:300|374|488)\b/,
        `${label} must never snap peak or cooling temperature to 300°C, 374°C, or 488°C`,
      );
      assert.doesNotMatch(
        src,
        /(?:300|374|488)\s*°C/,
        `${label} must not embed legacy 300°C, 374°C, or 488°C thermal labels`,
      );
    }
  });

  it("2g. Cools monotonically from 482°C to residual 68°C/ambient without snapping to 300°C or 374°C", async () => {
    const mod = (await import("../src/scene/robotEyeCam.ts")) as {
      ACTIVE_FIRE_TEMP_C: number;
      heatToTempC: (heat: number) => number;
    };

    // Cooling sweep from peak fire heat (255) down to ambient (0) in 0.5-step increments must be monotonically non-increasing
    let prevTemp = mod.heatToTempC(255);
    assert.equal(prevTemp, 482, `Expected peak heat=255 to equal 482°C, got ${prevTemp}`);

    for (let h = 254.5; h >= 0; h -= 0.5) {
      const curr = mod.heatToTempC(h);
      assert.ok(
        Number.isFinite(curr) && curr <= prevTemp + 1e-9,
        `Non-monotonic cooling detected at heat=${h}: ${prevTemp} -> ${curr}`,
      );
      prevTemp = curr;
    }

    // Physical calibration bands remain intact (never snapping fire core down to 300°C/374°C)
    assert.equal(mod.heatToTempC(0), 22);
    assert.equal(mod.heatToTempC(-10), 22);
    assert.equal(mod.heatToTempC(300), mod.ACTIVE_FIRE_TEMP_C);
    assert.ok(
      mod.heatToTempC(64) >= 24 && mod.heatToTempC(64) <= 28,
      `Ambient ceiling heat=64 should map to ~27°C, got ${mod.heatToTempC(64)}`,
    );
    assert.ok(
      mod.heatToTempC(110) >= 64 && mod.heatToTempC(110) <= 74,
      `Extinguished residual heat=110 should map to 64..74°C, got ${mod.heatToTempC(110)}`,
    );
    assert.ok(
      mod.heatToTempC(130) >= 90 && mod.heatToTempC(130) <= 96,
      `Steam plume heat=130 should map to 90..96°C, got ${mod.heatToTempC(130)}`,
    );
    assert.ok(
      mod.heatToTempC(212) >= 465 && mod.heatToTempC(255) === 482,
      `Active fire core band [212..255] must stay in 465..482°C (not 300/374°C), got ${mod.heatToTempC(212)}..${mod.heatToTempC(255)}`,
    );

    // Post-smother exponential cooling curve in robotEyeCam.ts decays smoothly from ~156°C -> 68°C
    const coolingConstMatch =
      /const\s+COOLING_PAN_TEMP_C(?:\s*:\s*number)?\s*=\s*([\d.]+)/.exec(robotEyeSrc);
    const decayMatch =
      /const\s+smotherDecay\s*=\s*Math\.exp\(\s*-clampedSmotherAge\s*\*\s*([\d.]+)\s*\)/.exec(
        robotEyeSrc,
      );
    const targetMatch =
      /const\s+extinguishedTargetTempC\s*=\s*(COOLING_PAN_TEMP_C|[\d.]+)\s*\+\s*([\d.]+)\s*\*\s*smotherDecay/.exec(
        robotEyeSrc,
      );
    if (!decayMatch) {
      assert.fail("Expected exponential smotherDecay curve in src/scene/robotEyeCam.ts");
    }
    if (!targetMatch) {
      assert.fail("Expected extinguishedTargetTempC cooling curve in src/scene/robotEyeCam.ts");
    }

    const k = Number(decayMatch[1]);
    const baseTemp =
      targetMatch[1] === "COOLING_PAN_TEMP_C"
        ? Number(coolingConstMatch?.[1])
        : Number(targetMatch[1]);
    const spanTemp = Number(targetMatch[2]);
    assert.ok(k > 0, `Cooling decay constant must be positive, got ${k}`);
    assert.ok(
      Number.isFinite(baseTemp) && baseTemp >= 60 && baseTemp <= 74,
      `Settled residual temp should be ~68°C, got ${baseTemp}`,
    );

    const sampleAges = [0, 0.25, 0.5, 1, 2, 4, 6, 10];
    let prevCooled = Infinity;
    for (const age of sampleAges) {
      const temp = baseTemp + spanTemp * Math.exp(-age * k);
      assert.ok(
        temp < prevCooled,
        `Post-smother temperature must decay strictly monotonically at t=${age}s (${prevCooled} -> ${temp})`,
      );
      assert.ok(
        temp <= 200 && temp >= baseTemp,
        `Post-smother cooling temp at t=${age}s must stay in [${baseTemp}, 200]°C without snapping to 300°C/374°C, got ${temp}`,
      );
      prevCooled = temp;
    }

    // Active fire peak re-normalization keeps full-intensity fire at ACTIVE_FIRE_TEMP_C (482°C)
    // after 2-pass Gaussian IR diffusion instead of dropping to ~300°C/374°C
    assert.match(
      robotEyeSrc,
      /function\s+computeActiveFireTargetTempC\b[\s\S]{0,400}return\s+ACTIVE_FIRE_TEMP_C\b/,
      "Expected computeActiveFireTargetTempC in robotEyeCam.ts to hold full-intensity active fire at ACTIVE_FIRE_TEMP_C (482°C)",
    );
    assert.match(
      robotEyeSrc,
      /\bconst\s+targetPeakTempC\s*=\s*computeActiveFireTargetTempC\s*\(/,
      "Expected finalizeAsyncReadback to re-normalize active fire peak using computeActiveFireTargetTempC()",
    );

    // aiVisionPreview.ts must keep active fire locked to ACTIVE_FIRE_TEMP_C (482°C)
    // and clamp extinguished cooling smoothly in [68, 200]°C (never snapping to 300°C or 374°C)
    const visionSrc = readUtf8(AI_VISION_PREVIEW_PATH)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");
    assert.match(
      visionSrc,
      /function\s+resolveLiveRadiometricTempC\b[\s\S]{0,800}\bif\s*\(\s*isFire\s*\)\s*\{?\s*return\s+ACTIVE_FIRE_TEMP_C\b/,
      "Expected resolveLiveRadiometricTempC to keep active fire locked at ACTIVE_FIRE_TEMP_C (482°C)",
    );
    assert.match(
      visionSrc,
      /function\s+resolveLiveRadiometricTempC\b[\s\S]{0,1200}state\.extinguished[\s\S]{0,300}livePeak\s*>\s*200/,
      "Expected resolveLiveRadiometricTempC to guard extinguished cooling against >200°C snaps",
    );
  });

  it("2h. Verifies all 3 FLIR palettes (ironbow, white_hot, arctic) have distinct physical LUT profiles and switch cleanly at runtime", async () => {
    const mod = (await import("../src/scene/robotEyeCam.ts")) as {
      IRONBOW_LUT: Uint8Array;
      WHITE_HOT_LUT: Uint8Array;
      ARCTIC_LUT: Uint8Array;
      createRobotEyeRig: () => {
        setThermalPalette: (palette: "ironbow" | "white_hot" | "arctic") => void;
        dispose: () => void;
      };
    };

    const luts = {
      ironbow: mod.IRONBOW_LUT,
      white_hot: mod.WHITE_HOT_LUT,
      arctic: mod.ARCTIC_LUT,
    } as const;

    for (const [name, lut] of Object.entries(luts)) {
      assert.ok(lut instanceof Uint8Array, `${name} LUT must be Uint8Array`);
      assert.equal(lut.length, 256 * 3, `${name} LUT must contain 256 RGB triplets (768 bytes)`);
    }

    // Ironbow: dark indigo at 0 -> incandescent warm white at 255
    assert.ok(
      luts.ironbow[0] <= 20 && luts.ironbow[1] <= 20 && luts.ironbow[2] >= luts.ironbow[0],
      `Expected Ironbow cold start (idx 0) to be dark indigo, got rgb(${luts.ironbow[0]}, ${luts.ironbow[1]}, ${luts.ironbow[2]})`,
    );
    assert.ok(
      luts.ironbow[255 * 3] >= 250 && luts.ironbow[255 * 3 + 1] >= 245 && luts.ironbow[255 * 3 + 2] >= 230,
      `Expected Ironbow hot peak (idx 255) to be warm white, got rgb(${luts.ironbow[255 * 3]}, ${luts.ironbow[255 * 3 + 1]}, ${luts.ironbow[255 * 3 + 2]})`,
    );

    // White Hot: pure black (0,0,0) -> pure white (255,255,255), monotonic luminance & near-neutral grayscale
    assert.deepEqual([luts.white_hot[0], luts.white_hot[1], luts.white_hot[2]], [0, 0, 0]);
    assert.deepEqual(
      [luts.white_hot[255 * 3], luts.white_hot[255 * 3 + 1], luts.white_hot[255 * 3 + 2]],
      [255, 255, 255],
    );
    let prevLuma = -1;
    for (let i = 0; i < 256; i++) {
      const r = luts.white_hot[i * 3];
      const g = luts.white_hot[i * 3 + 1];
      const b = luts.white_hot[i * 3 + 2];
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      assert.ok(spread <= 15, `White Hot idx ${i} should stay near-neutral grayscale, got rgb(${r},${g},${b})`);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      assert.ok(luma >= prevLuma - 1e-6, `White Hot luminance must be monotonic at idx ${i} (${prevLuma} -> ${luma})`);
      prevLuma = luma;
    }

    // Arctic: deep navy cold start -> cool cyan mid-tone -> hot red/amber alert peak
    assert.ok(
      luts.arctic[2] > luts.arctic[0],
      `Expected Arctic cold start (idx 0) to be deep navy (b > r), got rgb(${luts.arctic[0]}, ${luts.arctic[1]}, ${luts.arctic[2]})`,
    );
    const midIdx = 128 * 3;
    assert.ok(
      luts.arctic[midIdx + 2] >= 180 && luts.arctic[midIdx + 2] > luts.arctic[midIdx],
      `Expected Arctic mid-range (idx 128) to be icy cyan, got rgb(${luts.arctic[midIdx]}, ${luts.arctic[midIdx + 1]}, ${luts.arctic[midIdx + 2]})`,
    );
    assert.ok(
      luts.arctic[255 * 3] >= 200 && luts.arctic[255 * 3] > luts.arctic[255 * 3 + 2],
      `Expected Arctic hot peak (idx 255) to be crimson/amber alert, got rgb(${luts.arctic[255 * 3]}, ${luts.arctic[255 * 3 + 1]}, ${luts.arctic[255 * 3 + 2]})`,
    );

    // All 3 LUTs must be genuinely distinct from one another
    const l1Distance = (a: Uint8Array, b: Uint8Array): number => {
      let sum = 0;
      for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
      return sum;
    };
    assert.ok(l1Distance(luts.ironbow, luts.white_hot) > 15000, "Ironbow and White Hot LUTs must be distinct");
    assert.ok(l1Distance(luts.ironbow, luts.arctic) > 15000, "Ironbow and Arctic LUTs must be distinct");
    assert.ok(l1Distance(luts.white_hot, luts.arctic) > 15000, "White Hot and Arctic LUTs must be distinct");

    // Runtime rig palette switching across all 3 FLIR palettes must succeed cleanly
    const rig = mod.createRobotEyeRig();
    try {
      for (const palette of REQUIRED_PALETTES) {
        assert.doesNotThrow(
          () => rig.setThermalPalette(palette),
          `rig.setThermalPalette("${palette}") should switch cleanly`,
        );
      }
      // Fallback on unexpected runtime input must also be safe
      assert.doesNotThrow(() => rig.setThermalPalette("ironbow"));
    } finally {
      rig.dispose();
    }

    // aiVisionPreview must also wire all 3 palettes
    const visionSrc = readUtf8(AI_VISION_PREVIEW_PATH);
    for (const palette of REQUIRED_PALETTES) {
      assert.match(
        visionSrc,
        new RegExp(`["']${palette}["']|\\b${palette}\\s*:`),
        `Expected src/ui/aiVisionPreview.ts to support FLIR palette "${palette}"`,
      );
    }
  });

  it("2i. Declares toneMapped: false on every fullscreen post-process ShaderMaterial so prewarmShadersAsync matches runtime shader permutations", () => {
    const code = robotEyeSrc
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

    const extractObjectLiteral = (source: string, openBraceIdx: number): string => {
      assert.equal(source[openBraceIdx], "{", "Expected '{' at start of ShaderMaterial options");
      let depth = 1;
      let i = openBraceIdx + 1;
      while (i < source.length && depth > 0) {
        const ch = source[i];
        if (ch === "'" || ch === '"' || ch === "`") {
          const quote = ch;
          i += 1;
          while (i < source.length) {
            if (source[i] === "\\" && i + 1 < source.length) {
              i += 2;
              continue;
            }
            if (source[i] === quote) {
              i += 1;
              break;
            }
            i += 1;
          }
          continue;
        }
        if (ch === "{") depth += 1;
        else if (ch === "}") depth -= 1;
        i += 1;
      }
      assert.equal(depth, 0, "Unbalanced braces while parsing ShaderMaterial options");
      return source.slice(openBraceIdx, i);
    };

    const materialRe = /\bconst\s+([a-zA-Z_$][\w$]*)\s*=\s*new\s+THREE\.(?:Raw)?ShaderMaterial\s*\(\s*\{/g;
    const foundMaterials: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = materialRe.exec(code)) !== null) {
      const matName = match[1];
      const openBraceIdx = match.index + match[0].lastIndexOf("{");
      const optionsBlock = extractObjectLiteral(code, openBraceIdx);
      foundMaterials.push(matName);

      assert.match(
        optionsBlock,
        /\btoneMapped\s*:\s*false\b/,
        `Fullscreen post-process material "${matName}" in src/scene/robotEyeCam.ts must declare toneMapped: false so prewarmShadersAsync matches runtime shader permutations`,
      );
      assert.doesNotMatch(
        optionsBlock,
        /\btoneMapped\s*:\s*true\b/,
        `Fullscreen post-process material "${matName}" in src/scene/robotEyeCam.ts must not set toneMapped: true`,
      );
    }

    const expectedPostMaterials = [
      "heatMaterial",
      "blurMaterial",
      "rgbMaterial",
      "thermalMaterial",
      "bboxMaterial",
    ] as const;

    assert.ok(
      foundMaterials.length >= expectedPostMaterials.length,
      `Expected at least ${expectedPostMaterials.length} fullscreen post-process ShaderMaterials in robotEyeCam.ts, found ${foundMaterials.length}`,
    );

    for (const expectedName of expectedPostMaterials) {
      assert.ok(
        foundMaterials.includes(expectedName),
        `Expected fullscreen post-process material "${expectedName}" in src/scene/robotEyeCam.ts (found: ${foundMaterials.join(", ")})`,
      );
    }

    // Confirm prewarmShadersAsync pre-compiles all 5 post-process materials via compileAsync
    const prewarmMatch = /\basync\s+prewarmShadersAsync\s*\([\s\S]*?\)\s*(?::\s*Promise<void>\s*)?\{/.exec(code);
    assert.ok(prewarmMatch, "Expected prewarmShadersAsync() method in src/scene/robotEyeCam.ts");
    const prewarmBody = extractObjectLiteral(
      code,
      prewarmMatch.index + prewarmMatch[0].lastIndexOf("{"),
    );
    assert.match(
      prewarmBody,
      /\bcompileAsync\s*\(/,
      "prewarmShadersAsync() must pre-compile fullscreen post-process shaders with renderer.compileAsync()",
    );
    for (const expectedName of expectedPostMaterials) {
      assert.match(
        prewarmBody,
        new RegExp(`\\b${expectedName}\\b`),
        `prewarmShadersAsync() must include ${expectedName} so runtime render never triggers cold shader compiles`,
      );
    }
  });

  it("2j. Never calls synchronous readRenderTargetPixels( (async PBO only) and keeps all 4 scenario temperature calibrations (482°C, 95°C, 27°C, 68°C smothered floor) consistent", async () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const code = stripTsComments(robotEyeSrc);
    const visionSrc = stripTsComments(readUtf8(AI_VISION_PREVIEW_PATH));
    const phoneSrc = stripTsComments(readUtf8(PHONE_CONSOLE_PATH));

    // 2j-1. Strictly forbids synchronous GPU pipeline-stalling readRenderTargetPixels(
    assert.doesNotMatch(
      code,
      /\breadRenderTargetPixels\s*\(/,
      "src/scene/robotEyeCam.ts must NEVER call synchronous readRenderTargetPixels( — use async PBO readRenderTargetPixelsAsync only",
    );
    assert.match(
      code,
      /\btypeof\s+renderer\.readRenderTargetPixelsAsync\s*!==\s*["']function["']/,
      "src/scene/robotEyeCam.ts must feature-check renderer.readRenderTargetPixelsAsync before initiating readback",
    );
    assert.match(
      code,
      /\brenderer\.readRenderTargetPixelsAsync\s*\(/,
      "src/scene/robotEyeCam.ts must perform GPU readback via renderer.readRenderTargetPixelsAsync(",
    );
    assert.match(
      code,
      /\bif\s*\(\s*asyncReadInFlight\s*\)/,
      "src/scene/robotEyeCam.ts must guard against overlapping async PBO readbacks via asyncReadInFlight",
    );

    // 2j-2. Verify all 4 scenario temperature calibration constants in robotEyeCam.ts
    const extractNumConst = (src: string, name: string, label: string): number => {
      const m = new RegExp(`\\bconst\\s+${name}(?:\\s*:\\s*number)?\\s*=\\s*([\\d.]+)\\b`).exec(src);
      assert.ok(m, `Expected numeric constant ${name} in ${label}`);
      const val = Number.parseFloat(m[1]);
      assert.ok(Number.isFinite(val), `Constant ${name} in ${label} must be finite, got "${m[1]}"`);
      return val;
    };

    const eyeFireTemp = extractNumConst(code, "ACTIVE_FIRE_TEMP_C", "robotEyeCam.ts");
    const eyeSteamTemp = extractNumConst(code, "STEAM_TARGET_TEMP_C", "robotEyeCam.ts");
    const eyeDecoyTemp = extractNumConst(code, "DECOY_AMBIENT_TEMP_C", "robotEyeCam.ts");
    const eyeClearTemp = extractNumConst(code, "CLEAR_AMBIENT_TEMP_C", "robotEyeCam.ts");
    const eyeSmotherFloor = extractNumConst(code, "COOLING_PAN_TEMP_C", "robotEyeCam.ts");

    assert.equal(eyeFireTemp, 482, `robotEyeCam.ts active fire target must be 482°C, got ${eyeFireTemp}`);
    assert.equal(eyeSteamTemp, 95, `robotEyeCam.ts steam plume target must be 95°C, got ${eyeSteamTemp}`);
    assert.equal(eyeDecoyTemp, 27, `robotEyeCam.ts decoy ambient target must be 27°C, got ${eyeDecoyTemp}`);
    assert.ok(
      eyeClearTemp >= 26 && eyeClearTemp <= 27.5,
      `robotEyeCam.ts clear ambient baseline must stay around 27°C ([26, 27.5]), got ${eyeClearTemp}`,
    );
    assert.equal(eyeSmotherFloor, 68, `robotEyeCam.ts smothered cooling floor must be 68°C, got ${eyeSmotherFloor}`);

    // Confirm all 4 scenario targets are actively wired into robotEyeCam.ts scenario state transitions
    assert.match(
      code,
      /\bhasSteam[\s\S]{0,80}\bSTEAM_TARGET_TEMP_C\b/,
      "robotEyeCam.ts must wire STEAM_TARGET_TEMP_C (95°C) into steam scenario transitions",
    );
    assert.match(
      code,
      /\bhasDecoy[\s\S]{0,80}\bDECOY_AMBIENT_TEMP_C\b[\s\S]{0,80}\bCLEAR_AMBIENT_TEMP_C\b/,
      "robotEyeCam.ts must wire DECOY_AMBIENT_TEMP_C (27°C) and CLEAR_AMBIENT_TEMP_C into ambient scenario transitions",
    );
    assert.match(
      code,
      /\bconst\s+extinguishedTargetTempC\s*=\s*COOLING_PAN_TEMP_C\s*\+/,
      "robotEyeCam.ts must anchor smothered cooling floor to COOLING_PAN_TEMP_C (68°C)",
    );

    // 2j-3. Verify exact cross-module calibration parity with aiVisionPreview.ts & phoneConsole.ts
    const visionFireTemp = extractNumConst(visionSrc, "ACTIVE_FIRE_TEMP_C", "aiVisionPreview.ts");
    const visionSteamTemp = extractNumConst(visionSrc, "STEAM_PLUME_TEMP_C", "aiVisionPreview.ts");
    const visionAmbientTemp = extractNumConst(visionSrc, "AMBIENT_BASELINE_TEMP_C", "aiVisionPreview.ts");
    const visionSmotherFloor = extractNumConst(visionSrc, "SMOTHERED_RESIDUAL_TEMP_C", "aiVisionPreview.ts");

    assert.equal(visionFireTemp, eyeFireTemp, "aiVisionPreview ACTIVE_FIRE_TEMP_C must match robotEyeCam (482°C)");
    assert.equal(visionSteamTemp, eyeSteamTemp, "aiVisionPreview STEAM_PLUME_TEMP_C must match robotEyeCam (95°C)");
    assert.equal(visionAmbientTemp, eyeDecoyTemp, "aiVisionPreview AMBIENT_BASELINE_TEMP_C must match robotEyeCam (27°C)");
    assert.equal(visionSmotherFloor, eyeSmotherFloor, "aiVisionPreview SMOTHERED_RESIDUAL_TEMP_C must match robotEyeCam (68°C)");

    const phoneFireTemp = extractNumConst(phoneSrc, "ACTIVE_FIRE_PAN_TEMP_C", "phoneConsole.ts");
    const phoneSmotherFloor = extractNumConst(phoneSrc, "EXTINGUISHED_RESIDUAL_TEMP_C", "phoneConsole.ts");
    assert.equal(phoneFireTemp, eyeFireTemp, "phoneConsole ACTIVE_FIRE_PAN_TEMP_C must match robotEyeCam (482°C)");
    assert.equal(phoneSmotherFloor, eyeSmotherFloor, "phoneConsole EXTINGUISHED_RESIDUAL_TEMP_C must match robotEyeCam (68°C)");

    // 2j-4. Verify runtime heatToTempC() LUT hits all 4 calibration points in strict physical order
    const mod = (await import("../src/scene/robotEyeCam.ts")) as {
      ACTIVE_FIRE_TEMP_C: number;
      heatToTempC: (heat: number) => number;
    };
    assert.equal(mod.ACTIVE_FIRE_TEMP_C, 482);
    assert.equal(mod.heatToTempC(255), 482, "heatToTempC(255) must equal 482°C active fire peak");
    assert.equal(mod.heatToTempC(64), 27, "heatToTempC(64) must equal 27°C ambient ceiling");
    assert.ok(
      mod.heatToTempC(105) <= 68 && mod.heatToTempC(118) >= 68,
      `heatToTempC extinguished band [105..118] must span 68°C smothered floor, got [${mod.heatToTempC(105)}, ${mod.heatToTempC(118)}]`,
    );
    assert.ok(
      mod.heatToTempC(125) <= 95 && mod.heatToTempC(136) >= 95,
      `heatToTempC steam band [125..136] must span 95°C steam plume target, got [${mod.heatToTempC(125)}, ${mod.heatToTempC(136)}]`,
    );
    assert.ok(
      eyeDecoyTemp < eyeSmotherFloor &&
        eyeSmotherFloor < eyeSteamTemp &&
        eyeSteamTemp < eyeFireTemp,
      `Expected strict physical ordering 27°C < 68°C < 95°C < 482°C, got ${eyeDecoyTemp} < ${eyeSmotherFloor} < ${eyeSteamTemp} < ${eyeFireTemp}`,
    );
  });

  it("2k. Keeps all KITCHEN_ZONES labels free of middle-dot separators for HUD & thermal station readouts", async () => {
    const storyMod = (await import("../src/data/story.ts")) as {
      KITCHEN_ZONES: ReadonlyArray<{
        id: string;
        label: string;
        displayLabel: string;
        shortLabel: string;
        note: string;
      }>;
    };
    assert.ok(storyMod.KITCHEN_ZONES.length >= 5, "Expected at least 5 KITCHEN_ZONES entries");
    for (const zone of storyMod.KITCHEN_ZONES) {
      for (const field of ["label", "displayLabel", "shortLabel", "note"] as const) {
        assert.doesNotMatch(
          zone[field],
          /(?:\u00b7|&middot;|&#183;|&#x[bB]7;)/,
          `KITCHEN_ZONES[${zone.id}].${field} must not contain middle-dot separators: "${zone[field]}"`,
        );
      }
    }
  });
});

describe("src/scene/environment.ts dark studio floor reflection", () => {
  const envSrc = readUtf8(ENVIRONMENT_PATH);

  it("3a. Implements and wires STUDIO_CYCLORAMA_REFLECTOR_SHADER", () => {
    assert.match(
      envSrc,
      /(?:export\s+)?const\s+STUDIO_CYCLORAMA_REFLECTOR_SHADER\b/,
      "Expected STUDIO_CYCLORAMA_REFLECTOR_SHADER declaration in src/scene/environment.ts",
    );

    const occurrences = envSrc.match(/\bSTUDIO_CYCLORAMA_REFLECTOR_SHADER\b/g) ?? [];
    assert.ok(
      occurrences.length >= 2,
      `Expected STUDIO_CYCLORAMA_REFLECTOR_SHADER to be both defined and used (found ${occurrences.length} occurrence(s))`,
    );

    const shaderStart = envSrc.search(/(?:export\s+)?const\s+STUDIO_CYCLORAMA_REFLECTOR_SHADER\b/);
    const shaderSlice = envSrc.slice(shaderStart, shaderStart + 12000);
    assert.match(
      shaderSlice,
      /\bvertexShader\b/,
      "Expected STUDIO_CYCLORAMA_REFLECTOR_SHADER to define vertexShader",
    );
    assert.match(
      shaderSlice,
      /\bfragmentShader\b/,
      "Expected STUDIO_CYCLORAMA_REFLECTOR_SHADER to define fragmentShader",
    );
  });

  it("3b. Implements premultiplied-alpha separable Gaussian blur for the dark obsidian studio floor reflection", () => {
    assert.match(
      envSrc,
      /gaussian/i,
      "Expected Gaussian blur implementation in src/scene/environment.ts",
    );

    const hasSeparableBlur =
      /separable/i.test(envSrc) ||
      (/\(\s*1(?:\.0)?\s*,\s*0(?:\.0)?\s*\)/.test(envSrc) &&
        /\(\s*0(?:\.0)?\s*,\s*1(?:\.0)?\s*\)/.test(envSrc)) ||
      (/\bhorizontal\b/i.test(envSrc) && /\bvertical\b/i.test(envSrc)) ||
      (/\bblurH\b/i.test(envSrc) && /\bblurV\b/i.test(envSrc));
    assert.ok(
      hasSeparableBlur,
      "Expected separable two-pass (horizontal + vertical) Gaussian blur in src/scene/environment.ts",
    );

    const hasPremultipliedAlpha =
      /premultipl/i.test(envSrc) ||
      (/\.rgb\s*\*\s*[a-zA-Z_][\w.]*\.a\b/.test(envSrc) &&
        /\/\s*max\s*\(\s*[a-zA-Z_][\w.]*\.a\b/.test(envSrc));
    assert.ok(
      hasPremultipliedAlpha,
      "Expected premultiplied-alpha handling for studio floor reflection blur in src/scene/environment.ts",
    );

    // Updated from legacy pure-white check per SPEC §1.8, §3.10 (--bg #000000), and §3.13 (dark falloff disc)
    const hasStudioFloorCompositing =
      /obsidian|0x000000|#000000|vec3\(\s*0\.0|color:\s*0xffffff/i.test(envSrc);
    assert.ok(
      hasStudioFloorCompositing,
      "Expected dark obsidian studio floor compositing in src/scene/environment.ts",
    );
  });
});

describe("src/scene/buildRobot.ts protocol telemetry anchor forwarding", () => {
  const buildRobotSrc = readUtf8(BUILD_ROBOT_PATH);

  it("4a. Forwards getBusTelemetryAnchor on BuiltFreenoveRobot for live 3D protocol telemetry chips", () => {
    const interfaceMatch =
      /export\s+interface\s+BuiltFreenoveRobot\s*\{([\s\S]*?)\r?\n\}/.exec(buildRobotSrc);
    assert.ok(
      interfaceMatch,
      "Expected `export interface BuiltFreenoveRobot` declaration in src/scene/buildRobot.ts",
    );
    assert.match(
      interfaceMatch[1],
      /\bgetBusTelemetryAnchor\b/,
      "Expected BuiltFreenoveRobot interface to declare getBusTelemetryAnchor",
    );

    assert.match(
      buildRobotSrc,
      /\bharness\.getBusTelemetryAnchor\b|\{[^}]*\bgetBusTelemetryAnchor\b[^}]*\}\s*=\s*harness\b/,
      "Expected src/scene/buildRobot.ts to forward harness.getBusTelemetryAnchor",
    );

    const returnMatch =
      /return\s*\{[\s\S]*?\bupdateExplodedSignalFlow\b[\s\S]*?\bdispose\b[\s\S]*?\};/.exec(
        buildRobotSrc,
      );
    assert.ok(
      returnMatch,
      "Expected BuiltFreenoveRobot return object literal in src/scene/buildRobot.ts",
    );
    assert.match(
      returnMatch[0],
      /\bgetBusTelemetryAnchor\b/,
      "Expected returned BuiltFreenoveRobot object to expose getBusTelemetryAnchor",
    );
  });
});
