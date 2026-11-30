import * as THREE from "three";
import { ROBOT_COMPONENTS } from "../data/components.ts";

export interface ExplodedGuidesOptions {
  /** Defer geometry & badge texture creation until first setEnabled(true) or ensureBuilt() call. Defaults to true. */
  deferBuild?: boolean;
}

export interface ExplodedGuidesRig {
  group: THREE.Group;
  setEnabled: (enabled: boolean) => void;
  setChapter?: (chapter: string | null) => void;
  setActiveComponent?: (componentId: string | null) => void;
  setReducedMotion?: (reduced: boolean) => void;
  ensureBuilt: () => void;
  isBuilt: () => boolean;
  update: (
    explodeProgress: number,
    contrastBoost: number,
    robotZ?: number,
    robotYaw?: number,
    rootLiftY?: number,
    activeComponentId?: string | null,
  ) => void;
  dispose: () => void;
}

// Non-breaking space keeps values and units coupled on every architectural callout
const NBSP = "\u00A0";

// Self-hosted site typography stack (matches src/styles/fonts.css & tokens-base.css)
const ARCHIVO_FONT_STACK =
  '"Archivo", "Archivo Fallback", system-ui, -apple-system, sans-serif';

// Assembled Freenove 4WD + cantilevered blanket arm envelope (1 Three.js unit = 1 meter, +Z front, Y up)
const Z_MIN = -0.144; // 442 mm length (Z: -0.144..0.298)
const Z_MAX = 0.298;
const ENVELOPE_W = 0.260; // 260 mm width (X)
const ENVELOPE_H = 0.348; // 348 mm height (Y)

const Z_MID = (Z_MIN + Z_MAX) * 0.5;
const HALF_W = ENVELOPE_W * 0.5;

// Strict monotonic floor elevation hierarchy clears environment.ts tire AO pads (y = 0.0022)
// without oblique-angle Z-fighting on #000000 while staying below sensorOverlay floor arcs (y = 0.0066)
const FLOOR_Y = 0.0030;
const FLOOR_DATUM_Y = 0.0036;

// Front-right Ø65 mm wheel geometry reference (matches buildRobot.ts)
const WHEEL_RADIUS = 0.0325;
const WHEEL_CENTER_Y = WHEEL_RADIUS;
const WHEEL_CENTER_Z = 0.072;
const WHEEL_OUTER_X = 0.13;
const WHEEL_RING_X = WHEEL_OUTER_X + 0.0025; // 2.5 mm outward clearance to prevent tread Z-fighting
const WHEEL_RING_SEGMENTS = 64;

// Precision architectural bracket layout offsets (tuned to clear #hud-top & .hw-tools-bar at 1280×720–1920×1080)
const BRACKET_OFFSET = 0.032;
const WITNESS_GAP = 0.008;
const WITNESS_OVERSHOOT = 0.005;
const TICK_HALF = 0.0046;
const CORNER_MARK = 0.011;

// Exploded-view vertical datum axis & right-side architectural tier ladder
// Right-side placement clears .build-header (top-left) during disassembly and #data-flow-card (top-right) during data-flow
const AXIS_BASE_HEIGHT = ENVELOPE_H + 0.032;
const AXIS_MAX_HEIGHT = 0.495; // + rootLiftY (0.125) => 0.620 m max crown, cleanly below #hud-top
const AXIS_DASH_WORLD = 0.0060;
const AXIS_GAP_WORLD = 0.0045;
const AXIS_CROWN_HALF = 0.0065;

const TIER_LEADER_START_X = 0.018;
const TIER_LEADER_END_X = 0.345;
const TIER_END_TICK_HALF = 0.0032;
const TIER_BADGE_GAP = 0.006;
const TIER_BADGE_SCALE_W = 0.215;
const MIN_TIER_SPACING_Y = 0.056;

// High-DPI badge cell widths packed into one shared 1024×512 atlas (3:1 envelope chips, 4:1 tier chips)
const ENVELOPE_CANVAS_W = 384;
const TIER_CANVAS_W = 512;

// Quiet industrial instrument monochrome palette calibrated for #000000 dark obsidian studio (zero neon/glow)
const STUDIO_PRIMARY_INK_HEX = "#F3F4F6"; // --ink
const STUDIO_ACCENT_INK_HEX = "#FFFFFF";
const STUDIO_MUTED_INK_HEX = "#9AA3AE"; // --ink-muted

// Deliberate ISO 128 / Leica drafting line-weight hierarchy so CAD callouts never compete with the 14 parts or #hover-pin (0.68)
const ASSEMBLED_HIDE_THRESHOLD = 0.04; // Strict zero opacity when assembled (< 0.04) — zero silhouette overlap
const BRACKET_LINE_OPACITY = 0.30;
const WITNESS_LINE_OPACITY = 0.14;
const CORNER_LINE_OPACITY = 0.18;
const AXIS_DASH_OPACITY = 0.24;
const AXIS_VERNIER_MAJOR_OPACITY = 0.28;
const AXIS_VERNIER_MEDIUM_OPACITY = 0.17;
const AXIS_VERNIER_MINOR_OPACITY = 0.08;
const DATUM_RING_OPACITY = 0.19;
const TIER_LEADER_OPACITY = 0.28;
const END_CAP_OPACITY = 0.34;
const BOLT_ALIGN_OPACITY = 0.19;
const DECK_BRACKET_OPACITY = 0.25;
const DECK_WITNESS_OPACITY = 0.13;
const WHEEL_ALIGN_OPACITY = 0.21;
const DROP_LINE_OPACITY = 0.15;
const DROP_CROSS_OPACITY = 0.25;
const ACTIVE_AXIS_OPACITY = 0.56;
const ACTIVE_TICK_OPACITY = 0.44;
const BADGE_BASE_OPACITY = 0.86;
const GAP_CAP_HALF = 0.0020;
const TIER_START_CAP_HALF = 0.0020;

const FLOOR_DATUM_OUTER_R = 0.048;
const FLOOR_DATUM_INNER_R = 0.018;
const FLOOR_DATUM_SEGMENTS = 48;
const TIER_DATUM_RING_R = 0.013;
const TIER_DATUM_SEGMENTS = 32;
const AXIS_VERNIER_STEP_M = 0.010; // 10 mm subtle micro / 50 mm medium / 100 mm major Leica vernier scale
const AXIS_VERNIER_MAX_STEPS = 64;

// Left standoff/deck clearance projection caliper plane (cleanly centered between front/rear left wheels at z = -0.005)
const DECK_CALIPER_X = -(HALF_W + 0.016);
const DECK_CALIPER_Z = -0.005;
const DECK_WITNESS_INNER_X = -0.078;
const DECK_CALIPER_TICK = 0.0032;

// Front-right wheel hub pivot reference for explosion-tracked Ø65 mm wheel caliper (matches buildRobot.ts)
const WHEEL_HUB_BASE_X = 0.106;
const WHEEL_RING_LOCAL_X = WHEEL_RING_X - WHEEL_HUB_BASE_X; // 26.5 mm outward from wheel hub pivot
const WHEEL_FRONT_SLIDE_X = 0.082;
const WHEEL_FRONT_SLIDE_Z = 0.024;
const WHEEL_RIGHT_TOE_YAW = -0.74;

// World-space dash cadence for vertical spine & component projection rails (6.0 mm dash / 4.5 mm gap)
const DASH_PERIOD_M = AXIS_DASH_WORLD + AXIS_GAP_WORLD;
const DASH_DUTY = AXIS_DASH_WORLD / DASH_PERIOD_M;

// Exact 6× M3 knurled brass standoff coordinates (matches buildRobot.ts & PyroBotExperience.ts)
const BOLT_COLUMN_COORDS: ReadonlyArray<readonly [number, number]> = [
  [-0.062, 0.095],
  [0.062, 0.095],
  [-0.066, -0.005],
  [0.066, -0.005],
  [-0.058, -0.106],
  [0.058, -0.106],
];

// Exact assembled acrylic deck & standoff centroid elevations (matches components.ts & buildRobot.ts)
const LOWER_DECK_BASE_Y = 0.064;
const STANDOFF_MID_BASE_Y = 0.0973;
const UPPER_DECK_BASE_Y = 0.131;

// Exact 4WD TT motor & Ø65 mm wheel hub coordinates and outward slide vectors (matches buildRobot.ts & PyroBotExperience.ts)
const WHEEL_AXLE_SPECS: ReadonlyArray<{
  side: number;
  frontSign: number;
  motorBaseX: number;
  wheelBaseX: number;
  baseZ: number;
  slideX: number;
}> = [
  { side: 1, frontSign: 1, motorBaseX: 0.066, wheelBaseX: 0.106, baseZ: 0.072, slideX: 0.082 },
  { side: -1, frontSign: 1, motorBaseX: -0.066, wheelBaseX: -0.106, baseZ: 0.072, slideX: 0.082 },
  { side: 1, frontSign: -1, motorBaseX: 0.066, wheelBaseX: 0.106, baseZ: -0.074, slideX: 0.098 },
  { side: -1, frontSign: -1, motorBaseX: -0.066, wheelBaseX: -0.106, baseZ: -0.074, slideX: 0.098 },
];

interface BoltColumnSpec {
  x: number;
  z: number;
  splayX: number;
  splayZ: number;
}

interface OffAxisProjectionSpec {
  id: string;
  ax: number;
  ay: number;
  az: number;
  ox: number;
  oy: number;
  oz: number;
  staggerStart: number;
  staggerEnd: number;
}

interface CoreComponentMotionSpec {
  staggerStart: number;
  staggerEnd: number;
  explodeLiftY: number;
}

interface TierSpec {
  cellIndex: number;
  baseY: number;
  explodeLift: number;
  staggerStart: number;
  staggerEnd: number;
  fadeStart: number;
  fadeEnd: number;
}

interface ExplodedGuideLookupTables {
  studioPrimaryInk: THREE.Color;
  studioAccentInk: THREE.Color;
  studioMutedInk: THREE.Color;
  boltColumns: ReadonlyArray<BoltColumnSpec>;
  offAxisProjectionSpecs: ReadonlyArray<OffAxisProjectionSpec>;
  offAxisSpecById: ReadonlyMap<string, OffAxisProjectionSpec>;
  componentIdByName: ReadonlyMap<string, string>;
  componentTierIndex: ReadonlyMap<string, 0 | 1 | 2 | 3>;
  disassemblyStepOrder: ReadonlyArray<{ id: string; staggerStart: number; staggerEnd: number }>;
  coreSpecs: {
    upperDeck: CoreComponentMotionSpec;
    brassStandoffs: CoreComponentMotionSpec;
    lowerDeck: CoreComponentMotionSpec;
    ttMotors: CoreComponentMotionSpec;
    rubberWheels: CoreComponentMotionSpec;
  };
  tierSpecs: ReadonlyArray<TierSpec>;
  firstStaggerStart: number;
}

function evalComponentStaggerT(
  explode: number,
  staggerStart: number,
  staggerEnd: number,
): number {
  return THREE.MathUtils.clamp(
    (explode - staggerStart) / Math.max(staggerEnd - staggerStart, 0.001),
    0,
    1,
  );
}

/**
 * Normalizes each component's guide reveal/retraction strictly above ASSEMBLED_HIDE_THRESHOLD
 * so components starting at stagger 0.00 (e.g. fire-blanket) retract their drop-lines & anchor pins
 * smoothly to exact 0 opacity before explodeProgress finishes returning to 0 during Reassemble.
 */
function evalComponentGuideT(
  explode: number,
  staggerStart: number,
  staggerEnd: number,
): number {
  const guideStart = Math.max(staggerStart, ASSEMBLED_HIDE_THRESHOLD);
  const guideEnd = Math.max(staggerEnd, guideStart + 0.045);
  return evalComponentStaggerT(explode, guideStart, guideEnd);
}

// Lazily built lookup & color cache — zero top-level Three.js, Set, Map, or Array allocations on module import
let cachedGuideLookupTables: ExplodedGuideLookupTables | null = null;

function getGuideLookupTables(): ExplodedGuideLookupTables {
  if (cachedGuideLookupTables) {
    return cachedGuideLookupTables;
  }

  const boltColumns: ReadonlyArray<BoltColumnSpec> = BOLT_COLUMN_COORDS.map(([x, z]) => {
    const r = Math.hypot(x, z);
    return {
      x,
      z,
      splayX: r > 1e-4 ? (x / r) * 0.01 : 0,
      splayZ: r > 1e-4 ? (z / r) * 0.01 : 0,
    };
  });

  // Single-source-of-truth projection drop-lines for all 9 off-axis exploded assemblies
  // (the remaining 5 core/drivetrain assemblies — upper-deck, brass-standoffs, lower-deck, tt-motors, rubber-wheels —
  // are mapped with dedicated bolt-column & lateral axle alignment guides for 14/14 full BOM coverage)
  const coreStackIds = new Set<string>([
    "upper-deck",
    "brass-standoffs",
    "lower-deck",
    "tt-motors",
    "rubber-wheels",
  ]);

  const metaById = new Map(ROBOT_COMPONENTS.map((meta) => [meta.id, meta]));
  const resolveCoreSpec = (
    id: string,
    fallbackStart: number,
    fallbackEnd: number,
    fallbackLiftY: number,
  ): CoreComponentMotionSpec => {
    const meta = metaById.get(id);
    if (!meta) {
      return {
        staggerStart: fallbackStart,
        staggerEnd: fallbackEnd,
        explodeLiftY: fallbackLiftY,
      };
    }
    return {
      staggerStart: meta.stagger[0],
      staggerEnd: meta.stagger[1],
      explodeLiftY: meta.explodeOffset[1],
    };
  };

  const coreSpecs = {
    upperDeck: resolveCoreSpec("upper-deck", 0.38, 0.72, 0.090),
    brassStandoffs: resolveCoreSpec("brass-standoffs", 0.50, 0.80, 0.020),
    lowerDeck: resolveCoreSpec("lower-deck", 0.76, 1.00, -0.060),
    ttMotors: resolveCoreSpec("tt-motors", 0.72, 0.96, -0.115),
    rubberWheels: resolveCoreSpec("rubber-wheels", 0.62, 0.88, -0.115),
  };

  const offAxisProjectionSpecs: ReadonlyArray<OffAxisProjectionSpec> = ROBOT_COMPONENTS
    .filter((meta) => !coreStackIds.has(meta.id))
    .map((meta) => ({
      id: meta.id,
      ax: meta.anchorLocal[0],
      ay: meta.anchorLocal[1],
      az: meta.anchorLocal[2],
      ox: meta.explodeOffset[0],
      oy: meta.explodeOffset[1],
      oz: meta.explodeOffset[2],
      staggerStart: meta.stagger[0],
      staggerEnd: meta.stagger[1],
    }));

  const offAxisSpecById: ReadonlyMap<string, OffAxisProjectionSpec> = new Map(
    offAxisProjectionSpecs.map((spec) => [spec.id, spec]),
  );

  const componentIdByName: ReadonlyMap<string, string> = new Map(
    ROBOT_COMPONENTS.map((meta) => [meta.name, meta.id]),
  );

  const componentTierIndex: ReadonlyMap<string, 0 | 1 | 2 | 3> = new Map([
    ["fire-blanket", 0],
    ["blanket-arm", 0],
    ["arduino-uno-q", 1],
    ["ai-camera", 1],
    ["ultrasonic-head", 1],
    ["manual-stop", 1],
    ["upper-deck", 2],
    ["freenove-shield", 2],
    ["brass-standoffs", 2],
    ["battery-pack", 2],
    ["lower-deck", 2],
    ["tt-motors", 3],
    ["rubber-wheels", 3],
    ["led-and-ir", 3],
  ]);

  // Derive each right-side elevation tier's stagger & fade window directly from its member components
  // so tiers glide in sequentially as their own subsystem separates rather than flashing in early
  const buildTierSpec = (
    cellIndex: number,
    baseY: number,
    explodeLift: number,
    anchorIds: ReadonlyArray<string>,
    fallbackStart: number,
    fallbackEnd: number,
  ): TierSpec => {
    let minStart = Number.POSITIVE_INFINITY;
    let maxEnd = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < anchorIds.length; i++) {
      const m = metaById.get(anchorIds[i]);
      if (m) {
        if (m.stagger[0] < minStart) minStart = m.stagger[0];
        if (m.stagger[1] > maxEnd) maxEnd = m.stagger[1];
      }
    }
    const staggerStart = Number.isFinite(minStart) ? minStart : fallbackStart;
    const staggerEnd = Number.isFinite(maxEnd) ? maxEnd : fallbackEnd;
    const fadeStart = Math.max(ASSEMBLED_HIDE_THRESHOLD, staggerStart);
    const fadeSpan = THREE.MathUtils.clamp((staggerEnd - staggerStart) * 0.48, 0.05, 0.16);
    return {
      cellIndex,
      baseY,
      explodeLift,
      staggerStart,
      staggerEnd,
      fadeStart,
      fadeEnd: Math.min(1, fadeStart + fadeSpan),
    };
  };

  const tierSpecs: ReadonlyArray<TierSpec> = [
    buildTierSpec(4, 0.348, 0.115, ["fire-blanket", "blanket-arm"], 0.08, 0.46),
    buildTierSpec(
      5,
      0.150,
      metaById.get("arduino-uno-q")?.explodeOffset[1] ?? 0.165,
      ["arduino-uno-q"],
      0.20,
      0.54,
    ),
    buildTierSpec(
      6,
      0.131,
      coreSpecs.upperDeck.explodeLiftY,
      ["upper-deck"],
      0.38,
      0.72,
    ),
    buildTierSpec(
      7,
      0.064,
      coreSpecs.lowerDeck.explodeLiftY,
      ["rubber-wheels", "tt-motors", "led-and-ir"],
      0.62,
      0.96,
    ),
  ];

  // Matches main.ts DISASSEMBLY_PREVIEW_ORDER so stepped axis emphasis aligns cleanly with sequential disassembly
  const disassemblyStepOrder: ReadonlyArray<{
    id: string;
    staggerStart: number;
    staggerEnd: number;
  }> = [...ROBOT_COMPONENTS]
    .sort((a, b) => a.stagger[0] - b.stagger[0] || a.stagger[1] - b.stagger[1])
    .map((meta) => ({
      id: meta.id,
      staggerStart: meta.stagger[0],
      staggerEnd: meta.stagger[1],
    }));

  const firstStaggerStart =
    disassemblyStepOrder.length > 0 ? disassemblyStepOrder[0].staggerStart : 0.08;

  cachedGuideLookupTables = {
    studioPrimaryInk: new THREE.Color(STUDIO_PRIMARY_INK_HEX),
    studioAccentInk: new THREE.Color(STUDIO_ACCENT_INK_HEX),
    studioMutedInk: new THREE.Color(STUDIO_MUTED_INK_HEX),
    boltColumns,
    offAxisProjectionSpecs,
    offAxisSpecById,
    componentIdByName,
    componentTierIndex,
    disassemblyStepOrder,
    coreSpecs,
    tierSpecs,
    firstStaggerStart,
  };
  return cachedGuideLookupTables;
}

// Single packed high-DPI CanvasTexture atlas (2 cols × 4 rows) eliminates 8× per-badge texture allocations:
// Col 0 (x: 0..384, 3:1 aspect): 4 compact envelope/wheel chips; 128 px gutter; Col 1 (x: 512..1024, 4:1 aspect): 4 tier chips
const ATLAS_W = 1024;
const ATLAS_H = 512;
const ATLAS_ROW_H = 128;
const ATLAS_COL0_W = ENVELOPE_CANVAS_W;
const ATLAS_COL1_X = 512;
const ATLAS_COL1_W = TIER_CANVAS_W;

const NOOP_RAYCAST: THREE.Object3D["raycast"] = () => {};

// Strict GPU draw-call culling & shader discard threshold (eliminates 0-alpha draw calls immediately)
const CULL_OPACITY_THRESHOLD = 0.002;
const TOGGLE_FADE_IN_S = 0.24;
const TOGGLE_FADE_OUT_S = 0.20;
const CHAPTER_FADE_IN_S = 0.22;
const CHAPTER_FADE_OUT_S = 0.18;
const ACTIVE_HIGHLIGHT_IN_RATE = 14.0;
const ACTIVE_HIGHLIGHT_OUT_RATE = 11.5;
const DEFAULT_FRAME_DT = 1 / 60;

// Channel IDs packed in aStyle.w so ONE ShaderMaterial drives every solid & dashed CAD hairline
const CH_CORNER = 0;
const CH_ENVELOPE = 1;
const CH_WHEEL = 2;
const CH_AXIS = 3;
const CH_TIER_0 = 4;
const CH_BOLT_ALIGN = 8;
const CH_WHEEL_ALIGN = 9;
const CH_DROP_ALIGN = 10;
const CH_ACTIVE_AXIS = 11;

// Single lean ShaderMaterial for ALL solid + world-space dashed CAD hairlines (1 program total)
const CAD_HAIRLINE_VERT = /* glsl */ `
attribute vec4 aStyle;

uniform vec4 uStateOpacity;
uniform vec4 uTierOpacity;
uniform vec4 uAlignOpacity;
uniform vec4 uTierY;
uniform vec4 uTierExtend;

varying float vAlpha;
varying float vToneMix;
varying float vDashCoord;
varying float vIsActive;
varying vec3 vLocalPos;
varying float vRelDepth;

void main() {
  vec3 pos = position;
  float ch = aStyle.w;
  float chOpacity = uStateOpacity.x;
  float isActive = 0.0;
  float tierExt = 1.0;
  float isTier = 0.0;

  if (ch > 10.5) {
    chOpacity = uAlignOpacity.w;
    isActive = 1.0;
  } else if (ch > 9.5) {
    chOpacity = uAlignOpacity.z;
  } else if (ch > 8.5) {
    chOpacity = uAlignOpacity.y;
  } else if (ch > 7.5) {
    chOpacity = uAlignOpacity.x;
  } else if (ch > 6.5) {
    chOpacity = uTierOpacity.w;
    pos.y += uTierY.w;
    tierExt = uTierExtend.w;
    isTier = 1.0;
  } else if (ch > 5.5) {
    chOpacity = uTierOpacity.z;
    pos.y += uTierY.z;
    tierExt = uTierExtend.z;
    isTier = 1.0;
  } else if (ch > 4.5) {
    chOpacity = uTierOpacity.y;
    pos.y += uTierY.y;
    tierExt = uTierExtend.y;
    isTier = 1.0;
  } else if (ch > 3.5) {
    chOpacity = uTierOpacity.x;
    pos.y += uTierY.x;
    tierExt = uTierExtend.x;
    isTier = 1.0;
  } else if (ch > 2.5) {
    chOpacity = uStateOpacity.w;
  } else if (ch > 1.5) {
    chOpacity = uStateOpacity.z;
  } else if (ch > 0.5) {
    chOpacity = uStateOpacity.y;
  }

  // Subtle architectural leader-tick extension along +X as each tier crossfades in/out (locked to 1.0 under reduced motion)
  if (isTier > 0.5 && pos.x > 0.016) {
    pos.x = mix(0.018, pos.x, mix(0.84, 1.0, tierExt));
  }

  vAlpha = aStyle.x * chOpacity;
  vToneMix = aStyle.y;
  vDashCoord = aStyle.z;
  vIsActive = isActive;
  vLocalPos = pos;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.16, 0.0, 1.0);
  vRelDepth = (-mvPos.z) - (-mvCenter.z);
  gl_Position = projectionMatrix * mvPos;
}
`;

const CAD_HAIRLINE_FRAG = /* glsl */ `
uniform vec3 uPrimaryColor;
uniform vec3 uMutedColor;
uniform float uDashPeriod;
uniform float uDashDuty;
uniform float uAxisCrownY;

varying float vAlpha;
varying float vToneMix;
varying float vDashCoord;
varying float vIsActive;
varying vec3 vLocalPos;
varying float vRelDepth;

void main() {
  // Unconditional top-level fwidth preserves uniform control flow (0 ANGLE HLSL X3595 warnings)
  float dashFw = max(fwidth(vDashCoord), 0.0004);
  float isDashed = step(0.0, vDashCoord);
  // Centered symmetric dash pulse so every dashed rail anchors cleanly on its start datum without clipped leading pixels
  float centered = abs(fract(max(vDashCoord, 0.0) / uDashPeriod + 0.5) - 0.5);
  float edgeFw = clamp(dashFw / uDashPeriod, 0.010, 0.14);
  float halfDuty = uDashDuty * 0.5;
  float dashOn = 1.0 - smoothstep(halfDuty - edgeFw, halfDuty + edgeFw, centered);
  float dashMask = mix(1.0, dashOn, isDashed);

  // Subtle architectural radial, vertical crown, and camera-depth attenuation:
  // keeps core vernier & active component axis crisp while perimeter hairlines recede cleanly behind the 14 parts
  float radialR = length(vLocalPos.xz);
  float radialFade = mix(1.0, mix(0.70, 0.90, vIsActive), smoothstep(0.11, 0.42, radialR));
  float crownSpan = max(uAxisCrownY - 0.004, 0.18);
  float normY = clamp((vLocalPos.y - 0.004) / crownSpan, 0.0, 1.0);
  float isElevated = smoothstep(0.008, 0.022, vLocalPos.y);
  float verticalFade = 1.0 - mix(0.24, 0.08, vIsActive) * isElevated * smoothstep(0.66, 1.0, normY);
  float depthFade = mix(1.0, mix(0.60, 0.84, vIsActive), smoothstep(-0.04, 0.30, vRelDepth));

  float alpha = clamp(vAlpha * dashMask * radialFade * verticalFade * depthFade, 0.0, 1.0);
  if (alpha <= 0.002) discard;

  vec3 color = mix(uMutedColor, uPrimaryColor, vToneMix);
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}
`;

// Single lean ShaderMaterial for ALL 8 high-DPI atlas badges (replaces 3 ShaderMaterials & 8 separate Meshes)
const CAD_BADGE_VERT = /* glsl */ `
attribute vec3 aCenter;
attribute float aChannel;

uniform vec2 uBaseOpacity;
uniform vec2 uBadgeScale;
uniform vec4 uTierOpacity;
uniform vec4 uTierY;
uniform vec4 uTierExtend;

varying vec2 vUv;
varying float vOpacity;

void main() {
  vUv = uv;
  vec3 center = aCenter;
  float op = uBaseOpacity.x;
  float scaleT = uBadgeScale.x;
  float isTier = 0.0;

  if (aChannel > 4.5) {
    op = uTierOpacity.w;
    center.y += uTierY.w;
    scaleT = uTierExtend.w;
    isTier = 1.0;
  } else if (aChannel > 3.5) {
    op = uTierOpacity.z;
    center.y += uTierY.z;
    scaleT = uTierExtend.z;
    isTier = 1.0;
  } else if (aChannel > 2.5) {
    op = uTierOpacity.y;
    center.y += uTierY.y;
    scaleT = uTierExtend.y;
    isTier = 1.0;
  } else if (aChannel > 1.5) {
    op = uTierOpacity.x;
    center.y += uTierY.x;
    scaleT = uTierExtend.x;
    isTier = 1.0;
  } else if (aChannel > 0.5) {
    op = uBaseOpacity.y;
    scaleT = uBadgeScale.y;
  }

  if (isTier > 0.5) {
    center.x = mix(0.018, center.x, mix(0.84, 1.0, scaleT));
  }

  vOpacity = op;
  float chipScale = mix(0.92, 1.0, clamp(scaleT, 0.0, 1.0));
  vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
  mvCenter.xy += position.xy * chipScale;
  gl_Position = projectionMatrix * mvCenter;
}
`;

const CAD_BADGE_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uMaxOpacity;

varying vec2 vUv;
varying float vOpacity;

void main() {
  // Uniform-only early exit preserves uniform control flow prior to texture2D (0 ANGLE HLSL X3595 warnings)
  if (uMaxOpacity <= 0.002) discard;
  vec4 texel = texture2D(uMap, vUv);
  float alpha = texel.a * vOpacity;
  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(texel.rgb, alpha);
  #include <colorspace_fragment>
}
`;

type BadgeVariant = "envelope" | "tier";

interface BadgeRenderSpec {
  variant: BadgeVariant;
  metric: string;
  label?: string;
  referenceMetric?: string;
  align?: "center" | "left";
}

interface AtlasCellSpec {
  id: string;
  col: 0 | 1;
  row: 0 | 1 | 2 | 3;
  spec: BadgeRenderSpec;
}

const TIER_REFERENCE_METRIC = `+348${NBSP}mm`;

const ATLAS_CELL_SPECS: ReadonlyArray<AtlasCellSpec> = [
  { id: "env-length", col: 0, row: 0, spec: { variant: "envelope", metric: `442${NBSP}mm` } },
  { id: "env-width", col: 0, row: 1, spec: { variant: "envelope", metric: `260${NBSP}mm` } },
  { id: "env-height", col: 0, row: 2, spec: { variant: "envelope", metric: `348${NBSP}mm` } },
  { id: "wheel-dia", col: 0, row: 3, spec: { variant: "envelope", metric: `Ø65${NBSP}mm`, align: "left" } },
  {
    id: "tier-0",
    col: 1,
    row: 0,
    spec: { variant: "tier", metric: `+348${NBSP}mm`, label: "Suppression", referenceMetric: TIER_REFERENCE_METRIC },
  },
  {
    id: "tier-1",
    col: 1,
    row: 1,
    spec: { variant: "tier", metric: `+150${NBSP}mm`, label: "UNO Q compute", referenceMetric: TIER_REFERENCE_METRIC },
  },
  {
    id: "tier-2",
    col: 1,
    row: 2,
    spec: { variant: "tier", metric: `+131${NBSP}mm`, label: "Acrylic decks", referenceMetric: TIER_REFERENCE_METRIC },
  },
  {
    id: "tier-3",
    col: 1,
    row: 3,
    spec: { variant: "tier", metric: `+64${NBSP}mm`, label: "4WD drive", referenceMetric: TIER_REFERENCE_METRIC },
  },
];

interface CachedBadgeAtlas {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  refCount: number;
  fontRedrawScheduled: boolean;
}

let sharedBadgeAtlas: CachedBadgeAtlas | null = null;

function easeInOutCubic(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function nowSeconds(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now() * 0.001;
  }
  return Date.now() * 0.001;
}

function stepLinearEnvelope(
  current: number,
  target: number,
  dt: number,
  fadeInS: number,
  fadeOutS: number,
): number {
  if (current === target) return target;
  if (target > current) {
    return Math.min(target, current + dt / Math.max(fadeInS, 0.001));
  }
  return Math.max(target, current - dt / Math.max(fadeOutS, 0.001));
}

function pushStyledSegment(
  positions: number[],
  styles: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  alphaWeight: number,
  toneMix: number,
  channelId: number,
  dashed = false,
): void {
  positions.push(ax, ay, az, bx, by, bz);
  if (dashed) {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    styles.push(
      alphaWeight, toneMix, 0, channelId,
      alphaWeight, toneMix, len, channelId,
    );
  } else {
    styles.push(
      alphaWeight, toneMix, -1, channelId,
      alphaWeight, toneMix, -1, channelId,
    );
  }
}

function writeDynamicSegment(
  posArr: Float32Array,
  styleArr: Float32Array,
  segIndex: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  alphaWeight: number,
  toneMix: number,
  channelId: number,
  dashed = false,
): void {
  const po = segIndex * 6;
  posArr[po] = ax;
  posArr[po + 1] = ay;
  posArr[po + 2] = az;
  posArr[po + 3] = bx;
  posArr[po + 4] = by;
  posArr[po + 5] = bz;

  const so = segIndex * 8;
  const dashEnd = dashed ? Math.hypot(bx - ax, by - ay, bz - az) : -1;
  const dashStart = dashed ? 0 : -1;
  styleArr[so] = alphaWeight;
  styleArr[so + 1] = toneMix;
  styleArr[so + 2] = dashStart;
  styleArr[so + 3] = channelId;
  styleArr[so + 4] = alphaWeight;
  styleArr[so + 5] = toneMix;
  styleArr[so + 6] = dashEnd;
  styleArr[so + 7] = channelId;
}

function buildStyledLineGeo(
  positions: number[],
  styles: number[],
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("aStyle", new THREE.Float32BufferAttribute(styles, 4));
  return geo;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function isAsciiDigit(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57;
}

/**
 * Computes fixed tabular digit advance for the active Canvas2D font so numerals
 * align identically across dimension badges and the vertical elevation ladder.
 */
function measureTabularDigitAdvance(ctx: CanvasRenderingContext2D): number {
  let maxW = 0;
  for (let d = 0; d <= 9; d++) {
    const w = ctx.measureText(String(d)).width;
    if (w > maxW) maxW = w;
  }
  return maxW;
}

function measureTabularText(
  ctx: CanvasRenderingContext2D,
  text: string,
  tracking: number,
  digitAdvance: number,
): number {
  const chars = Array.from(text);
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    total += isAsciiDigit(ch) ? digitAdvance : ctx.measureText(ch).width;
    if (i < chars.length - 1) total += tracking;
  }
  return total;
}

function drawTabularText(
  ctx: CanvasRenderingContext2D,
  text: string,
  startX: number,
  centerY: number,
  tracking: number,
  digitAdvance: number,
): number {
  const chars = Array.from(text);
  let cursorX = startX;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cellW = isAsciiDigit(ch) ? digitAdvance : ctx.measureText(ch).width;
    ctx.fillText(ch, cursorX + cellW * 0.5, centerY);
    cursorX += cellW + (i < chars.length - 1 ? tracking : 0);
  }
  return cursorX;
}

/**
 * Renders one crisp high-DPI dark-studio architectural chip into a sub-rectangle
 * of the shared badge atlas: --surface #0D1015 fill, single 1px-equivalent hairline border,
 * zero decorative glow, Archivo typography with tabular-nums alignment and NBSP unit spacing.
 */
function drawBadgeCell(
  ctx: CanvasRenderingContext2D,
  cellX: number,
  cellY: number,
  width: number,
  height: number,
  spec: BadgeRenderSpec,
): void {
  ctx.save();
  ctx.translate(cellX, cellY);

  const isTier = spec.variant === "tier";
  const chipH = isTier ? 62 : 64;
  const chipR = 16; // Matches 8px --radius-chip at 2x high-DPI canvas density
  const chipY = Math.round((height - chipH) * 0.5);
  const centerY = chipY + chipH * 0.5 + 1;

  const primaryInk = "#F3F4F6";
  const unitInk = "#C5CDD8";
  const mutedInk = "#9AA3AE";

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (!isTier) {
    // Compact envelope / diameter dimension chip (e.g. "442 mm", "260 mm", "348 mm", "Ø65 mm")
    const splitIdx = spec.metric.lastIndexOf(NBSP);
    const numPart = splitIdx >= 0 ? spec.metric.slice(0, splitIdx) : spec.metric;
    const unitPart = splitIdx >= 0 ? spec.metric.slice(splitIdx) : "";

    let numSize = 31;
    let unitSize = 26;
    const numTracking = 0.45;
    const unitTracking = 0.7;
    const padX = 26;
    const maxTextW = width - padX * 2 - 28;

    const measurePair = (nSz: number, uSz: number) => {
      ctx.font = `600 ${nSz}px ${ARCHIVO_FONT_STACK}`;
      const digitAdv = measureTabularDigitAdvance(ctx);
      const nW = measureTabularText(ctx, numPart, numTracking, digitAdv);
      ctx.font = `500 ${uSz}px ${ARCHIVO_FONT_STACK}`;
      const uW = unitPart
        ? measureTabularText(ctx, unitPart, unitTracking, digitAdv)
        : 0;
      return { nW, uW, totalW: nW + uW, digitAdv };
    };

    let metrics = measurePair(numSize, unitSize);
    if (metrics.totalW > maxTextW) {
      const scale = maxTextW / metrics.totalW;
      numSize = Math.max(22, Math.floor(numSize * scale));
      unitSize = Math.max(18, Math.floor(unitSize * scale));
      metrics = measurePair(numSize, unitSize);
    }

    const chipW = Math.min(width - 28, Math.ceil(metrics.totalW + padX * 2));
    const chipX = Math.round(spec.align === "left" ? 14 : (width - chipW) * 0.5);

    // Quiet obsidian instrument chip surface (no blurry drop-shadow glow)
    drawRoundedRectPath(ctx, chipX, chipY, chipW, chipH, chipR);
    ctx.fillStyle = "rgba(13, 16, 21, 0.92)";
    ctx.fill();

    drawRoundedRectPath(ctx, chipX, chipY, chipW, chipH, chipR);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
    ctx.stroke();

    // Subtle crisp top inner hairline edge snapped to pixel row
    ctx.beginPath();
    ctx.moveTo(chipX + chipR, chipY + 2.5);
    ctx.lineTo(chipX + chipW - chipR, chipY + 2.5);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.stroke();

    const startX = chipX + (chipW - metrics.totalW) * 0.5;
    ctx.font = `600 ${numSize}px ${ARCHIVO_FONT_STACK}`;
    ctx.fillStyle = primaryInk;
    const afterNumX = drawTabularText(
      ctx,
      numPart,
      startX,
      centerY,
      numTracking,
      metrics.digitAdv,
    );

    if (unitPart) {
      ctx.font = `500 ${unitSize}px ${ARCHIVO_FONT_STACK}`;
      ctx.fillStyle = unitInk;
      drawTabularText(
        ctx,
        unitPart,
        afterNumX,
        centerY + 1,
        unitTracking,
        metrics.digitAdv,
      );
    }
    ctx.restore();
    return;
  }

  // Right-side exploded tier ladder chip: fixed tabular elevation column | 1px divider | sentence-case label
  const metricText = spec.metric;
  const splitIdx = metricText.lastIndexOf(NBSP);
  const numPart = splitIdx >= 0 ? metricText.slice(0, splitIdx) : metricText;
  const unitPart = splitIdx >= 0 ? metricText.slice(splitIdx) : "";
  const labelText = spec.label ?? "";
  const refMetric = spec.referenceMetric ?? metricText;
  const refSplitIdx = refMetric.lastIndexOf(NBSP);
  const refNumPart = refSplitIdx >= 0 ? refMetric.slice(0, refSplitIdx) : refMetric;
  const refUnitPart = refSplitIdx >= 0 ? refMetric.slice(refSplitIdx) : "";

  let metricSize = 27;
  let unitSize = 23;
  let labelSize = 25;
  const metricTracking = 0.35;
  const unitTracking = 0.55;
  const labelTracking = 0.2;
  const padLeft = 22;
  const padRight = 24;
  const dividerGap = 15;
  const maxContentW = width - 28 - padLeft - padRight;

  const measureTier = (mSz: number, uSz: number, lSz: number) => {
    ctx.font = `600 ${mSz}px ${ARCHIVO_FONT_STACK}`;
    const digitAdv = measureTabularDigitAdvance(ctx);
    const refNumW = measureTabularText(ctx, refNumPart, metricTracking, digitAdv);
    const actNumW = measureTabularText(ctx, numPart, metricTracking, digitAdv);
    ctx.font = `500 ${uSz}px ${ARCHIVO_FONT_STACK}`;
    const refUnitW = refUnitPart
      ? measureTabularText(ctx, refUnitPart, unitTracking, digitAdv)
      : 0;
    const actUnitW = unitPart
      ? measureTabularText(ctx, unitPart, unitTracking, digitAdv)
      : 0;
    const refColW = refNumW + refUnitW;
    const actualMetricW = actNumW + actUnitW;
    const colW = Math.max(refColW, actualMetricW);
    ctx.font = `500 ${lSz}px ${ARCHIVO_FONT_STACK}`;
    const lW = labelText ? measureTabularText(ctx, labelText, labelTracking, digitAdv) : 0;
    const divSpan = labelText ? dividerGap * 2 + 2 : 0;
    return { digitAdv, colW, actualMetricW, lW, divSpan, totalW: colW + divSpan + lW };
  };

  let tMetrics = measureTier(metricSize, unitSize, labelSize);
  if (tMetrics.totalW > maxContentW) {
    const scale = maxContentW / tMetrics.totalW;
    metricSize = Math.max(20, Math.floor(metricSize * scale));
    unitSize = Math.max(17, Math.floor(unitSize * scale));
    labelSize = Math.max(19, Math.floor(labelSize * scale));
    tMetrics = measureTier(metricSize, unitSize, labelSize);
  }

  // Left-anchored inside cell so anchorX = 0 aligns all 4 chips cleanly on one architectural rail
  const chipX = 14;
  const chipW = Math.min(width - 28, Math.ceil(tMetrics.totalW + padLeft + padRight));

  drawRoundedRectPath(ctx, chipX, chipY, chipW, chipH, chipR);
  ctx.fillStyle = "rgba(13, 16, 21, 0.92)";
  ctx.fill();

  drawRoundedRectPath(ctx, chipX, chipY, chipW, chipH, chipR);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(chipX + chipR, chipY + 2.5);
  ctx.lineTo(chipX + chipW - chipR, chipY + 2.5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
  ctx.stroke();

  // Right-align elevation figure inside its fixed tabular column so "mm" aligns vertically across all 4 tiers
  const metricColStartX = chipX + padLeft;
  const metricDrawX = metricColStartX + (tMetrics.colW - tMetrics.actualMetricW);
  ctx.font = `600 ${metricSize}px ${ARCHIVO_FONT_STACK}`;
  ctx.fillStyle = primaryInk;
  const afterNumX = drawTabularText(
    ctx,
    numPart,
    metricDrawX,
    centerY,
    metricTracking,
    tMetrics.digitAdv,
  );
  if (unitPart) {
    ctx.font = `500 ${unitSize}px ${ARCHIVO_FONT_STACK}`;
    ctx.fillStyle = unitInk;
    drawTabularText(
      ctx,
      unitPart,
      afterNumX,
      centerY + 1,
      unitTracking,
      tMetrics.digitAdv,
    );
  }

  if (labelText) {
    const dividerX = Math.round(metricColStartX + tMetrics.colW + dividerGap);
    ctx.beginPath();
    ctx.moveTo(dividerX, chipY + 16);
    ctx.lineTo(dividerX, chipY + chipH - 16);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.stroke();

    ctx.font = `500 ${labelSize}px ${ARCHIVO_FONT_STACK}`;
    ctx.fillStyle = mutedInk;
    drawTabularText(
      ctx,
      labelText,
      dividerX + dividerGap + 1,
      centerY,
      labelTracking,
      tMetrics.digitAdv,
    );
  }
  ctx.restore();
}

function redrawBadgeAtlas(atlas: CachedBadgeAtlas): void {
  const ctx = atlas.canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
  for (let i = 0; i < ATLAS_CELL_SPECS.length; i++) {
    const cell = ATLAS_CELL_SPECS[i];
    const cellX = cell.col === 0 ? 0 : ATLAS_COL1_X;
    const cellW = cell.col === 0 ? ATLAS_COL0_W : ATLAS_COL1_W;
    const cellY = cell.row * ATLAS_ROW_H;
    drawBadgeCell(ctx, cellX, cellY, cellW, ATLAS_ROW_H, cell.spec);
  }
  atlas.texture.needsUpdate = true;
}

/**
 * Acquires the single module-cached ref-counted CanvasTexture atlas for all 8 CAD callout chips.
 * Allocates at most 1 HTMLCanvasElement + 1 THREE.CanvasTexture across the lifetime of active rigs.
 */
function acquireBadgeAtlas(): CachedBadgeAtlas | null {
  if (typeof document === "undefined") {
    return null;
  }
  if (sharedBadgeAtlas) {
    sharedBadgeAtlas.refCount++;
    return sharedBadgeAtlas;
  }

  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Power-of-two 1024x512 atlas with >=14 px horizontal & 32 px vertical cell margins supports clean mipmaps with zero bleed
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;

  const atlas: CachedBadgeAtlas = {
    canvas,
    texture,
    refCount: 1,
    fontRedrawScheduled: false,
  };
  redrawBadgeAtlas(atlas);
  sharedBadgeAtlas = atlas;

  if ("fonts" in document && document.fonts) {
    const fontSet = document.fonts;
    const alreadyLoaded =
      typeof fontSet.check === "function" &&
      fontSet.check('600 28px "Archivo"') &&
      fontSet.check('500 25px "Archivo"');
    if (!alreadyLoaded) {
      atlas.fontRedrawScheduled = true;
      const loadTasks: Promise<unknown>[] = [fontSet.ready];
      if (typeof fontSet.load === "function") {
        loadTasks.push(
          fontSet.load('600 28px "Archivo"').catch(() => undefined),
          fontSet.load('500 25px "Archivo"').catch(() => undefined),
        );
      }
      void Promise.all(loadTasks)
        .then(() => {
          if (sharedBadgeAtlas === atlas && atlas.refCount > 0) {
            redrawBadgeAtlas(atlas);
          }
        })
        .catch(() => {});
    }
  }

  return atlas;
}

function releaseBadgeAtlas(atlas: CachedBadgeAtlas | null): void {
  if (!atlas) return;
  atlas.refCount = Math.max(0, atlas.refCount - 1);
  if (atlas.refCount === 0) {
    atlas.texture.dispose();
    atlas.canvas.width = 0;
    atlas.canvas.height = 0;
    if (sharedBadgeAtlas === atlas) {
      sharedBadgeAtlas = null;
    }
  }
}

interface MergedBadgePlacement {
  cellIndex: number;
  x: number;
  y: number;
  z: number;
  scaleW: number;
  anchorX: number;
  channel: number;
}

/**
 * Packs multiple billboarded atlas badges into ONE BufferGeometry + ONE draw call,
 * preserving exact screen-facing aspect ratio and GPU-driven tier Y offsets.
 */
function createMergedBadgeGeo(
  placements: ReadonlyArray<MergedBadgePlacement>,
): THREE.BufferGeometry {
  const count = placements.length;
  const positions = new Float32Array(count * 4 * 3);
  const centers = new Float32Array(count * 4 * 3);
  const uvs = new Float32Array(count * 4 * 2);
  const channels = new Float32Array(count * 4);
  const indices: number[] = [];

  const halfTexelU = 0.5 / ATLAS_W;
  const halfTexelV = 0.5 / ATLAS_H;

  for (let i = 0; i < count; i++) {
    const p = placements[i];
    const cell = ATLAS_CELL_SPECS[p.cellIndex];
    const cellX = cell.col === 0 ? 0 : ATLAS_COL1_X;
    const cellW = cell.col === 0 ? ATLAS_COL0_W : ATLAS_COL1_W;
    const scaleH = p.scaleW * (ATLAS_ROW_H / cellW);

    const x0 = -p.anchorX * p.scaleW;
    const x1 = (1 - p.anchorX) * p.scaleW;
    const y0 = -0.5 * scaleH;
    const y1 = 0.5 * scaleH;

    const u0 = cellX / ATLAS_W + halfTexelU;
    const u1 = (cellX + cellW) / ATLAS_W - halfTexelU;
    const vTop = 1 - (cell.row * ATLAS_ROW_H) / ATLAS_H - halfTexelV;
    const vBot = 1 - ((cell.row + 1) * ATLAS_ROW_H) / ATLAS_H + halfTexelV;

    const vBase = i * 4;
    const po = vBase * 3;
    positions[po] = x0;
    positions[po + 1] = y0;
    positions[po + 2] = 0;
    positions[po + 3] = x1;
    positions[po + 4] = y0;
    positions[po + 5] = 0;
    positions[po + 6] = x1;
    positions[po + 7] = y1;
    positions[po + 8] = 0;
    positions[po + 9] = x0;
    positions[po + 10] = y1;
    positions[po + 11] = 0;

    for (let k = 0; k < 4; k++) {
      const co = (vBase + k) * 3;
      centers[co] = p.x;
      centers[co + 1] = p.y;
      centers[co + 2] = p.z;
      channels[vBase + k] = p.channel;
    }

    const uo = vBase * 2;
    uvs[uo] = u0;
    uvs[uo + 1] = vBot;
    uvs[uo + 2] = u1;
    uvs[uo + 3] = vBot;
    uvs[uo + 4] = u1;
    uvs[uo + 5] = vTop;
    uvs[uo + 6] = u0;
    uvs[uo + 7] = vTop;

    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aCenter", new THREE.BufferAttribute(centers, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aChannel", new THREE.BufferAttribute(channels, 1));
  geo.setIndex(indices);
  return geo;
}

function createHairlineMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uPrimaryColor: { value: new THREE.Color(STUDIO_PRIMARY_INK_HEX) },
      uMutedColor: { value: new THREE.Color(STUDIO_MUTED_INK_HEX) },
      // Strict 0 initial opacity across all channels so assembled robot (< 0.04) has zero overlap
      uStateOpacity: { value: new THREE.Vector4(0, 0, 0, 0) },
      uTierOpacity: { value: new THREE.Vector4(0, 0, 0, 0) },
      uAlignOpacity: { value: new THREE.Vector4(0, 0, 0, 0) },
      uTierY: { value: new THREE.Vector4(0.348, 0.150, 0.131, 0.064) },
      uTierExtend: { value: new THREE.Vector4(1, 1, 1, 1) },
      uDashPeriod: { value: DASH_PERIOD_M },
      uDashDuty: { value: DASH_DUTY },
      uAxisCrownY: { value: FLOOR_DATUM_Y + AXIS_BASE_HEIGHT },
    },
    vertexShader: CAD_HAIRLINE_VERT,
    fragmentShader: CAD_HAIRLINE_FRAG,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  mat.customProgramCacheKey = () => "pyrobot-cad-hairline-v8";
  return mat;
}

function createBadgeMaterial(texture: THREE.CanvasTexture): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uBaseOpacity: { value: new THREE.Vector2(0, 0) },
      uBadgeScale: { value: new THREE.Vector2(1, 1) },
      uTierOpacity: { value: new THREE.Vector4(0, 0, 0, 0) },
      uTierY: { value: new THREE.Vector4(0.348, 0.150, 0.131, 0.064) },
      uTierExtend: { value: new THREE.Vector4(1, 1, 1, 1) },
      uMaxOpacity: { value: 0 },
    },
    vertexShader: CAD_BADGE_VERT,
    fragmentShader: CAD_BADGE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  mat.customProgramCacheKey = () => "pyrobot-cad-badge-atlas-v5";
  return mat;
}

export function createExplodedGuides(
  options?: ExplodedGuidesOptions,
): ExplodedGuidesRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  // Root group is strictly opt-in (invisible by default) with zero GPU/canvas allocation during hero boot
  const group = new THREE.Group();
  group.name = "ExplodedArchitecturalGuides";
  group.visible = false;
  group.matrixWorldAutoUpdate = false;

  let activePrimaryColor: THREE.Color | null = null;
  let activeMutedColor: THREE.Color | null = null;
  let enabled = false;
  let built = false;
  let disposed = false;
  let badgeAtlas: CachedBadgeAtlas | null = null;
  let lastExplode = 0;
  let lastContrast = 0;
  let lastRobotZ = 0;
  let lastRobotYaw = 0;
  let lastRootLiftY = 0;
  let lastAxisHeight = Number.NaN;
  let lastDynamicExplode = Number.NaN;
  let lastDynamicLiftY = Number.NaN;
  let lastDynamicActiveId: string | null = null;
  let lastDynamicReducedMotion = false;
  let lastChapterBlocked = false;
  let chapterOverride: string | null = null;
  let activeComponentOverride: string | null = null;
  let displayActiveId: string | null = null;
  let activeHighlightSmooth = 0;
  let activeIsDirectHover = false;
  let lastActiveHighlightSmooth = 0;
  let toggleRaw = 0;
  let chapterRaw = 0;
  let lastToggleRaw = 0;
  let lastChapterRaw = 0;
  let lastFrameTimeSec = Number.NaN;
  let selfCulled = true;
  let mediaReducedMotion = false;
  let reducedMotionOverride: boolean | null = null;
  let motionMediaQuery: MediaQueryList | null = null;
  let cachedStageStickyEl: HTMLElement | null = null;
  let cachedCalloutEl: HTMLElement | null = null;
  let cachedCalloutNameEl: HTMLElement | null = null;
  let cachedPreviewCardEl: HTMLElement | null = null;
  let cachedPreviewNameEl: HTMLElement | null = null;
  let cachedSceneParent: THREE.Object3D | null = null;
  let cachedPivotEntries: Array<{ id: string; pivot: THREE.Object3D | null }> | null = null;
  let motionQueryInitialized = false;
  let stateDirty = true;

  const onMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    mediaReducedMotion = Boolean(event.matches);
    stateDirty = true;
    lastFrameTimeSec = Number.NaN;
    if (mediaReducedMotion && reducedMotionOverride === null) {
      toggleRaw = enabled ? 1 : 0;
      chapterRaw = isChapterBlocked() ? 0 : 1;
      if (!enabled || isChapterBlocked()) {
        cullAllDrawables();
      }
    }
  };
  const ensureMotionQuery = (): void => {
    if (motionQueryInitialized || disposed) return;
    motionQueryInitialized = true;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      try {
        motionMediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        mediaReducedMotion = Boolean(motionMediaQuery.matches);
        if (typeof motionMediaQuery.addEventListener === "function") {
          motionMediaQuery.addEventListener("change", onMotionPreferenceChange);
        } else if (typeof motionMediaQuery.addListener === "function") {
          motionMediaQuery.addListener(onMotionPreferenceChange);
        }
      } catch {
        motionMediaQuery = null;
      }
    }
  };

  const getStageStickyEl = (): HTMLElement | null => {
    if (typeof document === "undefined") return null;
    if (!cachedStageStickyEl || !cachedStageStickyEl.isConnected) {
      cachedStageStickyEl = document.getElementById("stage-sticky");
    }
    return cachedStageStickyEl;
  };

  const isChapterBlocked = (): boolean => {
    let ch = chapterOverride;
    if (ch === null) {
      ch = getStageStickyEl()?.dataset?.chapter ?? null;
    }
    return ch === "meet-pyro" || ch === "in-action" || ch === "why-pyro";
  };

  const resolvedActive: { id: string | null; isDirectHover: boolean } = {
    id: null,
    isDirectHover: false,
  };

  /**
   * Zero-allocation live lookup of the currently hovered or stepped component across
   * (1) explicit override, (2) 3D scene-graph Pivot_<id> hover scale, (3) visible DOM callout/step label,
   * and (4) stepped disassembly progress. Never latches or traps selection state.
   */
  const resolveActiveComponent = (
    explode: number,
    explicitActiveId?: string | null,
  ): { id: string | null; isDirectHover: boolean } => {
    if (explicitActiveId === null) {
      resolvedActive.id = null;
      resolvedActive.isDirectHover = false;
      return resolvedActive;
    }
    const tables = getGuideLookupTables();
    const manualId =
      explicitActiveId !== undefined ? explicitActiveId : activeComponentOverride;
    if (manualId !== null) {
      resolvedActive.id = tables.componentTierIndex.has(manualId) ? manualId : null;
      resolvedActive.isDirectHover = true;
      return resolvedActive;
    }

    // Priority 1: Live 3D hover/focus scale directly from Pivot_<id> in the scene graph (zero DOM queries)
    const sceneParent = group.parent;
    if (sceneParent) {
      if (!cachedPivotEntries) {
        cachedPivotEntries = ROBOT_COMPONENTS.map((meta) => ({ id: meta.id, pivot: null }));
      }
      if (sceneParent !== cachedSceneParent) {
        cachedSceneParent = sceneParent;
        for (let i = 0; i < cachedPivotEntries.length; i++) {
          const entry = cachedPivotEntries[i];
          entry.pivot = sceneParent.getObjectByName(`Pivot_${entry.id}`) ?? null;
        }
      }
      let bestId: string | null = null;
      let bestScale = 1.004;
      for (let i = 0; i < cachedPivotEntries.length; i++) {
        const entry = cachedPivotEntries[i];
        const pivot = entry.pivot;
        if (pivot && pivot.scale.x > bestScale) {
          bestScale = pivot.scale.x;
          bestId = entry.id;
        }
      }
      if (bestId !== null) {
        resolvedActive.id = bestId;
        resolvedActive.isDirectHover = true;
        return resolvedActive;
      }
    }

    // Priority 2: Visible DOM component callout or sequential disassembly step label
    if (typeof document !== "undefined") {
      if (!cachedCalloutEl || !cachedCalloutEl.isConnected) {
        cachedCalloutEl = document.getElementById("component-callout");
        cachedCalloutNameEl = document.getElementById("callout-name");
      }
      if (
        cachedCalloutEl &&
        !cachedCalloutEl.hidden &&
        cachedCalloutEl.classList.contains("is-active") &&
        cachedCalloutNameEl
      ) {
        const nameText = cachedCalloutNameEl.textContent;
        const mapped = nameText ? tables.componentIdByName.get(nameText) ?? null : null;
        if (mapped) {
          resolvedActive.id = mapped;
          resolvedActive.isDirectHover = true;
          return resolvedActive;
        }
      }

      if (!cachedPreviewCardEl || !cachedPreviewCardEl.isConnected) {
        cachedPreviewCardEl = document.querySelector<HTMLElement>(
          "[data-sequential-part-label]",
        );
        cachedPreviewNameEl =
          cachedPreviewCardEl?.querySelector<HTMLElement>("[data-part-name]") ?? null;
      }
      if (
        cachedPreviewCardEl &&
        !cachedPreviewCardEl.hidden &&
        cachedPreviewCardEl.classList.contains("is-visible") &&
        cachedPreviewNameEl
      ) {
        const nameText = cachedPreviewNameEl.textContent;
        const mapped = nameText ? tables.componentIdByName.get(nameText) ?? null : null;
        if (mapped) {
          resolvedActive.id = mapped;
          resolvedActive.isDirectHover = false;
          return resolvedActive;
        }
      }
    }

    // Priority 3: Quiet stepped disassembly axis hint while scrubbing How It's Built (never in Data Flow)
    // Tracks the exact component currently separating in sequential one-by-one stagger order
    const stageEl = getStageStickyEl();
    const buildStage = stageEl?.dataset?.buildStage ?? null;
    if (explode > tables.firstStaggerStart && explode < 0.995 && buildStage !== "data-flow") {
      let inFlightId: string | null = null;
      let latestStartedId: string | null = null;
      const stepOrder = tables.disassemblyStepOrder;
      for (let i = 0; i < stepOrder.length; i++) {
        const step = stepOrder[i];
        const span = Math.max(step.staggerEnd - step.staggerStart, 0.001);
        if (explode >= step.staggerStart + span * 0.015) {
          latestStartedId = step.id;
          if (explode <= step.staggerEnd) {
            inFlightId = step.id;
          }
        }
      }
      const chosenId = inFlightId ?? latestStartedId;
      if (chosenId !== null) {
        resolvedActive.id = chosenId;
        resolvedActive.isDirectHover = false;
        return resolvedActive;
      }
    }

    resolvedActive.id = null;
    resolvedActive.isDirectHover = false;
    return resolvedActive;
  };

  // Strictly 2 shared ShaderMaterials for the entire CAD rig (<2 ms detached precompile, zero long task)
  let cadLineMat: THREE.ShaderMaterial | null = null;
  let cadBadgeMat: THREE.ShaderMaterial | null = null;

  let cornerLines: THREE.LineSegments | null = null;
  let envelopeGroup: THREE.Group | null = null;
  let envelopeLinesMesh: THREE.LineSegments | null = null;
  let envBadgeMeshRef: THREE.Mesh | null = null;
  let wheelCalloutGroup: THREE.Group | null = null;
  let wheelLinesMesh: THREE.LineSegments | null = null;
  let wheelBadgeMeshRef: THREE.Mesh | null = null;
  let explodedAxisGroup: THREE.Group | null = null;
  let axisDynamicLinesMesh: THREE.LineSegments | null = null;
  let floorDatumGroup: THREE.Group | null = null;
  let floorDatumLinesMesh: THREE.LineSegments | null = null;
  let tierMarkersLinesMesh: THREE.LineSegments | null = null;
  let tierBadgesMeshRef: THREE.Mesh | null = null;

  // Pre-allocated dynamic line buffer:
  // center spine (1) + crown bracket cap (4) + 6 bolt columns w/ 3D orthogonal boss caps (48) +
  // left standoff/deck clearance projection caliper w/ 20 mm ticks (19) + 4 wheel/motor axles & 3D hub caps (28) +
  // 9 off-axis component drop-lines w/ 3D centroid anchor pins (54) + 10/50/100 mm Leica vernier ticks (up to 71) +
  // active hovered/stepped component explosion axis & millimeter displacement ticks (up to 48)
  const MAX_VERNIER_SEGS = AXIS_VERNIER_MAX_STEPS + Math.floor(AXIS_VERNIER_MAX_STEPS / 10) + 1;
  const LEFT_CALIPER_MAX_SEGS = 19;
  const ACTIVE_AXIS_MAX_SEGS = 48;
  let totalDynamicSegs = 0;
  let dynamicPosArr: Float32Array | null = null;
  let dynamicStyleArr: Float32Array | null = null;
  let dynamicPosAttr: THREE.BufferAttribute | null = null;
  let dynamicStyleAttr: THREE.BufferAttribute | null = null;
  let axisDynamicGeo: THREE.BufferGeometry | null = null;

  // Pre-allocated scratch buffers for zero-allocation per-frame tier elevation & opacity resolution
  const tierResolvedY = new Float32Array(4);
  const tierFadeValues = new Float32Array(4);
  const tierExtendValues = new Float32Array(4);

  const setRootVisibility = (vis: boolean): void => {
    group.visible = vis;
    selfCulled = !vis;
    if (group.matrixWorldAutoUpdate !== vis) {
      group.matrixWorldAutoUpdate = vis;
      if (vis) {
        group.updateMatrixWorld(true);
      }
    }
  };

  const cullAllDrawables = (): void => {
    if (cadLineMat) {
      (cadLineMat.uniforms.uStateOpacity.value as THREE.Vector4).set(0, 0, 0, 0);
      (cadLineMat.uniforms.uTierOpacity.value as THREE.Vector4).set(0, 0, 0, 0);
      (cadLineMat.uniforms.uAlignOpacity.value as THREE.Vector4).set(0, 0, 0, 0);
    }
    if (cadBadgeMat) {
      (cadBadgeMat.uniforms.uBaseOpacity.value as THREE.Vector2).set(0, 0);
      (cadBadgeMat.uniforms.uTierOpacity.value as THREE.Vector4).set(0, 0, 0, 0);
      cadBadgeMat.uniforms.uMaxOpacity.value = 0;
    }
    if (axisDynamicGeo) {
      axisDynamicGeo.setDrawRange(0, 0);
    }
    lastAxisHeight = Number.NaN;
    lastDynamicExplode = Number.NaN;
    lastDynamicLiftY = Number.NaN;
    lastDynamicActiveId = null;
    if (cornerLines) cornerLines.visible = false;
    if (envelopeLinesMesh) envelopeLinesMesh.visible = false;
    if (envBadgeMeshRef) envBadgeMeshRef.visible = false;
    if (envelopeGroup) envelopeGroup.visible = false;
    if (wheelLinesMesh) wheelLinesMesh.visible = false;
    if (wheelBadgeMeshRef) wheelBadgeMeshRef.visible = false;
    if (wheelCalloutGroup) wheelCalloutGroup.visible = false;
    if (axisDynamicLinesMesh) axisDynamicLinesMesh.visible = false;
    if (floorDatumLinesMesh) floorDatumLinesMesh.visible = false;
    if (floorDatumGroup) floorDatumGroup.visible = false;
    if (tierMarkersLinesMesh) tierMarkersLinesMesh.visible = false;
    if (tierBadgesMeshRef) tierBadgesMeshRef.visible = false;
    if (explodedAxisGroup) explodedAxisGroup.visible = false;
    setRootVisibility(false);
  };

  const updateDynamicAxisAndAlignment = (
    explode: number,
    rootLiftY: number,
    targetHeight: number,
    activeCompId: string | null,
    reducedMotion: boolean,
  ): void => {
    if (!dynamicPosArr || !dynamicStyleArr || !axisDynamicGeo || !dynamicPosAttr || !dynamicStyleAttr) {
      return;
    }
    const posArr = dynamicPosArr;
    const styleArr = dynamicStyleArr;
    const crownY = FLOOR_DATUM_Y + targetHeight;
    let seg = 0;

    // 1. Center vertical dashed assembly axis spine (FLOOR_DATUM_Y -> crownY)
    writeDynamicSegment(
      posArr,
      styleArr,
      seg++,
      0,
      FLOOR_DATUM_Y,
      0,
      0,
      crownY,
      0,
      AXIS_DASH_OPACITY,
      0,
      CH_AXIS,
      true,
    );

    // 2. Precision 1px architectural crown end-cap (orthogonal X/Z crosshair + vertical bracket serifs)
    const crownSerifHalf = 0.0018;
    writeDynamicSegment(
      posArr,
      styleArr,
      seg++,
      -AXIS_CROWN_HALF,
      crownY,
      0,
      AXIS_CROWN_HALF,
      crownY,
      0,
      END_CAP_OPACITY,
      1,
      CH_AXIS,
      false,
    );
    writeDynamicSegment(
      posArr,
      styleArr,
      seg++,
      0,
      crownY,
      -AXIS_CROWN_HALF,
      0,
      crownY,
      AXIS_CROWN_HALF,
      END_CAP_OPACITY,
      1,
      CH_AXIS,
      false,
    );
    writeDynamicSegment(
      posArr,
      styleArr,
      seg++,
      -AXIS_CROWN_HALF,
      crownY - crownSerifHalf,
      0,
      -AXIS_CROWN_HALF,
      crownY + crownSerifHalf,
      0,
      END_CAP_OPACITY * 0.85,
      1,
      CH_AXIS,
      false,
    );
    writeDynamicSegment(
      posArr,
      styleArr,
      seg++,
      AXIS_CROWN_HALF,
      crownY - crownSerifHalf,
      0,
      AXIS_CROWN_HALF,
      crownY + crownSerifHalf,
      0,
      END_CAP_OPACITY * 0.85,
      1,
      CH_AXIS,
      false,
    );

    // 3. All 6× M3 knurled brass standoff bolt-column vertical alignment rails, deck boss seats, floor ticks & radial splay ticks
    // Driven strictly per-component from ROBOT_COMPONENTS stagger windows so upper-deck, brass-standoffs, and lower-deck
    // guide lines & anchor pins glide in individually as each part separates (never flashing all at once).
    const tables = getGuideLookupTables();
    const { upperDeck, brassStandoffs, lowerDeck, ttMotors, rubberWheels } = tables.coreSpecs;
    const upperT = evalComponentStaggerT(explode, upperDeck.staggerStart, upperDeck.staggerEnd);
    const standoffT = evalComponentStaggerT(
      explode,
      brassStandoffs.staggerStart,
      brassStandoffs.staggerEnd,
    );
    const lowerT = evalComponentStaggerT(explode, lowerDeck.staggerStart, lowerDeck.staggerEnd);
    const upperEased = easeInOutCubic(upperT);
    const standoffEased = easeInOutCubic(standoffT);
    const lowerEased = easeInOutCubic(lowerT);
    const upperFade = THREE.MathUtils.smoothstep(upperT, 0.01, 0.36);
    const standoffFade = THREE.MathUtils.smoothstep(standoffT, 0.01, 0.36);
    const lowerFade = THREE.MathUtils.smoothstep(lowerT, 0.01, 0.36);
    const boltStackFade = Math.max(upperFade, standoffFade, lowerFade);

    const boltYBot = Math.max(
      FLOOR_DATUM_Y + 0.002,
      LOWER_DECK_BASE_Y + lowerDeck.explodeLiftY * lowerEased + rootLiftY,
    );
    const boltYTop = Math.min(
      crownY - 0.012,
      UPPER_DECK_BASE_Y + upperDeck.explodeLiftY * upperEased + rootLiftY,
    );
    const standoffY = Math.max(
      FLOOR_DATUM_Y + 0.004,
      Math.min(
        crownY - 0.014,
        STANDOFF_MID_BASE_Y + brassStandoffs.explodeLiftY * standoffEased + rootLiftY,
      ),
    );
    const boltColumns = tables.boltColumns;
    const offAxisSpecs = tables.offAxisProjectionSpecs;
    const footTick = 0.0024;
    const bossTick = 0.0030;

    if (boltStackFade > 0.002) {
      for (let i = 0; i < boltColumns.length; i++) {
        const col = boltColumns[i];
        const bx = col.x;
        const bz = col.z;
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          bx,
          boltYBot,
          bz,
          bx,
          boltYTop,
          bz,
          BOLT_ALIGN_OPACITY * boltStackFade,
          0,
          CH_BOLT_ALIGN,
          true,
        );
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          bx - footTick,
          FLOOR_DATUM_Y,
          bz,
          bx + footTick,
          FLOOR_DATUM_Y,
          bz,
          BOLT_ALIGN_OPACITY * 0.95 * boltStackFade,
          0,
          CH_BOLT_ALIGN,
          false,
        );
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          bx,
          FLOOR_DATUM_Y,
          bz - footTick,
          bx,
          FLOOR_DATUM_Y,
          bz + footTick,
          BOLT_ALIGN_OPACITY * 0.95 * boltStackFade,
          0,
          CH_BOLT_ALIGN,
          false,
        );
        // Upper-deck 3D orthogonal (+) M3 standoff boss anchor pins fade in with upper-deck stagger
        if (upperFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            bx - bossTick,
            boltYTop,
            bz,
            bx + bossTick,
            boltYTop,
            bz,
            DECK_BRACKET_OPACITY * 0.92 * upperFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            bx,
            boltYTop,
            bz - bossTick,
            bx,
            boltYTop,
            bz + bossTick,
            DECK_BRACKET_OPACITY * 0.92 * upperFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
        }
        // Lower-deck 3D orthogonal (+) M3 standoff boss anchor pins fade in with lower-deck stagger
        if (lowerFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            bx - bossTick,
            boltYBot,
            bz,
            bx + bossTick,
            boltYBot,
            bz,
            DECK_BRACKET_OPACITY * 0.92 * lowerFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            bx,
            boltYBot,
            bz - bossTick,
            bx,
            boltYBot,
            bz + bossTick,
            DECK_BRACKET_OPACITY * 0.92 * lowerFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
        }
        // Millimeter-accurate ±10 mm radial horology splay witness tick fades in with brass-standoffs stagger
        if (standoffFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            bx,
            standoffY,
            bz,
            bx + col.splayX * standoffEased,
            standoffY,
            bz + col.splayZ * standoffEased,
            BOLT_ALIGN_OPACITY * 0.95 * standoffFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
        }
      }

      // 3b. Precision Leica/TE standoff-to-deck projection caliper bracket on left architectural channel (z = -0.005)
      if (boltYTop - boltYBot > 0.025) {
        const calX = DECK_CALIPER_X;
        const calZ = DECK_CALIPER_Z;
        const calOuterX = calX - 0.005;
        // Upper-deck horizontal witness projection line & 45° slash tick (upper-deck stagger)
        if (upperFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            DECK_WITNESS_INNER_X,
            boltYTop,
            calZ,
            calOuterX,
            boltYTop,
            calZ,
            DECK_WITNESS_OPACITY * upperFade,
            0,
            CH_BOLT_ALIGN,
            false,
          );
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            calX - DECK_CALIPER_TICK,
            boltYTop + DECK_CALIPER_TICK,
            calZ,
            calX + DECK_CALIPER_TICK,
            boltYTop - DECK_CALIPER_TICK,
            calZ,
            DECK_BRACKET_OPACITY * 1.12 * upperFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
        }
        // Lower-deck horizontal witness projection line & 45° slash tick (lower-deck stagger)
        if (lowerFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            DECK_WITNESS_INNER_X,
            boltYBot,
            calZ,
            calOuterX,
            boltYBot,
            calZ,
            DECK_WITNESS_OPACITY * lowerFade,
            0,
            CH_BOLT_ALIGN,
            false,
          );
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            calX - DECK_CALIPER_TICK,
            boltYBot + DECK_CALIPER_TICK,
            calZ,
            calX + DECK_CALIPER_TICK,
            boltYBot - DECK_CALIPER_TICK,
            calZ,
            DECK_BRACKET_OPACITY * 1.12 * lowerFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
        }
        // Vertical deck-clearance caliper stem
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          calX,
          boltYBot,
          calZ,
          calX,
          boltYTop,
          calZ,
          DECK_BRACKET_OPACITY * boltStackFade,
          1,
          CH_BOLT_ALIGN,
          false,
        );
        // Standoff mid-plane projection witness & caliper index nib (brass-standoffs stagger)
        if (standoffFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            DECK_WITNESS_INNER_X,
            standoffY,
            calZ,
            calX - 0.003,
            standoffY,
            calZ,
            DECK_WITNESS_OPACITY * 0.85 * standoffFade,
            0,
            CH_BOLT_ALIGN,
            true,
          );
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            calX - 0.0034,
            standoffY,
            calZ,
            calX + 0.0034,
            standoffY,
            calZ,
            DECK_BRACKET_OPACITY * 0.95 * standoffFade,
            1,
            CH_BOLT_ALIGN,
            false,
          );
        }
        // Subtle 20 mm vernier millimeter graduations along the left deck-clearance caliper stem (feathered at ends)
        const calSpan = boltYTop - boltYBot;
        if (calSpan > 0.045) {
          const tickCount = Math.min(12, Math.floor((calSpan - 0.016) / 0.020));
          for (let t = 1; t <= tickCount; t++) {
            const ty = boltYBot + t * 0.020;
            if (ty >= boltYTop - 0.010) break;
            const endFeather =
              THREE.MathUtils.smoothstep(ty, boltYBot + 0.006, boltYBot + 0.020) *
              (1 - THREE.MathUtils.smoothstep(ty, boltYTop - 0.020, boltYTop - 0.006));
            const isMajor = t % 5 === 0;
            const tickW = isMajor ? 0.0026 : 0.0014;
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              calX - tickW,
              ty,
              calZ,
              calX + tickW,
              ty,
              calZ,
              (isMajor ? DECK_BRACKET_OPACITY * 0.78 : DECK_WITNESS_OPACITY * 0.82) *
                endFeather *
                boltStackFade,
              isMajor ? 1 : 0,
              CH_BOLT_ALIGN,
              false,
            );
          }
        }
      }
    }

    // 4. Four lateral 4WD TT-motor-to-wheel axle horology alignment rails + hub pins + wheel floor drops
    // Independently faded per component (`rubber-wheels` vs `tt-motors`) from ROBOT_COMPONENTS staggers.
    const wheelT = evalComponentStaggerT(explode, rubberWheels.staggerStart, rubberWheels.staggerEnd);
    const motorT = evalComponentStaggerT(explode, ttMotors.staggerStart, ttMotors.staggerEnd);
    const wheelEased = easeInOutCubic(wheelT);
    const motorEased = easeInOutCubic(motorT);
    const wheelFade = THREE.MathUtils.smoothstep(wheelT, 0.01, 0.36);
    const motorFade = THREE.MathUtils.smoothstep(motorT, 0.01, 0.36);
    const axleFade = Math.max(wheelFade, motorFade);
    const wheelY = Math.max(
      FLOOR_DATUM_Y + 0.008,
      WHEEL_CENTER_Y + rubberWheels.explodeLiftY * wheelEased + rootLiftY,
    );
    const motorY = Math.max(
      FLOOR_DATUM_Y + 0.008,
      0.036 + ttMotors.explodeLiftY * motorEased + rootLiftY,
    );
    const axleTickH = 0.0034;
    const motorTickH = 0.0024;
    const wheelFloorCross = 0.0028;

    if (axleFade > 0.002) {
      const wheelDropReach = reducedMotion
        ? 1.0
        : THREE.MathUtils.smoothstep(wheelT, 0.04, 0.38);
      const wheelFloorPinFade = THREE.MathUtils.smoothstep(wheelT, 0.14, 0.44);

      for (let i = 0; i < WHEEL_AXLE_SPECS.length; i++) {
        const w = WHEEL_AXLE_SPECS[i];
        const innerX = w.motorBaseX + w.side * 0.028 * motorEased;
        const outerX = w.wheelBaseX + w.side * w.slideX * wheelEased;
        const motorZ = w.baseZ + w.frontSign * 0.014 * motorEased;
        const axleZ = w.baseZ + w.frontSign * 0.024 * wheelEased;
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          innerX,
          motorY,
          motorZ,
          outerX,
          wheelY,
          axleZ,
          WHEEL_ALIGN_OPACITY * axleFade,
          0,
          CH_WHEEL_ALIGN,
          true,
        );
        if (motorFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            innerX,
            motorY - motorTickH,
            motorZ,
            innerX,
            motorY + motorTickH,
            motorZ,
            WHEEL_ALIGN_OPACITY * 0.85 * motorFade,
            0,
            CH_WHEEL_ALIGN,
            false,
          );
        }
        if (wheelFade > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            outerX,
            wheelY - axleTickH,
            axleZ,
            outerX,
            wheelY + axleTickH,
            axleZ,
            WHEEL_ALIGN_OPACITY * 1.18 * wheelFade,
            1,
            CH_WHEEL_ALIGN,
            false,
          );
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            outerX,
            wheelY,
            axleZ - axleTickH * 0.85,
            outerX,
            wheelY,
            axleZ + axleTickH * 0.85,
            WHEEL_ALIGN_OPACITY * 1.05 * wheelFade,
            1,
            CH_WHEEL_ALIGN,
            false,
          );
          if (wheelY > FLOOR_DATUM_Y + 0.014 && wheelDropReach > 0.01) {
            const dropTopY = wheelY - 0.006;
            const dropBotY = THREE.MathUtils.lerp(dropTopY, FLOOR_DATUM_Y, wheelDropReach);
            if (dropTopY - dropBotY > 0.002) {
              writeDynamicSegment(
                posArr,
                styleArr,
                seg++,
                outerX,
                dropBotY,
                axleZ,
                outerX,
                dropTopY,
                axleZ,
                DROP_LINE_OPACITY * 0.9 * wheelFade,
                0,
                CH_WHEEL_ALIGN,
                true,
              );
            }
          }
          if (wheelFloorPinFade > 0.002) {
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              outerX - wheelFloorCross,
              FLOOR_DATUM_Y,
              axleZ,
              outerX + wheelFloorCross,
              FLOOR_DATUM_Y,
              axleZ,
              DROP_CROSS_OPACITY * 0.88 * wheelFloorPinFade,
              1,
              CH_WHEEL_ALIGN,
              false,
            );
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              outerX,
              FLOOR_DATUM_Y,
              axleZ - wheelFloorCross,
              outerX,
              FLOOR_DATUM_Y,
              axleZ + wheelFloorCross,
              DROP_CROSS_OPACITY * 0.88 * wheelFloorPinFade,
              1,
              CH_WHEEL_ALIGN,
              false,
            );
          }
        }
      }
    }

    // 5. Millimeter-exact per-component projection drop-lines & 3D anchor pins for all 9 off-axis exploded components
    // Each component fades in smoothly across its own sequential stagger window:
    //   centroid 3D anchor pin -> vertical dashed plumb line glides down to floor -> obsidian floor anchor pin seats
    const dropCrossHalf = 0.0028;
    const datumTickHalf = 0.0032;
    const datumTickYHalf = 0.0024;
    for (let i = 0; i < offAxisSpecs.length; i++) {
      const spec = offAxisSpecs[i];
      const localT = evalComponentStaggerT(explode, spec.staggerStart, spec.staggerEnd);
      const guideT = evalComponentGuideT(explode, spec.staggerStart, spec.staggerEnd);
      if (guideT <= 0.004) {
        continue;
      }
      const localEased = easeInOutCubic(localT);
      const pinFade = THREE.MathUtils.smoothstep(guideT, 0.01, 0.30);
      const lineFade = THREE.MathUtils.smoothstep(guideT, 0.05, 0.42);
      const dropReach = reducedMotion ? 1.0 : THREE.MathUtils.smoothstep(guideT, 0.05, 0.38);
      const floorPinFade = THREE.MathUtils.smoothstep(guideT, 0.14, 0.46);

      const cx = spec.ax + spec.ox * localEased;
      const cy = Math.max(FLOOR_DATUM_Y + 0.008, spec.ay + spec.oy * localEased + rootLiftY);
      const cz = spec.az + spec.oz * localEased;
      const dropTopY = Math.max(FLOOR_DATUM_Y + 0.002, cy - 0.005);

      // Vertical dashed projection drop-line extending smoothly down from component centroid to obsidian floor datum
      if (lineFade > 0.002 && dropReach > 0.01) {
        const dropBotY = THREE.MathUtils.lerp(dropTopY, FLOOR_DATUM_Y, dropReach);
        if (dropTopY - dropBotY > 0.002) {
          writeDynamicSegment(
            posArr,
            styleArr,
            seg++,
            cx,
            dropBotY,
            cz,
            cx,
            dropTopY,
            cz,
            DROP_LINE_OPACITY * lineFade,
            0,
            CH_DROP_ALIGN,
            true,
          );
        }
      }
      // Floor datum projection anchor pin (+) illuminates as plumb line touches obsidian floor
      if (floorPinFade > 0.002) {
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          cx - dropCrossHalf,
          FLOOR_DATUM_Y,
          cz,
          cx + dropCrossHalf,
          FLOOR_DATUM_Y,
          cz,
          DROP_CROSS_OPACITY * floorPinFade,
          1,
          CH_DROP_ALIGN,
          false,
        );
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          cx,
          FLOOR_DATUM_Y,
          cz - dropCrossHalf,
          cx,
          FLOOR_DATUM_Y,
          cz + dropCrossHalf,
          DROP_CROSS_OPACITY * floorPinFade,
          1,
          CH_DROP_ALIGN,
          false,
        );
      }
      // Crisp 1px 3D orthogonal (+) elevation anchor pin at the exploded component centroid (X/Y/Z crisp from all angles)
      if (pinFade > 0.002) {
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          cx - datumTickHalf,
          cy,
          cz,
          cx + datumTickHalf,
          cy,
          cz,
          DROP_CROSS_OPACITY * 0.92 * pinFade,
          1,
          CH_DROP_ALIGN,
          false,
        );
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          cx,
          cy,
          cz - datumTickHalf,
          cx,
          cy,
          cz + datumTickHalf,
          DROP_CROSS_OPACITY * 0.92 * pinFade,
          1,
          CH_DROP_ALIGN,
          false,
        );
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          cx,
          cy - datumTickYHalf,
          cz,
          cx,
          cy + datumTickYHalf,
          cz,
          DROP_CROSS_OPACITY * 0.78 * pinFade,
          1,
          CH_DROP_ALIGN,
          false,
        );
      }
    }

    // 6. Progressive 10 mm subtle micro / 50 mm medium / 100 mm major Leica vernier elevation ticks strictly below crown cap
    // Smoothly feathered near the rising crown so ticks glide in/out harmoniously across 0% -> 100% -> 0%
    const vernierBudgetLimit = totalDynamicSegs - ACTIVE_AXIS_MAX_SEGS;
    const visibleSteps = Math.min(
      AXIS_VERNIER_MAX_STEPS,
      Math.max(0, Math.floor((targetHeight - 0.008) / AXIS_VERNIER_STEP_M)),
    );
    for (let step = 1; step <= visibleSteps && seg < vernierBudgetLimit; step++) {
      const ty = FLOOR_DATUM_Y + step * AXIS_VERNIER_STEP_M;
      const crownFeather =
        1 - THREE.MathUtils.smoothstep(ty, crownY - 0.024, crownY - 0.008);
      if (crownFeather <= 0.02) {
        continue;
      }
      const isMajor100 = step % 10 === 0;
      const isMedium50 = !isMajor100 && step % 5 === 0;
      const hwX = isMajor100 ? 0.0050 : isMedium50 ? 0.0033 : 0.0015;
      const tickAlpha = (isMajor100
        ? AXIS_VERNIER_MAJOR_OPACITY
        : isMedium50
          ? AXIS_VERNIER_MEDIUM_OPACITY
          : AXIS_VERNIER_MINOR_OPACITY) * crownFeather;
      const toneMix = isMajor100 ? 1 : isMedium50 ? 0.45 : 0;

      writeDynamicSegment(
        posArr,
        styleArr,
        seg++,
        -hwX,
        ty,
        0,
        hwX,
        ty,
        0,
        tickAlpha,
        toneMix,
        CH_AXIS,
        false,
      );
      // Orthogonal Z nib on 100 mm major datums so the vernier scale reads cleanly from every 360° orbit angle
      if (isMajor100 && seg < vernierBudgetLimit) {
        const hwZ = 0.0030;
        writeDynamicSegment(
          posArr,
          styleArr,
          seg++,
          0,
          ty,
          -hwZ,
          0,
          ty,
          hwZ,
          tickAlpha * 0.85,
          1,
          CH_AXIS,
          false,
        );
      }
    }

    // 7. Subtle precision explosion leader axis & millimeter displacement ticks for the active hovered or stepped component
    if (activeCompId && seg < totalDynamicSegs) {
      const offAxisSpec = tables.offAxisSpecById.get(activeCompId);
      if (offAxisSpec) {
        const localT = evalComponentStaggerT(
          explode,
          offAxisSpec.staggerStart,
          offAxisSpec.staggerEnd,
        );
        const guideT = evalComponentGuideT(
          explode,
          offAxisSpec.staggerStart,
          offAxisSpec.staggerEnd,
        );
        const localEased = easeInOutCubic(localT);
        if (guideT > 0.01) {
          const compFade = THREE.MathUtils.smoothstep(guideT, 0.01, 0.28);
          const ox0 = offAxisSpec.ax;
          const oy0 = Math.max(FLOOR_DATUM_Y + 0.006, offAxisSpec.ay + rootLiftY);
          const oz0 = offAxisSpec.az;
          const cx = offAxisSpec.ax + offAxisSpec.ox * localEased;
          const cy = Math.max(
            FLOOR_DATUM_Y + 0.008,
            offAxisSpec.ay + offAxisSpec.oy * localEased + rootLiftY,
          );
          const cz = offAxisSpec.az + offAxisSpec.oz * localEased;
          const dx = cx - ox0;
          const dy = cy - oy0;
          const dz = cz - oz0;
          const travelLen = Math.hypot(dx, dy, dz);

          if (travelLen > 0.012 && seg + 6 < totalDynamicSegs) {
            // True 3D dashed explosion travel vector from assembled chassis seat to exploded centroid
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              ox0,
              oy0,
              oz0,
              cx,
              cy,
              cz,
              ACTIVE_AXIS_OPACITY * compFade,
              1,
              CH_ACTIVE_AXIS,
              true,
            );
            // Assembled chassis seat origin crosshair (+)
            const seatR = 0.0034;
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              ox0 - seatR,
              oy0,
              oz0,
              ox0 + seatR,
              oy0,
              oz0,
              ACTIVE_TICK_OPACITY * compFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              ox0,
              oy0,
              oz0 - seatR,
              ox0,
              oy0,
              oz0 + seatR,
              ACTIVE_TICK_OPACITY * compFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
            // Exploded component centroid 3D orthogonal precision bracket (+)
            const tipR = 0.0044;
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              cx - tipR,
              cy,
              cz,
              cx + tipR,
              cy,
              cz,
              ACTIVE_AXIS_OPACITY * 1.05 * compFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              cx,
              cy - tipR,
              cz,
              cx,
              cy + tipR,
              cz,
              ACTIVE_AXIS_OPACITY * 1.05 * compFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              cx,
              cy,
              cz - tipR,
              cx,
              cy,
              cz + tipR,
              ACTIVE_AXIS_OPACITY * 1.05 * compFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );

            // Subtle 20 mm / 50 mm millimeter travel ticks perpendicular to the explosion axis (zero GC)
            const invLen = 1 / travelLen;
            const ux = dx * invLen;
            const uy = dy * invLen;
            const uz = dz * invLen;
            // Construct perpendicular tick axis: cross(u, up) or fallback cross(u, +X)
            let px = -uz;
            let py = 0;
            let pz = ux;
            let pLen = Math.hypot(px, py, pz);
            if (pLen < 0.08) {
              px = 0;
              py = uz;
              pz = -uy;
              pLen = Math.hypot(px, py, pz);
            }
            if (pLen > 1e-4) {
              px /= pLen;
              py /= pLen;
              pz /= pLen;
              const tickStep = 0.020;
              const maxTicks = Math.min(18, Math.floor((travelLen - 0.012) / tickStep));
              for (let k = 1; k <= maxTicks && seg < totalDynamicSegs - 1; k++) {
                const dist = k * tickStep;
                const endFeather =
                  THREE.MathUtils.smoothstep(dist, 0.008, 0.022) *
                  (1 - THREE.MathUtils.smoothstep(dist, travelLen - 0.022, travelLen - 0.008));
                if (endFeather <= 0.04) continue;
                const isMajor = k % 5 === 0;
                const halfTick = isMajor ? 0.0036 : 0.0020;
                const tx = ox0 + ux * dist;
                const ty = oy0 + uy * dist;
                const tz = oz0 + uz * dist;
                writeDynamicSegment(
                  posArr,
                  styleArr,
                  seg++,
                  tx - px * halfTick,
                  ty - py * halfTick,
                  tz - pz * halfTick,
                  tx + px * halfTick,
                  ty + py * halfTick,
                  tz + pz * halfTick,
                  (isMajor ? ACTIVE_TICK_OPACITY : ACTIVE_TICK_OPACITY * 0.68) * compFade * endFeather,
                  isMajor ? 1 : 0.55,
                  CH_ACTIVE_AXIS,
                  false,
                );
              }
            }

            // Accented floor projection drop tying the active component's centroid to the obsidian datum
            const dropTopY = Math.max(FLOOR_DATUM_Y + 0.002, cy - 0.006);
            if (seg < totalDynamicSegs && dropTopY > FLOOR_DATUM_Y + 0.010) {
              writeDynamicSegment(
                posArr,
                styleArr,
                seg++,
                cx,
                FLOOR_DATUM_Y,
                cz,
                cx,
                dropTopY,
                cz,
                ACTIVE_TICK_OPACITY * 0.72 * compFade,
                0.7,
                CH_ACTIVE_AXIS,
                true,
              );
            }
          }
        }
      } else if (
        activeCompId === "upper-deck" ||
        activeCompId === "brass-standoffs" ||
        activeCompId === "lower-deck"
      ) {
        const focusY =
          activeCompId === "upper-deck"
            ? boltYTop
            : activeCompId === "brass-standoffs"
              ? standoffY
              : boltYBot;
        const focusFade =
          activeCompId === "upper-deck"
            ? THREE.MathUtils.smoothstep(upperT, 0.01, 0.28)
            : activeCompId === "brass-standoffs"
              ? THREE.MathUtils.smoothstep(standoffT, 0.01, 0.28)
              : THREE.MathUtils.smoothstep(lowerT, 0.01, 0.28);

        if (focusFade > 0.004) {
          const activeBossTick = 0.0042;
          for (let i = 0; i < boltColumns.length && seg + 3 < totalDynamicSegs; i++) {
            const col = boltColumns[i];
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              col.x,
              boltYBot,
              col.z,
              col.x,
              boltYTop,
              col.z,
              ACTIVE_TICK_OPACITY * 0.75 * focusFade,
              0.85,
              CH_ACTIVE_AXIS,
              true,
            );
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              col.x - activeBossTick,
              focusY,
              col.z,
              col.x + activeBossTick,
              focusY,
              col.z,
              ACTIVE_AXIS_OPACITY * focusFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              col.x,
              focusY,
              col.z - activeBossTick,
              col.x,
              focusY,
              col.z + activeBossTick,
              ACTIVE_AXIS_OPACITY * focusFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
            if (activeCompId === "brass-standoffs" && seg < totalDynamicSegs) {
              writeDynamicSegment(
                posArr,
                styleArr,
                seg++,
                col.x,
                standoffY,
                col.z,
                col.x + col.splayX * standoffEased,
                standoffY,
                col.z + col.splayZ * standoffEased,
                ACTIVE_AXIS_OPACITY * focusFade,
                1,
                CH_ACTIVE_AXIS,
                false,
              );
            }
          }
          // Highlight the matching deck elevation witness line on the left caliper
          if (boltYTop - boltYBot > 0.025 && seg + 1 < totalDynamicSegs) {
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              DECK_WITNESS_INNER_X,
              focusY,
              DECK_CALIPER_Z,
              DECK_CALIPER_X - 0.006,
              focusY,
              DECK_CALIPER_Z,
              ACTIVE_AXIS_OPACITY * 0.9 * focusFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
            writeDynamicSegment(
              posArr,
              styleArr,
              seg++,
              DECK_CALIPER_X,
              boltYBot,
              DECK_CALIPER_Z,
              DECK_CALIPER_X,
              boltYTop,
              DECK_CALIPER_Z,
              ACTIVE_TICK_OPACITY * 0.85 * focusFade,
              1,
              CH_ACTIVE_AXIS,
              false,
            );
          }
        }
      } else if (activeCompId === "tt-motors" || activeCompId === "rubber-wheels") {
        const isWheel = activeCompId === "rubber-wheels";
        const driveFade = THREE.MathUtils.smoothstep(
          isWheel ? wheelT : motorT,
          0.01,
          0.28,
        );
        const driveY = isWheel ? wheelY : motorY;
        if (driveFade > 0.004) {
          for (let i = 0; i < WHEEL_AXLE_SPECS.length && seg + 5 < totalDynamicSegs; i++) {
            const w = WHEEL_AXLE_SPECS[i];
            const startX = isWheel ? w.wheelBaseX : w.motorBaseX;
            const endX = isWheel
              ? w.wheelBaseX + w.side * w.slideX * wheelEased
              : w.motorBaseX + w.side * 0.028 * motorEased;
            const driveZ = isWheel
              ? w.baseZ + w.frontSign * 0.024 * wheelEased
              : w.baseZ + w.frontSign * 0.014 * motorEased;
            const spanX = Math.abs(endX - startX);
            if (spanX > 0.006) {
              writeDynamicSegment(
                posArr,
                styleArr,
                seg++,
                startX,
                driveY,
                driveZ,
                endX,
                driveY,
                driveZ,
                ACTIVE_AXIS_OPACITY * driveFade,
                1,
                CH_ACTIVE_AXIS,
                true,
              );
              const capH = 0.0044;
              writeDynamicSegment(
                posArr,
                styleArr,
                seg++,
                endX,
                driveY - capH,
                driveZ,
                endX,
                driveY + capH,
                driveZ,
                ACTIVE_AXIS_OPACITY * 1.05 * driveFade,
                1,
                CH_ACTIVE_AXIS,
                false,
              );
              // 20 mm millimeter travel ticks along the lateral wheel slide rail
              const ticks = Math.min(4, Math.floor((spanX - 0.008) / 0.020));
              for (let k = 1; k <= ticks && seg < totalDynamicSegs; k++) {
                const tx = startX + w.side * k * 0.020;
                writeDynamicSegment(
                  posArr,
                  styleArr,
                  seg++,
                  tx,
                  driveY - 0.0024,
                  driveZ,
                  tx,
                  driveY + 0.0024,
                  driveZ,
                  ACTIVE_TICK_OPACITY * 0.85 * driveFade,
                  0.8,
                  CH_ACTIVE_AXIS,
                  false,
                );
              }
            }
          }
        }
      }
    }

    axisDynamicGeo.setDrawRange(0, seg * 2);
    dynamicPosAttr.needsUpdate = true;
    dynamicStyleAttr.needsUpdate = true;
  };

  const ensureBuilt = (): void => {
    if (built || disposed) {
      return;
    }
    built = true;
    ensureMotionQuery();
    const tables = getGuideLookupTables();
    if (!activePrimaryColor) {
      activePrimaryColor = tables.studioPrimaryInk.clone();
      activeMutedColor = tables.studioMutedInk.clone();
    }
    totalDynamicSegs =
      1 +
      4 +
      tables.boltColumns.length * 8 +
      LEFT_CALIPER_MAX_SEGS +
      WHEEL_AXLE_SPECS.length * 7 +
      tables.offAxisProjectionSpecs.length * 6 +
      MAX_VERNIER_SEGS +
      ACTIVE_AXIS_MAX_SEGS;
    stateDirty = true;
    lastAxisHeight = Number.NaN;
    lastDynamicExplode = Number.NaN;
    lastDynamicLiftY = Number.NaN;
    lastDynamicActiveId = null;
    lastDynamicReducedMotion = false;

    // 2 total ShaderMaterials across the entire CAD guide rig: 1 hairline shader + 1 atlas badge shader
    cadLineMat = trackMat(createHairlineMaterial());
    badgeAtlas = acquireBadgeAtlas();
    if (badgeAtlas) {
      cadBadgeMat = trackMat(createBadgeMaterial(badgeAtlas.texture));
    }

    // Subtle floor corner L-marks framing the 442 × 260 mm datum footprint
    const cornerPos: number[] = [];
    const cornerStyle: number[] = [];
    const corners: ReadonlyArray<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sz] of corners) {
      const cx = sx * HALF_W;
      const cz = sz < 0 ? Z_MIN : Z_MAX;
      pushStyledSegment(cornerPos, cornerStyle, cx, FLOOR_Y, cz, cx - sx * CORNER_MARK, FLOOR_Y, cz, CORNER_LINE_OPACITY, 0, CH_CORNER);
      pushStyledSegment(cornerPos, cornerStyle, cx, FLOOR_Y, cz, cx, FLOOR_Y, cz - sz * CORNER_MARK, CORNER_LINE_OPACITY, 0, CH_CORNER);
    }
    const cornerGeo = trackGeo(buildStyledLineGeo(cornerPos, cornerStyle));
    cornerLines = new THREE.LineSegments(cornerGeo, cadLineMat);
    cornerLines.name = "FootprintCornerMarks";
    cornerLines.visible = false;
    cornerLines.renderOrder = 7;
    cornerLines.raycast = NOOP_RAYCAST;
    group.add(cornerLines);

    // ---------------------------------------------------------------------------
    // 1. Orthographic Reference Envelope (442 mm × 260 mm × 348 mm — strictly outside silhouette, hidden < 0.04)
    // ---------------------------------------------------------------------------
    envelopeGroup = new THREE.Group();
    envelopeGroup.name = "EnvelopeDimensionBrackets";
    envelopeGroup.visible = false;
    group.add(envelopeGroup);

    const envPos: number[] = [];
    const envStyle: number[] = [];

    // A. Length bracket (442 mm along Z, right side at x = +HALF_W + BRACKET_OFFSET)
    const lenX = HALF_W + BRACKET_OFFSET;
    const lenGap = 0.036;
    pushStyledSegment(envPos, envStyle, HALF_W + WITNESS_GAP, FLOOR_Y, Z_MIN, lenX + WITNESS_OVERSHOOT, FLOOR_Y, Z_MIN, WITNESS_LINE_OPACITY, 0, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, HALF_W + WITNESS_GAP, FLOOR_Y, Z_MAX, lenX + WITNESS_OVERSHOOT, FLOOR_Y, Z_MAX, WITNESS_LINE_OPACITY, 0, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, lenX, FLOOR_Y, Z_MIN, lenX, FLOOR_Y, Z_MID - lenGap, BRACKET_LINE_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, lenX, FLOOR_Y, Z_MID + lenGap, lenX, FLOOR_Y, Z_MAX, BRACKET_LINE_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, lenX - TICK_HALF, FLOOR_Y, Z_MIN - TICK_HALF, lenX + TICK_HALF, FLOOR_Y, Z_MIN + TICK_HALF, END_CAP_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, lenX - TICK_HALF, FLOOR_Y, Z_MAX - TICK_HALF, lenX + TICK_HALF, FLOOR_Y, Z_MAX + TICK_HALF, END_CAP_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, lenX - GAP_CAP_HALF, FLOOR_Y, Z_MID - lenGap, lenX + GAP_CAP_HALF, FLOOR_Y, Z_MID - lenGap, END_CAP_OPACITY * 0.85, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, lenX - GAP_CAP_HALF, FLOOR_Y, Z_MID + lenGap, lenX + GAP_CAP_HALF, FLOOR_Y, Z_MID + lenGap, END_CAP_OPACITY * 0.85, 1, CH_ENVELOPE);

    // B. Width bracket (260 mm along X, front side at z = Z_MAX + BRACKET_OFFSET)
    const widZ = Z_MAX + BRACKET_OFFSET;
    const widGap = 0.036;
    pushStyledSegment(envPos, envStyle, -HALF_W, FLOOR_Y, Z_MAX + WITNESS_GAP, -HALF_W, FLOOR_Y, widZ + WITNESS_OVERSHOOT, WITNESS_LINE_OPACITY, 0, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, HALF_W, FLOOR_Y, Z_MAX + WITNESS_GAP, HALF_W, FLOOR_Y, widZ + WITNESS_OVERSHOOT, WITNESS_LINE_OPACITY, 0, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, -HALF_W, FLOOR_Y, widZ, -widGap, FLOOR_Y, widZ, BRACKET_LINE_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, widGap, FLOOR_Y, widZ, HALF_W, FLOOR_Y, widZ, BRACKET_LINE_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, -HALF_W - TICK_HALF, FLOOR_Y, widZ - TICK_HALF, -HALF_W + TICK_HALF, FLOOR_Y, widZ + TICK_HALF, END_CAP_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, HALF_W - TICK_HALF, FLOOR_Y, widZ - TICK_HALF, HALF_W + TICK_HALF, FLOOR_Y, widZ + TICK_HALF, END_CAP_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, -widGap, FLOOR_Y, widZ - GAP_CAP_HALF, -widGap, FLOOR_Y, widZ + GAP_CAP_HALF, END_CAP_OPACITY * 0.85, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, widGap, FLOOR_Y, widZ - GAP_CAP_HALF, widGap, FLOOR_Y, widZ + GAP_CAP_HALF, END_CAP_OPACITY * 0.85, 1, CH_ENVELOPE);

    // C. Height bracket (348 mm along Y, rear-left corner)
    const hgtX = -(HALF_W + BRACKET_OFFSET);
    const hgtZ = Z_MIN;
    const hgtMid = ENVELOPE_H * 0.5;
    const hgtGap = 0.022;
    pushStyledSegment(envPos, envStyle, -(HALF_W + WITNESS_GAP), FLOOR_Y, hgtZ, hgtX - WITNESS_OVERSHOOT, FLOOR_Y, hgtZ, WITNESS_LINE_OPACITY, 0, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, -(HALF_W + WITNESS_GAP), ENVELOPE_H, hgtZ, hgtX - WITNESS_OVERSHOOT, ENVELOPE_H, hgtZ, WITNESS_LINE_OPACITY, 0, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, hgtX, FLOOR_Y, hgtZ, hgtX, hgtMid - hgtGap, hgtZ, BRACKET_LINE_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, hgtX, hgtMid + hgtGap, hgtZ, hgtX, ENVELOPE_H, hgtZ, BRACKET_LINE_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, hgtX - TICK_HALF, FLOOR_Y + TICK_HALF, hgtZ, hgtX + TICK_HALF, FLOOR_Y - TICK_HALF, hgtZ, END_CAP_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, hgtX - TICK_HALF, ENVELOPE_H + TICK_HALF, hgtZ, hgtX + TICK_HALF, ENVELOPE_H - TICK_HALF, hgtZ, END_CAP_OPACITY, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, hgtX - GAP_CAP_HALF, hgtMid - hgtGap, hgtZ, hgtX + GAP_CAP_HALF, hgtMid - hgtGap, hgtZ, END_CAP_OPACITY * 0.85, 1, CH_ENVELOPE);
    pushStyledSegment(envPos, envStyle, hgtX - GAP_CAP_HALF, hgtMid + hgtGap, hgtZ, hgtX + GAP_CAP_HALF, hgtMid + hgtGap, hgtZ, END_CAP_OPACITY * 0.85, 1, CH_ENVELOPE);

    const envelopeLineGeo = trackGeo(buildStyledLineGeo(envPos, envStyle));
    envelopeLinesMesh = new THREE.LineSegments(envelopeLineGeo, cadLineMat);
    envelopeLinesMesh.name = "DimensionBracketLines";
    envelopeLinesMesh.visible = false;
    envelopeLinesMesh.renderOrder = 8;
    envelopeLinesMesh.raycast = NOOP_RAYCAST;
    envelopeGroup.add(envelopeLinesMesh);

    if (cadBadgeMat) {
      const envBadgeGeo = trackGeo(
        createMergedBadgeGeo([
          { cellIndex: 0, x: lenX, y: FLOOR_Y + 0.011, z: Z_MID, scaleW: 0.106, anchorX: 0.5, channel: 0 },
          { cellIndex: 1, x: 0, y: FLOOR_Y + 0.011, z: widZ, scaleW: 0.106, anchorX: 0.5, channel: 0 },
          { cellIndex: 2, x: hgtX, y: hgtMid, z: hgtZ, scaleW: 0.106, anchorX: 0.5, channel: 0 },
        ]),
      );
      envBadgeMeshRef = new THREE.Mesh(envBadgeGeo, cadBadgeMat);
      envBadgeMeshRef.name = "DimensionBadges_Envelope";
      envBadgeMeshRef.visible = false;
      envBadgeMeshRef.frustumCulled = false;
      envBadgeMeshRef.renderOrder = 10;
      envBadgeMeshRef.raycast = NOOP_RAYCAST;
      envelopeGroup.add(envBadgeMeshRef);
    }

    // ---------------------------------------------------------------------------
    // 2. Front-Right Ø65 mm Wheel Caliper (hub-local coordinates; tracks exploded horology slide & toe-out)
    // ---------------------------------------------------------------------------
    wheelCalloutGroup = new THREE.Group();
    wheelCalloutGroup.name = "WheelDiameterCallout";
    wheelCalloutGroup.visible = false;
    group.add(wheelCalloutGroup);

    const wheelPos: number[] = [];
    const wheelStyle: number[] = [];
    for (let i = 0; i < WHEEL_RING_SEGMENTS; i++) {
      const a0 = (i / WHEEL_RING_SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 1) / WHEEL_RING_SEGMENTS) * Math.PI * 2;
      pushStyledSegment(
        wheelPos,
        wheelStyle,
        WHEEL_RING_LOCAL_X,
        Math.sin(a0) * WHEEL_RADIUS,
        Math.cos(a0) * WHEEL_RADIUS,
        WHEEL_RING_LOCAL_X,
        Math.sin(a1) * WHEEL_RADIUS,
        Math.cos(a1) * WHEEL_RADIUS,
        BRACKET_LINE_OPACITY,
        1,
        CH_WHEEL,
      );
    }
    const crossR = 0.004;
    pushStyledSegment(wheelPos, wheelStyle, WHEEL_RING_LOCAL_X, -crossR, 0, WHEEL_RING_LOCAL_X, crossR, 0, BRACKET_LINE_OPACITY * 0.85, 1, CH_WHEEL);
    pushStyledSegment(wheelPos, wheelStyle, WHEEL_RING_LOCAL_X, 0, -crossR, WHEEL_RING_LOCAL_X, 0, crossR, BRACKET_LINE_OPACITY * 0.85, 1, CH_WHEEL);

    // Cardinal diameter rim ticks at top/bottom/fore/aft
    const rimTick = 0.0026;
    pushStyledSegment(wheelPos, wheelStyle, WHEEL_RING_LOCAL_X, WHEEL_RADIUS - rimTick, 0, WHEEL_RING_LOCAL_X, WHEEL_RADIUS + rimTick, 0, BRACKET_LINE_OPACITY, 1, CH_WHEEL);
    pushStyledSegment(wheelPos, wheelStyle, WHEEL_RING_LOCAL_X, -WHEEL_RADIUS - rimTick, 0, WHEEL_RING_LOCAL_X, -WHEEL_RADIUS + rimTick, 0, BRACKET_LINE_OPACITY, 1, CH_WHEEL);
    pushStyledSegment(wheelPos, wheelStyle, WHEEL_RING_LOCAL_X, 0, WHEEL_RADIUS - rimTick, WHEEL_RING_LOCAL_X, 0, WHEEL_RADIUS + rimTick, BRACKET_LINE_OPACITY, 1, CH_WHEEL);
    pushStyledSegment(wheelPos, wheelStyle, WHEEL_RING_LOCAL_X, 0, -WHEEL_RADIUS - rimTick, WHEEL_RING_LOCAL_X, 0, -WHEEL_RADIUS + rimTick, BRACKET_LINE_OPACITY, 1, CH_WHEEL);

    const rimAngle = Math.PI * 0.28;
    const rimY = Math.sin(rimAngle) * WHEEL_RADIUS;
    const rimZ = Math.cos(rimAngle) * WHEEL_RADIUS;
    const elbowX = WHEEL_RING_LOCAL_X + 0.026;
    const elbowY = rimY + 0.022;
    const elbowZ = rimZ + 0.012;
    const shelfEndX = elbowX + 0.016;
    pushStyledSegment(wheelPos, wheelStyle, WHEEL_RING_LOCAL_X, rimY, rimZ, elbowX, elbowY, elbowZ, BRACKET_LINE_OPACITY, 1, CH_WHEEL);
    pushStyledSegment(wheelPos, wheelStyle, elbowX, elbowY, elbowZ, shelfEndX, elbowY, elbowZ, BRACKET_LINE_OPACITY, 1, CH_WHEEL);

    const wheelGeo = trackGeo(buildStyledLineGeo(wheelPos, wheelStyle));
    wheelLinesMesh = new THREE.LineSegments(wheelGeo, cadLineMat);
    wheelLinesMesh.name = "WheelDiameterLines";
    wheelLinesMesh.visible = false;
    wheelLinesMesh.renderOrder = 8;
    wheelLinesMesh.raycast = NOOP_RAYCAST;
    wheelCalloutGroup.add(wheelLinesMesh);

    if (cadBadgeMat) {
      const wheelBadgeGeo = trackGeo(
        createMergedBadgeGeo([
          { cellIndex: 3, x: shelfEndX + 0.004, y: elbowY + 0.002, z: elbowZ, scaleW: 0.098, anchorX: 0, channel: 1 },
        ]),
      );
      wheelBadgeMeshRef = new THREE.Mesh(wheelBadgeGeo, cadBadgeMat);
      wheelBadgeMeshRef.name = "DimensionBadge_Wheel";
      wheelBadgeMeshRef.visible = false;
      wheelBadgeMeshRef.frustumCulled = false;
      wheelBadgeMeshRef.renderOrder = 10;
      wheelBadgeMeshRef.raycast = NOOP_RAYCAST;
      wheelCalloutGroup.add(wheelBadgeMeshRef);
    }

    // ---------------------------------------------------------------------------
    // 3. State B — Exploded Elevation Axis, Projection Guides, Datum Rings & Tier Ladder
    // ---------------------------------------------------------------------------
    explodedAxisGroup = new THREE.Group();
    explodedAxisGroup.name = "ExplodedVerticalAxisGuide";
    explodedAxisGroup.visible = false;
    group.add(explodedAxisGroup);

    // Pre-allocated dynamic LineSegments buffer (axis spine + crown cap + 6 bolt rails + 4 axle guides + 9 component drops + vernier ticks)
    dynamicPosArr = new Float32Array(totalDynamicSegs * 2 * 3);
    dynamicStyleArr = new Float32Array(totalDynamicSegs * 2 * 4);
    axisDynamicGeo = trackGeo(new THREE.BufferGeometry());
    dynamicPosAttr = new THREE.BufferAttribute(dynamicPosArr, 3);
    dynamicStyleAttr = new THREE.BufferAttribute(dynamicStyleArr, 4);
    axisDynamicGeo.setAttribute("position", dynamicPosAttr);
    axisDynamicGeo.setAttribute("aStyle", dynamicStyleAttr);
    updateDynamicAxisAndAlignment(0, 0, AXIS_BASE_HEIGHT, null, false);

    axisDynamicLinesMesh = new THREE.LineSegments(axisDynamicGeo, cadLineMat);
    axisDynamicLinesMesh.name = "ExplodedCenterAxis";
    axisDynamicLinesMesh.visible = false;
    axisDynamicLinesMesh.frustumCulled = false;
    axisDynamicLinesMesh.renderOrder = 7;
    axisDynamicLinesMesh.raycast = NOOP_RAYCAST;
    explodedAxisGroup.add(axisDynamicLinesMesh);

    // Concentric obsidian-floor datum target + cardinal ticks + origin crosshair merged into 1 draw call
    floorDatumGroup = new THREE.Group();
    floorDatumGroup.name = "ExplodedFloorDatumRing";
    floorDatumGroup.visible = false;
    floorDatumGroup.position.y = FLOOR_DATUM_Y;
    explodedAxisGroup.add(floorDatumGroup);

    const floorDatumPos: number[] = [];
    const floorDatumStyle: number[] = [];
    for (let i = 0; i < FLOOR_DATUM_SEGMENTS; i++) {
      const a0 = (i / FLOOR_DATUM_SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 1) / FLOOR_DATUM_SEGMENTS) * Math.PI * 2;
      pushStyledSegment(
        floorDatumPos,
        floorDatumStyle,
        Math.cos(a0) * FLOOR_DATUM_OUTER_R, 0, Math.sin(a0) * FLOOR_DATUM_OUTER_R,
        Math.cos(a1) * FLOOR_DATUM_OUTER_R, 0, Math.sin(a1) * FLOOR_DATUM_OUTER_R,
        DATUM_RING_OPACITY,
        0,
        CH_AXIS,
      );
      pushStyledSegment(
        floorDatumPos,
        floorDatumStyle,
        Math.cos(a0) * FLOOR_DATUM_INNER_R, 0, Math.sin(a0) * FLOOR_DATUM_INNER_R,
        Math.cos(a1) * FLOOR_DATUM_INNER_R, 0, Math.sin(a1) * FLOOR_DATUM_INNER_R,
        DATUM_RING_OPACITY * 0.82,
        0,
        CH_AXIS,
      );
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pushStyledSegment(
        floorDatumPos,
        floorDatumStyle,
        ca * (FLOOR_DATUM_OUTER_R - 0.0055), 0, sa * (FLOOR_DATUM_OUTER_R - 0.0055),
        ca * (FLOOR_DATUM_OUTER_R + 0.0055), 0, sa * (FLOOR_DATUM_OUTER_R + 0.0055),
        DATUM_RING_OPACITY * 1.15,
        1,
        CH_AXIS,
      );
    }
    const datumR = 0.011;
    pushStyledSegment(floorDatumPos, floorDatumStyle, -datumR, 0, 0, datumR, 0, 0, TIER_LEADER_OPACITY, 1, CH_AXIS);
    pushStyledSegment(floorDatumPos, floorDatumStyle, 0, 0, -datumR, 0, 0, datumR, TIER_LEADER_OPACITY, 1, CH_AXIS);

    const floorDatumGeo = trackGeo(buildStyledLineGeo(floorDatumPos, floorDatumStyle));
    floorDatumLinesMesh = new THREE.LineSegments(floorDatumGeo, cadLineMat);
    floorDatumLinesMesh.name = "ExplodedFloorDatumCircles";
    floorDatumLinesMesh.visible = false;
    floorDatumLinesMesh.renderOrder = 7;
    floorDatumLinesMesh.raycast = NOOP_RAYCAST;
    floorDatumGroup.add(floorDatumLinesMesh);

    // All 4 elevation tier rings, crosshairs, leaders & terminal caliper ticks merged into 1 static GPU-positioned BufferGeometry
    const tierSpecs = tables.tierSpecs;
    const tierPos: number[] = [];
    const tierStyle: number[] = [];
    const tierTickHalf = 0.0075;
    for (let t = 0; t < tierSpecs.length; t++) {
      const ch = CH_TIER_0 + t;
      for (let i = 0; i < TIER_DATUM_SEGMENTS; i++) {
        const a0 = (i / TIER_DATUM_SEGMENTS) * Math.PI * 2;
        const a1 = ((i + 1) / TIER_DATUM_SEGMENTS) * Math.PI * 2;
        pushStyledSegment(
          tierPos,
          tierStyle,
          Math.cos(a0) * TIER_DATUM_RING_R, 0, Math.sin(a0) * TIER_DATUM_RING_R,
          Math.cos(a1) * TIER_DATUM_RING_R, 0, Math.sin(a1) * TIER_DATUM_RING_R,
          DATUM_RING_OPACITY,
          0,
          ch,
        );
      }
      pushStyledSegment(tierPos, tierStyle, -tierTickHalf, 0, 0, tierTickHalf, 0, 0, TIER_LEADER_OPACITY, 1, ch);
      pushStyledSegment(tierPos, tierStyle, 0, 0, -tierTickHalf, 0, 0, tierTickHalf, TIER_LEADER_OPACITY, 1, ch);
      pushStyledSegment(tierPos, tierStyle, TIER_LEADER_START_X, -TIER_START_CAP_HALF, 0, TIER_LEADER_START_X, TIER_START_CAP_HALF, 0, END_CAP_OPACITY * 0.88, 1, ch);
      pushStyledSegment(tierPos, tierStyle, TIER_LEADER_START_X, 0, 0, TIER_LEADER_END_X, 0, 0, TIER_LEADER_OPACITY, 1, ch);
      pushStyledSegment(tierPos, tierStyle, TIER_LEADER_END_X, -TIER_END_TICK_HALF, 0, TIER_LEADER_END_X, TIER_END_TICK_HALF, 0, END_CAP_OPACITY, 1, ch);
    }
    const tierMarkersGeo = trackGeo(buildStyledLineGeo(tierPos, tierStyle));
    tierMarkersLinesMesh = new THREE.LineSegments(tierMarkersGeo, cadLineMat);
    tierMarkersLinesMesh.name = "ExplodedTierMarkers";
    tierMarkersLinesMesh.visible = false;
    tierMarkersLinesMesh.frustumCulled = false;
    tierMarkersLinesMesh.renderOrder = 8;
    tierMarkersLinesMesh.raycast = NOOP_RAYCAST;
    explodedAxisGroup.add(tierMarkersLinesMesh);

    // All 4 tier atlas badges merged into 1 single GPU-positioned Mesh (driven by uTierY uniform)
    if (cadBadgeMat) {
      const tierBadgePlacements: MergedBadgePlacement[] = tierSpecs.map((spec, idx) => ({
        cellIndex: spec.cellIndex,
        x: TIER_LEADER_END_X + TIER_BADGE_GAP,
        y: 0,
        z: 0,
        scaleW: TIER_BADGE_SCALE_W,
        anchorX: 0,
        channel: 2 + idx,
      }));
      const tierBadgesGeo = trackGeo(createMergedBadgeGeo(tierBadgePlacements));
      tierBadgesMeshRef = new THREE.Mesh(tierBadgesGeo, cadBadgeMat);
      tierBadgesMeshRef.name = "DimensionBadges_Tiers";
      tierBadgesMeshRef.visible = false;
      tierBadgesMeshRef.frustumCulled = false;
      tierBadgesMeshRef.renderOrder = 10;
      tierBadgesMeshRef.raycast = NOOP_RAYCAST;
      explodedAxisGroup.add(tierBadgesMeshRef);
    }
  };

  if (options?.deferBuild === false) {
    ensureBuilt();
  }

  const applyState = (
    explodeProgress: number,
    contrastBoost: number,
    robotZ = 0,
    robotYaw = 0,
    rootLiftY = 0,
    explicitActiveId?: string | null,
  ): void => {
    const explode = Number.isFinite(explodeProgress)
      ? THREE.MathUtils.clamp(explodeProgress, 0, 1)
      : 0;
    const contrast = Number.isFinite(contrastBoost)
      ? THREE.MathUtils.clamp(contrastBoost, 0, 1)
      : 0;

    if (disposed) {
      return;
    }

    // Respect explicit external hiding (GLB export, studio closeups, robot eye pass)
    if (!group.visible && !selfCulled) {
      lastExplode = explode;
      lastContrast = contrast;
      lastRobotZ = robotZ;
      lastRobotYaw = robotYaw;
      lastRootLiftY = rootLiftY;
      stateDirty = true;
      return;
    }

    // Zero-work idle skip when fully toggled off and faded out
    if (!enabled && toggleRaw <= 0) {
      lastExplode = explode;
      lastContrast = contrast;
      lastRobotZ = robotZ;
      lastRobotYaw = robotYaw;
      lastRootLiftY = rootLiftY;
      lastFrameTimeSec = Number.NaN;
      if (group.visible) {
        cullAllDrawables();
      }
      return;
    }

    ensureMotionQuery();
    const effectiveReducedMotion =
      reducedMotionOverride !== null ? reducedMotionOverride : mediaReducedMotion;
    const chapterBlocked = isChapterBlocked();

    // Frame-rate-independent dt (keeps 60/120/240 Hz monitors & tight unit-test loops identical)
    const nowSec = nowSeconds();
    let dt = DEFAULT_FRAME_DT;
    if (Number.isFinite(lastFrameTimeSec)) {
      const rawDt = nowSec - lastFrameTimeSec;
      dt = rawDt <= 0.0005 ? DEFAULT_FRAME_DT : THREE.MathUtils.clamp(rawDt, 0.001, 0.05);
    }
    lastFrameTimeSec = nowSec;

    const toggleTarget = enabled ? 1 : 0;
    const chapterTarget = chapterBlocked ? 0 : 1;

    if (effectiveReducedMotion) {
      toggleRaw = toggleTarget;
      chapterRaw = chapterTarget;
    } else {
      // If toggled off while already assembled/hidden, cull immediately with no invisible wait
      if (!enabled && (explode < ASSEMBLED_HIDE_THRESHOLD || chapterRaw <= 0)) {
        toggleRaw = 0;
      } else {
        toggleRaw = stepLinearEnvelope(
          toggleRaw,
          toggleTarget,
          dt,
          TOGGLE_FADE_IN_S,
          TOGGLE_FADE_OUT_S,
        );
      }
      if (chapterBlocked && (!built || explode < ASSEMBLED_HIDE_THRESHOLD)) {
        chapterRaw = 0;
      } else {
        chapterRaw = stepLinearEnvelope(
          chapterRaw,
          chapterTarget,
          dt,
          CHAPTER_FADE_IN_S,
          CHAPTER_FADE_OUT_S,
        );
      }
    }

    const toggleEnv = THREE.MathUtils.smoothstep(toggleRaw, 0, 1);
    const chapterEnv = THREE.MathUtils.smoothstep(chapterRaw, 0, 1);
    const masterGate = toggleEnv * chapterEnv;
    const isHiddenState =
      explode < ASSEMBLED_HIDE_THRESHOLD || masterGate <= CULL_OPACITY_THRESHOLD;

    let targetActiveId: string | null = null;
    let targetDirectHover = false;
    if (!isHiddenState) {
      const active = resolveActiveComponent(explode, explicitActiveId);
      targetActiveId = active.id;
      targetDirectHover = active.isDirectHover;
    }

    if (targetActiveId !== null) {
      displayActiveId = targetActiveId;
      activeIsDirectHover = targetDirectHover;
    }
    const targetHighlight =
      targetActiveId === null ? 0 : targetDirectHover ? 1.0 : 0.68;

    if (effectiveReducedMotion || isHiddenState) {
      activeHighlightSmooth = targetHighlight;
      if (targetActiveId === null) {
        displayActiveId = null;
        activeIsDirectHover = false;
      }
    } else {
      const rate =
        targetHighlight > activeHighlightSmooth
          ? ACTIVE_HIGHLIGHT_IN_RATE
          : ACTIVE_HIGHLIGHT_OUT_RATE;
      const alpha = 1 - Math.exp(-rate * dt);
      activeHighlightSmooth += (targetHighlight - activeHighlightSmooth) * alpha;
      if (Math.abs(targetHighlight - activeHighlightSmooth) < 0.004) {
        activeHighlightSmooth = targetHighlight;
        if (targetActiveId === null) {
          displayActiveId = null;
          activeIsDirectHover = false;
        }
      }
    }

    const envelopesTransitioning =
      toggleRaw !== toggleTarget ||
      chapterRaw !== chapterTarget ||
      Math.abs(activeHighlightSmooth - targetHighlight) > 1e-4;

    if (
      !stateDirty &&
      !envelopesTransitioning &&
      !(isHiddenState && group.visible) &&
      built &&
      chapterBlocked === lastChapterBlocked &&
      displayActiveId === lastDynamicActiveId &&
      Math.abs(toggleRaw - lastToggleRaw) <= 1e-5 &&
      Math.abs(chapterRaw - lastChapterRaw) <= 1e-5 &&
      Math.abs(activeHighlightSmooth - lastActiveHighlightSmooth) <= 1e-4 &&
      Math.abs(explode - lastExplode) <= 1e-5 &&
      Math.abs(contrast - lastContrast) <= 1e-5 &&
      Math.abs(robotZ - lastRobotZ) <= 1e-5 &&
      Math.abs(robotYaw - lastRobotYaw) <= 1e-5 &&
      Math.abs(rootLiftY - lastRootLiftY) <= 1e-5
    ) {
      return;
    }

    lastExplode = explode;
    lastContrast = contrast;
    lastRobotZ = robotZ;
    lastRobotYaw = robotYaw;
    lastRootLiftY = rootLiftY;
    lastChapterBlocked = chapterBlocked;
    lastToggleRaw = toggleRaw;
    lastChapterRaw = chapterRaw;
    lastActiveHighlightSmooth = activeHighlightSmooth;
    stateDirty = false;

    // Strict assembled, View-toggle, & Hero/Why Pyro silence gate: zero GPU draw calls when opacity <= 0.002
    if (isHiddenState) {
      if (built) {
        cullAllDrawables();
      } else {
        setRootVisibility(false);
      }
      return;
    }

    if (!built) {
      ensureBuilt();
    }
    if (
      !cadLineMat ||
      !cornerLines ||
      !envelopeGroup ||
      !envelopeLinesMesh ||
      !wheelCalloutGroup ||
      !wheelLinesMesh ||
      !explodedAxisGroup ||
      !axisDynamicLinesMesh ||
      !floorDatumGroup ||
      !floorDatumLinesMesh ||
      !tierMarkersLinesMesh
    ) {
      return;
    }

    // Anchor floor datum solidly at y = 0 while tracking rover Z & yaw
    group.position.set(0, 0, robotZ);
    group.rotation.y = robotYaw;

    // Quiet industrial instrument monochrome --ink cool silver/white hairlines over #000000 dark obsidian studio
    const tables = getGuideLookupTables();
    if (!activePrimaryColor) {
      activePrimaryColor = tables.studioPrimaryInk.clone();
      activeMutedColor = tables.studioMutedInk.clone();
    }
    activePrimaryColor.copy(tables.studioPrimaryInk).lerp(tables.studioAccentInk, contrast * 0.45);
    activeMutedColor!.copy(tables.studioMutedInk).lerp(tables.studioPrimaryInk, contrast * 0.28);
    const opacityGain = (1 + contrast * 0.12) * masterGate;

    // Smooth reversible blueprint fade strictly coupled to explodeProgress (0% <-> 100%) & View-menu crossfade:
    // - Master floor datum & orthographic reference brackets glide in from 0.04..0.16
    // - Vertical Leica vernier spine & origin datum ring glide in from 0.04..0.22
    // - All 14 component guide lines & anchor pins fade in individually across each component's own stagger window
    const masterReveal = THREE.MathUtils.smoothstep(explode, ASSEMBLED_HIDE_THRESHOLD, 0.16);
    const explodedFactor = THREE.MathUtils.smoothstep(explode, ASSEMBLED_HIDE_THRESHOLD, 0.22);
    const envelopeFactor =
      masterReveal *
      THREE.MathUtils.lerp(0.86, 0.44, THREE.MathUtils.smoothstep(explode, 0.26, 0.62));
    // Smooth master channel gate right above ASSEMBLED_HIDE_THRESHOLD; per-component fades in aStyle.x
    // individually gate every component's guide lines & anchor pins strictly to its own stagger window.
    const componentChannelGate = THREE.MathUtils.smoothstep(
      explode,
      ASSEMBLED_HIDE_THRESHOLD,
      ASSEMBLED_HIDE_THRESHOLD + 0.04,
    );

    const { upperDeck, brassStandoffs, lowerDeck, ttMotors, rubberWheels } = tables.coreSpecs;
    const upperFade = THREE.MathUtils.smoothstep(
      evalComponentStaggerT(explode, upperDeck.staggerStart, upperDeck.staggerEnd),
      0.01,
      0.36,
    );
    const standoffFade = THREE.MathUtils.smoothstep(
      evalComponentStaggerT(explode, brassStandoffs.staggerStart, brassStandoffs.staggerEnd),
      0.01,
      0.36,
    );
    const lowerFade = THREE.MathUtils.smoothstep(
      evalComponentStaggerT(explode, lowerDeck.staggerStart, lowerDeck.staggerEnd),
      0.01,
      0.36,
    );
    const boltPeakFade = Math.max(upperFade, standoffFade, lowerFade);

    const wheelT = evalComponentStaggerT(explode, rubberWheels.staggerStart, rubberWheels.staggerEnd);
    const wheelEased = easeInOutCubic(wheelT);
    const wheelFade = THREE.MathUtils.smoothstep(wheelT, 0.01, 0.36);
    const motorFade = THREE.MathUtils.smoothstep(
      evalComponentStaggerT(explode, ttMotors.staggerStart, ttMotors.staggerEnd),
      0.01,
      0.36,
    );
    const axlePeakFade = Math.max(wheelFade, motorFade);

    let offAxisPeakFade = 0;
    const offAxisSpecs = tables.offAxisProjectionSpecs;
    for (let i = 0; i < offAxisSpecs.length; i++) {
      const spec = offAxisSpecs[i];
      const f = THREE.MathUtils.smoothstep(
        evalComponentGuideT(explode, spec.staggerStart, spec.staggerEnd),
        0.01,
        0.30,
      );
      if (f > offAxisPeakFade) offAxisPeakFade = f;
    }

    const wheelAlignFactor = wheelFade * componentChannelGate;

    // Subtle non-active guide recession only during direct hover so the active component's axis reads cleanly without clutter
    const hoverDimStrength = activeIsDirectHover ? activeHighlightSmooth : 0;
    const quietPeerDim = THREE.MathUtils.lerp(1.0, 0.68, hoverDimStrength);
    const activeTierIndex =
      displayActiveId !== null ? tables.componentTierIndex.get(displayActiveId) ?? -1 : -1;
    const isWheelActive = displayActiveId === "rubber-wheels";
    const isCoreStackActive =
      displayActiveId === "upper-deck" ||
      displayActiveId === "brass-standoffs" ||
      displayActiveId === "lower-deck";
    const isDriveActive =
      displayActiveId === "tt-motors" || displayActiveId === "rubber-wheels";

    const cornerOpacity = 0.68 * masterReveal * opacityGain * quietPeerDim;
    const envelopeOpacity = envelopeFactor * opacityGain * quietPeerDim;
    const wheelOpacity =
      wheelAlignFactor *
      opacityGain *
      (isWheelActive ? THREE.MathUtils.lerp(1.0, 1.24, activeHighlightSmooth) : quietPeerDim);
    const axisOpacity = explodedFactor * opacityGain;

    const boltOp =
      componentChannelGate *
      opacityGain *
      (isCoreStackActive ? THREE.MathUtils.lerp(1.0, 1.15, activeHighlightSmooth) : quietPeerDim);
    const wheelAlignOp =
      componentChannelGate *
      opacityGain *
      (isDriveActive ? THREE.MathUtils.lerp(1.0, 1.15, activeHighlightSmooth) : quietPeerDim);
    const dropAlignOp = componentChannelGate * opacityGain * quietPeerDim;
    const activeAxisOp = componentChannelGate * opacityGain * activeHighlightSmooth;

    (cadLineMat.uniforms.uPrimaryColor.value as THREE.Color).copy(activePrimaryColor);
    (cadLineMat.uniforms.uMutedColor.value as THREE.Color).copy(activeMutedColor!);
    (cadLineMat.uniforms.uStateOpacity.value as THREE.Vector4).set(
      cornerOpacity,
      envelopeOpacity,
      wheelOpacity,
      axisOpacity,
    );
    (cadLineMat.uniforms.uAlignOpacity.value as THREE.Vector4).set(
      boltOp,
      wheelAlignOp,
      dropAlignOp,
      activeAxisOp,
    );

    // Subtle architectural micro-scale envelopes (locked to 1.0 under prefers-reduced-motion;
    // inputs are already C1 smoothstep curves so using them directly avoids double-eased lag on fade-out)
    const masterScaleT = effectiveReducedMotion
      ? 1.0
      : THREE.MathUtils.clamp(masterReveal * masterGate, 0, 1);
    const axisScaleT = effectiveReducedMotion
      ? 1.0
      : THREE.MathUtils.clamp(explodedFactor * masterGate, 0, 1);
    const wheelScaleT = effectiveReducedMotion
      ? 1.0
      : THREE.MathUtils.clamp(wheelAlignFactor * masterGate, 0, 1);

    // Floor footprint corner L-marks (settle inward from 1.032 -> 1.0, strictly outside silhouette)
    const cornerPeakOp = cornerOpacity * CORNER_LINE_OPACITY;
    const showCorners = cornerPeakOp > CULL_OPACITY_THRESHOLD;
    cornerLines.visible = showCorners;
    if (showCorners) {
      const cornerScale = THREE.MathUtils.lerp(1.032, 1.0, masterScaleT);
      cornerLines.scale.set(cornerScale, 1, cornerScale);
    }

    // Outer orthographic reference brackets & badges (caliper settle 1.032 -> 1.0 XZ, 0.975 -> 1.0 Y)
    const envLinePeakOp = envelopeOpacity * END_CAP_OPACITY;
    const envBadgeOp = BADGE_BASE_OPACITY * envelopeFactor * masterGate * quietPeerDim;
    const showEnvLines = envLinePeakOp > CULL_OPACITY_THRESHOLD;
    const showEnvBadges = Boolean(envBadgeMeshRef) && envBadgeOp > CULL_OPACITY_THRESHOLD;
    const showEnvelope = showEnvLines || showEnvBadges;
    envelopeLinesMesh.visible = showEnvLines;
    if (envBadgeMeshRef) envBadgeMeshRef.visible = showEnvBadges;
    envelopeGroup.visible = showEnvelope;
    if (showEnvelope) {
      const envXZ = THREE.MathUtils.lerp(1.032, 1.0, masterScaleT);
      const envY = THREE.MathUtils.lerp(0.975, 1.0, masterScaleT);
      envelopeGroup.scale.set(envXZ, envY, envXZ);
    }

    // Exploded front-right Ø65 mm wheel caliper (tracks horology slide & settles 1.045 -> 1.0 outside tire)
    const wheelLinePeakOp = wheelOpacity * BRACKET_LINE_OPACITY;
    const wheelBadgeOp =
      BADGE_BASE_OPACITY *
      wheelAlignFactor *
      masterGate *
      (isWheelActive ? 1.0 : quietPeerDim);
    const showWheelLines = wheelLinePeakOp > CULL_OPACITY_THRESHOLD;
    const showWheelBadge = Boolean(wheelBadgeMeshRef) && wheelBadgeOp > CULL_OPACITY_THRESHOLD;
    const showWheelCallout = showWheelLines || showWheelBadge;
    wheelLinesMesh.visible = showWheelLines;
    if (wheelBadgeMeshRef) wheelBadgeMeshRef.visible = showWheelBadge;
    wheelCalloutGroup.visible = showWheelCallout;
    if (showWheelCallout) {
      const wheelY = Math.max(
        FLOOR_DATUM_Y + WHEEL_RADIUS,
        WHEEL_CENTER_Y + rubberWheels.explodeLiftY * wheelEased + rootLiftY,
      );
      wheelCalloutGroup.position.set(
        WHEEL_HUB_BASE_X + WHEEL_FRONT_SLIDE_X * wheelEased,
        wheelY,
        WHEEL_CENTER_Z + WHEEL_FRONT_SLIDE_Z * wheelEased,
      );
      wheelCalloutGroup.rotation.y = WHEEL_RIGHT_TOE_YAW * wheelEased;
      const wheelCaliperScale = THREE.MathUtils.lerp(1.045, 1.0, wheelScaleT);
      wheelCalloutGroup.scale.setScalar(wheelCaliperScale);
    }

    // Exploded vertical axis, Leica vernier ticks, standoff/deck caliper, alignment rails & staggered elevation tiers
    const axisDynamicPeakOp = Math.max(
      axisOpacity * END_CAP_OPACITY,
      boltOp * boltPeakFade * DECK_BRACKET_OPACITY * 1.12,
      wheelAlignOp * axlePeakFade * DROP_CROSS_OPACITY,
      dropAlignOp * offAxisPeakFade * DROP_CROSS_OPACITY,
      activeAxisOp * ACTIVE_AXIS_OPACITY,
    );
    const floorDatumPeakOp = axisOpacity * TIER_LEADER_OPACITY;
    const showAxisDynamic = axisDynamicPeakOp > CULL_OPACITY_THRESHOLD;
    const showFloorDatum = floorDatumPeakOp > CULL_OPACITY_THRESHOLD;

    let maxTierFade = 0;
    let showTierLines = false;
    let showTierBadges = false;

    if (showAxisDynamic || showFloorDatum) {
      // Smoothly expand concentric floor datum target with explodeProgress & View toggle (zero pop)
      floorDatumGroup.visible = showFloorDatum;
      floorDatumLinesMesh.visible = showFloorDatum;
      if (showFloorDatum) {
        const floorRingScale = THREE.MathUtils.lerp(0.86, 1.0, axisScaleT);
        floorDatumGroup.scale.set(floorRingScale, 1, floorRingScale);
      }

      const maxAxisHeight = AXIS_MAX_HEIGHT + rootLiftY;
      const tierSpecs = tables.tierSpecs;
      const tierCount = tierSpecs.length;

      // Resolve staggered cubic-eased tier elevations, progressive fade & smooth GPU leader-tick extension
      for (let i = 0; i < tierCount; i++) {
        const spec = tierSpecs[i];
        const easedLocal = easeInOutCubic(
          evalComponentStaggerT(explode, spec.staggerStart, spec.staggerEnd),
        );
        const rawY = spec.baseY + spec.explodeLift * easedLocal + rootLiftY;
        tierResolvedY[i] = THREE.MathUtils.clamp(rawY, FLOOR_DATUM_Y + 0.028, maxAxisHeight - 0.018);
        const baseFade = THREE.MathUtils.smoothstep(explode, spec.fadeStart, spec.fadeEnd);
        const tierEmphasis =
          activeTierIndex < 0
            ? 1.0
            : i === activeTierIndex
              ? THREE.MathUtils.lerp(1.0, 1.18, activeHighlightSmooth)
              : THREE.MathUtils.lerp(1.0, 0.72, hoverDimStrength);
        const tf = Math.min(1.0, baseFade * tierEmphasis);
        tierFadeValues[i] = tf;
        tierExtendValues[i] = effectiveReducedMotion
          ? 1.0
          : THREE.MathUtils.clamp(baseFade * masterGate, 0, 1);
        if (tf > maxTierFade) maxTierFade = tf;
      }

      // Two-pass collision-free spacing: bottom-to-top push, then top-to-bottom relief if crown clamps
      for (let i = tierCount - 2; i >= 0; i--) {
        const minAllowed = tierResolvedY[i + 1] + MIN_TIER_SPACING_Y;
        if (tierResolvedY[i] < minAllowed) {
          tierResolvedY[i] = Math.min(maxAxisHeight - 0.018, minAllowed);
        }
      }
      for (let i = 1; i < tierCount; i++) {
        const maxAllowed = tierResolvedY[i - 1] - MIN_TIER_SPACING_Y;
        if (tierResolvedY[i] > maxAllowed) {
          tierResolvedY[i] = Math.max(FLOOR_DATUM_Y + 0.028, maxAllowed);
        }
      }

      let maxTierY = AXIS_BASE_HEIGHT;
      for (let i = 0; i < tierCount; i++) {
        if (tierResolvedY[i] > maxTierY) maxTierY = tierResolvedY[i];
      }

      const targetHeight = Math.min(
        maxAxisHeight,
        Math.max(
          maxTierY + 0.02,
          THREE.MathUtils.lerp(AXIS_BASE_HEIGHT, AXIS_MAX_HEIGHT, explode) + rootLiftY,
        ),
      );

      (cadLineMat.uniforms.uTierY.value as THREE.Vector4).set(
        tierResolvedY[0],
        tierResolvedY[1],
        tierResolvedY[2],
        tierResolvedY[3],
      );
      (cadLineMat.uniforms.uTierOpacity.value as THREE.Vector4).set(
        tierFadeValues[0] * opacityGain,
        tierFadeValues[1] * opacityGain,
        tierFadeValues[2] * opacityGain,
        tierFadeValues[3] * opacityGain,
      );
      (cadLineMat.uniforms.uTierExtend.value as THREE.Vector4).set(
        tierExtendValues[0],
        tierExtendValues[1],
        tierExtendValues[2],
        tierExtendValues[3],
      );
      cadLineMat.uniforms.uAxisCrownY.value = FLOOR_DATUM_Y + targetHeight;

      const tierLinePeakOp = maxTierFade * opacityGain * END_CAP_OPACITY;
      const tierBadgePeakOp = BADGE_BASE_OPACITY * maxTierFade * masterGate;
      showTierLines = tierLinePeakOp > CULL_OPACITY_THRESHOLD;
      showTierBadges = Boolean(tierBadgesMeshRef) && tierBadgePeakOp > CULL_OPACITY_THRESHOLD;

      const activeForGeometry = activeHighlightSmooth > 0.004 ? displayActiveId : null;
      if (
        showAxisDynamic &&
        (!Number.isFinite(lastAxisHeight) ||
          Math.abs(targetHeight - lastAxisHeight) > 0.0006 ||
          Math.abs(explode - lastDynamicExplode) > 0.0003 ||
          Math.abs(rootLiftY - lastDynamicLiftY) > 0.0004 ||
          activeForGeometry !== lastDynamicActiveId ||
          effectiveReducedMotion !== lastDynamicReducedMotion)
      ) {
        lastAxisHeight = targetHeight;
        lastDynamicExplode = explode;
        lastDynamicLiftY = rootLiftY;
        lastDynamicActiveId = activeForGeometry;
        lastDynamicReducedMotion = effectiveReducedMotion;
        updateDynamicAxisAndAlignment(
          explode,
          rootLiftY,
          targetHeight,
          activeForGeometry,
          effectiveReducedMotion,
        );
      }
    } else {
      floorDatumGroup.visible = false;
      floorDatumLinesMesh.visible = false;
      (cadLineMat.uniforms.uTierOpacity.value as THREE.Vector4).set(0, 0, 0, 0);
    }

    axisDynamicLinesMesh.visible = showAxisDynamic;
    tierMarkersLinesMesh.visible = showTierLines;
    if (tierBadgesMeshRef) tierBadgesMeshRef.visible = showTierBadges;
    const showExplodedTiers =
      showAxisDynamic || showFloorDatum || showTierLines || showTierBadges;
    explodedAxisGroup.visible = showExplodedTiers;

    if (cadBadgeMat) {
      (cadBadgeMat.uniforms.uBaseOpacity.value as THREE.Vector2).set(envBadgeOp, wheelBadgeOp);
      (cadBadgeMat.uniforms.uBadgeScale.value as THREE.Vector2).set(masterScaleT, wheelScaleT);
      if (showTierBadges) {
        (cadBadgeMat.uniforms.uTierY.value as THREE.Vector4).set(
          tierResolvedY[0],
          tierResolvedY[1],
          tierResolvedY[2],
          tierResolvedY[3],
        );
        (cadBadgeMat.uniforms.uTierOpacity.value as THREE.Vector4).set(
          BADGE_BASE_OPACITY * tierFadeValues[0] * masterGate,
          BADGE_BASE_OPACITY * tierFadeValues[1] * masterGate,
          BADGE_BASE_OPACITY * tierFadeValues[2] * masterGate,
          BADGE_BASE_OPACITY * tierFadeValues[3] * masterGate,
        );
        (cadBadgeMat.uniforms.uTierExtend.value as THREE.Vector4).set(
          tierExtendValues[0],
          tierExtendValues[1],
          tierExtendValues[2],
          tierExtendValues[3],
        );
      } else {
        (cadBadgeMat.uniforms.uTierOpacity.value as THREE.Vector4).set(0, 0, 0, 0);
      }
      cadBadgeMat.uniforms.uMaxOpacity.value = Math.max(
        envBadgeOp,
        wheelBadgeOp,
        BADGE_BASE_OPACITY * maxTierFade * masterGate,
      );
    }

    const anyVisible =
      showCorners || showEnvelope || showWheelCallout || showExplodedTiers;
    setRootVisibility(anyVisible);
  };

  const setEnabled = (nextEnabled: boolean): void => {
    if (disposed) return;
    const next = Boolean(nextEnabled);
    if (next === enabled && built) {
      stateDirty = true;
      return;
    }
    enabled = next;
    stateDirty = true;
    lastFrameTimeSec = Number.NaN;
    if (enabled) {
      ensureMotionQuery();
    }
    const effectiveReducedMotion =
      reducedMotionOverride !== null ? reducedMotionOverride : mediaReducedMotion;

    if (enabled) {
      ensureBuilt();
      if (effectiveReducedMotion) {
        toggleRaw = 1;
        chapterRaw = isChapterBlocked() ? 0 : 1;
      } else if (!isChapterBlocked() && chapterRaw <= 0) {
        // When toggling ON inside an allowed chapter, let toggleRaw own the smooth reveal cleanly
        chapterRaw = 1;
      }
      applyState(lastExplode, lastContrast, lastRobotZ, lastRobotYaw, lastRootLiftY);
    } else if (
      effectiveReducedMotion ||
      !built ||
      toggleRaw <= 0.001 ||
      lastExplode < ASSEMBLED_HIDE_THRESHOLD ||
      isChapterBlocked()
    ) {
      toggleRaw = 0;
      cullAllDrawables();
    }
    // Otherwise (normal motion while visibly active), keep group visible so update()
    // smoothly crossfades toggleRaw -> 0 and culls immediately at opacity <= 0.002.
  };

  const setChapter = (chapter: string | null): void => {
    chapterOverride = chapter;
    stateDirty = true;
    lastFrameTimeSec = Number.NaN;
    const effectiveReducedMotion =
      reducedMotionOverride !== null ? reducedMotionOverride : mediaReducedMotion;
    if (isChapterBlocked() && (effectiveReducedMotion || lastExplode < ASSEMBLED_HIDE_THRESHOLD)) {
      chapterRaw = 0;
      cullAllDrawables();
    }
  };

  const setActiveComponent = (componentId: string | null): void => {
    activeComponentOverride = componentId;
    stateDirty = true;
  };

  const setReducedMotion = (reduced: boolean): void => {
    reducedMotionOverride = Boolean(reduced);
    stateDirty = true;
    lastFrameTimeSec = Number.NaN;
    if (reducedMotionOverride) {
      toggleRaw = enabled ? 1 : 0;
      chapterRaw = isChapterBlocked() ? 0 : 1;
      if (!enabled || isChapterBlocked()) {
        cullAllDrawables();
      }
    }
  };

  const update = (
    explodeProgress: number,
    contrastBoost: number,
    robotZ = 0,
    robotYaw = 0,
    rootLiftY = 0,
    activeComponentId?: string | null,
  ): void => {
    applyState(
      explodeProgress,
      contrastBoost,
      robotZ,
      robotYaw,
      rootLiftY,
      activeComponentId,
    );
  };

  const isBuilt = (): boolean => built && !disposed;

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    enabled = false;
    built = false;
    toggleRaw = 0;
    chapterRaw = 0;
    lastToggleRaw = 0;
    lastChapterRaw = 0;
    lastFrameTimeSec = Number.NaN;
    selfCulled = true;
    chapterOverride = null;
    activeComponentOverride = null;
    displayActiveId = null;
    lastDynamicActiveId = null;
    activeHighlightSmooth = 0;
    cachedStageStickyEl = null;
    cachedCalloutEl = null;
    cachedCalloutNameEl = null;
    cachedPreviewCardEl = null;
    cachedPreviewNameEl = null;
    cachedSceneParent = null;
    if (cachedPivotEntries) {
      for (let i = 0; i < cachedPivotEntries.length; i++) {
        cachedPivotEntries[i].pivot = null;
      }
      cachedPivotEntries = null;
    }
    group.visible = false;

    if (motionMediaQuery) {
      if (typeof motionMediaQuery.removeEventListener === "function") {
        motionMediaQuery.removeEventListener("change", onMotionPreferenceChange);
      } else if (typeof motionMediaQuery.removeListener === "function") {
        motionMediaQuery.removeListener(onMotionPreferenceChange);
      }
      motionMediaQuery = null;
    }

    if (cornerLines) {
      cornerLines.visible = false;
      cornerLines = null;
    }
    envelopeLinesMesh = null;
    envBadgeMeshRef = null;
    if (envelopeGroup) {
      envelopeGroup.clear();
      envelopeGroup = null;
    }
    wheelLinesMesh = null;
    wheelBadgeMeshRef = null;
    if (wheelCalloutGroup) {
      wheelCalloutGroup.clear();
      wheelCalloutGroup = null;
    }
    floorDatumLinesMesh = null;
    if (floorDatumGroup) {
      floorDatumGroup.clear();
      floorDatumGroup = null;
    }
    axisDynamicLinesMesh = null;
    tierMarkersLinesMesh = null;
    tierBadgesMeshRef = null;
    if (explodedAxisGroup) {
      explodedAxisGroup.clear();
      explodedAxisGroup = null;
    }
    group.removeFromParent();
    group.clear();

    if (cadBadgeMat) {
      cadBadgeMat.uniforms.uMap.value = null;
    }

    for (const geo of geometries) {
      geo.dispose();
    }
    geometries.length = 0;

    for (const mat of materials) {
      mat.dispose();
    }
    materials.length = 0;

    cadLineMat = null;
    cadBadgeMat = null;
    axisDynamicGeo = null;
    dynamicPosArr = null;
    dynamicStyleArr = null;
    dynamicPosAttr = null;
    dynamicStyleAttr = null;

    releaseBadgeAtlas(badgeAtlas);
    badgeAtlas = null;
  };

  return {
    group,
    setEnabled,
    setChapter,
    setActiveComponent,
    setReducedMotion,
    ensureBuilt,
    isBuilt,
    update,
    dispose,
  };
}
