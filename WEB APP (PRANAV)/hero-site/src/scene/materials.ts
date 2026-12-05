import * as THREE from "three";
import {
  createPBRTextures,
  createUnoLedMatrixCanvas,
  DEFERRED_SLICE_BUDGET_MS,
  MOBILE_BOOT_QUIET_MS,
  MOBILE_DEFERRED_SLICE_BUDGET_MS,
  type UnoMatrixDisplay,
  type UnoMatrixMode,
} from "./textures";

export type { UnoMatrixDisplay, UnoMatrixMode };

export interface RobotMaterials {
  blackAcrylic: THREE.MeshStandardMaterial;
  darkAnodized: THREE.MeshStandardMaterial;
  brushedAluminum: THREE.MeshStandardMaterial;
  cooktopStainless: THREE.MeshStandardMaterial;
  knurledBrass: THREE.MeshStandardMaterial;
  freenoveYellow: THREE.MeshStandardMaterial;
  rubberTire: THREE.MeshStandardMaterial;
  arduinoUnoQPcb: THREE.MeshStandardMaterial;
  arduinoTealPcb: THREE.MeshStandardMaterial;
  unoMatrixDisplay: UnoMatrixDisplay;
  unoLedMatrixMat: THREE.MeshStandardMaterial;
  brushedNormal: THREE.CanvasTexture;
  qwiicWhite: THREE.MeshStandardMaterial;
  freenoveShieldPcb: THREE.MeshStandardMaterial;
  qualcommChip: THREE.MeshStandardMaterial;
  servoBlue: THREE.MeshStandardMaterial;
  hcBlue: THREE.MeshStandardMaterial;
  servoDark: THREE.MeshStandardMaterial;
  servoHornWhite: THREE.MeshStandardMaterial;
  batteryCellBlue: THREE.MeshStandardMaterial;
  batteryHolderBlack: THREE.MeshStandardMaterial;
  screwTerminalGreen: THREE.MeshStandardMaterial;
  goldPin: THREE.MeshStandardMaterial;
  cameraLensGlass: THREE.MeshPhysicalMaterial;
  cameraLedAmber: THREE.MeshStandardMaterial;
  estopCrimson: THREE.MeshStandardMaterial;
  safetyYellow: THREE.MeshStandardMaterial;
  safetyYellowCollar: THREE.MeshStandardMaterial;
  fiberglassBlanket: THREE.MeshStandardMaterial;
  foldedBlanketCloth: THREE.MeshStandardMaterial;
  yellowFireBlanket: THREE.MeshStandardMaterial;
  redPlaTruss: THREE.MeshStandardMaterial;
  perforatedAluminum: THREE.MeshStandardMaterial;
  beigePowerBank: THREE.MeshStandardMaterial;
  ribbedUsbHub: THREE.MeshStandardMaterial;
  webcamLedGreen: THREE.MeshStandardMaterial;
  pullTabRed: THREE.MeshStandardMaterial;
  navyAccent: THREE.MeshStandardMaterial;
  wireRed: THREE.MeshStandardMaterial;
  wireBlack: THREE.MeshStandardMaterial;
  wireNavy: THREE.MeshStandardMaterial;
  wireYellow: THREE.MeshStandardMaterial;
  wireOrange: THREE.MeshStandardMaterial;
  ribbonSilver: THREE.MeshStandardMaterial;
  // Typed aliases for modular sub-builders
  acrylicBlack: THREE.MeshStandardMaterial;
  acrylicEdge: THREE.MeshStandardMaterial;
  icChipBlack: THREE.MeshStandardMaterial;
  tireRubber: THREE.MeshStandardMaterial;
  terminalGreen: THREE.MeshStandardMaterial;
  pcbGold: THREE.MeshStandardMaterial;
  irEmitterBlue: THREE.MeshStandardMaterial;
  heatsinkDark: THREE.MeshStandardMaterial;
  unoHeartbeatGreen: THREE.MeshStandardMaterial;
  sg90ServoBlue: THREE.MeshStandardMaterial;
  hcsr04BluePcb: THREE.MeshStandardMaterial;
  transducerMesh: THREE.MeshStandardMaterial;
  emberAnodized: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export type RobotMaterialSet = RobotMaterials;

type WebbingTier = "desktop" | "mobile";
type WebbingCanvas = HTMLCanvasElement | OffscreenCanvas;
type WebbingContext2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const MOBILE_WEBBING_SIZE = 128; // Strictly <= 256px mobile webbing budget
const DESKTOP_WEBBING_SIZE = 256;
const WEBBING_PLACEHOLDER_SIZE = 4;

const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;

type IdleWindow = Window & {
  requestIdleCallback?: (
    cb: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void,
    opts?: { timeout: number },
  ) => number;
  cancelIdleCallback?: (id: number) => void;
};

interface WebbingCacheEntry {
  color: WebbingCanvas;
  normal: WebbingCanvas;
  upgraded: boolean;
  disposed: boolean;
  refCount: number;
  liveMaps: Set<THREE.CanvasTexture>;
  liveNormals: Set<THREE.CanvasTexture>;
  cancelPending: (() => void) | null;
}

const webbingCanvasCache = new Map<WebbingTier, WebbingCacheEntry>();

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function releaseWebbingCanvas(canvas: WebbingCanvas | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore read-only or detached mock canvases
  }
}

function isMobileWebbingTier(): WebbingTier {
  if (typeof window === "undefined") return "desktop";
  if (window.innerWidth <= 960) return "mobile";
  const nav = typeof navigator !== "undefined"
    ? (navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean };
      })
    : undefined;
  if (nav?.connection?.saveData === true) return "mobile";
  const ultraLowMemory =
    typeof nav?.deviceMemory === "number" && nav.deviceMemory <= 2;
  if (ultraLowMemory) return "mobile";
  const lowCores =
    typeof nav?.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4;
  const lowMemory =
    typeof nav?.deviceMemory === "number" && nav.deviceMemory <= 4;
  const coarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return coarsePointer && (lowCores || lowMemory) ? "mobile" : "desktop";
}

function makeWebbingCanvas(size: number): {
  canvas: WebbingCanvas;
  ctx: WebbingContext2D;
} | null {
  if (typeof OffscreenCanvas !== "undefined") {
    try {
      const off = new OffscreenCanvas(size, size);
      const offCtx = off.getContext("2d");
      if (offCtx) return { canvas: off, ctx: offCtx };
    } catch {
      // Fall back to HTMLCanvasElement
    }
  }
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  return { canvas, ctx };
}

function makeSolidWebbingPlaceholder(fillStyle: string): WebbingCanvas | null {
  const target = makeWebbingCanvas(WEBBING_PLACEHOLDER_SIZE);
  if (!target) return null;
  target.ctx.fillStyle = fillStyle;
  target.ctx.fillRect(0, 0, WEBBING_PLACEHOLDER_SIZE, WEBBING_PLACEHOLDER_SIZE);
  return target.canvas;
}

function rebindWebbingTextures(
  liveSet: Set<THREE.CanvasTexture>,
  newCanvas: WebbingCanvas,
): void {
  if (liveSet.size === 0) return;
  const sharedSource = new THREE.Source(newCanvas);
  for (const tex of liveSet) {
    // WebGL2 allocates immutable texStorage2D on first upload: dispose before changing dimensions
    tex.dispose();
    tex.source = sharedSource;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
  }
}

function scheduleDeferredWebbingUpgrade(
  tier: WebbingTier,
  entry: WebbingCacheEntry,
): void {
  if (typeof window === "undefined") return;
  const idleWin = window as IdleWindow;
  const size = tier === "mobile" ? MOBILE_WEBBING_SIZE : DESKTOP_WEBBING_SIZE;
  const sliceBudgetMs =
    tier === "mobile" ? MOBILE_DEFERRED_SLICE_BUDGET_MS : DEFERRED_SLICE_BUDGET_MS;

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let idleId: number | null = null;
  let colorTarget: ReturnType<typeof makeWebbingCanvas> = null;
  let normTarget: ReturnType<typeof makeWebbingCanvas> = null;
  let cImg: ImageData | null = null;
  let nImg: ImageData | null = null;
  let c32: Uint32Array | null = null;
  let n32: Uint32Array | null = null;
  let sinX: Float32Array | null = null;
  let cosX: Float32Array | null = null;
  let crossYarn: Float32Array | null = null;
  let crossDx: Float32Array | null = null;
  let seamDip: Float32Array | null = null;
  let dPhaseDx: Float32Array | null = null;
  let twoPiOverPitch = 0;
  let dPhaseDyScaled = 0;
  let rowCursor = 0;

  const clearScheduled = () => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (idleId !== null) {
      idleWin.cancelIdleCallback?.(idleId);
      idleId = null;
    }
  };

  const releaseScratch = () => {
    releaseWebbingCanvas(colorTarget?.canvas);
    releaseWebbingCanvas(normTarget?.canvas);
    colorTarget = null;
    normTarget = null;
    cImg = null;
    nImg = null;
    c32 = null;
    n32 = null;
    sinX = null;
    cosX = null;
    crossYarn = null;
    crossDx = null;
    seamDip = null;
    dPhaseDx = null;
  };

  entry.cancelPending = () => {
    clearScheduled();
    releaseScratch();
    entry.cancelPending = null;
  };

  const scheduleNextSlice = () => {
    if (entry.disposed) {
      releaseScratch();
      entry.cancelPending = null;
      return;
    }
    if (typeof idleWin.requestIdleCallback === "function") {
      idleId = idleWin.requestIdleCallback(
        () => {
          idleId = null;
          runSlice();
        },
        { timeout: tier === "mobile" ? 1400 : 450 },
      );
    } else {
      timeoutId = setTimeout(
        () => {
          timeoutId = null;
          runSlice();
        },
        tier === "mobile" ? 56 : 16,
      );
    }
  };

  const runSlice = () => {
    if (entry.disposed) {
      releaseScratch();
      entry.cancelPending = null;
      return;
    }
    const deadlineMs = nowMs() + sliceBudgetMs;

    try {
      if (!colorTarget || !normTarget || !cImg || !nImg || !sinX) {
        colorTarget = makeWebbingCanvas(size);
        normTarget = makeWebbingCanvas(size);
        if (!colorTarget || !normTarget) {
          releaseScratch();
          entry.cancelPending = null;
          return;
        }
        cImg = colorTarget.ctx.createImageData(size, size);
        nImg = normTarget.ctx.createImageData(size, size);
        c32 = IS_LITTLE_ENDIAN ? new Uint32Array(cImg.data.buffer) : null;
        n32 = IS_LITTLE_ENDIAN ? new Uint32Array(nImg.data.buffer) : null;

        // Fine woven crimson nylon herringbone twill (6 chevron columns across tape width)
        const scale = size / 256;
        const colWidth = size / 6;
        const pitch = 10 * scale;
        twoPiOverPitch = (Math.PI * 2) / pitch;
        dPhaseDyScaled = twoPiOverPitch * 0.46;
        const crossFreq = (Math.PI * 2) / (4.5 * scale);
        const seamMargin = 1.5 * scale;

        sinX = new Float32Array(size);
        cosX = new Float32Array(size);
        crossYarn = new Float32Array(size);
        crossDx = new Float32Array(size);
        seamDip = new Float32Array(size);
        dPhaseDx = new Float32Array(size);
        for (let x = 0; x < size; x++) {
          const col = Math.floor(x / colWidth);
          const dir = (col & 1) === 0 ? 1 : -1;
          const localX = x - col * colWidth;
          const xPhase = dir * localX * twoPiOverPitch;
          sinX[x] = Math.sin(xPhase);
          cosX[x] = Math.cos(xPhase);
          const cxAng = x * crossFreq;
          crossYarn[x] = Math.sin(cxAng) * 0.24;
          crossDx[x] = Math.cos(cxAng) * 0.18;
          seamDip[x] = localX < seamMargin || localX > colWidth - seamMargin ? -0.22 : 0.0;
          dPhaseDx[x] = dir * twoPiOverPitch * 0.46;
        }
      }

      const cData = cImg.data;
      const nData = nImg.data;
      const sXArr = sinX;
      const cXArr = cosX!;
      const cyArr = crossYarn!;
      const cdxArr = crossDx!;
      const sdArr = seamDip!;
      const dpdxArr = dPhaseDx!;

      while (rowCursor < size) {
        const bandEnd = Math.min(size, rowCursor + 16);
        for (let y = rowCursor; y < bandEnd; y++) {
          const yPhase = y * twoPiOverPitch;
          const sY = Math.sin(yPhase);
          const cY = Math.cos(yPhase);
          const rowOff = y * size;
          for (let x = 0; x < size; x++) {
            const sX = sXArr[x];
            const cX = cXArr[x];
            const twill = sY * cX + cY * sX;
            const cosPhase = cY * cX - sY * sX;
            const h = twill * 0.74 + cyArr[x] + sdArr[x];

            // Clamped below 248 so crimson nylon twill peaks stay tactile with zero highlight clipping
            let lum = (218 + h * 34 + 0.5) | 0;
            if (lum < 152) lum = 152;
            else if (lum > 248) lum = 248;
            const gb = (lum * 0.93 + 0.5) | 0;

            const nx = cosPhase * dpdxArr[x] + cdxArr[x];
            const ny = cosPhase * dPhaseDyScaled;
            const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
            const nR = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
            const nG = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
            const nB = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;

            const pIdx = rowOff + x;
            if (c32 && n32) {
              c32[pIdx] = (0xff000000 | (gb << 16) | (gb << 8) | lum) >>> 0;
              n32[pIdx] = (0xff000000 | (nB << 16) | (nG << 8) | nR) >>> 0;
            } else {
              const idx = pIdx * 4;
              cData[idx] = lum;
              cData[idx + 1] = gb;
              cData[idx + 2] = gb;
              cData[idx + 3] = 255;
              nData[idx] = nR;
              nData[idx + 1] = nG;
              nData[idx + 2] = nB;
              nData[idx + 3] = 255;
            }
          }
        }
        rowCursor = bandEnd;
        if (rowCursor < size && nowMs() >= deadlineMs) {
          scheduleNextSlice();
          return;
        }
      }

      colorTarget.ctx.putImageData(cImg, 0, 0);
      normTarget.ctx.putImageData(nImg, 0, 0);

      const nextColor = colorTarget.canvas;
      const nextNormal = normTarget.canvas;
      const prevColor = entry.color;
      const prevNormal = entry.normal;

      // Detach scratch refs before commit so cancelPending never releases committed canvases
      colorTarget = null;
      normTarget = null;
      cImg = null;
      nImg = null;
      c32 = null;
      n32 = null;
      sinX = null;
      cosX = null;
      crossYarn = null;
      crossDx = null;
      seamDip = null;
      dPhaseDx = null;

      entry.color = nextColor;
      entry.normal = nextNormal;
      entry.upgraded = true;
      entry.cancelPending = null;

      rebindWebbingTextures(entry.liveMaps, nextColor);
      rebindWebbingTextures(entry.liveNormals, nextNormal);
      if (prevColor !== nextColor) releaseWebbingCanvas(prevColor);
      if (prevNormal !== nextNormal) releaseWebbingCanvas(prevNormal);
    } catch {
      releaseScratch();
      entry.cancelPending = null;
    }
  };

  if (tier === "mobile") {
    timeoutId = setTimeout(() => {
      timeoutId = null;
      scheduleNextSlice();
    }, MOBILE_BOOT_QUIET_MS);
  } else {
    scheduleNextSlice();
  }
}

function createHerringboneWebbingTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  dispose: () => void;
} | null {
  const tier = isMobileWebbingTier();
  let entry = webbingCanvasCache.get(tier);

  if (!entry) {
    // Instant 4x4 DC-matched crimson twill & flat normal placeholders (<0.05 ms CPU, zero boot loops)
    const colorPlaceholder = makeSolidWebbingPlaceholder("rgb(218,203,203)");
    const normPlaceholder = makeSolidWebbingPlaceholder("#8080ff");
    if (!colorPlaceholder || !normPlaceholder) {
      releaseWebbingCanvas(colorPlaceholder);
      releaseWebbingCanvas(normPlaceholder);
      return null;
    }

    entry = {
      color: colorPlaceholder,
      normal: normPlaceholder,
      upgraded: false,
      disposed: false,
      refCount: 0,
      liveMaps: new Set(),
      liveNormals: new Set(),
      cancelPending: null,
    };
    webbingCanvasCache.set(tier, entry);
    scheduleDeferredWebbingUpgrade(tier, entry);
  }

  entry.refCount += 1;
  const cachedEntry = entry;
  const aniso = Math.min(Math.max(1, maxAnisotropy), tier === "mobile" ? 4 : 16);
  const map = new THREE.CanvasTexture(cachedEntry.color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 9);
  map.anisotropy = aniso;
  map.needsUpdate = true;

  const normal = new THREE.CanvasTexture(cachedEntry.normal);
  normal.colorSpace = THREE.NoColorSpace;
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(1.5, 9);
  normal.anisotropy = aniso;
  normal.needsUpdate = true;

  cachedEntry.liveMaps.add(map);
  cachedEntry.liveNormals.add(normal);

  let texDisposed = false;
  return {
    map,
    normal,
    dispose() {
      if (texDisposed) return;
      texDisposed = true;
      cachedEntry.liveMaps.delete(map);
      cachedEntry.liveNormals.delete(normal);
      map.dispose();
      normal.dispose();
      // Detach canvas source pointers so Texture wrappers never retain released canvases in GC graphs
      map.source.data = null;
      normal.source.data = null;
      cachedEntry.refCount = Math.max(0, cachedEntry.refCount - 1);
      if (cachedEntry.refCount === 0) {
        cachedEntry.disposed = true;
        cachedEntry.cancelPending?.();
        if (webbingCanvasCache.get(tier) === cachedEntry) {
          webbingCanvasCache.delete(tier);
        }
        releaseWebbingCanvas(cachedEntry.color);
        releaseWebbingCanvas(cachedEntry.normal);
      }
    },
  };
}

interface StandardCloneOverrides {
  color: THREE.ColorRepresentation;
  metalness: number;
  roughness: number;
  envMapIntensity?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  roughnessMap?: THREE.Texture | null;
  metalnessMap?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: [number, number];
  vertexColors?: boolean;
  side?: THREE.Side;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
}

function createNeutral1x1Texture(
  rgba: [number, number, number, number],
  colorSpace: THREE.ColorSpace,
): THREE.DataTexture {
  const data = new Uint8Array(rgba);
  const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  texture.colorSpace = colorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function cloneStandardPrototype(
  proto: THREE.MeshStandardMaterial,
  overrides: StandardCloneOverrides,
): THREE.MeshStandardMaterial {
  const mat = proto.clone();
  mat.color.set(overrides.color);
  mat.metalness = overrides.metalness;
  mat.roughness = overrides.roughness;
  if (overrides.envMapIntensity !== undefined) {
    mat.envMapIntensity = overrides.envMapIntensity;
  }
  if (overrides.emissive !== undefined) {
    mat.emissive.set(overrides.emissive);
  }
  if (overrides.emissiveIntensity !== undefined) {
    mat.emissiveIntensity = overrides.emissiveIntensity;
  }
  if (overrides.map !== undefined) {
    mat.map = overrides.map;
  }
  if (overrides.roughnessMap !== undefined) {
    mat.roughnessMap = overrides.roughnessMap;
  }
  if (overrides.metalnessMap !== undefined) {
    mat.metalnessMap = overrides.metalnessMap;
  }
  if (overrides.normalMap !== undefined) {
    mat.normalMap = overrides.normalMap;
  }
  if (overrides.normalScale !== undefined) {
    mat.normalScale.set(overrides.normalScale[0], overrides.normalScale[1]);
  }
  if (overrides.vertexColors !== undefined) {
    mat.vertexColors = overrides.vertexColors;
  }
  if (overrides.side !== undefined) {
    mat.side = overrides.side;
  }
  if (overrides.polygonOffset !== undefined) {
    mat.polygonOffset = overrides.polygonOffset;
  }
  if (overrides.polygonOffsetFactor !== undefined) {
    mat.polygonOffsetFactor = overrides.polygonOffsetFactor;
  }
  if (overrides.polygonOffsetUnits !== undefined) {
    mat.polygonOffsetUnits = overrides.polygonOffsetUnits;
  }
  return mat;
}

export function createRobotMaterials(maxAnisotropy = 16): RobotMaterials {
  const tex = createPBRTextures(maxAnisotropy);
  const unoMatrixDisplay = createUnoLedMatrixCanvas(maxAnisotropy);
  const webbingTex = createHerringboneWebbingTextures(maxAnisotropy);

  // Neutral 1x1 unit textures let multi-map PBR materials (PCBs, rubber tires, webbing straps,
  // stowed/deployed fiberglass blanket) share ONE compiled WebGLProgram permutation without
  // extra shader compiles on Hero boot or Ch. 4 Kitchen entry.
  const neutralWhiteSrgb = createNeutral1x1Texture(
    [255, 255, 255, 255],
    THREE.SRGBColorSpace,
  );
  const neutralWhiteLinear = createNeutral1x1Texture(
    [255, 255, 255, 255],
    THREE.NoColorSpace,
  );

  // Deduplicated WebGLProgram architecture across all 38 robot/kitchen materials (ZERO custom
  // shader loops / zero HLSL X3595 warnings, and ZERO new shader compiles on Ch. 4 kitchen entry):
  //   1. solidStandardProto       -> standard + FrontSide (21 solid ABS/polymer/wire/LED materials)
  //   2. normal-only standard     -> standard + normalMap + FrontSide (8 surfaces: blackAcrylic,
  //                                  acrylicEdge, darkAnodized, brushedAluminum, knurledBrass,
  //                                  navyAccent, transducerMesh, cooktopStainless — merges directly
  //                                  into buildRobot.ts's existing standard+normalMap program and
  //                                  eliminates the redundant MeshPhysicalMaterial acrylic shader +
  //                                  3 dummy texture fetches per fragment!)
  //   3. map-only standard        -> standard + map + FrontSide (safetyYellowCollar — merges into
  //                                  buildRobot.ts's existing standard+map program, zero dummy maps)
  //   4. pbrTexturedStandardProto -> standard + map + roughnessMap + metalnessMap + normalMap (5 mats:
  //                                  arduinoUnoQPcb, freenoveShieldPcb, rubberTire, pullTabRed, and
  //                                  lazy Ch. 4 fiberglassBlanket)
  //   5. foldedBlanketCloth       -> pbrTexturedStandardProto + vertexColors (stowed S-fold blanket AO)
  //   6. unoLedMatrixMat          -> standard + map + emissiveMap + toneMapped:false (8x13 LED matrix)
  //   7. cameraLensGlass          -> ONLY MeshPhysicalMaterial in RobotMaterials (AR lens iridescence)
  const solidStandardProto = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    metalness: 0.0,
    roughness: 0.4,
    envMapIntensity: 0.85,
    side: THREE.FrontSide,
    alphaTest: 0,
    transparent: false,
  });

  const pbrTexturedStandardProto = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: neutralWhiteSrgb,
    roughnessMap: neutralWhiteLinear,
    metalnessMap: neutralWhiteLinear,
    normalMap: tex.brushedNormal,
    normalScale: new THREE.Vector2(0, 0),
    metalness: 0.0,
    roughness: 0.5,
    envMapIntensity: 1.0,
    side: THREE.FrontSide,
    alphaTest: 0,
    transparent: false,
  });

  const materials = {
    // Glossy-satin laser-cut cast black acrylic/PMMA decks (MeshStandardMaterial avoids an extra
    // #define PHYSICAL shader at Hero boot and on X-Ray toggle): deep obsidian dielectric
    // (metalness 0.0, sleek cast-PMMA roughness 0.235, Fresnel envMapIntensity 0.72 & subtle
    // emissive 0.032) so horizontal decks hold rich obsidian shadows while grazing Fresnel
    // catchlights trace studio softboxes and warm kitchen tungsten/firelight rims cleanly across
    // the deck (and retain crisp 0.24 X-Ray silhouette).
    blackAcrylic: cloneStandardPrototype(solidStandardProto, {
      color: "#080b10",
      emissive: "#05070c",
      emissiveIntensity: 0.032,
      metalness: 0.0,
      roughness: 0.235,
      normalMap: tex.acrylicSatinNormal,
      normalScale: [0.026, 0.026],
      envMapIntensity: 0.72,
    }),
    // Multi-coated optical camera lens dome: sole MeshPhysicalMaterial retained for true thin-film
    // AR iridescence + optical clearcoat (aligned with buildRobot.ts lens clones so zero extra
    // physical shader permutations compile)
    cameraLensGlass: new THREE.MeshPhysicalMaterial({
      color: "#081730",
      metalness: 0.06,
      roughness: 0.024,
      ior: 1.54,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      sheen: 0.0,
      transmission: 0.0,
      specularIntensity: 1.0,
      iridescence: 1.0,
      iridescenceIOR: 1.38,
      iridescenceThicknessRange: [280, 520],
      envMapIntensity: 1.80,
      side: THREE.FrontSide,
      alphaTest: 0,
      transparent: false,
    }),

    // --- Calibrated MeshStandardMaterial (normalMap-only: merges into buildRobot.ts's existing
    //     standard+normalMap program with zero wasted map/roughnessMap/metalnessMap fetches) ---
    // Hard-coat Type-III dark-anodized CNC 6061 aluminum brackets & linkages: anisotropic brushed
    // normalScale [0.12, 0.35] elongates gunmetal-obsidian chamfer speculars perpendicular to the
    // CNC grain for crisp separation against both #000000 studio and warm evening kitchen firelight
    darkAnodized: cloneStandardPrototype(solidStandardProto, {
      color: "#2e3a4a",
      metalness: 0.91,
      roughness: 0.225,
      normalMap: tex.brushedNormal,
      normalScale: [0.12, 0.35],
      envMapIntensity: 1.66,
    }),
    // Machined 6061-T6 CNC aluminum (single straight 180° arm & billet fasteners): neutral-raw
    // silver albedo (#ebf0f4), satin-brushed roughness 0.20, and anisotropic normalScale [0.11, 0.39]
    // carry both cool studio rim and warm tungsten/firelight GGX specular streaks cleanly along
    // straight planar flanks while keeping milled chamfer catchlights razor-sharp
    brushedAluminum: cloneStandardPrototype(solidStandardProto, {
      color: "#ebf0f4",
      metalness: 0.95,
      roughness: 0.20,
      normalMap: tex.brushedNormal,
      normalScale: [0.11, 0.39],
      envMapIntensity: 1.78,
    }),
    // Warm machined C36000 knurled brass standoffs & motor lugs: rich champagne-gold alloy luster
    // (roughness 0.185, envMapIntensity 1.62) with crisp diamond-knurl micro-facets gleaming between
    // obsidian acrylic decks under both studio champagne catchlights and kitchen tungsten/firelight
    knurledBrass: cloneStandardPrototype(solidStandardProto, {
      color: "#dca940",
      metalness: 0.96,
      roughness: 0.185,
      normalMap: tex.knurledNormal,
      normalScale: [0.58, 0.58],
      envMapIntensity: 1.62,
    }),
    // Brushed deep-navy anodized aluminum trim with directional CNC specular anisotropy
    navyAccent: cloneStandardPrototype(solidStandardProto, {
      color: "#16335c",
      metalness: 0.89,
      roughness: 0.20,
      normalMap: tex.brushedNormal,
      normalScale: [0.16, 0.34],
      envMapIntensity: 1.30,
    }),
    // Brushed 6061 machined silver aluminum twin struts (#CFD6DE, directional brushed normal)
    perforatedAluminum: cloneStandardPrototype(solidStandardProto, {
      color: "#CFD6DE",
      metalness: 0.88,
      roughness: 0.26,
      normalMap: tex.brushedNormal,
      normalScale: [0.10, 0.30],
      envMapIntensity: 1.56,
    }),
    // Fire-engine crimson 3D-printed PLA superstructure, trusses, pedestal & soaring 3x5 aerial lattice
    redPlaTruss: cloneStandardPrototype(solidStandardProto, {
      color: "#C81E24",
      metalness: 0.04,
      roughness: 0.38,
      normalMap: tex.plaLayerNormal,
      normalScale: [0.32, 0.52],
      envMapIntensity: 0.92,
    }),
    // Dark anodized charcoal aluminum ribbed USB-C hub with parallel heatsink extrusion flutes
    ribbedUsbHub: cloneStandardPrototype(solidStandardProto, {
      color: "#1A1E24",
      metalness: 0.72,
      roughness: 0.32,
      normalMap: tex.ribbedHeatsinkNormal,
      normalScale: [0.85, 0.25],
      envMapIntensity: 1.35,
    }),
    // Ultrasonic HC-SR04 perforated transducer mesh
    transducerMesh: cloneStandardPrototype(solidStandardProto, {
      color: "#2f3e52",
      metalness: 0.78,
      roughness: 0.40,
      normalMap: tex.knurledNormal,
      normalScale: [0.62, 0.62],
      envMapIntensity: 1.08,
    }),

    // --- Calibrated MeshStandardMaterial (map-only: merges into buildRobot.ts's existing standard+map) ---
    // E-Stop safety-yellow printed collar (anti-clipped under studio & kitchen lighting)
    safetyYellowCollar: cloneStandardPrototype(solidStandardProto, {
      color: "#e6dfd2",
      map: tex.estopCollarMap,
      metalness: 0.0,
      roughness: 0.37,
      envMapIntensity: 0.50,
    }),
    // Visible warm alabaster/beige polycarbonate USB-C power bank (#DDD0BC base + frosted grey upper half & FCC/CE markings)
    beigePowerBank: cloneStandardPrototype(solidStandardProto, {
      color: "#ffffff",
      map: tex.powerBankMap,
      metalness: 0.02,
      roughness: 0.42,
      envMapIntensity: 0.78,
    }),

    // --- Calibrated MeshStandardMaterial (pbrTexturedStandardProto: 4 Hero + 1 lazy Ch. 4 material) ---
    // Matte-vulcanized ribbed EPDM rubber tire treads (effective roughness 0.66..0.92 via stipple map):
    // deep carbon-black albedo (#171a20) lifts sculpted chevron lugs cleanly off #000000 and the
    // studio floor reflection while asymmetric normalScale [0.82, 0.74] sharpens rib shoulders & sipes
    rubberTire: cloneStandardPrototype(pbrTexturedStandardProto, {
      color: "#171a20",
      metalness: 0.0,
      roughness: 0.94,
      roughnessMap: tex.rubberStippleRoughness,
      normalMap: tex.rubberStippleNormal,
      normalScale: [0.82, 0.74],
      envMapIntensity: 0.60,
    }),
    // Qualcomm Arduino UNO Q matte-black/teal PCB solder mask + luminous 24k ENIG gold pads
    arduinoUnoQPcb: cloneStandardPrototype(pbrTexturedStandardProto, {
      color: "#f2fbfb",
      map: tex.arduinoMap,
      roughnessMap: tex.arduinoRoughness,
      metalnessMap: tex.arduinoMetalness,
      normalMap: tex.arduinoNormal,
      normalScale: [0.54, 0.54],
      metalness: 1.0,
      roughness: 0.98,
      envMapIntensity: 1.18,
    }),
    // Freenove 4WD expansion shield matte PCB solder mask + metallic ENIG headers & traces
    freenoveShieldPcb: cloneStandardPrototype(pbrTexturedStandardProto, {
      color: "#ffffff",
      map: tex.shieldMap,
      roughnessMap: tex.shieldRoughness,
      metalnessMap: tex.shieldMetalness,
      normalMap: tex.shieldNormal,
      normalScale: [0.48, 0.48],
      metalness: 1.0,
      roughness: 0.98,
      envMapIntensity: 1.04,
    }),
    // Herringbone-woven crimson nylon fire-blanket pull straps (closed manifold stadium-tube geometry)
    pullTabRed: cloneStandardPrototype(pbrTexturedStandardProto, {
      color: "#bc1e2e",
      map: webbingTex?.map ?? neutralWhiteSrgb,
      normalMap: webbingTex?.normal ?? tex.foldedBlanketNormal,
      normalScale: [0.76, 0.76],
      metalness: 0.0,
      roughness: 0.74,
      envMapIntensity: 0.52,
    }),
    // Stowed woven safety canary-yellow fire blanket (#F6DF34 base, #E4C824-#FFEC52 warp/weft thread shading,
    // matte roughness 0.86 with subtle cloth sheen along grazing folds)
    foldedBlanketCloth: cloneStandardPrototype(pbrTexturedStandardProto, {
      color: "#fffdf2",
      vertexColors: true,
      map: tex.foldedBlanketMap,
      roughnessMap: tex.foldedBlanketRoughness,
      normalMap: tex.foldedBlanketNormal,
      normalScale: [1.18, 1.18],
      metalness: 0.0,
      roughness: 0.86,
      side: THREE.FrontSide,
      envMapIntensity: 0.58,
    }),

    // --- Calibrated MeshStandardMaterial (solidStandardProto: 21 materials, 1 shader permutation) ---
    // Injection-molded Freenove industrial yellow ABS (5-spoke wheel hubs & TT motor housings):
    // true dielectric satin ABS (metalness 0, roughness 0.365) calibrated to preserve sculptural
    // spoke gradients and prevent clipping to flat yellow under Hero and Disassembly key lights
    freenoveYellow: cloneStandardPrototype(solidStandardProto, {
      color: "#ba7705",
      metalness: 0.0,
      roughness: 0.365,
      envMapIntensity: 0.42,
    }),
    // E-Stop industrial safety yellow ABS shroud (matched anti-clip satin calibration)
    safetyYellow: cloneStandardPrototype(solidStandardProto, {
      color: "#b47305",
      metalness: 0.0,
      roughness: 0.375,
      envMapIntensity: 0.42,
    }),
    // E-Stop glossy crimson polycarbonate mushroom actuator (true dielectric polycarbonate with
    // liquid studio softbox catchlight across the dome silhouette against the satin yellow shroud)
    estopCrimson: cloneStandardPrototype(solidStandardProto, {
      color: "#a80d1c",
      metalness: 0.0,
      roughness: 0.115,
      envMapIntensity: 1.28,
    }),
    qwiicWhite: cloneStandardPrototype(solidStandardProto, {
      color: "#eef2f7",
      metalness: 0.0,
      roughness: 0.36,
      envMapIntensity: 0.84,
    }),
    // Matte-satin IC epoxy molding compound (EMC) for QRB2210 base, H-bridges & optical light-trap baffles
    qualcommChip: cloneStandardPrototype(solidStandardProto, {
      color: "#12161f",
      metalness: 0.14,
      roughness: 0.42,
      envMapIntensity: 0.72,
    }),
    servoBlue: cloneStandardPrototype(solidStandardProto, {
      color: "#1c3f7a",
      metalness: 0.02,
      roughness: 0.26,
      envMapIntensity: 0.94,
    }),
    hcBlue: cloneStandardPrototype(solidStandardProto, {
      color: "#1452aa",
      metalness: 0.06,
      roughness: 0.34,
      envMapIntensity: 0.92,
    }),
    servoDark: cloneStandardPrototype(solidStandardProto, {
      color: "#181e29",
      metalness: 0.04,
      roughness: 0.44,
      envMapIntensity: 0.78,
    }),
    servoHornWhite: cloneStandardPrototype(solidStandardProto, {
      color: "#e8ebf0",
      metalness: 0.0,
      roughness: 0.38,
      envMapIntensity: 0.78,
    }),
    batteryCellBlue: cloneStandardPrototype(solidStandardProto, {
      color: "#1d4d8c",
      metalness: 0.24,
      roughness: 0.22,
      envMapIntensity: 1.10,
    }),
    batteryHolderBlack: cloneStandardPrototype(solidStandardProto, {
      color: "#191e27",
      metalness: 0.0,
      roughness: 0.66,
      envMapIntensity: 0.58,
    }),
    screwTerminalGreen: cloneStandardPrototype(solidStandardProto, {
      color: "#1f5138",
      metalness: 0.0,
      roughness: 0.40,
      envMapIntensity: 0.80,
    }),
    goldPin: cloneStandardPrototype(solidStandardProto, {
      color: "#dca93b",
      metalness: 0.955,
      roughness: 0.18,
      envMapIntensity: 1.46,
    }),
    cameraLedAmber: cloneStandardPrototype(solidStandardProto, {
      color: "#f59e0b",
      emissive: "#d97706",
      emissiveIntensity: 1.2,
      metalness: 0.04,
      roughness: 0.22,
      envMapIntensity: 0.85,
    }),
    // Logitech C925e glowing emerald-green webcam status LED
    webcamLedGreen: cloneStandardPrototype(solidStandardProto, {
      color: "#1EFF6A",
      emissive: "#1EFF6A",
      emissiveIntensity: 2.6,
      metalness: 0.02,
      roughness: 0.18,
      envMapIntensity: 0.85,
    }),
    unoHeartbeatGreen: cloneStandardPrototype(solidStandardProto, {
      color: "#34d399",
      emissive: "#10b981",
      emissiveIntensity: 1.55,
      metalness: 0.04,
      roughness: 0.2,
      envMapIntensity: 0.85,
    }),
    irEmitterBlue: cloneStandardPrototype(solidStandardProto, {
      color: "#1e3a8a",
      metalness: 0.04,
      roughness: 0.12,
      envMapIntensity: 1.24,
    }),
    wireRed: cloneStandardPrototype(solidStandardProto, {
      color: "#dc2626",
      metalness: 0.0,
      roughness: 0.46,
      envMapIntensity: 0.78,
    }),
    wireBlack: cloneStandardPrototype(solidStandardProto, {
      color: "#141821",
      metalness: 0.0,
      roughness: 0.52,
      envMapIntensity: 0.72,
    }),
    wireNavy: cloneStandardPrototype(solidStandardProto, {
      color: "#1e3a5f",
      metalness: 0.0,
      roughness: 0.48,
      envMapIntensity: 0.78,
    }),
    wireYellow: cloneStandardPrototype(solidStandardProto, {
      color: "#d6a006",
      metalness: 0.0,
      roughness: 0.44,
      envMapIntensity: 0.74,
    }),
    // Burnt-orange USB-C PD power lead (frame_06.jpg)
    wireOrange: cloneStandardPrototype(solidStandardProto, {
      color: "#D95A26",
      metalness: 0.0,
      roughness: 0.45,
      envMapIntensity: 0.78,
    }),
    // CSI silver flex ribbon (closed TubeGeometry in wiringHarness.ts -> FrontSide shares solidStandardProto)
    ribbonSilver: cloneStandardPrototype(solidStandardProto, {
      color: "#cfd9e5",
      metalness: 0.62,
      roughness: 0.30,
      envMapIntensity: 1.08,
    }),

    // --- Un-tonemapped emissive UNO Q 8x13 LED matrix ---
    unoLedMatrixMat: new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: unoMatrixDisplay.texture,
      emissive: "#ffffff",
      emissiveMap: unoMatrixDisplay.texture,
      emissiveIntensity: 1.45,
      metalness: 0.1,
      roughness: 0.24,
      envMapIntensity: 0.65,
      side: THREE.FrontSide,
      alphaTest: 0,
      transparent: false,
      toneMapped: false,
    }),
  };

  // Deferred secondary/auxiliary materials: realized lazily while reusing already-compiled
  // WebGLPrograms (standard+normalMap / pbrTexturedStandardProto) so Hero boot stays lean and
  // entering Ch. 4 In Action triggers zero new shader compilation.
  const trackedMaterials = new Set<THREE.MeshStandardMaterial>([
    solidStandardProto,
    pbrTexturedStandardProto,
    ...Object.values(materials),
  ]);
  const registerMaterial = <T extends THREE.MeshStandardMaterial>(mat: T): T => {
    trackedMaterials.add(mat);
    return mat;
  };
  let acrylicEdgeMat: THREE.MeshStandardMaterial | null = null;
  let fiberglassBlanketMat: THREE.MeshStandardMaterial | null = null;
  let cooktopStainlessMat: THREE.MeshStandardMaterial | null = null;
  let disposed = false;

  const getFiberglassBlanket = (): THREE.MeshStandardMaterial => {
    if (disposed) return pbrTexturedStandardProto;
    if (!fiberglassBlanketMat) {
      // Woven safety canary-yellow fire blanket (#F6DF34 base, #E4C824-#FFEC52 warp/weft thread
      // shading, subtle overlock stitched perimeter, matte roughness 0.86 with subtle cloth sheen)
      fiberglassBlanketMat = registerMaterial(
        cloneStandardPrototype(pbrTexturedStandardProto, {
          color: "#fffdf2",
          map: tex.blanketMap,
          roughnessMap: tex.blanketRoughness,
          normalMap: tex.blanketNormal,
          normalScale: [1.18, 1.18],
          metalness: 0.0,
          roughness: 0.86,
          side: THREE.FrontSide,
          envMapIntensity: 0.58,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
    }
    return fiberglassBlanketMat;
  };

  return {
    ...materials,
    get acrylicEdge(): THREE.MeshStandardMaterial {
      if (disposed) return solidStandardProto;
      if (!acrylicEdgeMat) {
        // Flame-polished laser-cut smoked obsidian PMMA bevel with crisp satin architectural rim
        // catchlight (roughness 0.12, envMapIntensity 2.08) preserving edge legibility across
        // studio, warm kitchen tungsten/firelight, and X-Ray modes
        acrylicEdgeMat = registerMaterial(
          cloneStandardPrototype(solidStandardProto, {
            color: "#384e6b",
            emissive: "#101c2e",
            emissiveIntensity: 0.14,
            metalness: 0.28,
            roughness: 0.12,
            normalMap: tex.acrylicSatinNormal,
            normalScale: [0.01, 0.01],
            envMapIntensity: 2.08,
          }),
        );
      }
      return acrylicEdgeMat;
    },
    get fiberglassBlanket(): THREE.MeshStandardMaterial {
      return getFiberglassBlanket();
    },
    get yellowFireBlanket(): THREE.MeshStandardMaterial {
      return getFiberglassBlanket();
    },
    get cooktopStainless(): THREE.MeshStandardMaterial {
      if (disposed) return solidStandardProto;
      if (!cooktopStainlessMat) {
        // Brushed commercial stainless with directional anisotropy restrained for dark obsidian
        // studio/kitchen contrast so the pan fire stays brightest in frame
        cooktopStainlessMat = registerMaterial(
          cloneStandardPrototype(solidStandardProto, {
            color: "#99a4b0",
            metalness: 0.82,
            roughness: 0.46,
            normalMap: tex.brushedNormal,
            normalScale: [0.18, 0.38],
            envMapIntensity: 0.72,
          }),
        );
      }
      return cooktopStainlessMat;
    },
    unoMatrixDisplay,
    brushedNormal: tex.brushedNormal,
    arduinoTealPcb: materials.arduinoUnoQPcb,
    acrylicBlack: materials.blackAcrylic,
    icChipBlack: materials.qualcommChip,
    tireRubber: materials.rubberTire,
    terminalGreen: materials.screwTerminalGreen,
    pcbGold: materials.goldPin,
    heatsinkDark: materials.darkAnodized,
    sg90ServoBlue: materials.servoBlue,
    hcsr04BluePcb: materials.hcBlue,
    emberAnodized: materials.navyAccent,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const material of trackedMaterials) {
        material.map = null;
        material.roughnessMap = null;
        material.metalnessMap = null;
        material.normalMap = null;
        material.emissiveMap = null;
        material.envMap = null;
        material.dispose();
      }
      trackedMaterials.clear();
      acrylicEdgeMat = null;
      fiberglassBlanketMat = null;
      cooktopStainlessMat = null;
      neutralWhiteSrgb.dispose();
      neutralWhiteLinear.dispose();
      neutralWhiteSrgb.source.data = null;
      neutralWhiteLinear.source.data = null;
      unoMatrixDisplay.dispose();
      webbingTex?.dispose();
      tex.dispose();
    },
  };
}
