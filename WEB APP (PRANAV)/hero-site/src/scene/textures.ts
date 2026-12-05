import * as THREE from "three";

export type UnoMatrixMode = "patrol" | "alert" | "extinguished" | "estop";

export interface UnoMatrixDisplay {
  texture: THREE.CanvasTexture;
  update: (mode: UnoMatrixMode, time: number) => void;
  dispose: () => void;
}

export interface PBRTextureSet {
  arduinoMap: THREE.CanvasTexture;
  arduinoRoughness: THREE.CanvasTexture;
  arduinoMetalness: THREE.CanvasTexture;
  arduinoNormal: THREE.CanvasTexture;
  shieldMap: THREE.CanvasTexture;
  shieldRoughness: THREE.CanvasTexture;
  shieldMetalness: THREE.CanvasTexture;
  shieldNormal: THREE.CanvasTexture;
  blanketMap: THREE.CanvasTexture;
  foldedBlanketMap: THREE.CanvasTexture;
  foldedBlanketRoughness: THREE.CanvasTexture;
  foldedBlanketNormal: THREE.CanvasTexture;
  blanketRoughness: THREE.CanvasTexture;
  blanketNormal: THREE.CanvasTexture;
  estopCollarMap: THREE.CanvasTexture;
  brushedNormal: THREE.CanvasTexture;
  knurledNormal: THREE.CanvasTexture;
  acrylicSatinNormal: THREE.CanvasTexture;
  rubberStippleNormal: THREE.CanvasTexture;
  rubberStippleRoughness: THREE.CanvasTexture;
  plaLayerNormal: THREE.CanvasTexture;
  powerBankMap: THREE.CanvasTexture;
  ribbedHeatsinkNormal: THREE.CanvasTexture;
  dispose: () => void;
}

type Point = readonly [number, number];
type Polyline = readonly Point[];
type DrawCanvas = HTMLCanvasElement | OffscreenCanvas;
type DrawContext2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type TextureTier = "desktop" | "mobile";

interface PadSpec {
  x: number;
  y: number;
  outerR: number;
  drillR: number;
  clearanceR?: number;
}

interface SmdPassiveSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  horizontal: boolean;
  kind: "cap" | "res";
  label?: string;
}

interface DeferredCanvasEntry {
  canvas: DrawCanvas;
  upgraded: boolean;
  disposed: boolean;
  liveTextures: Set<THREE.CanvasTexture>;
  scratchCanvases: Set<DrawCanvas>;
  cancelJobs: Array<() => void>;
  cleanup?: () => void;
}

interface DeferredBundleEntry {
  canvases: Record<string, DrawCanvas>;
  upgraded: boolean;
  disposed: boolean;
  liveTextures: Set<THREE.CanvasTexture>;
  channelLiveTextures: Record<string, Set<THREE.CanvasTexture>>;
  scratchCanvases: Set<DrawCanvas>;
  cancelJobs: Array<() => void>;
  cleanup?: () => void;
}

interface DeferredJob {
  key: string;
  priority: number;
  scope: "primary" | "secondary";
  /** Return `false` to yield mid-work at the <=4 ms slice deadline and resume on the next idle slice. */
  run: (sliceDeadlineMs: number) => boolean | void;
  /** Optional cleanup invoked if this job is cancelled mid-flight (e.g. via clearProceduralTextureCache). */
  onCancel?: () => void;
  cancelled: boolean;
}

type IdleWindow = Window & {
  requestIdleCallback?: (
    cb: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void,
    opts?: { timeout: number },
  ) => number;
  cancelIdleCallback?: (id: number) => void;
  requestAnimationFrame?: (cb: (ts: number) => void) => number;
  cancelAnimationFrame?: (id: number) => void;
};

/** Hard wall-clock budget (ms) per deferred procedural texture slice to keep frame pacing locked at 60 fps. */
export const DEFERRED_SLICE_BUDGET_MS = 3.0;

/** Tighter wall-clock budget (ms) per deferred slice on mobile / low-memory touch tiers so 4x CPU throttle stays <8 ms. */
export const MOBILE_DEFERRED_SLICE_BUDGET_MS = 1.4;

/** Minimum scroll speed (px/s) treated as active high-velocity scroll that yields background texture upgrades. */
const HIGH_VELOCITY_SCROLL_PX_PER_SEC = 240;

/** Cooldown window (ms) after high-velocity scroll before resuming deferred procedural texture upgrades. */
const SCROLL_DEFER_COOLDOWN_MS = 140;

/** Breathing gap (ms) on mobile after a live WebGL texture upload so mipmap generation never stacks on consecutive frames. */
const MOBILE_GPU_UPLOAD_COOLDOWN_MS = 84;

/** Scroll threshold (px) indicating the user actively scrolled past Hero and needs under-deck / Ch. 4 textures ready. */
const MOBILE_SECONDARY_SCROLL_UNLOCK_PX = 120;

/** Upper resolution ceiling (px) for procedural textures on mobile / low-memory touch tiers. */
export const MOBILE_MAX_TEX_SIZE = 256;

/** Initial boot quiet window (ms) on mobile viewports so Hero render + WebGL compile finish uncontested. */
export const MOBILE_BOOT_QUIET_MS = 4200;

/** Secondary/under-deck & Ch. 4 kitchen holdoff (ms) on mobile cold boot (released immediately if user scrolls past Hero). */
export const MOBILE_SECONDARY_QUIET_MS = 6800;

const EMPTY_F32 = new Float32Array(0);
const EMPTY_U8 = new Uint8Array(0);
const NOOP_JOB_RUN = (): boolean => true;

const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

/** Precomputed little-endian ABGR packed 32-bit grayscale LUT (0..255) for zero-math roughness/mask writes. */
const GRAY_RGBA32_LUT = (() => {
  const lut = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    lut[i] = (0xff000000 | (i << 16) | (i << 8) | i) >>> 0;
  }
  return lut;
})();

interface FoldedTwillStaticLuts {
  pow086Lut: Float32Array;
  albedoPack32Lut: Uint32Array;
  albedoR: Uint8Array;
  albedoG: Uint8Array;
  albedoB: Uint8Array;
  roughByteLut: Uint8Array;
  roughPack32Lut: Uint32Array;
}

interface DrapedTwillStaticLuts {
  pow135Lut: Float32Array;
  albedoPack32Lut: Uint32Array;
  albedoR: Uint8Array;
  albedoG: Uint8Array;
  albedoB: Uint8Array;
  roughByteLut: Uint8Array;
  roughPack32Lut: Uint32Array;
}

let cachedFoldedTwillLuts: FoldedTwillStaticLuts | null = null;
let cachedDrapedTwillLuts: DrapedTwillStaticLuts | null = null;

function sampleCanaryClothRgb(t: number): [number, number, number] {
  // Vibrant safety canary-yellow woven fire-blanket ramp:
  // deep weave pore (#a48b10) -> shaded weft (#e4c824) -> canary base (#f6df34) -> warp crown (#ffec52)
  let r: number;
  let g: number;
  let b: number;
  if (t <= 0.55) {
    const k = t / 0.55;
    r = 164 + (228 - 164) * k;
    g = 139 + (200 - 139) * k;
    b = 16 + (36 - 16) * k;
  } else if (t <= 0.80) {
    const k = (t - 0.55) / 0.25;
    r = 228 + (246 - 228) * k;
    g = 200 + (223 - 200) * k;
    b = 36 + (52 - 36) * k;
  } else {
    const k = (t - 0.80) / 0.20;
    r = 246 + (255 - 246) * k;
    g = 223 + (236 - 223) * k;
    b = 52 + (82 - 52) * k;
  }
  return [(r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0];
}

function getFoldedTwillLuts(): FoldedTwillStaticLuts {
  if (cachedFoldedTwillLuts) return cachedFoldedTwillLuts;
  const pow086Lut = buildPowerLut(0.84, 1024);
  const albedoPack32Lut = new Uint32Array(1024);
  const roughPack32Lut = new Uint32Array(1024);
  const albedoR = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);
  const albedoG = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);
  const albedoB = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);
  const roughByteLut = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);

  // Canary-yellow woven fire-blanket cloth (#f6df34 base, #e4c824-#ffec52 warp/weft shading)
  // Matte roughness LUT: 1.00 in weave pores -> 0.80 on raised crowns (x 0.86 mat roughness = subtle cloth sheen)
  for (let i = 0; i < 1024; i++) {
    const t = i / 1023;
    const [cr, cg, cb] = sampleCanaryClothRgb(t);
    albedoPack32Lut[i] = packRgba32(cr, cg, cb);

    const rVal = 1.0 - 0.20 * Math.pow(t, 1.15);
    const rByte = (rVal * 255 + 0.5) | 0;
    roughPack32Lut[i] = GRAY_RGBA32_LUT[rByte];
    if (!IS_LITTLE_ENDIAN) {
      albedoR[i] = cr;
      albedoG[i] = cg;
      albedoB[i] = cb;
      roughByteLut[i] = rByte;
    }
  }
  cachedFoldedTwillLuts = {
    pow086Lut,
    albedoPack32Lut,
    albedoR,
    albedoG,
    albedoB,
    roughByteLut,
    roughPack32Lut,
  };
  return cachedFoldedTwillLuts;
}

function getDrapedTwillLuts(): DrapedTwillStaticLuts {
  if (cachedDrapedTwillLuts) return cachedDrapedTwillLuts;
  const pow135Lut = buildPowerLut(1.35, 1024);
  const albedoPack32Lut = new Uint32Array(1024);
  const roughPack32Lut = new Uint32Array(1024);
  const albedoR = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);
  const albedoG = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);
  const albedoB = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);
  const roughByteLut = IS_LITTLE_ENDIAN ? EMPTY_U8 : new Uint8Array(1024);
  // Canary-yellow woven fiberglass/microfiber cloth: matte pores (1.00) -> soft-sheen roving crests (0.78)
  for (let i = 0; i < 1024; i++) {
    const t = i / 1023;
    const [cr, cg, cb] = sampleCanaryClothRgb(t);
    albedoPack32Lut[i] = packRgba32(cr, cg, cb);

    const rVal = 1.0 - 0.22 * Math.pow(t, 1.12);
    const rByte = (rVal * 255 + 0.5) | 0;
    roughPack32Lut[i] = GRAY_RGBA32_LUT[rByte];
    if (!IS_LITTLE_ENDIAN) {
      albedoR[i] = cr;
      albedoG[i] = cg;
      albedoB[i] = cb;
      roughByteLut[i] = rByte;
    }
  }
  cachedDrapedTwillLuts = {
    pow135Lut,
    albedoPack32Lut,
    albedoR,
    albedoG,
    albedoB,
    roughByteLut,
    roughPack32Lut,
  };
  return cachedDrapedTwillLuts;
}

interface UnoMatrixSharedAssets {
  substrate: DrawCanvas;
  coreSpot: DrawCanvas;
  refCount: number;
}

const canvasCache = new Map<string, DeferredCanvasEntry>();
const canvasBundleCache = new Map<string, DeferredBundleEntry>();
const secondaryCanvasBundleCache = new Map<string, DeferredBundleEntry>();
/** Ref-counted static 0603 SMD LED matrix substrate & core spotlight sprites cached per tier. */
const unoMatrixAssetCache = new Map<TextureTier, UnoMatrixSharedAssets>();
/** Guard set so internal placeholder -> high-res GPU texture rebinding does not detach live tracking. */
const rebindingTextures = new WeakSet<THREE.CanvasTexture>();

/** Count live GPU texture uploads triggered inside the active deferred slice so WebGL mipmap generation never stacks. */
let sliceGpuUploads = 0;
/** Track whether the previous mobile slice committed a GPU upload so the next slice gets a breather. */
let lastSliceHadGpuUpload = false;

/** Immutable tiny boot placeholder canvases & shared THREE.Source instances to avoid redundant Hero-boot 2D contexts & GPU uploads. */
const sharedPlaceholderMap = new Map<string, DrawCanvas>();
const sharedPlaceholders = new WeakSet<DrawCanvas>();
const sharedPlaceholderSources = new WeakMap<DrawCanvas, THREE.Source>();

/** Reusable scratch pools for pixel-synthesis heightfields, ImageData transfers, and seeded PRNG noise. */
const sharedF32Pool = new Map<number, Float32Array[]>();
const sharedImageDataPool = new Map<string, ImageData[]>();
let sharedPrngNoise: Float32Array | null = null;

const deferredQueue: DeferredJob[] = [];
let deferredIdleId: number | null = null;
let deferredTimeoutId: ReturnType<typeof setTimeout> | null = null;
let deferredRafId: number | null = null;
let deferredScheduled = false;
/** Gate automatic idle upgrades until the first hero rAF pair commits so zero texture work competes with first paint. */
let firstPaintSettled = false;
/** Timestamp of first browser deferred enqueue used to enforce the mobile Hero boot quiet window. */
let mobileBootStartMs = 0;

let activityListenersAttached = false;
let lastObservedScrollY = 0;
let lastObservedScrollMs = -Infinity;
let scrollDeferUntilMs = 0;

let cachedOffscreenCtor: unknown = undefined;
let cachedOffscreen2DSupport = false;
let cachedDocumentRef: unknown = undefined;
let cachedDomCanvas2DSupport = false;

function acquireScratchF32(length: number): Float32Array {
  const bucket = sharedF32Pool.get(length);
  if (bucket && bucket.length > 0) {
    return bucket.pop()!;
  }
  return new Float32Array(length);
}

function releaseScratchF32(buf: Float32Array | null | undefined): void {
  if (!buf || buf === EMPTY_F32 || buf.length === 0) return;
  let bucket = sharedF32Pool.get(buf.length);
  if (!bucket) {
    bucket = [];
    sharedF32Pool.set(buf.length, bucket);
  }
  if (bucket.length < 3 && !bucket.includes(buf)) {
    bucket.push(buf);
  }
}

function acquireScratchImageData(
  ctx: DrawContext2D,
  width: number,
  height: number,
): ImageData {
  const key = `${width}x${height}`;
  const bucket = sharedImageDataPool.get(key);
  if (bucket && bucket.length > 0) {
    return bucket.pop()!;
  }
  return ctx.createImageData(width, height);
}

function releaseScratchImageData(img: ImageData | null | undefined): void {
  if (!img) return;
  const key = `${img.width}x${img.height}`;
  let bucket = sharedImageDataPool.get(key);
  if (!bucket) {
    bucket = [];
    sharedImageDataPool.set(key, bucket);
  }
  if (bucket.length < 3 && !bucket.includes(img)) {
    bucket.push(img);
  }
}

/** Lazily populated shared deterministic Mulberry32 [-0.5, 0.5) noise buffer reused across heightfield generators. */
function getSharedNoiseTable(minLength: number): Float32Array {
  const targetLen = Math.max(
    minLength,
    isMobileTextureTier() === "mobile" ? 16384 : 65536,
  );
  if (sharedPrngNoise && sharedPrngNoise.length >= targetLen) {
    return sharedPrngNoise;
  }
  let pow2Len = 1;
  while (pow2Len < targetLen) pow2Len <<= 1;
  const table = new Float32Array(pow2Len);
  const rand = createSeededRandom(0x5079726f);
  for (let i = 0; i < pow2Len; i++) {
    table[i] = rand() - 0.5;
  }
  sharedPrngNoise = table;
  return table;
}

function releaseScratchPools(): void {
  sharedF32Pool.clear();
  sharedImageDataPool.clear();
  sharedPrngNoise = null;
}

function releaseSharedPlaceholders(): void {
  for (const canvas of sharedPlaceholderMap.values()) {
    releaseCanvasMemory(canvas);
  }
  sharedPlaceholderMap.clear();
}

function packRgba32(r: number, g: number, b: number): number {
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}

function buildPowerLut(exponent: number, length = 1024): Float32Array {
  const lut = new Float32Array(length);
  const invMax = 1 / (length - 1);
  for (let i = 0; i < length; i++) {
    lut[i] = Math.pow(i * invMax, exponent);
  }
  return lut;
}

function writeNormalPixel(
  data32: Uint32Array | null,
  data: Uint8ClampedArray,
  pIdx: number,
  nx: number,
  ny: number,
): void {
  const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
  const nR = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
  const nG = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
  const nB = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
  if (data32) {
    data32[pIdx] = (0xff000000 | (nB << 16) | (nG << 8) | nR) >>> 0;
  } else {
    const idx = pIdx * 4;
    data[idx] = nR;
    data[idx + 1] = nG;
    data[idx + 2] = nB;
    data[idx + 3] = 255;
  }
}

function traceRoundedRectPath(
  ctx: DrawContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  rad: number,
): void {
  const r = Math.min(rad, rw * 0.5, rh * 0.5);
  ctx.beginPath();
  ctx.moveTo(rx + r, ry);
  ctx.lineTo(rx + rw - r, ry);
  ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
  ctx.lineTo(rx + rw, ry + rh - r);
  ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh);
  ctx.lineTo(rx + r, ry + rh);
  ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r);
  ctx.lineTo(rx, ry + r);
  ctx.quadraticCurveTo(rx, ry, rx + r, ry);
  ctx.closePath();
}

function resolveTierSize(
  tier: TextureTier,
  desktopSize: number,
  mobileSize: number,
): number {
  return tier === "mobile"
    ? Math.min(MOBILE_MAX_TEX_SIZE, mobileSize)
    : desktopSize;
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function clearScheduledDeferredHandle(): void {
  if (typeof window !== "undefined") {
    const idleWin = window as IdleWindow;
    if (deferredRafId !== null) {
      idleWin.cancelAnimationFrame?.(deferredRafId);
    }
    if (deferredIdleId !== null) {
      idleWin.cancelIdleCallback?.(deferredIdleId);
    }
    if (deferredTimeoutId !== null) {
      clearTimeout(deferredTimeoutId);
    }
  }
  deferredRafId = null;
  deferredIdleId = null;
  deferredTimeoutId = null;
  deferredScheduled = false;
}

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" &&
    document.visibilityState === "hidden"
  );
}

function isHighVelocityScrolling(now = nowMs()): boolean {
  return now < scrollDeferUntilMs;
}

function onDocumentVisibilityChange(): void {
  if (deferredQueue.length === 0) {
    detachActivityListeners();
    return;
  }
  if (isDocumentHidden()) {
    clearScheduledDeferredHandle();
  } else {
    scheduleNextDeferredSlice();
  }
}

function onWindowScroll(): void {
  if (typeof window === "undefined") return;
  const now = nowMs();
  const y = typeof window.scrollY === "number" ? window.scrollY : 0;
  const dt = now - lastObservedScrollMs;
  const dy = Math.abs(y - lastObservedScrollY);
  lastObservedScrollY = y;
  lastObservedScrollMs = now;

  // Yield deferred upgrades immediately during rapid scroll flings (>=240 px/s or >=18 px step)
  const isHighVelocity =
    (dt > 0 && dt < 250 && (dy / dt) * 1000 >= HIGH_VELOCITY_SCROLL_PX_PER_SEC) ||
    dy >= 18;

  if (isHighVelocity) {
    scrollDeferUntilMs = now + SCROLL_DEFER_COOLDOWN_MS;
    // Cancel any imminent rIC / rAF slice so the active scroll frame stays 100% uncontested
    if (deferredIdleId !== null || deferredRafId !== null) {
      clearScheduledDeferredHandle();
      scheduleNextDeferredSlice();
    }
  } else if (
    y > MOBILE_SECONDARY_SCROLL_UNLOCK_PX &&
    deferredTimeoutId !== null &&
    isMobileTextureTier() === "mobile"
  ) {
    // User scrolled past Hero while secondary textures were held in cold-boot quiet window — wake cleanly
    clearScheduledDeferredHandle();
    scheduleNextDeferredSlice();
  }
}

function attachActivityListeners(): void {
  if (activityListenersAttached || typeof window === "undefined") return;
  activityListenersAttached = true;
  lastObservedScrollY = typeof window.scrollY === "number" ? window.scrollY : 0;
  lastObservedScrollMs = -Infinity;
  if (typeof window.addEventListener === "function") {
    window.addEventListener("scroll", onWindowScroll, { passive: true });
  }
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", onDocumentVisibilityChange);
  }
}

function detachActivityListeners(): void {
  if (!activityListenersAttached) return;
  activityListenersAttached = false;
  scrollDeferUntilMs = 0;
  lastObservedScrollMs = -Infinity;
  if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
    window.removeEventListener("scroll", onWindowScroll);
  }
  if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
    document.removeEventListener("visibilitychange", onDocumentVisibilityChange);
  }
}

function getBootHoldoffRemainingMs(now = nowMs()): number {
  if (isMobileTextureTier() !== "mobile" || mobileBootStartMs <= 0) {
    return 0;
  }
  let headScope: "primary" | "secondary" | null = null;
  for (let i = 0; i < deferredQueue.length; i++) {
    if (!deferredQueue[i].cancelled) {
      headScope = deferredQueue[i].scope;
      break;
    }
  }
  if (!headScope) return 0;
  // Once the user actively scrolls past Hero, release the secondary quiet window so Ch. 3/4 textures bake promptly
  if (
    headScope === "secondary" &&
    typeof window !== "undefined" &&
    typeof window.scrollY === "number" &&
    window.scrollY > MOBILE_SECONDARY_SCROLL_UNLOCK_PX
  ) {
    return 0;
  }
  const elapsed = now - mobileBootStartMs;
  const targetMs =
    headScope === "secondary" ? MOBILE_SECONDARY_QUIET_MS : MOBILE_BOOT_QUIET_MS;
  return elapsed < targetMs ? targetMs - elapsed : 0;
}

function scheduleNextDeferredSlice(): void {
  if (deferredQueue.length === 0) {
    detachActivityListeners();
    releaseScratchPools();
    lastSliceHadGpuUpload = false;
    return;
  }
  if (deferredScheduled) return;
  if (typeof window === "undefined") {
    return;
  }

  attachActivityListeners();

  // Yield completely while tab is hidden (visibilitychange wakes us when visible again)
  if (isDocumentHidden()) {
    return;
  }

  // Defer cleanly past active high-velocity scrolling with a single cooldown timer
  const now = nowMs();
  if (isHighVelocityScrolling(now)) {
    deferredScheduled = true;
    const waitMs = Math.max(32, Math.ceil(scrollDeferUntilMs - now) + 8);
    deferredTimeoutId = setTimeout(() => {
      deferredTimeoutId = null;
      deferredScheduled = false;
      scheduleNextDeferredSlice();
    }, waitMs);
    return;
  }

  deferredScheduled = true;

  const idleWin = window as IdleWindow;

  // Defer automatic upgrades past the first two animation frames so hero boot + first paint run uncontested
  if (!firstPaintSettled) {
    if (typeof idleWin.requestAnimationFrame === "function") {
      deferredRafId = idleWin.requestAnimationFrame(() => {
        deferredRafId = idleWin.requestAnimationFrame(() => {
          deferredRafId = null;
          deferredScheduled = false;
          firstPaintSettled = true;
          scheduleNextDeferredSlice();
        });
      });
      return;
    }
    firstPaintSettled = true;
  }

  // Never run high-res primary or secondary canvas bakes during the initial mobile Hero boot window
  const bootHoldoffMs = getBootHoldoffRemainingMs(now);
  if (bootHoldoffMs > 0) {
    deferredTimeoutId = setTimeout(() => {
      deferredTimeoutId = null;
      deferredScheduled = false;
      scheduleNextDeferredSlice();
    }, Math.ceil(bootHoldoffMs) + 16);
    return;
  }

  const isMobile = isMobileTextureTier() === "mobile";

  // Space out mobile WebGL texture uploads so consecutive frames never stack texSubImage2D + generateMipmap
  if (isMobile && lastSliceHadGpuUpload) {
    lastSliceHadGpuUpload = false;
    deferredTimeoutId = setTimeout(() => {
      deferredTimeoutId = null;
      deferredScheduled = false;
      scheduleNextDeferredSlice();
    }, MOBILE_GPU_UPLOAD_COOLDOWN_MS);
    return;
  }

  if (typeof idleWin.requestIdleCallback === "function") {
    deferredIdleId = idleWin.requestIdleCallback(
      (deadline) => {
        deferredIdleId = null;
        deferredScheduled = false;
        const activeBudget = getActiveSliceBudgetMs();
        // When an idle callback fires via timeout under load, trim the slice to <=1.5 ms (<=0.75 ms mobile) so it never stacks TBT
        const timeoutCap = isMobile ? 0.75 : 1.5;
        const budget = deadline.didTimeout
          ? Math.min(activeBudget, timeoutCap)
          : activeBudget;
        runDeferredSliceBudgeted(budget, deadline, true);
      },
      { timeout: isMobile ? 1600 : 450 },
    );
  } else {
    deferredTimeoutId = setTimeout(() => {
      deferredTimeoutId = null;
      deferredScheduled = false;
      runDeferredSliceBudgeted(getActiveSliceBudgetMs(), undefined, true);
    }, isMobile ? 64 : 24);
  }
}

function isUserInputPending(): boolean {
  if (typeof navigator === "undefined") return false;
  const sched = (
    navigator as Navigator & {
      scheduling?: { isInputPending?: () => boolean };
    }
  ).scheduling;
  if (typeof sched?.isInputPending === "function") {
    try {
      return sched.isInputPending() === true;
    } catch {
      return false;
    }
  }
  return false;
}

function getActiveSliceBudgetMs(): number {
  return isMobileTextureTier() === "mobile"
    ? MOBILE_DEFERRED_SLICE_BUDGET_MS
    : DEFERRED_SLICE_BUDGET_MS;
}

function clampSliceBudget(maxSliceMs: number): number {
  const ceiling = getActiveSliceBudgetMs();
  if (!Number.isFinite(maxSliceMs)) return ceiling;
  return Math.min(ceiling, Math.max(0.5, maxSliceMs));
}

function releaseCompletedJob(job: DeferredJob): void {
  job.run = NOOP_JOB_RUN;
  job.onCancel = undefined;
}

function runDeferredSliceBudgeted(
  maxSliceMs: number,
  deadline?: { didTimeout: boolean; timeRemaining: () => number },
  yieldOnActivity = true,
): boolean {
  if (deferredQueue.length === 0) {
    detachActivityListeners();
    releaseScratchPools();
    return true;
  }

  if (yieldOnActivity) {
    if (isDocumentHidden()) {
      return false;
    }
    if (isHighVelocityScrolling() || isUserInputPending() || getBootHoldoffRemainingMs() > 0) {
      scheduleNextDeferredSlice();
      return false;
    }
  }

  // When woken by requestIdleCallback near the next gsap.ticker frame boundary, yield immediately
  if (deadline && !deadline.didTimeout && deadline.timeRemaining() < 2.0) {
    scheduleNextDeferredSlice();
    return false;
  }

  const sliceStart = nowMs();
  const isMobile = isMobileTextureTier() === "mobile";
  const effectiveBudget = clampSliceBudget(maxSliceMs);
  const sliceBudget =
    deadline && !deadline.didTimeout
      ? Math.min(effectiveBudget, Math.max(0.65, deadline.timeRemaining() - 1.25))
      : effectiveBudget;
  // Inner deadline leaves headroom for the active band/putImageData tail so wall-clock stays <=3.0 ms (<=1.8 ms mobile)
  const tailHeadroom = isMobile ? 0.55 : 0.8;
  const innerBudget = Math.max(0.3, sliceBudget - tailHeadroom);
  const sliceDeadlineMs = sliceStart + innerBudget;
  // Tighter start gate for kicking off a second distinct job in the same slice (prevents two-job overshoot)
  const nextJobStartGateMs = Math.max(0.25, sliceBudget * 0.42);
  // Cap live WebGL texture uploads per slice (1 mobile / 2 desktop) so texImage2D + generateMipmap never spike a frame
  const maxSliceGpuUploads = isMobile ? 1 : 2;
  sliceGpuUploads = 0;

  while (deferredQueue.length > 0) {
    if (yieldOnActivity && (isDocumentHidden() || isHighVelocityScrolling() || isUserInputPending())) {
      break;
    }

    const job = deferredQueue[0];
    if (job.cancelled) {
      releaseCompletedJob(job);
      deferredQueue.shift();
      continue;
    }

    if (
      yieldOnActivity &&
      isMobile &&
      job.scope === "secondary" &&
      getBootHoldoffRemainingMs() > 0
    ) {
      break;
    }

    let completed = true;
    try {
      const result = job.run(sliceDeadlineMs);
      if (result === false) {
        completed = false;
      }
    } catch {
      // Never let an optional high-detail texture upgrade break rendering
      completed = true;
    }

    if (completed) {
      releaseCompletedJob(job);
      deferredQueue.shift();
    } else {
      // Resumable job explicitly yielded at the <=3.0 ms (<=1.4 ms mobile) slice ceiling
      break;
    }

    if (yieldOnActivity && sliceGpuUploads >= maxSliceGpuUploads) {
      break;
    }

    const elapsed = nowMs() - sliceStart;
    if (elapsed >= nextJobStartGateMs || elapsed >= innerBudget) {
      break;
    }
    if (deadline && !deadline.didTimeout && deadline.timeRemaining() < 2.0) {
      break;
    }
  }

  lastSliceHadGpuUpload = sliceGpuUploads > 0;

  // Prune any trailing cancelled entries so length accurately reflects pending work
  while (deferredQueue.length > 0 && deferredQueue[0].cancelled) {
    releaseCompletedJob(deferredQueue[0]);
    deferredQueue.shift();
  }

  if (deferredQueue.length > 0) {
    if (!yieldOnActivity || !isDocumentHidden()) {
      scheduleNextDeferredSlice();
    }
    return false;
  }
  detachActivityListeners();
  releaseScratchPools();
  lastSliceHadGpuUpload = false;
  return true;
}

function enqueueDeferredJob(
  key: string,
  priority: number,
  run: (sliceDeadlineMs: number) => boolean | void,
  scope: "primary" | "secondary" = "primary",
  onCancel?: () => void,
): () => void {
  // In headless Node/SSR environments with no window, run synchronously so tests never leave open timers
  if (typeof window === "undefined") {
    let guard = 0;
    while (guard++ < 4096) {
      const res = run(Infinity);
      if (res !== false) break;
    }
    releaseScratchPools();
    return () => {};
  }
  if (mobileBootStartMs <= 0) {
    mobileBootStartMs = nowMs();
  }
  const job: DeferredJob = { key, priority, scope, run, onCancel, cancelled: false };
  // Insert in priority order (lower number runs first; stable for equal priority)
  let insertAt = deferredQueue.length;
  for (let i = 0; i < deferredQueue.length; i++) {
    if (priority < deferredQueue[i].priority) {
      insertAt = i;
      break;
    }
  }
  deferredQueue.splice(insertAt, 0, job);
  scheduleNextDeferredSlice();
  return () => {
    if (!job.cancelled) {
      job.cancelled = true;
      job.onCancel?.();
    }
    releaseCompletedJob(job);
    const idx = deferredQueue.indexOf(job);
    if (idx !== -1) {
      deferredQueue.splice(idx, 1);
    }
    if (deferredQueue.length === 0) {
      clearScheduledDeferredHandle();
      detachActivityListeners();
    }
  };
}

function enqueueEntryJob(
  entry: DeferredCanvasEntry | DeferredBundleEntry,
  key: string,
  priority: number,
  run: (sliceDeadlineMs: number) => boolean | void,
  scope: "primary" | "secondary" = "primary",
): void {
  let cancelHandle: (() => void) | null = null;
  const wrappedRun = (sliceDeadlineMs: number): boolean | void => {
    const res = run(sliceDeadlineMs);
    if (res !== false && cancelHandle) {
      const idx = entry.cancelJobs.indexOf(cancelHandle);
      if (idx !== -1) {
        entry.cancelJobs.splice(idx, 1);
      }
      cancelHandle = null;
    }
    return res;
  };
  cancelHandle = enqueueDeferredJob(key, priority, wrappedRun, scope);
  if (cancelHandle && typeof window !== "undefined") {
    entry.cancelJobs.push(cancelHandle);
  }
}

function cancelDeferredJobs(scope: "all" | "secondary"): void {
  if (scope === "all") {
    for (const job of deferredQueue) {
      if (!job.cancelled) {
        job.cancelled = true;
        job.onCancel?.();
      }
      releaseCompletedJob(job);
    }
    deferredQueue.length = 0;
    clearScheduledDeferredHandle();
    detachActivityListeners();
    releaseScratchPools();
    firstPaintSettled = false;
    mobileBootStartMs = 0;
    lastSliceHadGpuUpload = false;
    return;
  }

  for (let i = deferredQueue.length - 1; i >= 0; i--) {
    const job = deferredQueue[i];
    if (job.scope === "secondary") {
      if (!job.cancelled) {
        job.cancelled = true;
        job.onCancel?.();
      }
      releaseCompletedJob(job);
      deferredQueue.splice(i, 1);
    }
  }
  if (deferredQueue.length === 0) {
    clearScheduledDeferredHandle();
    detachActivityListeners();
  }
}

/**
 * Advance queued deferred procedural texture work within a strict <=3.0 ms (<=2.2 ms mobile) wall-clock slice.
 * Yields automatically to single-shot idle scheduling if additional jobs remain in browser contexts.
 * Returns `true` when the deferred queue is completely drained, or `false` if work yielded for a later slice.
 */
export function flushDeferredProceduralTextures(
  maxSliceMs = getActiveSliceBudgetMs(),
): boolean {
  clearScheduledDeferredHandle();
  firstPaintSettled = true;

  if (deferredQueue.length === 0) {
    detachActivityListeners();
    return true;
  }

  if (typeof window === "undefined") {
    let guard = 0;
    while (deferredQueue.length > 0 && guard++ < 4096) {
      const job = deferredQueue[0];
      if (job.cancelled) {
        releaseCompletedJob(job);
        deferredQueue.shift();
        continue;
      }
      const res = job.run(Infinity);
      if (res !== false) {
        releaseCompletedJob(job);
        deferredQueue.shift();
      }
    }
    return deferredQueue.length === 0;
  }

  return runDeferredSliceBudgeted(maxSliceMs, undefined, false);
}

/** Number of pending non-cancelled deferred procedural texture micro-jobs. */
export function getDeferredProceduralTextureCount(): number {
  let count = 0;
  for (const job of deferredQueue) {
    if (!job.cancelled) count++;
  }
  return count;
}

function registerLiveTexture(
  liveSet: Set<THREE.CanvasTexture>,
  tex: THREE.CanvasTexture,
  channelSet?: Set<THREE.CanvasTexture>,
): THREE.CanvasTexture {
  liveSet.add(tex);
  channelSet?.add(tex);
  const onDispose = () => {
    if (rebindingTextures.has(tex)) return;
    liveSet.delete(tex);
    channelSet?.delete(tex);
    tex.removeEventListener("dispose", onDispose);
  };
  tex.addEventListener("dispose", onDispose);
  return tex;
}

/**
 * Atomically upgrade every live THREE.CanvasTexture referencing a tiny boot placeholder canvas
 * to its finished high-resolution backing canvas. Disposes the placeholder's immutable WebGL2
 * texStorage2D handle cleanly before assigning a fresh shared THREE.Source so zero GL_INVALID_VALUE
 * errors or VRAM leaks occur, then zeroes the tiny placeholder canvas memory.
 */
function upgradeCanvasTextures(
  liveSet: Set<THREE.CanvasTexture> | undefined,
  oldCanvas: DrawCanvas,
  newCanvas: DrawCanvas,
  useMipmaps = true,
): void {
  if (oldCanvas === newCanvas) {
    if (liveSet) {
      for (const tex of liveSet) {
        tex.needsUpdate = true;
      }
    }
    return;
  }

  if (liveSet && liveSet.size > 0) {
    sliceGpuUploads += 1;
    const sharedSource = new THREE.Source(newCanvas);
    const canMipmap =
      useMipmaps && isPowerOfTwo(newCanvas.width) && isPowerOfTwo(newCanvas.height);

    for (const tex of liveSet) {
      rebindingTextures.add(tex);
      try {
        tex.dispose();
      } finally {
        rebindingTextures.delete(tex);
      }
      tex.source = sharedSource;
      tex.generateMipmaps = canMipmap;
      tex.minFilter = canMipmap ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.needsUpdate = true;
    }
  }

  if (!sharedPlaceholders.has(oldCanvas)) {
    releaseCanvasMemory(oldCanvas);
  }
}

function commitCanvasEntryUpgrade(
  entry: DeferredCanvasEntry,
  newCanvas: DrawCanvas,
  useMipmaps = true,
): void {
  const prevCanvas = entry.canvas;
  entry.scratchCanvases.delete(newCanvas);
  entry.canvas = newCanvas;
  entry.upgraded = true;
  upgradeCanvasTextures(entry.liveTextures, prevCanvas, newCanvas, useMipmaps);
}

function commitBundleChannelUpgrade(
  entry: DeferredBundleEntry,
  channel: string,
  newCanvas: DrawCanvas,
  useMipmaps = true,
): void {
  const prevCanvas = entry.canvases[channel];
  entry.scratchCanvases.delete(newCanvas);
  entry.canvases[channel] = newCanvas;
  upgradeCanvasTextures(entry.channelLiveTextures[channel], prevCanvas, newCanvas, useMipmaps);
}

function makeSolidPlaceholder(size: number, fillStyle: string): DrawCanvas {
  const key = `solid:${size}:${fillStyle}`;
  const existing = sharedPlaceholderMap.get(key);
  if (existing && existing.width === size && existing.height === size) {
    return existing;
  }
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = fillStyle;
  ctx.fillRect(0, 0, size, size);
  sharedPlaceholderMap.set(key, canvas);
  sharedPlaceholders.add(canvas);
  return canvas;
}

function makeTransparentPlaceholder(size: number): DrawCanvas {
  const key = `transparent:${size}`;
  const existing = sharedPlaceholderMap.get(key);
  if (existing && existing.width === size && existing.height === size) {
    return existing;
  }
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  sharedPlaceholderMap.set(key, canvas);
  sharedPlaceholders.add(canvas);
  return canvas;
}

function isMobileTextureTier(): TextureTier {
  if (typeof window === "undefined") return "desktop";
  if (window.innerWidth <= 960) return "mobile";
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          deviceMemory?: number;
          connection?: { saveData?: boolean };
        })
      : undefined;
  if (nav?.connection?.saveData === true) return "mobile";
  if (typeof nav?.deviceMemory === "number" && nav.deviceMemory <= 2) {
    return "mobile";
  }
  const lowCores =
    typeof nav?.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4;
  const lowMemory =
    typeof nav?.deviceMemory === "number" && nav.deviceMemory <= 4;
  const coarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return coarsePointer && (lowCores || lowMemory) ? "mobile" : "desktop";
}

/** Feature-detect OffscreenCanvas 2D support with memoization keyed by constructor identity. */
export function supportsOffscreenCanvas2D(): boolean {
  const ctor = typeof OffscreenCanvas === "function" ? OffscreenCanvas : null;
  if (!ctor) {
    cachedOffscreenCtor = null;
    cachedOffscreen2DSupport = false;
    return false;
  }
  if (cachedOffscreenCtor === ctor) {
    return cachedOffscreen2DSupport;
  }
  cachedOffscreenCtor = ctor;
  try {
    const probe = new ctor(1, 1);
    const probeCtx =
      probe.getContext("2d", { willReadFrequently: true }) ?? probe.getContext("2d");
    const ok =
      probeCtx !== null &&
      typeof probeCtx.createImageData === "function" &&
      typeof probeCtx.putImageData === "function" &&
      typeof probeCtx.drawImage === "function" &&
      typeof probeCtx.fillRect === "function" &&
      typeof probeCtx.fillText === "function";
    releaseCanvasMemory(probe);
    cachedOffscreen2DSupport = ok;
  } catch {
    cachedOffscreen2DSupport = false;
  }
  return cachedOffscreen2DSupport;
}

function supportsDomCanvas2D(): boolean {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    cachedDocumentRef = null;
    cachedDomCanvas2DSupport = false;
    return false;
  }
  if (cachedDocumentRef === document) {
    return cachedDomCanvas2DSupport;
  }
  cachedDocumentRef = document;
  try {
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    const probeCtx =
      probe.getContext("2d", { willReadFrequently: true }) ?? probe.getContext("2d");
    const ok =
      probeCtx !== null &&
      typeof probeCtx.createImageData === "function" &&
      typeof probeCtx.putImageData === "function" &&
      typeof probeCtx.drawImage === "function" &&
      typeof probeCtx.fillRect === "function";
    releaseCanvasMemory(probe);
    cachedDomCanvas2DSupport = ok;
  } catch {
    cachedDomCanvas2DSupport = false;
  }
  return cachedDomCanvas2DSupport;
}

function hasCanvasSupport(): boolean {
  return supportsOffscreenCanvas2D() || supportsDomCanvas2D();
}

function releaseCanvasMemory(canvas: DrawCanvas | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore read-only or detached mock canvases
  }
}

/**
 * Create a scratch 2D canvas preferring the OffscreenCanvas fast-path where feature-detected,
 * safely falling back to an HTMLCanvasElement when OffscreenCanvas 2D is unavailable.
 * Pass `{ willReadFrequently: true }` for ImageData / CPU pixel-buffer readback canvases so
 * Chromium uses a zero-stall CPU backing store and never emits Canvas2D readback warnings.
 */
export function createScratchCanvas(
  width: number,
  height: number,
  options?: { willReadFrequently?: boolean },
): {
  canvas: DrawCanvas;
  ctx: DrawContext2D;
  isOffscreen: boolean;
} {
  const ctxSettings: CanvasRenderingContext2DSettings | undefined =
    options?.willReadFrequently ? { willReadFrequently: true } : undefined;

  if (supportsOffscreenCanvas2D()) {
    try {
      const offscreen = new OffscreenCanvas(width, height);
      const offCtx = ctxSettings
        ? offscreen.getContext("2d", ctxSettings) ?? offscreen.getContext("2d")
        : offscreen.getContext("2d");
      if (offCtx) {
        return { canvas: offscreen, ctx: offCtx, isOffscreen: true };
      }
      releaseCanvasMemory(offscreen);
    } catch {
      // Fall back to DOM canvas when OffscreenCanvas 2D throws
    }
  }
  if (typeof document === "undefined") {
    throw new Error("2D canvas context unavailable");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = ctxSettings
    ? canvas.getContext("2d", ctxSettings) ?? canvas.getContext("2d")
    : canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable");
  }
  return { canvas, ctx, isOffscreen: false };
}

function makeCanvas(width: number, height: number): {
  canvas: DrawCanvas;
  ctx: DrawContext2D;
} {
  const { canvas, ctx } = createScratchCanvas(width, height);
  return { canvas, ctx };
}

function makeScaledCanvas(
  actualSize: number,
  virtualSize: number,
): {
  canvas: DrawCanvas;
  ctx: DrawContext2D;
  scale: number;
} {
  const result = makeCanvas(actualSize, actualSize);
  const scale = actualSize / virtualSize;
  if (actualSize !== virtualSize) {
    result.ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }
  return { ...result, scale };
}

function resetScaledCtx(ctx: DrawContext2D, scale: number): void {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.setLineDash([]);
}

function drawTiled2x2(
  ctx: DrawContext2D,
  tileCanvas: DrawCanvas,
  virtualSize: number,
): void {
  const half = virtualSize * 0.5;
  ctx.drawImage(tileCanvas, 0, 0, half, half);
  ctx.drawImage(tileCanvas, half, 0, half, half);
  ctx.drawImage(tileCanvas, 0, half, half, half);
  ctx.drawImage(tileCanvas, half, half, half, half);
}

function disposeCanvasEntry(entry: DeferredCanvasEntry): void {
  entry.disposed = true;
  for (const cancel of entry.cancelJobs) {
    cancel();
  }
  entry.cancelJobs.length = 0;
  entry.cleanup?.();
  entry.cleanup = undefined;
  for (const tex of Array.from(entry.liveTextures)) {
    tex.dispose();
  }
  entry.liveTextures.clear();
  for (const scratch of entry.scratchCanvases) {
    releaseCanvasMemory(scratch);
  }
  entry.scratchCanvases.clear();
  if (!sharedPlaceholders.has(entry.canvas)) {
    releaseCanvasMemory(entry.canvas);
  }
}

function disposeBundleEntry(entry: DeferredBundleEntry): void {
  entry.disposed = true;
  for (const cancel of entry.cancelJobs) {
    cancel();
  }
  entry.cancelJobs.length = 0;
  entry.cleanup?.();
  entry.cleanup = undefined;
  for (const tex of Array.from(entry.liveTextures)) {
    tex.dispose();
  }
  entry.liveTextures.clear();
  for (const set of Object.values(entry.channelLiveTextures)) {
    set.clear();
  }
  for (const scratch of entry.scratchCanvases) {
    releaseCanvasMemory(scratch);
  }
  entry.scratchCanvases.clear();
  for (const canvas of Object.values(entry.canvases)) {
    if (!sharedPlaceholders.has(canvas)) {
      releaseCanvasMemory(canvas);
    }
  }
}

function pruneUnreferencedCacheEntries(): void {
  for (const [key, entry] of canvasCache) {
    if (entry.liveTextures.size === 0) {
      disposeCanvasEntry(entry);
      canvasCache.delete(key);
    }
  }
  for (const [key, entry] of canvasBundleCache) {
    if (entry.liveTextures.size === 0) {
      disposeBundleEntry(entry);
      canvasBundleCache.delete(key);
    }
  }
  for (const [key, entry] of secondaryCanvasBundleCache) {
    if (entry.liveTextures.size === 0) {
      disposeBundleEntry(entry);
      secondaryCanvasBundleCache.delete(key);
    }
  }
  if (
    canvasCache.size === 0 &&
    canvasBundleCache.size === 0 &&
    secondaryCanvasBundleCache.size === 0
  ) {
    releaseScratchPools();
    releaseSharedPlaceholders();
  }
}

/**
 * Cancel scheduled deferred work, dispose every cached THREE.CanvasTexture, and zero backing
 * 2D canvas memory cleanly (`scope = "secondary"` tears down secondary/kitchen rigs only).
 */
export function clearProceduralTextureCache(scope: "all" | "secondary" = "all"): void {
  cancelDeferredJobs(scope);

  for (const entry of secondaryCanvasBundleCache.values()) {
    disposeBundleEntry(entry);
  }
  secondaryCanvasBundleCache.clear();

  if (scope === "all") {
    for (const entry of canvasCache.values()) {
      disposeCanvasEntry(entry);
    }
    canvasCache.clear();

    for (const entry of canvasBundleCache.values()) {
      disposeBundleEntry(entry);
    }
    canvasBundleCache.clear();

    for (const cachedMatrix of unoMatrixAssetCache.values()) {
      releaseCanvasMemory(cachedMatrix.substrate);
      releaseCanvasMemory(cachedMatrix.coreSpot);
    }
    unoMatrixAssetCache.clear();

    releaseScratchPools();
    releaseSharedPlaceholders();
    cachedFoldedTwillLuts = null;
    cachedDrapedTwillLuts = null;

    // Reset feature-detection memoization cleanly so dynamic Node/browser/OffscreenCanvas environments stay fresh
    cachedOffscreenCtor = undefined;
    cachedOffscreen2DSupport = false;
    cachedDocumentRef = undefined;
    cachedDomCanvas2DSupport = false;
  }
}

function isPowerOfTwo(value: number): boolean {
  return value > 0 && (value & (value - 1)) === 0;
}

function clampAnisotropy(maxAnisotropy: number, tier: TextureTier = isMobileTextureTier()): number {
  if (!Number.isFinite(maxAnisotropy)) return 1;
  const cap = tier === "mobile" ? 4 : 16;
  return Math.min(Math.max(1, Math.floor(maxAnisotropy)), cap);
}

function finalizeTexture(
  canvas: DrawCanvas,
  isColor: boolean,
  repeat: boolean,
  maxAnisotropy: number,
  useMipmaps = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  const isSharedPlaceholder = sharedPlaceholders.has(canvas);
  let reusedSharedSource = false;
  if (isSharedPlaceholder) {
    let sharedSrc = sharedPlaceholderSources.get(canvas);
    if (!sharedSrc) {
      sharedSrc = tex.source;
      sharedPlaceholderSources.set(canvas, sharedSrc);
    } else {
      tex.source = sharedSrc;
      reusedSharedSource = true;
    }
  }
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  // Never generate mipmaps for 1x1 solid/transparent placeholders (upgradeCanvasTextures enables mipmaps on high-res swap)
  const canMipmap =
    useMipmaps &&
    canvas.width > 1 &&
    canvas.height > 1 &&
    isPowerOfTwo(canvas.width) &&
    isPowerOfTwo(canvas.height);
  tex.generateMipmaps = canMipmap;
  tex.minFilter = canMipmap ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = clampAnisotropy(maxAnisotropy);
  if (!reusedSharedSource) {
    tex.needsUpdate = true;
  }
  return tex;
}

function gray(roughness: number): string {
  const v = Math.max(0, Math.min(255, Math.round(roughness * 255)));
  return `rgb(${v},${v},${v})`;
}

function strokePolylinesBatch(
  ctx: DrawContext2D,
  polylines: readonly Polyline[],
  startIdx = 0,
  endIdx = polylines.length,
): void {
  if (startIdx >= endIdx) return;
  ctx.beginPath();
  for (let p = startIdx; p < endIdx; p++) {
    const pts = polylines[p];
    if (pts.length < 2) continue;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
  }
  ctx.stroke();
}

function drawBatchedBevelPolylinesNormal(
  ctx: DrawContext2D,
  polylines: readonly Polyline[],
  width: number,
  shift = 1.25,
  startIdx = 0,
  endIdx = polylines.length,
): void {
  if (startIdx >= endIdx) return;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.save();
  ctx.translate(-shift, -shift);
  ctx.strokeStyle = "rgb(54,202,234)";
  ctx.lineWidth = width;
  strokePolylinesBatch(ctx, polylines, startIdx, endIdx);
  ctx.restore();

  ctx.save();
  ctx.translate(shift, shift);
  ctx.strokeStyle = "rgb(202,54,234)";
  ctx.lineWidth = width;
  strokePolylinesBatch(ctx, polylines, startIdx, endIdx);
  ctx.restore();

  ctx.strokeStyle = "#8080ff";
  ctx.lineWidth = Math.max(1, width - 1.45);
  strokePolylinesBatch(ctx, polylines, startIdx, endIdx);
}

function drawBatchedPadsNormal(
  ctx: DrawContext2D,
  pads: readonly PadSpec[],
  startIdx = 0,
  endIdx = pads.length,
  skipMicroClearance = false,
): void {
  if (startIdx >= endIdx) return;
  const TAU = Math.PI * 2;

  // 1. Subtle recessed solder-mask clearance moat around ENIG pads
  if (!skipMicroClearance) {
    let hasClearance = false;
    ctx.beginPath();
    for (let i = startIdx; i < endIdx; i++) {
      const pad = pads[i];
      if (pad.clearanceR && pad.clearanceR > pad.outerR) {
        hasClearance = true;
        ctx.moveTo(pad.x + pad.clearanceR, pad.y);
        ctx.arc(pad.x, pad.y, pad.clearanceR, 0, TAU);
      }
    }
    if (hasClearance) {
      ctx.strokeStyle = "rgb(104,152,246)";
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }

  // 2. Crisp raised annular ENIG gold pad shoulders (upper-left highlight, lower-right shadow, flat crown)
  ctx.fillStyle = "rgb(56,200,234)";
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    ctx.moveTo(pad.x - 1.15 + pad.outerR, pad.y - 1.15);
    ctx.arc(pad.x - 1.15, pad.y - 1.15, pad.outerR, 0, TAU);
  }
  ctx.fill();

  ctx.fillStyle = "rgb(200,56,234)";
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    ctx.moveTo(pad.x + 1.15 + pad.outerR, pad.y + 1.15);
    ctx.arc(pad.x + 1.15, pad.y + 1.15, pad.outerR, 0, TAU);
  }
  ctx.fill();

  ctx.fillStyle = "#8080ff";
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    const r = Math.max(1, pad.outerR - 1.4);
    ctx.moveTo(pad.x + r, pad.y);
    ctx.arc(pad.x, pad.y, r, 0, TAU);
  }
  ctx.fill();

  // 3. Recessed plated-through drill hole inner bevel (inverted slope direction)
  let hasDrills = false;
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    if (pad.drillR > 0.5) {
      hasDrills = true;
      ctx.moveTo(pad.x - 0.8 + pad.drillR, pad.y - 0.8);
      ctx.arc(pad.x - 0.8, pad.y - 0.8, pad.drillR, 0, TAU);
    }
  }
  if (hasDrills) {
    ctx.fillStyle = "rgb(184,72,240)";
    ctx.fill();

    ctx.fillStyle = "rgb(72,184,240)";
    ctx.beginPath();
    for (let i = startIdx; i < endIdx; i++) {
      const pad = pads[i];
      if (pad.drillR > 0.5) {
        ctx.moveTo(pad.x + 0.8 + pad.drillR, pad.y + 0.8);
        ctx.arc(pad.x + 0.8, pad.y + 0.8, pad.drillR, 0, TAU);
      }
    }
    ctx.fill();

    ctx.fillStyle = "#8080ff";
    ctx.beginPath();
    for (let i = startIdx; i < endIdx; i++) {
      const pad = pads[i];
      if (pad.drillR > 0.5) {
        const r = Math.max(0.5, pad.drillR - 0.9);
        ctx.moveTo(pad.x + r, pad.y);
        ctx.arc(pad.x, pad.y, r, 0, TAU);
      }
    }
    ctx.fill();
  }
}

function drawBatchedPadsColor(
  ctx: DrawContext2D,
  pads: readonly PadSpec[],
  startIdx: number,
  endIdx: number,
  drillColor: string,
  maskClearColor?: string,
  skipMicroRim = false,
): void {
  if (startIdx >= endIdx) return;
  const TAU = Math.PI * 2;

  if (maskClearColor) {
    let hasClear = false;
    ctx.beginPath();
    for (let i = startIdx; i < endIdx; i++) {
      const pad = pads[i];
      if (pad.clearanceR && pad.clearanceR > pad.outerR) {
        hasClear = true;
        ctx.moveTo(pad.x + pad.clearanceR, pad.y);
        ctx.arc(pad.x, pad.y, pad.clearanceR, 0, TAU);
      }
    }
    if (hasClear) {
      ctx.fillStyle = maskClearColor;
      ctx.fill();
    }
  }

  // Rich 24k ENIG immersion-gold base annular ring
  ctx.fillStyle = "#d4a63a";
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    ctx.moveTo(pad.x + pad.outerR, pad.y);
    ctx.arc(pad.x, pad.y, pad.outerR, 0, TAU);
  }
  ctx.fill();

  // Inner luminous brushed gold crown
  let hasCrown = false;
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    if (pad.outerR > 3.2) {
      hasCrown = true;
      const r = pad.outerR * 0.84;
      ctx.moveTo(pad.x + r, pad.y);
      ctx.arc(pad.x, pad.y, r, 0, TAU);
    }
  }
  if (hasCrown) {
    ctx.fillStyle = "#eac560";
    ctx.fill();
  }

  // Crisp upper-left metallic specular rim crescent
  if (!skipMicroRim) {
    const startAng = -Math.PI * 0.88;
    const endAng = Math.PI * 0.14;
    const cosStart = Math.cos(startAng);
    const sinStart = Math.sin(startAng);
    ctx.strokeStyle = "#fbe49e";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = startIdx; i < endIdx; i++) {
      const pad = pads[i];
      const r = Math.max(1, pad.outerR - 0.85);
      ctx.moveTo(pad.x + cosStart * r, pad.y + sinStart * r);
      ctx.arc(pad.x, pad.y, r, startAng, endAng);
    }
    ctx.stroke();
  }

  // Chamfered plated-through gold barrel edge + dark drill bore
  let hasDrills = false;
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    if (pad.drillR > 0.5) {
      hasDrills = true;
      const r = pad.drillR + 0.65;
      ctx.moveTo(pad.x + r, pad.y);
      ctx.arc(pad.x, pad.y, r, 0, TAU);
    }
  }
  if (hasDrills) {
    if (!skipMicroRim) {
      ctx.fillStyle = "#9b7422";
      ctx.fill();
    }
    ctx.fillStyle = drillColor;
    ctx.beginPath();
    for (let i = startIdx; i < endIdx; i++) {
      const pad = pads[i];
      if (pad.drillR > 0.5) {
        ctx.moveTo(pad.x + pad.drillR, pad.y);
        ctx.arc(pad.x, pad.y, pad.drillR, 0, TAU);
      }
    }
    ctx.fill();
  }
}

function drawBatchedPadsRoughness(
  ctx: DrawContext2D,
  pads: readonly PadSpec[],
  startIdx: number,
  endIdx: number,
  padRough: string,
  drillRough: string,
): void {
  if (startIdx >= endIdx) return;
  const TAU = Math.PI * 2;
  ctx.fillStyle = padRough;
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    ctx.moveTo(pad.x + pad.outerR, pad.y);
    ctx.arc(pad.x, pad.y, pad.outerR, 0, TAU);
  }
  ctx.fill();

  let hasDrills = false;
  ctx.beginPath();
  for (let i = startIdx; i < endIdx; i++) {
    const pad = pads[i];
    if (pad.drillR > 0.5) {
      hasDrills = true;
      ctx.moveTo(pad.x + pad.drillR, pad.y);
      ctx.arc(pad.x, pad.y, pad.drillR, 0, TAU);
    }
  }
  if (hasDrills) {
    ctx.fillStyle = drillRough;
    ctx.fill();
  }
}

function drawThermalReliefSpokes(
  ctx: DrawContext2D,
  pads: readonly PadSpec[],
  strokeStyle: string,
  spokeWidth: number,
  extraRadius: number,
): void {
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = spokeWidth;
  ctx.lineCap = "butt";
  ctx.beginPath();
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    const r = (p.clearanceR ?? p.outerR) + extraRadius;
    ctx.moveTo(p.x - r, p.y);
    ctx.lineTo(p.x + r, p.y);
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x, p.y + r);
  }
  ctx.stroke();
}

function drawFiducialColor(
  ctx: DrawContext2D,
  x: number,
  y: number,
  r: number,
  maskDark: string,
): void {
  ctx.fillStyle = maskDark;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#e0b54d";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(248, 250, 252, 0.72)";
  ctx.lineWidth = Math.max(0.8, r * 0.28);
  ctx.beginPath();
  ctx.arc(x, y, r * 2.15, 0, Math.PI * 2);
  ctx.stroke();
}

function drawSmdPassiveColor(ctx: DrawContext2D, s: SmdPassiveSpec): void {
  const halfW = s.w * 0.5;
  const halfH = s.h * 0.5;
  const x0 = s.x - halfW;
  const y0 = s.y - halfH;
  ctx.fillStyle = "#d9ae46";
  if (s.horizontal) {
    const endW = s.w * 0.28;
    ctx.fillRect(x0, y0, endW, s.h);
    ctx.fillRect(x0 + s.w - endW, y0, endW, s.h);
    ctx.fillStyle = s.kind === "cap" ? "#8b6944" : "#181e2b";
    ctx.fillRect(x0 + endW - 0.3, y0 + 0.5, s.w - endW * 2 + 0.6, s.h - 1);
  } else {
    const endH = s.h * 0.28;
    ctx.fillRect(x0, y0, s.w, endH);
    ctx.fillRect(x0, y0 + s.h - endH, s.w, endH);
    ctx.fillStyle = s.kind === "cap" ? "#8b6944" : "#181e2b";
    ctx.fillRect(x0 + 0.5, y0 + endH - 0.3, s.w - 1, s.h - endH * 2 + 0.6);
  }
}

function drawSmdPassiveMask(
  ctx: DrawContext2D,
  s: SmdPassiveSpec,
  padStyle: string,
  bodyStyle: string,
): void {
  const x0 = s.x - s.w * 0.5;
  const y0 = s.y - s.h * 0.5;
  ctx.fillStyle = padStyle;
  ctx.fillRect(x0, y0, s.w, s.h);
  ctx.fillStyle = bodyStyle;
  if (s.horizontal) {
    const endW = s.w * 0.28;
    ctx.fillRect(x0 + endW, y0 + 0.4, s.w - endW * 2, s.h - 0.8);
  } else {
    const endH = s.h * 0.28;
    ctx.fillRect(x0 + 0.4, y0 + endH, s.w - 0.8, s.h - endH * 2);
  }
}

function drawFr4MicroWeave(
  ctx: DrawContext2D,
  size: number,
  step: number,
  stroke: string,
): void {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(0.75, step * 0.12);
  ctx.beginPath();
  for (let p = step; p < size; p += step) {
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
  }
  ctx.stroke();
}

function drawBevelRectNormal(
  ctx: DrawContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  strength = 18,
  lineW = 2,
): void {
  const up = `rgb(128,${128 + strength},250)`;
  const down = `rgb(128,${128 - strength},250)`;
  const left = `rgb(${128 - strength},128,250)`;
  const right = `rgb(${128 + strength},128,250)`;

  ctx.lineWidth = lineW;
  ctx.beginPath();
  ctx.strokeStyle = up;
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();

  ctx.beginPath();
  ctx.strokeStyle = down;
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.stroke();

  ctx.beginPath();
  ctx.strokeStyle = left;
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.stroke();

  ctx.beginPath();
  ctx.strokeStyle = right;
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.stroke();
}

function drawBatchedBevelRectsNormal(
  ctx: DrawContext2D,
  rects: ReadonlyArray<readonly [number, number, number, number]>,
  strength = 22,
  lineW = 1.3,
): void {
  if (rects.length === 0) return;
  const up = `rgb(128,${128 + strength},250)`;
  const down = `rgb(128,${128 - strength},250)`;
  const left = `rgb(${128 - strength},128,250)`;
  const right = `rgb(${128 + strength},128,250)`;

  ctx.lineWidth = lineW;

  ctx.strokeStyle = up;
  ctx.beginPath();
  for (let i = 0; i < rects.length; i++) {
    const [x, y, w] = rects[i];
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
  }
  ctx.stroke();

  ctx.strokeStyle = down;
  ctx.beginPath();
  for (let i = 0; i < rects.length; i++) {
    const [x, y, w, h] = rects[i];
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
  }
  ctx.stroke();

  ctx.strokeStyle = left;
  ctx.beginPath();
  for (let i = 0; i < rects.length; i++) {
    const [x, y, , h] = rects[i];
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h);
  }
  ctx.stroke();

  ctx.strokeStyle = right;
  ctx.beginPath();
  for (let i = 0; i < rects.length; i++) {
    const [x, y, w, h] = rects[i];
    ctx.moveTo(x + w, y);
    ctx.lineTo(x + w, y + h);
  }
  ctx.stroke();
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1. Qualcomm Arduino UNO Q (1024x1024 albedo / 512x512 aux desktop; 256/128 mobile) — Zero-boot placeholder + <=4 ms resumable PBR */
function createArduinoTextures(
  maxAnisotropy: number,
  tier: TextureTier,
): {
  arduinoMap: THREE.CanvasTexture;
  arduinoRoughness: THREE.CanvasTexture;
  arduinoMetalness: THREE.CanvasTexture;
  arduinoNormal: THREE.CanvasTexture;
} {
  const wrapArduino = (entry: DeferredBundleEntry) => {
    const arduinoMap = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.color, true, false, maxAnisotropy),
      entry.channelLiveTextures.color,
    );
    const arduinoRoughness = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.rough, false, false, maxAnisotropy),
      entry.channelLiveTextures.rough,
    );
    const arduinoMetalness = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.metal, false, false, maxAnisotropy),
      entry.channelLiveTextures.metal,
    );
    const arduinoNormal = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.norm, false, false, maxAnisotropy),
      entry.channelLiveTextures.norm,
    );
    return { arduinoMap, arduinoRoughness, arduinoMetalness, arduinoNormal };
  };

  const cacheKey = `arduino:${tier}`;
  const cached = canvasBundleCache.get(cacheKey);
  if (cached) {
    return wrapArduino(cached);
  }

  const S = 512;
  const colorS = resolveTierSize(tier, 1024, 256);
  const auxS = resolveTierSize(tier, 512, 128);

  // Instant hero-boot tiny placeholders (<0.05 ms CPU, zero Frame-1 mipmaps): dark-matte obsidian-navy UNO Q base
  let colorPlaceholderCanvas: DrawCanvas;
  if (tier === "mobile") {
    colorPlaceholderCanvas = makeSolidPlaceholder(1, "#090f1a");
  } else {
    const colorPlaceholder = makeScaledCanvas(16, S);
    colorPlaceholder.ctx.fillStyle = "#090f1a";
    colorPlaceholder.ctx.fillRect(0, 0, S, S);
    colorPlaceholder.ctx.fillStyle = "#0f1a2d";
    colorPlaceholder.ctx.fillRect(18, 90, S - 36, S - 180);
    colorPlaceholder.ctx.fillStyle = "#060b14";
    colorPlaceholder.ctx.fillRect(45, 232, 184, 104);
    colorPlaceholder.ctx.fillStyle = "#d4a63a";
    colorPlaceholder.ctx.fillRect(22, 22, 24, 24);
    colorPlaceholder.ctx.fillRect(466, 22, 24, 24);
    colorPlaceholder.ctx.fillRect(22, 466, 24, 24);
    colorPlaceholder.ctx.fillRect(466, 466, 24, 24);
    colorPlaceholderCanvas = colorPlaceholder.canvas;
  }

  const roughPlaceholder = makeSolidPlaceholder(1, gray(0.48));
  const metalPlaceholder = makeSolidPlaceholder(1, "rgb(6,6,6)");
  const normPlaceholder = makeSolidPlaceholder(1, "#8080ff");

  const entry: DeferredBundleEntry = {
    canvases: {
      color: colorPlaceholderCanvas,
      rough: roughPlaceholder,
      metal: metalPlaceholder,
      norm: normPlaceholder,
    },
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    channelLiveTextures: {
      color: new Set(),
      rough: new Set(),
      metal: new Set(),
      norm: new Set(),
    },
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasBundleCache.set(cacheKey, entry);

  const buildArduinoPasses = () => {
    // Shared pin & mounting layout
    const mountingHoles: PadSpec[] = [
      { x: 34, y: 34, outerR: 15, drillR: 8.5, clearanceR: 17.5 },
      { x: 478, y: 34, outerR: 15, drillR: 8.5, clearanceR: 17.5 },
      { x: 34, y: 478, outerR: 15, drillR: 8.5, clearanceR: 17.5 },
      { x: 478, y: 478, outerR: 15, drillR: 8.5, clearanceR: 17.5 },
    ];

    const digitalLabels = [
      "D13", "D12", "D11", "D10", "D9", "D8",
      "D7", "D6", "D5", "D4", "D3", "D2", "D1", "D0",
    ];
    const digitalPads: PadSpec[] = digitalLabels.map((_, i) => ({
      x: 82 + i * 26.8 + (i >= 6 ? 8 : 0),
      y: 38,
      outerR: 7.4,
      drillR: 3.3,
      clearanceR: 9.0,
    }));

    const powerLabels = ["IOREF", "RST", "3V3", "5V", "GND", "VIN"];
    const powerPads: PadSpec[] = powerLabels.map((_, i) => ({
      x: 82 + i * 26.5,
      y: 474,
      outerR: 7.4,
      drillR: 3.3,
      clearanceR: 9.0,
    }));

    const analogLabels = ["A0", "A1", "A2", "A3", "A4", "A5"];
    const analogPads: PadSpec[] = analogLabels.map((_, i) => ({
      x: 294 + i * 26.8,
      y: 474,
      outerR: 7.4,
      drillR: 3.3,
      clearanceR: 9.0,
    }));

    // Qualcomm Dragonwing QRB2210 SoC (mirrored to +X bay matching 3D qrbX=+0.014, qrbZ=-0.002)
    const socX = 281;
    const socY = 184;
    const socSize = 116;

    // STM32U585 Real-Time MCU (aligned to front-right bay matching 3D stmX=+0.0155, stmZ=+0.015)
    const mcuX = 310;
    const mcuY = 325;
    const mcuSize = 76;

    // 8x13 On-board LED Matrix (mirrored to -X camera-facing bay matching 3D matX=-0.020, matZ=+0.004)
    const matrixCols = 13;
    const matrixRows = 8;
    const matrixBoxX = 43;
    const matrixBoxY = 230;
    const matrixBoxW = 188;
    const matrixBoxH = 108;
    const matrixX0 = matrixBoxX + 13;
    const matrixY0 = matrixBoxY + 12;
    const matrixPitchX = 13.5;
    const matrixPitchY = 12.5;

    // Qwiic JST-SH 4-pin I2C connector footprint (right-middle edge matching 3D qwiic x=+0.0345, z=+0.0018)
    const qwiicX = 432;
    const qwiicY = 242;
    const qwiicW = 58;
    const qwiicH = 54;

    // ICSP / SWD 2x3 header (lower-right bay clear of STM32U585 and Qwiic)
    const icspPads: PadSpec[] = [];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        icspPads.push({
          x: 422 + col * 20,
          y: 344 + row * 20,
          outerR: 6.0,
          drillR: 2.5,
          clearanceR: 7.4,
        });
      }
    }

    // 0402 SMD decoupling capacitors & series resistors around QRB2210, STM32U585, and USB-C
    const smdPassives: SmdPassiveSpec[] = [
      { x: 268, y: 198, w: 10, h: 5.2, horizontal: true, kind: "cap", label: "C1" },
      { x: 268, y: 212, w: 10, h: 5.2, horizontal: true, kind: "cap", label: "C2" },
      { x: 268, y: 280, w: 10, h: 5.2, horizontal: true, kind: "res", label: "R1" },
      { x: 268, y: 294, w: 10, h: 5.2, horizontal: true, kind: "res", label: "R2" },
      { x: 412, y: 194, w: 5.2, h: 10, horizontal: false, kind: "cap", label: "C3" },
      { x: 424, y: 194, w: 5.2, h: 10, horizontal: false, kind: "cap", label: "C4" },
      { x: 296, y: 342, w: 5.2, h: 10, horizontal: false, kind: "cap", label: "C5" },
      { x: 296, y: 364, w: 5.2, h: 10, horizontal: false, kind: "res", label: "R3" },
      { x: 296, y: 384, w: 5.2, h: 10, horizontal: false, kind: "cap", label: "C6" },
      { x: 96, y: 120, w: 10, h: 5.2, horizontal: true, kind: "res", label: "R4" },
      { x: 118, y: 120, w: 10, h: 5.2, horizontal: true, kind: "cap", label: "C7" },
    ];

    // Optical PCB fiducial targets
    const fiducials: ReadonlyArray<readonly [number, number, number]> = [
      [58, 76, 3.6],
      [456, 424, 3.6],
    ];

    // Copper trace paths (crisp 45-degree PCB routing matching 1:1 mirrored 3D UNO Q layout)
    const traces: Polyline[] = [];

    // Digital rail into -X LED Matrix (left pads) and +X Dragonwing SoC (right pads)
    digitalPads.forEach((p, i) => {
      if (i < 7) {
        const col = Math.min(matrixCols - 1, i * 2);
        const targetX = matrixX0 + col * matrixPitchX;
        const kneeY = 82 + (i % 3) * 7;
        traces.push([
          [p.x, p.y + 8],
          [p.x, kneeY],
          [targetX, 208],
          [targetX, matrixBoxY],
        ]);
      } else {
        const localIdx = i - 7;
        const targetX = socX + 12 + localIdx * 14.5;
        const kneeY = 86 + (localIdx % 4) * 7;
        const midY = 160 + (localIdx % 3) * 5;
        traces.push([
          [p.x, p.y + 8],
          [p.x, kneeY],
          [targetX, midY],
          [targetX, socY],
        ]);
      }
    });

    // Power rail into -X LED Matrix & Dragonwing SoC power bus
    powerPads.forEach((p, i) => {
      const targetX = matrixX0 + 12 + i * 26;
      const kneeY = 418 - i * 7;
      traces.push([
        [p.x, p.y - 8],
        [p.x, kneeY],
        [targetX, kneeY - 32],
        [targetX, matrixBoxY + matrixBoxH],
      ]);
    });

    // Analog rail straight into STM32U585 real-time MCU
    analogPads.forEach((p, i) => {
      const targetX = mcuX + 8 + i * 11.5;
      const kneeY = 426 - i * 4;
      traces.push([
        [p.x, p.y - 8],
        [p.x, kneeY],
        [targetX, kneeY - 12],
        [targetX, mcuY + mcuSize],
      ]);
    });

    // USB-C high-speed differential pairs (left edge z=-0.013 -> y=126..202) routed to Dragonwing QRB2210
    // with authentic impedance length-matching serpentine jogs on the inner differential data lanes
    for (let i = 0; i < 6; i++) {
      const y0 = 138 + i * 10;
      const targetY = socY + 12 + i * 14;
      if (i === 2 || i === 3) {
        const jog = i === 2 ? -4.2 : 4.2;
        traces.push([
          [68, y0],
          [148, y0],
          [154, y0 + jog],
          [166, y0 + jog],
          [172, y0],
          [184, y0],
          [190, y0 + jog],
          [202, y0 + jog],
          [208, y0],
          [234, y0],
          [256, targetY],
          [socX, targetY],
        ]);
      } else {
        traces.push([
          [68, y0],
          [234, y0],
          [256, targetY],
          [socX, targetY],
        ]);
      }
    }

    // High-speed SPI/UART bridge between Dragonwing QRB2210 (+X) and STM32U585 (front-right)
    for (let i = 0; i < 5; i++) {
      const x0 = mcuX + 10 + i * 14;
      traces.push([
        [x0, socY + socSize],
        [x0, mcuY],
      ]);
    }

    // STM32U585 & SoC to -X 8x13 LED matrix driver bus
    for (let i = 0; i < 4; i++) {
      const y0 = mcuY + 12 + i * 14;
      const matY = matrixBoxY + 54 + i * 12;
      traces.push([
        [mcuX, y0],
        [276, y0],
        [254, matY],
        [matrixBoxX + matrixBoxW, matY],
      ]);
    }

    // Dragonwing SoC / STM32U585 to Qwiic I2C & ICSP/SWD header
    for (let i = 0; i < 4; i++) {
      const y0 = qwiicY + 12 + i * 10;
      traces.push([
        [socX + socSize, y0],
        [qwiicX, y0],
      ]);
    }
    for (let i = 0; i < 3; i++) {
      const y0 = mcuY + 20 + i * 10;
      traces.push([
        [mcuX + mcuSize, y0],
        [402, y0],
        [412, 344 + (i % 2) * 20],
      ]);
    }

    const vias: PadSpec[] = [
      { x: 96, y: 214, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 164, y: 214, outerR: 4.0, drillR: 1.6, clearanceR: 5.2 },
      { x: 252, y: 174, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 252, y: 226, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 252, y: 318, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 266, y: 374, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 288, y: 314, outerR: 3.8, drillR: 1.5, clearanceR: 5.0 },
      { x: 396, y: 314, outerR: 3.8, drillR: 1.5, clearanceR: 5.0 },
      { x: 412, y: 214, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 412, y: 312, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 412, y: 396, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 472, y: 212, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 472, y: 318, outerR: 4.2, drillR: 1.7, clearanceR: 5.5 },
      { x: 24, y: 262, outerR: 3.6, drillR: 1.4, clearanceR: 4.8 },
      { x: 24, y: 296, outerR: 3.6, drillR: 1.4, clearanceR: 4.8 },
    ];

    const allPads: PadSpec[] = [
      ...mountingHoles,
      ...digitalPads,
      ...powerPads,
      ...analogPads,
      ...icspPads,
      ...vias,
    ];

    // Chunked silkscreen renderer (step 0: geometry & frames, step 1: UNO Q / IC titles, step 2: pin & bus legends)
    const drawSilkscreenStep = (
      ctx: DrawContext2D,
      step: number,
      stroke: string,
      subFill: string,
      gridLine: string,
      maskHalo?: string,
    ) => {
      const paintLegendText = (
        text: string,
        x: number,
        y: number,
        fill: string,
        haloWidth = 1.8,
      ) => {
        if (maskHalo) {
          ctx.strokeStyle = maskHalo;
          ctx.lineWidth = haloWidth;
          ctx.lineJoin = "round";
          ctx.miterLimit = 2;
          ctx.strokeText(text, x, y);
        }
        ctx.fillStyle = fill;
        ctx.fillText(text, x, y);
      };

      ctx.strokeStyle = stroke;
      ctx.fillStyle = stroke;

      if (step === 0) {
        // Outer board perimeter silkscreen frame + inner precision hairline
        ctx.lineWidth = 2.0;
        ctx.strokeRect(10, 10, S - 20, S - 20);
        ctx.strokeStyle = gridLine;
        ctx.lineWidth = 0.85;
        ctx.strokeRect(14, 14, S - 28, S - 28);
        ctx.strokeStyle = stroke;

        // Header group boxes
        ctx.lineWidth = 1.45;
        ctx.strokeRect(68, 23, 166, 30);
        ctx.strokeRect(238, 23, 212, 30);
        ctx.strokeRect(68, 459, 164, 30);
        ctx.strokeRect(280, 459, 168, 30);

        // USB-C edge silkscreen bay (aligned to 3D USB-C port at z=-0.013 -> y=126..202)
        ctx.lineWidth = 1.8;
        ctx.strokeRect(16, 126, 54, 76);

        // Central Qualcomm Dragonwing QRB2210 SoC footprint + Pin-1 triangle index
        ctx.lineWidth = 2.2;
        ctx.strokeRect(socX, socY, socSize, socSize);
        ctx.beginPath();
        ctx.moveTo(socX + 5, socY + 5);
        ctx.lineTo(socX + 15, socY + 5);
        ctx.lineTo(socX + 5, socY + 15);
        ctx.closePath();
        ctx.fill();

        // STM32U585 Real-Time MCU outline + Pin-1 triangle index
        ctx.lineWidth = 1.85;
        ctx.strokeRect(mcuX, mcuY, mcuSize, mcuSize);
        ctx.beginPath();
        ctx.moveTo(mcuX + 4, mcuY + 4);
        ctx.lineTo(mcuX + 12, mcuY + 4);
        ctx.lineTo(mcuX + 4, mcuY + 12);
        ctx.closePath();
        ctx.fill();

        // 8x13 On-board LED Matrix silkscreen housing & crisp batched grid lines
        ctx.lineWidth = 1.85;
        ctx.strokeRect(matrixBoxX, matrixBoxY, matrixBoxW, matrixBoxH);
        ctx.strokeStyle = gridLine;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        for (let c = 0; c < matrixCols; c++) {
          const gx = matrixX0 + c * matrixPitchX;
          ctx.moveTo(gx, matrixBoxY + 5);
          ctx.lineTo(gx, matrixBoxY + matrixBoxH - 5);
        }
        for (let r = 0; r < matrixRows; r++) {
          const gy = matrixY0 + r * matrixPitchY;
          ctx.moveTo(matrixBoxX + 5, gy);
          ctx.lineTo(matrixBoxX + matrixBoxW - 5, gy);
        }
        ctx.stroke();

        // QWIIC JST-SH 4-pin connector outline + polarity notch
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.85;
        ctx.strokeRect(qwiicX, qwiicY, qwiicW, qwiicH);
        ctx.beginPath();
        ctx.moveTo(qwiicX + qwiicW, qwiicY + 14);
        ctx.lineTo(qwiicX + qwiicW - 7, qwiicY + 14);
        ctx.lineTo(qwiicX + qwiicW - 7, qwiicY + qwiicH - 14);
        ctx.lineTo(qwiicX + qwiicW, qwiicY + qwiicH - 14);
        ctx.stroke();

        // ICSP / SWD 2x3 header frame
        ctx.lineWidth = 1.5;
        ctx.strokeRect(408, 330, 68, 48);

        // Classic Arduino infinity emblem (open upper-right silkscreen bay above SoC)
        ctx.lineWidth = 2.7;
        ctx.beginPath();
        ctx.arc(262, 121, 9.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(280, 121, 9.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(257, 121);
        ctx.lineTo(267, 121);
        ctx.moveTo(275, 121);
        ctx.lineTo(285, 121);
        ctx.moveTo(280, 116);
        ctx.lineTo(280, 126);
        ctx.stroke();
        return;
      }

      if (step === 1) {
        // Main title & crisp framed UNO Q + Qualcomm Dragonwing branding in unobstructed upper-right bay
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.font = '800 20.5px "Archivo", "Segoe UI", system-ui, sans-serif';
        paintLegendText("ARDUINO UNO", 295, 127, stroke, 2.3);

        // High-contrast precision silkscreen keycap badge for the flagship "Q" mark
        ctx.lineWidth = 2.0;
        ctx.strokeStyle = stroke;
        traceRoundedRectPath(ctx, 435, 107, 26, 26, 3);
        if (maskHalo) {
          ctx.fillStyle = maskHalo;
          ctx.fill();
        }
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.font = '900 18.5px "Archivo", "Segoe UI", system-ui, sans-serif';
        paintLegendText("Q", 448, 126.5, stroke, 1.9);

        // Thin silkscreen divider hairline + razor-sharp Qualcomm Dragonwing QRB2210 legend
        ctx.strokeStyle = gridLine;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(295, 136);
        ctx.lineTo(462, 136);
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.font = '800 10.8px "Consolas", ui-monospace, monospace';
        paintLegendText("QUALCOMM DRAGONWING QRB2210", 295, 150, stroke, 1.9);

        // Unobstructed external IC callout immediately above the QRB2210 heatsink footprint
        ctx.textAlign = "center";
        ctx.font = '800 10px "Consolas", ui-monospace, monospace';
        paintLegendText("U1 · DRAGONWING QRB2210", socX + socSize / 2, socY - 12, subFill, 1.8);

        // LED Matrix header label
        ctx.font = '800 11px "Consolas", ui-monospace, monospace';
        paintLegendText("8×13 LED MATRIX", matrixBoxX + matrixBoxW / 2, matrixBoxY - 7, stroke, 1.9);

        // SoC interior silkscreen marks
        ctx.font = '800 12.6px "Consolas", ui-monospace, monospace';
        paintLegendText("QUALCOMM", socX + socSize / 2, socY + 44, stroke, 1.9);
        ctx.font = '800 11px "Consolas", ui-monospace, monospace';
        paintLegendText("DRAGONWING", socX + socSize / 2, socY + 61, subFill, 1.7);
        ctx.font = '900 12.6px "Consolas", ui-monospace, monospace';
        paintLegendText("QRB2210", socX + socSize / 2, socY + 78, stroke, 1.9);

        // STM32U585 MCU interior silkscreen marks + unobstructed external U2 callout below package
        ctx.font = '800 11px "Consolas", ui-monospace, monospace';
        paintLegendText("STM32U585", mcuX + mcuSize / 2, mcuY + 37, stroke, 1.8);
        ctx.font = '700 9.6px "Consolas", ui-monospace, monospace';
        paintLegendText("RT-MCU", mcuX + mcuSize / 2, mcuY + 52, subFill, 1.6);

        ctx.font = '800 9.8px "Consolas", ui-monospace, monospace';
        paintLegendText("U2 · STM32U585", mcuX + mcuSize / 2, mcuY + mcuSize + 15, stroke, 1.7);

        // Qwiic & ICSP labels
        ctx.font = '800 10.6px "Consolas", ui-monospace, monospace';
        paintLegendText("QWIIC", qwiicX + qwiicW / 2 - 3, qwiicY + 25, stroke, 1.7);
        ctx.font = '700 8.8px "Consolas", ui-monospace, monospace';
        paintLegendText("I2C 3V3", qwiicX + qwiicW / 2 - 3, qwiicY + 39, subFill, 1.5);
        paintLegendText("SWD / ICSP", 442, 392, subFill, 1.5);
        return;
      }

      // Step 2: Micro SMD reference designators (desktop >=512 only), pin numbering & edge status legends
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      if (colorS >= 512) {
        ctx.fillStyle = subFill;
        ctx.font = '700 7.2px "Consolas", ui-monospace, monospace';
        for (const s of smdPassives) {
          if (!s.label) continue;
          ctx.fillText(s.label, s.x, s.y - s.h * 0.5 - 2.4);
        }
      }

      ctx.font = '800 10.8px "Consolas", ui-monospace, monospace';
      digitalPads.forEach((p, i) => {
        paintLegendText(digitalLabels[i], p.x, 66, stroke, 1.7);
      });
      powerPads.forEach((p, i) => {
        paintLegendText(powerLabels[i], p.x, 451, stroke, 1.7);
      });
      analogPads.forEach((p, i) => {
        paintLegendText(analogLabels[i], p.x, 451, stroke, 1.7);
      });

      ctx.font = '800 10.5px "Consolas", ui-monospace, monospace';
      paintLegendText("DIGITAL (PWM~)", 260, 81, subFill, 1.7);
      paintLegendText("POWER", 150, 435, subFill, 1.7);
      paintLegendText("ANALOG IN", 364, 435, subFill, 1.7);

      ctx.textAlign = "left";
      paintLegendText("USB-C", 23, 168, stroke, 1.8);
      paintLegendText("TX  RX  PWR  L", 28, 366, subFill, 1.6);
      paintLegendText("UNO Q · LINUX + RTOS", 28, 404, subFill, 1.6);
      ctx.font = '700 8px "Consolas", ui-monospace, monospace';
      paintLegendText("REV 1.0 · ENIG 2oz Cu", 28, 420, subFill, 1.4);
    };

    const drawIcPadTicks = (ctx: DrawContext2D, style: string) => {
      ctx.fillStyle = style;
      for (let i = 0; i < 12; i++) {
        const offset = 12 + i * 8.4;
        ctx.fillRect(socX + offset - 2, socY - 5, 4, 5);
        ctx.fillRect(socX + offset - 2, socY + socSize, 4, 5);
        ctx.fillRect(socX - 5, socY + offset - 2, 5, 4);
        ctx.fillRect(socX + socSize, socY + offset - 2, 5, 4);
      }
      for (let i = 0; i < 8; i++) {
        const offset = 9 + i * 8.2;
        ctx.fillRect(mcuX + offset - 1.5, mcuY - 4, 3, 4);
        ctx.fillRect(mcuX + offset - 1.5, mcuY + mcuSize, 3, 4);
        ctx.fillRect(mcuX - 4, mcuY + offset - 1.5, 4, 3);
        ctx.fillRect(mcuX + mcuSize, mcuY + offset - 1.5, 4, 3);
      }
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(qwiicX - 6, qwiicY + 9 + i * 10, 7, 5);
        const lx = 30 + i * 24;
        ctx.fillRect(lx, 374, 6, 9);
        ctx.fillRect(lx + 9, 374, 6, 9);
      }
      ctx.fillRect(qwiicX + 6, qwiicY - 5, 14, 5);
      ctx.fillRect(qwiicX + 6, qwiicY + qwiicH, 14, 5);
    };

    let colorTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let colorStep = 0;
    let colorPadIdx = 0;

    // --- ALBEDO (sRGB): Resumable <=4 ms pipeline for dark-matte soldermask, copper traces, ENIG pads & crisp silkscreen ---
    const paintColor = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      if (colorStep === 0) {
        colorTarget = makeScaledCanvas(colorS, S);
        entry.scratchCanvases.add(colorTarget.canvas);
        resetScaledCtx(colorTarget.ctx, colorTarget.scale);
        const { ctx } = colorTarget;
        // Deep dark-matte obsidian-navy Arduino UNO Q solder mask + milled perimeter bezel
        ctx.fillStyle = "#090f1a";
        ctx.fillRect(0, 0, S, S);
        ctx.strokeStyle = "#050911";
        ctx.lineWidth = 4.0;
        ctx.strokeRect(2, 2, S - 4, S - 4);

        // Ground-plane copper pour relief under matte-navy solder mask
        ctx.fillStyle = "#0f1a2d";
        ctx.fillRect(18, 90, S - 36, S - 180);
        ctx.strokeStyle = "rgba(52, 86, 138, 0.54)";
        ctx.lineWidth = 1.1;
        ctx.strokeRect(18, 90, S - 36, S - 180);

        // Tighter FR-4 fiberglass woven laminate micro-texture under solder mask (desktop >= 512px)
        if (colorS >= 512) {
          drawFr4MicroWeave(ctx, S, 12, "rgba(24, 40, 68, 0.24)");
        }

        // Dual-tone tented copper traces: batched into 3 single path strokes (vs 126 per-trace flushes)
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#050a14";
        ctx.lineWidth = 3.5;
        strokePolylinesBatch(ctx, traces);

        ctx.strokeStyle = "#264270";
        ctx.lineWidth = 2.4;
        strokePolylinesBatch(ctx, traces);

        if (colorS >= 512) {
          ctx.strokeStyle = "rgba(124, 182, 255, 0.36)";
          ctx.lineWidth = 0.8;
          strokePolylinesBatch(ctx, traces);
        }

        colorStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!colorTarget) return true;
      const { ctx } = colorTarget;

      if (colorStep === 1) {
        // Gold ENIG SMD pad ticks, 0402 passives, and 8x13 LED matrix array (grouped by color -> 3 fillStyle changes vs 416)
        drawIcPadTicks(ctx, "#e2b84e");

        for (const s of smdPassives) {
          drawSmdPassiveColor(ctx, s);
        }

        ctx.fillStyle = "#060b14";
        ctx.fillRect(matrixBoxX + 2, matrixBoxY + 2, matrixBoxW - 4, matrixBoxH - 4);
        ctx.fillStyle = "#e2b84e";
        for (let r = 0; r < matrixRows; r++) {
          const cy = matrixY0 + r * matrixPitchY;
          for (let c = 0; c < matrixCols; c++) {
            const cx = matrixX0 + c * matrixPitchX;
            ctx.fillRect(cx - 4.4, cy - 2.1, 2.1, 4.2);
            ctx.fillRect(cx + 2.3, cy - 2.1, 2.1, 4.2);
          }
        }
        ctx.fillStyle = "#dce6f2";
        for (let r = 0; r < matrixRows; r++) {
          const cy = matrixY0 + r * matrixPitchY;
          for (let c = 0; c < matrixCols; c++) {
            const cx = matrixX0 + c * matrixPitchX;
            ctx.fillRect(cx - 2.2, cy - 1.8, 4.4, 3.6);
          }
        }
        ctx.fillStyle = "#38bdf8";
        for (let r = 0; r < matrixRows; r++) {
          const cy = matrixY0 + r * matrixPitchY;
          for (let c = 0; c < matrixCols; c++) {
            const cx = matrixX0 + c * matrixPitchX;
            ctx.fillRect(cx - 0.9, cy - 0.9, 1.8, 1.8);
          }
        }

        for (const [fx, fy, fr] of fiducials) {
          drawFiducialColor(ctx, fx, fy, fr, "#050810");
        }

        colorStep = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (colorStep === 2) {
        if (colorPadIdx === 0) {
          // 4-spoke ENIG copper-pour thermal-relief bridges on the 4 corner mounting holes
          drawThermalReliefSpokes(ctx, mountingHoles, "#c69936", 2.8, 3.2);
        }
        // Batched gold ENIG mounting holes, pin headers & vias (6 path fills per chunk vs 300+)
        const padChunk = colorS >= 512 ? 32 : 28;
        while (colorPadIdx < allPads.length) {
          const end = Math.min(allPads.length, colorPadIdx + padChunk);
          drawBatchedPadsColor(ctx, allPads, colorPadIdx, end, "#04070e", "#050810", colorS < 512);
          colorPadIdx = end;
          if (colorPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
        }
        colorStep = 3;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      while (colorStep >= 3 && colorStep <= 5) {
        drawSilkscreenStep(
          ctx,
          colorStep - 3,
          "#ffffff",
          "#edf4ff",
          "rgba(226, 236, 248, 0.48)",
          colorS >= 512 ? "rgba(4, 8, 16, 0.94)" : undefined,
        );
        colorStep++;
        if (colorStep <= 5 && nowMs() >= sliceDeadlineMs) return false;
      }

      commitBundleChannelUpgrade(entry, "color", colorTarget.canvas, true);
      colorTarget = null;
      return true;
    };

    // --- ROUGHNESS (linear: 0.48 dark-matte mask, 0.41 pour, 0.21 traces, 0.82 chalky silkscreen, 0.11 ENIG gold) ---
    let roughTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let roughStep = 0;
    let roughPadIdx = 0;

    const paintRough = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      const maskRough = gray(0.48);
      const pourRough = gray(0.41);
      const traceRough = gray(0.21);
      const silkRough = gray(0.82);
      const padRough = gray(0.11);
      const smdBodyRough = gray(0.48);
      const ledLensRough = gray(0.16);
      const drillRough = gray(0.92);

      if (roughStep === 0) {
        roughTarget = makeScaledCanvas(auxS, S);
        entry.scratchCanvases.add(roughTarget.canvas);
        resetScaledCtx(roughTarget.ctx, roughTarget.scale);
        const { ctx } = roughTarget;

        ctx.fillStyle = maskRough;
        ctx.fillRect(0, 0, S, S);
        ctx.fillStyle = pourRough;
        ctx.fillRect(18, 90, S - 36, S - 180);

        ctx.strokeStyle = traceRough;
        ctx.lineWidth = 2.8;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        strokePolylinesBatch(ctx, traces);

        roughStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!roughTarget) return true;
      const { ctx } = roughTarget;

      if (roughStep === 1) {
        drawIcPadTicks(ctx, padRough);
        for (const s of smdPassives) drawSmdPassiveMask(ctx, s, padRough, smdBodyRough);
        ctx.fillStyle = padRough;
        ctx.beginPath();
        for (const [fx, fy, fr] of fiducials) {
          ctx.moveTo(fx + fr, fy);
          ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        }
        ctx.fill();
        if (auxS >= 256) {
          ctx.fillStyle = padRough;
          for (let r = 0; r < matrixRows; r++) {
            const cy = matrixY0 + r * matrixPitchY;
            for (let c = 0; c < matrixCols; c++) {
              const cx = matrixX0 + c * matrixPitchX;
              ctx.fillRect(cx - 4.4, cy - 2.1, 2.1, 4.2);
              ctx.fillRect(cx + 2.3, cy - 2.1, 2.1, 4.2);
            }
          }
          ctx.fillStyle = ledLensRough;
          for (let r = 0; r < matrixRows; r++) {
            const cy = matrixY0 + r * matrixPitchY;
            for (let c = 0; c < matrixCols; c++) {
              const cx = matrixX0 + c * matrixPitchX;
              ctx.fillRect(cx - 2.2, cy - 1.8, 4.4, 3.6);
            }
          }
        } else {
          ctx.fillStyle = ledLensRough;
          ctx.fillRect(matrixBoxX + 4, matrixBoxY + 4, matrixBoxW - 8, matrixBoxH - 8);
        }
        roughStep = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (roughStep === 2) {
        if (roughPadIdx === 0) {
          drawThermalReliefSpokes(ctx, mountingHoles, padRough, 2.8, 3.2);
        }
        const padChunk = auxS >= 256 ? 32 : 28;
        while (roughPadIdx < allPads.length) {
          const end = Math.min(allPads.length, roughPadIdx + padChunk);
          drawBatchedPadsRoughness(ctx, allPads, roughPadIdx, end, padRough, drillRough);
          roughPadIdx = end;
          if (roughPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
        }
        roughStep = 3;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      // On mobile <=128px roughness, sub-pixel silkscreen text is invisible; paint structural outlines only
      const roughSilkMaxStep = auxS >= 256 ? 5 : 3;
      while (roughStep >= 3 && roughStep <= roughSilkMaxStep) {
        drawSilkscreenStep(ctx, roughStep - 3, silkRough, silkRough, gray(0.68));
        roughStep++;
        if (roughStep <= roughSilkMaxStep && nowMs() >= sliceDeadlineMs) return false;
      }

      commitBundleChannelUpgrade(entry, "rough", roughTarget.canvas, true);
      roughTarget = null;
      return true;
    };

    // --- METALNESS (linear: 250 bare ENIG gold pads/vias vs 78 tented copper traces vs 6 dielectric matte mask) ---
    let metalTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let metalStep = 0;
    let metalPadIdx = 0;

    const paintMetal = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      const dielectric = "rgb(6,6,6)";
      const maskedTrace = "rgb(78,78,78)";
      const enigMetal = "rgb(250,250,250)";

      if (metalStep === 0) {
        metalTarget = makeScaledCanvas(auxS, S);
        entry.scratchCanvases.add(metalTarget.canvas);
        resetScaledCtx(metalTarget.ctx, metalTarget.scale);
        const { ctx } = metalTarget;

        ctx.fillStyle = dielectric;
        ctx.fillRect(0, 0, S, S);

        ctx.strokeStyle = maskedTrace;
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        strokePolylinesBatch(ctx, traces);

        metalStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!metalTarget) return true;
      const { ctx } = metalTarget;

      if (metalStep === 1) {
        drawIcPadTicks(ctx, enigMetal);
        for (const s of smdPassives) drawSmdPassiveMask(ctx, s, enigMetal, dielectric);
        ctx.fillStyle = enigMetal;
        ctx.beginPath();
        for (const [fx, fy, fr] of fiducials) {
          ctx.moveTo(fx + fr, fy);
          ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        }
        ctx.fill();
        if (auxS >= 256) {
          ctx.fillStyle = enigMetal;
          for (let r = 0; r < matrixRows; r++) {
            const cy = matrixY0 + r * matrixPitchY;
            for (let c = 0; c < matrixCols; c++) {
              const cx = matrixX0 + c * matrixPitchX;
              ctx.fillRect(cx - 4.4, cy - 2.1, 2.1, 4.2);
              ctx.fillRect(cx + 2.3, cy - 2.1, 2.1, 4.2);
            }
          }
          ctx.fillStyle = dielectric;
          for (let r = 0; r < matrixRows; r++) {
            const cy = matrixY0 + r * matrixPitchY;
            for (let c = 0; c < matrixCols; c++) {
              const cx = matrixX0 + c * matrixPitchX;
              ctx.fillRect(cx - 2.2, cy - 1.8, 4.4, 3.6);
            }
          }
        }
        metalStep = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (metalStep === 2) {
        if (metalPadIdx === 0) {
          drawThermalReliefSpokes(ctx, mountingHoles, enigMetal, 2.8, 3.2);
        }
        const padChunk = auxS >= 256 ? 32 : 28;
        while (metalPadIdx < allPads.length) {
          const end = Math.min(allPads.length, metalPadIdx + padChunk);
          drawBatchedPadsRoughness(ctx, allPads, metalPadIdx, end, enigMetal, dielectric);
          metalPadIdx = end;
          if (metalPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
        }
        metalStep = 3;
      }

      commitBundleChannelUpgrade(entry, "metal", metalTarget.canvas, true);
      metalTarget = null;
      return true;
    };

    // --- NORMAL (linear: crisp raised copper traces, ENIG pads, batched SMD/LED domes & FR-4 substrate relief) ---
    let normTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let normStep = 0;
    let normTraceIdx = 0;
    let normPadIdx = 0;

    const paintNorm = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      if (normStep === 0) {
        normTarget = makeScaledCanvas(auxS, S);
        entry.scratchCanvases.add(normTarget.canvas);
        resetScaledCtx(normTarget.ctx, normTarget.scale);
        const { ctx } = normTarget;
        ctx.fillStyle = "#8080ff";
        ctx.fillRect(0, 0, S, S);

        // Tighter FR-4 woven laminate micro-relief + ground-plane step (desktop >= 256px)
        if (auxS >= 256) {
          drawFr4MicroWeave(ctx, S, 12, "rgba(138, 138, 255, 0.24)");
        }
        drawBevelRectNormal(ctx, 18, 90, S - 36, S - 180, 16, 2.0);
        normStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!normTarget) return true;
      const { ctx } = normTarget;

      if (normStep === 1) {
        const traceChunk = auxS >= 256 ? 24 : 20;
        while (normTraceIdx < traces.length) {
          const end = Math.min(traces.length, normTraceIdx + traceChunk);
          drawBatchedBevelPolylinesNormal(ctx, traces, 3.2, 1.25, normTraceIdx, end);
          normTraceIdx = end;
          if (normTraceIdx < traces.length && nowMs() >= sliceDeadlineMs) return false;
        }
        normStep = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (normStep === 2) {
        drawBevelRectNormal(ctx, socX, socY, socSize, socSize, 28, 2.4);
        drawBevelRectNormal(ctx, mcuX, mcuY, mcuSize, mcuSize, 24, 2.2);
        drawBevelRectNormal(ctx, qwiicX, qwiicY, qwiicW, qwiicH, 22, 2.0);
        drawBevelRectNormal(ctx, matrixBoxX, matrixBoxY, matrixBoxW, matrixBoxH, 22, 2.0);

        // Batch all 0402 SMD passives & 104 LED matrix domes into 4 total stroke calls (vs 460)
        const smdRects: Array<readonly [number, number, number, number]> = smdPassives.map(
          (s) => [s.x - s.w * 0.5, s.y - s.h * 0.5, s.w, s.h] as const,
        );
        drawBatchedBevelRectsNormal(ctx, smdRects, 26, 1.35);

        if (auxS >= 256) {
          const ledRects: Array<readonly [number, number, number, number]> = [];
          for (let r = 0; r < matrixRows; r++) {
            const cy = matrixY0 + r * matrixPitchY;
            for (let c = 0; c < matrixCols; c++) {
              const cx = matrixX0 + c * matrixPitchX;
              ledRects.push([cx - 2.4, cy - 2.0, 4.8, 4.0]);
            }
          }
          drawBatchedBevelRectsNormal(ctx, ledRects, 24, 1.2);
        }

        const fidPads: PadSpec[] = fiducials.map(([fx, fy, fr]) => ({
          x: fx,
          y: fy,
          outerR: fr,
          drillR: 0,
          clearanceR: fr * 2.1,
        }));
        drawBatchedPadsNormal(ctx, fidPads, 0, fidPads.length, auxS < 256);
        normStep = 3;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      const normPadChunk = auxS >= 256 ? 32 : 28;
      while (normPadIdx < allPads.length) {
        const end = Math.min(allPads.length, normPadIdx + normPadChunk);
        drawBatchedPadsNormal(ctx, allPads, normPadIdx, end, auxS < 256);
        normPadIdx = end;
        if (normPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
      }

      entry.upgraded = true;
      commitBundleChannelUpgrade(entry, "norm", normTarget.canvas, true);
      normTarget = null;
      return true;
    };

    const cleanup = () => {
      colorTarget = null;
      roughTarget = null;
      metalTarget = null;
      normTarget = null;
    };

    return { paintColor, paintRough, paintMetal, paintNorm, cleanup };
  };

  let passes: ReturnType<typeof buildArduinoPasses> | null = null;
  const getPasses = () => {
    if (!passes) passes = buildArduinoPasses();
    return passes;
  };
  entry.cleanup = () => {
    passes?.cleanup();
    passes = null;
  };

  enqueueEntryJob(entry, `${cacheKey}:color`, 2.0, (sliceDeadlineMs) => {
    if (entry.disposed) return true;
    return getPasses().paintColor(sliceDeadlineMs);
  });
  enqueueEntryJob(entry, `${cacheKey}:rough`, 2.5, (sliceDeadlineMs) => {
    if (entry.disposed) return true;
    return getPasses().paintRough(sliceDeadlineMs);
  });
  enqueueEntryJob(entry, `${cacheKey}:metal`, 2.6, (sliceDeadlineMs) => {
    if (entry.disposed) return true;
    return getPasses().paintMetal(sliceDeadlineMs);
  });
  enqueueEntryJob(entry, `${cacheKey}:norm`, 2.7, (sliceDeadlineMs) => {
    if (entry.disposed) {
      passes?.cleanup();
      passes = null;
      return true;
    }
    const done = getPasses().paintNorm(sliceDeadlineMs);
    if (done) {
      passes?.cleanup();
      passes = null;
    }
    return done;
  });

  return wrapArduino(entry);
}

/** 2. Freenove 4WD Expansion Shield (1024x1024 albedo / 512x512 aux desktop; 256/128 mobile) — Zero-boot placeholder + <=4 ms resumable PBR */
function createShieldTextures(
  maxAnisotropy: number,
  tier: TextureTier,
): {
  shieldMap: THREE.CanvasTexture;
  shieldRoughness: THREE.CanvasTexture;
  shieldMetalness: THREE.CanvasTexture;
  shieldNormal: THREE.CanvasTexture;
} {
  const wrapShield = (entry: DeferredBundleEntry) => {
    const shieldMap = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.color, true, false, maxAnisotropy),
      entry.channelLiveTextures.color,
    );
    const shieldRoughness = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.rough, false, false, maxAnisotropy),
      entry.channelLiveTextures.rough,
    );
    const shieldMetalness = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.metal, false, false, maxAnisotropy),
      entry.channelLiveTextures.metal,
    );
    const shieldNormal = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.norm, false, false, maxAnisotropy),
      entry.channelLiveTextures.norm,
    );
    return { shieldMap, shieldRoughness, shieldMetalness, shieldNormal };
  };

  const cacheKey = `shield:${tier}`;
  const cached = canvasBundleCache.get(cacheKey);
  if (cached) {
    return wrapShield(cached);
  }

  const S = 1024;
  const colorS = resolveTierSize(tier, 1024, 256);
  const auxS = resolveTierSize(tier, 512, 128);

  // Instant hero-boot tiny placeholders (<0.05 ms CPU, zero Frame-1 mipmaps): midnight-navy Freenove shield base
  let colorPlaceholderCanvas: DrawCanvas;
  if (tier === "mobile") {
    colorPlaceholderCanvas = makeSolidPlaceholder(1, "#0b1929");
  } else {
    const colorPlaceholder = makeScaledCanvas(16, S);
    colorPlaceholder.ctx.fillStyle = "#0b1929";
    colorPlaceholder.ctx.fillRect(0, 0, S, S);
    colorPlaceholder.ctx.fillStyle = "#0f2238";
    colorPlaceholder.ctx.fillRect(204, 280, 616, 448);
    colorPlaceholder.ctx.fillRect(40, 268, 136, 440);
    colorPlaceholder.ctx.fillRect(848, 268, 136, 440);
    colorPlaceholderCanvas = colorPlaceholder.canvas;
  }

  const roughPlaceholder = makeSolidPlaceholder(1, gray(0.48));
  const metalPlaceholder = makeSolidPlaceholder(1, "rgb(10,10,10)");
  const normPlaceholder = makeSolidPlaceholder(1, "#8080ff");

  const entry: DeferredBundleEntry = {
    canvases: {
      color: colorPlaceholderCanvas,
      rough: roughPlaceholder,
      metal: metalPlaceholder,
      norm: normPlaceholder,
    },
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    channelLiveTextures: {
      color: new Set(),
      rough: new Set(),
      metal: new Set(),
      norm: new Set(),
    },
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasBundleCache.set(cacheKey, entry);

  const buildShieldPasses = () => {
    const mountingHoles: PadSpec[] = [
      { x: 64, y: 64, outerR: 28, drillR: 16, clearanceR: 33 },
      { x: 960, y: 64, outerR: 28, drillR: 16, clearanceR: 33 },
      { x: 64, y: 960, outerR: 28, drillR: 16, clearanceR: 33 },
      { x: 960, y: 960, outerR: 28, drillR: 16, clearanceR: 33 },
    ];

    // Top & bottom pass-through expansion headers
    const passThroughPads: PadSpec[] = [];
    for (let i = 0; i < 14; i++) {
      passThroughPads.push({
        x: 164 + i * 53.6,
        y: 72,
        outerR: 12.5,
        drillR: 5.8,
        clearanceR: 15.5,
      });
    }
    for (let i = 0; i < 12; i++) {
      passThroughPads.push({
        x: 192 + i * 58.0,
        y: 952,
        outerR: 12.5,
        drillR: 5.8,
        clearanceR: 15.5,
      });
    }

    // Motor terminal pads M1..M4 (2 heavy ENIG pads each)
    const motorBlocks = [
      { label: "M1", x: 88, y: 344 },
      { label: "M2", x: 88, y: 608 },
      { label: "M3", x: 936, y: 344 },
      { label: "M4", x: 936, y: 608 },
    ];
    const motorPads: PadSpec[] = [];
    for (const m of motorBlocks) {
      motorPads.push({ x: m.x, y: m.y - 32, outerR: 18.5, drillR: 8.8, clearanceR: 22 });
      motorPads.push({ x: m.x, y: m.y + 32, outerR: 18.5, drillR: 8.8, clearanceR: 22 });
    }

    // Servo header grid (3 rows: S / V / G x 8 channels: S0..S7)
    const servoPads: PadSpec[] = [];
    const gridX0 = 332;
    const gridY0 = 500;
    const pitchX = 52;
    const pitchY = 48;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 8; col++) {
        servoPads.push({
          x: gridX0 + col * pitchX,
          y: gridY0 + row * pitchY,
          outerR: 11.5,
          drillR: 5.0,
          clearanceR: 14.2,
        });
      }
    }

    // Auxiliary header pads (NC KILL / SONAR / 7.4V IN)
    const auxPads: PadSpec[] = [];
    for (let i = 0; i < 4; i++) {
      auxPads.push({ x: 264 + i * 38, y: 808, outerR: 11.2, drillR: 4.8, clearanceR: 14 });
      auxPads.push({ x: 636 + i * 38, y: 808, outerR: 11.2, drillR: 4.8, clearanceR: 14 });
    }
    // Rear NC KILL 2-pin & 7.4V IN 2-pin ENIG power pads
    const rearPowerPads: PadSpec[] = [
      { x: 146, y: 128, outerR: 14.5, drillR: 6.5, clearanceR: 18 },
      { x: 186, y: 128, outerR: 14.5, drillR: 6.5, clearanceR: 18 },
      { x: 822, y: 128, outerR: 15.5, drillR: 7.0, clearanceR: 19 },
      { x: 868, y: 128, outerR: 15.5, drillR: 7.0, clearanceR: 19 },
    ];

    // Scattered ENIG stitched thermal & ground-plane vias + 3x2 H-bridge heat-sink thermal arrays under U1/U2
    const viaPads: PadSpec[] = [
      { x: 224, y: 248, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 224, y: 444, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 224, y: 696, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 512, y: 274, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 512, y: 742, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 800, y: 248, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 800, y: 444, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 800, y: 696, outerR: 6.8, drillR: 2.8, clearanceR: 9.2 },
      { x: 420, y: 356, outerR: 6.2, drillR: 2.5, clearanceR: 8.6 },
      { x: 604, y: 356, outerR: 6.2, drillR: 2.5, clearanceR: 8.6 },
      { x: 420, y: 710, outerR: 6.2, drillR: 2.5, clearanceR: 8.6 },
      { x: 604, y: 710, outerR: 6.2, drillR: 2.5, clearanceR: 8.6 },
    ];
    for (const baseY of [336, 602]) {
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          viaPads.push({
            x: 584 + c * 40,
            y: baseY + r * 44,
            outerR: 6.4,
            drillR: 2.6,
            clearanceR: 8.8,
          });
        }
      }
    }

    // 0603 SMD decoupling capacitors & gate resistors along H-bridge and servo rails
    const shieldSmdPassives: SmdPassiveSpec[] = [
      { x: 278, y: 261, w: 26, h: 12, horizontal: true, kind: "cap", label: "C1" },
      { x: 332, y: 261, w: 26, h: 12, horizontal: true, kind: "cap", label: "C2" },
      { x: 386, y: 261, w: 26, h: 12, horizontal: true, kind: "res", label: "R1" },
      { x: 440, y: 261, w: 26, h: 12, horizontal: true, kind: "res", label: "R2" },
      { x: 582, y: 261, w: 26, h: 12, horizontal: true, kind: "cap", label: "C3" },
      { x: 636, y: 261, w: 26, h: 12, horizontal: true, kind: "cap", label: "C4" },
      { x: 690, y: 261, w: 26, h: 12, horizontal: true, kind: "res", label: "R3" },
      { x: 744, y: 261, w: 26, h: 12, horizontal: true, kind: "cap", label: "C5" },
      { x: 278, y: 875, w: 26, h: 12, horizontal: true, kind: "cap", label: "C6" },
      { x: 332, y: 875, w: 26, h: 12, horizontal: true, kind: "res", label: "R4" },
      { x: 690, y: 875, w: 26, h: 12, horizontal: true, kind: "cap", label: "C7" },
      { x: 744, y: 875, w: 26, h: 12, horizontal: true, kind: "res", label: "R5" },
    ];

    const shieldFiducials: ReadonlyArray<readonly [number, number, number]> = [
      [114, 214, 7.2],
      [910, 818, 7.2],
    ];

    // High-current ENIG copper-gold motor & 7.4V power bus traces
    const powerTraces: Polyline[] = [
      [[108, 312], [214, 312], [250, 348], [250, 424]],
      [[108, 376], [206, 376], [232, 402], [232, 464]],
      [[108, 576], [206, 576], [232, 550], [232, 496]],
      [[108, 640], [214, 640], [250, 604], [250, 532]],
      [[916, 312], [810, 312], [774, 348], [774, 424]],
      [[916, 376], [818, 376], [792, 402], [792, 464]],
      [[916, 576], [818, 576], [792, 550], [792, 496]],
      [[916, 640], [810, 640], [774, 604], [774, 532]],
      // 7.4V IN & NC KILL main power trunk routing
      [[868, 144], [868, 224], [824, 268], [774, 268]],
      [[822, 144], [822, 206], [786, 242], [652, 242]],
      [[146, 144], [146, 228], [190, 272], [268, 272]],
      [[186, 144], [186, 206], [220, 240], [344, 240]],
    ];

    // Gleaming ENIG copper-gold servo PWM & logic signal traces
    const signalTraces: Polyline[] = [];
    for (let col = 0; col < 8; col++) {
      const sx = gridX0 + col * pitchX;
      signalTraces.push([
        [sx, gridY0 - 12],
        [sx, 372],
        [sx - 36 + col * 8, 308],
        [sx - 36 + col * 8, 88],
      ]);
      signalTraces.push([
        [sx, gridY0 + pitchY * 2 + 12],
        [sx, 732],
        [sx, 936],
      ]);
    }
    // H-bridge logic control traces
    for (let i = 0; i < 6; i++) {
      const ty = 310 + i * 26;
      signalTraces.push([
        [512, ty],
        [598, ty],
        [624, ty + 20],
        [744, ty + 20],
      ]);
    }

    const allPads: PadSpec[] = [
      ...mountingHoles,
      ...passThroughPads,
      ...motorPads,
      ...servoPads,
      ...auxPads,
      ...rearPowerPads,
      ...viaPads,
    ];

    // Chunked 3-step silkscreen renderer (step 0: board/port frames, step 1: title & M1-M4/H-bridge legends, step 2: servo & aux labels)
    const drawSilkscreenStep = (
      ctx: DrawContext2D,
      step: number,
      primary: string,
      secondary: string,
    ) => {
      ctx.strokeStyle = primary;
      ctx.fillStyle = primary;

      if (step === 0) {
        // Crisp outer perimeter border + inner registration hairline
        ctx.lineWidth = 3.4;
        ctx.strokeRect(20, 20, S - 40, S - 40);
        ctx.lineWidth = 1.6;
        ctx.strokeRect(30, 30, S - 60, S - 60);

        // Header boxes
        ctx.lineWidth = 2.4;
        ctx.strokeRect(136, 44, 752, 56);
        ctx.strokeRect(164, 924, 696, 56);

        // Rear NC KILL & 7.4V IN silkscreen frames
        ctx.strokeStyle = primary;
        ctx.lineWidth = 2.6;
        ctx.strokeRect(118, 102, 98, 56);
        ctx.strokeRect(792, 102, 108, 56);

        // Motor channel frames
        ctx.lineWidth = 3.2;
        for (const m of motorBlocks) {
          const boxX = m.x < S / 2 ? 40 : 888;
          ctx.strokeRect(boxX, m.y - 68, 96, 136);
        }

        // H-Bridge U1/U2 & Buck Inductor L1 220 silkscreen footprints + Pin-1 corner triangles
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 2.0;
        ctx.strokeRect(540, 294, 168, 128);
        ctx.strokeRect(540, 560, 168, 128);
        ctx.strokeRect(390, 650, 96, 96);

        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.moveTo(546, 300);
        ctx.lineTo(560, 300);
        ctx.lineTo(546, 314);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(546, 566);
        ctx.lineTo(560, 566);
        ctx.lineTo(546, 580);
        ctx.closePath();
        ctx.fill();

        // Servo header grid & auxiliary port frames
        ctx.strokeStyle = primary;
        ctx.lineWidth = 3.0;
        ctx.strokeRect(260, 412, 504, 240);
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(236, 772, 176, 72);
        ctx.strokeRect(608, 772, 176, 72);
        return;
      }

      if (step === 1) {
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = primary;
        ctx.font = '800 22px "Consolas", "Courier New", monospace';
        ctx.fillText("NC KILL", 167, 184);
        ctx.fillText("7.4V IN", 846, 184);

        // Main title branding aligned with Archivo industrial display typography
        ctx.fillStyle = primary;
        ctx.font = '800 38px "Archivo", "Segoe UI", system-ui, sans-serif';
        ctx.fillText("FREENOVE 4WD // REV 4.0", S / 2, 204);

        ctx.fillStyle = secondary;
        ctx.font = '700 20px "Consolas", "Courier New", monospace';
        ctx.fillText("EXPANSION SHIELD · M1–M4 H-BRIDGE & SERVO BUS", S / 2, 236);

        for (const m of motorBlocks) {
          const isLeft = m.x < S / 2;
          ctx.fillStyle = primary;
          ctx.font = '800 32px "Consolas", "Courier New", monospace';
          ctx.textAlign = isLeft ? "left" : "right";
          ctx.fillText(m.label, isLeft ? 152 : 872, m.y + 10);

          ctx.fillStyle = secondary;
          ctx.font = '700 22px "Consolas", "Courier New", monospace';
          ctx.fillText("+", isLeft ? 152 : 872, m.y - 24);
          ctx.fillText("-", isLeft ? 152 : 872, m.y + 42);
        }

        ctx.fillStyle = secondary;
        ctx.textAlign = "center";
        ctx.font = '700 18px "Consolas", "Courier New", monospace';
        ctx.fillText("U1 · H-BRIDGE", 624, 284);
        ctx.fillText("U2 · H-BRIDGE", 624, 712);
        ctx.fillText("L1 · 220", 438, 640);
        return;
      }

      // Step 2: SMD designators (desktop >=512 only), Servo S0-S7 rail labels, status LEDs & aux port legends
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      if (colorS >= 512) {
        ctx.fillStyle = secondary;
        ctx.font = '700 11px "Consolas", "Courier New", monospace';
        for (const s of shieldSmdPassives) {
          if (!s.label) continue;
          const labelY = s.y < 500 ? s.y + 19 : s.y - 10;
          ctx.fillText(s.label, s.x, labelY);
        }
      }

      ctx.fillStyle = primary;
      ctx.font = '800 22px "Consolas", "Courier New", monospace';
      ctx.fillText("SERVO PWM RAIL · S0–S7", S / 2, 446);

      ctx.fillStyle = secondary;
      ctx.font = '800 20px "Consolas", "Courier New", monospace';
      for (let col = 0; col < 8; col++) {
        ctx.fillText(`S${col}`, gridX0 + col * pitchX, 476);
      }
      const rowLabels = ["S", "V", "G"];
      for (let row = 0; row < 3; row++) {
        ctx.fillText(rowLabels[row], 288, gridY0 + row * pitchY + 8);
      }

      ctx.fillStyle = primary;
      ctx.font = '800 18px "Consolas", "Courier New", monospace';
      ctx.fillText("PWR   TX", 458, 146);

      ctx.fillStyle = primary;
      ctx.font = '800 20px "Consolas", "Courier New", monospace';
      ctx.fillText("LED / IR · SONAR", 324, 758);
      ctx.fillText("7.4V IN · I2C", 696, 758);
    };

    let colorTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let colorStep = 0;
    let colorPadIdx = 0;

    // --- ALBEDO (sRGB): Resumable <=4 ms pipeline for midnight-navy mask, ENIG traces/pads & chunked silkscreen ---
    const paintColor = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      if (colorStep === 0) {
        colorTarget = makeScaledCanvas(colorS, S);
        entry.scratchCanvases.add(colorTarget.canvas);
        resetScaledCtx(colorTarget.ctx, colorTarget.scale);
        const { ctx } = colorTarget;
        ctx.fillStyle = "#0b1929";
        ctx.fillRect(0, 0, S, S);

        ctx.fillStyle = "#0f2238";
        ctx.fillRect(204, 280, 616, 448);
        ctx.fillRect(40, 268, 136, 440);
        ctx.fillRect(848, 268, 136, 440);

        if (colorS >= 512) {
          drawFr4MicroWeave(ctx, S, 32, "rgba(26, 48, 76, 0.24)");
        }

        ctx.strokeStyle = "rgba(176, 136, 52, 0.42)";
        ctx.lineWidth = 2.4;
        ctx.strokeRect(204, 280, 616, 448);

        ctx.strokeStyle = "#9e782a";
        ctx.lineWidth = 4.0;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        strokePolylinesBatch(ctx, signalTraces);
        if (colorS >= 512) {
          ctx.strokeStyle = "rgba(232, 198, 114, 0.36)";
          ctx.lineWidth = 1.4;
          strokePolylinesBatch(ctx, signalTraces);
        }

        ctx.strokeStyle = "#cca85e";
        ctx.lineWidth = 8.6;
        strokePolylinesBatch(ctx, powerTraces);
        if (colorS >= 512) {
          ctx.strokeStyle = "rgba(248, 224, 156, 0.52)";
          ctx.lineWidth = 2.6;
          strokePolylinesBatch(ctx, powerTraces);
        }

        for (const s of shieldSmdPassives) drawSmdPassiveColor(ctx, s);
        for (const [fx, fy, fr] of shieldFiducials) {
          drawFiducialColor(ctx, fx, fy, fr, "#060e18");
        }

        colorStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!colorTarget) return true;
      const { ctx } = colorTarget;

      if (colorStep === 1) {
        if (colorPadIdx === 0) {
          drawThermalReliefSpokes(ctx, mountingHoles, "#c69936", 5.2, 6.0);
        }
        const padChunk = colorS >= 512 ? 48 : 36;
        while (colorPadIdx < allPads.length) {
          const end = Math.min(allPads.length, colorPadIdx + padChunk);
          drawBatchedPadsColor(ctx, allPads, colorPadIdx, end, "#040a12", "#060e18", colorS < 512);
          colorPadIdx = end;
          if (colorPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
        }
        colorStep = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      while (colorStep >= 2 && colorStep <= 4) {
        drawSilkscreenStep(ctx, colorStep - 2, "#ffffff", "#dce7f4");
        colorStep++;
        if (colorStep <= 4 && nowMs() >= sliceDeadlineMs) return false;
      }

      commitBundleChannelUpgrade(entry, "color", colorTarget.canvas, true);
      colorTarget = null;
      return true;
    };

    // --- ROUGHNESS (linear: glossy ENIG copper-gold traces 0.14..0.22 vs satin midnight-navy mask 0.48) ---
    let roughTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let roughStep = 0;
    let roughPadIdx = 0;

    const paintRough = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      const baseMask = gray(0.48);
      const pourMask = gray(0.4);
      const sigTraceRough = gray(0.22);
      const pwrTraceRough = gray(0.15);
      const silkRough = gray(0.78);
      const padRough = gray(0.13);
      const smdBodyRough = gray(0.48);
      const drillRough = gray(0.9);

      if (roughStep === 0) {
        roughTarget = makeScaledCanvas(auxS, S);
        entry.scratchCanvases.add(roughTarget.canvas);
        resetScaledCtx(roughTarget.ctx, roughTarget.scale);
        const { ctx } = roughTarget;

        ctx.fillStyle = baseMask;
        ctx.fillRect(0, 0, S, S);
        ctx.fillStyle = pourMask;
        ctx.fillRect(204, 280, 616, 448);
        ctx.fillRect(40, 268, 136, 440);
        ctx.fillRect(848, 268, 136, 440);

        ctx.strokeStyle = sigTraceRough;
        ctx.lineWidth = 4.4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        strokePolylinesBatch(ctx, signalTraces);

        ctx.strokeStyle = pwrTraceRough;
        ctx.lineWidth = 9.2;
        strokePolylinesBatch(ctx, powerTraces);

        roughStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!roughTarget) return true;
      const { ctx } = roughTarget;

      if (roughStep === 1) {
        if (roughPadIdx === 0) {
          for (const s of shieldSmdPassives) drawSmdPassiveMask(ctx, s, padRough, smdBodyRough);
          ctx.fillStyle = padRough;
          ctx.beginPath();
          for (const [fx, fy, fr] of shieldFiducials) {
            ctx.moveTo(fx + fr, fy);
            ctx.arc(fx, fy, fr, 0, Math.PI * 2);
          }
          ctx.fill();
          drawThermalReliefSpokes(ctx, mountingHoles, padRough, 5.2, 6.0);
        }
        const padChunk = auxS >= 256 ? 48 : 36;
        while (roughPadIdx < allPads.length) {
          const end = Math.min(allPads.length, roughPadIdx + padChunk);
          drawBatchedPadsRoughness(ctx, allPads, roughPadIdx, end, padRough, drillRough);
          roughPadIdx = end;
          if (roughPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
        }

        roughStep = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      // Skip sub-pixel text rasterization on mobile 128px roughness map while preserving full desktop silkscreen relief
      const roughSilkMaxStep = auxS >= 256 ? 4 : 2;
      while (roughStep >= 2 && roughStep <= roughSilkMaxStep) {
        drawSilkscreenStep(ctx, roughStep - 2, silkRough, silkRough);
        roughStep++;
        if (roughStep <= roughSilkMaxStep && nowMs() >= sliceDeadlineMs) return false;
      }

      commitBundleChannelUpgrade(entry, "rough", roughTarget.canvas, true);
      roughTarget = null;
      return true;
    };

    // --- METALNESS (linear: 242 ENIG gold traces & pads vs 8 dielectric midnight solder mask & silkscreen) ---
    let metalTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let metalStep = 0;
    let metalPadIdx = 0;

    const paintMetal = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      const dielectric = "rgb(8,8,8)";
      const sigMetal = "rgb(218,218,218)";
      const enigMetal = "rgb(242,242,242)";

      if (metalStep === 0) {
        metalTarget = makeScaledCanvas(auxS, S);
        entry.scratchCanvases.add(metalTarget.canvas);
        resetScaledCtx(metalTarget.ctx, metalTarget.scale);
        const { ctx } = metalTarget;

        ctx.fillStyle = dielectric;
        ctx.fillRect(0, 0, S, S);
        ctx.strokeStyle = sigMetal;
        ctx.lineWidth = 2.4;
        ctx.strokeRect(204, 280, 616, 448);

        ctx.strokeStyle = sigMetal;
        ctx.lineWidth = 4.4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        strokePolylinesBatch(ctx, signalTraces);

        ctx.strokeStyle = enigMetal;
        ctx.lineWidth = 9.2;
        strokePolylinesBatch(ctx, powerTraces);

        metalStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!metalTarget) return true;
      const { ctx } = metalTarget;

      if (metalStep === 1) {
        if (metalPadIdx === 0) {
          for (const s of shieldSmdPassives) drawSmdPassiveMask(ctx, s, enigMetal, dielectric);
          ctx.fillStyle = enigMetal;
          ctx.beginPath();
          for (const [fx, fy, fr] of shieldFiducials) {
            ctx.moveTo(fx + fr, fy);
            ctx.arc(fx, fy, fr, 0, Math.PI * 2);
          }
          ctx.fill();
          drawThermalReliefSpokes(ctx, mountingHoles, enigMetal, 5.2, 6.0);
        }
        const padChunk = auxS >= 256 ? 48 : 36;
        while (metalPadIdx < allPads.length) {
          const end = Math.min(allPads.length, metalPadIdx + padChunk);
          drawBatchedPadsRoughness(ctx, allPads, metalPadIdx, end, enigMetal, dielectric);
          metalPadIdx = end;
          if (metalPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
        }

        metalStep = 2;
      }

      commitBundleChannelUpgrade(entry, "metal", metalTarget.canvas, true);
      metalTarget = null;
      return true;
    };

    // --- NORMAL (linear: crisp raised ENIG copper traces, pours, batched SMD passives & pads) ---
    let normTarget: ReturnType<typeof makeScaledCanvas> | null = null;
    let normStep = 0;
    let normTraceIdx = 0;
    let normPadIdx = 0;

    const paintNorm = (sliceDeadlineMs: number): boolean => {
      if (entry.disposed) return true;
      if (normStep === 0) {
        normTarget = makeScaledCanvas(auxS, S);
        entry.scratchCanvases.add(normTarget.canvas);
        resetScaledCtx(normTarget.ctx, normTarget.scale);
        const { ctx } = normTarget;
        ctx.fillStyle = "#8080ff";
        ctx.fillRect(0, 0, S, S);

        if (auxS >= 256) {
          drawFr4MicroWeave(ctx, S, 32, "rgba(134, 134, 255, 0.22)");
        }
        drawBevelRectNormal(ctx, 204, 280, 616, 448, 15, 3.2);
        drawBevelRectNormal(ctx, 40, 268, 136, 440, 15, 3.0);
        drawBevelRectNormal(ctx, 848, 268, 136, 440, 15, 3.0);
        normStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!normTarget) return true;
      const { ctx } = normTarget;

      if (normStep === 1) {
        const traceChunk = auxS >= 256 ? 24 : 20;
        while (normTraceIdx < signalTraces.length) {
          const end = Math.min(signalTraces.length, normTraceIdx + traceChunk);
          drawBatchedBevelPolylinesNormal(ctx, signalTraces, 4.6, 1.65, normTraceIdx, end);
          normTraceIdx = end;
          if (normTraceIdx < signalTraces.length && nowMs() >= sliceDeadlineMs) return false;
        }
        drawBatchedBevelPolylinesNormal(ctx, powerTraces, 9.2, 2.2);
        normStep = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (normStep === 2) {
        for (const m of motorBlocks) {
          const boxX = m.x < S / 2 ? 40 : 888;
          drawBevelRectNormal(ctx, boxX, m.y - 68, 96, 136, 22, 3.2);
        }
        drawBevelRectNormal(ctx, 260, 412, 504, 240, 20, 3.2);
        drawBevelRectNormal(ctx, 236, 772, 176, 72, 18, 2.8);
        drawBevelRectNormal(ctx, 608, 772, 176, 72, 18, 2.8);
        drawBevelRectNormal(ctx, 118, 102, 98, 56, 18, 2.8);
        drawBevelRectNormal(ctx, 792, 102, 108, 56, 18, 2.8);

        const smdRects: Array<readonly [number, number, number, number]> = shieldSmdPassives.map(
          (s) => [s.x - s.w * 0.5, s.y - s.h * 0.5, s.w, s.h] as const,
        );
        drawBatchedBevelRectsNormal(ctx, smdRects, 24, 2.2);

        const fidPads: PadSpec[] = shieldFiducials.map(([fx, fy, fr]) => ({
          x: fx,
          y: fy,
          outerR: fr,
          drillR: 0,
          clearanceR: fr * 2.1,
        }));
        drawBatchedPadsNormal(ctx, fidPads, 0, fidPads.length, auxS < 256);
        normStep = 3;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      const normPadChunk = auxS >= 256 ? 48 : 36;
      while (normPadIdx < allPads.length) {
        const end = Math.min(allPads.length, normPadIdx + normPadChunk);
        drawBatchedPadsNormal(ctx, allPads, normPadIdx, end, auxS < 256);
        normPadIdx = end;
        if (normPadIdx < allPads.length && nowMs() >= sliceDeadlineMs) return false;
      }

      entry.upgraded = true;
      commitBundleChannelUpgrade(entry, "norm", normTarget.canvas, true);
      normTarget = null;
      return true;
    };

    const cleanup = () => {
      colorTarget = null;
      roughTarget = null;
      metalTarget = null;
      normTarget = null;
    };

    return { paintColor, paintRough, paintMetal, paintNorm, cleanup };
  };

  let passes: ReturnType<typeof buildShieldPasses> | null = null;
  const getPasses = () => {
    if (!passes) passes = buildShieldPasses();
    return passes;
  };
  entry.cleanup = () => {
    passes?.cleanup();
    passes = null;
  };

  // On mobile cold boot, the expansion shield sits underneath the opaque black acrylic upper deck until Ch. 3 Disassemble
  const shieldScope: "primary" | "secondary" = tier === "mobile" ? "secondary" : "primary";

  enqueueEntryJob(
    entry,
    `${cacheKey}:color`,
    4.0,
    (sliceDeadlineMs) => {
      if (entry.disposed) return true;
      return getPasses().paintColor(sliceDeadlineMs);
    },
    shieldScope,
  );
  enqueueEntryJob(
    entry,
    `${cacheKey}:rough`,
    4.2,
    (sliceDeadlineMs) => {
      if (entry.disposed) return true;
      return getPasses().paintRough(sliceDeadlineMs);
    },
    shieldScope,
  );
  enqueueEntryJob(
    entry,
    `${cacheKey}:metal`,
    4.3,
    (sliceDeadlineMs) => {
      if (entry.disposed) return true;
      return getPasses().paintMetal(sliceDeadlineMs);
    },
    shieldScope,
  );
  enqueueEntryJob(
    entry,
    `${cacheKey}:norm`,
    4.4,
    (sliceDeadlineMs) => {
      if (entry.disposed) {
        passes?.cleanup();
        passes = null;
        return true;
      }
      const done = getPasses().paintNorm(sliceDeadlineMs);
      if (done) {
        passes?.cleanup();
        passes = null;
      }
      return done;
    },
    shieldScope,
  );

  return wrapShield(entry);
}

/** 3a. Stowed Folded 14x14" Woven Canary-Yellow Fire Blanket — Authentic 2x2 Diagonal Twill Weave (256x256 desktop / 128x128 mobile tile x3 repeat; zero boot loops, <=4 ms chunked slices) */
function createFoldedBlanketTextures(
  maxAnisotropy: number,
  tier: TextureTier,
): {
  foldedBlanketMap: THREE.CanvasTexture;
  foldedBlanketRoughness: THREE.CanvasTexture;
  foldedBlanketNormal: THREE.CanvasTexture;
} {
  const wrapFolded = (entry: DeferredBundleEntry) => {
    const foldedBlanketMap = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.color, true, true, maxAnisotropy),
      entry.channelLiveTextures.color,
    );
    const foldedBlanketRoughness = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.rough, false, true, maxAnisotropy),
      entry.channelLiveTextures.rough,
    );
    const foldedBlanketNormal = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.norm, false, true, maxAnisotropy),
      entry.channelLiveTextures.norm,
    );
    foldedBlanketMap.repeat.set(3, 3);
    foldedBlanketRoughness.repeat.set(3, 3);
    foldedBlanketNormal.repeat.set(3, 3);
    foldedBlanketMap.needsUpdate = true;
    foldedBlanketRoughness.needsUpdate = true;
    foldedBlanketNormal.needsUpdate = true;
    return { foldedBlanketMap, foldedBlanketRoughness, foldedBlanketNormal };
  };

  const cacheKey = `folded-blanket:${tier}`;
  const cached = canvasBundleCache.get(cacheKey);
  if (cached) {
    return wrapFolded(cached);
  }

  // Instant hero-boot tiny 1x1 safety canary-yellow placeholders (<0.05 ms CPU, zero pixel loops, zero Frame-1 mipmaps)
  const entry: DeferredBundleEntry = {
    canvases: {
      color: makeSolidPlaceholder(1, "#F6DF34"),
      rough: makeSolidPlaceholder(1, gray(0.90)),
      norm: makeSolidPlaceholder(1, "#8080ff"),
    },
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    channelLiveTextures: {
      color: new Set(),
      rough: new Set(),
      norm: new Set(),
    },
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasBundleCache.set(cacheKey, entry);

  // Seamless 256x256 desktop / 128x128 mobile 2x2 broken herringbone twill tile (repeated 3x3 on GPU = 48 crisp yarn crossings)
  const FS = resolveTierSize(tier, 256, 128);
  const fsMask = FS - 1;
  const twillRepeats = 4; // 4 full 2x2 twill cycles = 16 yarns/tile (2 seamless 8-yarn herringbone chevron half-wales; 32 px/yarn desktop, 8 px/yarn mobile)
  const yarnBlocks = twillRepeats * 4;

  interface FoldedTwillState {
    colorTarget: ReturnType<typeof createScratchCanvas> | null;
    roughTarget: ReturnType<typeof createScratchCanvas> | null;
    normTarget: ReturnType<typeof createScratchCanvas> | null;
    fcImg: ImageData | null;
    frImg: ImageData | null;
    fnImg: ImageData | null;
    fc32: Uint32Array | null;
    fr32: Uint32Array | null;
    fn32: Uint32Array | null;
    warpTone: Float32Array;
    weftTone: Float32Array;
    cosWarpPhase: Float32Array;
    sinWarpPhase: Float32Array;
    cosWeftPhase: Float32Array;
    sinWeftPhase: Float32Array;
    blkIdx: Uint8Array;
    crossProfile: Float32Array;
    floatRiseArch: Float32Array;
    floatFallArch: Float32Array;
    filamentRipple: Float32Array;
    sin4: Float32Array;
    cos4: Float32Array;
    pow086Lut: Float32Array;
    albedoPack32Lut: Uint32Array;
    albedoR: Uint8Array;
    albedoG: Uint8Array;
    albedoB: Uint8Array;
    roughByteLut: Uint8Array;
    roughPack32Lut: Uint32Array;
    foldedHeight: Float32Array;
    heightRow: number;
    sobelRow: number;
  }

  let state: FoldedTwillState | null = null;
  entry.cleanup = () => {
    if (state) {
      releaseScratchF32(state.foldedHeight);
      releaseScratchImageData(state.fcImg);
      releaseScratchImageData(state.frImg);
      releaseScratchImageData(state.fnImg);
      state = null;
    }
  };

  // Stage 1 (priority 3.2): Resumable 2x2 herringbone E-glass twill LUTs & split scratch allocation (<=3.0 ms / <=2.2 ms mobile)
  let initStage = 0;
  enqueueEntryJob(entry, `${cacheKey}:init`, 3.2, (sliceDeadlineMs) => {
    if (entry.disposed) return true;

    if (initStage === 0) {
      const colorTarget = createScratchCanvas(FS, FS, { willReadFrequently: true });
      entry.scratchCanvases.add(colorTarget.canvas);
      const fcImg = acquireScratchImageData(colorTarget.ctx, FS, FS);

      state = {
        colorTarget,
        roughTarget: null,
        normTarget: null,
        fcImg,
        frImg: null,
        fnImg: null,
        fc32: IS_LITTLE_ENDIAN ? new Uint32Array(fcImg.data.buffer) : null,
        fr32: null,
        fn32: null,
        warpTone: new Float32Array(yarnBlocks),
        weftTone: new Float32Array(yarnBlocks),
        cosWarpPhase: new Float32Array(yarnBlocks),
        sinWarpPhase: new Float32Array(yarnBlocks),
        cosWeftPhase: new Float32Array(yarnBlocks),
        sinWeftPhase: new Float32Array(yarnBlocks),
        blkIdx: new Uint8Array(FS),
        crossProfile: new Float32Array(FS),
        floatRiseArch: new Float32Array(FS),
        floatFallArch: new Float32Array(FS),
        filamentRipple: new Float32Array(FS),
        sin4: new Float32Array(FS),
        cos4: new Float32Array(FS),
        pow086Lut: EMPTY_F32,
        albedoPack32Lut: new Uint32Array(0),
        albedoR: EMPTY_U8,
        albedoG: EMPTY_U8,
        albedoB: EMPTY_U8,
        roughByteLut: EMPTY_U8,
        roughPack32Lut: new Uint32Array(0),
        foldedHeight: acquireScratchF32(FS * FS),
        heightRow: 0,
        sobelRow: 0,
      };
      initStage = 1;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (!state) return true;
    const st = state;

    if (initStage === 1) {
      const roughTarget = createScratchCanvas(FS, FS, { willReadFrequently: true });
      entry.scratchCanvases.add(roughTarget.canvas);
      const frImg = acquireScratchImageData(roughTarget.ctx, FS, FS);
      st.roughTarget = roughTarget;
      st.frImg = frImg;
      st.fr32 = IS_LITTLE_ENDIAN ? new Uint32Array(frImg.data.buffer) : null;
      initStage = 2;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (initStage === 2) {
      const normTarget = createScratchCanvas(FS, FS, { willReadFrequently: true });
      entry.scratchCanvases.add(normTarget.canvas);
      const fnImg = acquireScratchImageData(normTarget.ctx, FS, FS);
      st.normTarget = normTarget;
      st.fnImg = fnImg;
      st.fn32 = IS_LITTLE_ENDIAN ? new Uint32Array(fnImg.data.buffer) : null;
      initStage = 3;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    const randSlub = createSeededRandom(20260724);
    for (let i = 0; i < yarnBlocks; i++) {
      st.warpTone[i] = (randSlub() - 0.5) * 0.056;
      st.weftTone[i] = (randSlub() - 0.5) * 0.056;
      const wp = randSlub() * Math.PI * 2;
      const fp = randSlub() * Math.PI * 2;
      st.cosWarpPhase[i] = Math.cos(wp);
      st.sinWarpPhase[i] = Math.sin(wp);
      st.cosWeftPhase[i] = Math.cos(fp);
      st.sinWeftPhase[i] = Math.sin(fp);
    }

    // Band-limited spun-glass filament harmonics (<=0.25 cycles/px on 512 desktop & 128 mobile -> zero Nyquist moire)
    const pxPerYarn = FS / yarnBlocks;
    const filamentCycles = pxPerYarn >= 32 ? 5 : pxPerYarn >= 16 ? 3 : 2;
    for (let i = 0; i < FS; i++) {
      const norm = i / FS;
      const g = norm * yarnBlocks;
      const fl = Math.floor(g);
      const local = g - fl;
      st.blkIdx[i] = fl % yarnBlocks;

      // Crisp dry E-glass roving cross-section: plump shoulder crown + twin-ply split + band-limited mineral filaments
      const sinPi = Math.max(0, Math.sin(Math.PI * local));
      const ribbonEdge = Math.pow(sinPi, 0.34);
      const twinPly = 0.81 + 0.19 * Math.pow(Math.abs(Math.sin(Math.PI * 2 * local)), 0.36);
      const microFilament = 0.905 + 0.095 * Math.sin(local * Math.PI * 2 * filamentCycles);
      st.crossProfile[i] = ribbonEdge * twinPly * microFilament;

      // 2-yarn continuous twill float arch: crisp over-under crossover tuck for unmistakable 45-deg herringbone ribs
      const uRise = local * 0.5;
      const uFall = 0.5 + local * 0.5;
      st.floatRiseArch[i] = 0.09 + 0.91 * Math.pow(Math.sin(Math.PI * uRise), 0.44);
      st.floatFallArch[i] = 0.09 + 0.91 * Math.pow(Math.sin(Math.PI * uFall), 0.44);

      st.filamentRipple[i] = (microFilament - 0.905) * 1.15;
      const ang4 = norm * Math.PI * 8;
      st.sin4[i] = Math.sin(ang4);
      st.cos4[i] = Math.cos(ang4);
    }

    const staticLuts = getFoldedTwillLuts();
    st.pow086Lut = staticLuts.pow086Lut;
    st.albedoPack32Lut = staticLuts.albedoPack32Lut;
    st.albedoR = staticLuts.albedoR;
    st.albedoG = staticLuts.albedoG;
    st.albedoB = staticLuts.albedoB;
    st.roughByteLut = staticLuts.roughByteLut;
    st.roughPack32Lut = staticLuts.roughPack32Lut;
    return true;
  });

  // Stage 2 (priority 3.3): Resumable 8-row band 2x2 broken herringbone twill heightfield (yields strictly <=3.0 ms / <=2.2 ms mobile)
  enqueueEntryJob(entry, `${cacheKey}:height`, 3.3, (sliceDeadlineMs) => {
    if (entry.disposed || !state) return true;
    const st = state;
    const {
      blkIdx,
      crossProfile,
      floatRiseArch,
      floatFallArch,
      sin4,
      cos4,
      cosWarpPhase,
      sinWarpPhase,
      cosWeftPhase,
      sinWeftPhase,
      foldedHeight,
    } = st;

    while (st.heightRow < FS) {
      const bandEnd = Math.min(FS, st.heightRow + 8);
      for (let y = st.heightRow; y < bandEnd; y++) {
        const row = blkIdx[y];
        const rowOff = y * FS;
        const wCrossY = crossProfile[y];
        const invCrossY = 1.0 - wCrossY;
        const riseY = floatRiseArch[y];
        const fallY = floatFallArch[y];
        const s4v = sin4[y];
        const c4v = cos4[y];
        const cosWeftP = cosWeftPhase[row];
        const sinWeftP = sinWeftPhase[row];

        for (let x = 0; x < FS; x++) {
          const col = blkIdx[x];
          const wCrossX = crossProfile[x];
          // Seamless 2x2 broken herringbone twill: 8-yarn forward diagonal + 8-yarn reversed diagonal with clean opposite-parity spine
          const inRev = (col & 8) !== 0;
          const phase = inRev ? ((7 - (col & 7)) + row + 2) & 3 : (col + row) & 3;
          let yarnH: number;
          if (phase < 2) {
            const alongArch = phase === 0 ? riseY : fallY;
            const slub = (s4v * cosWarpPhase[col] + c4v * sinWarpPhase[col]) * 0.024;
            const underWeft = wCrossY * 0.19;
            const active = wCrossX * alongArch + slub;
            yarnH = active > underWeft ? active : underWeft;
          } else {
            const weftRising = inRev ? phase === 3 : phase === 2;
            const alongArch = weftRising ? floatRiseArch[x] : floatFallArch[x];
            const slub = (sin4[x] * cosWeftP + cos4[x] * sinWeftP) * 0.024;
            const underWarp = wCrossX * 0.19;
            const active = wCrossY * alongArch + slub;
            yarnH = active > underWarp ? active : underWarp;
          }
          // Tactile 4-way interstitial pin-pore depth between crossing E-glass rovings
          yarnH -= (1.0 - wCrossX) * invCrossY * 0.19;
          foldedHeight[rowOff + x] = yarnH < 0 ? 0 : yarnH > 1 ? 1 : yarnH;
        }
      }
      st.heightRow = bandEnd;
      if (st.heightRow < FS && nowMs() >= sliceDeadlineMs) {
        return false;
      }
    }
    return true;
  });

  // Stage 3 (priority 3.4): Resumable 2/4-row band LUT albedo + roughness + 3x3 Sobel normal synthesis (yields strictly <=3.0 ms / <=2.2 ms mobile)
  enqueueEntryJob(entry, `${cacheKey}:sobel`, 3.4, (sliceDeadlineMs) => {
    if (entry.disposed || !state) return true;
    const st = state;
    const { fcImg, frImg, fnImg } = st;
    if (!fcImg || !frImg || !fnImg) return true;
    const fcData = fcImg.data;
    const frData = frImg.data;
    const fnData = fnImg.data;
    const {
      fc32,
      fr32,
      fn32,
      blkIdx,
      sin4,
      cos4,
      warpTone,
      weftTone,
      cosWarpPhase,
      sinWarpPhase,
      cosWeftPhase,
      sinWeftPhase,
      filamentRipple,
      pow086Lut,
      albedoPack32Lut,
      albedoR,
      albedoG,
      albedoB,
      roughByteLut,
      roughPack32Lut,
      foldedHeight,
    } = st;

    const fStrength = FS >= 512 ? 7.6 : FS >= 256 ? 5.8 : 4.2;
    const sobelBand = FS >= 512 ? 2 : 8;

    while (st.sobelRow < FS) {
      const bandEnd = Math.min(FS, st.sobelRow + sobelBand);
      for (let y = st.sobelRow; y < bandEnd; y++) {
        const prevOff = ((y - 1) & fsMask) * FS;
        const nextOff = ((y + 1) & fsMask) * FS;
        const rowOff = y * FS;
        const row = blkIdx[y];
        const s4v = sin4[y];
        const c4v = cos4[y];
        const wTone = weftTone[row];
        const cosWeftP = cosWeftPhase[row];
        const sinWeftP = sinWeftPhase[row];
        const filY = filamentRipple[y];

        for (let x = 0; x < FS; x++) {
          const xPrev = (x - 1) & fsMask;
          const xNext = (x + 1) & fsMask;
          const pIdx = rowOff + x;
          const col = blkIdx[x];
          const hVal = foldedHeight[pIdx];
          const inRev = (col & 8) !== 0;
          const phase = inRev ? ((7 - (col & 7)) + row + 2) & 3 : (col + row) & 3;
          const isWarp = phase < 2;
          const filRip = isWarp ? filamentRipple[x] : filY;
          // Crisp directional fiber-sheen shift between forward & reversed herringbone chevron wales
          const waleSheen = inRev ? 0.024 : -0.024;
          const toneBias = isWarp
            ? warpTone[col] + (s4v * cosWarpPhase[col] + c4v * sinWarpPhase[col]) * 0.014 + filRip + 0.046 + waleSheen
            : wTone + (sin4[x] * cosWeftP + cos4[x] * sinWeftP) * 0.014 + filRip - 0.044 - waleSheen;

          let toneT = pow086Lut[(hVal * 1023 + 0.5) | 0] + toneBias;
          if (toneT < 0) toneT = 0;
          else if (toneT > 1) toneT = 1;
          const toneIdx = (toneT * 1023 + 0.5) | 0;

          let rIn = hVal + filRip * 0.6;
          if (rIn < 0) rIn = 0;
          else if (rIn > 1) rIn = 1;
          const rIdx = (rIn * 1023 + 0.5) | 0;

          // Seamless periodic 3x3 Sobel tangent-space normal for crisp 2x2 herringbone E-glass ribs
          const hTL = foldedHeight[prevOff + xPrev];
          const hTC = foldedHeight[prevOff + x];
          const hTR = foldedHeight[prevOff + xNext];
          const hML = foldedHeight[rowOff + xPrev];
          const hMR = foldedHeight[rowOff + xNext];
          const hBL = foldedHeight[nextOff + xPrev];
          const hBC = foldedHeight[nextOff + x];
          const hBR = foldedHeight[nextOff + xNext];

          const dhdx = (hTR + 2 * hMR + hBR - (hTL + 2 * hML + hBL)) * 0.125;
          const dhdy = (hBL + 2 * hBC + hBR - (hTL + 2 * hTC + hTR)) * 0.125;
          const nx = -dhdx * fStrength;
          const ny = dhdy * fStrength;
          const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
          const nR = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
          const nG = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
          const nB = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;

          if (fc32 && fr32 && fn32) {
            fc32[pIdx] = albedoPack32Lut[toneIdx];
            fr32[pIdx] = roughPack32Lut[rIdx];
            fn32[pIdx] = (0xff000000 | (nB << 16) | (nG << 8) | nR) >>> 0;
          } else {
            const idx = pIdx * 4;
            fcData[idx] = albedoR[toneIdx];
            fcData[idx + 1] = albedoG[toneIdx];
            fcData[idx + 2] = albedoB[toneIdx];
            fcData[idx + 3] = 255;
            const rByte = roughByteLut[rIdx];
            frData[idx] = rByte;
            frData[idx + 1] = rByte;
            frData[idx + 2] = rByte;
            frData[idx + 3] = 255;
            fnData[idx] = nR;
            fnData[idx + 1] = nG;
            fnData[idx + 2] = nB;
            fnData[idx + 3] = 255;
          }
        }
      }
      st.sobelRow = bandEnd;
      if (st.sobelRow < FS && nowMs() >= sliceDeadlineMs) {
        return false;
      }
    }
    // Return intermediate heightfield to scratch pool immediately once Sobel completes
    releaseScratchF32(st.foldedHeight);
    st.foldedHeight = EMPTY_F32;
    return true;
  });

  // Stage 4 (priority 3.5): Resumable channel commit (putImageData + atomic GPU source upgrade per channel, yielding <=3.5 ms)
  let commitStage = 0;
  enqueueEntryJob(entry, `${cacheKey}:commit`, 3.5, (sliceDeadlineMs) => {
    if (entry.disposed || !state) {
      entry.cleanup?.();
      return true;
    }
    const st = state;
    if (commitStage === 0) {
      if (st.colorTarget && st.fcImg) {
        st.colorTarget.ctx.putImageData(st.fcImg, 0, 0);
        releaseScratchImageData(st.fcImg);
        const sheenX = st.colorTarget.ctx.createLinearGradient(0, 0, FS, 0);
        sheenX.addColorStop(0, "rgba(184,154,18,0.032)");
        sheenX.addColorStop(0.5, "rgba(255,244,126,0.055)");
        sheenX.addColorStop(1, "rgba(184,154,18,0.032)");
        st.colorTarget.ctx.fillStyle = sheenX;
        st.colorTarget.ctx.fillRect(0, 0, FS, FS);
        commitBundleChannelUpgrade(entry, "color", st.colorTarget.canvas, true);
        st.colorTarget = null;
        st.fcImg = null;
        st.fc32 = null;
      }
      commitStage = 1;
      if (tier === "mobile" || nowMs() >= sliceDeadlineMs) return false;
    }
    if (commitStage === 1) {
      if (st.roughTarget && st.frImg) {
        st.roughTarget.ctx.putImageData(st.frImg, 0, 0);
        releaseScratchImageData(st.frImg);
        commitBundleChannelUpgrade(entry, "rough", st.roughTarget.canvas, true);
        st.roughTarget = null;
        st.frImg = null;
        st.fr32 = null;
      }
      commitStage = 2;
      if (tier === "mobile" || nowMs() >= sliceDeadlineMs) return false;
    }
    if (st.normTarget && st.fnImg) {
      st.normTarget.ctx.putImageData(st.fnImg, 0, 0);
      releaseScratchImageData(st.fnImg);
      commitBundleChannelUpgrade(entry, "norm", st.normTarget.canvas, true);
      st.normTarget = null;
      st.fnImg = null;
      st.fn32 = null;
    }
    entry.upgraded = true;
    state = null;
    return true;
  });

  return wrapFolded(entry);
}

/** 3b. Deferred Draped 14x14" Woven Canary-Yellow Fire Blanket (256x256 desktop / 128x128 mobile; tiny boot placeholder + resumable <=4 ms slices) */
function ensureDrapedBlanketEntry(tier: TextureTier): DeferredBundleEntry {
  const cacheKey = `draped-blanket:${tier}`;
  const cached = secondaryCanvasBundleCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const S = 1024;
  const colorS = resolveTierSize(tier, 256, 128);
  const auxS = resolveTierSize(tier, 256, 128);
  // Crisp mobile-safe 256 desktop / 128 mobile 2x2 herringbone yellow cloth weave tile
  const T = resolveTierSize(tier, 256, 128);
  const tMask = T - 1;

  const hem = 28;

  // Instant shared 1x1 canary-yellow placeholders (<0.02 ms CPU, zero extra boot canvas or Frame-1 mipmap allocation)
  const entry: DeferredBundleEntry = {
    canvases: {
      color: makeSolidPlaceholder(1, "#F6DF34"),
      rough: makeSolidPlaceholder(1, gray(0.90)),
      norm: makeSolidPlaceholder(1, "#8080ff"),
    },
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    channelLiveTextures: {
      color: new Set(),
      rough: new Set(),
      norm: new Set(),
    },
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  secondaryCanvasBundleCache.set(cacheKey, entry);

  // Resumable pipeline state freed cleanly as each stage completes or on cache clear
  interface DrapedPipelineState {
    colorTile: ReturnType<typeof createScratchCanvas> | null;
    roughTile: ReturnType<typeof createScratchCanvas> | null;
    normTile: ReturnType<typeof createScratchCanvas> | null;
    cImg: ImageData | null;
    rImg: ImageData | null;
    nImg: ImageData | null;
    c32: Uint32Array | null;
    r32: Uint32Array | null;
    n32: Uint32Array | null;
    dWarpTone: Float32Array;
    dWeftTone: Float32Array;
    cosWarpPhase: Float32Array;
    sinWarpPhase: Float32Array;
    cosWeftPhase: Float32Array;
    sinWeftPhase: Float32Array;
    pocketSin: Float32Array;
    yarnIdx: Uint8Array;
    crossProfile: Float32Array;
    floatRiseArch: Float32Array;
    floatFallArch: Float32Array;
    microRibLut: Float32Array;
    sin3: Float32Array;
    cos3: Float32Array;
    pow135Lut: Float32Array;
    albedoPack32Lut: Uint32Array;
    albedoR: Uint8Array;
    albedoG: Uint8Array;
    albedoB: Uint8Array;
    roughByteLut: Uint8Array;
    roughPack32Lut: Uint32Array;
    drapedHeight: Float32Array;
    heightRow: number;
    sobelRow: number;
    colorTarget: ReturnType<typeof makeScaledCanvas> | null;
    normTarget: ReturnType<typeof makeScaledCanvas> | null;
  }

  let state: DrapedPipelineState | null = null;
  entry.cleanup = () => {
    if (state) {
      releaseScratchF32(state.drapedHeight);
      releaseScratchImageData(state.cImg);
      releaseScratchImageData(state.rImg);
      releaseScratchImageData(state.nImg);
      state = null;
    }
  };

  const releaseScratchTile = (
    tile: ReturnType<typeof createScratchCanvas> | null,
  ): void => {
    if (!tile) return;
    entry.scratchCanvases.delete(tile.canvas);
    releaseCanvasMemory(tile.canvas);
  };

  // Stage 1 (priority 10.0): Resumable split tile allocation & band-limited 1D LUTs (<=3.0 ms / <=2.2 ms mobile)
  let drapedInitStage = 0;
  enqueueEntryJob(
    entry,
    `${cacheKey}:init`,
    10.0,
    (sliceDeadlineMs) => {
      if (entry.disposed) return true;

      const pocketsPerTile = T >= 256 ? 16 : 8;
      const yarnsPerTile = pocketsPerTile * 2; // 32 yarns/tile desktop (16 px/yarn), 16 yarns/tile mobile (8 px/yarn -> zero Nyquist moire)

      if (drapedInitStage === 0) {
        const colorTile = createScratchCanvas(T, T, { willReadFrequently: true });
        entry.scratchCanvases.add(colorTile.canvas);
        const cImg = acquireScratchImageData(colorTile.ctx, T, T);

        state = {
          colorTile,
          roughTile: null,
          normTile: null,
          cImg,
          rImg: null,
          nImg: null,
          c32: IS_LITTLE_ENDIAN ? new Uint32Array(cImg.data.buffer) : null,
          r32: null,
          n32: null,
          dWarpTone: new Float32Array(yarnsPerTile),
          dWeftTone: new Float32Array(yarnsPerTile),
          cosWarpPhase: new Float32Array(yarnsPerTile),
          sinWarpPhase: new Float32Array(yarnsPerTile),
          cosWeftPhase: new Float32Array(yarnsPerTile),
          sinWeftPhase: new Float32Array(yarnsPerTile),
          pocketSin: new Float32Array(T),
          yarnIdx: new Uint8Array(T),
          crossProfile: new Float32Array(T),
          floatRiseArch: new Float32Array(T),
          floatFallArch: new Float32Array(T),
          microRibLut: new Float32Array(T),
          sin3: new Float32Array(T),
          cos3: new Float32Array(T),
          pow135Lut: EMPTY_F32,
          albedoPack32Lut: new Uint32Array(0),
          albedoR: EMPTY_U8,
          albedoG: EMPTY_U8,
          albedoB: EMPTY_U8,
          roughByteLut: EMPTY_U8,
          roughPack32Lut: new Uint32Array(0),
          drapedHeight: acquireScratchF32(T * T),
          heightRow: 0,
          sobelRow: 0,
          colorTarget: null,
          normTarget: null,
        };
        drapedInitStage = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (!state) return true;
      const st = state;

      if (drapedInitStage === 1) {
        const roughTile = createScratchCanvas(T, T, { willReadFrequently: true });
        entry.scratchCanvases.add(roughTile.canvas);
        const rImg = acquireScratchImageData(roughTile.ctx, T, T);
        st.roughTile = roughTile;
        st.rImg = rImg;
        st.r32 = IS_LITTLE_ENDIAN ? new Uint32Array(rImg.data.buffer) : null;
        drapedInitStage = 2;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      if (drapedInitStage === 2) {
        const normTile = createScratchCanvas(T, T, { willReadFrequently: true });
        entry.scratchCanvases.add(normTile.canvas);
        const nImg = acquireScratchImageData(normTile.ctx, T, T);
        st.normTile = normTile;
        st.nImg = nImg;
        st.n32 = IS_LITTLE_ENDIAN ? new Uint32Array(nImg.data.buffer) : null;
        drapedInitStage = 3;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      const randDrapedSlub = createSeededRandom(20261128);
      for (let i = 0; i < yarnsPerTile; i++) {
        st.dWarpTone[i] = (randDrapedSlub() - 0.5) * 0.052;
        st.dWeftTone[i] = (randDrapedSlub() - 0.5) * 0.052;
        const wp = randDrapedSlub() * Math.PI * 2;
        const fp = randDrapedSlub() * Math.PI * 2;
        st.cosWarpPhase[i] = Math.cos(wp);
        st.sinWarpPhase[i] = Math.sin(wp);
        st.cosWeftPhase[i] = Math.cos(fp);
        st.sinWeftPhase[i] = Math.sin(fp);
      }

      // Band-limited E-glass filament harmonics (<=0.25 cyc/px on 512 aux downsample -> crisp dual-ply roving relief with zero moire)
      const pxPerYarn = T / yarnsPerTile;
      const filamentCycles = pxPerYarn >= 16 ? 3 : 2;
      for (let i = 0; i < T; i++) {
        const n = i / T;
        const p = n * pocketsPerTile;
        const w = p - Math.floor(p);
        const g = n * yarnsPerTile;
        const fl = Math.floor(g);
        const l = g - fl;
        const pSin = Math.sin(Math.PI * w);
        const twinPly = 0.805 + 0.195 * Math.pow(Math.abs(Math.sin(Math.PI * 2 * l)), 0.36);
        const fil = 0.92 + 0.08 * Math.sin(l * Math.PI * 2 * filamentCycles);
        st.pocketSin[i] = pSin;
        st.yarnIdx[i] = fl % yarnsPerTile;
        st.crossProfile[i] = Math.pow(Math.max(0.001, Math.sin(Math.PI * l)), 0.33) * twinPly * fil;
        const uRise = l * 0.5;
        const uFall = 0.5 + l * 0.5;
        st.floatRiseArch[i] = 0.055 + 0.945 * Math.pow(Math.sin(Math.PI * uRise), 0.48);
        st.floatFallArch[i] = 0.055 + 0.945 * Math.pow(Math.sin(Math.PI * uFall), 0.48);
        st.microRibLut[i] = (twinPly - 0.9025) * 0.44 + (fil - 0.92) * 0.64;
        const ang3 = n * Math.PI * 6;
        st.sin3[i] = Math.sin(ang3);
        st.cos3[i] = Math.cos(ang3);
      }

      const drapedLuts = getDrapedTwillLuts();
      st.pow135Lut = drapedLuts.pow135Lut;
      st.albedoPack32Lut = drapedLuts.albedoPack32Lut;
      st.albedoR = drapedLuts.albedoR;
      st.albedoG = drapedLuts.albedoG;
      st.albedoB = drapedLuts.albedoB;
      st.roughByteLut = drapedLuts.roughByteLut;
      st.roughPack32Lut = drapedLuts.roughPack32Lut;
      return true;
    },
    "secondary",
  );

  // Stage 2 (priority 10.1): Resumable 8-row 2x2 broken herringbone heightfield generation (yields strictly <=3.0 ms / <=2.2 ms mobile)
  enqueueEntryJob(
    entry,
    `${cacheKey}:height`,
    10.1,
    (sliceDeadlineMs) => {
      if (entry.disposed || !state) return true;
      const st = state;
      const {
        yarnIdx,
        pocketSin,
        floatRiseArch,
        floatFallArch,
        crossProfile,
        sin3,
        cos3,
        dWarpTone,
        dWeftTone,
        cosWarpPhase,
        sinWarpPhase,
        cosWeftPhase,
        sinWeftPhase,
        pow135Lut,
        drapedHeight,
      } = st;

      while (st.heightRow < T) {
        const bandEnd = Math.min(T, st.heightRow + 8);
        for (let y = st.heightRow; y < bandEnd; y++) {
          const rowOff = y * T;
          const row = yarnIdx[y];
          const pSinY = pocketSin[y];
          const riseY = floatRiseArch[y];
          const fallY = floatFallArch[y];
          const crossY = crossProfile[y];
          const invCrossY = 1.0 - crossY;
          const s3v = sin3[y];
          const c3v = cos3[y];
          const weftT = dWeftTone[row];
          const cosWeftP = cosWeftPhase[row];
          const sinWeftP = sinWeftPhase[row];

          for (let x = 0; x < T; x++) {
            const col = yarnIdx[x];
            const crossX = crossProfile[x];
            const prod = pocketSin[x] * pSinY;
            const pocketCavity = prod > 0 ? pow135Lut[(prod * 1023 + 0.5) | 0] : 0;
            const pocketWall = 1.0 - pocketCavity;

            // Seamless 2x2 broken herringbone E-glass twill unified with the stowed folded blanket
            const inRev = (col & 8) !== 0;
            const phase = inRev ? ((7 - (col & 7)) + row + 2) & 3 : (col + row) & 3;
            let yarnH: number;
            let slub: number;
            if (phase < 2) {
              const alongArch = phase === 0 ? riseY : fallY;
              const underWeft = crossY * 0.145;
              const active = crossX * alongArch;
              yarnH = active > underWeft ? active : underWeft;
              slub = dWarpTone[col] + (s3v * cosWarpPhase[col] + c3v * sinWarpPhase[col]) * 0.018;
            } else {
              const weftRising = inRev ? phase === 3 : phase === 2;
              const alongArch = weftRising ? floatRiseArch[x] : floatFallArch[x];
              const underWarp = crossX * 0.145;
              const active = crossY * alongArch;
              yarnH = active > underWarp ? active : underWarp;
              slub = weftT + (sin3[x] * cosWeftP + cos3[x] * sinWeftP) * 0.018;
            }

            const pinPore = (1.0 - crossX) * invCrossY * 0.21;
            let h = yarnH * 0.88 + pocketWall * 0.12 + slub * 0.30 - pinPore;
            if (h < 0) h = 0;
            else if (h > 1) h = 1;
            drapedHeight[rowOff + x] = h;
          }
        }
        st.heightRow = bandEnd;
        if (st.heightRow < T && nowMs() >= sliceDeadlineMs) {
          return false;
        }
      }
      return true;
    },
    "secondary",
  );

  // Stage 3 (priority 10.2): Resumable 2/4-row albedo/roughness/3x3 Sobel normal synthesis (yields strictly <=3.0 ms / <=2.2 ms mobile)
  enqueueEntryJob(
    entry,
    `${cacheKey}:sobel`,
    10.2,
    (sliceDeadlineMs) => {
      if (entry.disposed || !state) return true;
      const st = state;
      const { cImg, rImg, nImg } = st;
      if (!cImg || !rImg || !nImg) return true;
      // Calibrated Sobel gain keeps woven yellow microfiber/fiberglass warp/weft roving shoulders crisp
      const drapedNormalStrength = T >= 512 ? 8.2 : T >= 256 ? 6.0 : 4.6;
      const cData = cImg.data;
      const rData = rImg.data;
      const nData = nImg.data;
      const {
        c32,
        r32,
        n32,
        yarnIdx,
        microRibLut,
        sin3,
        cos3,
        dWarpTone,
        dWeftTone,
        cosWarpPhase,
        sinWarpPhase,
        cosWeftPhase,
        sinWeftPhase,
        albedoPack32Lut,
        albedoR,
        albedoG,
        albedoB,
        roughByteLut,
        roughPack32Lut,
        drapedHeight,
      } = st;

      const sobelBand = T >= 512 ? 2 : 8;
      while (st.sobelRow < T) {
        const bandEnd = Math.min(T, st.sobelRow + sobelBand);
        for (let y = st.sobelRow; y < bandEnd; y++) {
          const prevOff = ((y - 1) & tMask) * T;
          const nextOff = ((y + 1) & tMask) * T;
          const rowOff = y * T;
          const row = yarnIdx[y];
          const microY = microRibLut[y];
          const s3v = sin3[y];
          const c3v = cos3[y];
          const weftT = dWeftTone[row];
          const cosWeftP = cosWeftPhase[row];
          const sinWeftP = sinWeftPhase[row];

          for (let x = 0; x < T; x++) {
            const xPrev = (x - 1) & tMask;
            const xNext = (x + 1) & tMask;
            const pIdx = rowOff + x;
            const col = yarnIdx[x];
            const height = drapedHeight[pIdx];
            const inRev = (col & 8) !== 0;
            const phase = inRev ? ((7 - (col & 7)) + row + 2) & 3 : (col + row) & 3;
            const isWarp = phase < 2;
            const microRib = isWarp ? microRibLut[x] : microY;
            const slub = isWarp
              ? dWarpTone[col] + (s3v * cosWarpPhase[col] + c3v * sinWarpPhase[col]) * 0.018
              : weftT + (sin3[x] * cosWeftP + cos3[x] * sinWeftP) * 0.018;

            const waleShift = inRev ? 0.024 : -0.024;
            const toneBias = (isWarp ? 0.052 + waleShift : -0.048 - waleShift) + microRib + slub;
            let toneT = height * 0.92 + 0.08 + toneBias;
            if (toneT < 0) toneT = 0;
            else if (toneT > 1) toneT = 1;
            const toneIdx = (toneT * 1023 + 0.5) | 0;

            let hm = height + microRib;
            if (hm < 0) hm = 0;
            else if (hm > 1) hm = 1;
            const rIdx = (hm * 1023 + 0.5) | 0;

            // Seamless periodic 3x3 Sobel tangent-space normal
            const hTL = drapedHeight[prevOff + xPrev];
            const hTC = drapedHeight[prevOff + x];
            const hTR = drapedHeight[prevOff + xNext];
            const hML = drapedHeight[rowOff + xPrev];
            const hMR = drapedHeight[rowOff + xNext];
            const hBL = drapedHeight[nextOff + xPrev];
            const hBC = drapedHeight[nextOff + x];
            const hBR = drapedHeight[nextOff + xNext];

            const dhdx = (hTR + 2 * hMR + hBR - (hTL + 2 * hML + hBL)) * 0.125;
            const dhdy = (hBL + 2 * hBC + hBR - (hTL + 2 * hTC + hTR)) * 0.125;
            const nx = -dhdx * drapedNormalStrength;
            const ny = dhdy * drapedNormalStrength;
            const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
            const nR = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
            const nG = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
            const nB = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;

            if (c32 && r32 && n32) {
              c32[pIdx] = albedoPack32Lut[toneIdx];
              r32[pIdx] = roughPack32Lut[rIdx];
              n32[pIdx] = (0xff000000 | (nB << 16) | (nG << 8) | nR) >>> 0;
            } else {
              const idx = pIdx * 4;
              cData[idx] = albedoR[toneIdx];
              cData[idx + 1] = albedoG[toneIdx];
              cData[idx + 2] = albedoB[toneIdx];
              cData[idx + 3] = 255;
              const rByte = roughByteLut[rIdx];
              rData[idx] = rByte;
              rData[idx + 1] = rByte;
              rData[idx + 2] = rByte;
              rData[idx + 3] = 255;
              nData[idx] = nR;
              nData[idx + 1] = nG;
              nData[idx + 2] = nB;
              nData[idx + 3] = 255;
            }
          }
        }
        st.sobelRow = bandEnd;
        if (st.sobelRow < T && nowMs() >= sliceDeadlineMs) {
          return false;
        }
      }

      // Return intermediate drapedHeight buffer to scratch pool immediately once Sobel finishes
      releaseScratchF32(st.drapedHeight);
      st.drapedHeight = EMPTY_F32;
      // Defer each tile's putImageData into its own channel stage so 3 uploads never stack on one slice
      st.c32 = null;
      st.r32 = null;
      st.n32 = null;
      return true;
    },
    "secondary",
  );

  // Stage 4 (priority 10.3): Resumable ALBEDO (sRGB) composite + subtle canary-yellow overlock stitched perimeter
  enqueueEntryJob(
    entry,
    `${cacheKey}:color`,
    10.3,
    (sliceDeadlineMs) => {
      if (entry.disposed || !state?.colorTile) return true;
      if (state.cImg) {
        state.colorTile.ctx.putImageData(state.cImg, 0, 0);
        releaseScratchImageData(state.cImg);
        state.cImg = null;
        if (nowMs() >= sliceDeadlineMs) return false;
      }
      const colorTileCanvas = state.colorTile.canvas;

      const colorTarget = makeScaledCanvas(colorS, S);
      state.colorTarget = colorTarget;
      entry.scratchCanvases.add(colorTarget.canvas);
      resetScaledCtx(colorTarget.ctx, colorTarget.scale);
      const { ctx } = colorTarget;
      drawTiled2x2(ctx, colorTileCanvas, S);

      // Subtle warm cloth sheen across woven canary-yellow sheet
      const sheen = ctx.createLinearGradient(0, 0, S, S);
      sheen.addColorStop(0, "rgba(255,248,148,0.075)");
      sheen.addColorStop(0.5, "rgba(196,166,18,0.04)");
      sheen.addColorStop(1, "rgba(255,244,132,0.065)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, S, S);

      // Tonal canary-yellow folded overlock perimeter hem (#e6cd26, 28 px virtual)
      ctx.fillStyle = "#e6cd26";
      ctx.fillRect(0, 0, S, hem);
      ctx.fillRect(0, S - hem, S, hem);
      ctx.fillRect(0, hem, hem, S - hem * 2);
      ctx.fillRect(S - hem, hem, hem, S - hem * 2);

      // Preserve woven yellow thread grain softly through the folded overlock hem tape
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, S, hem);
      ctx.rect(0, S - hem, S, hem);
      ctx.rect(0, hem, hem, S - hem * 2);
      ctx.rect(S - hem, hem, hem, S - hem * 2);
      ctx.clip();
      ctx.globalAlpha = 0.54;
      drawTiled2x2(ctx, colorTileCanvas, S);
      ctx.restore();

      // Subtle 45-degree mitered corner hem fold creases
      ctx.strokeStyle = "rgba(148, 122, 14, 0.44)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(hem, hem);
      ctx.moveTo(S, 0);
      ctx.lineTo(S - hem, hem);
      ctx.moveTo(0, S);
      ctx.lineTo(hem, S - hem);
      ctx.moveTo(S, S);
      ctx.lineTo(S - hem, S - hem);
      ctx.stroke();

      // Subtle inner tonal seam shadow + twin-row canary overlock stitched perimeter
      ctx.strokeStyle = "rgba(144, 118, 14, 0.46)";
      ctx.lineWidth = 2.4;
      ctx.strokeRect(hem + 1, hem + 1, S - hem * 2 - 2, S - hem * 2 - 2);

      // Fine serged edge whip-stitch accents along outer border
      ctx.strokeStyle = "rgba(255, 244, 118, 0.72)";
      ctx.lineWidth = 3.2;
      ctx.setLineDash([5, 7]);
      ctx.strokeRect(4, 4, S - 8, S - 8);

      for (const inset of [hem - 8, hem - 16]) {
        ctx.strokeStyle = "rgba(132, 108, 12, 0.48)";
        ctx.lineWidth = 3.0;
        ctx.setLineDash([10, 7]);
        ctx.strokeRect(inset + 1.0, inset + 1.4, S - inset * 2, S - inset * 2);
        ctx.strokeStyle = "rgba(255, 245, 122, 0.92)";
        ctx.lineWidth = 2.2;
        ctx.strokeRect(inset, inset, S - inset * 2, S - inset * 2);
      }
      ctx.setLineDash([]);

      const finishedCanvas = state.colorTarget.canvas;
      state.colorTarget = null;
      releaseScratchTile(state.colorTile);
      state.colorTile = null;
      commitBundleChannelUpgrade(entry, "color", finishedCanvas, true);
      return true;
    },
    "secondary",
  );

  // Stage 5 (priority 10.4): Resumable ROUGHNESS (linear) composite + subtle overlock hem stitch
  enqueueEntryJob(
    entry,
    `${cacheKey}:rough`,
    10.4,
    (sliceDeadlineMs) => {
      if (entry.disposed || !state?.roughTile) return true;
      if (state.rImg) {
        state.roughTile.ctx.putImageData(state.rImg, 0, 0);
        releaseScratchImageData(state.rImg);
        state.rImg = null;
        if (nowMs() >= sliceDeadlineMs) return false;
      }
      const roughTarget = makeScaledCanvas(auxS, S);
      entry.scratchCanvases.add(roughTarget.canvas);
      resetScaledCtx(roughTarget.ctx, roughTarget.scale);
      const { ctx } = roughTarget;
      drawTiled2x2(ctx, state.roughTile.canvas, S);

      // Slightly higher-matte folded overlock border tape
      ctx.fillStyle = "rgba(238,238,238,0.14)";
      ctx.fillRect(0, 0, S, hem);
      ctx.fillRect(0, S - hem, S, hem);
      ctx.fillRect(0, hem, hem, S - hem * 2);
      ctx.fillRect(S - hem, hem, hem, S - hem * 2);

      // Subtle spun-thread sheen on perimeter overlock stitching (0.76 roughness, dash-synced with albedo/normal)
      ctx.strokeStyle = gray(0.76);
      ctx.lineWidth = 2.8;
      ctx.setLineDash([10, 7]);
      ctx.strokeRect(hem - 8, hem - 8, S - (hem - 8) * 2, S - (hem - 8) * 2);
      ctx.strokeRect(hem - 16, hem - 16, S - (hem - 16) * 2, S - (hem - 16) * 2);
      ctx.setLineDash([]);

      releaseScratchTile(state.roughTile);
      state.roughTile = null;
      commitBundleChannelUpgrade(entry, "rough", roughTarget.canvas, true);
      return true;
    },
    "secondary",
  );

  // Stage 6 (priority 10.5): Resumable NORMAL (linear) composite + mitered hem bevel + subtle overlock stitch relief
  enqueueEntryJob(
    entry,
    `${cacheKey}:norm`,
    10.5,
    (sliceDeadlineMs) => {
      if (entry.disposed || !state?.normTile) {
        state = null;
        return true;
      }
      if (state.nImg) {
        state.normTile.ctx.putImageData(state.nImg, 0, 0);
        releaseScratchImageData(state.nImg);
        state.nImg = null;
        if (nowMs() >= sliceDeadlineMs) return false;
      }

      const normTarget = makeScaledCanvas(auxS, S);
      state.normTarget = normTarget;
      entry.scratchCanvases.add(normTarget.canvas);
      resetScaledCtx(normTarget.ctx, normTarget.scale);
      const { ctx } = normTarget;
      drawTiled2x2(ctx, state.normTile.canvas, S);

      // Folded overlock hem lip bevel around perimeter
      ctx.fillStyle = "rgb(128,88,244)";
      ctx.fillRect(hem, hem - 3, S - hem * 2, 6);
      ctx.fillStyle = "rgb(128,168,244)";
      ctx.fillRect(hem, S - hem - 3, S - hem * 2, 6);
      ctx.fillStyle = "rgb(168,128,244)";
      ctx.fillRect(hem - 3, hem, 6, S - hem * 2);
      ctx.fillStyle = "rgb(88,128,244)";
      ctx.fillRect(S - hem - 3, hem, 6, S - hem * 2);

      // 45-degree mitered corner hem crease normal relief
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "rgb(104,152,246)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(hem, hem);
      ctx.moveTo(S, S);
      ctx.lineTo(S - hem, S - hem);
      ctx.stroke();
      ctx.strokeStyle = "rgb(152,104,246)";
      ctx.beginPath();
      ctx.moveTo(S, 0);
      ctx.lineTo(S - hem, hem);
      ctx.moveTo(0, S);
      ctx.lineTo(hem, S - hem);
      ctx.stroke();

      // Twin-row overlock stitch micro-relief along perimeter
      ctx.setLineDash([10, 7]);
      for (const inset of [hem - 8, hem - 16]) {
        ctx.lineWidth = 3.0;
        ctx.strokeStyle = "rgb(84,172,244)";
        ctx.strokeRect(inset - 1.0, inset - 1.0, S - (inset - 1.0) * 2, S - (inset - 1.0) * 2);
        ctx.strokeStyle = "rgb(172,84,244)";
        ctx.strokeRect(inset + 1.0, inset + 1.0, S - (inset + 1.0) * 2, S - (inset + 1.0) * 2);
      }
      ctx.setLineDash([]);

      const finishedCanvas = state.normTarget.canvas;
      state.normTarget = null;
      releaseScratchTile(state.normTile);
      state.normTile = null;
      state = null;
      entry.upgraded = true;
      commitBundleChannelUpgrade(entry, "norm", finishedCanvas, true);
      return true;
    },
    "secondary",
  );

  return entry;
}

function createDrapedBlanketTextures(
  maxAnisotropy: number,
  tier: TextureTier,
): {
  blanketMap: THREE.CanvasTexture;
  blanketRoughness: THREE.CanvasTexture;
  blanketNormal: THREE.CanvasTexture;
} {
  const entry = ensureDrapedBlanketEntry(tier);
  return {
    blanketMap: registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.color, true, false, maxAnisotropy),
      entry.channelLiveTextures.color,
    ),
    blanketRoughness: registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.rough, false, false, maxAnisotropy),
      entry.channelLiveTextures.rough,
    ),
    blanketNormal: registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.norm, false, false, maxAnisotropy),
      entry.channelLiveTextures.norm,
    ),
  };
}

/** 3c. Circular Industrial Chrome-Yellow "EMERGENCY STOP" Collar Decal (512x512 desktop / 256x256 mobile, tiny placeholder + deferred lettering) */
function createEstopCollarMap(
  maxAnisotropy: number,
  tier: TextureTier,
): THREE.CanvasTexture {
  const cacheKey = `estop-collar:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    return registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, true, false, maxAnisotropy),
    );
  }

  const S = 512;
  const actualS = resolveTierSize(tier, 512, 256);
  const cx = S / 2;
  const cy = S / 2;

  // Instant hero-boot tiny 1x1 placeholder (<0.02 ms CPU, zero Frame-1 mipmaps)
  const placeholder = makeSolidPlaceholder(1, "#dfa104");

  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  let target: ReturnType<typeof makeScaledCanvas> | null = null;
  let step = 0;
  entry.cleanup = () => {
    target = null;
  };

  const drawArcText = (
    ctx: DrawContext2D,
    text: string,
    radius: number,
    centerAngle: number,
    bottomArc: boolean,
  ) => {
    ctx.save();
    ctx.fillStyle = "#111827";
    ctx.font = '900 34px "Archivo", "Segoe UI", "Arial Black", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const tracking = 4.2;
    const widths = Array.from(text).map((ch) => ctx.measureText(ch).width + tracking);
    const totalArcLen = widths.reduce((sum, w) => sum + w, 0) - tracking;
    const totalAngle = totalArcLen / radius;

    let cursor = bottomArc ? centerAngle + totalAngle / 2 : centerAngle - totalAngle / 2;

    for (let i = 0; i < text.length; i++) {
      const charAngle = widths[i] / radius;
      const halfStep = (widths[i] - tracking) / (2 * radius);
      const angle = bottomArc ? cursor - halfStep : cursor + halfStep;

      ctx.save();
      ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      ctx.rotate(bottomArc ? angle - Math.PI / 2 : angle + Math.PI / 2);
      ctx.fillText(text[i], 0, 0);
      ctx.restore();

      cursor += bottomArc ? -charAngle : charAngle;
    }
    ctx.restore();
  };

  const paintCollarLegends = (sliceDeadlineMs: number): boolean => {
    if (entry.disposed || entry.upgraded) {
      target = null;
      return true;
    }

    if (step === 0) {
      target = makeScaledCanvas(actualS, S);
      entry.scratchCanvases.add(target.canvas);
      resetScaledCtx(target.ctx, target.scale);
      const { ctx } = target;

      // Safety chrome-yellow collar base + radial bevel shading + concentric rings
      ctx.fillStyle = "#dfa104";
      ctx.fillRect(0, 0, S, S);
      const radGrad = ctx.createRadialGradient(cx, cy, 96, cx, cy, 256);
      radGrad.addColorStop(0, "rgba(120, 76, 4, 0.2)");
      radGrad.addColorStop(0.24, "rgba(255, 245, 190, 0.08)");
      radGrad.addColorStop(0.78, "rgba(255, 245, 190, 0.05)");
      radGrad.addColorStop(0.95, "rgba(113, 63, 18, 0.14)");
      radGrad.addColorStop(1, "rgba(92, 50, 12, 0.24)");
      ctx.fillStyle = radGrad;
      ctx.fillRect(0, 0, S, S);

      ctx.strokeStyle = "rgba(17, 24, 39, 0.34)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 236, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(17, 24, 39, 0.26)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 128, 0, Math.PI * 2);
      ctx.stroke();

      step = 1;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (!target) return true;
    const { ctx } = target;

    if (step === 1) {
      drawArcText(ctx, "EMERGENCY STOP", 184, -Math.PI / 2, false);
      step = 2;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (step === 2) {
      drawArcText(ctx, "EMERGENCY STOP", 184, Math.PI / 2, true);
      step = 3;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    // Two subtle warning triangles at 9 o'clock and 3 o'clock
    const drawWarningTriangle = (tx: number, ty: number, size: number) => {
      ctx.save();
      ctx.translate(tx, ty);
      const h = (size * Math.sqrt(3)) / 2;

      ctx.fillStyle = "#111827";
      ctx.strokeStyle = "#111827";
      ctx.lineJoin = "round";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.58);
      ctx.lineTo(size * 0.5, h * 0.42);
      ctx.lineTo(-size * 0.5, h * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#dfa104";
      ctx.fillRect(-2.1, -h * 0.28, 4.2, h * 0.38);
      ctx.beginPath();
      ctx.arc(0, h * 0.24, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawWarningTriangle(cx - 184, cy, 30);
    drawWarningTriangle(cx + 184, cy, 30);

    commitCanvasEntryUpgrade(entry, target.canvas, true);
    target = null;
    return true;
  };

  enqueueEntryJob(entry, cacheKey, 1.0, paintCollarLegends);
  return registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, true, false, maxAnisotropy),
  );
}

const UNO_MATRIX_COLS = 13;
const UNO_MATRIX_ROWS = 8;

const UNO_CHECKMARK: readonly string[] = [
  ".............",
  ".........##..",
  "........###..",
  ".......###...",
  "..##..###....",
  "..######.....",
  "...####......",
  "....##.......",
];

const UNO_CHECK_CORE = (() => {
  const mask = new Uint8Array(UNO_MATRIX_ROWS * UNO_MATRIX_COLS);
  for (let r = 1; r < UNO_MATRIX_ROWS - 1; r++) {
    for (let c = 1; c < UNO_MATRIX_COLS - 1; c++) {
      if (
        UNO_CHECKMARK[r][c] === "#" &&
        (UNO_CHECKMARK[r - 1][c] === "#" || UNO_CHECKMARK[r + 1][c] === "#") &&
        (UNO_CHECKMARK[r][c - 1] === "#" || UNO_CHECKMARK[r][c + 1] === "#")
      ) {
        mask[r * UNO_MATRIX_COLS + c] = 1;
      }
    }
  }
  return mask;
})();

const UNO_ESTOP_X: readonly string[] = [
  "..##.....##..",
  "...##...##...",
  "....##.##....",
  ".....###.....",
  ".....###.....",
  "....##.##....",
  "...##...##...",
  "..##.....##..",
];

const UNO_FLAME_A: readonly string[] = [
  "......1......",
  ".....111.....",
  "....11211....",
  "...1122211...",
  "...1223221...",
  "...1233321...",
  "....12221....",
  ".....111.....",
];

const UNO_FLAME_B: readonly string[] = [
  ".....1.......",
  ".....111.....",
  "....12211....",
  "...1122211...",
  "...1233221...",
  "...1233321...",
  "....12221....",
  ".....111.....",
];

const UNO_FLAME_C: readonly string[] = [
  ".......1.....",
  ".....111.....",
  "....11221....",
  "...1122211...",
  "...1223321...",
  "...1233321...",
  "....12221....",
  ".....111.....",
];

const UNO_FLAME_FRAMES = [UNO_FLAME_A, UNO_FLAME_B, UNO_FLAME_A, UNO_FLAME_C];

// Calibrated cobalt instrument LUT (64 ramp levels) tuned for un-tonemapped emissiveIntensity 1.45:
// deep cobalt baseline (#14368a) to razor-crisp heartbeat crest (#5ca8ff) with zero blown-out neon cyan
const UNO_PATROL_COLORS: readonly string[] = (() => {
  const arr: string[] = new Array(64);
  for (let i = 0; i < 64; i++) {
    const t = Math.pow(i / 63, 0.9);
    const r = Math.round(20 + t * 72);
    const g = Math.round(54 + t * 114);
    const b = Math.round(138 + t * 117);
    arr[i] = `rgb(${r},${g},${b})`;
  }
  return arr;
})();

const UNO_PATROL_CASING_RIM: readonly string[] = (() => {
  const arr: string[] = new Array(64);
  for (let i = 0; i < 64; i++) {
    const t = Math.pow(i / 63, 0.9);
    const r = Math.round(28 + t * 74);
    const g = Math.round(70 + t * 114);
    const b = Math.round(160 + t * 90);
    arr[i] = `rgba(${r},${g},${b},0.28)`;
  }
  return arr;
})();

/** 3d. Dynamic Qualcomm Arduino UNO Q 8x13 Pixel LED Matrix Canvas Helper — Exact POT Mipmapped + Deferred 0603 SMD Aperture Substrate */
export function createUnoLedMatrixCanvas(maxAnisotropy = 16): UnoMatrixDisplay {
  const tier = isMobileTextureTier();
  const COLS = UNO_MATRIX_COLS;
  const ROWS = UNO_MATRIX_ROWS;
  // Exact power-of-two 512x256 desktop / 256x128 mobile (<=256px ceiling) enables WebGL mipmaps + anisotropic filtering
  // while aligning every diode cell dead-center beneath buildRobot's 3D instanced LED studs (<0.5% UV delta)
  const PITCH_X = tier === "mobile" ? 19 : 38;
  const PITCH_Y = tier === "mobile" ? 15 : 30;
  const PAD_X = tier === "mobile" ? 4.5 : 9;
  const PAD_Y = tier === "mobile" ? 4 : 8;
  const W = Math.round(COLS * PITCH_X + PAD_X * 2); // 512 desktop / 256 mobile
  const H = Math.round(ROWS * PITCH_Y + PAD_Y * 2); // 256 desktop / 128 mobile

  // Instant hero-boot tiny POT placeholder (32x16 mobile / 64x32 desktop, zero Frame-1 mipmap pass;
  // upgradeCanvasTextures enables mipmaps when the full 256x128 / 512x256 POT substrate commits)
  const PW = tier === "mobile" ? 32 : 64;
  const PH = tier === "mobile" ? 16 : 32;
  const placeholder = makeCanvas(PW, PH);
  let activeCanvas: DrawCanvas = placeholder.canvas;
  let activeCtx: DrawContext2D = placeholder.ctx;
  let highResReady = false;
  let substrateCanvas: DrawCanvas | null = null;
  let coreSpotCanvas: DrawCanvas | null = null;
  let ownedSharedAssets: UnoMatrixSharedAssets | null = null;
  let scratchSubstrate: ReturnType<typeof createScratchCanvas> | null = null;
  let scratchCoreSpot: ReturnType<typeof createScratchCanvas> | null = null;

  const texture = new THREE.CanvasTexture(activeCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = clampAnisotropy(maxAnisotropy, tier);
  const liveSet = new Set<THREE.CanvasTexture>([texture]);

  // Crisp optical-baffle aperture geometry strictly inset inside each pitch cell so dark trenches stay razor-sharp
  const pitchGapX = Math.max(2, Math.round(PITCH_X * 0.16));
  const pitchGapY = Math.max(2, Math.round(PITCH_Y * 0.16));
  const casingW = PITCH_X - pitchGapX * 2;
  const casingH = PITCH_Y - pitchGapY * 2;
  const padW = Math.max(1.5, Math.round(PITCH_X * 0.08));
  const padH = Math.round(casingH * 0.54);
  const dieInsetX = Math.max(2, Math.round(casingW * 0.17));
  const dieInsetY = Math.max(1.5, Math.round(casingH * 0.17));
  const dieW = casingW - dieInsetX * 2;
  const dieH = casingH - dieInsetY * 2;
  const coreW = Math.max(2.5, Math.round(dieW * 0.44));
  const coreH = Math.max(2, Math.round(dieH * 0.42));

  const fillRoundedRect = (
    targetCtx: DrawContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    rad: number,
  ) => {
    traceRoundedRectPath(targetCtx, rx, ry, rw, rh, rad);
    targetCtx.fill();
  };

  const strokeRoundedRect = (
    targetCtx: DrawContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    rad: number,
  ) => {
    traceRoundedRectPath(targetCtx, rx, ry, rw, rh, rad);
    targetCtx.stroke();
  };

  const SPOT_W = Math.round(casingW + 2);
  const SPOT_H = Math.round(casingH + 2);
  const spotHalfW = SPOT_W * 0.5;
  const spotHalfH = SPOT_H * 0.5;

  let lastMode: UnoMatrixMode | null = null;
  let lastDrawTime = -Infinity;
  const waveYCol = new Float32Array(COLS);
  const prevCellState = new Uint32Array(ROWS * COLS);
  const nextCellState = new Uint32Array(ROWS * COLS);
  let hasPaintedState = false;
  let paintedHighRes = false;
  let disposed = false;

  // Color codes for packed cell state:
  // 0 = off, 1..64 = patrol LUT index + 1, 100..103 = alert flame levels, 110..112 = extinguished check/border, 120..121 = estop X/corner
  const decodeColorCss = (
    colorCode: number,
  ): { fillCss: string; rimCss: string; coreCss: string } => {
    if (colorCode >= 1 && colorCode <= 64) {
      const lutIdx = colorCode - 1;
      return {
        fillCss: UNO_PATROL_COLORS[lutIdx],
        rimCss: UNO_PATROL_CASING_RIM[lutIdx],
        coreCss: "#9bc7ff",
      };
    }
    switch (colorCode) {
      case 100:
        return { fillCss: "#fde047", rimCss: "rgba(253,224,71,0.32)", coreCss: "#fef9c3" };
      case 101:
        return { fillCss: "#ff6a1a", rimCss: "rgba(255,106,26,0.3)", coreCss: "#fdba74" };
      case 102:
        return { fillCss: "#dc2626", rimCss: "rgba(220,38,38,0.26)", coreCss: "#fca5a5" };
      case 103:
        return { fillCss: "#b91c1c", rimCss: "rgba(185,28,28,0.22)", coreCss: "#f87171" };
      case 110:
        return { fillCss: "#86efac", rimCss: "rgba(134,239,172,0.38)", coreCss: "#dcfce7" };
      case 111:
        return { fillCss: "#10b981", rimCss: "rgba(52,211,153,0.32)", coreCss: "#a7f3d0" };
      case 112:
        return { fillCss: "#059669", rimCss: "rgba(5,150,105,0.22)", coreCss: "#6ee7b7" };
      case 120:
        return { fillCss: "#dc2626", rimCss: "rgba(239,68,68,0.34)", coreCss: "#fca5a5" };
      default:
        return { fillCss: "#b91c1c", rimCss: "rgba(185,28,28,0.24)", coreCss: "#f87171" };
    }
  };

  /**
   * Compute exact quantized visual state for all 104 diodes into `nextCellState`.
   * Returns `true` only if at least one diode pixel changed (or resolution upgraded) so identical
   * patrol/idle/reduced-motion frames skip Canvas2D redraw and `texture.needsUpdate = true` completely.
   */
  const computeMatrixState = (mode: UnoMatrixMode, time: number): boolean => {
    const flameIdx = Math.floor(Math.max(0, time) * 8) % UNO_FLAME_FRAMES.length;
    const flameGrid = UNO_FLAME_FRAMES[flameIdx];
    const scanX = (Math.sin(time * 1.5) * 0.5 + 0.5) * (COLS - 1);
    const checkPulse = 0.84 + 0.12 * Math.sin(time * 2.6);
    const checkBorder = 0.34 + 0.06 * Math.sin(time * 2.6);
    const estopPulse = 0.74 + 0.2 * Math.abs(Math.sin(time * 4.5));
    const estopCorner = 0.3 + 0.38 * Math.abs(Math.sin(time * 4.5 + Math.PI * 0.5));
    const alertShimmer = 0.86 + 0.12 * Math.sin(time * 11.0);
    const alertEdge = 0.22 + 0.28 * Math.abs(Math.sin(time * 5.2));

    if (mode === "patrol") {
      for (let c = 0; c < COLS; c++) {
        waveYCol[c] = 3.5 + Math.sin(c * 0.58 - time * 2.4) * 1.65;
      }
    }

    let changed = !hasPaintedState || paintedHighRes !== highResReady;

    for (let r = 0; r < ROWS; r++) {
      const rowOff = r * COLS;
      for (let c = 0; c < COLS; c++) {
        const idx = rowOff + c;
        let colorCode = 0;
        let intensity = 0;
        let hotCore = 0;

        if (mode === "patrol") {
          // Crisp high-contrast travelling cobalt heartbeat wave phase-locked with buildRobot's 3D LED studs:
          // dark recessed background keeps the waveform razor-legible in both Hero orbit & close-ups
          const dy = Math.abs(r - waveYCol[c]);
          const dx = Math.abs(c - scanX);
          const isCornerTick =
            (r === 0 || r === ROWS - 1) && (c === 0 || c === COLS - 1);
          const waveCrest =
            dy < 0.72
              ? 0.92 - dy * 0.22
              : dy < 1.38
                ? (1 - (dy - 0.72) / 0.66) * 0.46
                : 0;
          const scanTrace =
            dx < 1.15 && r >= 1 && r <= 6
              ? Math.exp(-dx * dx * 0.85) * 0.22
              : 0;
          const cornerPulse = isCornerTick
            ? 0.34 + 0.14 * Math.sin(time * 2.4)
            : 0;
          intensity = Math.min(0.96, Math.max(waveCrest + scanTrace * 0.55, scanTrace, cornerPulse));
          if (intensity > 0.12) {
            const lutIdx = Math.min(63, (intensity * 63 + 0.5) | 0);
            colorCode = lutIdx + 1;
            hotCore = dy < 0.55 ? 0.62 : dy < 0.9 ? 0.34 : isCornerTick ? 0.24 : 0.12;
          }
        } else if (mode === "alert") {
          const ch = flameGrid[r][c];
          if (ch === "3") {
            intensity = Math.min(0.96, 0.94 * alertShimmer);
            colorCode = 100;
            hotCore = 0.7;
          } else if (ch === "2") {
            intensity = Math.min(0.92, 0.9 * (0.9 + 0.1 * Math.sin(time * 13 + r)));
            colorCode = 101;
            hotCore = 0.52;
          } else if (ch === "1") {
            intensity = Math.min(0.86, 0.84 * (0.86 + 0.14 * Math.cos(time * 9 + c)));
            colorCode = 102;
            hotCore = 0.3;
          } else if ((c === 0 || c === COLS - 1) && (r === 2 || r === 5)) {
            intensity = alertEdge;
            colorCode = 103;
            hotCore = 0.14;
          }
        } else if (mode === "extinguished") {
          if (UNO_CHECKMARK[r][c] === "#") {
            const isCore = UNO_CHECK_CORE[idx] === 1;
            intensity = Math.min(0.96, checkPulse + (isCore ? 0.1 : 0.03));
            colorCode = isCore ? 110 : 111;
            hotCore = isCore ? 0.66 : 0.42;
          } else {
            // Crisp 4-corner emerald framing brackets leave a full dark moat around the checkmark's row-7 vertex
            const isCornerBracket =
              ((r === 0 || r === ROWS - 1) && (c === 0 || c === 1 || c === COLS - 2 || c === COLS - 1)) ||
              ((r === 1 || r === ROWS - 2) && (c === 0 || c === COLS - 1));
            if (isCornerBracket) {
              intensity = checkBorder * 0.78;
              colorCode = 112;
              hotCore = 0.12;
            }
          }
        } else if (mode === "estop") {
          if (UNO_ESTOP_X[r][c] === "#") {
            intensity = estopPulse;
            colorCode = 120;
            hotCore = 0.58;
          } else if ((c === 0 || c === COLS - 1) && (r === 0 || r === ROWS - 1)) {
            intensity = estopCorner;
            colorCode = 121;
            hotCore = 0.18;
          }
        }

        let packed = 0;
        if (colorCode > 0 && intensity > 0.08) {
          const qInt = Math.min(63, Math.max(1, (intensity * 63 + 0.5) | 0));
          const qHot = Math.min(63, (hotCore * 63 + 0.5) | 0);
          packed = ((colorCode << 16) | (qHot << 8) | qInt) >>> 0;
        }
        nextCellState[idx] = packed;
        if (!changed && prevCellState[idx] !== packed) {
          changed = true;
        }
      }
    }

    return changed;
  };

  const drawFrame = (mode: UnoMatrixMode, time: number): boolean => {
    if (!computeMatrixState(mode, time)) {
      return false;
    }

    prevCellState.set(nextCellState);
    hasPaintedState = true;
    paintedHighRes = highResReady;

    const ctx = activeCtx;

    if (
      !highResReady ||
      !substrateCanvas ||
      !coreSpotCanvas ||
      substrateCanvas.width === 0 ||
      coreSpotCanvas.width === 0
    ) {
      // Ultra-lightweight 64x32 boot placeholder pass (<0.08 ms, crisp separated pixel apertures matching final cobalt calibration)
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#020409";
      ctx.fillRect(0, 0, PW, PH);
      const cellW = (PW - 4) / COLS;
      const cellH = (PH - 4) / ROWS;
      for (let r = 0; r < ROWS; r++) {
        const rowOff = r * COLS;
        const py = 2 + r * cellH;
        for (let c = 0; c < COLS; c++) {
          const packed = nextCellState[rowOff + c];
          if (packed === 0) continue;
          const colorCode = packed >>> 16;
          const intensity = (packed & 0xff) / 63;
          const { fillCss } = decodeColorCss(colorCode);
          ctx.globalAlpha = Math.min(0.95, 0.3 + intensity * 0.65);
          ctx.fillStyle = fillCss;
          ctx.fillRect(2 + c * cellW + 0.8, py + 0.7, cellW - 1.6, cellH - 1.4);
        }
      }
      ctx.globalAlpha = 1;
      texture.needsUpdate = true;
      return true;
    }

    // 1. Instant blit of static pitch-separated PCB matrix substrate & unlit 0603 diode apertures
    ctx.globalAlpha = 1;
    ctx.drawImage(substrateCanvas, 0, 0);

    const isMobileDraw = tier === "mobile";

    for (let r = 0; r < ROWS; r++) {
      const cellY = PAD_Y + r * PITCH_Y;
      const casY = cellY + pitchGapY;
      const dY = casY + dieInsetY;
      const cy = cellY + PITCH_Y * 0.5;
      const rowOff = r * COLS;

      for (let c = 0; c < COLS; c++) {
        const packed = nextCellState[rowOff + c];
        if (packed === 0) continue;

        const colorCode = packed >>> 16;
        const hotCore = ((packed >>> 8) & 0xff) / 63;
        const intensity = (packed & 0xff) / 63;
        const { fillCss, rimCss, coreCss } = decodeColorCss(colorCode);

        const cellX = PAD_X + c * PITCH_X;
        const casX = cellX + pitchGapX;
        const dX = casX + dieInsetX;
        const cx = cellX + PITCH_X * 0.5;

        // Layer A: Restrained internal cavity bounce strictly confined inside SMD casing (zero trench bleed!)
        ctx.globalAlpha = Math.min(0.24, intensity * 0.24);
        ctx.fillStyle = fillCss;
        if (isMobileDraw) {
          ctx.fillRect(casX, casY, casingW, casingH);
        } else {
          fillRoundedRect(ctx, casX, casY, casingW, casingH, 2.5);

          // Crisp micro-bevel aperture rim around the ceramic SMD housing (desktop 512x256)
          ctx.globalAlpha = Math.min(0.68, intensity * 0.66);
          ctx.strokeStyle = rimCss;
          ctx.lineWidth = 1.0;
          strokeRoundedRect(ctx, casX + 0.5, casY + 0.5, casingW - 1, casingH - 1, 2.2);
        }

        // Layer B: Crisp recessed SMD LED emitter aperture lens
        ctx.globalAlpha = Math.min(0.96, 0.28 + intensity * 0.68);
        ctx.fillStyle = fillCss;
        if (isMobileDraw) {
          ctx.fillRect(dX, dY, dieW, dieH);
        } else {
          fillRoundedRect(ctx, dX, dY, dieW, dieH, 1.8);
        }

        // Layer C: Controlled centered optical die aperture highlight (tinted, never blown-out pure neon white)
        if (hotCore > 0.1) {
          ctx.globalAlpha = Math.min(0.54, intensity * hotCore);
          ctx.drawImage(coreSpotCanvas, cx - spotHalfW, cy - spotHalfH);
          if (hotCore >= 0.42) {
            ctx.globalAlpha = Math.min(0.46, intensity * hotCore * 0.68);
            ctx.fillStyle = coreCss;
            ctx.fillRect(cx - coreW * 0.5, cy - coreH * 0.5, coreW, coreH);
          }
        }
      }
    }

    ctx.globalAlpha = 1;
    texture.needsUpdate = true;
    return true;
  };

  // Throttle same-mode redraw cadence on mobile to 8 Hz (12 Hz desktop) while keeping mode transitions instant
  const minUpdateInterval = tier === "mobile" ? 1 / 8 : 1 / 12;
  const update = (mode: UnoMatrixMode, time: number): void => {
    if (disposed) return;
    if (mode === lastMode && Math.abs(time - lastDrawTime) < minUpdateInterval) {
      return;
    }
    lastMode = mode;
    lastDrawTime = time;
    drawFrame(mode, time);
  };

  // Paint instant low-cost boot frame (<0.08 ms)
  update("patrol", 0);

  // Build full 0603 SMD pixel aperture substrate + optical die core sprite asynchronously (reusing tier cache if baked)
  let substrateRow = 0;
  let substrateInitialized = false;
  const cancelUpgrade = enqueueDeferredJob(
    `uno-led-matrix:${tier}`,
    0.5,
    (sliceDeadlineMs) => {
      if (disposed) return true;

      const existingAssets = unoMatrixAssetCache.get(tier);
      if (
        existingAssets &&
        existingAssets.substrate.width === W &&
        existingAssets.substrate.height === H
      ) {
        existingAssets.refCount += 1;
        ownedSharedAssets = existingAssets;
        substrateCanvas = existingAssets.substrate;
        coreSpotCanvas = existingAssets.coreSpot;
        const fullTarget = makeCanvas(W, H);
        const prevCanvas = activeCanvas;
        activeCanvas = fullTarget.canvas;
        activeCtx = fullTarget.ctx;
        highResReady = true;
        drawFrame(lastMode ?? "patrol", Number.isFinite(lastDrawTime) ? lastDrawTime : 0);
        upgradeCanvasTextures(liveSet, prevCanvas, activeCanvas, true);
        return true;
      }

      if (!substrateInitialized) {
        scratchSubstrate = createScratchCanvas(W, H);
        const sctx = scratchSubstrate.ctx;
        const framePad = tier === "mobile" ? 1.5 : 3;
        sctx.fillStyle = "#010307";
        sctx.fillRect(0, 0, W, H);
        sctx.fillStyle = "#03060e";
        sctx.fillRect(
          PAD_X - framePad,
          PAD_Y - framePad,
          COLS * PITCH_X + framePad * 2,
          ROWS * PITCH_Y + framePad * 2,
        );
        sctx.strokeStyle = "#162236";
        sctx.lineWidth = tier === "mobile" ? 1.5 : 2;
        sctx.strokeRect(1, 1, W - 2, H - 2);
        sctx.strokeStyle = "rgba(68, 94, 134, 0.34)";
        sctx.lineWidth = 1;
        sctx.strokeRect(
          PAD_X - framePad - 0.5,
          PAD_Y - framePad - 0.5,
          COLS * PITCH_X + (framePad + 0.5) * 2,
          ROWS * PITCH_Y + (framePad + 0.5) * 2,
        );

        // Deep matte optical light-baffle trenches separating every column and row
        sctx.strokeStyle = "#010204";
        sctx.lineWidth = tier === "mobile" ? 1.8 : 2.8;
        sctx.beginPath();
        for (let c = 1; c < COLS; c++) {
          const gx = PAD_X + c * PITCH_X;
          sctx.moveTo(gx, PAD_Y - 1);
          sctx.lineTo(gx, H - PAD_Y + 1);
        }
        for (let r = 1; r < ROWS; r++) {
          const gy = PAD_Y + r * PITCH_Y;
          sctx.moveTo(PAD_X - 1, gy);
          sctx.lineTo(W - PAD_X + 1, gy);
        }
        sctx.stroke();
        substrateInitialized = true;
        if (nowMs() >= sliceDeadlineMs) {
          return false;
        }
      }

      const sctx = scratchSubstrate!.ctx;
      const isMobileSub = tier === "mobile";
      const casRadius = isMobileSub ? 1.6 : 2.6;
      const dieRadius = isMobileSub ? 1.1 : 1.8;
      while (substrateRow < ROWS) {
        const bandEnd = Math.min(ROWS, substrateRow + (isMobileSub ? 4 : 2));
        if (isMobileSub) {
          // Fast batched rect + single-path stroke pass on mobile 256x128 (eliminates 416 quadraticCurveTo rounded rects)
          sctx.fillStyle = "rgba(176, 138, 56, 0.28)";
          for (let r = substrateRow; r < bandEnd; r++) {
            const padY = PAD_Y + r * PITCH_Y + (PITCH_Y - padH) * 0.5;
            for (let c = 0; c < COLS; c++) {
              const casX = PAD_X + c * PITCH_X + pitchGapX;
              sctx.fillRect(casX - padW, padY, padW, padH);
              sctx.fillRect(casX + casingW, padY, padW, padH);
            }
          }
          sctx.fillStyle = "#060a14";
          for (let r = substrateRow; r < bandEnd; r++) {
            const casY = PAD_Y + r * PITCH_Y + pitchGapY;
            for (let c = 0; c < COLS; c++) {
              sctx.fillRect(PAD_X + c * PITCH_X + pitchGapX, casY, casingW, casingH);
            }
          }
          sctx.strokeStyle = "rgba(38, 56, 84, 0.44)";
          sctx.lineWidth = 0.75;
          sctx.beginPath();
          for (let r = substrateRow; r < bandEnd; r++) {
            const casY = PAD_Y + r * PITCH_Y + pitchGapY;
            for (let c = 0; c < COLS; c++) {
              sctx.rect(PAD_X + c * PITCH_X + pitchGapX + 0.5, casY + 0.5, casingW - 1, casingH - 1);
            }
          }
          sctx.stroke();
          sctx.fillStyle = "#020409";
          for (let r = substrateRow; r < bandEnd; r++) {
            const dY = PAD_Y + r * PITCH_Y + pitchGapY + dieInsetY;
            for (let c = 0; c < COLS; c++) {
              sctx.fillRect(PAD_X + c * PITCH_X + pitchGapX + dieInsetX, dY, dieW, dieH);
            }
          }
          sctx.fillStyle = "rgba(44, 66, 98, 0.24)";
          for (let r = substrateRow; r < bandEnd; r++) {
            const cy = PAD_Y + r * PITCH_Y + PITCH_Y * 0.5 - 0.8;
            for (let c = 0; c < COLS; c++) {
              sctx.fillRect(PAD_X + c * PITCH_X + PITCH_X * 0.5 - 0.8, cy, 1.6, 1.6);
            }
          }
        } else {
          for (let r = substrateRow; r < bandEnd; r++) {
            const cellY = PAD_Y + r * PITCH_Y;
            const casY = cellY + pitchGapY;
            const padY = cellY + (PITCH_Y - padH) * 0.5;
            const dY = casY + dieInsetY;
            for (let c = 0; c < COLS; c++) {
              const cellX = PAD_X + c * PITCH_X;
              const casX = cellX + pitchGapX;
              const dX = casX + dieInsetX;

              // Delicate matte ENIG gold side solder fillets flanking each 0603 diode package
              sctx.fillStyle = "rgba(176, 138, 56, 0.28)";
              sctx.fillRect(casX - padW, padY, padW, padH);
              sctx.fillRect(casX + casingW, padY, padW, padH);
              sctx.fillStyle = "rgba(230, 198, 114, 0.22)";
              sctx.fillRect(casX - padW, padY, padW, 1.2);
              sctx.fillRect(casX + casingW, padY, padW, 1.2);

              // Recessed dark-ceramic 0603 SMD LED housing + crisp chamfered aperture bezel
              sctx.fillStyle = "#060a14";
              fillRoundedRect(sctx, casX, casY, casingW, casingH, casRadius);
              sctx.strokeStyle = "rgba(38, 56, 84, 0.44)";
              sctx.lineWidth = 1;
              strokeRoundedRect(sctx, casX + 0.5, casY + 0.5, casingW - 1, casingH - 1, Math.max(1, casRadius - 0.3));

              // Deep matte optical emitter aperture well + subtle unlit silicon bond-pad dot
              sctx.fillStyle = "#020409";
              fillRoundedRect(sctx, dX, dY, dieW, dieH, dieRadius);
              sctx.strokeStyle = "rgba(28, 42, 66, 0.32)";
              sctx.lineWidth = 0.75;
              strokeRoundedRect(sctx, dX + 0.4, dY + 0.4, dieW - 0.8, dieH - 0.8, Math.max(0.8, dieRadius - 0.3));
              sctx.fillStyle = "rgba(44, 66, 98, 0.24)";
              sctx.fillRect(
                cellX + PITCH_X * 0.5 - 0.8,
                cellY + PITCH_Y * 0.5 - 0.8,
                1.6,
                1.6,
              );
            }
          }
        }
        substrateRow = bandEnd;
        if (nowMs() >= sliceDeadlineMs) {
          return false;
        }
      }

      if (!scratchCoreSpot) {
        scratchCoreSpot = createScratchCanvas(SPOT_W, SPOT_H);
        const gctx = scratchCoreSpot.ctx;
        const rad = Math.min(spotHalfW, spotHalfH) * 0.88;
        const grad = gctx.createRadialGradient(spotHalfW, spotHalfH, 0.4, spotHalfW, spotHalfH, rad);
        grad.addColorStop(0, "rgba(220, 236, 255, 0.56)");
        grad.addColorStop(0.32, "rgba(186, 218, 255, 0.24)");
        grad.addColorStop(0.66, "rgba(148, 194, 255, 0.06)");
        grad.addColorStop(1, "rgba(148, 194, 255, 0)");
        gctx.fillStyle = grad;
        gctx.fillRect(0, 0, SPOT_W, SPOT_H);
        if (nowMs() >= sliceDeadlineMs) {
          return false;
        }
      }

      const sharedEntry: UnoMatrixSharedAssets = {
        substrate: scratchSubstrate!.canvas,
        coreSpot: scratchCoreSpot.canvas,
        refCount: 1,
      };
      unoMatrixAssetCache.set(tier, sharedEntry);
      ownedSharedAssets = sharedEntry;
      substrateCanvas = sharedEntry.substrate;
      coreSpotCanvas = sharedEntry.coreSpot;
      scratchSubstrate = null;
      scratchCoreSpot = null;

      const fullTarget = makeCanvas(W, H);
      const prevCanvas = activeCanvas;
      activeCanvas = fullTarget.canvas;
      activeCtx = fullTarget.ctx;
      highResReady = true;
      drawFrame(lastMode ?? "patrol", Number.isFinite(lastDrawTime) ? lastDrawTime : 0);
      upgradeCanvasTextures(liveSet, prevCanvas, activeCanvas, true);
      return true;
    },
    "primary",
    () => {
      // Release any mid-flight scratch canvases immediately if cancelled via clearProceduralTextureCache("all")
      if (!highResReady) {
        releaseCanvasMemory(scratchSubstrate?.canvas);
        releaseCanvasMemory(scratchCoreSpot?.canvas);
        scratchSubstrate = null;
        scratchCoreSpot = null;
      }
    },
  );

  return {
    texture,
    update,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelUpgrade();
      liveSet.clear();
      texture.dispose();
      releaseCanvasMemory(activeCanvas);
      if (placeholder.canvas !== activeCanvas) {
        releaseCanvasMemory(placeholder.canvas);
      }
      releaseCanvasMemory(scratchSubstrate?.canvas);
      releaseCanvasMemory(scratchCoreSpot?.canvas);
      scratchSubstrate = null;
      scratchCoreSpot = null;
      if (ownedSharedAssets) {
        ownedSharedAssets.refCount = Math.max(0, ownedSharedAssets.refCount - 1);
        if (ownedSharedAssets.refCount === 0) {
          if (unoMatrixAssetCache.get(tier) === ownedSharedAssets) {
            unoMatrixAssetCache.delete(tier);
          }
          releaseCanvasMemory(ownedSharedAssets.substrate);
          releaseCanvasMemory(ownedSharedAssets.coreSpot);
        }
        ownedSharedAssets = null;
      }
      substrateCanvas = null;
      coreSpotCanvas = null;
    },
  };
}

/** 4a. Directional CNC Brushed Anodized Aluminum & Stainless Normal Map (512x512 desktop / 128x128 mobile, tiny boot placeholder + <=3 ms resumable slices) */
function createBrushedNormal(
  maxAnisotropy: number,
  tier: TextureTier,
): THREE.CanvasTexture {
  const cacheKey = `brushed-normal:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    return registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, false, true, maxAnisotropy),
    );
  }

  // Instant hero-boot tiny 1x1 flat normal placeholder (<0.02 ms, zero pixel loops, shared THREE.Source)
  const placeholder = makeSolidPlaceholder(1, "#8080ff");
  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  const S = resolveTierSize(tier, 512, 128);
  const mask = S - 1;
  const scale = S / 256;
  const streakCount = S >= 512 ? 520 : Math.round(300 * scale);
  let height: Float32Array | null = null;
  let smoothed: Float32Array | null = null;
  let target: ReturnType<typeof createScratchCanvas> | null = null;
  let img: ImageData | null = null;
  let data32: Uint32Array | null = null;
  let rand: (() => number) | null = null;
  let rawRow: Float32Array | null = null;
  let rowPhase: Float32Array | null = null;
  let cosX1: Float32Array | null = null;
  let sinX1: Float32Array | null = null;
  let baseFillRow = 0;
  let streakIdx = 0;
  let smoothRow = 0;
  let normalRow = 0;

  entry.cleanup = () => {
    releaseScratchF32(height);
    releaseScratchF32(smoothed);
    releaseScratchImageData(img);
    height = null;
    smoothed = null;
    target = null;
    img = null;
    data32 = null;
    rand = null;
    rawRow = null;
    rowPhase = null;
    cosX1 = null;
    sinX1 = null;
  };

  enqueueEntryJob(entry, `${cacheKey}:height`, 1.5, (sliceDeadlineMs) => {
    if (entry.disposed) return true;
    if (!height) {
      rand = createSeededRandom(0x5079726f);
      const noise = getSharedNoiseTable(S * 2);
      const noiseMask = noise.length - 1;
      // Multi-scale 320-grit CNC 6061-T6 belt-sanded cross-grain profile filtered with [0.16, 0.68, 0.16] AA:
      // macro + mid belt bands survive trilinear mipmapping cleanly across Hero & talk.html while fine grit stays crisp with zero Nyquist sparkle
      rawRow = new Float32Array(S);
      rowPhase = new Float32Array(S);
      const fineOctave = S >= 512 ? 139 : 79;
      for (let y = 0; y < S; y++) {
        const t = (y / S) * Math.PI * 2;
        rawRow[y] =
          Math.sin(t * 17) * 0.16 +
          Math.sin(t * 37 + 0.8) * 0.22 +
          Math.sin(t * 73 + 1.4) * 0.24 +
          Math.cos(t * fineOctave + 0.6) * 0.14 +
          noise[(y + 4099) & noiseMask] * 0.54;
        rowPhase[y] = (noise[(y + 8209) & noiseMask] + 0.5) * Math.PI * 2;
      }

      cosX1 = new Float32Array(S);
      sinX1 = new Float32Array(S);
      for (let x = 0; x < S; x++) {
        const ang = (x / S) * Math.PI * 2;
        cosX1[x] = Math.cos(ang);
        sinX1[x] = Math.sin(ang);
      }

      height = acquireScratchF32(S * S);
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    const fillBand = S >= 512 ? 8 : 16;
    while (baseFillRow < S) {
      const bandEnd = Math.min(S, baseFillRow + fillBand);
      const rRow = rawRow!;
      const rPhase = rowPhase!;
      const cX = cosX1!;
      const sX = sinX1!;
      for (let y = baseFillRow; y < bandEnd; y++) {
        const base =
          rRow[(y - 1) & mask] * 0.16 +
          rRow[y] * 0.68 +
          rRow[(y + 1) & mask] * 0.16;
        const cP = Math.cos(rPhase[y]) * 0.036;
        const sP = Math.sin(rPhase[y]) * 0.036;
        const rowOff = y * S;
        for (let x = 0; x < S; x++) {
          height[rowOff + x] = base + cX[x] * cP - sX[x] * sP;
        }
      }
      baseFillRow = bandEnd;
      if (nowMs() >= sliceDeadlineMs) return false;
    }
    rawRow = null;
    rowPhase = null;
    cosX1 = null;
    sinX1 = null;

    // Dual-population CNC 6061 aluminum abrasive tracks: long dense satin hairlines (45%..95% span)
    // + deeper 3-row feathered [0.15, 0.70, 0.15] grit cuts with crisp asymmetric micro-burr shoulder
    const rFn = rand!;
    const streakBand = S >= 512 ? 12 : 16;
    while (streakIdx < streakCount) {
      const end = Math.min(streakCount, streakIdx + streakBand);
      for (let i = streakIdx; i < end; i++) {
        const y = Math.floor(rFn() * S);
        const yUp = (y - 1) & mask;
        const yDn = (y + 1) & mask;
        const xStart = Math.floor(rFn() * S);
        const isDeepGrit = (i & 3) === 0;
        const len = Math.max(
          28,
          Math.round(((isDeepGrit ? 0.56 : 0.46) + rFn() * 0.44) * S),
        );
        const sign = rFn() > 0.5 ? 1 : -1;
        const depth = sign * (isDeepGrit ? 0.42 + rFn() * 0.38 : 0.20 + rFn() * 0.26);
        const rowOff = y * S;
        const upOff = yUp * S;
        const dnOff = yDn * S;
        const invLen = 1 / len;
        const mainDepth = depth * 0.70;
        const shoulderUp = isDeepGrit ? -depth * 0.20 : depth * 0.15;
        const shoulderDn = depth * 0.15;
        for (let k = 0; k < len; k++) {
          const u = (k + 0.5) * invLen;
          // Smooth raised-cosine longitudinal taper (4u(1-u) approximates sin(pi*u) without trig)
          const env = 4 * u * (1 - u);
          const x = (xStart + k) & mask;
          height[rowOff + x] += mainDepth * env;
          height[upOff + x] += shoulderUp * env;
          height[dnOff + x] += shoulderDn * env;
        }
      }
      streakIdx = end;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    // 3-tap [0.25, 0.50, 0.25] longitudinal X smoothing eliminates horizontal chatter for silky 6061 anisotropy
    if (!smoothed) {
      smoothed = acquireScratchF32(S * S);
    }
    const smoothBand = S >= 512 ? 8 : 16;
    while (smoothRow < S) {
      const bandEnd = Math.min(S, smoothRow + smoothBand);
      for (let y = smoothRow; y < bandEnd; y++) {
        const rowOff = y * S;
        for (let x = 0; x < S; x++) {
          smoothed[rowOff + x] =
            height[rowOff + ((x - 1) & mask)] * 0.25 +
            height[rowOff + x] * 0.5 +
            height[rowOff + ((x + 1) & mask)] * 0.25;
        }
      }
      smoothRow = bandEnd;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    releaseScratchF32(height);
    height = null;
    target = createScratchCanvas(S, S, { willReadFrequently: true });
    entry.scratchCanvases.add(target.canvas);
    img = acquireScratchImageData(target.ctx, S, S);
    data32 = IS_LITTLE_ENDIAN ? new Uint32Array(img.data.buffer) : null;
    rand = null;
    return true;
  });

  enqueueEntryJob(entry, `${cacheKey}:normal`, 1.6, (sliceDeadlineMs) => {
    if (entry.disposed || !smoothed || !target || !img) {
      entry.cleanup?.();
      return true;
    }
    const data = img.data;
    // 14.5:1 anisotropic CNC brushed 6061 aluminum gradient gains: mirror-calm along X grain, high-contrast micro-ridge slopes across Y
    const resGain = S >= 512 ? 1.18 : 1.0;
    const strengthX = 0.13 * resGain;
    const strengthY = 1.88 * resGain;
    const normalBand = S >= 512 ? 4 : 8;

    while (normalRow < S) {
      const bandEnd = Math.min(S, normalRow + normalBand);
      for (let y = normalRow; y < bandEnd; y++) {
        const rowOff = y * S;
        const prevOff = ((y - 1) & mask) * S;
        const nextOff = ((y + 1) & mask) * S;

        for (let x = 0; x < S; x++) {
          const xPrev = (x - 1) & mask;
          const xNext = (x + 1) & mask;

          // Horizontally-weighted 3x3 Sobel suppresses horizontal speckle for cohesive directional rim-light streaks
          const dhdx = (smoothed[rowOff + xNext] - smoothed[rowOff + xPrev]) * 0.5;
          const dhdy =
            ((smoothed[nextOff + xPrev] + 2 * smoothed[nextOff + x] + smoothed[nextOff + xNext]) -
              (smoothed[prevOff + xPrev] + 2 * smoothed[prevOff + x] + smoothed[prevOff + xNext])) *
            0.125;

          writeNormalPixel(data32, data, rowOff + x, -dhdx * strengthX, dhdy * strengthY);
        }
      }
      normalRow = bandEnd;
      if (normalRow < S && nowMs() >= sliceDeadlineMs) {
        return false;
      }
    }

    target.ctx.putImageData(img, 0, 0);
    commitCanvasEntryUpgrade(entry, target.canvas, true);
    entry.cleanup?.();
    return true;
  });

  return registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, false, true, maxAnisotropy),
  );
}

/** 4b. Diamond-pattern knurled brass standoff normal map (128x128 desktop / 32x32 mobile seamless single-diamond tile repeated 8x8 on GPU; 2x crisper facets on desktop, 4x less VRAM on mobile) */
function createKnurledNormal(
  maxAnisotropy: number,
  tier: TextureTier,
): THREE.CanvasTexture {
  const cacheKey = `knurled-normal:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    const tex = registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, false, true, maxAnisotropy),
    );
    tex.repeat.set(8, 8);
    tex.needsUpdate = true;
    return tex;
  }

  // Instant hero-boot tiny 1x1 flat normal placeholder (<0.02 ms, zero pixel loops, shared THREE.Source)
  const placeholder = makeSolidPlaceholder(1, "#8080ff");
  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  const T = resolveTierSize(tier, 128, 32);
  const tMask = T - 1;
  let h: Float32Array | null = null;
  let tile: ReturnType<typeof createScratchCanvas> | null = null;
  let tImg: ImageData | null = null;
  let t32: Uint32Array | null = null;
  let heightRow = 0;
  let rowCursor = 0;

  entry.cleanup = () => {
    releaseScratchF32(h);
    releaseScratchImageData(tImg);
    h = null;
    tile = null;
    tImg = null;
    t32 = null;
  };

  enqueueEntryJob(entry, `${cacheKey}:build`, 1.7, (sliceDeadlineMs) => {
    if (entry.disposed) {
      entry.cleanup?.();
      return true;
    }

    if (!h) {
      h = acquireScratchF32(T * T);
    }

    // Precision machined C36000 diamond knurl: sharp 45-deg pyramid flanks with smooth micro-chamfered
    // top crown plateau (0.82) & V-groove root to prevent diagonal stair-stepping under studio rim light
    const bevelSpan = 0.045;
    const plateauStart = 0.82 - bevelSpan;
    const rootEnd = 0.05;
    while (heightRow < T) {
      const bandEnd = Math.min(T, heightRow + 16);
      for (let y = heightRow; y < bandEnd; y++) {
        const v = (y + 0.5) / T;
        const rowOff = y * T;
        for (let x = 0; x < T; x++) {
          const u = (x + 0.5) / T;
          const d1 = ((u + v) % 1 + 1) % 1;
          const d2 = ((u - v) % 1 + 1) % 1;
          const t1 = 1 - Math.abs(2 * d1 - 1);
          const t2 = 1 - Math.abs(2 * d2 - 1);
          let m = t1 < t2 ? t1 : t2;
          if (m > plateauStart) {
            const k = m >= 0.82 ? 1 : (m - plateauStart) / bevelSpan;
            // Smooth C1 bevel roll-off onto the flat diamond land
            m = plateauStart + bevelSpan * (k - 0.5 * k * k);
          } else if (m < rootEnd) {
            const k = m / rootEnd;
            m = rootEnd * 0.5 * k * k;
          }
          h[rowOff + x] = m;
        }
      }
      heightRow = bandEnd;
      if (heightRow < T && nowMs() >= sliceDeadlineMs) return false;
    }

    if (!tile) {
      tile = createScratchCanvas(T, T, { willReadFrequently: true });
      entry.scratchCanvases.add(tile.canvas);
      tImg = acquireScratchImageData(tile.ctx, T, T);
      t32 = IS_LITTLE_ENDIAN ? new Uint32Array(tImg.data.buffer) : null;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    const tData = tImg!.data;
    // Periodic 3x3 Sobel eliminates 45-degree diagonal aliasing while preserving crisp diamond facet catchlights
    const strength = 5.8 * (T / 32);
    while (rowCursor < T) {
      const bandEnd = Math.min(T, rowCursor + 16);
      for (let y = rowCursor; y < bandEnd; y++) {
        const prevOff = ((y - 1) & tMask) * T;
        const nextOff = ((y + 1) & tMask) * T;
        const rowOff = y * T;
        for (let x = 0; x < T; x++) {
          const xPrev = (x - 1) & tMask;
          const xNext = (x + 1) & tMask;

          const hTL = h[prevOff + xPrev];
          const hTC = h[prevOff + x];
          const hTR = h[prevOff + xNext];
          const hML = h[rowOff + xPrev];
          const hMR = h[rowOff + xNext];
          const hBL = h[nextOff + xPrev];
          const hBC = h[nextOff + x];
          const hBR = h[nextOff + xNext];

          const dhdx = (hTR + 2 * hMR + hBR - (hTL + 2 * hML + hBL)) * 0.125;
          const dhdy = (hBL + 2 * hBC + hBR - (hTL + 2 * hTC + hTR)) * 0.125;

          writeNormalPixel(t32, tData, rowOff + x, -dhdx * strength, dhdy * strength);
        }
      }
      rowCursor = bandEnd;
      if (rowCursor < T && nowMs() >= sliceDeadlineMs) {
        return false;
      }
    }

    tile.ctx.putImageData(tImg!, 0, 0);
    // Commit seamless single-diamond tile directly with GPU repeat(8, 8) — zero redundant 2x2 blit canvas!
    const finishedCanvas = tile.canvas;
    tile = null;
    commitCanvasEntryUpgrade(entry, finishedCanvas, true);
    entry.cleanup?.();
    return true;
  });

  const tex = registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, false, true, maxAnisotropy),
  );
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  return tex;
}

/** 4c. Subtle micro-satin matte cast acrylic normal map (128x128 desktop / 64x64 mobile seamless tile repeated 4x4 on GPU; tiny boot placeholder + <=4 ms chunked slices) */
function createAcrylicSatinNormal(
  maxAnisotropy: number,
  tier: TextureTier,
): THREE.CanvasTexture {
  const cacheKey = `acrylic-satin-normal:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    const tex = registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, false, true, maxAnisotropy),
    );
    tex.repeat.set(4, 4);
    tex.needsUpdate = true;
    return tex;
  }

  // Instant hero-boot tiny 1x1 flat normal placeholder (<0.02 ms, zero pixel loops, shared THREE.Source)
  const placeholder = makeSolidPlaceholder(1, "#8080ff");
  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  const S = resolveTierSize(tier, 128, 64);
  const mask = S - 1;
  let raw: Float32Array | null = null;
  let smooth: Float32Array | null = null;
  let target: ReturnType<typeof createScratchCanvas> | null = null;
  let img: ImageData | null = null;
  let data32: Uint32Array | null = null;
  let noiseTable: Float32Array | null = null;
  let sin3x: Float32Array | null = null;
  let cos3x: Float32Array | null = null;
  let sin5x: Float32Array | null = null;
  let cos5x: Float32Array | null = null;
  let sin2y: Float32Array | null = null;
  let cos2y: Float32Array | null = null;
  let sin4y: Float32Array | null = null;
  let cos4y: Float32Array | null = null;
  let rawRowIdx = 0;
  let smoothRow = 0;
  let normalRow = 0;

  entry.cleanup = () => {
    releaseScratchF32(raw);
    releaseScratchF32(smooth);
    releaseScratchImageData(img);
    raw = null;
    smooth = null;
    target = null;
    img = null;
    data32 = null;
    noiseTable = null;
    sin3x = null;
    cos3x = null;
    sin5x = null;
    cos5x = null;
    sin2y = null;
    cos2y = null;
    sin4y = null;
    cos4y = null;
  };

  enqueueEntryJob(entry, `${cacheKey}:height`, 1.8, (sliceDeadlineMs) => {
    if (entry.disposed) return true;
    if (!raw) {
      noiseTable = getSharedNoiseTable(S * S);
      sin3x = new Float32Array(S);
      cos3x = new Float32Array(S);
      sin5x = new Float32Array(S);
      cos5x = new Float32Array(S);
      sin2y = new Float32Array(S);
      cos2y = new Float32Array(S);
      sin4y = new Float32Array(S);
      cos4y = new Float32Array(S);
      for (let i = 0; i < S; i++) {
        const t = (i / S) * Math.PI * 2;
        sin3x[i] = Math.sin(t * 3);
        cos3x[i] = Math.cos(t * 3);
        sin5x[i] = Math.sin(t * 5 + 0.8);
        cos5x[i] = Math.cos(t * 5 + 0.8);
        sin2y[i] = Math.sin(t * 2);
        cos2y[i] = Math.cos(t * 2);
        sin4y[i] = Math.sin(t * 4);
        cos4y[i] = Math.cos(t * 4);
      }

      raw = acquireScratchF32(S * S);
      smooth = acquireScratchF32(S * S);
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    while (rawRowIdx < S) {
      const bandEnd = Math.min(S, rawRowIdx + 32);
      const nTab = noiseTable!;
      const nMask = nTab.length - 1;
      const s3x = sin3x!;
      const c3x = cos3x!;
      const s5x = sin5x!;
      const c5x = cos5x!;
      const s2yArr = sin2y!;
      const c2yArr = cos2y!;
      const s4yArr = sin4y!;
      const c4yArr = cos4y!;
      for (let y = rawRowIdx; y < bandEnd; y++) {
        const rowOff = y * S;
        const s2y = s2yArr[y];
        const c2y = c2yArr[y];
        const s4y = s4yArr[y];
        const c4y = c4yArr[y];
        for (let x = 0; x < S; x++) {
          const undulation =
            (s3x[x] * c2y + c3x[x] * s2y) * 0.12 +
            (c5x[x] * c4y + s5x[x] * s4y) * 0.08;
          raw[rowOff + x] = nTab[(rowOff + x + 1013) & nMask] + undulation;
        }
      }
      rawRowIdx = bandEnd;
      if (nowMs() >= sliceDeadlineMs) return false;
    }
    noiseTable = null;
    sin3x = null;
    cos3x = null;
    sin5x = null;
    cos5x = null;
    sin2y = null;
    cos2y = null;
    sin4y = null;
    cos4y = null;

    while (smoothRow < S) {
      const bandEnd = Math.min(S, smoothRow + 16);
      for (let y = smoothRow; y < bandEnd; y++) {
        const rowOff = y * S;
        const prevOff = ((y - 1) & mask) * S;
        const nextOff = ((y + 1) & mask) * S;
        for (let x = 0; x < S; x++) {
          const xPrev = (x - 1) & mask;
          const xNext = (x + 1) & mask;
          const acc =
            raw[rowOff + x] * 4 +
            (raw[rowOff + xPrev] + raw[rowOff + xNext] + raw[prevOff + x] + raw[nextOff + x]) * 2 +
            (raw[prevOff + xPrev] + raw[prevOff + xNext] + raw[nextOff + xPrev] + raw[nextOff + xNext]);
          smooth![rowOff + x] = acc * 0.0625;
        }
      }
      smoothRow = bandEnd;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    releaseScratchF32(raw);
    raw = null;
    target = createScratchCanvas(S, S, { willReadFrequently: true });
    entry.scratchCanvases.add(target.canvas);
    img = acquireScratchImageData(target.ctx, S, S);
    data32 = IS_LITTLE_ENDIAN ? new Uint32Array(img.data.buffer) : null;
    return true;
  });

  enqueueEntryJob(entry, `${cacheKey}:normal`, 1.85, (sliceDeadlineMs) => {
    if (entry.disposed || !smooth || !target || !img) {
      entry.cleanup?.();
      return true;
    }
    const data = img.data;
    const strength = 0.42;

    while (normalRow < S) {
      const bandEnd = Math.min(S, normalRow + 16);
      for (let y = normalRow; y < bandEnd; y++) {
        const rowOff = y * S;
        const prevOff = ((y - 1) & mask) * S;
        const nextOff = ((y + 1) & mask) * S;

        for (let x = 0; x < S; x++) {
          const xPrev = (x - 1) & mask;
          const xNext = (x + 1) & mask;

          const dhdx = (smooth[rowOff + xNext] - smooth[rowOff + xPrev]) * 0.5;
          const dhdy = (smooth[nextOff + x] - smooth[prevOff + x]) * 0.5;

          writeNormalPixel(data32, data, rowOff + x, -dhdx * strength, dhdy * strength);
        }
      }
      normalRow = bandEnd;
      if (normalRow < S && nowMs() >= sliceDeadlineMs) {
        return false;
      }
    }

    target.ctx.putImageData(img, 0, 0);
    commitCanvasEntryUpgrade(entry, target.canvas, true);
    entry.cleanup?.();
    return true;
  });

  const tex = registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, false, true, maxAnisotropy),
  );
  tex.repeat.set(4, 4);
  tex.needsUpdate = true;
  return tex;
}

/** 4d. Ribbed vulcanized rubber tire tread normal & roughness maps (256x256 desktop / 128x128 mobile, tiny boot placeholder + <=3.5 ms chunked slices) */
function createRubberStippleTextures(
  maxAnisotropy: number,
  tier: TextureTier,
): {
  rubberStippleNormal: THREE.CanvasTexture;
  rubberStippleRoughness: THREE.CanvasTexture;
} {
  const wrapRubber = (entry: DeferredBundleEntry) => {
    const rubberStippleNormal = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.norm, false, true, maxAnisotropy),
      entry.channelLiveTextures.norm,
    );
    const rubberStippleRoughness = registerLiveTexture(
      entry.liveTextures,
      finalizeTexture(entry.canvases.rough, false, true, maxAnisotropy),
      entry.channelLiveTextures.rough,
    );
    rubberStippleNormal.repeat.set(4, 4);
    rubberStippleRoughness.repeat.set(4, 4);
    rubberStippleNormal.needsUpdate = true;
    rubberStippleRoughness.needsUpdate = true;
    return { rubberStippleNormal, rubberStippleRoughness };
  };

  const cacheKey = `rubber-stipple:${tier}`;
  const cached = canvasBundleCache.get(cacheKey);
  if (cached) {
    return wrapRubber(cached);
  }

  // Instant hero-boot tiny 1x1 placeholders (<0.03 ms, zero pixel loops, zero Frame-1 mipmaps)
  const entry: DeferredBundleEntry = {
    canvases: {
      norm: makeSolidPlaceholder(1, "#8080ff"),
      rough: makeSolidPlaceholder(1, gray(0.84)),
    },
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    channelLiveTextures: {
      norm: new Set(),
      rough: new Set(),
    },
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasBundleCache.set(cacheKey, entry);

  const S = resolveTierSize(tier, 256, 128);
  const mask = S - 1;

  interface RubberPipelineState {
    fine: Float32Array;
    height: Float32Array;
    sipeMaskBuf: Float32Array;
    ribProfileY: Float32Array;
    sin4x: Float32Array;
    cos4x: Float32Array;
    sin7x: Float32Array;
    cos7x: Float32Array;
    sin3y: Float32Array;
    cos3y: Float32Array;
    sin5y: Float32Array;
    cos5y: Float32Array;
    normTarget: ReturnType<typeof createScratchCanvas> | null;
    roughTarget: ReturnType<typeof createScratchCanvas> | null;
    nImg: ImageData | null;
    rImg: ImageData | null;
    n32: Uint32Array | null;
    r32: Uint32Array | null;
    smoothRow: number;
    synthRow: number;
    commitStage: number;
  }

  let st: RubberPipelineState | null = null;
  entry.cleanup = () => {
    if (st) {
      releaseScratchF32(st.height);
      releaseScratchF32(st.sipeMaskBuf);
      releaseScratchImageData(st.nImg);
      releaseScratchImageData(st.rImg);
      st = null;
    }
  };

  enqueueEntryJob(entry, `${cacheKey}:init`, 1.2, (sliceDeadlineMs) => {
    if (entry.disposed) return true;
    if (!st) {
      const fine = getSharedNoiseTable(S * S);
      const ribProfileY = new Float32Array(S);
      const sin4x = new Float32Array(S);
      const cos4x = new Float32Array(S);
      const sin7x = new Float32Array(S);
      const cos7x = new Float32Array(S);
      const sin3y = new Float32Array(S);
      const cos3y = new Float32Array(S);
      const sin5y = new Float32Array(S);
      const cos5y = new Float32Array(S);
      for (let i = 0; i < S; i++) {
        const t = (i / S) * Math.PI * 2;
        sin4x[i] = Math.sin(t * 4);
        cos4x[i] = Math.cos(t * 4);
        sin7x[i] = Math.sin(t * 7 + 1.1);
        cos7x[i] = Math.cos(t * 7 + 1.1);
        sin3y[i] = Math.sin(t * 3);
        cos3y[i] = Math.cos(t * 3);
        sin5y[i] = Math.sin(t * 5);
        cos5y[i] = Math.cos(t * 5);

        // 8 seamless circumferential vulcanized tread micro-ribs per tile (plump flat crown + crisp beveled mold channels)
        const ribPhase = ((i * 8) / S) % 1;
        const distFromGroove = ribPhase < 0.5 ? ribPhase * 2 : (1 - ribPhase) * 2;
        const tEdge = distFromGroove < 0.24 ? distFromGroove / 0.24 : 1.0;
        const smoothEdge = tEdge * tEdge * (3 - 2 * tEdge);
        const crownArch = 0.92 + 0.08 * Math.sin(Math.PI * ribPhase);
        ribProfileY[i] = smoothEdge * crownArch;
      }

      st = {
        fine,
        height: acquireScratchF32(S * S),
        sipeMaskBuf: acquireScratchF32(S * S),
        ribProfileY,
        sin4x,
        cos4x,
        sin7x,
        cos7x,
        sin3y,
        cos3y,
        sin5y,
        cos5y,
        normTarget: null,
        roughTarget: null,
        nImg: null,
        rImg: null,
        n32: null,
        r32: null,
        smoothRow: 0,
        synthRow: 0,
        commitStage: 0,
      };
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (!st.normTarget) {
      const normTarget = createScratchCanvas(S, S, { willReadFrequently: true });
      entry.scratchCanvases.add(normTarget.canvas);
      const nImg = acquireScratchImageData(normTarget.ctx, S, S);
      st.normTarget = normTarget;
      st.nImg = nImg;
      st.n32 = IS_LITTLE_ENDIAN ? new Uint32Array(nImg.data.buffer) : null;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (!st.roughTarget) {
      const roughTarget = createScratchCanvas(S, S, { willReadFrequently: true });
      entry.scratchCanvases.add(roughTarget.canvas);
      const rImg = acquireScratchImageData(roughTarget.ctx, S, S);
      st.roughTarget = roughTarget;
      st.rImg = rImg;
      st.r32 = IS_LITTLE_ENDIAN ? new Uint32Array(rImg.data.buffer) : null;
    }
    return true;
  });

  enqueueEntryJob(entry, `${cacheKey}:smooth`, 1.25, (sliceDeadlineMs) => {
    if (entry.disposed || !st) return true;
    const {
      fine,
      height,
      sipeMaskBuf,
      ribProfileY,
      sin4x,
      cos4x,
      sin7x,
      cos7x,
      sin3y,
      cos3y,
      sin5y,
      cos5y,
    } = st;
    const invS = 1 / S;

    while (st.smoothRow < S) {
      const bandEnd = Math.min(S, st.smoothRow + 8);
      for (let y = st.smoothRow; y < bandEnd; y++) {
        const rowOff = y * S;
        const prevOff = ((y - 1) & mask) * S;
        const nextOff = ((y + 1) & mask) * S;
        const ribCrown = ribProfileY[y];
        // Slightly burnished micro-grain on contact crowns vs coarser bead-blasted carbon-black grit in mold channels
        const fineWeight = 0.2 + 0.14 * (1 - ribCrown);
        const s3y = sin3y[y];
        const c3y = cos3y[y];
        const s5y = sin5y[y];
        const c5y = cos5y[y];
        const ySkew = y * 4;

        for (let x = 0; x < S; x++) {
          const xPrev = (x - 1) & mask;
          const xNext = (x + 1) & mask;
          const pIdx = rowOff + x;

          // Bead-blasted vulcanized mold pebble grain (3x3 Gaussian) + crisp carbon-black stipple
          const blurred =
            (fine[pIdx] * 4 +
              (fine[rowOff + xPrev] + fine[rowOff + xNext] + fine[prevOff + x] + fine[nextOff + x]) * 2 +
              (fine[prevOff + xPrev] + fine[prevOff + xNext] + fine[nextOff + xPrev] + fine[nextOff + xNext])) *
            0.0625;

          // Seamless periodic chevron-skewed transverse traction micro-sipes (8x4 exact integer cycles)
          const sipePhase = ((x * 8 + ySkew) * invS) % 1;
          const distSipe = sipePhase < 0.5 ? sipePhase * 2 : (1 - sipePhase) * 2;
          let sipeMask = 0;
          if (distSipe < 0.12) {
            const u = 1 - distSipe / 0.12;
            sipeMask = u * u * (3 - 2 * u) * ribCrown;
          }
          sipeMaskBuf[pIdx] = sipeMask;

          const macro =
            (sin4x[x] * c3y + cos4x[x] * s3y) * 0.055 +
            (cos7x[x] * c5y + sin7x[x] * s5y) * 0.04;

          height[pIdx] =
            (ribCrown - 0.5) * 0.56 -
            sipeMask * 0.24 +
            blurred * 0.44 +
            fine[pIdx] * fineWeight +
            macro;
        }
      }
      st.smoothRow = bandEnd;
      if (st.smoothRow < S && nowMs() >= sliceDeadlineMs) {
        return false;
      }
    }
    // Release raw PRNG scratch array immediately once heightfield smoothing finishes
    st.fine = EMPTY_F32;
    return true;
  });

  enqueueEntryJob(entry, `${cacheKey}:synth`, 1.3, (sliceDeadlineMs) => {
    if (entry.disposed || !st) {
      st = null;
      return true;
    }

    if (st.synthRow < S) {
      const { height, sipeMaskBuf, ribProfileY, nImg, rImg, n32, r32 } = st;
      if (!nImg || !rImg) {
        st = null;
        return true;
      }
      const nData = nImg.data;
      const rData = rImg.data;
      // Periodic 3x3 Sobel normal gain calibrated for crisp vulcanized rib bevels & pebble micro-grain under studio key/rim light
      const strength = S >= 256 ? 2.4 : 1.85;
      const synthBand = S >= 256 ? 4 : 8;

      while (st.synthRow < S) {
        const bandEnd = Math.min(S, st.synthRow + synthBand);
        for (let y = st.synthRow; y < bandEnd; y++) {
          const rowOff = y * S;
          const prevOff = ((y - 1) & mask) * S;
          const nextOff = ((y + 1) & mask) * S;
          const ribCrown = ribProfileY[y];

          for (let x = 0; x < S; x++) {
            const xPrev = (x - 1) & mask;
            const xNext = (x + 1) & mask;

            const hTL = height[prevOff + xPrev];
            const hTC = height[prevOff + x];
            const hTR = height[prevOff + xNext];
            const hML = height[rowOff + xPrev];
            const hMR = height[rowOff + xNext];
            const hBL = height[nextOff + xPrev];
            const hBC = height[nextOff + x];
            const hBR = height[nextOff + xNext];

            const dhdx = (hTR + 2 * hMR + hBR - (hTL + 2 * hML + hBL)) * 0.125;
            const dhdy = (hBL + 2 * hBC + hBR - (hTL + 2 * hTC + hTR)) * 0.125;

            const pIdx = rowOff + x;
            writeNormalPixel(n32, nData, pIdx, -dhdx * strength, dhdy * strength);

            // Vulcanized elastomer roughness: subtly burnished rib crowns (~0.70..0.78) vs velvety matte grooves/sipes (~0.93..0.98)
            let grainNorm = height[pIdx] + 0.5;
            if (grainNorm < 0) grainNorm = 0;
            else if (grainNorm > 1) grainNorm = 1;
            let rVal = 0.96 - ribCrown * 0.15 - grainNorm * 0.1 + sipeMaskBuf[pIdx] * 0.12;
            if (rVal < 0.7) rVal = 0.7;
            else if (rVal > 0.98) rVal = 0.98;
            const rByte = (rVal * 255 + 0.5) | 0;

            if (r32) {
              r32[pIdx] = GRAY_RGBA32_LUT[rByte];
            } else {
              const idx = pIdx * 4;
              rData[idx] = rByte;
              rData[idx + 1] = rByte;
              rData[idx + 2] = rByte;
              rData[idx + 3] = 255;
            }
          }
        }
        st.synthRow = bandEnd;
        if (st.synthRow < S && nowMs() >= sliceDeadlineMs) {
          return false;
        }
      }
      // Return intermediate height & sipe buffers to scratch pool immediately before commit
      releaseScratchF32(st.height);
      releaseScratchF32(st.sipeMaskBuf);
      st.height = EMPTY_F32;
      st.sipeMaskBuf = EMPTY_F32;
    }

    if (st.commitStage === 0) {
      if (st.normTarget && st.nImg) {
        st.normTarget.ctx.putImageData(st.nImg, 0, 0);
        releaseScratchImageData(st.nImg);
        commitBundleChannelUpgrade(entry, "norm", st.normTarget.canvas, true);
        st.normTarget = null;
        st.nImg = null;
        st.n32 = null;
      }
      st.commitStage = 1;
      if (tier === "mobile" || nowMs() >= sliceDeadlineMs) return false;
    }

    if (st.roughTarget && st.rImg) {
      st.roughTarget.ctx.putImageData(st.rImg, 0, 0);
      releaseScratchImageData(st.rImg);
      commitBundleChannelUpgrade(entry, "rough", st.roughTarget.canvas, true);
      st.roughTarget = null;
      st.rImg = null;
      st.r32 = null;
    }
    entry.upgraded = true;
    st = null;
    return true;
  });

  return wrapRubber(entry);
}

/** 4e. FDM 3D-Printed Crimson PLA Horizontal Micro-Layer-Line Normal Map (256x256 desktop / 128x128 mobile, tiny boot placeholder + <=3 ms resumable slices) */
function createPlaLayerNormal(
  maxAnisotropy: number,
  tier: TextureTier,
): THREE.CanvasTexture {
  const cacheKey = `pla-layer-normal:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    const tex = registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, false, true, maxAnisotropy),
    );
    tex.repeat.set(2, 5);
    tex.needsUpdate = true;
    return tex;
  }

  // Instant hero-boot tiny 1x1 flat normal placeholder (<0.02 ms, shared THREE.Source)
  const placeholder = makeSolidPlaceholder(1, "#8080ff");
  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  const S = resolveTierSize(tier, 256, 128);
  const mask = S - 1;
  const layerCount = S >= 256 ? 32 : 16; // 8 px/layer -> band-limited horizontal FDM extrusion beads with zero moire
  let height: Float32Array | null = null;
  let target: ReturnType<typeof createScratchCanvas> | null = null;
  let img: ImageData | null = null;
  let data32: Uint32Array | null = null;
  let layerAmp: Float32Array | null = null;
  let layerPhaseA: Float32Array | null = null;
  let layerPhaseB: Float32Array | null = null;
  let sin3x: Float32Array | null = null;
  let cos3x: Float32Array | null = null;
  let sin7x: Float32Array | null = null;
  let cos7x: Float32Array | null = null;
  let heightRow = 0;
  let normalRow = 0;

  entry.cleanup = () => {
    releaseScratchF32(height);
    releaseScratchImageData(img);
    height = null;
    target = null;
    img = null;
    data32 = null;
    layerAmp = null;
    layerPhaseA = null;
    layerPhaseB = null;
    sin3x = null;
    cos3x = null;
    sin7x = null;
    cos7x = null;
  };

  enqueueEntryJob(entry, `${cacheKey}:build`, 1.8, (sliceDeadlineMs) => {
    if (entry.disposed) {
      entry.cleanup?.();
      return true;
    }

    if (!height) {
      height = acquireScratchF32(S * S);
      const rand = createSeededRandom(0x504c4133);
      layerAmp = new Float32Array(layerCount);
      layerPhaseA = new Float32Array(layerCount);
      layerPhaseB = new Float32Array(layerCount);
      for (let i = 0; i < layerCount; i++) {
        // Subtle authentic FDM per-layer extrusion flow variance (±12%)
        layerAmp[i] = 0.88 + rand() * 0.24;
        layerPhaseA[i] = rand() * Math.PI * 2;
        layerPhaseB[i] = rand() * Math.PI * 2;
      }
      sin3x = new Float32Array(S);
      cos3x = new Float32Array(S);
      sin7x = new Float32Array(S);
      cos7x = new Float32Array(S);
      for (let x = 0; x < S; x++) {
        const u = (x / S) * Math.PI * 2;
        sin3x[x] = Math.sin(u * 3);
        cos3x[x] = Math.cos(u * 3);
        sin7x[x] = Math.sin(u * 7);
        cos7x[x] = Math.cos(u * 7);
      }
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    const lAmp = layerAmp!;
    const lPhA = layerPhaseA!;
    const lPhB = layerPhaseB!;
    const s3 = sin3x!;
    const c3 = cos3x!;
    const s7 = sin7x!;
    const c7 = cos7x!;

    while (heightRow < S) {
      const bandEnd = Math.min(S, heightRow + 16);
      for (let y = heightRow; y < bandEnd; y++) {
        const g = (y / S) * layerCount;
        const layerIdx = Math.floor(g) % layerCount;
        const localY = g - Math.floor(g);
        // Rounded FDM filament cross-section with crisp concave valley between stacked layers
        const bead = Math.pow(Math.max(0.0, Math.sin(Math.PI * localY)), 0.56);
        const amp = lAmp[layerIdx];
        const ca = Math.cos(lPhA[layerIdx]);
        const sa = Math.sin(lPhA[layerIdx]);
        const cb = Math.cos(lPhB[layerIdx]);
        const sb = Math.sin(lPhB[layerIdx]);
        const rowOff = y * S;
        for (let x = 0; x < S; x++) {
          const ripple =
            (s3[x] * ca + c3[x] * sa) * 0.042 +
            (s7[x] * cb + c7[x] * sb) * 0.022;
          height[rowOff + x] = bead * amp + ripple;
        }
      }
      heightRow = bandEnd;
      if (heightRow < S && nowMs() >= sliceDeadlineMs) return false;
    }

    if (!target) {
      target = createScratchCanvas(S, S, { willReadFrequently: true });
      entry.scratchCanvases.add(target.canvas);
      img = acquireScratchImageData(target.ctx, S, S);
      data32 = IS_LITTLE_ENDIAN ? new Uint32Array(img.data.buffer) : null;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    const data = img!.data;
    const strengthX = 0.24;
    const strengthY = 2.4;
    while (normalRow < S) {
      const bandEnd = Math.min(S, normalRow + 16);
      for (let y = normalRow; y < bandEnd; y++) {
        const prevOff = ((y - 1) & mask) * S;
        const nextOff = ((y + 1) & mask) * S;
        const rowOff = y * S;
        for (let x = 0; x < S; x++) {
          const xPrev = (x - 1) & mask;
          const xNext = (x + 1) & mask;
          const dhdx =
            (height[prevOff + xNext] + 2 * height[rowOff + xNext] + height[nextOff + xNext] -
              (height[prevOff + xPrev] + 2 * height[rowOff + xPrev] + height[nextOff + xPrev])) *
            0.125;
          const dhdy =
            (height[nextOff + xPrev] + 2 * height[nextOff + x] + height[nextOff + xNext] -
              (height[prevOff + xPrev] + 2 * height[prevOff + x] + height[prevOff + xNext])) *
            0.125;
          writeNormalPixel(data32, data, rowOff + x, -dhdx * strengthX, dhdy * strengthY);
        }
      }
      normalRow = bandEnd;
      if (normalRow < S && nowMs() >= sliceDeadlineMs) return false;
    }

    target.ctx.putImageData(img!, 0, 0);
    const finishedCanvas = target.canvas;
    target = null;
    commitCanvasEntryUpgrade(entry, finishedCanvas, true);
    entry.cleanup?.();
    return true;
  });

  const tex = registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, false, true, maxAnisotropy),
  );
  tex.repeat.set(2, 5);
  tex.needsUpdate = true;
  return tex;
}

/** 4f. Extruded Dark-Anodized Parallel Ribbed Aluminum Heatsink Normal Map for USB-C Hub (256x256 desktop / 128x128 mobile) */
function createRibbedHeatsinkNormal(
  maxAnisotropy: number,
  tier: TextureTier,
): THREE.CanvasTexture {
  const cacheKey = `ribbed-heatsink-normal:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    return registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, false, true, maxAnisotropy),
    );
  }

  const placeholder = makeSolidPlaceholder(1, "#8080ff");
  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  const S = resolveTierSize(tier, 256, 128);
  const mask = S - 1;
  const ribCount = S >= 256 ? 16 : 8; // 16 px/rib -> crisp beveled heatsink flutes with zero aliasing
  let height: Float32Array | null = null;
  let target: ReturnType<typeof createScratchCanvas> | null = null;
  let img: ImageData | null = null;
  let data32: Uint32Array | null = null;
  let ribProfile: Float32Array | null = null;
  let heightRow = 0;
  let normalRow = 0;

  entry.cleanup = () => {
    releaseScratchF32(height);
    releaseScratchImageData(img);
    height = null;
    target = null;
    img = null;
    data32 = null;
    ribProfile = null;
  };

  enqueueEntryJob(entry, `${cacheKey}:build`, 1.9, (sliceDeadlineMs) => {
    if (entry.disposed) {
      entry.cleanup?.();
      return true;
    }

    if (!height) {
      height = acquireScratchF32(S * S);
      ribProfile = new Float32Array(S);
      for (let x = 0; x < S; x++) {
        const g = (x / S) * ribCount;
        const u = g - Math.floor(g);
        let h: number;
        if (u < 0.14 || u >= 0.86) {
          h = 0.0;
        } else if (u < 0.28) {
          const k = (u - 0.14) / 0.14;
          h = k * k * (3 - 2 * k);
        } else if (u <= 0.72) {
          h = 1.0;
        } else {
          const k = (0.86 - u) / 0.14;
          h = k * k * (3 - 2 * k);
        }
        ribProfile[x] = h;
      }
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    const rProf = ribProfile!;
    const noise = getSharedNoiseTable(S * 2);
    const nMask = noise.length - 1;
    while (heightRow < S) {
      const bandEnd = Math.min(S, heightRow + 16);
      for (let y = heightRow; y < bandEnd; y++) {
        const rowOff = y * S;
        const grainY = noise[(y + 131) & nMask] * 0.025;
        for (let x = 0; x < S; x++) {
          height[rowOff + x] = rProf[x] + grainY;
        }
      }
      heightRow = bandEnd;
      if (heightRow < S && nowMs() >= sliceDeadlineMs) return false;
    }

    if (!target) {
      target = createScratchCanvas(S, S, { willReadFrequently: true });
      entry.scratchCanvases.add(target.canvas);
      img = acquireScratchImageData(target.ctx, S, S);
      data32 = IS_LITTLE_ENDIAN ? new Uint32Array(img.data.buffer) : null;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    const data = img!.data;
    const strengthX = 4.6;
    const strengthY = 0.16;
    while (normalRow < S) {
      const bandEnd = Math.min(S, normalRow + 16);
      for (let y = normalRow; y < bandEnd; y++) {
        const prevOff = ((y - 1) & mask) * S;
        const nextOff = ((y + 1) & mask) * S;
        const rowOff = y * S;
        for (let x = 0; x < S; x++) {
          const xPrev = (x - 1) & mask;
          const xNext = (x + 1) & mask;
          const dhdx =
            (height[prevOff + xNext] + 2 * height[rowOff + xNext] + height[nextOff + xNext] -
              (height[prevOff + xPrev] + 2 * height[rowOff + xPrev] + height[nextOff + xPrev])) *
            0.125;
          const dhdy =
            (height[nextOff + xPrev] + 2 * height[nextOff + x] + height[nextOff + xNext] -
              (height[prevOff + xPrev] + 2 * height[prevOff + x] + height[prevOff + xNext])) *
            0.125;
          writeNormalPixel(data32, data, rowOff + x, -dhdx * strengthX, dhdy * strengthY);
        }
      }
      normalRow = bandEnd;
      if (normalRow < S && nowMs() >= sliceDeadlineMs) return false;
    }

    target.ctx.putImageData(img!, 0, 0);
    const finishedCanvas = target.canvas;
    target = null;
    commitCanvasEntryUpgrade(entry, finishedCanvas, true);
    entry.cleanup?.();
    return true;
  });

  return registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, false, true, maxAnisotropy),
  );
}

/** 4g. Visible Beige Polycarbonate USB-C Power Bank Map with Translucent-Grey Upper Half & FCC/CE Markings (256x256 desktop / 128x128 mobile) */
function createPowerBankMap(
  maxAnisotropy: number,
  tier: TextureTier,
): THREE.CanvasTexture {
  const cacheKey = `power-bank-map:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    return registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, true, false, maxAnisotropy),
    );
  }

  const S = 256;
  const actualS = resolveTierSize(tier, 256, 128);
  // Instant hero-boot tiny 1x1 warm alabaster/beige polycarbonate placeholder
  const placeholder = makeSolidPlaceholder(1, "#DDD0BC");
  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  let target: ReturnType<typeof makeScaledCanvas> | null = null;
  entry.cleanup = () => {
    target = null;
  };

  enqueueEntryJob(entry, cacheKey, 1.4, () => {
    if (entry.disposed || entry.upgraded) {
      target = null;
      return true;
    }

    target = makeScaledCanvas(actualS, S);
    entry.scratchCanvases.add(target.canvas);
    resetScaledCtx(target.ctx, target.scale);
    const { ctx } = target;

    // 1. Warm alabaster/beige polycarbonate shell base (#DDD0BC) with gentle pillowed bevel shading
    const bodyGrad = ctx.createLinearGradient(0, 0, S, 0);
    bodyGrad.addColorStop(0, "#cbbca6");
    bodyGrad.addColorStop(0.14, "#ddd0bc");
    bodyGrad.addColorStop(0.5, "#e6dac8");
    bodyGrad.addColorStop(0.86, "#ddd0bc");
    bodyGrad.addColorStop(1, "#c8b9a2");
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, S, S);

    // Subtle vertical tonal falloff on lower beige half
    const lowerShade = ctx.createLinearGradient(0, S * 0.5, 0, S);
    lowerShade.addColorStop(0, "rgba(255, 250, 240, 0.08)");
    lowerShade.addColorStop(0.85, "rgba(182, 164, 140, 0.06)");
    lowerShade.addColorStop(1, "rgba(146, 128, 106, 0.16)");
    ctx.fillStyle = lowerShade;
    ctx.fillRect(0, S * 0.5, S, S * 0.5);

    // 2. Subtle frosted translucent-grey upper half housing internal PCB/cell shadow (matches frame_06.jpg)
    const winX = 10;
    const winY = 10;
    const winW = S - 20;
    const winH = 118;
    ctx.save();
    traceRoundedRectPath(ctx, winX, winY, winW, winH, 16);
    const frostGrad = ctx.createLinearGradient(0, winY, 0, winY + winH);
    frostGrad.addColorStop(0, "rgba(164, 158, 150, 0.72)");
    frostGrad.addColorStop(0.28, "rgba(142, 136, 130, 0.84)");
    frostGrad.addColorStop(0.76, "rgba(134, 129, 123, 0.86)");
    frostGrad.addColorStop(1, "rgba(162, 154, 142, 0.45)");
    ctx.fillStyle = frostGrad;
    ctx.fill();

    // Soft recessed internal cell silhouette behind frosted polycarbonate
    ctx.clip();
    const innerCellGrad = ctx.createLinearGradient(winX, winY, winX + winW, winY + winH);
    innerCellGrad.addColorStop(0, "rgba(92, 88, 84, 0.24)");
    innerCellGrad.addColorStop(0.5, "rgba(116, 112, 106, 0.10)");
    innerCellGrad.addColorStop(1, "rgba(78, 74, 70, 0.28)");
    ctx.fillStyle = innerCellGrad;
    ctx.fillRect(winX + 8, winY + 14, winW - 16, winH - 22);

    // Subtle frosted transition diffuser line separating translucent upper half & opaque beige lower body
    const seamGrad = ctx.createLinearGradient(0, winY + winH - 14, 0, winY + winH + 4);
    seamGrad.addColorStop(0, "rgba(96, 90, 82, 0.22)");
    seamGrad.addColorStop(0.55, "rgba(221, 208, 188, 0.55)");
    seamGrad.addColorStop(1, "rgba(221, 208, 188, 0.0)");
    ctx.fillStyle = seamGrad;
    ctx.fillRect(winX, winY + winH - 14, winW, 18);
    ctx.restore();

    // 3. Crisp terracotta / burnt-orange printed FCC / UKCA / CE regulatory icons (frame_06.jpg)
    const ink = "rgba(184, 92, 56, 0.88)";
    const inkSoft = "rgba(176, 92, 58, 0.62)";
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    // FC (FCC) mark
    ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("FC", 24, 34);

    // UK CA stacked compliance mark
    ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("UK", 54, 29);
    ctx.fillText("CA", 54, 38);

    // CE mark
    ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("CE", 74, 34);

    // Tiny safety caution triangle + crossed WEEE bin + RoHS dot
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(106, 26);
    ctx.lineTo(114, 40);
    ctx.lineTo(98, 40);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeRect(122, 28, 9, 11);
    ctx.beginPath();
    ctx.moveTo(120, 27);
    ctx.lineTo(133, 40);
    ctx.moveTo(133, 27);
    ctx.lineTo(120, 40);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(146, 34, 5.5, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle burnt-orange horizontal accent pill bar beneath regulatory row (visible in frame_06.jpg)
    ctx.fillStyle = "rgba(190, 96, 58, 0.84)";
    traceRoundedRectPath(ctx, 24, 48, 86, 5.5, 2.5);
    ctx.fill();

    // Tiny capacity/model label to the right of pill bar
    ctx.fillStyle = inkSoft;
    ctx.font = '600 7.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("USB-C PD · 20W", 118, 51);

    // 4. Fine horizontal regulatory specification micro-text lines across the frosted panel
    const specLines = [
      "MODEL: PB-10K-PD   Li-Polymer 3.85V / 38.5Wh",
      "USB-C IN: 5V=3A, 9V=2A  OUT: 5V=3A, 9V=2.22A",
      "USB-A OUT: 5V=3A, 9V=2A, 12V=1.5A  MAX 20W",
      "TOTAL OUTPUT: 5V=3A MAX   EFFICIENCY LEVEL VI",
      "CAUTION: DO NOT EXPOSE TO HEAT > 60°C OR CRUSH",
      "DESIGNED FOR PORTABLE COMPUTING · MADE IN CHINA",
    ];
    ctx.font = '500 6.5px "Segoe UI", system-ui, sans-serif';
    for (let i = 0; i < specLines.length; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(86, 78, 72, 0.62)" : "rgba(154, 86, 58, 0.50)";
      ctx.fillText(specLines[i], 24, 65 + i * 9.2, winW - 28);
    }

    // 5. Subtle molded polycarbonate outer edge highlight & seam shadow
    ctx.strokeStyle = "rgba(255, 250, 240, 0.34)";
    ctx.lineWidth = 2;
    traceRoundedRectPath(ctx, 5, 5, S - 10, S - 10, 18);
    ctx.stroke();

    ctx.strokeStyle = "rgba(128, 114, 96, 0.24)";
    ctx.lineWidth = 1.5;
    traceRoundedRectPath(ctx, 2, 2, S - 4, S - 4, 20);
    ctx.stroke();

    const finishedCanvas = target.canvas;
    target = null;
    commitCanvasEntryUpgrade(entry, finishedCanvas, true);
    return true;
  });

  return registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, true, false, maxAnisotropy),
  );
}

/** 5a. Laser-Etched Aerospace Technical Markings for Acrylic Upper & Lower Decks (1024x1024 desktop / 256x256 mobile, tiny boot placeholder + deferred crisp vector etch) */
export function createAcrylicDeckEtchTexture(
  isUpper: boolean,
  maxAnisotropy = 16,
): THREE.CanvasTexture | null {
  if (!hasCanvasSupport()) return null;
  const tier = isMobileTextureTier();
  const cacheKey = `acrylic-etch:${isUpper ? "upper" : "lower"}:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    return registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, true, false, maxAnisotropy),
    );
  }

  const S = 1024;
  const actualS = resolveTierSize(tier, 1024, 256);

  // Instant hero-boot tiny 1x1 transparent placeholder (<0.02 ms, shared THREE.Source, zero Frame-1 mipmaps)
  const placeholder = makeTransparentPlaceholder(1);
  const entry: DeferredCanvasEntry = {
    canvas: placeholder,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  let target: ReturnType<typeof makeScaledCanvas> | null = null;
  let etchStep = 0;
  entry.cleanup = () => {
    target = null;
  };

  const w = isUpper ? 0.146 : 0.164;
  const d = isUpper ? 0.274 : 0.292;
  const zCenter = isUpper ? 0.004 : 0.01;
  const mx = (x: number) => ((x + w * 0.5) / w) * S;
  const mz = (z: number) => ((z - (zCenter - d * 0.5)) / d) * S;

  const outline: Array<[number, number]> = isUpper
    ? [
        [-0.053, -0.13],
        [0.053, -0.13],
        [0.07, -0.111],
        [0.07, -0.043],
        [0.064, -0.026],
        [0.064, 0.041],
        [0.07, 0.061],
        [0.07, 0.115],
        [0.055, 0.138],
        [-0.055, 0.138],
        [-0.07, 0.115],
        [-0.07, 0.061],
        [-0.064, 0.041],
        [-0.064, -0.026],
        [-0.07, -0.043],
        [-0.07, -0.111],
      ]
    : [
        [-0.055, -0.134],
        [0.055, -0.134],
        [0.072, -0.113],
        [0.072, -0.106],
        [0.054, -0.1],
        [0.054, -0.044],
        [0.072, -0.034],
        [0.072, 0.032],
        [0.054, 0.042],
        [0.054, 0.1],
        [0.08, 0.12],
        [0.08, 0.139],
        [0.061, 0.154],
        [-0.061, 0.154],
        [-0.08, 0.139],
        [-0.08, 0.12],
        [-0.054, 0.1],
        [-0.054, 0.042],
        [-0.072, 0.032],
        [-0.072, -0.034],
        [-0.054, -0.044],
        [-0.054, -0.1],
        [-0.072, -0.106],
        [-0.072, -0.113],
      ];

  const silverHi = "rgba(248, 251, 255, 0.98)";
  const silverMid = "rgba(226, 235, 246, 0.88)";
  const silverSoft = "rgba(196, 210, 228, 0.66)";
  const kerfBack = "rgba(3, 6, 12, 0.42)";

  // Two-pass CO2 laser ablation helpers: crisp dark laser-kerf undercut behind frosted white etch
  // on desktop >=512px preserves razor hairline legibility under grazing studio key-light reflections
  const useKerfPass = actualS >= 512;
  const strokeFrosted = (
    c: DrawContext2D,
    strokeStyle: string,
    lineWidth: number,
  ) => {
    if (useKerfPass) {
      c.strokeStyle = kerfBack;
      c.lineWidth = lineWidth + 1.2;
      c.stroke();
    }
    c.strokeStyle = strokeStyle;
    c.lineWidth = lineWidth;
    c.stroke();
  };

  const fillFrostedText = (
    c: DrawContext2D,
    text: string,
    x: number,
    y: number,
    fillStyle: string,
    kerfWidth = 2.1,
  ) => {
    if (useKerfPass) {
      c.strokeStyle = kerfBack;
      c.lineWidth = kerfWidth;
      c.lineJoin = "round";
      c.miterLimit = 2;
      c.strokeText(text, x, y);
    }
    c.fillStyle = fillStyle;
    c.fillText(text, x, y);
  };

  const paintDeckEtch = (sliceDeadlineMs: number): boolean => {
    if (entry.disposed || entry.upgraded) {
      target = null;
      return true;
    }

    if (etchStep === 0) {
      target = makeScaledCanvas(actualS, S);
      entry.scratchCanvases.add(target.canvas);
      resetScaledCtx(target.ctx, target.scale);
      const { ctx } = target;
      ctx.clearRect(0, 0, S, S);

      // Clip strictly inside the exact laser-cut acrylic deck perimeter (inset ~3 mm) so zero silkscreen overhangs cutouts
      ctx.save();
      ctx.beginPath();
      outline.forEach(([ox, oz], idx) => {
        const px = mx(ox);
        const py = mz(oz);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.clip();

      // Razor-sharp dual-pass CO2 laser-ablated perimeter hairline border with mitered precision corners
      ctx.lineJoin = "miter";
      ctx.miterLimit = 3;
      ctx.beginPath();
      outline.forEach(([ox, oz], idx) => {
        const px = mx(ox * 0.955);
        const py = mz(oz * 0.968);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      strokeFrosted(ctx, silverMid, 2.4);

      ctx.strokeStyle = silverSoft;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      outline.forEach(([ox, oz], idx) => {
        const px = mx(ox * 0.922);
        const py = mz(oz * 0.946);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.stroke();

      etchStep = 1;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (!target) return true;
    const { ctx } = target;

    const drawCornerBrackets = (
      x0: number,
      y0: number,
      bw: number,
      bh: number,
      arm = 22,
    ) => {
      ctx.beginPath();
      ctx.moveTo(x0, y0 + arm);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0 + arm, y0);
      ctx.moveTo(x0 + bw - arm, y0);
      ctx.lineTo(x0 + bw, y0);
      ctx.lineTo(x0 + bw, y0 + arm);
      ctx.moveTo(x0, y0 + bh - arm);
      ctx.lineTo(x0, y0 + bh);
      ctx.lineTo(x0 + arm, y0 + bh);
      ctx.moveTo(x0 + bw - arm, y0 + bh);
      ctx.lineTo(x0 + bw, y0 + bh);
      ctx.lineTo(x0 + bw, y0 + bh - arm);
      strokeFrosted(ctx, silverHi, 2.6);
    };

    if (etchStep === 1) {
      const drawFrontLabel = (zPos: number) => {
        const cy = mz(zPos);
        const cx = mx(0);
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.font = '800 26px "Archivo", "Consolas", ui-monospace, sans-serif';
        fillFrostedText(ctx, "FRONT", cx + 30, cy, silverHi, 2.4);

        const triX = cx + 48;
        ctx.beginPath();
        ctx.moveTo(triX - 11, cy - 8);
        ctx.lineTo(triX + 11, cy - 8);
        ctx.lineTo(triX, cy + 10);
        ctx.closePath();
        ctx.strokeStyle = kerfBack;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.fillStyle = silverHi;
        ctx.fill();
        ctx.textAlign = "center";
      };

      if (isUpper) {
        const bayX = mx(-0.044);
        const bayY = mz(-0.074);
        const bayW = mx(0.044) - bayX;
        const bayH = mz(0.002) - bayY;
        ctx.save();
        ctx.strokeStyle = silverMid;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(bayX, bayY, bayW, bayH);
        ctx.setLineDash([]);
        ctx.restore();
        drawCornerBrackets(bayX, bayY, bayW, bayH, 24);

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '800 25px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "UNO Q BAY · QRB2210", mx(0), mz(-0.081), silverHi, 2.3);

        const esX = mx(-0.036);
        const esY = mz(-0.126);
        const esW = mx(0.02) - esX;
        const esH = mz(-0.084) - esY;
        ctx.strokeStyle = silverMid;
        ctx.lineWidth = 2.0;
        ctx.strokeRect(esX, esY, esW, esH);
        drawCornerBrackets(esX, esY, esW, esH, 14);
        ctx.font = '800 24px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "NC E-STOP", mx(0.036), mz(-0.106), silverHi, 2.3);

        const turX = mx(0);
        const turY = mz(0.056);
        ctx.beginPath();
        ctx.arc(turX, turY, 108, 0, Math.PI * 2);
        strokeFrosted(ctx, silverSoft, 1.8);

        ctx.font = '700 22px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "M1–M4", mx(-0.053), mz(0.084), silverMid, 2.0);
        fillFrostedText(ctx, "M1–M4", mx(0.053), mz(0.084), silverMid, 2.0);

        ctx.font = '700 17px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "FREENOVE 4WD · DECK-A PMMA 3.0mm", mx(0), mz(0.095), silverSoft, 1.6);

        ctx.font = '800 31px "Archivo", "Segoe UI", system-ui, sans-serif';
        fillFrostedText(ctx, "PYROBOT 4WD // REV 2.4", mx(0), mz(0.118), silverHi, 2.6);
        drawFrontLabel(0.131);
      } else {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '800 28px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "M1", mx(-0.043), mz(0.092), silverHi, 2.3);
        fillFrostedText(ctx, "M2", mx(0.043), mz(0.092), silverHi, 2.3);
        fillFrostedText(ctx, "M3", mx(-0.043), mz(-0.092), silverHi, 2.3);
        fillFrostedText(ctx, "M4", mx(0.043), mz(-0.092), silverHi, 2.3);

        ctx.font = '700 22px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "NC E-STOP · M1–M4", mx(0), mz(-0.118), silverMid, 2.0);
        fillFrostedText(ctx, "2×18650 BAY // FREENOVE SHIELD", mx(0), mz(-0.032), silverMid, 2.0);

        const shX = mx(-0.044);
        const shY = mz(-0.012);
        const shW = mx(0.044) - shX;
        const shH = mz(0.062) - shY;
        ctx.save();
        ctx.strokeStyle = silverSoft;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(shX, shY, shW, shH);
        ctx.setLineDash([]);
        ctx.restore();
        drawCornerBrackets(shX, shY, shW, shH, 22);

        ctx.font = '700 17px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "FREENOVE 4WD · DECK-B PMMA 3.0mm", mx(0), mz(0.106), silverSoft, 1.6);

        ctx.font = '800 31px "Archivo", "Segoe UI", system-ui, sans-serif';
        fillFrostedText(ctx, "PYROBOT 4WD // REV 2.4", mx(0), mz(0.130), silverHi, 2.6);
        drawFrontLabel(0.141);
      }

      etchStep = 2;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    if (etchStep === 2) {
      // Deferred secondary micro-etch details: optical fiducials, mm verniers, Freenove PCB/standoff datum indices
      const drawFiducial = (fx: number, fz: number) => {
        const cx = mx(fx);
        const cy = mz(fz);
        ctx.beginPath();
        ctx.moveTo(cx - 17, cy);
        ctx.lineTo(cx - 5, cy);
        ctx.moveTo(cx + 5, cy);
        ctx.lineTo(cx + 17, cy);
        ctx.moveTo(cx, cy - 17);
        ctx.lineTo(cx, cy - 5);
        ctx.moveTo(cx, cy + 5);
        ctx.lineTo(cx, cy + 17);
        strokeFrosted(ctx, silverHi, 2.0);
        ctx.beginPath();
        ctx.arc(cx, cy, 9.2, 0, Math.PI * 2);
        strokeFrosted(ctx, silverMid, 1.6);
        ctx.fillStyle = silverHi;
        ctx.beginPath();
        ctx.arc(cx, cy, 2.0, 0, Math.PI * 2);
        ctx.fill();
      };

      const drawStandoffDatum = (sx: number, sz: number) => {
        const cx = mx(sx);
        const cy = mz(sz);
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        strokeFrosted(ctx, silverSoft, 1.35);
        ctx.beginPath();
        ctx.moveTo(cx - 17, cy);
        ctx.lineTo(cx - 10, cy);
        ctx.moveTo(cx + 10, cy);
        ctx.lineTo(cx + 17, cy);
        ctx.moveTo(cx, cy - 17);
        ctx.lineTo(cx, cy - 10);
        ctx.moveTo(cx, cy + 10);
        ctx.lineTo(cx, cy + 17);
        strokeFrosted(ctx, silverMid, 1.4);
      };

      const drawMillimeterTicks = (
        xEdge: number,
        zStart: number,
        zEnd: number,
        inwardSign: 1 | -1,
      ) => {
        const px = mx(xEdge);
        const steps = actualS >= 512 ? 24 : 8;
        const majorDiv = actualS >= 512 ? 6 : 2;
        const halfDiv = actualS >= 512 ? 3 : 1;
        // Batch ticks into 3 path strokes (major / half / minor) instead of 25 individual stroke flushes
        const groups: Array<{ stroke: string; width: number; len: number; match: (i: number) => boolean }> = [
          { stroke: silverHi, width: 2.2, len: 22, match: (i) => i % majorDiv === 0 },
          { stroke: silverMid, width: 1.7, len: 15, match: (i) => i % majorDiv !== 0 && i % halfDiv === 0 },
          { stroke: silverMid, width: 1.2, len: 9, match: (i) => i % majorDiv !== 0 && i % halfDiv !== 0 },
        ];
        for (const g of groups) {
          let hasAny = false;
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            if (!g.match(i)) continue;
            hasAny = true;
            const py = mz(zStart + ((zEnd - zStart) * i) / steps);
            ctx.moveTo(px, py);
            ctx.lineTo(px + inwardSign * g.len, py);
          }
          if (hasAny) {
            strokeFrosted(ctx, g.stroke, g.width);
          }
        }
      };

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      if (isUpper) {
        drawFiducial(-0.048, -0.118);
        drawFiducial(0.048, -0.118);
        drawFiducial(-0.048, 0.126);
        drawFiducial(0.048, 0.126);
        drawMillimeterTicks(-0.062, -0.022, 0.038, 1);
        drawMillimeterTicks(0.062, -0.022, 0.038, -1);

        // Freenove 4WD M3 brass standoff datum rings & Pin-1 UNO Q PCB orientation mark
        drawStandoffDatum(-0.046, -0.094);
        drawStandoffDatum(0.046, -0.094);
        drawStandoffDatum(-0.046, 0.088);
        drawStandoffDatum(0.046, 0.088);

        const p1x = mx(-0.041);
        const p1y = mz(-0.071);
        ctx.beginPath();
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + 14, p1y);
        ctx.lineTo(p1x, p1y + 14);
        ctx.closePath();
        ctx.fillStyle = silverHi;
        ctx.fill();

        // Precision 45-deg azimuth vernier ticks around front pan/tilt turret ring
        const turX = mx(0);
        const turY = mz(0.056);
        ctx.beginPath();
        for (let a = 0; a < 16; a++) {
          const ang = (a * Math.PI) / 8;
          const rIn = a % 4 === 0 ? 94 : a % 2 === 0 ? 99 : 103;
          ctx.moveTo(turX + Math.cos(ang) * rIn, turY + Math.sin(ang) * rIn);
          ctx.lineTo(turX + Math.cos(ang) * 114, turY + Math.sin(ang) * 114);
        }
        strokeFrosted(ctx, silverMid, 1.7);

        // Bus routing micro-labels flanking central cable pass-through & centerline registration
        ctx.font = '700 14px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "CSI / I2C", mx(-0.038), mz(-0.018), silverSoft, 1.5);
        fillFrostedText(ctx, "PWR 7.4V", mx(0.038), mz(-0.018), silverSoft, 1.5);
        fillFrostedText(ctx, "PAN-TILT 2-DOF", mx(0), mz(0.015), silverSoft, 1.5);

        ctx.beginPath();
        ctx.moveTo(mx(-0.038), mz(0.104));
        ctx.lineTo(mx(0.038), mz(0.104));
        ctx.moveTo(mx(0), mz(0.100));
        ctx.lineTo(mx(0), mz(0.108));
        strokeFrosted(ctx, silverSoft, 1.6);
      } else {
        drawFiducial(-0.048, -0.122);
        drawFiducial(0.048, -0.122);
        drawFiducial(-0.066, 0.132);
        drawFiducial(0.066, 0.132);
        drawMillimeterTicks(-0.068, -0.03, 0.028, 1);
        drawMillimeterTicks(0.068, -0.03, 0.028, -1);

        // Front millimeter alignment vernier scale (2 batched strokes vs 21 individual strokes)
        const frontY = mz(0.151);
        ctx.beginPath();
        for (let i = 0; i <= 20; i += 5) {
          const x = mx(-0.048 + (0.096 * i) / 20);
          ctx.moveTo(x, frontY);
          ctx.lineTo(x, frontY - 16);
        }
        strokeFrosted(ctx, silverHi, 2.2);
        ctx.beginPath();
        for (let i = 0; i <= 20; i++) {
          if (i % 5 === 0) continue;
          const x = mx(-0.048 + (0.096 * i) / 20);
          ctx.moveTo(x, frontY);
          ctx.lineTo(x, frontY - 9);
        }
        strokeFrosted(ctx, silverMid, 1.35);

        // Freenove shield REV 4.0 PCB datum + 2S 18650 polarity micro-markings
        drawStandoffDatum(-0.046, -0.062);
        drawStandoffDatum(0.046, -0.062);
        drawStandoffDatum(-0.046, 0.064);
        drawStandoffDatum(0.046, 0.064);

        ctx.font = '700 15px "Consolas", ui-monospace, monospace';
        fillFrostedText(ctx, "SHIELD REV 4.0 · PWM S0–S7", mx(0), mz(0.074), silverSoft, 1.5);
        fillFrostedText(ctx, "+ 2S 7.4V −", mx(0), mz(-0.056), silverSoft, 1.5);
      }

      etchStep = 3;
      if (nowMs() >= sliceDeadlineMs) return false;
    }

    // Clear ALL laser-cut slot cutouts matching createFreenoveDeckGeometry() so silkscreen never bridges open air
    const clearSlot = (cx: number, cz: number, sw: number, sd: number) => {
      const x0 = mx(cx - sw * 0.5);
      const y0 = mz(cz - sd * 0.5);
      ctx.clearRect(x0 - 4, y0 - 4, (sw / w) * S + 8, (sd / d) * S + 8);
    };
    clearSlot(0, -0.018, 0.032, 0.018);
    if (isUpper) {
      clearSlot(0, 0.084, 0.028, 0.008);
      for (const sx of [-0.056, 0.056]) {
        clearSlot(sx, 0.054, 0.0052, 0.028);
        clearSlot(sx, -0.046, 0.0052, 0.028);
      }
      for (const fx of [-0.044, 0.044]) {
        clearSlot(fx, 0.106, 0.012, 0.0046);
      }
      for (const rx of [-0.034, 0.034]) {
        clearSlot(rx, -0.082, 0.012, 0.0048);
      }
    } else {
      for (const mzPos of [0.072, -0.074]) {
        for (const side of [-1, 1]) {
          clearSlot(side * 0.05, mzPos, 0.0042, 0.018);
          clearSlot(side * 0.038, mzPos, 0.0042, 0.018);
        }
      }
      clearSlot(0, 0.118, 0.034, 0.01);
      for (const bx of [-0.022, 0.022]) {
        clearSlot(bx, -0.106, 0.014, 0.0046);
      }
      for (const vx of [-0.022, 0.022]) {
        clearSlot(vx, 0.026, 0.018, 0.0055);
      }
    }

    ctx.restore();
    commitCanvasEntryUpgrade(entry, target.canvas, true);
    target = null;
    return true;
  };

  const etchScope: "primary" | "secondary" =
    !isUpper && tier === "mobile" ? "secondary" : "primary";
  enqueueEntryJob(entry, cacheKey, isUpper ? 2.2 : 5.2, paintDeckEtch, etchScope);
  return registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholder, true, false, maxAnisotropy),
  );
}

/** 5b. Branded 18650 Li-Ion Cylindrical Shrink-Wrap Texture (512x512 desktop / 128x128 mobile, tiny boot placeholder + deferred markings) */
export function createBatteryCellWrapTexture(
  maxAnisotropy = 16,
  reversePolarity = false,
): THREE.CanvasTexture | null {
  if (!hasCanvasSupport()) return null;
  const tier = isMobileTextureTier();
  const cacheKey = `battery-wrap:${reversePolarity ? "rev" : "fwd"}:${tier}`;
  const cached = canvasCache.get(cacheKey);
  if (cached) {
    return registerLiveTexture(
      cached.liveTextures,
      finalizeTexture(cached.canvas, true, true, maxAnisotropy),
    );
  }

  const S = 512;
  const actualS = resolveTierSize(tier, 512, 128);

  // Instant hero-boot placeholder: shared 1x1 solid on mobile; shared 16x16 band placeholder across fwd/rev on desktop
  let placeholderCanvas: DrawCanvas;
  if (tier === "mobile") {
    placeholderCanvas = makeSolidPlaceholder(1, "#1a4f94");
  } else {
    const sharedKey = "battery-wrap-placeholder:16";
    const existingPh = sharedPlaceholderMap.get(sharedKey);
    if (existingPh && existingPh.width === 16 && existingPh.height === 16) {
      placeholderCanvas = existingPh;
    } else {
      const placeholder = makeScaledCanvas(16, S);
      placeholder.ctx.fillStyle = "#1a4f94";
      placeholder.ctx.fillRect(0, 0, S, S);
      placeholder.ctx.fillStyle = "#0e2b54";
      placeholder.ctx.fillRect(0, 448, S, 64);
      placeholder.ctx.fillRect(0, 0, S, 64);
      placeholder.ctx.fillStyle = "#e2e8f0";
      placeholder.ctx.fillRect(0, 444, S, 8);
      placeholder.ctx.fillRect(0, 62, S, 8);
      sharedPlaceholderMap.set(sharedKey, placeholder.canvas);
      sharedPlaceholders.add(placeholder.canvas);
      placeholderCanvas = placeholder.canvas;
    }
  }

  const entry: DeferredCanvasEntry = {
    canvas: placeholderCanvas,
    upgraded: false,
    disposed: false,
    liveTextures: new Set(),
    scratchCanvases: new Set(),
    cancelJobs: [],
  };
  canvasCache.set(cacheKey, entry);

  let target: ReturnType<typeof makeScaledCanvas> | null = null;
  let wrapStep = 0;
  let reusedCenterSleeve = false;
  entry.cleanup = () => {
    target = null;
  };

  const paintBatteryMarkings = (sliceDeadlineMs: number): boolean => {
    if (entry.disposed || entry.upgraded) {
      target = null;
      return true;
    }

    if (wrapStep === 0) {
      target = makeScaledCanvas(actualS, S);
      entry.scratchCanvases.add(target.canvas);
      resetScaledCtx(target.ctx, target.scale);
      const { ctx } = target;

      // Reuse the already-baked sibling's identical central shrink-wrap sleeve & 3 rotated labels
      // when available so fwd/rev 18650 cells never duplicate gradient + metallic grain + label bakes
      const siblingKey = `battery-wrap:${reversePolarity ? "fwd" : "rev"}:${tier}`;
      const sibling = canvasCache.get(siblingKey);
      if (
        sibling &&
        sibling.upgraded &&
        !sibling.disposed &&
        sibling.canvas.width === actualS &&
        sibling.canvas.height === actualS
      ) {
        ctx.drawImage(sibling.canvas, 0, 0, S, S);
        ctx.fillStyle = "#0e2b54";
        ctx.fillRect(0, 448, S, 64);
        ctx.fillRect(0, 0, S, 64);
        reusedCenterSleeve = true;
        wrapStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      } else {
        const baseGrad = ctx.createLinearGradient(0, 0, S, 0);
        baseGrad.addColorStop(0.0, "#15417a");
        baseGrad.addColorStop(0.25, "#1f5aa6");
        baseGrad.addColorStop(0.5, "#174785");
        baseGrad.addColorStop(0.75, "#2160b2");
        baseGrad.addColorStop(1.0, "#15417a");
        ctx.fillStyle = baseGrad;
        ctx.fillRect(0, 0, S, S);

        ctx.fillStyle = "#0e2b54";
        ctx.fillRect(0, 448, S, 64);
        ctx.fillRect(0, 0, S, 64);

        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(0, 444, S, 5);
        ctx.fillRect(0, 63, S, 5);

        // Subtle horizontal metallic shrink-wrap grain on desktop (>=256px; sub-pixel on 128px mobile)
        if (actualS >= 256) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let y = 68; y < 444; y += 4) {
            ctx.moveTo(0, y + 0.5);
            ctx.lineTo(S, y + 0.5);
          }
          ctx.stroke();
        }

        wrapStep = 1;
        if (nowMs() >= sliceDeadlineMs) return false;
      }
    }

    if (!target) return true;
    const { ctx } = target;

    if (wrapStep === 1) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < 8; i++) {
        const ux = (i + 0.5) * (S / 8);
        const posY = reversePolarity ? 36 : 476;
        const negY = reversePolarity ? 476 : 36;
        const posArrowBase = reversePolarity ? 20 : 492;
        const posArrowTip = reversePolarity ? 10 : 502;
        const negArrowBase = reversePolarity ? 492 : 20;
        const negArrowTip = reversePolarity ? 502 : 10;

        ctx.fillStyle = "#f8fafc";
        ctx.font = '900 24px "Consolas", ui-monospace, monospace';
        ctx.fillText("+", ux, posY);
        ctx.strokeStyle = "#93c5fd";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(ux - 10, posArrowBase);
        ctx.lineTo(ux, posArrowTip);
        ctx.lineTo(ux + 10, posArrowBase);
        ctx.stroke();

        ctx.fillStyle = "#cbd5e1";
        ctx.font = '900 26px "Consolas", ui-monospace, monospace';
        ctx.fillText("−", ux, negY);
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ux - 10, negArrowBase);
        ctx.lineTo(ux, negArrowTip);
        ctx.lineTo(ux + 10, negArrowBase);
        ctx.stroke();
      }
      wrapStep = 2;
      if (!reusedCenterSleeve && nowMs() >= sliceDeadlineMs) return false;
    }

    if (!reusedCenterSleeve) {
      const stations = [S * 0.25, S * 0.58, S * 0.91];
      for (const cx of stations) {
        ctx.fillStyle = "rgba(9, 24, 48, 0.54)";
        ctx.fillRect(cx - 34, 84, 68, 344);
        ctx.strokeStyle = "rgba(191, 219, 254, 0.45)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(cx - 34, 84, 68, 344);

        ctx.save();
        ctx.translate(cx, S * 0.5);
        ctx.rotate(Math.PI / 2);

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f8fafc";
        ctx.font = '800 20px "Consolas", ui-monospace, monospace';
        ctx.fillText("INR18650 · 3.7V · 3400mAh", 0, -10);

        ctx.fillStyle = "#93c5fd";
        ctx.font = '700 13px "Consolas", ui-monospace, monospace';
        ctx.fillText("LI-ION 12.6Wh · HIGH-DRAIN 2S PACK", 0, 14);
        ctx.restore();
      }
    }

    commitCanvasEntryUpgrade(entry, target.canvas, true);
    target = null;
    return true;
  };

  const batteryScope: "primary" | "secondary" = tier === "mobile" ? "secondary" : "primary";
  enqueueEntryJob(entry, cacheKey, reversePolarity ? 7.0 : 6.0, paintBatteryMarkings, batteryScope);
  return registerLiveTexture(
    entry.liveTextures,
    finalizeTexture(placeholderCanvas, true, true, maxAnisotropy),
  );
}

/**
 * Pre-warm deferred kitchen/secondary draped blanket canvases within a strict <=3.0 ms (<=2.2 ms mobile)
 * wall-clock slice, automatically yielding remaining work to single-shot idle callbacks (or immediately
 * deferring while the tab is hidden or during high-velocity scroll).
 */
export function prewarmDeferredBlanketTextures(
  maxSliceMs = getActiveSliceBudgetMs(),
): void {
  if (!hasCanvasSupport()) return;
  const startMs = nowMs();
  const tier = isMobileTextureTier();
  const entry = ensureDrapedBlanketEntry(tier);
  if (entry.upgraded || entry.disposed) return;

  if (typeof window !== "undefined") {
    // Never run secondary/kitchen blanket canvas bakes synchronously during the mobile Hero boot quiet window
    if (tier === "mobile" && getBootHoldoffRemainingMs(startMs) > 0) {
      scheduleNextDeferredSlice();
      return;
    }
    firstPaintSettled = true;
    const budget = clampSliceBudget(maxSliceMs);
    const remaining = budget - (nowMs() - startMs);
    if (remaining > 0.8) {
      clearScheduledDeferredHandle();
      runDeferredSliceBudgeted(remaining);
    } else {
      scheduleNextDeferredSlice();
    }
  }
}

export function createPBRTextures(maxAnisotropy = 16): PBRTextureSet {
  const tier = isMobileTextureTier();
  const anisotropy = clampAnisotropy(maxAnisotropy, tier);
  const created: THREE.CanvasTexture[] = [];

  let arduino: ReturnType<typeof createArduinoTextures> | null = null;
  let shield: ReturnType<typeof createShieldTextures> | null = null;
  let foldedBlanket: ReturnType<typeof createFoldedBlanketTextures> | null = null;
  let drapedBlanket: ReturnType<typeof createDrapedBlanketTextures> | null = null;
  let estopCollarMap: THREE.CanvasTexture | null = null;
  let brushedNormal: THREE.CanvasTexture | null = null;
  let knurledNormal: THREE.CanvasTexture | null = null;
  let acrylicSatinNormal: THREE.CanvasTexture | null = null;
  let rubberStipple: ReturnType<typeof createRubberStippleTextures> | null = null;
  let plaLayerNormal: THREE.CanvasTexture | null = null;
  let powerBankMap: THREE.CanvasTexture | null = null;
  let ribbedHeatsinkNormal: THREE.CanvasTexture | null = null;

  const getArduino = () => {
    if (!arduino) {
      arduino = createArduinoTextures(anisotropy, tier);
      created.push(
        arduino.arduinoMap,
        arduino.arduinoRoughness,
        arduino.arduinoMetalness,
        arduino.arduinoNormal,
      );
    }
    return arduino;
  };

  const getShield = () => {
    if (!shield) {
      shield = createShieldTextures(anisotropy, tier);
      created.push(
        shield.shieldMap,
        shield.shieldRoughness,
        shield.shieldMetalness,
        shield.shieldNormal,
      );
    }
    return shield;
  };

  const getFoldedBlanket = () => {
    if (!foldedBlanket) {
      foldedBlanket = createFoldedBlanketTextures(anisotropy, tier);
      created.push(
        foldedBlanket.foldedBlanketMap,
        foldedBlanket.foldedBlanketRoughness,
        foldedBlanket.foldedBlanketNormal,
      );
    }
    return foldedBlanket;
  };

  const getDrapedBlanket = () => {
    if (!drapedBlanket) {
      drapedBlanket = createDrapedBlanketTextures(anisotropy, tier);
      created.push(
        drapedBlanket.blanketMap,
        drapedBlanket.blanketRoughness,
        drapedBlanket.blanketNormal,
      );
    }
    return drapedBlanket;
  };

  const getRubberStipple = () => {
    if (!rubberStipple) {
      rubberStipple = createRubberStippleTextures(anisotropy, tier);
      created.push(
        rubberStipple.rubberStippleNormal,
        rubberStipple.rubberStippleRoughness,
      );
    }
    return rubberStipple;
  };

  let disposed = false;

  return {
    get arduinoMap() {
      return getArduino().arduinoMap;
    },
    get arduinoRoughness() {
      return getArduino().arduinoRoughness;
    },
    get arduinoMetalness() {
      return getArduino().arduinoMetalness;
    },
    get arduinoNormal() {
      return getArduino().arduinoNormal;
    },
    get shieldMap() {
      return getShield().shieldMap;
    },
    get shieldRoughness() {
      return getShield().shieldRoughness;
    },
    get shieldMetalness() {
      return getShield().shieldMetalness;
    },
    get shieldNormal() {
      return getShield().shieldNormal;
    },
    get blanketMap() {
      return getDrapedBlanket().blanketMap;
    },
    get foldedBlanketMap() {
      return getFoldedBlanket().foldedBlanketMap;
    },
    get foldedBlanketRoughness() {
      return getFoldedBlanket().foldedBlanketRoughness;
    },
    get foldedBlanketNormal() {
      return getFoldedBlanket().foldedBlanketNormal;
    },
    get blanketRoughness() {
      return getDrapedBlanket().blanketRoughness;
    },
    get blanketNormal() {
      return getDrapedBlanket().blanketNormal;
    },
    get estopCollarMap() {
      if (!estopCollarMap) {
        estopCollarMap = createEstopCollarMap(anisotropy, tier);
        created.push(estopCollarMap);
      }
      return estopCollarMap;
    },
    get brushedNormal() {
      if (!brushedNormal) {
        brushedNormal = createBrushedNormal(anisotropy, tier);
        created.push(brushedNormal);
      }
      return brushedNormal;
    },
    get knurledNormal() {
      if (!knurledNormal) {
        knurledNormal = createKnurledNormal(anisotropy, tier);
        created.push(knurledNormal);
      }
      return knurledNormal;
    },
    get acrylicSatinNormal() {
      if (!acrylicSatinNormal) {
        acrylicSatinNormal = createAcrylicSatinNormal(anisotropy, tier);
        created.push(acrylicSatinNormal);
      }
      return acrylicSatinNormal;
    },
    get rubberStippleNormal() {
      return getRubberStipple().rubberStippleNormal;
    },
    get rubberStippleRoughness() {
      return getRubberStipple().rubberStippleRoughness;
    },
    get plaLayerNormal() {
      if (!plaLayerNormal) {
        plaLayerNormal = createPlaLayerNormal(anisotropy, tier);
        created.push(plaLayerNormal);
      }
      return plaLayerNormal;
    },
    get powerBankMap() {
      if (!powerBankMap) {
        powerBankMap = createPowerBankMap(anisotropy, tier);
        created.push(powerBankMap);
      }
      return powerBankMap;
    },
    get ribbedHeatsinkNormal() {
      if (!ribbedHeatsinkNormal) {
        ribbedHeatsinkNormal = createRibbedHeatsinkNormal(anisotropy, tier);
        created.push(ribbedHeatsinkNormal);
      }
      return ribbedHeatsinkNormal;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const tex of created) {
        tex.dispose();
      }
      created.length = 0;
      arduino = null;
      shield = null;
      foldedBlanket = null;
      drapedBlanket = null;
      estopCollarMap = null;
      brushedNormal = null;
      knurledNormal = null;
      acrylicSatinNormal = null;
      rubberStipple = null;
      plaLayerNormal = null;
      powerBankMap = null;
      ribbedHeatsinkNormal = null;
      // Release every unreferenced cached canvas, scratch buffer, typed-array pipeline state, and pending job
      pruneUnreferencedCacheEntries();
    },
  };
}
