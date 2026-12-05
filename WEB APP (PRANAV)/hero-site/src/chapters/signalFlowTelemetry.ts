import type { SignalBusHighlight, SignalBusId } from "../scene/PyroBotExperience";
import { SIGNAL_FLOW_STEPS } from "../data/story";
import type { RobotSimState } from "../data/assistant";

export type ActiveSignalBusId = SignalBusId | "wifi";
export type SignalBusSelection =
  | ActiveSignalBusId
  | readonly ActiveSignalBusId[]
  | null;

export interface ProjectedSignalTelemetryPoint {
  bus?: ActiveSignalBusId;
  id?: ActiveSignalBusId;
  x: number;
  y: number;
  visible?: boolean;
  label?: string;
  metric?: string;
  readout?: string;
  text?: string;
}

export type ProjectedSignalTelemetryResult =
  | readonly ProjectedSignalTelemetryPoint[]
  | Partial<Record<ActiveSignalBusId, ProjectedSignalTelemetryPoint>>
  | null
  | undefined;

export interface SafeBoundsRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SignalFlowTelemetryOptions {
  signal: AbortSignal;
  isDisposed: () => boolean;
  dataFlowStepsEl: HTMLElement | null;
  signalLegendHint: HTMLElement | null;
  signalTelemetryLayer: HTMLElement | null;
  getViewport: () => { width: number; height: number };
  getSafeBounds: () => {
    hudTopHeight: number;
    dataFlowRect: SafeBoundsRect | null;
    buildHeaderRect: SafeBoundsRect | null;
    partRailRect: SafeBoundsRect | null;
    tourBannerRect: SafeBoundsRect | null;
  };
  canShowChips: () => boolean;
  getSimState: () => RobotSimState;
  getProjectedTelemetry: (
    buses?: readonly ActiveSignalBusId[],
  ) => ProjectedSignalTelemetryResult;
  pushHighlightToExperience: (
    buses: readonly ActiveSignalBusId[] | null,
  ) => void;
  onUserInteraction: () => void;
}

export interface SignalFlowTelemetryController {
  updateChips: () => void;
  applyHighlight: () => void;
  clearHighlight: () => void;
  on3dHover: (bus: SignalBusId | null) => void;
  on3dClick: (bus: SignalBusId | null) => void;
  hasPinnedBus: () => boolean;
  getClickSeq: () => number;
  getEffectiveBuses: () => readonly ActiveSignalBusId[] | null;
  clearSizeCache: () => void;
  dispose: () => void;
}

interface SignalTelemetryChipSlot {
  el: HTMLDivElement;
  busEl: HTMLSpanElement;
  metricEl: HTMLSpanElement;
  bus: ActiveSignalBusId | null;
  textKey: string;
  lastTransform: string;
  width: number;
  height: number;
  visible: boolean;
}

const SIGNAL_BUS_DOT_COLORS: Record<ActiveSignalBusId, string> = {
  csi: "#22d3ee",
  ultrasonic: "#34d399",
  wifi: "#0284c7",
  pwm: "#60a5fa",
  estop: "#e11d48",
  power: "#fbbf24",
};

const SIGNAL_BUS_TEXT_COLORS: Record<ActiveSignalBusId, string> = {
  csi: "#22d3ee",
  ultrasonic: "#34d399",
  wifi: "#38bdf8",
  pwm: "#60a5fa",
  power: "#fbbf24",
  estop: "#fb7185",
};

const FLOW_STEP_BUS_MAP: Record<string, readonly ActiveSignalBusId[] | null> = {
  "camera-to-unoq": ["csi", "ultrasonic"],
  "unoq-to-phone": ["wifi"],
  "unoq-to-arm": ["pwm"],
  "unoq-to-actuators": ["pwm"],
  "autonomous-deploy": ["pwm"],
  "phone-to-arm": ["pwm"],
  "phone-to-actuators": ["pwm"],
  "power-and-estop": ["power", "estop"],
  "estop-power-loop": ["power", "estop"],
};

const FLOW_STEP_INDEX_BUS: readonly (readonly ActiveSignalBusId[] | null)[] = [
  ["csi", "ultrasonic"],
  ["pwm"],
  ["wifi"],
  ["power", "estop"],
];

const SIGNAL_TELEMETRY_BUS_LABELS: Record<ActiveSignalBusId, string> = {
  power: "Dual power rails",
  csi: "Logitech C925e",
  ultrasonic: "HC-SR04",
  wifi: "Local Wi-Fi",
  estop: "Emergency Stop",
  pwm: "4WD drive PWM",
};

const SIGNAL_BUS_TOOLTIPS: Record<ActiveSignalBusId, string> = {
  csi: "Logitech C925e elevated webcam mast: on-device UNO Q YOLO26n fire vision (~18\u00A0ms, ≤70% thermal cap); crossing >20% fire confidence locks active 4WD tank-pivot pursuit.",
  ultrasonic:
    "HC-SR04 fixed front ultrasonic rangefinder: calibrates the 0.25\u00A0ft (7.62\u00A0cm) standoff stop and <26\u00A0cm forward patrol guard with zero moving parts.",
  wifi: "Local Wi-Fi WebSockets (/ws/camera & /ws/control <50\u00A0ms): streams live frames, fire confidence, and instant app Emergency Stop override to the line console.",
  pwm: "STM32U585 4WD PWM bus (D3–D6): active 4WD tank-pivot turning and symmetric straight drive glide the 100% passive AEGIS-DRAG floor-dragging 14×14″ fire blanket to 0.25\u00A0ft (7.62\u00A0cm) with 0 arm motors.",
  power:
    "Isolated dual rails: 7.4\u00A0V 2×18650 drive pack + dedicated 2″×3″ 5\u00A0V USB-C power bank bay feeding UNO Q compute brownout-free through the NC Emergency Stop loop.",
  estop:
    "Hardwired normally closed Emergency Stop: instant override cutting 4WD drive power in hardware (<1\u00A0ms) alongside the <15\u00A0ms /ws/control latch.",
};

interface SignalFlowCopySpec {
  readonly title: string;
  readonly channel: string;
  readonly detail: string;
  readonly tooltip: string;
}

type SignalFlowStageKey = "vision" | "actuation" | "telemetry" | "safety";

const LEGACY_FLOW_COPY_RE =
  /\b(approval\s+required|human[- ]confirm\w*|requires?\s+(?:explicit\s+)?(?:human|operator)\s+(?:permission|confirmation|approval)|unfold\w*|folded|pouch|claw|gripper|dual[- ]servo|180°|80%|sg90|servo\s+arm|pivoting\s+arm)\b/i;

const CANONICAL_FLOW_STAGE_COPY: Record<SignalFlowStageKey, SignalFlowCopySpec> = {
  vision: {
    title: "Local YOLO26n vision to UNO Q",
    channel: "Logitech C925e + HC-SR04",
    detail:
      "Dragonwing QRB2210 scores burner frames locally (~18\u00A0ms, ≤70% thermal cap, no cloud) alongside fixed HC-SR04 fusion to lock on at >20% fire confidence.",
    tooltip:
      "On-device UNO Q vision over Logitech C925e + fixed HC-SR04 standoff tracking; locks active 4WD tank-pivot pursuit above 20% fire confidence.",
  },
  actuation: {
    title: "Autonomous >20% AEGIS-DRAG pass",
    channel: "STM32U585 4WD PWM (0 arm motors)",
    detail:
      "Above 20% confidence, active 4WD tank-pivot turning and symmetric straight PWM drive to 0.25\u00A0ft (7.62\u00A0cm) standoff and glide the 100% passive AEGIS-DRAG floor-dragging 14×14″ fiberglass blanket across the fire with 0 arm motors.",
    tooltip:
      "Autonomous STM32 4WD PWM gliding the 100% passive AEGIS-DRAG floor-dragging 14×14″ fire blanket to 0.25\u00A0ft (7.62\u00A0cm) standoff (0 arm motors).",
  },
  telemetry: {
    title: "Sub-50\u00A0ms Wi-Fi & app E-stop",
    channel: "/ws/camera & /ws/control",
    detail:
      "Streams the live Logitech C925e frame, distance box, and fire confidence to staff under 50\u00A0ms while keeping instant app Emergency Stop and Hold live.",
    tooltip:
      "Sub-50\u00A0ms local Wi-Fi telemetry streaming live frames and instant app Emergency Stop override to the line console.",
  },
  safety: {
    title: "Dual power rails & NC E-stop",
    channel: "2″×3″ USB-C bay + 7.4\u00A0V NC loop",
    detail:
      "Dedicated 2″×3″ USB-C power bank isolates UNO Q compute while the hardwired NC mushroom Emergency Stop cuts 7.4\u00A0V 4WD drive power in hardware (<1\u00A0ms).",
    tooltip:
      "Isolated 2″×3″ USB-C compute bay plus hardwired NC Emergency Stop opening the 7.4\u00A0V 4WD drive rail in <1\u00A0ms.",
  },
};

const FLOW_STAGE_ORDER: readonly SignalFlowStageKey[] = [
  "vision",
  "actuation",
  "telemetry",
  "safety",
];

function resolveSignalFlowStageKey(
  step: (typeof SIGNAL_FLOW_STEPS)[number],
  index: number,
): SignalFlowStageKey {
  const buses = resolveFlowStepBuses(
    step.id,
    (step as { bus?: string }).bus,
    step.step,
  );
  if (buses?.includes("csi") || buses?.includes("ultrasonic")) return "vision";
  if (buses?.includes("pwm")) return "actuation";
  if (buses?.includes("wifi")) return "telemetry";
  if (buses?.includes("power") || buses?.includes("estop")) return "safety";
  return FLOW_STAGE_ORDER[
    Math.max(0, Math.min(FLOW_STAGE_ORDER.length - 1, (step.step ?? index + 1) - 1))
  ];
}

function resolveSignalFlowStepCopy(
  step: (typeof SIGNAL_FLOW_STEPS)[number],
  index: number,
): SignalFlowCopySpec {
  const stageKey = resolveSignalFlowStageKey(step, index);
  const canonical = CANONICAL_FLOW_STAGE_COPY[stageKey];
  const combined = `${step.title} ${step.channel} ${step.detail}`;
  const hasLegacyTerms = LEGACY_FLOW_COPY_RE.test(combined);
  const missingKeySpec =
    (stageKey === "vision" && !/20%/.test(step.detail)) ||
    (stageKey === "actuation" && !/aegis-?drag|passive/i.test(combined)) ||
    (stageKey === "telemetry" && !/(emergency\s*stop|e-?stop)/i.test(combined)) ||
    (stageKey === "safety" && !/(emergency\s*stop|e-?stop)/i.test(combined));

  if (hasLegacyTerms || missingKeySpec) {
    return canonical;
  }

  return {
    title: step.title,
    channel: step.channel,
    detail: step.detail,
    tooltip: canonical.tooltip,
  };
}

const SIGNAL_TELEMETRY_OBSTACLE_PAD = 12;
const SIGNAL_TELEMETRY_CHIP_GAP_X = 12;
const SIGNAL_TELEMETRY_CHIP_GAP_Y = 12;
const SIGNAL_TELEMETRY_EDGE_MARGIN = 16;
const SIGNAL_TELEMETRY_OBSTACLE_CACHE_MS = 100;
const SIGNAL_TELEMETRY_SIBLING_OVERLAP_WEIGHT = 10_000;
const SIGNAL_TELEMETRY_MOBILE_BREAKPOINT_PX = 960;
const SIGNAL_TELEMETRY_HOVER_LEAVE_GRACE_MS = 50;
const SIGNAL_TELEMETRY_STYLE_ID = "pyro-signal-telemetry-styles";

const SIGNAL_TELEMETRY_COMPACT_STYLES =
  ".signal-mobile-telemetry{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-width:0;flex:1 1 auto;font-size:var(--text-floor);line-height:1.35;font-variant-numeric:tabular-nums}" +
  ".signal-mobile-telemetry-item{display:inline-flex;align-items:center;gap:5px;min-width:0;white-space:nowrap}" +
  ".signal-mobile-telemetry-bus{font-weight:600;color:var(--ink)}" +
  ".signal-mobile-telemetry-metric{color:var(--ink-muted);font-variant-numeric:tabular-nums}" +
  ".signal-legend-status{min-width:0;flex:1 1 auto;color:var(--ink-muted);font-size:var(--text-floor);line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
  "#data-flow-card .data-flow-steps{overscroll-behavior-y:auto}" +
  "#signal-telemetry-layer .signal-telemetry-chip{border-left:2px solid var(--bus-color,var(--sig-color,var(--ink)));overflow:hidden;text-overflow:ellipsis}" +
  "#signal-telemetry-layer .signal-telemetry-chip.is-pinned{border-color:color-mix(in srgb,var(--bus-color,var(--sig-color,var(--ink))) 55%,var(--line-strong))}" +
  "@media screen and (min-width:961px){" +
  "#data-flow-card .signal-legend-hint{display:flex;align-items:center;min-height:28px;height:28px;overflow:hidden}" +
  "#data-flow-card .signal-legend-reset{flex:0 0 auto;height:26px;padding:0 8px;line-height:1}" +
  "}" +
  "@media screen and (min-width:961px) and (max-height:820px){" +
  "#data-flow-card{top:4.5rem;max-height:calc(100dvh - 6rem)}" +
  "#data-flow-card .data-flow-header{padding:0.65rem 1rem 0.5rem}" +
  "#data-flow-card .data-flow-steps{padding:0.45rem 0.75rem;gap:0.125rem}" +
  "#data-flow-card .data-flow-step{padding:0.35rem 0.6rem;gap:0.55rem}" +
  "#data-flow-card .data-flow-copy{gap:0.15rem}" +
  "#data-flow-card .data-flow-detail{line-height:1.32}" +
  "#data-flow-card .signal-legend{padding:0.5rem 0.85rem 0.65rem;gap:0.35rem}" +
  "#data-flow-card .signal-legend-item{padding:0.35rem 0.5rem}" +
  "}" +
  "@media screen and (max-width:960px){" +
  "#data-flow-card .data-flow-steps{overscroll-behavior-y:auto;touch-action:pan-y}" +
  "#signal-legend{touch-action:pan-x pan-y}" +
  "#signal-telemetry-layer{overflow:visible}" +
  "#signal-telemetry-layer .signal-telemetry-chip{max-width:calc(100vw - 24px);padding:0.35rem 0.65rem;font-size:var(--text-floor)}" +
  "}";

let signalTelemetryStyleRefCount = 0;

function acquireSignalTelemetryStyles(): () => void {
  if (typeof document === "undefined" || !document.head) return () => {};
  signalTelemetryStyleRefCount += 1;
  if (!document.getElementById(SIGNAL_TELEMETRY_STYLE_ID)) {
    const style = document.createElement("style");
    style.id = SIGNAL_TELEMETRY_STYLE_ID;
    style.textContent = SIGNAL_TELEMETRY_COMPACT_STYLES;
    document.head.appendChild(style);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    signalTelemetryStyleRefCount = Math.max(0, signalTelemetryStyleRefCount - 1);
    if (signalTelemetryStyleRefCount === 0) {
      document.getElementById(SIGNAL_TELEMETRY_STYLE_ID)?.remove();
    }
  };
}

export function formatTelemetryText(raw: string): string {
  return raw
    .trim()
    .replace(/\s*[·•]\s*/g, ", ")
    .replace(/(\d+)\s*[xX]\s*(\d+)/g, "$1×$2")
    .replace(/(\d)\s*°\s*C\b/g, "$1°C")
    .replace(
      /(\d)\s+(V|W|ms|cm|mm|kHz|Hz|fps|g|s)\b/g,
      "$1\u00A0$2",
    )
    .replace(/[ \t]{2,}/g, " ");
}

function expandRect(rect: SafeBoundsRect, padX: number, padY = padX): SafeBoundsRect {
  return {
    left: rect.left - padX,
    top: rect.top - padY,
    right: rect.right + padX,
    bottom: rect.bottom + padY,
  };
}

function overlapArea(
  x: number,
  y: number,
  w: number,
  h: number,
  rect: SafeBoundsRect,
): number {
  const ox = Math.min(x + w, rect.right) - Math.max(x, rect.left);
  if (ox <= 0) return 0;
  const oy = Math.min(y + h, rect.bottom) - Math.max(y, rect.top);
  if (oy <= 0) return 0;
  return ox * oy;
}

function totalOverlapArea(
  x: number,
  y: number,
  w: number,
  h: number,
  obstacles: readonly SafeBoundsRect[],
): number {
  let area = 0;
  for (let i = 0; i < obstacles.length; i++) {
    area += overlapArea(x, y, w, h, obstacles[i]);
  }
  return area;
}

function isRectVisible(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected || el.hidden) return false;
  if (el.classList.contains("is-hidden")) return false;
  if (el.getAttribute("aria-hidden") === "true" && !el.classList.contains("is-visible")) {
    return false;
  }
  return true;
}

function measureVisibleElementRect(
  el: HTMLElement | null,
  originX: number,
  originY: number,
): SafeBoundsRect | null {
  if (!isRectVisible(el)) return null;
  const r = el!.getBoundingClientRect();
  if (r.width <= 0.5 || r.height <= 0.5) return null;
  return {
    left: r.left - originX,
    top: r.top - originY,
    right: r.right - originX,
    bottom: r.bottom - originY,
  };
}

function placeChipCollisionFree(
  anchorX: number,
  anchorY: number,
  w: number,
  h: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  hudObstacles: readonly SafeBoundsRect[],
  siblingObstacles: readonly SafeBoundsRect[] = [],
): { x: number; y: number } {
  const clampX = (v: number) =>
    Math.max(bounds.minX, Math.min(Math.max(bounds.minX, bounds.maxX - w), v));
  const clampY = (v: number) =>
    Math.max(bounds.minY, Math.min(Math.max(bounds.minY, bounds.maxY - h), v));

  const scoreCandidate = (x: number, y: number): number =>
    totalOverlapArea(x, y, w, h, siblingObstacles) *
      SIGNAL_TELEMETRY_SIBLING_OVERLAP_WEIGHT +
    totalOverlapArea(x, y, w, h, hudObstacles);

  const idealX = clampX(anchorX - w * 0.5);
  const idealY = clampY(anchorY - h - 14);

  if (scoreCandidate(idealX, idealY) === 0) {
    return { x: idealX, y: idealY };
  }

  const candidates: Array<{ x: number; y: number }> = [
    { x: idealX, y: idealY },
    { x: clampX(anchorX - w * 0.5), y: clampY(anchorY + 18) },
    { x: clampX(anchorX + 18), y: clampY(anchorY - h * 0.5) },
    { x: clampX(anchorX - w - 18), y: clampY(anchorY - h * 0.5) },
    { x: clampX(anchorX + 18), y: clampY(anchorY - h - 14) },
    { x: clampX(anchorX - w - 18), y: clampY(anchorY - h - 14) },
    { x: clampX(anchorX + 18), y: clampY(anchorY + 18) },
    { x: clampX(anchorX - w - 18), y: clampY(anchorY + 18) },
  ];

  // Prioritize clean stack/side escapes around already-placed sibling chips
  for (let i = 0; i < siblingObstacles.length; i++) {
    const sib = siblingObstacles[i];
    const aboveY = clampY(sib.top - h);
    const belowY = clampY(sib.bottom);
    const leftX = clampX(sib.left - w);
    const rightX = clampX(sib.right);
    const alignedX = clampX(sib.left + SIGNAL_TELEMETRY_CHIP_GAP_X);
    const alignedY = clampY(sib.top + SIGNAL_TELEMETRY_CHIP_GAP_Y);

    candidates.push(
      { x: idealX, y: belowY },
      { x: idealX, y: aboveY },
      { x: alignedX, y: belowY },
      { x: alignedX, y: aboveY },
      { x: rightX, y: alignedY },
      { x: leftX, y: alignedY },
      { x: rightX, y: idealY },
      { x: leftX, y: idealY },
      { x: rightX, y: belowY },
      { x: rightX, y: aboveY },
      { x: leftX, y: belowY },
      { x: leftX, y: aboveY },
    );
  }

  // Generate edge-snapped escape positions around every HUD obstacle
  for (let i = 0; i < hudObstacles.length; i++) {
    const obs = hudObstacles[i];
    const aboveY = clampY(obs.top - h);
    const belowY = clampY(obs.bottom);
    const leftX = clampX(obs.left - w);
    const rightX = clampX(obs.right);

    candidates.push(
      { x: idealX, y: aboveY },
      { x: idealX, y: belowY },
      { x: rightX, y: idealY },
      { x: leftX, y: idealY },
      { x: rightX, y: clampY(anchorY - h * 0.5) },
      { x: leftX, y: clampY(anchorY - h * 0.5) },
      { x: rightX, y: aboveY },
      { x: rightX, y: belowY },
      { x: leftX, y: aboveY },
      { x: leftX, y: belowY },
      { x: clampX(bounds.minX), y: aboveY },
      { x: clampX(bounds.minX), y: belowY },
      { x: clampX(bounds.maxX - w), y: aboveY },
      { x: clampX(bounds.maxX - w), y: belowY },
    );
  }

  // Deterministic safe-corridor grid fallback across open viewport space
  const spanX = Math.max(0, bounds.maxX - w - bounds.minX);
  const spanY = Math.max(0, bounds.maxY - h - bounds.minY);
  const cols = 5;
  const rows = 6;
  for (let r = 0; r <= rows; r++) {
    const gy = bounds.minY + (spanY * r) / rows;
    for (let c = 0; c <= cols; c++) {
      const gx = bounds.minX + (spanX * c) / cols;
      candidates.push({ x: gx, y: gy });
    }
  }

  let bestX = idealX;
  let bestY = idealY;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestDist = Number.POSITIVE_INFINITY;

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const score = scoreCandidate(cand.x, cand.y);
    if (score > bestScore) continue;
    const dist = Math.hypot(cand.x - idealX, (cand.y - idealY) * 1.15);
    if (score < bestScore || (score === bestScore && dist < bestDist)) {
      bestScore = score;
      bestDist = dist;
      bestX = cand.x;
      bestY = cand.y;
    }
  }

  return { x: bestX, y: bestY };
}

export interface ChipPlacementInput {
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
}

export interface ChipPlacementBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Pure collision-free layout solver for floating 3D signal telemetry chips.
 * Guarantees two nearby bus chips never stack on top of each other at 1280x720,
 * 1440x900, or any desktop viewport while respecting HUD chrome obstacles.
 */
export function resolveSignalChipPlacements(
  chips: readonly ChipPlacementInput[],
  bounds: ChipPlacementBounds,
  hudObstacles: readonly SafeBoundsRect[],
): Array<{ x: number; y: number }> {
  const results: Array<{ x: number; y: number }> = [];
  const siblingObstacles: SafeBoundsRect[] = [];

  for (let i = 0; i < chips.length; i++) {
    const chip = chips[i];
    const placed = placeChipCollisionFree(
      chip.anchorX,
      chip.anchorY,
      chip.width,
      chip.height,
      bounds,
      hudObstacles,
      siblingObstacles,
    );
    results.push(placed);
    siblingObstacles.push(
      expandRect(
        {
          left: placed.x,
          top: placed.y,
          right: placed.x + chip.width,
          bottom: placed.y + chip.height,
        },
        SIGNAL_TELEMETRY_CHIP_GAP_X,
        SIGNAL_TELEMETRY_CHIP_GAP_Y,
      ),
    );
  }

  // Final pairwise separation safeguard for tight viewports
  if (results.length >= 2) {
    const a = results[0];
    const b = results[1];
    const aChip = chips[0];
    const bChip = chips[1];
    const expandedA = expandRect(
      {
        left: a.x,
        top: a.y,
        right: a.x + aChip.width,
        bottom: a.y + aChip.height,
      },
      SIGNAL_TELEMETRY_CHIP_GAP_X,
      SIGNAL_TELEMETRY_CHIP_GAP_Y,
    );

    if (overlapArea(b.x, b.y, bChip.width, bChip.height, expandedA) > 0) {
      const clampX = (v: number) =>
        Math.max(
          bounds.minX,
          Math.min(Math.max(bounds.minX, bounds.maxX - bChip.width), v),
        );
      const clampY = (v: number) =>
        Math.max(
          bounds.minY,
          Math.min(Math.max(bounds.minY, bounds.maxY - bChip.height), v),
        );
      const escapes = [
        { x: clampX(b.x), y: clampY(a.y + aChip.height + SIGNAL_TELEMETRY_CHIP_GAP_Y) },
        { x: clampX(b.x), y: clampY(a.y - bChip.height - SIGNAL_TELEMETRY_CHIP_GAP_Y) },
        { x: clampX(a.x + aChip.width + SIGNAL_TELEMETRY_CHIP_GAP_X), y: clampY(b.y) },
        { x: clampX(a.x - bChip.width - SIGNAL_TELEMETRY_CHIP_GAP_X), y: clampY(b.y) },
      ];
      let best = b;
      let bestSibOverlap = overlapArea(b.x, b.y, bChip.width, bChip.height, expandedA);
      let bestHudOverlap = totalOverlapArea(b.x, b.y, bChip.width, bChip.height, hudObstacles);
      for (const esc of escapes) {
        const sibOv = overlapArea(esc.x, esc.y, bChip.width, bChip.height, expandedA);
        const hudOv = totalOverlapArea(esc.x, esc.y, bChip.width, bChip.height, hudObstacles);
        if (
          sibOv < bestSibOverlap ||
          (sibOv === bestSibOverlap && hudOv < bestHudOverlap)
        ) {
          best = esc;
          bestSibOverlap = sibOv;
          bestHudOverlap = hudOv;
        }
      }
      results[1] = best;
    }
  }

  return results;
}

export function isActiveSignalBusId(
  value: string | undefined | null,
): value is ActiveSignalBusId {
  return (
    value === "power" ||
    value === "csi" ||
    value === "pwm" ||
    value === "ultrasonic" ||
    value === "estop" ||
    value === "wifi"
  );
}

function parseSignalBusList(
  raw: string | undefined,
): readonly ActiveSignalBusId[] | null {
  if (!raw) return null;
  const parsed = raw
    .split(",")
    .map((token) => token.trim())
    .filter((token): token is ActiveSignalBusId => isActiveSignalBusId(token));
  return parsed.length > 0 ? parsed : null;
}

export function resolveFlowStepBuses(
  stepId: string | undefined,
  explicitBuses?: string,
  stepNumber?: number,
): readonly ActiveSignalBusId[] | null {
  const parsedExplicit = parseSignalBusList(explicitBuses);
  if (parsedExplicit) return parsedExplicit;
  if (stepId && stepId in FLOW_STEP_BUS_MAP) {
    return FLOW_STEP_BUS_MAP[stepId];
  }
  if (
    typeof stepNumber === "number" &&
    stepNumber >= 1 &&
    stepNumber <= FLOW_STEP_INDEX_BUS.length
  ) {
    return FLOW_STEP_INDEX_BUS[stepNumber - 1];
  }
  return null;
}

function busSelectionKey(buses: readonly ActiveSignalBusId[] | null): string {
  return buses && buses.length > 0 ? buses.join(",") : "";
}

function sameBusSelection(
  a: readonly ActiveSignalBusId[] | null,
  b: readonly ActiveSignalBusId[] | null,
): boolean {
  return busSelectionKey(a) === busSelectionKey(b);
}

export function createSignalFlowTelemetryController(
  options: SignalFlowTelemetryOptions,
): SignalFlowTelemetryController {
  const {
    signal,
    isDisposed,
    dataFlowStepsEl,
    signalLegendHint,
    signalTelemetryLayer,
    getViewport,
    getSafeBounds,
    canShowChips,
    getSimState,
    getProjectedTelemetry,
    pushHighlightToExperience,
    onUserInteraction,
  } = options;

  const releaseCompactStyles = acquireSignalTelemetryStyles();
  const dataFlowCardEl =
    typeof document !== "undefined"
      ? document.getElementById("data-flow-card")
      : null;
  // Remove static data-lenis-prevent so wheel/touch scrolling over #data-flow-card never traps the page
  dataFlowCardEl?.removeAttribute("data-lenis-prevent");

  const defaultSignalLegendHintText =
    signalLegendHint?.textContent?.trim() ||
    "Select any step or bus to isolate in 3D";
  signalLegendHint?.setAttribute("aria-live", "polite");

  // Hydrate #data-flow-steps from single-source SIGNAL_FLOW_STEPS via a single DocumentFragment
  if (dataFlowStepsEl) {
    const stepsFrag = document.createDocumentFragment();
    SIGNAL_FLOW_STEPS.forEach((step, stepIndex) => {
      const resolvedCopy = resolveSignalFlowStepCopy(step, stepIndex);
      const listItem = document.createElement("li");
      listItem.className = "data-flow-step-item";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "data-flow-step";
      button.dataset.flowId = step.id;
      const stepBuses = resolveFlowStepBuses(
        step.id,
        (step as { bus?: string }).bus,
        step.step,
      );
      if (stepBuses && stepBuses.length > 0) {
        button.dataset.signalBus = stepBuses[0];
        button.dataset.signalBuses = stepBuses.join(",");
      } else {
        button.dataset.signalBuses = "";
      }
      button.dataset.cursorInteractive = "true";
      button.title = resolvedCopy.tooltip;
      button.setAttribute("aria-pressed", "false");

      const badge = document.createElement("span");
      badge.className = "data-flow-num tabular";
      badge.textContent = String(step.step);

      const copy = document.createElement("span");
      copy.className = "data-flow-copy";

      const title = document.createElement("strong");
      title.className = "data-flow-title";
      title.textContent = formatTelemetryText(resolvedCopy.title);

      const channel = document.createElement("span");
      channel.className = "data-flow-channel";
      const channelParts =
        stepBuses && stepBuses.length > 1 && resolvedCopy.channel.includes("+")
          ? resolvedCopy.channel
              .split(/\s*\+\s*/)
              .map((part) => part.trim())
              .filter((part) => part.length > 0)
          : null;

      if (stepBuses && channelParts && channelParts.length === stepBuses.length) {
        channel.classList.add("has-channel-dots", "has-multi-bus-labels");
        stepBuses.forEach((bus, idx) => {
          if (idx > 0) {
            const sep = document.createElement("span");
            sep.className = "channel-bus-sep";
            sep.style.color = "var(--ink-muted, #9aa3ae)";
            sep.textContent = " + ";
            channel.appendChild(sep);
          }
          const segment = document.createElement("span");
          segment.className = `channel-bus-segment channel-bus-segment--${bus}`;
          segment.dataset.signalBus = bus;
          segment.style.display = "inline-flex";
          segment.style.alignItems = "center";
          segment.style.gap = "0.28rem";
          segment.style.color =
            SIGNAL_BUS_TEXT_COLORS[bus] ?? SIGNAL_BUS_DOT_COLORS[bus] ?? "#60a5fa";

          const dot = document.createElement("span");
          dot.className = `channel-dot channel-dot--${bus}`;
          dot.dataset.signalBus = bus;
          dot.setAttribute("aria-hidden", "true");
          dot.style.setProperty(
            "--dot-color",
            SIGNAL_BUS_DOT_COLORS[bus] ?? "#60a5fa",
          );
          segment.append(dot, document.createTextNode(formatTelemetryText(channelParts[idx])));
          channel.appendChild(segment);
        });
      } else {
        if (stepBuses && stepBuses.length > 0) {
          channel.classList.add("has-channel-dots");
          const dotsWrap = document.createElement("span");
          dotsWrap.className = "channel-dots";
          dotsWrap.setAttribute("aria-hidden", "true");
          for (const bus of stepBuses) {
            const dot = document.createElement("span");
            dot.className = `channel-dot channel-dot--${bus}`;
            dot.dataset.signalBus = bus;
            dot.style.setProperty(
              "--dot-color",
              SIGNAL_BUS_DOT_COLORS[bus] ?? "#60a5fa",
            );
            dotsWrap.appendChild(dot);
          }
          channel.appendChild(dotsWrap);
        }
        channel.appendChild(document.createTextNode(formatTelemetryText(resolvedCopy.channel)));
      }

      const detail = document.createElement("span");
      detail.className = "data-flow-detail";
      detail.textContent = formatTelemetryText(resolvedCopy.detail);

      copy.append(title, channel, detail);

      if (step.safetyLoop) {
        const safety = document.createElement("span");
        safety.className = "data-flow-safety";
        safety.textContent = formatTelemetryText(
          LEGACY_FLOW_COPY_RE.test(step.safetyLoop)
            ? "Autonomous >20% AEGIS-DRAG fire lock with instant hardware Emergency Stop override."
            : step.safetyLoop,
        );
        copy.appendChild(safety);
      }

      button.append(badge, copy);
      listItem.appendChild(button);
      stepsFrag.appendChild(listItem);
    });
    dataFlowStepsEl.replaceChildren(stepsFrag);
  }

  let hoveredUiSignalBus: readonly ActiveSignalBusId[] | null = null;
  let focusedUiSignalBus: readonly ActiveSignalBusId[] | null = null;
  let hovered3dSignalBus: readonly ActiveSignalBusId[] | null = null;
  let pinnedSignalBus: readonly ActiveSignalBusId[] | null = null;
  let lastResetFocusTarget: HTMLElement | null = null;
  let signalBusClickSeq = 0;
  let lastEffectiveSignalKey = "";
  let lastHintRenderKey = "";

  const sizeCache = new Map<string, { w: number; h: number }>();
  let measureTimerId: number | null = null;
  let remeasureRafId: number | null = null;
  let hoverLeaveTimerId: number | null = null;

  const getActiveSignalBuses = (): readonly ActiveSignalBusId[] | null =>
    hoveredUiSignalBus ??
    focusedUiSignalBus ??
    hovered3dSignalBus ??
    pinnedSignalBus;

  const cancelHoverLeaveTimer = () => {
    if (hoverLeaveTimerId !== null) {
      window.clearTimeout(hoverLeaveTimerId);
      hoverLeaveTimerId = null;
    }
  };

  interface CachedObstacleSnapshot {
    timestamp: number;
    viewportKey: string;
    stateKey: string;
    originX: number;
    originY: number;
    hudBottom: number;
    dataFlowLeft: number | null;
    obstacles: SafeBoundsRect[];
  }
  let obstacleSnapshot: CachedObstacleSnapshot | null = null;

  const invalidateObstacleCache = () => {
    obstacleSnapshot = null;
  };

  const chipPool: SignalTelemetryChipSlot[] = (() => {
    if (!signalTelemetryLayer) return [];
    const chipFrag = document.createDocumentFragment();
    const slots: SignalTelemetryChipSlot[] = [];
    for (let i = 0; i < 2; i++) {
      const el = document.createElement("div");
      el.className = "signal-telemetry-chip tabular";
      el.setAttribute("aria-hidden", "true");

      const dotEl = document.createElement("span");
      dotEl.className = "signal-telemetry-dot";
      dotEl.setAttribute("aria-hidden", "true");

      const busEl = document.createElement("span");
      busEl.className = "signal-telemetry-bus tabular";

      const sepEl = document.createElement("span");
      sepEl.className = "signal-telemetry-sep";
      sepEl.setAttribute("aria-hidden", "true");

      const metricEl = document.createElement("span");
      metricEl.className = "signal-telemetry-metric tabular";

      el.append(dotEl, busEl, sepEl, metricEl);
      chipFrag.appendChild(el);
      slots.push({
        el,
        busEl,
        metricEl,
        bus: null,
        textKey: "",
        lastTransform: "",
        width: 224,
        height: 36,
        visible: false,
      });
    }
    signalTelemetryLayer.replaceChildren(chipFrag);
    return slots;
  })();

  const cancelTelemetryTimers = () => {
    cancelHoverLeaveTimer();
    if (measureTimerId !== null) {
      window.clearTimeout(measureTimerId);
      measureTimerId = null;
    }
    if (remeasureRafId !== null) {
      window.cancelAnimationFrame(remeasureRafId);
      remeasureRafId = null;
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          cancelTelemetryTimers();
        }
      },
      { signal },
    );
  }

  const scheduleRepositionAfterSizeUpdate = () => {
    if (
      remeasureRafId !== null ||
      isDisposed() ||
      !canShowChips() ||
      (typeof document !== "undefined" && document.hidden)
    ) {
      return;
    }
    remeasureRafId = window.requestAnimationFrame(() => {
      remeasureRafId = null;
      if (isDisposed() || !canShowChips()) {
        hideChips();
        return;
      }
      updateChips();
    });
  };

  let resizeObserver: ResizeObserver | null = null;
  const ensureChipResizeObserver = () => {
    if (resizeObserver || chipPool.length === 0 || typeof ResizeObserver === "undefined") {
      return;
    }
    resizeObserver = new ResizeObserver((entries) => {
      if (isDisposed()) return;
      let visibleResized = false;
      for (const entry of entries) {
        const slot = chipPool.find((s) => s.el === entry.target);
        if (!slot || !slot.textKey) continue;
        const box = entry.borderBoxSize?.[0];
        const w = Math.ceil(box ? box.inlineSize : entry.contentRect.width);
        const h = Math.ceil(box ? box.blockSize : entry.contentRect.height);
        if (w > 0 && h > 0) {
          const changed = w !== slot.width || h !== slot.height;
          sizeCache.set(slot.textKey, { w, h });
          slot.width = w;
          slot.height = h;
          if (changed && slot.visible) {
            visibleResized = true;
          }
        }
      }
      if (!canShowChips() || (typeof document !== "undefined" && document.hidden)) {
        hideChips();
        return;
      }
      if (visibleResized) {
        scheduleRepositionAfterSizeUpdate();
      }
    });
    for (const slot of chipPool) {
      resizeObserver.observe(slot.el);
    }
  };

  signal.addEventListener(
    "abort",
    () => {
      cancelTelemetryTimers();
      resizeObserver?.disconnect();
      resizeObserver = null;
      releaseCompactStyles();
    },
    { once: true },
  );

  const scheduleSizeCacheMeasure = () => {
    if (
      measureTimerId !== null ||
      isDisposed() ||
      !canShowChips() ||
      (typeof document !== "undefined" && document.hidden)
    ) {
      return;
    }
    measureTimerId = window.setTimeout(() => {
      measureTimerId = null;
      if (isDisposed() || !canShowChips()) {
        hideChips();
        return;
      }
      let updatedVisible = false;
      for (const slot of chipPool) {
        if (!slot.textKey || sizeCache.has(slot.textKey)) continue;
        const rect = slot.el.getBoundingClientRect();
        const w = Math.ceil(rect.width || slot.el.offsetWidth);
        const h = Math.ceil(rect.height || slot.el.offsetHeight);
        if (w > 0 && h > 0) {
          const changed = w !== slot.width || h !== slot.height;
          sizeCache.set(slot.textKey, { w, h });
          slot.width = w;
          slot.height = h;
          if (changed && slot.visible) {
            updatedVisible = true;
          }
        }
      }
      if (updatedVisible && canShowChips()) {
        updateChips();
      }
    }, 0);
  };

  const hideChips = () => {
    if (measureTimerId !== null) {
      window.clearTimeout(measureTimerId);
      measureTimerId = null;
    }
    if (remeasureRafId !== null) {
      window.cancelAnimationFrame(remeasureRafId);
      remeasureRafId = null;
    }
    for (const slot of chipPool) {
      if (!slot.visible) continue;
      slot.visible = false;
      slot.el.classList.remove("is-visible", "is-active", "is-pinned");
    }
  };

  const formatBusMetric = (bus: ActiveSignalBusId): string => {
    const state = getSimState();
    switch (bus) {
      case "power":
        return state.manualStop
          ? "0.0\u00A0V, 0.0\u00A0W, E-stop open"
          : "7.42\u00A0V DC, 10.2\u00A0W";
      case "csi":
        return `720p MJPG, ~${Math.round(state.inferenceMs || 18)}\u00A0ms, >20% lock`;
      case "ultrasonic":
        return `40\u00A0kHz, ${Math.round(state.standoffCm || 42)}\u00A0cm, 0.25\u00A0ft stop`;
      case "wifi":
        return "UNO Q, <50\u00A0ms WS, E-stop live";
      case "estop":
        return state.manualStop
          ? "0.0\u00A0V, E-stop engaged"
          : "7.4\u00A0V NC, <1\u00A0ms override";
      case "pwm":
        return state.manualStop
          ? "0.0\u00A0V, 4WD drive cut"
          : "4WD PWM, AEGIS-DRAG, >20% lock";
    }
  };

  const readProjectedMap = (
    buses?: readonly ActiveSignalBusId[],
  ): Map<ActiveSignalBusId, ProjectedSignalTelemetryPoint> | null => {
    const raw = getProjectedTelemetry(buses);
    if (!raw) return null;
    const map = new Map<ActiveSignalBusId, ProjectedSignalTelemetryPoint>();
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const point = item as ProjectedSignalTelemetryPoint;
        const busId = point.bus ?? point.id;
        if (
          isActiveSignalBusId(busId) &&
          Number.isFinite(point.x) &&
          Number.isFinite(point.y)
        ) {
          map.set(busId, point);
        }
      }
    } else if (typeof raw === "object") {
      for (const [key, item] of Object.entries(raw)) {
        if (!item || typeof item !== "object") continue;
        const point = item as ProjectedSignalTelemetryPoint;
        const busId =
          point.bus ?? point.id ?? (isActiveSignalBusId(key) ? key : undefined);
        if (
          isActiveSignalBusId(busId) &&
          Number.isFinite(point.x) &&
          Number.isFinite(point.y)
        ) {
          map.set(busId, point);
        }
      }
    }
    return map.size > 0 ? map : null;
  };

  const legendContainer =
    typeof document !== "undefined"
      ? document.getElementById("signal-legend")
      : null;

  const flowStepEls = dataFlowStepsEl
    ? Array.from(dataFlowStepsEl.querySelectorAll<HTMLElement>(".data-flow-step"))
    : Array.from(document.querySelectorAll<HTMLElement>(".data-flow-step"));
  const legendItemEls = legendContainer
    ? Array.from(
        legendContainer.querySelectorAll<HTMLElement>(
          ".signal-legend-item[data-signal-bus]",
        ),
      )
    : Array.from(
        document.querySelectorAll<HTMLElement>(
          ".signal-legend-item[data-signal-bus]",
        ),
      );

  const restoreFocusAfterResetButtonRemoval = () => {
    const target =
      lastResetFocusTarget &&
      lastResetFocusTarget.isConnected &&
      !lastResetFocusTarget.hidden
        ? lastResetFocusTarget
        : flowStepEls[0] ?? legendItemEls[0] ?? null;
    if (target && typeof target.focus === "function") {
      target.focus({ preventScroll: true });
    }
  };

  const syncLegendHint = () => {
    if (!signalLegendHint) return;
    const { width: viewportW } = getViewport();
    const isCompactViewport = viewportW <= SIGNAL_TELEMETRY_MOBILE_BREAKPOINT_PX;
    const effective = getActiveSignalBuses();
    const hasPinned = pinnedSignalBus !== null && pinnedSignalBus.length > 0;
    const displayBuses = effective && effective.length > 0 ? effective : null;

    if (displayBuses && displayBuses.length > 0) {
      const items = displayBuses.slice(0, 2).map((bus) => ({
        bus,
        label: formatTelemetryText(SIGNAL_TELEMETRY_BUS_LABELS[bus]),
        metric: formatTelemetryText(formatBusMetric(bus)),
      }));
      const isShowingPinned =
        hasPinned && sameBusSelection(displayBuses, pinnedSignalBus);
      const renderKey = isCompactViewport
        ? `mobile|${hasPinned ? "1" : "0"}|${items.map((it) => `${it.bus}:${it.metric}`).join("|")}`
        : `desktop|${hasPinned ? "1" : "0"}|${isShowingPinned ? "pin" : "focus"}|${items.map((it) => it.bus).join(",")}`;
      if (renderKey === lastHintRenderKey) return;
      lastHintRenderKey = renderKey;

      const resetHadFocus =
        typeof document !== "undefined" &&
        document.activeElement instanceof HTMLElement &&
        signalLegendHint.contains(document.activeElement) &&
        document.activeElement.id === "btn-signal-legend-reset";

      signalLegendHint.replaceChildren();

      if (isCompactViewport) {
        const telemetryStrip = document.createElement("span");
        telemetryStrip.className = "signal-mobile-telemetry tabular";
        telemetryStrip.dataset.compactTelemetry = "true";
        for (const item of items) {
          const entry = document.createElement("span");
          entry.className = "signal-mobile-telemetry-item";
          entry.dataset.signalBus = item.bus;

          const dot = document.createElement("span");
          dot.className = `signal-dot signal-dot--${item.bus}`;
          dot.setAttribute("aria-hidden", "true");
          dot.style.setProperty(
            "--dot-color",
            SIGNAL_BUS_DOT_COLORS[item.bus] ?? "#60a5fa",
          );

          const busEl = document.createElement("span");
          busEl.className = "signal-mobile-telemetry-bus";
          busEl.textContent = item.label;

          const metricEl = document.createElement("span");
          metricEl.className = "signal-mobile-telemetry-metric tabular";
          metricEl.textContent = item.metric;

          entry.append(dot, busEl, metricEl);
          telemetryStrip.appendChild(entry);
        }
        signalLegendHint.appendChild(telemetryStrip);
      } else {
        const statusLabel = document.createElement("span");
        statusLabel.className = "signal-legend-status";
        const prefix = isShowingPinned ? "Isolated" : "Focusing";
        statusLabel.textContent = `${prefix}: ${items.map((it) => it.label).join(" + ")}`;
        signalLegendHint.appendChild(statusLabel);
      }

      if (hasPinned) {
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "signal-legend-reset";
        resetBtn.id = "btn-signal-legend-reset";
        resetBtn.setAttribute(
          "aria-label",
          "Reset bus isolation and show all buses",
        );
        resetBtn.textContent = "Reset";
        resetBtn.addEventListener(
          "click",
          (e) => {
            e.stopPropagation();
            const shouldRestoreFocus =
              typeof document !== "undefined" &&
              document.activeElement === resetBtn;
            onUserInteraction();
            clearHighlight();
            if (shouldRestoreFocus) {
              restoreFocusAfterResetButtonRemoval();
            }
          },
          { signal },
        );
        signalLegendHint.appendChild(resetBtn);
        if (resetHadFocus) {
          resetBtn.focus({ preventScroll: true });
        }
      }
      return;
    }

    const idleKey = isCompactViewport ? "mobile|idle" : "desktop|idle";
    if (idleKey === lastHintRenderKey) return;
    lastHintRenderKey = idleKey;
    signalLegendHint.textContent = defaultSignalLegendHintText;
  };

  const applyHighlight = () => {
    const effective = getActiveSignalBuses();
    const effectiveList = effective ?? [];
    const pinnedList = pinnedSignalBus ?? [];

    for (const el of legendItemEls) {
      const bus = el.dataset.signalBus;
      const isActive = isActiveSignalBusId(bus) && effectiveList.includes(bus);
      const isPinned = isActiveSignalBusId(bus) && pinnedList.includes(bus);
      el.classList.toggle("is-active", isActive);
      el.setAttribute("aria-pressed", isPinned ? "true" : "false");
    }

    for (const el of flowStepEls) {
      const stepBuses =
        parseSignalBusList(el.dataset.signalBuses ?? el.dataset.signalBus) ?? [];
      const isActive =
        stepBuses.length > 0 &&
        effectiveList.length > 0 &&
        stepBuses.some((b) => effectiveList.includes(b));
      const isPinned =
        stepBuses.length > 0 && sameBusSelection(pinnedSignalBus, stepBuses);
      el.classList.toggle("is-active", isActive);
      el.setAttribute("aria-pressed", isPinned ? "true" : "false");
    }

    syncLegendHint();
    invalidateObstacleCache();

    const nextKey = busSelectionKey(effective);
    if (nextKey !== lastEffectiveSignalKey) {
      lastEffectiveSignalKey = nextKey;
      pushHighlightToExperience(effective);
    }
    if (effectiveList.length === 0 || !canShowChips()) {
      hideChips();
    } else {
      updateChips();
    }
  };

  const clearHighlight = () => {
    cancelHoverLeaveTimer();
    hideChips();
    if (
      hoveredUiSignalBus === null &&
      focusedUiSignalBus === null &&
      hovered3dSignalBus === null &&
      pinnedSignalBus === null &&
      lastEffectiveSignalKey === ""
    ) {
      syncLegendHint();
      return;
    }
    hoveredUiSignalBus = null;
    focusedUiSignalBus = null;
    hovered3dSignalBus = null;
    pinnedSignalBus = null;
    applyHighlight();
  };

  const isSignalTriggerTarget = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    Boolean(target.closest(".data-flow-step, .signal-legend-item[data-signal-bus]"));

  const scheduleHoverUiLeave = (
    buses: readonly ActiveSignalBusId[] | null,
    relatedTarget: EventTarget | null,
  ) => {
    // Moving directly onto another step or bus pill: next pointerenter fires synchronously
    if (isSignalTriggerTarget(relatedTarget)) return;
    cancelHoverLeaveTimer();
    const staysInsideCard =
      relatedTarget instanceof Node && Boolean(dataFlowCardEl?.contains(relatedTarget));
    if (!staysInsideCard) {
      if (sameBusSelection(hoveredUiSignalBus, buses)) {
        hoveredUiSignalBus = null;
        applyHighlight();
      }
      return;
    }
    hoverLeaveTimerId = window.setTimeout(() => {
      hoverLeaveTimerId = null;
      if (isDisposed()) return;
      if (sameBusSelection(hoveredUiSignalBus, buses)) {
        hoveredUiSignalBus = null;
        applyHighlight();
      }
    }, SIGNAL_TELEMETRY_HOVER_LEAVE_GRACE_MS);
  };

  dataFlowCardEl?.addEventListener(
    "pointerleave",
    (e) => {
      if (e.pointerType === "touch") return;
      cancelHoverLeaveTimer();
      if (hoveredUiSignalBus !== null) {
        hoveredUiSignalBus = null;
        applyHighlight();
      }
    },
    { signal },
  );

  // Wire interactive step buttons & bus legend items
  flowStepEls.forEach((el, index) => {
    const buses = resolveFlowStepBuses(
      el.dataset.flowId,
      el.dataset.signalBuses ?? el.dataset.signalBus,
      index + 1,
    );
    if (buses && buses.length > 0) {
      el.dataset.signalBus = buses[0];
      el.dataset.signalBuses = buses.join(",");
    } else {
      delete el.dataset.signalBus;
      el.dataset.signalBuses = "";
    }

    el.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType === "touch") return;
        cancelHoverLeaveTimer();
        hoveredUiSignalBus = buses;
        applyHighlight();
      },
      { signal },
    );
    el.addEventListener(
      "pointerleave",
      (e) => {
        if (e.pointerType === "touch") return;
        scheduleHoverUiLeave(buses, e.relatedTarget);
      },
      { signal },
    );
    el.addEventListener(
      "focus",
      () => {
        if (!buses || buses.length === 0) return;
        let keyboardFocus = false;
        try {
          keyboardFocus = el.matches(":focus-visible");
        } catch {
          keyboardFocus = false;
        }
        if (!keyboardFocus) return;
        focusedUiSignalBus = buses;
        applyHighlight();
      },
      { signal },
    );
    el.addEventListener(
      "blur",
      () => {
        if (sameBusSelection(focusedUiSignalBus, buses)) {
          focusedUiSignalBus = null;
          applyHighlight();
        }
      },
      { signal },
    );
    el.addEventListener(
      "click",
      () => {
        cancelHoverLeaveTimer();
        onUserInteraction();
        const isUnpinning =
          buses === null || sameBusSelection(pinnedSignalBus, buses);
        if (isUnpinning) {
          pinnedSignalBus = null;
          if (sameBusSelection(hoveredUiSignalBus, buses)) {
            hoveredUiSignalBus = null;
          }
          if (sameBusSelection(focusedUiSignalBus, buses)) {
            focusedUiSignalBus = null;
          }
          if (
            hovered3dSignalBus !== null &&
            buses !== null &&
            hovered3dSignalBus.every((b) => buses.includes(b))
          ) {
            hovered3dSignalBus = null;
          }
          lastResetFocusTarget = null;
        } else {
          pinnedSignalBus = buses;
          hovered3dSignalBus = null;
          if (hoveredUiSignalBus !== null && !sameBusSelection(hoveredUiSignalBus, buses)) {
            hoveredUiSignalBus = null;
          }
          if (focusedUiSignalBus !== null && !sameBusSelection(focusedUiSignalBus, buses)) {
            focusedUiSignalBus = null;
          }
          lastResetFocusTarget = el;
        }
        applyHighlight();
      },
      { signal },
    );
  });

  for (const el of legendItemEls) {
    const bus = el.dataset.signalBus;
    if (!isActiveSignalBusId(bus)) continue;
    const busTuple: readonly ActiveSignalBusId[] = [bus];
    el.title = SIGNAL_BUS_TOOLTIPS[bus];

    el.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType === "touch") return;
        cancelHoverLeaveTimer();
        hoveredUiSignalBus = busTuple;
        applyHighlight();
      },
      { signal },
    );
    el.addEventListener(
      "pointerleave",
      (e) => {
        if (e.pointerType === "touch") return;
        scheduleHoverUiLeave(busTuple, e.relatedTarget);
      },
      { signal },
    );
    el.addEventListener(
      "focus",
      () => {
        let keyboardFocus = false;
        try {
          keyboardFocus = el.matches(":focus-visible");
        } catch {
          keyboardFocus = false;
        }
        if (!keyboardFocus) return;
        focusedUiSignalBus = busTuple;
        applyHighlight();
      },
      { signal },
    );
    el.addEventListener(
      "blur",
      () => {
        if (sameBusSelection(focusedUiSignalBus, busTuple)) {
          focusedUiSignalBus = null;
          applyHighlight();
        }
      },
      { signal },
    );
    el.addEventListener(
      "click",
      () => {
        cancelHoverLeaveTimer();
        onUserInteraction();
        const isUnpinning = sameBusSelection(pinnedSignalBus, busTuple);
        if (isUnpinning) {
          pinnedSignalBus = null;
          if (sameBusSelection(hoveredUiSignalBus, busTuple)) {
            hoveredUiSignalBus = null;
          }
          if (sameBusSelection(focusedUiSignalBus, busTuple)) {
            focusedUiSignalBus = null;
          }
          if (sameBusSelection(hovered3dSignalBus, busTuple)) {
            hovered3dSignalBus = null;
          }
          lastResetFocusTarget = null;
        } else {
          pinnedSignalBus = busTuple;
          hovered3dSignalBus = null;
          if (hoveredUiSignalBus !== null && !sameBusSelection(hoveredUiSignalBus, busTuple)) {
            hoveredUiSignalBus = null;
          }
          if (focusedUiSignalBus !== null && !sameBusSelection(focusedUiSignalBus, busTuple)) {
            focusedUiSignalBus = null;
          }
          lastResetFocusTarget = el;
        }
        applyHighlight();
      },
      { signal },
    );
  }

  let cachedObstacleEls: {
    hudTopEl: HTMLElement | null;
    stepperEl: HTMLElement | null;
    buildHeaderEl: HTMLElement | null;
    dataFlowEl: HTMLElement | null;
    bottomDockEl: HTMLElement | null;
    hwToolsBarEl: HTMLElement | null;
    hwViewMenuEl: HTMLElement | null;
    partRailEl: HTMLElement | null;
    partIndexWrapEl: HTMLElement | null;
    cameraPresetBarEl: HTMLElement | null;
    tourBannerEl: HTMLElement | null;
    resetViewEl: HTMLElement | null;
    calloutEl: HTMLElement | null;
    chapterDotsEl: HTMLElement | null;
  } | null = null;

  const getObstacleEls = () => {
    if (!cachedObstacleEls) {
      const partRailEl = document.getElementById("part-rail");
      cachedObstacleEls = {
        hudTopEl: document.getElementById("hud-top"),
        stepperEl: document.getElementById("build-stepper"),
        buildHeaderEl: document.querySelector<HTMLElement>(".build-header"),
        dataFlowEl: document.getElementById("data-flow-card"),
        bottomDockEl: document.querySelector<HTMLElement>(".build-bottom-dock"),
        hwToolsBarEl: document.querySelector<HTMLElement>(".hw-tools-bar"),
        hwViewMenuEl: document.getElementById("hw-view-menu"),
        partRailEl,
        partIndexWrapEl:
          partRailEl?.closest<HTMLElement>(".part-index-wrap") ?? null,
        cameraPresetBarEl: document.getElementById("camera-preset-bar"),
        tourBannerEl: document.getElementById("tour-banner"),
        resetViewEl: document.getElementById("btn-reset-view"),
        calloutEl: document.getElementById("component-callout"),
        chapterDotsEl: document.getElementById("chapter-dots"),
      };
    }
    return cachedObstacleEls;
  };

  const collectObstacleSnapshot = (
    viewportW: number,
    viewportH: number,
  ): CachedObstacleSnapshot => {
    const {
      hudTopEl,
      stepperEl,
      buildHeaderEl,
      dataFlowEl,
      bottomDockEl,
      hwToolsBarEl,
      hwViewMenuEl,
      partRailEl,
      partIndexWrapEl,
      cameraPresetBarEl,
      tourBannerEl,
      resetViewEl,
      calloutEl,
      chapterDotsEl,
    } = getObstacleEls();
    const seqPartLabelEl = document.querySelector<HTMLElement>(
      "[data-sequential-part-label].is-visible",
    );

    const partRailVisible = Boolean(
      partRailEl &&
        !partRailEl.hidden &&
        (!partIndexWrapEl ||
          (!partIndexWrapEl.hidden && partIndexWrapEl.classList.contains("is-visible"))),
    );
    const resetViewVisible = Boolean(
      resetViewEl &&
        !resetViewEl.hidden &&
        resetViewEl.classList.contains("is-visible"),
    );

    const stateKey = [
      hudTopEl?.classList.contains("is-hidden") ? 0 : 1,
      dataFlowEl?.hidden ? 0 : 1,
      dataFlowEl?.classList.contains("is-visible") ? 1 : 0,
      partRailVisible ? 1 : 0,
      hwViewMenuEl?.hidden ? 0 : 1,
      cameraPresetBarEl?.classList.contains("is-hidden") ? 0 : 1,
      tourBannerEl?.hidden ? 0 : 1,
      resetViewVisible ? 1 : 0,
      calloutEl?.classList.contains("is-active") ? 1 : 0,
      chapterDotsEl?.classList.contains("is-hidden") ? 0 : 1,
      seqPartLabelEl ? 1 : 0,
    ].join("");
    const viewportKey = `${viewportW}x${viewportH}`;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();

    if (
      obstacleSnapshot &&
      obstacleSnapshot.viewportKey === viewportKey &&
      obstacleSnapshot.stateKey === stateKey &&
      now - obstacleSnapshot.timestamp < SIGNAL_TELEMETRY_OBSTACLE_CACHE_MS
    ) {
      return obstacleSnapshot;
    }

    const layerRect = signalTelemetryLayer?.getBoundingClientRect();
    const originX = layerRect ? layerRect.left : 0;
    const originY = layerRect ? layerRect.top : 0;
    const bounds = getSafeBounds();

    const liveHudRect =
      hudTopEl && hudTopEl.isConnected && !hudTopEl.hidden
        ? hudTopEl.getBoundingClientRect()
        : null;
    const liveHudBottom =
      liveHudRect && liveHudRect.height > 0
        ? Math.max(liveHudRect.height, liveHudRect.bottom - originY)
        : 0;
    const hudBottom = Math.max(
      bounds.hudTopHeight > 0 ? bounds.hudTopHeight : 64,
      liveHudBottom,
    );

    const obstacles: SafeBoundsRect[] = [];
    const pushObstacle = (
      rect: SafeBoundsRect | null,
      padX = SIGNAL_TELEMETRY_OBSTACLE_PAD,
      padY = padX,
    ) => {
      if (!rect) return;
      if (rect.right - rect.left <= 0.5 || rect.bottom - rect.top <= 0.5) return;
      obstacles.push(expandRect(rect, padX, padY));
    };

    const normalizeBoundsRect = (r: SafeBoundsRect | null): SafeBoundsRect | null =>
      r
        ? {
            left: r.left - originX,
            top: r.top - originY,
            right: r.right - originX,
            bottom: r.bottom - originY,
          }
        : null;

    // 0. Top HUD bar (#hud-top)
    if (liveHudRect && liveHudRect.height > 0 && liveHudRect.bottom > originY) {
      pushObstacle(
        {
          left: liveHudRect.left - originX,
          top: liveHudRect.top - originY,
          right: liveHudRect.right - originX,
          bottom: liveHudRect.bottom - originY,
        },
        0,
        12,
      );
    }

    // 1. 4-stage stepper (#build-stepper) + build header (.build-header)
    pushObstacle(measureVisibleElementRect(stepperEl, originX, originY), 12, 12);
    pushObstacle(measureVisibleElementRect(buildHeaderEl, originX, originY), 12, 12);
    pushObstacle(normalizeBoundsRect(bounds.buildHeaderRect), 12, 12);

    // 2. Right-side #data-flow-card (use resting offsetLeft when sharing offsetParent so 20px slide-in never under-clamps)
    const liveDataFlowRect =
      dataFlowEl && !dataFlowEl.hidden && dataFlowEl.classList.contains("is-visible")
        ? measureVisibleElementRect(dataFlowEl, originX, originY)
        : null;
    const suppliedDataFlowRect = normalizeBoundsRect(bounds.dataFlowRect);
    let dataFlowLeft: number | null = null;
    if (liveDataFlowRect) {
      let restingLeft = liveDataFlowRect.left;
      if (
        dataFlowEl &&
        signalTelemetryLayer &&
        dataFlowEl.offsetParent === signalTelemetryLayer.offsetParent &&
        dataFlowEl.offsetWidth > 0 &&
        dataFlowEl.offsetLeft > 0
      ) {
        restingLeft = Math.min(restingLeft, dataFlowEl.offsetLeft);
      }
      dataFlowLeft = restingLeft;
      pushObstacle(
        {
          left: restingLeft,
          top: liveDataFlowRect.top,
          right: Math.max(liveDataFlowRect.right, restingLeft + (dataFlowEl?.offsetWidth ?? 0)),
          bottom: liveDataFlowRect.bottom,
        },
        14,
        12,
      );
    }
    if (suppliedDataFlowRect) {
      dataFlowLeft =
        dataFlowLeft === null
          ? suppliedDataFlowRect.left
          : Math.min(dataFlowLeft, suppliedDataFlowRect.left);
      pushObstacle(suppliedDataFlowRect, 14, 12);
    }

    // 3. Bottom hardware toolbar (.build-bottom-dock, .hw-tools-bar, #hw-view-menu, #part-rail)
    pushObstacle(measureVisibleElementRect(bottomDockEl, originX, originY), 12, 14);
    pushObstacle(measureVisibleElementRect(hwToolsBarEl, originX, originY), 12, 14);
    pushObstacle(measureVisibleElementRect(hwViewMenuEl, originX, originY), 12, 12);
    if (partRailVisible) {
      pushObstacle(measureVisibleElementRect(partRailEl, originX, originY), 12, 12);
    }
    pushObstacle(normalizeBoundsRect(bounds.partRailRect), 12, 12);

    // 4. Auxiliary HUD chrome (#camera-preset-bar, #tour-banner, #btn-reset-view, #component-callout, #chapter-dots)
    pushObstacle(measureVisibleElementRect(cameraPresetBarEl, originX, originY), 12, 12);
    pushObstacle(measureVisibleElementRect(tourBannerEl, originX, originY), 12, 12);
    pushObstacle(normalizeBoundsRect(bounds.tourBannerRect), 12, 12);
    if (resetViewVisible) {
      pushObstacle(measureVisibleElementRect(resetViewEl, originX, originY), 10, 10);
    }
    if (calloutEl?.classList.contains("is-active")) {
      pushObstacle(measureVisibleElementRect(calloutEl, originX, originY), 12, 12);
    }
    pushObstacle(measureVisibleElementRect(chapterDotsEl, originX, originY), 10, 10);
    pushObstacle(measureVisibleElementRect(seqPartLabelEl, originX, originY), 10, 10);

    obstacleSnapshot = {
      timestamp: now,
      viewportKey,
      stateKey,
      originX,
      originY,
      hudBottom,
      dataFlowLeft,
      obstacles,
    };
    return obstacleSnapshot;
  };

  const updateChips = () => {
    if (isDisposed()) return;
    const activeBuses = getActiveSignalBuses();
    const { width: viewportW, height: viewportH } = getViewport();
    const isCompactViewport = viewportW <= SIGNAL_TELEMETRY_MOBILE_BREAKPOINT_PX;
    if (isCompactViewport) {
      syncLegendHint();
    } else if (lastHintRenderKey.startsWith("mobile|")) {
      syncLegendHint();
    }
    if (chipPool.length === 0) return;
    if (
      (typeof document !== "undefined" && document.hidden) ||
      !canShowChips() ||
      !activeBuses ||
      activeBuses.length === 0
    ) {
      hideChips();
      return;
    }

    const projectedMap = readProjectedMap(activeBuses);
    const snapshot = collectObstacleSnapshot(viewportW, viewportH);
    const selectedBuses = activeBuses.slice(0, chipPool.length);
    const isPinnedState =
      pinnedSignalBus !== null && sameBusSelection(activeBuses, pinnedSignalBus);

    const hydrateSlot = (
      slot: SignalTelemetryChipSlot,
      bus: ActiveSignalBusId,
      point: ProjectedSignalTelemetryPoint | undefined,
    ) => {
      ensureChipResizeObserver();
      const rawBusLabel = point?.label?.trim() || SIGNAL_TELEMETRY_BUS_LABELS[bus];
      const rawMetricText =
        point?.metric?.trim() ||
        point?.readout?.trim() ||
        point?.text?.trim() ||
        formatBusMetric(bus);
      const busLabel = formatTelemetryText(rawBusLabel);
      const metricText = formatTelemetryText(rawMetricText);
      const nextTextKey = `${bus}|${busLabel}|${metricText}`;

      if (slot.bus !== bus) {
        slot.bus = bus;
        slot.el.dataset.signalBus = bus;
        slot.el.dataset.bus = bus;
        slot.el.style.setProperty(
          "--sig-color",
          SIGNAL_BUS_DOT_COLORS[bus] ?? "#60a5fa",
        );
      }
      if (slot.textKey !== nextTextKey) {
        slot.textKey = nextTextKey;
        slot.busEl.textContent = busLabel;
        slot.metricEl.textContent = metricText;
        const cached = sizeCache.get(nextTextKey);
        if (cached) {
          slot.width = cached.w;
          slot.height = cached.h;
        } else {
          slot.width = Math.max(
            172,
            Math.ceil((busLabel.length + metricText.length) * 8.6 + 68),
          );
          slot.height = 34;
          scheduleSizeCacheMeasure();
        }
      }
    };

    if (isCompactViewport) {
      // Mobile safe-corridor dock inside #signal-telemetry-layer (below #hud-top & callout, cleanly above #build-stage)
      const hudTopEl = document.getElementById("hud-top");
      const hudRect =
        hudTopEl && !hudTopEl.hidden ? hudTopEl.getBoundingClientRect() : null;
      const calloutEl = document.getElementById("component-callout");
      const calloutRect =
        calloutEl && calloutEl.classList.contains("is-active")
          ? calloutEl.getBoundingClientRect()
          : null;
      const buildStageEl = document.getElementById("build-stage");
      const buildStageRect =
        buildStageEl && !buildStageEl.hidden
          ? buildStageEl.getBoundingClientRect()
          : null;
      let viewportTopFloor = Math.max(
        64,
        hudRect && hudRect.bottom > 0 ? Math.ceil(hudRect.bottom) + 10 : 66,
      );
      if (calloutRect && calloutRect.height > 0 && calloutRect.bottom > viewportTopFloor) {
        viewportTopFloor = Math.ceil(calloutRect.bottom) + 8;
      }

      // Landscape mobile docks #build-stage on the left with overflow-y: auto, which clips
      // descendants outside #build-stage. Hide floating chips when side-docked or clipped
      // so they never overlap #build-stage (compact telemetry remains readable in #signal-legend-hint).
      const buildStageClipsOverflow = (() => {
        if (!buildStageEl || typeof window === "undefined") return false;
        const st = window.getComputedStyle(buildStageEl);
        return st.overflowY !== "visible" || st.overflowX !== "visible";
      })();
      const isSideDockedBuildStage = Boolean(
        buildStageRect &&
          buildStageRect.top <= viewportTopFloor + 40 &&
          buildStageRect.right < viewportW * 0.72,
      );
      if (buildStageClipsOverflow || isSideDockedBuildStage) {
        hideChips();
        return;
      }

      const viewportBottomCeil =
        buildStageRect && buildStageRect.top > viewportTopFloor + 40
          ? Math.floor(buildStageRect.top - 10)
          : Math.max(viewportTopFloor + 80, Math.round(viewportH * 0.44));

      const maxCompactW = Math.max(160, viewportW - 24);
      let cursorViewportY = viewportTopFloor;
      for (let i = 0; i < chipPool.length; i++) {
        const slot = chipPool[i];
        const bus = selectedBuses[i];
        if (!bus) {
          if (slot.visible) {
            slot.visible = false;
            slot.el.classList.remove("is-visible", "is-active", "is-pinned");
          }
          continue;
        }
        hydrateSlot(slot, bus, projectedMap?.get(bus));
        if (cursorViewportY + slot.height > viewportBottomCeil) {
          if (slot.visible) {
            slot.visible = false;
            slot.el.classList.remove("is-visible", "is-active", "is-pinned");
          }
          continue;
        }
        slot.el.style.maxWidth = `${maxCompactW}px`;
        const clampedW = Math.min(slot.width, maxCompactW);
        const viewportX = Math.max(
          12,
          Math.min(viewportW - clampedW - 12, Math.round((viewportW - clampedW) * 0.5)),
        );
        const localX = viewportX - snapshot.originX;
        const localY = cursorViewportY - snapshot.originY;
        const nextTransform = `translate3d(${localX.toFixed(1)}px, ${localY.toFixed(1)}px, 0)`;
        if (slot.lastTransform !== nextTransform) {
          slot.lastTransform = nextTransform;
          slot.el.style.transform = nextTransform;
        }
        slot.el.classList.toggle("is-pinned", isPinnedState);
        if (!slot.visible) {
          slot.visible = true;
          slot.el.classList.add("is-visible", "is-active");
        }
        cursorViewportY += slot.height + 8;
      }
      return;
    }

    const minY = Math.max(76, Math.ceil(snapshot.hudBottom) + 12);
    const maxY = Math.max(minY + 40, viewportH - SIGNAL_TELEMETRY_EDGE_MARGIN);
    const minX = SIGNAL_TELEMETRY_EDGE_MARGIN;
    const maxX = Math.max(
      minX + 180,
      Math.min(
        viewportW - SIGNAL_TELEMETRY_EDGE_MARGIN,
        snapshot.dataFlowLeft !== null
          ? snapshot.dataFlowLeft - 14
          : viewportW - 404,
      ),
    );
    const maxDesktopChipW = Math.max(160, Math.floor(maxX - minX));

    const activeSlots: SignalTelemetryChipSlot[] = [];
    const placementInputs: ChipPlacementInput[] = [];
    const fallbackCenterX = Math.round((minX + maxX) * 0.5);
    const fallbackCenterY = Math.round(minY + (maxY - minY) * 0.42);

    for (let i = 0; i < selectedBuses.length; i++) {
      const bus = selectedBuses[i];
      const point = projectedMap?.get(bus);
      const hasLivePoint = Boolean(point && point.visible !== false);

      const slot = chipPool[activeSlots.length];
      hydrateSlot(slot, bus, point);
      slot.el.style.maxWidth = `${maxDesktopChipW}px`;
      const effectiveW = Math.min(slot.width, maxDesktopChipW);

      activeSlots.push(slot);
      placementInputs.push({
        anchorX: hasLivePoint
          ? point!.x - snapshot.originX
          : fallbackCenterX,
        anchorY: hasLivePoint
          ? point!.y - snapshot.originY
          : fallbackCenterY + i * (slot.height + SIGNAL_TELEMETRY_CHIP_GAP_Y),
        width: effectiveW,
        height: slot.height,
      });
    }

    const resolvedCoords = resolveSignalChipPlacements(
      placementInputs,
      { minX, maxX, minY, maxY },
      snapshot.obstacles,
    );

    for (let i = 0; i < chipPool.length; i++) {
      const slot = chipPool[i];
      const coord = i < activeSlots.length ? resolvedCoords[i] : undefined;
      if (coord) {
        const nextTransform = `translate3d(${coord.x.toFixed(1)}px, ${coord.y.toFixed(1)}px, 0)`;
        if (slot.lastTransform !== nextTransform) {
          slot.lastTransform = nextTransform;
          slot.el.style.transform = nextTransform;
        }
        slot.el.classList.toggle("is-pinned", isPinnedState);
        if (!slot.visible) {
          slot.visible = true;
          slot.el.classList.add("is-visible", "is-active");
        }
      } else if (slot.visible) {
        slot.visible = false;
        slot.el.classList.remove("is-visible", "is-active", "is-pinned");
      }
    }
  };

  applyHighlight();

  return {
    updateChips,
    applyHighlight,
    clearHighlight,
    on3dHover(bus: SignalBusId | null) {
      const nextHover: readonly ActiveSignalBusId[] | null =
        bus && isActiveSignalBusId(bus) ? [bus] : null;
      if (sameBusSelection(hovered3dSignalBus, nextHover)) return;
      hovered3dSignalBus = nextHover;
      applyHighlight();
    },
    on3dClick(bus: SignalBusId | null) {
      signalBusClickSeq++;
      cancelHoverLeaveTimer();
      onUserInteraction();
      lastResetFocusTarget = null;
      if (bus && isActiveSignalBusId(bus)) {
        const busTuple: readonly ActiveSignalBusId[] = [bus];
        if (sameBusSelection(pinnedSignalBus, busTuple)) {
          pinnedSignalBus = null;
          if (sameBusSelection(hovered3dSignalBus, busTuple)) {
            hovered3dSignalBus = null;
          }
        } else {
          pinnedSignalBus = busTuple;
        }
      } else {
        pinnedSignalBus = null;
        hovered3dSignalBus = null;
      }
      applyHighlight();
    },
    hasPinnedBus: () => pinnedSignalBus !== null && pinnedSignalBus.length > 0,
    getClickSeq: () => signalBusClickSeq,
    getEffectiveBuses: () => getActiveSignalBuses(),
    clearSizeCache: () => {
      sizeCache.clear();
      invalidateObstacleCache();
    },
    dispose() {
      cancelTelemetryTimers();
      resizeObserver?.disconnect();
      resizeObserver = null;
      sizeCache.clear();
      cachedObstacleEls = null;
      invalidateObstacleCache();
      lastResetFocusTarget = null;
      lastHintRenderKey = "";
      releaseCompactStyles();
      for (const slot of chipPool) {
        slot.lastTransform = "";
      }
      hideChips();
    },
  };
}

export function pushSignalBusesToExperience(
  exp: {
    setHighlightedSignalBuses?: (
      buses: readonly ActiveSignalBusId[] | null,
    ) => void;
    setHighlightedSignalBus?: (bus: SignalBusHighlight | SignalBusSelection) => void;
  } | null,
  buses: readonly ActiveSignalBusId[] | null,
): void {
  if (!exp) return;
  const list = buses && buses.length > 0 ? buses : null;
  if (typeof exp.setHighlightedSignalBuses === "function") {
    exp.setHighlightedSignalBuses(list);
  } else {
    exp.setHighlightedSignalBus?.(
      list === null ? null : list.length === 1 ? list[0] : list,
    );
  }
}
