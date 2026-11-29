import * as THREE from "three";

export type RobotEyeFilter = "rgb" | "thermal" | "bbox";
export type ThermalPalette = "ironbow" | "white_hot" | "arctic";
export type KitchenVisionState =
  | "approach"
  | "fire_alert"
  | "arm_deploying"
  | "fire_smothered";

export interface ThermalSample {
  tempC: number;
  heat: number;
}

export interface Box2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RobotEyeFrame {
  canvas: HTMLCanvasElement;
  fireBox: Box2D | null;
  decoyBox: Box2D | null;
  steamBox: Box2D | null;
  panPoint?: { x: number; y: number } | null;
  peakPoint: { x: number; y: number } | null;
  peakTempC: number;
  thermalPalette?: ThermalPalette;
  ready?: boolean;
  hasPixels?: boolean;
  frameVersion?: number;
  kitchenState?: KitchenVisionState | null;
  deployProgress?: number;
  armAngleDeg?: number;
  fireIntensity?: number;
  isFireActive?: boolean;
  isExtinguished?: boolean;
  sampleTempAt?: (hudX: number, hudY: number) => ThermalSample | null;
}

export interface WorldFeatureAnchors {
  flameCenter?: THREE.Vector3 | null;
  decoyCenter?: THREE.Vector3 | null;
  steamCenter?: THREE.Vector3 | null;
  panCenter?: THREE.Vector3 | null;
  panRadius?: number;
  panHeight?: number;
  flameRadius?: number;
  flameHeight?: number;
  decoyRadius?: number;
  steamRadius?: number;
  steamHeight?: number;
  fireIntensity?: number;
  postSmotherAgeSec?: number;
  kitchenState?: KitchenVisionState | null;
  deployProgress?: number;
  armAngleRad?: number;
}

export interface RobotEyeRig {
  camera: THREE.PerspectiveCamera;
  active?: boolean;
  getCanvas: () => HTMLCanvasElement;
  setThermalPalette: (palette: ThermalPalette) => void;
  sampleTempAt: (hudX: number, hudY: number) => ThermalSample | null;
  renderOffscreen: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    filter: RobotEyeFilter,
    isFireActive?: boolean,
    anchors?: WorldFeatureAnchors | null,
    isExtinguished?: boolean,
    fireIntensity?: number,
    postSmotherAgeSec?: number,
  ) => RobotEyeFrame | null;
  renderToCanvas: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    targetCanvas: HTMLCanvasElement,
    filter: RobotEyeFilter,
    active?: boolean,
    isFireActive?: boolean,
  ) => void;
  prewarmShadersAsync?: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
  ) => Promise<void>;
  dispose: () => void;
}

export const ACTIVE_FIRE_TEMP_C = 482;

const HUD_WIDTH = 384;
const HUD_HEIGHT = 216;
const DESKTOP_RT_WIDTH = 512;
const DESKTOP_RT_HEIGHT = 288;
const MOBILE_RT_WIDTH = 256;
const MOBILE_RT_HEIGHT = 144;
const MOBILE_BREAKPOINT_PX = 960;
const MIN_INTERVAL_MS = 80; // 12.5 fps smooth live vision offscreen readback throttle
const DECOY_MAX_RIGHT_X = 308; // Safe right-edge clamp clear of FLIR thermal scale rail (x = 311..374)
const FIRE_MAX_RIGHT_X = 308; // Safe right-edge clamp clear of FLIR thermal scale rail (x = 311..374)
const FIRE_MIN_TOP_Y = 50; // Keeps projected fire box by >= 47 (+3px breathing room under top OSD even with high-sensitivity +3px pad)
const STEAM_MIN_TOP_Y = 48; // Keeps projected steam box clear of top OSD bar
const DECOY_MIN_TOP_Y = 46; // Keeps projected decoy plate box clear of top OSD bar
const BOX_MAX_BOTTOM_Y = HUD_HEIGHT - 24; // Keeps projected boxes clear of bottom telemetry bar
const PEAK_EMA_ALPHA = 0.35;
const ASYNC_READ_TIMEOUT_MS = 1500;
const FIRE_FULL_INTENSITY_THRESHOLD = 0.85;
const COOLING_PAN_TEMP_C = 68;
const DEFAULT_PAN_RADIUS_M = 0.1115; // Ø 0.223 m All-Clad stainless skillet rim radius
const DEFAULT_PAN_HEIGHT_M = 0.068; // 0.068 m All-Clad stainless skillet wall height
const STRAIGHT_ARM_DEPLOY_RAD = Math.PI * 0.97; // Matches PyroBotExperience.ts straight 180° arm full swing
const APPROACH_PAN_Y_THRESHOLD = 0.032; // Counter reveal glide threshold across 0.62..0.68 kitchen approach
const APPROACH_CAM_DZ_THRESHOLD = 0.245; // Rover camera Z standoff before COUNTER_APPROACH_Z (0.095 m) lock

// Monotonic radiometric calibration LUT mapping diffused Ironbow heat (0..255) to °C:
// Ambient (24..64) -> 24..27°C, Extinguished residual (105..118) -> 64..74°C,
// Steam plume (125..136) -> 90..96°C, Active fire core (212..255) -> 465..482°C.
const HEAT_TO_TEMP_STOPS: ReadonlyArray<readonly [number, number]> = [
  [0, 22],
  [24, 24],
  [64, 27],
  [76, 54],
  [105, 64],
  [118, 74],
  [125, 90],
  [136, 96],
  [160, 180],
  [192, 448],
  [212, 465],
  [255, ACTIVE_FIRE_TEMP_C],
];

export function heatToTempC(heat: number): number {
  const h = Math.min(255, Math.max(0, heat));
  for (let i = 0; i < HEAT_TO_TEMP_STOPS.length - 1; i++) {
    const [h0, t0] = HEAT_TO_TEMP_STOPS[i];
    const [h1, t1] = HEAT_TO_TEMP_STOPS[i + 1];
    if (h >= h0 && h <= h1) {
      const f = h1 > h0 ? (h - h0) / (h1 - h0) : 0;
      return t0 + (t1 - t0) * f;
    }
  }
  return HEAT_TO_TEMP_STOPS[HEAT_TO_TEMP_STOPS.length - 1][1];
}

function tempCToHeat(tempC: number): number {
  const first = HEAT_TO_TEMP_STOPS[0];
  const last = HEAT_TO_TEMP_STOPS[HEAT_TO_TEMP_STOPS.length - 1];
  if (tempC <= first[1]) return first[0];
  if (tempC >= last[1]) return last[0];
  for (let i = 0; i < HEAT_TO_TEMP_STOPS.length - 1; i++) {
    const [h0, t0] = HEAT_TO_TEMP_STOPS[i];
    const [h1, t1] = HEAT_TO_TEMP_STOPS[i + 1];
    if (tempC >= t0 && tempC <= t1) {
      const f = t1 > t0 ? (tempC - t0) / (t1 - t0) : 0;
      return h0 + (h1 - h0) * f;
    }
  }
  return last[0];
}

function computeActiveFireTargetTempC(fireIntensity: number): number {
  const clamped = Math.max(0, Number.isFinite(fireIntensity) ? fireIntensity : 0);
  if (clamped >= FIRE_FULL_INTENSITY_THRESHOLD) {
    return ACTIVE_FIRE_TEMP_C;
  }
  if (clamped <= 0) {
    return COOLING_PAN_TEMP_C;
  }
  const t = clamped / FIRE_FULL_INTENSITY_THRESHOLD;
  return COOLING_PAN_TEMP_C + (ACTIVE_FIRE_TEMP_C - COOLING_PAN_TEMP_C) * Math.pow(t, 0.75);
}

const STEAM_TARGET_TEMP_C = 95.0; // Crisp 95°C billowing steam plume calibration target
const STEAM_TARGET_HEAT = tempCToHeat(STEAM_TARGET_TEMP_C);
const DECOY_AMBIENT_TEMP_C = 27.0; // Room-temperature ceramic decoy calibration target
const CLEAR_AMBIENT_TEMP_C = 26.6; // Ambient stainless cooktop baseline (~27°C)

// Monotone cubic Hermite (Fritsch-Carlson PCHIP) LUT builder:
// guarantees C1-smooth gradients with zero Mach bands, zero overshoot, and exact stop monotonicity.
function buildPaletteLut(
  stops: ReadonlyArray<readonly [number, number, number, number]>,
): Uint8Array {
  const lut = new Uint8Array(256 * 3);
  const n = stops.length;
  if (n === 0) return lut;
  if (n === 1) {
    for (let i = 0; i < 256; i++) {
      const base = i * 3;
      lut[base] = stops[0][1];
      lut[base + 1] = stops[0][2];
      lut[base + 2] = stops[0][3];
    }
    return lut;
  }

  const h = new Float64Array(n - 1);
  for (let k = 0; k < n - 1; k++) {
    h[k] = Math.max(1e-6, stops[k + 1][0] - stops[k][0]);
  }

  const tangents: [Float64Array, Float64Array, Float64Array] = [
    new Float64Array(n),
    new Float64Array(n),
    new Float64Array(n),
  ];

  for (let c = 0; c < 3; c++) {
    const chIdx = c + 1;
    const secant = new Float64Array(n - 1);
    for (let k = 0; k < n - 1; k++) {
      secant[k] = (stops[k + 1][chIdx] - stops[k][chIdx]) / h[k];
    }

    const m = tangents[c];
    m[0] = secant[0];
    m[n - 1] = secant[n - 2];

    for (let k = 1; k < n - 1; k++) {
      const d0 = secant[k - 1];
      const d1 = secant[k];
      if (d0 * d1 <= 0) {
        m[k] = 0;
      } else {
        const w1 = 2 * h[k] + h[k - 1];
        const w2 = h[k] + 2 * h[k - 1];
        m[k] = (w1 + w2) / (w1 / d0 + w2 / d1);
      }
    }

    // Clamp endpoint tangents to prevent overshoot on the first/last intervals
    if (n >= 3) {
      const d0 = secant[0];
      const d1 = secant[1];
      if (d0 === 0) {
        m[0] = 0;
      } else {
        let e0 = ((2 * h[0] + h[1]) * d0 - h[0] * d1) / (h[0] + h[1]);
        if (Math.sign(e0) !== Math.sign(d0)) e0 = 0;
        else if (Math.abs(e0) > 3 * Math.abs(d0)) e0 = 3 * d0;
        m[0] = e0;
      }

      const dn1 = secant[n - 2];
      const dn2 = secant[n - 3];
      if (dn1 === 0) {
        m[n - 1] = 0;
      } else {
        let en = ((2 * h[n - 2] + h[n - 3]) * dn1 - h[n - 2] * dn2) / (h[n - 2] + h[n - 3]);
        if (Math.sign(en) !== Math.sign(dn1)) en = 0;
        else if (Math.abs(en) > 3 * Math.abs(dn1)) en = 3 * dn1;
        m[n - 1] = en;
      }
    }
  }

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let seg = n - 2;
    for (let k = 0; k < n - 1; k++) {
      if (t <= stops[k + 1][0]) {
        seg = k;
        break;
      }
    }
    const span = h[seg];
    const u = Math.min(1, Math.max(0, (t - stops[seg][0]) / span));
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const base = i * 3;
    for (let c = 0; c < 3; c++) {
      const chIdx = c + 1;
      const y0 = stops[seg][chIdx];
      const y1 = stops[seg + 1][chIdx];
      const val =
        h00 * y0 + h10 * span * tangents[c][seg] + h01 * y1 + h11 * span * tangents[c][seg + 1];
      lut[base + c] = Math.min(255, Math.max(0, Math.round(val)));
    }
  }

  return lut;
}

// Precomputed 256-entry FLIR Ironbow palette (deep midnight indigo -> royal violet -> crimson magenta -> vermilion -> gold -> incandescent white)
// Stops align cleanly with calibrated radiometric bands: 27°C ambient (<=0.25), 68°C smothered blanket (~0.43), 95°C steam (~0.53), 180°C alert (~0.63), 380°C isotherm (~0.72), 465..482°C fire core (0.83..1.0).
export const IRONBOW_LUT: Uint8Array = buildPaletteLut([
  [0.0, 2, 3, 14],
  [0.13, 12, 8, 56],
  [0.25, 36, 10, 104],
  [0.43, 106, 17, 136],
  [0.53, 184, 30, 112],
  [0.63, 232, 66, 38],
  [0.72, 248, 116, 18],
  [0.83, 255, 196, 46],
  [0.93, 255, 240, 150],
  [1.0, 255, 254, 248],
]);

// Precomputed 256-entry FLIR White Hot palette (obsidian -> cool steel -> charcoal -> slate -> pewter -> luminous silver -> incandescent white)
export const WHITE_HOT_LUT: Uint8Array = buildPaletteLut([
  [0.0, 0, 0, 0],
  [0.14, 18, 20, 25],
  [0.25, 44, 48, 55],
  [0.43, 102, 106, 113],
  [0.53, 138, 142, 148],
  [0.63, 174, 177, 182],
  [0.72, 200, 202, 206],
  [0.83, 228, 230, 233],
  [0.94, 246, 247, 249],
  [1.0, 255, 255, 255],
]);

// Precomputed 256-entry FLIR Arctic palette (polar navy -> cobalt -> glacier cyan -> frost white @ 180°C -> gold isotherm -> crimson alert)
export const ARCTIC_LUT: Uint8Array = buildPaletteLut([
  [0.0, 3, 8, 26],
  [0.14, 8, 30, 84],
  [0.25, 14, 64, 134],
  [0.43, 28, 152, 212],
  [0.53, 78, 208, 242],
  [0.625, 218, 246, 255],
  [0.72, 254, 232, 142],
  [0.83, 255, 176, 42],
  [0.92, 248, 88, 26],
  [1.0, 228, 24, 48],
]);

interface IsothermStyle {
  color: THREE.Vector3;
  outlineColor: THREE.Vector3;
  weights: THREE.Vector2; // x = core peak stroke opacity, y = dark contrast collar opacity
  thresholdColor: THREE.Vector3;
  thresholdWeights: THREE.Vector2; // x = 180 °C threshold stroke opacity, y = contrast collar opacity
}

const IRONBOW_ISOTHERM_STYLE: IsothermStyle = {
  color: new THREE.Vector3(1.0, 0.985, 0.92),
  outlineColor: new THREE.Vector3(0.18, 0.02, 0.04),
  weights: new THREE.Vector2(0.66, 0.44),
  thresholdColor: new THREE.Vector3(1.0, 0.84, 0.58),
  thresholdWeights: new THREE.Vector2(0.52, 0.30),
};
// FLIR NFPA White Hot + Flame Isotherm accent (#FF6A1A) reserved strictly for > 380 °C peak fire contours
const WHITE_HOT_ISOTHERM_STYLE: IsothermStyle = {
  color: new THREE.Vector3(1.0, 0.416, 0.102),
  outlineColor: new THREE.Vector3(0.14, 0.04, 0.01),
  weights: new THREE.Vector2(0.86, 0.36),
  thresholdColor: new THREE.Vector3(1.0, 0.66, 0.36),
  thresholdWeights: new THREE.Vector2(0.56, 0.28),
};
const ARCTIC_ISOTHERM_STYLE: IsothermStyle = {
  color: new THREE.Vector3(1.0, 0.99, 0.97),
  outlineColor: new THREE.Vector3(0.06, 0.08, 0.22),
  weights: new THREE.Vector2(0.76, 0.5),
  thresholdColor: new THREE.Vector3(1.0, 0.85, 0.46),
  thresholdWeights: new THREE.Vector2(0.56, 0.36),
};

function getIsothermStyle(palette: ThermalPalette): IsothermStyle {
  if (palette === "white_hot") return WHITE_HOT_ISOTHERM_STYLE;
  if (palette === "arctic") return ARCTIC_ISOTHERM_STYLE;
  return IRONBOW_ISOTHERM_STYLE;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Fast CPU mirror of the GPU 3x3 Sobel radiometric isotherm contours (180 °C threshold + 380/465/482 °C peak)
// used strictly for 0 ms instant palette/mode switches before the next async GPU frame lands (skips >94% of pixels).
function blendCpuIsothermIntoOut32(
  out32: Uint32Array,
  heat: Float32Array,
  width: number,
  height: number,
  palette: ThermalPalette,
): void {
  const style = getIsothermStyle(palette);
  const strokeR = style.color.x * 255;
  const strokeG = style.color.y * 255;
  const strokeB = style.color.z * 255;
  const outR = style.outlineColor.x * 255;
  const outG = style.outlineColor.y * 255;
  const outB = style.outlineColor.z * 255;
  const strokeWeight = style.weights.x;
  const collarWeight = style.weights.y;
  const threshR = style.thresholdColor.x * 255;
  const threshG = style.thresholdColor.y * 255;
  const threshB = style.thresholdColor.z * 255;
  const threshStrokeWeight = style.thresholdWeights.x;
  const threshCollarWeight = style.thresholdWeights.y;
  const inv255 = 1 / 255;
  const maxX = width - 1;
  const maxY = height - 1;

  for (let y = 0; y < height; y++) {
    const yUp = y > 0 ? y - 1 : 0;
    const yDn = y < maxY ? y + 1 : maxY;
    const row = y * width;
    const rowUp = yUp * width;
    const rowDn = yDn * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      const rawH = heat[p];
      if (rawH < 154) continue; // Strict < 0.604 early-out: skips ambient (27°C), blanket (<=156°C), steam (95°C)

      const h = rawH * inv255;
      const xL = x > 0 ? x - 1 : 0;
      const xR = x < maxX ? x + 1 : maxX;
      const hL = heat[row + xL] * inv255;
      const hR = heat[row + xR] * inv255;
      const hU = heat[rowUp + x] * inv255;
      const hD = heat[rowDn + x] * inv255;
      const hTL = heat[rowUp + xL] * inv255;
      const hTR = heat[rowUp + xR] * inv255;
      const hBL = heat[rowDn + xL] * inv255;
      const hBR = heat[rowDn + xR] * inv255;

      const gx = (hTR + 2 * hR + hBR) - (hTL + 2 * hL + hBL);
      const gy = (hBL + 2 * hD + hBR) - (hTL + 2 * hU + hTR);
      const gradMag = Math.hypot(gx, gy) * 0.125;
      const threshGate = smoothstep01(0.0035, 0.014, gradMag) * smoothstep01(0.606, 0.62, h);
      const peakGate = smoothstep01(0.004, 0.016, gradMag) * smoothstep01(0.66, 0.71, h);
      if (threshGate <= 0.001 && peakGate <= 0.001) continue;

      const invGrad = 1 / Math.max(gradMag, 0.008);
      const d180 = Math.abs(h - 0.6275) * invGrad;
      const d380 = Math.abs(h - 0.721) * invGrad;
      const d465 = Math.abs(h - 0.831) * invGrad;
      const d482 = Math.abs(h - 0.956) * invGrad;
      const dPeakMin = Math.min(d380, d465, d482);
      if (d180 >= 1.36 && dPeakMin >= 1.48) continue;

      const s180 = 1 - smoothstep01(0.18, 0.78, d180);
      const c180 = (1 - smoothstep01(0.62, 1.36, d180)) * (1 - s180);
      const tCollarMix = c180 * threshGate * threshCollarWeight;
      const tStrokeMix = s180 * threshGate * threshStrokeWeight;

      const s380 = 1 - smoothstep01(0.22, 0.85, d380);
      const s465 = 1 - smoothstep01(0.24, 0.9, d465);
      const s482 = 1 - smoothstep01(0.2, 0.82, d482);
      const coreStroke = Math.min(1, Math.max(s380 * 0.74, s465 * 0.94, s482 * 0.88));
      const collarMask = (1 - smoothstep01(0.68, 1.48, dPeakMin)) * (1 - coreStroke);

      const collarMix = collarMask * peakGate * collarWeight;
      const strokeMix = coreStroke * peakGate * strokeWeight;
      if (
        tCollarMix <= 0.001 &&
        tStrokeMix <= 0.001 &&
        collarMix <= 0.001 &&
        strokeMix <= 0.001
      ) {
        continue;
      }

      const px = out32[p];
      let r = IS_LITTLE_ENDIAN ? px & 0xff : (px >>> 24) & 0xff;
      let g = IS_LITTLE_ENDIAN ? (px >>> 8) & 0xff : (px >>> 16) & 0xff;
      let b = IS_LITTLE_ENDIAN ? (px >>> 16) & 0xff : (px >>> 8) & 0xff;
      if (tCollarMix > 0.001) {
        r = r + (outR - r) * tCollarMix;
        g = g + (outG - g) * tCollarMix;
        b = b + (outB - b) * tCollarMix;
      }
      if (tStrokeMix > 0.001) {
        r = r + (threshR - r) * tStrokeMix;
        g = g + (threshG - g) * tStrokeMix;
        b = b + (threshB - b) * tStrokeMix;
      }
      if (collarMix > 0.001) {
        r = r + (outR - r) * collarMix;
        g = g + (outG - g) * collarMix;
        b = b + (outB - b) * collarMix;
      }
      if (strokeMix > 0.001) {
        r = r + (strokeR - r) * strokeMix;
        g = g + (strokeG - g) * strokeMix;
        b = b + (strokeB - b) * strokeMix;
      }
      const ri = r < 0 ? 0 : r > 255 ? 255 : (r + 0.5) | 0;
      const gi = g < 0 ? 0 : g > 255 ? 255 : (g + 0.5) | 0;
      const bi = b < 0 ? 0 : b > 255 ? 255 : (b + 0.5) | 0;
      out32[p] = IS_LITTLE_ENDIAN
        ? ((255 << 24) | (bi << 16) | (gi << 8) | ri) >>> 0
        : ((ri << 24) | (gi << 16) | (bi << 8) | 255) >>> 0;
    }
  }
}

const IS_LITTLE_ENDIAN: boolean = (() => {
  const buf = new ArrayBuffer(4);
  new Uint32Array(buf)[0] = 0x0a0b0c0d;
  return new Uint8Array(buf)[0] === 0x0d;
})();

function buildPackedPaletteLut32(rgbLut: Uint8Array): Uint32Array {
  const lut32 = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const s = i * 3;
    const r = rgbLut[s];
    const g = rgbLut[s + 1];
    const b = rgbLut[s + 2];
    lut32[i] = IS_LITTLE_ENDIAN
      ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
      : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
  }
  return lut32;
}

const IRONBOW_LUT_U32: Uint32Array = buildPackedPaletteLut32(IRONBOW_LUT);
const WHITE_HOT_LUT_U32: Uint32Array = buildPackedPaletteLut32(WHITE_HOT_LUT);
const ARCTIC_LUT_U32: Uint32Array = buildPackedPaletteLut32(ARCTIC_LUT);

// Fast CPU mirror of the GPU LWIR palette LUT + C-infinity smooth cos^4 ambient micro-vignette
// used strictly for 0 ms instant palette/mode switches before the next async GPU frame lands.
function writeThermalPixelsFromHeat(
  out32: Uint32Array,
  heat: Float32Array,
  width: number,
  height: number,
  palette: ThermalPalette,
): void {
  const lut32 = getThermalLut32(palette);
  const rgbLut = getThermalRgbLut(palette);
  const invW2 = 2 / width;
  const invH2 = 2 / height;
  const inv255 = 1 / 255;

  for (let y = 0; y < height; y++) {
    const ny = (y + 0.5) * invH2 - 1;
    const ny2 = ny * ny;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      const raw = heat[p];
      const h = raw <= 0 ? 0 : raw >= 255 ? 255 : (raw + 0.5) | 0;
      if (h >= 159) {
        // Warm/alert/fire signatures (>= 0.62) stay 100% radiometrically un-vignetted
        out32[p] = lut32[h];
        continue;
      }
      const nx = (x + 0.5) * invW2 - 1;
      const r2 = nx * nx + ny2;
      const lwirCos2 = 1 / (1 + 0.042 * r2);
      const falloff = 1 - lwirCos2 * lwirCos2;
      const ambVig = 1 - falloff * (1 - smoothstep01(0.26, 0.62, h * inv255));
      if (ambVig >= 0.996) {
        out32[p] = lut32[h];
      } else {
        const s = h * 3;
        const r = (rgbLut[s] * ambVig + 0.5) | 0;
        const g = (rgbLut[s + 1] * ambVig + 0.5) | 0;
        const b = (rgbLut[s + 2] * ambVig + 0.5) | 0;
        out32[p] = IS_LITTLE_ENDIAN
          ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
          : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
      }
    }
  }
}

function getThermalRgbLut(palette: ThermalPalette): Uint8Array {
  if (palette === "white_hot") return WHITE_HOT_LUT;
  if (palette === "arctic") return ARCTIC_LUT;
  return IRONBOW_LUT;
}

function getThermalLut32(palette: ThermalPalette): Uint32Array {
  if (palette === "white_hot") return WHITE_HOT_LUT_U32;
  if (palette === "arctic") return ARCTIC_LUT_U32;
  return IRONBOW_LUT_U32;
}

function createPaletteTexture(rgbLut: Uint8Array): THREE.DataTexture {
  const rgba = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const s = i * 3;
    const d = i * 4;
    rgba[d] = rgbLut[s];
    rgba[d + 1] = rgbLut[s + 1];
    rgba[d + 2] = rgbLut[s + 2];
    rgba[d + 3] = 255;
  }
  const tex = new THREE.DataTexture(
    rgba,
    256,
    1,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Pass 1 (GPU): Compute continuous radiometric heat field (0..1 -> 0..255) in top-down UV space
// Outputs: R = scalar heat, G = hot flame mask (0 or 1), B = unblurred fire core heat, A = 1
// Zero pow() transcendentals, zero nested dynamic branches, and compact Hermite/rational falloffs
// keep ANGLE D3D11 FXC linking fast and main-thread parallel prewarm <= 0.1 ms/frame with 0 X3595 warnings.
const HEAT_FIELD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform vec2 uResolution;
  uniform vec2 uInvResolution;
  uniform int uMode; // 0 = ambient, 1 = fire, 2 = steam, 3 = extinguished
  uniform float uFireGain;
  uniform vec2 uFireCenter;
  uniform vec2 uFireInvRadius;
  uniform vec2 uPanWallCenter;
  uniform float uPanWallInvRx;
  uniform float uPanWallInvRyUp;
  uniform float uPanWallInvRyDown;
  uniform float uPanWallMinY;
  uniform float uPanWallMaxY;
  uniform vec2 uSteamCenter;
  uniform vec2 uSteamInvRadius;
  uniform float uSteamPhase;
  uniform vec2 uExtCenter;
  uniform vec2 uExtInvRadius;
  uniform float uExtBaseHeat;
  uniform float uExtHeatSpan;

  varying vec2 vUv;

  float hermite(float t) {
    float c = clamp(t, 0.0, 1.0);
    return c * c * (3.0 - 2.0 * c);
  }

  void main() {
    vec2 pixPos = vUv * uResolution;
    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    // Accurate <0.5% error polynomial-sqrt sRGB transfer (zero pow() ops for fast FXC linking)
    vec3 sq = sqrt(clamp(textureLod(uSceneTex, sceneUv, 0.0).rgb * 1.06, 0.0, 1.0));
    vec3 srgb = clamp(sq * (1.138 - 0.138 * sq), 0.0, 1.0);
    float luma01 = dot(srgb, vec3(0.299, 0.587, 0.114));

    // Cap ambient surfaces to cool deep FLIR baseline (24..63.2 = 24-27 C).
    // Pure luminance micro-contrast keeps orange ceramic decoys strictly cool ambient.
    float ambCurve = mix(luma01, sqrt(max(luma01, 0.0)), 0.16);
    float ambientHeat = 24.0 + ambCurve * 39.2;
    float heat = ambientHeat;
    float isHotFlame = 0.0;
    float rawFireCoreHeat = 0.0;

    if (uMode == 1) {
      vec2 fd = (pixPos - uFireCenter) * uFireInvRadius;
      float r2 = dot(fd, fd);

      // Radiometric IR bloom corona around the 482 C skillet fire core
      vec2 bloomVec = vec2(fd.x * 0.94, (fd.y + 0.08) * mix(1.08, 0.86, step(fd.y, 0.0)));
      float bloomR2 = min(dot(bloomVec, bloomVec), 2.0);
      float bloomEnv =
        (1.0 / (1.0 + 3.2 * bloomR2 + 3.8 * bloomR2 * bloomR2)) *
        (1.0 - hermite((bloomR2 - 0.62) * 1.22)) *
        (0.95 + 0.05 * sin(fd.x * 4.5 + fd.y * 3.8 + uSteamPhase * 1.45));
      float coronaTarget = 112.0 + 78.0 / (1.0 + 1.85 * bloomR2);
      heat = max(heat, ambientHeat + (coronaTarget - ambientHeat) * bloomEnv * uFireGain);

      // Direct flame chroma heat (division-free normalized ramps)
      float rb = srgb.r - srgb.b;
      float w =
        hermite((rb - 0.094) * 7.09) *
        clamp((rb - 0.18 * srgb.r) * 7.5, 0.0, 1.0) *
        clamp((srgb.r - 0.82 * srgb.g) * 9.0, 0.0, 1.0) *
        step(r2, 1.0);
      float fireRamp = clamp(
        max(
          clamp((rb - 0.094) * 1.38, 0.0, 1.0) * 0.42 +
            clamp((luma01 - 0.176) * 1.34, 0.0, 1.0) * 0.68,
          max(0.0, (luma01 - 0.627) * 3.64)
        ),
        0.0,
        1.0
      );
      float flameFactor = w * (1.0 - hermite((r2 - 0.58) * 2.38)) * uFireGain;
      float flameHeat = ambientHeat + (120.0 + fireRamp * 135.0 - ambientHeat) * flameFactor;
      heat = max(heat, flameHeat);
      rawFireCoreHeat = flameHeat * step(0.002, w);
      // C1-smooth hot-flame preservation mask whose 0.5 contour matches (flameFactor >= 0.22 && luma01 >= 0.333)
      // identically for BBOX segmentation while preventing 1px stair-stepping in diffused thermal isotherms.
      isHotFlame = min(
        hermite((flameFactor - 0.14) * 6.25),
        hermite((luma01 - 0.25) * 6.0)
      );

      // Branchless clipped-white flame core continuity via opposite diagonal halo probes
      vec2 probeOff = vec2(3.0 * uInvResolution.x, 2.0 * uInvResolution.y);
      vec3 sA = sqrt(clamp(textureLod(uSceneTex, clamp(sceneUv - probeOff, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0));
      vec3 sB = sqrt(clamp(textureLod(uSceneTex, clamp(sceneUv + probeOff, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0));
      float haloChroma =
        clamp(((sA.r - sA.b) - 0.094) * 7.08, 0.0, 1.0) * clamp((sA.r - 0.82 * sA.g) * 9.0, 0.0, 1.0) +
        clamp(((sB.r - sB.b) - 0.094) * 7.08, 0.0, 1.0) * clamp((sB.r - 0.82 * sB.g) * 9.0, 0.0, 1.0);
      float coreConf =
        hermite((luma01 - 0.725) * 9.1) *
        (1.0 - hermite((r2 - 0.48) * 2.94)) *
        step(srgb.b - 0.008, srgb.r) *
        max(
          hermite((haloChroma - 0.14) * 1.6),
          hermite((luma01 - 0.86) * 20.0) *
            hermite((srgb.r - 0.89) * 20.0) *
            hermite((srgb.g - 0.84) * 20.0) *
            (1.0 - hermite((r2 - 0.44) * 8.33))
        );
      float coreHeat =
        ambientHeat +
        (236.0 + clamp((luma01 - 0.725) * 3.64, 0.0, 1.0) * 19.0 - ambientHeat) *
          coreConf *
          uFireGain;
      heat = max(heat, coreHeat);
      rawFireCoreHeat = max(rawFireCoreHeat, coreHeat * step(0.001, coreConf));
      isHotFlame = max(isHotFlame, hermite((coreConf * uFireGain - 0.12) * 6.25));

      // Stainless skillet-wall thermal conduction (C1-smooth radial gradient + grate spill halo)
      float inPanY = step(uPanWallMinY, pixPos.y) * step(pixPos.y, uPanWallMaxY);
      float pdy =
        (pixPos.y - uPanWallCenter.y) *
        mix(uPanWallInvRyDown, uPanWallInvRyUp, step(pixPos.y, uPanWallCenter.y));
      float pdy2 = pdy * pdy;
      float clampedPdy2 = min(1.0, pdy2);
      float taperScale = mix(1.0, 1.0 / max(0.72, 1.0 - 0.18 * clampedPdy2), step(0.0, pdy));
      float pdx = (pixPos.x - uPanWallCenter.x) * uPanWallInvRx * taperScale;
      float pr2 = pdx * pdx + pdy2;
      float inPan = inPanY * step(pdy2, 1.24) * step(pr2, 1.24);
      float r1 = max(0.0, 1.0 - pr2);
      float radialCore = mix(r1, sqrt(r1), 0.56);
      float outerFade = 1.0 - hermite((pr2 - 0.04) * 1.0417);
      float gainScale = 0.35 + 0.65 * uFireGain;
      float targetWallHeat =
        108.0 +
        72.0 * (0.44 * radialCore + 0.56 / (1.0 + 2.4 * clampedPdy2)) * (0.80 + 0.20 * luma01);
      float blendedWall = ambientHeat + (targetWallHeat - ambientHeat) * outerFade * gainScale;
      float spillEnv = (1.0 - hermite((pr2 - 0.72) * 1.923)) * (1.0 - outerFade * 0.5);
      float spillHeat = ambientHeat + (104.0 - ambientHeat) * spillEnv * 0.55 * gainScale;
      heat = max(heat, mix(heat, max(blendedWall, spillHeat), inPan));
    } else if (uMode == 2) {
      // 95 C billowing steam plume (rising convective lobes + boiling pot mouth warmth)
      vec2 sd = (pixPos - uSteamCenter) * uSteamInvRadius;
      float riseT = clamp(0.5 - sd.y * 0.5, 0.0, 1.0);
      vec2 warpedSd = vec2(
        (sd.x - 0.16 * riseT * sin(sd.y * 4.6 + uSteamPhase * 1.2)) / mix(0.84, 1.18, riseT),
        sd.y
      );
      float sr2 = dot(warpedSd, warpedSd);
      float plumeEnv = (1.0 - hermite(sr2 - 0.06)) * step(sr2, 1.06);
      float wisp =
        0.90 +
        0.10 *
          sin(warpedSd.x * 5.4 + warpedSd.y * 4.8 + uSteamPhase * 1.25) *
          cos(warpedSd.y * 5.8 - warpedSd.x * 2.8 + uSteamPhase * 0.95);
      float steamStrength = min(
        1.0,
        plumeEnv *
          (0.76 + 0.24 * clamp((luma01 - 0.176) * 1.31, 0.0, 1.0)) *
          wisp *
          clamp(0.82 + sd.y * 0.24, 0.52, 1.04) *
          1.44
      );
      float steamBlend = min(1.0, plumeEnv * 1.55) * step(0.02, steamStrength);
      heat = max(heat, ambientHeat + (92.0 + 44.0 * steamStrength - ambientHeat) * steamBlend);

      // Boiling-cookware rim warmth anchored beneath the rising 95 C steam column
      float inPanY = step(uPanWallMinY, pixPos.y) * step(pixPos.y, uPanWallMaxY);
      float pdy =
        (pixPos.y - uPanWallCenter.y) *
        mix(uPanWallInvRyDown, uPanWallInvRyUp, step(pixPos.y, uPanWallCenter.y));
      float pdy2 = pdy * pdy;
      float pdx = (pixPos.x - uPanWallCenter.x) * uPanWallInvRx;
      float pr2 = pdx * pdx + pdy2;
      float potFade =
        (1.0 - hermite(pr2 - 0.08)) * inPanY * step(pdy2, 1.08) * step(pr2, 1.08);
      float rimHeat = 96.0 + 26.0 / (1.0 + 2.6 * min(1.0, pdy2));
      heat = max(heat, ambientHeat + (rimHeat - ambientHeat) * potFade * 0.85);
    } else if (uMode == 3) {
      // Post-smother cooling heat-soak footprint beneath the 14x14" fiberglass blanket (~156 C -> 68 C)
      vec2 ed = (pixPos - uExtCenter) * uExtInvRadius;
      float er2 = dot(ed, ed);
      float blanketEnv = (1.0 - hermite((er2 - 0.05) * 1.0526)) * step(er2, 1.0);
      float coreR2 = ed.x * ed.x * 1.9 + ed.y * ed.y * 1.72;
      float rimDelta = sqrt(max(0.0001, coreR2)) - 0.68;
      float residualLevel = min(
        1.0,
        (0.28 + 0.72 * (1.0 - hermite(coreR2)) + 0.16 / (1.0 + 11.0 * rimDelta * rimDelta)) *
          (0.94 + 0.06 * cos(ed.x * 4.2 + ed.y * 1.9)) *
          (0.94 + 0.06 * luma01)
      );
      float targetResidualHeat = uExtBaseHeat + uExtHeatSpan * residualLevel;
      heat = max(heat, ambientHeat + (targetResidualHeat - ambientHeat) * blanketEnv);
    }

    gl_FragColor = vec4(
      clamp(heat * (1.0 / 255.0), 0.0, 1.0),
      isHotFlame,
      clamp(rawFireCoreHeat * (1.0 / 255.0), 0.0, 1.0),
      1.0
    );
  }
`;

// Pass 2 (GPU): Hardware-bilinear 3-tap folded 5-tap [1, 4, 6, 4, 1]/16 Gaussian IR diffusion
// Sampling at +-1.2 texels on LinearFilter targets evaluates exact [1,4,6,4,1]/16 with 40% fewer fetches.
// Preserves hot flame core radiometry via center.b on the final pass so narrow flame peaks stay sharp.
const HEAT_BLUR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uSource;
  uniform vec2 uStep;
  uniform vec4 uBlurBounds; // (minU, minV, maxU, maxV)
  uniform float uCorePreserve;

  varying vec2 vUv;

  void main() {
    vec4 center = textureLod(uSource, vUv, 0.0);
    if (
      vUv.x < uBlurBounds.x ||
      vUv.x > uBlurBounds.z ||
      vUv.y < uBlurBounds.y ||
      vUv.y > uBlurBounds.w
    ) {
      gl_FragColor = center;
      return;
    }

    vec2 tapOffset = uStep * 1.2;
    float tNeg = textureLod(uSource, clamp(vUv - tapOffset, vec2(0.0), vec2(1.0)), 0.0).r;
    float tPos = textureLod(uSource, clamp(vUv + tapOffset, vec2(0.0), vec2(1.0)), 0.0).r;

    float diffused = center.r * 0.375 + (tNeg + tPos) * 0.3125;
    float preserved = mix(diffused, max(diffused, center.b), uCorePreserve * center.g);
    gl_FragColor = vec4(preserved, center.g, center.b, 1.0);
  }
`;

// Pass 3a (GPU): Optical RGB + zero-pow Forsyth sRGB transfer + subtle wide-angle M12 lens optics
// (edge-only micro lateral dispersion, gentle 4-tap clarity, and cos^4 micro-vignette); packs diffused heat in A.
// Explicit LOD-0 textureLod fetches guarantee 0 HLSL X3595 warnings and fast D3D11 shader linking.
const RGB_OUTPUT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform sampler2D uHeatMap;
  uniform vec2 uInvResolution;

  varying vec2 vUv;

  vec3 linearToSrgb(vec3 c) {
    vec3 lin = clamp(c * 1.06, 0.0, 1.0);
    vec3 s1 = sqrt(lin);
    vec3 s2 = sqrt(s1);
    vec3 s3 = sqrt(s2);
    vec3 high = clamp(0.585122381 * s1 + 0.783140355 * s2 - 0.368262736 * s3, 0.0, 1.0);
    return clamp(mix(high, 12.92 * lin, step(lin, vec3(0.0031308))), 0.0, 1.0);
  }

  float sampleOpticalLuma(vec2 uv) {
    vec3 c = clamp(textureLod(uSceneTex, clamp(uv, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0);
    return sqrt(dot(c, vec3(0.299, 0.587, 0.114)));
  }

  void main() {
    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    vec2 n = vUv * 2.0 - 1.0;
    float r2 = dot(n, n);

    // Optical-axis-preserving wide-angle M12 micro lateral dispersion (strictly 0 at center, <= 0.45 px at corners)
    vec2 caShift = vec2(n.x, -n.y) * (0.0014 * r2);
    vec3 centerLin = textureLod(uSceneTex, sceneUv, 0.0).rgb;
    float rCh = textureLod(uSceneTex, clamp(sceneUv + caShift, vec2(0.0), vec2(1.0)), 0.0).r;
    float bCh = textureLod(uSceneTex, clamp(sceneUv - caShift, vec2(0.0), vec2(1.0)), 0.0).b;
    vec3 srgb = linearToSrgb(vec3(rCh, centerLin.g, bCh));

    // Crisp 4-tap optical micro-clarity on brushed steel, skillet rim, and fiberglass weave
    float cL = dot(srgb, vec3(0.299, 0.587, 0.114));
    float avgL = 0.25 * (
      sampleOpticalLuma(sceneUv + vec2(-uInvResolution.x, 0.0)) +
      sampleOpticalLuma(sceneUv + vec2( uInvResolution.x, 0.0)) +
      sampleOpticalLuma(sceneUv + vec2(0.0, -uInvResolution.y)) +
      sampleOpticalLuma(sceneUv + vec2(0.0,  uInvResolution.y))
    );
    float microSharp = clamp((cL - avgL) * 0.12, -0.032, 0.032);
    srgb = clamp(srgb + vec3(microSharp), 0.0, 1.0);

    // Smooth physical wide-angle M12 cos^4 natural light falloff micro-vignette (zero clamp kink)
    float cos2 = 1.0 / (1.0 + 0.062 * r2);
    float vig = cos2 * cos2;
    float heat = textureLod(uHeatMap, vUv, 0.0).r;
    gl_FragColor = vec4(srgb * vig, heat);
  }
`;

// Pass 3b (GPU): Calibrated FLIR Thermal Palette LUT shader (Ironbow / White Hot / Arctic)
// with subtle MSX optical edge contrast on cool/warm geometry, gradient-normalized radiometric
// isotherm contour bands around both the 180 C threshold (0.6275) and the 482 C peak
// (380 C flashpoint, 465 C superheated core, 478 C peak apex), gentle wide-angle LWIR micro-vignette,
// and an ultra-smooth VOx micro-bolometer thermal noise floor + sub-LSB IGN dithering.
// Packs exact un-embossed, un-dithered, un-vignetted radiometric heat in Alpha for accurate spot-meter sampling.
const THERMAL_OUTPUT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform sampler2D uHeatMap;
  uniform sampler2D uPaletteLut;
  uniform vec2 uInvResolution;
  uniform vec3 uIsothermColor;
  uniform vec3 uIsothermOutlineColor;
  uniform vec2 uIsothermWeights;
  uniform vec3 uThresholdColor;
  uniform vec2 uThresholdWeights;
  uniform float uNoisePhase;

  varying vec2 vUv;

  float sampleSceneLuma(vec2 uv) {
    vec3 s = sqrt(clamp(textureLod(uSceneTex, clamp(uv, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0));
    return dot(s, vec3(0.299, 0.587, 0.114));
  }

  void main() {
    float heat = textureLod(uHeatMap, vUv, 0.0).r;

    // Subtle FLIR MSX structural edge contrast on ambient counter, decoy plate, skillet rim & blanket weave.
    // Smoothly attenuated below the 180 C isotherm zone (>= 0.60) so 180 C / 482 C radiometry & contours stay pure.
    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    float cL = sampleSceneLuma(sceneUv);
    float avgL = 0.25 * (
      sampleSceneLuma(sceneUv + vec2(-uInvResolution.x, 0.0)) +
      sampleSceneLuma(sceneUv + vec2( uInvResolution.x, 0.0)) +
      sampleSceneLuma(sceneUv + vec2(0.0, -uInvResolution.y)) +
      sampleSceneLuma(sceneUv + vec2(0.0,  uInvResolution.y))
    );
    float msxMask = 1.0 - smoothstep(0.46, 0.60, heat);
    float msxRelief = clamp((cL - avgL) * 0.16, -0.028, 0.028) * msxMask;

    // Ultra-smooth LWIR VOx micro-bolometer thermal noise floor (~50 mK NETD) + sub-LSB IGN dither:
    // removes 8-bit quantization banding and adds whisper-fine Lepton/Boson readout texture in cool
    // regions while preserving bit-exact cold floor (0), 482 C peak (1), smooth isotherm zone, and pure alpha radiometry.
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    float temporalIgn = fract(
      52.9829189 *
        fract(
          dot(
            gl_FragCoord.xy + vec2(uNoisePhase * 17.0, uNoisePhase * 31.0),
            vec2(0.06711056, 0.00583715)
          )
        )
    ) - 0.5;
    float colFpn = fract(52.9829189 * fract(gl_FragCoord.x * 0.06711056 + 0.137)) - 0.5;
    float edgeGuard = smoothstep(0.0, 0.02, heat) * (1.0 - smoothstep(0.98, 1.0, heat));
    float coolMask = 1.0 - smoothstep(0.30, 0.65, heat);
    float noiseFloor = (ign * 0.42 + (temporalIgn * 0.36 + colFpn * 0.14) * coolMask) * (1.0 / 255.0) * edgeGuard;
    float ditheredHeat = clamp(heat + noiseFloor, 0.0, 1.0);
    float lutU = (ditheredHeat * 255.0 + 0.5) * (1.0 / 256.0);
    vec3 color = textureLod(uPaletteLut, vec2(lutU, 0.5), 0.0).rgb;
    color = clamp(color + vec3(msxRelief), 0.0, 1.0);

    // Isotropic 3x3 Sobel gradient-normalized radiometric isotherm contours:
    // - 180 C thermal alert threshold band (0.6275 = 160/255), gated at 0.606..0.620 so
    //   decoy (27 C = 0.25), post-smother cooling blanket (68..156 C = 0.43..0.60), and
    //   boiling steam (95 C = 0.53) remain 100% pure with zero false contour rings.
    // - High-temp peak bands around 482 C: 380 C flashpoint (0.721), 465 C core (0.831), 478 C apex (0.956).
    // Uses explicit LOD-0 textureLod fetches exclusively (zero HLSL X3595 warnings).
    vec2 uvL = vec2(max(0.0, vUv.x - uInvResolution.x), vUv.y);
    vec2 uvR = vec2(min(1.0, vUv.x + uInvResolution.x), vUv.y);
    vec2 uvD = vec2(vUv.x, max(0.0, vUv.y - uInvResolution.y));
    vec2 uvU = vec2(vUv.x, min(1.0, vUv.y + uInvResolution.y));
    float hL  = textureLod(uHeatMap, uvL, 0.0).r;
    float hR  = textureLod(uHeatMap, uvR, 0.0).r;
    float hD  = textureLod(uHeatMap, uvD, 0.0).r;
    float hU  = textureLod(uHeatMap, uvU, 0.0).r;
    float hTL = textureLod(uHeatMap, vec2(uvL.x, uvU.y), 0.0).r;
    float hTR = textureLod(uHeatMap, vec2(uvR.x, uvU.y), 0.0).r;
    float hBL = textureLod(uHeatMap, vec2(uvL.x, uvD.y), 0.0).r;
    float hBR = textureLod(uHeatMap, vec2(uvR.x, uvD.y), 0.0).r;
    float gx = (hTR + 2.0 * hR + hBR) - (hTL + 2.0 * hL + hBL);
    float gy = (hBL + 2.0 * hD + hBR) - (hTL + 2.0 * hU + hTR);
    float gradMag = length(vec2(gx, gy)) * 0.125;
    float invGrad = 1.0 / max(gradMag, 0.008);

    // 180 C calibrated alert threshold contour band
    float threshGate = smoothstep(0.0035, 0.014, gradMag) * smoothstep(0.606, 0.620, heat);
    float d180 = abs(heat - 0.6275) * invGrad;
    float s180 = 1.0 - smoothstep(0.18, 0.78, d180);
    float c180 = (1.0 - smoothstep(0.62, 1.36, d180)) * (1.0 - s180);
    color = mix(color, uIsothermOutlineColor, c180 * threshGate * uThresholdWeights.y);
    color = mix(color, uThresholdColor, s180 * threshGate * uThresholdWeights.x);

    // High-temp peak contour bands framing the 482 C fire core
    float peakGate = smoothstep(0.004, 0.016, gradMag) * smoothstep(0.66, 0.71, heat);
    float d380 = abs(heat - 0.721) * invGrad;
    float d465 = abs(heat - 0.831) * invGrad;
    float d482 = abs(heat - 0.956) * invGrad;
    float s380 = 1.0 - smoothstep(0.22, 0.85, d380);
    float s465 = 1.0 - smoothstep(0.24, 0.90, d465);
    float s482 = 1.0 - smoothstep(0.20, 0.82, d482);
    float coreStroke = clamp(max(s380 * 0.74, max(s465 * 0.94, s482 * 0.88)), 0.0, 1.0);
    float dPeakMin = min(d380, min(d465, d482));
    float collarMask = (1.0 - smoothstep(0.68, 1.48, dPeakMin)) * (1.0 - coreStroke);

    color = mix(color, uIsothermOutlineColor, collarMask * peakGate * uIsothermWeights.y);
    color = mix(color, uIsothermColor, coreStroke * peakGate * uIsothermWeights.x);

    // Smooth wide-angle LWIR germanium-lens cos^4 micro-vignette on cool ambient periphery only
    // (100% transparent above 180 C alert band so calibrated fire & isotherm signatures never dim)
    vec2 n = vUv * 2.0 - 1.0;
    float r2 = dot(n, n);
    float lwirCos2 = 1.0 / (1.0 + 0.042 * r2);
    float lwirFalloff = 1.0 - lwirCos2 * lwirCos2;
    float ambientVig = 1.0 - lwirFalloff * (1.0 - smoothstep(0.26, 0.62, heat));
    gl_FragColor = vec4(color * ambientVig, heat);
  }
`;

// Pass 3c (GPU): Unrolled 3x3 Sobel edge detection + anti-aliased hot flame highlight + calibrated 180 C
// thermal-fusion rim + wide-angle lens micro-vignette; packs diffused heat in A.
// Uses scalar single-sqrt luminance per Sobel tap and explicit LOD-0 textureLod (zero HLSL X3595 warnings).
const BBOX_OUTPUT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform sampler2D uHeatMap;
  uniform vec2 uResolution;
  uniform vec2 uInvResolution;
  uniform float uIsFireActive;
  uniform float uUseSharedHotMask;

  varying vec2 vUv;

  float sampleLuma255(vec2 uv) {
    vec3 c = clamp(textureLod(uSceneTex, clamp(uv, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0);
    return sqrt(dot(c, vec3(0.299, 0.587, 0.114))) * 255.0;
  }

  void main() {
    vec4 heatSample = textureLod(uHeatMap, vUv, 0.0);
    float heat = heatSample.r;
    vec2 pix = floor(vUv * uResolution);
    float isBorder = min(
      1.0,
      step(pix.x, 0.5) +
        step(uResolution.x - 1.5, pix.x) +
        step(pix.y, 0.5) +
        step(uResolution.y - 1.5, pix.y)
    );

    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    float dx = uInvResolution.x;
    float dy = uInvResolution.y;

    // Top row in canvas space corresponds to sceneUv.y + dy
    float tl = sampleLuma255(sceneUv + vec2(-dx, dy));
    float tc = sampleLuma255(sceneUv + vec2(0.0, dy));
    float tr = sampleLuma255(sceneUv + vec2(dx, dy));
    float ml = sampleLuma255(sceneUv + vec2(-dx, 0.0));
    vec3 centerSrgb = sqrt(clamp(textureLod(uSceneTex, sceneUv, 0.0).rgb * 1.06, 0.0, 1.0));
    float mc = dot(centerSrgb, vec3(76.7, 149.4, 28.9));
    float mr = sampleLuma255(sceneUv + vec2(dx, 0.0));
    float bl = sampleLuma255(sceneUv + vec2(-dx, -dy));
    float bc = sampleLuma255(sceneUv + vec2(0.0, -dy));
    float br = sampleLuma255(sceneUv + vec2(dx, -dy));

    float gx = -tl + tr - 2.0 * ml + 2.0 * mr - bl + br;
    float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float mag = min(255.0, (abs(gx) + abs(gy)) * 0.75);

    float base = mc * 0.125;
    float fallbackHot =
      step(0.5, uIsFireActive) *
      step(180.0, centerSrgb.r * 255.0) *
      step(68.0, (centerSrgb.r - centerSrgb.b) * 255.0) *
      step(100.0, mc);
    // Smooth anti-aliased segmentation centered identically at 0.5 eliminates 1px stair-stepping
    float hotMask = mix(fallbackHot, smoothstep(0.36, 0.64, heatSample.g), step(0.5, uUseSharedHotMask));

    // Calibrated 180 C thermal-fusion perimeter rim when active fire is detected
    float hL = textureLod(uHeatMap, vec2(max(0.0, vUv.x - dx), vUv.y), 0.0).r;
    float hR = textureLod(uHeatMap, vec2(min(1.0, vUv.x + dx), vUv.y), 0.0).r;
    float hD = textureLod(uHeatMap, vec2(vUv.x, max(0.0, vUv.y - dy)), 0.0).r;
    float hU = textureLod(uHeatMap, vec2(vUv.x, min(1.0, vUv.y + dy)), 0.0).r;
    float hGrad = length(vec2(hR - hL, hU - hD)) * 0.5;
    float d180 = abs(heat - 0.6275) / max(hGrad, 0.008);
    float rim180 =
      step(0.5, uIsFireActive) *
      smoothstep(0.004, 0.015, hGrad) *
      smoothstep(0.606, 0.620, heat) *
      (1.0 - smoothstep(0.20, 0.85, d180)) *
      0.52;

    float hotEdge = mag * step(18.0, mag);
    vec3 hotRgb = vec3(
      min(255.0, 98.0 + hotEdge * 0.52 + base),
      min(255.0, 32.0 + hotEdge * 0.48),
      14.0 + hotEdge * 0.125
    );
    vec3 edgeRgb = vec3(
      min(255.0, base + mag * 0.25),
      min(255.0, 16.0 + mag * 0.91796875),
      min(255.0, 24.0 + mag)
    );
    vec3 coolRgb = vec3(6.0 + base * 0.5, 12.0 + base, 18.0 + base);
    vec3 nonHotRgb = mix(coolRgb, edgeRgb, step(22.0, mag));
    vec3 fusedRgb = mix(nonHotRgb, hotRgb, hotMask);
    // Quiet-industrial #FF6A1A calibrated 180 C thermal-fusion hairline
    fusedRgb = mix(fusedRgb, vec3(255.0, 106.0, 26.0), rim180);

    // Smooth wide-angle M12 cos^4 micro-vignette cohesive across all 3 Rover POV modes
    vec2 n = vUv * 2.0 - 1.0;
    float r2 = dot(n, n);
    float edgeCos2 = 1.0 / (1.0 + 0.048 * r2);
    float edgeFalloff = 1.0 - edgeCos2 * edgeCos2;
    float vig = 1.0 - edgeFalloff * (1.0 - hotMask * 0.88);
    vec3 outRgb = mix(fusedRgb * vig, vec3(6.0, 12.0, 18.0), isBorder);

    gl_FragColor = vec4(outRgb * (1.0 / 255.0), heat);
  }
`;

interface AsyncReadMetadata {
  token: number;
  generation: number;
  width: number;
  height: number;
  buffer: Uint8Array;
  buffer32: Uint32Array;
  targetCanvas: HTMLCanvasElement;
  filter: RobotEyeFilter;
  palette: ThermalPalette;
  hasHotspot: boolean;
  hasFire: boolean;
  hasSteam: boolean;
  hasExtinguished: boolean;
  hasDecoy: boolean;
  fireIntensity: number;
  extinguishedTargetHeat: number;
  thermalStateKey: number;
  peakMinX: number;
  peakMaxX: number;
  peakMinY: number;
  peakMaxY: number;
  normMinX: number;
  normMaxX: number;
  normMinY: number;
  normMaxY: number;
  fallbackX: number;
  fallbackY: number;
  peakBand: number;
}

interface DeferredRefreshRequest {
  renderer: THREE.WebGLRenderer;
  targetCanvas: HTMLCanvasElement;
  filter: RobotEyeFilter;
  sceneDirty: boolean;
}

interface CachedPostPassContext {
  isFireActive: boolean;
  useSharedHotMask: boolean;
  hasHotspot: boolean;
  hasFire: boolean;
  hasSteam: boolean;
  hasExtinguished: boolean;
  hasDecoy: boolean;
  fireIntensity: number;
  extinguishedTargetHeat: number;
  thermalStateKey: number;
  peakMinX: number;
  peakMaxX: number;
  peakMinY: number;
  peakMaxY: number;
  normMinX: number;
  normMaxX: number;
  normMinY: number;
  normMaxY: number;
  fallbackX: number;
  fallbackY: number;
  peakBand: number;
}

export function createRobotEyeRig(): RobotEyeRig {
  // Desktop 512×288 Retina-matched crispness; mobile (<= 960px) 256×144 for readback perf
  let currentIsMobile =
    typeof window !== "undefined" && window.innerWidth <= MOBILE_BREAKPOINT_PX;
  let rtWidth = currentIsMobile ? MOBILE_RT_WIDTH : DESKTOP_RT_WIDTH;
  let rtHeight = currentIsMobile ? MOBILE_RT_HEIGHT : DESKTOP_RT_HEIGHT;
  let rtScaleX = rtWidth / HUD_WIDTH;
  let rtScaleY = rtHeight / HUD_HEIGHT;
  let invRtScaleX = HUD_WIDTH / rtWidth;
  let invRtScaleY = HUD_HEIGHT / rtHeight;
  let pixelCount = rtWidth * rtHeight;
  let bufferBytes = pixelCount * 4;

  // Wide-angle camera positioned cleanly in front of PyroBot's front lens bezel
  // inside cameraTiltGroup (+Z forward; Three.js cameras look down local -Z).
  // Level pitch (0.01 rad) with 68° FOV so full skillet basin, rim, and flame tip
  // frame cleanly below the top telemetry OSD.
  const camera = new THREE.PerspectiveCamera(68, rtWidth / rtHeight, 0.012, 25);
  camera.name = "RobotEye_PerspectiveCamera";
  camera.userData.isRobotEye = true;
  camera.position.set(0, 0.018, 0.03);
  camera.rotation.set(0.01, Math.PI, 0);
  camera.updateProjectionMatrix();

  const sceneRenderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });

  // LinearFilter on heat targets enables exact hardware-bilinear 3-tap folded 5-tap Gaussian diffusion
  const heatRtOptions: THREE.RenderTargetOptions = {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  };

  const outputRtOptions: THREE.RenderTargetOptions = {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  };

  const heatRenderTargetA = new THREE.WebGLRenderTarget(rtWidth, rtHeight, heatRtOptions);
  const heatRenderTargetB = new THREE.WebGLRenderTarget(rtWidth, rtHeight, heatRtOptions);
  const outputRenderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, outputRtOptions);

  // GPU 256x1 FLIR palette LUT DataTextures (built directly from the canonical RGB LUTs)
  const ironbowTexture = createPaletteTexture(IRONBOW_LUT);
  const whiteHotTexture = createPaletteTexture(WHITE_HOT_LUT);
  const arcticTexture = createPaletteTexture(ARCTIC_LUT);

  function getPaletteTexture(palette: ThermalPalette): THREE.DataTexture {
    if (palette === "white_hot") return whiteHotTexture;
    if (palette === "arctic") return arcticTexture;
    return ironbowTexture;
  }

  // Fullscreen GPU post-processing pipeline (zero per-frame allocations)
  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeometry = new THREE.PlaneGeometry(2, 2);

  const heatMaterial = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: HEAT_FIELD_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.NoBlending,
    uniforms: {
      uSceneTex: { value: sceneRenderTarget.texture },
      uResolution: { value: new THREE.Vector2(rtWidth, rtHeight) },
      uInvResolution: { value: new THREE.Vector2(1 / rtWidth, 1 / rtHeight) },
      uMode: { value: 0 },
      uFireGain: { value: 0 },
      uFireCenter: { value: new THREE.Vector2(0, 0) },
      uFireInvRadius: { value: new THREE.Vector2(1, 1) },
      uPanWallCenter: { value: new THREE.Vector2(0, 0) },
      uPanWallInvRx: { value: 1 },
      uPanWallInvRyUp: { value: 1 },
      uPanWallInvRyDown: { value: 1 },
      uPanWallMinY: { value: 0 },
      uPanWallMaxY: { value: -1 },
      uSteamCenter: { value: new THREE.Vector2(0, 0) },
      uSteamInvRadius: { value: new THREE.Vector2(1, 1) },
      uSteamPhase: { value: 0 },
      uExtCenter: { value: new THREE.Vector2(0, 0) },
      uExtInvRadius: { value: new THREE.Vector2(1, 1) },
      uExtBaseHeat: { value: 72 },
      uExtHeatSpan: { value: 0 },
    },
  });

  const blurMaterial = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: HEAT_BLUR_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.NoBlending,
    uniforms: {
      uSource: { value: heatRenderTargetA.texture },
      uStep: { value: new THREE.Vector2(1 / rtWidth, 0) },
      uBlurBounds: { value: new THREE.Vector4(0, 0, 1, 1) },
      uCorePreserve: { value: 0 },
    },
  });

  const rgbMaterial = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: RGB_OUTPUT_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.NoBlending,
    uniforms: {
      uSceneTex: { value: sceneRenderTarget.texture },
      uHeatMap: { value: heatRenderTargetA.texture },
      uInvResolution: { value: new THREE.Vector2(1 / rtWidth, 1 / rtHeight) },
    },
  });

  const thermalMaterial = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: THERMAL_OUTPUT_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.NoBlending,
    uniforms: {
      uSceneTex: { value: sceneRenderTarget.texture },
      uHeatMap: { value: heatRenderTargetA.texture },
      uPaletteLut: { value: ironbowTexture },
      uInvResolution: { value: new THREE.Vector2(1 / rtWidth, 1 / rtHeight) },
      uIsothermColor: { value: IRONBOW_ISOTHERM_STYLE.color.clone() },
      uIsothermOutlineColor: { value: IRONBOW_ISOTHERM_STYLE.outlineColor.clone() },
      uIsothermWeights: { value: IRONBOW_ISOTHERM_STYLE.weights.clone() },
      uThresholdColor: { value: IRONBOW_ISOTHERM_STYLE.thresholdColor.clone() },
      uThresholdWeights: { value: IRONBOW_ISOTHERM_STYLE.thresholdWeights.clone() },
      uNoisePhase: { value: 0 },
    },
  });

  const bboxMaterial = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: BBOX_OUTPUT_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    blending: THREE.NoBlending,
    uniforms: {
      uSceneTex: { value: sceneRenderTarget.texture },
      uHeatMap: { value: heatRenderTargetA.texture },
      uResolution: { value: new THREE.Vector2(rtWidth, rtHeight) },
      uInvResolution: { value: new THREE.Vector2(1 / rtWidth, 1 / rtHeight) },
      uIsFireActive: { value: 0 },
      uUseSharedHotMask: { value: 0 },
    },
  });

  const postQuad = new THREE.Mesh(quadGeometry, rgbMaterial);
  postQuad.frustumCulled = false;
  postScene.add(postQuad);

  let cachedCanvas: HTMLCanvasElement | null = null;
  let cachedCtx: CanvasRenderingContext2D | null = null;
  let cachedImageData: ImageData | null = null;
  let cachedOut32: Uint32Array | null = null;

  // Reusable internal offscreen buffer (512×288 desktop / 256×144 mobile).
  // Acquire 2D context once with willReadFrequently: true to prevent Canvas2D readback warnings.
  const offscreenCanvas: HTMLCanvasElement =
    typeof document !== "undefined"
      ? (() => {
          const canvas = document.createElement("canvas");
          canvas.width = rtWidth;
          canvas.height = rtHeight;
          const initCtx =
            canvas.getContext("2d", { alpha: false, willReadFrequently: true }) ??
            canvas.getContext("2d", { willReadFrequently: true });
          if (initCtx) {
            initCtx.fillStyle = "#0b0e14";
            initCtx.fillRect(0, 0, rtWidth, rtHeight);
            cachedCanvas = canvas;
            cachedCtx = initCtx;
          }
          return canvas;
        })()
      : (null as unknown as HTMLCanvasElement);

  // Reusable scratch buffers — zero per-frame allocations (reallocated only when crossing 960px breakpoint)
  let asyncReadBuffer = new Uint8Array(bufferBytes);
  let asyncReadBuffer32 = new Uint32Array(
    asyncReadBuffer.buffer,
    asyncReadBuffer.byteOffset,
    pixelCount,
  );
  let heatBuffer = new Float32Array(pixelCount);

  function allocateAsyncReadBuffer(): void {
    asyncReadBuffer = new Uint8Array(bufferBytes);
    asyncReadBuffer32 = new Uint32Array(
      asyncReadBuffer.buffer,
      asyncReadBuffer.byteOffset,
      pixelCount,
    );
  }
  const projVec = new THREE.Vector3();
  const viewVec = new THREE.Vector3();
  const flameCenterVec = new THREE.Vector3();

  // Preallocated scratch geometry, sample & frame slots — zero per-frame heap allocations
  const projFireBoxScratch: Box2D = { x: 0, y: 0, w: 0, h: 0 };
  const projDecoyBoxScratch: Box2D = { x: 0, y: 0, w: 0, h: 0 };
  const projSteamBoxScratch: Box2D = { x: 0, y: 0, w: 0, h: 0 };
  const projPanBoxScratch: Box2D = { x: 0, y: 0, w: 0, h: 0 };
  const projPanPointScratch = { x: 0, y: 0 };
  const resolvedPanPointScratch = { x: 0, y: 0 };
  const rawPeakPointScratch = { x: 0, y: 0 };
  const smoothedPeakPointScratch = { x: 0, y: 0 };
  const lastPeakPointScratch = { x: 0, y: 0 };
  const camWorldPosScratch = new THREE.Vector3();
  const sampleTempResult: ThermalSample = { tempC: 0, heat: 0 };
  let trackedArmScene: THREE.Scene | null = null;
  let cachedArmShoulder: THREE.Object3D | null = null;

  interface FrameSlot {
    frame: RobotEyeFrame;
    fireBox: Box2D;
    decoyBox: Box2D;
    steamBox: Box2D;
    panPoint: { x: number; y: number };
    peakPoint: { x: number; y: number };
  }

  let disposed = false;
  let isActive = true;
  let activePalette: ThermalPalette = "ironbow";
  let committedPalette: ThermalPalette = "ironbow";
  let currentFilter: RobotEyeFilter = "rgb";
  let lastRenderTime = -Infinity;
  let lastFilter: RobotEyeFilter | null = null;
  let lastPalette: ThermalPalette | null = null;
  let lastFireActive: boolean | null = null;
  let lastExtinguished: boolean | null = null;
  let lastFireIntensity = -1;
  let lastPostSmotherAgeSec = -1;
  let extinguishedSinceMs: number | null = null;
  let lastAnchorMask = -1;
  let lastKitchenState: KitchenVisionState | null = null;
  let lastDeployBucket = -1;
  let lastCanvas: HTMLCanvasElement | null = null;
  let hasTrackedSceneEnv = false;
  let lastSceneEnvironment: THREE.Texture | null = null;
  let lastSceneEnvironmentVersion = -1;
  let lastFrame: RobotEyeFrame | null = null;
  let frameVersion = 0;
  let hasLastPeakPoint = false;
  let lastPeakTempC = 24;
  let hasSmoothedPeakPoint = false;
  let lastThermalStateKey = -1;
  let currentThermalStateKey = -1;
  let hasFullHeatField = false;
  let hasCompletedReadback = false;
  let lastRenderStartedAsyncRead = false;

  // Strict async PBO readback in-flight guard, timeout watchdog & generation/token counters
  let asyncReadInFlight = false;
  let asyncReadStartedAt = 0;
  let activeReadToken = 0;
  let readGeneration = 0;
  let hasPendingDeferredRefresh = false;
  const deferredRefreshReq: DeferredRefreshRequest = {
    renderer: null as unknown as THREE.WebGLRenderer,
    targetCanvas: null as unknown as HTMLCanvasElement,
    filter: "rgb",
    sceneDirty: false,
  };
  let deferredRefreshRafId = 0;
  let hasValidSceneRt = false;
  let hasCachedPostContext = false;
  const cachedPostContext: CachedPostPassContext = {
    isFireActive: false,
    useSharedHotMask: false,
    hasHotspot: false,
    hasFire: false,
    hasSteam: false,
    hasExtinguished: false,
    hasDecoy: false,
    fireIntensity: 0,
    extinguishedTargetHeat: 0,
    thermalStateKey: -1,
    peakMinX: 0,
    peakMaxX: 0,
    peakMinY: 0,
    peakMaxY: 0,
    normMinX: 0,
    normMaxX: 0,
    normMinY: 0,
    normMaxY: 0,
    fallbackX: 0,
    fallbackY: 0,
    peakBand: 2.0,
  };
  let shadersPrewarmed = false;
  let prewarmInFlight: Promise<void> | null = null;
  let cancelPendingPrewarmWait: (() => void) | null = null;

  function createFrameSlot(): FrameSlot {
    const fireBox: Box2D = { x: 0, y: 0, w: 0, h: 0 };
    const decoyBox: Box2D = { x: 0, y: 0, w: 0, h: 0 };
    const steamBox: Box2D = { x: 0, y: 0, w: 0, h: 0 };
    const panPoint = { x: 0, y: 0 };
    const peakPoint = { x: 0, y: 0 };
    return {
      fireBox,
      decoyBox,
      steamBox,
      panPoint,
      peakPoint,
      frame: {
        canvas: offscreenCanvas,
        fireBox: null,
        decoyBox: null,
        steamBox: null,
        panPoint: null,
        peakPoint: null,
        peakTempC: 24,
        thermalPalette: "ironbow",
        ready: false,
        hasPixels: false,
        frameVersion: 0,
        kitchenState: null,
        deployProgress: 0,
        armAngleDeg: 0,
        fireIntensity: 0,
        isFireActive: false,
        isExtinguished: false,
        sampleTempAt,
      },
    };
  }

  const frameSlots: [FrameSlot, FrameSlot] = [createFrameSlot(), createFrameSlot()];
  let activeFrameSlotIdx = 0;

  interface AsyncReadSlot {
    meta: AsyncReadMetadata;
    gl: WebGLRenderingContext | WebGL2RenderingContext | null;
    onResolve: () => void;
    onReject: () => void;
  }

  const ASYNC_READ_POOL_SIZE = 4;
  let asyncReadSlotCursor = 0;
  const asyncReadSlots: AsyncReadSlot[] = [];
  for (let i = 0; i < ASYNC_READ_POOL_SIZE; i++) {
    const slot: AsyncReadSlot = {
      gl: null,
      meta: {
        token: 0,
        generation: 0,
        width: rtWidth,
        height: rtHeight,
        buffer: asyncReadBuffer,
        buffer32: asyncReadBuffer32,
        targetCanvas: offscreenCanvas,
        filter: "rgb",
        palette: "ironbow",
        hasHotspot: false,
        hasFire: false,
        hasSteam: false,
        hasExtinguished: false,
        hasDecoy: false,
        fireIntensity: 0,
        extinguishedTargetHeat: 0,
        thermalStateKey: -1,
        peakMinX: 0,
        peakMaxX: 0,
        peakMinY: 0,
        peakMaxY: 0,
        normMinX: 0,
        normMaxX: 0,
        normMinY: 0,
        normMaxY: 0,
        fallbackX: 0,
        fallbackY: 0,
        peakBand: 2.0,
      },
      onResolve: () => {
        handleReadSlotSettled(slot, true);
      },
      onReject: () => {
        handleReadSlotSettled(slot, false);
      },
    };
    asyncReadSlots.push(slot);
  }

  function cancelDeferredRefreshRaf(): void {
    if (deferredRefreshRafId !== 0) {
      if (typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(deferredRefreshRafId);
      }
      deferredRefreshRafId = 0;
    }
  }

  function applyThermalPaletteUniforms(palette: ThermalPalette): void {
    const style = getIsothermStyle(palette);
    thermalMaterial.uniforms.uPaletteLut.value = getPaletteTexture(palette);
    thermalMaterial.uniforms.uIsothermColor.value.copy(style.color);
    thermalMaterial.uniforms.uIsothermOutlineColor.value.copy(style.outlineColor);
    thermalMaterial.uniforms.uIsothermWeights.value.copy(style.weights);
    thermalMaterial.uniforms.uThresholdColor.value.copy(style.thresholdColor);
    thermalMaterial.uniforms.uThresholdWeights.value.copy(style.thresholdWeights);
  }

  function isDocumentHidden(): boolean {
    return (
      typeof document !== "undefined" &&
      (document.hidden || document.visibilityState === "hidden")
    );
  }

  function syncViewportResolution(): void {
    if (disposed || typeof window === "undefined") return;
    const nextIsMobile = window.innerWidth <= MOBILE_BREAKPOINT_PX;
    if (nextIsMobile === currentIsMobile) return;

    currentIsMobile = nextIsMobile;
    // Bump generation so any in-flight PBO readback is discarded upon settling without overlapping a second PBO
    readGeneration++;
    hasPendingDeferredRefresh = false;
    cancelDeferredRefreshRaf();
    hasValidSceneRt = false;
    hasCachedPostContext = false;
    hasTrackedSceneEnv = false;
    lastSceneEnvironment = null;
    lastSceneEnvironmentVersion = -1;
    rtWidth = nextIsMobile ? MOBILE_RT_WIDTH : DESKTOP_RT_WIDTH;
    rtHeight = nextIsMobile ? MOBILE_RT_HEIGHT : DESKTOP_RT_HEIGHT;
    rtScaleX = rtWidth / HUD_WIDTH;
    rtScaleY = rtHeight / HUD_HEIGHT;
    invRtScaleX = HUD_WIDTH / rtWidth;
    invRtScaleY = HUD_HEIGHT / rtHeight;
    pixelCount = rtWidth * rtHeight;
    bufferBytes = pixelCount * 4;

    camera.aspect = rtWidth / rtHeight;
    camera.updateProjectionMatrix();
    sceneRenderTarget.setSize(rtWidth, rtHeight);
    heatRenderTargetA.setSize(rtWidth, rtHeight);
    heatRenderTargetB.setSize(rtWidth, rtHeight);
    outputRenderTarget.setSize(rtWidth, rtHeight);

    heatMaterial.uniforms.uResolution.value.set(rtWidth, rtHeight);
    heatMaterial.uniforms.uInvResolution.value.set(1 / rtWidth, 1 / rtHeight);
    rgbMaterial.uniforms.uInvResolution.value.set(1 / rtWidth, 1 / rtHeight);
    thermalMaterial.uniforms.uInvResolution.value.set(1 / rtWidth, 1 / rtHeight);
    bboxMaterial.uniforms.uResolution.value.set(rtWidth, rtHeight);
    bboxMaterial.uniforms.uInvResolution.value.set(1 / rtWidth, 1 / rtHeight);

    if (offscreenCanvas) {
      offscreenCanvas.width = rtWidth;
      offscreenCanvas.height = rtHeight;
    }

    // Allocate fresh readback buffer so any in-flight async read safely writes to its old buffer
    allocateAsyncReadBuffer();
    heatBuffer = new Float32Array(pixelCount);
    cachedImageData = null;
    cachedOut32 = null;
    lastRenderTime = -Infinity;
    lastPalette = null;
    lastFireIntensity = -1;
    lastPostSmotherAgeSec = -1;
    lastAnchorMask = -1;
    hasFullHeatField = false;
    hasCompletedReadback = false;
  }

  const handleViewportResize = (): void => {
    syncViewportResolution();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("resize", handleViewportResize, { passive: true });
  }

  const handleVisibilityChange = (): void => {
    if (disposed) return;
    if (isDocumentHidden()) {
      hasPendingDeferredRefresh = false;
      cancelDeferredRefreshRaf();
      if (asyncReadInFlight) {
        readGeneration++;
      }
    } else {
      lastRenderTime = -Infinity;
    }
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange, {
      passive: true,
    });
  }

  function projectWorldBox(
    center: THREE.Vector3 | null | undefined,
    rx: number,
    ry: number,
    rz: number,
    outBox: Box2D,
    maxRightX = HUD_WIDTH - 2,
  ): Box2D | null {
    if (!center) return null;

    viewVec.copy(center).applyMatrix4(camera.matrixWorldInverse);
    if (viewVec.z > -camera.near) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let validCorners = 0;

    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          projVec.set(
            center.x + sx * rx,
            center.y + sy * ry,
            center.z + sz * rz,
          );
          viewVec.copy(projVec).applyMatrix4(camera.matrixWorldInverse);
          if (viewVec.z >= -camera.near) continue;

          projVec.project(camera);
          const px = (projVec.x * 0.5 + 0.5) * HUD_WIDTH;
          const py = (-projVec.y * 0.5 + 0.5) * HUD_HEIGHT;
          if (!Number.isFinite(px) || !Number.isFinite(py)) continue;

          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          validCorners++;
        }
      }
    }

    const clampedRight = Math.min(HUD_WIDTH - 2, maxRightX);
    if (validCorners === 0) return null;
    if (
      maxX < 2 ||
      minX > clampedRight - 2 ||
      maxY < 2 ||
      minY > HUD_HEIGHT - 2
    ) {
      return null;
    }

    const x0 = Math.max(2, Math.min(clampedRight - 12, minX));
    const y0 = Math.max(2, Math.min(HUD_HEIGHT - 14, minY));
    const x1 = Math.max(x0 + 12, Math.min(clampedRight, maxX));
    const y1 = Math.max(y0 + 12, Math.min(HUD_HEIGHT - 2, maxY));

    outBox.x = x0;
    outBox.y = y0;
    outBox.w = x1 - x0;
    outBox.h = y1 - y0;
    return outBox;
  }

  function clampProjectedBox(
    box: Box2D | null,
    minTopY: number,
    minHeight: number,
    maxRightX: number,
  ): Box2D | null {
    if (!box) return null;
    const x0 = Math.max(2, Math.min(maxRightX - 12, box.x));
    const x1 = Math.max(x0 + 12, Math.min(maxRightX, box.x + box.w));
    const y0 = Math.max(minTopY, Math.min(BOX_MAX_BOTTOM_Y - minHeight, box.y));
    const y1 = Math.max(y0 + minHeight, Math.min(BOX_MAX_BOTTOM_Y, box.y + box.h));
    box.x = x0;
    box.y = y0;
    box.w = x1 - x0;
    box.h = y1 - y0;
    return box;
  }

  function projectWorldPoint(
    point: THREE.Vector3 | null | undefined,
    outPoint: { x: number; y: number },
  ): { x: number; y: number } | null {
    if (!point) return null;

    viewVec.copy(point).applyMatrix4(camera.matrixWorldInverse);
    if (viewVec.z >= -camera.near) return null;

    projVec.copy(point).project(camera);
    const px = (projVec.x * 0.5 + 0.5) * HUD_WIDTH;
    const py = (-projVec.y * 0.5 + 0.5) * HUD_HEIGHT;
    if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
    if (px < 4 || px > HUD_WIDTH - 4 || py < 4 || py > HUD_HEIGHT - 4) {
      return null;
    }

    outPoint.x = px;
    outPoint.y = py;
    return outPoint;
  }

  function ensureCanvasContext(targetCanvas: HTMLCanvasElement): boolean {
    if (targetCanvas.width !== rtWidth || targetCanvas.height !== rtHeight) {
      targetCanvas.width = rtWidth;
      targetCanvas.height = rtHeight;
    }

    if (targetCanvas !== cachedCanvas || !cachedCtx) {
      const ctx =
        targetCanvas.getContext("2d", { alpha: false, willReadFrequently: true }) ??
        targetCanvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return false;
      cachedCanvas = targetCanvas;
      cachedCtx = ctx;
    }

    if (
      !cachedImageData ||
      !cachedOut32 ||
      cachedImageData.width !== rtWidth ||
      cachedImageData.height !== rtHeight
    ) {
      cachedImageData = cachedCtx.createImageData(rtWidth, rtHeight);
      cachedOut32 = new Uint32Array(
        cachedImageData.data.buffer,
        cachedImageData.data.byteOffset,
        rtWidth * rtHeight,
      );
    }

    return true;
  }

  function recolorCanvasFromHeatField(
    targetCanvas: HTMLCanvasElement,
    palette: ThermalPalette,
  ): void {
    if (
      !hasFullHeatField ||
      !ensureCanvasContext(targetCanvas) ||
      !cachedCtx ||
      !cachedImageData ||
      !cachedOut32
    ) {
      return;
    }
    const out32 = cachedOut32;
    const heat = heatBuffer;
    writeThermalPixelsFromHeat(out32, heat, rtWidth, rtHeight, palette);
    blendCpuIsothermIntoOut32(out32, heat, rtWidth, rtHeight, palette);
    cachedCtx.putImageData(cachedImageData, 0, 0);
    if (targetCanvas === offscreenCanvas) {
      committedPalette = palette;
      frameVersion += 1;
      if (lastFrame) {
        lastFrame.thermalPalette = committedPalette;
        lastFrame.frameVersion = frameVersion;
      }
    }
  }

  function finalizeAsyncReadback(meta: AsyncReadMetadata): void {
    if (
      disposed ||
      !isActive ||
      isDocumentHidden() ||
      meta.generation !== readGeneration ||
      meta.thermalStateKey !== currentThermalStateKey ||
      meta.width !== rtWidth ||
      meta.height !== rtHeight
    ) {
      return;
    }

    if (
      !ensureCanvasContext(meta.targetCanvas) ||
      !cachedCtx ||
      !cachedImageData ||
      !cachedOut32
    ) {
      return;
    }

    const out32 = cachedOut32;
    const src32 = meta.buffer32;
    const heat = heatBuffer;
    const w = meta.width;
    const count = w * meta.height;
    const effectiveFilter: RobotEyeFilter =
      meta.targetCanvas === offscreenCanvas ? currentFilter : meta.filter;
    const modeSwitchedToThermalInFlight =
      effectiveFilter === "thermal" && meta.filter !== "thermal";
    const staleNonThermalModeInFlight =
      effectiveFilter !== "thermal" && meta.filter !== effectiveFilter;
    const appliedPalette: ThermalPalette =
      effectiveFilter === "thermal" ? activePalette : meta.palette;
    const paletteSwitchedInFlight =
      meta.filter === "thermal" &&
      effectiveFilter === "thermal" &&
      meta.palette !== activePalette;

    // If user switched out of thermal or between rgb <-> bbox while an older mode readback
    // was in flight, keep the radiometric heatBuffer fresh for sampleTempAt but never flash
    // the older mode's pixels onto the visible canvas.
    if (staleNonThermalModeInFlight) {
      if (IS_LITTLE_ENDIAN) {
        for (let p = 0; p < count; p++) {
          heat[p] = src32[p] >>> 24;
        }
      } else {
        for (let p = 0; p < count; p++) {
          heat[p] = src32[p] & 0xff;
        }
      }
      hasFullHeatField = true;
      return;
    }

    const cpuRecolorThermal = paletteSwitchedInFlight || modeSwitchedToThermalInFlight;
    if (cpuRecolorThermal) {
      // Palette or RGB/BBox -> Thermal switched while async PBO readback was in flight:
      // unpack alpha heat cleanly here; final thermal LUT + LWIR vignette + isotherms render once after normalization.
      if (IS_LITTLE_ENDIAN) {
        for (let p = 0; p < count; p++) {
          heat[p] = src32[p] >>> 24;
        }
      } else {
        for (let p = 0; p < count; p++) {
          heat[p] = src32[p] & 0xff;
        }
      }
    } else if (IS_LITTLE_ENDIAN) {
      // Single sequential 32-bit pass: unpack alpha heat & write opaque RGB (half the memory traffic of memcpy + byte pass)
      for (let p = 0; p < count; p++) {
        const px = src32[p];
        heat[p] = px >>> 24;
        out32[p] = (px | 0xff000000) >>> 0;
      }
    } else {
      for (let p = 0; p < count; p++) {
        const px = src32[p];
        heat[p] = px & 0xff;
        out32[p] = (px | 0x000000ff) >>> 0;
      }
    }

    hasFullHeatField = true;
    hasCompletedReadback = true;

    // Measure radiometric peak heat & EMA-smoothed hotspot centroid from diffused GPU heat field
    let maxHeat = 24;
    let hasRawPeakPoint = false;

    if (meta.hasHotspot) {
      const pMinX = meta.peakMinX;
      const pMaxX = meta.peakMaxX;
      const pMinY = meta.peakMinY;
      const pMaxY = meta.peakMaxY;

      maxHeat = 0;
      for (let y = pMinY; y <= pMaxY; y++) {
        const row = y * w;
        for (let x = pMinX; x <= pMaxX; x++) {
          const h = heat[row + x];
          if (h > maxHeat) {
            maxHeat = h;
          }
        }
      }

      // Resolve scenario peak calibration target & normalization window
      let shouldNormalize = false;
      let normFloor = 64;
      let targetPeakHeat = maxHeat;

      if (meta.hasFire) {
        // Preserve/re-normalize active fire core peak after 2-pass Gaussian IR diffusion:
        // fireIntensity >= 0.85 reaches exact heat = 255 (ACTIVE_FIRE_TEMP_C = 482°C);
        // smothering/dimming scales smoothly down toward cooling pan temps (~68°C).
        const targetPeakTempC = computeActiveFireTargetTempC(meta.fireIntensity);
        targetPeakHeat = tempCToHeat(targetPeakTempC);
        if (maxHeat > 72 && Math.abs(maxHeat - targetPeakHeat) > 0.05) {
          normFloor = maxHeat > 152 && targetPeakHeat > 152 ? 144 : 64;
          shouldNormalize = true;
        } else {
          maxHeat = targetPeakHeat;
        }
      } else if (meta.hasSteam) {
        // Hold steam plume peak accurately at 95°C across desktop & mobile resolutions
        targetPeakHeat = STEAM_TARGET_HEAT;
        if (maxHeat > 72 && Math.abs(maxHeat - targetPeakHeat) > 0.15) {
          shouldNormalize = true;
        } else if (maxHeat <= 72) {
          maxHeat = targetPeakHeat;
        }
      } else if (meta.hasExtinguished) {
        // Preserve smooth exponential blanket cooling drop down to 68°C without Gaussian blur sag
        targetPeakHeat = meta.extinguishedTargetHeat;
        if (maxHeat > 64 && Math.abs(maxHeat - targetPeakHeat) > 0.15) {
          shouldNormalize = true;
        } else if (maxHeat <= 64) {
          maxHeat = targetPeakHeat;
        }
      }

      const isThermal = effectiveFilter === "thermal";
      if (isThermal && meta.thermalStateKey !== lastThermalStateKey) {
        hasSmoothedPeakPoint = false;
        lastThermalStateKey = meta.thermalStateKey;
      }

      if (shouldNormalize) {
        const scale =
          Math.max(0, targetPeakHeat - normFloor) / Math.max(1, maxHeat - normFloor);
        maxHeat = targetPeakHeat;
        const nMinX = meta.normMinX;
        const nMaxX = meta.normMaxX;
        const nMinY = meta.normMinY;
        const nMaxY = meta.normMaxY;

        if (isThermal) {
          // Fused normalization + palette-delta LUT remap + thermal peak centroid in a single ROI pass.
          // Shifting GPU pixels by (lut[newH] - lut[origH]) preserves GPU MSX edge contrast, isotherms & IGN dithering seamlessly.
          const rgbLut = getThermalRgbLut(appliedPalette);
          const preserveGpuDetail = !cpuRecolorThermal;
          const peakFloor = maxHeat - meta.peakBand;
          let sumX = 0;
          let sumY = 0;
          let sumW = 0;
          for (let y = nMinY; y <= nMaxY; y++) {
            const row = y * w;
            const inPeakY = y >= pMinY && y <= pMaxY;
            for (let x = nMinX; x <= nMaxX; x++) {
              const p = row + x;
              const origH = heat[p];
              let h = origH;
              if (origH > normFloor) {
                h = normFloor + (origH - normFloor) * scale;
                if (h > targetPeakHeat) h = targetPeakHeat;
                else if (h < normFloor) h = normFloor;
                heat[p] = h;
                if (preserveGpuDetail) {
                  const oldIdx = origH <= 0 ? 0 : origH >= 255 ? 255 : (origH + 0.5) | 0;
                  const newIdx = h <= 0 ? 0 : h >= 255 ? 255 : (h + 0.5) | 0;
                  if (newIdx !== oldIdx) {
                    const px = out32[p];
                    const oBase = oldIdx * 3;
                    const nBase = newIdx * 3;
                    const r0 = IS_LITTLE_ENDIAN ? px & 0xff : (px >>> 24) & 0xff;
                    const g0 = IS_LITTLE_ENDIAN ? (px >>> 8) & 0xff : (px >>> 16) & 0xff;
                    const b0 = IS_LITTLE_ENDIAN ? (px >>> 16) & 0xff : (px >>> 8) & 0xff;
                    let r = r0 + rgbLut[nBase] - rgbLut[oBase];
                    let g = g0 + rgbLut[nBase + 1] - rgbLut[oBase + 1];
                    let b = b0 + rgbLut[nBase + 2] - rgbLut[oBase + 2];
                    r = r < 0 ? 0 : r > 255 ? 255 : r;
                    g = g < 0 ? 0 : g > 255 ? 255 : g;
                    b = b < 0 ? 0 : b > 255 ? 255 : b;
                    out32[p] = IS_LITTLE_ENDIAN
                      ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
                      : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
                  }
                }
              }
              if (inPeakY && x >= pMinX && x <= pMaxX && h >= peakFloor) {
                const weight = h - peakFloor + 0.05;
                sumX += x * weight;
                sumY += y * weight;
                sumW += weight;
              }
            }
          }
          if (sumW > 0) {
            rawPeakPointScratch.x = (sumX / sumW + 0.5) * invRtScaleX;
            rawPeakPointScratch.y = (sumY / sumW + 0.5) * invRtScaleY;
          } else {
            rawPeakPointScratch.x = meta.fallbackX;
            rawPeakPointScratch.y = meta.fallbackY;
          }
          hasRawPeakPoint = true;
        } else {
          for (let y = nMinY; y <= nMaxY; y++) {
            const row = y * w;
            for (let x = nMinX; x <= nMaxX; x++) {
              const p = row + x;
              const h = heat[p];
              if (h > normFloor) {
                let nh = normFloor + (h - normFloor) * scale;
                if (nh > targetPeakHeat) nh = targetPeakHeat;
                else if (nh < normFloor) nh = normFloor;
                heat[p] = nh;
              }
            }
          }
        }
      } else if (isThermal) {
        const peakFloor = maxHeat - meta.peakBand;
        let sumX = 0;
        let sumY = 0;
        let sumW = 0;
        for (let y = pMinY; y <= pMaxY; y++) {
          const row = y * w;
          for (let x = pMinX; x <= pMaxX; x++) {
            const h = heat[row + x];
            if (h >= peakFloor) {
              const weight = h - peakFloor + 0.05;
              sumX += x * weight;
              sumY += y * weight;
              sumW += weight;
            }
          }
        }

        if (sumW > 0) {
          rawPeakPointScratch.x = (sumX / sumW + 0.5) * invRtScaleX;
          rawPeakPointScratch.y = (sumY / sumW + 0.5) * invRtScaleY;
        } else {
          rawPeakPointScratch.x = meta.fallbackX;
          rawPeakPointScratch.y = meta.fallbackY;
        }
        hasRawPeakPoint = true;
      }
    } else {
      const ambMinY = Math.floor(meta.height * 0.15);
      const ambMaxY = Math.ceil(meta.height * 0.85);
      const ambMinX = Math.floor(w * 0.15);
      const ambMaxX = Math.ceil(w * 0.85);
      for (let y = ambMinY; y < ambMaxY; y += 2) {
        const row = y * w;
        for (let x = ambMinX; x < ambMaxX; x += 2) {
          const h = heat[row + x];
          if (h > maxHeat) {
            maxHeat = h;
          }
        }
      }
      // Keep ambient Decoy (27°C) and Clear (26–27°C) calibrated and strictly below alert threshold
      if (meta.hasDecoy) {
        maxHeat = Math.min(64.0, Math.max(62.8, maxHeat));
      } else {
        maxHeat = Math.min(63.2, Math.max(53.5, maxHeat));
      }
    }

    if (cpuRecolorThermal) {
      writeThermalPixelsFromHeat(out32, heat, w, meta.height, appliedPalette);
      blendCpuIsothermIntoOut32(out32, heat, w, meta.height, appliedPalette);
    }

    cachedCtx.putImageData(cachedImageData, 0, 0);

    if (effectiveFilter === "thermal") {
      if (hasRawPeakPoint) {
        if (!hasSmoothedPeakPoint) {
          smoothedPeakPointScratch.x = rawPeakPointScratch.x;
          smoothedPeakPointScratch.y = rawPeakPointScratch.y;
          hasSmoothedPeakPoint = true;
        } else {
          smoothedPeakPointScratch.x +=
            (rawPeakPointScratch.x - smoothedPeakPointScratch.x) * PEAK_EMA_ALPHA;
          smoothedPeakPointScratch.y +=
            (rawPeakPointScratch.y - smoothedPeakPointScratch.y) * PEAK_EMA_ALPHA;
        }
        lastPeakPointScratch.x = smoothedPeakPointScratch.x;
        lastPeakPointScratch.y = smoothedPeakPointScratch.y;
        hasLastPeakPoint = true;
      } else {
        hasSmoothedPeakPoint = false;
        hasLastPeakPoint = false;
      }
    } else {
      hasLastPeakPoint = false;
      hasSmoothedPeakPoint = false;
      lastThermalStateKey = -1;
    }

    lastPeakTempC = heatToTempC(maxHeat);

    if (meta.targetCanvas === offscreenCanvas) {
      committedPalette = appliedPalette;
      frameVersion += 1;
      if (lastFrame) {
        const slot = frameSlots[activeFrameSlotIdx];
        if (hasLastPeakPoint) {
          slot.peakPoint.x = lastPeakPointScratch.x;
          slot.peakPoint.y = lastPeakPointScratch.y;
          lastFrame.peakPoint = slot.peakPoint;
        } else {
          lastFrame.peakPoint = null;
        }
        lastFrame.peakTempC = lastPeakTempC;
        lastFrame.thermalPalette = committedPalette;
        lastFrame.ready = true;
        lastFrame.hasPixels = true;
        lastFrame.frameVersion = frameVersion;
      }
    }
  }

  function renderIntoCanvas(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    targetCanvas: HTMLCanvasElement,
    filter: RobotEyeFilter,
    isFireActive: boolean,
    anchorMask = 0,
    fireBox: Box2D | null = null,
    steamBox: Box2D | null = null,
    panPoint: { x: number; y: number } | null = null,
    panBox: Box2D | null = null,
    isExtinguished = false,
    fireIntensity = 1,
    postSmotherAgeSec = 0,
    explicitPostSmotherAge = false,
    decoyBox: Box2D | null = null,
    kitchenState: KitchenVisionState | null = null,
    deployBucket = 0,
  ): boolean {
    lastRenderStartedAsyncRead = false;
    if (disposed || !isActive || isDocumentHidden() || !targetCanvas) {
      return false;
    }

    syncViewportResolution();

    const gl = renderer.getContext();
    if (!gl || gl.isContextLost()) {
      shadersPrewarmed = false;
      hasPendingDeferredRefresh = false;
      cancelDeferredRefreshRaf();
      hasValidSceneRt = false;
      hasCachedPostContext = false;
      hasTrackedSceneEnv = false;
      lastSceneEnvironment = null;
      lastSceneEnvironmentVersion = -1;
      if (asyncReadInFlight) {
        activeReadToken++;
        readGeneration++;
        asyncReadInFlight = false;
        asyncReadStartedAt = 0;
        allocateAsyncReadBuffer();
      }
      return false;
    }

    if (typeof renderer.readRenderTargetPixelsAsync !== "function") {
      return false;
    }

    const now = performance.now();

    // Track requested filter BEFORE in-flight/throttle guards so rapid rgb/bbox/thermal
    // transitions never commit stale pixels from an earlier async PBO readback.
    const filterChanged =
      targetCanvas === offscreenCanvas && filter !== currentFilter;
    if (targetCanvas === offscreenCanvas) {
      currentFilter = filter;
      if (filterChanged) {
        lastRenderTime = -Infinity;
      }
    }

    // Resolve thermal state BEFORE the in-flight/throttle guards so scenario transitions
    // never suffer stale peakTempC bleed-through from a prior async PBO readback.
    const clampedFireIntensity = isFireActive
      ? Math.min(1.35, Math.max(0, Number.isFinite(fireIntensity) ? fireIntensity : 1))
      : 0;
    const fireGain = Math.min(1, clampedFireIntensity);
    let resolvedPanPoint: { x: number; y: number } | null = panPoint;
    if (!resolvedPanPoint && panBox) {
      resolvedPanPointScratch.x = panBox.x + panBox.w * 0.5;
      resolvedPanPointScratch.y = panBox.y + panBox.h * 0.5;
      resolvedPanPoint = resolvedPanPointScratch;
    }
    const hasFire = isFireActive && fireBox !== null && fireGain > 0.01;
    const hasSteam = !hasFire && steamBox !== null;
    const hasExtinguished = !hasFire && !hasSteam && isExtinguished && resolvedPanPoint !== null;
    const hasDecoy = !hasFire && !hasSteam && !hasExtinguished && decoyBox !== null;
    const shaderMode = hasFire ? 1 : hasSteam ? 2 : hasExtinguished ? 3 : 0;
    const thermalStateKey = hasDecoy ? 4 : shaderMode;

    const clampedSmotherAge = Math.max(
      0,
      Number.isFinite(postSmotherAgeSec) ? postSmotherAgeSec : 0,
    );
    const smotherDecay = Math.exp(-clampedSmotherAge * 0.65);
    const extinguishedTargetTempC = COOLING_PAN_TEMP_C + 88 * smotherDecay;
    const extinguishedPeakHeat = tempCToHeat(extinguishedTargetTempC);
    // Outer fiberglass drape cools smoothly toward ambient as the skillet core settles cleanly at 68°C
    const extinguishedBaseHeat = 52 + 34 * smotherDecay;
    const extinguishedHeatSpan = Math.max(0, extinguishedPeakHeat - extinguishedBaseHeat);

    const stateChanged = thermalStateKey !== currentThermalStateKey;
    if (stateChanged) {
      currentThermalStateKey = thermalStateKey;
      hasFullHeatField = false;
      hasValidSceneRt = false;
      hasCachedPostContext = false;
      hasSmoothedPeakPoint = false;
      hasLastPeakPoint = false;
      lastThermalStateKey = -1;
      lastPeakTempC = hasFire
        ? computeActiveFireTargetTempC(clampedFireIntensity)
        : hasSteam
          ? STEAM_TARGET_TEMP_C
          : hasExtinguished || (isExtinguished && !hasFire && !hasSteam)
            ? extinguishedTargetTempC
            : hasDecoy
              ? DECOY_AMBIENT_TEMP_C
              : CLEAR_AMBIENT_TEMP_C;
      if (lastFrame && targetCanvas === offscreenCanvas) {
        lastFrame.peakPoint = null;
        lastFrame.peakTempC = lastPeakTempC;
      }
      lastRenderTime = -Infinity;
    } else if (!hasCompletedReadback) {
      lastPeakTempC = hasFire
        ? computeActiveFireTargetTempC(clampedFireIntensity)
        : hasSteam
          ? STEAM_TARGET_TEMP_C
          : hasExtinguished || (isExtinguished && !hasFire && !hasSteam)
            ? extinguishedTargetTempC
            : hasDecoy
              ? DECOY_AMBIENT_TEMP_C
              : CLEAR_AMBIENT_TEMP_C;
    } else {
      // Keep continuous post-smother cooling curve synchronized with #vision-peak-temp & #phone-ops-temp
      // even between throttled 80 ms async PBO readbacks so there is zero cooling stair-stepping.
      if (hasExtinguished || (isExtinguished && !hasFire && !hasSteam)) {
        lastPeakTempC = extinguishedTargetTempC;
        if (lastFrame && targetCanvas === offscreenCanvas) {
          lastFrame.peakTempC = lastPeakTempC;
        }
      }
      if (
        filter === "thermal" &&
        (filterChanged || lastFilter !== "thermal") &&
        hasFullHeatField &&
        targetCanvas === offscreenCanvas
      ) {
        // Zero-lag RGB/BBox -> Thermal switch using cached radiometric heat field + CPU isotherms while async PBO refreshes
        recolorCanvasFromHeatField(targetCanvas, activePalette);
      }
    }

    // Immediate refresh on backward or scrub jumps while keeping steady forward cooling on MIN_INTERVAL_MS cadence
    const explicitAgeJump =
      explicitPostSmotherAge &&
      (postSmotherAgeSec < lastPostSmotherAgeSec - 0.02 ||
        Math.abs(postSmotherAgeSec - lastPostSmotherAgeSec) > 0.22);

    // Track opaque scene.environment swaps/updates (e.g., placeholder -> pre-baked CubeUV
    // DataTexture, Studio -> Kitchen IBL, or fallback PMREM texture) so Pass 0 never reuses
    // a stale sceneRenderTarget cached under the previous environment map.
    const currentSceneEnv = scene?.environment ?? null;
    const currentSceneEnvVersion =
      currentSceneEnv && typeof currentSceneEnv.version === "number"
        ? currentSceneEnv.version
        : -1;
    const envChanged =
      hasTrackedSceneEnv &&
      (currentSceneEnv !== lastSceneEnvironment ||
        currentSceneEnvVersion !== lastSceneEnvironmentVersion);
    const kitchenMotionChanged =
      kitchenState !== lastKitchenState || deployBucket !== lastDeployBucket;
    if (envChanged || kitchenMotionChanged) {
      hasValidSceneRt = false;
      hasCachedPostContext = false;
    }

    // Strict in-flight guard with stalled-fence watchdog: never overlap an active WebGL2 async PBO readback
    if (asyncReadInFlight) {
      if (now - asyncReadStartedAt > ASYNC_READ_TIMEOUT_MS) {
        activeReadToken++;
        readGeneration++;
        asyncReadInFlight = false;
        asyncReadStartedAt = 0;
        allocateAsyncReadBuffer();
      } else {
        const sceneDirty =
          stateChanged ||
          envChanged ||
          kitchenMotionChanged ||
          explicitAgeJump ||
          isFireActive !== lastFireActive ||
          isExtinguished !== lastExtinguished;
        const postOnlyDirty =
          filterChanged || filter !== lastFilter || activePalette !== lastPalette;
        if (sceneDirty || postOnlyDirty) {
          const prevSceneDirty = hasPendingDeferredRefresh ? deferredRefreshReq.sceneDirty : false;
          deferredRefreshReq.renderer = renderer;
          deferredRefreshReq.targetCanvas = targetCanvas;
          deferredRefreshReq.filter = filter;
          deferredRefreshReq.sceneDirty = prevSceneDirty || sceneDirty;
          hasPendingDeferredRefresh = true;
        }
        return true;
      }
    }

    hasPendingDeferredRefresh = false;
    cancelDeferredRefreshRaf();

    if (
      !stateChanged &&
      !envChanged &&
      !kitchenMotionChanged &&
      !filterChanged &&
      !explicitAgeJump &&
      filter === lastFilter &&
      activePalette === lastPalette &&
      isFireActive === lastFireActive &&
      isExtinguished === lastExtinguished &&
      anchorMask === lastAnchorMask &&
      Math.abs(fireIntensity - lastFireIntensity) <= 0.04 &&
      targetCanvas === lastCanvas &&
      now - lastRenderTime < MIN_INTERVAL_MS
    ) {
      return true;
    }

    if (!ensureCanvasContext(targetCanvas) || !cachedCtx || !cachedImageData) {
      return false;
    }

    const blurPadX = Math.max(6, Math.ceil(6 * rtScaleX));
    const blurPadY = Math.max(6, Math.ceil(6 * rtScaleY));
    let hasBlurRoi = false;
    let blurMinX = rtWidth;
    let blurMaxX = -1;
    let blurMinY = rtHeight;
    let blurMaxY = -1;
    let peakMinX = 0;
    let peakMaxX = rtWidth - 1;
    let peakMinY = 0;
    let peakMaxY = rtHeight - 1;
    let fallbackX = HUD_WIDTH * 0.5;
    let fallbackY = HUD_HEIGHT * 0.5;
    let peakBand = 2.0;

    const hu = heatMaterial.uniforms;
    hu.uMode.value = shaderMode;
    hu.uFireGain.value = fireGain;
    hu.uSteamPhase.value = now * 0.0022;
    hu.uExtBaseHeat.value = extinguishedBaseHeat;
    hu.uExtHeatSpan.value = extinguishedHeatSpan;

    if (hasFire) {
      const fbX = fireBox.x * rtScaleX;
      const fbY = fireBox.y * rtScaleY;
      const fbW = fireBox.w * rtScaleX;
      const fbH = fireBox.h * rtScaleY;
      const cx = fbX + fbW * 0.5;
      const cy = fbY + fbH * 0.52;
      const rx = Math.max(18 * rtScaleX, fbW * 0.58);
      const ry = Math.max(22 * rtScaleY, fbH * 0.56);

      const minFx = Math.max(0, Math.floor(cx - rx * 1.24) - 2);
      const maxFx = Math.min(rtWidth - 1, Math.ceil(cx + rx * 1.24) + 2);
      const minFy = Math.max(0, Math.floor(cy - ry * 1.28) - 2);
      const maxFy = Math.min(rtHeight - 1, Math.ceil(cy + ry * 1.22) + 2);

      const panWallCx = panPoint
        ? panPoint.x * rtScaleX
        : panBox
          ? (panBox.x + panBox.w * 0.5) * rtScaleX
          : cx;
      const panWallCy = panPoint
        ? panPoint.y * rtScaleY
        : panBox
          ? (panBox.y + panBox.h * 0.5) * rtScaleY
          : fbY + fbH * 0.86;
      const panWallRx = panBox
        ? Math.max(24 * rtScaleX, panBox.w * 0.5 * rtScaleX)
        : Math.max(28 * rtScaleX, fbW * 0.72);
      const panWallRyUp = panBox
        ? Math.max(10 * rtScaleY, panBox.h * 0.44 * rtScaleY)
        : Math.max(11 * rtScaleY, fbH * 0.16);
      const panWallRyDown = panBox
        ? Math.max(16 * rtScaleY, panBox.h * 0.56 * rtScaleY)
        : Math.max(24 * rtScaleY, fbH * 0.36);
      const panWallMinY = Math.max(0, Math.floor(panWallCy - panWallRyUp * 1.12));
      const panWallMaxY = Math.min(rtHeight - 1, Math.ceil(panWallCy + panWallRyDown * 1.12));

      hu.uFireCenter.value.set(cx, cy);
      hu.uFireInvRadius.value.set(1 / rx, 1 / ry);
      hu.uPanWallCenter.value.set(panWallCx, panWallCy);
      hu.uPanWallInvRx.value = 1 / panWallRx;
      hu.uPanWallInvRyUp.value = 1 / panWallRyUp;
      hu.uPanWallInvRyDown.value = 1 / panWallRyDown;
      hu.uPanWallMinY.value = panWallMinY;
      hu.uPanWallMaxY.value = panWallMaxY;

      peakMinX = Math.max(0, Math.floor(fbX));
      peakMaxX = Math.min(rtWidth - 1, Math.floor(FIRE_MAX_RIGHT_X * rtScaleX), Math.ceil(fbX + fbW));
      peakMinY = Math.max(0, Math.floor(fbY));
      peakMaxY = Math.min(rtHeight - 1, Math.ceil(fbY + fbH * 0.88));
      fallbackX = Math.min(FIRE_MAX_RIGHT_X - 4, fireBox.x + fireBox.w * 0.5);
      fallbackY = fireBox.y + fireBox.h * 0.48;
      peakBand = 2.5;

      hasBlurRoi = true;
      blurMinX = Math.max(
        0,
        Math.min(minFx, Math.floor(panWallCx - panWallRx * 1.12), peakMinX) - blurPadX,
      );
      blurMaxX = Math.min(
        rtWidth - 1,
        Math.max(maxFx, Math.ceil(panWallCx + panWallRx * 1.12), peakMaxX) + blurPadX,
      );
      blurMinY = Math.max(0, Math.min(minFy, panWallMinY, peakMinY) - blurPadY);
      blurMaxY = Math.min(rtHeight - 1, Math.max(maxFy, panWallMaxY, peakMaxY) + blurPadY);
    } else if (hasSteam) {
      const sbX = steamBox.x * rtScaleX;
      const sbY = steamBox.y * rtScaleY;
      const sbW = steamBox.w * rtScaleX;
      const sbH = steamBox.h * rtScaleY;
      const scx = sbX + sbW * 0.5;
      const scy = sbY + sbH * 0.56;
      const srx = Math.max(18 * rtScaleX, sbW * 0.54);
      const sry = Math.max(21 * rtScaleY, sbH * 0.56);

      hu.uSteamCenter.value.set(scx, scy);
      hu.uSteamInvRadius.value.set(1 / srx, 1 / sry);

      let steamPanMinX = rtWidth;
      let steamPanMaxX = -1;
      let steamPanMinY = rtHeight;
      let steamPanMaxY = -1;
      if (panPoint || panBox) {
        const pCx = panPoint
          ? panPoint.x * rtScaleX
          : ((panBox!.x + panBox!.w * 0.5) * rtScaleX);
        const pCy = panPoint
          ? panPoint.y * rtScaleY
          : ((panBox!.y + panBox!.h * 0.5) * rtScaleY);
        const pRx = panBox
          ? Math.max(22 * rtScaleX, panBox.w * 0.48 * rtScaleX)
          : Math.max(26 * rtScaleX, sbW * 0.55);
        const pRyUp = panBox
          ? Math.max(9 * rtScaleY, panBox.h * 0.4 * rtScaleY)
          : Math.max(10 * rtScaleY, sbH * 0.16);
        const pRyDown = panBox
          ? Math.max(14 * rtScaleY, panBox.h * 0.52 * rtScaleY)
          : Math.max(18 * rtScaleY, sbH * 0.28);
        steamPanMinY = Math.max(0, Math.floor(pCy - pRyUp * 1.06));
        steamPanMaxY = Math.min(rtHeight - 1, Math.ceil(pCy + pRyDown * 1.06));
        steamPanMinX = Math.max(0, Math.floor(pCx - pRx * 1.06));
        steamPanMaxX = Math.min(rtWidth - 1, Math.ceil(pCx + pRx * 1.06));
        hu.uPanWallCenter.value.set(pCx, pCy);
        hu.uPanWallInvRx.value = 1 / pRx;
        hu.uPanWallInvRyUp.value = 1 / pRyUp;
        hu.uPanWallInvRyDown.value = 1 / pRyDown;
        hu.uPanWallMinY.value = steamPanMinY;
        hu.uPanWallMaxY.value = steamPanMaxY;
      } else {
        hu.uPanWallMinY.value = 0;
        hu.uPanWallMaxY.value = -1;
      }

      peakMinX = Math.max(0, Math.floor(sbX));
      peakMaxX = Math.min(rtWidth - 1, Math.floor(FIRE_MAX_RIGHT_X * rtScaleX), Math.ceil(sbX + sbW));
      peakMinY = Math.max(0, Math.floor(sbY));
      peakMaxY = Math.min(rtHeight - 1, Math.ceil(sbY + sbH));
      fallbackX = Math.min(FIRE_MAX_RIGHT_X - 4, steamBox.x + steamBox.w * 0.5);
      fallbackY = steamBox.y + steamBox.h * 0.54;
      peakBand = 2.0;

      hasBlurRoi = true;
      blurMinX = Math.max(0, Math.min(Math.floor(scx - srx * 1.24), peakMinX, steamPanMinX) - blurPadX);
      blurMaxX = Math.min(rtWidth - 1, Math.max(Math.ceil(scx + srx * 1.24), peakMaxX, steamPanMaxX) + blurPadX);
      blurMinY = Math.max(0, Math.min(Math.floor(scy - sry * 1.12), peakMinY, steamPanMinY) - blurPadY);
      blurMaxY = Math.min(rtHeight - 1, Math.max(Math.ceil(scy + sry * 1.12), peakMaxY, steamPanMaxY) + blurPadY);
    } else if (hasExtinguished && resolvedPanPoint) {
      const epx = resolvedPanPoint.x * rtScaleX;
      const epy = resolvedPanPoint.y * rtScaleY;
      // Gently contract outer blanket thermal footprint as residual pan heat dissipates toward 68°C
      const coolShrink = 0.84 + 0.16 * smotherDecay;
      const erx =
        (panBox ? Math.max(46 * rtScaleX, panBox.w * 0.72 * rtScaleX) : 64 * rtScaleX) *
        coolShrink;
      const ery =
        (panBox ? Math.max(28 * rtScaleY, panBox.h * 0.78 * rtScaleY) : 36 * rtScaleY) *
        coolShrink;

      hu.uExtCenter.value.set(epx, epy);
      hu.uExtInvRadius.value.set(1 / erx, 1 / ery);

      peakMinX = Math.max(0, Math.floor(epx - erx));
      peakMaxX = Math.min(
        rtWidth - 1,
        Math.floor(FIRE_MAX_RIGHT_X * rtScaleX),
        Math.ceil(epx + erx),
      );
      peakMinY = Math.max(0, Math.floor(epy - ery));
      peakMaxY = Math.min(rtHeight - 1, Math.ceil(epy + ery));
      fallbackX = Math.min(FIRE_MAX_RIGHT_X - 4, resolvedPanPoint.x);
      fallbackY = resolvedPanPoint.y;
      peakBand = 2.0;

      hasBlurRoi = true;
      blurMinX = Math.max(0, Math.floor(epx - erx) - blurPadX);
      blurMaxX = Math.min(rtWidth - 1, Math.ceil(epx + erx) + blurPadX);
      blurMinY = Math.max(0, peakMinY - blurPadY);
      blurMaxY = Math.min(rtHeight - 1, peakMaxY + blurPadY);
    }

    // Ensure camera world transform reflects latest headPanGroup / cameraTiltGroup pose
    camera.parent?.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);

    const prevTarget = renderer.getRenderTarget();
    const prevCubeFace = renderer.getActiveCubeFace();
    const prevMipmapLevel = renderer.getActiveMipmapLevel();
    const prevXrEnabled = renderer.xr.enabled;
    const prevAutoClear = renderer.autoClear;
    const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
    const prevToneMapping = renderer.toneMapping;

    try {
      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;

      // Pass 0: Render 3D scene from robot-eye camera into sceneRenderTarget
      renderer.setRenderTarget(sceneRenderTarget);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      // GPU post-processing passes: match prewarmShadersAsync() renderer state identically
      // (toneMapping = NoToneMapping + toneMapped: false on all 5 ShaderMaterials)
      // so ANGLE D3D11 never recompiles shader permutations on first AI Vision open.
      renderer.autoClear = false;
      renderer.toneMapping = THREE.NoToneMapping;

      // Pass 1: Radiometric heat field + rescued hot-flame mask -> heatRenderTargetA
      postQuad.material = heatMaterial;
      renderer.setRenderTarget(heatRenderTargetA);
      renderer.render(postScene, postCamera);

      // Pass 2: 2-pass separable 5-tap Gaussian IR diffusion over active ROI (GPU)
      if (hasBlurRoi && blurMinX <= blurMaxX && blurMinY <= blurMaxY) {
        const invW = 1 / rtWidth;
        const invH = 1 / rtHeight;
        const p0MinU = Math.max(0, blurMinX - 2) * invW;
        const p0MaxU = Math.min(rtWidth, blurMaxX + 3) * invW;
        const p0MinV = Math.max(0, blurMinY - 2) * invH;
        const p0MaxV = Math.min(rtHeight, blurMaxY + 3) * invH;
        const p1MinU = blurMinX * invW;
        const p1MaxU = (blurMaxX + 1) * invW;
        const p1MinV = blurMinY * invH;
        const p1MaxV = (blurMaxY + 1) * invH;

        postQuad.material = blurMaterial;
        for (let pass = 0; pass < 2; pass++) {
          if (pass === 0) {
            blurMaterial.uniforms.uBlurBounds.value.set(p0MinU, p0MinV, p0MaxU, p0MaxV);
          } else {
            blurMaterial.uniforms.uBlurBounds.value.set(p1MinU, p1MinV, p1MaxU, p1MaxV);
          }

          // Horizontal 5-tap pass: A -> B
          blurMaterial.uniforms.uSource.value = heatRenderTargetA.texture;
          blurMaterial.uniforms.uStep.value.set(invW, 0);
          blurMaterial.uniforms.uCorePreserve.value = 0;
          renderer.setRenderTarget(heatRenderTargetB);
          renderer.render(postScene, postCamera);

          // Vertical 5-tap pass: B -> A (preserve hot flame core peak with smooth 12% Gaussian blend for crisp isotherms)
          blurMaterial.uniforms.uSource.value = heatRenderTargetB.texture;
          blurMaterial.uniforms.uStep.value.set(0, invH);
          blurMaterial.uniforms.uCorePreserve.value = pass === 1 && hasFire ? 0.88 : 0;
          renderer.setRenderTarget(heatRenderTargetA);
          renderer.render(postScene, postCamera);
        }
      }

      // Pass 3: Mode-specific GPU shader output (top-down flipped, heat packed in Alpha) -> outputRenderTarget
      if (filter === "thermal") {
        applyThermalPaletteUniforms(activePalette);
        thermalMaterial.uniforms.uNoisePhase.value = (Math.floor(now / 120) % 64) * 0.125;
        postQuad.material = thermalMaterial;
      } else if (filter === "bbox") {
        bboxMaterial.uniforms.uIsFireActive.value = isFireActive ? 1 : 0;
        bboxMaterial.uniforms.uUseSharedHotMask.value = fireBox !== null ? 1 : 0;
        postQuad.material = bboxMaterial;
      } else {
        postQuad.material = rgbMaterial;
      }

      renderer.setRenderTarget(outputRenderTarget);
      renderer.render(postScene, postCamera);
    } finally {
      renderer.toneMapping = prevToneMapping;
      renderer.setRenderTarget(prevTarget, prevCubeFace, prevMipmapLevel);
      renderer.xr.enabled = prevXrEnabled;
      renderer.autoClear = prevAutoClear;
      renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    }

    // Launch non-blocking WebGL2 async PBO readback (zero synchronous CPU/GPU ReadPixels stall)
    // Guarantee norm ROI encloses peak ROI so fused normalization + centroid covers every peak pixel.
    const clampedPeakMinX = Math.max(0, Math.min(rtWidth - 1, peakMinX));
    const clampedPeakMaxX = Math.max(clampedPeakMinX, Math.min(rtWidth - 1, peakMaxX));
    const clampedPeakMinY = Math.max(0, Math.min(rtHeight - 1, peakMinY));
    const clampedPeakMaxY = Math.max(clampedPeakMinY, Math.min(rtHeight - 1, peakMaxY));
    const normMinX = hasBlurRoi
      ? Math.max(0, Math.min(blurMinX, clampedPeakMinX))
      : clampedPeakMinX;
    const normMaxX = hasBlurRoi
      ? Math.min(rtWidth - 1, Math.max(blurMaxX, clampedPeakMaxX))
      : clampedPeakMaxX;
    const normMinY = hasBlurRoi
      ? Math.max(0, Math.min(blurMinY, clampedPeakMinY))
      : clampedPeakMinY;
    const normMaxY = hasBlurRoi
      ? Math.min(rtHeight - 1, Math.max(blurMaxY, clampedPeakMaxY))
      : clampedPeakMaxY;

    hasValidSceneRt = true;
    hasCachedPostContext = true;
    cachedPostContext.isFireActive = isFireActive;
    cachedPostContext.useSharedHotMask = fireBox !== null;
    cachedPostContext.hasHotspot = hasFire || hasSteam || hasExtinguished;
    cachedPostContext.hasFire = hasFire;
    cachedPostContext.hasSteam = hasSteam;
    cachedPostContext.hasExtinguished = hasExtinguished;
    cachedPostContext.hasDecoy = hasDecoy;
    cachedPostContext.fireIntensity = clampedFireIntensity;
    cachedPostContext.extinguishedTargetHeat = extinguishedPeakHeat;
    cachedPostContext.thermalStateKey = thermalStateKey;
    cachedPostContext.peakMinX = clampedPeakMinX;
    cachedPostContext.peakMaxX = clampedPeakMaxX;
    cachedPostContext.peakMinY = clampedPeakMinY;
    cachedPostContext.peakMaxY = clampedPeakMaxY;
    cachedPostContext.normMinX = normMinX;
    cachedPostContext.normMaxX = normMaxX;
    cachedPostContext.normMinY = normMinY;
    cachedPostContext.normMaxY = normMaxY;
    cachedPostContext.fallbackX = fallbackX;
    cachedPostContext.fallbackY = fallbackY;
    cachedPostContext.peakBand = peakBand;

    lastRenderTime = now;
    lastFilter = filter;
    lastPalette = activePalette;
    lastFireActive = isFireActive;
    lastExtinguished = isExtinguished;
    lastFireIntensity = fireIntensity;
    lastPostSmotherAgeSec = postSmotherAgeSec;
    lastAnchorMask = anchorMask;
    lastKitchenState = kitchenState;
    lastDeployBucket = deployBucket;
    lastCanvas = targetCanvas;
    hasTrackedSceneEnv = true;
    lastSceneEnvironment = currentSceneEnv;
    lastSceneEnvironmentVersion = currentSceneEnvVersion;

    const started = startAsyncOutputReadback(
      renderer,
      gl,
      targetCanvas,
      filter,
      now,
      cachedPostContext,
    );
    lastRenderStartedAsyncRead = started;
    return started;
  }

  function executePostOnlyPass(): void {
    deferredRefreshRafId = 0;
    if (
      disposed ||
      !isActive ||
      isDocumentHidden() ||
      asyncReadInFlight ||
      !hasValidSceneRt ||
      !hasCachedPostContext
    ) {
      return;
    }
    const reqRenderer = deferredRefreshReq.renderer;
    const reqCanvas = deferredRefreshReq.targetCanvas;
    const reqFilter = deferredRefreshReq.filter;
    if (!reqRenderer || !reqCanvas) {
      return;
    }
    const ctxGl = reqRenderer.getContext();
    if (
      !ctxGl ||
      ctxGl.isContextLost() ||
      typeof reqRenderer.readRenderTargetPixelsAsync !== "function"
    ) {
      return;
    }
    const refreshNow = performance.now();
    const prevTarget = reqRenderer.getRenderTarget();
    const prevCubeFace = reqRenderer.getActiveCubeFace();
    const prevMipmapLevel = reqRenderer.getActiveMipmapLevel();
    const prevXrEnabled = reqRenderer.xr.enabled;
    const prevAutoClear = reqRenderer.autoClear;
    const prevShadowAutoUpdate = reqRenderer.shadowMap.autoUpdate;
    const prevToneMapping = reqRenderer.toneMapping;
    try {
      reqRenderer.xr.enabled = false;
      reqRenderer.shadowMap.autoUpdate = false;
      reqRenderer.autoClear = false;
      reqRenderer.toneMapping = THREE.NoToneMapping;

      if (reqFilter === "thermal") {
        applyThermalPaletteUniforms(activePalette);
        thermalMaterial.uniforms.uNoisePhase.value =
          (Math.floor(refreshNow / 120) % 64) * 0.125;
        postQuad.material = thermalMaterial;
      } else if (reqFilter === "bbox") {
        bboxMaterial.uniforms.uIsFireActive.value = cachedPostContext.isFireActive ? 1 : 0;
        bboxMaterial.uniforms.uUseSharedHotMask.value = cachedPostContext.useSharedHotMask
          ? 1
          : 0;
        postQuad.material = bboxMaterial;
      } else {
        postQuad.material = rgbMaterial;
      }
      reqRenderer.setRenderTarget(outputRenderTarget);
      reqRenderer.render(postScene, postCamera);
    } finally {
      reqRenderer.toneMapping = prevToneMapping;
      reqRenderer.setRenderTarget(prevTarget, prevCubeFace, prevMipmapLevel);
      reqRenderer.xr.enabled = prevXrEnabled;
      reqRenderer.autoClear = prevAutoClear;
      reqRenderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    }
    lastRenderTime = refreshNow;
    lastFilter = reqFilter;
    lastPalette = activePalette;
    lastCanvas = reqCanvas;
    startAsyncOutputReadback(
      reqRenderer,
      ctxGl,
      reqCanvas,
      reqFilter,
      refreshNow,
      cachedPostContext,
    );
  }

  function scheduleDeferredRefresh(): void {
    if (
      disposed ||
      !isActive ||
      isDocumentHidden() ||
      asyncReadInFlight ||
      !hasPendingDeferredRefresh
    ) {
      return;
    }
    hasPendingDeferredRefresh = false;

    // When scenario/scene state changed while a PBO was in flight, never re-render the 3D scene
    // inside a readback microtask (where caller overlay-hiding is not active); clear the throttle
    // so the caller's next scheduled animation frame captures cleanly with hidden overlays & fresh anchors.
    if (deferredRefreshReq.sceneDirty || !hasValidSceneRt || !hasCachedPostContext) {
      lastRenderTime = -Infinity;
      return;
    }

    // Filter/palette-only deferred refresh: yield to the next animation frame and run ONLY Pass 3
    // from the already-cached sceneRenderTarget + heatRenderTargetA (<0.05 ms GPU, zero 3D re-render).
    cancelDeferredRefreshRaf();
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      deferredRefreshRafId = window.requestAnimationFrame(executePostOnlyPass);
    } else {
      executePostOnlyPass();
    }
  }

  function handleReadSlotSettled(slot: AsyncReadSlot, succeeded: boolean): void {
    const slotGl = slot.gl;
    slot.gl = null;
    if (
      slotGl &&
      typeof WebGL2RenderingContext !== "undefined" &&
      slotGl instanceof WebGL2RenderingContext &&
      !slotGl.isContextLost()
    ) {
      slotGl.bindBuffer(slotGl.PIXEL_PACK_BUFFER, null);
    }
    if (slot.meta.token === activeReadToken) {
      asyncReadInFlight = false;
      asyncReadStartedAt = 0;
    }
    if (succeeded && slot.meta.generation === readGeneration) {
      finalizeAsyncReadback(slot.meta);
    }
    // Release any retired resize/timeout buffer reference once its stale readback settles
    if (slot.meta.buffer !== asyncReadBuffer) {
      slot.meta.buffer = asyncReadBuffer;
      slot.meta.buffer32 = asyncReadBuffer32;
    }
    scheduleDeferredRefresh();
  }

  function startAsyncOutputReadback(
    renderer: THREE.WebGLRenderer,
    gl: WebGLRenderingContext | WebGL2RenderingContext,
    targetCanvas: HTMLCanvasElement,
    filter: RobotEyeFilter,
    now: number,
    postCtx: CachedPostPassContext,
  ): boolean {
    const readToken = ++activeReadToken;
    const slot = asyncReadSlots[asyncReadSlotCursor];
    asyncReadSlotCursor = (asyncReadSlotCursor + 1) & (ASYNC_READ_POOL_SIZE - 1);
    slot.gl = gl;

    const meta = slot.meta;
    meta.token = readToken;
    meta.generation = readGeneration;
    meta.width = rtWidth;
    meta.height = rtHeight;
    meta.buffer = asyncReadBuffer;
    meta.buffer32 = asyncReadBuffer32;
    meta.targetCanvas = targetCanvas;
    meta.filter = filter;
    meta.palette = activePalette;
    meta.hasHotspot = postCtx.hasHotspot;
    meta.hasFire = postCtx.hasFire;
    meta.hasSteam = postCtx.hasSteam;
    meta.hasExtinguished = postCtx.hasExtinguished;
    meta.hasDecoy = postCtx.hasDecoy;
    meta.fireIntensity = postCtx.fireIntensity;
    meta.extinguishedTargetHeat = postCtx.extinguishedTargetHeat;
    meta.thermalStateKey = postCtx.thermalStateKey;
    meta.peakMinX = postCtx.peakMinX;
    meta.peakMaxX = postCtx.peakMaxX;
    meta.peakMinY = postCtx.peakMinY;
    meta.peakMaxY = postCtx.peakMaxY;
    meta.normMinX = postCtx.normMinX;
    meta.normMaxX = postCtx.normMaxX;
    meta.normMinY = postCtx.normMinY;
    meta.normMaxY = postCtx.normMaxY;
    meta.fallbackX = postCtx.fallbackX;
    meta.fallbackY = postCtx.fallbackY;
    meta.peakBand = postCtx.peakBand;

    asyncReadInFlight = true;
    asyncReadStartedAt = now;

    try {
      const readPromise = renderer.readRenderTargetPixelsAsync(
        outputRenderTarget,
        0,
        0,
        meta.width,
        meta.height,
        meta.buffer,
      );
      // Unbind PIXEL_PACK_BUFFER immediately while awaiting GPU fence so other WebGL calls stay clean
      if (
        typeof WebGL2RenderingContext !== "undefined" &&
        gl instanceof WebGL2RenderingContext
      ) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      }
      readPromise.then(slot.onResolve, slot.onReject);
    } catch {
      slot.gl = null;
      if (meta.token === activeReadToken) {
        asyncReadInFlight = false;
        asyncReadStartedAt = 0;
      }
      return false;
    }

    return true;
  }

  function sampleTempAt(hudX: number, hudY: number): ThermalSample | null {
    if (
      disposed ||
      !hasFullHeatField ||
      !Number.isFinite(hudX) ||
      !Number.isFinite(hudY) ||
      hudX < 0 ||
      hudX > HUD_WIDTH ||
      hudY < 0 ||
      hudY > HUD_HEIGHT
    ) {
      return null;
    }

    const fx = Math.min(rtWidth - 1, Math.max(0, hudX * rtScaleX - 0.5));
    const fy = Math.min(rtHeight - 1, Math.max(0, hudY * rtScaleY - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = x0 + 1 < rtWidth ? x0 + 1 : rtWidth - 1;
    const y1 = y0 + 1 < rtHeight ? y0 + 1 : rtHeight - 1;
    const tx = fx - x0;
    const ty = fy - y0;

    const row0 = y0 * rtWidth;
    const row1 = y1 * rtWidth;
    const h00 = heatBuffer[row0 + x0];
    const h10 = heatBuffer[row0 + x1];
    const h01 = heatBuffer[row1 + x0];
    const h11 = heatBuffer[row1 + x1];

    const top = h00 + (h10 - h00) * tx;
    const bot = h01 + (h11 - h01) * tx;
    const heat = top + (bot - top) * ty;
    sampleTempResult.tempC = heatToTempC(heat);
    sampleTempResult.heat = heat;
    return sampleTempResult;
  }

  const rig: RobotEyeRig = {
    camera,
    get active(): boolean {
      return isActive;
    },
    set active(value: boolean) {
      const next = value !== false;
      if (next === isActive) return;
      isActive = next;
      if (!isActive) {
        // Complete GPU render & deferred-refresh pause whenever both AI Vision and Phone Console are closed
        hasPendingDeferredRefresh = false;
        cancelDeferredRefreshRaf();
        hasValidSceneRt = false;
        hasCachedPostContext = false;
        if (asyncReadInFlight) {
          readGeneration++;
        }
      } else {
        // Clear throttle & cached RT so reopening at any scroll point along 0.62..0.91 captures fresh 3D state
        lastRenderTime = -Infinity;
        hasValidSceneRt = false;
        hasCachedPostContext = false;
      }
    },

    getCanvas(): HTMLCanvasElement {
      return offscreenCanvas;
    },

    setThermalPalette(palette: ThermalPalette): void {
      if (disposed) return;
      const next: ThermalPalette =
        palette === "white_hot" || palette === "arctic" ? palette : "ironbow";
      const paletteChanged = next !== activePalette;
      activePalette = next;
      applyThermalPaletteUniforms(next);
      // Instant zero-stall palette remap from cached radiometric heat field (including isotherms)
      // while GPU refreshes. Only recolor & advance frameVersion when committed pixels actually change.
      if (
        hasFullHeatField &&
        (currentFilter === "thermal" || lastFilter === "thermal") &&
        offscreenCanvas
      ) {
        if (committedPalette !== next) {
          recolorCanvasFromHeatField(offscreenCanvas, next);
        }
      } else if (!hasCompletedReadback) {
        committedPalette = next;
        if (lastFrame) {
          lastFrame.thermalPalette = next;
        }
      }
      // Invalidate readback throttle cache so next GPU frame renders with the updated palette LUT
      if (paletteChanged || committedPalette !== next) {
        lastRenderTime = -Infinity;
        lastPalette = null;
      }
    },

    sampleTempAt,

    async prewarmShadersAsync(
      renderer: THREE.WebGLRenderer,
      _scene: THREE.Scene,
    ): Promise<void> {
      if (disposed || shadersPrewarmed) return;
      if (prewarmInFlight) return prewarmInFlight;
      const gl = renderer.getContext();
      if (!gl || gl.isContextLost()) return;

      const parallelCompileExt =
        typeof gl.getExtension === "function"
          ? (gl.getExtension("KHR_parallel_shader_compile") as {
              COMPLETION_STATUS_KHR: number;
            } | null)
          : null;
      const COMPLETION_STATUS_KHR =
        parallelCompileExt?.COMPLETION_STATUS_KHR ?? 0x91b1;

      let lastUserInputAt = -Infinity;
      const markUserInput = (): void => {
        lastUserInputAt = performance.now();
      };
      const hasWindow = typeof window !== "undefined";
      if (hasWindow) {
        window.addEventListener("wheel", markUserInput, { passive: true });
        window.addEventListener("pointerdown", markUserInput, { passive: true });
        window.addEventListener("pointermove", markUserInput, { passive: true });
        window.addEventListener("touchstart", markUserInput, { passive: true });
        window.addEventListener("scroll", markUserInput, { passive: true });
      }

      const isUrgentlyActive = (): boolean => rig.active === true;

      // Always yield a real animation frame (with bounded 50 ms guard so background/hidden tabs never hang)
      // and register cancellation so dispose() aborts immediately with zero lingering timers/listeners.
      const yieldAnimationFrame = (): Promise<void> => {
        if (disposed) return Promise.resolve();
        if (
          !hasWindow ||
          isDocumentHidden() ||
          typeof window.requestAnimationFrame !== "function"
        ) {
          return new Promise<void>((resolve) => {
            let settled = false;
            const finish = (): void => {
              if (settled) return;
              settled = true;
              clearTimeout(timerId);
              if (cancelPendingPrewarmWait === finish) {
                cancelPendingPrewarmWait = null;
              }
              resolve();
            };
            cancelPendingPrewarmWait = finish;
            const timerId = setTimeout(finish, 0);
          });
        }
        return new Promise<void>((resolve) => {
          let settled = false;
          let rafId = 0;
          const finish = (): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timerId);
            if (rafId && typeof window.cancelAnimationFrame === "function") {
              window.cancelAnimationFrame(rafId);
              rafId = 0;
            }
            if (cancelPendingPrewarmWait === finish) {
              cancelPendingPrewarmWait = null;
            }
            resolve();
          };
          cancelPendingPrewarmWait = finish;
          const timerId = setTimeout(finish, 50);
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            finish();
          });
        });
      };

      const yieldBeforeCompile = async (): Promise<void> => {
        await yieldAnimationFrame();
        if (disposed || !hasWindow || isUrgentlyActive() || isDocumentHidden()) {
          return;
        }
        // Background idle prewarm: defer briefly while the user is actively scrolling or dragging
        // (bounded <= 160 ms so prewarm never deadlocks).
        const waitStart = performance.now();
        while (
          !disposed &&
          !isUrgentlyActive() &&
          !isDocumentHidden() &&
          performance.now() - lastUserInputAt < 100 &&
          performance.now() - waitStart < 160
        ) {
          await yieldAnimationFrame();
        }
      };

      const yieldAfterCompile = async (): Promise<void> => {
        await yieldAnimationFrame();
        if (disposed || !hasWindow || isUrgentlyActive() || isDocumentHidden()) {
          return;
        }
        const winIdle = window as Window & {
          requestIdleCallback?: (
            cb: () => void,
            opts?: { timeout: number },
          ) => number;
          cancelIdleCallback?: (id: number) => void;
        };
        if (typeof winIdle.requestIdleCallback === "function") {
          await new Promise<void>((resolve) => {
            let settled = false;
            let idleId = 0;
            const finish = (): void => {
              if (settled) return;
              settled = true;
              if (idleId && typeof winIdle.cancelIdleCallback === "function") {
                winIdle.cancelIdleCallback(idleId);
                idleId = 0;
              }
              if (cancelPendingPrewarmWait === finish) {
                cancelPendingPrewarmWait = null;
              }
              resolve();
            };
            cancelPendingPrewarmWait = finish;
            idleId = winIdle.requestIdleCallback(() => {
              idleId = 0;
              finish();
            }, { timeout: 48 });
          });
        }
      };

      // Poll KHR_parallel_shader_compile (COMPLETION_STATUS_KHR) asynchronously across
      // animation frames so main-thread JS never blocks on ANGLE D3D11 link completion.
      const waitForParallelCompileReady = async (
        glPrograms: WebGLProgram[],
      ): Promise<void> => {
        if (
          !parallelCompileExt ||
          glPrograms.length === 0 ||
          typeof gl.getProgramParameter !== "function"
        ) {
          return;
        }
        const pollStart = performance.now();
        const maxPollMs = 2000;
        while (!disposed && !gl.isContextLost()) {
          let allReady = true;
          for (let i = 0; i < glPrograms.length; i++) {
            const status = gl.getProgramParameter(
              glPrograms[i],
              COMPLETION_STATUS_KHR,
            );
            if (status === false) {
              allReady = false;
              break;
            }
          }
          if (allReady || performance.now() - pollStart >= maxPollMs) {
            return;
          }
          await yieldAnimationFrame();
        }
      };

      const runPrewarm = (async (): Promise<void> => {
        // Pre-compile all 5 fullscreen post-process ShaderMaterials one per yielded animation frame
        // (lightest shaders first, heatMaterial last) with renderer state identical to runtime Passes 1-3
        // so ANGLE D3D11 hits the exact cached shader permutation with <16 ms JS frame budgets.
        try {
          // Pre-upload all 3 tiny 256x1 FLIR palette LUT DataTextures so switching palettes never triggers a lazy texImage2D hitch
          if (typeof renderer.initTexture === "function") {
            renderer.initTexture(ironbowTexture);
            renderer.initTexture(whiteHotTexture);
            renderer.initTexture(arcticTexture);
          }
          const postMats: Array<[THREE.WebGLRenderTarget, THREE.ShaderMaterial]> = [
            [outputRenderTarget, rgbMaterial],
            [outputRenderTarget, thermalMaterial],
            [heatRenderTargetB, blurMaterial],
            [outputRenderTarget, bboxMaterial],
            [heatRenderTargetA, heatMaterial],
          ];
          let allCompiled = true;
          for (const [rt, mat] of postMats) {
            if (disposed || gl.isContextLost()) {
              allCompiled = false;
              return;
            }
            // Yield a clean animation frame BEFORE each shader compile
            await yieldBeforeCompile();
            if (disposed || gl.isContextLost()) {
              allCompiled = false;
              return;
            }

            const prevTarget = renderer.getRenderTarget();
            const prevCubeFace = renderer.getActiveCubeFace();
            const prevMipmapLevel = renderer.getActiveMipmapLevel();
            const prevXrEnabled = renderer.xr.enabled;
            const prevAutoClear = renderer.autoClear;
            const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
            const prevToneMapping = renderer.toneMapping;
            const prevQuadMat = postQuad.material;
            const prevProgramCount = renderer.info?.programs?.length ?? 0;
            let compilePromise: Promise<THREE.Object3D> | null = null;
            const submittedPrograms: WebGLProgram[] = [];

            try {
              renderer.xr.enabled = false;
              renderer.autoClear = false;
              renderer.shadowMap.autoUpdate = false;
              renderer.toneMapping = THREE.NoToneMapping;
              renderer.setRenderTarget(rt);
              postQuad.material = mat;
              if (typeof renderer.compileAsync === "function") {
                compilePromise = renderer.compileAsync(postScene, postCamera);
              } else {
                renderer.compile(postScene, postCamera);
              }
              const programs = renderer.info?.programs;
              if (Array.isArray(programs) && programs.length > prevProgramCount) {
                for (let i = prevProgramCount; i < programs.length; i++) {
                  const candidate = (programs[i] as { program?: WebGLProgram } | undefined)
                    ?.program;
                  if (candidate) {
                    submittedPrograms.push(candidate);
                  }
                }
              }
            } catch {
              allCompiled = false;
            } finally {
              postQuad.material = prevQuadMat;
              renderer.toneMapping = prevToneMapping;
              renderer.setRenderTarget(prevTarget, prevCubeFace, prevMipmapLevel);
              renderer.xr.enabled = prevXrEnabled;
              renderer.autoClear = prevAutoClear;
              renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
            }

            if (submittedPrograms.length > 0) {
              await waitForParallelCompileReady(submittedPrograms);
            }
            if (compilePromise) {
              try {
                await compilePromise;
              } catch {
                allCompiled = false;
              }
            }

            // Yield a clean animation frame AFTER each shader compile before advancing
            await yieldAfterCompile();
          }
          if (allCompiled && !disposed && !gl.isContextLost()) {
            shadersPrewarmed = true;
          }
        } finally {
          if (hasWindow) {
            window.removeEventListener("wheel", markUserInput);
            window.removeEventListener("pointerdown", markUserInput);
            window.removeEventListener("pointermove", markUserInput);
            window.removeEventListener("touchstart", markUserInput);
            window.removeEventListener("scroll", markUserInput);
          }
        }
      })();

      prewarmInFlight = runPrewarm;
      try {
        await runPrewarm;
      } finally {
        if (prewarmInFlight === runPrewarm) {
          prewarmInFlight = null;
        }
      }
    },

    renderOffscreen(
      renderer: THREE.WebGLRenderer,
      scene: THREE.Scene,
      filter: RobotEyeFilter,
      isFireActive = true,
      anchors?: WorldFeatureAnchors | null,
      isExtinguished = false,
      fireIntensity?: number,
      postSmotherAgeSec?: number,
    ): RobotEyeFrame | null {
      if (disposed || rig.active === false || isDocumentHidden() || !offscreenCanvas) {
        return null;
      }

      syncViewportResolution();

      const anchorMask =
        (isFireActive && anchors?.flameCenter ? 1 : 0) |
        (anchors?.decoyCenter ? 2 : 0) |
        (anchors?.steamCenter ? 4 : 0) |
        (anchors?.panCenter ? 8 : 0) |
        (isExtinguished ? 16 : 0);

      // Update camera world matrix & re-project ALL 3D feature anchors on every call
      // (eliminates decoy/fire/steam tracking lag across throttled readback frames)
      camera.parent?.updateWorldMatrix(true, false);
      camera.updateMatrixWorld(true);

      let fireBox: Box2D | null = null;
      if (isFireActive && anchors?.flameCenter) {
        const fireRx = Math.min(anchors.flameRadius ?? 0.048, 0.048);
        const fireRy = Math.min((anchors.flameHeight ?? 0.144) * 0.46, 0.068);
        flameCenterVec.set(
          anchors.flameCenter.x,
          anchors.flameCenter.y + 0.006,
          anchors.flameCenter.z,
        );
        const rawFireBox = projectWorldBox(
          flameCenterVec,
          fireRx,
          fireRy,
          fireRx,
          projFireBoxScratch,
          FIRE_MAX_RIGHT_X,
        );
        // Clamp tightly around the actual flame + upper rim while keeping by >= 47
        // (fireBox.y >= 50 leaves headroom for high-sensitivity +3px boxMargin under top OSD)
        fireBox = clampProjectedBox(rawFireBox, FIRE_MIN_TOP_Y, 24, FIRE_MAX_RIGHT_X);
      }

      const decoyBox = clampProjectedBox(
        anchors?.decoyCenter
          ? projectWorldBox(
              anchors.decoyCenter,
              anchors.decoyRadius ?? 0.072,
              0.018,
              anchors.decoyRadius ?? 0.072,
              projDecoyBoxScratch,
              DECOY_MAX_RIGHT_X,
            )
          : null,
        DECOY_MIN_TOP_Y,
        14,
        DECOY_MAX_RIGHT_X,
      );

      const steamBox = clampProjectedBox(
        anchors?.steamCenter
          ? projectWorldBox(
              anchors.steamCenter,
              anchors.steamRadius ?? 0.082,
              anchors.steamHeight ? anchors.steamHeight * 0.5 : 0.082,
              anchors.steamRadius ?? 0.082,
              projSteamBoxScratch,
              FIRE_MAX_RIGHT_X,
            )
          : null,
        STEAM_MIN_TOP_Y,
        20,
        FIRE_MAX_RIGHT_X,
      );

      const panPoint = projectWorldPoint(anchors?.panCenter, projPanPointScratch);
      const panRadius =
        typeof anchors?.panRadius === "number" &&
        Number.isFinite(anchors.panRadius) &&
        anchors.panRadius > 0
          ? anchors.panRadius
          : DEFAULT_PAN_RADIUS_M;
      const panHeight =
        typeof anchors?.panHeight === "number" &&
        Number.isFinite(anchors.panHeight) &&
        anchors.panHeight > 0
          ? anchors.panHeight
          : DEFAULT_PAN_HEIGHT_M;
      const panBox = anchors?.panCenter
        ? projectWorldBox(
            anchors.panCenter,
            panRadius,
            panHeight * 0.5,
            panRadius,
            projPanBoxScratch,
          )
        : null;

      const resolvedFireIntensity =
        fireIntensity ?? anchors?.fireIntensity ?? (isFireActive ? 1 : 0);

      // Resolve live 180° arm angle & 4 scroll-driven kitchen states with zero per-frame traversal
      if (scene !== trackedArmScene) {
        trackedArmScene = scene;
        cachedArmShoulder = scene?.getObjectByName("BlanketArm_Shoulder") ?? null;
      }
      const rawArmRad =
        typeof anchors?.armAngleRad === "number" && Number.isFinite(anchors.armAngleRad)
          ? anchors.armAngleRad
          : cachedArmShoulder && Number.isFinite(cachedArmShoulder.rotation.x)
            ? cachedArmShoulder.rotation.x
            : typeof anchors?.deployProgress === "number" &&
                Number.isFinite(anchors.deployProgress)
              ? Math.max(0, Math.min(1, anchors.deployProgress)) * STRAIGHT_ARM_DEPLOY_RAD
              : 0;
      const resolvedDeployProgress =
        typeof anchors?.deployProgress === "number" && Number.isFinite(anchors.deployProgress)
          ? Math.max(0, Math.min(1, anchors.deployProgress))
          : rawArmRad > 0.04
            ? Math.max(0, Math.min(1, rawArmRad / STRAIGHT_ARM_DEPLOY_RAD))
            : isExtinguished && !isFireActive
              ? 1
              : 0;
      const resolvedArmAngleDeg = Math.round(resolvedDeployProgress * 180);
      const deployBucket = Math.round(resolvedDeployProgress * 20);

      let resolvedKitchenState: KitchenVisionState | null = null;
      if (anchors?.kitchenState) {
        resolvedKitchenState = anchors.kitchenState;
      } else if (anchors?.decoyCenter || anchors?.steamCenter) {
        resolvedKitchenState = null;
      } else if (isExtinguished && !isFireActive) {
        resolvedKitchenState = "fire_smothered";
      } else if (resolvedDeployProgress >= 0.04 && !isExtinguished) {
        resolvedKitchenState = "arm_deploying";
      } else {
        let isApproaching = false;
        if (anchors?.panCenter) {
          camera.getWorldPosition(camWorldPosScratch);
          const camDz = anchors.panCenter.z - camWorldPosScratch.z;
          if (
            anchors.panCenter.y < APPROACH_PAN_Y_THRESHOLD ||
            camDz > APPROACH_CAM_DZ_THRESHOLD
          ) {
            isApproaching = true;
          }
        }
        if (isFireActive && resolvedFireIntensity > 0.01) {
          resolvedKitchenState =
            isApproaching || resolvedFireIntensity < 0.55 ? "approach" : "fire_alert";
        } else if (!isExtinguished && isApproaching) {
          resolvedKitchenState = "approach";
        }
      }

      const explicitPostSmotherAgeSec =
        typeof postSmotherAgeSec === "number" && Number.isFinite(postSmotherAgeSec)
          ? Math.max(0, postSmotherAgeSec)
          : typeof anchors?.postSmotherAgeSec === "number" &&
              Number.isFinite(anchors.postSmotherAgeSec)
            ? Math.max(0, anchors.postSmotherAgeSec)
            : null;
      const nowMs = performance.now();
      let resolvedPostSmotherAgeSec = 0;
      if (isExtinguished && !isFireActive) {
        if (explicitPostSmotherAgeSec !== null) {
          resolvedPostSmotherAgeSec = explicitPostSmotherAgeSec;
          extinguishedSinceMs = nowMs - explicitPostSmotherAgeSec * 1000;
        } else {
          if (extinguishedSinceMs === null) {
            extinguishedSinceMs = nowMs;
          }
          resolvedPostSmotherAgeSec = Math.max(
            0,
            (nowMs - extinguishedSinceMs) * 0.001,
          );
        }
      } else {
        extinguishedSinceMs = null;
        resolvedPostSmotherAgeSec = 0;
      }

      const ok = renderIntoCanvas(
        renderer,
        scene,
        offscreenCanvas,
        filter,
        isFireActive,
        anchorMask,
        fireBox,
        steamBox,
        panPoint,
        panBox,
        isExtinguished,
        resolvedFireIntensity,
        resolvedPostSmotherAgeSec,
        explicitPostSmotherAgeSec !== null,
        decoyBox,
        resolvedKitchenState,
        deployBucket,
      );
      if (!ok) return null;

      if (lastRenderStartedAsyncRead || lastFrame === null) {
        activeFrameSlotIdx ^= 1;
      }
      const slot = frameSlots[activeFrameSlotIdx];
      const frame = slot.frame;
      frame.canvas = offscreenCanvas;
      if (fireBox) {
        slot.fireBox.x = fireBox.x;
        slot.fireBox.y = fireBox.y;
        slot.fireBox.w = fireBox.w;
        slot.fireBox.h = fireBox.h;
        frame.fireBox = slot.fireBox;
      } else {
        frame.fireBox = null;
      }
      if (decoyBox) {
        slot.decoyBox.x = decoyBox.x;
        slot.decoyBox.y = decoyBox.y;
        slot.decoyBox.w = decoyBox.w;
        slot.decoyBox.h = decoyBox.h;
        frame.decoyBox = slot.decoyBox;
      } else {
        frame.decoyBox = null;
      }
      if (steamBox) {
        slot.steamBox.x = steamBox.x;
        slot.steamBox.y = steamBox.y;
        slot.steamBox.w = steamBox.w;
        slot.steamBox.h = steamBox.h;
        frame.steamBox = slot.steamBox;
      } else {
        frame.steamBox = null;
      }
      if (panPoint) {
        slot.panPoint.x = panPoint.x;
        slot.panPoint.y = panPoint.y;
        frame.panPoint = slot.panPoint;
      } else {
        frame.panPoint = null;
      }
      if (hasLastPeakPoint) {
        slot.peakPoint.x = lastPeakPointScratch.x;
        slot.peakPoint.y = lastPeakPointScratch.y;
        frame.peakPoint = slot.peakPoint;
      } else {
        frame.peakPoint = null;
      }
      frame.peakTempC = lastPeakTempC;
      frame.thermalPalette = hasCompletedReadback ? committedPalette : activePalette;
      frame.ready = hasCompletedReadback;
      frame.hasPixels = hasCompletedReadback;
      frame.frameVersion = frameVersion;
      frame.kitchenState = resolvedKitchenState;
      frame.deployProgress = resolvedDeployProgress;
      frame.armAngleDeg = resolvedArmAngleDeg;
      frame.fireIntensity = resolvedFireIntensity;
      frame.isFireActive = isFireActive;
      frame.isExtinguished = isExtinguished;
      frame.sampleTempAt = sampleTempAt;

      lastFrame = frame;
      return lastFrame;
    },

    renderToCanvas(
      renderer: THREE.WebGLRenderer,
      scene: THREE.Scene,
      targetCanvas: HTMLCanvasElement,
      filter: RobotEyeFilter,
      active = true,
      isFireActive = true,
    ): void {
      if (disposed || active === false || rig.active === false || isDocumentHidden()) {
        return;
      }
      renderIntoCanvas(renderer, scene, targetCanvas, filter, isFireActive);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      isActive = false;
      shadersPrewarmed = false;
      prewarmInFlight = null;
      hasPendingDeferredRefresh = false;
      deferredRefreshReq.renderer = null as unknown as THREE.WebGLRenderer;
      deferredRefreshReq.targetCanvas = null as unknown as HTMLCanvasElement;
      cancelDeferredRefreshRaf();
      hasValidSceneRt = false;
      hasCachedPostContext = false;
      if (cancelPendingPrewarmWait) {
        const cancel = cancelPendingPrewarmWait;
        cancelPendingPrewarmWait = null;
        cancel();
      }
      activeReadToken++;
      readGeneration++;
      asyncReadInFlight = false;
      asyncReadStartedAt = 0;
      if (typeof window !== "undefined") {
        window.removeEventListener("resize", handleViewportResize);
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      camera.removeFromParent();
      postScene.remove(postQuad);
      sceneRenderTarget.dispose();
      heatRenderTargetA.dispose();
      heatRenderTargetB.dispose();
      outputRenderTarget.dispose();
      ironbowTexture.dispose();
      whiteHotTexture.dispose();
      arcticTexture.dispose();
      quadGeometry.dispose();
      heatMaterial.uniforms.uSceneTex.value = null;
      blurMaterial.uniforms.uSource.value = null;
      rgbMaterial.uniforms.uSceneTex.value = null;
      rgbMaterial.uniforms.uHeatMap.value = null;
      thermalMaterial.uniforms.uSceneTex.value = null;
      thermalMaterial.uniforms.uHeatMap.value = null;
      thermalMaterial.uniforms.uPaletteLut.value = null;
      bboxMaterial.uniforms.uSceneTex.value = null;
      bboxMaterial.uniforms.uHeatMap.value = null;
      heatMaterial.dispose();
      blurMaterial.dispose();
      rgbMaterial.dispose();
      thermalMaterial.dispose();
      bboxMaterial.dispose();
      if (offscreenCanvas) {
        offscreenCanvas.width = 0;
        offscreenCanvas.height = 0;
      }
      const emptyU8 = new Uint8Array(0);
      const emptyU32 = new Uint32Array(0);
      asyncReadBuffer = emptyU8;
      asyncReadBuffer32 = emptyU32;
      heatBuffer = new Float32Array(0);
      for (let i = 0; i < asyncReadSlots.length; i++) {
        asyncReadSlots[i].gl = null;
        asyncReadSlots[i].meta.buffer = emptyU8;
        asyncReadSlots[i].meta.buffer32 = emptyU32;
        asyncReadSlots[i].meta.targetCanvas = null as unknown as HTMLCanvasElement;
      }
      cachedCanvas = null;
      cachedCtx = null;
      cachedImageData = null;
      cachedOut32 = null;
      trackedArmScene = null;
      cachedArmShoulder = null;
      lastCanvas = null;
      hasTrackedSceneEnv = false;
      lastSceneEnvironment = null;
      lastSceneEnvironmentVersion = -1;
      lastFrame = null;
      hasLastPeakPoint = false;
      lastPeakTempC = 24;
      hasSmoothedPeakPoint = false;
      lastThermalStateKey = -1;
      currentThermalStateKey = -1;
      lastFilter = null;
      lastPalette = null;
      lastFireActive = null;
      lastExtinguished = null;
      lastFireIntensity = -1;
      lastPostSmotherAgeSec = -1;
      extinguishedSinceMs = null;
      lastAnchorMask = -1;
      hasFullHeatField = false;
      hasCompletedReadback = false;
      lastRenderStartedAsyncRead = false;
    },
  };

  return rig;
}
