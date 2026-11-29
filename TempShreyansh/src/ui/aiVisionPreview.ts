import "../styles/phone-vision.css";
import type {
  Box2D,
  KitchenVisionState,
  RobotEyeFrame,
  ThermalPalette,
  ThermalSample,
} from "../scene/robotEyeCam";

export type { KitchenVisionState, ThermalPalette } from "../scene/robotEyeCam";
export type VisionMode = "rgb" | "thermal" | "bbox";
export type VisionScenario = "fire" | "clear" | "decoy_plate" | "steam_plume";
type KitchenPhase = "none" | KitchenVisionState;

// Unified radiometric calibration targets (°C) matching robotEyeCam.ts
// Kept local so dynamic import("./ui/aiVisionPreview") has zero runtime Three.js dependencies.
const ACTIVE_FIRE_TEMP_C = 482;
const STEAM_PLUME_TEMP_C = 95;
const AMBIENT_BASELINE_TEMP_C = 27;
const SMOTHERED_RESIDUAL_TEMP_C = 68;
const THERMAL_AMBIENT_REF_C = AMBIENT_BASELINE_TEMP_C;
const THERMAL_SCALE_MIN_C = AMBIENT_BASELINE_TEMP_C;
const THERMAL_SCALE_MAX_C = ACTIVE_FIRE_TEMP_C;
const THERMAL_SCALE_SPAN_C = THERMAL_SCALE_MAX_C - THERMAL_SCALE_MIN_C;

type LiveEyeSource = HTMLCanvasElement | OffscreenCanvas | ImageBitmap;

type ExtendedRobotEyeFrame = RobotEyeFrame & {
  ready?: boolean;
  hasPixels?: boolean;
  source?: LiveEyeSource | null;
};

export interface AIVisionPreviewOptions {
  onToggleFire?: (fireActive: boolean) => void;
  onScenarioChange?: (scenario: VisionScenario) => void;
  onModeChange?: (mode: VisionMode) => void;
  onThermalPaletteChange?: (palette: ThermalPalette) => void;
  onLivePeakTempChange?: (tempC: number, extinguished: boolean) => void;
  sampleEyeTempAt?: (hudX: number, hudY: number) => ThermalSample | null;
  getLiveEyeCanvas?: () => LiveEyeSource | null;
  getLiveEyeFrame?: () => RobotEyeFrame | null;
  onToggleRoverPov?: (enabled: boolean) => void;
}

type SensitivityLevel = "low" | "medium" | "high";
type StationKind = "grill" | "fryers" | "counter";

export interface AIVisionController {
  setFireState: (
    fireActive: boolean,
    confidence: number,
    standoffCm: number,
    inferenceMs: number,
    extinguished?: boolean,
    kitchenState?: KitchenVisionState | "clear" | "idle" | null,
    deployProgress?: number,
  ) => void;
  setKitchenState?: (
    kitchenState: KitchenVisionState | "clear" | "idle" | null,
    deployProgress?: number,
  ) => void;
  setZone: (zoneLabel: string, zoneId?: string) => void;
  setMode: (mode: VisionMode) => void;
  setThermalPalette: (palette: ThermalPalette) => void;
  setScenario: (scenario: VisionScenario) => void;
  setSensitivity: (level: "low" | "medium" | "high") => void;
  setRoverPovActive: (active: boolean) => void;
  setVisible: (visible: boolean) => void;
  setLivePeakTempC?: (tempC: number, extinguished: boolean) => void;
  notifyEyeFrameReady?: () => void;
  dispose: () => void;
}

interface VisionState {
  fireActive: boolean;
  extinguished: boolean;
  confidence: number;
  lastFireConfidence: number;
  standoffCm: number;
  inferenceMs: number;
  zoneLabel: string;
  zoneId: string;
  stationKind: StationKind;
  mode: VisionMode;
  thermalPalette: ThermalPalette;
  scenario: VisionScenario;
  sensitivity: SensitivityLevel;
  kitchenState: KitchenPhase;
  deployProgress: number;
  armAngleDeg: number;
}

interface ThermalPinPoint extends Point2D {
  placedAtSec: number;
}

interface ThermalProbeFeedback {
  text: string;
  tone: "limit" | "clear";
  alpha: number;
}

interface ThermalProbeRenderContext {
  hover: Point2D | null;
  isKeyboard?: boolean;
  pins: readonly ThermalPinPoint[];
  peakTempC: number;
  timeSec: number;
  isStatic: boolean;
  sampleTempC: (hudX: number, hudY: number) => number;
  feedback?: ThermalProbeFeedback | null;
}

interface ThermalPaletteMeta {
  osdBadge: string;
  scaleStops: ReadonlyArray<readonly [number, string]>;
  topLimitColor: string;
  bottomLimitColor: string;
  fireCaretColor: string;
  steamCaretColor: string;
  decoyCaretColor: string;
  clearCaretColor: string;
  wallStops: readonly [string, string, string];
  hoodFill: string;
  hoodHighlight: string;
  deckStops: readonly [string, string, string, string];
  gridStroke: string;
  seamStroke: string;
  fireGlowRgb: readonly [string, string, string];
  steamGlowRgb: readonly [string, string];
  residGlowRgb: readonly [string, string];
  grateHot: readonly [string, string, string];
  grateWarm: readonly [string, string];
  grateCool: readonly [string, string];
  grateStroke: readonly [string, string, string];
  grateBar: readonly [string, string, string];
  panSkirtHot: readonly [string, string, string, string, string];
  panSkirtExt: readonly [string, string, string];
  panSkirtCool: readonly [string, string, string];
  panRim: readonly [string, string, string];
  basinHot: readonly [string, string, string, string];
  basinExt: readonly [string, string];
  basinCool: readonly [string, string];
  handleHot: readonly [string, string, string, string];
  handleExt: readonly [string, string, string];
  handleCool: readonly [string, string];
  flameBloomRgb: readonly [string, string, string];
  flameOuter: readonly [string, string, string, string];
  flameMid: readonly [string, string, string];
  flameCore: readonly [string, string, string];
  emberRgb: string;
  potHandleStroke: string;
  potBodyStops: readonly [string, string, string, string, string];
  potRim: string;
  waterStops: readonly [string, string, string];
  steamPuffRgb: readonly [string, string, string];
  fryerHot: readonly [string, string, string];
  fryerExt: readonly [string, string];
  fryerCool: readonly [string, string];
  fryerRim: readonly [string, string, string];
  decoyStops: readonly [string, string, string];
  decoyWell: string;
  blanketStops: readonly [string, string, string];
  blanketStroke: string;
}

const THERMAL_PALETTE_LABELS: Record<ThermalPalette, string> = {
  ironbow: "Ironbow",
  white_hot: "White hot",
  arctic: "Arctic",
};

const THERMAL_PALETTE_META: Record<ThermalPalette, ThermalPaletteMeta> = {
  ironbow: {
    osdBadge: "FLIR Ironbow",
    scaleStops: [
      [0, "#fffef8"],
      [0.06, "#fff6b8"],
      [0.15, "#ffd83e"],
      [0.27, "#fa8610"],
      [0.4, "#e43e2a"],
      [0.54, "#b61e72"],
      [0.68, "#661086"],
      [0.82, "#240a68"],
      [0.93, "#0c0838"],
      [1, "#02030e"],
    ],
    topLimitColor: "#fff8d6",
    bottomLimitColor: "#93c5fd",
    fireCaretColor: "#fff8c4",
    steamCaretColor: "#d946ef",
    decoyCaretColor: "#38bdf8",
    clearCaretColor: "#34d399",
    wallStops: ["#050419", "#0b082c", "#120c3b"],
    hoodFill: "#080624",
    hoodHighlight: "rgba(116, 108, 224, 0.18)",
    deckStops: ["#0e0a34", "#140e44", "#0f0b36", "#07051e"],
    gridStroke: "rgba(96, 86, 196, 0.12)",
    seamStroke: "rgba(128, 116, 232, 0.18)",
    fireGlowRgb: ["218, 52, 112", "122, 24, 134", "48, 15, 98"],
    steamGlowRgb: ["147, 51, 234", "88, 28, 135"],
    residGlowRgb: ["136, 28, 132", "62, 18, 108"],
    grateHot: ["rgba(196, 42, 114, 0.72)", "rgba(124, 24, 128, 0.56)", "rgba(58, 16, 102, 0.45)"],
    grateWarm: ["rgba(104, 24, 120, 0.58)", "rgba(32, 14, 80, 0.45)"],
    grateCool: ["rgba(36, 20, 92, 0.55)", "rgba(16, 12, 56, 0.45)"],
    grateStroke: ["#a8257e", "#5d1d82", "#251c66"],
    grateBar: ["#c9347c", "#6b2188", "#2c2274"],
    panSkirtHot: ["#8f1f80", "#dc4254", "#f07224", "#c22f70", "#7b1d7c"],
    panSkirtExt: ["#461775", "#832280", "#3d156d"],
    panSkirtCool: ["#19134d", "#282075", "#161046"],
    panRim: ["#eb5c34", "#8e257f", "#2b237a"],
    basinHot: ["#fff4b8", "#ffa822", "#e0463c", "#a6247b"],
    basinExt: ["#9b277e", "#4b1774"],
    basinCool: ["#241d6e", "#141046"],
    handleHot: ["#e24d4c", "#a1247d", "#451573", "#1b1454"],
    handleExt: ["#751f82", "#3a156e", "#18124c"],
    handleCool: ["#241b6a", "#140f44"],
    flameBloomRgb: ["255, 210, 92", "232, 68, 72", "128, 22, 130"],
    flameOuter: ["rgba(202, 38, 118, 0.9)", "rgba(238, 76, 48, 0.92)", "rgba(255, 146, 28, 0.7)", "rgba(255, 192, 64, 0.08)"],
    flameMid: ["rgba(255, 142, 24, 0.96)", "rgba(255, 214, 68, 0.96)", "rgba(255, 246, 178, 0.25)"],
    flameCore: ["rgba(255, 255, 255, 0.99)", "rgba(255, 250, 206, 0.95)", "rgba(255, 214, 92, 0.12)"],
    emberRgb: "255, 244, 184",
    potHandleStroke: "#3b1d7a",
    potBodyStops: ["#3b1670", "#7e229a", "#a832a8", "#6a1c8c", "#321462"],
    potRim: "#9d2fa6",
    waterStops: ["#d946ef", "#9333ea", "#581c87"],
    steamPuffRgb: ["217, 70, 239", "147, 51, 234", "76, 29, 149"],
    fryerHot: ["#ffa822", "#d93d5a", "#6b1b7e"],
    fryerExt: ["#832280", "#2f146a"],
    fryerCool: ["#2b1d70", "#141046"],
    fryerRim: ["#ffd470", "#9d32a0", "#443898"],
    decoyStops: ["#1d185e", "#28227a", "#141046"],
    decoyWell: "#16114d",
    blanketStops: ["#4a1b7c", "#2b1566", "#19114a"],
    blanketStroke: "rgba(167, 139, 250, 0.45)",
  },
  white_hot: {
    osdBadge: "FLIR White hot",
    scaleStops: [
      [0, "#ffffff"],
      [0.08, "#f8f9fb"],
      [0.18, "#eaecef"],
      [0.34, "#bcbfc4"],
      [0.5, "#8a8e94"],
      [0.64, "#666a72"],
      [0.78, "#2c3037"],
      [0.9, "#121419"],
      [1, "#000000"],
    ],
    topLimitColor: "#ffffff",
    bottomLimitColor: "#94a3b8",
    fireCaretColor: "#ffffff",
    steamCaretColor: "#cbd5e1",
    decoyCaretColor: "#94a3b8",
    clearCaretColor: "#34d399",
    wallStops: ["#040507", "#0b0c10", "#13151a"],
    hoodFill: "#07080b",
    hoodHighlight: "rgba(180, 186, 196, 0.14)",
    deckStops: ["#0f1116", "#171a21", "#111318", "#060709"],
    gridStroke: "rgba(148, 156, 168, 0.11)",
    seamStroke: "rgba(186, 194, 204, 0.16)",
    fireGlowRgb: ["214, 218, 224", "134, 138, 146", "68, 72, 78"],
    steamGlowRgb: ["162, 166, 174", "96, 100, 108"],
    residGlowRgb: ["132, 136, 144", "68, 72, 78"],
    grateHot: ["rgba(188, 192, 198, 0.68)", "rgba(128, 132, 140, 0.52)", "rgba(62, 66, 72, 0.42)"],
    grateWarm: ["rgba(116, 120, 128, 0.52)", "rgba(44, 48, 54, 0.42)"],
    grateCool: ["rgba(46, 50, 56, 0.52)", "rgba(22, 24, 28, 0.42)"],
    grateStroke: ["#b4b8c0", "#6c7078", "#2d3036"],
    grateBar: ["#ced2d8", "#7c8088", "#383c42"],
    panSkirtHot: ["#8c9098", "#c8ccd2", "#e6e8ec", "#b4b8c0", "#7c8088"],
    panSkirtExt: ["#52565e", "#8e929a", "#464a52"],
    panSkirtCool: ["#202329", "#343840", "#1a1c21"],
    panRim: ["#e2e4e8", "#9498a0", "#3a3e46"],
    basinHot: ["#ffffff", "#e4e6ea", "#b8bcc4", "#868a92"],
    basinExt: ["#a0a4ac", "#565a62"],
    basinCool: ["#30343c", "#1b1d22"],
    handleHot: ["#d4d8de", "#9c9fa8", "#50545c", "#24272d"],
    handleExt: ["#82868e", "#464a52", "#202328"],
    handleCool: ["#30343c", "#181a1f"],
    flameBloomRgb: ["255, 255, 255", "202, 206, 212", "112, 116, 124"],
    flameOuter: ["rgba(184, 188, 194, 0.88)", "rgba(222, 224, 228, 0.9)", "rgba(242, 244, 246, 0.72)", "rgba(255, 255, 255, 0.1)"],
    flameMid: ["rgba(236, 238, 242, 0.95)", "rgba(248, 249, 251, 0.96)", "rgba(255, 255, 255, 0.28)"],
    flameCore: ["rgba(255, 255, 255, 0.99)", "rgba(255, 255, 255, 0.95)", "rgba(240, 242, 245, 0.14)"],
    emberRgb: "248, 250, 252",
    potHandleStroke: "#4b4f58",
    potBodyStops: ["#4a4e56", "#8c9098", "#b2b6be", "#787c84", "#3d4048"],
    potRim: "#adb2ba",
    waterStops: ["#dce0e6", "#9fa4ac", "#646870"],
    steamPuffRgb: ["214, 218, 224", "150, 154, 162", "84, 88, 96"],
    fryerHot: ["#eef0f4", "#b8bcc4", "#6e727a"],
    fryerExt: ["#8e929a", "#3e424a"],
    fryerCool: ["#343840", "#1a1c22"],
    fryerRim: ["#ffffff", "#a4a8b0", "#4f535b"],
    decoyStops: ["#23262c", "#343840", "#181a20"],
    decoyWell: "#1b1d23",
    blanketStops: ["#62666e", "#3c4048", "#22252b"],
    blanketStroke: "rgba(203, 213, 225, 0.45)",
  },
  arctic: {
    osdBadge: "FLIR Arctic",
    scaleStops: [
      [0, "#e41830"],
      [0.09, "#f8601a"],
      [0.2, "#ffc036"],
      [0.3, "#fce898"],
      [0.38, "#d6f6ff"],
      [0.52, "#48ccf0"],
      [0.66, "#1a94d0"],
      [0.8, "#0e4086"],
      [0.91, "#081e54"],
      [1, "#03081a"],
    ],
    topLimitColor: "#fda4af",
    bottomLimitColor: "#7dd3fc",
    fireCaretColor: "#fb7185",
    steamCaretColor: "#38bdf8",
    decoyCaretColor: "#60a5fa",
    clearCaretColor: "#34d399",
    wallStops: ["#030816", "#071535", "#0b2352"],
    hoodFill: "#040d24",
    hoodHighlight: "rgba(56, 194, 232, 0.2)",
    deckStops: ["#081a3e", "#0c275a", "#091e46", "#040c20"],
    gridStroke: "rgba(56, 189, 248, 0.13)",
    seamStroke: "rgba(103, 232, 249, 0.2)",
    fireGlowRgb: ["56, 194, 232", "20, 102, 168", "11, 36, 92"],
    steamGlowRgb: ["56, 194, 232", "20, 102, 168"],
    residGlowRgb: ["46, 166, 212", "18, 86, 148"],
    grateHot: ["rgba(168, 232, 250, 0.72)", "rgba(56, 194, 232, 0.56)", "rgba(20, 102, 168, 0.45)"],
    grateWarm: ["rgba(56, 194, 232, 0.56)", "rgba(16, 74, 134, 0.44)"],
    grateCool: ["rgba(18, 68, 128, 0.54)", "rgba(10, 30, 74, 0.44)"],
    grateStroke: ["#67e8f9", "#22a6d6", "#144b8a"],
    grateBar: ["#bae6fd", "#38bdf8", "#1a5ea2"],
    panSkirtHot: ["#22a8d8", "#9be7fa", "#ffd45c", "#5ad2ef", "#1b8ec2"],
    panSkirtExt: ["#1466a8", "#38c2e8", "#104c8c"],
    panSkirtCool: ["#0b265e", "#14488a", "#081c48"],
    panRim: ["#ffd45c", "#52d0ef", "#175498"],
    basinHot: ["#dc1c36", "#f56e20", "#ffd45c", "#dcf6ff"],
    basinExt: ["#5ad2ef", "#1466a8"],
    basinCool: ["#123e7a", "#091d48"],
    handleHot: ["#a8eafc", "#38c2e8", "#1466a8", "#0b245c"],
    handleExt: ["#38c2e8", "#1466a8", "#0b245c"],
    handleCool: ["#144684", "#091d48"],
    flameBloomRgb: ["255, 212, 92", "245, 110, 32", "56, 194, 232"],
    flameOuter: ["rgba(196, 242, 255, 0.88)", "rgba(255, 212, 92, 0.92)", "rgba(245, 110, 32, 0.76)", "rgba(220, 28, 54, 0.14)"],
    flameMid: ["rgba(255, 198, 64, 0.96)", "rgba(245, 102, 34, 0.96)", "rgba(220, 28, 54, 0.32)"],
    flameCore: ["rgba(220, 28, 54, 0.98)", "rgba(245, 88, 36, 0.95)", "rgba(255, 196, 72, 0.18)"],
    emberRgb: "255, 212, 112",
    potHandleStroke: "#145698",
    potBodyStops: ["#0f4282", "#1e88c4", "#38c2e8", "#1876b4", "#0c346e"],
    potRim: "#56d0f0",
    waterStops: ["#dcf6ff", "#56d0f0", "#1876b4"],
    steamPuffRgb: ["186, 242, 255", "56, 194, 232", "20, 102, 168"],
    fryerHot: ["#ffd45c", "#9be7fa", "#1876b4"],
    fryerExt: ["#38c2e8", "#104c8c"],
    fryerCool: ["#14488a", "#091d48"],
    fryerRim: ["#dcf6ff", "#56d0f0", "#1c66a8"],
    decoyStops: ["#0c2862", "#144488", "#081a44"],
    decoyWell: "#0a2052",
    blanketStops: ["#1e7cb8", "#124c8c", "#0a245a"],
    blanketStroke: "rgba(103, 232, 249, 0.48)",
  },
};

const THERMAL_PIN_COLORS: readonly string[] = ["#38bdf8", "#c084fc", "#34d399", "#fbbf24"];

function normalizeThermalPalette(raw?: string | null): ThermalPalette {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "white_hot" || v === "white-hot" || v === "whitehot") return "white_hot";
  if (v === "arctic") return "arctic";
  return "ironbow";
}

function normalizeKitchenPhase(raw?: string | null): KitchenPhase | null {
  if (!raw) {
    return null;
  }
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!key) {
    return null;
  }
  if (key === "approach" || key === "approaching" || key === "reveal" || key === "enter") {
    return "approach";
  }
  if (
    key === "fire_alert" ||
    key === "fire" ||
    key === "alert" ||
    key === "detect" ||
    key === "detected" ||
    key === "fire_detected"
  ) {
    return "fire_alert";
  }
  if (
    key === "arm_deploying" ||
    key === "deploying" ||
    key === "deploy" ||
    key === "arm_deploy" ||
    key === "180_arm_deploying"
  ) {
    return "arm_deploying";
  }
  if (
    key === "fire_smothered" ||
    key === "smothered" ||
    key === "smother" ||
    key === "extinguished" ||
    key === "cooling"
  ) {
    return "fire_smothered";
  }
  if (key === "clear" || key === "idle" || key === "patrol" || key === "none") {
    return "none";
  }
  return null;
}

function drawDeployingArmFallback(
  ctx: CanvasRenderingContext2D,
  deployProgress: number,
  mode: VisionMode,
  pal?: ThermalPaletteMeta,
): void {
  const p = clamp(deployProgress > 0.02 ? deployProgress : 0.56, 0.05, 1);
  // Single straight 180° aluminum arm bar descending from top horizon toward skillet rim
  const barY = 34 + p * (PAN_CY - 44);
  const blanketTopY = Math.max(24, barY - 10);
  const blanketBotY = Math.min(PAN_CY + 24, barY + 26 + p * 18);
  const halfW = 46 + p * 18;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(PAN_CX - halfW * 0.88, blanketTopY);
  ctx.lineTo(PAN_CX + halfW * 0.88, blanketTopY);
  ctx.quadraticCurveTo(
    PAN_CX + halfW,
    (blanketTopY + blanketBotY) * 0.55,
    PAN_CX + halfW * 0.92,
    blanketBotY,
  );
  ctx.quadraticCurveTo(PAN_CX, blanketBotY + 9, PAN_CX - halfW * 0.92, blanketBotY);
  ctx.quadraticCurveTo(
    PAN_CX - halfW,
    (blanketTopY + blanketBotY) * 0.55,
    PAN_CX - halfW * 0.88,
    blanketTopY,
  );
  ctx.closePath();

  if (mode === "thermal" && pal) {
    const bGrad = ctx.createLinearGradient(0, blanketTopY, 0, blanketBotY);
    bGrad.addColorStop(0, pal.blanketStops[2]);
    bGrad.addColorStop(0.55, pal.blanketStops[1]);
    bGrad.addColorStop(1, pal.blanketStops[0]);
    ctx.globalAlpha = 0.84;
    ctx.fillStyle = bGrad;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.blanketStroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else if (mode === "bbox") {
    ctx.fillStyle = "rgba(251, 146, 60, 0.14)";
    ctx.fill();
    ctx.setLineDash([3, 2.5]);
    ctx.strokeStyle = "rgba(251, 146, 60, 0.78)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    const clothGrad = ctx.createLinearGradient(
      PAN_CX - halfW,
      blanketTopY,
      PAN_CX + halfW,
      blanketBotY,
    );
    clothGrad.addColorStop(0, "rgba(196, 190, 180, 0.92)");
    clothGrad.addColorStop(0.5, "rgba(226, 220, 210, 0.95)");
    clothGrad.addColorStop(1, "rgba(148, 142, 132, 0.9)");
    ctx.fillStyle = clothGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 250, 240, 0.42)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.strokeStyle = mode === "bbox" ? "rgba(253, 186, 116, 0.92)" : "#d4d4d8";
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(PAN_CX - halfW * 0.9, blanketTopY);
  ctx.lineTo(PAN_CX + halfW * 0.9, blanketTopY);
  ctx.moveTo(PAN_CX, Math.max(18, blanketTopY - 22));
  ctx.lineTo(PAN_CX, blanketTopY);
  ctx.stroke();
  ctx.restore();
}

interface SteamSeed {
  phase: number;
  speed: number;
  xOffset: number;
  swayAmp: number;
  swayFreq: number;
  baseRadius: number;
  growRadius: number;
}

interface SensitivityMeta {
  osdLabel: string;
  thresholdPct: number;
  thermalThresholdC: number;
  boxMargin: number;
  accent: string;
  border: string;
  dot: string;
}

const AUTONOMOUS_DEPLOY_THRESHOLD_PCT = 80;
const AUTONOMOUS_DEPLOY_THRESHOLD_LABEL =
  "Autonomous deploy threshold: >80% confidence";

const SENSITIVITY_META: Record<SensitivityLevel, SensitivityMeta> = {
  low: {
    osdLabel: "SENS: LOW",
    thresholdPct: AUTONOMOUS_DEPLOY_THRESHOLD_PCT,
    thermalThresholdC: 220,
    boxMargin: -2.5,
    accent: "#93c5fd",
    border: "rgba(147, 197, 253, 0.45)",
    dot: "#60a5fa",
  },
  medium: {
    osdLabel: "SENS: MEDIUM",
    thresholdPct: AUTONOMOUS_DEPLOY_THRESHOLD_PCT,
    thermalThresholdC: 180,
    boxMargin: 0,
    accent: "#e2e8f0",
    border: "rgba(226, 232, 240, 0.34)",
    dot: "#94a3b8",
  },
  high: {
    osdLabel: "SENS: HIGH",
    thresholdPct: AUTONOMOUS_DEPLOY_THRESHOLD_PCT,
    thermalThresholdC: 150,
    boxMargin: 3,
    accent: "#fde68a",
    border: "rgba(251, 191, 36, 0.56)",
    dot: "#fbbf24",
  },
};

interface Point2D {
  x: number;
  y: number;
}

interface FlameDynamics {
  flicker: number;
  w1: number;
  w2: number;
  w3: number;
  hPulse: number;
  bx: number;
  by: number;
  bw: number;
  bh: number;
  dispX: number;
  dispY: number;
  dispW: number;
  dispH: number;
  areaCm2: number;
}

interface EmberSeed {
  phase: number;
  speed: number;
  xOffset: number;
  swayAmp: number;
  swayFreq: number;
  radius: number;
}

const VIRTUAL_W = 384;
const VIRTUAL_H = 216;
const THERMAL_RAIL_X = 307;
const THERMAL_RAIL_W = 67;
const THERMAL_RAIL_RIGHT = THERMAL_RAIL_X + THERMAL_RAIL_W; // 374 (flush with clock & bottom OSD)
const THERMAL_CONTENT_MAX_X = THERMAL_RAIL_X - 3; // 304 (strict clearance left of scale rail)
const THERMAL_RAIL_TOP = 45;
const THERMAL_BAR_X = 363;
const THERMAL_BAR_Y = 59; // THERMAL_BAR_Y - 14 === 45 (THERMAL_RAIL_TOP)
const THERMAL_BAR_W = 7;
const THERMAL_BAR_H = 114;
const THERMAL_PIN_REMOVE_RADIUS = 10;
const THERMAL_PIN_KEYBOARD_REMOVE_RADIUS = 6;
const THERMAL_PIN_TOUCH_REMOVE_RADIUS = 15;
const MAX_THERMAL_PINS = 4;
const THERMAL_MINOR_TICKS: readonly number[] = [415, 300, 200, 120, 68];
const THERMAL_MAJOR_TICKS: readonly number[] = [350, 250, 150, 95];
const BACKING_SCALE = 2;
const BACKING_W = VIRTUAL_W * BACKING_SCALE; // 768
const BACKING_H = VIRTUAL_H * BACKING_SCALE; // 432
const TARGET_FPS = 30;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const HOVER_FRAME_INTERVAL_MS = 1000 / 60;

const PAN_CX = 190;
const PAN_CY = 143;
const PAN_RX = 56;
const PAN_RY = 17.5;

const PLATE_CX = 44;
const PLATE_CY = 160;
const PLATE_RX = 22;
const PLATE_RY = 9;

const DECOY_PLATE_CX = 92;
const DECOY_PLATE_CY = 154;
const DECOY_PLATE_RX = 32;
const DECOY_PLATE_RY = 13.5;

const DECOY_CONFIDENCE = 2.1;
const STEAM_CONFIDENCE = 4.8;

const BASE_BOX_X = 142;
const BASE_BOX_Y = 78;
const BASE_BOX_W = 96;
const BASE_BOX_H = 104;
const BASE_AREA_CM2 = 14.2;

const DEFAULT_ZONE_LABEL = "GRILL PAN #2";
// Self-hosted IBM Plex Mono strictly scoped to the simulated camera feed HUD (SPEC §3.3)
const MONO_FONT = '"IBM Plex Mono", ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace';

// Quiet industrial optical-instrument HUD tokens (neutral deep obsidian backing prevents washout over 482°C white-hot flames)
const HUD_BACKING_HEAVY = "rgba(4, 6, 11, 0.96)";
const HUD_BORDER_SUBTLE = "rgba(255, 255, 255, 0.18)";
const HUD_CASING_DARK = "rgba(4, 6, 11, 0.94)";
const HUD_INK = "#F3F4F6";
const HUD_INK_MUTED = "#B8C0CC";
const FLAME_ACCENT = "#FF6A1A";
const REDUCED_MOTION_FRAME_INTERVAL_MS = 500;

const STEAM_SEEDS: readonly SteamSeed[] = [
  { phase: 0.02, speed: 0.34, xOffset: -18, swayAmp: 6.5, swayFreq: 2.3, baseRadius: 11, growRadius: 14 },
  { phase: 0.14, speed: 0.29, xOffset: -4, swayAmp: 5.5, swayFreq: 2.9, baseRadius: 13, growRadius: 17 },
  { phase: 0.27, speed: 0.36, xOffset: 12, swayAmp: 7.0, swayFreq: 2.1, baseRadius: 12, growRadius: 15 },
  { phase: 0.39, speed: 0.31, xOffset: -12, swayAmp: 6.0, swayFreq: 3.2, baseRadius: 14, growRadius: 16 },
  { phase: 0.51, speed: 0.33, xOffset: 4, swayAmp: 5.0, swayFreq: 2.6, baseRadius: 15, growRadius: 18 },
  { phase: 0.64, speed: 0.28, xOffset: 19, swayAmp: 6.2, swayFreq: 2.4, baseRadius: 10, growRadius: 14 },
  { phase: 0.77, speed: 0.35, xOffset: -20, swayAmp: 5.8, swayFreq: 2.8, baseRadius: 11, growRadius: 15 },
  { phase: 0.89, speed: 0.32, xOffset: 8, swayAmp: 6.4, swayFreq: 3.0, baseRadius: 13, growRadius: 16 },
];

const EMBER_SEEDS: readonly EmberSeed[] = [
  { phase: 0.04, speed: 0.62, xOffset: -18, swayAmp: 5.5, swayFreq: 4.1, radius: 1.4 },
  { phase: 0.17, speed: 0.78, xOffset: -9, swayAmp: 4.2, swayFreq: 5.3, radius: 1.1 },
  { phase: 0.29, speed: 0.55, xOffset: 4, swayAmp: 6.0, swayFreq: 3.7, radius: 1.5 },
  { phase: 0.41, speed: 0.84, xOffset: 14, swayAmp: 3.8, swayFreq: 6.0, radius: 1.0 },
  { phase: 0.53, speed: 0.68, xOffset: -3, swayAmp: 5.0, swayFreq: 4.6, radius: 1.3 },
  { phase: 0.66, speed: 0.73, xOffset: 21, swayAmp: 4.6, swayFreq: 5.1, radius: 1.1 },
  { phase: 0.78, speed: 0.59, xOffset: -23, swayAmp: 4.9, swayFreq: 4.3, radius: 1.2 },
  { phase: 0.89, speed: 0.81, xOffset: 10, swayAmp: 3.5, swayFreq: 5.8, radius: 1.0 },
  { phase: 0.11, speed: 0.65, xOffset: -13, swayAmp: 5.2, swayFreq: 4.9, radius: 1.2 },
  { phase: 0.47, speed: 0.75, xOffset: 1, swayAmp: 4.4, swayFreq: 5.5, radius: 1.3 },
];

const BRUSH_STREAKS: readonly { y: number; x0: number; x1: number; alpha: number }[] = [
  { y: 114, x0: 18, x1: 356, alpha: 0.045 },
  { y: 121, x0: 6, x1: 374, alpha: 0.03 },
  { y: 129, x0: 28, x1: 360, alpha: 0.04 },
  { y: 138, x0: 10, x1: 378, alpha: 0.03 },
  { y: 148, x0: 4, x1: 368, alpha: 0.038 },
  { y: 159, x0: 22, x1: 380, alpha: 0.045 },
  { y: 169, x0: 8, x1: 372, alpha: 0.032 },
  { y: 179, x0: 14, x1: 366, alpha: 0.048 },
  { y: 188, x0: 4, x1: 380, alpha: 0.038 },
  { y: 202, x0: 12, x1: 372, alpha: 0.04 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function snapPx(value: number): number {
  return Math.round(value * BACKING_SCALE) / BACKING_SCALE;
}

function snapHairline(value: number): number {
  return (Math.floor(value * BACKING_SCALE) + 0.5) / BACKING_SCALE;
}

function normalizeConfidence(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  const pct = raw <= 1 ? raw * 100 : raw;
  return clamp(pct, 0, 100);
}

function formatMetric(value: number, unit: string): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const isNearInt = Math.abs(safe - Math.round(safe)) < 0.05;
  return `${isNearInt ? Math.round(safe) : safe.toFixed(1)}\u00A0${unit}`;
}

// Single reusable Date + bucket cache so camera OSD clock incurs zero per-frame GC allocations.
const CLOCK_DATE = new Date();
let cachedClockBucket = -1;
let cachedClockTenthsMode = false;
let cachedClockLabel = "00:00:00";

function formatClockCached(nowMs: number, showTenths: boolean): string {
  const bucket = showTenths ? Math.floor(nowMs / 100) : Math.floor(nowMs / 1000);
  if (bucket === cachedClockBucket && showTenths === cachedClockTenthsMode) {
    return cachedClockLabel;
  }
  CLOCK_DATE.setTime(nowMs);
  const hh = String(CLOCK_DATE.getHours()).padStart(2, "0");
  const mm = String(CLOCK_DATE.getMinutes()).padStart(2, "0");
  const ss = String(CLOCK_DATE.getSeconds()).padStart(2, "0");
  cachedClockBucket = bucket;
  cachedClockTenthsMode = showTenths;
  cachedClockLabel = showTenths
    ? `${hh}:${mm}:${ss}.${Math.floor(CLOCK_DATE.getMilliseconds() / 100)}`
    : `${hh}:${mm}:${ss}`;
  return cachedClockLabel;
}

function drawRoundedRect(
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

function drawContrastHudPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  borderColor: string,
  opts?: {
    fillColor?: string;
    borderWidth?: number;
    outerCasingWidth?: number;
  },
): void {
  const fillColor = opts?.fillColor ?? HUD_BACKING_HEAVY;
  const borderWidth = opts?.borderWidth ?? 0.8;
  const outerCasingWidth = opts?.outerCasingWidth ?? 2.6;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.strokeStyle = "rgba(2, 4, 9, 0.94)";
  ctx.lineWidth = outerCasingWidth;
  ctx.stroke();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = borderWidth;
  ctx.stroke();
}

function drawCornerReticles(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
): void {
  const x0 = snapPx(x);
  const y0 = snapPx(y);
  const x1 = snapPx(x + w);
  const y1 = snapPx(y + h);
  const arm = Math.min(len, (x1 - x0) * 0.42, (y1 - y0) * 0.42);
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x0, y0 + arm);
  ctx.lineTo(x0, y0);
  ctx.lineTo(x0 + arm, y0);
  // Top-right
  ctx.moveTo(x1 - arm, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y0 + arm);
  // Bottom-right
  ctx.moveTo(x1, y1 - arm);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - arm, y1);
  // Bottom-left
  ctx.moveTo(x0 + arm, y1);
  ctx.lineTo(x0, y1);
  ctx.lineTo(x0, y1 - arm);
  ctx.stroke();
}

function drawPrecisionReticleBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    bracketColor: string;
    hairlineColor: string;
    fillColor?: string;
    cornerLen?: number;
    dashed?: boolean;
    showMidTicks?: boolean;
  },
): void {
  const x0 = snapHairline(x);
  const y0 = snapHairline(y);
  const x1 = snapHairline(x + w);
  const y1 = snapHairline(y + h);
  const rw = Math.max(2, x1 - x0);
  const rh = Math.max(2, y1 - y0);
  const cornerLen = opts.cornerLen ?? 11;

  ctx.save();
  if (opts.fillColor) {
    ctx.fillStyle = opts.fillColor;
    ctx.fillRect(x0, y0, rw, rh);
  }

  // Razor-sharp 1-physical-pixel hairline perimeter with dark contrast casing
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  if (opts.dashed) {
    ctx.setLineDash([3, 3]);
  }
  ctx.strokeStyle = "rgba(4, 6, 11, 0.72)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x0, y0, rw, rh);

  ctx.strokeStyle = opts.hairlineColor;
  ctx.lineWidth = 0.5;
  ctx.strokeRect(x0, y0, rw, rh);
  if (opts.dashed) {
    ctx.setLineDash([]);
  }

  // Optional optical mid-edge calibration ticks (subtle vernier marks)
  if (opts.showMidTicks !== false && rw >= 34 && rh >= 34) {
    const mx = snapHairline((x0 + x1) * 0.5);
    const my = snapHairline((y0 + y1) * 0.5);
    const tick = 3;
    ctx.beginPath();
    ctx.moveTo(mx, y0);
    ctx.lineTo(mx, y0 + tick);
    ctx.moveTo(mx, y1);
    ctx.lineTo(mx, y1 - tick);
    ctx.moveTo(x0, my);
    ctx.lineTo(x0 + tick, my);
    ctx.moveTo(x1, my);
    ctx.lineTo(x1 - tick, my);
    ctx.strokeStyle = "rgba(4, 6, 11, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = opts.bracketColor;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // High-contrast corner L-brackets (crisp square caps, dark understroke)
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  ctx.strokeStyle = HUD_CASING_DARK;
  ctx.lineWidth = 2.75;
  drawCornerReticles(ctx, x0, y0, rw, rh, cornerLen);
  ctx.strokeStyle = opts.bracketColor;
  ctx.lineWidth = 1.25;
  drawCornerReticles(ctx, x0, y0, rw, rh, cornerLen);
  ctx.restore();
}

function drawFireDetectionBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  t: number,
  isStatic: boolean,
): void {
  const rx = snapPx(x);
  const ry = snapPx(y);
  ctx.save();
  // Dark outer obsidian halo + 96% opaque backing so badge never washes out over bright white-hot or Arctic flames
  drawContrastHudPill(ctx, rx, ry, w, h, 3, FLAME_ACCENT, { borderWidth: 0.85 });

  const dotAlpha = isStatic ? 1 : 0.62 + 0.38 * Math.sin(t * 7.5);
  ctx.fillStyle = `rgba(255, 106, 26, ${dotAlpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(rx + 7.5, ry + h * 0.5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = HUD_INK;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(label, rx + 13.5, ry + h * 0.5 + 0.35);
  ctx.restore();
}

function drawFlameTongue(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  width: number,
  height: number,
  lean: number,
  curl: number,
): void {
  const halfW = width * 0.5;
  const tipX = baseX + lean;
  const tipY = baseY - height;

  ctx.beginPath();
  ctx.moveTo(baseX - halfW, baseY);
  ctx.bezierCurveTo(
    baseX - halfW * 1.18 + curl * 0.3,
    baseY - height * 0.38,
    tipX - halfW * 0.45 - curl * 0.5,
    baseY - height * 0.74,
    tipX,
    tipY,
  );
  ctx.bezierCurveTo(
    tipX + halfW * 0.48 + curl * 0.45,
    baseY - height * 0.72,
    baseX + halfW * 1.15 - curl * 0.25,
    baseY - height * 0.36,
    baseX + halfW,
    baseY,
  );
  ctx.quadraticCurveTo(baseX, baseY + 5, baseX - halfW, baseY);
  ctx.closePath();
  ctx.fill();
}

function formatZoneOsd(raw: string): string {
  const cleaned = raw
    .replace(/\s*[\u00B7\u2022|/]\s*/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  if (!cleaned) {
    return DEFAULT_ZONE_LABEL;
  }
  return cleaned.length > 18 ? `${cleaned.slice(0, 17)}…` : cleaned;
}

function tempToScaleRatio(tempC: number): number {
  return clamp((tempC - THERMAL_SCALE_MIN_C) / THERMAL_SCALE_SPAN_C, 0, 1);
}

function formatThermalDeltaAmbient(tempC: number): string {
  const deltaC = Math.round(tempC) - THERMAL_AMBIENT_REF_C;
  const sign = deltaC >= 0 ? "+" : "-";
  return `${sign}${Math.abs(deltaC)}°C`;
}

function formatThermalDeltaPeak(deltaC: number): string {
  const rounded = Math.round(deltaC);
  if (rounded === 0) {
    return "0°C";
  }
  return rounded > 0 ? `+${rounded}°C` : `\u2212${Math.abs(rounded)}°C`;
}

function formatThermalDeltaAscii(deltaC: number): string {
  const rounded = Math.round(deltaC);
  if (rounded === 0) {
    return "0°C";
  }
  return rounded > 0 ? `+${rounded}°C` : `-${Math.abs(rounded)}°C`;
}

function getScenarioBaselineTempC(state: VisionState, isFire: boolean): number {
  if (state.scenario === "decoy_plate") return AMBIENT_BASELINE_TEMP_C;
  if (state.scenario === "steam_plume") return STEAM_PLUME_TEMP_C;
  if (isFire) return ACTIVE_FIRE_TEMP_C;
  return state.extinguished ? SMOTHERED_RESIDUAL_TEMP_C : AMBIENT_BASELINE_TEMP_C;
}

function resolveLiveRadiometricTempC(
  state: VisionState,
  isFire: boolean,
  eyeFrame: RobotEyeFrame | null,
  guardStaleFireLow = false,
): number {
  const baseline = getScenarioBaselineTempC(state, isFire);
  const livePeak = eyeFrame?.peakTempC;
  if (typeof livePeak !== "number" || !Number.isFinite(livePeak)) {
    return baseline;
  }
  if (guardStaleFireLow && isFire && livePeak < 150) return baseline;
  // Active un-extinguished pan fire stays locked to unified ACTIVE_FIRE_TEMP_C (482°C)
  // across async readback transitions and GPU Gaussian diffusion so #vision-peak-temp,
  // burned-in "MAX 482°C" / footer HUD, and #phone-ops-temp remain synced while
  // extinguished post-smother cooling (!isFire && state.extinguished) animates smoothly 482°C -> 68°C.
  if (isFire) return ACTIVE_FIRE_TEMP_C;
  // During scenario switch transition windows, lock non-extinguished scenarios directly to their
  // calibrated baseline so stale async readback peaks from the prior scenario never flash.
  if (guardStaleFireLow && !state.extinguished) return baseline;
  if (state.scenario === "decoy_plate") {
    return livePeak > 60 || livePeak < 20 ? baseline : clamp(livePeak, 26.6, 27.4);
  }
  if (state.scenario === "steam_plume") {
    return livePeak < 60 || livePeak > 140 ? baseline : clamp(livePeak, 94.6, 95.4);
  }
  if (!isFire && state.extinguished) {
    if (livePeak > 200) return baseline;
    return clamp(livePeak, SMOTHERED_RESIDUAL_TEMP_C, 200);
  }
  if (!isFire && !state.extinguished && state.scenario === "clear") {
    return livePeak > 60 || livePeak < 20 ? baseline : clamp(livePeak, 26.6, 27.4);
  }
  return livePeak;
}

const BADGE_POS_SCRATCH: Point2D = { x: 0, y: 0 };

function placeFireBadgeFlushInto(
  out: Point2D,
  bx: number,
  by: number,
  bw: number,
  badgeW: number,
  badgeH: number,
  minX: number,
  maxRightX: number,
): Point2D {
  out.x = clamp(
    bx + bw * 0.5 - badgeW * 0.5,
    minX,
    Math.max(minX, maxRightX - badgeW),
  );
  out.y = by >= 44 ? Math.max(28, by - badgeH - 3) : Math.max(28, by + 2);
  return out;
}

function resolveStationKind(zoneLabel: string, zoneId?: string): StationKind {
  const id = (zoneId ?? "").trim().toLowerCase();
  if (id === "fryers" || id === "fryer") {
    return "fryers";
  }
  if (id === "prep" || id === "pass" || id === "dish") {
    return "counter";
  }
  if (id === "grill") {
    return "grill";
  }
  const lbl = zoneLabel.trim().toLowerCase();
  if (lbl.includes("fryer")) {
    return "fryers";
  }
  if (lbl.includes("prep") || lbl.includes("pass") || lbl.includes("dish")) {
    return "counter";
  }
  return "grill";
}

function createFlameDynamicsScratch(): FlameDynamics {
  return {
    flicker: 1,
    w1: 0,
    w2: 0,
    w3: 0,
    hPulse: 0,
    bx: BASE_BOX_X,
    by: BASE_BOX_Y,
    bw: BASE_BOX_W,
    bh: BASE_BOX_H,
    dispX: BASE_BOX_X,
    dispY: BASE_BOX_Y,
    dispW: BASE_BOX_W,
    dispH: BASE_BOX_H,
    areaCm2: BASE_AREA_CM2,
  };
}

function computeFlameDynamicsInto(
  out: FlameDynamics,
  t: number,
  isStatic: boolean,
  sensitivity: SensitivityLevel,
): FlameDynamics {
  const flicker = isStatic
    ? 1
    : 0.9 + 0.1 * Math.sin(t * 9.4) + 0.05 * Math.cos(t * 17.3);
  const w1 = isStatic ? 0 : Math.sin(t * 7.8) * 6.5;
  const w2 = isStatic ? 0 : Math.cos(t * 10.6 + 0.9) * 5.2;
  const w3 = isStatic ? 0 : Math.sin(t * 13.4 + 2.1) * 4.0;
  const hPulse = isStatic ? 0 : Math.sin(t * 11.2) * 5.5 + Math.cos(t * 6.7) * 3.5;

  const jitterX = isStatic ? 0 : Math.sin(t * 4.7) * 1.8 + Math.cos(t * 8.3) * 0.9;
  const jitterY = isStatic ? 0 : Math.sin(t * 5.9 + 0.7) * 2.2 + Math.cos(t * 11.1) * 0.9;
  const jitterW = isStatic ? 0 : Math.sin(t * 6.3 + 1.2) * 3.0;
  const jitterH = isStatic ? 0 : -jitterY * 0.8 + Math.sin(t * 5.1) * 2.0;

  const pad = SENSITIVITY_META[sensitivity].boxMargin;
  const bx = BASE_BOX_X - pad + jitterX;
  const by = BASE_BOX_Y - pad + jitterY;
  const bw = BASE_BOX_W + pad * 2 + jitterW;
  const bh = BASE_BOX_H + pad * 2 + jitterH;

  const dispX = Math.round(bx);
  const dispY = Math.round(by);
  const dispW = Math.round(bw);
  const dispH = Math.round(bh);
  const areaCm2 = BASE_AREA_CM2 * ((dispW * dispH) / (BASE_BOX_W * BASE_BOX_H));

  out.flicker = flicker;
  out.w1 = w1;
  out.w2 = w2;
  out.w3 = w3;
  out.hPulse = hPulse;
  out.bx = bx;
  out.by = by;
  out.bw = bw;
  out.bh = bh;
  out.dispX = dispX;
  out.dispY = dispY;
  out.dispW = dispW;
  out.dispH = dispH;
  out.areaCm2 = areaCm2;
  return out;
}

function applyProjectedFireBoxInto(
  dyn: FlameDynamics,
  fireBox: Box2D,
  sensitivity: SensitivityLevel,
): FlameDynamics {
  const pad = SENSITIVITY_META[sensitivity].boxMargin;
  const bx = clamp(fireBox.x - pad, 4, THERMAL_CONTENT_MAX_X - 20);
  const targetBottom = fireBox.y + fireBox.h + pad;
  const by = clamp(fireBox.y - pad, 44, VIRTUAL_H - 36);
  const bw = clamp(fireBox.w + pad * 2, 20, THERMAL_CONTENT_MAX_X - bx);
  const bh = clamp(targetBottom - by, 20, VIRTUAL_H - by - 24);
  const dispX = Math.round(bx);
  const dispY = Math.round(by);
  const dispW = Math.round(bw);
  const dispH = Math.round(bh);
  dyn.bx = bx;
  dyn.by = by;
  dyn.bw = bw;
  dyn.bh = bh;
  dyn.dispX = dispX;
  dyn.dispY = dispY;
  dyn.dispW = dispW;
  dyn.dispH = dispH;
  dyn.areaCm2 = BASE_AREA_CM2 * ((dispW * dispH) / (BASE_BOX_W * BASE_BOX_H));
  return dyn;
}

const DEFAULT_DECOY_BOX: Box2D = {
  x: DECOY_PLATE_CX - DECOY_PLATE_RX - 6,
  y: DECOY_PLATE_CY - DECOY_PLATE_RY - 6,
  w: (DECOY_PLATE_RX + 6) * 2,
  h: (DECOY_PLATE_RY + 6) * 2,
};

const DEFAULT_STEAM_BOX: Box2D = {
  x: PAN_CX - 50,
  y: 58,
  w: 100,
  h: 86,
};

function resolveDecoyBox(eyeFrame: RobotEyeFrame | null): Box2D {
  return eyeFrame?.decoyBox ?? DEFAULT_DECOY_BOX;
}

function resolveSteamBox(eyeFrame: RobotEyeFrame | null): Box2D {
  return eyeFrame?.steamBox ?? DEFAULT_STEAM_BOX;
}

const FLAME_POLY_SCRATCH: Point2D[] = Array.from({ length: 14 }, () => ({ x: 0, y: 0 }));
const CORE_POLY_SCRATCH: Point2D[] = Array.from({ length: 14 }, () => ({ x: 0, y: 0 }));
const STEAM_POLY_SCRATCH: Point2D[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0 }));
const CENTROID_SCRATCH: Point2D = { x: PAN_CX, y: PAN_CY - 22 };

function fitPolygonToBoxInPlace(
  pts: Point2D[],
  srcCx: number,
  srcCy: number,
  srcW: number,
  srcH: number,
  box: Box2D,
): Point2D[] {
  const dstCx = box.x + box.w * 0.5;
  const dstCy = box.y + box.h * 0.54;
  const scaleX = (box.w * 0.86) / Math.max(srcW, 1);
  const scaleY = (box.h * 0.86) / Math.max(srcH, 1);
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    pt.x = dstCx + (pt.x - srcCx) * scaleX;
    pt.y = dstCy + (pt.y - srcCy) * scaleY;
  }
  return pts;
}

function computeFlamePolygonInto(out: Point2D[], dyn: FlameDynamics): Point2D[] {
  const { w1, w2, w3, hPulse } = dyn;
  out[0].x = PAN_CX - 34; out[0].y = PAN_CY + 2;
  out[1].x = PAN_CX - 36 + w2 * 0.25; out[1].y = PAN_CY - 16;
  out[2].x = PAN_CX - 22 + w2 * 0.55; out[2].y = PAN_CY - 43 - hPulse * 0.45;
  out[3].x = PAN_CX - 11 + w3 * 0.35; out[3].y = PAN_CY - 29;
  out[4].x = PAN_CX - 5 + w1 * 0.5; out[4].y = PAN_CY - 49 - hPulse * 0.7;
  out[5].x = PAN_CX + w1 * 0.75; out[5].y = PAN_CY - 59 - hPulse;
  out[6].x = PAN_CX + 8 + w2 * 0.4; out[6].y = PAN_CY - 46 - hPulse * 0.55;
  out[7].x = PAN_CX + 13 + w3 * 0.25; out[7].y = PAN_CY - 28;
  out[8].x = PAN_CX + 23 - w1 * 0.45; out[8].y = PAN_CY - 40 + hPulse * 0.35;
  out[9].x = PAN_CX + 35 - w2 * 0.2; out[9].y = PAN_CY - 15;
  out[10].x = PAN_CX + 33; out[10].y = PAN_CY + 3;
  out[11].x = PAN_CX + 17; out[11].y = PAN_CY + 9;
  out[12].x = PAN_CX; out[12].y = PAN_CY + 11;
  out[13].x = PAN_CX - 18; out[13].y = PAN_CY + 9;
  return out;
}

function computePolygonArea(pts: readonly Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function computePolygonCentroidInto(out: Point2D, pts: readonly Point2D[]): Point2D {
  let areaAcc = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const cross = a.x * b.y - b.x * a.y;
    areaAcc += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(areaAcc) < 1e-4) {
    out.x = PAN_CX;
    out.y = PAN_CY - 22;
    return out;
  }
  const factor = 1 / (3 * areaAcc);
  out.x = cx * factor;
  out.y = cy * factor;
  return out;
}

function drawPolygonPath(ctx: CanvasRenderingContext2D, pts: readonly Point2D[]): void {
  if (pts.length === 0) {
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function computeSteamPolygonInto(out: Point2D[], t: number, isStatic: boolean): Point2D[] {
  const swayA = isStatic ? 0 : Math.sin(t * 2.1) * 4.5;
  const swayB = isStatic ? 0 : Math.cos(t * 2.8 + 0.8) * 5.2;
  const lift = isStatic ? 0 : Math.sin(t * 1.9) * 3.5;
  out[0].x = PAN_CX - 30; out[0].y = PAN_CY - 4;
  out[1].x = PAN_CX - 38 + swayA * 0.5; out[1].y = PAN_CY - 28;
  out[2].x = PAN_CX - 34 + swayB * 0.7; out[2].y = PAN_CY - 52 - lift * 0.4;
  out[3].x = PAN_CX - 14 + swayA; out[3].y = PAN_CY - 68 - lift;
  out[4].x = PAN_CX + 12 + swayB * 0.8; out[4].y = PAN_CY - 70 - lift * 0.7;
  out[5].x = PAN_CX + 35 + swayA * 0.6; out[5].y = PAN_CY - 50;
  out[6].x = PAN_CX + 38 - swayB * 0.4; out[6].y = PAN_CY - 24;
  out[7].x = PAN_CX + 28; out[7].y = PAN_CY - 4;
  return out;
}

function drawRejectedBox(
  ctx: CanvasRenderingContext2D,
  rawBx: number,
  rawBy: number,
  rawBw: number,
  rawBh: number,
  pillText: string,
  subText: string | null,
  rightLimitX: number = VIRTUAL_W - 8,
  dotColor = "#94a3b8",
  outHudRects?: ChipRectPool,
): void {
  const safeRight = Math.max(24, rightLimitX);
  const maxPillW = Math.max(24, safeRight - 8);
  const bx = clamp(rawBx, 8, safeRight - 16);
  const bw = clamp(rawBw, 16, safeRight - bx);
  const by = clamp(rawBy, 28, VIRTUAL_H - 42);
  const bh = clamp(rawBh, 16, Math.max(16, VIRTUAL_H - by - 25));
  const cornerLen = Math.min(8, bw * 0.4, bh * 0.4);

  ctx.save();
  // Razor-sharp cool-slate dashed rejection frame with dark contrast casing (strictly bounded within rightLimitX)
  drawPrecisionReticleBox(ctx, bx, by, bw, bh, {
    bracketColor: "#CBD5E1",
    hairlineColor: "rgba(148, 163, 184, 0.84)",
    fillColor: "rgba(148, 163, 184, 0.055)",
    cornerLen,
    dashed: true,
    showMidTicks: false,
  });

  // Top rejection pill & optional sub-pill layout (strictly bounded inside [28..191] with zero self-overlap)
  ctx.font = `600 8.2px ${MONO_FONT}`;
  const pillW = Math.min(maxPillW, ctx.measureText(pillText).width + 16);
  const pillH = 15;
  const pillX = snapPx(clamp(bx, 8, Math.max(8, safeRight - pillW)));

  const subH = 14;
  const maxBottomY = VIRTUAL_H - 24;
  const minTopY = 28;
  const flipSubAbove = Boolean(subText) && by + bh + subH + 4 > maxBottomY;
  let subY = clamp(by + bh + 4, minTopY, maxBottomY - subH);
  let pillY = clamp(by - pillH - 4, minTopY, maxBottomY - pillH);

  if (flipSubAbove) {
    subY = clamp(by - subH - 4, minTopY + pillH + 3, maxBottomY - subH);
    pillY = clamp(subY - pillH - 3, minTopY, subY - pillH - 2);
  }
  if (subText && pillY < subY + subH + 2 && pillY + pillH + 2 > subY) {
    // Guarantee clean vertical separation between main rejection pill and sub-pill
    if (pillY + pillH + 3 + subH <= maxBottomY) {
      subY = pillY + pillH + 3;
    } else {
      pillY = Math.max(minTopY, subY - pillH - 3);
    }
  }
  pillY = snapPx(pillY);
  subY = snapPx(subY);

  drawContrastHudPill(ctx, pillX, pillY, pillW, pillH, 2.8, "rgba(148, 163, 184, 0.76)", {
    borderWidth: 0.75,
    outerCasingWidth: 2.5,
  });

  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(pillX + 6.5, pillY + pillH * 0.5, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = HUD_INK;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(pillText, pillX + 11.5, pillY + pillH * 0.5 + 0.35, Math.max(16, pillW - 15));
  if (outHudRects) {
    pushChipRect(outHudRects, pillX, pillY, pillW, pillH);
  }

  if (subText) {
    ctx.font = `500 8px ${MONO_FONT}`;
    const subPillW = Math.min(maxPillW, ctx.measureText(subText).width + 10);
    const subPillX = snapPx(clamp(bx, 8, Math.max(8, safeRight - subPillW)));

    drawContrastHudPill(ctx, subPillX, subY, subPillW, subH, 2.5, "rgba(52, 211, 153, 0.56)", {
      borderWidth: 0.75,
      outerCasingWidth: 2.3,
    });

    ctx.fillStyle = "#A7F3D0";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(subText, subPillX + 5, subY + subH * 0.5 + 0.3, Math.max(16, subPillW - 10));
    if (outHudRects) {
      pushChipRect(outHudRects, subPillX, subY, subPillW, subH);
    }
  }
  ctx.restore();
}

function drawBoilingPotRgb(
  ctx: CanvasRenderingContext2D,
  t: number,
  isStatic: boolean,
): void {
  const potRx = 44;
  const potRy = 13.5;
  const potTopY = PAN_CY - 12;
  const potBotY = PAN_CY + 16;

  ctx.save();
  // Contact shadow
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potBotY + 3, potRx * 1.05, potRy * 0.95, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(4, 4, 4, 0.72)";
  ctx.fill();

  // Twin stainless loop handles
  ctx.strokeStyle = "#8a857e";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(PAN_CX - potRx - 4, potTopY + 11, 7, 5.5, -0.15, Math.PI * 0.45, Math.PI * 1.65);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(PAN_CX + potRx + 4, potTopY + 11, 7, 5.5, 0.15, -Math.PI * 0.65, Math.PI * 0.55);
  ctx.stroke();

  // Brushed stainless stockpot cylinder wall
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potTopY, potRx, potRy, 0, 0, Math.PI);
  ctx.lineTo(PAN_CX - potRx + 2, potBotY);
  ctx.ellipse(PAN_CX, potBotY, potRx - 2, potRy * 0.92, 0, Math.PI, 0, true);
  ctx.closePath();
  const potWallGrad = ctx.createLinearGradient(PAN_CX - potRx, potTopY, PAN_CX + potRx, potTopY);
  potWallGrad.addColorStop(0, "#2c2b2a");
  potWallGrad.addColorStop(0.22, "#7d7b78");
  potWallGrad.addColorStop(0.42, "#464543");
  potWallGrad.addColorStop(0.64, "#9d9b97");
  potWallGrad.addColorStop(0.84, "#3b3a38");
  potWallGrad.addColorStop(1, "#222120");
  ctx.fillStyle = potWallGrad;
  ctx.fill();

  // Rolled top rim
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potTopY, potRx, potRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#b8b4ad";
  ctx.fill();

  // Simmering water basin inside pot
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potTopY + 1.2, potRx - 4.2, potRy - 2.6, 0, 0, Math.PI * 2);
  const waterGrad = ctx.createRadialGradient(PAN_CX, potTopY + 1, 4, PAN_CX, potTopY + 1, potRx - 4);
  waterGrad.addColorStop(0, "#64748b");
  waterGrad.addColorStop(0.6, "#334155");
  waterGrad.addColorStop(1, "#1e293b");
  ctx.fillStyle = waterGrad;
  ctx.fill();

  // Subtle rolling boil ripples
  ctx.strokeStyle = "rgba(226, 232, 240, 0.35)";
  ctx.lineWidth = 0.85;
  for (let i = 0; i < 3; i++) {
    const ripple = isStatic ? 0.4 + i * 0.25 : ((t * 0.9 + i * 0.33) % 1);
    const rx = 6 + ripple * 24;
    const ry = 2 + ripple * 6.5;
    ctx.globalAlpha = (1 - ripple) * 0.65;
    ctx.beginPath();
    ctx.ellipse(PAN_CX + (i - 1) * 9, potTopY + 1.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Billowing white steam plume rising from boiling water
  for (let i = 0; i < STEAM_SEEDS.length; i++) {
    const s = STEAM_SEEDS[i];
    const progress = isStatic ? s.phase : (s.phase + t * s.speed) % 1;
    const sx =
      PAN_CX +
      s.xOffset * (0.7 + progress * 0.65) +
      Math.sin(progress * Math.PI * 2 + s.swayFreq) * s.swayAmp;
    const sy = potTopY - 2 - progress * 74;
    const radius = s.baseRadius + progress * s.growRadius;
    const alpha = Math.sin(progress * Math.PI) * 0.34;
    const puff = ctx.createRadialGradient(sx, sy, 2, sx, sy, radius);
    puff.addColorStop(0, `rgba(241, 245, 249, ${alpha.toFixed(3)})`);
    puff.addColorStop(0.55, `rgba(226, 232, 240, ${(alpha * 0.55).toFixed(3)})`);
    puff.addColorStop(1, "rgba(203, 213, 225, 0)");
    ctx.fillStyle = puff;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBoilingPotThermal(
  ctx: CanvasRenderingContext2D,
  t: number,
  isStatic: boolean,
  palette: ThermalPalette,
): void {
  const pal = THERMAL_PALETTE_META[palette];
  const potRx = 44;
  const potRy = 13.5;
  const potTopY = PAN_CY - 12;
  const potBotY = PAN_CY + 16;

  ctx.save();
  // Soft thermal ambient vapor glow (92°C, well below flame threshold)
  const vaporGlow = ctx.createRadialGradient(PAN_CX, potTopY - 24, 8, PAN_CX, potTopY - 24, 78);
  vaporGlow.addColorStop(0, `rgba(${pal.steamGlowRgb[0]}, 0.28)`);
  vaporGlow.addColorStop(0.55, `rgba(${pal.steamGlowRgb[1]}, 0.15)`);
  vaporGlow.addColorStop(1, "rgba(18, 12, 54, 0)");
  ctx.fillStyle = vaporGlow;
  ctx.beginPath();
  ctx.arc(PAN_CX, potTopY - 24, 78, 0, Math.PI * 2);
  ctx.fill();

  // Handles
  ctx.strokeStyle = pal.potHandleStroke;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(PAN_CX - potRx - 4, potTopY + 11, 7, 5.5, -0.15, Math.PI * 0.45, Math.PI * 1.65);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(PAN_CX + potRx + 4, potTopY + 11, 7, 5.5, 0.15, -Math.PI * 0.65, Math.PI * 0.55);
  ctx.stroke();

  // Pot body (88–95°C)
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potTopY, potRx, potRy, 0, 0, Math.PI);
  ctx.lineTo(PAN_CX - potRx + 2, potBotY);
  ctx.ellipse(PAN_CX, potBotY, potRx - 2, potRy * 0.92, 0, Math.PI, 0, true);
  ctx.closePath();
  const potTherm = ctx.createLinearGradient(PAN_CX - potRx, potTopY, PAN_CX + potRx, potTopY);
  potTherm.addColorStop(0, pal.potBodyStops[0]);
  potTherm.addColorStop(0.35, pal.potBodyStops[1]);
  potTherm.addColorStop(0.55, pal.potBodyStops[2]);
  potTherm.addColorStop(0.8, pal.potBodyStops[3]);
  potTherm.addColorStop(1, pal.potBodyStops[4]);
  ctx.fillStyle = potTherm;
  ctx.fill();

  // Pot rim & 92°C water surface
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potTopY, potRx, potRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.potRim;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(PAN_CX, potTopY + 1.2, potRx - 4.2, potRy - 2.6, 0, 0, Math.PI * 2);
  const waterTherm = ctx.createRadialGradient(PAN_CX, potTopY + 1, 4, PAN_CX, potTopY + 1, potRx - 4);
  waterTherm.addColorStop(0, pal.waterStops[0]);
  waterTherm.addColorStop(0.6, pal.waterStops[1]);
  waterTherm.addColorStop(1, pal.waterStops[2]);
  ctx.fillStyle = waterTherm;
  ctx.fill();

  // Soft thermal steam plume (92°C — NO combustion peak)
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < STEAM_SEEDS.length; i++) {
    const s = STEAM_SEEDS[i];
    const progress = isStatic ? s.phase : (s.phase + t * s.speed) % 1;
    const sx =
      PAN_CX +
      s.xOffset * (0.7 + progress * 0.65) +
      Math.sin(progress * Math.PI * 2 + s.swayFreq) * s.swayAmp;
    const sy = potTopY - 2 - progress * 72;
    const radius = s.baseRadius + progress * s.growRadius;
    const alpha = Math.sin(progress * Math.PI) * 0.3;
    const puff = ctx.createRadialGradient(sx, sy, 2, sx, sy, radius);
    puff.addColorStop(0, `rgba(${pal.steamPuffRgb[0]}, ${alpha.toFixed(3)})`);
    puff.addColorStop(0.52, `rgba(${pal.steamPuffRgb[1]}, ${(alpha * 0.62).toFixed(3)})`);
    puff.addColorStop(1, `rgba(${pal.steamPuffRgb[2]}, 0)`);
    ctx.fillStyle = puff;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBoilingPotBbox(ctx: CanvasRenderingContext2D): void {
  const potRx = 44;
  const potRy = 13.5;
  const potTopY = PAN_CY - 12;
  const potBotY = PAN_CY + 16;

  ctx.save();
  ctx.strokeStyle = "rgba(148, 197, 255, 0.34)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potBotY, potRx - 2, potRy * 0.92, 0, 0, Math.PI);
  ctx.moveTo(PAN_CX - potRx, potTopY);
  ctx.lineTo(PAN_CX - potRx + 2, potBotY);
  ctx.moveTo(PAN_CX + potRx, potTopY);
  ctx.lineTo(PAN_CX + potRx - 2, potBotY);
  ctx.stroke();

  ctx.strokeStyle = "rgba(148, 197, 255, 0.45)";
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.ellipse(PAN_CX, potTopY, potRx, potRy, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(148, 197, 255, 0.25)";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(PAN_CX - potRx - 4, potTopY + 11, 7, 5.5, -0.15, Math.PI * 0.45, Math.PI * 1.65);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(PAN_CX + potRx + 4, potTopY + 11, 7, 5.5, 0.15, -Math.PI * 0.65, Math.PI * 0.55);
  ctx.stroke();
  ctx.restore();
}

function drawFryerBasketRgb(ctx: CanvasRenderingContext2D, isFire: boolean): void {
  ctx.save();
  // Recessed commercial deep-fryer vat bezel
  ctx.beginPath();
  ctx.moveTo(106, 121);
  ctx.lineTo(274, 121);
  ctx.lineTo(292, 179);
  ctx.lineTo(88, 179);
  ctx.closePath();
  const vatGrad = ctx.createLinearGradient(0, 121, 0, 179);
  vatGrad.addColorStop(0, isFire ? "#381c10" : "#181614");
  vatGrad.addColorStop(0.55, isFire ? "#592912" : "#221d16");
  vatGrad.addColorStop(1, "#12100e");
  ctx.fillStyle = vatGrad;
  ctx.fill();
  ctx.strokeStyle = "#8a857e";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner hot-oil level sheen inside fryer vat
  ctx.beginPath();
  ctx.moveTo(116, 129);
  ctx.lineTo(264, 129);
  ctx.lineTo(278, 171);
  ctx.lineTo(102, 171);
  ctx.closePath();
  ctx.fillStyle = isFire ? "rgba(180, 74, 22, 0.46)" : "rgba(118, 86, 36, 0.22)";
  ctx.fill();

  // Perforated stainless fryer basket rim perched in vat
  ctx.beginPath();
  ctx.moveTo(126, 126);
  ctx.lineTo(254, 126);
  ctx.lineTo(265, 165);
  ctx.lineTo(115, 165);
  ctx.closePath();
  ctx.strokeStyle = isFire ? "#e6b894" : "#c7c2ba";
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Subtle stainless wire-mesh dividers across basket rim
  ctx.strokeStyle = isFire ? "rgba(230, 184, 148, 0.34)" : "rgba(203, 213, 225, 0.26)";
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (let i = 1; i <= 5; i++) {
    const frac = i / 6;
    const tx = 126 + (254 - 126) * frac;
    const bx = 115 + (265 - 115) * frac;
    ctx.moveTo(tx, 126);
    ctx.lineTo(bx, 165);
  }
  ctx.moveTo(121, 145);
  ctx.lineTo(259, 145);
  ctx.stroke();

  // Twin vinyl-dipped stainless fryer basket handle rods extending right-front
  ctx.strokeStyle = "#b8b2aa";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(256, 138);
  ctx.lineTo(318, 149);
  ctx.moveTo(260, 152);
  ctx.lineTo(316, 157);
  ctx.stroke();

  // Insulated basket grip sleeve
  drawRoundedRect(ctx, 294, 146, 32, 11, 3);
  ctx.fillStyle = "#2b3038";
  ctx.fill();
  ctx.strokeStyle = "rgba(246, 242, 235, 0.24)";
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
}

function drawFryerBasketThermal(
  ctx: CanvasRenderingContext2D,
  isFire: boolean,
  extinguished: boolean,
  palette: ThermalPalette,
): void {
  const pal = THERMAL_PALETTE_META[palette];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(106, 121);
  ctx.lineTo(274, 121);
  ctx.lineTo(292, 179);
  ctx.lineTo(88, 179);
  ctx.closePath();
  const vatTherm = ctx.createRadialGradient(PAN_CX, 150, 12, PAN_CX, 150, 110);
  if (isFire) {
    vatTherm.addColorStop(0, pal.fryerHot[0]);
    vatTherm.addColorStop(0.5, pal.fryerHot[1]);
    vatTherm.addColorStop(1, pal.fryerHot[2]);
  } else if (extinguished) {
    vatTherm.addColorStop(0, pal.fryerExt[0]);
    vatTherm.addColorStop(1, pal.fryerExt[1]);
  } else {
    vatTherm.addColorStop(0, pal.fryerCool[0]);
    vatTherm.addColorStop(1, pal.fryerCool[1]);
  }
  ctx.fillStyle = vatTherm;
  ctx.fill();
  ctx.strokeStyle = isFire ? pal.panRim[0] : extinguished ? pal.panRim[1] : pal.panRim[2];
  ctx.lineWidth = 2;
  ctx.stroke();

  // Stainless fryer basket rim in active FLIR false color
  ctx.beginPath();
  ctx.moveTo(126, 126);
  ctx.lineTo(254, 126);
  ctx.lineTo(265, 165);
  ctx.lineTo(115, 165);
  ctx.closePath();
  ctx.strokeStyle = isFire ? pal.fryerRim[0] : extinguished ? pal.fryerRim[1] : pal.fryerRim[2];
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Basket handle conduction gradient
  const hGrad = ctx.createLinearGradient(256, 145, 326, 155);
  hGrad.addColorStop(0, isFire ? pal.handleHot[0] : pal.handleCool[0]);
  hGrad.addColorStop(1, pal.handleCool[1]);
  ctx.strokeStyle = hGrad;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(256, 138);
  ctx.lineTo(318, 149);
  ctx.moveTo(260, 152);
  ctx.lineTo(316, 157);
  ctx.stroke();
  ctx.restore();
}

function drawFryerBasketBbox(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.strokeStyle = "rgba(148, 197, 255, 0.24)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(106, 121);
  ctx.lineTo(274, 121);
  ctx.lineTo(292, 179);
  ctx.lineTo(88, 179);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = "rgba(148, 197, 255, 0.44)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(126, 126);
  ctx.lineTo(254, 126);
  ctx.lineTo(265, 165);
  ctx.lineTo(115, 165);
  ctx.closePath();
  ctx.moveTo(256, 138);
  ctx.lineTo(318, 149);
  ctx.moveTo(260, 152);
  ctx.lineTo(316, 157);
  ctx.stroke();
  ctx.restore();
}

function drawDecoyPlateRgb(ctx: CanvasRenderingContext2D, prominent: boolean): void {
  const cx = prominent ? DECOY_PLATE_CX : PLATE_CX;
  const cy = prominent ? DECOY_PLATE_CY : PLATE_CY;
  const rx = prominent ? DECOY_PLATE_RX : PLATE_RX;
  const ry = prominent ? DECOY_PLATE_RY : PLATE_RY;

  ctx.save();
  // Soft contact shadow on brushed counter
  ctx.beginPath();
  ctx.ellipse(cx + 1.2, cy + 4, rx * 1.05, ry * 0.96, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(5, 4, 4, 0.58)";
  ctx.fill();

  // Warm-orange ceramic plate rim (extra vivid in decoy stress-test scenario)
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  const plateRimGrad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
  if (prominent) {
    plateRimGrad.addColorStop(0, "#ea580c");
    plateRimGrad.addColorStop(0.38, "#fb923c");
    plateRimGrad.addColorStop(0.72, "#dc4c14");
    plateRimGrad.addColorStop(1, "#9a3412");
  } else {
    plateRimGrad.addColorStop(0, "#b85a26");
    plateRimGrad.addColorStop(0.4, "#dd7a3c");
    plateRimGrad.addColorStop(0.75, "#a34a1c");
    plateRimGrad.addColorStop(1, "#7b3412");
  }
  ctx.fillStyle = plateRimGrad;
  ctx.fill();
  ctx.strokeStyle = prominent ? "rgba(255, 237, 213, 0.42)" : "rgba(255, 214, 180, 0.24)";
  ctx.lineWidth = prominent ? 0.95 : 0.7;
  ctx.stroke();

  // Inner recessed ceramic plate well
  ctx.beginPath();
  ctx.ellipse(cx, cy + 0.8, rx * 0.75, ry * 0.7, 0, 0, Math.PI * 2);
  const plateWellGrad = ctx.createRadialGradient(cx - 5, cy - 1.5, 2, cx, cy + 1, rx * 0.8);
  if (prominent) {
    plateWellGrad.addColorStop(0, "#f97316");
    plateWellGrad.addColorStop(0.65, "#c2410c");
    plateWellGrad.addColorStop(1, "#7c2d12");
  } else {
    plateWellGrad.addColorStop(0, "#c8662e");
    plateWellGrad.addColorStop(0.7, "#964118");
    plateWellGrad.addColorStop(1, "#6f2e10");
  }
  ctx.fillStyle = plateWellGrad;
  ctx.fill();

  // Overhead ceramic glaze specular arc
  ctx.strokeStyle = prominent ? "rgba(255, 247, 237, 0.42)" : "rgba(255, 240, 224, 0.24)";
  ctx.lineWidth = prominent ? 1.1 : 0.85;
  ctx.beginPath();
  ctx.ellipse(cx - 3, cy - 1, rx - 3.5, ry - 2.5, -0.05, Math.PI * 1.1, Math.PI * 1.74);
  ctx.stroke();
  ctx.restore();
}

function drawDecoyPlateThermal(
  ctx: CanvasRenderingContext2D,
  prominent: boolean,
  thermalThresholdC: number,
  palette: ThermalPalette,
): void {
  const pal = THERMAL_PALETTE_META[palette];
  const cx = prominent ? DECOY_PLATE_CX : PLATE_CX;
  const cy = prominent ? DECOY_PLATE_CY : PLATE_CY;
  const rx = prominent ? DECOY_PLATE_RX : PLATE_RX;
  const ry = prominent ? DECOY_PLATE_RY : PLATE_RY;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy + 3.5, rx * 1.04, ry * 0.96, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(5, 4, 20, 0.65)";
  ctx.fill();

  // Cool ambient ceramic thermal signature in active FLIR palette
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  const plateGrad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
  plateGrad.addColorStop(0, pal.decoyStops[0]);
  plateGrad.addColorStop(0.5, pal.decoyStops[1]);
  plateGrad.addColorStop(1, pal.decoyStops[2]);
  ctx.fillStyle = plateGrad;
  ctx.fill();
  ctx.strokeStyle = prominent ? "rgba(148, 163, 184, 0.62)" : "rgba(125, 211, 252, 0.42)";
  ctx.lineWidth = prominent ? 1.05 : 0.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(cx, cy + 0.7, rx * 0.75, ry * 0.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.decoyWell;
  ctx.fill();

  if (!prominent) {
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = "rgba(125, 211, 252, 0.65)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 3.5, ry + 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "rgba(125, 211, 252, 0.72)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(cx, cy + ry + 3);
    ctx.lineTo(cx, 178);
    ctx.stroke();

    const plateTag = `ORANGE PLATE / < ${thermalThresholdC}°C IGNORED`;
    ctx.font = `600 8px ${MONO_FONT}`;
    const plateTagW = ctx.measureText(plateTag).width + 14;
    const plateTagH = 14.5;
    const plateTagX = 10;
    const plateTagY = 177;

    drawContrastHudPill(ctx, plateTagX, plateTagY, plateTagW, plateTagH, 2.5, "rgba(125, 211, 252, 0.72)", {
      borderWidth: 0.85,
    });

    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(plateTagX + 5.5, plateTagY + plateTagH * 0.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e0f2fe";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(plateTag, plateTagX + 10, plateTagY + plateTagH * 0.5 + 0.3);
  }
  ctx.restore();
}

function drawThermalAmbientPill(ctx: CanvasRenderingContext2D): void {
  const ambText = `AMB ${THERMAL_AMBIENT_REF_C}°C`;
  ctx.save();
  ctx.font = `600 8px ${MONO_FONT}`;
  const ambW = ctx.measureText(ambText).width + 10;
  const ambH = 14;
  // Upper-right aligned flush to the thermal scale rail & clock right edge (x = 374)
  const ambX = snapPx(THERMAL_RAIL_RIGHT - ambW);
  const ambY = 27;
  drawContrastHudPill(ctx, ambX, ambY, ambW, ambH, 2.5, HUD_BORDER_SUBTLE, {
    borderWidth: 0.55,
    outerCasingWidth: 2.2,
  });
  ctx.fillStyle = HUD_INK_MUTED;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(ambText, ambX + 5, ambY + ambH * 0.5 + 0.35);
  ctx.restore();
}

function drawScaleDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  fill: string,
  withSparkle: boolean,
): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx + radius, cy);
  ctx.lineTo(cx, cy + radius);
  ctx.lineTo(cx - radius, cy);
  ctx.closePath();
  ctx.strokeStyle = "rgba(2, 4, 9, 0.96)";
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
  if (withSparkle) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0.9, radius * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

interface ChipRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ChipRectPool {
  items: ChipRect[];
  count: number;
}

function createChipRectPool(capacity: number): ChipRectPool {
  const items: ChipRect[] = [];
  for (let i = 0; i < capacity; i++) {
    items.push({ x: 0, y: 0, w: 0, h: 0 });
  }
  return { items, count: 0 };
}

function pushChipRect(pool: ChipRectPool, x: number, y: number, w: number, h: number): ChipRect {
  let slot: ChipRect;
  if (pool.count < pool.items.length) {
    slot = pool.items[pool.count];
    slot.x = x;
    slot.y = y;
    slot.w = w;
    slot.h = h;
  } else {
    slot = { x, y, w, h };
    pool.items.push(slot);
  }
  pool.count++;
  return slot;
}

function rectOverlapAreaScalar(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  b: ChipRect,
  pad = 2,
): number {
  const ox = Math.max(0, Math.min(ax + aw + pad, b.x + b.w + pad) - Math.max(ax - pad, b.x - pad));
  const oy = Math.max(0, Math.min(ay + ah + pad, b.y + b.h + pad) - Math.max(ay - pad, b.y - pad));
  return ox * oy;
}

function poolOverlapArea(
  x: number,
  y: number,
  w: number,
  h: number,
  occupied: ChipRectPool,
  pad = 2,
): number {
  let overlap = 0;
  const items = occupied.items;
  const count = occupied.count;
  for (let j = 0; j < count; j++) {
    overlap += rectOverlapAreaScalar(x, y, w, h, items[j], pad);
  }
  return overlap;
}

const THERMAL_OCCUPIED_POOL = createChipRectPool(16);
const THERMAL_PLACED_POOL = createChipRectPool(24);
const THERMAL_CHIP_OUT_SCRATCH: ChipRect = { x: 0, y: 0, w: 0, h: 0 };
const THERMAL_PIN_X_SCRATCH = new Float32Array(MAX_THERMAL_PINS);
const THERMAL_PIN_Y_SCRATCH = new Float32Array(MAX_THERMAL_PINS);
const THERMAL_PIN_TEMPS_SCRATCH = new Int16Array(MAX_THERMAL_PINS);

function scoreThermalChipCandidate(
  cx: number,
  cy: number,
  w: number,
  h: number,
  anchorX: number,
  anchorY: number,
  occupied: ChipRectPool,
  orderPenalty: number,
): number {
  const overlap = poolOverlapArea(cx, cy, w, h, occupied, 2);
  const coversAnchor =
    anchorX >= cx - 5.5 &&
    anchorX <= cx + w + 5.5 &&
    anchorY >= cy - 5.5 &&
    anchorY <= cy + h + 5.5
      ? 850
      : 0;
  const midX = cx + w * 0.5;
  const midY = cy + h * 0.5;
  const distPenalty = Math.hypot(midX - anchorX, midY - anchorY) * 0.04;
  return overlap * 16 + coversAnchor + orderPenalty + distPenalty;
}

function placeThermalChipClampedInto(
  out: ChipRect,
  anchorX: number,
  anchorY: number,
  chipW: number,
  chipH: number,
  occupied: ChipRectPool,
  offsetX = 8,
  offsetY = 5.5,
): ChipRect {
  const minX = 8;
  const maxWidth = Math.max(24, THERMAL_CONTENT_MAX_X - minX - 2);
  const safeW = Math.min(chipW, maxWidth);
  const maxX = Math.max(minX, THERMAL_CONTENT_MAX_X - safeW - 2);
  const minY = 28;
  const maxY = Math.max(minY, VIRTUAL_H - chipH - 25);

  let bestX = clamp(anchorX + offsetX, minX, maxX);
  let bestY = clamp(anchorY - chipH - offsetY, minY, maxY);
  let bestScore = Infinity;
  let foundClean = false;

  const tryCandidate = (rawX: number, rawY: number, orderPenalty: number): boolean => {
    const cx = clamp(rawX, minX, maxX);
    const cy = clamp(rawY, minY, maxY);
    const score = scoreThermalChipCandidate(cx, cy, safeW, chipH, anchorX, anchorY, occupied, orderPenalty);
    if (score < bestScore) {
      bestScore = score;
      bestX = cx;
      bestY = cy;
      if (score < 40 && poolOverlapArea(cx, cy, safeW, chipH, occupied, 2) === 0) {
        const coversAnchor =
          anchorX >= cx - 5.5 &&
          anchorX <= cx + safeW + 5.5 &&
          anchorY >= cy - 5.5 &&
          anchorY <= cy + chipH + 5.5;
        if (!coversAnchor) {
          return true;
        }
      }
    }
    return false;
  };

  // Primary 8-way cardinal/diagonal ring around crosshair anchor (zero temporary arrays/objects)
  if (!foundClean) foundClean = tryCandidate(anchorX + offsetX, anchorY - chipH - offsetY, 0);
  if (!foundClean) foundClean = tryCandidate(anchorX - offsetX - safeW, anchorY - chipH - offsetY, 0.15);
  if (!foundClean) foundClean = tryCandidate(anchorX + offsetX, anchorY + offsetY + 1.5, 0.3);
  if (!foundClean) foundClean = tryCandidate(anchorX - offsetX - safeW, anchorY + offsetY + 1.5, 0.45);
  if (!foundClean) foundClean = tryCandidate(anchorX - safeW * 0.5, anchorY - chipH - offsetY - 4, 0.6);
  if (!foundClean) foundClean = tryCandidate(anchorX - safeW * 0.5, anchorY + offsetY + 5, 0.75);
  if (!foundClean) foundClean = tryCandidate(anchorX + offsetX + 2, anchorY - chipH * 0.5, 0.9);
  if (!foundClean) foundClean = tryCandidate(anchorX - offsetX - safeW - 2, anchorY - chipH * 0.5, 1.05);

  // Secondary shifted ring & perimeter grid sweep guarantees zero-overlap placement even with 4 clustered pins + SPOT
  if (!foundClean) {
    const stepY = chipH + 4;
    let penalty = 2;
    tryCandidate(anchorX + offsetX, anchorY - chipH - offsetY - stepY, (penalty += 0.05));
    tryCandidate(anchorX - offsetX - safeW, anchorY - chipH - offsetY - stepY, (penalty += 0.05));
    tryCandidate(anchorX + offsetX, anchorY + offsetY + 1.5 + stepY, (penalty += 0.05));
    tryCandidate(anchorX - offsetX - safeW, anchorY + offsetY + 1.5 + stepY, (penalty += 0.05));
    tryCandidate(anchorX - safeW * 0.5, anchorY - chipH - offsetY - stepY - 3, (penalty += 0.05));
    tryCandidate(anchorX - safeW * 0.5, anchorY + offsetY + stepY + 4, (penalty += 0.05));
    tryCandidate(anchorX + offsetX + 18, anchorY - chipH * 0.5, (penalty += 0.05));
    tryCandidate(anchorX - offsetX - safeW - 18, anchorY - chipH * 0.5, (penalty += 0.05));

    const midColX = clamp(Math.round((minX + maxX) * 0.5), minX, maxX);
    for (let y = minY; y <= maxY; y += stepY) {
      tryCandidate(minX, y, (penalty += 0.05));
      tryCandidate(midColX, y, (penalty += 0.05));
      tryCandidate(maxX, y, (penalty += 0.05));
    }
  }

  out.x = snapPx(clamp(bestX, minX, maxX));
  out.y = snapPx(clamp(bestY, minY, maxY));
  out.w = safeW;
  out.h = chipH;
  return out;
}

function drawThermalDeltaHud(
  ctx: CanvasRenderingContext2D,
  pinCount: number,
  focusIdx: number,
  peakTempC: number,
  thermalThresholdC: number,
  placedRects: ChipRectPool,
  hasFeedbackToast: boolean,
): void {
  if (pinCount <= 0) {
    return;
  }
  const roundedPeakC = Math.round(peakTempC);
  const focusTempC = THERMAL_PIN_TEMPS_SCRATCH[focusIdx];
  const deltaVsPeakC = focusTempC - roundedPeakC;
  const isHotFocus = focusTempC >= thermalThresholdC;
  const focusAccent = isHotFocus
    ? FLAME_ACCENT
    : THERMAL_PIN_COLORS[focusIdx % THERMAL_PIN_COLORS.length];

  let minPinTempC = THERMAL_PIN_TEMPS_SCRATCH[0];
  let maxPinTempC = minPinTempC;
  for (let i = 1; i < pinCount; i++) {
    const tC = THERMAL_PIN_TEMPS_SCRATCH[i];
    if (tC < minPinTempC) minPinTempC = tC;
    if (tC > maxPinTempC) maxPinTempC = tC;
  }
  const spanC = maxPinTempC - minPinTempC;

  // Uses U+2206 (INCREMENT) & U+2212 (MINUS) which live natively in IBM Plex Mono's subset.
  const prefixToken = "\u2206T ";
  const pinToken = `S${focusIdx + 1}`;
  const deltaToken = ` ${formatThermalDeltaPeak(deltaVsPeakC)}`;
  const fullRefToken = ` vs PEAK ${roundedPeakC}°C`;
  const compactRefToken = ` vs PK ${roundedPeakC}°C`;
  const spanSepToken = pinCount >= 2 ? " | " : "";
  const spanToken = pinCount >= 2 ? `SPAN ${spanC}°C` : "";

  const labelFont = `600 7.4px ${MONO_FONT}`;
  const pinFont = `700 7.6px ${MONO_FONT}`;
  const valueFont = `700 7.6px ${MONO_FONT}`;
  const mutedFont = `500 7.3px ${MONO_FONT}`;
  const spanFont = `600 7.4px ${MONO_FONT}`;

  ctx.save();
  ctx.font = labelFont;
  const prefixW = ctx.measureText(prefixToken).width;
  ctx.font = pinFont;
  const pinW = ctx.measureText(pinToken).width;
  ctx.font = valueFont;
  const deltaW = ctx.measureText(deltaToken).width;
  ctx.font = mutedFont;
  const fullRefW = ctx.measureText(fullRefToken).width;
  const compactRefW = ctx.measureText(compactRefToken).width;
  const spanSepW = spanSepToken ? ctx.measureText(spanSepToken).width : 0;
  ctx.font = spanFont;
  const spanW = spanToken ? ctx.measureText(spanToken).width : 0;

  const maxStripW = THERMAL_CONTENT_MAX_X - 14;
  const useCompactRef =
    prefixW + pinW + deltaW + fullRefW + spanSepW + spanW + 16 > maxStripW;
  const refToken = useCompactRef ? compactRefToken : fullRefToken;
  const refW = useCompactRef ? compactRefW : fullRefW;
  const totalTextW = prefixW + pinW + deltaW + refW + spanSepW + spanW;
  const stripW = Math.min(maxStripW, totalTextW + 15.5);
  const stripH = 14;

  // Primary placement: upper-left (y = 27) aligned symmetrically with AMB 27°C on upper-right;
  // auto-shifts cleanly if an existing fire/rejection badge occupies the upper-left corner.
  const cand0Y = 27;
  const cand1Y = hasFeedbackToast ? snapPx(VIRTUAL_H - 55) : snapPx(VIRTUAL_H - 38.5);
  const cand2Y = 44;
  const stripX = 10;
  let stripY = cand0Y;
  const ov0 = poolOverlapArea(stripX, cand0Y, stripW, stripH, placedRects, 2);
  if (ov0 > 0) {
    const ov1 = poolOverlapArea(stripX, cand1Y, stripW, stripH, placedRects, 2);
    const ov2 = poolOverlapArea(stripX, cand2Y, stripW, stripH, placedRects, 2);
    if (ov1 <= ov0 && ov1 <= ov2) {
      stripY = cand1Y;
    } else if (ov2 < ov0) {
      stripY = cand2Y;
    }
  }
  stripY = snapPx(stripY);

  pushChipRect(placedRects, stripX, stripY, stripW, stripH);

  drawContrastHudPill(
    ctx,
    stripX,
    stripY,
    stripW,
    stripH,
    2.5,
    isHotFocus ? "rgba(255, 106, 26, 0.72)" : "rgba(148, 163, 184, 0.56)",
    { borderWidth: 0.7, outerCasingWidth: 2.4 },
  );

  ctx.fillStyle = focusAccent;
  ctx.beginPath();
  ctx.arc(stripX + 5.5, stripY + stripH * 0.5, 1.75, 0, Math.PI * 2);
  ctx.fill();

  const textY = stripY + stripH * 0.5 + 0.35;
  const startX = stripX + 10;
  const availW = Math.max(24, stripW - 13);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  if (totalTextW <= availW) {
    let cursorX = startX;
    ctx.font = labelFont;
    ctx.fillStyle = HUD_INK_MUTED;
    ctx.fillText(prefixToken, cursorX, textY);
    cursorX += prefixW;

    ctx.font = pinFont;
    ctx.fillStyle = focusAccent;
    ctx.fillText(pinToken, cursorX, textY);
    cursorX += pinW;

    ctx.font = valueFont;
    ctx.fillStyle = Math.abs(deltaVsPeakC) <= 25 && isHotFocus ? "#FFD8B8" : HUD_INK;
    ctx.fillText(deltaToken, cursorX, textY);
    cursorX += deltaW;

    ctx.font = mutedFont;
    ctx.fillStyle = HUD_INK_MUTED;
    ctx.fillText(refToken, cursorX, textY);
    cursorX += refW;

    if (spanToken) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
      ctx.fillText(spanSepToken, cursorX, textY);
      cursorX += spanSepW;

      ctx.font = spanFont;
      ctx.fillStyle = spanC >= 150 ? "#FFD8B8" : "#BAE6FD";
      ctx.fillText(spanToken, cursorX, textY);
    }
  } else {
    ctx.font = valueFont;
    ctx.fillStyle = HUD_INK;
    ctx.fillText(
      `${prefixToken}${pinToken}${deltaToken}${refToken}${spanSepToken}${spanToken}`,
      startX,
      textY,
      availW,
    );
  }
  ctx.restore();
}

function drawKeyboardFocusBrackets(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
): void {
  const r = 11.5;
  const arm = 3.5;
  ctx.beginPath();
  ctx.moveTo(hx - r, hy - r + arm);
  ctx.lineTo(hx - r, hy - r);
  ctx.lineTo(hx - r + arm, hy - r);
  ctx.moveTo(hx + r - arm, hy - r);
  ctx.lineTo(hx + r, hy - r);
  ctx.lineTo(hx + r, hy - r + arm);
  ctx.moveTo(hx - r, hy + r - arm);
  ctx.lineTo(hx - r, hy + r);
  ctx.lineTo(hx - r + arm, hy + r);
  ctx.moveTo(hx + r - arm, hy + r);
  ctx.lineTo(hx + r, hy + r);
  ctx.lineTo(hx + r, hy + r - arm);
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  ctx.strokeStyle = HUD_CASING_DARK;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = HUD_INK;
  ctx.lineWidth = 0.5;
  ctx.stroke();
}

function findLockedThermalPinIndex(
  hover: Point2D | null,
  isKeyboard: boolean | undefined,
  pins: readonly Point2D[],
): number {
  if (!hover || pins.length === 0) {
    return -1;
  }
  const hx = snapHairline(clamp(hover.x, 12, THERMAL_CONTENT_MAX_X - 8));
  const hy = snapHairline(clamp(hover.y, 30, VIRTUAL_H - 28));
  const hitTol = isKeyboard
    ? THERMAL_PIN_KEYBOARD_REMOVE_RADIUS
    : THERMAL_PIN_REMOVE_RADIUS;
  let bestIdx = -1;
  let bestDist = hitTol;
  for (let i = 0; i < pins.length; i++) {
    const px = snapHairline(clamp(pins[i].x, 12, THERMAL_CONTENT_MAX_X - 8));
    const py = snapHairline(clamp(pins[i].y, 30, VIRTUAL_H - 28));
    const dist = Math.hypot(px - hx, py - hy);
    if (dist <= bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function drawThermalSpotProbes(
  ctx: CanvasRenderingContext2D,
  probe: ThermalProbeRenderContext,
  thermalThresholdC: number,
  occupiedHudRects: ChipRectPool,
): void {
  const placedRects = THERMAL_PLACED_POOL;
  placedRects.count = 0;
  for (let i = 0; i < occupiedHudRects.count; i++) {
    const r = occupiedHudRects.items[i];
    pushChipRect(placedRects, r.x, r.y, r.w, r.h);
  }

  const hasFeedbackToast = Boolean(probe.feedback && probe.feedback.alpha > 0.02);
  // Reserve space for active feedback toast so pin callout tags and ΔT strip never overlap it
  if (hasFeedbackToast) {
    pushChipRect(
      placedRects,
      10,
      snapPx(VIRTUAL_H - 38.5),
      Math.min(THERMAL_CONTENT_MAX_X - 16, 178),
      14,
    );
  }

  const pinCount = Math.min(probe.pins.length, MAX_THERMAL_PINS);
  // Pre-compute clamped pin positions & sampled temperatures once per frame (zero heap allocations)
  for (let i = 0; i < pinCount; i++) {
    const px = snapHairline(clamp(probe.pins[i].x, 12, THERMAL_CONTENT_MAX_X - 8));
    const py = snapHairline(clamp(probe.pins[i].y, 30, VIRTUAL_H - 28));
    THERMAL_PIN_X_SCRATCH[i] = px;
    THERMAL_PIN_Y_SCRATCH[i] = py;
    THERMAL_PIN_TEMPS_SCRATCH[i] = Math.round(probe.sampleTempC(px, py));
    pushChipRect(placedRects, px - 6, py - 6, 12, 12);
  }
  if (probe.hover) {
    const preHx = snapHairline(clamp(probe.hover.x, 12, THERMAL_CONTENT_MAX_X - 8));
    const preHy = snapHairline(clamp(probe.hover.y, 30, VIRTUAL_H - 28));
    const pad = probe.isKeyboard ? 12 : 9;
    pushChipRect(placedRects, preHx - pad, preHy - pad, pad * 2, pad * 2);
  }

  const lockedPinIdx = findLockedThermalPinIndex(probe.hover, probe.isKeyboard, probe.pins);

  // 0. Burned-in FLIR monospace delta-T comparison HUD strip when 1+ thermal pins are placed
  if (pinCount > 0) {
    const focusIdx = lockedPinIdx !== -1 ? lockedPinIdx : pinCount - 1;
    drawThermalDeltaHud(
      ctx,
      pinCount,
      focusIdx,
      probe.peakTempC,
      thermalThresholdC,
      placedRects,
      hasFeedbackToast,
    );
  }

  // 1. Persistent numbered S1..S4 crosshair pins (pin index, sampled °C, and delta above 27°C ambient)
  for (let i = 0; i < pinCount; i++) {
    const px = THERMAL_PIN_X_SCRATCH[i];
    const py = THERMAL_PIN_Y_SCRATCH[i];
    const roundedTemp = THERMAL_PIN_TEMPS_SCRATCH[i];
    const deltaAmbText = formatThermalDeltaAmbient(roundedTemp);
    const isHot = roundedTemp >= thermalThresholdC;
    const accent = isHot ? FLAME_ACCENT : THERMAL_PIN_COLORS[i % THERMAL_PIN_COLORS.length];

    ctx.save();
    // Tactile optical lock-on ripple on pin placement (0.34s expo-out; disabled under reduced motion)
    if (!probe.isStatic) {
      const ageSec = probe.timeSec - probe.pins[i].placedAtSec;
      if (ageSec >= 0 && ageSec < 0.34) {
        const p = ageSec / 0.34;
        const inv = 1 - p;
        const eased = 1 - inv * inv * inv;
        const pulseR = 4.5 + eased * 7.5;
        const pulseAlpha = (1 - eased) * 0.72;
        ctx.strokeStyle = `rgba(255, 255, 255, ${(pulseAlpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, pulseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = pulseAlpha;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(px, py, pulseR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Razor-sharp 1-physical-pixel hairline crosshair + symmetric 3px dark casing (2x backing)
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    ctx.beginPath();
    ctx.moveTo(px - 8, py);
    ctx.lineTo(px - 3, py);
    ctx.moveTo(px + 3, py);
    ctx.lineTo(px + 8, py);
    ctx.moveTo(px, py - 8);
    ctx.lineTo(px, py - 3);
    ctx.moveTo(px, py + 3);
    ctx.lineTo(px, py + 8);
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Inner precision diamond ring (exact physical pixel crispness)
    ctx.beginPath();
    ctx.moveTo(px, py - 3.5);
    ctx.lineTo(px + 3.5, py);
    ctx.lineTo(px, py + 3.5);
    ctx.lineTo(px - 3.5, py);
    ctx.closePath();
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Dark-cased sub-pixel-snapped optical center dot (stays crisp on #ffffff White Hot & Arctic ice)
    ctx.fillStyle = "rgba(2, 4, 9, 0.96)";
    ctx.beginPath();
    ctx.arc(px, py, 1.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(px, py, 1.0, 0, Math.PI * 2);
    ctx.fill();

    // Compact live readout tag: S1 482°C (+455°C) (strictly clamped inside 768x432 frame)
    const pinIdxToken = `S${i + 1}`;
    const pinTempToken = ` ${roundedTemp}°C`;
    const pinDeltaToken = ` (${deltaAmbText})`;
    const pinIdxFont = `700 7.6px ${MONO_FONT}`;
    const pinTempFont = `600 7.6px ${MONO_FONT}`;
    const pinDeltaFont = `500 7.2px ${MONO_FONT}`;
    ctx.font = pinIdxFont;
    const idxW = ctx.measureText(pinIdxToken).width;
    ctx.font = pinTempFont;
    const tempW = ctx.measureText(pinTempToken).width;
    ctx.font = pinDeltaFont;
    const deltaW = ctx.measureText(pinDeltaToken).width;
    const totalLabelW = idxW + tempW + deltaW;
    const chipW = Math.min(THERMAL_CONTENT_MAX_X - 18, totalLabelW + 13.5);
    const chipH = 13.5;
    const rect = placeThermalChipClampedInto(
      THERMAL_CHIP_OUT_SCRATCH,
      px,
      py,
      chipW,
      chipH,
      placedRects,
      8.5,
      5,
    );
    pushChipRect(placedRects, rect.x, rect.y, rect.w, rect.h);

    // Subtle dark-cased hairline connector from crosshair edge to clamped callout tag
    const nearestX = clamp(px, rect.x + 2, rect.x + rect.w - 2);
    const nearestY = clamp(py, rect.y + 2, rect.y + rect.h - 2);
    const dx = nearestX - px;
    const dy = nearestY - py;
    const dist = Math.hypot(dx, dy);
    if (dist > 6.5) {
      const ux = dx / dist;
      const uy = dy / dist;
      ctx.beginPath();
      ctx.moveTo(px + ux * 5, py + uy * 5);
      ctx.lineTo(nearestX, nearestY);
      ctx.strokeStyle = "rgba(2, 4, 9, 0.94)";
      ctx.lineWidth = 2.1;
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }

    drawContrastHudPill(ctx, rect.x, rect.y, rect.w, rect.h, 2.5, accent, {
      borderWidth: 0.8,
      outerCasingWidth: 2.6,
    });

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(rect.x + 4.8, rect.y + rect.h * 0.5, 1.65, 0, Math.PI * 2);
    ctx.fill();

    const textY = rect.y + rect.h * 0.5 + 0.3;
    const textStartX = rect.x + 8.8;
    const availW = Math.max(16, rect.w - 11.5);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    if (totalLabelW <= availW) {
      ctx.font = pinIdxFont;
      ctx.fillStyle = accent;
      ctx.fillText(pinIdxToken, textStartX, textY);
      ctx.font = pinTempFont;
      ctx.fillStyle = HUD_INK;
      ctx.fillText(pinTempToken, textStartX + idxW, textY);
      ctx.font = pinDeltaFont;
      ctx.fillStyle = isHot ? "#FFD8B8" : HUD_INK_MUTED;
      ctx.fillText(pinDeltaToken, textStartX + idxW + tempW, textY);
    } else {
      ctx.font = pinTempFont;
      ctx.fillStyle = HUD_INK;
      ctx.fillText(`${pinIdxToken}${pinTempToken}${pinDeltaToken}`, textStartX, textY, availW);
    }
    ctx.restore();
  }

  // 2. Transient burned-in pin-limit / clear-all feedback toast (above bottom OSD bar)
  if (hasFeedbackToast && probe.feedback) {
    const fb = probe.feedback;
    const isLimit = fb.tone === "limit";
    const fbAccent = isLimit ? FLAME_ACCENT : "#34d399";
    ctx.save();
    ctx.globalAlpha = clamp(fb.alpha, 0, 1);
    ctx.font = `600 7.8px ${MONO_FONT}`;
    const fbW = Math.min(THERMAL_CONTENT_MAX_X - 16, ctx.measureText(fb.text).width + 16);
    const fbH = 14;
    const fbX = 10;
    const fbY = snapPx(VIRTUAL_H - 38.5);
    drawContrastHudPill(
      ctx,
      fbX,
      fbY,
      fbW,
      fbH,
      2.5,
      isLimit ? "rgba(255, 106, 26, 0.78)" : "rgba(52, 211, 153, 0.68)",
      { borderWidth: 0.75, outerCasingWidth: 2.4 },
    );

    ctx.fillStyle = fbAccent;
    ctx.beginPath();
    ctx.arc(fbX + 6, fbY + fbH * 0.5, 1.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = HUD_INK;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(fb.text, fbX + 10.5, fbY + fbH * 0.5 + 0.3, Math.max(20, fbW - 14));
    ctx.restore();
  }

  // 3. Live hover / keyboard crosshair + floating radiometric pill (SPOT 482°C (+455°C))
  if (!probe.hover) {
    return;
  }
  const hx = snapHairline(clamp(probe.hover.x, 12, THERMAL_CONTENT_MAX_X - 8));
  const hy = snapHairline(clamp(probe.hover.y, 30, VIRTUAL_H - 28));

  // Avoid double-stacking SPOT over an existing S1..S4 pin; lock brackets match exact click/Enter unpin radius
  if (lockedPinIdx !== -1) {
    ctx.save();
    drawKeyboardFocusBrackets(
      ctx,
      THERMAL_PIN_X_SCRATCH[lockedPinIdx],
      THERMAL_PIN_Y_SCRATCH[lockedPinIdx],
    );
    ctx.restore();
    return;
  }

  const spotTempC = probe.sampleTempC(hx, hy);
  const roundedSpot = Math.round(spotTempC);
  const deltaAmbText = formatThermalDeltaAmbient(roundedSpot);
  const isOverThr = roundedSpot >= thermalThresholdC;
  const accent = isOverThr ? FLAME_ACCENT : "#38bdf8";
  const borderCol = isOverThr ? "rgba(255, 106, 26, 0.94)" : "rgba(56, 189, 248, 0.9)";
  const spotTagToken = "SPOT";
  const spotTempToken = ` ${roundedSpot}°C`;
  const spotDeltaToken = ` (${deltaAmbText})`;

  ctx.save();
  // Crisp 1px physical (0.5 virtual at 2x backing) reticle with symmetric 3px (1.5 virtual) obsidian casing
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
  ctx.moveTo(hx - 11.5, hy);
  ctx.lineTo(hx - 3.5, hy);
  ctx.moveTo(hx + 3.5, hy);
  ctx.lineTo(hx + 11.5, hy);
  ctx.moveTo(hx, hy - 11.5);
  ctx.lineTo(hx, hy - 3.5);
  ctx.moveTo(hx, hy + 3.5);
  ctx.lineTo(hx, hy + 11.5);
  ctx.strokeStyle = "rgba(2, 4, 9, 0.94)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Precision 1px corner caliper ticks around the spot-probe ring
  ctx.beginPath();
  ctx.moveTo(hx - 7.0, hy - 7.0);
  ctx.lineTo(hx - 5.1, hy - 5.1);
  ctx.moveTo(hx + 7.0, hy - 7.0);
  ctx.lineTo(hx + 5.1, hy - 5.1);
  ctx.moveTo(hx - 7.0, hy + 7.0);
  ctx.lineTo(hx - 5.1, hy + 5.1);
  ctx.moveTo(hx + 7.0, hy + 7.0);
  ctx.lineTo(hx + 5.1, hy + 5.1);
  ctx.strokeStyle = "rgba(2, 4, 9, 0.94)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = "rgba(243, 244, 246, 0.9)";
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // Dark-cased precision center pip so exact pixel target stays razor-clear over pure #ffffff White Hot
  ctx.fillStyle = "rgba(2, 4, 9, 0.96)";
  ctx.beginPath();
  ctx.arc(hx, hy, 1.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(hx, hy, 0.85, 0, Math.PI * 2);
  ctx.fill();

  if (probe.isKeyboard) {
    drawKeyboardFocusBrackets(ctx, hx, hy);
  }

  const spotTagFont = `700 7.6px ${MONO_FONT}`;
  const spotTempFont = `600 7.8px ${MONO_FONT}`;
  const spotDeltaFont = `500 7.3px ${MONO_FONT}`;
  ctx.font = spotTagFont;
  const sTagW = ctx.measureText(spotTagToken).width;
  ctx.font = spotTempFont;
  const sTempW = ctx.measureText(spotTempToken).width;
  ctx.font = spotDeltaFont;
  const sDeltaW = ctx.measureText(spotDeltaToken).width;
  const spotTotalW = sTagW + sTempW + sDeltaW;
  const pillW = Math.min(THERMAL_CONTENT_MAX_X - 18, spotTotalW + 15);
  const pillH = 14.5;
  const pillRect = placeThermalChipClampedInto(
    THERMAL_CHIP_OUT_SCRATCH,
    hx,
    hy,
    pillW,
    pillH,
    placedRects,
    9,
    6,
  );

  // If collision avoidance displaced the hover SPOT pill clear of nearby pins/badges, draw a hairline leader
  const spotNearX = clamp(hx, pillRect.x + 2, pillRect.x + pillRect.w - 2);
  const spotNearY = clamp(hy, pillRect.y + 2, pillRect.y + pillRect.h - 2);
  const spotDx = spotNearX - hx;
  const spotDy = spotNearY - hy;
  const spotDist = Math.hypot(spotDx, spotDy);
  if (spotDist > 11) {
    const ux = spotDx / spotDist;
    const uy = spotDy / spotDist;
    ctx.beginPath();
    ctx.moveTo(hx + ux * 6, hy + uy * 6);
    ctx.lineTo(spotNearX, spotNearY);
    ctx.strokeStyle = "rgba(2, 4, 9, 0.94)";
    ctx.lineWidth = 2.1;
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  drawContrastHudPill(ctx, pillRect.x, pillRect.y, pillRect.w, pillRect.h, 2.8, borderCol, {
    borderWidth: 0.85,
    outerCasingWidth: 2.6,
  });

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(pillRect.x + 5.6, pillRect.y + pillRect.h * 0.5, 1.85, 0, Math.PI * 2);
  ctx.fill();

  const pillTextY = pillRect.y + pillRect.h * 0.5 + 0.35;
  const pillStartX = pillRect.x + 10.2;
  const pillAvailW = Math.max(16, pillRect.w - 13);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  if (spotTotalW <= pillAvailW) {
    ctx.font = spotTagFont;
    ctx.fillStyle = accent;
    ctx.fillText(spotTagToken, pillStartX, pillTextY);
    ctx.font = spotTempFont;
    ctx.fillStyle = HUD_INK;
    ctx.fillText(spotTempToken, pillStartX + sTagW, pillTextY);
    ctx.font = spotDeltaFont;
    ctx.fillStyle = isOverThr ? "#FFD8B8" : HUD_INK_MUTED;
    ctx.fillText(spotDeltaToken, pillStartX + sTagW + sTempW, pillTextY);
  } else {
    ctx.font = spotTempFont;
    ctx.fillStyle = HUD_INK;
    ctx.fillText(
      `${spotTagToken}${spotTempToken}${spotDeltaToken}`,
      pillStartX,
      pillTextY,
      pillAvailW,
    );
  }
  ctx.restore();
}

function renderThermalMode(
  ctx: CanvasRenderingContext2D,
  state: VisionState,
  dyn: FlameDynamics,
  isFire: boolean,
  displayConf: number,
  peakTempC: number,
  t: number,
  isStatic: boolean,
  liveEyeDrawn: boolean,
  eyeFrame: RobotEyeFrame | null,
  probe: ThermalProbeRenderContext | null,
  hudCache: HudStaticCache | null = null,
): void {
  const { flicker, w1, w2, w3, hPulse } = dyn;
  const isDecoy = state.scenario === "decoy_plate";
  const isSteam = state.scenario === "steam_plume";
  const isFryer = state.stationKind === "fryers";
  const isCounter = state.stationKind === "counter";
  const pal = THERMAL_PALETTE_META[state.thermalPalette];
  const occupiedHudRects = THERMAL_OCCUPIED_POOL;
  occupiedHudRects.count = 0;

  if (liveEyeDrawn) {
    // P0.5: Zero double-darkening wash — let the live FLIR 3D thermal canvas shine crisply
    drawThermalAmbientPill(ctx);
  } else {
  // 1. Cool ambient background (27°C) in active FLIR palette
  const wallGrad = ctx.createLinearGradient(0, 0, 0, 112);
  wallGrad.addColorStop(0, pal.wallStops[0]);
  wallGrad.addColorStop(0.55, pal.wallStops[1]);
  wallGrad.addColorStop(1, pal.wallStops[2]);
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, VIRTUAL_W, 112);

  // Faint thermal structural lines on backsplash & hood
  ctx.strokeStyle = pal.gridStroke;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  for (let row = 0; row < 5; row++) {
    const y = 20 + row * 20;
    ctx.moveTo(0, y);
    ctx.lineTo(VIRTUAL_W, y);
    const offset = row % 2 === 0 ? 0 : 24;
    for (let x = offset; x < VIRTUAL_W; x += 48) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, Math.min(108, y + 20));
    }
  }
  ctx.stroke();

  ctx.fillStyle = pal.hoodFill;
  ctx.fillRect(0, 0, VIRTUAL_W, 14);
  ctx.fillStyle = pal.hoodHighlight;
  ctx.fillRect(0, 13, VIRTUAL_W, 1);

  // Cool counter surface
  const deckGrad = ctx.createLinearGradient(0, 106, 0, VIRTUAL_H);
  deckGrad.addColorStop(0, pal.deckStops[0]);
  deckGrad.addColorStop(0.2, pal.deckStops[1]);
  deckGrad.addColorStop(0.7, pal.deckStops[2]);
  deckGrad.addColorStop(1, pal.deckStops[3]);
  ctx.fillStyle = deckGrad;
  ctx.fillRect(0, 106, VIRTUAL_W, VIRTUAL_H - 106);

  ctx.fillStyle = pal.seamStroke;
  ctx.fillRect(0, 106, VIRTUAL_W, 1);
  ctx.strokeStyle = pal.gridStroke;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(54, 107);
  ctx.lineTo(14, 194);
  ctx.moveTo(330, 107);
  ctx.lineTo(354, 194);
  ctx.stroke();

  // Radiant heat plume & counter spill in active FLIR palette
  if (isFire) {
    const wallHeat = ctx.createRadialGradient(PAN_CX, 110, 14, PAN_CX, 98, 152);
    wallHeat.addColorStop(0, `rgba(${pal.fireGlowRgb[0]}, ${(0.44 * flicker).toFixed(3)})`);
    wallHeat.addColorStop(0.42, `rgba(${pal.fireGlowRgb[1]}, ${(0.3 * flicker).toFixed(3)})`);
    wallHeat.addColorStop(0.78, `rgba(${pal.fireGlowRgb[2]}, ${(0.18 * flicker).toFixed(3)})`);
    wallHeat.addColorStop(1, "rgba(12, 9, 44, 0)");
    ctx.fillStyle = wallHeat;
    ctx.fillRect(0, 0, VIRTUAL_W, 116);

    const deckHeat = ctx.createRadialGradient(PAN_CX, 156, 24, PAN_CX, 156, 148);
    deckHeat.addColorStop(0, `rgba(${pal.fireGlowRgb[0]}, ${(0.38 * flicker).toFixed(3)})`);
    deckHeat.addColorStop(0.48, `rgba(${pal.fireGlowRgb[1]}, ${(0.28 * flicker).toFixed(3)})`);
    deckHeat.addColorStop(0.82, `rgba(${pal.fireGlowRgb[2]}, 0.14)`);
    deckHeat.addColorStop(1, "rgba(12, 9, 44, 0)");
    ctx.fillStyle = deckHeat;
    ctx.fillRect(0, 106, VIRTUAL_W, 96);
  } else if (isSteam) {
    const steamAmbient = ctx.createRadialGradient(PAN_CX, 124, 16, PAN_CX, 120, 118);
    steamAmbient.addColorStop(0, `rgba(${pal.steamGlowRgb[0]}, 0.24)`);
    steamAmbient.addColorStop(0.55, `rgba(${pal.steamGlowRgb[1]}, 0.14)`);
    steamAmbient.addColorStop(1, "rgba(12, 9, 44, 0)");
    ctx.fillStyle = steamAmbient;
    ctx.fillRect(0, 30, VIRTUAL_W, 165);
  } else if (state.extinguished) {
    const residHeat = ctx.createRadialGradient(PAN_CX, 150, 18, PAN_CX, 150, 108);
    residHeat.addColorStop(0, `rgba(${pal.residGlowRgb[0]}, 0.34)`);
    residHeat.addColorStop(0.55, `rgba(${pal.residGlowRgb[1]}, 0.18)`);
    residHeat.addColorStop(1, "rgba(12, 9, 44, 0)");
    ctx.fillStyle = residHeat;
    ctx.fillRect(0, 96, VIRTUAL_W, 106);
  }

  // Ambient 27°C indicator pill aligned to upper-right thermal rail
  drawThermalAmbientPill(ctx);

  // 2. Zone-Aware Station Surface (Fryer Vat vs Cast-Iron Grate vs Brushed Prep Counter)
  if (isFryer && !isSteam) {
    drawFryerBasketThermal(ctx, isFire, state.extinguished, state.thermalPalette);
  } else if (isCounter) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(88, 122);
    ctx.lineTo(292, 122);
    ctx.lineTo(310, 182);
    ctx.lineTo(70, 182);
    ctx.closePath();
    ctx.fillStyle = isFire ? `rgba(${pal.fireGlowRgb[1]}, 0.32)` : pal.grateCool[1];
    ctx.fill();
    ctx.strokeStyle = pal.seamStroke;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  } else {
    // Cast-iron grill grate (140°C when fire active, ~65°C under boiling pot)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(96, 120);
    ctx.lineTo(284, 120);
    ctx.lineTo(306, 184);
    ctx.lineTo(74, 184);
    ctx.closePath();
    const grateBg = ctx.createRadialGradient(PAN_CX, 152, 16, PAN_CX, 152, 120);
    if (isFire) {
      grateBg.addColorStop(0, pal.grateHot[0]);
      grateBg.addColorStop(0.58, pal.grateHot[1]);
      grateBg.addColorStop(1, pal.grateHot[2]);
    } else if (isSteam || state.extinguished) {
      grateBg.addColorStop(0, pal.grateWarm[0]);
      grateBg.addColorStop(1, pal.grateWarm[1]);
    } else {
      grateBg.addColorStop(0, pal.grateCool[0]);
      grateBg.addColorStop(1, pal.grateCool[1]);
    }
    ctx.fillStyle = grateBg;
    ctx.fill();
    ctx.strokeStyle = isFire
      ? pal.grateStroke[0]
      : isSteam || state.extinguished
        ? pal.grateStroke[1]
        : pal.grateStroke[2];
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(PAN_CX, 152, 72, 22, 0, 0, Math.PI * 2);
    ctx.fillStyle = isFire ? pal.grateHot[0] : pal.grateCool[1];
    ctx.fill();

    ctx.strokeStyle = isFire
      ? pal.grateBar[0]
      : isSteam || state.extinguished
        ? pal.grateBar[1]
        : pal.grateBar[2];
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(86, 152);
    ctx.lineTo(294, 152);
    ctx.moveTo(PAN_CX, 121);
    ctx.lineTo(PAN_CX, 183);
    ctx.moveTo(104, 124);
    ctx.lineTo(154, 141);
    ctx.moveTo(276, 124);
    ctx.lineTo(226, 141);
    ctx.moveTo(84, 180);
    ctx.lineTo(148, 162);
    ctx.moveTo(296, 180);
    ctx.lineTo(232, 162);
    ctx.stroke();
    ctx.restore();

    if (isFire) {
      ctx.save();
      ctx.fillStyle = pal.grateBar[0];
      ctx.beginPath();
      ctx.arc(274, 174, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `500 8px ${MONO_FONT}`;
      ctx.fillStyle = "rgba(226, 232, 240, 0.9)";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText("140°C", 279, 174);
      ctx.restore();
      pushChipRect(occupiedHudRects, 270, 168, 34, 12);
    }
  }

  // 3. Cool ambient side-plate (prominent in decoy_plate, subtle side reference in fire)
  if (!isSteam) {
    drawDecoyPlateThermal(
      ctx,
      isDecoy,
      SENSITIVITY_META[state.sensitivity].thermalThresholdC,
      state.thermalPalette,
    );
    if (!isDecoy) {
      pushChipRect(occupiedHudRects, 10, 176, 170, 16);
    }
  }

  // 4. Primary Cooking Vessel (Boiling Pot in steam_plume, Fryer Rim in fryers, Skillet otherwise)
  if (isSteam) {
    drawBoilingPotThermal(ctx, t, isStatic, state.thermalPalette);
  } else if (!isFryer) {
    ctx.save();
    // Riveted handle with thermal conduction falloff
    ctx.beginPath();
    ctx.moveTo(PAN_CX + PAN_RX - 4, PAN_CY + 3);
    ctx.lineTo(324, 152);
    ctx.quadraticCurveTo(332, 155, 326, 160);
    ctx.lineTo(PAN_CX + PAN_RX - 8, PAN_CY + 11);
    ctx.closePath();
    const handleTherm = ctx.createLinearGradient(PAN_CX + PAN_RX - 4, PAN_CY, 328, 158);
    if (isFire) {
      handleTherm.addColorStop(0, pal.handleHot[0]);
      handleTherm.addColorStop(0.32, pal.handleHot[1]);
      handleTherm.addColorStop(0.68, pal.handleHot[2]);
      handleTherm.addColorStop(1, pal.handleHot[3]);
    } else if (state.extinguished) {
      handleTherm.addColorStop(0, pal.handleExt[0]);
      handleTherm.addColorStop(0.5, pal.handleExt[1]);
      handleTherm.addColorStop(1, pal.handleExt[2]);
    } else {
      handleTherm.addColorStop(0, pal.handleCool[0]);
      handleTherm.addColorStop(1, pal.handleCool[1]);
    }
    ctx.fillStyle = handleTherm;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 0.75;
    ctx.stroke();

    // Skillet wall
    ctx.beginPath();
    ctx.ellipse(PAN_CX, PAN_CY, PAN_RX, PAN_RY, 0, 0, Math.PI);
    ctx.lineTo(PAN_CX - PAN_RX + 4, PAN_CY + 13);
    ctx.ellipse(PAN_CX, PAN_CY + 13, PAN_RX - 4, PAN_RY * 0.86, 0, Math.PI, 0, true);
    ctx.closePath();
    const skirtTherm = ctx.createLinearGradient(PAN_CX - PAN_RX, PAN_CY, PAN_CX + PAN_RX, PAN_CY);
    if (isFire) {
      skirtTherm.addColorStop(0, pal.panSkirtHot[0]);
      skirtTherm.addColorStop(0.3, pal.panSkirtHot[1]);
      skirtTherm.addColorStop(0.55, pal.panSkirtHot[2]);
      skirtTherm.addColorStop(0.8, pal.panSkirtHot[3]);
      skirtTherm.addColorStop(1, pal.panSkirtHot[4]);
    } else if (state.extinguished) {
      skirtTherm.addColorStop(0, pal.panSkirtExt[0]);
      skirtTherm.addColorStop(0.5, pal.panSkirtExt[1]);
      skirtTherm.addColorStop(1, pal.panSkirtExt[2]);
    } else {
      skirtTherm.addColorStop(0, pal.panSkirtCool[0]);
      skirtTherm.addColorStop(0.5, pal.panSkirtCool[1]);
      skirtTherm.addColorStop(1, pal.panSkirtCool[2]);
    }
    ctx.fillStyle = skirtTherm;
    ctx.fill();

    // Skillet rim
    ctx.beginPath();
    ctx.ellipse(PAN_CX, PAN_CY, PAN_RX, PAN_RY, 0, 0, Math.PI * 2);
    ctx.fillStyle = isFire ? pal.panRim[0] : state.extinguished ? pal.panRim[1] : pal.panRim[2];
    ctx.fill();

    // Inner cooking basin
    ctx.beginPath();
    ctx.ellipse(PAN_CX, PAN_CY + 1.2, PAN_RX - 5.2, PAN_RY - 3, 0, 0, Math.PI * 2);
    const basinTherm = ctx.createRadialGradient(PAN_CX, PAN_CY + 2, 4, PAN_CX, PAN_CY + 1, PAN_RX - 5);
    if (isFire) {
      basinTherm.addColorStop(0, pal.basinHot[0]);
      basinTherm.addColorStop(0.45, pal.basinHot[1]);
      basinTherm.addColorStop(0.82, pal.basinHot[2]);
      basinTherm.addColorStop(1, pal.basinHot[3]);
    } else if (state.extinguished) {
      basinTherm.addColorStop(0, pal.basinExt[0]);
      basinTherm.addColorStop(1, pal.basinExt[1]);
    } else {
      basinTherm.addColorStop(0, pal.basinCool[0]);
      basinTherm.addColorStop(1, pal.basinCool[1]);
    }
    ctx.fillStyle = basinTherm;
    ctx.fill();
    ctx.restore();
  }
  }

  // 5. Scenario Thermal Overlays (482°C Flame vs 26°C Decoy Plate vs 92°C Steam vs Clear)
  if (isFire) {
    if (!liveEyeDrawn) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    const plumeBloom = ctx.createRadialGradient(PAN_CX, 120, 8, PAN_CX, 118, 86);
    plumeBloom.addColorStop(0, `rgba(${pal.flameBloomRgb[0]}, ${(0.38 * flicker).toFixed(3)})`);
    plumeBloom.addColorStop(0.45, `rgba(${pal.flameBloomRgb[1]}, ${(0.24 * flicker).toFixed(3)})`);
    plumeBloom.addColorStop(1, `rgba(${pal.flameBloomRgb[2]}, 0)`);
    ctx.fillStyle = plumeBloom;
    ctx.beginPath();
    ctx.arc(PAN_CX, 118, 86, 0, Math.PI * 2);
    ctx.fill();

    const outerTherm = ctx.createLinearGradient(PAN_CX, PAN_CY + 6, PAN_CX, 74);
    outerTherm.addColorStop(0, pal.flameOuter[0]);
    outerTherm.addColorStop(0.45, pal.flameOuter[1]);
    outerTherm.addColorStop(0.85, pal.flameOuter[2]);
    outerTherm.addColorStop(1, pal.flameOuter[3]);
    ctx.fillStyle = outerTherm;
    drawFlameTongue(ctx, PAN_CX - 16, PAN_CY + 2, 36, 48 + hPulse * 0.5, -5 + w2 * 0.6, w1 * 0.5);
    drawFlameTongue(ctx, PAN_CX + 17, PAN_CY + 2, 34, 46 - hPulse * 0.35, 6 - w1 * 0.5, w2 * 0.5);
    drawFlameTongue(ctx, PAN_CX, PAN_CY + 4, 54, 63 + hPulse, w1 * 0.75, w2);

    const midTherm = ctx.createLinearGradient(PAN_CX, PAN_CY + 4, PAN_CX, 88);
    midTherm.addColorStop(0, pal.flameMid[0]);
    midTherm.addColorStop(0.55, pal.flameMid[1]);
    midTherm.addColorStop(1, pal.flameMid[2]);
    ctx.fillStyle = midTherm;
    drawFlameTongue(ctx, PAN_CX - 9, PAN_CY + 3, 28, 44 + hPulse * 0.6, -2 + w3, -w2 * 0.5);
    drawFlameTongue(ctx, PAN_CX + 9, PAN_CY + 3, 26, 41 - hPulse * 0.4, 3 + w2 * 0.6, w3 * 0.5);
    drawFlameTongue(ctx, PAN_CX, PAN_CY + 4, 35, 51 + hPulse * 0.75, w2 * 0.5, w3);

    const coreTherm = ctx.createLinearGradient(PAN_CX, PAN_CY + 4, PAN_CX, 108);
    coreTherm.addColorStop(0, pal.flameCore[0]);
    coreTherm.addColorStop(0.55, pal.flameCore[1]);
    coreTherm.addColorStop(1, pal.flameCore[2]);
    ctx.fillStyle = coreTherm;
    drawFlameTongue(ctx, PAN_CX, PAN_CY + 4, 24, 33 + hPulse * 0.38, w3 * 0.4, -w1 * 0.3);

    for (let i = 0; i < EMBER_SEEDS.length; i++) {
      const seed = EMBER_SEEDS[i];
      const progress = isStatic ? seed.phase : (seed.phase + t * seed.speed) % 1;
      const ex =
        PAN_CX +
        seed.xOffset +
        Math.sin(progress * Math.PI * 2 + seed.swayFreq) * seed.swayAmp;
      const ey = PAN_CY - 8 - progress * 72;
      const eAlpha = Math.sin(progress * Math.PI) * 0.88;
      ctx.fillStyle = `rgba(${pal.emberRgb}, ${eAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, seed.radius * (1 - progress * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (state.kitchenState === "arm_deploying") {
      drawDeployingArmFallback(ctx, state.deployProgress, "thermal", pal);
    }
    }

    drawPrecisionReticleBox(ctx, dyn.bx, dyn.by, dyn.bw, dyn.bh, {
      bracketColor: state.thermalPalette === "white_hot" ? FLAME_ACCENT : "#FFE082",
      hairlineColor:
        state.thermalPalette === "white_hot"
          ? "rgba(255, 106, 26, 0.72)"
          : "rgba(255, 224, 130, 0.68)",
      cornerLen: 10,
      showMidTicks: true,
    });

    const projectedPeak = eyeFrame?.peakPoint;
    const hasProjectedPeak =
      projectedPeak !== null &&
      projectedPeak !== undefined &&
      Number.isFinite(projectedPeak.x) &&
      Number.isFinite(projectedPeak.y);
    const peakX = snapPx(
      hasProjectedPeak
        ? clamp(
            projectedPeak.x,
            dyn.bx + 4,
            Math.min(THERMAL_CONTENT_MAX_X - 6, dyn.bx + dyn.bw - 4),
          )
        : eyeFrame?.fireBox
          ? dyn.bx + dyn.bw * 0.5 + w2 * 0.2
          : PAN_CX + w2 * 0.35,
    );
    const peakY = snapPx(
      hasProjectedPeak
        ? clamp(projectedPeak.y, dyn.by + 4, dyn.by + dyn.bh - 4)
        : eyeFrame?.fireBox
          ? dyn.by + dyn.bh * 0.44 + hPulse * 0.14
          : 118 + hPulse * 0.18,
    );

    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(peakX, peakY, 4.5, 0, Math.PI * 2);
    ctx.moveTo(peakX - 9, peakY);
    ctx.lineTo(peakX - 3, peakY);
    ctx.moveTo(peakX + 3, peakY);
    ctx.lineTo(peakX + 9, peakY);
    ctx.moveTo(peakX, peakY - 9);
    ctx.lineTo(peakX, peakY - 3);
    ctx.moveTo(peakX, peakY + 3);
    ctx.lineTo(peakX, peakY + 9);
    // Exact physical-pixel-aligned 4px dark casing + 2px white peak crosshair (pops cleanly over #fffdf5 white-hot core)
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.0;
    ctx.stroke();

    const roundedPeakTempC = Math.round(peakTempC);
    const autoDeployTriggered = displayConf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT;
    const isDeploying = state.kitchenState === "arm_deploying";
    const isApproach = state.kitchenState === "approach";
    const armDegSuffix =
      state.armAngleDeg > 0 && state.armAngleDeg < 180 ? ` ${state.armAngleDeg}°` : "";
    const fireBadgeText = isDeploying
      ? `180° ARM DEPLOYING${armDegSuffix}`
      : isApproach
        ? `APPROACH ${displayConf.toFixed(1)}%`
        : autoDeployTriggered
          ? `FIRE ${displayConf.toFixed(1)}% | AUTO >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
          : `FIRE ${displayConf.toFixed(1)}%`;
    ctx.font = `600 9px ${MONO_FONT}`;
    const fireBadgeW = ctx.measureText(fireBadgeText).width + 19;
    const fireBadgeH = 16;
    const fireBadgePos = placeFireBadgeFlushInto(
      BADGE_POS_SCRATCH,
      dyn.bx,
      dyn.by,
      dyn.bw,
      fireBadgeW,
      fireBadgeH,
      10,
      THERMAL_CONTENT_MAX_X,
    );
    const fireBadgeX = fireBadgePos.x;
    const fireBadgeY = fireBadgePos.y;

    const pillText = `MAX ${roundedPeakTempC}°C`;
    ctx.font = `700 8.8px ${MONO_FONT}`;
    const pillW = ctx.measureText(pillText).width + 18;
    const pillH = 16;
    const preferredRightX = Math.max(236, dyn.bx + dyn.bw + 6);
    const candidateRightX = clamp(preferredRightX, 12, THERMAL_CONTENT_MAX_X - pillW);
    const fitsRight =
      candidateRightX >= peakX + 14 &&
      candidateRightX >= dyn.bx + dyn.bw - 4;
    const flipLeft = !fitsRight && peakX - 14 - pillW >= 10;
    const pillX = snapPx(
      flipLeft
        ? clamp(dyn.bx - pillW - 8, 10, Math.max(10, peakX - pillW - 14))
        : candidateRightX,
    );

    // Route an exact 45° elbow leader line cleanly through the open middle gap
    // between the corner reticles (auto-flipping leftward if fire box approaches the scale rail).
    const safeTopY = dyn.by + 16;
    const safeBotY = Math.max(safeTopY, Math.min(VIRTUAL_H - 34, dyn.by + dyn.bh - 16));
    const goUp = peakY >= safeTopY + 8;
    const diagOffset = 3.5;
    const startX = flipLeft ? peakX - diagOffset : peakX + diagOffset;
    const startY = goUp ? peakY - diagOffset : peakY + diagOffset;
    const leaderEndX = flipLeft ? pillX + pillW : pillX;
    const maxHorizRun = flipLeft
      ? Math.max(0, startX - (leaderEndX + 8))
      : Math.max(0, leaderEndX - 8 - startX);

    let elbowY: number;
    if (goUp) {
      const desiredRise = Math.min(22, Math.max(0, startY - safeTopY));
      const diag = Math.min(desiredRise, maxHorizRun);
      elbowY = clamp(startY - diag, safeTopY, safeBotY);
    } else {
      const desiredDrop = Math.min(20, Math.max(0, safeBotY - startY));
      const diag = Math.min(desiredDrop, maxHorizRun);
      elbowY = clamp(startY + diag, safeTopY, safeBotY);
    }

    const minPillY = pillX + pillW > THERMAL_RAIL_X ? 45 : 28;
    let pillY = clamp(elbowY - pillH * 0.5, minPillY, VIRTUAL_H - pillH - 26);
    if (
      pillX < fireBadgeX + fireBadgeW + 4 &&
      pillX + pillW > fireBadgeX - 4 &&
      pillY < fireBadgeY + fireBadgeH + 4 &&
      pillY + pillH > fireBadgeY - 2
    ) {
      pillY = clamp(fireBadgeY + fireBadgeH + 4, minPillY, VIRTUAL_H - pillH - 26);
    }
    pillY = snapPx(pillY);
    const pillMidY = pillY + pillH * 0.5;
    const finalDiag = Math.min(maxHorizRun, Math.abs(pillMidY - startY));
    const elbowX = flipLeft ? startX - finalDiag : startX + finalDiag;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(elbowX, pillMidY);
    ctx.lineTo(leaderEndX, pillMidY);
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle =
      state.thermalPalette === "white_hot"
        ? "rgba(255, 138, 76, 0.94)"
        : "rgba(255, 226, 148, 0.94)";
    ctx.lineWidth = 0.95;
    ctx.stroke();

    drawContrastHudPill(
      ctx,
      pillX,
      pillY,
      pillW,
      pillH,
      2.8,
      state.thermalPalette === "white_hot"
        ? "rgba(255, 106, 26, 0.88)"
        : "rgba(255, 196, 102, 0.9)",
      { borderWidth: 0.85, outerCasingWidth: 2.6 },
    );

    ctx.fillStyle = FLAME_ACCENT;
    ctx.beginPath();
    ctx.arc(pillX + 7, pillY + pillH * 0.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = HUD_INK;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(pillText, pillX + 12.5, pillY + pillH * 0.5 + 0.4);

    ctx.font = `600 9px ${MONO_FONT}`;
    drawFireDetectionBadge(
      ctx,
      fireBadgeX,
      fireBadgeY,
      fireBadgeW,
      fireBadgeH,
      fireBadgeText,
      t,
      isStatic,
    );
    pushChipRect(occupiedHudRects, fireBadgeX, fireBadgeY, fireBadgeW, fireBadgeH);
    pushChipRect(occupiedHudRects, pillX, pillY, pillW, pillH);
    pushChipRect(occupiedHudRects, peakX - 9, peakY - 9, 18, 18);
    ctx.restore();
  } else if (isDecoy) {
    // Cool indigo ceramic decoy crosshair + slate rejection box (locked onto real 3D decoyBox)
    const rightLimitX = state.mode === "thermal" ? THERMAL_CONTENT_MAX_X : VIRTUAL_W - 8;
    const decoyRect = resolveDecoyBox(eyeFrame);
    const dcx = clamp(decoyRect.x + decoyRect.w * 0.5, 16, rightLimitX - 8);
    const dcy = clamp(decoyRect.y + decoyRect.h * 0.5, 30, VIRTUAL_H - 32);
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(dcx, dcy, 4, 0, Math.PI * 2);
    ctx.moveTo(dcx - 8, dcy);
    ctx.lineTo(dcx + 8, dcy);
    ctx.moveTo(dcx, dcy - 8);
    ctx.lineTo(dcx, dcy + 8);
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = "rgba(125, 211, 252, 0.9)";
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();

    const roundedDecoyTempC = Math.round(peakTempC);
    const thermalThresholdC = SENSITIVITY_META[state.sensitivity].thermalThresholdC;
    drawRejectedBox(
      ctx,
      decoyRect.x,
      decoyRect.y,
      decoyRect.w,
      decoyRect.h,
      `ORANGE PLATE ${roundedDecoyTempC}°C / REJECTED`,
      `THERMAL ${roundedDecoyTempC}°C < ${thermalThresholdC}°C | ZERO ALERT`,
      rightLimitX,
      "#38bdf8",
      occupiedHudRects,
    );
    pushChipRect(occupiedHudRects, dcx - 8, dcy - 8, 16, 16);
  } else if (isSteam) {
    // Steam peak crosshair locked onto EMA-smoothed 3D thermal peakPoint (fallback: steamBox center)
    const rightLimitX = state.mode === "thermal" ? THERMAL_CONTENT_MAX_X : VIRTUAL_W - 8;
    const steamRect = resolveSteamBox(eyeFrame);
    const projectedSteamPeak = eyeFrame?.peakPoint;
    const hasSteamPeak =
      projectedSteamPeak !== null &&
      projectedSteamPeak !== undefined &&
      Number.isFinite(projectedSteamPeak.x) &&
      Number.isFinite(projectedSteamPeak.y);
    const peakX = hasSteamPeak
      ? clamp(projectedSteamPeak.x, 16, rightLimitX - 8)
      : clamp(steamRect.x + steamRect.w * 0.5, 16, rightLimitX - 8);
    const peakY = hasSteamPeak
      ? clamp(projectedSteamPeak.y, 30, VIRTUAL_H - 32)
      : clamp(steamRect.y + steamRect.h * 0.5, 30, VIRTUAL_H - 32);
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(peakX, peakY, 4.2, 0, Math.PI * 2);
    ctx.moveTo(peakX - 8, peakY);
    ctx.lineTo(peakX + 8, peakY);
    ctx.moveTo(peakX, peakY - 8);
    ctx.lineTo(peakX, peakY + 8);
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = "rgba(216, 180, 254, 0.94)";
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();

    const roundedSteamTempC = Math.round(peakTempC);
    const thermalThresholdC = SENSITIVITY_META[state.sensitivity].thermalThresholdC;
    drawRejectedBox(
      ctx,
      steamRect.x,
      steamRect.y,
      steamRect.w,
      steamRect.h,
      `STEAM PLUME 4.8% / IGNORED (${roundedSteamTempC}°C)`,
      `MAX ${roundedSteamTempC}°C < ${thermalThresholdC}°C COMBUSTION | ZERO ALERT`,
      rightLimitX,
      "#c084fc",
      occupiedHudRects,
    );
    pushChipRect(occupiedHudRects, peakX - 8, peakY - 8, 16, 16);
  } else {
    // Extinguished insulating blanket or descending 180° arm silhouette in thermal mode (2D fallback only)
    const isDeploying = state.kitchenState === "arm_deploying";
    const isApproach = state.kitchenState === "approach";
    const isSmothered = state.extinguished || state.kitchenState === "fire_smothered";
    if (!liveEyeDrawn && isDeploying) {
      drawDeployingArmFallback(ctx, state.deployProgress, "thermal", pal);
    } else if (isSmothered && !liveEyeDrawn) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(PAN_CX - 58, PAN_CY - 6);
      ctx.quadraticCurveTo(PAN_CX, PAN_CY - 18, PAN_CX + 60, PAN_CY - 5);
      ctx.quadraticCurveTo(PAN_CX + 70, PAN_CY + 14, PAN_CX + 52, PAN_CY + 26);
      ctx.quadraticCurveTo(PAN_CX, PAN_CY + 34, PAN_CX - 56, PAN_CY + 24);
      ctx.quadraticCurveTo(PAN_CX - 70, PAN_CY + 12, PAN_CX - 58, PAN_CY - 6);
      ctx.closePath();

      const clothTherm = ctx.createRadialGradient(PAN_CX, PAN_CY + 4, 8, PAN_CX, PAN_CY + 6, 68);
      clothTherm.addColorStop(0, pal.blanketStops[0]);
      clothTherm.addColorStop(0.65, pal.blanketStops[1]);
      clothTherm.addColorStop(1, pal.blanketStops[2]);
      ctx.fillStyle = clothTherm;
      ctx.fill();
      ctx.strokeStyle = pal.blanketStroke;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    const projectedHotspot =
      isSmothered || isDeploying
        ? eyeFrame?.peakPoint ?? eyeFrame?.panPoint
        : eyeFrame?.panPoint;
    const hasProjectedSpot =
      projectedHotspot !== null &&
      projectedHotspot !== undefined &&
      Number.isFinite(projectedHotspot.x) &&
      Number.isFinite(projectedHotspot.y);
    const spotX = hasProjectedSpot
      ? clamp(projectedHotspot.x, 16, THERMAL_CONTENT_MAX_X - 6)
      : PAN_CX;
    const spotY = hasProjectedSpot ? clamp(projectedHotspot.y, 30, VIRTUAL_H - 28) : PAN_CY - 2;
    const spotAccent = isDeploying ? "#fb923c" : isApproach ? "#38bdf8" : "#34d399";
    const spotBorder = isDeploying
      ? "rgba(251, 146, 60, 0.78)"
      : isApproach
        ? "rgba(56, 189, 248, 0.72)"
        : "rgba(52, 211, 153, 0.72)";
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(spotX, spotY, 4, 0, Math.PI * 2);
    ctx.moveTo(spotX - 8, spotY);
    ctx.lineTo(spotX + 8, spotY);
    ctx.moveTo(spotX, spotY - 8);
    ctx.lineTo(spotX, spotY + 8);
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = spotAccent;
    ctx.lineWidth = 1.05;
    ctx.stroke();

    const roundedClearTempC = Math.round(peakTempC);
    const clearText = isDeploying
      ? `MAX ${roundedClearTempC}°C / 180° ARM DEPLOY`
      : isSmothered
        ? `MAX ${roundedClearTempC}°C / SMOTHERED`
        : isApproach
          ? `MAX ${roundedClearTempC}°C / APPROACH`
          : `MAX ${roundedClearTempC}°C / AMBIENT`;
    ctx.font = `600 8.2px ${MONO_FONT}`;
    const cw = ctx.measureText(clearText).width + 16;
    const ch = 15.5;
    const cx = snapPx(clamp(spotX - cw * 0.5, 10, THERMAL_CONTENT_MAX_X - cw));
    const cy = snapPx(
      hasProjectedSpot
        ? spotY > 62
          ? clamp(spotY - 28, 30, 148)
          : clamp(spotY + 14, 30, 148)
        : 62,
    );

    drawContrastHudPill(ctx, cx, cy, cw, ch, 2.8, spotBorder, {
      borderWidth: 0.85,
      outerCasingWidth: 2.6,
    });

    ctx.fillStyle = spotAccent;
    ctx.beginPath();
    ctx.arc(cx + 6.5, cy + ch * 0.5, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = HUD_INK;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(clearText, cx + 11.5, cy + ch * 0.5 + 0.35);
    pushChipRect(occupiedHudRects, cx, cy, cw, ch);
    pushChipRect(occupiedHudRects, spotX - 8, spotY - 8, 16, 16);
    ctx.restore();
  }

  // 6. Calibrated FLIR Vertical Thermal Scale Bar (27°C–482°C) on right edge (rail x = 307..374, top = 45)
  const railX = THERMAL_RAIL_X;
  const railW = THERMAL_RAIL_W;
  const barX = THERMAL_BAR_X;
  const barY = THERMAL_BAR_Y;
  const barW = THERMAL_BAR_W;
  const barH = THERMAL_BAR_H;
  const railTopY = THERMAL_RAIL_TOP;
  const railH = barH + (barY - railTopY) * 2;

  ctx.save();
  // High-contrast deep obsidian backing rail + outer halo so scale stays crisp over White Hot & Arctic ice highlights
  drawContrastHudPill(ctx, railX, railTopY, railW, railH, 4, HUD_BORDER_SUBTLE, {
    fillColor: HUD_BACKING_HEAVY,
    borderWidth: 0.55,
    outerCasingWidth: 2.4,
  });

  let scaleGrad: CanvasGradient;
  if (hudCache) {
    scaleGrad = hudCache.thermalScaleGrads[state.thermalPalette];
  } else {
    scaleGrad = ctx.createLinearGradient(0, barY, 0, barY + barH);
    for (let i = 0; i < pal.scaleStops.length; i++) {
      scaleGrad.addColorStop(pal.scaleStops[i][0], pal.scaleStops[i][1]);
    }
  }

  // Smooth continuous LUT-matched gradient ramp with crisp instrument casing
  drawRoundedRect(ctx, barX, barY, barW, barH, 2.5);
  ctx.fillStyle = scaleGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(4, 6, 11, 0.72)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.34)";
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // Top (482°C) and bottom (27°C) calibrated scale endpoints with crisp end-cap graduations
  const topCapY = snapHairline(barY);
  const botCapY = snapHairline(barY + barH);
  ctx.strokeStyle = "rgba(243, 244, 246, 0.56)";
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(barX - 3, topCapY);
  ctx.lineTo(barX, topCapY);
  ctx.moveTo(barX - 3, botCapY);
  ctx.lineTo(barX, botCapY);
  ctx.stroke();

  ctx.font = `600 7.8px ${MONO_FONT}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.topLimitColor;
  ctx.fillText(`${THERMAL_SCALE_MAX_C}°C`, barX + barW + 0.5, barY - 8);
  ctx.fillStyle = pal.bottomLimitColor;
  ctx.fillText(`${THERMAL_SCALE_MIN_C}°C`, barX + barW + 0.5, barY + barH + 8);

  // Sensitivity-scaled thermal alert threshold (Low 220°C / Medium 180°C / High 150°C)
  const sensMeta = SENSITIVITY_META[state.sensitivity];
  const thermalThresholdC = sensMeta.thermalThresholdC;
  const thrRatio = tempToScaleRatio(thermalThresholdC);
  const thrY = barY + barH * (1 - thrRatio);

  // Calibrated vernier minor ticks along bar left edge (spaced clear of major ticks; includes 68°C smothered residual)
  ctx.strokeStyle = "rgba(226, 232, 240, 0.28)";
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (let i = 0; i < THERMAL_MINOR_TICKS.length; i++) {
    const ratio = tempToScaleRatio(THERMAL_MINOR_TICKS[i]);
    const ty = snapHairline(barY + barH * (1 - ratio));
    ctx.moveTo(barX - 1.8, ty);
    ctx.lineTo(barX, ty);
  }
  ctx.stroke();

  // Calibrated major thermal scale ticks (350° / 250° / 150° / 95°): labels kept left of peak caret (barX - 7.5)
  ctx.font = `500 7.5px ${MONO_FONT}`;
  ctx.strokeStyle = "rgba(226, 232, 240, 0.54)";
  ctx.lineWidth = 0.7;
  for (let i = 0; i < THERMAL_MAJOR_TICKS.length; i++) {
    const temp = THERMAL_MAJOR_TICKS[i];
    const ratio = tempToScaleRatio(temp);
    const ty = snapHairline(barY + barH * (1 - ratio));
    ctx.beginPath();
    ctx.moveTo(barX - 2.8, ty);
    ctx.lineTo(barX, ty);
    ctx.stroke();
    if (Math.abs(ty - thrY) >= 13) {
      ctx.fillStyle = "rgba(203, 213, 225, 0.86)";
      ctx.fillText(`${temp}°`, barX - 7.5, ty + 0.35);
    }
  }

  // Labeled sensitivity threshold tick line + compact callout chip kept clear of peak caret & 100% inside dark rail
  const thrYSnap = snapHairline(thrY);
  ctx.strokeStyle = sensMeta.accent;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(barX - 5.5, thrYSnap);
  ctx.lineTo(barX + barW + 1.5, thrYSnap);
  ctx.stroke();

  const thrLabel = `THR ${thermalThresholdC}°C`;
  ctx.font = `600 7.3px ${MONO_FONT}`;
  const thrRightEdge = barX - 6.5;
  const maxThrChipW = Math.max(24, thrRightEdge - (railX + 2));
  const thrChipW = Math.min(maxThrChipW, ctx.measureText(thrLabel).width + 5);
  const thrChipH = 12.2;
  const thrChipX = snapPx(Math.max(railX + 2, thrRightEdge - thrChipW));
  const thrChipY = snapPx(thrY - thrChipH * 0.5);
  drawRoundedRect(ctx, thrChipX, thrChipY, thrChipW, thrChipH, 2.5);
  ctx.fillStyle = HUD_BACKING_HEAVY;
  ctx.fill();
  ctx.strokeStyle = sensMeta.border;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  ctx.fillStyle = sensMeta.accent;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(thrLabel, thrChipX + thrChipW - 2.5, thrY + 0.35, Math.max(8, thrChipW - 5));

  // Live peak temperature caliper bar + left-pointing caret + right index notch
  const peakRatio = tempToScaleRatio(peakTempC);
  const caretY = snapHairline(barY + barH * (1 - peakRatio));
  const caretColor = isFire
    ? pal.fireCaretColor
    : isSteam
      ? pal.steamCaretColor
      : isDecoy
        ? pal.decoyCaretColor
        : pal.clearCaretColor;

  // Horizontal peak tick bar across the color ramp + right-edge caliper notch
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(barX - 0.5, caretY);
  ctx.lineTo(barX + barW + 2.2, caretY);
  ctx.strokeStyle = "rgba(8, 12, 28, 0.94)";
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = caretColor;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Peak pointer caret with 1.5px dark contrast outline so it pops cleanly at every temp
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(barX - 0.5, caretY);
  ctx.lineTo(barX - 5.8, caretY - 3.2);
  ctx.lineTo(barX - 5.8, caretY + 3.2);
  ctx.closePath();
  ctx.strokeStyle = "rgba(8, 12, 28, 0.94)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = caretColor;
  ctx.fill();

  // Gliding diamond markers along the thermal scale ramp for pinned S1..S4 and live hover spot-meter
  if (probe) {
    const barCx = barX + barW * 0.5;
    const lockedPinIdx = findLockedThermalPinIndex(probe.hover, probe.isKeyboard, probe.pins);
    for (let i = 0; i < probe.pins.length; i++) {
      if (i === lockedPinIdx) {
        continue;
      }
      const pin = probe.pins[i];
      const pinTempC = probe.sampleTempC(pin.x, pin.y);
      const pinRatio = tempToScaleRatio(pinTempC);
      const pinBarY = snapHairline(barY + barH * (1 - pinRatio));
      const pinColor =
        Math.round(pinTempC) >= thermalThresholdC
          ? FLAME_ACCENT
          : THERMAL_PIN_COLORS[i % THERMAL_PIN_COLORS.length];
      drawScaleDiamond(ctx, barCx, pinBarY, 2.7, pinColor, false);
    }

    if (probe.hover) {
      const activePt = lockedPinIdx !== -1 ? probe.pins[lockedPinIdx] : probe.hover;
      const hoverTempC = probe.sampleTempC(activePt.x, activePt.y);
      const hoverRatio = tempToScaleRatio(hoverTempC);
      const hoverBarY = snapHairline(barY + barH * (1 - hoverRatio));
      const hoverColor =
        Math.round(hoverTempC) >= thermalThresholdC
          ? FLAME_ACCENT
          : lockedPinIdx !== -1
            ? THERMAL_PIN_COLORS[lockedPinIdx % THERMAL_PIN_COLORS.length]
            : "#38bdf8";

      ctx.beginPath();
      ctx.moveTo(barX - 1.5, hoverBarY);
      ctx.lineTo(barX + barW + 1.5, hoverBarY);
      ctx.strokeStyle = "rgba(2, 4, 9, 0.96)";
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.strokeStyle = hoverColor;
      ctx.lineWidth = 0.75;
      ctx.stroke();

      drawScaleDiamond(ctx, barCx, hoverBarY, 3.8, hoverColor, true);
    }
  }
  ctx.restore();

  // 7. Interactive hover, pinned S1..S4 radiometric spot-meter overlays & transient feedback toast
  if (probe && (probe.hover !== null || probe.pins.length > 0 || Boolean(probe.feedback))) {
    drawThermalSpotProbes(ctx, probe, thermalThresholdC, occupiedHudRects);
  }
}

function renderBboxMode(
  ctx: CanvasRenderingContext2D,
  state: VisionState,
  dyn: FlameDynamics,
  isFire: boolean,
  displayConf: number,
  peakTempC: number,
  t: number,
  isStatic: boolean,
  liveEyeDrawn: boolean,
  eyeFrame: RobotEyeFrame | null,
): void {
  const isDecoy = state.scenario === "decoy_plate";
  const isSteam = state.scenario === "steam_plume";
  const isFryer = state.stationKind === "fryers";
  const isCounter = state.stationKind === "counter";
  const sensMeta = SENSITIVITY_META[state.sensitivity];
  const roundedPeakTempC = Math.round(peakTempC);

  // 1. Crisp midnight-navy neural segmentation backdrop (light tint over live 3D eye-cam)
  if (liveEyeDrawn) {
    ctx.fillStyle = "rgba(5, 12, 27, 0.26)";
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, VIRTUAL_H);
    bgGrad.addColorStop(0, "#050c1b");
    bgGrad.addColorStop(0.55, "#09162e");
    bgGrad.addColorStop(1, "#060e1f");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
  }

  // Architectural spatial coordinate grid
  ctx.strokeStyle = "rgba(56, 189, 248, 0.065)";
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  for (let gx = 24; gx < VIRTUAL_W; gx += 24) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, VIRTUAL_H);
  }
  for (let gy = 24; gy < VIRTUAL_H; gy += 24) {
    ctx.moveTo(0, gy);
    ctx.lineTo(VIRTUAL_W, gy);
  }
  ctx.stroke();

  // Registration cross ticks every 48px
  ctx.strokeStyle = "rgba(125, 211, 252, 0.16)";
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  for (let gx = 48; gx < VIRTUAL_W; gx += 48) {
    for (let gy = 48; gy < VIRTUAL_H; gy += 48) {
      ctx.moveTo(gx - 2.5, gy);
      ctx.lineTo(gx + 2.5, gy);
      ctx.moveTo(gx, gy - 2.5);
      ctx.lineTo(gx, gy + 2.5);
    }
  }
  ctx.stroke();

  // Subtle counter horizon & perspective edge lines
  ctx.strokeStyle = "rgba(96, 165, 250, 0.12)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 107);
  ctx.lineTo(VIRTUAL_W, 107);
  ctx.moveTo(54, 107);
  ctx.lineTo(14, 194);
  ctx.moveTo(330, 107);
  ctx.lineTo(370, 194);
  ctx.stroke();

  // 2. Zone-aware edge-extracted station, decoy plate, and vessel silhouettes (2D fallback only)
  if (!liveEyeDrawn) {
  ctx.save();
  if (isFryer && !isSteam) {
    drawFryerBasketBbox(ctx);
  } else if (isCounter) {
    ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(88, 122);
    ctx.lineTo(292, 122);
    ctx.lineTo(310, 182);
    ctx.lineTo(70, 182);
    ctx.closePath();
    ctx.stroke();
  } else {
    // Grate wireframe edges
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(96, 120);
    ctx.lineTo(284, 120);
    ctx.lineTo(306, 184);
    ctx.lineTo(74, 184);
    ctx.closePath();
    ctx.moveTo(86, 152);
    ctx.lineTo(294, 152);
    ctx.moveTo(PAN_CX, 121);
    ctx.lineTo(PAN_CX, 183);
    ctx.stroke();
  }

  // Ceramic plate edge silhouette (prominent in decoy_plate, subtle BG in fire)
  if (!isSteam) {
    const pcx = isDecoy ? DECOY_PLATE_CX : PLATE_CX;
    const pcy = isDecoy ? DECOY_PLATE_CY : PLATE_CY;
    const prx = isDecoy ? DECOY_PLATE_RX : PLATE_RX;
    const pry = isDecoy ? DECOY_PLATE_RY : PLATE_RY;

    ctx.strokeStyle = isDecoy ? "rgba(148, 163, 184, 0.56)" : "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = isDecoy ? 1.1 : 0.9;
    ctx.beginPath();
    ctx.ellipse(pcx, pcy, prx, pry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = isDecoy ? "rgba(148, 163, 184, 0.28)" : "rgba(148, 163, 184, 0.15)";
    ctx.beginPath();
    ctx.ellipse(pcx, pcy + 0.6, prx * 0.75, pry * 0.7, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (!isDecoy) {
      ctx.font = `500 7.8px ${MONO_FONT}`;
      ctx.fillStyle = "rgba(148, 163, 184, 0.58)";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText("BG 0.0%", pcx, pcy + pry + 3.5);
    }
  }

  // Primary vessel edge extraction (boiling pot vs fryer basket vs skillet)
  if (isSteam) {
    drawBoilingPotBbox(ctx);
  } else if (!isFryer) {
    ctx.strokeStyle = "rgba(148, 197, 255, 0.24)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAN_CX + PAN_RX - 4, PAN_CY + 3);
    ctx.lineTo(324, 152);
    ctx.quadraticCurveTo(332, 155, 326, 160);
    ctx.lineTo(PAN_CX + PAN_RX - 8, PAN_CY + 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(318, 155.5, 4.5, 1.7, 0.14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(PAN_CX, PAN_CY + 13, PAN_RX - 4, PAN_RY * 0.86, 0, 0, Math.PI);
    ctx.moveTo(PAN_CX - PAN_RX, PAN_CY);
    ctx.lineTo(PAN_CX - PAN_RX + 4, PAN_CY + 13);
    ctx.moveTo(PAN_CX + PAN_RX, PAN_CY);
    ctx.lineTo(PAN_CX + PAN_RX - 4, PAN_CY + 13);
    ctx.stroke();

    ctx.strokeStyle = "rgba(148, 197, 255, 0.42)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(PAN_CX, PAN_CY, PAN_RX, PAN_RY, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(148, 197, 255, 0.18)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(PAN_CX, PAN_CY + 1.2, PAN_RX - 5.2, PAN_RY - 3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  }

  let pixelAreaPx2 = 0;
  let centroid: Point2D | null = null;

  // 3. Scenario Neural Overlay (Flame Contour vs Rejected Decoy vs Ignored Steam vs Clear Scan)
  if (isFire) {
    const flamePoly = computeFlamePolygonInto(FLAME_POLY_SCRATCH, dyn);
    if (eyeFrame?.fireBox) {
      fitPolygonToBoxInPlace(flamePoly, PAN_CX, PAN_CY - 22, 72, 72, {
        x: dyn.bx,
        y: dyn.by,
        w: dyn.bw,
        h: dyn.bh,
      });
    }
    pixelAreaPx2 = Math.round(computePolygonArea(flamePoly));
    centroid = computePolygonCentroidInto(CENTROID_SCRATCH, flamePoly);

    const maskGlow = ctx.createRadialGradient(
      centroid.x,
      centroid.y,
      6,
      centroid.x,
      centroid.y,
      66,
    );
    maskGlow.addColorStop(0, `rgba(255, 118, 52, ${(0.22 * dyn.flicker).toFixed(3)})`);
    maskGlow.addColorStop(1, "rgba(225, 59, 59, 0)");
    ctx.fillStyle = maskGlow;
    ctx.beginPath();
    ctx.arc(centroid.x, centroid.y, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    drawPolygonPath(ctx, flamePoly);
    const polyFill = ctx.createLinearGradient(PAN_CX, PAN_CY + 10, PAN_CX, 80);
    polyFill.addColorStop(0, "rgba(225, 59, 59, 0.34)");
    polyFill.addColorStop(0.55, "rgba(242, 92, 25, 0.32)");
    polyFill.addColorStop(1, "rgba(255, 196, 72, 0.24)");
    ctx.fillStyle = polyFill;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "rgba(255, 178, 102, 0.24)";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let d = -80; d <= 140; d += 5) {
      ctx.moveTo(PAN_CX - 48 + d, PAN_CY + 16);
      ctx.lineTo(PAN_CX - 10 + d, PAN_CY - 70);
    }
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < flamePoly.length; i++) {
      CORE_POLY_SCRATCH[i].x = centroid.x + (flamePoly[i].x - centroid.x) * 0.54;
      CORE_POLY_SCRATCH[i].y = centroid.y + (flamePoly[i].y - centroid.y) * 0.54;
    }
    drawPolygonPath(ctx, CORE_POLY_SCRATCH);
    ctx.fillStyle = "rgba(255, 224, 128, 0.26)";
    ctx.fill();
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = "rgba(252, 211, 77, 0.85)";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.setLineDash([]);

    drawPolygonPath(ctx, flamePoly);
    ctx.strokeStyle = "#ff6a1a";
    ctx.lineWidth = 1.65;
    ctx.stroke();

    ctx.fillStyle = "#ffe4a0";
    for (let i = 0; i < flamePoly.length; i++) {
      ctx.beginPath();
      ctx.arc(flamePoly[i].x, flamePoly[i].y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    drawPrecisionReticleBox(ctx, dyn.bx, dyn.by, dyn.bw, dyn.bh, {
      bracketColor: FLAME_ACCENT,
      hairlineColor: "rgba(255, 138, 76, 0.72)",
      cornerLen: 11,
      dashed: true,
      showMidTicks: true,
    });

    const optCx = VIRTUAL_W * 0.5;
    const optCy = VIRTUAL_H * 0.5;
    const cxSnap = snapPx(centroid.x);
    const cySnap = snapPx(centroid.y);

    ctx.save();
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = "rgba(253, 186, 116, 0.56)";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(dyn.bx, cySnap);
    ctx.lineTo(dyn.bx + dyn.bw, cySnap);
    ctx.moveTo(cxSnap, dyn.by);
    ctx.lineTo(cxSnap, dyn.by + dyn.bh);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.78)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(optCx, optCy);
    ctx.lineTo(cxSnap, cySnap);
    ctx.stroke();

    ctx.fillStyle = "rgba(56, 189, 248, 0.9)";
    ctx.beginPath();
    ctx.arc(optCx, optCy, 2, 0, Math.PI * 2);
    ctx.fill();

    // Dark-cased precision centroid reticle so crosshair never washes out over white-hot flames
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cxSnap, cySnap, 6, 0, Math.PI * 2);
    ctx.moveTo(cxSnap - 10, cySnap);
    ctx.lineTo(cxSnap - 3, cySnap);
    ctx.moveTo(cxSnap + 3, cySnap);
    ctx.lineTo(cxSnap + 10, cySnap);
    ctx.moveTo(cxSnap, cySnap - 10);
    ctx.lineTo(cxSnap, cySnap - 3);
    ctx.moveTo(cxSnap, cySnap + 3);
    ctx.lineTo(cxSnap, cySnap + 10);
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = "#fff7ed";
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = FLAME_ACCENT;
    ctx.beginPath();
    ctx.arc(cxSnap, cySnap, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const autoDeployTriggered = displayConf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT;
    const isDeploying = state.kitchenState === "arm_deploying";
    const isApproach = state.kitchenState === "approach";
    const armDegSuffix =
      state.armAngleDeg > 0 && state.armAngleDeg < 180 ? ` ${state.armAngleDeg}°` : "";
    const pillText = isDeploying
      ? `180° ARM DEPLOYING${armDegSuffix}`
      : isApproach
        ? `APPROACH ${displayConf.toFixed(1)}%`
        : autoDeployTriggered
          ? `FIRE ${displayConf.toFixed(1)}% | AUTO >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
          : `FIRE ${displayConf.toFixed(1)}%`;
    ctx.font = `600 9px ${MONO_FONT}`;
    const pillW = ctx.measureText(pillText).width + 18;
    const pillH = 15.5;
    const pillPos = placeFireBadgeFlushInto(
      BADGE_POS_SCRATCH,
      dyn.bx,
      dyn.by,
      dyn.bw,
      pillW,
      pillH,
      10,
      256,
    );

    drawFireDetectionBadge(ctx, pillPos.x, pillPos.y, pillW, pillH, pillText, t, isStatic);

    const coordText = `x:${dyn.dispX} y:${dyn.dispY} | ${pixelAreaPx2.toLocaleString("en-US")} px² | ${dyn.areaCm2.toFixed(1)} cm²`;
    ctx.font = `500 8.2px ${MONO_FONT}`;
    const coordW = ctx.measureText(coordText).width + 10;
    const coordH = 14.5;
    const coordX = snapPx(clamp(dyn.bx, 8, VIRTUAL_W - coordW - 8));
    const coordY = snapPx(Math.min(VIRTUAL_H - coordH - 24, dyn.by + dyn.bh + 4));

    drawRoundedRect(ctx, coordX, coordY, coordW, coordH, 2.5);
    ctx.fillStyle = HUD_BACKING_HEAVY;
    ctx.fill();
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 106, 26, 0.62)";
    ctx.lineWidth = 0.75;
    ctx.stroke();

    ctx.fillStyle = HUD_INK;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(coordText, coordX + 5, coordY + coordH * 0.5 + 0.3);
  } else if (isDecoy) {
    // Rejected warm-orange ceramic plate candidate mask + slate dashed box (locked onto 3D decoyBox)
    const decoyRect = resolveDecoyBox(eyeFrame);
    const dcx = decoyRect.x + decoyRect.w * 0.5;
    const dcy = decoyRect.y + decoyRect.h * 0.5;
    ctx.save();
    ctx.fillStyle = "rgba(148, 163, 184, 0.12)";
    ctx.beginPath();
    ctx.ellipse(
      dcx,
      dcy,
      Math.max(8, decoyRect.w * 0.42),
      Math.max(5, decoyRect.h * 0.38),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.72)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    drawRejectedBox(
      ctx,
      decoyRect.x,
      decoyRect.y,
      decoyRect.w,
      decoyRect.h,
      `ORANGE PLATE ${roundedPeakTempC}°C / REJECTED`,
      `COLOR DECOY ${roundedPeakTempC}°C < ${sensMeta.thermalThresholdC}°C | ZERO ALERT`,
      254,
      "#94a3b8",
    );
  } else if (isSteam) {
    // Ignored vapor plume segmentation contour + slate dashed box (locked onto 3D steamBox)
    const steamRect = resolveSteamBox(eyeFrame);
    const steamPoly = computeSteamPolygonInto(STEAM_POLY_SCRATCH, t, isStatic);
    if (eyeFrame?.steamBox) {
      fitPolygonToBoxInPlace(steamPoly, PAN_CX, PAN_CY - 34, 76, 68, steamRect);
    }
    ctx.save();
    drawPolygonPath(ctx, steamPoly);
    ctx.fillStyle = "rgba(168, 85, 247, 0.14)";
    ctx.fill();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "rgba(192, 132, 252, 0.65)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    drawRejectedBox(
      ctx,
      steamRect.x,
      steamRect.y,
      steamRect.w,
      steamRect.h,
      `STEAM PLUME 4.8% / IGNORED (${roundedPeakTempC}°C)`,
      `VAPOR MASK ${roundedPeakTempC}°C < ${sensMeta.thermalThresholdC}°C | ZERO ALERT`,
      254,
      "#c084fc",
    );
  } else {
    const isDeploying = state.kitchenState === "arm_deploying";
    const isApproach = state.kitchenState === "approach";
    const isSmothered = state.extinguished || state.kitchenState === "fire_smothered";
    if (isDeploying && !liveEyeDrawn) {
      drawDeployingArmFallback(ctx, state.deployProgress, "bbox");
    } else if (isSmothered) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(PAN_CX - 58, PAN_CY - 6);
      ctx.quadraticCurveTo(PAN_CX, PAN_CY - 18, PAN_CX + 60, PAN_CY - 5);
      ctx.quadraticCurveTo(PAN_CX + 70, PAN_CY + 14, PAN_CX + 52, PAN_CY + 26);
      ctx.quadraticCurveTo(PAN_CX, PAN_CY + 34, PAN_CX - 56, PAN_CY + 24);
      ctx.quadraticCurveTo(PAN_CX - 70, PAN_CY + 12, PAN_CX - 58, PAN_CY - 6);
      ctx.closePath();
      ctx.fillStyle = "rgba(52, 211, 153, 0.14)";
      ctx.fill();
      ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();
    }

    const fx = 122;
    const fy = 62;
    const fw = 130;
    const fh = 114;
    const accentHex = isDeploying ? "#fb923c" : isApproach ? "#38bdf8" : "#34d399";
    const accentRgb = isDeploying
      ? "251, 146, 60"
      : isApproach
        ? "56, 189, 248"
        : "52, 211, 153";

    drawPrecisionReticleBox(ctx, fx, fy, fw, fh, {
      bracketColor: accentHex,
      hairlineColor: `rgba(${accentRgb}, 0.44)`,
      fillColor: `rgba(${accentRgb}, 0.04)`,
      cornerLen: 11,
      dashed: true,
      showMidTicks: false,
    });

    if (!isStatic) {
      const sweep = (t * 0.42) % 1;
      const beamY = fy + 4 + sweep * (fh - 8);
      const beamGrad = ctx.createLinearGradient(0, beamY - 16, 0, beamY + 2);
      beamGrad.addColorStop(0, `rgba(${accentRgb}, 0)`);
      beamGrad.addColorStop(0.85, `rgba(${accentRgb}, 0.16)`);
      beamGrad.addColorStop(1, `rgba(${accentRgb}, 0.45)`);
      ctx.fillStyle = beamGrad;
      ctx.fillRect(fx + 1, Math.max(fy + 1, beamY - 16), fw - 2, Math.min(18, beamY - fy + 2));

      ctx.strokeStyle = isDeploying
        ? "rgba(253, 186, 116, 0.84)"
        : isApproach
          ? "rgba(125, 211, 252, 0.82)"
          : "rgba(110, 231, 183, 0.82)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(fx + 2, beamY);
      ctx.lineTo(fx + fw - 2, beamY);
      ctx.stroke();
    }

    const midX = snapHairline(fx + fw * 0.5);
    const midY = snapHairline(fy + fh * 0.5);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(midX - 6, midY);
    ctx.lineTo(midX + 6, midY);
    ctx.moveTo(midX, midY - 6);
    ctx.lineTo(midX, midY + 6);
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = `rgba(${accentRgb}, 0.58)`;
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();

    const clearPill = isDeploying
      ? "180° ARM DEPLOYING"
      : isSmothered
        ? "SMOTHERED 0.0%"
        : isApproach
          ? "APPROACH 0.0%"
          : "NO FLAME 0.0%";
    ctx.font = `600 8.8px ${MONO_FONT}`;
    const clearW = ctx.measureText(clearPill).width + 18;
    const clearH = 15;
    const clearX = snapPx(fx);
    const clearY = snapPx(fy - clearH - 4);
    drawRoundedRect(ctx, clearX, clearY, clearW, clearH, 2.8);
    ctx.fillStyle = HUD_BACKING_HEAVY;
    ctx.fill();
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = `rgba(${accentRgb}, 0.72)`;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(clearX + 7, clearY + clearH * 0.5, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = HUD_INK;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(clearPill, clearX + 12.5, clearY + clearH * 0.5 + 0.35);
  }

  // 4. Right-Side Neural Segmentation Telemetry Card (Pixel Area + Centroid/Thermal + Confidence + Threshold)
  const cardX = 262;
  const cardY = 32;
  const cardW = 112;
  const cardH = 66;
  const isDeployingCard = state.kitchenState === "arm_deploying";
  const isApproachCard = state.kitchenState === "approach";
  const isSmotheredCard = state.extinguished || state.kitchenState === "fire_smothered";

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 4);
  ctx.fillStyle = HUD_BACKING_HEAVY;
  ctx.fill();
  ctx.strokeStyle = HUD_CASING_DARK;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle =
    isFire || isDeployingCard
      ? "rgba(255, 106, 26, 0.66)"
      : isApproachCard
        ? "rgba(56, 189, 248, 0.56)"
        : isDecoy || isSteam
          ? "rgba(148, 163, 184, 0.5)"
          : "rgba(52, 211, 153, 0.48)";
  ctx.lineWidth = 0.75;
  ctx.stroke();

  const autoDeployTriggered = isFire && displayConf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT;
  const headerDot =
    isDeployingCard
      ? "#fb923c"
      : isFire
        ? FLAME_ACCENT
        : isApproachCard
          ? "#38bdf8"
          : isDecoy || isSteam
            ? "#94a3b8"
            : "#34d399";
  const headerText = isDeployingCard
    ? "180° ARM DEPLOY"
    : autoDeployTriggered
      ? `AUTO DEPLOY >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
      : isApproachCard
        ? isFire
          ? "APPROACH / TRACK"
          : "APPROACH / SCAN"
        : isFire
          ? "SEG MASK / FLAME"
          : isDecoy
            ? "SEG MASK / REJECT"
            : isSteam
              ? "SEG MASK / IGNORED"
              : isSmotheredCard
                ? "SEG MASK / SMOTHERED"
                : "SEG MASK / CLEAR";

  ctx.fillStyle = headerDot;
  ctx.beginPath();
  ctx.arc(cardX + 8, cardY + 10, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `600 8px ${MONO_FONT}`;
  ctx.fillStyle = HUD_INK;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(headerText, cardX + 14, cardY + 10.2);

  // Pixel area readout
  ctx.font = `500 7.8px ${MONO_FONT}`;
  ctx.fillStyle = HUD_INK_MUTED;
  ctx.fillText("AREA", cardX + 7, cardY + 23);
  ctx.textAlign = "right";
  ctx.fillStyle = isFire ? "#fed7aa" : "#a7f3d0";
  ctx.fillText(`${pixelAreaPx2.toLocaleString("en-US")} px²`, cardX + cardW - 7, cardY + 23);

  // Centroid or Thermal Gate readout
  ctx.textAlign = "left";
  ctx.fillStyle = HUD_INK_MUTED;
  ctx.fillText(isDecoy || isSteam ? "THERMAL" : "CENTROID", cardX + 7, cardY + 34);
  ctx.textAlign = "right";
  ctx.fillStyle = isFire ? "#bae6fd" : isSteam ? "#d8b4fe" : isDecoy ? "#7dd3fc" : HUD_INK_MUTED;
  ctx.fillText(
    isDecoy || isSteam
      ? `${roundedPeakTempC}°C PASS`
      : centroid
        ? `(${Math.round(centroid.x)}, ${Math.round(centroid.y)})`
        : "--",
    cardX + cardW - 7,
    cardY + 34,
  );

  // Confidence label + live horizontal confidence bar with >80% autonomous deploy threshold tick
  ctx.textAlign = "left";
  ctx.fillStyle = HUD_INK_MUTED;
  ctx.fillText(`AUTO THR >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`, cardX + 7, cardY + 46);
  ctx.textAlign = "right";
  ctx.fillStyle = isFire ? "#ff9257" : isDecoy || isSteam ? "#cbd5e1" : "#6ee7b7";
  ctx.fillText(`${displayConf.toFixed(1)}%`, cardX + cardW - 7, cardY + 46);

  const trackX = cardX + 7;
  const trackY = cardY + 54;
  const trackW = cardW - 14;
  const trackH = 4.5;
  drawRoundedRect(ctx, trackX, trackY, trackW, trackH, 2.25);
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fill();

  const fillW = trackW * clamp(displayConf / 100, 0, 1);
  if (fillW > 0.5) {
    ctx.fillStyle = isFire ? FLAME_ACCENT : "#94a3b8";
    drawRoundedRect(ctx, trackX, trackY, Math.max(fillW, 2.5), trackH, 2.25);
    ctx.fill();
  }

  // Autonomous deploy threshold (>80%) tick line along confidence bar
  const thrX = trackX + trackW * (AUTONOMOUS_DEPLOY_THRESHOLD_PCT / 100);
  ctx.strokeStyle = autoDeployTriggered ? FLAME_ACCENT : sensMeta.accent;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(thrX, trackY - 2);
  ctx.lineTo(thrX, trackY + trackH + 2);
  ctx.stroke();
  ctx.restore();
}

interface HudStaticCache {
  vignetteRgb: CanvasGradient;
  vignetteAlt: CanvasGradient;
  thermalScaleGrads: Record<ThermalPalette, CanvasGradient>;
}

function createHudStaticCache(ctx: CanvasRenderingContext2D): HudStaticCache {
  const vignetteRgb = ctx.createRadialGradient(
    VIRTUAL_W * 0.5,
    VIRTUAL_H * 0.5,
    VIRTUAL_W * 0.32,
    VIRTUAL_W * 0.5,
    VIRTUAL_H * 0.5,
    VIRTUAL_W * 0.65,
  );
  vignetteRgb.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignetteRgb.addColorStop(1, "rgba(5, 13, 26, 0.48)");

  const vignetteAlt = ctx.createRadialGradient(
    VIRTUAL_W * 0.5,
    VIRTUAL_H * 0.5,
    VIRTUAL_W * 0.32,
    VIRTUAL_W * 0.5,
    VIRTUAL_H * 0.5,
    VIRTUAL_W * 0.65,
  );
  vignetteAlt.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignetteAlt.addColorStop(1, "rgba(4, 9, 22, 0.42)");

  const buildScaleGrad = (palette: ThermalPalette): CanvasGradient => {
    const grad = ctx.createLinearGradient(0, THERMAL_BAR_Y, 0, THERMAL_BAR_Y + THERMAL_BAR_H);
    const stops = THERMAL_PALETTE_META[palette].scaleStops;
    for (let i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0], stops[i][1]);
    }
    return grad;
  };

  return {
    vignetteRgb,
    vignetteAlt,
    thermalScaleGrads: {
      ironbow: buildScaleGrad("ironbow"),
      white_hot: buildScaleGrad("white_hot"),
      arctic: buildScaleGrad("arctic"),
    },
  };
}

function renderCameraHud(
  ctx: CanvasRenderingContext2D,
  state: VisionState,
  isFire: boolean,
  displayConf: number,
  peakTempC: number,
  t: number,
  isStatic: boolean,
  liveEyeDrawn: boolean,
  hudCache: HudStaticCache,
  roverPovActive = false,
  povBlend = 0,
): void {
  const povMix = clamp(povBlend, 0, 1);

  // Subtle CMOS scanlines batched into a single path fill; omitted under reduced motion for calm clarity
  if (!isStatic) {
    ctx.fillStyle = state.mode === "bbox" ? "rgba(0, 0, 0, 0.04)" : "rgba(0, 0, 0, 0.065)";
    ctx.beginPath();
    for (let y = 0; y < VIRTUAL_H; y += 3) {
      ctx.rect(0, y, VIRTUAL_W, 0.5);
    }
    ctx.fill();
  }

  // Wide-angle optical vignette (cached gradients — zero per-frame allocation)
  ctx.fillStyle = state.mode === "rgb" ? hudCache.vignetteRgb : hudCache.vignetteAlt;
  ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);

  // Outer optical viewfinder brackets (pixel-snapped hairline; subtly tightens & brightens when Rover POV locks)
  const bracketInset = 5.5 - povMix * 1.0;
  const bracketLen = 8 + povMix * 2.5;
  const baseBracketAlpha = state.mode === "bbox" ? 0.44 : 0.36;
  const activeBracketAlpha = baseBracketAlpha + povMix * 0.32;
  ctx.save();
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  ctx.strokeStyle = "rgba(4, 6, 11, 0.78)";
  ctx.lineWidth = 1.75;
  drawCornerReticles(
    ctx,
    bracketInset,
    bracketInset,
    VIRTUAL_W - bracketInset * 2,
    VIRTUAL_H - bracketInset * 2,
    bracketLen,
  );
  ctx.strokeStyle =
    state.mode === "bbox"
      ? `rgba(147, 197, 253, ${activeBracketAlpha.toFixed(2)})`
      : `rgba(243, 244, 246, ${activeBracketAlpha.toFixed(2)})`;
  ctx.lineWidth = 0.75 + povMix * 0.25;
  drawCornerReticles(
    ctx,
    bracketInset,
    bracketInset,
    VIRTUAL_W - bracketInset * 2,
    VIRTUAL_H - bracketInset * 2,
    bracketLen,
  );
  ctx.restore();

  // Top-left live camera OSD stamped with active kitchen zone + smooth Rover POV active telemetry
  const feedSourceTag = roverPovActive
    ? "ROVER POV"
    : liveEyeDrawn
      ? "LIVE 3D"
      : "CAM0";
  const camBadge = `UNO Q | ${state.zoneLabel} | ${feedSourceTag}`;
  ctx.font = `600 8.3px ${MONO_FONT}`;
  const camBadgeW = ctx.measureText(camBadge).width + 18;
  drawRoundedRect(ctx, 10, 10, camBadgeW, 15, 2.5);
  ctx.fillStyle = HUD_BACKING_HEAVY;
  ctx.fill();
  ctx.strokeStyle = HUD_CASING_DARK;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle =
    povMix > 0.01
      ? isFire
        ? `rgba(255, 106, 26, ${(0.24 + povMix * 0.56).toFixed(2)})`
        : `rgba(243, 244, 246, ${(0.18 + povMix * 0.44).toFixed(2)})`
      : HUD_BORDER_SUBTLE;
  ctx.lineWidth = 0.5 + povMix * 0.35;
  ctx.stroke();

  const recPulse = isStatic ? 1 : 0.48 + 0.52 * Math.sin(t * 4.2);
  ctx.fillStyle = isFire
    ? `rgba(255, 106, 26, ${recPulse.toFixed(2)})`
    : roverPovActive
      ? `rgba(243, 244, 246, ${(0.68 + 0.32 * recPulse).toFixed(2)})`
      : `rgba(16, 185, 129, ${recPulse.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(17, 17.5, 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = HUD_INK;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(camBadge, 23, 17.8);

  // Top-right live timestamp overlay (cached reusable Date — zero per-frame allocation)
  const timeLabel = formatClockCached(Date.now(), !isStatic);
  ctx.font = `600 8.3px ${MONO_FONT}`;
  const timeW = ctx.measureText(timeLabel).width + 10;
  const timeX = snapPx(VIRTUAL_W - timeW - 10);
  drawRoundedRect(ctx, timeX, 10, timeW, 15, 2.5);
  ctx.fillStyle = HUD_BACKING_HEAVY;
  ctx.fill();
  ctx.strokeStyle = HUD_CASING_DARK;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = HUD_BORDER_SUBTLE;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.fillStyle = HUD_INK_MUTED;
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  ctx.fillText(timeLabel, VIRTUAL_W - 15, 17.8);

  // Live autonomous deploy threshold & 4-state kitchen stage pill in HUD OSD
  const sensMeta = SENSITIVITY_META[state.sensitivity];
  const autoDeployTriggered = isFire && displayConf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT;
  const isDeployingHud = state.kitchenState === "arm_deploying";
  const isApproachHud = state.kitchenState === "approach";
  const isSmotheredHud = state.extinguished || state.kitchenState === "fire_smothered";
  ctx.font = `600 8.3px ${MONO_FONT}`;
  const fullAutoText = isDeployingHud
    ? "180° ARM DEPLOYING"
    : isSmotheredHud
      ? "FIRE SMOTHERED"
      : isApproachHud
        ? `APPROACH | AUTO >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
        : autoDeployTriggered
          ? `AUTO DEPLOY >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
          : `AUTO >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`;
  const compactAutoText = isDeployingHud
    ? "180° DEPLOY"
    : isSmotheredHud
      ? "SMOTHERED"
      : isApproachHud
        ? "APPROACH"
        : `AUTO >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`;
  let autoText = fullAutoText;
  let autoW = ctx.measureText(autoText).width + 15;
  let autoX = snapPx(timeX - autoW - 5);
  if (autoX <= 10 + camBadgeW + 4 && autoText !== compactAutoText) {
    autoText = compactAutoText;
    autoW = ctx.measureText(autoText).width + 15;
    autoX = snapPx(timeX - autoW - 5);
  }
  if (autoX > 10 + camBadgeW + 4) {
    drawRoundedRect(ctx, autoX, 10, autoW, 15, 2.5);
    ctx.fillStyle = HUD_BACKING_HEAVY;
    ctx.fill();
    ctx.strokeStyle = HUD_CASING_DARK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.strokeStyle = isDeployingHud
      ? "rgba(251, 146, 60, 0.82)"
      : isSmotheredHud
        ? "rgba(52, 211, 153, 0.68)"
        : autoDeployTriggered
          ? "rgba(255, 106, 26, 0.78)"
          : isApproachHud
            ? "rgba(56, 189, 248, 0.62)"
            : sensMeta.border;
    ctx.lineWidth = 0.5;
    ctx.stroke();

    ctx.fillStyle = isDeployingHud
      ? "#fb923c"
      : isSmotheredHud
        ? "#34d399"
        : autoDeployTriggered
          ? FLAME_ACCENT
          : isApproachHud
            ? "#38bdf8"
            : sensMeta.dot;
    ctx.beginPath();
    ctx.arc(autoX + 5.5, 17.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isDeployingHud
      ? "#FED7AA"
      : isSmotheredHud
        ? "#A7F3D0"
        : autoDeployTriggered
          ? "#FFD8B8"
          : isApproachHud
            ? "#BAE6FD"
            : sensMeta.accent;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(autoText, autoX + 10, 17.8);
  }

  // Bottom camera optic metadata bar (single authoritative burned-in telemetry: mode + MAX temp + latency + standoff + confidence)
  const modeFooterFull =
    state.mode === "thermal"
      ? `${THERMAL_PALETTE_META[state.thermalPalette].osdBadge} | ${THERMAL_SCALE_MIN_C}–${THERMAL_SCALE_MAX_C}°C`
      : state.mode === "bbox"
        ? "NEURAL SEG | INT8"
        : "RGB WIDE | LOCAL";
  const modeFooterCompact =
    state.mode === "thermal"
      ? THERMAL_PALETTE_META[state.thermalPalette].osdBadge
      : state.mode === "bbox"
        ? "NEURAL SEG"
        : "RGB LOCAL";
  const suppressionHud =
    state.scenario === "decoy_plate" || state.scenario === "steam_plume"
      ? "STANDBY"
      : isDeployingHud
        ? "180° ARM DEPLOY"
        : isSmotheredHud
          ? "SMOTHERED"
          : isApproachHud
            ? "APPROACH"
            : isFire
              ? autoDeployTriggered
                ? "AUTO DEPLOY"
                : "MONITOR"
              : "STANDBY";
  const roundedPeakC = Math.round(peakTempC);
  const coreTelemetry = `MAX ${roundedPeakC}°C | ~${formatMetric(state.inferenceMs, "ms")} | ${formatMetric(state.standoffCm, "cm")} | ${displayConf.toFixed(1)}%`;
  const fullTelemetry = `${coreTelemetry} | ${suppressionHud}`;

  const osdBarX = 10;
  const osdBarH = 15.5;
  const osdBarY = VIRTUAL_H - osdBarH - 6.5;
  const osdBarW = VIRTUAL_W - osdBarX * 2;
  const osdTextY = osdBarY + osdBarH * 0.5 + 0.35;

  drawRoundedRect(ctx, osdBarX, osdBarY, osdBarW, osdBarH, 2.5);
  ctx.fillStyle = HUD_BACKING_HEAVY;
  ctx.fill();
  ctx.strokeStyle = HUD_CASING_DARK;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = isFire ? "rgba(255, 106, 26, 0.42)" : HUD_BORDER_SUBTLE;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.font = `600 8px ${MONO_FONT}`;
  const innerBudgetW = osdBarW - 14;
  let leftText = modeFooterFull;
  let rightText = fullTelemetry;
  if (ctx.measureText(leftText).width + ctx.measureText(rightText).width + 12 > innerBudgetW) {
    rightText = coreTelemetry;
  }
  if (ctx.measureText(leftText).width + ctx.measureText(rightText).width + 12 > innerBudgetW) {
    leftText = modeFooterCompact;
  }

  const leftMeasuredW = Math.min(ctx.measureText(leftText).width, innerBudgetW * 0.46);
  const rightMaxW = Math.max(40, innerBudgetW - leftMeasuredW - 10);

  ctx.fillStyle = HUD_INK;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(leftText, osdBarX + 6, osdTextY, leftMeasuredW + 1);

  ctx.textAlign = "right";
  ctx.fillStyle = isFire ? "#FFD8B8" : "#A7F3D0";
  ctx.fillText(rightText, osdBarX + osdBarW - 6, osdTextY, rightMaxW);
}

export function initAIVisionPreview(options: AIVisionPreviewOptions): AIVisionController {
  const canvas = document.getElementById("ai-vision-canvas") as HTMLCanvasElement | null;
  const ctx = canvas ? canvas.getContext("2d", { alpha: false }) : null;
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
  }
  let hudCache: HudStaticCache | null = null;
  const getHudCache = (): HudStaticCache | null => {
    if (!hudCache && ctx) {
      hudCache = createHudStaticCache(ctx);
    }
    return hudCache;
  };
  const overlayEl =
    document.getElementById("action-vision-overlay") ??
    canvas?.closest<HTMLElement>(".action-vision-overlay") ??
    null;
  const actionStageEl =
    overlayEl?.closest<HTMLElement>("#action-stage, .action-stage") ?? null;
  const actionFilmOverlayEl = document.getElementById("action-film-overlay");
  const stageStickyEl =
    overlayEl?.closest<HTMLElement>("#stage-sticky, .stage-sticky") ??
    document.getElementById("stage-sticky");

  const btnModeRgb = document.getElementById("vision-mode-rgb") as HTMLButtonElement | null;
  const btnModeThermal = document.getElementById("vision-mode-thermal") as HTMLButtonElement | null;
  const btnModeBbox = document.getElementById("vision-mode-bbox") as HTMLButtonElement | null;
  for (const modeBtn of [btnModeRgb, btnModeThermal, btnModeBbox]) {
    if (modeBtn && !modeBtn.getAttribute("aria-controls")) {
      modeBtn.setAttribute("aria-controls", "ai-vision-canvas");
    }
  }
  const setButtonLabelPreservingChildren = (
    btn: HTMLButtonElement,
    label: string,
  ): void => {
    let textNode: Text | null = null;
    for (let i = 0; i < btn.childNodes.length; i++) {
      const node = btn.childNodes[i];
      if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
        textNode = node as Text;
        break;
      }
    }
    if (textNode) {
      if (textNode.textContent?.trim() !== label) {
        textNode.textContent = label;
      }
    } else if (btn.textContent?.trim() !== label) {
      btn.insertBefore(document.createTextNode(label), btn.firstChild);
    }
  };

  const paletteButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("button[data-thermal-palette]"),
  );
  // Enforce sentence-case palette labels ("Ironbow", "White hot", "Arctic") without clobbering FLIP pills
  for (let i = 0; i < paletteButtons.length; i++) {
    const btn = paletteButtons[i];
    const pal = normalizeThermalPalette(btn.dataset.thermalPalette);
    const label = THERMAL_PALETTE_LABELS[pal];
    setButtonLabelPreservingChildren(btn, label);
  }
  const paletteBarEl =
    document.getElementById("vision-palette-row") ??
    paletteButtons[0]?.closest<HTMLElement>(
      ".vision-palette-row, #vision-palette-row, [data-thermal-palette-bar], .vision-palette-bar, .vision-thermal-palettes, #vision-palette-bar, #vision-thermal-palettes",
    ) ??
    null;
  const palettePillsEl =
    paletteBarEl?.querySelector<HTMLElement>(".vision-palette-pills") ??
    paletteButtons[0]?.parentElement ??
    null;
  const probeHintEl =
    paletteBarEl?.querySelector<HTMLElement>(".vision-probe-hint") ??
    document.querySelector<HTMLElement>(".vision-probe-hint");

  let btnClearThermalPins = document.getElementById(
    "btn-clear-thermal-pins",
  ) as HTMLButtonElement | null;
  let createdClearPinsBtn = false;
  if (!btnClearThermalPins && paletteBarEl) {
    btnClearThermalPins = document.createElement("button");
    btnClearThermalPins.type = "button";
    btnClearThermalPins.id = "btn-clear-thermal-pins";
    btnClearThermalPins.className = "vision-palette-pill vision-clear-pins-btn";
    btnClearThermalPins.hidden = true;
    btnClearThermalPins.textContent = "Clear pins";
    btnClearThermalPins.setAttribute("aria-controls", "ai-vision-canvas");
    btnClearThermalPins.setAttribute("aria-label", "Clear pinned thermal spot probes");
    paletteBarEl.appendChild(btnClearThermalPins);
    createdClearPinsBtn = true;
  }

  // Polite SR-only live region for keyboard thermal spot-probe announcements
  let probeLiveRegionEl: HTMLElement | null = null;
  const probeLiveHost = paletteBarEl?.parentElement ?? overlayEl;
  if (probeLiveHost && typeof document !== "undefined") {
    probeLiveRegionEl = document.createElement("span");
    probeLiveRegionEl.setAttribute("role", "status");
    probeLiveRegionEl.setAttribute("aria-live", "polite");
    probeLiveRegionEl.setAttribute("aria-atomic", "true");
    probeLiveRegionEl.style.position = "absolute";
    probeLiveRegionEl.style.width = "1px";
    probeLiveRegionEl.style.height = "1px";
    probeLiveRegionEl.style.padding = "0";
    probeLiveRegionEl.style.margin = "-1px";
    probeLiveRegionEl.style.overflow = "hidden";
    probeLiveRegionEl.style.clipPath = "inset(50%)";
    probeLiveRegionEl.style.whiteSpace = "nowrap";
    probeLiveRegionEl.style.border = "0";
    probeLiveHost.appendChild(probeLiveRegionEl);
  }

  // Unified 4-state scenario bar: Pan fire | Patrol | Decoy plate | Steam
  const btnScenFire = document.getElementById("vision-scen-fire") as HTMLButtonElement | null;
  const btnScenClear = document.getElementById("vision-scen-clear") as HTMLButtonElement | null;
  const btnScenDecoy = document.getElementById("vision-scen-decoy") as HTMLButtonElement | null;
  const btnScenSteam = document.getElementById("vision-scen-steam") as HTMLButtonElement | null;
  const btnRoverPov = document.getElementById("btn-toggle-rover-pov") as HTMLButtonElement | null;

  const classLabelEl = document.getElementById("vision-class-label");
  const confValueEl = document.getElementById("vision-conf-value");
  const confFillEl = document.getElementById("vision-conf-fill");
  const peakTempEl = document.getElementById("vision-peak-temp");
  const suppressionStateEl = document.getElementById("vision-suppression-state");
  const confTrackEl = confFillEl?.parentElement ?? null;
  const visionStatusEl =
    confValueEl?.closest<HTMLElement>(".vision-status") ??
    confFillEl?.closest<HTMLElement>(".vision-status") ??
    null;

  // Preserve original inline styles so dispose() restores DOM cleanly
  const prevStatusPaddingInline = visionStatusEl?.style.paddingInline ?? "";
  const prevConfTrackPosition = confTrackEl?.style.position ?? "";
  const prevClassLabelStyles = classLabelEl
    ? {
        overflow: classLabelEl.style.overflow,
        textOverflow: classLabelEl.style.textOverflow,
        whiteSpace: classLabelEl.style.whiteSpace,
      }
    : null;
  const prevConfValueStyles = confValueEl
    ? {
        fontVariantNumeric: confValueEl.style.fontVariantNumeric,
        fontFeatureSettings: confValueEl.style.fontFeatureSettings,
        minWidth: confValueEl.style.minWidth,
        textAlign: confValueEl.style.textAlign,
        whiteSpace: confValueEl.style.whiteSpace,
        letterSpacing: confValueEl.style.letterSpacing,
      }
    : null;
  const prevRoverPovStyles = btnRoverPov
    ? {
        display: btnRoverPov.style.display,
        alignItems: btnRoverPov.style.alignItems,
        gap: btnRoverPov.style.gap,
      }
    : null;

  // Optical right-edge breathing room & tabular-num stability for confidence readout and bar
  if (visionStatusEl) {
    visionStatusEl.style.paddingInline = "2px 4px";
  }
  if (classLabelEl) {
    classLabelEl.style.overflow = "hidden";
    classLabelEl.style.textOverflow = "ellipsis";
    classLabelEl.style.whiteSpace = "nowrap";
  }
  if (confValueEl) {
    confValueEl.style.fontVariantNumeric = "tabular-nums";
    confValueEl.style.fontFeatureSettings = '"tnum" 1, "lnum" 1';
    confValueEl.style.minWidth = "5.6ch";
    confValueEl.style.textAlign = "right";
    confValueEl.style.whiteSpace = "nowrap";
    confValueEl.style.letterSpacing = "0.01em";
  }

  let roverPovDotEl: HTMLSpanElement | null = null;
  const ensureRoverPovDot = (btn: HTMLButtonElement): HTMLSpanElement => {
    if (roverPovDotEl && roverPovDotEl.parentElement === btn) {
      return roverPovDotEl;
    }
    const existing = btn.querySelector<HTMLSpanElement>("[data-pov-dot]");
    if (existing) {
      roverPovDotEl = existing;
      return existing;
    }
    const dot = document.createElement("span");
    dot.dataset.povDot = "true";
    dot.setAttribute("aria-hidden", "true");
    dot.style.display = "inline-block";
    dot.style.width = "6px";
    dot.style.height = "6px";
    dot.style.borderRadius = "9999px";
    dot.style.flexShrink = "0";
    dot.style.transition = "background-color 160ms ease, opacity 160ms ease";
    btn.style.display = "inline-flex";
    btn.style.alignItems = "center";
    btn.style.gap = "6px";
    btn.insertBefore(dot, btn.firstChild);
    roverPovDotEl = dot;
    return dot;
  };

  // Eliminate duplicate readout boxes below the 768x432 feed (all four metrics live in the burned-in HUD).
  // Keep #vision-peak-temp in the DOM and synced at 482°C for test & phone-ops parity.
  const duplicateTelemetryListEl = document.querySelector<HTMLElement>(
    "#arch-vision-card .vision-telemetry, .vision-card .vision-telemetry",
  );
  if (duplicateTelemetryListEl) {
    duplicateTelemetryListEl.hidden = true;
    duplicateTelemetryListEl.setAttribute("aria-hidden", "true");
  }

  if (confFillEl) {
    confFillEl.style.width = "100%";
    confFillEl.style.transformOrigin = "left center";
  }

  // Visual 80% autonomous deploy threshold tick on the confidence bar + status badge
  let thresholdTickEl: HTMLSpanElement | null = null;
  if (confTrackEl && typeof document !== "undefined") {
    if (
      typeof window !== "undefined" &&
      window.getComputedStyle(confTrackEl).position === "static"
    ) {
      confTrackEl.style.position = "relative";
    }
    thresholdTickEl = document.createElement("span");
    thresholdTickEl.dataset.autonomousThresholdTick = "true";
    thresholdTickEl.setAttribute("aria-hidden", "true");
    thresholdTickEl.style.position = "absolute";
    thresholdTickEl.style.top = "-2px";
    thresholdTickEl.style.bottom = "-2px";
    thresholdTickEl.style.left = `${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`;
    thresholdTickEl.style.width = "1.5px";
    thresholdTickEl.style.backgroundColor = "rgba(255, 255, 255, 0.72)";
    thresholdTickEl.style.pointerEvents = "none";
    confTrackEl.appendChild(thresholdTickEl);
  }

  let thresholdBadgeEl: HTMLDivElement | null = null;
  if (visionStatusEl && typeof document !== "undefined") {
    thresholdBadgeEl = document.createElement("div");
    thresholdBadgeEl.dataset.autonomousThresholdBadge = "true";
    thresholdBadgeEl.style.display = "flex";
    thresholdBadgeEl.style.alignItems = "center";
    thresholdBadgeEl.style.justifyContent = "space-between";
    thresholdBadgeEl.style.gap = "8px";
    thresholdBadgeEl.style.fontSize = "11px";
    thresholdBadgeEl.style.lineHeight = "1.3";
    thresholdBadgeEl.style.color = "var(--ink-muted, rgba(243, 244, 246, 0.72))";
    thresholdBadgeEl.style.letterSpacing = "0.01em";
    thresholdBadgeEl.textContent = AUTONOMOUS_DEPLOY_THRESHOLD_LABEL;
    visionStatusEl.appendChild(thresholdBadgeEl);
  }

  const state: VisionState = {
    fireActive: true,
    extinguished: false,
    confidence: 96.4,
    lastFireConfidence: 96.4,
    standoffCm: 42,
    inferenceMs: 18,
    zoneLabel: DEFAULT_ZONE_LABEL,
    zoneId: "grill",
    stationKind: "grill",
    mode: "rgb",
    thermalPalette: "ironbow",
    scenario: "fire",
    sensitivity: "medium",
    kitchenState: "fire_alert",
    deployProgress: 0,
    armAngleDeg: 0,
  };

  let explicitKitchenState: KitchenPhase | null = null;
  let explicitDeployProgress: number | null = null;
  let userPinnedClearPatrol = false;
  let manualScenarioLockedPhase: KitchenPhase | null = null;
  let lastAppliedDomPhase: KitchenPhase | null = null;
  let prevCanvasKitchenState = "";

  let visible = false;
  let inViewport = false;
  let hasNonZeroCanvasBox = true;
  let hasPaintedInitialFrame = false;
  let hasSyncedFireState = false;
  let disposed = false;
  let roverPovActive = false;
  let povBlend = 0;
  let rafId: number | null = null;
  let lastFrameMs = 0;
  let animTimeSec = 0;
  let lastValidEyeFrame: ExtendedRobotEyeFrame | null = null;
  let lastValidEyeSource: LiveEyeSource | null = null;

  // Draw-loop dirty tracking & zero-flicker async transition state
  const LIVE_TRANSITION_TIMEOUT_MS = 220;
  const MAX_SNAPSHOT_CACHE = 8;
  const POV_BLEND_RATE = 9.5;
  let hudDirty = true;
  let lastFrameLiveEyeDrawn = false;
  let lastRenderedEyeFrameRef: RobotEyeFrame | null = null;
  let lastClockSecond = -1;
  let pendingEyeReadbackChecks = 0;
  let suppressNestedRender = 0;

  // Numeric snapshot of last rendered RobotEyeFrame — zero string/object allocation per tick.
  let eyeSigHasFrame = false;
  let eyeSigReady = -1;
  let eyeSigHasPx = -1;
  let eyeSigVersion = -2;
  let eyeSigPalette = "";
  let eyeSigPeakTemp = -1;
  let eyeSigPkX = NaN;
  let eyeSigPkY = NaN;
  let eyeSigFbX = NaN;
  let eyeSigFbY = NaN;
  let eyeSigFbW = NaN;
  let eyeSigFbH = NaN;
  let eyeSigDbX = NaN;
  let eyeSigDbY = NaN;
  let eyeSigSbX = NaN;
  let eyeSigSbY = NaN;
  let eyeSigPpX = NaN;
  let eyeSigPpY = NaN;
  let eyeSigKitchenState = "";
  let eyeSigDeployBucket = -1;
  let eyeSigIsFire = -1;
  let eyeSigIsExtinguished = -1;

  const sameRounded2 = (prev: number, next: number): boolean =>
    (Number.isNaN(prev) && Number.isNaN(next)) || prev === next;

  const hasEyeFrameSignatureChanged = (frame: ExtendedRobotEyeFrame | null): boolean => {
    if (!frame) {
      return eyeSigHasFrame;
    }
    if (!eyeSigHasFrame) {
      return true;
    }
    const ready = frame.ready === false ? 0 : 1;
    const hasPx = frame.hasPixels === false ? 0 : 1;
    const fv = typeof frame.frameVersion === "number" ? frame.frameVersion : -1;
    const pal = frame.thermalPalette ?? "";
    const peakT = Number.isFinite(frame.peakTempC) ? Math.round(frame.peakTempC * 10) : -1;
    const kState = frame.kitchenState ?? "";
    const dBucket =
      typeof frame.deployProgress === "number" && Number.isFinite(frame.deployProgress)
        ? Math.round(frame.deployProgress * 20)
        : -1;
    const fActive = typeof frame.isFireActive === "boolean" ? (frame.isFireActive ? 1 : 0) : -1;
    const fExt = typeof frame.isExtinguished === "boolean" ? (frame.isExtinguished ? 1 : 0) : -1;
    if (
      ready !== eyeSigReady ||
      hasPx !== eyeSigHasPx ||
      fv !== eyeSigVersion ||
      pal !== eyeSigPalette ||
      peakT !== eyeSigPeakTemp ||
      kState !== eyeSigKitchenState ||
      dBucket !== eyeSigDeployBucket ||
      fActive !== eyeSigIsFire ||
      fExt !== eyeSigIsExtinguished
    ) {
      return true;
    }
    const pkX = frame.peakPoint ? Math.round(frame.peakPoint.x * 2) : NaN;
    const pkY = frame.peakPoint ? Math.round(frame.peakPoint.y * 2) : NaN;
    if (!sameRounded2(eyeSigPkX, pkX) || !sameRounded2(eyeSigPkY, pkY)) return true;

    const fbX = frame.fireBox ? Math.round(frame.fireBox.x * 2) : NaN;
    const fbY = frame.fireBox ? Math.round(frame.fireBox.y * 2) : NaN;
    const fbW = frame.fireBox ? Math.round(frame.fireBox.w * 2) : NaN;
    const fbH = frame.fireBox ? Math.round(frame.fireBox.h * 2) : NaN;
    if (
      !sameRounded2(eyeSigFbX, fbX) ||
      !sameRounded2(eyeSigFbY, fbY) ||
      !sameRounded2(eyeSigFbW, fbW) ||
      !sameRounded2(eyeSigFbH, fbH)
    ) {
      return true;
    }

    const dbX = frame.decoyBox ? Math.round(frame.decoyBox.x * 2) : NaN;
    const dbY = frame.decoyBox ? Math.round(frame.decoyBox.y * 2) : NaN;
    if (!sameRounded2(eyeSigDbX, dbX) || !sameRounded2(eyeSigDbY, dbY)) return true;

    const sbX = frame.steamBox ? Math.round(frame.steamBox.x * 2) : NaN;
    const sbY = frame.steamBox ? Math.round(frame.steamBox.y * 2) : NaN;
    if (!sameRounded2(eyeSigSbX, sbX) || !sameRounded2(eyeSigSbY, sbY)) return true;

    const ppX = frame.panPoint ? Math.round(frame.panPoint.x * 2) : NaN;
    const ppY = frame.panPoint ? Math.round(frame.panPoint.y * 2) : NaN;
    return !sameRounded2(eyeSigPpX, ppX) || !sameRounded2(eyeSigPpY, ppY);
  };

  const recordRenderedEyeFrameSignature = (frame: ExtendedRobotEyeFrame | null): void => {
    if (!frame) {
      eyeSigHasFrame = false;
      eyeSigReady = -1;
      eyeSigHasPx = -1;
      eyeSigVersion = -2;
      eyeSigPalette = "";
      eyeSigPeakTemp = -1;
      eyeSigPkX = eyeSigPkY = eyeSigFbX = eyeSigFbY = eyeSigFbW = eyeSigFbH = NaN;
      eyeSigDbX = eyeSigDbY = eyeSigSbX = eyeSigSbY = eyeSigPpX = eyeSigPpY = NaN;
      eyeSigKitchenState = "";
      eyeSigDeployBucket = -1;
      eyeSigIsFire = -1;
      eyeSigIsExtinguished = -1;
      return;
    }
    eyeSigHasFrame = true;
    eyeSigReady = frame.ready === false ? 0 : 1;
    eyeSigHasPx = frame.hasPixels === false ? 0 : 1;
    eyeSigVersion = typeof frame.frameVersion === "number" ? frame.frameVersion : -1;
    eyeSigPalette = frame.thermalPalette ?? "";
    eyeSigPeakTemp = Number.isFinite(frame.peakTempC) ? Math.round(frame.peakTempC * 10) : -1;
    eyeSigKitchenState = frame.kitchenState ?? "";
    eyeSigDeployBucket =
      typeof frame.deployProgress === "number" && Number.isFinite(frame.deployProgress)
        ? Math.round(frame.deployProgress * 20)
        : -1;
    eyeSigIsFire = typeof frame.isFireActive === "boolean" ? (frame.isFireActive ? 1 : 0) : -1;
    eyeSigIsExtinguished =
      typeof frame.isExtinguished === "boolean" ? (frame.isExtinguished ? 1 : 0) : -1;
    eyeSigPkX = frame.peakPoint ? Math.round(frame.peakPoint.x * 2) : NaN;
    eyeSigPkY = frame.peakPoint ? Math.round(frame.peakPoint.y * 2) : NaN;
    eyeSigFbX = frame.fireBox ? Math.round(frame.fireBox.x * 2) : NaN;
    eyeSigFbY = frame.fireBox ? Math.round(frame.fireBox.y * 2) : NaN;
    eyeSigFbW = frame.fireBox ? Math.round(frame.fireBox.w * 2) : NaN;
    eyeSigFbH = frame.fireBox ? Math.round(frame.fireBox.h * 2) : NaN;
    eyeSigDbX = frame.decoyBox ? Math.round(frame.decoyBox.x * 2) : NaN;
    eyeSigDbY = frame.decoyBox ? Math.round(frame.decoyBox.y * 2) : NaN;
    eyeSigSbX = frame.steamBox ? Math.round(frame.steamBox.x * 2) : NaN;
    eyeSigSbY = frame.steamBox ? Math.round(frame.steamBox.y * 2) : NaN;
    eyeSigPpX = frame.panPoint ? Math.round(frame.panPoint.x * 2) : NaN;
    eyeSigPpY = frame.panPoint ? Math.round(frame.panPoint.y * 2) : NaN;
  };

  interface LiveEyeTransitionState {
    targetKey: string;
    prevFingerprint: string | null;
    prevFrameRef: RobotEyeFrame | null;
    startedAtMs: number;
    allowHoldSameScene: boolean;
  }
  let pendingLiveTransition: LiveEyeTransitionState | null = null;
  const liveEyeSnapshotCache = new Map<string, HTMLCanvasElement>();

  const markDirty = (): void => {
    hudDirty = true;
  };

  const getVisualCacheKey = (modeOverride?: VisionMode): string => {
    const m = modeOverride ?? state.mode;
    const pal = m === "thermal" ? state.thermalPalette : "std";
    return `${m}:${state.scenario}:${state.extinguished ? 1 : 0}:${state.kitchenState}:${state.zoneId}:${pal}`;
  };

  let fingerprintScratchCanvas: HTMLCanvasElement | null = null;
  let fingerprintScratchCtx: CanvasRenderingContext2D | null = null;

  const sampleSourceFingerprint = (
    source: LiveEyeSource | null,
    frame?: ExtendedRobotEyeFrame | null,
  ): string | null => {
    // Prefer monotonic frameVersion from robotEyeCam to avoid ANY Canvas2D getImageData readbacks
    if (frame && typeof frame.frameVersion === "number" && Number.isFinite(frame.frameVersion)) {
      return `v:${frame.frameVersion}:${frame.thermalPalette ?? ""}`;
    }
    if (!source || typeof document === "undefined") {
      return null;
    }
    const w = source.width;
    const h = source.height;
    if (w < 8 || h < 8) {
      return null;
    }
    try {
      // Never call getImageData directly on a foreign source canvas (which may lack willReadFrequently: true).
      // Sample via our dedicated 4×4 { willReadFrequently: true } scratch canvas in a single readback.
      if (!fingerprintScratchCanvas) {
        fingerprintScratchCanvas = document.createElement("canvas");
        fingerprintScratchCanvas.width = 4;
        fingerprintScratchCanvas.height = 4;
        fingerprintScratchCtx = fingerprintScratchCanvas.getContext("2d", {
          alpha: false,
          willReadFrequently: true,
        });
      }
      if (!fingerprintScratchCtx) {
        return null;
      }
      fingerprintScratchCtx.drawImage(source, 0, 0, 4, 4);
      const d = fingerprintScratchCtx.getImageData(0, 0, 4, 4).data;
      // Sample 5 spread texels (center + 4 quadrants) from the single 4×4 readback buffer
      return `${d[20]},${d[21]},${d[22]}|${d[4]},${d[5]},${d[6]}|${d[12]},${d[13]},${d[14]}|${d[40]},${d[41]},${d[42]}|${d[56]},${d[57]},${d[58]}`;
    } catch {
      return null;
    }
  };

  const storeSnapshotForKey = (key: string, source: LiveEyeSource): void => {
    if (typeof document === "undefined") {
      return;
    }
    let snap = liveEyeSnapshotCache.get(key);
    if (!snap) {
      if (liveEyeSnapshotCache.size >= MAX_SNAPSHOT_CACHE) {
        const oldestKey = liveEyeSnapshotCache.keys().next().value;
        if (oldestKey !== undefined) {
          liveEyeSnapshotCache.delete(oldestKey);
        }
      }
      snap = document.createElement("canvas");
      snap.width = VIRTUAL_W;
      snap.height = VIRTUAL_H;
      liveEyeSnapshotCache.set(key, snap);
    } else {
      // Refresh LRU position
      liveEyeSnapshotCache.delete(key);
      liveEyeSnapshotCache.set(key, snap);
    }
    // Keep snapshot canvas GPU-accelerated (never read via getImageData) so drawImage stays a zero-stall blit
    const sctx = snap.getContext("2d", { alpha: false });
    if (!sctx) {
      return;
    }
    try {
      sctx.drawImage(source, 0, 0, VIRTUAL_W, VIRTUAL_H);
    } catch {
      // Non-fatal if source is momentarily unavailable
    }
  };

  // Interactive FLIR hover, keyboard reticle, & persistent pin (S1..S4) spot-meter probes
  const PROBE_FEEDBACK_DURATION_MS = 1800;
  const THERMAL_PROBE_MIN_X = 12;
  const THERMAL_PROBE_MAX_X = THERMAL_CONTENT_MAX_X - 8;
  const THERMAL_PROBE_MIN_Y = 30;
  const THERMAL_PROBE_MAX_Y = VIRTUAL_H - 28;
  const KEYBOARD_PROBE_STEP = 12;
  const KEYBOARD_PROBE_FINE_STEP = 4;
  let hoverProbe: Point2D | null = null;
  let keyboardProbe: Point2D | null = null;
  let keyboardProbeActive = false;
  let pointerDownPendingFocus = false;
  let lastPointerType = "mouse";
  let observedTouchPointer = false;
  const thermalPins: ThermalPinPoint[] = [];

  // Reusable per-frame scratch state (zero GC churn inside rAF renderScene / tick)
  const flameDynScratch: FlameDynamics = createFlameDynamicsScratch();
  const spotSampleDynScratch: FlameDynamics = createFlameDynamicsScratch();
  const visualMetricsScratch = { isFire: true, displayConf: 96.4 };
  const liveEyeBgResultScratch: { drawn: boolean; frame: RobotEyeFrame | null } = {
    drawn: false,
    frame: null,
  };
  const activeFeedbackScratch: ThermalProbeFeedback = {
    text: "",
    tone: "clear",
    alpha: 0,
  };

  // Transient thermal pin-limit / clear-all feedback state (HUD toast + hint bar)
  let probeFeedbackText = "";
  let probeFeedbackTone: "limit" | "clear" = "clear";
  let probeFeedbackUntilMs = 0;
  let probeFeedbackTimerId: number | null = null;
  let hudFontRequested = false;

  const clearProbeFeedback = (): void => {
    if (probeFeedbackTimerId !== null) {
      window.clearTimeout(probeFeedbackTimerId);
      probeFeedbackTimerId = null;
    }
    probeFeedbackText = "";
    probeFeedbackUntilMs = 0;
  };

  const getActiveProbeFeedback = (): ThermalProbeFeedback | null => {
    if (!probeFeedbackText || probeFeedbackUntilMs <= 0) {
      return null;
    }
    const remainingMs = probeFeedbackUntilMs - performance.now();
    if (remainingMs <= 0) {
      probeFeedbackText = "";
      probeFeedbackUntilMs = 0;
      return null;
    }
    activeFeedbackScratch.text = probeFeedbackText;
    activeFeedbackScratch.tone = probeFeedbackTone;
    activeFeedbackScratch.alpha = reducedMotion ? 1 : clamp(remainingMs / 320, 0, 1);
    return activeFeedbackScratch;
  };

  // Calm low-jitter stabilization state for prefers-reduced-motion: reduce
  let lastReducedMotionRenderMs = 0;
  let stabilizedFireBox: Box2D | null = null;
  let stabilizedPeakPoint: Point2D | null = null;
  const resetReducedMotionStabilizers = (): void => {
    stabilizedFireBox = null;
    stabilizedPeakPoint = null;
  };

  // Real radiometric peak temperature state with smooth exponential post-smother cooldown (~4.5s)
  const COOLDOWN_TAU_SEC = 0.9;
  const LIVE_TEMP_TAU_SEC = 0.16;
  let displayedTempC = ACTIVE_FIRE_TEMP_C;
  let cooldownActive = false;
  let prevTransitionKey = "fire:1:0";
  let scenarioTransitionGuardFrames = 6;
  let prevEmittedTempC = Number.NaN;
  let prevEmittedExtinguished: boolean | null = null;

  const syncTransitionGuard = (): void => {
    const nextKey = `${state.scenario}:${state.fireActive ? 1 : 0}:${state.extinguished ? 1 : 0}`;
    if (nextKey !== prevTransitionKey) {
      prevTransitionKey = nextKey;
      scenarioTransitionGuardFrames = 6;
    }
  };

  // Guard cache to prevent redundant DOM writes
  let prevClassText = "";
  let prevConfText = "";
  let prevThresholdBadgeText = "";
  let prevSuppressionStateText = "";
  let prevFillScale = "";
  let prevFillState = "";
  let prevPeakTempText = "";
  let prevAriaLabel = "";
  let prevMode: VisionMode | null = null;
  let prevScenario: VisionScenario | null = null;

  // Self-contained FLIP sliding pill for thermal palette segmented group (when not owned by motionSystem)
  let paletteFlipPill: HTMLSpanElement | null = null;
  let paletteFlipOwned = false;
  let paletteFlipAnim: Animation | null = null;
  const paletteGroupPrevPos = palettePillsEl?.style.position ?? "";
  const paletteBtnPrevStyles: Array<{
    el: HTMLButtonElement;
    pos: string;
    isolation: string;
    bg: string;
  }> = [];

  const ensurePaletteFlipPill = (): void => {
    if (!palettePillsEl || paletteButtons.length < 2) {
      return;
    }
    if (paletteFlipPill && paletteFlipOwned) {
      return;
    }
    const existingMotionPill =
      palettePillsEl.querySelector<HTMLSpanElement>(".motion-flip-pill");
    if (existingMotionPill) {
      paletteFlipPill = existingMotionPill;
      paletteFlipOwned = false;
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.getComputedStyle(palettePillsEl).position === "static"
    ) {
      palettePillsEl.style.position = "relative";
    }
    palettePillsEl.dataset.flipSegmented = "true";
    for (let i = 0; i < paletteButtons.length; i++) {
      const btn = paletteButtons[i];
      paletteBtnPrevStyles.push({
        el: btn,
        pos: btn.style.position,
        isolation: btn.style.isolation,
        bg: btn.style.backgroundColor,
      });
      if (
        typeof window !== "undefined" &&
        window.getComputedStyle(btn).position === "static"
      ) {
        btn.style.position = "relative";
      }
      btn.style.isolation = "isolate";
      btn.style.backgroundColor = "transparent";
    }
    const pill = document.createElement("span");
    pill.className = "motion-flip-pill";
    pill.setAttribute("aria-hidden", "true");
    pill.dataset.flipId = "pyro-vision-palette-pill";
    pill.style.position = "absolute";
    pill.style.inset = "0";
    pill.style.borderRadius = "inherit";
    pill.style.backgroundColor = "var(--ink, #F3F4F6)";
    pill.style.pointerEvents = "none";
    pill.style.zIndex = "-1";
    paletteFlipPill = pill;
    paletteFlipOwned = true;
  };

  const syncPaletteFlipPill = (
    activeBtn: HTMLButtonElement | null,
    animate: boolean,
  ): void => {
    if (!activeBtn) {
      return;
    }
    ensurePaletteFlipPill();
    if (!paletteFlipPill || !paletteFlipOwned) {
      return;
    }
    if (paletteFlipPill.parentElement === activeBtn) {
      return;
    }
    const prevParent = paletteFlipPill.parentElement;
    const canFlip =
      animate &&
      !reducedMotion &&
      paletteFlipPill.isConnected &&
      prevParent !== null &&
      typeof paletteFlipPill.animate === "function";

    let firstRect: DOMRect | null = null;
    if (canFlip) {
      const rect = paletteFlipPill.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        firstRect = rect;
      }
    }

    if (paletteFlipAnim) {
      paletteFlipAnim.cancel();
      paletteFlipAnim = null;
    }
    activeBtn.appendChild(paletteFlipPill);

    if (firstRect) {
      const lastRect = paletteFlipPill.getBoundingClientRect();
      if (lastRect.width > 0 && lastRect.height > 0) {
        const dx = firstRect.left - lastRect.left;
        const dy = firstRect.top - lastRect.top;
        const sx = firstRect.width / lastRect.width;
        const sy = firstRect.height / lastRect.height;
        if (
          Math.abs(dx) > 0.5 ||
          Math.abs(dy) > 0.5 ||
          Math.abs(sx - 1) > 0.01 ||
          Math.abs(sy - 1) > 0.01
        ) {
          paletteFlipPill.style.transformOrigin = "top left";
          paletteFlipAnim = paletteFlipPill.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
              { transform: "translate3d(0, 0, 0) scale(1, 1)" },
            ],
            {
              duration: 320,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            },
          );
          paletteFlipAnim.onfinish = () => {
            paletteFlipAnim = null;
          };
          paletteFlipAnim.oncancel = () => {
            paletteFlipAnim = null;
          };
        }
      }
    }
  };

  const motionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotion = motionQuery?.matches ?? false;

  const coarsePointerQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(hover: none), (pointer: coarse)")
      : null;
  let isCoarsePointer = coarsePointerQuery?.matches ?? false;
  const isFineHoverAllowed = (pointerType?: string): boolean => {
    if (pointerType === "touch") {
      return false;
    }
    return !isCoarsePointer;
  };

  const updateCanvasSize = (): boolean => {
    if (!canvas) {
      return false;
    }
    if (canvas.width !== BACKING_W || canvas.height !== BACKING_H) {
      canvas.width = BACKING_W;
      canvas.height = BACKING_H;
      return true;
    }
    return false;
  };

  const syncModeDom = (): void => {
    if (prevMode === state.mode) {
      return;
    }
    const entries: readonly [HTMLButtonElement | null, VisionMode][] = [
      [btnModeRgb, "rgb"],
      [btnModeThermal, "thermal"],
      [btnModeBbox, "bbox"],
    ];
    for (let i = 0; i < entries.length; i++) {
      const [btn, mode] = entries[i];
      if (!btn) {
        continue;
      }
      const isActive = state.mode === mode;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    }
    prevMode = state.mode;
    const isThermal = state.mode === "thermal";
    if (canvas) {
      canvas.dataset.visionMode = state.mode;
      canvas.classList.toggle("is-thermal-probe", isThermal);
      if (isThermal) {
        canvas.tabIndex = 0;
        canvas.setAttribute("aria-roledescription", "Interactive thermal spot-meter");
        canvas.setAttribute(
          "aria-keyshortcuts",
          "ArrowUp ArrowDown ArrowLeft ArrowRight Enter Space c Delete Backspace",
        );
        canvas.style.outlineOffset = "-2px";
        canvas.style.touchAction = isCoarsePointer ? "pan-y" : "manipulation";
      } else {
        canvas.removeAttribute("tabindex");
        canvas.removeAttribute("aria-roledescription");
        canvas.removeAttribute("aria-keyshortcuts");
        canvas.style.outlineOffset = "";
        canvas.style.touchAction = "";
      }
    }
    if (paletteBarEl) {
      paletteBarEl.hidden = !isThermal;
      paletteBarEl.classList.toggle("is-visible", isThermal);
      if (isThermal) {
        syncThermalPaletteDom(false);
        syncThermalPinsDom();
      }
    }
  };

  const getIdleProbeHint = (): string =>
    isCoarsePointer || observedTouchPointer ? "Tap feed to pin" : "Click feed to pin";

  const syncThermalPinsDom = (): void => {
    const count = thermalPins.length;
    const hasClearedFeedback =
      count === 0 &&
      probeFeedbackTone === "clear" &&
      probeFeedbackUntilMs > performance.now();
    if (btnClearThermalPins) {
      btnClearThermalPins.hidden = count === 0;
      btnClearThermalPins.textContent =
        count > 0 ? `Clear (${count}/${MAX_THERMAL_PINS})` : "Clear pins";
      btnClearThermalPins.setAttribute(
        "aria-label",
        count > 0
          ? `Clear all ${count} pinned thermal spot ${count === 1 ? "probe" : "probes"}`
          : "Clear pinned thermal spot probes",
      );
    }
    if (probeHintEl) {
      const nextHint =
        count >= MAX_THERMAL_PINS
          ? `${count}/${MAX_THERMAL_PINS} max`
          : count > 0
            ? `${count}/${MAX_THERMAL_PINS} ${count === 1 ? "pin" : "pins"}`
            : hasClearedFeedback
              ? "Pins cleared"
              : getIdleProbeHint();
      if (probeHintEl.textContent?.trim() !== nextHint) {
        probeHintEl.textContent = nextHint;
      }
      probeHintEl.hidden = false;
    }
  };

  const triggerProbeFeedback = (text: string, tone: "limit" | "clear"): void => {
    clearProbeFeedback();
    probeFeedbackText = text;
    probeFeedbackTone = tone;
    probeFeedbackUntilMs = performance.now() + PROBE_FEEDBACK_DURATION_MS;
    syncThermalPinsDom();
    markDirty();
    if (typeof window !== "undefined") {
      probeFeedbackTimerId = window.setTimeout(() => {
        probeFeedbackTimerId = null;
        probeFeedbackText = "";
        probeFeedbackUntilMs = 0;
        if (disposed) {
          return;
        }
        syncThermalPinsDom();
        markDirty();
        if (canRenderNow() && state.mode === "thermal") {
          renderScene(animTimeSec, reducedMotion);
        }
      }, PROBE_FEEDBACK_DURATION_MS + 40);
    }
  };

  const ensureHudFontLoaded = (): void => {
    if (hudFontRequested || typeof document === "undefined" || !("fonts" in document)) {
      return;
    }
    hudFontRequested = true;
    void document.fonts
      .load('400 10px "IBM Plex Mono"')
      .then(() => {
        markDirty();
        if (!disposed && canRenderNow()) {
          renderScene(animTimeSec, reducedMotion);
        }
      })
      .catch(() => {
        // System monospace fallback stays active if font fetch is unavailable
      });
  };

  const resolveButtonPalette = (btn: HTMLButtonElement): ThermalPalette => {
    const raw = btn.dataset.thermalPalette ?? btn.getAttribute("data-thermal-palette");
    if (raw) {
      return normalizeThermalPalette(raw);
    }
    if (btn.id.includes("white")) return "white_hot";
    if (btn.id.includes("arctic")) return "arctic";
    return "ironbow";
  };

  const syncThermalPaletteDom = (animateFlip = false): void => {
    let activeBtn: HTMLButtonElement | null = null;
    for (let i = 0; i < paletteButtons.length; i++) {
      const btn = paletteButtons[i];
      const pal = resolveButtonPalette(btn);
      const isActive = state.thermalPalette === pal;
      if (btn.classList.contains("is-active") !== isActive) {
        btn.classList.toggle("is-active", isActive);
      }
      const pressedStr = String(isActive);
      if (btn.getAttribute("aria-pressed") !== pressedStr) {
        btn.setAttribute("aria-pressed", pressedStr);
      }
      if (isActive) {
        activeBtn = btn;
      }
    }
    if (canvas && canvas.dataset.activeThermalPalette !== state.thermalPalette) {
      canvas.dataset.activeThermalPalette = state.thermalPalette;
    }
    if (!paletteBarEl?.hidden) {
      syncPaletteFlipPill(activeBtn, animateFlip);
    }
  };

  const syncScenarioDom = (): void => {
    if (prevScenario === state.scenario) {
      return;
    }
    const entries: readonly [HTMLButtonElement | null, VisionScenario][] = [
      [btnScenFire, "fire"],
      [btnScenClear, "clear"],
      [btnScenDecoy, "decoy_plate"],
      [btnScenSteam, "steam_plume"],
    ];
    for (let i = 0; i < entries.length; i++) {
      const [btn, scen] = entries[i];
      if (!btn) {
        continue;
      }
      const isActive = state.scenario === scen;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    }
    prevScenario = state.scenario;
  };

  const getVisualMetrics = (): { isFire: boolean; displayConf: number } => {
    if (state.scenario === "decoy_plate") {
      visualMetricsScratch.isFire = false;
      visualMetricsScratch.displayConf = DECOY_CONFIDENCE;
      return visualMetricsScratch;
    }
    if (state.scenario === "steam_plume") {
      visualMetricsScratch.isFire = false;
      visualMetricsScratch.displayConf = STEAM_CONFIDENCE;
      return visualMetricsScratch;
    }
    if (state.scenario === "clear") {
      visualMetricsScratch.isFire = false;
      visualMetricsScratch.displayConf = 0;
      return visualMetricsScratch;
    }
    const isFire = state.fireActive && !state.extinguished;
    visualMetricsScratch.isFire = isFire;
    visualMetricsScratch.displayConf = isFire ? normalizeConfidence(state.confidence) : 0;
    return visualMetricsScratch;
  };

  const syncPeakTempDom = (peakTempC: number, emitCallback = true): void => {
    const activePeakTempEl =
      peakTempEl && peakTempEl.isConnected
        ? peakTempEl
        : document.getElementById("vision-peak-temp");
    const roundedPeakC = Math.round(peakTempC);
    const peakTempText = `${roundedPeakC}°C`;
    if (
      activePeakTempEl &&
      (prevPeakTempText !== peakTempText || activePeakTempEl.textContent !== peakTempText)
    ) {
      activePeakTempEl.textContent = peakTempText;
      prevPeakTempText = peakTempText;
    }
    if (
      roundedPeakC !== prevEmittedTempC ||
      state.extinguished !== prevEmittedExtinguished
    ) {
      prevEmittedTempC = roundedPeakC;
      prevEmittedExtinguished = state.extinguished;
      if (emitCallback) {
        options.onLivePeakTempChange?.(roundedPeakC, state.extinguished);
      }
    }
  };

  const stepDisplayedTempC = (
    targetTempC: number,
    dtSec: number,
    isStatic: boolean,
    isFire: boolean,
  ): number => {
    if (isFire) {
      cooldownActive = false;
      displayedTempC = ACTIVE_FIRE_TEMP_C;
      return displayedTempC;
    }
    if (isStatic || reducedMotion) {
      cooldownActive = false;
      displayedTempC = targetTempC;
      return displayedTempC;
    }
    if (cooldownActive) {
      const boundedTarget = state.extinguished
        ? Math.min(displayedTempC, Math.max(SMOTHERED_RESIDUAL_TEMP_C, targetTempC))
        : targetTempC;
      if (dtSec > 0) {
        const decayAlpha = 1 - Math.exp(-dtSec / COOLDOWN_TAU_SEC);
        const nextTemp = displayedTempC + (boundedTarget - displayedTempC) * decayAlpha;
        displayedTempC = state.extinguished ? Math.min(displayedTempC, nextTemp) : nextTemp;
      }
      if (Math.abs(displayedTempC - boundedTarget) <= 0.45) {
        displayedTempC = boundedTarget;
        if (displayedTempC <= SMOTHERED_RESIDUAL_TEMP_C + 0.45) {
          displayedTempC = SMOTHERED_RESIDUAL_TEMP_C;
          cooldownActive = false;
        }
      }
      return displayedTempC;
    }
    if (dtSec > 0) {
      const trackAlpha = 1 - Math.exp(-dtSec / LIVE_TEMP_TAU_SEC);
      displayedTempC += (targetTempC - displayedTempC) * trackAlpha;
      if (Math.abs(displayedTempC - targetTempC) <= 0.15) {
        displayedTempC = targetTempC;
      }
    }
    return displayedTempC;
  };

  const readDomKitchenOverride = (): {
    phase: KitchenPhase | null;
    deployProgress: number | null;
  } => {
    const sources = [overlayEl, actionStageEl, stageStickyEl];
    let phase: KitchenPhase | null = null;
    let deployProgress: number | null = null;
    for (let i = 0; i < sources.length; i++) {
      const el = sources[i];
      if (!el) continue;
      if (phase === null) {
        const raw =
          el.dataset.actionPhase ??
          el.dataset.kitchenState ??
          el.dataset.kitchenPhase ??
          el.dataset.kitchenStage ??
          null;
        phase = normalizeKitchenPhase(raw);
      }
      if (deployProgress === null) {
        const rawProg = el.dataset.deployProgress ?? el.dataset.armProgress ?? null;
        if (rawProg !== null && rawProg !== "") {
          const parsed = Number.parseFloat(rawProg);
          if (Number.isFinite(parsed)) {
            deployProgress = clamp(parsed, 0, 1);
          }
        }
      }
    }
    if (phase === null && typeof document !== "undefined") {
      const deployCard = document.getElementById("phone-deploy-progress");
      if (deployCard && !deployCard.hidden) {
        phase = "arm_deploying";
      }
    }
    return { phase, deployProgress };
  };

  const reconcileKitchenState = (eyeFrame: RobotEyeFrame | null): boolean => {
    const prevPhase = state.kitchenState;
    const prevDeg = state.armAngleDeg;
    const prevFire = state.fireActive;
    const prevExt = state.extinguished;
    const prevConf = state.confidence;

    const domOverride = readDomKitchenOverride();
    const domPhaseChanged =
      domOverride.phase !== null && domOverride.phase !== lastAppliedDomPhase;

    // Release manual scenario lock (Patrol / Decoy / Steam / Pan fire click) as soon as scroll moves to a new kitchen phase
    if (
      manualScenarioLockedPhase !== null &&
      domOverride.phase !== null &&
      domOverride.phase !== manualScenarioLockedPhase
    ) {
      manualScenarioLockedPhase = null;
      userPinnedClearPatrol = false;
      explicitKitchenState = null;
      explicitDeployProgress = null;
      if (state.scenario === "decoy_plate" || state.scenario === "steam_plume") {
        state.scenario = domOverride.phase === "fire_smothered" ? "clear" : "fire";
        syncScenarioDom();
      }
    }

    if (state.scenario === "decoy_plate" || state.scenario === "steam_plume") {
      state.kitchenState = "none";
      state.deployProgress = 0;
      state.armAngleDeg = 0;
      return prevPhase !== state.kitchenState || prevDeg !== state.armAngleDeg;
    }

    let nextPhase: KitchenPhase = "none";
    let nextProgress = 0;

    const isManualLockedOnSamePhase =
      manualScenarioLockedPhase !== null &&
      (domOverride.phase === null || domOverride.phase === manualScenarioLockedPhase);
    const allowDomPhase =
      explicitKitchenState === null &&
      domOverride.phase !== null &&
      !userPinnedClearPatrol &&
      !isManualLockedOnSamePhase;
    const allowLiveSync =
      !userPinnedClearPatrol &&
      !isManualLockedOnSamePhase &&
      scenarioTransitionGuardFrames === 0 &&
      pendingLiveTransition === null;

    if (explicitKitchenState !== null) {
      nextPhase = explicitKitchenState;
      nextProgress =
        explicitDeployProgress !== null
          ? explicitDeployProgress
          : nextPhase === "fire_smothered"
            ? 1
            : nextPhase === "arm_deploying"
              ? state.deployProgress > 0.02
                ? state.deployProgress
                : 0.56
              : 0;
    } else if (allowDomPhase && domOverride.phase !== null) {
      nextPhase = domOverride.phase;
      lastAppliedDomPhase = nextPhase;
      nextProgress =
        domOverride.deployProgress !== null
          ? domOverride.deployProgress
          : eyeFrame &&
              typeof eyeFrame.deployProgress === "number" &&
              Number.isFinite(eyeFrame.deployProgress) &&
              (nextPhase === "arm_deploying" ? eyeFrame.deployProgress > 0.02 : true)
            ? clamp(eyeFrame.deployProgress, 0, 1)
            : nextPhase === "fire_smothered"
              ? 1
              : nextPhase === "arm_deploying"
                ? 0.56
                : 0;

      if (nextPhase === "fire_smothered") {
        state.fireActive = false;
        state.extinguished = true;
        state.scenario = "clear";
        state.confidence = 0;
        syncScenarioDom();
      } else if (nextPhase === "fire_alert") {
        state.scenario = "fire";
        state.fireActive = true;
        state.extinguished = false;
        if (domPhaseChanged || state.confidence <= AUTONOMOUS_DEPLOY_THRESHOLD_PCT) {
          state.confidence =
            state.lastFireConfidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT
              ? state.lastFireConfidence
              : 96.4;
        }
        cooldownActive = false;
        syncScenarioDom();
      } else if (nextPhase === "arm_deploying") {
        state.scenario = "fire";
        state.extinguished = false;
        const eyeFireOn = eyeFrame && typeof eyeFrame.isFireActive === "boolean"
          ? eyeFrame.isFireActive
          : nextProgress < 0.72;
        state.fireActive = eyeFireOn;
        if (eyeFireOn) {
          const baseConf =
            state.lastFireConfidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT
              ? state.lastFireConfidence
              : 96.4;
          const intensity =
            eyeFrame && typeof eyeFrame.fireIntensity === "number" && Number.isFinite(eyeFrame.fireIntensity)
              ? clamp(eyeFrame.fireIntensity, 0, 1)
              : 1;
          state.confidence = Number((baseConf * intensity).toFixed(1));
        } else {
          state.confidence = 0;
        }
        cooldownActive = false;
        syncScenarioDom();
      } else if (nextPhase === "approach") {
        const eyeFireOn = eyeFrame && typeof eyeFrame.isFireActive === "boolean"
          ? eyeFrame.isFireActive
          : true;
        state.extinguished = false;
        state.fireActive = eyeFireOn;
        cooldownActive = false;
        if (eyeFireOn) {
          state.scenario = "fire";
          if (domPhaseChanged || state.confidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT || state.confidence <= 0) {
            state.confidence = 74;
          }
        } else {
          state.scenario = "clear";
          state.confidence = 0;
        }
        syncScenarioDom();
      }
    } else if (allowLiveSync && eyeFrame?.kitchenState) {
      const eyePhase = eyeFrame.kitchenState;
      const eyeProg =
        typeof eyeFrame.deployProgress === "number" && Number.isFinite(eyeFrame.deployProgress)
          ? clamp(eyeFrame.deployProgress, 0, 1)
          : eyePhase === "fire_smothered"
            ? 1
            : 0;
      if (state.extinguished && !state.fireActive && eyeFrame.isFireActive === false) {
        nextPhase = "fire_smothered";
        nextProgress = 1;
      } else {
        nextPhase = eyePhase;
        nextProgress = eyeProg;
      }
      if (nextPhase === "fire_smothered") {
        state.fireActive = false;
        state.extinguished = true;
        state.scenario = "clear";
        state.confidence = 0;
        syncScenarioDom();
      } else if (nextPhase === "fire_alert") {
        state.scenario = "fire";
        state.fireActive = true;
        state.extinguished = false;
        if (state.confidence <= AUTONOMOUS_DEPLOY_THRESHOLD_PCT) {
          state.confidence =
            state.lastFireConfidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT
              ? state.lastFireConfidence
              : 96.4;
        }
        cooldownActive = false;
        syncScenarioDom();
      } else if (nextPhase === "arm_deploying") {
        state.scenario = "fire";
        state.extinguished = false;
        const eyeFireOn = eyeFrame.isFireActive !== false;
        state.fireActive = eyeFireOn;
        if (eyeFireOn && typeof eyeFrame.fireIntensity === "number" && Number.isFinite(eyeFrame.fireIntensity)) {
          const baseConf =
            state.lastFireConfidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT
              ? state.lastFireConfidence
              : 96.4;
          state.confidence = Number((baseConf * clamp(eyeFrame.fireIntensity, 0, 1)).toFixed(1));
        } else if (!eyeFireOn) {
          state.confidence = 0;
        }
        syncScenarioDom();
      } else if (nextPhase === "approach") {
        const eyeFireOn = eyeFrame.isFireActive === true;
        state.extinguished = false;
        state.fireActive = eyeFireOn;
        if (eyeFireOn) {
          state.scenario = "fire";
          if (state.confidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT || state.confidence <= 0) {
            state.confidence = 74;
          }
        } else {
          state.scenario = "clear";
          state.confidence = 0;
        }
        syncScenarioDom();
      }
    } else if (state.extinguished && !state.fireActive) {
      nextPhase = "fire_smothered";
      nextProgress = 1;
    } else if (state.fireActive && !state.extinguished) {
      const conf = normalizeConfidence(state.confidence);
      nextPhase = conf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT ? "fire_alert" : "approach";
      nextProgress = 0;
    } else if (!userPinnedClearPatrol && state.standoffCm > 48) {
      nextPhase = "approach";
      nextProgress = 0;
    } else {
      nextPhase = "none";
      nextProgress = 0;
    }

    state.kitchenState = nextPhase;
    state.deployProgress = clamp(nextProgress, 0, 1);
    state.armAngleDeg =
      nextPhase === "fire_smothered"
        ? 180
        : nextPhase === "arm_deploying"
          ? Math.round(state.deployProgress * 180)
          : 0;

    if (nextPhase === "fire_smothered" && !prevExt) {
      cooldownActive = false;
      displayedTempC = resolveLiveRadiometricTempC(state, false, eyeFrame, true);
    } else if (nextPhase === "fire_alert" && !prevFire) {
      cooldownActive = false;
      displayedTempC = ACTIVE_FIRE_TEMP_C;
    } else if (nextPhase === "approach" && !state.fireActive && (prevFire || prevExt)) {
      cooldownActive = false;
      displayedTempC = AMBIENT_BASELINE_TEMP_C;
    }

    return (
      prevPhase !== state.kitchenState ||
      prevDeg !== state.armAngleDeg ||
      prevFire !== state.fireActive ||
      prevExt !== state.extinguished ||
      Math.abs(prevConf - state.confidence) >= 0.05
    );
  };

  const syncTelemetryDom = (): void => {
    const { isFire, displayConf } = getVisualMetrics();
    const autoDeployTriggered = isFire && displayConf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT;
    const isDeploying = state.kitchenState === "arm_deploying";
    const isApproach = state.kitchenState === "approach";
    const isSmothered = state.extinguished || state.kitchenState === "fire_smothered";

    const classText =
      state.scenario === "decoy_plate"
        ? `Cool ceramic plate ignored (<${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%)`
        : state.scenario === "steam_plume"
          ? `Boiling water steam ignored (<${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%)`
          : isDeploying
            ? "180° arm deploying — Draping 14×14″ blanket"
            : isSmothered
              ? "Fire smothered — 14×14″ blanket deployed"
              : isApproach
                ? isFire
                  ? `Approaching stove — Flare-up below >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}% trigger`
                  : "Approaching stove — Scanning cooktop"
                : autoDeployTriggered
                  ? "Pan fire detected — Autonomous deploy"
                  : isFire
                    ? `Pan fire below >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}% deploy threshold`
                    : "Kitchen clear — Autonomous standby";

    const thresholdBadgeState = isDeploying
      ? "180° arm deploying"
      : isSmothered
        ? "Smothered"
        : isApproach
          ? "Approach"
          : autoDeployTriggered
            ? "Triggered"
            : isFire
              ? "Monitoring"
              : "Standby";
    const thresholdBadgeAttr = isDeploying
      ? "deploying"
      : isSmothered
        ? "smothered"
        : isApproach
          ? "approach"
          : autoDeployTriggered
            ? "triggered"
            : isFire
              ? "monitoring"
              : "standby";
    const thresholdBadgeText = `${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL} — ${thresholdBadgeState}`;
    const suppressionStateText = isDeploying
      ? "180° arm deploying…"
      : isSmothered
        ? "Fire smothered — 14×14″ blanket"
        : isApproach
          ? `Approaching stove (>${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}% trigger)`
          : autoDeployTriggered
            ? `Autonomous deploy (>${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%)`
            : `Standby (>${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}% trigger)`;

    const confText = `${displayConf.toFixed(1)}%`;
    const pct = clamp(displayConf, 0, 100);
    const fillScale = `scaleX(${(pct / 100).toFixed(4)})`;
    const fillState =
      state.scenario === "decoy_plate"
        ? "decoy"
        : state.scenario === "steam_plume"
          ? "steam"
          : isDeploying
            ? "deploying"
            : isApproach && !isFire
              ? "approach"
              : isFire
                ? "fire"
                : "clear";
    const peakTempC = isFire
      ? ACTIVE_FIRE_TEMP_C
      : reducedMotion || !visible
        ? resolveLiveRadiometricTempC(
            state,
            isFire,
            options.getLiveEyeFrame?.() ?? null,
            scenarioTransitionGuardFrames > 0,
          )
        : displayedTempC;

    if (classLabelEl && prevClassText !== classText) {
      classLabelEl.textContent = classText;
      prevClassText = classText;
    }

    if (confValueEl && prevConfText !== confText) {
      confValueEl.textContent = confText;
      prevConfText = confText;
    }

    if (thresholdBadgeEl && prevThresholdBadgeText !== thresholdBadgeText) {
      thresholdBadgeEl.textContent = thresholdBadgeText;
      thresholdBadgeEl.dataset.deployState = thresholdBadgeAttr;
      prevThresholdBadgeText = thresholdBadgeText;
    }

    if (suppressionStateEl && prevSuppressionStateText !== suppressionStateText) {
      suppressionStateEl.textContent = suppressionStateText;
      prevSuppressionStateText = suppressionStateText;
    }

    if (confFillEl) {
      if (prevFillScale !== fillScale) {
        confFillEl.style.transform = fillScale;
        prevFillScale = fillScale;
      }
      if (prevFillState !== fillState) {
        confFillEl.dataset.state = fillState;
        confFillEl.classList.toggle("is-fire", fillState === "fire" || fillState === "deploying");
        confFillEl.classList.toggle("is-clear", fillState === "clear" || fillState === "approach");
        prevFillState = fillState;
      }
    }

    if (canvas && prevCanvasKitchenState !== state.kitchenState) {
      canvas.dataset.kitchenState = state.kitchenState;
      prevCanvasKitchenState = state.kitchenState;
    }

    syncPeakTempDom(peakTempC);
    syncCanvasAriaLabel(peakTempC);
  };

  const syncRoverPovDom = (): void => {
    const btn =
      btnRoverPov && btnRoverPov.isConnected
        ? btnRoverPov
        : (document.getElementById("btn-toggle-rover-pov") as HTMLButtonElement | null);
    if (!btn) {
      return;
    }
    btn.classList.toggle("is-active", roverPovActive);
    btn.setAttribute("aria-pressed", roverPovActive ? "true" : "false");
    btn.dataset.povActive = roverPovActive ? "true" : "false";
    btn.setAttribute(
      "aria-label",
      roverPovActive
        ? "Exit rover first-person view"
        : "Switch main 3D viewport to rover first-person view",
    );
    const dot = ensureRoverPovDot(btn);
    if (roverPovActive) {
      const { isFire } = getVisualMetrics();
      dot.style.backgroundColor = isFire ? FLAME_ACCENT : "currentColor";
      dot.style.opacity = "1";
    } else {
      dot.style.backgroundColor = "currentColor";
      dot.style.opacity = "0.42";
    }
  };

  const syncCanvasAriaLabel = (peakTempC?: number): void => {
    if (!canvas) {
      return;
    }
    const { isFire, displayConf } = getVisualMetrics();
    const roundedTempC = Math.round(peakTempC ?? displayedTempC);
    const modeName =
      state.mode === "thermal"
        ? "Thermal FLIR"
        : state.mode === "bbox"
          ? "Neural Segmentation"
          : "RGB Camera";
    const autoDeployTriggered = isFire && displayConf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT;
    const isDeploying = state.kitchenState === "arm_deploying";
    const isApproach = state.kitchenState === "approach";
    const isSmothered = state.extinguished || state.kitchenState === "fire_smothered";
    const statusText =
      state.scenario === "decoy_plate"
        ? `Orange ceramic plate rejected at ${displayConf.toFixed(1)}% confidence (${roundedTempC}°C; ${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL})`
        : state.scenario === "steam_plume"
          ? `Boiling water steam plume ignored at ${displayConf.toFixed(1)}% confidence (${roundedTempC}°C; ${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL})`
          : isDeploying
            ? `180° blanket arm deploying (${displayConf.toFixed(1)}% confidence, ${roundedTempC}°C; ${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL})`
            : isSmothered
              ? `Fire smothered, 0.0% confidence (${roundedTempC}°C; ${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL})`
              : isApproach
                ? `Approaching stove at ${state.standoffCm} cm standoff, ${displayConf.toFixed(1)}% confidence (${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL})`
                : autoDeployTriggered
                  ? `Pan fire detected at ${displayConf.toFixed(1)}% confidence (${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL}, triggered)`
                  : isFire
                    ? `Pan fire detected at ${displayConf.toFixed(1)}% confidence (${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL})`
                    : `Kitchen clear, 0.0% confidence (${AUTONOMOUS_DEPLOY_THRESHOLD_LABEL})`;
    const povSuffix = roverPovActive ? ", main 3D viewport in Rover POV" : "";
    const pinSuffix =
      state.mode === "thermal"
        ? ` — ${thermalPins.length} of ${MAX_THERMAL_PINS} spot probes pinned. Use arrow keys to move thermal probe, Enter or Space to pin, C, Delete, or Backspace to clear.`
        : "";
    const nextLabel = `PyroBot AI Vision ${modeName} feed — ${state.zoneLabel}: ${statusText}${povSuffix}${pinSuffix}`;
    if (prevAriaLabel !== nextLabel) {
      canvas.setAttribute("aria-label", nextLabel);
      prevAriaLabel = nextLabel;
    }
  };

  const renderRgbMode = (
    t: number,
    isStatic: boolean,
    isFire: boolean,
    displayConf: number,
    peakTempC: number,
    dyn: FlameDynamics,
    liveEyeDrawn: boolean,
    eyeFrame: RobotEyeFrame | null,
  ): void => {
    if (!ctx) {
      return;
    }
    const { flicker } = dyn;
    const isDecoy = state.scenario === "decoy_plate";
    const isSteam = state.scenario === "steam_plume";
    const isFryer = state.stationKind === "fryers";
    const isCounter = state.stationKind === "counter";

    if (!liveEyeDrawn) {
    // ------------------------------------------------------------------------
    // 1. Dark-Kitchen Backsplash & Range Hood Backdrop (y: 0..108)
    // ------------------------------------------------------------------------
    const wallGrad = ctx.createLinearGradient(0, 0, 0, 112);
    wallGrad.addColorStop(0, "#090808");
    wallGrad.addColorStop(0.55, isCounter ? "#17171a" : "#151311");
    wallGrad.addColorStop(1, isCounter ? "#202124" : "#1b1815");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, VIRTUAL_W, 112);

    // Subtle dark ceramic subway backsplash tile lines
    ctx.strokeStyle = "rgba(246, 242, 235, 0.045)";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let row = 0; row < 5; row++) {
      const y = 20 + row * 20;
      ctx.moveTo(0, y);
      ctx.lineTo(VIRTUAL_W, y);
      const offset = row % 2 === 0 ? 0 : 24;
      for (let x = offset; x < VIRTUAL_W; x += 48) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, Math.min(108, y + 20));
      }
    }
    ctx.stroke();

    // Subtle brushed stainless range-hood / pass-warmer overhang at very top
    const hoodGrad = ctx.createLinearGradient(0, 0, 0, 15);
    hoodGrad.addColorStop(0, isCounter ? "#2c2e33" : "#24211f");
    hoodGrad.addColorStop(0.7, "#171513");
    hoodGrad.addColorStop(1, "#0b0a09");
    ctx.fillStyle = hoodGrad;
    ctx.fillRect(0, 0, VIRTUAL_W, 14);
    ctx.fillStyle = "rgba(255, 245, 230, 0.08)";
    ctx.fillRect(0, 13, VIRTUAL_W, 1);

    // Ambient lighting bounce onto backsplash (warm ember fire vs cool kitchen LED)
    const wallGlow = ctx.createRadialGradient(190, 108, 12, 190, 96, 155);
    if (isFire) {
      wallGlow.addColorStop(0, `rgba(242, 92, 25, ${(0.28 * flicker).toFixed(3)})`);
      wallGlow.addColorStop(0.45, `rgba(225, 59, 59, ${(0.12 * flicker).toFixed(3)})`);
      wallGlow.addColorStop(1, "rgba(242, 92, 25, 0)");
    } else {
      wallGlow.addColorStop(0, "rgba(182, 212, 224, 0.09)");
      wallGlow.addColorStop(0.55, "rgba(120, 160, 180, 0.03)");
      wallGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    }
    ctx.fillStyle = wallGlow;
    ctx.fillRect(0, 0, VIRTUAL_W, 114);

    // ------------------------------------------------------------------------
    // 2. Brushed Stainless Steel Counter & Stovetop Deck (y: 106..216)
    // ------------------------------------------------------------------------
    const deckGrad = ctx.createLinearGradient(0, 106, 0, VIRTUAL_H);
    if (isCounter) {
      deckGrad.addColorStop(0, "#232528");
      deckGrad.addColorStop(0.14, "#35383d");
      deckGrad.addColorStop(0.55, "#2b2e33");
      deckGrad.addColorStop(0.84, "#1e2024");
      deckGrad.addColorStop(0.86, "#3b3f46");
      deckGrad.addColorStop(1, "#121417");
    } else {
      deckGrad.addColorStop(0, "#1c1a18");
      deckGrad.addColorStop(0.12, "#2b2825");
      deckGrad.addColorStop(0.55, "#23201e");
      deckGrad.addColorStop(0.84, "#181614");
      deckGrad.addColorStop(0.86, "#322e2b");
      deckGrad.addColorStop(1, "#100e0d");
    }
    ctx.fillStyle = deckGrad;
    ctx.fillRect(0, 106, VIRTUAL_W, VIRTUAL_H - 106);

    // Rear backsplash seam highlight
    ctx.fillStyle = "rgba(246, 242, 235, 0.14)";
    ctx.fillRect(0, 106, VIRTUAL_W, 1.2);

    // Perspective side stainless cooktop bezel seams
    ctx.strokeStyle = "rgba(246, 242, 235, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(54, 107);
    ctx.lineTo(14, 194);
    ctx.moveTo(330, 107);
    ctx.lineTo(370, 194);
    ctx.stroke();

    // Brushed metal horizontal grain streaks
    for (let i = 0; i < BRUSH_STREAKS.length; i++) {
      const s = BRUSH_STREAKS[i];
      ctx.fillStyle = `rgba(246, 242, 235, ${isCounter ? s.alpha * 1.45 : s.alpha})`;
      ctx.fillRect(s.x0, s.y, s.x1 - s.x0, 0.8);
    }

    // Specular fire reflection pool across stainless stovetop
    if (isFire) {
      const deckReflect = ctx.createRadialGradient(190, 158, 16, 190, 160, 145);
      deckReflect.addColorStop(0, `rgba(255, 134, 58, ${(0.26 * flicker).toFixed(3)})`);
      deckReflect.addColorStop(0.5, `rgba(242, 92, 25, ${(0.1 * flicker).toFixed(3)})`);
      deckReflect.addColorStop(1, "rgba(242, 92, 25, 0)");
      ctx.fillStyle = deckReflect;
      ctx.fillRect(0, 106, VIRTUAL_W, 92);
    }

    // Front stainless bullnose bevel edge
    ctx.fillStyle = "rgba(246, 242, 235, 0.16)";
    ctx.fillRect(0, 194, VIRTUAL_W, 1.2);

    // ------------------------------------------------------------------------
    // 3. Zone-Aware Station Surface (Fryer Basket Rim | Cast-Iron Grate | Brushed Prep Counter)
    // ------------------------------------------------------------------------
    if (isFryer && !isSteam) {
      drawFryerBasketRgb(ctx, isFire);
    } else if (isCounter) {
      // Brushed stainless prep counter with subtle recessed NSF work pad
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(88, 122);
      ctx.lineTo(292, 122);
      ctx.lineTo(310, 182);
      ctx.lineTo(70, 182);
      ctx.closePath();
      ctx.fillStyle = "rgba(22, 25, 30, 0.42)";
      ctx.fill();
      ctx.strokeStyle = "rgba(226, 232, 240, 0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Subtle induction/prep station center ring
      ctx.strokeStyle = "rgba(226, 232, 240, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(PAN_CX, 152, 62, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      // Outer cast-iron grate frame (perspective trapezoid)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(96, 120);
      ctx.lineTo(284, 120);
      ctx.lineTo(306, 184);
      ctx.lineTo(74, 184);
      ctx.closePath();
      ctx.fillStyle = "rgba(10, 9, 8, 0.62)";
      ctx.fill();
      ctx.strokeStyle = "#36312d";
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Recessed burner basin ellipse
      ctx.beginPath();
      ctx.ellipse(190, 152, 72, 22, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#0d0c0b";
      ctx.fill();
      ctx.strokeStyle = "rgba(246, 242, 235, 0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Cast-iron stovetop grid bars
      ctx.strokeStyle = isFire ? "#46362c" : "#302c29";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(86, 152);
      ctx.lineTo(294, 152);
      ctx.moveTo(190, 121);
      ctx.lineTo(190, 183);
      ctx.moveTo(104, 124);
      ctx.lineTo(154, 141);
      ctx.moveTo(276, 124);
      ctx.lineTo(226, 141);
      ctx.moveTo(84, 180);
      ctx.lineTo(148, 162);
      ctx.moveTo(296, 180);
      ctx.lineTo(232, 162);
      ctx.stroke();

      ctx.strokeStyle = isFire ? "rgba(255, 142, 82, 0.28)" : "rgba(246, 242, 235, 0.09)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(97, 120.5);
      ctx.lineTo(283, 120.5);
      ctx.moveTo(87, 151);
      ctx.lineTo(132, 151);
      ctx.moveTo(248, 151);
      ctx.lineTo(293, 151);
      ctx.stroke();
      ctx.restore();
    }

    // ------------------------------------------------------------------------
    // 3b. Warm-Orange Ceramic Plate (Prominent in decoy_plate, Subtle in fire)
    // ------------------------------------------------------------------------
    if (!isSteam) {
      drawDecoyPlateRgb(ctx, isDecoy);
    }

    // ------------------------------------------------------------------------
    // 4. Primary Cooking Vessel (Boiling Pot | Fryer Rim | Cast-Iron Skillet)
    // ------------------------------------------------------------------------
    const panCx = PAN_CX;
    const panCy = PAN_CY;
    const panRx = PAN_RX;
    const panRy = PAN_RY;

    if (isSteam) {
      drawBoilingPotRgb(ctx, t, isStatic);
    } else if (!isFryer) {
      const isGrillCastIron = state.stationKind === "grill";
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(panCx, panCy + 15, panRx * 1.04, panRy * 0.96, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(4, 4, 4, 0.72)";
      ctx.fill();

      // Handle extending right-front
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(panCx + panRx - 4, panCy + 3);
      ctx.lineTo(324, 152);
      ctx.quadraticCurveTo(332, 155, 326, 160);
      ctx.lineTo(panCx + panRx - 8, panCy + 11);
      ctx.closePath();
      const handleGrad = ctx.createLinearGradient(panCx + panRx, panCy, 328, 160);
      if (isGrillCastIron) {
        handleGrad.addColorStop(0, "#2f2c2a");
        handleGrad.addColorStop(0.3, isFire ? "#7a5846" : "#4b4744");
        handleGrad.addColorStop(0.65, "#252321");
        handleGrad.addColorStop(1, "#3d3a37");
      } else {
        handleGrad.addColorStop(0, "#4e4944");
        handleGrad.addColorStop(0.3, isFire ? "#a87a60" : "#8c8781");
        handleGrad.addColorStop(0.65, "#423e3a");
        handleGrad.addColorStop(1, "#6a6560");
      }
      ctx.fillStyle = handleGrad;
      ctx.fill();
      ctx.strokeStyle = "rgba(246, 242, 235, 0.22)";
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = "#141210";
      ctx.beginPath();
      ctx.ellipse(318, 155.5, 4.5, 1.7, 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isGrillCastIron ? "#7c7670" : "#c9c2b8";
      ctx.beginPath();
      ctx.arc(panCx + panRx + 4, panCy + 6.5, 1.3, 0, Math.PI * 2);
      ctx.arc(panCx + panRx + 9, panCy + 7.2, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Skillet cylinder wall
      ctx.beginPath();
      ctx.ellipse(panCx, panCy, panRx, panRy, 0, 0, Math.PI);
      ctx.lineTo(panCx - panRx + 4, panCy + 13);
      ctx.ellipse(panCx, panCy + 13, panRx - 4, panRy * 0.86, 0, Math.PI, 0, true);
      ctx.closePath();
      const skirtGrad = ctx.createLinearGradient(panCx - panRx, panCy, panCx + panRx, panCy);
      if (isGrillCastIron) {
        skirtGrad.addColorStop(0, "#171615");
        skirtGrad.addColorStop(0.22, isFire ? "#5c4134" : "#3a3735");
        skirtGrad.addColorStop(0.5, isFire ? "#744e39" : "#4a4643");
        skirtGrad.addColorStop(0.8, "#22201e");
        skirtGrad.addColorStop(1, "#141312");
      } else {
        skirtGrad.addColorStop(0, "#242220");
        skirtGrad.addColorStop(0.18, isFire ? "#765748" : "#625d58");
        skirtGrad.addColorStop(0.34, "#312e2b");
        skirtGrad.addColorStop(0.55, isFire ? "#99694c" : "#78736e");
        skirtGrad.addColorStop(0.78, "#2b2826");
        skirtGrad.addColorStop(1, "#1c1a18");
      }
      ctx.fillStyle = skirtGrad;
      ctx.fill();

      // Rolled metallic lip
      ctx.beginPath();
      ctx.ellipse(panCx, panCy, panRx, panRy, 0, 0, Math.PI * 2);
      const rimGrad = ctx.createLinearGradient(panCx - panRx, panCy - panRy, panCx + panRx, panCy + panRy);
      if (isGrillCastIron) {
        rimGrad.addColorStop(0, "#47433f");
        rimGrad.addColorStop(0.35, isFire ? "#c28660" : "#736e68");
        rimGrad.addColorStop(0.65, "#2d2a28");
        rimGrad.addColorStop(1, isFire ? "#8f5c3e" : "#56524d");
      } else {
        rimGrad.addColorStop(0, "#6d6862");
        rimGrad.addColorStop(0.35, isFire ? "#e0a57c" : "#b9b3ab");
        rimGrad.addColorStop(0.65, "#46423e");
        rimGrad.addColorStop(1, isFire ? "#b67954" : "#87817a");
      }
      ctx.fillStyle = rimGrad;
      ctx.fill();

      // Inner dark skillet floor
      ctx.beginPath();
      ctx.ellipse(panCx, panCy + 1.2, panRx - 5.2, panRy - 3, 0, 0, Math.PI * 2);
      const basinGrad = ctx.createRadialGradient(panCx, panCy + 2, 4, panCx, panCy + 1, panRx - 5);
      if (isFire) {
        basinGrad.addColorStop(0, "#5c2110");
        basinGrad.addColorStop(0.55, "#26130d");
        basinGrad.addColorStop(1, "#141110");
      } else {
        basinGrad.addColorStop(0, "#262523");
        basinGrad.addColorStop(0.6, "#181716");
        basinGrad.addColorStop(1, "#100f0e");
      }
      ctx.fillStyle = basinGrad;
      ctx.fill();

      if (!isFire && !state.extinguished) {
        ctx.beginPath();
        ctx.ellipse(panCx - 12, panCy + 1, 24, 6.5, -0.06, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(205, 224, 236, 0.075)";
        ctx.fill();
      }
      ctx.restore();
    }

    // ------------------------------------------------------------------------
    // 5. Skillet Contents: Flickering Grease Flare-Up OR Draped Blanket
    // ------------------------------------------------------------------------
    if (isFire) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const drift = isStatic ? 0 : Math.sin(t * (1.8 + i * 0.5) + i * 2.1) * 7;
        const rise = isStatic ? 0 : ((t * 14 + i * 24) % 42);
        const sy = 88 - rise * 0.65 - i * 8;
        const sx = panCx + (i - 1) * 14 + drift;
        const alpha = clamp(0.11 * (1 - rise / 46), 0.015, 0.11);
        const smokeGrad = ctx.createRadialGradient(sx, sy, 2, sx, sy, 22 + i * 5);
        smokeGrad.addColorStop(0, `rgba(120, 95, 82, ${alpha.toFixed(3)})`);
        smokeGrad.addColorStop(1, "rgba(40, 35, 32, 0)");
        ctx.fillStyle = smokeGrad;
        ctx.beginPath();
        ctx.arc(sx, sy, 24 + i * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const bloom = ctx.createRadialGradient(panCx, 126, 8, panCx, 122, 82);
      bloom.addColorStop(0, `rgba(255, 162, 66, ${(0.34 * flicker).toFixed(3)})`);
      bloom.addColorStop(0.42, `rgba(242, 92, 25, ${(0.2 * flicker).toFixed(3)})`);
      bloom.addColorStop(1, "rgba(225, 59, 59, 0)");
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(panCx, 122, 82, 0, Math.PI * 2);
      ctx.fill();

      const poolGrad = ctx.createRadialGradient(panCx, panCy + 2, 4, panCx, panCy + 2, 42);
      poolGrad.addColorStop(0, "rgba(255, 224, 130, 0.85)");
      poolGrad.addColorStop(0.45, "rgba(242, 92, 25, 0.6)");
      poolGrad.addColorStop(1, "rgba(225, 59, 59, 0)");
      ctx.fillStyle = poolGrad;
      ctx.beginPath();
      ctx.ellipse(panCx, panCy + 2, 42, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      const { w1, w2, w3, hPulse } = dyn;

      const outerGrad = ctx.createLinearGradient(panCx, panCy + 6, panCx, 78);
      outerGrad.addColorStop(0, "rgba(225, 59, 59, 0.85)");
      outerGrad.addColorStop(0.45, "rgba(242, 92, 25, 0.9)");
      outerGrad.addColorStop(0.85, "rgba(255, 134, 48, 0.65)");
      outerGrad.addColorStop(1, "rgba(255, 168, 76, 0.08)");
      ctx.fillStyle = outerGrad;

      drawFlameTongue(ctx, panCx - 16, panCy + 2, 34, 46 + hPulse * 0.5, -5 + w2 * 0.6, w1 * 0.5);
      drawFlameTongue(ctx, panCx + 17, panCy + 2, 32, 44 - hPulse * 0.35, 6 - w1 * 0.5, w2 * 0.5);
      drawFlameTongue(ctx, panCx, panCy + 4, 52, 61 + hPulse, w1 * 0.75, w2);

      const midGrad = ctx.createLinearGradient(panCx, panCy + 4, panCx, 90);
      midGrad.addColorStop(0, "rgba(255, 124, 42, 0.95)");
      midGrad.addColorStop(0.55, "rgba(255, 184, 72, 0.92)");
      midGrad.addColorStop(1, "rgba(255, 232, 148, 0.2)");
      ctx.fillStyle = midGrad;

      drawFlameTongue(ctx, panCx - 9, panCy + 3, 28, 43 + hPulse * 0.6, -2 + w3, -w2 * 0.5);
      drawFlameTongue(ctx, panCx + 9, panCy + 3, 26, 40 - hPulse * 0.4, 3 + w2 * 0.6, w3 * 0.5);
      drawFlameTongue(ctx, panCx, panCy + 4, 34, 50 + hPulse * 0.75, w2 * 0.5, w3);

      const coreGrad = ctx.createLinearGradient(panCx, panCy + 4, panCx, 114);
      coreGrad.addColorStop(0, "rgba(255, 250, 224, 0.98)");
      coreGrad.addColorStop(0.55, "rgba(255, 224, 132, 0.88)");
      coreGrad.addColorStop(1, "rgba(255, 178, 72, 0.05)");
      ctx.fillStyle = coreGrad;

      drawFlameTongue(ctx, panCx, panCy + 4, 22, 29 + hPulse * 0.35, w3 * 0.4, -w1 * 0.3);

      for (let i = 0; i < EMBER_SEEDS.length; i++) {
        const seed = EMBER_SEEDS[i];
        const progress = isStatic ? seed.phase : (seed.phase + t * seed.speed) % 1;
        const ex =
          panCx +
          seed.xOffset +
          Math.sin(progress * Math.PI * 2 + seed.swayFreq) * seed.swayAmp;
        const ey = panCy - 6 - progress * 74;
        const eAlpha = Math.sin(progress * Math.PI) * 0.9;
        ctx.fillStyle = `rgba(255, 206, 116, ${eAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, seed.radius * (1 - progress * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (state.extinguished && !isDecoy && !isSteam) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(panCx - 58, panCy - 6);
      ctx.quadraticCurveTo(panCx, panCy - 18, panCx + 60, panCy - 5);
      ctx.quadraticCurveTo(panCx + 70, panCy + 14, panCx + 52, panCy + 26);
      ctx.quadraticCurveTo(panCx, panCy + 34, panCx - 56, panCy + 24);
      ctx.quadraticCurveTo(panCx - 70, panCy + 12, panCx - 58, panCy - 6);
      ctx.closePath();

      const clothGrad = ctx.createLinearGradient(panCx - 60, panCy - 16, panCx + 60, panCy + 28);
      clothGrad.addColorStop(0, "#cbc4b8");
      clothGrad.addColorStop(0.45, "#e0dad0");
      clothGrad.addColorStop(0.75, "#b7b0a4");
      clothGrad.addColorStop(1, "#8d877c");
      ctx.fillStyle = clothGrad;
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 250, 240, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.clip();
      ctx.strokeStyle = "rgba(65, 58, 50, 0.16)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let gx = panCx - 70; gx <= panCx + 70; gx += 6) {
        ctx.moveTo(gx, panCy - 20);
        ctx.lineTo(gx - 8, panCy + 36);
      }
      for (let gy = panCy - 16; gy <= panCy + 32; gy += 6) {
        ctx.moveTo(panCx - 72, gy);
        ctx.lineTo(panCx + 72, gy + 2);
      }
      ctx.stroke();
      ctx.restore();
    }
    if (state.kitchenState === "arm_deploying" && !isDecoy && !isSteam) {
      drawDeployingArmFallback(ctx, state.deployProgress, "rgb");
    }
    }

    // ------------------------------------------------------------------------
    // 6. AI Vision Detection Overlay (Fire | Deploying | Approach | Rejected | Clear/Smothered)
    // ------------------------------------------------------------------------
    if (isFire) {
      const { bx, by, bw, bh, dispX, dispY, dispW, dispH, areaCm2 } = dyn;
      const isDeploying = state.kitchenState === "arm_deploying";
      const isApproach = state.kitchenState === "approach";
      const armDegSuffix =
        state.armAngleDeg > 0 && state.armAngleDeg < 180 ? ` ${state.armAngleDeg}°` : "";

      drawPrecisionReticleBox(ctx, bx, by, bw, bh, {
        bracketColor: isDeploying ? "#fb923c" : FLAME_ACCENT,
        hairlineColor: isDeploying
          ? "rgba(251, 146, 60, 0.76)"
          : "rgba(255, 138, 76, 0.72)",
        fillColor: isDeploying
          ? "rgba(251, 146, 60, 0.08)"
          : "rgba(255, 106, 26, 0.065)",
        cornerLen: 12,
        showMidTicks: true,
      });

      // Dark-cased precision split center crosshair so it stays crisp over white-hot flames
      const midX = snapHairline(bx + bw * 0.5);
      const midY = snapHairline(by + bh * 0.5);
      ctx.save();
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(midX - 6.5, midY);
      ctx.lineTo(midX - 2, midY);
      ctx.moveTo(midX + 2, midY);
      ctx.lineTo(midX + 6.5, midY);
      ctx.moveTo(midX, midY - 6.5);
      ctx.lineTo(midX, midY - 2);
      ctx.moveTo(midX, midY + 2);
      ctx.lineTo(midX, midY + 6.5);
      ctx.strokeStyle = HUD_CASING_DARK;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 224, 192, 0.92)";
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.restore();

      const autoDeployTriggered = displayConf > AUTONOMOUS_DEPLOY_THRESHOLD_PCT;
      const pillText = isDeploying
        ? `180° ARM DEPLOYING${armDegSuffix}`
        : isApproach
          ? `APPROACH | FIRE ${displayConf.toFixed(1)}%`
          : autoDeployTriggered
            ? `FIRE ${displayConf.toFixed(1)}% | AUTO DEPLOY >${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
            : `FIRE ${displayConf.toFixed(1)}%`;
      ctx.font = `600 9.2px ${MONO_FONT}`;
      const pillTextW = ctx.measureText(pillText).width;
      const pillW = pillTextW + 20;
      const pillH = 16;
      const pillPos = placeFireBadgeFlushInto(
        BADGE_POS_SCRATCH,
        bx,
        by,
        bw,
        pillW,
        pillH,
        10,
        VIRTUAL_W - 10,
      );

      drawFireDetectionBadge(ctx, pillPos.x, pillPos.y, pillW, pillH, pillText, t, isStatic);

      const coordText = isDeploying
        ? `PRE-SPREAD 14×14″ BLANKET | FIRE ${displayConf.toFixed(1)}%`
        : isApproach
          ? `APPROACH ${state.standoffCm} cm | ${areaCm2.toFixed(1)} cm² | <${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
          : `x:${dispX} y:${dispY} w:${dispW} h:${dispH} | ${areaCm2.toFixed(1)} cm²`;
      ctx.font = `500 8.2px ${MONO_FONT}`;
      const coordW = ctx.measureText(coordText).width + 10;
      const coordH = 14.5;
      const coordX = snapPx(clamp(bx, 8, VIRTUAL_W - coordW - 8));
      const coordY = snapPx(Math.min(VIRTUAL_H - coordH - 24, by + bh + 4));

      drawRoundedRect(ctx, coordX, coordY, coordW, coordH, 2.5);
      ctx.fillStyle = HUD_BACKING_HEAVY;
      ctx.fill();
      ctx.strokeStyle = HUD_CASING_DARK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 106, 26, 0.62)";
      ctx.lineWidth = 0.75;
      ctx.stroke();

      ctx.fillStyle = HUD_INK;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(coordText, coordX + 5, coordY + coordH * 0.5 + 0.4);
    } else if (isDecoy) {
      const rightLimitX = state.mode === "thermal" ? THERMAL_CONTENT_MAX_X : VIRTUAL_W - 8;
      const decoyRect = resolveDecoyBox(eyeFrame);
      const roundedPeakTempC = Math.round(peakTempC);
      const thermalThresholdC = SENSITIVITY_META[state.sensitivity].thermalThresholdC;
      drawRejectedBox(
        ctx,
        decoyRect.x,
        decoyRect.y,
        decoyRect.w,
        decoyRect.h,
        `ORANGE PLATE ${roundedPeakTempC}°C / REJECTED`,
        `THERMAL GATE ${roundedPeakTempC}°C < ${thermalThresholdC}°C | ZERO ALERT`,
        rightLimitX,
        "#94a3b8",
      );
    } else if (isSteam) {
      const rightLimitX = state.mode === "thermal" ? THERMAL_CONTENT_MAX_X : VIRTUAL_W - 8;
      const steamRect = resolveSteamBox(eyeFrame);
      const roundedPeakTempC = Math.round(peakTempC);
      const thermalThresholdC = SENSITIVITY_META[state.sensitivity].thermalThresholdC;
      drawRejectedBox(
        ctx,
        steamRect.x,
        steamRect.y,
        steamRect.w,
        steamRect.h,
        `STEAM PLUME 4.8% / IGNORED (${roundedPeakTempC}°C)`,
        `VAPOR SIGNATURE ${roundedPeakTempC}°C < ${thermalThresholdC}°C | ZERO ALERT`,
        rightLimitX,
        "#94a3b8",
      );
    } else {
      const fx = 92;
      const fy = 52;
      const fw = 200;
      const fh = 124;
      const isDeploying = state.kitchenState === "arm_deploying";
      const isApproach = state.kitchenState === "approach";
      const isSmothered = state.extinguished || state.kitchenState === "fire_smothered";
      const armDegSuffix =
        state.armAngleDeg > 0 && state.armAngleDeg < 180 ? ` ${state.armAngleDeg}°` : "";
      const roiHex = isDeploying ? "#fb923c" : isApproach ? "#38bdf8" : "#34d399";
      const roiRgb = isDeploying
        ? "251, 146, 60"
        : isApproach
          ? "56, 189, 248"
          : "52, 211, 153";

      drawPrecisionReticleBox(ctx, fx, fy, fw, fh, {
        bracketColor: roiHex,
        hairlineColor: `rgba(${roiRgb}, 0.44)`,
        fillColor: `rgba(${roiRgb}, 0.035)`,
        cornerLen: 13,
        dashed: true,
        showMidTicks: false,
      });

      if (!isStatic) {
        const sweep = (t * 0.42) % 1;
        const beamY = fy + 4 + sweep * (fh - 8);
        const beamGrad = ctx.createLinearGradient(0, beamY - 18, 0, beamY + 2);
        beamGrad.addColorStop(0, `rgba(${roiRgb}, 0)`);
        beamGrad.addColorStop(0.85, `rgba(${roiRgb}, 0.14)`);
        beamGrad.addColorStop(1, `rgba(${roiRgb}, 0.42)`);
        ctx.fillStyle = beamGrad;
        ctx.fillRect(fx + 1, Math.max(fy + 1, beamY - 18), fw - 2, Math.min(20, beamY - fy + 2));

        ctx.strokeStyle = isDeploying
          ? "rgba(253, 186, 116, 0.82)"
          : isApproach
            ? "rgba(125, 211, 252, 0.8)"
            : "rgba(110, 231, 183, 0.78)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(fx + 2, beamY);
        ctx.lineTo(fx + fw - 2, beamY);
        ctx.stroke();
      }

      const clearPill = isDeploying
        ? `180° ARM DEPLOYING${armDegSuffix}`
        : isSmothered
          ? "FIRE SMOTHERED 0.0%"
          : isApproach
            ? `APPROACH | ${state.standoffCm} cm`
            : "KITCHEN CLEAR 0.0%";
      ctx.font = `600 9.5px ${MONO_FONT}`;
      const clearW = ctx.measureText(clearPill).width + 20;
      const clearH = 16;
      const clearX = snapPx(fx);
      const clearY = snapPx(fy - clearH - 4);

      drawRoundedRect(ctx, clearX, clearY, clearW, clearH, 2.8);
      ctx.fillStyle = HUD_BACKING_HEAVY;
      ctx.fill();
      ctx.strokeStyle = HUD_CASING_DARK;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = `rgba(${roiRgb}, 0.72)`;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      ctx.fillStyle = roiHex;
      ctx.beginPath();
      ctx.arc(clearX + 7.5, clearY + clearH * 0.5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = HUD_INK;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(clearPill, clearX + 13.5, clearY + clearH * 0.5 + 0.35);

      const subText = isDeploying
        ? "DRAPING 14×14″ BLANKET | E-STOP READY"
        : isSmothered
          ? "ROI STOVETOP | BLANKET SMOTHERED | 0.0 cm²"
          : isApproach
            ? `ROI STOVETOP | SCANNING COOKTOP | <${AUTONOMOUS_DEPLOY_THRESHOLD_PCT}%`
            : "ROI STOVETOP | NO FLAME SIGNATURE | 0.0 cm²";
      ctx.font = `500 8.2px ${MONO_FONT}`;
      const subW = ctx.measureText(subText).width + 10;
      const subH = 14.5;
      const subX = snapPx(fx);
      const subY = snapPx(Math.min(VIRTUAL_H - subH - 24, fy + fh + 4));

      drawRoundedRect(ctx, subX, subY, subW, subH, 2.5);
      ctx.fillStyle = HUD_BACKING_HEAVY;
      ctx.fill();
      ctx.strokeStyle = HUD_CASING_DARK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.strokeStyle = `rgba(${roiRgb}, 0.48)`;
      ctx.lineWidth = 0.75;
      ctx.stroke();

      ctx.fillStyle = isDeploying ? "#fed7aa" : isApproach ? "#bae6fd" : "#a7f3d0";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(subText, subX + 5, subY + subH * 0.5 + 0.35);
    }
  };

  const drawLiveEyeBackground = (): { drawn: boolean; frame: RobotEyeFrame | null } => {
    const out = liveEyeBgResultScratch;
    if (!ctx) {
      out.drawn = false;
      out.frame = null;
      return out;
    }
    const rawFrame = (options.getLiveEyeFrame?.() ?? null) as ExtendedRobotEyeFrame | null;
    const isFrameExplicitlyUnready =
      rawFrame !== null && (rawFrame.ready === false || rawFrame.hasPixels === false);

    // Zero-stall async/shader pipeline support: while an async readback or lazy shader
    // build is in flight, hold the previous valid frame without blocking or flashing black.
    const eyeFrame = isFrameExplicitlyUnready ? lastValidEyeFrame : rawFrame;
    const eyeSource: LiveEyeSource | null = isFrameExplicitlyUnready
      ? lastValidEyeSource
      : (rawFrame?.source ?? rawFrame?.canvas ?? options.getLiveEyeCanvas?.() ?? null);

    const cacheKey = getVisualCacheKey();

    // Check if an async mode/palette/scenario transition is waiting for fresh pixels
    if (pendingLiveTransition) {
      const nowMs = performance.now();
      const timedOut = nowMs - pendingLiveTransition.startedAtMs >= LIVE_TRANSITION_TIMEOUT_MS;
      const paletteMatches =
        state.mode !== "thermal" ||
        !eyeFrame?.thermalPalette ||
        normalizeThermalPalette(eyeFrame.thermalPalette) === state.thermalPalette;
      const curFingerprint =
        !isFrameExplicitlyUnready && eyeSource
          ? sampleSourceFingerprint(eyeSource, rawFrame)
          : null;
      const pixelsUpdated =
        curFingerprint !== null &&
        pendingLiveTransition.prevFingerprint !== null &&
        curFingerprint !== pendingLiveTransition.prevFingerprint;
      const frameAdvanced =
        !isFrameExplicitlyUnready &&
        rawFrame !== null &&
        rawFrame !== pendingLiveTransition.prevFrameRef &&
        curFingerprint === null;

      if (paletteMatches && (pixelsUpdated || frameAdvanced || timedOut)) {
        pendingLiveTransition = null;
      } else {
        // Serve exact cached 3D snapshot for target state if warm -> zero-flicker instant switch
        const cachedSnap = liveEyeSnapshotCache.get(cacheKey);
        if (cachedSnap) {
          try {
            ctx.drawImage(cachedSnap, 0, 0, VIRTUAL_W, VIRTUAL_H);
            out.drawn = true;
            out.frame = eyeFrame;
            return out;
          } catch {
            // Fall through cleanly
          }
        }
        // When switching between RGB <-> Detection for the same scenario, hold same-scene snapshot
        if (pendingLiveTransition.allowHoldSameScene) {
          const siblingKey = getVisualCacheKey(state.mode === "bbox" ? "rgb" : "bbox");
          const siblingSnap = liveEyeSnapshotCache.get(siblingKey);
          if (siblingSnap) {
            try {
              ctx.drawImage(siblingSnap, 0, 0, VIRTUAL_W, VIRTUAL_H);
              out.drawn = true;
              out.frame = eyeFrame;
              return out;
            } catch {
              // Fall through cleanly
            }
          }
        }
        out.drawn = false;
        out.frame = eyeFrame;
        return out;
      }
    }

    if (!eyeSource || eyeSource.width <= 0 || eyeSource.height <= 0) {
      out.drawn = false;
      out.frame = eyeFrame;
      return out;
    }
    // Avoid flashing stale pixels from a previous FLIR palette during async readback transitions
    if (
      state.mode === "thermal" &&
      eyeFrame?.thermalPalette &&
      normalizeThermalPalette(eyeFrame.thermalPalette) !== state.thermalPalette
    ) {
      const cachedSnap = liveEyeSnapshotCache.get(cacheKey);
      if (cachedSnap) {
        try {
          ctx.drawImage(cachedSnap, 0, 0, VIRTUAL_W, VIRTUAL_H);
          out.drawn = true;
          out.frame = eyeFrame;
          return out;
        } catch {
          // Fall through
        }
      }
      out.drawn = false;
      out.frame = eyeFrame;
      return out;
    }
    try {
      ctx.drawImage(eyeSource, 0, 0, VIRTUAL_W, VIRTUAL_H);
      if (!isFrameExplicitlyUnready) {
        lastValidEyeFrame = rawFrame;
        lastValidEyeSource = eyeSource;
        // Refresh per-state snapshot cache only when eye frame actually changed or cache is cold
        if (
          !liveEyeSnapshotCache.has(cacheKey) ||
          rawFrame !== lastRenderedEyeFrameRef ||
          hasEyeFrameSignatureChanged(rawFrame)
        ) {
          storeSnapshotForKey(cacheKey, eyeSource);
        }
      }
      out.drawn = true;
      out.frame = eyeFrame;
      return out;
    } catch {
      out.drawn = false;
      out.frame = null;
      return out;
    }
  };

  const estimateFallbackSpotTempC = (
    hudX: number,
    hudY: number,
    isFire: boolean,
    framePeakTempC: number,
    dyn: FlameDynamics,
    eyeFrame: RobotEyeFrame | null,
  ): number => {
    const ambientC = AMBIENT_BASELINE_TEMP_C;
    if (isFire) {
      const fCx = dyn.bx + dyn.bw * 0.5;
      const fCy = dyn.by + dyn.bh * 0.48;
      const fRx = Math.max(18, dyn.bw * 0.48);
      const fRy = Math.max(22, dyn.bh * 0.52);
      const dx = (hudX - fCx) / fRx;
      const dy = (hudY - fCy) / fRy;
      const r2 = dx * dx + dy * dy;
      let tempC = ambientC;
      if (r2 < 1.35) {
        const flameWeight = Math.exp(-r2 * 1.95);
        tempC = Math.max(tempC, ambientC + (framePeakTempC - ambientC) * flameWeight);
      }
      const pCx = eyeFrame?.panPoint?.x ?? PAN_CX;
      const pCy = eyeFrame?.panPoint?.y ?? PAN_CY;
      const pdx = (hudX - pCx) / (PAN_RX * 1.15);
      const pdy = (hudY - pCy) / (PAN_RY * 1.75);
      const pr2 = pdx * pdx + pdy * pdy;
      if (pr2 < 1.4) {
        const panWeight = Math.exp(-pr2 * 1.45);
        tempC = Math.max(tempC, ambientC + (214 - ambientC) * panWeight);
      }
      return clamp(tempC, 22, 500);
    }
    if (state.scenario === "steam_plume") {
      const sBox = resolveSteamBox(eyeFrame);
      const sCx = sBox.x + sBox.w * 0.5;
      const sCy = sBox.y + sBox.h * 0.54;
      const sdx = (hudX - sCx) / Math.max(20, sBox.w * 0.56);
      const sdy = (hudY - sCy) / Math.max(22, sBox.h * 0.56);
      const sr2 = sdx * sdx + sdy * sdy;
      if (sr2 < 1.3) {
        return clamp(
          ambientC + (framePeakTempC - ambientC) * Math.exp(-sr2 * 1.6),
          22,
          140,
        );
      }
      return ambientC;
    }
    if (state.extinguished) {
      const pCx = eyeFrame?.panPoint?.x ?? PAN_CX;
      const pCy = eyeFrame?.panPoint?.y ?? PAN_CY;
      const pdx = (hudX - pCx) / 64;
      const pdy = (hudY - pCy) / 36;
      const pr2 = pdx * pdx + pdy * pdy;
      if (pr2 < 1.35) {
        return clamp(
          ambientC + (framePeakTempC - ambientC) * Math.exp(-pr2 * 1.55),
          22,
          500,
        );
      }
      return ambientC;
    }
    return ambientC;
  };

  const sampleThermalSpotTempC = (
    hudX: number,
    hudY: number,
    eyeFrame: RobotEyeFrame | null,
    isFire: boolean,
    framePeakTempC: number,
    dyn: FlameDynamics,
  ): number => {
    const scenarioCapC = clamp(
      Math.max(framePeakTempC, AMBIENT_BASELINE_TEMP_C),
      AMBIENT_BASELINE_TEMP_C,
      ACTIVE_FIRE_TEMP_C,
    );
    const sample =
      options.sampleEyeTempAt?.(hudX, hudY) ?? eyeFrame?.sampleTempAt?.(hudX, hudY) ?? null;
    if (sample && Number.isFinite(sample.tempC)) {
      const ambientC = 24;
      // Guard against stale async heatBuffer reads leaking prior-scenario fire peaks during transitions
      if (
        (scenarioTransitionGuardFrames > 0 || pendingLiveTransition !== null) &&
        !isFire &&
        sample.tempC > scenarioCapC + 8
      ) {
        return estimateFallbackSpotTempC(hudX, hudY, isFire, framePeakTempC, dyn, eyeFrame);
      }
      if (
        state.scenario === "decoy_plate" ||
        (!isFire && !state.extinguished && state.scenario === "clear")
      ) {
        if (sample.tempC > 60) {
          return estimateFallbackSpotTempC(hudX, hudY, isFire, framePeakTempC, dyn, eyeFrame);
        }
        return clamp(sample.tempC, 22, AMBIENT_BASELINE_TEMP_C);
      }
      if (state.scenario === "steam_plume") {
        if (sample.tempC > 140) {
          return estimateFallbackSpotTempC(hudX, hudY, isFire, framePeakTempC, dyn, eyeFrame);
        }
        return clamp(sample.tempC, 22, STEAM_PLUME_TEMP_C);
      }
      if (cooldownActive && state.extinguished) {
        const rawPeak =
          eyeFrame && Number.isFinite(eyeFrame.peakTempC) ? eyeFrame.peakTempC : 72;
        const excessDenom = Math.max(4, rawPeak - ambientC);
        const relWarmth = clamp((sample.tempC - ambientC) / excessDenom, 0, 1);
        return clamp(
          ambientC + relWarmth * Math.max(0, framePeakTempC - ambientC),
          22,
          scenarioCapC,
        );
      }
      if (
        isFire &&
        eyeFrame &&
        Number.isFinite(eyeFrame.peakTempC) &&
        eyeFrame.peakTempC > ambientC + 20 &&
        eyeFrame.peakTempC < framePeakTempC
      ) {
        const relWarmth = clamp(
          (sample.tempC - ambientC) / (eyeFrame.peakTempC - ambientC),
          0,
          1,
        );
        return clamp(
          ambientC + relWarmth * (framePeakTempC - ambientC),
          22,
          ACTIVE_FIRE_TEMP_C,
        );
      }
      return clamp(sample.tempC, 22, scenarioCapC);
    }
    return estimateFallbackSpotTempC(hudX, hudY, isFire, framePeakTempC, dyn, eyeFrame);
  };

  const stabilizeBoxForReducedMotion = (raw: Box2D): Box2D => {
    const snapped: Box2D = {
      x: Math.round(raw.x),
      y: Math.round(raw.y),
      w: Math.round(raw.w),
      h: Math.round(raw.h),
    };
    if (!stabilizedFireBox) {
      stabilizedFireBox = snapped;
      return snapped;
    }
    const maxDelta = Math.max(
      Math.abs(snapped.x - stabilizedFireBox.x),
      Math.abs(snapped.y - stabilizedFireBox.y),
      Math.abs(snapped.w - stabilizedFireBox.w),
      Math.abs(snapped.h - stabilizedFireBox.h),
    );
    if (maxDelta >= 3) {
      stabilizedFireBox = snapped;
    }
    return stabilizedFireBox;
  };

  const stabilizePointForReducedMotion = (raw: Point2D): Point2D => {
    const snapped: Point2D = {
      x: Math.round(raw.x),
      y: Math.round(raw.y),
    };
    if (!stabilizedPeakPoint) {
      stabilizedPeakPoint = snapped;
      return snapped;
    }
    if (Math.hypot(snapped.x - stabilizedPeakPoint.x, snapped.y - stabilizedPeakPoint.y) >= 3) {
      stabilizedPeakPoint = snapped;
    }
    return stabilizedPeakPoint;
  };

  // Reusable per-frame thermal probe context (zero closure/object allocations inside renderScene)
  let curProbeEyeFrame: RobotEyeFrame | null = null;
  let curProbeIsFire = true;
  let curProbePeakTempC = ACTIVE_FIRE_TEMP_C;
  const boundSampleThermalSpotTempC = (hx: number, hy: number): number =>
    sampleThermalSpotTempC(
      hx,
      hy,
      curProbeEyeFrame,
      curProbeIsFire,
      curProbePeakTempC,
      flameDynScratch,
    );
  const reusableProbeContext: ThermalProbeRenderContext = {
    hover: null,
    isKeyboard: false,
    pins: thermalPins,
    peakTempC: ACTIVE_FIRE_TEMP_C,
    timeSec: 0,
    isStatic: false,
    feedback: null,
    sampleTempC: boundSampleThermalSpotTempC,
  };

  const renderScene = (t: number, isStatic: boolean, dtSec = 0): void => {
    if (!ctx || !canvas || suppressNestedRender > 0) {
      return;
    }

    const rawPreEye = (options.getLiveEyeFrame?.() ?? null) as ExtendedRobotEyeFrame | null;
    const preEyeFrame =
      rawPreEye !== null && (rawPreEye.ready === false || rawPreEye.hasPixels === false)
        ? lastValidEyeFrame
        : rawPreEye;
    let kitchenChanged = reconcileKitchenState(preEyeFrame);

    let metrics = getVisualMetrics();
    let isFire = metrics.isFire;
    let displayConf = metrics.displayConf;
    const dyn = computeFlameDynamicsInto(flameDynScratch, t, isStatic, state.sensitivity);

    // Smoothly step Rover POV HUD corner telemetry transition (instant under reduced motion)
    const povTarget = roverPovActive ? 1 : 0;
    if (isStatic || reducedMotion) {
      povBlend = povTarget;
    } else if (dtSec > 0 && povBlend !== povTarget) {
      const alpha = 1 - Math.exp(-dtSec * POV_BLEND_RATE);
      povBlend += (povTarget - povBlend) * alpha;
      if (Math.abs(povBlend - povTarget) < 0.008) {
        povBlend = povTarget;
      }
    }

    ctx.save();
    ctx.setTransform(BACKING_SCALE, 0, 0, BACKING_SCALE, 0, 0);

    const bgRes = drawLiveEyeBackground();
    const liveEyeDrawn = bgRes.drawn;
    const rawEyeFrame = bgRes.frame;
    if (rawEyeFrame !== preEyeFrame && reconcileKitchenState(rawEyeFrame)) {
      kitchenChanged = true;
      metrics = getVisualMetrics();
      isFire = metrics.isFire;
      displayConf = metrics.displayConf;
    }
    if (kitchenChanged) {
      syncTelemetryDom();
    }
    lastFrameLiveEyeDrawn = liveEyeDrawn;
    const rawExtFrame = rawEyeFrame as ExtendedRobotEyeFrame | null;
    if (rawExtFrame !== lastRenderedEyeFrameRef) {
      // Allow 2 short follow-up checks after a fresh renderOffscreen so async PBO putImageData lands promptly
      pendingEyeReadbackChecks = Math.max(pendingEyeReadbackChecks, 2);
    }
    lastRenderedEyeFrameRef = rawEyeFrame;
    recordRenderedEyeFrameSignature(rawExtFrame);
    lastClockSecond = Math.floor(Date.now() / 1000);
    hudDirty = false;
    hasPaintedInitialFrame = true;
    lastFrameMs = performance.now();

    const eyeFrame: RobotEyeFrame | null =
      isStatic && rawEyeFrame
        ? {
            ...rawEyeFrame,
            fireBox: rawEyeFrame.fireBox
              ? stabilizeBoxForReducedMotion(rawEyeFrame.fireBox)
              : rawEyeFrame.fireBox,
            peakPoint: rawEyeFrame.peakPoint
              ? stabilizePointForReducedMotion(rawEyeFrame.peakPoint)
              : rawEyeFrame.peakPoint,
          }
        : rawEyeFrame;
    if (isFire && eyeFrame?.fireBox) {
      applyProjectedFireBoxInto(dyn, eyeFrame.fireBox, state.sensitivity);
    }

    const allowFireLowTempGuard = scenarioTransitionGuardFrames > 0;
    const targetTempC = resolveLiveRadiometricTempC(
      state,
      isFire,
      eyeFrame,
      allowFireLowTempGuard,
    );
    if (scenarioTransitionGuardFrames > 0) {
      scenarioTransitionGuardFrames--;
    }
    const framePeakTempC = stepDisplayedTempC(targetTempC, dtSec, isStatic, isFire);
    syncPeakTempDom(framePeakTempC);
    syncCanvasAriaLabel(framePeakTempC);

    if (state.mode === "thermal") {
      const activeProbe = hoverProbe ?? (keyboardProbeActive ? keyboardProbe : null);
      const isKeyboardReticle = hoverProbe === null && keyboardProbeActive && keyboardProbe !== null;
      const activeFeedback = getActiveProbeFeedback();
      let probeContext: ThermalProbeRenderContext | null = null;
      if (activeProbe !== null || thermalPins.length > 0 || activeFeedback !== null) {
        curProbeEyeFrame = eyeFrame;
        curProbeIsFire = isFire;
        curProbePeakTempC = framePeakTempC;
        reusableProbeContext.hover = activeProbe;
        reusableProbeContext.isKeyboard = isKeyboardReticle;
        reusableProbeContext.peakTempC = framePeakTempC;
        reusableProbeContext.timeSec = t;
        reusableProbeContext.isStatic = isStatic;
        reusableProbeContext.feedback = activeFeedback;
        probeContext = reusableProbeContext;
      }
      const activeHudCache = getHudCache();
      renderThermalMode(
        ctx,
        state,
        dyn,
        isFire,
        displayConf,
        framePeakTempC,
        t,
        isStatic,
        liveEyeDrawn,
        eyeFrame,
        probeContext,
        activeHudCache,
      );
    } else if (state.mode === "bbox") {
      renderBboxMode(
        ctx,
        state,
        dyn,
        isFire,
        displayConf,
        framePeakTempC,
        t,
        isStatic,
        liveEyeDrawn,
        eyeFrame,
      );
    } else {
      renderRgbMode(
        t,
        isStatic,
        isFire,
        displayConf,
        framePeakTempC,
        dyn,
        liveEyeDrawn,
        eyeFrame,
      );
    }

    const activeHudCache = getHudCache();
    if (activeHudCache) {
      renderCameraHud(
        ctx,
        state,
        isFire,
        displayConf,
        framePeakTempC,
        t,
        isStatic,
        liveEyeDrawn,
        activeHudCache,
        roverPovActive,
        povBlend,
      );
    }
    ctx.restore();
  };

  const isContainerHidden = (el: HTMLElement | null, requiredVisibleClass?: string): boolean => {
    if (!el) {
      return false;
    }
    if (el.hidden || el.getAttribute("aria-hidden") === "true" || el.hasAttribute("inert")) {
      return true;
    }
    if (el.style.display === "none" || el.style.visibility === "hidden") {
      return true;
    }
    if (typeof el.closest === "function" && el.closest("[hidden], [inert]") !== null) {
      return true;
    }
    if (
      requiredVisibleClass &&
      el.classList.contains(requiredVisibleClass) &&
      !el.classList.contains("is-visible")
    ) {
      return true;
    }
    return false;
  };

  const isAnotherActionTabActive = (): boolean => {
    const activeChapter = stageStickyEl?.dataset.chapter;
    if (activeChapter && activeChapter !== "in-action") {
      return true;
    }
    const activeActionMode = stageStickyEl?.dataset.actionMode;
    if (activeActionMode && activeActionMode !== "vision") {
      return true;
    }
    if (
      actionFilmOverlayEl &&
      !actionFilmOverlayEl.hidden &&
      actionFilmOverlayEl.classList.contains("is-visible")
    ) {
      return true;
    }
    return false;
  };

  const isOverlayHidden = (): boolean =>
    isAnotherActionTabActive() ||
    isContainerHidden(overlayEl, "action-vision-overlay") ||
    isContainerHidden(actionStageEl, "action-stage");

  const measureInViewport = (): boolean => {
    const target = canvas ?? overlayEl;
    if (!target || !target.isConnected || typeof window === "undefined") {
      return false;
    }
    if (isOverlayHidden()) {
      return false;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      if (typeof window.getComputedStyle === "function") {
        const cs = window.getComputedStyle(target);
        if (cs.display === "none" || cs.visibility === "hidden") {
          return false;
        }
      }
      return false;
    }
    return (
      rect.bottom > 0 &&
      rect.top < window.innerHeight &&
      rect.right > 0 &&
      rect.left < window.innerWidth
    );
  };

  const canRenderNow = (): boolean =>
    !disposed &&
    visible &&
    inViewport &&
    hasNonZeroCanvasBox &&
    canvas !== null &&
    canvas.isConnected &&
    !isOverlayHidden() &&
    !document.hidden &&
    document.visibilityState === "visible";

  const canRunLoop = (): boolean =>
    !disposed &&
    visible &&
    inViewport &&
    hasNonZeroCanvasBox &&
    !reducedMotion &&
    !document.hidden &&
    document.visibilityState === "visible" &&
    ctx !== null &&
    canvas !== null &&
    canvas.isConnected &&
    !isOverlayHidden();

  const stopLoop = (): void => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameMs = 0;
  };

  const pauseForHiddenOrOffscreen = (): void => {
    hoverProbe = null;
    keyboardProbeActive = false;
    pointerDownPendingFocus = false;
    pendingLiveTransition = null;
    if (paletteFlipAnim) {
      paletteFlipAnim.cancel();
      paletteFlipAnim = null;
    }
    clearProbeFeedback();
    stopLoop();
  };

  const scheduleCoalescedRender = (): void => {
    if (!canRenderNow()) {
      return;
    }
    if (reducedMotion || rafId === null) {
      renderScene(animTimeSec, reducedMotion);
      if (!reducedMotion) {
        syncLoop();
      }
    }
  };

  const hasActivePinRipple = (): boolean => {
    for (let i = 0; i < thermalPins.length; i++) {
      const age = animTimeSec - thermalPins[i].placedAtSec;
      if (age >= 0 && age < 0.36) {
        return true;
      }
    }
    return false;
  };

  const tick = (nowMs: number): void => {
    rafId = null;
    if (!canRunLoop()) {
      stopLoop();
      return;
    }

    const activeHoverTracking =
      hudDirty && hoverProbe !== null && state.mode === "thermal";
    const intervalMs = activeHoverTracking ? HOVER_FRAME_INTERVAL_MS : FRAME_INTERVAL_MS;

    if (lastFrameMs === 0 || nowMs - lastFrameMs >= intervalMs) {
      const dtSec = lastFrameMs === 0 ? 0 : Math.min((nowMs - lastFrameMs) / 1000, 0.1);
      lastFrameMs = nowMs;

      // Skip redundant 2D HUD redraws when the underlying robot-eye frame & interaction state haven't changed
      const curEyeFrame = (options.getLiveEyeFrame?.() ?? null) as ExtendedRobotEyeFrame | null;
      const eyeRefChanged = curEyeFrame !== lastRenderedEyeFrameRef;
      const eyeSigChanged = !eyeRefChanged && hasEyeFrameSignatureChanged(curEyeFrame);
      const povTarget = roverPovActive ? 1 : 0;
      const povAnimating = Math.abs(povBlend - povTarget) > 0.008;
      const feedbackActive = probeFeedbackUntilMs > nowMs;
      const clockSec = Math.floor(Date.now() / 1000);
      const clockSecondChanged = clockSec !== lastClockSecond;
      const needsContinuousAnim =
        !lastFrameLiveEyeDrawn ||
        cooldownActive ||
        pendingLiveTransition !== null ||
        povAnimating ||
        feedbackActive ||
        hasActivePinRipple();
      const followUpReadback = pendingEyeReadbackChecks > 0;
      if (followUpReadback) {
        pendingEyeReadbackChecks--;
      }

      if (
        hudDirty ||
        eyeRefChanged ||
        eyeSigChanged ||
        needsContinuousAnim ||
        followUpReadback ||
        clockSecondChanged
      ) {
        animTimeSec += dtSec;
        renderScene(animTimeSec, false, dtSec);
      }
    }

    if (canRunLoop()) {
      rafId = requestAnimationFrame(tick);
    } else {
      stopLoop();
    }
  };

  const syncLoop = (): void => {
    if (canRunLoop()) {
      if (rafId === null) {
        lastFrameMs = 0;
        rafId = requestAnimationFrame(tick);
      }
    } else {
      stopLoop();
    }
  };

  const capturePreSwitchEyeState = (): {
    prevFingerprint: string | null;
    prevFrameRef: RobotEyeFrame | null;
  } => {
    const curFrame = (options.getLiveEyeFrame?.() ?? null) as ExtendedRobotEyeFrame | null;
    const curSource = curFrame?.source ?? curFrame?.canvas ?? options.getLiveEyeCanvas?.() ?? null;
    return {
      prevFingerprint: sampleSourceFingerprint(curSource, curFrame),
      prevFrameRef: curFrame,
    };
  };

  const armLiveTransitionIfStale = (
    preSwitch: { prevFingerprint: string | null; prevFrameRef: RobotEyeFrame | null },
    allowHoldSameScene: boolean,
  ): void => {
    const postFrame = (options.getLiveEyeFrame?.() ?? null) as ExtendedRobotEyeFrame | null;
    const postSource =
      postFrame?.source ?? postFrame?.canvas ?? options.getLiveEyeCanvas?.() ?? null;
    const postFingerprint = sampleSourceFingerprint(postSource, postFrame);

    // If pixels already updated synchronously (e.g., FLIR recolorCanvasFromHeatField), zero hold needed!
    if (
      postFingerprint !== null &&
      preSwitch.prevFingerprint !== null &&
      postFingerprint !== preSwitch.prevFingerprint
    ) {
      pendingLiveTransition = null;
      return;
    }
    if (postSource) {
      pendingLiveTransition = {
        targetKey: getVisualCacheKey(),
        prevFingerprint: preSwitch.prevFingerprint,
        prevFrameRef: postFrame ?? preSwitch.prevFrameRef,
        startedAtMs: performance.now(),
        allowHoldSameScene,
      };
    }
  };

  const applyScenario = (nextScenario: VisionScenario, notify: boolean): void => {
    if (disposed) {
      return;
    }
    const validScenario: VisionScenario =
      nextScenario === "clear" ||
      nextScenario === "decoy_plate" ||
      nextScenario === "steam_plume"
        ? nextScenario
        : "fire";

    const scenarioChanged = state.scenario !== validScenario || (validScenario === "fire" && state.extinguished);
    const preSwitch = scenarioChanged ? capturePreSwitchEyeState() : null;

    state.scenario = validScenario;
    explicitKitchenState = null;
    explicitDeployProgress = null;
    userPinnedClearPatrol = validScenario === "clear";
    manualScenarioLockedPhase = notify ? readDomKitchenOverride().phase : null;
    cooldownActive = false;
    if (validScenario === "fire") {
      state.fireActive = true;
      state.extinguished = false;
      state.confidence = state.lastFireConfidence > 0 ? state.lastFireConfidence : 96.4;
      state.kitchenState =
        state.confidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT ? "fire_alert" : "approach";
      state.deployProgress = 0;
      state.armAngleDeg = 0;
      displayedTempC = ACTIVE_FIRE_TEMP_C;
    } else if (validScenario === "clear") {
      state.fireActive = false;
      state.extinguished = false;
      state.confidence = 0;
      state.kitchenState = "none";
      state.deployProgress = 0;
      state.armAngleDeg = 0;
      displayedTempC = AMBIENT_BASELINE_TEMP_C;
    } else if (validScenario === "decoy_plate") {
      state.fireActive = false;
      state.extinguished = false;
      state.confidence = DECOY_CONFIDENCE;
      state.kitchenState = "none";
      state.deployProgress = 0;
      state.armAngleDeg = 0;
      displayedTempC = AMBIENT_BASELINE_TEMP_C;
    } else {
      state.fireActive = false;
      state.extinguished = false;
      state.confidence = STEAM_CONFIDENCE;
      state.kitchenState = "none";
      state.deployProgress = 0;
      state.armAngleDeg = 0;
      displayedTempC = STEAM_PLUME_TEMP_C;
    }

    resetReducedMotionStabilizers();
    syncTransitionGuard();
    syncScenarioDom();
    syncRoverPovDom();
    syncTelemetryDom();
    markDirty();

    // Notify host BEFORE rendering so 3D scene & robotEyeCam switch synchronously without a stale frame flash
    if (notify) {
      suppressNestedRender++;
      try {
        if (options.onScenarioChange) {
          options.onScenarioChange(validScenario);
        } else {
          options.onToggleFire?.(validScenario === "fire");
        }
      } finally {
        suppressNestedRender = Math.max(0, suppressNestedRender - 1);
      }
    }

    if (preSwitch) {
      armLiveTransitionIfStale(preSwitch, false);
    }

    if ((scenarioChanged || !hasPaintedInitialFrame) && canRenderNow()) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const applyMode = (nextMode: VisionMode): void => {
    if (disposed) {
      return;
    }
    const validMode: VisionMode =
      nextMode === "thermal" || nextMode === "bbox" ? nextMode : "rgb";
    const prevModeVal = state.mode;
    const changed = prevModeVal !== validMode;
    const preSwitch = changed ? capturePreSwitchEyeState() : null;

    state.mode = validMode;
    if (validMode !== "thermal") {
      hoverProbe = null;
      keyboardProbeActive = false;
      pointerDownPendingFocus = false;
      clearProbeFeedback();
      syncThermalPinsDom();
    }
    syncModeDom();
    syncCanvasAriaLabel();
    if (changed) {
      markDirty();
      suppressNestedRender++;
      try {
        options.onModeChange?.(validMode);
      } finally {
        suppressNestedRender = Math.max(0, suppressNestedRender - 1);
      }
      if (preSwitch) {
        const isRgbBboxSwap =
          (prevModeVal === "rgb" && validMode === "bbox") ||
          (prevModeVal === "bbox" && validMode === "rgb");
        armLiveTransitionIfStale(preSwitch, isRgbBboxSwap);
      }
      if (canRenderNow()) {
        renderScene(animTimeSec, reducedMotion);
      }
    }
  };

  const applyThermalPalette = (nextPalette: ThermalPalette): void => {
    if (disposed) {
      return;
    }
    const validPalette = normalizeThermalPalette(nextPalette);
    const changed = state.thermalPalette !== validPalette;
    const preSwitch = changed ? capturePreSwitchEyeState() : null;
    state.thermalPalette = validPalette;
    syncThermalPaletteDom(changed);
    if (changed) {
      markDirty();
      suppressNestedRender++;
      try {
        options.onThermalPaletteChange?.(validPalette);
      } finally {
        suppressNestedRender = Math.max(0, suppressNestedRender - 1);
      }
      if (preSwitch) {
        armLiveTransitionIfStale(preSwitch, false);
      }
      if (canRenderNow()) {
        renderScene(animTimeSec, reducedMotion);
      }
    } else if (!hasPaintedInitialFrame && canRenderNow()) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const clampProbePoint = (x: number, y: number): Point2D => ({
    x: clamp(x, THERMAL_PROBE_MIN_X, THERMAL_PROBE_MAX_X),
    y: clamp(y, THERMAL_PROBE_MIN_Y, THERMAL_PROBE_MAX_Y),
  });

  const getDefaultKeyboardProbePoint = (): Point2D => {
    const livePeak = lastValidEyeFrame?.peakPoint;
    if (livePeak && Number.isFinite(livePeak.x) && Number.isFinite(livePeak.y)) {
      return clampProbePoint(livePeak.x, livePeak.y);
    }
    return clampProbePoint(PAN_CX, PAN_CY - 14);
  };

  const announceProbeStatus = (message: string): void => {
    if (!probeLiveRegionEl) {
      return;
    }
    if (probeLiveRegionEl.textContent === message) {
      probeLiveRegionEl.textContent = `${message}\u200B`;
    } else {
      probeLiveRegionEl.textContent = message;
    }
  };

  const sampleCurrentSpotTempC = (pt: Point2D): number => {
    const { isFire } = getVisualMetrics();
    const eyeFrame = options.getLiveEyeFrame?.() ?? lastValidEyeFrame;
    const dyn = computeFlameDynamicsInto(
      spotSampleDynScratch,
      animTimeSec,
      reducedMotion,
      state.sensitivity,
    );
    if (isFire && eyeFrame?.fireBox) {
      applyProjectedFireBoxInto(dyn, eyeFrame.fireBox, state.sensitivity);
    }
    const peakC = isFire ? ACTIVE_FIRE_TEMP_C : displayedTempC;
    return Math.round(sampleThermalSpotTempC(pt.x, pt.y, eyeFrame, isFire, peakC, dyn));
  };

  const toggleThermalPinAt = (
    pt: Point2D,
    removeRadius = THERMAL_PIN_REMOVE_RADIUS,
  ): {
    action: "pinned" | "removed";
    slot: number;
    total: number;
    replacedOldest: boolean;
  } => {
    const clampedPt = clampProbePoint(pt.x, pt.y);
    let hitIdx = -1;
    let bestDist = removeRadius;
    for (let i = 0; i < thermalPins.length; i++) {
      const dist = Math.hypot(thermalPins[i].x - clampedPt.x, thermalPins[i].y - clampedPt.y);
      if (dist <= bestDist) {
        bestDist = dist;
        hitIdx = i;
      }
    }

    if (hitIdx !== -1) {
      thermalPins.splice(hitIdx, 1);
      clearProbeFeedback();
      syncThermalPinsDom();
      syncCanvasAriaLabel();
      return {
        action: "removed",
        slot: hitIdx + 1,
        total: thermalPins.length,
        replacedOldest: false,
      };
    }
    let replacedOldest = false;
    if (thermalPins.length >= MAX_THERMAL_PINS) {
      thermalPins.shift();
      replacedOldest = true;
    }
    thermalPins.push({ ...clampedPt, placedAtSec: animTimeSec });
    if (replacedOldest) {
      triggerProbeFeedback(
        `LIMIT ${MAX_THERMAL_PINS}/${MAX_THERMAL_PINS} | REPLACED OLDEST`,
        "limit",
      );
    } else {
      clearProbeFeedback();
      syncThermalPinsDom();
    }
    syncCanvasAriaLabel();
    return {
      action: "pinned",
      slot: thermalPins.length,
      total: thermalPins.length,
      replacedOldest,
    };
  };

  const clearAllThermalPins = (): number => {
    const clearedCount = thermalPins.length;
    if (clearedCount === 0) {
      return 0;
    }
    thermalPins.length = 0;
    triggerProbeFeedback("ALL THERMAL PINS CLEARED", "clear");
    syncCanvasAriaLabel();
    markDirty();
    if (canRenderNow()) {
      renderScene(animTimeSec, reducedMotion);
    }
    return clearedCount;
  };

  const pointerToHudPoint = (
    event: MouseEvent | PointerEvent,
    clampEdges = false,
  ): Point2D | null => {
    if (!canvas) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    const x = ((event.clientX - rect.left) / rect.width) * VIRTUAL_W;
    const y = ((event.clientY - rect.top) / rect.height) * VIRTUAL_H;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    // Keep clicks/hover off the right-hand thermal scale rail
    if (x > THERMAL_CONTENT_MAX_X + (clampEdges ? 2 : 0)) {
      return null;
    }
    if (clampEdges) {
      if (x < 0 || y < 0 || y > VIRTUAL_H) {
        return null;
      }
      return clampProbePoint(x, y);
    }
    if (x < 4 || y < 24 || y > VIRTUAL_H - 22) {
      return null;
    }
    return clampProbePoint(x, y);
  };

  const handleCanvasPointerDown = (event: PointerEvent): void => {
    lastPointerType = event.pointerType || "mouse";
    if (lastPointerType === "touch") {
      if (!observedTouchPointer) {
        observedTouchPointer = true;
        syncThermalPinsDom();
      }
    } else if (lastPointerType === "mouse" && observedTouchPointer && !isCoarsePointer) {
      observedTouchPointer = false;
      syncThermalPinsDom();
    }
    if (disposed || state.mode !== "thermal") {
      return;
    }
    pointerDownPendingFocus = true;
    keyboardProbeActive = false;
    if (lastPointerType === "touch") {
      hoverProbe = null;
    }
  };

  const handleCanvasPointerMove = (event: PointerEvent): void => {
    if (disposed || state.mode !== "thermal") {
      return;
    }
    if (!isFineHoverAllowed(event.pointerType)) {
      if (hoverProbe !== null) {
        hoverProbe = null;
        markDirty();
        if (canRenderNow() && (reducedMotion || rafId === null)) {
          renderScene(animTimeSec, reducedMotion);
        }
      }
      return;
    }
    lastPointerType = event.pointerType || "mouse";
    if (lastPointerType === "mouse" && observedTouchPointer && !isCoarsePointer) {
      observedTouchPointer = false;
      syncThermalPinsDom();
    }
    const pt = pointerToHudPoint(event, false);
    const clearedKeyboard = keyboardProbeActive && pt !== null;
    if (clearedKeyboard) {
      keyboardProbeActive = false;
    }
    const moved =
      clearedKeyboard ||
      (pt === null) !== (hoverProbe === null) ||
      (pt !== null &&
        hoverProbe !== null &&
        (Math.abs(pt.x - hoverProbe.x) >= 0.4 || Math.abs(pt.y - hoverProbe.y) >= 0.4));
    hoverProbe = pt;
    if (!moved) {
      return;
    }
    markDirty();
    if (canRenderNow() && (reducedMotion || rafId === null)) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const handleCanvasPointerLeave = (): void => {
    pointerDownPendingFocus = false;
    if (hoverProbe === null) {
      return;
    }
    hoverProbe = null;
    markDirty();
    if (canRenderNow() && state.mode === "thermal" && (reducedMotion || rafId === null)) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const handleWindowBlur = (): void => {
    pointerDownPendingFocus = false;
    if (hoverProbe === null) {
      return;
    }
    hoverProbe = null;
    markDirty();
    if (canRenderNow() && state.mode === "thermal" && (reducedMotion || rafId === null)) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const handleCoarsePointerChange = (event: MediaQueryListEvent): void => {
    isCoarsePointer = event.matches;
    if (!isCoarsePointer) {
      observedTouchPointer = false;
    }
    if (canvas && state.mode === "thermal") {
      canvas.style.touchAction = isCoarsePointer ? "pan-y" : "manipulation";
    }
    syncThermalPinsDom();
    if (isCoarsePointer && hoverProbe !== null) {
      hoverProbe = null;
      markDirty();
      if (canRenderNow() && state.mode === "thermal") {
        renderScene(animTimeSec, reducedMotion);
      }
    }
  };

  const handleCanvasClick = (event: MouseEvent): void => {
    pointerDownPendingFocus = false;
    if (disposed || state.mode !== "thermal") {
      return;
    }
    const pt = pointerToHudPoint(event, true);
    if (!pt) {
      return;
    }
    if (canvas && document.activeElement !== canvas) {
      pointerDownPendingFocus = true;
      canvas.focus({ preventScroll: true });
      pointerDownPendingFocus = false;
    }
    const isTouchTap = lastPointerType === "touch" || isCoarsePointer;
    hoverProbe = isTouchTap ? null : pt;
    keyboardProbe = clampProbePoint(pt.x, pt.y);
    keyboardProbeActive = false;
    const result = toggleThermalPinAt(
      pt,
      isTouchTap ? THERMAL_PIN_TOUCH_REMOVE_RADIUS : THERMAL_PIN_REMOVE_RADIUS,
    );
    const spotC = sampleCurrentSpotTempC(pt);
    const peakC = Math.round(getVisualMetrics().isFire ? ACTIVE_FIRE_TEMP_C : displayedTempC);
    const deltaPeakText = formatThermalDeltaAscii(spotC - peakC);
    if (result.action === "pinned") {
      const limitNote = result.replacedOldest
        ? `Replaced oldest pin at ${MAX_THERMAL_PINS}-pin limit. `
        : "";
      announceProbeStatus(
        `${limitNote}Pinned spot probe S${result.slot} at ${spotC}°C (delta-T ${deltaPeakText} vs peak ${peakC}°C, ${result.total} of ${MAX_THERMAL_PINS}).`,
      );
    } else {
      announceProbeStatus(
        `Removed spot probe S${result.slot} (${result.total} of ${MAX_THERMAL_PINS} remaining).`,
      );
    }
    markDirty();
    if (canRenderNow()) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const handleCanvasFocus = (): void => {
    const fromPointer = pointerDownPendingFocus;
    pointerDownPendingFocus = false;
    if (disposed || state.mode !== "thermal" || !canvas || fromPointer) {
      return;
    }
    let isFocusVisible = true;
    try {
      isFocusVisible = canvas.matches(":focus-visible");
    } catch {
      isFocusVisible = true;
    }
    if (!isFocusVisible) {
      return;
    }
    keyboardProbeActive = true;
    if (!keyboardProbe) {
      keyboardProbe = hoverProbe
        ? clampProbePoint(hoverProbe.x, hoverProbe.y)
        : getDefaultKeyboardProbePoint();
    }
    const spotC = sampleCurrentSpotTempC(keyboardProbe);
    const deltaAmbText = formatThermalDeltaAmbient(spotC);
    announceProbeStatus(
      `Thermal probe focused at ${spotC}°C (${deltaAmbText} above ambient). Use arrow keys to move, Enter or Space to pin, C, Delete, or Backspace to clear.`,
    );
    markDirty();
    if (canRenderNow()) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const handleCanvasBlur = (): void => {
    pointerDownPendingFocus = false;
    if (!keyboardProbeActive) {
      return;
    }
    keyboardProbeActive = false;
    markDirty();
    if (canRenderNow() && state.mode === "thermal") {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const handleCanvasKeyDown = (event: KeyboardEvent): void => {
    if (disposed || state.mode !== "thermal") {
      return;
    }
    const key = event.key;
    const step = event.shiftKey ? KEYBOARD_PROBE_FINE_STEP : KEYBOARD_PROBE_STEP;

    if (
      key === "ArrowUp" ||
      key === "ArrowDown" ||
      key === "ArrowLeft" ||
      key === "ArrowRight"
    ) {
      event.preventDefault();
      event.stopPropagation();
      const base =
        keyboardProbe ??
        (hoverProbe
          ? clampProbePoint(hoverProbe.x, hoverProbe.y)
          : getDefaultKeyboardProbePoint());
      const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
      const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
      keyboardProbe = clampProbePoint(base.x + dx, base.y + dy);
      keyboardProbeActive = true;
      hoverProbe = null;
      const spotC = sampleCurrentSpotTempC(keyboardProbe);
      const deltaAmbText = formatThermalDeltaAmbient(spotC);
      announceProbeStatus(`Thermal spot ${spotC}°C, ${deltaAmbText} above ambient.`);
      markDirty();
      if (canRenderNow()) {
        renderScene(animTimeSec, reducedMotion);
      }
      return;
    }

    if (key === "Enter" || key === " " || key === "Spacebar") {
      event.preventDefault();
      event.stopPropagation();
      if (!keyboardProbe) {
        keyboardProbe = hoverProbe
          ? clampProbePoint(hoverProbe.x, hoverProbe.y)
          : getDefaultKeyboardProbePoint();
      }
      keyboardProbeActive = true;
      hoverProbe = null;
      const result = toggleThermalPinAt(
        keyboardProbe,
        THERMAL_PIN_KEYBOARD_REMOVE_RADIUS,
      );
      const spotC = sampleCurrentSpotTempC(keyboardProbe);
      const peakC = Math.round(getVisualMetrics().isFire ? ACTIVE_FIRE_TEMP_C : displayedTempC);
      const deltaPeakText = formatThermalDeltaAscii(spotC - peakC);
      if (result.action === "pinned") {
        const limitNote = result.replacedOldest
          ? `Replaced oldest pin at ${MAX_THERMAL_PINS}-pin limit. `
          : "";
        announceProbeStatus(
          `${limitNote}Pinned spot probe S${result.slot} at ${spotC}°C (delta-T ${deltaPeakText} vs peak ${peakC}°C, ${result.total} of ${MAX_THERMAL_PINS}).`,
        );
      } else {
        announceProbeStatus(
          `Removed spot probe S${result.slot} (${result.total} of ${MAX_THERMAL_PINS} remaining).`,
        );
      }
      markDirty();
      if (canRenderNow()) {
        renderScene(animTimeSec, reducedMotion);
      }
      return;
    }

    if (
      key === "Delete" ||
      key === "Backspace" ||
      ((key === "c" || key === "C") && !event.ctrlKey && !event.metaKey && !event.altKey)
    ) {
      event.preventDefault();
      event.stopPropagation();
      const cleared = clearAllThermalPins();
      if (cleared > 0) {
        announceProbeStatus(
          `Cleared all ${cleared} pinned thermal spot ${cleared === 1 ? "probe" : "probes"}.`,
        );
      }
      return;
    }

    if (key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      keyboardProbe = getDefaultKeyboardProbePoint();
      keyboardProbeActive = true;
      hoverProbe = null;
      const spotC = sampleCurrentSpotTempC(keyboardProbe);
      const deltaAmbText = formatThermalDeltaAmbient(spotC);
      announceProbeStatus(`Centered thermal probe at ${spotC}°C (${deltaAmbText} above ambient).`);
      markDirty();
      if (canRenderNow()) {
        renderScene(animTimeSec, reducedMotion);
      }
      return;
    }

    if (key === "Escape" && keyboardProbeActive) {
      event.preventDefault();
      event.stopPropagation();
      keyboardProbeActive = false;
      announceProbeStatus("Thermal probe reticle hidden.");
      markDirty();
      if (canRenderNow()) {
        renderScene(animTimeSec, reducedMotion);
      }
    }
  };

  const handleCanvasDblClick = (): void => {
    if (disposed || state.mode !== "thermal") {
      return;
    }
    const cleared = clearAllThermalPins();
    if (cleared > 0) {
      announceProbeStatus(
        `Cleared all ${cleared} pinned thermal spot ${cleared === 1 ? "probe" : "probes"}.`,
      );
    }
  };

  const handleCanvasContextMenu = (event: MouseEvent): void => {
    if (disposed || state.mode !== "thermal") {
      return;
    }
    event.preventDefault();
    const cleared = clearAllThermalPins();
    if (cleared > 0) {
      announceProbeStatus(
        `Cleared all ${cleared} pinned thermal spot ${cleared === 1 ? "probe" : "probes"}.`,
      );
    }
  };

  const handleClearThermalPinsClick = (): void => {
    if (disposed) {
      return;
    }
    const wasFocused =
      btnClearThermalPins !== null && document.activeElement === btnClearThermalPins;
    const cleared = clearAllThermalPins();
    if (cleared > 0) {
      announceProbeStatus(
        `Cleared all ${cleared} pinned thermal spot ${cleared === 1 ? "probe" : "probes"}.`,
      );
      if (wasFocused && canvas && state.mode === "thermal" && !isOverlayHidden()) {
        canvas.focus();
      }
    }
  };

  const announceModeChange = (mode: VisionMode): void => {
    const label =
      mode === "thermal"
        ? `Thermal FLIR (${THERMAL_PALETTE_LABELS[state.thermalPalette]})`
        : mode === "bbox"
          ? "Neural detection"
          : "RGB feed";
    announceProbeStatus(`AI vision mode: ${label}.`);
  };

  const announceScenarioChange = (scenario: VisionScenario): void => {
    const label =
      scenario === "fire"
        ? `Pan fire, ${ACTIVE_FIRE_TEMP_C}°C`
        : scenario === "steam_plume"
          ? `Steam plume ignored, ${STEAM_PLUME_TEMP_C}°C`
          : scenario === "decoy_plate"
            ? `Decoy plate rejected, ${AMBIENT_BASELINE_TEMP_C}°C`
            : `Kitchen patrol clear, ${AMBIENT_BASELINE_TEMP_C}°C`;
    announceProbeStatus(`AI vision scenario: ${label}.`);
  };

  const handlePaletteButtonClick = (event: Event): void => {
    const target = event.currentTarget as HTMLButtonElement | null;
    if (!target) {
      return;
    }
    const nextPalette = resolveButtonPalette(target);
    applyThermalPalette(nextPalette);
    announceProbeStatus(`Thermal palette: ${THERMAL_PALETTE_LABELS[nextPalette]}.`);
  };

  const handleModeRgbClick = (): void => {
    applyMode("rgb");
    announceModeChange("rgb");
  };
  const handleModeThermalClick = (): void => {
    applyMode("thermal");
    announceModeChange("thermal");
  };
  const handleModeBboxClick = (): void => {
    applyMode("bbox");
    announceModeChange("bbox");
  };

  const handleScenFireClick = (): void => {
    applyScenario("fire", true);
    announceScenarioChange("fire");
  };
  const handleScenClearClick = (): void => {
    applyScenario("clear", true);
    announceScenarioChange("clear");
  };
  const handleScenDecoyClick = (): void => {
    applyScenario("decoy_plate", true);
    announceScenarioChange("decoy_plate");
  };
  const handleScenSteamClick = (): void => {
    applyScenario("steam_plume", true);
    announceScenarioChange("steam_plume");
  };

  const segmentedKeyBindings: Array<{
    el: HTMLButtonElement;
    handler: (event: KeyboardEvent) => void;
  }> = [];

  const attachSegmentedKeyboardNav = (
    buttons: readonly (HTMLButtonElement | null)[],
    onActivate: (btn: HTMLButtonElement) => void,
  ): void => {
    const activeButtons = buttons.filter(
      (btn): btn is HTMLButtonElement => btn !== null,
    );
    if (activeButtons.length < 2) {
      return;
    }
    for (let i = 0; i < activeButtons.length; i++) {
      const btn = activeButtons[i];
      const handler = (event: KeyboardEvent): void => {
        if (disposed) {
          return;
        }
        const key = event.key;
        let nextIdx = -1;
        if (key === "ArrowRight" || key === "ArrowDown") {
          nextIdx = (i + 1) % activeButtons.length;
        } else if (key === "ArrowLeft" || key === "ArrowUp") {
          nextIdx = (i - 1 + activeButtons.length) % activeButtons.length;
        } else if (key === "Home") {
          nextIdx = 0;
        } else if (key === "End") {
          nextIdx = activeButtons.length - 1;
        }
        if (nextIdx === -1) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        const targetBtn = activeButtons[nextIdx];
        targetBtn.focus();
        onActivate(targetBtn);
      };
      btn.addEventListener("keydown", handler);
      segmentedKeyBindings.push({ el: btn, handler });
    }
  };

  attachSegmentedKeyboardNav([btnModeRgb, btnModeThermal, btnModeBbox], (btn) => {
    const rawMode = btn.dataset.visionMode;
    const nextMode: VisionMode =
      rawMode === "thermal" || rawMode === "bbox" ? rawMode : "rgb";
    applyMode(nextMode);
    announceModeChange(nextMode);
  });

  attachSegmentedKeyboardNav(paletteButtons, (btn) => {
    const nextPalette = resolveButtonPalette(btn);
    applyThermalPalette(nextPalette);
    announceProbeStatus(`Thermal palette: ${THERMAL_PALETTE_LABELS[nextPalette]}.`);
  });

  attachSegmentedKeyboardNav(
    [btnScenFire, btnScenClear, btnScenDecoy, btnScenSteam],
    (btn) => {
      const rawScen = btn.dataset.visionScenario;
      const nextScenario: VisionScenario =
        rawScen === "clear" ||
        rawScen === "decoy_plate" ||
        rawScen === "steam_plume"
          ? rawScen
          : "fire";
      applyScenario(nextScenario, true);
      announceScenarioChange(nextScenario);
    },
  );
  const handleRoverPovClick = (): void => {
    if (disposed) {
      return;
    }
    roverPovActive = !roverPovActive;
    if (reducedMotion) {
      povBlend = roverPovActive ? 1 : 0;
    }
    syncRoverPovDom();
    syncCanvasAriaLabel();
    markDirty();
    announceProbeStatus(
      roverPovActive
        ? "Main viewport switched to rover first-person view."
        : "Exited rover first-person view.",
    );
    options.onToggleRoverPov?.(roverPovActive);
    if (canRenderNow()) {
      renderScene(animTimeSec, reducedMotion);
    }
  };

  const handleVisibilityChange = (): void => {
    if (document.hidden || document.visibilityState !== "visible") {
      pauseForHiddenOrOffscreen();
      return;
    }
    inViewport = measureInViewport();
    if (!inViewport) {
      stopLoop();
      return;
    }
    hasNonZeroCanvasBox = true;
    ensureHudFontLoaded();
    markDirty();
    if (canRenderNow()) {
      updateCanvasSize();
      renderScene(animTimeSec, reducedMotion);
      syncLoop();
    }
  };

  const handlePageHide = (): void => {
    pauseForHiddenOrOffscreen();
  };

  const handleMotionChange = (event: MediaQueryListEvent): void => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      if (paletteFlipAnim) {
        paletteFlipAnim.cancel();
        paletteFlipAnim = null;
      }
      povBlend = roverPovActive ? 1 : 0;
      resetReducedMotionStabilizers();
      stopLoop();
      markDirty();
      if (canRenderNow()) {
        lastReducedMotionRenderMs = performance.now();
        renderScene(0, true);
      }
    } else {
      resetReducedMotionStabilizers();
      markDirty();
      syncLoop();
    }
  };

  const handleResize = (entries?: ResizeObserverEntry[]): void => {
    if (disposed) {
      return;
    }
    if (entries && entries.length > 0) {
      const rect = entries[entries.length - 1].contentRect;
      const nextNonZero = rect.width > 0 && rect.height > 0;
      if (!nextNonZero) {
        hasNonZeroCanvasBox = false;
        pauseForHiddenOrOffscreen();
        return;
      }
      hasNonZeroCanvasBox = true;
    }
    if (!canRenderNow()) {
      return;
    }
    const sizeChanged = updateCanvasSize();
    if (sizeChanged || !hasPaintedInitialFrame || hudDirty) {
      markDirty();
      scheduleCoalescedRender();
    }
  };

  // Wire listeners
  btnModeRgb?.addEventListener("click", handleModeRgbClick);
  btnModeThermal?.addEventListener("click", handleModeThermalClick);
  btnModeBbox?.addEventListener("click", handleModeBboxClick);
  for (let i = 0; i < paletteButtons.length; i++) {
    paletteButtons[i].addEventListener("click", handlePaletteButtonClick);
  }
  btnClearThermalPins?.addEventListener("click", handleClearThermalPinsClick);
  canvas?.addEventListener("pointerdown", handleCanvasPointerDown);
  canvas?.addEventListener("pointermove", handleCanvasPointerMove);
  canvas?.addEventListener("pointerleave", handleCanvasPointerLeave);
  canvas?.addEventListener("pointercancel", handleCanvasPointerLeave);
  canvas?.addEventListener("click", handleCanvasClick);
  canvas?.addEventListener("dblclick", handleCanvasDblClick);
  canvas?.addEventListener("contextmenu", handleCanvasContextMenu);
  canvas?.addEventListener("focus", handleCanvasFocus);
  canvas?.addEventListener("blur", handleCanvasBlur);
  canvas?.addEventListener("keydown", handleCanvasKeyDown);
  btnScenFire?.addEventListener("click", handleScenFireClick);
  btnScenClear?.addEventListener("click", handleScenClearClick);
  btnScenDecoy?.addEventListener("click", handleScenDecoyClick);
  btnScenSteam?.addEventListener("click", handleScenSteamClick);
  btnRoverPov?.addEventListener("click", handleRoverPovClick);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  document.addEventListener("freeze", handlePageHide);
  document.addEventListener("resume", handleVisibilityChange);
  window.addEventListener("pagehide", handlePageHide);
  window.addEventListener("blur", handleWindowBlur);
  motionQuery?.addEventListener("change", handleMotionChange);
  coarsePointerQuery?.addEventListener("change", handleCoarsePointerChange);

  let resizeObserver: ResizeObserver | null = null;
  const handleWindowResize = (): void => handleResize();
  if (canvas && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver((entries) => handleResize(entries));
    resizeObserver.observe(canvas);
  } else {
    window.addEventListener("resize", handleWindowResize);
  }

  let overlayMutationObserver: MutationObserver | null = null;
  let lastObservedOverlayHidden = isOverlayHidden();
  const getDomKitchenKey = (): string => {
    const domOv = readDomKitchenOverride();
    return `${domOv.phase ?? ""}:${domOv.deployProgress !== null ? Math.round(domOv.deployProgress * 20) : -1}`;
  };
  let lastObservedDomKitchenKey = getDomKitchenKey();
  if (
    (overlayEl || actionStageEl || actionFilmOverlayEl || stageStickyEl) &&
    typeof MutationObserver !== "undefined"
  ) {
    overlayMutationObserver = new MutationObserver(() => {
      if (disposed) {
        return;
      }
      const hiddenNow = isOverlayHidden();
      if (hiddenNow) {
        lastObservedOverlayHidden = true;
        pauseForHiddenOrOffscreen();
      } else if (visible) {
        const becameVisible = lastObservedOverlayHidden;
        lastObservedOverlayHidden = false;
        const nextDomKey = getDomKitchenKey();
        const domKitchenChanged = nextDomKey !== lastObservedDomKitchenKey;
        lastObservedDomKitchenKey = nextDomKey;

        inViewport = measureInViewport();
        if (!inViewport) {
          stopLoop();
          return;
        }
        hasNonZeroCanvasBox = true;
        if (domKitchenChanged) {
          reconcileKitchenState(options.getLiveEyeFrame?.() ?? null);
          syncTelemetryDom();
        }
        if (becameVisible || domKitchenChanged || !hasPaintedInitialFrame) {
          updateCanvasSize();
          markDirty();
          if (canRenderNow()) {
            renderScene(animTimeSec, reducedMotion);
          }
        }
        syncLoop();
      }
    });
    const observeOpts: MutationObserverInit = {
      attributes: true,
      attributeFilter: [
        "hidden",
        "aria-hidden",
        "class",
        "style",
        "inert",
        "data-action-phase",
        "data-kitchen-state",
        "data-kitchen-phase",
        "data-kitchen-stage",
        "data-deploy-progress",
        "data-arm-progress",
      ],
    };
    if (overlayEl) {
      overlayMutationObserver.observe(overlayEl, observeOpts);
    }
    if (actionStageEl && actionStageEl !== overlayEl) {
      overlayMutationObserver.observe(actionStageEl, observeOpts);
    }
    if (
      actionFilmOverlayEl &&
      actionFilmOverlayEl !== overlayEl &&
      actionFilmOverlayEl !== actionStageEl
    ) {
      overlayMutationObserver.observe(actionFilmOverlayEl, {
        attributes: true,
        attributeFilter: ["hidden", "aria-hidden", "class", "style", "inert"],
      });
    }
    if (stageStickyEl && stageStickyEl !== overlayEl && stageStickyEl !== actionStageEl) {
      overlayMutationObserver.observe(stageStickyEl, {
        attributes: true,
        attributeFilter: [
          "data-chapter",
          "data-action-mode",
          "data-action-phase",
          "data-kitchen-state",
          "data-kitchen-phase",
          "data-kitchen-stage",
          "data-deploy-progress",
          "data-arm-progress",
        ],
      });
    }
  }

  let intersectionObserver: IntersectionObserver | null = null;
  const observedVisibilityTarget = canvas ?? overlayEl;
  if (observedVisibilityTarget && typeof IntersectionObserver !== "undefined") {
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        if (disposed || entries.length === 0) {
          return;
        }
        const entry = entries[entries.length - 1];
        const nextInViewport =
          entry.isIntersecting &&
          (entry.intersectionRect
            ? entry.intersectionRect.width > 0 || entry.intersectionRect.height > 0
            : true);
        if (isOverlayHidden()) {
          inViewport = false;
          pauseForHiddenOrOffscreen();
          return;
        }
        if (inViewport === nextInViewport) {
          if (!inViewport) {
            stopLoop();
          }
          return;
        }
        inViewport = nextInViewport;
        if (!inViewport) {
          pauseForHiddenOrOffscreen();
          return;
        }
        hasNonZeroCanvasBox = true;
        ensureHudFontLoaded();
        if (canRenderNow()) {
          updateCanvasSize();
          markDirty();
          renderScene(animTimeSec, reducedMotion);
        }
        syncLoop();
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(observedVisibilityTarget);
  }

  // Lightweight initial DOM sync; defer canvas backing allocation & first paint until visible onscreen
  // so initial Hero load stays free of offscreen 2D rasterization work.
  reconcileKitchenState(options.getLiveEyeFrame?.() ?? null);
  syncModeDom();
  syncThermalPaletteDom();
  syncThermalPinsDom();
  syncScenarioDom();
  syncRoverPovDom();
  syncTelemetryDom();
  if (!isOverlayHidden() && measureInViewport()) {
    inViewport = true;
    updateCanvasSize();
    renderScene(0, true);
  }

  return {
    setFireState(
      fireActive: boolean,
      confidence: number,
      standoffCm: number,
      inferenceMs: number,
      extinguished = false,
      kitchenState?: KitchenVisionState | "clear" | "idle" | null,
      deployProgress?: number,
    ): void {
      if (disposed) {
        return;
      }
      const wasFire = state.fireActive && !state.extinguished;
      const wasExtinguished = state.extinguished;
      const isFire = fireActive && !extinguished;
      const normalizedConf = normalizeConfidence(confidence);
      const nextConf = isFire
        ? normalizedConf > 0
          ? normalizedConf
          : 96.4
        : !extinguished &&
            (state.scenario === "decoy_plate" || state.scenario === "steam_plume")
          ? state.scenario === "decoy_plate"
            ? DECOY_CONFIDENCE
            : STEAM_CONFIDENCE
          : 0;
      const nextExplicitPhase =
        kitchenState === undefined
          ? explicitKitchenState
          : kitchenState === null
            ? null
            : normalizeKitchenPhase(kitchenState);
      const nextExplicitProg =
        deployProgress === undefined
          ? explicitDeployProgress
          : Number.isFinite(deployProgress)
            ? clamp(deployProgress, 0, 1)
            : null;
      const sameExplicitKitchen =
        nextExplicitPhase === explicitKitchenState &&
        (nextExplicitProg === explicitDeployProgress ||
          (nextExplicitProg !== null &&
            explicitDeployProgress !== null &&
            Math.round(nextExplicitProg * 20) === Math.round(explicitDeployProgress * 20)));
      const sameFireState =
        hasSyncedFireState &&
        wasFire === isFire &&
        wasExtinguished === extinguished &&
        Math.abs(state.confidence - nextConf) < 0.05 &&
        state.standoffCm === standoffCm &&
        state.inferenceMs === inferenceMs &&
        sameExplicitKitchen;
      if (sameFireState) {
        return;
      }
      hasSyncedFireState = true;
      state.standoffCm = standoffCm;
      state.inferenceMs = inferenceMs;
      if (kitchenState !== undefined) {
        explicitKitchenState = nextExplicitPhase;
      }
      if (deployProgress !== undefined) {
        explicitDeployProgress = nextExplicitProg;
      }

      if (isFire) {
        userPinnedClearPatrol = false;
        state.scenario = "fire";
        state.fireActive = true;
        state.extinguished = false;
        state.confidence = nextConf;
        state.lastFireConfidence = state.confidence;
        cooldownActive = false;
        displayedTempC = ACTIVE_FIRE_TEMP_C;
        syncScenarioDom();
      } else if (
        !extinguished &&
        (state.scenario === "decoy_plate" || state.scenario === "steam_plume")
      ) {
        state.fireActive = false;
        state.extinguished = false;
        cooldownActive = false;
        state.confidence = nextConf;
        displayedTempC =
          state.scenario === "steam_plume" ? STEAM_PLUME_TEMP_C : AMBIENT_BASELINE_TEMP_C;
      } else {
        if (extinguished) {
          userPinnedClearPatrol = false;
        }
        state.scenario = "clear";
        syncScenarioDom();
        state.fireActive = false;
        state.extinguished = extinguished;
        state.confidence = 0;
        if (extinguished && !wasExtinguished) {
          if ((wasFire || displayedTempC > 120) && !reducedMotion && visible && !isOverlayHidden()) {
            // Smooth ~4.5s exponential thermal cooldown from fire peak (482°C) -> residual ~68°C
            displayedTempC = Math.max(displayedTempC, ACTIVE_FIRE_TEMP_C);
            cooldownActive = true;
          } else {
            cooldownActive = false;
            displayedTempC = resolveLiveRadiometricTempC(
              state,
              false,
              options.getLiveEyeFrame?.() ?? null,
              true,
            );
          }
        } else if (!extinguished) {
          cooldownActive = false;
          displayedTempC = AMBIENT_BASELINE_TEMP_C;
        }
      }

      reconcileKitchenState(options.getLiveEyeFrame?.() ?? null);
      resetReducedMotionStabilizers();
      syncTransitionGuard();
      syncRoverPovDom();
      syncTelemetryDom();
      markDirty();
      scheduleCoalescedRender();
    },

    setKitchenState(
      kitchenState: KitchenVisionState | "clear" | "idle" | null,
      deployProgress?: number,
    ): void {
      if (disposed) {
        return;
      }
      const nextPhase =
        kitchenState === null ? null : normalizeKitchenPhase(kitchenState);
      const nextProg =
        typeof deployProgress === "number" && Number.isFinite(deployProgress)
          ? clamp(deployProgress, 0, 1)
          : nextPhase === "fire_smothered"
            ? 1
            : nextPhase === "arm_deploying"
              ? 0.56
              : nextPhase === null
                ? null
                : 0;
      const samePhase = nextPhase === explicitKitchenState;
      const sameProg =
        nextProg === explicitDeployProgress ||
        (nextProg !== null &&
          explicitDeployProgress !== null &&
          Math.round(nextProg * 20) === Math.round(explicitDeployProgress * 20));
      if (samePhase && sameProg) {
        return;
      }
      explicitKitchenState = nextPhase;
      explicitDeployProgress = nextProg;
      if (nextPhase !== null && nextPhase !== "none") {
        userPinnedClearPatrol = false;
        if (nextPhase === "fire_smothered") {
          state.scenario = "clear";
          state.fireActive = false;
          state.extinguished = true;
          state.confidence = 0;
          syncScenarioDom();
        } else if (nextPhase === "fire_alert") {
          state.scenario = "fire";
          state.fireActive = true;
          state.extinguished = false;
          state.confidence =
            state.lastFireConfidence > AUTONOMOUS_DEPLOY_THRESHOLD_PCT
              ? state.lastFireConfidence
              : 96.4;
          cooldownActive = false;
          displayedTempC = ACTIVE_FIRE_TEMP_C;
          syncScenarioDom();
        } else if (nextPhase === "arm_deploying") {
          state.scenario = "fire";
          state.fireActive = true;
          state.extinguished = false;
          cooldownActive = false;
          syncScenarioDom();
        } else if (nextPhase === "approach") {
          state.extinguished = false;
          cooldownActive = false;
        }
      }
      reconcileKitchenState(options.getLiveEyeFrame?.() ?? null);
      syncTransitionGuard();
      syncRoverPovDom();
      syncTelemetryDom();
      markDirty();
      scheduleCoalescedRender();
    },

    setZone(zoneLabel: string, zoneId?: string): void {
      if (disposed) {
        return;
      }
      const nextZone = formatZoneOsd(zoneLabel);
      const nextZoneId = (zoneId ?? state.zoneId).trim().toLowerCase() || "grill";
      const nextStation = resolveStationKind(zoneLabel, zoneId);
      if (
        state.zoneLabel === nextZone &&
        state.zoneId === nextZoneId &&
        state.stationKind === nextStation
      ) {
        return;
      }
      state.zoneLabel = nextZone;
      state.zoneId = nextZoneId;
      state.stationKind = nextStation;
      resetReducedMotionStabilizers();
      syncCanvasAriaLabel();
      markDirty();
      scheduleCoalescedRender();
    },

    setMode(mode: VisionMode): void {
      applyMode(mode);
    },

    setThermalPalette(palette: ThermalPalette): void {
      applyThermalPalette(palette);
    },

    setScenario(scenario: VisionScenario): void {
      applyScenario(scenario, false);
    },

    setSensitivity(level: "low" | "medium" | "high"): void {
      if (disposed) {
        return;
      }
      const nextLevel: SensitivityLevel =
        level === "low" || level === "high" ? level : "medium";
      if (state.sensitivity === nextLevel) {
        return;
      }
      state.sensitivity = nextLevel;
      resetReducedMotionStabilizers();
      markDirty();
      scheduleCoalescedRender();
    },

    setRoverPovActive(active: boolean): void {
      if (disposed) {
        return;
      }
      const nextActive = Boolean(active);
      const changed = roverPovActive !== nextActive;
      roverPovActive = nextActive;
      if (reducedMotion) {
        povBlend = roverPovActive ? 1 : 0;
      }
      syncRoverPovDom();
      if (changed) {
        syncCanvasAriaLabel();
        markDirty();
        if (canRenderNow()) {
          renderScene(animTimeSec, reducedMotion);
          syncLoop();
        }
      }
    },

    setVisible(nextVisible: boolean): void {
      if (disposed) {
        return;
      }
      if (!nextVisible) {
        visible = false;
        inViewport = false;
        lastObservedOverlayHidden = true;
        lastValidEyeFrame = null;
        lastValidEyeSource = null;
        lastRenderedEyeFrameRef = null;
        recordRenderedEyeFrameSignature(null);
        liveEyeSnapshotCache.clear();
        pauseForHiddenOrOffscreen();
        syncThermalPinsDom();
        if (roverPovActive) {
          roverPovActive = false;
          povBlend = 0;
          syncRoverPovDom();
        }
        return;
      }
      const changed = !visible;
      visible = true;
      lastObservedOverlayHidden = isOverlayHidden();
      lastObservedDomKitchenKey = getDomKitchenKey();
      inViewport = measureInViewport();
      if (inViewport) {
        hasNonZeroCanvasBox = true;
        ensureHudFontLoaded();
      }
      if (changed || !hasPaintedInitialFrame) {
        const liveEye = options.getLiveEyeFrame?.() ?? null;
        reconcileKitchenState(liveEye);
        if (state.extinguished && !state.fireActive) {
          const liveCooled = resolveLiveRadiometricTempC(
            state,
            false,
            liveEye,
            true,
          );
          displayedTempC = Math.min(displayedTempC, liveCooled);
          if (displayedTempC <= SMOTHERED_RESIDUAL_TEMP_C + 0.45) {
            displayedTempC = SMOTHERED_RESIDUAL_TEMP_C;
            cooldownActive = false;
          }
        }
        syncThermalPaletteDom(false);
        syncRoverPovDom();
        syncTelemetryDom();
        markDirty();
        if (canRenderNow()) {
          updateCanvasSize();
          lastReducedMotionRenderMs = performance.now();
          renderScene(animTimeSec, reducedMotion);
        }
      }
      syncLoop();
    },

    setLivePeakTempC(tempC: number, extinguished: boolean): void {
      if (disposed || !Number.isFinite(tempC)) {
        return;
      }
      const { isFire } = getVisualMetrics();
      const clampedTemp = clamp(tempC, AMBIENT_BASELINE_TEMP_C, ACTIVE_FIRE_TEMP_C);
      let nextTempC: number;
      if (state.scenario === "steam_plume") {
        nextTempC = STEAM_PLUME_TEMP_C;
      } else if (state.scenario === "decoy_plate") {
        nextTempC = AMBIENT_BASELINE_TEMP_C;
      } else if (extinguished || state.extinguished) {
        nextTempC = clamp(clampedTemp, SMOTHERED_RESIDUAL_TEMP_C, ACTIVE_FIRE_TEMP_C);
        cooldownActive = nextTempC > SMOTHERED_RESIDUAL_TEMP_C + 0.45;
      } else if (isFire) {
        nextTempC = ACTIVE_FIRE_TEMP_C;
        cooldownActive = false;
      } else {
        nextTempC = clampedTemp;
        cooldownActive = false;
      }

      const prevRounded = Math.round(displayedTempC);
      const nextRounded = Math.round(nextTempC);
      displayedTempC = nextTempC;
      // Mirror host-synced temperature onto #vision-peak-temp without re-emitting onLivePeakTempChange
      syncPeakTempDom(nextTempC, false);
      syncCanvasAriaLabel(nextTempC);
      if (prevRounded !== nextRounded) {
        markDirty();
        if (canRenderNow() && (reducedMotion || rafId === null)) {
          renderScene(animTimeSec, reducedMotion);
        }
      }
    },

    notifyEyeFrameReady(): void {
      if (!canRenderNow() || !inViewport) {
        stopLoop();
        return;
      }
      const curEyeFrame = (options.getLiveEyeFrame?.() ?? null) as ExtendedRobotEyeFrame | null;
      const frameChanged =
        !hasPaintedInitialFrame ||
        hudDirty ||
        curEyeFrame !== lastRenderedEyeFrameRef ||
        hasEyeFrameSignatureChanged(curEyeFrame);
      if (!frameChanged) {
        return;
      }
      markDirty();
      if (reducedMotion) {
        const nowMs = performance.now();
        if (nowMs - lastReducedMotionRenderMs < REDUCED_MOTION_FRAME_INTERVAL_MS) {
          return;
        }
        lastReducedMotionRenderMs = nowMs;
        renderScene(animTimeSec, true);
        return;
      }
      if (rafId === null) {
        renderScene(animTimeSec, false);
        syncLoop();
      }
    },

    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      visible = false;
      hoverProbe = null;
      keyboardProbe = null;
      keyboardProbeActive = false;
      pointerDownPendingFocus = false;
      pendingLiveTransition = null;
      liveEyeSnapshotCache.clear();
      fingerprintScratchCanvas = null;
      fingerprintScratchCtx = null;
      clearProbeFeedback();
      lastValidEyeFrame = null;
      lastValidEyeSource = null;
      lastRenderedEyeFrameRef = null;
      resetReducedMotionStabilizers();
      thermalPins.length = 0;
      stopLoop();
      if (visionStatusEl) {
        visionStatusEl.style.paddingInline = prevStatusPaddingInline;
      }
      if (thresholdBadgeEl?.parentNode) {
        thresholdBadgeEl.remove();
      }
      thresholdBadgeEl = null;
      if (thresholdTickEl?.parentNode) {
        thresholdTickEl.remove();
      }
      thresholdTickEl = null;
      if (confTrackEl) {
        confTrackEl.style.position = prevConfTrackPosition;
      }
      if (classLabelEl && prevClassLabelStyles) {
        classLabelEl.style.overflow = prevClassLabelStyles.overflow;
        classLabelEl.style.textOverflow = prevClassLabelStyles.textOverflow;
        classLabelEl.style.whiteSpace = prevClassLabelStyles.whiteSpace;
      }
      if (confValueEl && prevConfValueStyles) {
        confValueEl.style.fontVariantNumeric = prevConfValueStyles.fontVariantNumeric;
        confValueEl.style.fontFeatureSettings = prevConfValueStyles.fontFeatureSettings;
        confValueEl.style.minWidth = prevConfValueStyles.minWidth;
        confValueEl.style.textAlign = prevConfValueStyles.textAlign;
        confValueEl.style.whiteSpace = prevConfValueStyles.whiteSpace;
        confValueEl.style.letterSpacing = prevConfValueStyles.letterSpacing;
      }
      if (roverPovDotEl?.parentNode) {
        roverPovDotEl.remove();
      }
      roverPovDotEl = null;
      if (btnRoverPov && prevRoverPovStyles) {
        btnRoverPov.style.display = prevRoverPovStyles.display;
        btnRoverPov.style.alignItems = prevRoverPovStyles.alignItems;
        btnRoverPov.style.gap = prevRoverPovStyles.gap;
        delete btnRoverPov.dataset.povActive;
      }
      for (let i = 0; i < segmentedKeyBindings.length; i++) {
        const binding = segmentedKeyBindings[i];
        binding.el.removeEventListener("keydown", binding.handler);
      }
      segmentedKeyBindings.length = 0;
      if (paletteFlipAnim) {
        paletteFlipAnim.cancel();
        paletteFlipAnim = null;
      }
      if (paletteFlipOwned && paletteFlipPill?.parentNode) {
        paletteFlipPill.remove();
        if (palettePillsEl) {
          delete palettePillsEl.dataset.flipSegmented;
          palettePillsEl.style.position = paletteGroupPrevPos;
        }
      }
      paletteFlipPill = null;
      paletteFlipOwned = false;
      for (let i = 0; i < paletteBtnPrevStyles.length; i++) {
        const rec = paletteBtnPrevStyles[i];
        rec.el.style.position = rec.pos;
        rec.el.style.isolation = rec.isolation;
        rec.el.style.backgroundColor = rec.bg;
      }
      paletteBtnPrevStyles.length = 0;
      if (probeLiveRegionEl?.parentNode) {
        probeLiveRegionEl.remove();
      }
      probeLiveRegionEl = null;
      btnModeRgb?.removeEventListener("click", handleModeRgbClick);
      btnModeThermal?.removeEventListener("click", handleModeThermalClick);
      btnModeBbox?.removeEventListener("click", handleModeBboxClick);
      for (let i = 0; i < paletteButtons.length; i++) {
        paletteButtons[i].removeEventListener("click", handlePaletteButtonClick);
      }
      btnClearThermalPins?.removeEventListener("click", handleClearThermalPinsClick);
      syncThermalPinsDom();
      if (createdClearPinsBtn && btnClearThermalPins?.parentNode) {
        btnClearThermalPins.remove();
      }
      canvas?.removeEventListener("pointerdown", handleCanvasPointerDown);
      canvas?.removeEventListener("pointermove", handleCanvasPointerMove);
      canvas?.removeEventListener("pointerleave", handleCanvasPointerLeave);
      canvas?.removeEventListener("pointercancel", handleCanvasPointerLeave);
      canvas?.removeEventListener("click", handleCanvasClick);
      canvas?.removeEventListener("dblclick", handleCanvasDblClick);
      canvas?.removeEventListener("contextmenu", handleCanvasContextMenu);
      canvas?.removeEventListener("focus", handleCanvasFocus);
      canvas?.removeEventListener("blur", handleCanvasBlur);
      canvas?.removeEventListener("keydown", handleCanvasKeyDown);
      if (canvas) {
        canvas.classList.remove("is-thermal-probe");
        canvas.removeAttribute("tabindex");
        canvas.removeAttribute("aria-roledescription");
        canvas.removeAttribute("aria-keyshortcuts");
        canvas.style.outlineOffset = "";
        canvas.style.touchAction = "";
      }
      btnScenFire?.removeEventListener("click", handleScenFireClick);
      btnScenClear?.removeEventListener("click", handleScenClearClick);
      btnScenDecoy?.removeEventListener("click", handleScenDecoyClick);
      btnScenSteam?.removeEventListener("click", handleScenSteamClick);
      btnRoverPov?.removeEventListener("click", handleRoverPovClick);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("freeze", handlePageHide);
      document.removeEventListener("resume", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("blur", handleWindowBlur);
      motionQuery?.removeEventListener("change", handleMotionChange);
      coarsePointerQuery?.removeEventListener("change", handleCoarsePointerChange);
      if (overlayMutationObserver) {
        overlayMutationObserver.disconnect();
        overlayMutationObserver = null;
      }
      if (intersectionObserver) {
        intersectionObserver.disconnect();
        intersectionObserver = null;
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      } else {
        window.removeEventListener("resize", handleWindowResize);
      }
    },
  };
}
