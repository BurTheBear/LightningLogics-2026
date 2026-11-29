import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface KitchenCounterDisposeOptions {
  /** Also release module-level cached procedural Canvas 2D backing stores. */
  releaseCache?: boolean;
}

export interface KitchenCounterRig {
  group: THREE.Group;
  setRevealProgress: (p: number) => void;
  setZone: (zoneId: string) => void;
  setViewportMobile: (isMobile: boolean) => void;
  setRobotZ: (z: number) => void;
  setInductionCooling?: (coolProgress: number) => void;
  setMaxAnisotropy?: (maxAnisotropy: number) => void;
  update: (elapsed: number, fireIntensity: number) => void;
  dispose: (options?: KitchenCounterDisposeOptions) => void;
}

type KitchenZoneId = "grill" | "fryers" | "prep" | "pass" | "dish";

interface ZoneColorSpec {
  base: THREE.Color;
  emissive: THREE.Color;
  wash: THREE.Color;
}

interface FadeMaterialEntry {
  material: THREE.Material;
  baseOpacity: number;
  baseTransparent: boolean;
  baseDepthWrite: boolean;
  baseColor: THREE.Color | null;
  baseRoughness: number;
  baseEmissiveIntensity: number;
  baseEnvMapIntensity: number;
  dynamicEmissive: boolean;
}

// ---------------------------------------------------------------------------
// Architectural Commercial Counter Dimensions (meters, world space at reveal=1)
// Top brushed stainless countertop sits strictly at y = 0.000 so PyroBot's
// 4x Ø65 mm Freenove tires roll directly on the stainless steel surface and
// the induction range + skillet align cleanly at (0, 0, 0.46).
// ---------------------------------------------------------------------------
const COUNTER_W = 14.0;
const COUNTER_H = 0.048;
const COUNTER_D = 1.18;
const COUNTER_CENTER_Z = 0.13;
const COUNTER_FRONT_Z = COUNTER_CENTER_Z - COUNTER_D * 0.5; // -0.46 m
const COUNTER_BACK_Z = COUNTER_CENTER_Z + COUNTER_D * 0.5; // +0.72 m
const COUNTER_SLAB_Y = -COUNTER_H * 0.5; // -0.024 m (top face = 0.000 m)

const INDUCTION_W = 0.40;
const INDUCTION_D = 0.36;
const INDUCTION_Z = 0.46;
const INDUCTION_FRONT_Z = INDUCTION_Z - INDUCTION_D * 0.5; // +0.28 m

const CABINET_TOP_Y = -COUNTER_H; // -0.048 m
const CABINET_BOTTOM_Y = -0.72;
const TOEKICK_H = 0.085;
const CABINET_BODY_BOTTOM_Y = CABINET_BOTTOM_Y + TOEKICK_H; // -0.635 m
const REVEAL_APRON_H = 0.014;
const CABINET_BODY_TOP_Y = CABINET_TOP_Y - REVEAL_APRON_H; // -0.062 m

const BACKSPLASH_W = 14.5;
const BACKSPLASH_Z = COUNTER_BACK_Z; // +0.72 m
const COVE_H = 0.08;
const BACKSPLASH_TOP_Y = 2.25;
const SHELF_Y = 0.76;
const SHELF_W = COUNTER_W;
const SHELF_D = 0.175;
const SHELF_THICKNESS = 0.016;

// Full-bleed commercial kitchen room enclosure bounds (encloses every camera
// ray across in-action 0.62..0.91, desktop 16:9, ultrawide 21:9, mobile & orbit)
const ENCLOSURE_LEFT_X = 6.95; // Screen-left (+X) architectural pass-wall return
const ENCLOSURE_RIGHT_X = -3.15; // Screen-right (-X) architectural pass-wall return
const ENCLOSURE_REAR_Z = -5.60; // Rear kitchen wall well behind all cameras
const ENCLOSURE_CEILING_Y = 2.22; // Overhead matte dark architectural ceiling deck
const BULKHEAD_BOTTOM_Y = 0.90; // Upper exhaust bulkhead soffit cleanly above shelf tableware (~0.84 m)
const BULKHEAD_FRONT_Z = 0.30; // Cantilevered forward over pass line, clear of camera z <= 0.16

const ZONE_PALETTES: Record<KitchenZoneId, ZoneColorSpec> = {
  grill: {
    base: new THREE.Color("#fb923c"),
    emissive: new THREE.Color("#ea580c"),
    wash: new THREE.Color("#f97316"),
  },
  fryers: {
    base: new THREE.Color("#facc15"),
    emissive: new THREE.Color("#d97706"),
    wash: new THREE.Color("#eab308"),
  },
  prep: {
    base: new THREE.Color("#38bdf8"),
    emissive: new THREE.Color("#0284c7"),
    wash: new THREE.Color("#0ea5e9"),
  },
  pass: {
    base: new THREE.Color("#34d399"),
    emissive: new THREE.Color("#059669"),
    wash: new THREE.Color("#10b981"),
  },
  dish: {
    base: new THREE.Color("#818cf8"),
    emissive: new THREE.Color("#4f46e5"),
    wash: new THREE.Color("#6366f1"),
  },
};

const NOOP_RAYCAST: THREE.Object3D["raycast"] = () => {};

function normalizeZoneId(zoneId: string): KitchenZoneId {
  const id = zoneId.trim().toLowerCase();
  if (id.includes("fryer")) return "fryers";
  if (id.includes("prep")) return "prep";
  if (id.includes("pass") || id.includes("expo")) return "pass";
  if (id.includes("dish") || id.includes("wash") || id.includes("sink")) return "dish";
  return "grill";
}

function createSeededRandom(seedInit: number): () => number {
  let state = seedInit >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }
  return { canvas, ctx };
}

const proceduralCanvasCache = new Map<string, HTMLCanvasElement>();
let activeKitchenRigCount = 0;

/**
 * Releases all module-level cached procedural Canvas 2D backing stores so
 * low-end devices reclaim CPU bitmap memory when the kitchen rig is unloaded.
 */
export function disposeKitchenCounterTextureCache(): void {
  for (const canvas of proceduralCanvasCache.values()) {
    canvas.width = 0;
    canvas.height = 0;
  }
  proceduralCanvasCache.clear();
}

function getOrCreateCachedCanvas(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => void,
): HTMLCanvasElement | null {
  const existing = proceduralCanvasCache.get(key);
  if (existing && existing.width === width && existing.height === height) {
    return existing;
  }
  const target = makeCanvas(width, height);
  if (!target) {
    return null;
  }
  draw(target.ctx, target.canvas);
  proceduralCanvasCache.set(key, target.canvas);
  return target.canvas;
}

const DEFAULT_MAX_ANISOTROPY = 16;
const DESKTOP_SUBWAY_ANISOTROPY = 16;
const MOBILE_SUBWAY_ANISOTROPY = 4;
const DESKTOP_STEEL_ANISOTROPY = 12;
const MOBILE_STEEL_ANISOTROPY = 4;

function clampTextureAnisotropy(
  desired: number,
  maxAnisotropy = DEFAULT_MAX_ANISOTROPY,
): number {
  const safeMax =
    Number.isFinite(maxAnisotropy) && maxAnisotropy >= 1
      ? Math.floor(maxAnisotropy)
      : DEFAULT_MAX_ANISOTROPY;
  const safeDesired = Number.isFinite(desired) && desired >= 1 ? Math.floor(desired) : 1;
  return Math.max(1, Math.min(safeDesired, safeMax));
}

interface CanvasTextureOptions {
  isColor?: boolean;
  wrap?: boolean;
  repeatX?: number;
  repeatY?: number;
  anisotropy?: number;
  maxAnisotropy?: number;
}

function createConfiguredCanvasTexture(
  canvas: HTMLCanvasElement,
  opts: CanvasTextureOptions = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (opts.isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (opts.wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (opts.repeatX !== undefined && opts.repeatY !== undefined) {
    tex.repeat.set(opts.repeatX, opts.repeatY);
  }
  if (opts.anisotropy !== undefined) {
    tex.anisotropy = clampTextureAnisotropy(opts.anisotropy, opts.maxAnisotropy);
  }
  tex.needsUpdate = true;
  return tex;
}

interface BatchedSpecklePass {
  fillStyle: string;
  count: number;
  minSize: number;
  sizeJitter: number;
  fixedHeight?: number;
}

function drawBatchedRectSpeckles(
  ctx: CanvasRenderingContext2D,
  rand: () => number,
  width: number,
  height: number,
  passes: ReadonlyArray<BatchedSpecklePass>,
): void {
  for (let p = 0; p < passes.length; p++) {
    const pass = passes[p];
    ctx.fillStyle = pass.fillStyle;
    const count = pass.count;
    const minSz = pass.minSize;
    const jitter = pass.sizeJitter;
    const fixedH = pass.fixedHeight;
    if (jitter === 0) {
      const h = fixedH ?? minSz;
      for (let i = 0; i < count; i++) {
        ctx.fillRect(rand() * width, rand() * height, minSz, h);
      }
    } else if (fixedH !== undefined) {
      for (let i = 0; i < count; i++) {
        ctx.fillRect(rand() * width, rand() * height, minSz + rand() * jitter, fixedH);
      }
    } else {
      for (let i = 0; i < count; i++) {
        const sz = minSz + rand() * jitter;
        ctx.fillRect(rand() * width, rand() * height, sz, sz);
      }
    }
  }
}

function fillNormalMapBandFromHeightField(
  nd: Uint8ClampedArray,
  width: number,
  height: number,
  yStart: number,
  yEnd: number,
  field: Float32Array,
  scaleX: number,
  scaleY: number,
  wrap: boolean,
  tiltX?: Float32Array,
  tiltY?: Float32Array,
): void {
  const wMask = width - 1;
  const hMask = height - 1;
  const hasTilt = tiltX !== undefined && tiltY !== undefined;

  for (let y = yStart; y < yEnd; y++) {
    const ym = wrap ? (y - 1 + height) & hMask : Math.max(0, y - 1);
    const yp = wrap ? (y + 1) & hMask : Math.min(hMask, y + 1);
    const rowOff = y * width;
    const rowM = ym * width;
    const rowP = yp * width;
    for (let x = 0; x < width; x++) {
      const xm = wrap ? (x - 1 + width) & wMask : Math.max(0, x - 1);
      const xp = wrap ? (x + 1) & wMask : Math.min(wMask, x + 1);
      const idx = rowOff + x;
      let dx = (field[rowOff + xp] - field[rowOff + xm]) * scaleX;
      let dy = (field[rowP + x] - field[rowM + x]) * scaleY;
      if (hasTilt) {
        dx += tiltX![idx];
        dy += tiltY![idx];
      }
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const p4 = idx * 4;
      nd[p4] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nd[p4 + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nd[p4 + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      nd[p4 + 3] = 255;
    }
  }
}

function fillNormalMapFromHeightField(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  field: Float32Array,
  scaleX: number,
  scaleY: number,
  wrap: boolean,
  tiltX?: Float32Array,
  tiltY?: Float32Array,
): void {
  const nImg = ctx.createImageData(width, height);
  fillNormalMapBandFromHeightField(
    nImg.data,
    width,
    height,
    0,
    height,
    field,
    scaleX,
    scaleY,
    wrap,
    tiltX,
    tiltY,
  );
  ctx.putImageData(nImg, 0, 0);
}

const ASYNC_SLICE_BUDGET_MS = 3.2;

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function defaultYieldToMain(): Promise<void> {
  const g = globalThis as typeof globalThis & {
    scheduler?: { yield?: () => Promise<void> };
  };
  if (typeof g.scheduler?.yield === "function") {
    return g.scheduler.yield();
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Wraps an optional caller-provided yieldSlice with a hard <= 6 ms main-thread
 * slice ceiling (4.5 ms trigger + <= 1.5 ms band) so even urgent mid-scroll
 * promotion with microtask-resolving yield hooks never accumulates a long task.
 */
function createBoundedYieldSlice(
  externalYield?: () => Promise<void>,
  budgetMs = ASYNC_SLICE_BUDGET_MS,
): () => Promise<void> {
  let sliceStartMs = nowMs();
  return async (): Promise<void> => {
    if (externalYield) {
      const beforeExternal = nowMs();
      await externalYield();
      const afterExternal = nowMs();
      if (afterExternal - beforeExternal >= 0.5) {
        sliceStartMs = afterExternal;
        return;
      }
      if (afterExternal - sliceStartMs >= budgetMs) {
        await defaultYieldToMain();
        sliceStartMs = nowMs();
      }
      return;
    }
    if (nowMs() - sliceStartMs >= budgetMs) {
      await defaultYieldToMain();
      sliceStartMs = nowMs();
    }
  };
}

// ---------------------------------------------------------------------------
// Procedural Texture Generators (#4 Brushed Steel, Kiln-Glazed Subway Tile,
// Oiled Walnut End-Grain, Genovese Basil Leaf, EVOO Label, Stoneware, Linen)
// ---------------------------------------------------------------------------

interface BrushedSteelMaps {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

interface BrushedSteelBuildState {
  S: number;
  isMobile: boolean;
  resScale: number;
  scratchCount: number;
  wipeCount: number;
  rand: () => number;
  albedoKey: string;
  roughKey: string;
  normalKey: string;
  albedoTarget: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  roughTarget: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  normalTarget: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  mottleCoarse: Float32Array;
  mottleMed: Float32Array;
  wearCoarse: Float32Array;
  wearMed: Float32Array;
  height: Float32Array;
  albedoDelta: Float32Array;
  roughDelta: Float32Array;
}

function getCachedBrushedSteelCanvases(isMobile: boolean): {
  albedoCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
} | null {
  const S = isMobile ? 128 : 256;
  const tier = isMobile ? "m" : "d";
  const albedoCanvas = proceduralCanvasCache.get(`steel-albedo-${tier}`) ?? null;
  const roughCanvas = proceduralCanvasCache.get(`steel-rough-${tier}`) ?? null;
  const normalCanvas = proceduralCanvasCache.get(`steel-normal-${tier}`) ?? null;
  if (
    albedoCanvas &&
    roughCanvas &&
    normalCanvas &&
    albedoCanvas.width === S &&
    roughCanvas.width === S &&
    normalCanvas.width === S
  ) {
    return { albedoCanvas, roughCanvas, normalCanvas };
  }
  return null;
}

function initBrushedSteelBuildState(isMobile: boolean): BrushedSteelBuildState | null {
  const S = isMobile ? 128 : 256;
  const tier = isMobile ? "m" : "d";
  const albedoKey = `steel-albedo-${tier}`;
  const roughKey = `steel-rough-${tier}`;
  const normalKey = `steel-normal-${tier}`;

  const resScale = S / 1024;
  const albedoTarget = makeCanvas(S, S);
  const roughTarget = makeCanvas(S, S);
  const normalTarget = makeCanvas(S, S);
  if (!albedoTarget || !roughTarget || !normalTarget) {
    return null;
  }

  const rand = createSeededRandom(0x34425253);

  const buildTileableNoise = (gridSize: number): Float32Array => {
    const g = new Float32Array(gridSize * gridSize);
    for (let i = 0; i < g.length; i++) {
      g[i] = rand();
    }
    return g;
  };

  return {
    S,
    isMobile,
    resScale,
    scratchCount: isMobile ? 550 : 1800,
    wipeCount: isMobile ? 20 : 60,
    rand,
    albedoKey,
    roughKey,
    normalKey,
    albedoTarget,
    roughTarget,
    normalTarget,
    mottleCoarse: buildTileableNoise(8),
    mottleMed: buildTileableNoise(24),
    wearCoarse: buildTileableNoise(6),
    wearMed: buildTileableNoise(16),
    height: new Float32Array(S * S),
    albedoDelta: new Float32Array(S * S),
    roughDelta: new Float32Array(S * S),
  };
}

// Pass 1: ultra-fine per-row stochastic #4 satin abrasive grain (banded for <= 5 ms async slices)
function fillBrushedSteelBaseGrainBand(
  state: BrushedSteelBuildState,
  yStart: number,
  yEnd: number,
): void {
  const { S, rand, height, albedoDelta, roughDelta } = state;
  for (let y = yStart; y < yEnd; y++) {
    const rowOff = y * S;
    const rowBias = (rand() - 0.5) * 0.034;
    const rowAlb = (rand() - 0.5) * 0.016;
    const rowRgh = (rand() - 0.5) * 0.016;
    for (let x = 0; x < S; x++) {
      height[rowOff + x] = rowBias + (rand() - 0.5) * 0.105;
      albedoDelta[rowOff + x] = rowAlb + (rand() - 0.5) * 0.013;
      roughDelta[rowOff + x] = rowRgh + (rand() - 0.5) * 0.012;
    }
  }
}

// Pass 2: fine sub-millimeter directional micro-scratches strictly along X (banded)
function applyBrushedSteelScratches(
  state: BrushedSteelBuildState,
  count: number,
): void {
  const { S, resScale, rand, height, albedoDelta, roughDelta } = state;
  const mask = S - 1;
  for (let i = 0; i < count; i++) {
    const y0 = Math.floor(rand() * S);
    const x0 = Math.floor(rand() * S);
    const len = Math.max(4, Math.round((12 + Math.floor(rand() * 130)) * resScale));
    const polarity = rand() < 0.5 ? -1 : 1;
    const amp = (0.16 + rand() * 0.64) * polarity;
    const albAmp = amp * 0.040;
    const rghAmp = -amp * 0.050;
    const rowOff = y0 * S;
    const bleedRowOff = ((y0 + (rand() < 0.5 ? 1 : S - 1)) & mask) * S;
    const hasBleed = rand() < 0.28;

    for (let k = 0; k < len; k++) {
      const t = (k + 0.5) / len;
      const taper = 4 * t * (1 - t);
      const px = (x0 + k) & mask;
      const idx = rowOff + px;
      height[idx] += amp * taper;
      albedoDelta[idx] += albAmp * taper;
      roughDelta[idx] += rghAmp * taper;

      if (hasBleed) {
        const bIdx = bleedRowOff + px;
        height[bIdx] += amp * taper * 0.22;
        albedoDelta[bIdx] += albAmp * taper * 0.18;
      }
    }
  }
}

// Pass 3: subtle kitchen wipe-down micro-hairlines
function applyBrushedSteelWipes(state: BrushedSteelBuildState): void {
  const { S, resScale, wipeCount, rand, height, roughDelta } = state;
  const mask = S - 1;
  for (let i = 0; i < wipeCount; i++) {
    const x0 = Math.floor(rand() * S);
    const y0 = Math.floor(rand() * S);
    const len = Math.max(6, Math.round((32 + Math.floor(rand() * 96)) * resScale));
    const dySlope = (rand() - 0.5) * 0.07;
    const amp = (rand() < 0.5 ? -1 : 1) * (0.06 + rand() * 0.12);
    for (let k = 0; k < len; k++) {
      const t = (k + 0.5) / len;
      const taper = 4 * t * (1 - t);
      const px = (x0 + k) & mask;
      const py = (Math.round(y0 + k * dySlope) + S) & mask;
      const idx = py * S + px;
      height[idx] += amp * taper;
      roughDelta[idx] += Math.abs(amp) * taper * 0.018;
    }
  }
}

function prepareBrushedSteelBuildState(isMobile: boolean): BrushedSteelBuildState | null {
  const state = initBrushedSteelBuildState(isMobile);
  if (!state) return null;
  fillBrushedSteelBaseGrainBand(state, 0, state.S);
  applyBrushedSteelScratches(state, state.scratchCount);
  applyBrushedSteelWipes(state);
  return state;
}

interface BrushedSteelAxisLUT {
  i0: Uint8Array;
  i1: Uint8Array;
  s: Float32Array;
}

interface BrushedSteelBakeBuffers {
  aImg: ImageData;
  rImg: ImageData;
  lut8: BrushedSteelAxisLUT;
  lut24: BrushedSteelAxisLUT;
  lut6: BrushedSteelAxisLUT;
  lut16: BrushedSteelAxisLUT;
  haloExpX: Float32Array;
  haloExpY: Float32Array;
}

function createBrushedSteelBakeBuffers(state: BrushedSteelBuildState): BrushedSteelBakeBuffers {
  const { S, albedoTarget, roughTarget } = state;
  // Precompute X/Y bilinear & separable Gaussian halo LUTs (eliminates S*S Math.exp calls)
  const buildAxisLUT = (gridSize: number): BrushedSteelAxisLUT => {
    const i0 = new Uint8Array(S);
    const i1 = new Uint8Array(S);
    const s = new Float32Array(S);
    for (let k = 0; k < S; k++) {
      const g = (k / S) * gridSize;
      const idx0 = Math.floor(g) % gridSize;
      const f = g - Math.floor(g);
      i0[k] = idx0;
      i1[k] = (idx0 + 1) % gridSize;
      s[k] = f * f * (3 - 2 * f);
    }
    return { i0, i1, s };
  };

  const haloExpX = new Float32Array(S);
  const haloExpY = new Float32Array(S);
  for (let k = 0; k < S; k++) {
    const t = k / S;
    const d = Math.min(Math.abs(t - 0.5), 1 - Math.abs(t - 0.5));
    haloExpX[k] = Math.exp(-(d * d * 9.0)) * 0.028;
    haloExpY[k] = Math.exp(-(d * d * 11.0));
  }

  return {
    aImg: albedoTarget.ctx.createImageData(S, S),
    rImg: roughTarget.ctx.createImageData(S, S),
    lut8: buildAxisLUT(8),
    lut24: buildAxisLUT(24),
    lut6: buildAxisLUT(6),
    lut16: buildAxisLUT(16),
    haloExpX,
    haloExpY,
  };
}

function bakeBrushedSteelAlbedoRoughnessBand(
  state: BrushedSteelBuildState,
  buffers: BrushedSteelBakeBuffers,
  yStart: number,
  yEnd: number,
): void {
  const {
    S,
    isMobile,
    mottleCoarse,
    mottleMed,
    wearCoarse,
    wearMed,
    albedoDelta,
    roughDelta,
  } = state;
  const { aImg, rImg, lut8, lut24, lut6, lut16, haloExpX, haloExpY } = buffers;
  const ad = aImg.data;
  const rd = rImg.data;

  // Calibrated heavy-gauge 304 #4 brushed stainless roughness: 0.33..0.52 desktop, 0.37..0.55 mobile
  // Delivers crisp directional satin micro-grain contrast while keeping left-apron highlights
  // disciplined well below white clip (0 clipped-white px, 0 px >= 240, SPEC §3.8)
  const roughMin = isMobile ? 0.37 : 0.33;
  const roughMax = isMobile ? 0.55 : 0.52;
  const roughBase = isMobile ? 0.435 : 0.392;
  const roughSpan = isMobile ? 0.088 : 0.095;

  for (let y = yStart; y < yEnd; y++) {
    const haloY = haloExpY[y];
    const rowOff = y * S;

    const mcY0 = lut8.i0[y] * 8;
    const mcY1 = lut8.i1[y] * 8;
    const mcSy = lut8.s[y];
    const mmY0 = lut24.i0[y] * 24;
    const mmY1 = lut24.i1[y] * 24;
    const mmSy = lut24.s[y];
    const wcY0 = lut6.i0[y] * 6;
    const wcY1 = lut6.i1[y] * 6;
    const wcSy = lut6.s[y];
    const wmY0 = lut16.i0[y] * 16;
    const wmY1 = lut16.i1[y] * 16;
    const wmSy = lut16.s[y];

    for (let x = 0; x < S; x++) {
      const idx = rowOff + x;
      const p4 = idx * 4;

      const mcX0 = lut8.i0[x];
      const mcX1 = lut8.i1[x];
      const mcSx = lut8.s[x];
      const mc0 = mottleCoarse[mcY0 + mcX0] + (mottleCoarse[mcY0 + mcX1] - mottleCoarse[mcY0 + mcX0]) * mcSx;
      const mc1 = mottleCoarse[mcY1 + mcX0] + (mottleCoarse[mcY1 + mcX1] - mottleCoarse[mcY1 + mcX0]) * mcSx;
      const mCoarse = mc0 + (mc1 - mc0) * mcSy;

      const mmX0 = lut24.i0[x];
      const mmX1 = lut24.i1[x];
      const mmSx = lut24.s[x];
      const mm0 = mottleMed[mmY0 + mmX0] + (mottleMed[mmY0 + mmX1] - mottleMed[mmY0 + mmX0]) * mmSx;
      const mm1 = mottleMed[mmY1 + mmX0] + (mottleMed[mmY1 + mmX1] - mottleMed[mmY1 + mmX0]) * mmSx;
      const mMed = mm0 + (mm1 - mm0) * mmSy;

      // Rich dark charcoal-steel 304 #4 mottling calibrated to 0.64..0.78 (meanLum ~40-46, zero white clip)
      const mottle = 0.66 + (mCoarse * 0.65 + mMed * 0.35) * 0.098;
      const lum = THREE.MathUtils.clamp(mottle + albedoDelta[idx], 0.64, 0.78);

      ad[p4] = Math.round(lum * 204);
      ad[p4 + 1] = Math.round(lum * 211);
      ad[p4 + 2] = Math.round(lum * 222);
      ad[p4 + 3] = 255;

      const wcX0 = lut6.i0[x];
      const wcX1 = lut6.i1[x];
      const wcSx = lut6.s[x];
      const wc0 = wearCoarse[wcY0 + wcX0] + (wearCoarse[wcY0 + wcX1] - wearCoarse[wcY0 + wcX0]) * wcSx;
      const wc1 = wearCoarse[wcY1 + wcX0] + (wearCoarse[wcY1 + wcX1] - wearCoarse[wcY1 + wcX0]) * wcSx;
      const wCoarse = wc0 + (wc1 - wc0) * wcSy;

      const wmX0 = lut16.i0[x];
      const wmX1 = lut16.i1[x];
      const wmSx = lut16.s[x];
      const wm0 = wearMed[wmY0 + wmX0] + (wearMed[wmY0 + wmX1] - wearMed[wmY0 + wmX0]) * wmSx;
      const wm1 = wearMed[wmY1 + wmX0] + (wearMed[wmY1 + wmX1] - wearMed[wmY1 + wmX0]) * wmSx;
      const wMed = wm0 + (wm1 - wm0) * wmSy;

      const halo = haloExpX[x] * haloY;
      const roughVal = THREE.MathUtils.clamp(
        roughBase + (wCoarse * 0.62 + wMed * 0.38) * roughSpan + halo + roughDelta[idx],
        roughMin,
        roughMax,
      );
      const rByte = Math.round(roughVal * 255);
      rd[p4] = rByte;
      rd[p4 + 1] = rByte;
      rd[p4 + 2] = rByte;
      rd[p4 + 3] = 255;
    }
  }
}

function commitBrushedSteelAlbedoRoughness(
  state: BrushedSteelBuildState,
  buffers: BrushedSteelBakeBuffers,
): void {
  state.albedoTarget.ctx.putImageData(buffers.aImg, 0, 0);
  state.roughTarget.ctx.putImageData(buffers.rImg, 0, 0);
}

function bakeBrushedSteelAlbedoRoughness(state: BrushedSteelBuildState): void {
  const buffers = createBrushedSteelBakeBuffers(state);
  bakeBrushedSteelAlbedoRoughnessBand(state, buffers, 0, state.S);
  commitBrushedSteelAlbedoRoughness(state, buffers);
}

function cacheBrushedSteelCanvases(state: BrushedSteelBuildState): {
  albedoCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
} {
  const albedoCanvas = state.albedoTarget.canvas;
  const roughCanvas = state.roughTarget.canvas;
  const normalCanvas = state.normalTarget.canvas;
  proceduralCanvasCache.set(state.albedoKey, albedoCanvas);
  proceduralCanvasCache.set(state.roughKey, roughCanvas);
  proceduralCanvasCache.set(state.normalKey, normalCanvas);
  return { albedoCanvas, roughCanvas, normalCanvas };
}

function bakeBrushedSteelNormalAndCache(state: BrushedSteelBuildState): {
  albedoCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
} {
  // Fine anisotropic tangent-space brushed normal (dx=0.18, dy=0.50 accentuates X-axis 304 grain without corduroy)
  fillNormalMapFromHeightField(state.normalTarget.ctx, state.S, state.S, state.height, 0.18, 0.50, true);
  return cacheBrushedSteelCanvases(state);
}

function wrapBrushedSteelCanvases(
  albedoCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement,
  isMobile: boolean,
  maxAnisotropy = DEFAULT_MAX_ANISOTROPY,
): BrushedSteelMaps {
  const steelRepeatX = 3.65 * (COUNTER_W / 4.2);
  const steelRepeatY = 3.8 * (COUNTER_D / 0.96);
  const aniso = clampTextureAnisotropy(
    isMobile ? MOBILE_STEEL_ANISOTROPY : DESKTOP_STEEL_ANISOTROPY,
    maxAnisotropy,
  );
  const sharedOpts: CanvasTextureOptions = {
    wrap: true,
    repeatX: steelRepeatX,
    repeatY: steelRepeatY,
    anisotropy: aniso,
    maxAnisotropy,
  };

  return {
    albedoMap: createConfiguredCanvasTexture(albedoCanvas, { ...sharedOpts, isColor: true }),
    roughnessMap: createConfiguredCanvasTexture(roughCanvas, sharedOpts),
    normalMap: createConfiguredCanvasTexture(normalCanvas, sharedOpts),
  };
}

/**
 * Generates a tileable 256x256 (128x128 on mobile) #4 architectural brushed
 * stainless steel map trio (cached per resolution tier):
 * - Fine sub-millimeter directional micro-scratches along X (ZERO low-frequency sine waves)
 * - Deepened satin tonal mottling (0.64..0.78) to prevent specular washout on the left apron
 * - True satin brushed roughness (0.36..0.54 desktop, 0.40..0.57 mobile)
 * - Crisp tangent-space normal map designed for ultra-fine normalScale (0.022..0.036)
 */
function createBrushedSteelMaps(isMobile: boolean): BrushedSteelMaps | null {
  const cached = getCachedBrushedSteelCanvases(isMobile);
  if (cached) {
    return wrapBrushedSteelCanvases(cached.albedoCanvas, cached.roughCanvas, cached.normalCanvas, isMobile);
  }
  const state = prepareBrushedSteelBuildState(isMobile);
  if (!state) return null;
  bakeBrushedSteelAlbedoRoughness(state);
  const baked = bakeBrushedSteelNormalAndCache(state);
  return wrapBrushedSteelCanvases(baked.albedoCanvas, baked.roughCanvas, baked.normalCanvas, isMobile);
}

async function createBrushedSteelMapsAsync(
  isMobile: boolean,
  yieldSlice: () => Promise<void>,
): Promise<BrushedSteelMaps | null> {
  const cached = getCachedBrushedSteelCanvases(isMobile);
  if (cached) {
    return wrapBrushedSteelCanvases(cached.albedoCanvas, cached.roughCanvas, cached.normalCanvas, isMobile);
  }
  const state = initBrushedSteelBuildState(isMobile);
  if (!state) return null;
  await yieldSlice();

  // Pass 1: banded base grain (<= 2 ms per slice even under throttled/urgent promotion)
  const grainBandRows = isMobile ? 64 : 32;
  for (let yStart = 0; yStart < state.S; yStart += grainBandRows) {
    fillBrushedSteelBaseGrainBand(state, yStart, Math.min(state.S, yStart + grainBandRows));
    await yieldSlice();
  }

  // Pass 2 + 3: banded directional scratches + wipe-down hairlines
  const scratchBatch = isMobile ? 275 : 300;
  for (let done = 0; done < state.scratchCount; done += scratchBatch) {
    applyBrushedSteelScratches(state, Math.min(scratchBatch, state.scratchCount - done));
    await yieldSlice();
  }
  applyBrushedSteelWipes(state);
  await yieldSlice();

  // Pass 4: banded albedo + roughness baking (16 rows desktop / 32 mobile -> strictly <= 2 ms/slice)
  const buffers = createBrushedSteelBakeBuffers(state);
  await yieldSlice();
  const bandRows = isMobile ? 32 : 16;
  for (let yStart = 0; yStart < state.S; yStart += bandRows) {
    const yEnd = Math.min(state.S, yStart + bandRows);
    bakeBrushedSteelAlbedoRoughnessBand(state, buffers, yStart, yEnd);
    await yieldSlice();
  }
  state.albedoTarget.ctx.putImageData(buffers.aImg, 0, 0);
  await yieldSlice();
  state.roughTarget.ctx.putImageData(buffers.rImg, 0, 0);
  await yieldSlice();

  // Pass 5: banded tangent-space normal map baking (32 rows desktop / 64 mobile)
  const nImg = state.normalTarget.ctx.createImageData(state.S, state.S);
  const normalBandRows = isMobile ? 64 : 32;
  for (let yStart = 0; yStart < state.S; yStart += normalBandRows) {
    const yEnd = Math.min(state.S, yStart + normalBandRows);
    fillNormalMapBandFromHeightField(
      nImg.data,
      state.S,
      state.S,
      yStart,
      yEnd,
      state.height,
      0.18,
      0.46,
      true,
    );
    await yieldSlice();
  }
  state.normalTarget.ctx.putImageData(nImg, 0, 0);
  const baked = cacheBrushedSteelCanvases(state);
  return wrapBrushedSteelCanvases(baked.albedoCanvas, baked.roughCanvas, baked.normalCanvas, isMobile);
}

interface SubwayTileMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

interface SubwayTileBuildState {
  W: number;
  H: number;
  cols: number;
  rows: number;
  tileW: number;
  tileH: number;
  grout: number;
  resScale: number;
  glazeBarH: number;
  bevel: number;
  albedoKey: string;
  normalKey: string;
  roughKey: string;
  albedoTarget: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  normalTarget: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  roughTarget: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  rand: () => number;
  heightField: Float32Array;
  tileTiltX: Float32Array;
  tileTiltY: Float32Array;
}

function getCachedSubwayTileCanvases(isMobile: boolean): {
  albedoCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
} | null {
  const W = isMobile ? 128 : 256;
  const H = isMobile ? 64 : 128;
  const tier = isMobile ? "m" : "d";
  const albedoCanvas = proceduralCanvasCache.get(`subway-albedo-${tier}`) ?? null;
  const normalCanvas = proceduralCanvasCache.get(`subway-normal-${tier}`) ?? null;
  const roughCanvas = proceduralCanvasCache.get(`subway-rough-${tier}`) ?? null;
  if (
    albedoCanvas &&
    normalCanvas &&
    roughCanvas &&
    albedoCanvas.width === W &&
    albedoCanvas.height === H
  ) {
    return { albedoCanvas, normalCanvas, roughCanvas };
  }
  return null;
}

function initSubwayTileBuildState(isMobile: boolean): SubwayTileBuildState | null {
  const W = isMobile ? 128 : 256;
  const H = isMobile ? 64 : 128;
  const tier = isMobile ? "m" : "d";
  const albedoKey = `subway-albedo-${tier}`;
  const normalKey = `subway-normal-${tier}`;
  const roughKey = `subway-rough-${tier}`;

  const resScale = W / 1024;
  const albedoTarget = makeCanvas(W, H);
  const normalTarget = makeCanvas(W, H);
  const roughTarget = makeCanvas(W, H);
  if (!albedoTarget || !normalTarget || !roughTarget) {
    return null;
  }

  const cols = 8;
  const rows = 8;
  const tileW = W / cols;
  const tileH = H / rows;
  const grout = isMobile ? 1 : 2;
  const rand = createSeededRandom(0x4b495443);

  const aCtx = albedoTarget.ctx;
  const rCtx = roughTarget.ctx;

  // Deep late-night charcoal mortar grout (#05070b) & velvety matte cement roughness (~0.965)
  aCtx.fillStyle = "#05070b";
  aCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = "rgb(246, 246, 246)";
  rCtx.fillRect(0, 0, W, H);

  return {
    W,
    H,
    cols,
    rows,
    tileW,
    tileH,
    grout,
    resScale,
    glazeBarH: Math.max(1.5, Math.round(3.5 * resScale)),
    bevel: Math.max(2.2, 8.6 * resScale),
    albedoKey,
    normalKey,
    roughKey,
    albedoTarget,
    normalTarget,
    roughTarget,
    rand,
    heightField: new Float32Array(W * H),
    tileTiltX: new Float32Array(W * H),
    tileTiltY: new Float32Array(W * H),
  };
}

function fillSubwayTileGroutNoise(state: SubwayTileBuildState, isMobile: boolean): void {
  const { W, H, resScale, albedoTarget, roughTarget, rand, heightField } = state;
  const aCtx = albedoTarget.ctx;
  const rCtx = roughTarget.ctx;
  const groutSpeckles = isMobile ? 90 : 240;
  const speckSz = Math.max(1, 1.2 * resScale);

  drawBatchedRectSpeckles(aCtx, rand, W, H, [
    { fillStyle: "rgba(3, 5, 8, 0.44)", count: groutSpeckles, minSize: speckSz, sizeJitter: 0 },
    { fillStyle: "rgba(28, 36, 48, 0.22)", count: groutSpeckles, minSize: speckSz, sizeJitter: 0 },
  ]);

  const roughSpeckles = isMobile ? 60 : 140;
  drawBatchedRectSpeckles(rCtx, rand, W, H, [
    { fillStyle: "rgb(234, 234, 234)", count: roughSpeckles, minSize: speckSz, sizeJitter: 0 },
    { fillStyle: "rgb(248, 248, 248)", count: roughSpeckles, minSize: speckSz, sizeJitter: 0 },
  ]);

  for (let i = 0; i < heightField.length; i++) {
    heightField[i] = rand() * 0.024;
  }
}

function prepareSubwayTileBuildState(isMobile: boolean): SubwayTileBuildState | null {
  const state = initSubwayTileBuildState(isMobile);
  if (!state) return null;
  fillSubwayTileGroutNoise(state, isMobile);
  return state;
}

function bakeSubwayTileRows(state: SubwayTileBuildState, rowStart: number, rowEnd: number): void {
  const {
    W,
    H,
    cols,
    tileW,
    tileH,
    grout,
    resScale,
    glazeBarH,
    bevel,
    albedoTarget,
    roughTarget,
    rand,
    heightField,
    tileTiltX,
    tileTiltY,
  } = state;
  const aCtx = albedoTarget.ctx;
  const rCtx = roughTarget.ctx;

  for (let row = rowStart; row < rowEnd; row++) {
    const halfOffset = row % 2 === 1 ? tileW * 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const x0 = Math.round(col * tileW + halfOffset);
      const y0 = Math.round(row * tileH);

      const ix0 = x0 + Math.floor(grout * 0.5);
      const iy0 = y0 + Math.floor(grout * 0.5);
      const iw = Math.round(tileW - grout);
      const ih = Math.round(tileH - grout);

      // Soft inner-grout ambient occlusion shadow framing dark mortar joint (filtered cleanly in mipmaps)
      aCtx.strokeStyle = "rgba(2, 4, 7, 0.82)";
      aCtx.lineWidth = Math.max(1, 2.2 * resScale);
      aCtx.strokeRect(ix0 - 0.5, iy0 - 0.5, iw + 1, ih + 1);

      // Architectural kiln-glazed dark obsidian-slate shade variation (#191f2a .. #212835)
      const toneT = rand();
      const baseR = Math.round(25 + toneT * 8 + (rand() - 0.5) * 2);
      const baseG = Math.round(31 + toneT * 9 + (rand() - 0.5) * 2);
      const baseB = Math.round(42 + toneT * 11 + (rand() - 0.5) * 2);
      const grad = aCtx.createLinearGradient(ix0, iy0, ix0, iy0 + ih);
      grad.addColorStop(0, `rgb(${baseR + 8}, ${baseG + 9}, ${baseB + 12})`);
      grad.addColorStop(0.22, `rgb(${baseR + 2}, ${baseG + 3}, ${baseB + 4})`);
      grad.addColorStop(0.55, `rgb(${baseR}, ${baseG}, ${baseB})`);
      grad.addColorStop(1, `rgb(${Math.max(11, baseR - 6)}, ${Math.max(14, baseG - 7)}, ${Math.max(20, baseB - 8)})`);

      aCtx.fillStyle = grad;
      aCtx.fillRect(ix0, iy0, iw, ih);

      // Smooth multi-pixel upper glaze sheen & lower bevel recess (avoids 1px high-frequency moire striping)
      const topGlazeGrad = aCtx.createLinearGradient(ix0, iy0 + 0.5, ix0, iy0 + 0.5 + glazeBarH * 1.75);
      topGlazeGrad.addColorStop(0, "rgba(154, 176, 206, 0.20)");
      topGlazeGrad.addColorStop(1, "rgba(154, 176, 206, 0.0)");
      aCtx.fillStyle = topGlazeGrad;
      aCtx.fillRect(ix0 + 1, iy0 + 1, Math.max(0, iw - 2), glazeBarH * 1.75);
      aCtx.fillStyle = "rgba(3, 5, 9, 0.48)";
      aCtx.fillRect(ix0 + 1, iy0 + ih - glazeBarH - 0.5, Math.max(0, iw - 2), glazeBarH);

      // Balanced kiln-glazed ceramic roughness (~0.12..0.17) with slightly glossier kiln-pooled centers
      // preserves rich glossy reflections while resisting steep grazing aliasing against matte mortar (~0.965)
      const rVal = Math.floor(30 + rand() * 14);
      rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rCtx.fillRect(ix0 + 1, iy0 + 1, Math.max(0, iw - 2), Math.max(0, ih - 2));
      const glazeInset = Math.max(2, Math.round(bevel * 0.45));
      if (iw > glazeInset * 2 + 2 && ih > glazeInset * 2 + 2) {
        const innerR = Math.max(24, rVal - 5);
        rCtx.fillStyle = `rgb(${innerR}, ${innerR}, ${innerR})`;
        rCtx.fillRect(ix0 + glazeInset, iy0 + glazeInset, iw - glazeInset * 2, ih - glazeInset * 2);
      }

      // Per-tile randomized kiln-glaze wave undulation + subtle hand-set micro-normal tilt (±0.022 rad)
      const waveFx1 = (1.5 + rand() * 1.6) * Math.PI;
      const waveFy1 = (1.1 + rand() * 1.3) * Math.PI;
      const wavePhase1 = rand() * Math.PI * 2;
      const wavePhase2 = rand() * Math.PI * 2;
      const waveAmp = 0.032 + rand() * 0.020;
      const microTiltX = (rand() - 0.5) * 0.044;
      const microTiltY = (rand() - 0.5) * 0.044;

      const pxStart = Math.max(0, ix0);
      const pxEnd = Math.min(W, ix0 + iw);
      const pyStart = Math.max(0, iy0);
      const pyEnd = Math.min(H, iy0 + ih);
      const spanX = Math.max(0, pxEnd - pxStart);
      const invIw = 1 / Math.max(1, iw);
      const invIh = 1 / Math.max(1, ih);

      const bxLUT = new Float32Array(spanX);
      const sinU1LUT = new Float32Array(spanX);
      const sinU2LUT = new Float32Array(spanX);
      const cosU2LUT = new Float32Array(spanX);
      for (let k = 0; k < spanX; k++) {
        const px = pxStart + k;
        const dx = Math.min(px - ix0, ix0 + iw - 1 - px);
        bxLUT[k] = Math.min(1, dx / bevel);
        const uNorm = (px - ix0) * invIw;
        sinU1LUT[k] = Math.sin(uNorm * waveFx1 + wavePhase1);
        const u2Arg = uNorm * 2.1 * Math.PI + wavePhase2;
        sinU2LUT[k] = Math.sin(u2Arg);
        cosU2LUT[k] = Math.cos(u2Arg);
      }

      for (let py = pyStart; py < pyEnd; py++) {
        const dy = Math.min(py - iy0, iy0 + ih - 1 - py);
        const by = Math.min(1, dy / bevel);
        const vNorm = (py - iy0) * invIh;
        const cosV = Math.cos(vNorm * waveFy1 + wavePhase2);
        const v2Arg = vNorm * 1.7 * Math.PI;
        const cosV2 = Math.cos(v2Arg);
        const sinV2 = Math.sin(v2Arg);
        const rowOff = py * W;
        for (let k = 0; k < spanX; k++) {
          const edge = Math.min(bxLUT[k], by);
          const smoothEdge = edge * edge * (3 - 2 * edge);
          const crossWave = sinU2LUT[k] * cosV2 - cosU2LUT[k] * sinV2;
          const kilnWave = (sinU1LUT[k] * cosV + 0.45 * crossWave) * waveAmp * smoothEdge;
          const idx = rowOff + pxStart + k;
          heightField[idx] = 0.14 + 0.82 * smoothEdge + kilnWave;
          tileTiltX[idx] = microTiltX * smoothEdge;
          tileTiltY[idx] = microTiltY * smoothEdge;
        }
      }
    }
  }
}

function cacheSubwayTileCanvases(state: SubwayTileBuildState): {
  albedoCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
} {
  const albedoCanvas = state.albedoTarget.canvas;
  const normalCanvas = state.normalTarget.canvas;
  const roughCanvas = state.roughTarget.canvas;
  proceduralCanvasCache.set(state.albedoKey, albedoCanvas);
  proceduralCanvasCache.set(state.normalKey, normalCanvas);
  proceduralCanvasCache.set(state.roughKey, roughCanvas);
  return { albedoCanvas, normalCanvas, roughCanvas };
}

function bakeSubwayTileNormalAndCache(state: SubwayTileBuildState): {
  albedoCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
} {
  // Convert height field + per-tile micro-normal tilt to smooth tangent-space normal map
  fillNormalMapFromHeightField(
    state.normalTarget.ctx,
    state.W,
    state.H,
    state.heightField,
    2.85,
    2.85,
    true,
    state.tileTiltX,
    state.tileTiltY,
  );
  return cacheSubwayTileCanvases(state);
}

function wrapSubwayTileCanvases(
  albedoCanvas: HTMLCanvasElement,
  normalCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  isMobile: boolean,
  maxAnisotropy = DEFAULT_MAX_ANISOTROPY,
): SubwayTileMaps {
  // Proportionally scaled to BACKSPLASH_W x (BACKSPLASH_TOP_Y - COVE_H) -> exact 2:1 subway tile ratio
  const tileRepeatX = 4.6 * (BACKSPLASH_W / 4.2);
  const tileRepeatY = 1.75 * ((BACKSPLASH_TOP_Y - COVE_H) / 0.80);
  const aniso = clampTextureAnisotropy(
    isMobile ? MOBILE_SUBWAY_ANISOTROPY : DESKTOP_SUBWAY_ANISOTROPY,
    maxAnisotropy,
  );
  const sharedOpts: CanvasTextureOptions = {
    wrap: true,
    repeatX: tileRepeatX,
    repeatY: tileRepeatY,
    anisotropy: aniso,
    maxAnisotropy,
  };

  return {
    map: createConfiguredCanvasTexture(albedoCanvas, { ...sharedOpts, isColor: true }),
    normalMap: createConfiguredCanvasTexture(normalCanvas, sharedOpts),
    roughnessMap: createConfiguredCanvasTexture(roughCanvas, sharedOpts),
  };
}

function createSubwayTileMaps(isMobile: boolean): SubwayTileMaps | null {
  const cached = getCachedSubwayTileCanvases(isMobile);
  if (cached) {
    return wrapSubwayTileCanvases(cached.albedoCanvas, cached.normalCanvas, cached.roughCanvas, isMobile);
  }
  const state = prepareSubwayTileBuildState(isMobile);
  if (!state) return null;
  bakeSubwayTileRows(state, 0, state.rows);
  const baked = bakeSubwayTileNormalAndCache(state);
  return wrapSubwayTileCanvases(baked.albedoCanvas, baked.normalCanvas, baked.roughCanvas, isMobile);
}

async function createSubwayTileMapsAsync(
  isMobile: boolean,
  yieldSlice: () => Promise<void>,
): Promise<SubwayTileMaps | null> {
  const cached = getCachedSubwayTileCanvases(isMobile);
  if (cached) {
    return wrapSubwayTileCanvases(cached.albedoCanvas, cached.normalCanvas, cached.roughCanvas, isMobile);
  }
  const state = initSubwayTileBuildState(isMobile);
  if (!state) return null;
  await yieldSlice();

  fillSubwayTileGroutNoise(state, isMobile);
  await yieldSlice();

  // 1 tile row per slice keeps every bake step strictly <= 3 ms even under urgent promotion
  for (let rowStart = 0; rowStart < state.rows; rowStart++) {
    bakeSubwayTileRows(state, rowStart, rowStart + 1);
    await yieldSlice();
  }

  // Banded tangent-space normal map conversion (32 rows per slice)
  const nImg = state.normalTarget.ctx.createImageData(state.W, state.H);
  const normalBandRows = 32;
  for (let yStart = 0; yStart < state.H; yStart += normalBandRows) {
    fillNormalMapBandFromHeightField(
      nImg.data,
      state.W,
      state.H,
      yStart,
      Math.min(state.H, yStart + normalBandRows),
      state.heightField,
      2.55,
      2.55,
      true,
      state.tileTiltX,
      state.tileTiltY,
    );
    await yieldSlice();
  }
  state.normalTarget.ctx.putImageData(nImg, 0, 0);
  const baked = cacheSubwayTileCanvases(state);
  return wrapSubwayTileCanvases(baked.albedoCanvas, baked.normalCanvas, baked.roughCanvas, isMobile);
}

interface WoodBoardBuildState {
  S: number;
  key: string;
  target: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  aImg: ImageData;
  rand: () => number;
  staveCount: number;
  staveH: number;
  staveParams: Array<{
    base: [number, number, number];
    freqY: number;
    warpX: Float32Array;
    fiberX: Float32Array;
  }>;
}

function prepareWoodBoardBuildState(isMobile: boolean): WoodBoardBuildState | null {
  const S = isMobile ? 128 : 256;
  const tier = isMobile ? "m" : "d";
  const key = `walnut-albedo-${tier}`;
  const target = makeCanvas(S, S);
  if (!target) return null;

  const rand = createSeededRandom(0x57414c4e);
  const staveCount = 6;
  const staveH = S / staveCount;
  const walnutPalette: [number, number, number][] = [
    [60, 36, 22],
    [72, 44, 26],
    [66, 40, 24],
    [80, 49, 30],
    [58, 35, 21],
    [76, 46, 28],
  ];

  const staveParams = Array.from({ length: staveCount }, (_, s) => {
    const phaseA = rand() * Math.PI * 2;
    const phaseB = rand() * Math.PI * 2;
    const waveAmp = (4.5 + rand() * 5.0) * (S / 512);
    const warpX = new Float32Array(S);
    const fiberX = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      warpX[x] = Math.sin(u + phaseA) * waveAmp + Math.sin(u * 2.0 + phaseB) * (waveAmp * 0.42);
      fiberX[x] = Math.sin(u * 3.0 + phaseA) * 1.4;
    }
    return {
      base: walnutPalette[s % walnutPalette.length],
      freqY: (0.24 + rand() * 0.14) * (512 / S),
      warpX,
      fiberX,
    };
  });

  return {
    S,
    key,
    target,
    aImg: target.ctx.createImageData(S, S),
    rand,
    staveCount,
    staveH,
    staveParams,
  };
}

function bakeWoodBoardRows(state: WoodBoardBuildState, yStart: number, yEnd: number): void {
  const { S, aImg, rand, staveCount, staveH, staveParams } = state;
  const ad = aImg.data;
  for (let y = yStart; y < yEnd; y++) {
    const staveIdx = Math.min(staveCount - 1, Math.floor(y / staveH));
    const localY = y - staveIdx * staveH;
    const distSeam = Math.min(localY, staveH - 1 - localY);
    const seamDark = distSeam < 1.0 ? 0.84 : 1.0;
    const sp = staveParams[staveIdx];
    const rowOff = y * S;

    for (let x = 0; x < S; x++) {
      const grainCoord = (localY + sp.warpX[x]) * sp.freqY;
      const ring = 0.5 + 0.5 * Math.sin(grainCoord);
      const fineFiber = 0.5 + 0.5 * Math.sin(grainCoord * 3.7 + sp.fiberX[x]);
      const poreDip = rand() < 0.032 ? -0.18 : (rand() - 0.5) * 0.05;

      const grainTone = (ring * 0.68 + fineFiber * 0.32 - 0.5) * 24 + poreDip * 36;
      const cr = THREE.MathUtils.clamp(Math.round((sp.base[0] + grainTone) * seamDark), 54, 94);
      const cg = THREE.MathUtils.clamp(Math.round((sp.base[1] + grainTone * 0.66) * seamDark), 32, 58);
      const cb = THREE.MathUtils.clamp(Math.round((sp.base[2] + grainTone * 0.42) * seamDark), 19, 35);

      const p4 = (rowOff + x) * 4;
      ad[p4] = cr;
      ad[p4 + 1] = cg;
      ad[p4 + 2] = cb;
      ad[p4 + 3] = 255;
    }
  }
}

function wrapWoodBoardCanvas(canvas: HTMLCanvasElement, isMobile: boolean): THREE.CanvasTexture {
  return createConfiguredCanvasTexture(canvas, {
    isColor: true,
    wrap: true,
    anisotropy: isMobile ? 2 : 4,
  });
}

/**
 * Generates a single shared tileable oiled American black walnut wood-board texture
 * (256x256 desktop / 128x128 mobile) reused across the butcher block, recessed juice
 * groove, sculpted tasting spoon, and olivewood salt scoop via calibrated color tints.
 */
function createSharedWoodBoardTexture(isMobile: boolean): THREE.CanvasTexture | null {
  const S = isMobile ? 128 : 256;
  const key = `walnut-albedo-${isMobile ? "m" : "d"}`;
  const existing = proceduralCanvasCache.get(key);
  if (existing && existing.width === S && existing.height === S) {
    return wrapWoodBoardCanvas(existing, isMobile);
  }
  const state = prepareWoodBoardBuildState(isMobile);
  if (!state) return null;
  bakeWoodBoardRows(state, 0, state.S);
  state.target.ctx.putImageData(state.aImg, 0, 0);
  proceduralCanvasCache.set(state.key, state.target.canvas);
  return wrapWoodBoardCanvas(state.target.canvas, isMobile);
}

async function createSharedWoodBoardTextureAsync(
  isMobile: boolean,
  yieldSlice: () => Promise<void>,
): Promise<THREE.CanvasTexture | null> {
  const S = isMobile ? 128 : 256;
  const key = `walnut-albedo-${isMobile ? "m" : "d"}`;
  const existing = proceduralCanvasCache.get(key);
  if (existing && existing.width === S && existing.height === S) {
    return wrapWoodBoardCanvas(existing, isMobile);
  }
  const state = prepareWoodBoardBuildState(isMobile);
  if (!state) return null;
  await yieldSlice();
  const bandRows = isMobile ? 32 : 16;
  for (let yStart = 0; yStart < state.S; yStart += bandRows) {
    bakeWoodBoardRows(state, yStart, Math.min(state.S, yStart + bandRows));
    await yieldSlice();
  }
  state.target.ctx.putImageData(state.aImg, 0, 0);
  proceduralCanvasCache.set(state.key, state.target.canvas);
  return wrapWoodBoardCanvas(state.target.canvas, isMobile);
}

function bakeBasilLeafRows(
  ad: Uint8ClampedArray,
  S: number,
  rand: () => number,
  yStart: number,
  yEnd: number,
): void {
  for (let y = yStart; y < yEnd; y++) {
    const v = 1 - y / (S - 1);
    const rowOff = y * S;
    const baseWidth = Math.sin(Math.pow(THREE.MathUtils.clamp(v, 0, 1), 0.72) * Math.PI);
    const serration =
      v > 0.08 && v < 0.94 ? 1.0 + 0.055 * Math.sin(v * Math.PI * 13.0) * Math.sin(v * Math.PI) : 1.0;
    const halfWidth = 0.455 * baseWidth * serration;
    const sinVPi = Math.sin(v * Math.PI);
    const midribHalfW = 0.022 * (1 - v * 0.72) + 0.004;

    for (let x = 0; x < S; x++) {
      const u = x / (S - 1);
      const ax = Math.abs(u - 0.5);
      const edgeDist = halfWidth - ax;
      if (edgeDist < -0.022) {
        continue;
      }
      const p4 = (rowOff + x) * 4;

      const alpha = THREE.MathUtils.smoothstep(edgeDist, -0.014, 0.016);
      const midrib = Math.exp(-Math.pow(ax / midribHalfW, 2));

      let latVein = 0;
      const relX = halfWidth > 0.01 ? ax / halfWidth : 1;
      const relXPow = Math.pow(relX, 1.35);
      const veinW = Math.max(0.004, 0.012 * (1 - relX * 0.55));
      const invVeinW = 1 / veinW;
      const relAtten = 1 - relX * 0.35;
      for (let k = 0; k < 6; k++) {
        const veinCurveV = 0.12 + k * 0.135 + relXPow * (0.24 - k * 0.018);
        const dv = (v - veinCurveV) * invVeinW;
        const strength = Math.exp(-(dv * dv)) * relAtten;
        if (strength > latVein) {
          latVein = strength;
        }
      }

      const veinMask = Math.min(1, midrib * 0.95 + latVein * 0.72);
      const blister =
        (1 - veinMask) *
        (0.5 + 0.5 * Math.sin(v * 38.0 + relX * 5.0) * Math.cos(ax * 28.0)) *
        Math.min(1, Math.max(0, edgeDist) * 10);

      const gradT = THREE.MathUtils.clamp(0.28 + 0.58 * (1 - relX * 0.75) * sinVPi + blister * 0.22, 0, 1);
      const jitter = (rand() - 0.5) * 6;
      let r = THREE.MathUtils.lerp(31, 49, gradT) + jitter;
      let g = THREE.MathUtils.lerp(90, 124, gradT) + jitter;
      let b = THREE.MathUtils.lerp(34, 44, gradT) + jitter * 0.5;

      r = THREE.MathUtils.lerp(r, 86, veinMask * 0.68);
      g = THREE.MathUtils.lerp(g, 146, veinMask * 0.68);
      b = THREE.MathUtils.lerp(b, 64, veinMask * 0.68);

      const rimDark = THREE.MathUtils.lerp(0.84, 1.0, THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.045));

      ad[p4] = THREE.MathUtils.clamp(Math.round(r * rimDark), 0, 255);
      ad[p4 + 1] = THREE.MathUtils.clamp(Math.round(g * rimDark), 0, 255);
      ad[p4 + 2] = THREE.MathUtils.clamp(Math.round(b * rimDark), 0, 255);
      ad[p4 + 3] = Math.round(alpha * 255);
    }
  }
}

/**
 * Procedural veined Genovese green basil leaf texture (#1f5a22 .. #2f782b, 128x128)
 * with serrated margin silhouette, pale central midrib, curving lateral veins,
 * and baked inter-vein blister shading (single canvas, zero separate normal canvas).
 */
function createBasilLeafTexture(): THREE.CanvasTexture | null {
  const S = 128;
  const existing = proceduralCanvasCache.get("basil-albedo");
  if (existing && existing.width === S && existing.height === S) {
    return createConfiguredCanvasTexture(existing, { isColor: true, anisotropy: 4 });
  }
  const target = makeCanvas(S, S);
  if (!target) return null;
  const rand = createSeededRandom(0x47454e4f);
  const aImg = target.ctx.createImageData(S, S);
  bakeBasilLeafRows(aImg.data, S, rand, 0, S);
  target.ctx.putImageData(aImg, 0, 0);
  proceduralCanvasCache.set("basil-albedo", target.canvas);
  return createConfiguredCanvasTexture(target.canvas, { isColor: true, anisotropy: 4 });
}

async function createBasilLeafTextureAsync(
  yieldSlice: () => Promise<void>,
): Promise<THREE.CanvasTexture | null> {
  const S = 128;
  const existing = proceduralCanvasCache.get("basil-albedo");
  if (existing && existing.width === S && existing.height === S) {
    return createConfiguredCanvasTexture(existing, { isColor: true, anisotropy: 4 });
  }
  const target = makeCanvas(S, S);
  if (!target) return null;
  const rand = createSeededRandom(0x47454e4f);
  const aImg = target.ctx.createImageData(S, S);
  const bandRows = 16;
  for (let yStart = 0; yStart < S; yStart += bandRows) {
    bakeBasilLeafRows(aImg.data, S, rand, yStart, Math.min(S, yStart + bandRows));
    await yieldSlice();
  }
  target.ctx.putImageData(aImg, 0, 0);
  proceduralCanvasCache.set("basil-albedo", target.canvas);
  return createConfiguredCanvasTexture(target.canvas, { isColor: true, anisotropy: 4 });
}

function drawOilLabelPaperPass(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const rand = createSeededRandom(0x45564f4f);

  ctx.fillStyle = "#f4efe4";
  ctx.fillRect(0, 0, W, H);

  // Batched cotton paper fiber flecks
  drawBatchedRectSpeckles(ctx, rand, W, H, [
    { fillStyle: "rgba(196, 184, 162, 0.22)", count: 160, minSize: 1, sizeJitter: 2.5, fixedHeight: 1 },
    { fillStyle: "rgba(255, 253, 248, 0.28)", count: 160, minSize: 1, sizeJitter: 2.5, fixedHeight: 1 },
  ]);

  ctx.fillStyle = "#b99a5b";
  ctx.fillRect(0, 6, W, 1.5);
  ctx.fillRect(0, H - 7.5, W, 1.5);
  ctx.fillStyle = "rgba(185, 154, 91, 0.45)";
  ctx.fillRect(0, 10, W, 1);
  ctx.fillRect(0, H - 11, W, 1);

  const cx = W * 0.5;
  ctx.strokeStyle = "rgba(155, 130, 82, 0.55)";
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - 54, 18, 108, H - 36);
}

function drawOilLabelTypographyPass(ctx: CanvasRenderingContext2D, W: number): void {
  const cx = W * 0.5;

  ctx.save();
  ctx.translate(cx, 33);
  ctx.strokeStyle = "#4d5e38";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-11, 2);
  ctx.quadraticCurveTo(0, -2.5, 11, 2);
  ctx.stroke();
  ctx.fillStyle = "#566b3c";
  for (const sx of [-6, 0, 6]) {
    ctx.beginPath();
    ctx.ellipse(sx, -1, 2.8, 1.3, sx * 0.04, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = "#2b2a26";
  ctx.font = "700 9px sans-serif";
  ctx.fillText("EXTRA VIRGIN", cx, 57);

  ctx.fillStyle = "#4d4739";
  ctx.font = "700 13.5px sans-serif";
  ctx.fillText("OLIVE OIL", cx, 74);

  ctx.fillStyle = "#8a7a5c";
  ctx.font = "400 5.5px sans-serif";
  ctx.fillText("COLD PRESSED · TUSCANY · 500ML", cx, 91);
}

/** Minimalist cream cotton-paper embossed label band for the EVOO bottle (256x128) */
function createOilLabelTexture(): THREE.CanvasTexture | null {
  const W = 256;
  const H = 128;
  const canvas = getOrCreateCachedCanvas("oil-label", W, H, (ctx) => {
    drawOilLabelPaperPass(ctx, W, H);
    drawOilLabelTypographyPass(ctx, W);
  });
  if (!canvas) return null;

  return createConfiguredCanvasTexture(canvas, { isColor: true, anisotropy: 4 });
}

async function createOilLabelTextureAsync(
  yieldSlice: () => Promise<void>,
): Promise<THREE.CanvasTexture | null> {
  const W = 256;
  const H = 128;
  const existing = proceduralCanvasCache.get("oil-label");
  if (existing && existing.width === W && existing.height === H) {
    return createConfiguredCanvasTexture(existing, { isColor: true, anisotropy: 4 });
  }
  const target = makeCanvas(W, H);
  if (!target) return null;
  drawOilLabelPaperPass(target.ctx, W, H);
  await yieldSlice();
  drawOilLabelTypographyPass(target.ctx, W);
  proceduralCanvasCache.set("oil-label", target.canvas);
  return createConfiguredCanvasTexture(target.canvas, { isColor: true, anisotropy: 4 });
}

function drawSmokedStonewareBasePass(aCtx: CanvasRenderingContext2D, S: number, isMobile: boolean): void {
  const grad = aCtx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, "#35312e");
  grad.addColorStop(0.55, "#2a2725");
  grad.addColorStop(0.79, "#24211f");
  grad.addColorStop(0.84, "#4b3e33");
  grad.addColorStop(1, "#43362c");
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, S, S);

  // Batched horizontal turning grooves
  const grooveStep = isMobile ? 3 : 4;
  aCtx.fillStyle = "rgba(18, 16, 15, 0.16)";
  for (let y = 0; y < S; y += grooveStep) {
    aCtx.fillRect(0, y, S, 1);
  }
  aCtx.fillStyle = "rgba(104, 96, 88, 0.09)";
  for (let y = 2; y < S; y += grooveStep) {
    aCtx.fillRect(0, y, S, 1);
  }
}

function drawSmokedStonewareSpecklePass(aCtx: CanvasRenderingContext2D, S: number, isMobile: boolean): void {
  const rand = createSeededRandom(0x534d4f4b);
  drawBatchedRectSpeckles(aCtx, rand, S, S, [
    { fillStyle: "rgba(14, 12, 11, 0.42)", count: isMobile ? 55 : 100, minSize: 0.8, sizeJitter: 1.4 },
    { fillStyle: "rgba(116, 102, 88, 0.24)", count: isMobile ? 32 : 60, minSize: 0.8, sizeJitter: 1.2 },
  ]);
}

/** Artisan dark smoked-stoneware kiln glaze texture for the chef's salt cellar (single 128/64 canvas) */
function createSmokedStonewareTexture(isMobile: boolean): THREE.CanvasTexture | null {
  const S = isMobile ? 64 : 128;
  const tier = isMobile ? "m" : "d";
  const canvas = getOrCreateCachedCanvas(`stoneware-albedo-${tier}`, S, S, (aCtx) => {
    drawSmokedStonewareBasePass(aCtx, S, isMobile);
    drawSmokedStonewareSpecklePass(aCtx, S, isMobile);
  });
  if (!canvas) return null;

  return createConfiguredCanvasTexture(canvas, { isColor: true });
}

async function createSmokedStonewareTextureAsync(
  isMobile: boolean,
  yieldSlice: () => Promise<void>,
): Promise<THREE.CanvasTexture | null> {
  const S = isMobile ? 64 : 128;
  const key = `stoneware-albedo-${isMobile ? "m" : "d"}`;
  const existing = proceduralCanvasCache.get(key);
  if (existing && existing.width === S && existing.height === S) {
    return createConfiguredCanvasTexture(existing, { isColor: true });
  }
  const target = makeCanvas(S, S);
  if (!target) return null;
  drawSmokedStonewareBasePass(target.ctx, S, isMobile);
  await yieldSlice();
  drawSmokedStonewareSpecklePass(target.ctx, S, isMobile);
  proceduralCanvasCache.set(key, target.canvas);
  return createConfiguredCanvasTexture(target.canvas, { isColor: true });
}

function drawChefTowelStripesPass(aCtx: CanvasRenderingContext2D, S: number): void {
  const scale = S / 256;
  aCtx.fillStyle = "#dcd7cc";
  aCtx.fillRect(0, 0, S, S);

  const drawStripe = (xCenter: number, width: number, color: string) => {
    aCtx.fillStyle = color;
    aCtx.fillRect(xCenter - width * 0.5, 0, width, S);
  };
  drawStripe(S * 0.5, 19 * scale, "#102341");
  drawStripe(S * 0.5 - 21 * scale, 8 * scale, "#102341");
  drawStripe(S * 0.5 + 21 * scale, 8 * scale, "#102341");
  drawStripe(S * 0.5 - 32 * scale, Math.max(1, 2 * scale), "#183158");
  drawStripe(S * 0.5 + 32 * scale, Math.max(1, 2 * scale), "#183158");
}

function drawChefTowelWeavePass(aCtx: CanvasRenderingContext2D, S: number, isMobile: boolean): void {
  const rand = createSeededRandom(0x4c494e45);
  const scale = S / 256;

  // Batched linen warp & weft crosshatch
  aCtx.fillStyle = "rgba(255, 252, 245, 0.16)";
  for (let i = 0; i < S; i += 4) {
    aCtx.fillRect(i, 0, 1, S);
    aCtx.fillRect(0, i, S, 1);
  }
  aCtx.fillStyle = "rgba(130, 125, 114, 0.13)";
  for (let i = 2; i < S; i += 4) {
    aCtx.fillRect(i, 0, 1, S);
    aCtx.fillRect(0, i, S, 1);
  }
  drawBatchedRectSpeckles(aCtx, rand, S, S, [
    {
      fillStyle: "rgba(162, 156, 144, 0.15)",
      count: isMobile ? 70 : 140,
      minSize: 6 * scale,
      sizeJitter: 12 * scale,
      fixedHeight: 1,
    },
  ]);
}

/** Authentic French-bistro cotton/linen chef towel (#dcd7cc + bold triple #102341 navy stripes, single canvas) */
function createChefTowelTexture(isMobile: boolean): THREE.CanvasTexture | null {
  const S = isMobile ? 128 : 256;
  const tier = isMobile ? "m" : "d";
  const canvas = getOrCreateCachedCanvas(`towel-albedo-${tier}`, S, S, (aCtx) => {
    drawChefTowelStripesPass(aCtx, S);
    drawChefTowelWeavePass(aCtx, S, isMobile);
  });
  if (!canvas) return null;

  return createConfiguredCanvasTexture(canvas, {
    isColor: true,
    wrap: true,
    anisotropy: isMobile ? 2 : 4,
  });
}

async function createChefTowelTextureAsync(
  isMobile: boolean,
  yieldSlice: () => Promise<void>,
): Promise<THREE.CanvasTexture | null> {
  const S = isMobile ? 128 : 256;
  const key = `towel-albedo-${isMobile ? "m" : "d"}`;
  const existing = proceduralCanvasCache.get(key);
  if (existing && existing.width === S && existing.height === S) {
    return createConfiguredCanvasTexture(existing, {
      isColor: true,
      wrap: true,
      anisotropy: isMobile ? 2 : 4,
    });
  }
  const target = makeCanvas(S, S);
  if (!target) return null;
  drawChefTowelStripesPass(target.ctx, S);
  await yieldSlice();
  drawChefTowelWeavePass(target.ctx, S, isMobile);
  proceduralCanvasCache.set(key, target.canvas);
  return createConfiguredCanvasTexture(target.canvas, {
    isColor: true,
    wrap: true,
    anisotropy: isMobile ? 2 : 4,
  });
}

interface KitchenTicketLine {
  text: string;
  bold: boolean;
}

interface KitchenTicketSpec {
  seed: number;
  header: string;
  accentColor: string;
  lines: ReadonlyArray<KitchenTicketLine>;
  footer: string;
  paperTop: string;
  paperMid: string;
  paperBottom: string;
}

const KITCHEN_TICKET_SPECS: ReadonlyArray<KitchenTicketSpec> = [
  {
    seed: 0x5449434b,
    header: "#104 · GRILL PAN #2",
    accentColor: "#942327",
    lines: [
      { text: "2× RIBEYE", bold: true },
      { text: "   MED-RARE · CHAR", bold: false },
      { text: "1× SEAR DUCK", bold: true },
      { text: "1× CHAR OCTOPUS", bold: true },
      { text: "   NO ALLIUM", bold: false },
      { text: "2× POMMES PUREE", bold: true },
    ],
    footer: "FIRE ON PASS",
    paperTop: "#dfd4bc",
    paperMid: "#d7c8aa",
    paperBottom: "#c4b28e",
  },
  {
    seed: 0x5449434c,
    header: "#105 · FRY VAT #1",
    accentColor: "#9f4d0e",
    lines: [
      { text: "3× TRUFFLE FRITES", bold: true },
      { text: "   EXTRA CRISPY", bold: false },
      { text: "2× TEMPURA COD", bold: true },
      { text: "1× CRISPY SHALLOT", bold: true },
      { text: "   ALLERGY: NUT", bold: false },
      { text: "2× BEIGNETS", bold: true },
    ],
    footer: "DROP · 3 MIN",
    paperTop: "#e3d8c1",
    paperMid: "#daccaf",
    paperBottom: "#c8b693",
  },
  {
    seed: 0x5449434d,
    header: "#106 · EXPO PASS",
    accentColor: "#1d4a4b",
    lines: [
      { text: "TABLE 12 · VIP", bold: true },
      { text: "   COURSE 2 READY", bold: false },
      { text: "2× DRY-AGE STRIP", bold: true },
      { text: "1× HALIBUT CRUDO", bold: true },
      { text: "   SAUCE ON SIDE", bold: false },
      { text: "4× WARM PLATES", bold: true },
    ],
    footer: "PICK UP NOW",
    paperTop: "#ded2b9",
    paperMid: "#d4c5a5",
    paperBottom: "#c1ae88",
  },
];

function drawKitchenTicketPaperPass(
  ctx: CanvasRenderingContext2D,
  slotIndex: number,
  W: number,
  H: number,
  isMobile: boolean,
): void {
  const slotCount = KITCHEN_TICKET_SPECS.length;
  const slotW = W / slotCount;
  const baseW = 256;
  const baseH = 384;
  const scaleX = slotW / baseW;
  const scaleY = H / baseH;
  const spec = KITCHEN_TICKET_SPECS[slotIndex];
  const rand = createSeededRandom(spec.seed);

  ctx.save();
  ctx.beginPath();
  ctx.rect(slotIndex * slotW, 0, slotW, H);
  ctx.clip();
  ctx.translate(slotIndex * slotW, 0);
  ctx.scale(scaleX, scaleY);

  const bg = ctx.createLinearGradient(0, 0, 0, baseH);
  bg.addColorStop(0, spec.paperTop);
  bg.addColorStop(0.58, spec.paperMid);
  bg.addColorStop(1, spec.paperBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, baseW, baseH);

  drawBatchedRectSpeckles(ctx, rand, baseW, baseH, [
    {
      fillStyle: "rgba(116, 96, 68, 0.13)",
      count: isMobile ? 35 : 70,
      minSize: 1.5,
      sizeJitter: 2.5,
      fixedHeight: 1.5,
    },
    {
      fillStyle: "rgba(248, 240, 222, 0.13)",
      count: isMobile ? 35 : 70,
      minSize: 1.5,
      sizeJitter: 2.5,
      fixedHeight: 1.5,
    },
  ]);

  // Subtle recessed overhang & stainless clip shadow tucked across the ticket's top edge
  const railAoGrad = ctx.createLinearGradient(0, 0, 0, 34);
  railAoGrad.addColorStop(0, "rgba(18, 15, 12, 0.42)");
  railAoGrad.addColorStop(0.55, "rgba(18, 15, 12, 0.14)");
  railAoGrad.addColorStop(1, "rgba(18, 15, 12, 0.0)");
  ctx.fillStyle = railAoGrad;
  ctx.fillRect(0, 0, baseW, 34);

  // Subtle bottom edge curl micro-crease warmth/shadow framing
  ctx.strokeStyle = "rgba(92, 74, 52, 0.46)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, baseW - 4, baseH - 4);
  ctx.restore();
}

function drawKitchenTicketInkPass(
  ctx: CanvasRenderingContext2D,
  slotIndex: number,
  W: number,
  H: number,
): void {
  const slotCount = KITCHEN_TICKET_SPECS.length;
  const slotW = W / slotCount;
  const baseW = 256;
  const baseH = 384;
  const scaleX = slotW / baseW;
  const scaleY = H / baseH;
  const spec = KITCHEN_TICKET_SPECS[slotIndex];

  ctx.save();
  ctx.beginPath();
  ctx.rect(slotIndex * slotW, 0, slotW, H);
  ctx.clip();
  ctx.translate(slotIndex * slotW, 0);
  ctx.scale(scaleX, scaleY);

  // Offset clears the protruding stainless spring-pinch clip tongue cleanly
  const railClearOffsetY = 22;
  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(12, 14 + railClearOffsetY, baseW - 24, 8);

  ctx.fillStyle = "#111216";
  ctx.font = "700 29px sans-serif";
  ctx.fillText(spec.header, 11, 53 + railClearOffsetY, baseW - 22);

  ctx.fillStyle = "#111216";
  ctx.fillRect(12, 61 + railClearOffsetY, baseW - 24, 4);
  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(12, 67 + railClearOffsetY, baseW - 24, 2.5);

  for (let i = 0; i < spec.lines.length; i++) {
    const line = spec.lines[i];
    ctx.fillStyle = line.bold ? "#111216" : "#24252a";
    ctx.font = line.bold ? "700 20px sans-serif" : "400 18px sans-serif";
    ctx.fillText(line.text, 11, 94 + railClearOffsetY + i * 33, baseW - 22);
  }

  ctx.fillStyle = "#111216";
  ctx.fillRect(12, 286 + railClearOffsetY, baseW - 24, 4);

  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(12, 297 + railClearOffsetY, baseW - 24, 44);
  ctx.fillStyle = "#ede3cc";
  ctx.font = "700 21px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(spec.footer, baseW * 0.5, 326 + railClearOffsetY, baseW - 36);
  ctx.textAlign = "left";
  ctx.restore();
}

/**
 * Single packed 256x128 (128x64 mobile) buff manila kitchen pass-line ticket atlas
 * containing all 3 distinct culinary order chits side-by-side at exact 2:3 aspect ratio
 * (replaces 3 separate 256x384 canvases and 3 separate materials with 1 shared atlas).
 */
function createKitchenTicketAtlasTexture(isMobile: boolean): THREE.CanvasTexture | null {
  const W = isMobile ? 128 : 256;
  const H = isMobile ? 64 : 128;
  const tier = isMobile ? "m" : "d";
  const canvas = getOrCreateCachedCanvas(`ticket-atlas-${tier}`, W, H, (ctx) => {
    for (let s = 0; s < KITCHEN_TICKET_SPECS.length; s++) {
      drawKitchenTicketPaperPass(ctx, s, W, H, isMobile);
      drawKitchenTicketInkPass(ctx, s, W, H);
    }
  });
  if (!canvas) return null;

  return createConfiguredCanvasTexture(canvas, { isColor: true, anisotropy: isMobile ? 2 : 8 });
}

async function createKitchenTicketAtlasTextureAsync(
  isMobile: boolean,
  yieldSlice: () => Promise<void>,
): Promise<THREE.CanvasTexture | null> {
  const W = isMobile ? 128 : 256;
  const H = isMobile ? 64 : 128;
  const key = `ticket-atlas-${isMobile ? "m" : "d"}`;
  const existing = proceduralCanvasCache.get(key);
  if (existing && existing.width === W && existing.height === H) {
    return createConfiguredCanvasTexture(existing, { isColor: true, anisotropy: isMobile ? 2 : 8 });
  }
  const target = makeCanvas(W, H);
  if (!target) return null;

  // Split paper grain and thermal typography passes per slot so every slice stays strictly <= 4 ms
  for (let s = 0; s < KITCHEN_TICKET_SPECS.length; s++) {
    drawKitchenTicketPaperPass(target.ctx, s, W, H, isMobile);
    await yieldSlice();
    drawKitchenTicketInkPass(target.ctx, s, W, H);
    await yieldSlice();
  }
  proceduralCanvasCache.set(key, target.canvas);
  return createConfiguredCanvasTexture(target.canvas, { isColor: true, anisotropy: isMobile ? 2 : 8 });
}

/**
 * Tactile hanging paper order ticket geometry anchored at the top stainless clip grip (y = 0 -> -height):
 * - Smooth 6x12 tessellation catches grazing overhead & rising firelight cleanly across curved paper
 * - Subtle top pinch-grip dimple where the stainless spring fastener clamps the top center margin
 * - Natural outward lower-edge paper curl + asymmetric corner lift so each order chit feels physical
 */
function createHangingTicketGeometry(
  width: number,
  height: number,
  curl = 0.0092,
  uMin = 0,
  uMax = 1,
  cornerTwist = 0.0018,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 6, 12);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const halfW = Math.max(width * 0.5, 0.001);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const xNorm = THREE.MathUtils.clamp(px / halfW, -1, 1); // -1..+1 across ticket width
    const py = pos.getY(i) - height * 0.5; // shift top edge cleanly to y = 0
    const t = Math.min(1, Math.max(0, -py / height)); // 0 = top clip grip, 1 = bottom paper edge

    // Top clip pinch-in near center-top (t = 0..0.16) gives realistic fastener tension
    const clipPinch =
      -0.00075 * Math.exp(-xNorm * xNorm * 5.2) * Math.sin(Math.min(1, t / 0.18) * Math.PI);

    // Gentle mid-sheet drape + graceful outward lower-edge paper curl (local +Z -> world -Z toward counter)
    const gentleBow = Math.pow(t, 1.55) * curl * 0.28;
    const bottomCurl = Math.pow(THREE.MathUtils.smoothstep(t, 0.34, 1.0), 1.85) * curl * 0.72;

    // Subtle organic corner lift & cross-grain cup along lower paper edge
    const crossCup = (0.35 + 0.65 * xNorm * xNorm) * Math.pow(t, 2.35) * curl * 0.16;
    const twistLift = xNorm * Math.pow(t, 2.1) * cornerTwist;

    // Micro vertical foreshortening from curling outward keeps edge length physically truthful
    const curlPullY = Math.pow(THREE.MathUtils.smoothstep(t, 0.52, 1.0), 2.0) * curl * 0.16;

    pos.setY(i, py + curlPullY);
    pos.setZ(i, clipPinch + gentleBow + bottomCurl + crossCup + twistLift);
    if (uv) {
      uv.setX(i, THREE.MathUtils.lerp(uMin, uMax, uv.getX(i)));
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Custom Shaders: Consolidated Soft Shadow, Wash, Firelight Bounce, Specular
// Surface & Thermal Ring Shaders (5 lean GLSL programs total for fast D3D11 link)
// ---------------------------------------------------------------------------
const SIMPLE_UV_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WORLD_POS_UV_VERTEX = /* glsl */ `
varying vec3 vWorldPos;
varying vec2 vLocalUv;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vLocalUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Unified soft architectural shadow & contact-AO shader (replaces 5 separate GLSL programs):
//   uMode = 0: radial prop contact AO        (uParams.x = inner radius)
//   uMode = 1: rounded-rect prop contact AO  (uParams.x = inner half-size)
//   uMode = 2: cabinet toe-kick base AO
//   uMode = 3: curled paper ticket drop shadow
//   uMode = 4: top-anchored vertical wall drop shadow (uParams = topRamp, expDecay, fadeStart, xEdge)
const UNIFIED_SOFT_SHADOW_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uMode;
uniform vec4 uParams;

varying vec2 vUv;

void main() {
  if (uOpacity <= 0.002) discard;

  float a = 0.0;
  if (uMode < 1.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float inner = uParams.x;
    float dist;
    float edgeMask;
    if (uMode < 0.5) {
      float r = length(p);
      dist = r - inner;
      edgeMask = smoothstep(1.0, 0.62, r);
    } else {
      vec2 halfBox = vec2(inner, inner * 0.94);
      vec2 q = abs(p) - halfBox;
      dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      edgeMask = smoothstep(1.0, 0.68, max(abs(p.x), abs(p.y)));
    }
    float core = 1.0 - smoothstep(-0.05, 0.14, dist);
    float penumbra = exp(-max(dist, 0.0) * max(dist, 0.0) * 16.0) * 0.58;
    a = clamp((core * 0.85 + penumbra * 0.42) * edgeMask * uOpacity, 0.0, 1.0);
  } else if (uMode < 2.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    vec2 halfBox = vec2(0.72, 0.62);
    vec2 q = abs(p) - halfBox;
    float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float core = 1.0 - smoothstep(-0.04, 0.18, dist);
    float penumbra = exp(-max(dist, 0.0) * max(dist, 0.0) * 8.5) * 0.55;
    float edgeMask = smoothstep(1.0, 0.55, max(abs(p.x), abs(p.y)));
    a = clamp((core * 0.72 + penumbra * 0.48) * edgeMask * uOpacity, 0.0, 1.0);
  } else if (uMode < 3.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float curlT = 1.0 - vUv.y;
    float softness = mix(0.14, 0.24, curlT);
    vec2 halfBox = vec2(0.76, 0.80);
    vec2 q = abs(p) - halfBox;
    float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float core = 1.0 - smoothstep(-0.04, softness, dist);
    float penumbra = exp(-max(dist, 0.0) * max(dist, 0.0) * mix(22.0, 11.0, curlT)) * 0.55;
    float edgeMask = smoothstep(1.0, 0.72, max(abs(p.x), abs(p.y)));
    float verticalWeight = mix(0.72, 1.0, curlT);
    a = clamp((core * 0.78 + penumbra * 0.42) * edgeMask * verticalWeight * uOpacity, 0.0, 1.0);
  } else {
    float d = 1.0 - vUv.y;
    float topTight = smoothstep(0.0, uParams.x, d) * exp(-d * uParams.y);
    float bottomFade = 1.0 - smoothstep(uParams.z, 1.0, d);
    float xMask = smoothstep(0.0, uParams.w, vUv.x) * smoothstep(0.0, uParams.w, 1.0 - vUv.x);
    a = clamp(topTight * bottomFade * xMask * uOpacity, 0.0, 1.0);
  }

  if (a <= 0.002) discard;
  gl_FragColor = vec4(uColor, a);
}
`;

// Unified soft architectural light wash shader:
//   uMode = 0: induction zone forward surface wash
//   uMode = 1: under-shelf cool-neutral 4200K backsplash task glow
//   uMode = 2: range-hood countertop cool-neutral twin task pool (screen-left attenuated)
//   uMode = 3: range-hood dual-cone 4200K backsplash rake
const UNIFIED_SOFT_WASH_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uOpacity;
uniform float uMode;

varying vec2 vUv;

float sq(float x) {
  return x * x;
}

void main() {
  if (uOpacity <= 0.002) discard;

  vec3 col = uColor;
  float a = 0.0;

  if (uMode < 0.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float xFall = exp(-p.x * p.x * 2.5) * (1.0 - smoothstep(0.64, 1.0, abs(p.x)));
    float fwd = vUv.y;
    float zFall = smoothstep(0.0, 0.16, fwd) * exp(-fwd * 3.6) * (1.0 - smoothstep(0.75, 1.0, fwd));
    a = clamp(xFall * zFall * uOpacity, 0.0, 1.0);
  } else if (uMode < 1.5) {
    float d = 1.0 - vUv.y;
    float vFall = smoothstep(0.0, 0.04, d) * exp(-d * 4.2) * (1.0 - smoothstep(0.82, 1.0, d));
    float xEdge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(0.0, 0.12, 1.0 - vUv.x);
    col = mix(uColor, uCoreColor, exp(-d * 6.0) * 0.45);
    a = clamp(vFall * xEdge * uOpacity, 0.0, 1.0);
  } else if (uMode < 2.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float coneL = exp(-(sq((p.x + 0.36) * 1.95) + sq((p.y - 0.08) * 1.85)));
    float coneR = exp(-(sq((p.x - 0.36) * 1.95) + sq((p.y - 0.08) * 1.85)));
    float bridge = exp(-(sq(p.x * 1.35) + sq((p.y - 0.06) * 1.95))) * 0.36;
    float edgeMask = smoothstep(1.0, 0.62, max(abs(p.x), abs(p.y)));
    // Gently suppress +X (screen-left) half so left brushed stainless never clips toward white (SPEC §3.8)
    float leftSuppress = mix(1.0, 0.36, smoothstep(0.10, 0.85, p.x));
    float energy = (coneL + coneR + bridge) * edgeMask * leftSuppress;
    col = mix(uColor, uCoreColor, clamp(energy * 0.52, 0.0, 1.0));
    a = clamp(energy * uOpacity, 0.0, 0.15);
  } else {
    float d = max(1.0 - vUv.y, 0.0);
    float vFall = smoothstep(0.0, 0.055, d) * exp(-d * 1.98) * (1.0 - smoothstep(0.86, 1.0, d));
    float coneRadius = mix(0.082, 0.270, pow(max(d, 1e-4), 0.82));
    float dl = (vUv.x - 0.255) / coneRadius;
    float dr = (vUv.x - 0.745) / coneRadius;
    float coneL = exp(-dl * dl * 2.00);
    float coneR = exp(-dr * dr * 2.00);
    float dualCones = clamp(coneL + coneR, 0.0, 1.06);
    float hotScallop = (exp(-dl * dl * 4.8) + exp(-dr * dr * 4.8)) * exp(-d * 4.2);
    float ambientFill = 0.20 * exp(-d * 2.3);
    float edgeMask = smoothstep(0.0, 0.11, vUv.x) * smoothstep(0.0, 0.11, 1.0 - vUv.x);
    col = mix(uColor, uCoreColor, clamp(hotScallop * 0.66 + dualCones * 0.30, 0.0, 1.0));
    a = clamp((vFall * (ambientFill + 0.76 * dualCones) + hotScallop * 0.26) * edgeMask * uOpacity, 0.0, 0.40);
  }

  if (a <= 0.002) discard;
  gl_FragColor = vec4(col, a);
}
`;

// Unified warm firelight bounce shader (replaces 2 separate GLSL programs):
//   uBounceMode = 0.0: beveled obsidian-slate subway tile & sanitary cove firelight bounce
//   uBounceMode = 1.0: brushed stainless countertop skillet-apron firelight bounce
//   uBounceMode = 2.0: overhead stainless exhaust hood front visor lip firelight catchline
const UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uOpacity;
uniform float uTime;
uniform float uCoolProgress;
uniform float uBounceMode;
uniform vec2 uTilePitch;
uniform float uTileOriginX;
uniform float uCoveHeight;

varying vec3 vWorldPos;
varying vec2 vLocalUv;

float sq(float x) {
  return x * x;
}

void main() {
  // Compute continuous world-space tile derivative widths in strictly uniform control flow
  // before any conditional branch or discard (prevents ANGLE HLSL X3595 & row-stagger spikes)
  float fwX = min((fwidth(vWorldPos.x) / max(uTilePitch.x, 0.001)) * 1.15, 0.24);
  float fwY = min((fwidth(vWorldPos.y) / max(uTilePitch.y, 0.001)) * 1.15, 0.24);

  float cool = clamp(uCoolProgress, 0.0, 1.0);
  float thermalShutoff = 1.0 - smoothstep(0.84, 0.995, cool);
  float effOpacity = uOpacity * thermalShutoff;
  if (effOpacity <= 0.002) discard;

  float shimmerDamp = mix(1.0, 0.18, cool);

  if (uBounceMode < 0.5) {
    // Dynamic flickering flame sway + rising warm heat shimmer across dark glazed subway tiles & splash lip
    float sway = (sin(uTime * 5.6 + vLocalUv.y * 4.8) * 0.022 + sin(uTime * 11.4 - vLocalUv.y * 7.2) * 0.008) * shimmerDamp;
    float spreadScale = mix(1.0, 1.24, cool);
    vec2 delta = vec2((vLocalUv.x - 0.5 + sway) * 1.62 * spreadScale, (vLocalUv.y - 0.38) * 1.44 * spreadScale);
    float r2 = dot(delta, delta);
    float core = exp(-r2 * 4.0);
    float midGlow = exp(-r2 * 1.48) * 0.64;
    float wideWash = exp(-r2 * 0.66) * 0.30;

    float lickSpeed = mix(1.0, 0.35, cool);
    float lick = 1.0 - 0.13 * shimmerDamp
      + 0.13 * shimmerDamp * sin(uTime * 9.8 * lickSpeed + vLocalUv.x * 14.0 - vLocalUv.y * 9.5)
      * cos(uTime * 6.3 * lickSpeed - vLocalUv.x * 7.5 + vLocalUv.y * 5.0);

    // Beveled dark subway tile running-bond grazing firelight glints (above hygienic stainless cove)
    float aboveCove = smoothstep(uCoveHeight - 0.003, uCoveHeight + 0.005, vWorldPos.y);
    float tileY = max(0.0, (vWorldPos.y - uCoveHeight) / max(uTilePitch.y, 0.001));
    float tileRow = floor(tileY);
    float tileV = fract(tileY);
    float rowStagger = (1.0 - mod(tileRow, 2.0)) * 0.5;
    float tileX = ((-vWorldPos.x + uTileOriginX) / max(uTilePitch.x, 0.001)) + rowStagger;
    float tileCol = floor(tileX);
    float tileU = fract(tileX);

    // Keep dark matte mortar grout lines quiet & derivative-antialiased so firelight gleams crisply
    // on glazed ceramic faces near center while smoothly calming steep grazing / far-left bevel shimmer
    vec3 viewVec = normalize(cameraPosition - vWorldPos);
    float wallNdotV = clamp(abs(viewVec.z), 0.0, 1.0);
    float grazingAA = 1.0 - smoothstep(0.24, 0.62, wallNdotV);
    float obliqueLeftAA = smoothstep(0.55, 1.55, vWorldPos.x);
    float bevelAtten = 1.0 - clamp(grazingAA * 0.84 + obliqueLeftAA * 0.52, 0.0, 0.94);

    float groutX = smoothstep(0.014, 0.054 + fwX, tileU) * smoothstep(0.014, 0.054 + fwX, 1.0 - tileU);
    float groutY = smoothstep(0.025, 0.090 + fwY, tileV) * smoothstep(0.025, 0.090 + fwY, 1.0 - tileV);
    float groutMask = mix(groutX * groutY, 0.72, (1.0 - bevelAtten) * 0.55);

    float bottomBevel = exp(-sq((tileV - 0.095) / 0.070));
    float topBevel = exp(-sq((tileV - 0.905) / 0.068)) * 0.30;
    float fireFacingSide = vWorldPos.x >= 0.0 ? (1.0 - tileU) : tileU;
    float sideBevel = exp(-sq((fireFacingSide - 0.065) / 0.048)) * smoothstep(0.04, 0.40, abs(vWorldPos.x));

    float tileHash = fract(sin(tileRow * 127.1 + tileCol * 311.7) * 43758.5453);
    float tileTiltVar = mix(1.0, 0.82 + 0.38 * tileHash, bevelAtten);
    float glazeBelly = 0.90 + 0.14 * sin(tileU * 3.14159265) * sin(tileV * 3.14159265);
    float bevelGrazing = (bottomBevel * 0.94 + topBevel + sideBevel * 0.66) * groutMask * tileTiltVar * bevelAtten;
    float rawTileMod = mix(0.03, 0.92 * tileTiltVar * glazeBelly + bevelGrazing, groutMask);
    float tileSurfaceMod = mix(0.56, rawTileMod, bevelAtten);

    float xFireProx = exp(-sq((vWorldPos.x + sway * 1.4) / 0.56));
    float xWideProx = exp(-sq((vWorldPos.x + sway * 1.4) / 0.92));
    float splashLipRibbon = exp(-sq((vWorldPos.y - uCoveHeight) / 0.0075)) * xFireProx * 0.64;
    float coveRiseBand = (1.0 - aboveCove) * smoothstep(0.0, 0.016, vWorldPos.y)
      * (0.42 + 0.58 * exp(-sq((vWorldPos.y - 0.022) / 0.026))) * xWideProx * 0.44;
    float coveBrushGrain = 0.88 + 0.12 * sin(vWorldPos.y * 560.0 + vWorldPos.x * 11.0);
    float stainlessSplashCatch = (splashLipRibbon + coveRiseBand) * coveBrushGrain;

    float edgeX = smoothstep(0.0, 0.18, vLocalUv.x) * smoothstep(0.0, 0.18, 1.0 - vLocalUv.x);
    float edgeY = smoothstep(0.0, 0.05, vLocalUv.y) * smoothstep(0.0, 0.24, 1.0 - vLocalUv.y);

    float tileEnergy = (core * 0.70 + midGlow * 0.50 + wideWash * 0.30) * tileSurfaceMod * aboveCove;
    float totalEnergy = (tileEnergy + stainlessSplashCatch) * edgeX * edgeY * lick;

    vec3 activeCol = mix(
      uColor,
      uCoreColor,
      clamp(core * 0.52 + bevelGrazing * 0.40 + splashLipRibbon * 0.68, 0.0, 1.0)
    );
    vec3 cooledCol = mix(vec3(0.40, 0.08, 0.018), vec3(0.58, 0.14, 0.032), clamp(core * 0.55 + splashLipRibbon * 0.35, 0.0, 1.0));
    vec3 col = mix(activeCol, cooledCol, smoothstep(0.0, 1.0, cool));

    float a = clamp(totalEnergy * effOpacity, 0.0, 0.52);
    if (a <= 0.002) discard;
    gl_FragColor = vec4(col, a);
    return;
  }

  if (uBounceMode > 1.5) {
    // Overhead commercial exhaust hood front stainless capture-lip firelight catchline
    float sway = (sin(uTime * 6.4) * 0.045 + cos(uTime * 11.2) * 0.018) * shimmerDamp;
    float xDist = vWorldPos.x + sway;
    float centerBand = exp(-sq(xDist / 0.35));
    float wideBand = exp(-sq(xDist / 0.64)) * 0.36;
    float lipRibbon = exp(-sq((vLocalUv.y - 0.46) / 0.24));
    float brushGrain = 0.87 + 0.09 * sin(vWorldPos.x * 420.0) + 0.04 * cos(vWorldPos.x * 890.0 + vLocalUv.y * 12.0);
    float flicker = 1.0 - 0.14 * shimmerDamp
      + 0.14 * shimmerDamp * sin(uTime * 10.2 + vWorldPos.x * 8.5) * cos(uTime * 7.1 - vWorldPos.x * 5.2);
    float edgeX = smoothstep(0.0, 0.14, vLocalUv.x) * smoothstep(0.0, 0.14, 1.0 - vLocalUv.x);
    float edgeY = smoothstep(0.0, 0.18, vLocalUv.y) * smoothstep(0.0, 0.22, 1.0 - vLocalUv.y);

    float energy = (centerBand + wideBand) * lipRibbon * brushGrain * edgeX * edgeY * flicker;
    vec3 activeCol = mix(uColor, uCoreColor, clamp(centerBand * 0.66 + lipRibbon * 0.24, 0.0, 1.0));
    vec3 cooledCol = mix(vec3(0.36, 0.075, 0.015), vec3(0.54, 0.125, 0.028), clamp(centerBand * 0.55, 0.0, 1.0));
    vec3 col = mix(activeCol, cooledCol, smoothstep(0.0, 1.0, cool));

    float a = clamp(energy * effOpacity, 0.0, 0.44);
    if (a <= 0.002) discard;
    gl_FragColor = vec4(col, a);
    return;
  }

  float pullIn = mix(1.0, 1.42, cool);
  float swayX = sin(uTime * 6.1) * 0.018 * shimmerDamp;
  float swayY = cos(uTime * 7.7) * 0.014 * shimmerDamp;
  vec2 p = vec2((vLocalUv.x - 0.5 + swayX) * 2.25 * pullIn, (vLocalUv.y - 0.44 + swayY) * 2.05 * pullIn);
  float r2 = dot(p, p);

  float brushGrain = 0.84
    + 0.095 * sin(vWorldPos.z * 360.0 + sin(vWorldPos.x * 15.5) * 1.3)
    + 0.045 * sin(vWorldPos.z * 820.0 - vWorldPos.x * 9.0)
    + 0.020 * cos(vWorldPos.z * 1440.0 + vWorldPos.x * 6.0);
  float leftAtten = mix(1.0, 0.22, smoothstep(0.16, 0.82, vWorldPos.x));

  float anisoStreak = exp(-(p.x * p.x * 2.25 + p.y * p.y * 7.8)) * 0.28;
  float corePool = exp(-r2 * 3.6) * 0.50;
  float outerBloom = exp(-r2 * 1.60) * 0.16;

  float flicker = 1.0 - 0.10 * shimmerDamp
    + 0.10 * shimmerDamp * sin(uTime * 11.2 + vLocalUv.x * 10.0) * cos(uTime * 8.4 + vLocalUv.y * 8.0);
  float edgeX = smoothstep(0.0, 0.20, vLocalUv.x) * smoothstep(0.0, 0.20, 1.0 - vLocalUv.x);
  float edgeY = smoothstep(0.0, 0.20, vLocalUv.y) * smoothstep(0.0, 0.20, 1.0 - vLocalUv.y);

  vec3 activeCol = mix(uColor, uCoreColor, clamp(corePool * 0.62 + anisoStreak * 0.34, 0.0, 1.0));
  vec3 cooledCol = mix(vec3(0.42, 0.085, 0.018), vec3(0.62, 0.15, 0.032), clamp(corePool * 0.55, 0.0, 1.0));
  vec3 col = mix(activeCol, cooledCol, smoothstep(0.0, 1.0, cool));
  float a = clamp((corePool + anisoStreak + outerBloom) * brushGrain * leftAtten * edgeX * edgeY * flicker * effOpacity, 0.0, 0.185);
  if (a <= 0.002) discard;

  gl_FragColor = vec4(col, a);
}
`;

const INDUCTION_THERMAL_RING_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uActiveHeat;
uniform float uCoolProgress;
uniform float uResidualEmber;

varying vec2 vUv;

float sq(float x) {
  return x * x;
}

void main() {
  if (uOpacity <= 0.002) discard;

  float cool = clamp(uCoolProgress, 0.0, 1.0);
  // Strict 68 C smothered ceramic shutoff: guarantees zero lingering orange ring wash at cool = 1.0
  float coolGate = 1.0 - smoothstep(0.84, 0.995, cool);
  if (coolGate <= 0.001) discard;

  float activeGate = 1.0 - smoothstep(0.0, 0.66, cool);
  float activeHeat = clamp(uActiveHeat, 0.0, 1.2) * activeGate;
  float residualEmber = clamp(uResidualEmber, 0.0, 1.0) * coolGate;
  if (activeHeat <= 0.002 && residualEmber <= 0.002) discard;

  // Metric coordinates over the recessed 0.388 x 0.348 m Schott Ceran ceramic glass
  // (Ø 0.24 m active induction coil zone = 0.12 m radius around skillet base)
  vec2 localM = (vUv - 0.5) * vec2(0.388, 0.348);
  float rM = length(localM);
  float ang = atan(localM.y, localM.x);

  // Outer Schott Ceran glass cools faster than the insulated skillet-contact coil ring (482°C -> 68°C dark ceramic)
  float coreSigma = mix(0.0108, 0.0068, cool);
  float haloSigma = mix(0.025, 0.0125, cool);
  float ringCore = exp(-sq((rM - 0.112) / coreSigma));
  float innerContact = exp(-sq((rM - 0.097) / mix(0.0075, 0.0052, cool))) * mix(0.36, 0.18, cool);
  float ringHalo = exp(-sq((rM - 0.109) / haloSigma)) * mix(0.46, 0.20, cool);
  float innerCut = smoothstep(0.079, 0.094, rM);
  float outerCut = 1.0 - smoothstep(mix(0.137, 0.123, cool), mix(0.159, 0.138, cool), rM);
  float touchClear = 1.0 - smoothstep(0.76, 0.87, vUv.y);
  float geomMask = innerCut * outerCut * touchClear;
  if (geomMask <= 0.002) discard;

  // Realistic commercial induction coil thermal pulse while active (482°C) + convective shimmer calming cleanly to 68°C
  float pulseFade = 1.0 - smoothstep(0.0, 0.72, cool);
  float activePulse = 1.0 + (0.075 * sin(uTime * 2.70) + 0.032 * sin(uTime * 6.05 + 0.85)) * pulseFade;
  float shimmerSpeed = mix(6.0, 1.15, cool);
  float shimmerWave = sin(ang * 5.0 + uTime * shimmerSpeed - rM * 62.0)
    * cos(ang * 3.0 - uTime * (shimmerSpeed * 0.72) + rM * 44.0);
  float shimmerMod = 1.0 + shimmerWave * mix(0.18, 0.025, cool);
  float shimmerBand = exp(-sq((rM - 0.117) / 0.017)) * (0.5 + 0.5 * shimmerWave);

  // Physical blackbody cool-down tint: incandescent flame-orange (482°C) -> cherry-red -> dull ember -> dark Schott Ceran
  vec3 hotCoreCol = mix(vec3(0.95, 0.22, 0.032), vec3(1.0, 0.45, 0.105), clamp(ringCore * 0.74 + innerContact * 0.22, 0.0, 1.0));
  vec3 midCoolCol = mix(vec3(0.70, 0.105, 0.018), vec3(0.86, 0.21, 0.040), ringCore * 0.56);
  vec3 activeCol = mix(hotCoreCol, midCoolCol, smoothstep(0.0, 0.62, cool));

  vec3 warmEmberCol = mix(vec3(0.52, 0.080, 0.015), vec3(0.74, 0.155, 0.032), ringCore * 0.48);
  vec3 darkEmberCol = mix(vec3(0.20, 0.024, 0.005), vec3(0.34, 0.048, 0.010), ringCore * 0.38);
  vec3 emberCol = mix(warmEmberCol, darkEmberCol, smoothstep(0.16, 0.92, cool));

  float emberBreath = 0.94 + 0.06 * sin(uTime * mix(2.0, 0.95, cool));

  vec3 activeRgb = activeCol * (ringCore * 0.80 + innerContact * 0.32 + ringHalo * 0.42 + shimmerBand * 0.16)
    * activePulse * shimmerMod * activeHeat * 0.43;
  vec3 emberRgb = emberCol * (ringCore * 0.54 + innerContact * 0.18 + ringHalo * 0.24 + shimmerBand * 0.04)
    * emberBreath * residualEmber * 0.23;

  vec3 finalCol = (activeRgb + emberRgb) * geomMask;
  float peak = max(finalCol.r, max(finalCol.g, finalCol.b));
  if (peak * uOpacity <= 0.002) discard;

  gl_FragColor = vec4(finalCol, uOpacity);
}
`;

// Unified zero-pass specular surface & under-hood reflection shader (replaces 2 separate GLSL programs):
//   uSurfaceMode = 0.0: Schott Ceran black ceramic induction glass sheen (desktop + mobile)
//   uSurfaceMode = 1.0: Brushed #4 stainless countertop specular & cool-neutral under-hood reflection (desktop only)
const UNIFIED_SPECULAR_SURFACE_FRAGMENT = /* glsl */ `
uniform float uSurfaceMode;
uniform float uOpacity;
uniform float uTime;
uniform float uRobotZ;
uniform float uFireIntensity;
uniform float uCoolProgress;
uniform float uBezelHeat;
uniform vec3 uFireDirection;
uniform vec3 uFireOrigin;
uniform vec2 uInductionCenter;
uniform vec2 uInductionHalfSize;
uniform vec3 uSteelTint;
uniform vec3 uHoodCoolTint;
uniform vec3 uFireColor;
uniform vec3 uFireCoreColor;

varying vec3 vWorldPos;
varying vec2 vLocalUv;

float sq(float x) {
  return x * x;
}

void main() {
  if (uOpacity <= 0.002) discard;

  float cool = clamp(uCoolProgress, 0.0, 1.0);
  float thermalShutoff = 1.0 - smoothstep(0.84, 0.995, cool);
  float shimmerDamp = mix(1.0, 0.20, cool);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(V.y, 0.0, 1.0);

  if (uSurfaceMode < 0.5) {
    // Schott Ceran black ceramic-glass Fresnel sheen + cool-neutral 4200K overhead under-hood reflection
    float fresnel = mix(0.055, 0.25, pow(max(1.0 - ndv, 0.0), 2.30));

    float hoodSpecL = exp(-(sq((vLocalUv.x - 0.24) * 3.7) + sq((vLocalUv.y - 0.68) * 3.1)));
    float hoodSpecR = exp(-(sq((vLocalUv.x - 0.76) * 3.7) + sq((vLocalUv.y - 0.68) * 3.1)));
    float diagonalGlint = exp(-sq(((vLocalUv.x - 0.5) * 0.9 + (vLocalUv.y - 0.5) * 0.65 - 0.06) * 4.8)) * 0.14;

    float sway = sin(uTime * mix(6.8, 2.2, cool) + vLocalUv.y * 5.0) * 0.025 * shimmerDamp;
    vec2 fireP = vec2((vLocalUv.x - 0.5 + sway) * 2.25, (vLocalUv.y - 0.50) * 2.15);
    float fireR2 = dot(fireP, fireP);
    float fireCore = exp(-fireR2 * 5.0);
    float fireHalo = exp(-fireR2 * 1.80) * 0.54;
    float fireFlicker = 1.0 - 0.12 * shimmerDamp
      + 0.12 * shimmerDamp * sin(uTime * 10.6 + vLocalUv.x * 13.0) * cos(uTime * 7.9 - vLocalUv.y * 9.0);
    float fireAmt = clamp(uFireIntensity, 0.0, 1.35) * fireFlicker * thermalShutoff;

    float edgeDist = min(min(vLocalUv.x, 1.0 - vLocalUv.x), min(vLocalUv.y, 1.0 - vLocalUv.y));
    float bezelRim = exp(-sq((edgeDist - 0.024) / 0.012)) * smoothstep(0.003, 0.014, edgeDist);
    float bezelHalo = exp(-sq((edgeDist - 0.042) / 0.036)) * smoothstep(0.004, 0.022, edgeDist);
    float bezelCenterBias = 0.56 + 0.44 * exp(-sq((vLocalUv.x - 0.5) * 2.0));
    float bezelThermal = clamp(uBezelHeat, 0.0, 1.25) * fireFlicker * thermalShutoff;

    // Quiet, dark Schott Ceran ceramic gloss persists cleanly at 68°C with warm overhead under-hood sheen
    vec3 glassColor = uSteelTint * (fresnel * 0.36 + diagonalGlint * 0.38)
      + uHoodCoolTint * ((hoodSpecL + hoodSpecR) * (0.108 + 0.125 * fresnel) + bezelRim * 0.048);
    vec3 activeFireCol = mix(uFireColor, uFireCoreColor, clamp(fireCore * 0.72, 0.0, 1.0));
    vec3 cooledFireCol = mix(vec3(0.42, 0.09, 0.018), vec3(0.60, 0.14, 0.032), clamp(fireCore * 0.55, 0.0, 1.0));
    vec3 fireTint = mix(activeFireCol, cooledFireCol, cool);
    vec3 bezelHotCol = mix(uFireColor, uFireCoreColor, clamp(bezelRim * 0.65, 0.0, 1.0));
    vec3 bezelCoolCol = vec3(0.46, 0.095, 0.018);
    vec3 bezelGlowCol = mix(bezelHotCol, bezelCoolCol, smoothstep(0.0, 0.90, cool));
    vec3 fireBounce = fireTint * (fireCore * 0.75 + fireHalo * 0.42) * 0.58 * fireAmt
      + bezelGlowCol * (bezelRim * 0.24 + bezelHalo * 0.13) * bezelCenterBias * bezelThermal;

    float edgeX = smoothstep(0.0, 0.025, vLocalUv.x) * smoothstep(0.0, 0.025, 1.0 - vLocalUv.x);
    float edgeY = smoothstep(0.0, 0.025, vLocalUv.y) * smoothstep(0.0, 0.025, 1.0 - vLocalUv.y);
    float mask = edgeX * edgeY * uOpacity;

    vec3 finalCol = glassColor + fireBounce;
    if (max(finalCol.r, max(finalCol.g, finalCol.b)) * mask <= 0.002) discard;

    gl_FragColor = vec4(finalCol, mask);
    return;
  }

  // Mask out Schott Ceran black ceramic glass zone (handled at y = 0.00520 by Induction_Glass_Sheen_Overlay)
  vec2 indQ = abs(vWorldPos.xz - uInductionCenter) - uInductionHalfSize;
  float indDist = length(max(indQ, 0.0)) + min(max(indQ.x, indQ.y), 0.0);
  float steelZone = smoothstep(-0.002, 0.008, indDist);
  if (steelZone <= 0.002) discard;

  float edgeX = smoothstep(0.0, 0.18, vLocalUv.x) * smoothstep(0.0, 0.18, 1.0 - vLocalUv.x);
  float edgeY = smoothstep(0.0, 0.12, vLocalUv.y) * smoothstep(0.0, 0.14, 1.0 - vLocalUv.y);
  float planeMask = steelZone * edgeX * edgeY;

  // Softly occlude reflection directly beneath PyroBot's chassis so tires stay grounded
  vec2 roverQ = abs(vWorldPos.xz - vec2(0.0, uRobotZ)) - vec2(0.135, 0.115);
  float roverDist = length(max(roverQ, 0.0)) + min(max(roverQ.x, roverQ.y), 0.0);
  float roverOcc = smoothstep(-0.02, 0.075, roverDist);

  // Strict screen-left (+X) foreground glare suppression so left stainless counter NEVER blows out (SPEC §3.8)
  float leftSheenAtten = mix(1.0, 0.10, smoothstep(0.12, 0.82, vWorldPos.x));
  float leftFireAtten = mix(1.0, 0.22, smoothstep(0.16, 0.90, vWorldPos.x));

  float fresnel = mix(0.038, 0.168, pow(max(1.0 - ndv, 1e-4), 2.45));
  float satGrazing = exp(-sq(V.x * 1.65)) * pow(max(1.0 - ndv, 1e-4), 2.10) * 0.055;

  // Fine 3-harmonic #4 directional X-axis 304 brushed stainless micro-grain modulation
  float brushGrain = 0.82
    + 0.10 * sin(vWorldPos.z * 360.0 + sin(vWorldPos.x * 16.0) * 1.35)
    + 0.055 * sin(vWorldPos.z * 840.0 - vWorldPos.x * 9.5)
    + 0.025 * cos(vWorldPos.z * 1480.0 + vWorldPos.x * 6.0);

  // Live pan-fire anisotropic brushed-stainless specular streak driven by uFireIntensity & uFireDirection
  vec3 dirNorm = normalize(uFireDirection + vec3(0.0, 0.0001, 0.0));
  vec3 shiftedFirePos = uFireOrigin + vec3(dirNorm.x * 0.065, 0.0, dirNorm.z * 0.050);

  vec3 L = normalize(shiftedFirePos - vWorldPos);
  vec3 H = normalize(L + V);
  float hDotN = max(H.y, 0.001);

  float invAx = 1.0 / 0.18;
  float invAz = 1.0 / 0.46;
  float anisoExp = -((H.x * invAx) * (H.x * invAx) + (H.z * invAz) * (H.z * invAz)) / (hDotN * hDotN);
  float fireAnisoSpec = exp(max(anisoExp, -18.0)) * clamp(L.y * 2.2, 0.0, 1.0);

  float fireProx = exp(-max(indDist, 0.0) * 3.35);
  vec2 fromPan = vWorldPos.xz - uInductionCenter;
  float leanBias = 0.88 + 0.18 * clamp(dot(normalize(fromPan + vec2(0.0001)), dirNorm.xz), -1.0, 1.0);
  float flicker = 1.0 - 0.11 * shimmerDamp
    + 0.11 * shimmerDamp * sin(uTime * 9.6 + vWorldPos.x * 14.0) * cos(uTime * 7.1 - vWorldPos.z * 11.0);

  float fireAmt = clamp(uFireIntensity, 0.0, 1.35) * flicker * thermalShutoff;
  vec3 activeFireCol = mix(uFireColor, uFireCoreColor, clamp(fireAnisoSpec * 0.72, 0.0, 1.0));
  vec3 cooledFireCol = mix(vec3(0.40, 0.085, 0.018), vec3(0.58, 0.14, 0.032), clamp(fireAnisoSpec * 0.55, 0.0, 1.0));
  vec3 fireSpecCol = mix(activeFireCol, cooledFireCol, cool)
    * (fireAnisoSpec * 0.66 + fireProx * 0.16) * fireProx * leanBias * fireAmt;

  // Warm overhead under-hood reflection ribbon & satin steel sheen framing the cooktop, pan handle,
  // walnut board (-X), rear olive-oil zone (+X rear), and rover silhouette even post-smother
  float hoodWorkBand = exp(-sq((vWorldPos.x + 0.08) * 1.30)) * exp(-sq((vWorldPos.z - 0.25) * 2.02));
  float rearStripCatch = exp(-sq((vWorldPos.z - 0.56) * 4.4)) * exp(-sq((vWorldPos.x - 0.25) * 0.62)) * 0.38;
  vec3 steelSheen = (uSteelTint * (fresnel * 0.34 + satGrazing)
    + uHoodCoolTint * (hoodWorkBand * (0.064 + 0.068 * fresnel) + rearStripCatch * 0.040))
    * brushGrain * leftSheenAtten;

  vec3 col = (steelSheen + fireSpecCol * brushGrain * leftFireAtten) * planeMask * roverOcc * uOpacity;

  // Hard luminance ceiling well below specular white clip so the pan fire remains the brightest pixel in frame
  float peak = max(col.r, max(col.g, col.b));
  if (peak <= 0.002) discard;
  if (peak > 0.40) {
    col *= 0.40 / peak;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Custom Geometry Builders (Sanitary Cove Fillet & Sculpted Basil Leaf)
// ---------------------------------------------------------------------------

/** Builds a smooth concave quarter-round commercial sanitary cove along X */
function createHygienicCoveGeometry(width: number, radius: number, segments = 12): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = t * (Math.PI * 0.5);
    // Curve tangent to countertop (y=0, z=0) curving smoothly up to (y=radius, z=radius)
    const y = radius * (1 - Math.cos(theta));
    const z = radius * Math.sin(theta);
    // Inward concave normal pointing toward (+Y, -Z)
    const ny = Math.cos(theta);
    const nz = -Math.sin(theta);

    // Left vertex (-halfW) and Right vertex (+halfW)
    positions.push(-halfW, y, z, halfW, y, z);
    normals.push(0, ny, nz, 0, ny, nz);
    uvs.push(0, t, 1, t);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Sculpted domed teardrop Genovese basil leaf geometry anchored at stem base (0,0,0) */
function createBasilLeafGeometry(): THREE.BufferGeometry {
  const segL = 10;
  const segW = 6;
  const length = 0.048;
  const maxHalfW = 0.020;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let il = 0; il <= segL; il++) {
    const v = il / segL;
    // Gentle leaf blade arch + natural Genovese tip droop
    const archY = Math.sin(v * Math.PI) * 0.0052 - v * v * 0.0062;
    const z = v * length;
    // Match full quad envelope so serrated alpha-tested texture controls crisp leaf margin
    const envelopeW = 0.4 + 0.6 * Math.sin(Math.pow(Math.max(0.02, v), 0.65) * Math.PI);

    for (let iw = 0; iw <= segW; iw++) {
      const u = iw / segW;
      const side = (u - 0.5) * 2; // -1..+1
      const x = side * maxHalfW;
      // Signature Genovese basil upward cupping with soft center midrib trough
      const cupY =
        (-0.0024 * (1 - Math.abs(side)) + 0.0034 * side * side) * envelopeW * Math.sin(v * Math.PI);
      positions.push(x, archY + cupY, z);
      // Texture v=0 is at bottom (y=S-1) in CanvasTexture (flipY=true), matching stem base v=0
      uvs.push(u, v);
    }
  }

  const stride = segW + 1;
  for (let il = 0; il < segL; il++) {
    for (let iw = 0; iw < segW; iw++) {
      const a = il * stride + iw;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted curved-scoop wooden tasting spoon bowl (concave inner scoop +
 * rounded convex back, anchored at neck join y=0 extending to y=+length).
 */
function createWoodenSpoonBowlGeometry(): THREE.BufferGeometry {
  const segL = 12;
  const segW = 10;
  const length = 0.064;
  const maxHalfW = 0.0215;
  const scoopDepth = 0.0095;
  const wallThick = 0.0032;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const stride = segW + 1;
  const gridVertCount = (segL + 1) * stride;

  // Build top (concave inner) surface then bottom (convex outer) surface
  for (let layer = 0; layer < 2; layer++) {
    const isOuter = layer === 1;
    for (let il = 0; il <= segL; il++) {
      const v = il / segL;
      const widthEnv = Math.sin(Math.pow(v, 0.78) * Math.PI);
      const halfW = maxHalfW * widthEnv;
      const y = v * length;
      // Gentle ergonomic forward-curved ladle profile along spoon bowl length
      const curveZ = Math.sin(v * Math.PI) * 0.0045;

      for (let iw = 0; iw <= segW; iw++) {
        const u = iw / segW;
        const s = (u - 0.5) * 2; // -1..+1
        const x = s * halfW;
        const radial = Math.min(1, s * s);
        const bowlWell = (1 - radial) * widthEnv * Math.sin(v * Math.PI);
        const rimTaper = Math.sin(v * Math.PI) * (1 - 0.72 * radial);
        // Inner face dips toward -Z (concave scoop); outer face bulges smoothly deeper
        const z = isOuter
          ? curveZ - scoopDepth * bowlWell - wallThick * (0.28 + 0.72 * rimTaper)
          : curveZ - scoopDepth * bowlWell;
        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }
  }

  for (let il = 0; il < segL; il++) {
    for (let iw = 0; iw < segW; iw++) {
      const a = il * stride + iw;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Front concave face
      indices.push(a, b, c, b, d, c);
      // Back convex face (reversed winding)
      const ao = a + gridVertCount;
      const bo = b + gridVertCount;
      const co = c + gridVertCount;
      const doIdx = d + gridVertCount;
      indices.push(ao, co, bo, bo, co, doIdx);
    }
  }

  // Stitch left & right spoon rims cleanly between inner and outer shells
  for (let il = 0; il < segL; il++) {
    const l0 = il * stride;
    const l1 = (il + 1) * stride;
    indices.push(l0, l1, l0 + gridVertCount, l1, l1 + gridVertCount, l0 + gridVertCount);

    const r0 = il * stride + segW;
    const r1 = (il + 1) * stride + segW;
    indices.push(r0, r0 + gridVertCount, r1, r1, r0 + gridVertCount, r1 + gridVertCount);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Perforated slotted stainless commercial chef skimmer head built with real
 * through-holes (central vent + concentric drainage ring; lean triangulation <= 2 ms).
 */
function createSkimmerHeadGeometry(radius = 0.031): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);

  // Center drainage perforation
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, radius * 0.16, 0, Math.PI * 2, true);
  shape.holes.push(centerHole);

  // Concentric ring: 6 circular skimmer drainage slots (framed cleanly by rolled torus rim)
  const ringCount = 6;
  const ringR = radius * 0.56;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * ringR, Math.sin(a) * ringR, radius * 0.14, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0020,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.center();
  return geo;
}

/**
 * Displaced bumpy organic dome geometry (used for clumpy dark potting soil
 * inside the stoneware basil pot & sparkling flaky sea-salt mound in the salt cellar).
 */
function createDisplacedMoundGeometry(
  radius: number,
  domeHeight: number,
  clumpAmp: number,
  seed: number,
): THREE.BufferGeometry {
  const rings = 11;
  const sectors = 28;
  const rand = createSeededRandom(seed);

  // Deterministic harmonic bump lobes + per-vertex granular clods
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const phaseC = rand() * Math.PI * 2;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Center vertex
  positions.push(0, domeHeight + (rand() - 0.35) * clumpAmp, 0);
  uvs.push(0.5, 0.5);

  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    const rad = t * radius;
    const domeBase = domeHeight * Math.cos(t * Math.PI * 0.5);
    const edgeFade = 1 - t * t;

    for (let s = 0; s < sectors; s++) {
      const ang = (s / sectors) * Math.PI * 2;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const harmonic =
        0.5 * Math.sin(ang * 3 + t * 5.2 + phaseA) +
        0.32 * Math.cos(ang * 5 - t * 6.8 + phaseB) +
        0.18 * Math.sin(ang * 7 + t * 9.0 + phaseC);
      const clod = (rand() - 0.45) * 0.9;
      const y = Math.max(0, domeBase + (harmonic * 0.55 + clod * 0.45) * clumpAmp * edgeFade);
      positions.push(x, y, z);
      uvs.push(0.5 + (x / (radius * 2)), 0.5 + (z / (radius * 2)));
    }
  }

  // Center triangle fan
  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    indices.push(0, 1 + next, 1 + s);
  }

  // Concentric quad rings
  for (let r = 0; r < rings - 1; r++) {
    const ringStart = 1 + r * sectors;
    const nextRingStart = 1 + (r + 1) * sectors;
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      const a = ringStart + s;
      const b = ringStart + next;
      const c = nextRingStart + s;
      const d = nextRingStart + next;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Applies seamless planar / box-projected UVs in board-local coordinates so
 * oiled American black walnut grain flows continuously across every rail, bevel,
 * recessed juice groove, and center cutting island with zero stretching or seams.
 */
function applyWorldBoxUVs(
  geo: THREE.BufferGeometry,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  scale = 2.6,
): THREE.BufferGeometry {
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + offsetX;
    const wy = pos.getY(i) + offsetY;
    const wz = pos.getZ(i) + offsetZ;
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      u = wx * scale;
      v = wz * scale;
    } else if (ax >= ay && ax >= az) {
      u = wz * scale;
      v = wy * scale;
    } else {
      u = wx * scale;
      v = wy * scale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Organically draped double-ply French-bistro chef towel geometry in boardGroup
 * local coordinates: rests softly folded on top of the walnut butcher block,
 * curves naturally over the front walnut lip (-Z facing camera), and settles
 * with gentle gravity folds onto the brushed stainless countertop.
 */
function createDrapedChefTowelGeometry(
  boardH: number,
  boardD: number,
  boardFootH: number,
): THREE.BufferGeometry {
  const halfD = boardD * 0.5;
  const counterLocalY = -boardFootH;

  // Spine along Z (v=0 back of board -> v=1 neatly folded draped tail resting on stainless counter)
  const spine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, boardH + 0.0014, halfD - 0.026),
    new THREE.Vector3(0, boardH + 0.0022, 0.015),
    new THREE.Vector3(0, boardH + 0.0016, -halfD + 0.034),
    new THREE.Vector3(0, boardH + 0.0012, -halfD + 0.002),
    new THREE.Vector3(0, boardH - 0.0062, -halfD - 0.0085),
    new THREE.Vector3(0, boardH * 0.36, -halfD - 0.0124),
    new THREE.Vector3(0, counterLocalY + 0.0040, -halfD - 0.022),
    new THREE.Vector3(0, counterLocalY + 0.0014, -halfD - 0.042),
  ]);

  const segU = 18;
  const segV = 28;
  const baseWidth = 0.088;
  const baseThick = 0.0062;

  const stride = segU + 1;
  const gridCount = (segV + 1) * stride;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const outNormal = new THREE.Vector3();
  const xAxis = new THREE.Vector3(1, 0, 0);

  // Layer 0 = outer/top cloth face, Layer 1 = inner/bottom cloth face
  for (let layer = 0; layer < 2; layer++) {
    const isBottom = layer === 1;
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      spine.getPoint(v, pt);
      spine.getTangent(v, tan).normalize();
      // xAxis x tan points +Y on board top and -Z outward on front drape
      outNormal.crossVectors(xAxis, tan).normalize();

      const drapeW = THREE.MathUtils.smoothstep(v, 0.54, 0.86);
      const tailW = THREE.MathUtils.smoothstep(v, 0.78, 1.0);
      const widthAtV = baseWidth * (1.0 + 0.08 * drapeW + 0.06 * tailW);
      const endTaper = Math.pow(Math.sin(THREE.MathUtils.clamp(v, 0.002, 0.998) * Math.PI), 0.22);

      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const s = (u - 0.5) * 2; // -1..+1
        const x = s * widthAtV * 0.5;

        const sideTaper = Math.pow(Math.sin(THREE.MathUtils.clamp(u, 0.002, 0.998) * Math.PI), 0.28);
        const thick = baseThick * (0.48 + 0.52 * sideTaper * endTaper);

        // Gentle organic linen loft on board + softer vertical gravity folds along front drape
        const topRipple =
          (1 - drapeW) *
          (0.0011 * Math.sin(u * Math.PI) + 0.0006 * Math.sin(u * Math.PI * 1.8 + v * 3.6));
        const drapeGather =
          drapeW *
          (0.0016 * Math.sin(u * Math.PI * 2.0 + 0.35) + 0.0007 * Math.cos(u * Math.PI * 3.2 - 0.5));
        const disp = topRipple + drapeGather;
        const offset = isBottom ? Math.max(0, disp * 0.32) : thick + disp;

        let px = x + Math.sin(v * Math.PI * 1.4) * 0.004 * drapeW;
        let py = pt.y + outNormal.y * offset;
        let pz = pt.z + outNormal.z * offset;

        // Guarantee cloth never dips beneath stainless countertop datum
        if (py < counterLocalY + 0.0008) {
          py = counterLocalY + 0.0008;
        }
        // Subtle organic splay on front tail
        px += s * tailW * 0.004 * Math.sin(u * Math.PI);

        positions.push(px, py, pz);
        uvs.push(u, v * 1.45);
      }
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Top / outer face
      indices.push(a, b, c, b, d, c);
      // Bottom / inner face
      const ab = a + gridCount;
      const bb = b + gridCount;
      const cb = c + gridCount;
      const db = d + gridCount;
      indices.push(ab, cb, bb, bb, cb, db);
    }
  }

  // Stitch left & right hems
  for (let iv = 0; iv < segV; iv++) {
    const l0 = iv * stride;
    const l1 = (iv + 1) * stride;
    indices.push(l0, l1, l0 + gridCount, l1, l1 + gridCount, l0 + gridCount);

    const r0 = iv * stride + segU;
    const r1 = (iv + 1) * stride + segU;
    indices.push(r0, r0 + gridCount, r1, r1, r0 + gridCount, r1 + gridCount);
  }

  // Stitch back (v=0) and front (v=1) hems
  for (let iu = 0; iu < segU; iu++) {
    const b0 = iu;
    const b1 = iu + 1;
    indices.push(b0, b0 + gridCount, b1, b1, b0 + gridCount, b1 + gridCount);

    const f0 = segV * stride + iu;
    const f1 = f0 + 1;
    indices.push(f0, f1, f0 + gridCount, f1, f1 + gridCount, f0 + gridCount);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth restaurant ceramic dinner plate profile via LatheGeometry */
function createCeramicPlateGeometry(outerRadius: number, height: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0022),
    new THREE.Vector2(outerRadius * 0.54, 0.0022),
    new THREE.Vector2(outerRadius * 0.57, 0.0), // ceramic foot ring resting on surface
    new THREE.Vector2(outerRadius * 0.61, 0.0),
    new THREE.Vector2(outerRadius * 0.64, 0.003),
    new THREE.Vector2(outerRadius * 0.84, height * 0.52),
    new THREE.Vector2(outerRadius * 0.985, height * 0.92),
    new THREE.Vector2(outerRadius, height),
    new THREE.Vector2(outerRadius * 0.975, height * 1.03),
    new THREE.Vector2(outerRadius * 0.80, height * 0.62),
    new THREE.Vector2(outerRadius * 0.58, 0.0056),
    new THREE.Vector2(0.0, 0.0052),
  ];
  return new THREE.LatheGeometry(pts, 32);
}

/** Smooth ceramic prep bowl profile via LatheGeometry */
function createCeramicBowlGeometry(outerRadius: number, height: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.003),
    new THREE.Vector2(outerRadius * 0.5, 0.003),
    new THREE.Vector2(outerRadius * 0.54, 0.0),
    new THREE.Vector2(outerRadius * 0.59, 0.0),
    new THREE.Vector2(outerRadius * 0.78, height * 0.34),
    new THREE.Vector2(outerRadius * 0.95, height * 0.78),
    new THREE.Vector2(outerRadius, height),
    new THREE.Vector2(outerRadius * 0.94, height * 1.01),
    new THREE.Vector2(outerRadius * 0.87, height * 0.76),
    new THREE.Vector2(outerRadius * 0.68, height * 0.34),
    new THREE.Vector2(outerRadius * 0.44, 0.0068),
    new THREE.Vector2(0.0, 0.0064),
  ];
  return new THREE.LatheGeometry(pts, 28);
}

interface PrebuiltKitchenTextures {
  isMobile: boolean;
  steelMaps: BrushedSteelMaps | null;
  subwayMaps: SubwayTileMaps | null;
  sharedWoodTex: THREE.CanvasTexture | null;
  smokedStonewareTex: THREE.CanvasTexture | null;
  chefTowelTex: THREE.CanvasTexture | null;
  kitchenTicketAtlasTex: THREE.CanvasTexture | null;
  leftClusterTexturesReady: boolean;
  basilLeafTex: THREE.CanvasTexture | null;
  oilLabelTex: THREE.CanvasTexture | null;
}

const RIGHT_CLUSTER_DESKTOP_POS = { x: -0.368, z: 0.572 } as const;
const RIGHT_CLUSTER_MOBILE_POS = { x: -0.485, z: 0.578 } as const;

async function createKitchenTexturesAsync(
  isMobileViewport: boolean,
  yieldSlice: () => Promise<void>,
): Promise<PrebuiltKitchenTextures> {
  const createdTextures: THREE.Texture[] = [];
  const register = <T extends THREE.Texture | null>(tex: T): T => {
    if (tex) createdTextures.push(tex);
    return tex;
  };

  try {
    const steelMaps = await createBrushedSteelMapsAsync(isMobileViewport, yieldSlice);
    if (steelMaps) {
      register(steelMaps.albedoMap);
      register(steelMaps.roughnessMap);
      register(steelMaps.normalMap);
    }
    await yieldSlice();

    const subwayMaps = await createSubwayTileMapsAsync(isMobileViewport, yieldSlice);
    if (subwayMaps) {
      register(subwayMaps.map);
      register(subwayMaps.normalMap);
      register(subwayMaps.roughnessMap);
    }
    await yieldSlice();

    const sharedWoodTex = register(await createSharedWoodBoardTextureAsync(isMobileViewport, yieldSlice));
    await yieldSlice();

    const smokedStonewareTex = register(
      await createSmokedStonewareTextureAsync(isMobileViewport, yieldSlice),
    );
    await yieldSlice();

    const chefTowelTex = register(await createChefTowelTextureAsync(isMobileViewport, yieldSlice));
    await yieldSlice();

    const kitchenTicketAtlasTex = register(
      await createKitchenTicketAtlasTextureAsync(isMobileViewport, yieldSlice),
    );

    let leftClusterTexturesReady = false;
    let basilLeafTex: THREE.CanvasTexture | null = null;
    let oilLabelTex: THREE.CanvasTexture | null = null;
    if (!isMobileViewport) {
      leftClusterTexturesReady = true;
      basilLeafTex = register(await createBasilLeafTextureAsync(yieldSlice));
      await yieldSlice();
      oilLabelTex = register(await createOilLabelTextureAsync(yieldSlice));
      await yieldSlice();
    }

    return {
      isMobile: isMobileViewport,
      steelMaps,
      subwayMaps,
      sharedWoodTex,
      smokedStonewareTex,
      chefTowelTex,
      kitchenTicketAtlasTex,
      leftClusterTexturesReady,
      basilLeafTex,
      oilLabelTex,
    };
  } catch (err) {
    for (const tex of createdTextures) {
      tex.dispose();
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Main Factories: Commercial Restaurant Kitchen Counter Rig (Sync & Async)
// ---------------------------------------------------------------------------
function* buildKitchenCounterSteps(
  brushedNormal: THREE.CanvasTexture,
  prebuiltTextures: PrebuiltKitchenTextures | null,
): Generator<void, KitchenCounterRig, void> {
  activeKitchenRigCount++;
  const group = new THREE.Group();
  group.name = "Commercial_Kitchen_Counter";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const fadeEntries: FadeMaterialEntry[] = [];
  let disposed = false;
  let buildCompleted = false;

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };

  const trackMat = <T extends THREE.Material>(
    mat: T,
    registerFade = true,
    dynamicEmissive = false,
  ): T => {
    materials.push(mat);
    if (registerFade) {
      const std = mat instanceof THREE.MeshStandardMaterial ? mat : null;
      fadeEntries.push({
        material: mat,
        baseOpacity: mat.opacity,
        baseTransparent: mat.transparent,
        baseDepthWrite: mat.depthWrite,
        baseColor: std ? std.color.clone() : null,
        baseRoughness: std ? std.roughness : 0.5,
        baseEmissiveIntensity: std ? std.emissiveIntensity : 0,
        baseEnvMapIntensity: std ? std.envMapIntensity : 1,
        dynamicEmissive,
      });
    }
    return mat;
  };

  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    ownedTextures.push(tex);
    return tex;
  };

  let isMobileViewport =
    prebuiltTextures !== null
      ? prebuiltTextures.isMobile
      : typeof window !== "undefined" && window.innerWidth <= 960;
  let revealProgress = 0;

  try {
    // Consolidated, cached <=256px procedural texture suite:
    // - Brushed #4 steel trio (256x256 desktop / 128x128 mobile) shared across all stainless steel
    // - Subway tile trio (256x128 desktop / 128x64 mobile, zero clearcoatMap)
    // - Single shared walnut wood-board map (256x256 / 128x128) reused across board, groove & spoons
    // - Single packed 3-ticket atlas (256x128 / 128x64) shared across all hanging order tickets
    // - Single-canvas stoneware (128/64) and chef linen towel (256/128)
    const steelMaps = prebuiltTextures
      ? prebuiltTextures.steelMaps
      : createBrushedSteelMaps(isMobileViewport);
    const sharedSteelNormal: THREE.Texture = steelMaps ? steelMaps.normalMap : brushedNormal;
    if (steelMaps) {
      trackTex(steelMaps.albedoMap);
      trackTex(steelMaps.roughnessMap);
      trackTex(steelMaps.normalMap);
    }

    const subwayMaps = prebuiltTextures
      ? prebuiltTextures.subwayMaps
      : createSubwayTileMaps(isMobileViewport);
    if (subwayMaps) {
      trackTex(subwayMaps.map);
      trackTex(subwayMaps.normalMap);
      trackTex(subwayMaps.roughnessMap);
    }
    const sharedWoodTex = prebuiltTextures
      ? prebuiltTextures.sharedWoodTex
      : createSharedWoodBoardTexture(isMobileViewport);
    if (sharedWoodTex) {
      trackTex(sharedWoodTex);
    }
    const smokedStonewareTex = prebuiltTextures
      ? prebuiltTextures.smokedStonewareTex
      : createSmokedStonewareTexture(isMobileViewport);
    if (smokedStonewareTex) {
      trackTex(smokedStonewareTex);
    }
    const chefTowelTex = prebuiltTextures
      ? prebuiltTextures.chefTowelTex
      : createChefTowelTexture(isMobileViewport);
    if (chefTowelTex) {
      trackTex(chefTowelTex);
    }
    const kitchenTicketAtlasTex = prebuiltTextures
      ? prebuiltTextures.kitchenTicketAtlasTex
      : createKitchenTicketAtlasTexture(isMobileViewport);
    if (kitchenTicketAtlasTex) {
      trackTex(kitchenTicketAtlasTex);
    }

    // Desktop-only hero prop cluster textures (basil leaf + EVOO label) deferred on mobile
    let leftClusterTexturesReady = prebuiltTextures ? prebuiltTextures.leftClusterTexturesReady : false;
    let basilLeafTex: THREE.CanvasTexture | null = prebuiltTextures ? prebuiltTextures.basilLeafTex : null;
    let oilLabelTex: THREE.CanvasTexture | null = prebuiltTextures ? prebuiltTextures.oilLabelTex : null;
    if (prebuiltTextures) {
      if (basilLeafTex) trackTex(basilLeafTex);
      if (oilLabelTex) trackTex(oilLabelTex);
    } else if (!isMobileViewport) {
      leftClusterTexturesReady = true;
      basilLeafTex = createBasilLeafTexture();
      if (basilLeafTex) {
        trackTex(basilLeafTex);
      }
      oilLabelTex = createOilLabelTexture();
      if (oilLabelTex) {
        trackTex(oilLabelTex);
      }
    }

    // -------------------------------------------------------------------------
    // Shared Calibrated MeshStandardMaterial Prototypes (ZERO MeshPhysicalMaterial):
    // Minimizes WebGL Uber-shader permutations while preserving crisp brushed-steel
    // satin response, warm kiln-glazed ceramics, and left-apron anti-clip calibration
    // so the pan fire remains the brightest focal point in the frame (SPEC §3.8).
    // -------------------------------------------------------------------------
    const steelNormalScaleVal = isMobileViewport ? 0.022 : 0.036;

    // Prototype 1: Heavy-gauge 304 brushed #4 architectural stainless steel (map + roughnessMap + normalMap)
    const countertopStainlessMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#525e70"),
        map: steelMaps?.albedoMap ?? null,
        roughnessMap: steelMaps?.roughnessMap ?? null,
        normalMap: sharedSteelNormal,
        normalScale: new THREE.Vector2(steelNormalScaleVal, steelNormalScaleVal),
        metalness: 0.85,
        roughness: steelMaps ? (isMobileViewport ? 1.04 : 0.99) : isMobileViewport ? 0.48 : 0.44,
        envMapIntensity: isMobileViewport ? 0.38 : 0.46,
      }),
    );

    const coveStainlessRaw = countertopStainlessMat.clone();
    coveStainlessRaw.color.set("#465262");
    coveStainlessRaw.metalness = 0.82;
    coveStainlessRaw.roughness = steelMaps ? 1.02 : 0.47;
    coveStainlessRaw.envMapIntensity = isMobileViewport ? 0.31 : 0.38;
    const coveStainlessMat = trackMat(coveStainlessRaw);

    const cabinetStainlessRaw = countertopStainlessMat.clone();
    cabinetStainlessRaw.color.set("#4d5868");
    cabinetStainlessRaw.metalness = 0.80;
    cabinetStainlessRaw.roughness = steelMaps ? 1.03 : 0.48;
    cabinetStainlessRaw.envMapIntensity = 0.44;
    const cabinetStainlessMat = trackMat(cabinetStainlessRaw);

    const machinedSteelRaw = countertopStainlessMat.clone();
    machinedSteelRaw.color.set("#728094");
    machinedSteelRaw.metalness = 0.84;
    machinedSteelRaw.roughness = steelMaps ? 0.84 : 0.38;
    machinedSteelRaw.envMapIntensity = 0.56;
    const machinedSteelMat = trackMat(machinedSteelRaw);

    // Clones Prototype 1 (map + roughnessMap + normalMap) so hood baffle louvers share
    // the exact instanced brushed-steel WebGLProgram with cabinet doors & handle hardware
    const hoodBaffleRaw = countertopStainlessMat.clone();
    hoodBaffleRaw.color.set("#2a3342");
    hoodBaffleRaw.emissive.set("#6b310e");
    hoodBaffleRaw.emissiveIntensity = 0;
    hoodBaffleRaw.metalness = 0.84;
    hoodBaffleRaw.roughness = steelMaps ? 0.70 : 0.32;
    hoodBaffleRaw.envMapIntensity = 0.92;
    const hoodBaffleMat = trackMat(hoodBaffleRaw, true, true);

    // Kiln-glazed obsidian-slate subway tile material with smooth grazing-angle & far-left oblique-X
    // normal/roughness antialiasing (eliminates steep-angle moire shimmer on the far-left wall)
    const subwayTileMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#ffffff"),
        map: subwayMaps?.map ?? null,
        normalMap: subwayMaps?.normalMap ?? null,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: subwayMaps?.roughnessMap ?? null,
        roughness: 0.94,
        metalness: 0.11,
        envMapIntensity: 1.06,
      }),
    );
    subwayTileMat.customProgramCacheKey = () => "subway-tile-grazing-aa-v4";
    subwayTileMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vSubwayWorldPos;`,
        )
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
vSubwayWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vSubwayWorldPos;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
vec3 pySubwayViewDir = normalize( vViewPosition );
vec3 pySubwayGeomN = normalize( vNormal );
float pySubwayNdotV = clamp( abs( dot( pySubwayGeomN, pySubwayViewDir ) ), 0.0, 1.0 );
float pySubwayGrazing = 1.0 - smoothstep( 0.24, 0.66, pySubwayNdotV );
float pySubwayFarLeft = smoothstep( 0.62, 2.25, vSubwayWorldPos.x );
float pySubwayUvFootprint = 0.0;
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec2 pyUvDx = dFdx( vNormalMapUv );
  vec2 pyUvDy = dFdy( vNormalMapUv );
  pySubwayUvFootprint = smoothstep( 0.010, 0.055, max( length( pyUvDx ), length( pyUvDy ) ) );
#endif
float pySubwayAA = clamp(
  max( pySubwayGrazing * 0.90, pySubwayUvFootprint * 0.95 ) + pySubwayFarLeft * 0.48,
  0.0,
  1.0
);
roughnessFactor = clamp(
  mix( roughnessFactor, max( roughnessFactor, 0.84 ), pySubwayAA * 0.90 ),
  0.11,
  0.97
);
float pyAlbedoCalm = clamp(
  pySubwayFarLeft * ( 0.32 + 0.56 * pySubwayGrazing ) + pySubwayUvFootprint * 0.42,
  0.0,
  0.80
);
vec3 pyCalmTileTone = vec3( 0.012, 0.017, 0.028 ) * diffuse;
diffuseColor.rgb = mix( diffuseColor.rgb, pyCalmTileTone, pyAlbedoCalm * 0.50 );`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#ifdef USE_NORMALMAP_OBJECTSPACE
  normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  #ifdef FLIP_SIDED
    normal = - normal;
  #endif
  #ifdef DOUBLE_SIDED
    normal = normal * faceDirection;
  #endif
  normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
  vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  float pyNormalAtten = mix( 1.0, 0.14, pySubwayAA );
  mapN.xy *= normalScale * pyNormalAtten;
  normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
  normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,
        );
    };

  // Prototype 2: Untextured glossy ceramic / glazed architectural prototype
  const ceramicMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#f2efe8"),
      metalness: 0.04,
      roughness: 0.16,
      envMapIntensity: 0.84,
    }),
  );

  const seaSaltMat = trackMat(ceramicMat.clone());
  seaSaltMat.color.set("#f8fafc");
  seaSaltMat.emissive.set("#1c2026");
  seaSaltMat.emissiveIntensity = 0.08;
  seaSaltMat.metalness = 0.06;
  seaSaltMat.roughness = 0.22;
  seaSaltMat.envMapIntensity = 1.12;

  // Prototype 3: Glossy transparent glass & EVOO liquid prototype (MeshStandardMaterial)
  const clearGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#eef3f8"),
      metalness: 0.12,
      roughness: 0.05,
      transparent: true,
      opacity: 0.30,
      envMapIntensity: 1.45,
      depthWrite: false,
    }),
  );

  const oliveOilMat = trackMat(clearGlassMat.clone(), true, true);
  oliveOilMat.color.set("#cfa01e");
  oliveOilMat.emissive.set("#b88414");
  oliveOilMat.emissiveIntensity = 0.26;
  oliveOilMat.metalness = 0.06;
  oliveOilMat.roughness = 0.08;
  oliveOilMat.opacity = 0.92;
  oliveOilMat.depthWrite = true;
  oliveOilMat.envMapIntensity = 1.25;

  yield;

  // Prototype 4: Untextured matte/satin structural metals & solids (all meshes use receiveShadow=true
  // so every opaque untextured mesh reuses the robot/studio's already-compiled PBR WebGLProgram)
  const anodizedChannelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#6b7584"),
      metalness: 0.80,
      roughness: 0.38,
      envMapIntensity: 0.64,
    }),
  );

  const ledDiffuserMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#ece7df"),
      emissive: new THREE.Color("#dce1ea"),
      emissiveIntensity: 0.72,
      metalness: 0.0,
      roughness: 0.24,
      envMapIntensity: 0.35,
    }),
    true,
    true,
  );

  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#0e131b"),
      metalness: 0.32,
      roughness: 0.62,
      envMapIntensity: 0.48,
    }),
  );

  const toeKickMat = trackMat(darkRecessMat.clone());
  toeKickMat.color.set("#101620");
  toeKickMat.metalness = 0.38;
  toeKickMat.roughness = 0.62;
  toeKickMat.envMapIntensity = 0.46;

  // Matte architectural dark charcoal-slate steel for upper bulkhead soffit, pass-wall returns & ceiling
  const bulkheadMat = trackMat(darkRecessMat.clone());
  bulkheadMat.color.set("#151c28");
  bulkheadMat.metalness = 0.22;
  bulkheadMat.roughness = 0.72;
  bulkheadMat.envMapIntensity = 0.44;

  const hoodLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#fff4e4"),
      emissive: new THREE.Color("#ffd9a8"),
      emissiveIntensity: 0,
      metalness: 0.0,
      roughness: 0.16,
      envMapIntensity: 0.38,
    }),
    true,
    true,
  );

  const soilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2b1d14"),
      metalness: 0.0,
      roughness: 0.96,
      envMapIntensity: 0.32,
    }),
  );

  const basilStemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2c682b"),
      metalness: 0.0,
      roughness: 0.56,
      envMapIntensity: 0.60,
    }),
  );

  const rubberFootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#1a1e26"),
      metalness: 0.04,
      roughness: 0.85,
    }),
  );

  // Prototype 5: Map-only textured decorative props (all share one MeshStandardMaterial shader)
  const walnutBoardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#ffffff"),
      map: sharedWoodTex,
      metalness: 0.02,
      roughness: 0.36,
      envMapIntensity: 1.04,
    }),
  );

  const walnutGrooveMat = trackMat(walnutBoardMat.clone());
  walnutGrooveMat.color.set("#3b2314");
  walnutGrooveMat.roughness = 0.60;
  walnutGrooveMat.envMapIntensity = 0.56;

  // Warm beechwood/olivewood spoons reuse the cached walnut wood-grain texture via color tint
  const woodSpoonWarmMat = trackMat(walnutBoardMat.clone());
  woodSpoonWarmMat.color.set("#e2b484");
  woodSpoonWarmMat.roughness = 0.48;
  woodSpoonWarmMat.envMapIntensity = 0.76;

  const smokedStonewareMat = trackMat(walnutBoardMat.clone());
  smokedStonewareMat.color.set("#ffffff");
  smokedStonewareMat.map = smokedStonewareTex;
  smokedStonewareMat.metalness = 0.04;
  smokedStonewareMat.roughness = 0.44;
  smokedStonewareMat.envMapIntensity = 0.96;

  const chefTowelMat = trackMat(walnutBoardMat.clone());
  chefTowelMat.color.set("#ffffff");
  chefTowelMat.map = chefTowelTex;
  chefTowelMat.metalness = 0.0;
  chefTowelMat.roughness = 0.88;
  chefTowelMat.envMapIntensity = 0.60;

  const oilLabelMat = trackMat(walnutBoardMat.clone());
  oilLabelMat.color.set("#ffffff");
  oilLabelMat.map = oilLabelTex;
  oilLabelMat.metalness = 0.04;
  oilLabelMat.roughness = 0.80;
  oilLabelMat.envMapIntensity = 0.74;

  const basilLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#ffffff"),
      map: basilLeafTex,
      alphaTest: 0.42,
      metalness: 0.0,
      roughness: 0.36,
      side: THREE.DoubleSide,
      envMapIntensity: 0.92,
    }),
  );

  // Wait: capture mutated clone properties accurately in FadeMaterialEntry after cloning
  // (clones are mutated right after trackMat() above, so sync base snapshots before first fade)
  const syncFadeBaseSnapshots = () => {
    for (let i = 0; i < fadeEntries.length; i++) {
      const entry = fadeEntries[i];
      const mat = entry.material;
      entry.baseOpacity = mat.opacity;
      entry.baseTransparent = mat.transparent;
      entry.baseDepthWrite = mat.depthWrite;
      if (mat instanceof THREE.MeshStandardMaterial) {
        if (entry.baseColor) entry.baseColor.copy(mat.color);
        else entry.baseColor = mat.color.clone();
        entry.baseRoughness = mat.roughness;
        entry.baseEmissiveIntensity = mat.emissiveIntensity;
        entry.baseEnvMapIntensity = mat.envMapIntensity;
      }
    }
  };

  const initialZone = ZONE_PALETTES.grill;

  // Overhead hood & pass-line station rail indicator LED material (reuses Prototype 4 untextured PBR program;
  // subtle recessed status strip updated by setZone() without adding light wash onto stainless steel)
  const stationRailIndicatorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: initialZone.base.clone(),
      emissive: initialZone.emissive.clone(),
      emissiveIntensity: 0,
      metalness: 0.12,
      roughness: 0.24,
      envMapIntensity: 0.35,
    }),
    true,
    true,
  );

  yield;

  // =========================================================================
  // 1. WIDE BRUSHED STAINLESS COUNTERTOP SLAB + BULLNOSE + ZERO-PASS REFLECTION
  // =========================================================================
  const countertopGroup = new THREE.Group();
  countertopGroup.name = "Stainless_Countertop_Assembly";
  group.add(countertopGroup);

  // Main brushed stainless countertop slab (14.0 m W x 0.048 m H x 1.18 m D)
  // Top face aligned precisely at y = 0.000 m, front apron extended cleanly to z = -0.46 m
  const slabGeo = trackGeo(new RoundedBoxGeometry(COUNTER_W, COUNTER_H, COUNTER_D, 3, 0.006));
  const slabMesh = new THREE.Mesh(slabGeo, countertopStainlessMat);
  slabMesh.name = "Countertop_Stainless_Slab";
  slabMesh.position.set(0, COUNTER_SLAB_Y, COUNTER_CENTER_Z);
  slabMesh.castShadow = true;
  slabMesh.receiveShadow = true;
  countertopGroup.add(slabMesh);

  yield;

  // Rolled commercial bullnose front edge running seamlessly along z = -0.46 m
  const bullnoseR = COUNTER_H * 0.5; // 0.024 m -> tangent to y = 0.000 top and y = -0.048 bottom
  const bullnoseLen = COUNTER_W - 0.012;
  const bullnoseGeo = trackGeo(new THREE.CylinderGeometry(bullnoseR, bullnoseR, bullnoseLen, 28));
  const bullnoseMesh = new THREE.Mesh(bullnoseGeo, countertopStainlessMat);
  bullnoseMesh.name = "Countertop_Rolled_Bullnose";
  bullnoseMesh.rotation.z = Math.PI * 0.5;
  bullnoseMesh.position.set(0, COUNTER_SLAB_Y, COUNTER_FRONT_Z);
  bullnoseMesh.castShadow = false;
  bullnoseMesh.receiveShadow = true;
  countertopGroup.add(bullnoseMesh);

  // Smooth hemispherical bullnose end-caps at left & right corners
  const bullnoseCapGeo = trackGeo(new THREE.SphereGeometry(bullnoseR, 18, 14));
  for (const sign of [-1, 1] as const) {
    const cap = new THREE.Mesh(bullnoseCapGeo, countertopStainlessMat);
    cap.scale.set(0.28, 1, 1);
    cap.position.set(sign * (bullnoseLen * 0.5), COUNTER_SLAB_Y, COUNTER_FRONT_Z);
    cap.receiveShadow = true;
    countertopGroup.add(cap);
  }

  // Subtle beveled marine side drip lips far outside viewport (left & right ends only;
  // front bullnose stays completely seamless with zero raised rectangular frontDrip seam)
  const dripH = 0.0022;
  const dripW = 0.0085;
  const sideDripGeo = trackGeo(
    new RoundedBoxGeometry(dripW, dripH, COUNTER_D - 0.022, 2, 0.0009),
  );
  for (const sign of [-1, 1] as const) {
    const drip = new THREE.Mesh(sideDripGeo, machinedSteelMat);
    drip.position.set(sign * (COUNTER_W * 0.5 - dripW * 0.5 - 0.002), dripH * 0.45, COUNTER_CENTER_Z);
    drip.receiveShadow = true;
    countertopGroup.add(drip);
  }

  yield;

  // Zero-pass custom ShaderMaterial brushed-stainless specular & pan-fire reflection plane
  // (replaces the heavy 2nd full-scene Reflector, shares UNIFIED_SPECULAR_SURFACE_FRAGMENT
  // with Induction_Glass_Sheen_Overlay for zero extra shader compilation, and is skipped/disposed on mobile).
  let robotZ = 0.04;
  let currentFireIntensity = 0;
  const sharedFireOrigin = new THREE.Vector3(0.0, 0.16, INDUCTION_Z);
  const sharedInductionCenter = new THREE.Vector2(0.0, INDUCTION_Z);
  const sharedInductionHalfSize = new THREE.Vector2(
    INDUCTION_W * 0.5 - 0.001,
    INDUCTION_D * 0.5 - 0.001,
  );
  const counterReflectorUniforms = {
    uSurfaceMode: { value: 1.0 },
    uOpacity: { value: 0.0 },
    uTime: { value: 0.0 },
    uRobotZ: { value: robotZ },
    uFireIntensity: { value: 0.0 },
    uCoolProgress: { value: 0.0 },
    uBezelHeat: { value: 0.0 },
    uFireDirection: { value: new THREE.Vector3(0.0, 1.0, -0.18).normalize() },
    uFireOrigin: { value: sharedFireOrigin },
    uInductionCenter: { value: sharedInductionCenter },
    uInductionHalfSize: { value: sharedInductionHalfSize },
    uSteelTint: { value: new THREE.Color("#63748a") },
    uHoodCoolTint: { value: new THREE.Color("#e2be96") },
    uFireColor: { value: new THREE.Color("#e8500e") },
    uFireCoreColor: { value: new THREE.Color("#ff983c") },
  };
  let counterReflector: THREE.Mesh | null = null;
  let counterReflectorGeo: THREE.PlaneGeometry | null = null;
  let counterReflectorMat: THREE.ShaderMaterial | null = null;
  const disposeDesktopReflectionPlane = () => {
    if (counterReflector) {
      counterReflector.removeFromParent();
      counterReflector = null;
    }
    if (counterReflectorGeo) {
      counterReflectorGeo.dispose();
      const idx = geometries.indexOf(counterReflectorGeo);
      if (idx !== -1) geometries.splice(idx, 1);
      counterReflectorGeo = null;
    }
    if (counterReflectorMat) {
      counterReflectorMat.dispose();
      const idx = materials.indexOf(counterReflectorMat);
      if (idx !== -1) materials.splice(idx, 1);
      counterReflectorMat = null;
    }
    counterReflectorUniforms.uOpacity.value = 0;
  };
  const ensureDesktopReflectionPlane = () => {
    if (counterReflector || isMobileViewport || disposed) return;
    counterReflectorGeo = trackGeo(new THREE.PlaneGeometry(3.4, COUNTER_D - 0.04));
    counterReflectorMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: counterReflectorUniforms,
        vertexShader: WORLD_POS_UV_VERTEX,
        fragmentShader: UNIFIED_SPECULAR_SURFACE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      false,
    );
    const mesh = new THREE.Mesh(counterReflectorGeo, counterReflectorMat);
    mesh.name = "Countertop_Brushed_Reflector";
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(0.15, 0.00035, COUNTER_CENTER_Z);
    mesh.renderOrder = 1;
    mesh.raycast = NOOP_RAYCAST;
    mesh.visible = false;
    countertopGroup.add(mesh);
    counterReflector = mesh;
  };
  ensureDesktopReflectionPlane();

  // Zero-pass induction coil thermal ring & convective heat shimmer overlay on Schott Ceran glass
  // (smoothly dims from active 482°C orange-red ring down to completely dark ceramic)
  const inductionThermalRingUniforms = {
    uTime: { value: 0.0 },
    uOpacity: { value: 0.0 },
    uActiveHeat: { value: 0.0 },
    uCoolProgress: { value: 0.0 },
    uResidualEmber: { value: 0.0 },
  };
  const inductionThermalRingMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: inductionThermalRingUniforms,
      vertexShader: SIMPLE_UV_VERTEX,
      fragmentShader: INDUCTION_THERMAL_RING_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    false,
  );
  const inductionThermalRingGeo = trackGeo(
    new THREE.PlaneGeometry(INDUCTION_W - 0.012, INDUCTION_D - 0.012),
  );
  const inductionThermalRingMesh = new THREE.Mesh(
    inductionThermalRingGeo,
    inductionThermalRingMat,
  );
  inductionThermalRingMesh.name = "Induction_Burner_Thermal_Ring";
  inductionThermalRingMesh.rotation.x = -Math.PI * 0.5;
  inductionThermalRingMesh.position.set(0, 0.00517, INDUCTION_Z);
  inductionThermalRingMesh.renderOrder = 2;
  inductionThermalRingMesh.raycast = NOOP_RAYCAST;
  inductionThermalRingMesh.visible = false;
  countertopGroup.add(inductionThermalRingMesh);

  // Zero-pass Schott Ceran black-glass specular sheen + real-time firelight bounce shader
  // coplanar at y = 0.00520, z = INDUCTION_Z (shares UNIFIED_SPECULAR_SURFACE_FRAGMENT!)
  const inductionGlassSheenUniforms = {
    uSurfaceMode: { value: 0.0 },
    uOpacity: { value: 0.0 },
    uTime: { value: 0.0 },
    uRobotZ: { value: robotZ },
    uFireIntensity: { value: 0.0 },
    uCoolProgress: { value: 0.0 },
    uBezelHeat: { value: 0.0 },
    uFireDirection: { value: counterReflectorUniforms.uFireDirection.value },
    uFireOrigin: { value: sharedFireOrigin },
    uInductionCenter: { value: sharedInductionCenter },
    uInductionHalfSize: { value: sharedInductionHalfSize },
    uSteelTint: { value: new THREE.Color("#7387a0") },
    uHoodCoolTint: { value: new THREE.Color("#e8caa4") },
    uFireColor: { value: new THREE.Color("#e84e0c") },
    uFireCoreColor: { value: new THREE.Color("#ff9436") },
  };
  const inductionGlassSheenMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: inductionGlassSheenUniforms,
      vertexShader: WORLD_POS_UV_VERTEX,
      fragmentShader: UNIFIED_SPECULAR_SURFACE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    false,
  );
  const inductionGlassSheenGeo = trackGeo(
    new THREE.PlaneGeometry(INDUCTION_W - 0.012, INDUCTION_D - 0.012),
  );
  const inductionGlassSheenMesh = new THREE.Mesh(inductionGlassSheenGeo, inductionGlassSheenMat);
  inductionGlassSheenMesh.name = "Induction_Glass_Sheen_Overlay";
  inductionGlassSheenMesh.rotation.x = -Math.PI * 0.5;
  inductionGlassSheenMesh.position.set(0, 0.00520, INDUCTION_Z);
  inductionGlassSheenMesh.renderOrder = 2;
  inductionGlassSheenMesh.raycast = NOOP_RAYCAST;
  countertopGroup.add(inductionGlassSheenMesh);

  // Warm 3200K downward range-hood task-light bounce onto brushed stainless countertop
  // (gently shifted toward cooktop/pan-handle/walnut-board side so screen-left apron never clips white)
  const hoodCounterPoolUniforms = {
    uColor: { value: new THREE.Color("#d8a978") },
    uCoreColor: { value: new THREE.Color("#ffe2bc") },
    uOpacity: { value: 0.0 },
    uMode: { value: 2.0 },
  };
  const hoodCounterPoolMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: hoodCounterPoolUniforms,
      vertexShader: SIMPLE_UV_VERTEX,
      fragmentShader: UNIFIED_SOFT_WASH_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    false,
  );
  const hoodCounterPoolGeo = trackGeo(new THREE.PlaneGeometry(1.36, 0.66));
  const hoodCounterPoolMesh = new THREE.Mesh(hoodCounterPoolGeo, hoodCounterPoolMat);
  hoodCounterPoolMesh.name = "Hood_Countertop_Task_Pool";
  hoodCounterPoolMesh.rotation.x = -Math.PI * 0.5;
  hoodCounterPoolMesh.position.set(-0.06, 0.00052, INDUCTION_Z - 0.06);
  hoodCounterPoolMesh.renderOrder = 2;
  hoodCounterPoolMesh.raycast = NOOP_RAYCAST;
  hoodCounterPoolMesh.visible = !isMobileViewport;
  countertopGroup.add(hoodCounterPoolMesh);

  // Live flickering saturated flame-orange firelight bounce across the brushed stainless countertop apron
  // (shares UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT with Backsplash_Firelight_Bounce!)
  const tilePitchX = 4.2 / (4.6 * 8);
  const tilePitchY = 0.80 / (1.75 * 8);
  const sharedTilePitch = new THREE.Vector2(tilePitchX, tilePitchY);
  const counterFireBounceUniforms = {
    uColor: { value: new THREE.Color("#e44a0a") },
    uCoreColor: { value: new THREE.Color("#ff7e22") },
    uOpacity: { value: 0.0 },
    uTime: { value: 0.0 },
    uCoolProgress: { value: 0.0 },
    uBounceMode: { value: 1.0 },
    uTilePitch: { value: sharedTilePitch },
    uTileOriginX: { value: BACKSPLASH_W * 0.5 },
    uCoveHeight: { value: COVE_H },
  };
  const counterFireBounceMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: counterFireBounceUniforms,
      vertexShader: WORLD_POS_UV_VERTEX,
      fragmentShader: UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    false,
  );
  const counterFireBounceGeo = trackGeo(new THREE.PlaneGeometry(1.48, 0.86));
  const counterFireBounceMesh = new THREE.Mesh(counterFireBounceGeo, counterFireBounceMat);
  counterFireBounceMesh.name = "Countertop_Firelight_Bounce";
  counterFireBounceMesh.rotation.x = -Math.PI * 0.5;
  counterFireBounceMesh.position.set(0, 0.00056, INDUCTION_Z - 0.08);
  counterFireBounceMesh.renderOrder = 2;
  counterFireBounceMesh.raycast = NOOP_RAYCAST;
  countertopGroup.add(counterFireBounceMesh);

  // Soft reflective zone light wash onto brushed stainless just forward of fireEffect.ts's
  // flush induction cooktop (no detached floating dark bezel bar or duplicate cooktop frame)
  const zoneWashUniforms = {
    uColor: { value: initialZone.wash.clone() },
    uCoreColor: { value: initialZone.wash.clone() },
    uOpacity: { value: isMobileViewport ? 0.0 : 0.09 },
    uMode: { value: 0.0 },
  };
  const zoneWashMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: zoneWashUniforms,
      vertexShader: SIMPLE_UV_VERTEX,
      fragmentShader: UNIFIED_SOFT_WASH_FRAGMENT,
      transparent: true,
      depthWrite: false,
    }),
    false,
  );
  const zoneWashGeo = trackGeo(new THREE.PlaneGeometry(0.32, 0.058));
  const zoneWashMesh = new THREE.Mesh(zoneWashGeo, zoneWashMat);
  zoneWashMesh.name = "Induction_Zone_Surface_Wash";
  zoneWashMesh.rotation.x = -Math.PI * 0.5;
  zoneWashMesh.position.set(0, 0.0005, INDUCTION_FRONT_Z - 0.032);
  zoneWashMesh.renderOrder = 2;
  zoneWashMesh.raycast = NOOP_RAYCAST;
  zoneWashMesh.visible = !isMobileViewport;
  countertopGroup.add(zoneWashMesh);

  yield;

  // =========================================================================
  // 2. COMMERCIAL UNDER-COUNTER STAINLESS CABINET BASE (y = -0.048 to -0.72)
  // =========================================================================
  const cabinetGroup = new THREE.Group();
  cabinetGroup.name = "UnderCounter_Stainless_Cabinet";
  group.add(cabinetGroup);

  // Recessed shadow-line reveal channel directly beneath countertop overhang
  const apronW = COUNTER_W - 0.07;
  const apronD = COUNTER_D - 0.08;
  const apronGeo = trackGeo(new THREE.BoxGeometry(apronW, REVEAL_APRON_H + 0.004, apronD));
  const apronMesh = new THREE.Mesh(apronGeo, darkRecessMat);
  apronMesh.name = "Cabinet_Shadow_Reveal_Apron";
  apronMesh.position.set(0, CABINET_TOP_Y - REVEAL_APRON_H * 0.5, COUNTER_CENTER_Z + 0.02);
  apronMesh.receiveShadow = true;
  cabinetGroup.add(apronMesh);

  // Main stainless cabinet carcass behind doors
  const carcassW = COUNTER_W - 0.038; // 13.962 m
  const carcassH = CABINET_BODY_TOP_Y - CABINET_BODY_BOTTOM_Y; // 0.573 m
  const carcassD = COUNTER_D - 0.072; // 0.888 m
  const carcassCenterY = (CABINET_BODY_TOP_Y + CABINET_BODY_BOTTOM_Y) * 0.5;
  const carcassCenterZ = COUNTER_CENTER_Z + 0.036; // front face at z = -0.168
  const carcassFrontZ = carcassCenterZ - carcassD * 0.5; // -0.168 m

  const carcassGeo = trackGeo(new RoundedBoxGeometry(carcassW, carcassH, carcassD, 3, 0.004));
  const carcassMesh = new THREE.Mesh(carcassGeo, cabinetStainlessMat);
  carcassMesh.name = "Cabinet_Main_Carcass";
  carcassMesh.position.set(0, carcassCenterY, carcassCenterZ);
  carcassMesh.castShadow = true;
  carcassMesh.receiveShadow = true;
  cabinetGroup.add(carcassMesh);

  // Dark recessed backing panel behind front door seam gaps so vertical seams pop crisply
  const seamBackGeo = trackGeo(new THREE.BoxGeometry(carcassW - 0.016, carcassH - 0.006, 0.008));
  const seamBackMesh = new THREE.Mesh(seamBackGeo, darkRecessMat);
  seamBackMesh.name = "Cabinet_Door_Seam_Recess";
  seamBackMesh.position.set(0, carcassCenterY, carcassFrontZ - 0.002);
  seamBackMesh.receiveShadow = true;
  cabinetGroup.add(seamBackMesh);

  yield;

  // 18 Brushed Stainless Cabinet Doors with crisp vertical shadow seams & machined bar pulls
  // Instanced for ultra-low draw call count across the full 14.0 m commercial facade.
  const doorGap = 0.008;
  const doorCount = 18;
  const doorW = (carcassW - 0.024 - doorGap * (doorCount - 1)) / doorCount; // ~0.767 m
  const doorH = carcassH - 0.014; // ~0.559 m
  const doorD = 0.022;
  const doorZ = carcassFrontZ - doorD * 0.5 - 0.003; // front face at ~ -0.193 m

  const doorGeo = trackGeo(new RoundedBoxGeometry(doorW, doorH, doorD, 3, 0.0032));
  const pocketGeo = trackGeo(new RoundedBoxGeometry(0.186, 0.026, 0.004, 2, 0.001));
  const handleBarGeo = trackGeo(new THREE.CylinderGeometry(0.0056, 0.0056, 0.166, 14));
  const handlePostGeo = trackGeo(new THREE.CylinderGeometry(0.0042, 0.0046, 0.018, 12));
  const handleCapGeo = trackGeo(new THREE.SphereGeometry(0.0056, 10, 8));
  const drawerLineGeo = trackGeo(new THREE.BoxGeometry(doorW - 0.012, 0.0022, 0.0022));

  const instDummy = new THREE.Object3D();

  const doorsInst = new THREE.InstancedMesh(doorGeo, cabinetStainlessMat, doorCount);
  doorsInst.name = "Cabinet_Doors_Instanced";
  doorsInst.castShadow = false;
  doorsInst.receiveShadow = true;

  const trimLinesInst = new THREE.InstancedMesh(drawerLineGeo, darkRecessMat, doorCount);
  trimLinesInst.name = "Cabinet_TrimLines_Instanced";
  trimLinesInst.castShadow = false;
  trimLinesInst.receiveShadow = true;

  const pocketsInst = new THREE.InstancedMesh(pocketGeo, darkRecessMat, doorCount);
  pocketsInst.name = "Cabinet_HandlePockets_Instanced";
  pocketsInst.castShadow = false;
  pocketsInst.receiveShadow = true;

  const handleBarsInst = new THREE.InstancedMesh(handleBarGeo, machinedSteelMat, doorCount);
  handleBarsInst.name = "Cabinet_HandleBars_Instanced";
  handleBarsInst.castShadow = false;
  handleBarsInst.receiveShadow = true;

  const handlePostsInst = new THREE.InstancedMesh(handlePostGeo, machinedSteelMat, doorCount * 2);
  handlePostsInst.name = "Cabinet_HandlePosts_Instanced";
  handlePostsInst.castShadow = false;
  handlePostsInst.receiveShadow = true;

  const handleCapsInst = new THREE.InstancedMesh(handleCapGeo, machinedSteelMat, doorCount * 2);
  handleCapsInst.name = "Cabinet_HandleCaps_Instanced";
  handleCapsInst.castShadow = false;
  handleCapsInst.receiveShadow = true;

  const pullY = carcassCenterY + doorH * 0.5 - 0.052;
  const trimY = carcassCenterY + doorH * 0.5 - 0.095;
  const barZ = doorZ - doorD * 0.5 - 0.019;

  for (let i = 0; i < doorCount; i++) {
    const doorX = (i - (doorCount - 1) * 0.5) * (doorW + doorGap);

    instDummy.position.set(doorX, carcassCenterY, doorZ);
    instDummy.rotation.set(0, 0, 0);
    instDummy.scale.set(1, 1, 1);
    instDummy.updateMatrix();
    doorsInst.setMatrixAt(i, instDummy.matrix);

    instDummy.position.set(doorX, trimY, doorZ - doorD * 0.5 - 0.0005);
    instDummy.updateMatrix();
    trimLinesInst.setMatrixAt(i, instDummy.matrix);

    instDummy.position.set(doorX, pullY, doorZ - doorD * 0.5 - 0.0008);
    instDummy.updateMatrix();
    pocketsInst.setMatrixAt(i, instDummy.matrix);

    instDummy.position.set(doorX, pullY, barZ);
    instDummy.rotation.set(0, 0, Math.PI * 0.5);
    instDummy.updateMatrix();
    handleBarsInst.setMatrixAt(i, instDummy.matrix);

    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const side = sIdx === 0 ? -1 : 1;
      const hwIdx = i * 2 + sIdx;

      instDummy.position.set(doorX + side * 0.068, pullY, doorZ - doorD * 0.5 - 0.01);
      instDummy.rotation.set(Math.PI * 0.5, 0, 0);
      instDummy.updateMatrix();
      handlePostsInst.setMatrixAt(hwIdx, instDummy.matrix);

      instDummy.position.set(doorX + side * 0.083, pullY, barZ);
      instDummy.rotation.set(0, 0, 0);
      instDummy.updateMatrix();
      handleCapsInst.setMatrixAt(hwIdx, instDummy.matrix);
    }
  }

  doorsInst.instanceMatrix.needsUpdate = true;
  trimLinesInst.instanceMatrix.needsUpdate = true;
  pocketsInst.instanceMatrix.needsUpdate = true;
  handleBarsInst.instanceMatrix.needsUpdate = true;
  handlePostsInst.instanceMatrix.needsUpdate = true;
  handleCapsInst.instanceMatrix.needsUpdate = true;
  cabinetGroup.add(doorsInst, trimLinesInst, pocketsInst, handleBarsInst, handlePostsInst, handleCapsInst);

  yield;

  // Dark Recessed Commercial Toe-Kick Skirt (y = -0.635 down to -0.720)
  const toeW = carcassW - 0.072; // 13.890 m
  const toeD = carcassD - 0.095; // recessed cleanly back from cabinet front
  const toeCenterY = CABINET_BOTTOM_Y + TOEKICK_H * 0.5;
  const toeCenterZ = carcassCenterZ + 0.042;
  const toeGeo = trackGeo(new RoundedBoxGeometry(toeW, TOEKICK_H, toeD, 2, 0.003));
  const toeMesh = new THREE.Mesh(toeGeo, toeKickMat);
  toeMesh.name = "Cabinet_Recessed_ToeKick";
  toeMesh.position.set(0, toeCenterY, toeCenterZ);
  toeMesh.castShadow = false;
  toeMesh.receiveShadow = true;
  cabinetGroup.add(toeMesh);

  // 4 Subtle adjustable stainless NSF leveling feet tucked inside the toe-kick corners
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.016, 16));
  const footOffsetX = toeW * 0.5 - 0.055;
  const footFrontZ = toeCenterZ - toeD * 0.5 + 0.055;
  const footBackZ = toeCenterZ + toeD * 0.5 - 0.055;
  for (const sx of [-1, 1] as const) {
    for (const fz of [footFrontZ, footBackZ]) {
      const foot = new THREE.Mesh(footGeo, machinedSteelMat);
      foot.position.set(sx * footOffsetX, CABINET_BOTTOM_Y + 0.008, fz);
      foot.receiveShadow = true;
      cabinetGroup.add(foot);
    }
  }

  // Soft studio contact-AO depth shadow beneath the toe-kick skirt
  const baseAoUniforms = {
    uColor: { value: new THREE.Color("#0c192d") },
    uOpacity: { value: 0.24 },
    uMode: { value: 2.0 },
    uParams: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const baseAoMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: baseAoUniforms,
      vertexShader: SIMPLE_UV_VERTEX,
      fragmentShader: UNIFIED_SOFT_SHADOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
    }),
    false,
  );
  const baseAoGeo = trackGeo(new THREE.PlaneGeometry(COUNTER_W + 0.34, COUNTER_D + 0.32));
  const baseAoMesh = new THREE.Mesh(baseAoGeo, baseAoMat);
  baseAoMesh.name = "Cabinet_ToeKick_ContactAO";
  baseAoMesh.rotation.x = -Math.PI * 0.5;
  baseAoMesh.position.set(0, CABINET_BOTTOM_Y + 0.001, COUNTER_CENTER_Z + 0.02);
  baseAoMesh.renderOrder = 1;
  baseAoMesh.raycast = NOOP_RAYCAST;
  cabinetGroup.add(baseAoMesh);

  yield;

  // =========================================================================
  // 3. COMMERCIAL BACKSPLASH WALL (z = +0.72, y = 0.00..2.25 m, 14.5 m W)
  // =========================================================================
  const backsplashGroup = new THREE.Group();
  backsplashGroup.name = "Commercial_Backsplash_Wall";
  group.add(backsplashGroup);

  // 3A. Lower Stainless Hygienic Cove Splash (y = 0.00..0.08 m, full 14.5 m width)
  const coveRadius = 0.018;
  const coveFilletGeo = trackGeo(createHygienicCoveGeometry(BACKSPLASH_W, coveRadius, 12));
  const coveFilletMesh = new THREE.Mesh(coveFilletGeo, coveStainlessMat);
  coveFilletMesh.name = "Backsplash_Hygienic_Cove_Fillet";
  coveFilletMesh.position.set(0, 0.0, BACKSPLASH_Z - coveRadius);
  coveFilletMesh.receiveShadow = true;
  backsplashGroup.add(coveFilletMesh);

  const coveVerticalH = COVE_H;
  const coveWallGeo = trackGeo(new RoundedBoxGeometry(BACKSPLASH_W, coveVerticalH, 0.026, 3, 0.002));
  const coveWallMesh = new THREE.Mesh(coveWallGeo, coveStainlessMat);
  coveWallMesh.name = "Backsplash_Stainless_Cove_Rise";
  coveWallMesh.position.set(0, coveVerticalH * 0.5, BACKSPLASH_Z + 0.013);
  coveWallMesh.castShadow = false;
  coveWallMesh.receiveShadow = true;
  backsplashGroup.add(coveWallMesh);

  // Crisp stainless sanitary bullnose transition trim at y = 0.08 m (disciplined satin prevents left-side glare)
  const coveCapGeo = trackGeo(new RoundedBoxGeometry(BACKSPLASH_W + 0.004, 0.007, 0.016, 3, 0.0025));
  const coveCapMesh = new THREE.Mesh(coveCapGeo, coveStainlessMat);
  coveCapMesh.name = "Backsplash_Cove_Cap_Molding";
  coveCapMesh.position.set(0, COVE_H, BACKSPLASH_Z + 0.004);
  coveCapMesh.receiveShadow = true;
  backsplashGroup.add(coveCapMesh);

  yield;

  // 3B. Kiln-Glazed Dark Obsidian-Slate Ceramic Subway-Tile Wall (y = 0.08..2.25 m, z = +0.72, 14.5 m W)
  const tileWallH = BACKSPLASH_TOP_Y - COVE_H; // 2.17 m
  const tileWallCenterY = COVE_H + tileWallH * 0.5; // 1.165 m
  const wallDepth = 0.036;

  // Solid architectural backing slab so rear/side views stay immaculate (reuses darkRecessMat)
  // castShadow disabled to prevent backsplash self-shadowing artifacts
  const wallBackGeo = trackGeo(new THREE.BoxGeometry(BACKSPLASH_W, tileWallH, wallDepth));
  const wallBackMesh = new THREE.Mesh(wallBackGeo, darkRecessMat);
  wallBackMesh.name = "Backsplash_Wall_Backing";
  wallBackMesh.position.set(0, tileWallCenterY, BACKSPLASH_Z + wallDepth * 0.5 + 0.001);
  wallBackMesh.castShadow = false;
  wallBackMesh.receiveShadow = true;
  backsplashGroup.add(wallBackMesh);

  // Front glossy subway-tile ceramic face at z = +0.720 (facing -Z toward counter/camera)
  const tileFaceGeo = trackGeo(new THREE.PlaneGeometry(BACKSPLASH_W, tileWallH));
  const tileFaceMesh = new THREE.Mesh(tileFaceGeo, subwayTileMat);
  tileFaceMesh.name = "Backsplash_Subway_Tile_Face";
  tileFaceMesh.rotation.y = Math.PI; // normal points toward -Z (viewer & counter)
  tileFaceMesh.position.set(0, tileWallCenterY, BACKSPLASH_Z);
  tileFaceMesh.receiveShadow = true;
  backsplashGroup.add(tileFaceMesh);

  // Slim brushed-steel architectural J-trim framing top and left/right edges of backsplash
  const topTrimGeo = trackGeo(new RoundedBoxGeometry(BACKSPLASH_W + 0.014, 0.012, wallDepth + 0.012, 3, 0.0028));
  const topTrimMesh = new THREE.Mesh(topTrimGeo, machinedSteelMat);
  topTrimMesh.name = "Backsplash_Top_Stainless_Trim";
  topTrimMesh.position.set(0, BACKSPLASH_TOP_Y + 0.005, BACKSPLASH_Z + wallDepth * 0.5);
  topTrimMesh.castShadow = false;
  topTrimMesh.receiveShadow = true;
  backsplashGroup.add(topTrimMesh);

  const sideTrimGeo = trackGeo(
    new RoundedBoxGeometry(0.010, BACKSPLASH_TOP_Y + 0.008, wallDepth + 0.010, 3, 0.0025),
  );
  for (const sign of [-1, 1] as const) {
    const sideTrim = new THREE.Mesh(sideTrimGeo, machinedSteelMat);
    sideTrim.position.set(sign * (BACKSPLASH_W * 0.5 + 0.004), BACKSPLASH_TOP_Y * 0.5, BACKSPLASH_Z + wallDepth * 0.5);
    sideTrim.receiveShadow = true;
    backsplashGroup.add(sideTrim);
  }

  // 3B-2. Continuous Matte Architectural Upper Exhaust Bulkhead Soffit & Far-Left Pilasters
  //       Spans full 14.5 m width cleanly above the utility shelf & ceramic tableware (y = 0.90..2.25)
  //       so desktop 16:9, ultrawide 21:9, and mobile top-left framing shows authentic kitchen architecture.
  const bulkheadH = BACKSPLASH_TOP_Y - BULKHEAD_BOTTOM_Y; // 1.35 m
  const bulkheadD = BACKSPLASH_Z - BULKHEAD_FRONT_Z; // 0.42 m
  const bulkheadCenterY = BULKHEAD_BOTTOM_Y + bulkheadH * 0.5;
  const bulkheadCenterZ = BULKHEAD_FRONT_Z + bulkheadD * 0.5;

  const bulkheadGeo = trackGeo(new THREE.BoxGeometry(BACKSPLASH_W, bulkheadH, bulkheadD));
  const bulkheadMesh = new THREE.Mesh(bulkheadGeo, bulkheadMat);
  bulkheadMesh.name = "Upper_Exhaust_Bulkhead_Soffit";
  bulkheadMesh.position.set(0, bulkheadCenterY, bulkheadCenterZ);
  bulkheadMesh.castShadow = false;
  bulkheadMesh.receiveShadow = true;
  backsplashGroup.add(bulkheadMesh);

  // Slim dark shadow-reveal channel + satin brushed-stainless lower edge trim along full bulkhead front
  const bulkheadRevealGeo = trackGeo(new THREE.BoxGeometry(BACKSPLASH_W, 0.012, 0.010));
  const bulkheadReveal = new THREE.Mesh(bulkheadRevealGeo, darkRecessMat);
  bulkheadReveal.name = "Bulkhead_Shadow_Reveal_Channel";
  bulkheadReveal.position.set(0, BULKHEAD_BOTTOM_Y + 0.016, BULKHEAD_FRONT_Z - 0.002);
  bulkheadReveal.receiveShadow = true;
  backsplashGroup.add(bulkheadReveal);

  const bulkheadTrimGeo = trackGeo(new THREE.BoxGeometry(BACKSPLASH_W, 0.010, 0.014));
  const bulkheadTrim = new THREE.Mesh(bulkheadTrimGeo, coveStainlessMat);
  bulkheadTrim.name = "Bulkhead_Lower_Stainless_Trim";
  bulkheadTrim.position.set(0, BULKHEAD_BOTTOM_Y + 0.004, BULKHEAD_FRONT_Z + 0.003);
  bulkheadTrim.receiveShadow = true;
  backsplashGroup.add(bulkheadTrim);

  // Subtle vertical brushed-stainless architectural wall pilasters rhythmically framing the extended far-left wing
  const pilasterH = BULKHEAD_BOTTOM_Y - COVE_H;
  const pilasterGeo = trackGeo(new THREE.BoxGeometry(0.068, pilasterH, 0.022));
  for (const px of [3.60, 5.45] as const) {
    const pilaster = new THREE.Mesh(pilasterGeo, coveStainlessMat);
    pilaster.name = `Backsplash_Stainless_Pilaster_${px > 4 ? "Far" : "Mid"}`;
    pilaster.position.set(px, COVE_H + pilasterH * 0.5, BACKSPLASH_Z - 0.010);
    pilaster.castShadow = false;
    pilaster.receiveShadow = true;
    backsplashGroup.add(pilaster);
  }

  // 3B-3. Full-Bleed Architectural Commercial Kitchen Room Enclosure (desktop + mobile)
  //       Eliminates any pure black void triangle at far screen-left (+X), screen-right (-X),
  //       overhead ceiling, rear behind-camera wall, or under-counter floor across all viewports.
  const enclosureGroup = new THREE.Group();
  enclosureGroup.name = "Commercial_Kitchen_Enclosure";
  group.add(enclosureGroup);

  const encWidth = ENCLOSURE_LEFT_X - ENCLOSURE_RIGHT_X + 0.30;
  const encCenterX = (ENCLOSURE_LEFT_X + ENCLOSURE_RIGHT_X) * 0.5;
  const encDepth = BACKSPLASH_Z - ENCLOSURE_REAR_Z + 0.16;
  const encCenterZ = (BACKSPLASH_Z + ENCLOSURE_REAR_Z) * 0.5 + 0.02;
  const encHeight = BACKSPLASH_TOP_Y - CABINET_BOTTOM_Y + 0.12;
  const encCenterY = (BACKSPLASH_TOP_Y + CABINET_BOTTOM_Y) * 0.5;

  // Far screen-left (+X) architectural dark charcoal-stainless pass-wall return
  const sideWallGeo = trackGeo(new THREE.PlaneGeometry(encDepth, encHeight));
  const leftReturnWall = new THREE.Mesh(sideWallGeo, bulkheadMat);
  leftReturnWall.name = "Kitchen_Left_Return_PassWall";
  leftReturnWall.rotation.y = -Math.PI * 0.5; // faces -X into kitchen
  leftReturnWall.position.set(ENCLOSURE_LEFT_X, encCenterY, encCenterZ);
  leftReturnWall.castShadow = false;
  leftReturnWall.receiveShadow = true;
  enclosureGroup.add(leftReturnWall);

  // Far screen-left lower stainless wainscot, countertop datum rail & soffit trim rail
  const returnWainscotD = BACKSPLASH_Z - COUNTER_FRONT_Z + 0.12;
  const returnWainscotCenterZ = (BACKSPLASH_Z + COUNTER_FRONT_Z) * 0.5 - 0.02;
  const returnWainscotGeo = trackGeo(new THREE.BoxGeometry(0.014, -CABINET_BOTTOM_Y, returnWainscotD));
  const leftWainscot = new THREE.Mesh(returnWainscotGeo, cabinetStainlessMat);
  leftWainscot.name = "Kitchen_Left_Return_Wainscot";
  leftWainscot.position.set(ENCLOSURE_LEFT_X - 0.008, CABINET_BOTTOM_Y * 0.5, returnWainscotCenterZ);
  leftWainscot.castShadow = false;
  leftWainscot.receiveShadow = true;
  enclosureGroup.add(leftWainscot);

  const returnRailGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.014, encDepth - 0.20));
  for (const ry of [0.0, BULKHEAD_BOTTOM_Y] as const) {
    const leftRail = new THREE.Mesh(returnRailGeo, coveStainlessMat);
    leftRail.position.set(ENCLOSURE_LEFT_X - 0.008, ry, encCenterZ);
    leftRail.castShadow = false;
    leftRail.receiveShadow = true;
    enclosureGroup.add(leftRail);
  }

  // Authentic L-return commercial stainless reach-in / pass-line equipment cabinet tucked
  // flush against the far screen-left (+X) return wall (cleanly clear of utility shelf z >= 0.545)
  const equipCabinetW = 0.50;
  const equipCabinetH = BULKHEAD_BOTTOM_Y;
  const equipCabinetD = 0.92;
  const equipCabinetX = ENCLOSURE_LEFT_X - equipCabinetW * 0.5 - 0.01;
  const equipCabinetZ = 0.05; // spans z = -0.41..+0.51 (zero overlap with shelf front z = +0.545)
  const equipBodyGeo = trackGeo(new THREE.BoxGeometry(equipCabinetW, equipCabinetH, equipCabinetD));
  const equipBody = new THREE.Mesh(equipBodyGeo, cabinetStainlessMat);
  equipBody.name = "FarLeft_Stainless_PassEquipment_Cabinet";
  equipBody.position.set(equipCabinetX, equipCabinetH * 0.5, equipCabinetZ);
  equipBody.castShadow = false;
  equipBody.receiveShadow = true;
  enclosureGroup.add(equipBody);

  // Recessed vertical center door shadow seam & twin vertical machined bar handles facing -X
  const equipFaceX = equipCabinetX - equipCabinetW * 0.5;
  const equipSeamGeo = trackGeo(new THREE.BoxGeometry(0.006, equipCabinetH - 0.04, 0.012));
  const equipSeam = new THREE.Mesh(equipSeamGeo, darkRecessMat);
  equipSeam.position.set(equipFaceX - 0.002, equipCabinetH * 0.5, equipCabinetZ);
  equipSeam.receiveShadow = true;
  enclosureGroup.add(equipSeam);

  const equipHandleGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.24, 10));
  for (const dz of [-0.045, 0.045] as const) {
    const handle = new THREE.Mesh(equipHandleGeo, machinedSteelMat);
    handle.position.set(equipFaceX - 0.020, equipCabinetH * 0.52, equipCabinetZ + dz);
    handle.castShadow = false;
    handle.receiveShadow = true;
    enclosureGroup.add(handle);
  }

  // Screen-right / world-left (-X) architectural dark charcoal-stainless pass-wall return
  // (safely clear of all cameras cam.x >= -1.55 while enclosing right/orbit rays cleanly)
  const rightReturnWall = new THREE.Mesh(sideWallGeo, bulkheadMat);
  rightReturnWall.name = "Kitchen_Right_Return_PassWall";
  rightReturnWall.rotation.y = Math.PI * 0.5; // faces +X into kitchen
  rightReturnWall.position.set(ENCLOSURE_RIGHT_X, encCenterY, encCenterZ);
  rightReturnWall.castShadow = false;
  rightReturnWall.receiveShadow = true;
  enclosureGroup.add(rightReturnWall);

  const rightCornerTrimGeo = trackGeo(new THREE.BoxGeometry(0.022, BULKHEAD_BOTTOM_Y, 0.022));
  const rightCornerTrim = new THREE.Mesh(rightCornerTrimGeo, coveStainlessMat);
  rightCornerTrim.name = "Kitchen_Right_Return_CornerTrim";
  rightCornerTrim.position.set(ENCLOSURE_RIGHT_X + 0.011, BULKHEAD_BOTTOM_Y * 0.5, BACKSPLASH_Z - 0.011);
  rightCornerTrim.castShadow = false;
  rightCornerTrim.receiveShadow = true;
  enclosureGroup.add(rightCornerTrim);

  for (const ry of [0.0, BULKHEAD_BOTTOM_Y] as const) {
    const rightRail = new THREE.Mesh(returnRailGeo, coveStainlessMat);
    rightRail.position.set(ENCLOSURE_RIGHT_X + 0.008, ry, encCenterZ);
    rightRail.castShadow = false;
    rightRail.receiveShadow = true;
    enclosureGroup.add(rightRail);
  }

  // Overhead dark architectural commercial kitchen ceiling deck
  const ceilingGeo = trackGeo(new THREE.PlaneGeometry(encWidth, encDepth));
  const ceilingMesh = new THREE.Mesh(ceilingGeo, bulkheadMat);
  ceilingMesh.name = "Kitchen_Overhead_Ceiling_Deck";
  ceilingMesh.rotation.x = Math.PI * 0.5; // faces -Y downward into kitchen
  ceilingMesh.position.set(encCenterX, ENCLOSURE_CEILING_Y, encCenterZ);
  ceilingMesh.castShadow = false;
  ceilingMesh.receiveShadow = false;
  enclosureGroup.add(ceilingMesh);

  // Rear architectural commercial kitchen wall well behind all cameras (z = -5.60)
  const rearWallGeo = trackGeo(new THREE.PlaneGeometry(encWidth, encHeight));
  const rearWallMesh = new THREE.Mesh(rearWallGeo, bulkheadMat);
  rearWallMesh.name = "Kitchen_Rear_Architectural_Wall";
  rearWallMesh.position.set(encCenterX, encCenterY, ENCLOSURE_REAR_Z);
  rearWallMesh.castShadow = false;
  rearWallMesh.receiveShadow = false;
  enclosureGroup.add(rearWallMesh);

  // Dark commercial matte slate kitchen floor seamlessly grounding the recessed toe-kick skirt
  const floorMesh = new THREE.Mesh(ceilingGeo, toeKickMat);
  floorMesh.name = "Kitchen_Commercial_Slate_Floor";
  floorMesh.rotation.x = -Math.PI * 0.5; // faces +Y upward
  floorMesh.position.set(encCenterX, CABINET_BOTTOM_Y - 0.002, encCenterZ);
  floorMesh.castShadow = false;
  floorMesh.receiveShadow = true;
  enclosureGroup.add(floorMesh);

  yield;

  // 3C. Elevated Brushed-Steel Utility Shelf (y = 0.76 m, full COUNTER_W = 14.0 m) +
  //     Under-Shelf Cool-Neutral 4200K Kitchen Task Lighting + Perforated Gusset Brackets
  const shelfGroup = new THREE.Group();
  shelfGroup.name = "Utility_Shelf_Assembly";
  backsplashGroup.add(shelfGroup);

  const shelfCenterZ = BACKSPLASH_Z - SHELF_D * 0.5; // +0.6325 m (front edge at +0.545 m)
  const shelfBottomY = SHELF_Y - SHELF_THICKNESS * 0.5;
  const shelfDeckGeo = trackGeo(
    new RoundedBoxGeometry(SHELF_W, SHELF_THICKNESS, SHELF_D, 4, 0.0032),
  );
  const shelfDeckMesh = new THREE.Mesh(shelfDeckGeo, countertopStainlessMat);
  shelfDeckMesh.name = "Utility_Shelf_Deck";
  shelfDeckMesh.position.set(0, SHELF_Y, shelfCenterZ);
  shelfDeckMesh.castShadow = true;
  shelfDeckMesh.receiveShadow = true;
  shelfGroup.add(shelfDeckMesh);

  // Upturned sanitary back lip along subway-tile wall
  const shelfBackLipGeo = trackGeo(new RoundedBoxGeometry(SHELF_W, 0.026, 0.006, 2, 0.0015));
  const shelfBackLipMesh = new THREE.Mesh(shelfBackLipGeo, machinedSteelMat);
  shelfBackLipMesh.position.set(0, SHELF_Y + 0.016, BACKSPLASH_Z - 0.003);
  shelfBackLipMesh.receiveShadow = true;
  shelfGroup.add(shelfBackLipMesh);

  // Recessed brushed-aluminum under-shelf LED channel + cool-neutral 4200K diffuser strip (#e6edf6)
  const ledStripLen = SHELF_W - 0.14;
  const ledStripZ = shelfCenterZ + 0.014;
  const ledHousingGeo = trackGeo(new RoundedBoxGeometry(ledStripLen + 0.016, 0.0075, 0.022, 2, 0.0012));
  const ledHousingMesh = new THREE.Mesh(ledHousingGeo, anodizedChannelMat);
  ledHousingMesh.name = "UnderShelf_LED_Channel";
  ledHousingMesh.position.set(0, shelfBottomY - 0.0032, ledStripZ);
  ledHousingMesh.receiveShadow = true;
  shelfGroup.add(ledHousingMesh);

  // Slim twin aluminum side glare-shield flanges flanking the recessed diffuser lens
  const ledFlangeGeo = trackGeo(new THREE.BoxGeometry(ledStripLen + 0.016, 0.0036, 0.0024));
  for (const sz of [-1, 1] as const) {
    const flange = new THREE.Mesh(ledFlangeGeo, anodizedChannelMat);
    flange.position.set(0, shelfBottomY - 0.0072, ledStripZ + sz * 0.0095);
    flange.receiveShadow = true;
    shelfGroup.add(flange);
  }

  const ledDiffuserGeo = trackGeo(new THREE.BoxGeometry(ledStripLen, 0.0024, 0.0135));
  const ledDiffuserMesh = new THREE.Mesh(ledDiffuserGeo, ledDiffuserMat);
  ledDiffuserMesh.name = "UnderShelf_LED_Diffuser_Strip";
  ledDiffuserMesh.position.set(0, shelfBottomY - 0.0072, ledStripZ);
  ledDiffuserMesh.receiveShadow = true;
  shelfGroup.add(ledDiffuserMesh);

  // Zero-cost baked additive neutral-warm 3800K downward backsplash glow wash right beneath LED strip
  // (keeps dark obsidian-slate subway tile grout & glazed bevels crisp even post-smother)
  const underShelfGlowUniforms = {
    uColor: { value: new THREE.Color("#b2c0d0") },
    uCoreColor: { value: new THREE.Color("#e0dbd0") },
    uOpacity: { value: 0.0 },
    uMode: { value: 1.0 },
  };
  const underShelfGlowMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: underShelfGlowUniforms,
      vertexShader: SIMPLE_UV_VERTEX,
      fragmentShader: UNIFIED_SOFT_WASH_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    false,
  );
  const underShelfGlowH = Math.max(0.18, shelfBottomY - COVE_H);
  const underShelfGlowGeo = trackGeo(new THREE.PlaneGeometry(ledStripLen + 0.22, underShelfGlowH));
  const underShelfGlowMesh = new THREE.Mesh(underShelfGlowGeo, underShelfGlowMat);
  underShelfGlowMesh.name = "UnderShelf_Baked_Backsplash_Glow";
  underShelfGlowMesh.rotation.y = Math.PI; // face -Z toward counter/viewer
  underShelfGlowMesh.position.set(0, COVE_H + underShelfGlowH * 0.5, BACKSPLASH_Z - 0.0014);
  underShelfGlowMesh.renderOrder = 2;
  underShelfGlowMesh.raycast = NOOP_RAYCAST;
  shelfGroup.add(underShelfGlowMesh);

  yield;

  // 3C-2. Sleek Cantilevered Brushed-Stainless Commercial Exhaust Range Hood Valence
  //       (y = 0.465..0.645, z = 0.34..0.72, w = 1.15 m, centered cleanly over the induction zone,
  //       underside clearance strictly >= 0.46 m so camera presets never clip the hood;
  //       desktop-only for crisp mobile framing)
  const HOOD_W = 1.15;
  const HOOD_BOTTOM_Y = 0.465;
  const HOOD_H = 0.18; // spans y = 0.465..0.645 (well clear below utility shelf LED channel)
  const HOOD_D = 0.38; // spans z = 0.34..0.72 (cantilevered cleanly over induction zone z = 0.28..0.64)

  const rangeHoodGroup = new THREE.Group();
  rangeHoodGroup.name = "Commercial_Range_Hood_Valence";
  rangeHoodGroup.position.set(0, HOOD_BOTTOM_Y, BACKSPLASH_Z);
  rangeHoodGroup.visible = !isMobileViewport;
  backsplashGroup.add(rangeHoodGroup);

  // Uniforms declared outside desktop-only builder so syncContactAoAndReflection() stays branch-free
  const hoodShadowUniforms = {
    uColor: { value: new THREE.Color("#06090f") },
    uOpacity: { value: 0.0 },
    uMode: { value: 4.0 },
    uParams: { value: new THREE.Vector4(0.04, 3.1, 0.68, 0.16) },
  };
  const hoodWarmGlowUniforms = {
    uColor: { value: new THREE.Color("#d9a672") },
    uCoreColor: { value: new THREE.Color("#ffe4be") },
    uOpacity: { value: 0.0 },
    uMode: { value: 3.0 },
  };
  // Shares UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT (mode 2) for warm firelight catchline on stainless hood visor lip
  const hoodLipBounceUniforms = {
    uColor: { value: new THREE.Color("#e84b0a") },
    uCoreColor: { value: new THREE.Color("#ff9a3e") },
    uOpacity: { value: 0.0 },
    uTime: { value: 0.0 },
    uCoolProgress: { value: 0.0 },
    uBounceMode: { value: 2.0 },
    uTilePitch: { value: sharedTilePitch },
    uTileOriginX: { value: BACKSPLASH_W * 0.5 },
    uCoveHeight: { value: COVE_H },
  };
  let hoodLipBounceMesh: THREE.Mesh | null = null;

  let rangeHoodBuilt = false;
  function* populateRangeHoodSteps(): Generator<void, void, void> {
    if (rangeHoodBuilt || disposed) return;
    rangeHoodBuilt = true;

    // Closed hollow-bottom commercial Type-I canopy profile (shape.x = distance forward from wall z=0.72)
    const hoodProfile = new THREE.Shape();
    hoodProfile.moveTo(0.0, HOOD_H);
    hoodProfile.lineTo(0.0, 0.0);
    hoodProfile.lineTo(0.022, 0.0);
    hoodProfile.lineTo(0.042, 0.044);
    hoodProfile.lineTo(0.346, 0.044);
    hoodProfile.lineTo(0.354, 0.006);
    hoodProfile.lineTo(HOOD_D, 0.006);
    hoodProfile.lineTo(HOOD_D, 0.068);
    hoodProfile.lineTo(0.282, HOOD_H);
    hoodProfile.closePath();

    const hoodCanopyGeo = trackGeo(
      new THREE.ExtrudeGeometry(hoodProfile, {
        depth: HOOD_W,
        bevelEnabled: true,
        bevelThickness: 0.0026,
        bevelSize: 0.0022,
        bevelSegments: 2,
      }),
    );
    hoodCanopyGeo.translate(0, 0, -HOOD_W * 0.5);
    hoodCanopyGeo.rotateY(Math.PI * 0.5); // maps extrude Z -> world X, shape.x -> world -Z (forward)
    const hoodCanopyMesh = new THREE.Mesh(hoodCanopyGeo, countertopStainlessMat);
    hoodCanopyMesh.name = "Range_Hood_Stainless_Canopy";
    hoodCanopyMesh.castShadow = true;
    hoodCanopyMesh.receiveShadow = true;
    rangeHoodGroup.add(hoodCanopyMesh);

    // Central stainless exhaust duct riser anchoring canopy cleanly into upper bulkhead soffit
    // (0.68 m wide fits neatly between left/right ceramic plate stacks at x = +0.44 and -0.48)
    const hoodRiserH = BULKHEAD_BOTTOM_Y - (HOOD_BOTTOM_Y + HOOD_H) + 0.02;
    const hoodRiserGeo = trackGeo(new THREE.BoxGeometry(0.68, hoodRiserH, 0.16));
    const hoodRiserMesh = new THREE.Mesh(hoodRiserGeo, coveStainlessMat);
    hoodRiserMesh.name = "Range_Hood_Exhaust_Chimney_Riser";
    hoodRiserMesh.position.set(0, HOOD_H + hoodRiserH * 0.5 - 0.005, -0.082);
    hoodRiserMesh.castShadow = false;
    hoodRiserMesh.receiveShadow = true;
    rangeHoodGroup.add(hoodRiserMesh);

    yield;

    // Crisp machined stainless lower capture-lip accent trim catching a sharp front specular line
    const hoodFrontLipGeo = trackGeo(new RoundedBoxGeometry(HOOD_W + 0.006, 0.007, 0.009, 2, 0.0018));
    const hoodFrontLip = new THREE.Mesh(hoodFrontLipGeo, machinedSteelMat);
    hoodFrontLip.name = "Range_Hood_Front_Visor_Lip";
    hoodFrontLip.position.set(0, 0.0075, -HOOD_D - 0.001);
    hoodFrontLip.receiveShadow = true;
    rangeHoodGroup.add(hoodFrontLip);

    // Recessed overhead station rail indicator strip on the hood front fascia (updated subtly by setZone)
    const hoodStationBezelGeo = trackGeo(new RoundedBoxGeometry(0.33, 0.0082, 0.0045, 2, 0.0012));
    const hoodStationBezel = new THREE.Mesh(hoodStationBezelGeo, darkRecessMat);
    hoodStationBezel.name = "Range_Hood_Station_Rail_Bezel";
    hoodStationBezel.position.set(0, 0.036, -HOOD_D - 0.0005);
    hoodStationBezel.receiveShadow = true;
    rangeHoodGroup.add(hoodStationBezel);

    const hoodStationLedGeo = trackGeo(new THREE.BoxGeometry(0.305, 0.0032, 0.0022));
    const hoodStationLed = new THREE.Mesh(hoodStationLedGeo, stationRailIndicatorMat);
    hoodStationLed.name = "Range_Hood_Station_Indicator";
    hoodStationLed.position.set(0, 0.036, -HOOD_D - 0.0024);
    hoodStationLed.receiveShadow = true;
    rangeHoodGroup.add(hoodStationLed);

    // Warm firelight specular bounce ribbon hugging the chamfered front stainless exhaust hood lip
    // (shares UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT -> 0 extra GLSL shader programs)
    const hoodLipBounceMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: hoodLipBounceUniforms,
        vertexShader: WORLD_POS_UV_VERTEX,
        fragmentShader: UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      false,
    );
    const hoodLipBounceGeo = trackGeo(new THREE.PlaneGeometry(HOOD_W - 0.02, 0.018));
    hoodLipBounceMesh = new THREE.Mesh(hoodLipBounceGeo, hoodLipBounceMat);
    hoodLipBounceMesh.name = "Range_Hood_Lip_Firelight_Bounce";
    hoodLipBounceMesh.rotation.set(0.14, Math.PI, 0);
    hoodLipBounceMesh.position.set(0, 0.0060, -HOOD_D - 0.0072);
    hoodLipBounceMesh.renderOrder = 2;
    hoodLipBounceMesh.raycast = NOOP_RAYCAST;
    hoodLipBounceMesh.visible = false;
    rangeHoodGroup.add(hoodLipBounceMesh);

    // Dark recessed exhaust plenum & slanted commercial baffle-filter louver strip inside underside cavity
    const baffleBankGroup = new THREE.Group();
    baffleBankGroup.name = "Range_Hood_Baffle_Filter_Bank";
    baffleBankGroup.position.set(0, 0.030, -0.152);
    baffleBankGroup.rotation.x = -0.22; // tilts gently down toward rear grease trough, clearly visible from hero camera
    rangeHoodGroup.add(baffleBankGroup);

    const baffleBankW = HOOD_W - 0.11; // 1.04 m
    const baffleBankD = 0.21;
    const baffleBackingGeo = trackGeo(new THREE.BoxGeometry(baffleBankW, 0.006, baffleBankD));
    const baffleBacking = new THREE.Mesh(baffleBackingGeo, darkRecessMat);
    baffleBacking.position.set(0, 0.006, 0);
    baffleBacking.receiveShadow = true;
    baffleBankGroup.add(baffleBacking);

    // Front & rear slim stainless grease-filter retainer rails
    const baffleRailGeo = trackGeo(new THREE.BoxGeometry(baffleBankW + 0.008, 0.008, 0.009));
    for (const sz of [-1, 1] as const) {
      const rail = new THREE.Mesh(baffleRailGeo, machinedSteelMat);
      rail.position.set(0, 0.0, sz * (baffleBankD * 0.5 - 0.004));
      rail.receiveShadow = true;
      baffleBankGroup.add(rail);
    }

    // 20 interlocking vertical gunmetal-stainless baffle louver ribs (1 InstancedMesh)
    const baffleCount = 20;
    const baffleBladeGeo = trackGeo(new RoundedBoxGeometry(0.028, 0.011, baffleBankD - 0.016, 2, 0.0015));
    const baffleInst = new THREE.InstancedMesh(baffleBladeGeo, hoodBaffleMat, baffleCount);
    baffleInst.name = "Range_Hood_Baffle_Louvers_Instanced";
    baffleInst.castShadow = false;
    baffleInst.receiveShadow = true;
    const baffleSpan = baffleBankW - 0.056;
    for (let i = 0; i < baffleCount; i++) {
      const t = baffleCount > 1 ? i / (baffleCount - 1) : 0.5;
      const bx = (t - 0.5) * baffleSpan;
      instDummy.position.set(bx, -0.002, 0);
      instDummy.rotation.set(0, 0, i % 2 === 0 ? 0.14 : -0.14);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      baffleInst.setMatrixAt(i, instDummy.matrix);
    }
    baffleInst.instanceMatrix.needsUpdate = true;
    baffleBankGroup.add(baffleInst);

    yield;

    // Twin recessed 4200K cool-neutral vapor-tight commercial range-hood task-lamp lenses tucked inside front soffit
    const hoodLampFrameGeo = trackGeo(new RoundedBoxGeometry(0.16, 0.006, 0.036, 2, 0.0015));
    const hoodLampLensGeo = trackGeo(new THREE.BoxGeometry(0.142, 0.003, 0.024));
    for (const lx of [-0.30, 0.30] as const) {
      const frame = new THREE.Mesh(hoodLampFrameGeo, darkRecessMat);
      frame.position.set(lx, 0.041, -0.305);
      frame.receiveShadow = true;
      rangeHoodGroup.add(frame);

      const lens = new THREE.Mesh(hoodLampLensGeo, hoodLampMat);
      lens.name = lx < 0 ? "Range_Hood_Task4200K_Lamp_Right" : "Range_Hood_Task4200K_Lamp_Left";
      lens.position.set(lx, 0.0385, -0.305);
      lens.receiveShadow = true;
      rangeHoodGroup.add(lens);
    }

    // Upper backsplash darkening cast-shadow wash right beneath the cantilevered range hood
    const hoodShadowMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: hoodShadowUniforms,
        vertexShader: SIMPLE_UV_VERTEX,
        fragmentShader: UNIFIED_SOFT_SHADOW_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
      false,
    );
    const hoodShadowH = 0.28;
    const hoodShadowGeo = trackGeo(new THREE.PlaneGeometry(HOOD_W + 0.24, hoodShadowH));
    const hoodShadowMesh = new THREE.Mesh(hoodShadowGeo, hoodShadowMat);
    hoodShadowMesh.name = "Hood_Backsplash_Shadow_Wash";
    hoodShadowMesh.rotation.y = Math.PI;
    hoodShadowMesh.position.set(0, -hoodShadowH * 0.5 + 0.004, -0.0020);
    hoodShadowMesh.renderOrder = 2;
    hoodShadowMesh.raycast = NOOP_RAYCAST;
    rangeHoodGroup.add(hoodShadowMesh);

    // Restrained conical cool-neutral 4200K downward task-light pools raking across dark glazed subway tiles
    // (keeps tile bevels, dark mortar grout, pan handle, and order tickets crisp even post-smother)
    const hoodWarmGlowMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: hoodWarmGlowUniforms,
        vertexShader: SIMPLE_UV_VERTEX,
        fragmentShader: UNIFIED_SOFT_WASH_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      false,
    );
    const hoodWarmGlowH = 0.44;
    const hoodWarmGlowGeo = trackGeo(new THREE.PlaneGeometry(HOOD_W + 0.08, hoodWarmGlowH));
    const hoodWarmGlowMesh = new THREE.Mesh(hoodWarmGlowGeo, hoodWarmGlowMat);
    hoodWarmGlowMesh.name = "Hood_Task4200K_Glow_Wash";
    hoodWarmGlowMesh.rotation.y = Math.PI;
    hoodWarmGlowMesh.position.set(0, -hoodWarmGlowH * 0.5 + 0.002, -0.0025);
    hoodWarmGlowMesh.renderOrder = 2;
    hoodWarmGlowMesh.raycast = NOOP_RAYCAST;
    rangeHoodGroup.add(hoodWarmGlowMesh);
  }

  if (!isMobileViewport) {
    yield* populateRangeHoodSteps();
    yield;
  }

  // 4 Commercial Stainless Gusset Brackets with cut lightening rib holes & instanced hex mounting bolts
  const bracketShape = new THREE.Shape();
  bracketShape.moveTo(0, 0);
  bracketShape.lineTo(0.145, 0);
  bracketShape.lineTo(0, -0.105);
  bracketShape.closePath();

  // Cut 3 graduated circular lightening rib holes cleanly inside the triangular gusset web
  const ribHoles: Array<[number, number, number]> = [
    [0.032, -0.028, 0.0145],
    [0.076, -0.020, 0.0095],
    [0.025, -0.062, 0.0085],
  ];
  for (const [hx, hy, hr] of ribHoles) {
    const hole = new THREE.Path();
    hole.absarc(hx, hy, hr, 0, Math.PI * 2, true);
    bracketShape.holes.push(hole);
  }

  const bracketGeo = trackGeo(
    new THREE.ExtrudeGeometry(bracketShape, {
      depth: 0.009,
      bevelEnabled: true,
      bevelThickness: 0.0014,
      bevelSize: 0.0014,
      bevelSegments: 1,
      curveSegments: 12,
    }),
  );
  // Rotate so bracket triangle spans from wall (z = +0.72) forward (-Z) and down (-Y)
  bracketGeo.rotateY(Math.PI * 0.5);

  yield;

  const bracketFlangeGeo = trackGeo(new RoundedBoxGeometry(0.028, 0.122, 0.005, 2, 0.001));
  const hexBoltHeadGeo = trackGeo(new THREE.CylinderGeometry(0.0038, 0.0038, 0.0036, 6));
  const boltWasherGeo = trackGeo(new THREE.CylinderGeometry(0.0054, 0.0054, 0.0012, 14));

  const bracketXs = [-2.6, -1.75, 1.95, 2.85, 4.15, 5.45];
  const washerInst = new THREE.InstancedMesh(boltWasherGeo, countertopStainlessMat, bracketXs.length * 4);
  washerInst.name = "ShelfBracket_Washers_Instanced";
  washerInst.castShadow = false;
  washerInst.receiveShadow = true;

  const hexBoltInst = new THREE.InstancedMesh(hexBoltHeadGeo, machinedSteelMat, bracketXs.length * 4);
  hexBoltInst.name = "ShelfBracket_HexBolts_Instanced";
  hexBoltInst.castShadow = false;
  hexBoltInst.receiveShadow = true;

  let boltIdx = 0;
  for (const bx of bracketXs) {
    const gusset = new THREE.Mesh(bracketGeo, machinedSteelMat);
    gusset.position.set(bx - 0.0045, shelfBottomY, BACKSPLASH_Z - 0.002);
    gusset.castShadow = false;
    gusset.receiveShadow = true;
    shelfGroup.add(gusset);

    const wallFlange = new THREE.Mesh(bracketFlangeGeo, machinedSteelMat);
    wallFlange.position.set(bx, shelfBottomY - 0.058, BACKSPLASH_Z - 0.0025);
    wallFlange.receiveShadow = true;
    shelfGroup.add(wallFlange);

    // Twin stainless hex mounting bolts + washers securing each wall flange to the tile wall
    for (const boltDy of [-0.018, -0.098] as const) {
      for (const sideX of [-0.0075, 0.0075] as const) {
        instDummy.rotation.set(Math.PI * 0.5, 0, 0);
        instDummy.scale.set(1, 1, 1);

        instDummy.position.set(bx + sideX, shelfBottomY + boltDy, BACKSPLASH_Z - 0.0056);
        instDummy.updateMatrix();
        washerInst.setMatrixAt(boltIdx, instDummy.matrix);

        instDummy.position.set(bx + sideX, shelfBottomY + boltDy, BACKSPLASH_Z - 0.0078);
        instDummy.updateMatrix();
        hexBoltInst.setMatrixAt(boltIdx, instDummy.matrix);

        boltIdx++;
      }
    }
  }
  washerInst.instanceMatrix.needsUpdate = true;
  hexBoltInst.instanceMatrix.needsUpdate = true;
  shelfGroup.add(washerInst, hexBoltInst);

  yield;

  // Stacked Ceramic Restaurant Plates & Prep Bowls resting cleanly atop the elevated shelf
  // 26 ceramic pieces consolidated into 3 InstancedMeshes (castShadow = false, desktop-only visibility
  // since elevated shelf tableware sits above the portrait mobile viewport).
  const shelfTablewareGroup = new THREE.Group();
  shelfTablewareGroup.name = "Shelf_Ceramic_Tableware_Group";
  shelfTablewareGroup.visible = !isMobileViewport;
  shelfGroup.add(shelfTablewareGroup);

  const shelfTopY = SHELF_Y + SHELF_THICKNESS * 0.5;
  const dinnerPlateGeo = trackGeo(createCeramicPlateGeometry(0.074, 0.0155));
  const saladPlateGeo = trackGeo(createCeramicPlateGeometry(0.061, 0.0135));
  yield;
  const prepBowlGeo = trackGeo(createCeramicBowlGeometry(0.048, 0.036));

  interface PlateStackSpec {
    x: number;
    z: number;
    count: number;
    stepY: number;
  }

  const buildInstancedPlateStacks = (
    name: string,
    geo: THREE.BufferGeometry,
    stacks: PlateStackSpec[],
  ): THREE.InstancedMesh => {
    const total = stacks.reduce((sum, s) => sum + s.count, 0);
    const mesh = new THREE.InstancedMesh(geo, ceramicMat, total);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;

    let idx = 0;
    for (const stack of stacks) {
      for (let i = 0; i < stack.count; i++) {
        // Subtle organic micro-offset (<1.2 mm) so stacks look hand-stacked in a real kitchen
        const jitterX = Math.sin(i * 2.4 + stack.x * 11) * 0.001;
        const jitterZ = Math.cos(i * 1.9 + stack.x * 7) * 0.001;
        instDummy.position.set(stack.x + jitterX, shelfTopY + i * stack.stepY, stack.z + jitterZ);
        instDummy.rotation.set(0, 0, 0);
        instDummy.scale.set(1, 1, 1);
        instDummy.updateMatrix();
        mesh.setMatrixAt(idx++, instDummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    shelfTablewareGroup.add(mesh);
    return mesh;
  };

  // Screen-left (+X) and screen-right (-X) ceramic plate & prep bowl stacks (15 + 8 + 3 = 26)
  buildInstancedPlateStacks("Shelf_DinnerPlates_Instanced", dinnerPlateGeo, [
    { x: 0.94, z: shelfCenterZ - 0.002, count: 5, stepY: 0.0105 },
    { x: 0.68, z: shelfCenterZ - 0.001, count: 5, stepY: 0.0105 },
    { x: -0.48, z: shelfCenterZ - 0.002, count: 5, stepY: 0.0105 },
  ]);
  buildInstancedPlateStacks("Shelf_SaladPlates_Instanced", saladPlateGeo, [
    { x: 0.44, z: shelfCenterZ + 0.004, count: 4, stepY: 0.0095 },
    { x: -0.98, z: shelfCenterZ + 0.002, count: 4, stepY: 0.0095 },
  ]);
  buildInstancedPlateStacks("Shelf_PrepBowls_Instanced", prepBowlGeo, [
    { x: -0.74, z: shelfCenterZ + 0.006, count: 3, stepY: 0.0185 },
  ]);

  yield;

  // Saturated live warm orange grazing firelight reflection across the beveled dark obsidian-slate
  // subway tiles and stainless sanitary splash lip behind the skillet (#ea520e)
  // (shares UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT with Countertop_Firelight_Bounce)
  const fireBounceUniforms = {
    uColor: { value: new THREE.Color("#e84b0a") },
    uCoreColor: { value: new THREE.Color("#ff9234") },
    uOpacity: { value: 0.0 },
    uTime: { value: 0.0 },
    uCoolProgress: { value: 0.0 },
    uBounceMode: { value: 0.0 },
    uTilePitch: { value: sharedTilePitch },
    uTileOriginX: { value: BACKSPLASH_W * 0.5 },
    uCoveHeight: { value: COVE_H },
  };
  const fireBounceMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: fireBounceUniforms,
      vertexShader: WORLD_POS_UV_VERTEX,
      fragmentShader: UNIFIED_FIRELIGHT_BOUNCE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    false,
  );
  const fireBounceGeo = trackGeo(new THREE.PlaneGeometry(1.84, 0.62));
  const fireBounceMesh = new THREE.Mesh(fireBounceGeo, fireBounceMat);
  fireBounceMesh.name = "Backsplash_Firelight_Bounce";
  fireBounceMesh.rotation.y = Math.PI;
  fireBounceMesh.position.set(0, 0.312, BACKSPLASH_Z - 0.0022);
  fireBounceMesh.renderOrder = 2;
  fireBounceMesh.raycast = NOOP_RAYCAST;
  backsplashGroup.add(fireBounceMesh);

  // 3D. Sleek Wall-Mounted Brushed-Stainless Pass-Line Order/Ticket Rail
  //     at (x = +0.12, y = 0.305, z = 0.708) cleanly below the cantilevered range hood
  //     with 3 crisp buff manila paper kitchen tickets (zero extra PointLights).
  const ticketRailGroup = new THREE.Group();
  ticketRailGroup.name = "Commercial_PassLine_Ticket_Rail";
  ticketRailGroup.position.set(0.12, 0.305, 0.708);
  backsplashGroup.add(ticketRailGroup);

  const ticketRailW = 0.54;
  const ticketRailH = 0.030;
  const ticketRailD = 0.016;
  const ticketRailBarGeo = trackGeo(new RoundedBoxGeometry(ticketRailW, ticketRailH, ticketRailD, 3, 0.0022));
  const ticketRailBar = new THREE.Mesh(ticketRailBarGeo, machinedSteelMat);
  ticketRailBar.name = "Ticket_Rail_Stainless_Bar";
  ticketRailBar.castShadow = false;
  ticketRailBar.receiveShadow = true;
  ticketRailGroup.add(ticketRailBar);

  // Dark recessed marble-grip channel groove along bottom edge of check rail
  const ticketSlotGeo = trackGeo(new THREE.BoxGeometry(ticketRailW - 0.018, 0.0036, 0.005));
  const ticketSlot = new THREE.Mesh(ticketSlotGeo, darkRecessMat);
  ticketSlot.position.set(0, -ticketRailH * 0.5 + 0.001, -0.001);
  ticketSlot.receiveShadow = true;
  ticketRailGroup.add(ticketSlot);

  // Brushed stainless end-cap rivets framing left & right ends of rail (reuses machinedSteelMat)
  const railCapGeo = trackGeo(new RoundedBoxGeometry(0.008, ticketRailH + 0.003, ticketRailD + 0.003, 2, 0.0015));
  for (const sx of [-1, 1] as const) {
    const cap = new THREE.Mesh(railCapGeo, machinedSteelMat);
    cap.position.set(sx * (ticketRailW * 0.5 + 0.002), 0, 0);
    cap.receiveShadow = true;
    ticketRailGroup.add(cap);
  }

  // Recessed pass-line ticket-rail clip bays & crisp brushed-stainless spring-pinch clip fasteners
  // (3 InstancedMeshes, 0 new materials/shaders): 3 clips visibly grip the hanging order tickets
  // across their top margin + 2 vacant late-night line slots sit flush in the rail channel.
  const clipBayXs = [0.228, 0.165, 0.008, -0.155, -0.228];
  const clipBayOccupied = [false, true, true, true, false];
  const clipRecessGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.0125, 0.0048));
  const clipRecessesInst = new THREE.InstancedMesh(clipRecessGeo, darkRecessMat, clipBayXs.length);
  clipRecessesInst.name = "Ticket_Rail_ClipRecesses_Instanced";
  clipRecessesInst.castShadow = false;
  clipRecessesInst.receiveShadow = true;

  // Crisp bright machined-stainless clip hardware material (clones Prototype 1 brushed-steel
  // WebGLProgram -> 0 new shaders, distinct specular catch on pass-line clip jaws & rivets).
  const ticketClipSteelMat = trackMat(machinedSteelMat.clone());
  ticketClipSteelMat.color.set("#8f9caf");
  ticketClipSteelMat.metalness = 0.84;
  ticketClipSteelMat.roughness = steelMaps ? 0.68 : 0.32;
  ticketClipSteelMat.envMapIntensity = 0.74;

  const springClipGeo = trackGeo(new RoundedBoxGeometry(0.0175, 0.0145, 0.0058, 2, 0.0014));
  const springClipsInst = new THREE.InstancedMesh(springClipGeo, ticketClipSteelMat, clipBayXs.length);
  springClipsInst.name = "Ticket_Rail_SpringClips_Instanced";
  springClipsInst.castShadow = false;
  springClipsInst.receiveShadow = true;

  // Front stainless pinch-jaw tongue descending cleanly over each hanging ticket's top margin
  const clipJawGeo = trackGeo(new RoundedBoxGeometry(0.0145, 0.0115, 0.0028, 2, 0.0009));
  const clipJawsInst = new THREE.InstancedMesh(clipJawGeo, ticketClipSteelMat, clipBayXs.length);
  clipJawsInst.name = "Ticket_Rail_ClipJaws_Instanced";
  clipJawsInst.castShadow = false;
  clipJawsInst.receiveShadow = true;

  for (let i = 0; i < clipBayXs.length; i++) {
    const cx = clipBayXs[i];
    const occupied = clipBayOccupied[i];
    instDummy.position.set(cx, -ticketRailH * 0.5 + 0.0070, -ticketRailD * 0.5 + 0.0014);
    instDummy.rotation.set(0, 0, 0);
    instDummy.scale.set(1, 1, 1);
    instDummy.updateMatrix();
    clipRecessesInst.setMatrixAt(i, instDummy.matrix);

    instDummy.position.set(cx, -ticketRailH * 0.5 + 0.0044, -ticketRailD * 0.5 - 0.0014);
    instDummy.rotation.set(occupied ? 0.14 : 0.06, 0, 0);
    instDummy.updateMatrix();
    springClipsInst.setMatrixAt(i, instDummy.matrix);

    // Occupied spring jaws angle forward to pinch the ticket paper cleanly at y = -0.015..-0.022
    instDummy.position.set(
      cx,
      -ticketRailH * 0.5 - (occupied ? 0.0038 : 0.0016),
      occupied ? -0.0026 : -0.0044,
    );
    instDummy.rotation.set(occupied ? -0.14 : -0.04, 0, 0);
    instDummy.scale.set(1, 1, 1);
    instDummy.updateMatrix();
    clipJawsInst.setMatrixAt(i, instDummy.matrix);
  }
  clipRecessesInst.instanceMatrix.needsUpdate = true;
  springClipsInst.instanceMatrix.needsUpdate = true;
  clipJawsInst.instanceMatrix.needsUpdate = true;
  ticketRailGroup.add(clipRecessesInst, springClipsInst, clipJawsInst);

  // Desktop-only fine pass-line hardware (recessed pinch-grip rollers, clip spring-pin rivets &
  // stainless fascia mount screws) hidden on mobile via setViewportMobile().
  const ticketRailDesktopDetailGroup = new THREE.Group();
  ticketRailDesktopDetailGroup.name = "Ticket_Rail_Desktop_Detail";
  ticketRailDesktopDetailGroup.visible = !isMobileViewport;
  ticketRailGroup.add(ticketRailDesktopDetailGroup);

  const gripRollerGeo = trackGeo(new THREE.CylinderGeometry(0.0024, 0.0024, 0.014, 8));
  const gripRollersInst = new THREE.InstancedMesh(gripRollerGeo, machinedSteelMat, clipBayXs.length);
  gripRollersInst.name = "Ticket_Rail_GripRollers_Instanced";
  gripRollersInst.castShadow = false;
  gripRollersInst.receiveShadow = true;

  const clipRivetGeo = trackGeo(new THREE.CylinderGeometry(0.0018, 0.0018, 0.0022, 8));
  const clipRivetsInst = new THREE.InstancedMesh(clipRivetGeo, ticketClipSteelMat, clipBayXs.length);
  clipRivetsInst.name = "Ticket_Rail_ClipRivets_Instanced";
  clipRivetsInst.castShadow = false;
  clipRivetsInst.receiveShadow = true;

  for (let i = 0; i < clipBayXs.length; i++) {
    const cx = clipBayXs[i];
    const occupied = clipBayOccupied[i];
    instDummy.position.set(cx, -ticketRailH * 0.5 + 0.0032, -ticketRailD * 0.5 + 0.0018);
    instDummy.rotation.set(0, 0, Math.PI * 0.5);
    instDummy.scale.set(1, 1, 1);
    instDummy.updateMatrix();
    gripRollersInst.setMatrixAt(i, instDummy.matrix);

    instDummy.position.set(
      cx,
      -ticketRailH * 0.5 - (occupied ? 0.0026 : 0.0008),
      occupied ? -0.0042 : -0.0058,
    );
    instDummy.rotation.set(Math.PI * 0.5, 0, 0);
    instDummy.updateMatrix();
    clipRivetsInst.setMatrixAt(i, instDummy.matrix);
  }
  gripRollersInst.instanceMatrix.needsUpdate = true;
  clipRivetsInst.instanceMatrix.needsUpdate = true;
  ticketRailDesktopDetailGroup.add(gripRollersInst, clipRivetsInst);

  const railScrewGeo = trackGeo(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0022, 6));
  const railScrewsInst = new THREE.InstancedMesh(railScrewGeo, machinedSteelMat, 2);
  railScrewsInst.name = "Ticket_Rail_MountScrews_Instanced";
  railScrewsInst.castShadow = false;
  railScrewsInst.receiveShadow = true;
  for (let i = 0; i < 2; i++) {
    const sx = i === 0 ? -1 : 1;
    instDummy.position.set(sx * (ticketRailW * 0.5 - 0.016), 0.0055, -ticketRailD * 0.5 - 0.0008);
    instDummy.rotation.set(Math.PI * 0.5, 0, 0);
    instDummy.scale.set(1, 1, 1);
    instDummy.updateMatrix();
    railScrewsInst.setMatrixAt(i, instDummy.matrix);
  }
  railScrewsInst.instanceMatrix.needsUpdate = true;
  ticketRailDesktopDetailGroup.add(railScrewsInst);

  yield;

  // Subtle recessed station status indicator pip on the pass-line ticket rail (visible on desktop & mobile;
  // synced with setZone() alongside the overhead hood station rail without washing out stainless steel).
  const railStationBezelGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.0062, 0.0026));
  const railStationBezel = new THREE.Mesh(railStationBezelGeo, darkRecessMat);
  railStationBezel.name = "Ticket_Rail_Station_Bezel";
  railStationBezel.position.set(-ticketRailW * 0.5 + 0.044, 0.0055, -ticketRailD * 0.5 - 0.0002);
  railStationBezel.receiveShadow = true;
  ticketRailGroup.add(railStationBezel);

  const railStationPipGeo = trackGeo(new THREE.BoxGeometry(0.016, 0.0028, 0.0020));
  const railStationPip = new THREE.Mesh(railStationPipGeo, stationRailIndicatorMat);
  railStationPip.name = "Ticket_Rail_Station_Indicator";
  railStationPip.position.set(-ticketRailW * 0.5 + 0.044, 0.0055, -ticketRailD * 0.5 - 0.0012);
  railStationPip.receiveShadow = true;
  ticketRailGroup.add(railStationPip);

  // Fire-coupled directional warm bounce uniforms for the 3 hanging matte cream order tickets:
  // illuminates curled lower paper edges naturally during 482°C flare-up while keeping printed ink crisp,
  // and cools cleanly to soft matte cream paper luminance (never flat/overbright) when smothered to 68°C.
  const ticketPaperBounceUniforms = {
    uTicketFireWarm: { value: 0.0 },
    uTicketTime: { value: 0.0 },
    uTicketCool: { value: 1.0 },
    uTicketFade: { value: 0.0 },
  };
  const ticketPaperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#ffffff"),
      map: kitchenTicketAtlasTex,
      emissive: new THREE.Color("#000000"),
      emissiveIntensity: 0,
      metalness: 0.0,
      roughness: 0.90,
      envMapIntensity: 0.36,
    }),
    true,
    true,
  );
  ticketPaperMat.customProgramCacheKey = () => "kitchen-ticket-fire-bounce-v2";
  ticketPaperMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTicketFireWarm = ticketPaperBounceUniforms.uTicketFireWarm;
    shader.uniforms.uTicketTime = ticketPaperBounceUniforms.uTicketTime;
    shader.uniforms.uTicketCool = ticketPaperBounceUniforms.uTicketCool;
    shader.uniforms.uTicketFade = ticketPaperBounceUniforms.uTicketFade;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vTicketWorldPos;
varying vec2 vTicketPaperUv;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
vTicketWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vTicketPaperUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTicketFireWarm;
uniform float uTicketTime;
uniform float uTicketCool;
uniform float uTicketFade;
varying vec3 vTicketWorldPos;
varying vec2 vTicketPaperUv;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float pyRailShade = smoothstep( 0.0, 0.24, 1.0 - vTicketPaperUv.y );
float pyBottomCurlCatch = mix( 0.26, 1.0, pow( max( clamp( 1.0 - vTicketPaperUv.y, 0.0, 1.0 ), 1e-4 ), 1.25 ) );
float pySkilletDx = ( vTicketWorldPos.x - 0.03 ) / 0.34;
float pySkilletProx = exp( -( pySkilletDx * pySkilletDx ) );
float pyTicketCool = clamp( uTicketCool, 0.0, 1.0 );
float pyTicketShutoff = 1.0 - smoothstep( 0.84, 0.995, pyTicketCool );
float pyFlickerDamp = mix( 1.0, 0.14, pyTicketCool );
float pyTicketWave = 1.0 - 0.10 * pyFlickerDamp
  + 0.10 * pyFlickerDamp * sin( uTicketTime * 8.4 + vTicketWorldPos.x * 16.0 - vTicketPaperUv.y * 5.0 )
  * cos( uTicketTime * 5.9 - vTicketWorldPos.x * 9.5 );
float pyWarmField = clamp( uTicketFireWarm, 0.0, 1.0 ) * pyTicketShutoff
  * pyBottomCurlCatch * pyRailShade * ( 0.44 + 0.56 * pySkilletProx ) * pyTicketWave;
vec3 pyFireBounceTint = mix(
  vec3( 0.86, 0.28, 0.045 ),
  vec3( 1.00, 0.56, 0.18 ),
  clamp( pyBottomCurlCatch * pySkilletProx * 0.72, 0.0, 1.0 )
);
vec3 pyPaperAmbient = vec3( 0.022, 0.019, 0.015 ) * pyRailShade * clamp( uTicketFade, 0.0, 1.0 );
vec3 pyPaperBounce = ( pyPaperAmbient + pyFireBounceTint * pyWarmField * 0.42 ) * diffuseColor.rgb;
totalEmissiveRadiance = min( totalEmissiveRadiance * diffuseColor.rgb + pyPaperBounce, vec3( 0.46, 0.28, 0.12 ) );`,
      );
  };

  const ticketShadowEntries: Array<{ uniform: { value: number }; baseOpacity: number }> = [];

  // Deep architectural wall drop-shadow bar directly beneath Ticket_Rail_Stainless_Bar
  const railShadowH = 0.036;
  const railShadowGeo = trackGeo(new THREE.PlaneGeometry(ticketRailW + 0.036, railShadowH));
  railShadowGeo.translate(0, -railShadowH * 0.5, 0);
  const uRailShadowOpacity = { value: 0.48 };
  const railShadowMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color("#05080d") },
        uOpacity: uRailShadowOpacity,
        uMode: { value: 4.0 },
        uParams: { value: new THREE.Vector4(0.08, 4.2, 0.76, 0.07) },
      },
      vertexShader: SIMPLE_UV_VERTEX,
      fragmentShader: UNIFIED_SOFT_SHADOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
    }),
    false,
  );
  const railShadowMesh = new THREE.Mesh(railShadowGeo, railShadowMat);
  railShadowMesh.name = "Ticket_Rail_Drop_Shadow";
  railShadowMesh.position.set(0, -ticketRailH * 0.5 + 0.003, 0.0090);
  railShadowMesh.rotation.y = Math.PI;
  railShadowMesh.renderOrder = 2;
  railShadowMesh.raycast = NOOP_RAYCAST;
  ticketRailGroup.add(railShadowMesh);
  ticketShadowEntries.push({ uniform: uRailShadowOpacity, baseOpacity: 0.48 });

  // Single shared shadow material reused by all 3 hanging order tickets
  const uTicketShadowOpacity = { value: 0.46 };
  const sharedTicketShadowMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color("#06090f") },
        uOpacity: uTicketShadowOpacity,
        uMode: { value: 3.0 },
        uParams: { value: new THREE.Vector4(0, 0, 0, 0) },
      },
      vertexShader: SIMPLE_UV_VERTEX,
      fragmentShader: UNIFIED_SOFT_SHADOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
    }),
    false,
  );
  ticketShadowEntries.push({ uniform: uTicketShadowOpacity, baseOpacity: 0.46 });

  const ticketSpecs: ReadonlyArray<{
    x: number;
    w: number;
    h: number;
    curl: number;
    rotZ: number;
    cornerTwist: number;
  }> = [
    { x: 0.165, w: 0.066, h: 0.088, curl: 0.0088, rotZ: 0.022, cornerTwist: 0.0022 },
    { x: 0.008, w: 0.068, h: 0.098, curl: 0.0108, rotZ: -0.016, cornerTwist: -0.0026 },
    { x: -0.155, w: 0.065, h: 0.084, curl: 0.0082, rotZ: 0.018, cornerTwist: 0.0019 },
  ];

  for (let i = 0; i < ticketSpecs.length; i++) {
    const spec = ticketSpecs[i];
    const shadowW = spec.w + 0.020;
    const shadowH = spec.h + 0.018;
    const shadowGeo = trackGeo(new THREE.PlaneGeometry(shadowW, shadowH));
    shadowGeo.translate(0, -shadowH * 0.5 + 0.004, 0);
    const shadowMesh = new THREE.Mesh(shadowGeo, sharedTicketShadowMat);
    shadowMesh.name = `Kitchen_Order_Ticket_Shadow_${i + 1}`;
    shadowMesh.position.set(spec.x - 0.0028, -ticketRailH * 0.5 + 0.0005, 0.0084);
    shadowMesh.rotation.set(0, Math.PI, spec.rotZ);
    shadowMesh.renderOrder = 3;
    shadowMesh.raycast = NOOP_RAYCAST;
    ticketRailGroup.add(shadowMesh);

    const slotCount = KITCHEN_TICKET_SPECS.length;
    const slotIdx = i % slotCount;
    const uMin = (slotIdx + 0.012) / slotCount;
    const uMax = (slotIdx + 0.988) / slotCount;
    const tGeo = trackGeo(
      createHangingTicketGeometry(spec.w, spec.h, spec.curl, uMin, uMax, spec.cornerTwist),
    );
    const tMesh = new THREE.Mesh(tGeo, ticketPaperMat);
    tMesh.name = `Kitchen_Order_Ticket_${i + 1}`;
    tMesh.position.set(spec.x, -ticketRailH * 0.5 + 0.002, 0.001);
    tMesh.rotation.set(0, Math.PI, spec.rotZ);
    tMesh.castShadow = false;
    tMesh.receiveShadow = true;
    ticketRailGroup.add(tMesh);
  }

  // =========================================================================
  // 4. AUTHENTIC KITCHEN PROPS (Hero cluster on screen-left +X, walnut prep
  //    block + draped towel + smoked-stoneware salt cellar on screen-right -X)
  // =========================================================================
  yield;

  const propsGroup = new THREE.Group();
  propsGroup.name = "Kitchen_Counter_Props";
  group.add(propsGroup);

  interface PropAoEntry {
    uniform: { value: number };
    baseOpacity: number;
  }
  const propAoEntries: PropAoEntry[] = [];

  const addPropContactAO = (
    parent: THREE.Object3D,
    name: string,
    width: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    shape: "radial" | "rect",
    inner: number,
    baseOpacity: number,
    rotY = 0,
  ) => {
    const uOpacity = { value: baseOpacity };
    const mat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color("#0b1220") },
          uOpacity,
          uMode: { value: shape === "radial" ? 0.0 : 1.0 },
          uParams: { value: new THREE.Vector4(inner, 0, 0, 0) },
        },
        vertexShader: SIMPLE_UV_VERTEX,
        fragmentShader: UNIFIED_SOFT_SHADOW_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
      false,
    );
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(width, depth)), mat);
    mesh.name = name;
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.rotation.z = -rotY;
    mesh.position.set(x, y, z);
    mesh.renderOrder = 2;
    mesh.raycast = NOOP_RAYCAST;
    parent.add(mesh);
    propAoEntries.push({ uniform: uOpacity, baseOpacity });
  };

  // -------------------------------------------------------------------------
  // 4A. Screen-Left-Rear Hero Prop Cluster (x = +1.48..+1.84, z = 0.59..0.63):
  //     With hero camera at (-0.99, 0.47, -0.61), +X projects to screen-left
  //     so 100% of the EVOO bottle, stainless crock & basil pot sit tightly
  //     inside the frame and completely clear of .action-mode-switcher!
  // -------------------------------------------------------------------------
  const leftCluster = new THREE.Group();
  leftCluster.name = "ScreenLeft_Hero_Prop_Cluster";
  leftCluster.visible = !isMobileViewport;
  propsGroup.add(leftCluster);

  // Desktop-only screen-left hero prop cluster (crock, utensils, EVOO bottle, basil pot)
  // Skipped on mobile initial build to save ~30 geometries & 2 desktop-only shader programs;
  // lazily populated if resized to desktop via setViewportMobile(false).
  let leftClusterBuilt = false;
  function* populateLeftClusterSteps(): Generator<void, void, void> {
    if (leftClusterBuilt || disposed) return;
    leftClusterBuilt = true;

  // 1) Spun Stainless Utensil Crock at (x = +1.68, z = 0.63)
  const crockGroup = new THREE.Group();
  crockGroup.name = "Stainless_Utensil_Crock";
  crockGroup.position.set(1.68, 0, 0.63);
  leftCluster.add(crockGroup);
  addPropContactAO(crockGroup, "Crock_Contact_AO", 0.160, 0.160, 0, 0.0006, 0, "radial", 0.60, 0.58);

  const crockPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.002),
    new THREE.Vector2(0.049, 0.002),
    new THREE.Vector2(0.052, 0.005),
    new THREE.Vector2(0.053, 0.140),
    new THREE.Vector2(0.0555, 0.145), // rolled stainless top lip bead
    new THREE.Vector2(0.052, 0.1475),
    new THREE.Vector2(0.049, 0.144),
    new THREE.Vector2(0.0485, 0.010),
    new THREE.Vector2(0.0, 0.010),
  ];
  const crockGeo = trackGeo(new THREE.LatheGeometry(crockPts, 32));
  const crockMesh = new THREE.Mesh(crockGeo, machinedSteelMat);
  crockMesh.castShadow = false;
  crockMesh.receiveShadow = true;
  crockGroup.add(crockMesh);

  // Dark inner shadow disc inside bottom of crock
  const crockInnerShadowGeo = trackGeo(new THREE.CircleGeometry(0.047, 24));
  const crockInnerShadow = new THREE.Mesh(crockInnerShadowGeo, darkRecessMat);
  crockInnerShadow.rotation.x = -Math.PI * 0.5;
  crockInnerShadow.position.y = 0.014;
  crockInnerShadow.receiveShadow = true;
  crockGroup.add(crockInnerShadow);

  // Utensil 1: Sculpted curved-scoop wooden tasting spoon (trimmed 0.118 m shaft to clear .action-mode-switcher)
  const woodSpoonGroup = new THREE.Group();
  woodSpoonGroup.name = "Sculpted_Wooden_Spoon";
  woodSpoonGroup.position.set(-0.014, 0.078, 0.008);
  woodSpoonGroup.rotation.set(0.14, 0.32, 0.21);
  const woodHandleGeo = trackGeo(new THREE.CylinderGeometry(0.0046, 0.0056, 0.118, 16));
  const woodHandle = new THREE.Mesh(woodHandleGeo, woodSpoonWarmMat);
  woodHandle.scale.set(1.0, 1.0, 0.72); // subtle oval grip profile
  woodHandle.castShadow = false;
  woodHandle.receiveShadow = true;
  woodSpoonGroup.add(woodHandle);

  const woodScoopGeo = trackGeo(createWoodenSpoonBowlGeometry());
  const woodScoop = new THREE.Mesh(woodScoopGeo, woodSpoonWarmMat);
  woodScoop.position.set(0, 0.054, 0.001);
  woodScoop.rotation.x = 0.12;
  woodScoop.castShadow = false;
  woodScoop.receiveShadow = true;
  woodSpoonGroup.add(woodScoop);
  crockGroup.add(woodSpoonGroup);

  yield;

  // Utensil 2: Slotted stainless commercial chef skimmer (trimmed 0.116 m shaft to clear .action-mode-switcher)
  const skimmerGroup = new THREE.Group();
  skimmerGroup.name = "Slotted_Stainless_Chef_Skimmer";
  skimmerGroup.position.set(0.012, 0.080, -0.008);
  skimmerGroup.rotation.set(-0.10, -0.24, -0.18);

  const skimmerShaftGeo = trackGeo(new THREE.CylinderGeometry(0.0032, 0.0036, 0.116, 14));
  const skimmerShaft = new THREE.Mesh(skimmerShaftGeo, machinedSteelMat);
  skimmerShaft.castShadow = false;
  skimmerShaft.receiveShadow = true;
  skimmerGroup.add(skimmerShaft);

  // Slightly angled neck collar transitioning into the perforated skimmer basket
  const skimmerNeckGeo = trackGeo(new RoundedBoxGeometry(0.011, 0.020, 0.003, 2, 0.001));
  const skimmerNeck = new THREE.Mesh(skimmerNeckGeo, machinedSteelMat);
  skimmerNeck.position.set(0, 0.060, 0.001);
  skimmerNeck.receiveShadow = true;
  skimmerGroup.add(skimmerNeck);

  const skimmerHeadGeo = trackGeo(createSkimmerHeadGeometry(0.031));
  const skimmerHead = new THREE.Mesh(skimmerHeadGeo, machinedSteelMat);
  skimmerHead.position.set(0, 0.092, 0.004);
  skimmerHead.rotation.x = -0.18;
  skimmerHead.castShadow = false;
  skimmerHead.receiveShadow = true;
  skimmerGroup.add(skimmerHead);

  const skimmerRimGeo = trackGeo(new THREE.TorusGeometry(0.0312, 0.0016, 10, 24));
  const skimmerRim = new THREE.Mesh(skimmerRimGeo, machinedSteelMat);
  skimmerRim.position.copy(skimmerHead.position);
  skimmerRim.rotation.copy(skimmerHead.rotation);
  skimmerRim.receiveShadow = true;
  skimmerGroup.add(skimmerRim);
  crockGroup.add(skimmerGroup);

  yield;

  // Utensil 3: Commercial spring-loaded stainless kitchen tongs (trimmed 0.118 m arms to clear .action-mode-switcher)
  const tongsGroup = new THREE.Group();
  tongsGroup.name = "Stainless_Kitchen_Tongs";
  tongsGroup.position.set(0.002, 0.050, 0.016);
  tongsGroup.rotation.set(0.18, 0.58, -0.06);

  const tongArmGeo = trackGeo(new RoundedBoxGeometry(0.0095, 0.118, 0.0032, 2, 0.001));
  const tongPaddleGeo = trackGeo(new RoundedBoxGeometry(0.016, 0.036, 0.003, 3, 0.0014));
  const tongScallopGeo = trackGeo(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0032, 10));

  for (const side of [-1, 1] as const) {
    const armPivot = new THREE.Group();
    armPivot.position.set(0, 0, 0);
    armPivot.rotation.z = side * 0.075;
    tongsGroup.add(armPivot);

    const arm = new THREE.Mesh(tongArmGeo, machinedSteelMat);
    arm.position.set(side * 0.0045, 0.059, 0);
    arm.castShadow = false;
    arm.receiveShadow = true;
    armPivot.add(arm);

    const paddle = new THREE.Mesh(tongPaddleGeo, machinedSteelMat);
    paddle.position.set(side * 0.0055, 0.125, 0);
    paddle.rotation.z = -side * 0.14;
    paddle.castShadow = false;
    paddle.receiveShadow = true;
    armPivot.add(paddle);

    // Classic scalloped gripping teeth along tong tip rim
    for (const ty of [-0.009, 0.0, 0.009] as const) {
      const scallop = new THREE.Mesh(tongScallopGeo, machinedSteelMat);
      scallop.rotation.z = Math.PI * 0.5;
      scallop.position.set(side * 0.0015, 0.125 + ty, 0);
      scallop.receiveShadow = true;
      armPivot.add(scallop);
    }
  }

  // Sliding stainless locking collar ring around lower tongs (reuses machinedSteelMat)
  const tongLockGeo = trackGeo(new THREE.TorusGeometry(0.011, 0.0018, 10, 20));
  const tongLock = new THREE.Mesh(tongLockGeo, machinedSteelMat);
  tongLock.rotation.x = Math.PI * 0.5;
  tongLock.position.set(0, 0.060, 0);
  tongLock.receiveShadow = true;
  tongsGroup.add(tongLock);
  crockGroup.add(tongsGroup);

  yield;

  // 2) Translucent Glass Olive-Oil Bottle + Golden-Amber Fresnel EVOO + Embossed Label +
  //    Stainless Gravity Pour Spout (x = +1.42, z = 0.56 — zero bottle/crock overlap)
  const oilBottleGroup = new THREE.Group();
  oilBottleGroup.name = "Olive_Oil_Glass_Bottle";
  oilBottleGroup.position.set(1.42, 0, 0.56);
  leftCluster.add(oilBottleGroup);
  addPropContactAO(
    oilBottleGroup,
    "OilBottle_Contact_AO",
    0.104,
    0.104,
    0,
    0.0006,
    0,
    "radial",
    0.58,
    0.56,
  );

  // Outer sculpted flint-glass bottle shell (renders cleanly over transmissive golden-green oil)
  const bottlePts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.001),
    new THREE.Vector2(0.0285, 0.001),
    new THREE.Vector2(0.0315, 0.005),
    new THREE.Vector2(0.0315, 0.132),
    new THREE.Vector2(0.0295, 0.146),
    new THREE.Vector2(0.0165, 0.168),
    new THREE.Vector2(0.0122, 0.179),
    new THREE.Vector2(0.0122, 0.208),
    new THREE.Vector2(0.0142, 0.212),
    new THREE.Vector2(0.0112, 0.214),
    new THREE.Vector2(0.0098, 0.208),
  ];
  const bottleGlassGeo = trackGeo(new THREE.LatheGeometry(bottlePts, 32));
  const bottleGlassMesh = new THREE.Mesh(bottleGlassGeo, clearGlassMat);
  bottleGlassMesh.castShadow = false;
  bottleGlassMesh.renderOrder = 3;
  oilBottleGroup.add(bottleGlassMesh);

  // Translucent golden-green EVOO volume with true Beer-Lambert depth absorption
  const oilPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.008),
    new THREE.Vector2(0.0272, 0.008),
    new THREE.Vector2(0.0284, 0.012),
    new THREE.Vector2(0.0284, 0.124),
    new THREE.Vector2(0.0268, 0.126),
    new THREE.Vector2(0.020, 0.1246),
    new THREE.Vector2(0.0, 0.1242),
  ];
  const oilGeo = trackGeo(new THREE.LatheGeometry(oilPts, 28));
  const oilMesh = new THREE.Mesh(oilGeo, oliveOilMat);
  oilMesh.castShadow = false;
  oilBottleGroup.add(oilMesh);

  // Minimalist cream cotton-paper embossed label band hugging bottle cylinder.
  // CylinderGeometry places u=0.5 at (0,0,-R); rotation.y = 1.14 aims "EXTRA VIRGIN OLIVE OIL"
  // directly toward the hero camera at (-0.99, 0.47, -0.61) from x = +1.42, z = 0.56.
  const labelGeo = trackGeo(new THREE.CylinderGeometry(0.03195, 0.03195, 0.064, 32, 1, true));
  const labelMesh = new THREE.Mesh(labelGeo, oilLabelMat);
  labelMesh.name = "Olive_Oil_Embossed_Label";
  labelMesh.position.y = 0.068;
  labelMesh.rotation.y = 1.14;
  labelMesh.receiveShadow = true;
  oilBottleGroup.add(labelMesh);

  yield;

  // Commercial Stainless Gravity Pour Spout Assembly
  const pourSpoutGroup = new THREE.Group();
  pourSpoutGroup.name = "Stainless_Gravity_Pour_Spout";
  pourSpoutGroup.position.y = 0.206;
  pourSpoutGroup.rotation.y = Math.PI - 0.18; // spout tips naturally toward the cooking range at (0, 0, 0.46)
  oilBottleGroup.add(pourSpoutGroup);

  // Black food-grade silicone neck sealing collar
  const siliconeCollarGeo = trackGeo(new THREE.CylinderGeometry(0.0128, 0.0114, 0.012, 20));
  const siliconeCollar = new THREE.Mesh(siliconeCollarGeo, rubberFootMat);
  siliconeCollar.position.y = 0.006;
  siliconeCollar.receiveShadow = true;
  pourSpoutGroup.add(siliconeCollar);

  // Tapered brushed-stainless pourer sleeve
  const pourSleeveGeo = trackGeo(new THREE.CylinderGeometry(0.0082, 0.0126, 0.019, 22));
  const pourSleeve = new THREE.Mesh(pourSleeveGeo, machinedSteelMat);
  pourSleeve.position.y = 0.020;
  pourSleeve.castShadow = false;
  pourSleeve.receiveShadow = true;
  pourSpoutGroup.add(pourSleeve);

  // Curved precision stainless pouring tube
  const spoutCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.028, 0),
    new THREE.Vector3(0.003, 0.044, 0),
    new THREE.Vector3(0.013, 0.056, 0),
    new THREE.Vector3(0.023, 0.060, 0),
  ]);
  const spoutTubeGeo = trackGeo(new THREE.TubeGeometry(spoutCurve, 16, 0.0034, 12, false));
  const spoutTube = new THREE.Mesh(spoutTubeGeo, machinedSteelMat);
  spoutTube.castShadow = false;
  spoutTube.receiveShadow = true;
  pourSpoutGroup.add(spoutTube);

  // Hinged weighted stainless gravity flapper cap resting neatly over the spout tip (reuses machinedSteelMat)
  const flapperCapGeo = trackGeo(new THREE.CylinderGeometry(0.0044, 0.0046, 0.0045, 14));
  const flapperCap = new THREE.Mesh(flapperCapGeo, machinedSteelMat);
  flapperCap.position.set(0.0245, 0.0605, 0);
  flapperCap.rotation.z = -1.22;
  flapperCap.receiveShadow = true;
  pourSpoutGroup.add(flapperCap);

  // Slim stainless gravity hinge counter-weight bar + rear air-return vent
  const hingeArmGeo = trackGeo(new RoundedBoxGeometry(0.018, 0.0018, 0.0032, 2, 0.0005));
  const hingeArm = new THREE.Mesh(hingeArmGeo, machinedSteelMat);
  hingeArm.position.set(0.015, 0.063, 0);
  hingeArm.rotation.z = -0.32;
  hingeArm.receiveShadow = true;
  pourSpoutGroup.add(hingeArm);

  const ventTubeGeo = trackGeo(new THREE.CylinderGeometry(0.0014, 0.0014, 0.014, 10));
  const ventTube = new THREE.Mesh(ventTubeGeo, machinedSteelMat);
  ventTube.position.set(-0.005, 0.032, 0);
  ventTube.rotation.z = 0.22;
  ventTube.receiveShadow = true;
  pourSpoutGroup.add(ventTube);

  yield;

  // 3) Sleek Brushed-Stainless Herb Pot of Fresh Veined Genovese Basil (x = +1.90, z = 0.61, compact 0.78 scale)
  const basilGroup = new THREE.Group();
  basilGroup.name = "Stainless_Basil_Herb_Pot";
  basilGroup.position.set(1.90, 0, 0.61);
  basilGroup.scale.setScalar(0.78);
  leftCluster.add(basilGroup);
  addPropContactAO(basilGroup, "BasilPot_Contact_AO", 0.144, 0.144, 0, 0.0006, 0, "radial", 0.58, 0.58);

  const potPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.001),
    new THREE.Vector2(0.041, 0.001),
    new THREE.Vector2(0.044, 0.005),
    new THREE.Vector2(0.0545, 0.092),
    new THREE.Vector2(0.0568, 0.099),
    new THREE.Vector2(0.054, 0.103),
    new THREE.Vector2(0.049, 0.101),
    new THREE.Vector2(0.047, 0.086),
    new THREE.Vector2(0.0, 0.086),
  ];
  const potGeo = trackGeo(new THREE.LatheGeometry(potPts, 32));
  const potMesh = new THREE.Mesh(potGeo, countertopStainlessMat);
  potMesh.castShadow = false;
  potMesh.receiveShadow = true;
  basilGroup.add(potMesh);

  // Displaced bumpy dark organic potting soil mound tucked inside stainless rim
  const soilMoundGeo = trackGeo(createDisplacedMoundGeometry(0.048, 0.011, 0.0044, 0x534f494c));
  const soilMesh = new THREE.Mesh(soilMoundGeo, soilMat);
  soilMesh.name = "Basil_Displaced_Soil_Mound";
  soilMesh.position.y = 0.087;
  soilMesh.receiveShadow = true;
  basilGroup.add(soilMesh);

  yield;

  // 9 lush curved herb stems + 60 varied cupped Genovese basil leaves in 1 InstancedMesh
  const leafGeo = trackGeo(createBasilLeafGeometry());
  const basilRand = createSeededRandom(0x42415349);

  interface StemSpec {
    baseX: number;
    baseZ: number;
    tipX: number;
    tipY: number;
    tipZ: number;
    tiers: number[];
    counts: number[];
  }

  // 3 tall crown stems (8 leaves each = 24) + 6 outer spreading stems (6 leaves each = 36) = 60 leaves
  const stemSpecs: StemSpec[] = [
    { baseX: 0.0, baseZ: 0.0, tipX: 0.004, tipY: 0.218, tipZ: -0.005, tiers: [0.38, 0.60, 0.82, 1.0], counts: [2, 2, 1, 3] },
    { baseX: -0.011, baseZ: 0.008, tipX: -0.026, tipY: 0.204, tipZ: 0.020, tiers: [0.40, 0.62, 0.84, 1.0], counts: [2, 2, 1, 3] },
    { baseX: 0.012, baseZ: -0.007, tipX: 0.028, tipY: 0.206, tipZ: -0.018, tiers: [0.40, 0.62, 0.84, 1.0], counts: [2, 2, 1, 3] },
    { baseX: -0.020, baseZ: 0.012, tipX: -0.056, tipY: 0.184, tipZ: 0.032, tiers: [0.44, 0.72, 1.0], counts: [2, 2, 2] },
    { baseX: 0.021, baseZ: 0.011, tipX: 0.058, tipY: 0.186, tipZ: 0.030, tiers: [0.44, 0.72, 1.0], counts: [2, 2, 2] },
    { baseX: -0.017, baseZ: -0.016, tipX: -0.050, tipY: 0.178, tipZ: -0.044, tiers: [0.44, 0.72, 1.0], counts: [2, 2, 2] },
    { baseX: 0.018, baseZ: -0.015, tipX: 0.052, tipY: 0.180, tipZ: -0.041, tiers: [0.44, 0.72, 1.0], counts: [2, 2, 2] },
    { baseX: 0.002, baseZ: 0.021, tipX: 0.006, tipY: 0.176, tipZ: 0.056, tiers: [0.44, 0.72, 1.0], counts: [2, 2, 2] },
    { baseX: -0.003, baseZ: -0.022, tipX: -0.007, tipY: 0.174, tipZ: -0.055, tiers: [0.44, 0.72, 1.0], counts: [2, 2, 2] },
  ];

  const totalBasilLeaves = stemSpecs.reduce(
    (sum, spec) => sum + spec.counts.reduce((cSum, c) => cSum + c, 0),
    0,
  );
  const basilLeavesInst = new THREE.InstancedMesh(leafGeo, basilLeafMat, totalBasilLeaves);
  basilLeavesInst.name = "Genovese_Basil_Leaves_Instanced";
  basilLeavesInst.castShadow = false;
  basilLeavesInst.receiveShadow = true;

  const leafColorDark = new THREE.Color("#cbe8c2");
  const leafColorMid = new THREE.Color("#e6f7df");
  const leafColorBright = new THREE.Color("#ffffff");
  const leafTint = new THREE.Color();
  let leafIdx = 0;

  for (let sIdx = 0; sIdx < stemSpecs.length; sIdx++) {
    if (sIdx === 3 || sIdx === 6) {
      yield;
    }
    const s = stemSpecs[sIdx];
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s.baseX, 0.090, s.baseZ),
      new THREE.Vector3(
        (s.baseX + s.tipX) * 0.45,
        0.090 + (s.tipY - 0.090) * 0.52,
        (s.baseZ + s.tipZ) * 0.45,
      ),
      new THREE.Vector3(s.tipX, s.tipY, s.tipZ),
    ]);
    const stemGeo = trackGeo(new THREE.TubeGeometry(curve, 7, 0.0020, 6, false));
    const stemMesh = new THREE.Mesh(stemGeo, basilStemMat);
    stemMesh.castShadow = false;
    stemMesh.receiveShadow = true;
    basilGroup.add(stemMesh);

    for (let tIdx = 0; tIdx < s.tiers.length; tIdx++) {
      const tierT = s.tiers[tIdx];
      const pt = curve.getPoint(tierT);
      const pairCount = s.counts[tIdx];
      for (let p = 0; p < pairCount; p++) {
        const yaw =
          sIdx * 1.18 +
          tIdx * (Math.PI * 0.5) +
          (p * Math.PI * 2) / pairCount +
          (basilRand() - 0.5) * 0.48;
        const pitch = -0.28 - (1 - tierT) * 0.28 + (basilRand() - 0.5) * 0.22;
        const roll = (basilRand() - 0.5) * 0.34;
        const baseScale = (0.74 + (1 - Math.abs(tierT - 0.70)) * 0.44) * (0.88 + basilRand() * 0.24);
        // Subtle non-uniform scale adds natural variety in leaf cupping & width
        const sx = baseScale * (0.90 + basilRand() * 0.22);
        const sy = baseScale * (0.82 + basilRand() * 0.38);
        const sz = baseScale * (0.92 + basilRand() * 0.20);

        instDummy.position.copy(pt);
        instDummy.rotation.set(pitch, yaw, roll);
        instDummy.scale.set(sx, sy, sz);
        instDummy.updateMatrix();
        basilLeavesInst.setMatrixAt(leafIdx, instDummy.matrix);

        // Per-instance natural shade variation (deeper inner leaves -> bright sunlit crown tips)
        const sunMix = THREE.MathUtils.clamp(tierT * 0.68 + basilRand() * 0.32, 0, 1);
        if (sunMix < 0.5) {
          leafTint.copy(leafColorDark).lerp(leafColorMid, sunMix * 2);
        } else {
          leafTint.copy(leafColorMid).lerp(leafColorBright, (sunMix - 0.5) * 2);
        }
        basilLeavesInst.setColorAt(leafIdx, leafTint);
        leafIdx++;
      }
    }
  }
  basilLeavesInst.instanceMatrix.needsUpdate = true;
  if (basilLeavesInst.instanceColor) {
    basilLeavesInst.instanceColor.needsUpdate = true;
  }
  basilGroup.add(basilLeavesInst);
  }

  if (!isMobileViewport) {
    yield* populateLeftClusterSteps();
    yield;
  }

  // -------------------------------------------------------------------------
  // 4B. Screen-Right Prep Station:
  //     Desktop: (-0.368, 0.572) | Mobile portrait: (-0.485, 0.578) micro-tuck
  //     so 390x844 Action frames cleanly with zero stray right-edge board/towel
  //     corner while preserving >=17.9 cm desktop / >=29.6 cm mobile fire-safe
  //     clearance from the induction cooktop glass (>=14.9 cm spec floor) and
  //     clean clearance in front of the z = 0.702 hygienic cove fillet.
  // -------------------------------------------------------------------------
  const rightCluster = new THREE.Group();
  rightCluster.name = "ScreenRight_Prep_Cluster";
  const initialRightPos = isMobileViewport ? RIGHT_CLUSTER_MOBILE_POS : RIGHT_CLUSTER_DESKTOP_POS;
  rightCluster.position.set(initialRightPos.x, 0, initialRightPos.z);
  propsGroup.add(rightCluster);

  const boardW = 0.225;
  const boardH = 0.040;
  const boardD = 0.23;
  const boardFootH = 0.003;
  const grooveDepth = 0.0052;
  const grooveMargin = 0.0135;
  const grooveWidth = 0.0085;
  const boardRotY = 0.04;

  // Tight rounded-rect contact AO pad grounding the walnut butcher block on stainless steel
  addPropContactAO(
    rightCluster,
    "ButcherBoard_Contact_AO",
    boardW + 0.068,
    boardD + 0.064,
    0,
    0.0006,
    0,
    "rect",
    0.72,
    0.46,
    boardRotY,
  );

  // Dark oiled American black walnut butcher block assembly with genuine recessed perimeter juice groove
  const boardGroup = new THREE.Group();
  boardGroup.name = "EndGrain_Walnut_Butcher_Board";
  boardGroup.position.set(0, boardFootH, 0);
  boardGroup.rotation.y = boardRotY;
  rightCluster.add(boardGroup);

  // 4 low non-slip rubber feet raising the walnut block cleanly 3 mm off stainless
  const boardFootGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.012, boardFootH, 14));
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const bf = new THREE.Mesh(boardFootGeo, rubberFootMat);
      bf.position.set(sx * (boardW * 0.5 - 0.032), -boardFootH * 0.5, sz * (boardD * 0.5 - 0.028));
      bf.receiveShadow = true;
      boardGroup.add(bf);
    }
  }

  const lowerSlabH = boardH - grooveDepth;
  const walnutUvScale = 2.7;
  const lowerSlabGeo = trackGeo(
    applyWorldBoxUVs(
      new RoundedBoxGeometry(boardW, lowerSlabH, boardD, 4, 0.0036),
      0,
      lowerSlabH * 0.5,
      0,
      walnutUvScale,
    ),
  );
  const lowerSlabMesh = new THREE.Mesh(lowerSlabGeo, walnutBoardMat);
  lowerSlabMesh.position.y = lowerSlabH * 0.5;
  lowerSlabMesh.castShadow = true;
  lowerSlabMesh.receiveShadow = true;
  boardGroup.add(lowerSlabMesh);

  yield;

  // Darkened oiled walnut channel floor sitting inside the physical recessed juice groove
  const grooveFloorGeo = trackGeo(
    new THREE.PlaneGeometry(boardW - grooveMargin * 1.4, boardD - grooveMargin * 1.4),
  );
  grooveFloorGeo.rotateX(-Math.PI * 0.5);
  applyWorldBoxUVs(grooveFloorGeo, 0, lowerSlabH + 0.0002, 0, walnutUvScale);
  const grooveFloorMesh = new THREE.Mesh(grooveFloorGeo, walnutGrooveMat);
  grooveFloorMesh.position.y = lowerSlabH + 0.0002;
  grooveFloorMesh.receiveShadow = true;
  boardGroup.add(grooveFloorMesh);

  // Raised outer perimeter walnut border rails with seamless board-space planar UVs
  const railH = grooveDepth + 0.0004;
  const railY = lowerSlabH + grooveDepth * 0.5;
  for (const sz of [-1, 1] as const) {
    const railZ = sz * (boardD * 0.5 - grooveMargin * 0.5);
    const fbRailGeo = trackGeo(
      applyWorldBoxUVs(
        new RoundedBoxGeometry(boardW, railH, grooveMargin, 3, 0.0022),
        0,
        railY,
        railZ,
        walnutUvScale,
      ),
    );
    const rail = new THREE.Mesh(fbRailGeo, walnutBoardMat);
    rail.position.set(0, railY, railZ);
    rail.castShadow = false;
    rail.receiveShadow = true;
    boardGroup.add(rail);
  }
  for (const sx of [-1, 1] as const) {
    const railX = sx * (boardW * 0.5 - grooveMargin * 0.5);
    const lrRailGeo = trackGeo(
      applyWorldBoxUVs(
        new RoundedBoxGeometry(grooveMargin, railH, boardD - grooveMargin * 2 + 0.002, 3, 0.0022),
        railX,
        railY,
        0,
        walnutUvScale,
      ),
    );
    const rail = new THREE.Mesh(lrRailGeo, walnutBoardMat);
    rail.position.set(railX, railY, 0);
    rail.castShadow = false;
    rail.receiveShadow = true;
    boardGroup.add(rail);
  }

  yield;

  // Raised center oiled-walnut cutting island framed cleanly by the 8.5 mm recessed juice groove
  const islandInset = (grooveMargin + grooveWidth) * 2;
  const islandGeo = trackGeo(
    applyWorldBoxUVs(
      new RoundedBoxGeometry(boardW - islandInset, railH, boardD - islandInset, 3, 0.0024),
      0,
      railY,
      0,
      walnutUvScale,
    ),
  );
  const islandMesh = new THREE.Mesh(islandGeo, walnutBoardMat);
  islandMesh.position.y = railY;
  islandMesh.castShadow = false;
  islandMesh.receiveShadow = true;
  boardGroup.add(islandMesh);

  yield;

  // Organically Draped French-Bistro Navy-Striped Chef Towel (#dcd7cc + bold triple #102341 stripes)
  // placed strictly on the outer/far (-X) edge of the walnut board so ZERO cloth ever
  // touches or overhangs the active black induction cooktop glass (>=17.9 cm fire-safe clearance)
  const towelGroup = new THREE.Group();
  towelGroup.name = "Draped_FrenchBistro_Chef_Towel";
  towelGroup.position.set(-0.060, 0, 0);
  towelGroup.rotation.y = -0.03;
  boardGroup.add(towelGroup);

  const drapedTowelGeo = trackGeo(createDrapedChefTowelGeometry(boardH, boardD, boardFootH));
  const drapedTowelMesh = new THREE.Mesh(drapedTowelGeo, chefTowelMat);
  drapedTowelMesh.castShadow = false;
  drapedTowelMesh.receiveShadow = true;
  towelGroup.add(drapedTowelMesh);

  // Tight soft contact AO under the neatly folded draped towel tail resting on the stainless countertop
  addPropContactAO(
    towelGroup,
    "ChefTowelTail_Contact_AO",
    0.106,
    0.060,
    0.002,
    -boardFootH + 0.0006,
    -boardD * 0.5 - 0.028,
    "rect",
    0.48,
    0.34,
  );

  yield;

  // Dark Smoked-Stoneware Chef's Salt Cellar placed cleanly on the (+X) skillet-side half
  // of the walnut butcher block, clear of both the cooktop and the outer (-X) towel
  const saltCellarGroup = new THREE.Group();
  saltCellarGroup.name = "Smoked_Stoneware_Salt_Cellar";
  saltCellarGroup.position.set(0.050, boardH, -0.014);
  saltCellarGroup.rotation.y = 0.24;
  boardGroup.add(saltCellarGroup);

  // Tight radial contact AO grounding the smoked-stoneware cellar directly on the dark walnut board
  addPropContactAO(
    saltCellarGroup,
    "SaltCellar_Contact_AO",
    0.092,
    0.092,
    0,
    0.0004,
    0,
    "radial",
    0.58,
    0.52,
  );

  const cellarPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.001),
    new THREE.Vector2(0.0285, 0.001),
    new THREE.Vector2(0.0325, 0.005),
    new THREE.Vector2(0.0345, 0.032),
    new THREE.Vector2(0.0358, 0.0365), // softly rounded wheel-thrown stoneware rim
    new THREE.Vector2(0.0328, 0.0385),
    new THREE.Vector2(0.0298, 0.0355),
    new THREE.Vector2(0.0292, 0.008),
    new THREE.Vector2(0.0, 0.008),
  ];
  const cellarGeo = trackGeo(new THREE.LatheGeometry(cellarPts, 32));
  const cellarMesh = new THREE.Mesh(cellarGeo, smokedStonewareMat);
  cellarMesh.castShadow = false;
  cellarMesh.receiveShadow = true;
  saltCellarGroup.add(cellarMesh);

  // Displaced sparkling coarse sea-salt crystal mound inside the dark smoked cellar
  const saltMoundGeo = trackGeo(createDisplacedMoundGeometry(0.029, 0.010, 0.0032, 0x53414c54));
  const saltMoundMesh = new THREE.Mesh(saltMoundGeo, seaSaltMat);
  saltMoundMesh.name = "Coarse_Sea_Salt_Mound";
  saltMoundMesh.position.y = 0.024;
  saltMoundMesh.receiveShadow = true;
  saltCellarGroup.add(saltMoundMesh);

  // 10 coarse pyramidal sea-salt crystal flakes consolidated into 1 InstancedMesh (castShadow = false)
  const flakeGeo = trackGeo(new THREE.OctahedronGeometry(0.0022, 0));
  const saltFlakeCount = 10;
  const saltFlakesInst = new THREE.InstancedMesh(flakeGeo, seaSaltMat, saltFlakeCount);
  saltFlakesInst.name = "SeaSalt_Flakes_Instanced";
  saltFlakesInst.castShadow = false;
  saltFlakesInst.receiveShadow = true;
  const saltRand = createSeededRandom(0x464c414b);
  for (let f = 0; f < saltFlakeCount; f++) {
    const rad = saltRand() * 0.020;
    const ang = saltRand() * Math.PI * 2;
    instDummy.position.set(
      Math.cos(ang) * rad,
      0.031 + (1 - rad / 0.024) * 0.004,
      Math.sin(ang) * rad,
    );
    instDummy.rotation.set(saltRand() * Math.PI, saltRand() * Math.PI, saltRand() * Math.PI);
    instDummy.scale.set(0.8 + saltRand() * 0.6, 0.45 + saltRand() * 0.4, 0.8 + saltRand() * 0.6);
    instDummy.updateMatrix();
    saltFlakesInst.setMatrixAt(f, instDummy.matrix);
  }
  saltFlakesInst.instanceMatrix.needsUpdate = true;
  saltCellarGroup.add(saltFlakesInst);

  // Petite olivewood salt scoop resting horizontally across the smoked-stoneware cellar rim
  const pinchSpoonGroup = new THREE.Group();
  pinchSpoonGroup.name = "Horizontal_Olivewood_Salt_Scoop";
  pinchSpoonGroup.position.set(0.004, 0.0398, -0.004);
  pinchSpoonGroup.rotation.set(0.03, 0.36, -0.04); // rests nearly level horizontally across rim
  const pinchHandleGeo = trackGeo(new THREE.CylinderGeometry(0.0021, 0.0025, 0.056, 12));
  const pinchHandle = new THREE.Mesh(pinchHandleGeo, woodSpoonWarmMat);
  pinchHandle.rotation.z = Math.PI * 0.5;
  pinchHandle.position.set(0.011, 0, 0);
  pinchHandle.castShadow = false;
  pinchHandle.receiveShadow = true;
  pinchSpoonGroup.add(pinchHandle);
  const pinchBowlGeo = trackGeo(
    new THREE.SphereGeometry(0.0076, 14, 10, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58),
  );
  const pinchBowl = new THREE.Mesh(pinchBowlGeo, woodSpoonWarmMat);
  pinchBowl.scale.set(1.22, 0.56, 0.88);
  pinchBowl.position.set(-0.017, 0.0012, 0);
  pinchBowl.castShadow = false;
  pinchBowl.receiveShadow = true;
  pinchSpoonGroup.add(pinchBowl);
  saltCellarGroup.add(pinchSpoonGroup);

  yield;

  // =========================================================================
  // 5. CHOREOGRAPHED REVEAL, ZONE STATE & LIVE UPDATE
  // =========================================================================
  // Collect all shadow-casting meshes so shadow casting toggles cleanly with reveal fade
  // (eliminates Chapter 5 ghost shadow wedge when counter fades out/in).
  const shadowCasters: THREE.Mesh[] = [];
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.castShadow) {
      shadowCasters.push(obj);
    }
  });
  let lastCastShadow: boolean | null = null;
  const setShadowCasting = (enabled: boolean) => {
    if (lastCastShadow === enabled) return;
    lastCastShadow = enabled;
    for (let i = 0; i < shadowCasters.length; i++) {
      shadowCasters[i].castShadow = enabled;
    }
  };

  // Snapshot final mutated clone properties (color/roughness/envMapIntensity/opacity)
  // once after all materials are built so reveal fading uses pure uniform attenuation
  // with ZERO mat.transparent flips (eliminates synchronous mid-scroll D3D11 recompiles).
  syncFadeBaseSnapshots();

  let fadeAlpha = 0;
  let currentZone: KitchenZoneId = "grill";
  let explicitCooling: number | null = null;
  let autoCooling = 1;
  let sawActiveFire = false;
  let latchedCoilHeat = 0;
  let lastUpdateElapsed = 0;

  const activeWashColor = initialZone.wash.clone();
  let rendererMaxAnisotropy = DEFAULT_MAX_ANISOTROPY;

  const applyTextureAnisotropy = () => {
    if (steelMaps) {
      const targetSteelAniso = clampTextureAnisotropy(
        isMobileViewport ? MOBILE_STEEL_ANISOTROPY : DESKTOP_STEEL_ANISOTROPY,
        rendererMaxAnisotropy,
      );
      if (steelMaps.albedoMap.anisotropy !== targetSteelAniso) {
        steelMaps.albedoMap.anisotropy = targetSteelAniso;
        steelMaps.roughnessMap.anisotropy = targetSteelAniso;
        steelMaps.normalMap.anisotropy = targetSteelAniso;
        steelMaps.albedoMap.needsUpdate = true;
        steelMaps.roughnessMap.needsUpdate = true;
        steelMaps.normalMap.needsUpdate = true;
      }
    }
    if (subwayMaps) {
      const targetSubwayAniso = clampTextureAnisotropy(
        isMobileViewport ? MOBILE_SUBWAY_ANISOTROPY : DESKTOP_SUBWAY_ANISOTROPY,
        rendererMaxAnisotropy,
      );
      if (subwayMaps.map.anisotropy !== targetSubwayAniso) {
        subwayMaps.map.anisotropy = targetSubwayAniso;
        subwayMaps.normalMap.anisotropy = targetSubwayAniso;
        subwayMaps.roughnessMap.anisotropy = targetSubwayAniso;
        subwayMaps.map.needsUpdate = true;
        subwayMaps.normalMap.needsUpdate = true;
        subwayMaps.roughnessMap.needsUpdate = true;
      }
    }
    if (kitchenTicketAtlasTex) {
      const targetTicketAniso = clampTextureAnisotropy(
        isMobileViewport ? 2 : 8,
        rendererMaxAnisotropy,
      );
      if (kitchenTicketAtlasTex.anisotropy !== targetTicketAniso) {
        kitchenTicketAtlasTex.anisotropy = targetTicketAniso;
        kitchenTicketAtlasTex.needsUpdate = true;
      }
    }
  };

  const ensureLeftClusterTextures = () => {
    if (leftClusterTexturesReady || disposed) return;
    leftClusterTexturesReady = true;
    basilLeafTex = createBasilLeafTexture();
    if (basilLeafTex) {
      trackTex(basilLeafTex);
      basilLeafMat.map = basilLeafTex;
      basilLeafMat.needsUpdate = true;
    }
    oilLabelTex = createOilLabelTexture();
    if (oilLabelTex) {
      trackTex(oilLabelTex);
      oilLabelMat.map = oilLabelTex;
      oilLabelMat.needsUpdate = true;
    }
  };

  const updateFadeEntryBase = (
    targetMat: THREE.Material,
    baseEnvMapIntensity: number,
    baseRoughness?: number,
  ) => {
    for (let i = 0; i < fadeEntries.length; i++) {
      const entry = fadeEntries[i];
      if (entry.material === targetMat) {
        entry.baseEnvMapIntensity = baseEnvMapIntensity;
        if (baseRoughness !== undefined) {
          entry.baseRoughness = baseRoughness;
        }
        break;
      }
    }
  };

  // Pure uniform-based reveal fade: NEVER flips mat.transparent on opaque materials
  // so every precompiled MeshStandardMaterial (#define OPAQUE) stays 100% valid across
  // scroll transitions with zero mid-scroll ANGLE D3D11 shader recompilation.
  const applyMaterialFade = (alpha: number) => {
    const fullyRevealed = alpha >= 0.995;
    setShadowCasting(alpha >= 0.45);
    for (let i = 0; i < fadeEntries.length; i++) {
      const entry = fadeEntries[i];
      const mat = entry.material;
      const std = mat instanceof THREE.MeshStandardMaterial ? mat : null;

      if (entry.baseTransparent) {
        mat.opacity = fullyRevealed ? entry.baseOpacity : entry.baseOpacity * alpha;
        mat.depthWrite = fullyRevealed
          ? entry.baseDepthWrite
          : entry.baseDepthWrite && alpha > 0.35;
        if (std) {
          std.envMapIntensity = fullyRevealed
            ? entry.baseEnvMapIntensity
            : entry.baseEnvMapIntensity * alpha;
        }
        continue;
      }

      if (std) {
        if (entry.baseColor) {
          if (fullyRevealed) {
            std.color.copy(entry.baseColor);
          } else {
            std.color.copy(entry.baseColor).multiplyScalar(alpha);
          }
        }
        std.envMapIntensity = fullyRevealed
          ? entry.baseEnvMapIntensity
          : entry.baseEnvMapIntensity * alpha;
        std.roughness = fullyRevealed
          ? entry.baseRoughness
          : THREE.MathUtils.lerp(1.0, entry.baseRoughness, alpha);
        if (!entry.dynamicEmissive && entry.baseEmissiveIntensity > 0) {
          std.emissiveIntensity = fullyRevealed
            ? entry.baseEmissiveIntensity
            : entry.baseEmissiveIntensity * alpha;
        }
      }
    }
  };

  const applyThermalCoolingVisuals = (elapsed: number, fireIntensity: number) => {
    const clampedFire = THREE.MathUtils.clamp(fireIntensity, 0, 1.35);
    const coolP = explicitCooling !== null ? explicitCooling : autoCooling;

    if (clampedFire > 0.02 && coolP <= 0.02) {
      latchedCoilHeat = THREE.MathUtils.clamp(clampedFire, 0, 1.15);
    }

    const coolSmooth = THREE.MathUtils.smoothstep(coolP, 0, 1);
    const thermalShutoff = 1 - THREE.MathUtils.smoothstep(coolP, 0.84, 0.995);
    const coolBounceAtten = Math.pow(Math.max(0, 1 - coolSmooth), 1.45) * thermalShutoff;
    const emberBreath = 0.92 + 0.08 * Math.sin(elapsed * THREE.MathUtils.lerp(2.1, 1.0, coolSmooth));

    const hadHeat =
      sawActiveFire ||
      latchedCoilHeat > 0.02 ||
      clampedFire > 0.02 ||
      (explicitCooling !== null && coolP > 0.005);

    const coilBaseHeat =
      clampedFire > 0.02 && coolP <= 0.02
        ? THREE.MathUtils.clamp(clampedFire, 0, 1.15)
        : latchedCoilHeat > 0.02
          ? latchedCoilHeat
          : hadHeat
            ? Math.max(clampedFire, 1.0)
            : 0;

    // Physically calibrated, strictly monotonic Newton's-law + Stefan-Boltzmann cool-down
    // (482°C active pulsing orange-red coil -> quiet, dark Schott Ceran ceramic glass at 68°C / coolP = 1)
    // with zero discontinuity when active flame intensity drops under the fiberglass blanket.
    const activeCoolFade = Math.pow(Math.max(0, 1 - THREE.MathUtils.clamp(coolP / 0.60, 0, 1)), 2.15);
    const activeRingHeat = hadHeat ? coilBaseHeat * activeCoolFade : 0;
    const newtonExpMin = Math.exp(-3.6);
    const newtonNorm = Math.max(0, (Math.exp(-3.6 * coolP) - newtonExpMin) / (1 - newtonExpMin));
    const emberCoolCurve = Math.pow(newtonNorm, 1.15) * thermalShutoff;
    const residualEmber = hadHeat ? coilBaseHeat * (0.48 * emberCoolCurve) : 0;

    const showRing =
      revealProgress > 0.25 &&
      fadeAlpha > 0.02 &&
      thermalShutoff > 0.001 &&
      (activeRingHeat > 0.003 || residualEmber > 0.003);
    inductionThermalRingMesh.visible = showRing;
    inductionThermalRingUniforms.uTime.value = elapsed;
    inductionThermalRingUniforms.uCoolProgress.value = coolP;
    inductionThermalRingUniforms.uActiveHeat.value = showRing ? activeRingHeat : 0;
    inductionThermalRingUniforms.uResidualEmber.value = showRing ? residualEmber : 0;
    inductionThermalRingUniforms.uOpacity.value = showRing ? fadeAlpha : 0;

    // Saturated flickering warm orange firelight bounce across dark glazed tiles, stainless hood lip & skillet apron
    // kept strictly below specular clipping so the pan fire remains the brightest focal point,
    // and smoothly extinguished to cool moody pass-line ambient as the blanket smothers the pan.
    const flickerAmp = THREE.MathUtils.lerp(0.14, 0.025, coolSmooth);
    const fireFlicker =
      1 - flickerAmp + flickerAmp * Math.sin(elapsed * 7.8) * Math.cos(elapsed * 11.7);

    const activeTileBounce = Math.min(0.52, clampedFire * 0.40 * fireFlicker) * coolBounceAtten;
    const emberTileBounce = hadHeat ? residualEmber * 0.032 * emberBreath : 0;
    const tileBounceOpacity = Math.max(activeTileBounce, emberTileBounce) * fadeAlpha;
    fireBounceUniforms.uTime.value = elapsed;
    fireBounceUniforms.uCoolProgress.value = coolP;
    fireBounceUniforms.uOpacity.value = tileBounceOpacity;
    fireBounceMesh.visible = tileBounceOpacity > 0.002;

    // Overhead commercial exhaust hood front visor lip & slanted baffle louvers firelight + warm lamp bounce
    const hoodActive = !isMobileViewport && fadeAlpha > 0.02;
    const activeHoodLipBounce = Math.min(0.45, clampedFire * 0.36 * fireFlicker) * coolBounceAtten;
    const emberHoodLipBounce = hadHeat ? residualEmber * 0.028 * emberBreath : 0;
    const hoodLipOpacity = hoodActive ? Math.max(activeHoodLipBounce, emberHoodLipBounce) * fadeAlpha : 0;
    hoodLipBounceUniforms.uTime.value = elapsed;
    hoodLipBounceUniforms.uCoolProgress.value = coolP;
    hoodLipBounceUniforms.uOpacity.value = hoodLipOpacity;
    if (hoodLipBounceMesh) {
      hoodLipBounceMesh.visible = hoodLipOpacity > 0.002;
    }
    const baffleWarmMix = hoodActive
      ? Math.max(
          THREE.MathUtils.clamp(clampedFire * 0.85 * fireFlicker * coolBounceAtten, 0, 1),
          hadHeat ? residualEmber * 0.08 * emberBreath : 0,
        )
      : 0;
    hoodBaffleMat.emissiveIntensity = hoodActive
      ? (0.055 + 0.24 * baffleWarmMix) * fadeAlpha
      : 0;

    // Fire-coupled directional warm emissive bounce across the 3 curled hanging order tickets:
    // warms lower edges toward the active 482°C pan flare-up and cools cleanly to soft matte cream at 68°C.
    const ticketFireGlow = THREE.MathUtils.clamp(
      clampedFire * 0.92 * fireFlicker * coolBounceAtten,
      0,
      1,
    );
    const ticketEmberGlow = hadHeat ? residualEmber * 0.12 * emberBreath : 0;
    const ticketWarmMix = Math.max(ticketFireGlow, ticketEmberGlow);
    ticketPaperBounceUniforms.uTicketFireWarm.value = ticketWarmMix * fadeAlpha;
    ticketPaperBounceUniforms.uTicketTime.value = elapsed;
    ticketPaperBounceUniforms.uTicketCool.value = coolP;
    ticketPaperBounceUniforms.uTicketFade.value = fadeAlpha;

    const activeCounterBounce =
      Math.min(0.19, clampedFire * 0.155 * fireFlicker) * coolBounceAtten;
    const emberCounterBounce = hadHeat ? residualEmber * 0.030 * emberBreath : 0;
    const counterBounceOpacity = Math.max(activeCounterBounce, emberCounterBounce) * fadeAlpha;
    counterFireBounceUniforms.uTime.value = elapsed;
    counterFireBounceUniforms.uCoolProgress.value = coolP;
    counterFireBounceUniforms.uOpacity.value = counterBounceOpacity;
    counterFireBounceMesh.visible = counterBounceOpacity > 0.002;

    // Zero-pass Schott Ceran glass specular sheen + recessed bezel halo + live firelight / cooling-ember bounce
    // Synchronized monotonically in lockstep with 482°C -> 68°C smother cooling (exact 0 warm wash at 68°C)
    const glassFireIntensity = Math.max(
      clampedFire * coolBounceAtten,
      hadHeat ? residualEmber * 0.10 : 0,
    );
    const bezelHeat = Math.max(
      clampedFire * coolBounceAtten,
      hadHeat ? activeRingHeat * 0.65 + residualEmber * 0.42 : 0,
    );
    inductionGlassSheenUniforms.uTime.value = elapsed;
    inductionGlassSheenUniforms.uCoolProgress.value = coolP;
    inductionGlassSheenUniforms.uFireIntensity.value = glassFireIntensity;
    inductionGlassSheenUniforms.uBezelHeat.value = bezelHeat;

    // Zero-pass brushed-stainless specular & pan-fire directional reflection plane
    const swayScale = THREE.MathUtils.lerp(1.0, 0.25, coolSmooth);
    counterReflectorUniforms.uTime.value = elapsed;
    counterReflectorUniforms.uCoolProgress.value = coolP;
    counterReflectorUniforms.uFireIntensity.value = Math.max(
      clampedFire * coolBounceAtten,
      hadHeat ? residualEmber * 0.08 : 0,
    );
    counterReflectorUniforms.uFireDirection.value
      .set(
        (Math.sin(elapsed * 4.3) * 0.16 + Math.cos(elapsed * 7.1) * 0.07) * swayScale,
        1.0,
        -0.22 + Math.cos(elapsed * 3.7) * 0.09 * swayScale,
      )
      .normalize();

    const breath = 0.5 + 0.5 * Math.sin(elapsed * 1.65);
    const washCoolingScale = Math.pow(Math.max(0, 1 - coolSmooth), 1.6) * thermalShutoff;
    const rawZoneWashOpacity =
      !isMobileViewport && revealProgress > 0.001 && fadeAlpha > 0.002
        ? (0.036 + 0.014 * breath + clampedFire * 0.032 * coolBounceAtten) * washCoolingScale * fadeAlpha
        : 0;
    zoneWashMesh.visible = rawZoneWashOpacity > 0.0015;
    zoneWashUniforms.uOpacity.value = zoneWashMesh.visible ? rawZoneWashOpacity : 0;
  };

  const syncContactAoAndReflection = (alpha: number) => {
    if (disposed) return;
    baseAoUniforms.uOpacity.value = 0.24 * alpha;
    for (let i = 0; i < propAoEntries.length; i++) {
      propAoEntries[i].uniform.value = propAoEntries[i].baseOpacity * alpha;
    }
    for (let i = 0; i < ticketShadowEntries.length; i++) {
      ticketShadowEntries[i].uniform.value = ticketShadowEntries[i].baseOpacity * alpha;
    }
    const hoodActive = !isMobileViewport && alpha > 0.002;
    hoodShadowUniforms.uOpacity.value = hoodActive ? 0.42 * alpha : 0;
    hoodWarmGlowUniforms.uOpacity.value = hoodActive ? 0.29 * alpha : 0;
    hoodCounterPoolUniforms.uOpacity.value = hoodActive ? 0.068 * alpha : 0;
    hoodLampMat.emissiveIntensity = hoodActive ? 1.08 * alpha : 0;
    stationRailIndicatorMat.emissiveIntensity = alpha > 0.002 ? 0.68 * alpha : 0;
    if (!hoodActive) {
      hoodLipBounceUniforms.uOpacity.value = 0;
      if (hoodLipBounceMesh) hoodLipBounceMesh.visible = false;
      hoodBaffleMat.emissiveIntensity = 0;
    }

    const showReflector = !isMobileViewport && revealProgress > 0.85 && alpha > 0.04;
    const reflFade = THREE.MathUtils.smoothstep(revealProgress, 0.85, 0.99);
    if (counterReflector) {
      counterReflector.visible = showReflector;
      counterReflectorUniforms.uOpacity.value = showReflector ? alpha * reflFade : 0;
    }

    const showGlassSheen = revealProgress > 0.25 && alpha > 0.02;
    inductionGlassSheenMesh.visible = showGlassSheen;
    inductionGlassSheenUniforms.uOpacity.value = showGlassSheen ? alpha : 0;
    if (!showGlassSheen) {
      inductionThermalRingMesh.visible = false;
      inductionThermalRingUniforms.uOpacity.value = 0;
    }
  };

  const refreshShadowCasters = () => {
    shadowCasters.length = 0;
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.castShadow) {
        shadowCasters.push(obj);
      }
    });
    if (lastCastShadow !== null) {
      for (let i = 0; i < shadowCasters.length; i++) {
        shadowCasters[i].castShadow = lastCastShadow;
      }
    }
  };

  const ensureDesktopOnlyGroupsBuilt = () => {
    if (disposed) return;
    let builtAny = false;
    if (!rangeHoodBuilt) {
      for (const _ of populateRangeHoodSteps()) {
        // drain synchronously on mobile -> desktop resize
      }
      builtAny = true;
    }
    if (!leftClusterBuilt) {
      for (const _ of populateLeftClusterSteps()) {
        // drain synchronously on mobile -> desktop resize
      }
      builtAny = true;
    }
    if (builtAny) {
      refreshShadowCasters();
      if (fadeAlpha > 0) {
        applyMaterialFade(fadeAlpha);
      }
    }
  };

  const setViewportMobile = (isMobile: boolean) => {
    if (disposed) return;
    isMobileViewport = isMobile;
    if (isMobileViewport) {
      disposeDesktopReflectionPlane();
    } else {
      ensureLeftClusterTextures();
      ensureDesktopOnlyGroupsBuilt();
      ensureDesktopReflectionPlane();
    }
    leftCluster.visible = !isMobileViewport;
    const rightPos = isMobileViewport ? RIGHT_CLUSTER_MOBILE_POS : RIGHT_CLUSTER_DESKTOP_POS;
    rightCluster.position.set(rightPos.x, 0, rightPos.z);
    rangeHoodGroup.visible = !isMobileViewport;
    shelfTablewareGroup.visible = !isMobileViewport;
    ticketRailDesktopDetailGroup.visible = !isMobileViewport;
    zoneWashMesh.visible = !isMobileViewport;
    hoodCounterPoolMesh.visible = !isMobileViewport;
    if (isMobileViewport) {
      zoneWashUniforms.uOpacity.value = 0;
    }
    const targetNormalScale = isMobile ? 0.022 : 0.036;
    countertopStainlessMat.normalScale.set(targetNormalScale, targetNormalScale);
    coveStainlessMat.normalScale.set(targetNormalScale, targetNormalScale);
    cabinetStainlessMat.normalScale.set(targetNormalScale, targetNormalScale);
    machinedSteelMat.normalScale.set(targetNormalScale, targetNormalScale);
    ticketClipSteelMat.normalScale.set(targetNormalScale, targetNormalScale);
    hoodBaffleMat.normalScale.set(targetNormalScale, targetNormalScale);
    applyTextureAnisotropy();
    const nextCounterEnv = isMobile ? 0.38 : 0.46;
    const nextCounterRough = steelMaps
      ? isMobile
        ? 1.04
        : 0.99
      : isMobile
        ? 0.48
        : 0.44;
    const nextCoveEnv = isMobile ? 0.31 : 0.38;
    countertopStainlessMat.envMapIntensity = nextCounterEnv;
    countertopStainlessMat.roughness = nextCounterRough;
    coveStainlessMat.envMapIntensity = nextCoveEnv;
    updateFadeEntryBase(countertopStainlessMat, nextCounterEnv, nextCounterRough);
    updateFadeEntryBase(coveStainlessMat, nextCoveEnv);
    if (fadeAlpha > 0) {
      applyMaterialFade(fadeAlpha);
    }
    syncContactAoAndReflection(fadeAlpha);
    applyThermalCoolingVisuals(lastUpdateElapsed, currentFireIntensity);
  };

  const setRobotZ = (z: number) => {
    if (disposed) return;
    robotZ = Number.isFinite(z) ? z : 0.04;
    counterReflectorUniforms.uRobotZ.value = robotZ;
  };

  const setMaxAnisotropy = (maxAnisotropy: number) => {
    if (disposed) return;
    rendererMaxAnisotropy = clampTextureAnisotropy(maxAnisotropy, DEFAULT_MAX_ANISOTROPY);
    applyTextureAnisotropy();
  };

  /**
   * Drives induction burner cooling feedback after blanket smothering:
   * 0 = active 482°C pan fire, 1 = blanket deployed & cooled (68°C smothered state).
   * Smoothly dims the glowing red-orange induction coil ring & hot bezel halo along a
   * monotonic Newton's-law cool-down curve to quiet, dark Schott Ceran ceramic glass
   * (preserving only subtle cool-neutral 4200K overhead under-hood gloss) with zero
   * lingering orange ring wash at 68°C.
   */
  const setInductionCooling = (coolProgress: number) => {
    if (disposed) return;
    const clamped = Number.isFinite(coolProgress)
      ? THREE.MathUtils.clamp(coolProgress, 0, 1)
      : 0;
    explicitCooling = clamped;
    applyThermalCoolingVisuals(lastUpdateElapsed, currentFireIntensity);
  };

  const setRevealProgress = (p: number) => {
    if (disposed) return;
    const clamped = THREE.MathUtils.clamp(p, 0, 1);
    revealProgress = clamped;

    if (clamped <= 0.001) {
      fadeAlpha = 0;
      autoCooling = 1;
      sawActiveFire = false;
      latchedCoilHeat = 0;
      setShadowCasting(false);
      group.visible = false;
      ledDiffuserMat.emissiveIntensity = 0;
      oliveOilMat.emissiveIntensity = 0;
      stationRailIndicatorMat.emissiveIntensity = 0;
      ticketPaperBounceUniforms.uTicketFireWarm.value = 0;
      ticketPaperBounceUniforms.uTicketCool.value = 1;
      ticketPaperBounceUniforms.uTicketFade.value = 0;
      underShelfGlowUniforms.uOpacity.value = 0;
      fireBounceUniforms.uOpacity.value = 0;
      fireBounceMesh.visible = false;
      hoodLipBounceUniforms.uOpacity.value = 0;
      if (hoodLipBounceMesh) hoodLipBounceMesh.visible = false;
      hoodBaffleMat.emissiveIntensity = 0;
      counterFireBounceUniforms.uOpacity.value = 0;
      counterFireBounceMesh.visible = false;
      counterReflectorUniforms.uOpacity.value = 0;
      counterReflectorUniforms.uFireIntensity.value = 0;
      inductionGlassSheenUniforms.uOpacity.value = 0;
      inductionGlassSheenUniforms.uFireIntensity.value = 0;
      inductionGlassSheenUniforms.uBezelHeat.value = 0;
      inductionThermalRingUniforms.uOpacity.value = 0;
      inductionThermalRingUniforms.uActiveHeat.value = 0;
      inductionThermalRingUniforms.uResidualEmber.value = 0;
      inductionThermalRingMesh.visible = false;
      hoodCounterPoolUniforms.uOpacity.value = 0;
      zoneWashUniforms.uOpacity.value = 0;
      zoneWashMesh.visible = false;
      syncContactAoAndReflection(0);
      return;
    }

    group.visible = true;

    // Smooth cubic ease-out rise to exact datum y = 0.000 at p = 1
    const eased = 1 - Math.pow(1 - clamped, 3);
    const inv = 1 - eased;

    // Whole counter glides smoothly up into position at exact y = 0.000
    group.position.y = -0.26 * inv;

    // Subtle staggered architectural settle for backsplash & props (all 0 at p = 1)
    backsplashGroup.position.y = -0.075 * inv;
    propsGroup.position.y = 0.028 * inv;
    const propScale = THREE.MathUtils.lerp(0.94, 1.0, eased);
    propsGroup.scale.setScalar(propScale);

    // Smooth opacity ramp reaching crisp full opacity before end of rise
    fadeAlpha = THREE.MathUtils.smoothstep(clamped, 0.02, 0.82);
    applyMaterialFade(fadeAlpha);

    // Sync calibrated cool-neutral under-shelf LED diffuser, EVOO amber & baked backsplash wash to reveal fade
    ledDiffuserMat.emissiveIntensity = 0.72 * fadeAlpha;
    oliveOilMat.emissiveIntensity = 0.26 * fadeAlpha;
    underShelfGlowUniforms.uOpacity.value = 0.14 * fadeAlpha;

    syncContactAoAndReflection(fadeAlpha);
    applyThermalCoolingVisuals(lastUpdateElapsed, currentFireIntensity);
  };

  const setZone = (zoneId: string) => {
    if (disposed) return;
    const nextZone = normalizeZoneId(zoneId);
    const palette = ZONE_PALETTES[nextZone];
    currentZone = nextZone;
    // Immediately reflect station selector on the overhead hood & pass-line rail indicator LED
    // without adding any light wash onto the brushed stainless steel counter.
    stationRailIndicatorMat.color.copy(palette.base);
    stationRailIndicatorMat.emissive.copy(palette.emissive);
    for (let i = 0; i < fadeEntries.length; i++) {
      if (fadeEntries[i].material === stationRailIndicatorMat) {
        if (fadeEntries[i].baseColor) {
          fadeEntries[i].baseColor!.copy(palette.base);
        } else {
          fadeEntries[i].baseColor = palette.base.clone();
        }
        break;
      }
    }
    if (fadeAlpha > 0 && fadeAlpha < 0.995) {
      stationRailIndicatorMat.color.multiplyScalar(fadeAlpha);
    }
    if (lastUpdateElapsed <= 0) {
      activeWashColor.copy(palette.wash);
      zoneWashUniforms.uColor.value.copy(activeWashColor);
    }
  };

  const update = (elapsed: number, fireIntensity: number) => {
    if (disposed || !group.visible) {
      return;
    }

    const dt =
      lastUpdateElapsed > 0 ? THREE.MathUtils.clamp(elapsed - lastUpdateElapsed, 0, 0.1) : 0;
    lastUpdateElapsed = elapsed;

    const clampedFire = THREE.MathUtils.clamp(fireIntensity, 0, 1.35);
    currentFireIntensity = clampedFire;
    if (clampedFire > 0.12) {
      sawActiveFire = true;
    }

    // Automatic cooling fallback when setInductionCooling has not been driven explicitly
    if (explicitCooling === null) {
      if (clampedFire > 0.12) {
        autoCooling += (0 - autoCooling) * (dt > 0 ? 1 - Math.exp(-6 * dt) : 1);
      } else if (sawActiveFire) {
        autoCooling = Math.min(1, autoCooling + (dt > 0 ? dt / 4.5 : 0.02));
      } else {
        autoCooling = 1;
      }
    }

    const targetPalette = ZONE_PALETTES[currentZone];

    // Silky zone surface wash color transition
    activeWashColor.lerp(targetPalette.wash, 0.12);
    zoneWashUniforms.uColor.value.copy(activeWashColor);

    applyThermalCoolingVisuals(elapsed, clampedFire);

    // Keep calibrated cool-neutral under-shelf LED diffuser, EVOO amber & baked glow synced to reveal fade
    ledDiffuserMat.emissiveIntensity = 0.72 * fadeAlpha;
    oliveOilMat.emissiveIntensity = 0.26 * fadeAlpha;
    underShelfGlowUniforms.uOpacity.value = 0.14 * fadeAlpha;

    syncContactAoAndReflection(fadeAlpha);

    // Micro-ensure datum stays exact once fully settled
    if (revealProgress >= 0.999) {
      group.position.y = 0;
    }
  };

  const dispose = (options?: KitchenCounterDisposeOptions) => {
    if (disposed) {
      return;
    }
    disposed = true;
    activeKitchenRigCount = Math.max(0, activeKitchenRigCount - 1);

    disposeDesktopReflectionPlane();
    hoodLipBounceMesh = null;

    const uniqueGeos = new Set<THREE.BufferGeometry>(geometries);
    const uniqueMats = new Set<THREE.Material>(materials);
    const uniqueTexs = new Set<THREE.Texture>(ownedTextures);

    // Traverse scene graph before clearing to dispose all InstancedMesh GPU buffers
    // and guarantee zero untracked geometries, materials, or owned textures leak.
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry instanceof THREE.BufferGeometry) {
          uniqueGeos.add(obj.geometry);
        }
        const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of matList) {
          if (!mat) continue;
          uniqueMats.add(mat);
          const rec = mat as unknown as Record<string, unknown>;
          for (const key of [
            "map",
            "normalMap",
            "roughnessMap",
            "metalnessMap",
            "emissiveMap",
            "alphaMap",
            "aoMap",
          ]) {
            const val = rec[key];
            if (val instanceof THREE.Texture && val !== brushedNormal) {
              uniqueTexs.add(val);
            }
          }
        }
      }
    });

    group.removeFromParent();
    group.clear();

    for (const geo of uniqueGeos) {
      geo.dispose();
    }
    for (const mat of uniqueMats) {
      const rec = mat as unknown as Record<string, unknown>;
      for (const key of [
        "map",
        "normalMap",
        "roughnessMap",
        "metalnessMap",
        "emissiveMap",
        "alphaMap",
        "aoMap",
      ]) {
        if (rec[key] instanceof THREE.Texture) {
          rec[key] = null;
        }
      }
      mat.dispose();
    }
    for (const tex of uniqueTexs) {
      tex.dispose();
    }
    basilLeafTex = null;
    oilLabelTex = null;

    geometries.length = 0;
    materials.length = 0;
    ownedTextures.length = 0;
    fadeEntries.length = 0;
    shadowCasters.length = 0;
    propAoEntries.length = 0;
    ticketShadowEntries.length = 0;

    // On explicit cache release or mobile/low-end unload with no active rigs,
    // reclaim procedural Canvas 2D backing stores immediately.
    if (activeKitchenRigCount === 0 && (options?.releaseCache || isMobileViewport)) {
      disposeKitchenCounterTextureCache();
    }
  };

    // Start completely hidden & lowered so Chapters 1–3 remain dark obsidian studio
    setRevealProgress(0);
    buildCompleted = true;

    return {
      group,
      setRevealProgress,
      setZone,
      setViewportMobile,
      setRobotZ,
      setInductionCooling,
      setMaxAnisotropy,
      update,
      dispose,
    };
  } finally {
    if (!buildCompleted && !disposed) {
      disposed = true;
      activeKitchenRigCount = Math.max(0, activeKitchenRigCount - 1);
      group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      group.removeFromParent();
      group.clear();
      for (const geo of new Set(geometries)) geo.dispose();
      for (const mat of new Set(materials)) mat.dispose();
      for (const tex of new Set(ownedTextures)) {
        if (tex !== brushedNormal) tex.dispose();
      }
      geometries.length = 0;
      materials.length = 0;
      ownedTextures.length = 0;
      fadeEntries.length = 0;
    }
  }
}

export function createKitchenCounter(brushedNormal: THREE.CanvasTexture): KitchenCounterRig {
  const gen = buildKitchenCounterSteps(brushedNormal, null);
  while (true) {
    const step = gen.next();
    if (step.done) {
      return step.value;
    }
  }
}

/**
 * Time-sliced async factory for the commercial kitchen counter rig.
 * Yields via `yieldSlice()` between heavy procedural CanvasTexture generators
 * and major prop/geometry groups so no single main-thread task blocks rendering.
 */
export async function createKitchenCounterAsync(
  brushedNormal: THREE.CanvasTexture,
  yieldSlice?: () => Promise<void>,
): Promise<KitchenCounterRig> {
  const yieldFn = createBoundedYieldSlice(yieldSlice, ASYNC_SLICE_BUDGET_MS);
  const isMobileViewport = typeof window !== "undefined" && window.innerWidth <= 960;
  const prebuiltTextures = await createKitchenTexturesAsync(isMobileViewport, yieldFn);
  const gen = buildKitchenCounterSteps(brushedNormal, prebuiltTextures);
  try {
    while (true) {
      const step = gen.next();
      if (step.done) {
        return step.value;
      }
      await yieldFn();
    }
  } catch (err) {
    gen.return(undefined as unknown as KitchenCounterRig);
    throw err;
  }
}
