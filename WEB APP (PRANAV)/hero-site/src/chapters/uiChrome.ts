import gsap from "gsap";
import { ROBOT_COMPONENTS, type RobotComponentMeta } from "../data/components";
import type { BuildSubStage, ScrollChapter } from "../scene/PyroBotExperience";

/** Unified 1650vh scroll-stage timeline ratios (scroll progress 0..1 across .scroll-spacer). */
export const TIMELINE_TRACK_VH = 1650;

export const BUILD_STAGE_SCROLL_RATIOS: Readonly<Record<BuildSubStage, number>> = {
  assembled: 0.19,
  disassemble: 0.34,
  "data-flow": 0.49,
  reassemble: 0.58,
};

export const CHAPTER_RAIL_MARKER_RATIOS: Readonly<Record<ScrollChapter, number>> = {
  "meet-pyro": 0.0,
  "what-is-pyro": 0.1,
  "how-built": 0.19,
  "in-action": 0.69,
  "why-pyro": 0.95,
};

export const SEQUENTIAL_DISASSEMBLY_WINDOW = {
  start: 0.21,
  end: 0.45,
  reassembleStart: 0.53,
} as const;

export function resolveBuildStageScrollRatio(stage: BuildSubStage): number {
  return BUILD_STAGE_SCROLL_RATIOS[stage];
}

export function resolveChapterScrollRatio(chapter: ScrollChapter): number {
  return CHAPTER_RAIL_MARKER_RATIOS[chapter];
}

interface SequentialPartEntry {
  readonly index: number;
  readonly total: number;
  readonly meta: RobotComponentMeta;
}

// Deterministic 1..14 sequential disassembly order matching motionSystem.ts stagger[1]
const SEQUENTIAL_DISASSEMBLY_PARTS: readonly SequentialPartEntry[] = [
  ...ROBOT_COMPONENTS,
]
  .sort((a, b) => a.stagger[1] - b.stagger[1])
  .map((meta, idx, all) => ({
    index: idx + 1,
    total: all.length,
    meta,
  }));

const SEQUENTIAL_PART_BY_ID = new Map<string, SequentialPartEntry>(
  SEQUENTIAL_DISASSEMBLY_PARTS.map((entry) => [entry.meta.id, entry]),
);

const SEQUENTIAL_PART_BY_NAME = new Map<string, SequentialPartEntry>();
for (const entry of SEQUENTIAL_DISASSEMBLY_PARTS) {
  SEQUENTIAL_PART_BY_NAME.set(entry.meta.name.trim().toLowerCase(), entry);
  SEQUENTIAL_PART_BY_NAME.set(entry.meta.shortLabel.trim().toLowerCase(), entry);
}

const SEQUENTIAL_PART_LABEL_SELECTOR =
  "[data-sequential-part-label], .motion-part-label, .build-part-label, .part-label-card";

function resolveSequentialPartEntry(card: HTMLElement): SequentialPartEntry | null {
  const byId = card.dataset.componentId?.trim();
  if (byId) {
    const match = SEQUENTIAL_PART_BY_ID.get(byId);
    if (match) return match;
  }
  const nameEl = card.querySelector<HTMLElement>("[data-part-name], .part-label-name");
  const rawName = nameEl?.textContent?.trim().toLowerCase();
  if (rawName) {
    const match = SEQUENTIAL_PART_BY_NAME.get(rawName);
    if (match) return match;
  }
  return null;
}

const DRAG_HINT_STORAGE_KEY = "pyro-drag-hint-seen";

// Desktop header auto-hide/reveal hysteresis aligned with motionBridge so
// Lenis inertia deceleration and trackpad bounce never flicker #hud-top,
// while cleanly tucking over #build-log and #site-footer (SPEC §3.4 & §4.5).
const HEADER_FOOTER_HIDE_ACCUM_PX = 36;
const HEADER_FOOTER_REVEAL_ACCUM_PX = 20;
const HEADER_JUMP_THRESHOLD_PX = 48;
const HEADER_SCROLL_DEADBAND_PX = 2;
const HEADER_TOGGLE_COOLDOWN_MS = 240;
const HEADER_FLOW_OVERLAP_MARGIN_PX = 56;
const HEADER_TOP_REVEAL_Y_PX = 140;

export interface UIChromeOptions {
  signal: AbortSignal;
  canvasMount: HTMLElement | null;
  shortcutsModal: HTMLElement | null;
  prefersReducedMotion: () => boolean;
  onNavigateChapter: (chapter: ScrollChapter) => void;
  onNavigateBuildStage?: (stage: BuildSubStage, scrollRatio: number) => void;
  onMobileNavStateChange: (open: boolean) => void;
  onOpenKitchenDemo?: () => void;
}

export interface UIChromeController {
  isNavMoreOpen: () => boolean;
  closeNavMore: (restoreFocus?: boolean) => void;
  isViewMenuOpen: () => boolean;
  closeViewMenu: (restoreFocus?: boolean) => void;
  isMobileNavOpen: () => boolean;
  closeMobileNav: (restoreFocus?: boolean) => void;
  closeAllMenus: () => void;
  syncViewMenuActiveCount: (activeCount: number) => void;
  syncTimelineProgress: (
    scrollProgress: number,
    activeStage?: BuildSubStage | null,
  ) => void;
  dispose: () => void;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const MOBILE_BREAKPOINT_PX = 960;
const UI_CHROME_STYLE_ID = "pyro-ui-chrome-styles";

// Audited dynamic stylesheet: strictly CSS custom properties (zero hardcoded hex colors,
// zero glows, zero gradients, >= 13px --text-floor, and !important strictly on [hidden]).
const UI_CHROME_STYLES = [
  ".chrome-state-badge{margin-left:auto;display:inline-flex;align-items:center;justify-content:center;min-width:2.125rem;padding:2px 7px;border-radius:var(--radius-chip);border:1px solid var(--line);background-color:color-mix(in srgb,var(--ink) 4%,transparent);color:var(--ink-muted);font-size:var(--text-floor);font-weight:500;font-variant-numeric:tabular-nums;line-height:1.25;white-space:nowrap;flex-shrink:0;transition:background-color 160ms var(--ease-out-expo),border-color 160ms var(--ease-out-expo),color 160ms var(--ease-out-expo)}",
  ".chrome-state-badge[data-state='on']{background-color:color-mix(in srgb,var(--ink) 12%,transparent);border-color:var(--line-strong);color:var(--ink)}",
  ".hw-view-option .chrome-state-badge+kbd,.nav-popover-item .chrome-state-badge+.nav-popover-kbd{margin-left:0}",
  "#btn-view-menu .hw-view-count:not(:empty):not([hidden]){display:inline-flex;align-items:center;justify-content:center;min-width:1.25rem;height:1.25rem;padding:0 5px;border-radius:var(--radius-chip);border:1px solid var(--line-strong);background-color:color-mix(in srgb,var(--ink) 12%,transparent);color:var(--ink);font-size:var(--text-floor);font-weight:600;font-variant-numeric:tabular-nums;line-height:1;opacity:1}",
  "#btn-view-menu.has-active-views{border-color:var(--line-strong);color:var(--ink)}",
  ":is(#btn-nav-more,#btn-view-menu,#btn-mobile-menu,#btn-mobile-nav-close,.nav-popover-item,.hw-view-option,.mobile-nav-link,.build-log-plate-trigger,.build-log-detail-tab,.build-log-detail-btn){touch-action:manipulation}",
  ":is(#btn-nav-more,#btn-view-menu,#btn-mobile-menu,#btn-mobile-nav-close,.nav-popover-item,.hw-view-option):active{transform:scale(.975)}",
  ".mobile-nav-link:active{transform:translate3d(2px,0,0)}",
  ".hero-prototype-mark.is-tooltip-open .hero-prototype-tooltip{visibility:visible;opacity:1;transform:translate3d(0,0,0);transition:opacity 220ms var(--ease-out-expo),transform 220ms var(--ease-out-expo),visibility 0s linear 0s}",
  "@media (max-width:960px) and (min-height:521px){#hero-prototype-mark.is-tooltip-open .hero-prototype-tooltip{transform:translate3d(-50%,0,0)}}",
  ".hero-prototype-mark.is-tooltip-dismissed:is(:hover,:focus-visible,:focus-within,.is-tooltip-open) .hero-prototype-tooltip{visibility:hidden;opacity:0}",
  ".build-log-entry[data-plate-enhanced='true']{transition:border-color 180ms var(--ease-out-expo),background-color 180ms var(--ease-out-expo)}",
  ".build-log-entry[data-plate-enhanced='true']:is(:hover,:focus-within){border-color:var(--line-strong)}",
  ".build-log-entry[data-plate-enhanced='true']:is(:hover,:focus-within) .build-log-blueprint{opacity:.96}",
  ".build-log-entry[data-plate-enhanced='true']:is(:hover,:focus-within) .build-log-placeholder-label{color:var(--ink)}",
  ".build-log-entry[data-plate-enhanced='true'].is-selected{border-color:color-mix(in srgb,var(--ink) 34%,transparent);background-color:color-mix(in srgb,var(--ink) 5%,var(--surface))}",
  ".build-log-entry[data-plate-enhanced='true'] .build-log-blueprint{pointer-events:none;transition:opacity 220ms var(--ease-out-expo),transform 260ms var(--ease-out-expo)}",
  ".build-log-entry[data-plate-enhanced='true'] .build-log-placeholder-label{pointer-events:none;transition:color 180ms var(--ease-out-expo)}",
  ".build-log-entry[data-plate-enhanced='true'].is-selected .build-log-blueprint{opacity:1;transform:scale(1.02)}",
  ".build-log-entry[data-plate-enhanced='true'].is-selected .build-log-placeholder-label{color:var(--ink)}",
  ".build-log-plate-trigger{appearance:none;position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;border:0;border-radius:calc(var(--radius-card) - 1px) calc(var(--radius-card) - 1px) 0 0;background-color:transparent;cursor:pointer}",
  ".build-log-plate-trigger:focus-visible{outline:2px solid var(--ink);outline-offset:-3px}",
  ".build-log-detail-bar{margin-top:16px;border-radius:var(--radius-card);border:1px solid var(--line);background-color:var(--surface);padding:20px;display:flex;flex-direction:column;gap:16px}",
  ".build-log-detail-bar[hidden],.build-log-detail-bar [hidden]{display:none !important}",
  ".build-log-detail-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid var(--line)}",
  ".build-log-detail-tabs{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}",
  ".build-log-detail-tab{appearance:none;display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:36px;padding:6px 12px;border-radius:var(--radius-chip);border:1px solid var(--line);background-color:transparent;color:var(--ink-muted);font-family:inherit;font-size:var(--text-floor);font-weight:500;font-variant-numeric:tabular-nums;line-height:1.25;cursor:pointer;transition:background-color 160ms var(--ease-out-expo),border-color 160ms var(--ease-out-expo),color 160ms var(--ease-out-expo)}",
  ".build-log-detail-tab:hover{background-color:color-mix(in srgb,var(--ink) 7%,transparent);border-color:var(--line-strong);color:var(--ink)}",
  ".build-log-detail-tab[aria-selected='true']{background-color:color-mix(in srgb,var(--ink) 12%,transparent);border-color:color-mix(in srgb,var(--ink) 32%,transparent);color:var(--ink);font-weight:600}",
  ".build-log-detail-tab:focus-visible,.build-log-detail-btn:focus-visible{outline:2px solid var(--ink);outline-offset:3px;color:var(--ink)}",
  ".build-log-detail-panel{display:grid;grid-template-columns:minmax(200px,260px) minmax(0,1fr);gap:20px;align-items:start}",
  ".build-log-detail-preview{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px 14px;border-radius:var(--radius-chip);border:1px solid var(--line);background-color:var(--bg)}",
  ".build-log-detail-preview svg{width:100%;max-width:232px;height:auto;display:block;color:var(--ink);opacity:.96;shape-rendering:geometricPrecision}",
  ".build-log-detail-preview svg :is(path,line,rect,circle,polyline,polygon){vector-effect:non-scaling-stroke}",
  ".build-log-detail-preview-cap{margin:0;font-size:var(--text-floor);font-weight:500;line-height:1.35;color:var(--ink-muted);text-align:center}",
  ".build-log-detail-copy{display:flex;flex-direction:column;gap:8px;min-width:0}",
  ".build-log-detail-kicker{margin:0;font-size:var(--text-floor);font-weight:500;line-height:1.4;font-variant-numeric:tabular-nums;color:var(--ink-muted)}",
  ".build-log-detail-title{margin:0;font-size:var(--text-body);font-weight:600;letter-spacing:-0.015em;line-height:1.3;color:var(--ink);text-wrap:balance}",
  ".build-log-detail-text{margin:0;font-size:var(--text-xs);font-weight:400;line-height:1.5;color:var(--ink);max-width:64ch;text-wrap:pretty}",
  ".build-log-detail-note{margin:0;font-size:var(--text-xs);font-weight:400;line-height:1.45;color:var(--ink-muted);max-width:64ch;text-wrap:pretty}",
  ".build-log-detail-specs{margin:4px 0 0;padding:12px 0 0;border-top:1px solid var(--line);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}",
  ".build-log-detail-spec{display:flex;flex-direction:column;gap:2px;min-width:0}",
  ".build-log-detail-spec dt{margin:0;font-size:var(--text-floor);font-weight:500;line-height:1.35;color:var(--ink-muted)}",
  ".build-log-detail-spec dd{margin:0;font-size:var(--text-xs);font-weight:500;font-variant-numeric:tabular-nums;line-height:1.4;color:var(--ink)}",
  ".build-log-detail-status{margin:4px 0 0;font-size:var(--text-floor);font-weight:400;line-height:1.45;color:var(--ink-muted);text-wrap:pretty}",
  ".build-log-detail-actions{display:flex;align-items:center;gap:6px;margin-left:auto}",
  ".build-log-detail-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;flex-shrink:0;padding:0;border-radius:var(--radius-chip);border:1px solid var(--line);background-color:transparent;color:var(--ink-muted);font-family:inherit;cursor:pointer;transition:background-color 160ms var(--ease-out-expo),border-color 160ms var(--ease-out-expo),color 160ms var(--ease-out-expo)}",
  ".build-log-detail-btn:hover{background-color:color-mix(in srgb,var(--ink) 7%,transparent);border-color:var(--line-strong);color:var(--ink)}",
  "[data-sequential-part-label][data-step-enhanced='true']{display:flex;flex-direction:column;gap:6px;min-width:16.5rem;max-width:20.5rem;padding:12px 14px}",
  "[data-sequential-part-label][data-step-enhanced='true'] .part-label-step-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;min-width:0}",
  "[data-sequential-part-label][data-step-enhanced='true'] .part-label-step-counter{display:inline-flex;align-items:center;font-size:var(--text-floor);font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:0.01em;line-height:1.25;color:var(--ink);white-space:nowrap;flex-shrink:0}",
  "[data-sequential-part-label][data-step-enhanced='true'] .part-label-step-subsystem{font-size:var(--text-floor);font-weight:500;line-height:1.25;color:var(--ink-muted);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right}",
  "[data-sequential-part-label][data-step-enhanced='true'] .part-label-step-progress{position:relative;width:100%;height:2px;border-radius:1px;overflow:hidden;background-color:var(--line)}",
  "[data-sequential-part-label][data-step-enhanced='true'] .part-label-step-fill{display:block;width:100%;height:100%;background-color:var(--ink);transform-origin:left center;transform:scaleX(var(--part-step-ratio,0));transition:transform 240ms var(--ease-out-expo)}",
  "[data-sequential-part-label][data-step-enhanced='true'] .part-label-name{margin:2px 0 0;font-size:var(--text-xs);font-weight:600;line-height:1.3;color:var(--ink)}",
  "[data-sequential-part-label][data-step-enhanced='true'] .part-label-fact{margin:0;font-size:var(--text-floor);font-weight:400;font-variant-numeric:tabular-nums;line-height:1.4;color:var(--ink-muted)}",
  "[data-sequential-part-label][hidden]{display:none !important}",
  "@media (max-width:960px){.build-log-detail-tab{min-height:44px}}",
  "@media (max-width:780px){.build-log-detail-bar{padding:16px}.build-log-detail-panel{grid-template-columns:minmax(0,1fr);gap:14px}.build-log-detail-specs{grid-template-columns:minmax(0,1fr);gap:10px}}",
  "@media (prefers-reduced-motion:reduce){.chrome-state-badge,.hero-prototype-mark.is-tooltip-open .hero-prototype-tooltip,.build-log-entry[data-plate-enhanced='true'],.build-log-entry[data-plate-enhanced='true'] .build-log-blueprint,.build-log-entry[data-plate-enhanced='true'] .build-log-placeholder-label,.build-log-detail-tab,.build-log-detail-btn,[data-sequential-part-label][data-step-enhanced='true'] .part-label-step-fill{transition:none}.build-log-entry[data-plate-enhanced='true'].is-selected .build-log-blueprint,:is(#btn-nav-more,#btn-view-menu,#btn-mobile-menu,#btn-mobile-nav-close,.nav-popover-item,.hw-view-option,.mobile-nav-link):active{transform:none}}",
  "@media print{.build-log-detail-bar,.build-log-plate-trigger,[data-sequential-part-label]{display:none}}",
].join("");

interface BuildLogMilestoneSpec {
  readonly label: string;
  readonly value: string;
}

interface BuildLogMilestoneMeta {
  readonly title: string;
  readonly hardwareContext: string;
  readonly specs: readonly BuildLogMilestoneSpec[];
}

// Accurate Prototype No. 01 milestone hardware context for Team LightningLogics
// (aligned strictly with src/data/components.ts and SPEC §0 & §5).
const BUILD_LOG_MILESTONES: Readonly<Record<string, BuildLogMilestoneMeta>> = {
  "1": {
    title: "Chassis, 4WD drivetrain & 2″×3″ power bay",
    hardwareContext:
      "Modified Freenove 4WD Smart Car (FNK0041) laser-cut 4.5\u00A0mm matte black acrylic decks joined by 6×\u00A0M3×62\u00A0mm knurled brass standoffs, four 1:48 yellow TT geared DC motors on Ø65\u00A0mm ribbed rubber tires, FNK0041 H-bridge shield, dual 18650 drive pack, and a dedicated 2″×3″ USB-C power bank bay isolating compute.",
    specs: [
      { label: "Platform", value: "Modified Freenove 4WD (FNK0041)" },
      { label: "Power rails", value: "2×18650 (7.4\u00A0V) + 2″×3″ USB-C bay" },
      { label: "Prototype build", value: "14 parts (1,134\u00A0g)" },
    ],
  },
  "2": {
    title: "On-device UNO Q & Logitech C925e mast",
    hardwareContext:
      "Qualcomm Arduino UNO Q pairing a Dragonwing QRB2210 SoC and STM32U585 MCU for local YOLO26n fire inference under a 70% thermal cap with no cloud dependency, wired to the elevated Logitech C925e 720p webcam mast, fixed front HC-SR04 ultrasonic rangefinder (zero pan servo), and front WS2812B LED bar.",
    specs: [
      { label: "Compute", value: "Qualcomm Arduino UNO Q (≤70% cap)" },
      { label: "Perception", value: "Logitech C925e elevated mast" },
      { label: "Standoff", value: "Fixed HC-SR04 (0.25\u00A0ft / 7.62\u00A0cm stop)" },
    ],
  },
  "3": {
    title: "AEGIS-DRAG passive frame & NC E-stop loop",
    hardwareContext:
      "100% passive floor-dragging 6061 aluminum AEGIS-DRAG blanket carrier frame bolted rigidly to the FNK0041 deck carrying the pre-spread 14×14″ (35.5\u00A0cm) dry woven fiberglass fire blanket with 0 arm motors and <5\u00A0s reset, paired with a rear Ø40\u00A0mm hardwired normally-closed emergency stop cutting 4WD drive power on one press.",
    specs: [
      { label: "Blanket", value: "Pre-spread 14×14″ fiberglass" },
      { label: "Actuation", value: "AEGIS-DRAG passive (0 arm motors)" },
      { label: "Override", value: "Ø40\u00A0mm hardwired NC E-stop" },
    ],
  },
  "4": {
    title: "Autonomous >20% AEGIS-DRAG bench test",
    hardwareContext:
      "Bench test verifying on-device YOLO26n fire lock above 20% confidence, active 4WD tank-pivot turning and pursuit to an exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire stop so the front yellow fire blanket covers the fire directly, passive AEGIS-DRAG smothering with 0 arm motors, hardwired NC E-stop override, and dry smothering for small contained kitchen pan fires only.",
    specs: [
      { label: "Trigger", value: "Autonomous >20% fire lock" },
      { label: "Standoff", value: "0.25\u00A0ft (7.62\u00A0cm) stop" },
      { label: "Suppression", value: "Passive dry drag, zero water" },
    ],
  },
};

let uiChromeStyleRefCount = 0;

function acquireUIChromeStyles(): () => void {
  if (typeof document === "undefined" || !document.head) return () => {};
  uiChromeStyleRefCount += 1;
  if (!document.getElementById(UI_CHROME_STYLE_ID)) {
    const style = document.createElement("style");
    style.id = UI_CHROME_STYLE_ID;
    style.textContent = UI_CHROME_STYLES;
    document.head.appendChild(style);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    uiChromeStyleRefCount = Math.max(0, uiChromeStyleRefCount - 1);
    if (uiChromeStyleRefCount === 0) {
      document.getElementById(UI_CHROME_STYLE_ID)?.remove();
    }
  };
}

// Never return focus into the floating 3D component callout, hover pin, canvas,
// Why Pyro focus cards, or any part chip/trigger: focusing them re-triggers
// focusin and can re-lock hover/pin state on that part (protecting the
// Wheel Hover -> Click -> X -> Scroll fix).
export const UNSAFE_RETURN_FOCUS_SELECTOR = [
  "#component-callout",
  ".component-callout",
  "#callout-spec-btn",
  "#callout-mobile-close",
  "#hover-pin",
  ".hover-pin",
  "#sequential-part-label",
  ".sequential-part-label",
  "[data-sequential-part-label]",
  ".part-label-card",
  ".build-part-label",
  ".motion-part-label",
  "#part-rail",
  ".part-rail",
  ".part-chip",
  "#canvas-mount",
  ".canvas-mount",
  "canvas",
  "#why-pillars",
  ".why-pillar",
  "[data-signal-bus]",
  "[data-component-id]",
  "[data-inspect-part]",
  "[data-focus-part]",
].join(", ");

const ORBIT_HINT_OBSTACLE_SELECTOR = [
  "#hud-top",
  "#component-callout",
  "#hover-pin",
  "[data-sequential-part-label]",
  "#hw-toolbar",
  "#chapter-dots",
  "#tour-banner",
  "#command-panel",
  "#part-rail",
  "#action-header",
  "#hero-prototype-mark",
  ".scroll-cue",
].join(", ");

function setContainerInert(el: HTMLElement | null, isInert: boolean): void {
  if (!el) return;
  if ("inert" in el) {
    (el as HTMLElement & { inert: boolean }).inert = isInert;
  }
  if (isInert) {
    el.setAttribute("inert", "");
  } else {
    el.removeAttribute("inert");
  }
}

function isValidChapterValue(val: string | undefined): val is ScrollChapter {
  return (
    val === "meet-pyro" ||
    val === "what-is-pyro" ||
    val === "how-built" ||
    val === "in-action" ||
    val === "why-pyro"
  );
}

function isValidBuildStageValue(val: string | undefined): val is BuildSubStage {
  return (
    val === "assembled" ||
    val === "disassemble" ||
    val === "data-flow" ||
    val === "reassemble"
  );
}

function resolveBuildStageFromElement(el: HTMLElement): BuildSubStage | null {
  const raw = el.dataset.buildStage ?? el.dataset.stage;
  return isValidBuildStageValue(raw) ? raw : null;
}

function hasInertAncestor(el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node) {
    if (
      node.hasAttribute("inert") ||
      (node as HTMLElement & { inert?: boolean }).inert === true
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function isModalContainerOpen(el: HTMLElement | null): boolean {
  return Boolean(
    el &&
      el.isConnected &&
      !el.hidden &&
      !el.hasAttribute("hidden") &&
      el.getAttribute("aria-hidden") !== "true",
  );
}

function isElementVisuallyActive(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  if (
    el.hidden ||
    el.hasAttribute("hidden") ||
    el.getAttribute("aria-hidden") === "true" ||
    el.closest('[hidden], [aria-hidden="true"]')
  ) {
    return false;
  }
  if (typeof window.getComputedStyle === "function") {
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number.parseFloat(style.opacity) <= 0.05
    ) {
      return false;
    }
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isElementVisibleFocusable(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (
    el.hidden ||
    el.hasAttribute("hidden") ||
    el.closest('[hidden], [inert], [aria-hidden="true"]') ||
    hasInertAncestor(el)
  ) {
    return false;
  }
  if (el.closest("details:not([open])") && !el.closest("summary")) {
    return false;
  }
  if (
    ("disabled" in el && Boolean((el as HTMLButtonElement).disabled)) ||
    el.getAttribute("aria-disabled") === "true"
  ) {
    return false;
  }
  if (el.getClientRects().length === 0) return false;
  if (typeof window.getComputedStyle === "function") {
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number.parseFloat(style.opacity) === 0
    ) {
      return false;
    }
  }
  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((el) => isElementVisibleFocusable(el));
}

export function isEligibleReturnFocus(
  el: HTMLElement | null,
  excludedContainer: HTMLElement | null,
): el is HTMLElement {
  if (!isElementVisibleFocusable(el)) return false;
  if (excludedContainer && excludedContainer.contains(el)) return false;
  if (el.closest(UNSAFE_RETURN_FOCUS_SELECTOR)) {
    return false;
  }
  return true;
}

function captureSafeReturnFocus(
  fallbackTriggers: HTMLElement | Array<HTMLElement | null> | null,
  excludedContainer: HTMLElement | null,
): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null;
  if (isEligibleReturnFocus(active, excludedContainer)) {
    return active;
  }
  const candidates = Array.isArray(fallbackTriggers)
    ? fallbackTriggers
    : [fallbackTriggers];
  for (const candidate of candidates) {
    if (isEligibleReturnFocus(candidate, excludedContainer)) {
      return candidate;
    }
  }
  return null;
}

function restoreFocusSafely(
  captured: HTMLElement | null,
  fallbackTriggers: HTMLElement | Array<HTMLElement | null> | null,
  excludedContainer: HTMLElement | null,
): void {
  if (isEligibleReturnFocus(captured, excludedContainer)) {
    captured.focus({ preventScroll: true });
    return;
  }
  const candidates = Array.isArray(fallbackTriggers)
    ? fallbackTriggers
    : [fallbackTriggers];
  for (const candidate of candidates) {
    if (isEligibleReturnFocus(candidate, excludedContainer)) {
      candidate.focus({ preventScroll: true });
      return;
    }
  }
  const active = document.activeElement as HTMLElement | null;
  if (
    active &&
    active !== document.body &&
    active !== document.documentElement &&
    (Boolean(active.closest(UNSAFE_RETURN_FOCUS_SELECTOR)) ||
      Boolean(excludedContainer && excludedContainer.contains(active)))
  ) {
    active.blur();
  }
}

function resolveActiveChapterFromDOM(): ScrollChapter | null {
  const activeNav = document.querySelector<HTMLElement>(
    '.chapter-nav [data-chapter][aria-current="true"], .chapter-nav [data-chapter].is-active',
  );
  if (activeNav) {
    const ch = resolveChapterFromElement(activeNav);
    if (ch) return ch;
  }
  const activeDot = document.querySelector<HTMLElement>(
    '#chapter-dots .chapter-dot[aria-current="step"], #chapter-dots .chapter-dot.is-active',
  );
  if (activeDot) {
    const ch = resolveChapterFromElement(activeDot);
    if (ch) return ch;
  }
  const rawHash = window.location.hash.replace(/^#/, "").trim();
  if (isValidChapterValue(rawHash)) return rawHash;
  return null;
}

interface BoxRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function rectsOverlap(a: BoxRect, b: BoxRect, margin = 8): boolean {
  return !(
    a.right + margin <= b.left ||
    a.left - margin >= b.right ||
    a.bottom + margin <= b.top ||
    a.top - margin >= b.bottom
  );
}

function resolveChapterFromElement(el: HTMLElement): ScrollChapter | null {
  const dataChapter = el.dataset.chapter ?? el.dataset.scrollChapter;
  if (isValidChapterValue(dataChapter)) return dataChapter;
  if (el instanceof HTMLAnchorElement) {
    const rawHref = el.getAttribute("href")?.trim();
    if (rawHref && rawHref.startsWith("#")) {
      const hashTarget = rawHref.slice(1);
      if (isValidChapterValue(hashTarget)) return hashTarget;
    }
  }
  return null;
}

function isKeyboardFocusedElement(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected) return false;
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
}

function formatBlueprintDetailText(rawLabel: string | null): string {
  const cleaned = (rawLabel ?? "")
    .replace(/^Engineering blueprint plate \d+\s*:\s*/i, "")
    .trim();
  if (!cleaned) return "";
  const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

/**
 * Lazily binds `<video>` / `<source>` URLs strictly on user interaction (play, film tab, or modal open)
 * so videos never fetch bytes on initial page load (Spec 1.10).
 */
export function ensureVideoSourceLoaded(
  video: HTMLVideoElement | null,
  primarySource: HTMLSourceElement | null,
  fallbackUrl: string,
): void {
  if (!video) return;

  const deferredPoster = video.dataset.poster?.trim();
  if (deferredPoster && video.getAttribute("poster") !== deferredPoster) {
    video.poster = deferredPoster;
  }

  const sources = Array.from(video.querySelectorAll<HTMLSourceElement>("source"));
  const alreadyBound =
    video.dataset.lazyLoaded === "true" &&
    (sources.length > 0
      ? sources.some((srcEl) => Boolean(srcEl.getAttribute("src")?.trim()))
      : Boolean(video.getAttribute("src")?.trim()));
  if (alreadyBound) return;

  let changed = false;
  if (sources.length > 0) {
    // Ensure `<video>` does not hold a conflicting direct `src` when `<source>` children exist
    if (video.hasAttribute("src")) {
      if (!video.dataset.src) {
        const directSrc = video.getAttribute("src")?.trim();
        if (directSrc) video.dataset.src = directSrc;
      }
      video.removeAttribute("src");
      changed = true;
    }
    for (const srcEl of sources) {
      const deferred = srcEl.dataset.src?.trim();
      const existing = srcEl.getAttribute("src")?.trim();
      if (deferred && existing !== deferred) {
        srcEl.setAttribute("src", deferred);
        changed = true;
      } else if (!existing && srcEl === primarySource && fallbackUrl) {
        srcEl.setAttribute("src", fallbackUrl);
        changed = true;
      }
    }
  } else {
    const deferred = video.dataset.src?.trim();
    const existing = video.getAttribute("src")?.trim();
    const next = deferred || existing || fallbackUrl;
    if (next && existing !== next) {
      video.setAttribute("src", next);
      changed = true;
    }
  }

  video.preload = "metadata";
  video.setAttribute("preload", "metadata");
  delete video.dataset.lazyDeferred;
  video.dataset.lazyLoaded = "true";
  if (changed || (video.readyState === 0 && video.networkState === 0)) {
    video.load();
  }
}

/**
 * Strips any eager `src` from `<video>` and `<source>` elements at boot when `preload="none"`
 * should hold off requests, preserving URLs in `data-src` for on-demand activation and
 * guaranteeing 0 video bytes fetched on initial load (Spec 1.10).
 */
export function deferVideoElement(
  video: HTMLVideoElement | null,
  primarySource: HTMLSourceElement | null,
  canonicalUrl: string,
): void {
  if (!video) return;
  if (video.autoplay) video.autoplay = false;
  if (video.hasAttribute("autoplay")) video.removeAttribute("autoplay");
  if (video.getAttribute("preload") !== "none") {
    video.preload = "none";
    video.setAttribute("preload", "none");
  }
  if (!video.paused) {
    video.pause();
  }

  let strippedEagerSrc = false;

  // Always strip any direct `src` attribute on `<video>` itself (even if `<source>` children exist)
  if (video.hasAttribute("src")) {
    const existingVideoSrc = video.getAttribute("src")?.trim();
    if (existingVideoSrc && !video.dataset.src) {
      video.dataset.src = existingVideoSrc;
    }
    video.removeAttribute("src");
    strippedEagerSrc = true;
  }

  let foundSource = false;
  for (let i = 0; i < video.children.length; i++) {
    const child = video.children[i];
    if (child.tagName !== "SOURCE") continue;
    foundSource = true;
    const srcEl = child as HTMLSourceElement;
    if (srcEl.hasAttribute("src")) {
      const existing = srcEl.getAttribute("src")?.trim();
      if (existing && !srcEl.dataset.src) {
        srcEl.dataset.src = existing;
      }
      srcEl.removeAttribute("src");
      strippedEagerSrc = true;
    }
    if (srcEl === primarySource && canonicalUrl && !srcEl.dataset.src) {
      srcEl.dataset.src = canonicalUrl;
    }
  }
  if (!foundSource && !video.dataset.src && canonicalUrl) {
    video.dataset.src = canonicalUrl;
  }

  if (video.dataset.lazyLoaded !== undefined) {
    delete video.dataset.lazyLoaded;
  }
  if (video.dataset.lazyDeferred !== "true") {
    video.dataset.lazyDeferred = "true";
  }

  // Only invoke `load()` if an eager `src` had already started fetching so we abort it cleanly;
  // when markup is already deferred (0 eager `src`), skip `load()` to guarantee 0 network bytes.
  if (strippedEagerSrc && video.networkState !== 0) {
    video.load();
  }
}

export function initUIChrome(options: UIChromeOptions): UIChromeController {
  const {
    signal,
    canvasMount,
    shortcutsModal,
    prefersReducedMotion,
    onNavigateChapter,
    onNavigateBuildStage,
    onMobileNavStateChange,
    onOpenKitchenDemo,
  } = options;

  const hudTop = document.getElementById("hud-top");
  let releaseUIChromeStyles: (() => void) | null = null;
  const ensureUIChromeStyles = () => {
    if (!releaseUIChromeStyles && !signal.aborted) {
      releaseUIChromeStyles = acquireUIChromeStyles();
    }
  };

  // 1. Compact "⋯" nav overflow menu (Sound + Keyboard Shortcuts) — Hero header O(1) lookups
  const navMoreBtn =
    (document.getElementById("btn-nav-more") as HTMLButtonElement | null) ??
    (document.getElementById("btn-nav-menu-more") as HTMLButtonElement | null) ??
    hudTop?.querySelector<HTMLButtonElement>(
      "[data-nav-more-toggle], .nav-more-btn",
    ) ??
    null;
  const navMoreMenu =
    document.getElementById("nav-more-menu") ??
    hudTop?.querySelector<HTMLElement>("[data-nav-more-menu], .nav-more-menu") ??
    null;

  let navMoreOpen = false;
  let navMoreReturnFocus: HTMLElement | null = null;

  // 2. Single-row mobile nav full-screen sheet — Hero trigger O(1), sheet internals lazy on first open
  const mobileNavToggleBtn =
    (document.getElementById("btn-mobile-nav-toggle") as HTMLButtonElement | null) ??
    (document.getElementById("btn-mobile-menu") as HTMLButtonElement | null) ??
    hudTop?.querySelector<HTMLButtonElement>(
      "[data-mobile-nav-toggle], .mobile-nav-btn",
    ) ??
    null;
  const mobileNavToggleBtns = hudTop
    ? Array.from(
        new Set(
          [
            mobileNavToggleBtn,
            ...Array.from(
              hudTop.querySelectorAll<HTMLButtonElement>(
                "#btn-mobile-nav-toggle, #btn-mobile-menu, [data-mobile-nav-toggle], .mobile-nav-btn",
              ),
            ),
          ].filter((el): el is HTMLButtonElement => Boolean(el)),
        ),
      )
    : mobileNavToggleBtn
      ? [mobileNavToggleBtn]
      : [];
  const mobileNavSheet =
    document.getElementById("mobile-nav-sheet") ??
    (mobileNavToggleBtn
      ? document.querySelector<HTMLElement>(
          "[data-mobile-nav-sheet], .mobile-nav-sheet",
        )
      : null);
  let mobileNavLinks: HTMLElement[] = [];
  let mobileNavSheetWired = false;

  let mobileNavOpen = false;
  let mobileNavReturnFocus: HTMLElement | null = null;

  // 3. How It's Built "View" dropdown menu & Parts list (#part-rail) — non-hero, resolved lazily
  let viewMenuBtn: HTMLButtonElement | null = null;
  let viewMenuPopover: HTMLElement | null = null;
  let viewMenuCountEl: HTMLElement | null = null;
  let buildStageChromeWired = false;

  let viewMenuOpen = false;
  let viewMenuReturnFocus: HTMLElement | null = null;

  // 3b. Parts list (#part-rail) mutual-exclusion & sequential disassembly counter — non-hero, resolved lazily
  let partRailBtn: HTMLButtonElement | null = null;
  let partRailEl: HTMLElement | null = null;
  let partRailObserver: MutationObserver | null = null;
  let popoverStateObserver: MutationObserver | null = null;
  let navMoreObserved = false;
  let viewMenuObserved = false;
  let suppressPartRailMutualExclusion = false;
  let sequentialPartHostObserver: MutationObserver | null = null;
  let sequentialPartCardObserver: MutationObserver | null = null;
  let observedSequentialCard: HTMLElement | null = null;
  let lastSequentialPartId: string | null = null;
  let buildStepperEl: HTMLElement | null = null;
  let buildStepperObserver: MutationObserver | null = null;
  let chapterDotsRailEl: HTMLElement | null = null;
  let chapterRailMarkersSynced = false;
  let buildStageMarkersSynced = false;
  let cachedScrollSpacerEl: HTMLElement | null = null;
  let cachedStageMaxScroll = 0;
  let lastReportedScrollRatio: number | null = null;
  let lastReportedStage: BuildSubStage | null = null;

  // 3c. Mobile navigation sheet body/html scroll-lock tracking (with scrollbar-width compensation)
  let mobileNavScrollLockActive = false;
  let mobileNavScrollLockAc: AbortController | null = null;
  let mobileNavLockedBody = false;
  let mobileNavLockedHtml = false;
  let mobileNavCompensatedBody = false;
  let mobileNavCompensatedHud = false;
  let savedMobileBodyOverflow = "";
  let savedMobileBodyOverscroll = "";
  let savedMobileBodyPaddingRight = "";
  let savedMobileHtmlOverflow = "";
  let savedMobileHudPaddingRight = "";

  // 3c-2. Shared keyboard/pointer focus tracking for immediate #hud-top reveal & auto-hide
  let lastInteractionWasKeyboard = false;
  let headerHasExplicitFocus = false;
  let lastHeaderPointerDownMs = -Infinity;

  // 3d. Hero "Prototype No. 01" bottom-left mark & Gaicom AI Hackathon tooltip
  const prototypeMark = document.getElementById(
    "hero-prototype-mark",
  ) as HTMLButtonElement | null;
  const prototypeTooltip =
    document.getElementById("hero-prototype-tooltip") ??
    prototypeMark?.querySelector<HTMLElement>(".hero-prototype-tooltip") ??
    null;
  let prototypeTooltipOpen = false;
  let prototypeMarkHovered = false;
  let prototypeTooltipClamped = false;

  // 4. Keyboard shortcuts modal hardening (#shortcuts-modal) — non-hero internals resolved lazily on open
  let btnOpenShortcuts: HTMLButtonElement | null = null;
  let shortcutsCloseBtn: HTMLButtonElement | null = null;
  let shortcutsModalCard: HTMLElement | null = null;
  let shortcutsHydrated = false;

  let shortcutsModalOpen = isModalContainerOpen(shortcutsModal);
  let shortcutsReturnFocus: HTMLElement | null = null;
  let shortcutsObserver: MutationObserver | null = null;
  let chapterNavObserver: MutationObserver | null = null;

  // 5. One-time canvas orbit hint state (zero rAF, zero layout-thrash DOM jitter)
  const staticOrbitHint = document.getElementById("canvas-orbit-hint");
  if (staticOrbitHint && !staticOrbitHint.hidden) {
    staticOrbitHint.hidden = true;
    staticOrbitHint.setAttribute("aria-hidden", "true");
  }
  let dragHintEl: HTMLDivElement | null = null;
  let dragHintAnimation: Animation | null = null;
  let dragHintTimerId: number | null = null;
  let dragHintDismissController: AbortController | null = null;
  let dragHintTriggerController: AbortController | null = null;
  let dragHintCalloutObserver: MutationObserver | null = null;
  let dragHintParentAbortHandler: (() => void) | null = null;
  let dragHintDismissing = false;
  let dragHintShown = false;
  let dragHintPointerDown = false;
  let dragHintStartX = 0;
  let dragHintStartY = 0;
  let dragHintCoords: { x: number; y: number } | null = null;

  const readDragHintSeen = (): boolean => {
    try {
      return window.localStorage.getItem(DRAG_HINT_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  };

  const markDragHintSeen = () => {
    dragHintShown = true;
    try {
      window.localStorage.setItem(DRAG_HINT_STORAGE_KEY, "1");
    } catch {
      // Ignore storage quota or privacy restrictions
    }
  };

  const cleanupDragHintListeners = () => {
    if (dragHintCalloutObserver) {
      dragHintCalloutObserver.disconnect();
      dragHintCalloutObserver = null;
    }
    if (dragHintParentAbortHandler) {
      signal.removeEventListener("abort", dragHintParentAbortHandler);
      dragHintParentAbortHandler = null;
    }
    if (dragHintDismissController) {
      dragHintDismissController.abort();
      dragHintDismissController = null;
    }
  };

  const removeDragHint = () => {
    if (dragHintAnimation) {
      dragHintAnimation.onfinish = null;
      dragHintAnimation.cancel();
      dragHintAnimation = null;
    }
    if (dragHintTimerId !== null) {
      window.clearTimeout(dragHintTimerId);
      dragHintTimerId = null;
    }
    cleanupDragHintListeners();
    dragHintDismissing = false;
    dragHintPointerDown = false;
    dragHintCoords = null;
    if (dragHintEl) {
      dragHintEl.remove();
      dragHintEl = null;
    }
  };

  const dismissDragHint = (immediate = false) => {
    if (!dragHintEl) {
      removeDragHint();
      return;
    }
    markDragHintSeen();
    if (immediate) {
      removeDragHint();
      return;
    }
    if (dragHintDismissing) return;
    dragHintDismissing = true;
    if (dragHintTimerId !== null) {
      window.clearTimeout(dragHintTimerId);
      dragHintTimerId = null;
    }
    cleanupDragHintListeners();

    const el = dragHintEl;
    const coords = dragHintCoords;
    const reduced = prefersReducedMotion();
    let currentOpacity = 1;
    if (typeof window.getComputedStyle === "function") {
      const parsed = Number.parseFloat(window.getComputedStyle(el).opacity);
      if (Number.isFinite(parsed)) {
        currentOpacity = Math.max(0, Math.min(1, parsed));
      }
    }
    if (dragHintAnimation) {
      dragHintAnimation.onfinish = null;
      dragHintAnimation.cancel();
      dragHintAnimation = null;
    }

    if (typeof el.animate === "function") {
      const fromTransform = coords
        ? `translate3d(${coords.x}px, ${coords.y}px, 0)`
        : el.style.transform || "translate3d(0, 0, 0)";
      const toTransform =
        reduced || !coords
          ? fromTransform
          : `translate3d(${coords.x}px, ${coords.y - 3}px, 0)`;
      const fadeDuration = reduced ? 140 : 200;
      const fadeOut = el.animate(
        [
          { opacity: currentOpacity, transform: fromTransform },
          { opacity: 0, transform: toTransform },
        ],
        {
          duration: fadeDuration,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "forwards",
        },
      );
      dragHintAnimation = fadeOut;
      fadeOut.onfinish = () => {
        if (dragHintAnimation === fadeOut) {
          removeDragHint();
        }
      };
      dragHintTimerId = window.setTimeout(removeDragHint, fadeDuration + 40);
    } else {
      el.style.opacity = "0";
      dragHintTimerId = window.setTimeout(removeDragHint, reduced ? 140 : 200);
    }
  };

  const syncHeaderMenuLockClass = () => {
    hudTop?.classList.toggle("has-menu-open", navMoreOpen || mobileNavOpen);
  };

  const syncMobileNavActiveLink = (explicitChapter?: ScrollChapter | null) => {
    if (mobileNavLinks.length === 0) return;
    const activeChapter = explicitChapter ?? resolveActiveChapterFromDOM();
    for (const linkEl of mobileNavLinks) {
      const ch = resolveChapterFromElement(linkEl);
      const isCurrent = Boolean(ch && activeChapter && ch === activeChapter);
      linkEl.classList.toggle("is-active", isCurrent);
      if (isCurrent) {
        linkEl.setAttribute("aria-current", "true");
      } else {
        linkEl.removeAttribute("aria-current");
      }
    }
  };

  const isMediaModalOpen = (): boolean =>
    isModalContainerOpen(document.getElementById("media-modal"));

  const isSpecDrawerOpen = (): boolean =>
    isModalContainerOpen(document.getElementById("spec-drawer"));

  const isShortcutsOpenNow = (): boolean => isModalContainerOpen(shortcutsModal);

  const isHigherPriorityModalOpen = (): boolean =>
    isMediaModalOpen() || isShortcutsOpenNow() || isSpecDrawerOpen();

  const trapDialogTabKey = (
    container: HTMLElement,
    e: KeyboardEvent,
  ): boolean => {
    const focusables = getFocusableElements(container);
    if (focusables.length === 0) {
      e.preventDefault();
      if (!container.hasAttribute("tabindex")) {
        container.setAttribute("tabindex", "-1");
      }
      container.focus({ preventScroll: true });
      return true;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const inside = active ? container.contains(active) : false;

    if (e.shiftKey) {
      if (!inside || active === first) {
        e.preventDefault();
        last.focus({ preventScroll: true });
        return true;
      }
    } else if (!inside || active === last) {
      e.preventDefault();
      first.focus({ preventScroll: true });
      return true;
    }
    return false;
  };

  const syncRovingTabIndex = (
    container: HTMLElement | null,
    activeIndex = 0,
  ) => {
    if (!container) return;
    const focusables = getFocusableElements(container);
    if (focusables.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(focusables.length - 1, activeIndex));
    focusables.forEach((el, idx) => {
      el.setAttribute("tabindex", idx === clampedIdx ? "0" : "-1");
    });
  };

  const resetRovingTabIndex = (container: HTMLElement | null) => {
    if (!container) return;
    container
      .querySelectorAll<HTMLElement>("button[tabindex], a[tabindex]")
      .forEach((el) => {
        el.removeAttribute("tabindex");
      });
  };

  const focusPopoverItem = (
    container: HTMLElement | null,
    which: "first" | "last" = "first",
    useRovingTabIndex = false,
  ) => {
    if (!container) return;
    const focusables = getFocusableElements(container);
    if (focusables.length === 0) return;
    const targetIdx = which === "last" ? focusables.length - 1 : 0;
    if (useRovingTabIndex) {
      syncRovingTabIndex(container, targetIdx);
    }
    focusables[targetIdx].focus({ preventScroll: true });
  };

  const handlePopoverArrowKeys = (
    e: KeyboardEvent,
    container: HTMLElement | null,
    useRovingTabIndex = false,
  ) => {
    if (!container) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      e.key !== "ArrowDown" &&
      e.key !== "ArrowUp" &&
      e.key !== "Home" &&
      e.key !== "End"
    ) {
      return;
    }
    const focusables = getFocusableElements(container);
    if (focusables.length === 0) return;
    e.preventDefault();
    const activeIdx = focusables.indexOf(document.activeElement as HTMLElement);
    let nextIdx = 0;
    if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = focusables.length - 1;
    } else {
      const dir = e.key === "ArrowDown" ? 1 : -1;
      nextIdx =
        activeIdx === -1
          ? dir > 0
            ? 0
            : focusables.length - 1
          : (activeIdx + dir + focusables.length) % focusables.length;
    }
    if (useRovingTabIndex) {
      syncRovingTabIndex(container, nextIdx);
    }
    focusables[nextIdx].focus({ preventScroll: true });
  };

  const handlePopoverMenuKeydown = (
    e: KeyboardEvent,
    container: HTMLElement | null,
    onCloseWithFocus: () => void,
  ) => {
    if (!container) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCloseWithFocus();
      return;
    }
    if (e.key === "Tab" && e.shiftKey) {
      const focusables = getFocusableElements(container);
      const active = document.activeElement as HTMLElement | null;
      if (focusables.length === 0 || active === focusables[0] || !active || !container.contains(active)) {
        e.preventDefault();
        onCloseWithFocus();
      }
      return;
    }
    handlePopoverArrowKeys(e, container, false);
  };

  let lastViewMenuActiveCount: number | null = null;

  const applyViewMenuActiveCount = (
    activeCount: number,
    animateChange = true,
  ) => {
    const normalized = Math.max(0, Math.round(activeCount));
    const prevCount = lastViewMenuActiveCount;
    lastViewMenuActiveCount = normalized;
    if (normalized > 0) {
      ensureUIChromeStyles();
    }

    viewMenuBtn?.classList.toggle("has-active-views", normalized > 0);
    if (viewMenuBtn) {
      viewMenuBtn.dataset.activeCount = String(normalized);
      if (normalized > 0) {
        viewMenuBtn.setAttribute(
          "aria-label",
          normalized === 1
            ? "View, 1 layer active"
            : `View, ${normalized} layers active`,
        );
      } else {
        viewMenuBtn.removeAttribute("aria-label");
      }
    }
    if (viewMenuCountEl) {
      viewMenuCountEl.textContent = normalized > 0 ? String(normalized) : "";
      viewMenuCountEl.hidden = normalized === 0;
      if (
        animateChange &&
        normalized > 0 &&
        prevCount !== null &&
        prevCount !== normalized &&
        !prefersReducedMotion() &&
        typeof viewMenuCountEl.animate === "function"
      ) {
        viewMenuCountEl.animate(
          [
            { transform: "scale(0.86)", opacity: 0.7 },
            { transform: "scale(1)", opacity: 1 },
          ],
          {
            duration: 180,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          },
        );
      }
    }
  };

  const syncViewMenuActiveCountFromDOM = (animateChange = true) => {
    if (!viewMenuPopover) return;
    const activeCount = viewMenuPopover.querySelectorAll(
      'button[aria-pressed="true"]',
    ).length;
    applyViewMenuActiveCount(activeCount, animateChange);
  };

  const syncToggleStateBadges = (
    container: HTMLElement | null,
    pulseChanged = false,
  ) => {
    if (!container) return;
    container
      .querySelectorAll<HTMLButtonElement>(
        'button[aria-pressed], button[id^="btn-toggle-"]',
      )
      .forEach((btn) => {
        let current = btn.getAttribute("aria-pressed");
        if (current !== "true" && current !== "false") {
          current = btn.classList.contains("is-active") ? "true" : "false";
          btn.setAttribute("aria-pressed", current);
        }
        const isPressed = current === "true";
        let badge = btn.querySelector<HTMLSpanElement>(".chrome-state-badge");
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "chrome-state-badge";
          badge.setAttribute("aria-hidden", "true");
          const kbdEl = btn.querySelector("kbd");
          if (kbdEl && kbdEl.parentElement === btn) {
            btn.insertBefore(badge, kbdEl);
          } else {
            btn.appendChild(badge);
          }
        }
        const nextState = isPressed ? "on" : "off";
        const prevState = badge.dataset.state;
        const nextLabel = isPressed ? "On" : "Off";
        if (badge.dataset.state !== nextState) {
          badge.dataset.state = nextState;
        }
        if (badge.textContent !== nextLabel) {
          badge.textContent = nextLabel;
        }
        if (
          pulseChanged &&
          prevState !== undefined &&
          prevState !== nextState &&
          !prefersReducedMotion() &&
          typeof badge.animate === "function"
        ) {
          badge.animate(
            [
              { transform: "scale(0.92)", opacity: 0.72 },
              { transform: "scale(1)", opacity: 1 },
            ],
            {
              duration: 180,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            },
          );
        }
      });
  };

  const isPartRailOpen = (): boolean =>
    Boolean(
      partRailBtn?.getAttribute("aria-expanded") === "true" ||
        (partRailEl &&
          isModalContainerOpen(partRailEl) &&
          partRailEl.classList.contains("is-open")),
    );

  const closePartRailIfOpen = () => {
    if (!isPartRailOpen()) return;
    suppressPartRailMutualExclusion = true;
    try {
      partRailBtn?.click();
      // Standalone fallback when main.ts listener is not mounted (e.g. isolated unit tests)
      if (isPartRailOpen()) {
        partRailBtn?.classList.remove("is-open");
        partRailBtn?.setAttribute("aria-expanded", "false");
        if (partRailEl) {
          partRailEl.hidden = true;
          partRailEl.classList.remove("is-open", "is-visible");
          partRailEl.setAttribute("aria-hidden", "true");
          setContainerInert(partRailEl, true);
        }
      }
    } finally {
      suppressPartRailMutualExclusion = false;
    }
  };

  const acquireMobileNavScrollLock = () => {
    if (mobileNavScrollLockActive) return;
    const body = document.body;
    const docEl = document.documentElement;
    if (!body || !docEl) return;

    mobileNavScrollLockActive = true;
    const scrollbarWidth =
      typeof window !== "undefined" &&
      Number.isFinite(window.innerWidth) &&
      docEl.clientWidth > 0
        ? Math.max(0, window.innerWidth - docEl.clientWidth)
        : 0;

    if (scrollbarWidth > 0 && typeof window.getComputedStyle === "function") {
      const bodyPadRight =
        Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      savedMobileBodyPaddingRight = body.style.paddingRight;
      body.style.paddingRight = `${Math.round(bodyPadRight + scrollbarWidth)}px`;
      mobileNavCompensatedBody = true;

      if (hudTop) {
        const hudPadRight =
          Number.parseFloat(window.getComputedStyle(hudTop).paddingRight) || 0;
        savedMobileHudPaddingRight = hudTop.style.paddingRight;
        hudTop.style.paddingRight = `${Math.round(hudPadRight + scrollbarWidth)}px`;
        mobileNavCompensatedHud = true;
      }
    }

    if (body.style.overflow !== "hidden") {
      savedMobileBodyOverflow = body.style.overflow;
      savedMobileBodyOverscroll = body.style.overscrollBehavior;
      body.style.overflow = "hidden";
      body.style.overscrollBehavior = "contain";
      mobileNavLockedBody = true;
    }
    if (docEl.style.overflow !== "hidden") {
      savedMobileHtmlOverflow = docEl.style.overflow;
      docEl.style.overflow = "hidden";
      mobileNavLockedHtml = true;
    }

    // Block background wheel/touch scroll & iOS rubber-banding behind #mobile-nav-sheet
    // while allowing internal vertical scrolling if the sheet overflows on short landscape viewports.
    mobileNavScrollLockAc?.abort();
    const lockAc = new AbortController();
    mobileNavScrollLockAc = lockAc;
    const blockBackgroundScroll = (e: Event) => {
      if (!mobileNavOpen || !mobileNavSheet) return;
      const target = e.target as Node | null;
      if (!target || !mobileNavSheet.contains(target)) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      const sheetCanScroll =
        mobileNavSheet.scrollHeight > mobileNavSheet.clientHeight + 1;
      if (!sheetCanScroll && e.cancelable) {
        e.preventDefault();
      }
    };
    document.addEventListener("wheel", blockBackgroundScroll, {
      passive: false,
      signal: lockAc.signal,
    });
    document.addEventListener("touchmove", blockBackgroundScroll, {
      passive: false,
      signal: lockAc.signal,
    });
  };

  const releaseMobileNavScrollLock = () => {
    if (mobileNavScrollLockAc) {
      mobileNavScrollLockAc.abort();
      mobileNavScrollLockAc = null;
    }
    if (!mobileNavScrollLockActive) return;
    mobileNavScrollLockActive = false;

    const otherModalOpen = isHigherPriorityModalOpen();
    const body = document.body;
    const docEl = document.documentElement;

    if (!otherModalOpen && body && mobileNavLockedBody) {
      if (savedMobileBodyOverflow) {
        body.style.overflow = savedMobileBodyOverflow;
      } else {
        body.style.removeProperty("overflow");
      }
      if (savedMobileBodyOverscroll) {
        body.style.overscrollBehavior = savedMobileBodyOverscroll;
      } else {
        body.style.removeProperty("overscroll-behavior");
      }
    }
    if (!otherModalOpen && body && mobileNavCompensatedBody) {
      if (savedMobileBodyPaddingRight) {
        body.style.paddingRight = savedMobileBodyPaddingRight;
      } else {
        body.style.removeProperty("padding-right");
      }
    }
    if (!otherModalOpen && hudTop && mobileNavCompensatedHud) {
      if (savedMobileHudPaddingRight) {
        hudTop.style.paddingRight = savedMobileHudPaddingRight;
      } else {
        hudTop.style.removeProperty("padding-right");
      }
    }
    if (!otherModalOpen && docEl && mobileNavLockedHtml) {
      if (savedMobileHtmlOverflow) {
        docEl.style.overflow = savedMobileHtmlOverflow;
      } else {
        docEl.style.removeProperty("overflow");
      }
    }
    mobileNavLockedBody = false;
    mobileNavLockedHtml = false;
    mobileNavCompensatedBody = false;
    mobileNavCompensatedHud = false;
    savedMobileBodyOverflow = "";
    savedMobileBodyOverscroll = "";
    savedMobileBodyPaddingRight = "";
    savedMobileHtmlOverflow = "";
    savedMobileHudPaddingRight = "";
  };

  const clampPrototypeTooltipPosition = () => {
    if (!prototypeMark || !prototypeTooltip) return;
    if (typeof window === "undefined") return;
    const vw = window.innerWidth;
    if (vw <= 0) return;
    ensureUIChromeStyles();
    prototypeTooltipClamped = true;
    const margin = 12;
    const maxAllowedWidth = Math.max(160, Math.min(368, Math.floor(vw - margin * 2)));
    prototypeTooltip.style.maxWidth = `${maxAllowedWidth}px`;
    prototypeTooltip.style.marginLeft = "0px";
    const rect = prototypeTooltip.getBoundingClientRect();
    if (rect.width <= 0) return;
    let shiftX = 0;
    if (rect.left < margin) {
      shiftX = Math.ceil(margin - rect.left);
    } else if (rect.right > vw - margin) {
      shiftX = Math.floor(vw - margin - rect.right);
    }
    prototypeTooltip.style.marginLeft = shiftX === 0 ? "" : `${shiftX}px`;
    // Post-shift verification for subpixel or centered mobile transforms
    const afterRect = prototypeTooltip.getBoundingClientRect();
    if (afterRect.width > 0) {
      if (afterRect.left < margin) {
        shiftX += Math.ceil(margin - afterRect.left);
        prototypeTooltip.style.marginLeft = `${shiftX}px`;
      } else if (afterRect.right > vw - margin) {
        shiftX += Math.floor(vw - margin - afterRect.right);
        prototypeTooltip.style.marginLeft = `${shiftX}px`;
      }
    }
  };

  const clearPrototypeTooltipClamp = () => {
    if (!prototypeTooltip || !prototypeTooltipClamped) return;
    prototypeTooltipClamped = false;
    prototypeTooltip.style.marginLeft = "";
    prototypeTooltip.style.maxWidth = "";
  };

  const isPrototypeTooltipActive = (): boolean => {
    if (!prototypeMark || !prototypeTooltip) return false;
    if (prototypeMark.classList.contains("is-tooltip-dismissed")) return false;
    const focused =
      document.activeElement === prototypeMark ||
      isKeyboardFocusedElement(prototypeMark);
    return prototypeTooltipOpen || prototypeMarkHovered || focused;
  };

  const setPrototypeTooltipOpen = (open: boolean) => {
    if (!prototypeMark) return;
    prototypeTooltipOpen = open;
    if (open) {
      ensureUIChromeStyles();
    }
    prototypeMark.classList.toggle("is-tooltip-open", open);
    if (open) {
      prototypeMark.classList.remove("is-tooltip-dismissed");
      clampPrototypeTooltipPosition();
    }
  };

  const dismissPrototypeTooltip = () => {
    if (!prototypeMark) return;
    ensureUIChromeStyles();
    prototypeTooltipOpen = false;
    prototypeMark.classList.remove("is-tooltip-open");
    prototypeMark.classList.add("is-tooltip-dismissed");
  };

  const computePopoverHorizontalClamp = (el: HTMLElement): number => {
    if (typeof window === "undefined") return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const margin = 12;
    const vw = window.innerWidth;
    if (rect.left < margin) {
      return Math.round(margin - rect.left);
    }
    if (rect.right > vw - margin) {
      return Math.round(vw - margin - rect.right);
    }
    return 0;
  };

  const closeHideTimers = new WeakMap<HTMLElement, number>();

  const clearCloseHideTimer = (el: HTMLElement | null) => {
    if (!el) return;
    const timerId = closeHideTimers.get(el);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      closeHideTimers.delete(el);
    }
  };

  const animatePopoverVisibility = (
    el: HTMLElement | null,
    open: boolean,
    direction: "down" | "up",
    isLogicallyClosed: () => boolean,
    instant = false,
  ) => {
    if (!el) return;
    clearCloseHideTimer(el);
    gsap.killTweensOf(el);
    const reduced = prefersReducedMotion();

    if (open) {
      el.hidden = false;
      el.classList.add("is-open");
      el.setAttribute("aria-hidden", "false");
      setContainerInert(el, false);
      el.style.pointerEvents = "";
      el.style.animation = "none";
      el.style.transition = "none";
      gsap.set(el, { clearProps: "opacity,transform" });
      const xClamp = computePopoverHorizontalClamp(el);

      if (instant || reduced) {
        if (xClamp !== 0) {
          gsap.set(el, { x: xClamp, opacity: 1 });
        }
        el.style.transition = "";
        return;
      }

      const startY = direction === "down" ? -6 : 6;
      const origin = direction === "down" ? "top right" : "bottom right";
      gsap.fromTo(
        el,
        { opacity: 0, x: xClamp, y: startY, scale: 0.97, transformOrigin: origin },
        {
          opacity: 1,
          x: xClamp,
          y: 0,
          scale: 1,
          duration: 0.2,
          ease: "expo.out",
          overwrite: "auto",
          onComplete: () => {
            if (!signal.aborted && !isLogicallyClosed()) {
              gsap.set(el, {
                clearProps: xClamp === 0 ? "opacity,transform" : "opacity,scale,y",
              });
              el.style.transition = "";
            }
          },
        },
      );
      return;
    }

    el.classList.remove("is-open");
    el.setAttribute("aria-hidden", "true");
    setContainerInert(el, true);
    el.style.pointerEvents = "none";

    const finalizePopoverHide = () => {
      clearCloseHideTimer(el);
      if (!isLogicallyClosed()) return;
      gsap.killTweensOf(el);
      el.hidden = true;
      gsap.set(el, { clearProps: "opacity,transform" });
      el.style.pointerEvents = "";
      el.style.animation = "";
      el.style.transition = "";
    };

    if (instant || reduced || el.hidden) {
      finalizePopoverHide();
      return;
    }

    el.style.animation = "none";
    el.style.transition = "none";
    const endY = direction === "down" ? -5 : 5;
    closeHideTimers.set(el, window.setTimeout(finalizePopoverHide, 220));
    gsap.to(el, {
      opacity: 0,
      y: endY,
      scale: 0.98,
      duration: 0.15,
      ease: "power3.out",
      overwrite: "auto",
      onComplete: finalizePopoverHide,
    });
  };

  const animateMobileSheetVisibility = (
    el: HTMLElement | null,
    open: boolean,
    instant = false,
  ) => {
    if (!el) return;
    clearCloseHideTimer(el);
    gsap.killTweensOf(el);
    const reduced = prefersReducedMotion();

    if (open) {
      el.hidden = false;
      el.classList.add("is-open");
      el.setAttribute("aria-hidden", "false");
      setContainerInert(el, false);
      el.style.pointerEvents = "";
      el.style.animation = "none";
      el.style.transition = "none";
      if (instant || reduced) {
        gsap.set(el, { clearProps: "opacity,transform" });
        el.style.animation = "";
        el.style.transition = "";
        return;
      }
      gsap.fromTo(
        el,
        { opacity: 0, y: -8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.26,
          ease: "expo.out",
          overwrite: "auto",
          onComplete: () => {
            if (!signal.aborted && mobileNavOpen) {
              gsap.set(el, { clearProps: "opacity,transform" });
              el.style.animation = "";
              el.style.transition = "";
            }
          },
        },
      );
      return;
    }

    el.classList.remove("is-open");
    el.setAttribute("aria-hidden", "true");
    setContainerInert(el, true);
    el.style.pointerEvents = "none";

    const finalizeSheetHide = () => {
      clearCloseHideTimer(el);
      if (mobileNavOpen) return;
      gsap.killTweensOf(el);
      el.hidden = true;
      gsap.set(el, { clearProps: "opacity,transform" });
      el.style.pointerEvents = "";
      el.style.animation = "";
      el.style.transition = "";
    };

    if (instant || reduced || el.hidden) {
      finalizeSheetHide();
      return;
    }
    el.style.animation = "none";
    el.style.transition = "none";
    closeHideTimers.set(el, window.setTimeout(finalizeSheetHide, 230));
    gsap.to(el, {
      opacity: 0,
      y: -6,
      duration: 0.16,
      ease: "power3.out",
      overwrite: "auto",
      onComplete: finalizeSheetHide,
    });
  };

  const revealHeaderImmediately = (syncScrolledGlass = true): void => {
    if (!hudTop) return;
    const prevTransition = hudTop.style.transition;
    hudTop.style.transition = "none";
    hudTop.dataset.hidden = "false";
    hudTop.classList.remove("is-header-hidden", "is-hidden-nav", "is-nav-hidden");
    gsap.killTweensOf(hudTop);
    gsap.set(hudTop, { yPercent: 0, clearProps: "transform,opacity" });
    if (
      syncScrolledGlass &&
      typeof window !== "undefined" &&
      Number.isFinite(window.scrollY) &&
      window.scrollY > 40
    ) {
      hudTop.classList.add("is-scrolled");
      hudTop.dataset.scrolled = "true";
    }
    // Commit opacity: 1 and transform: none synchronously before restoring transitions
    void hudTop.offsetHeight;
    hudTop.style.transition = prevTransition;
  };

  const setNavMoreOpen = (
    open: boolean,
    restoreFocus = false,
    focusInitialItem?: "first" | "last",
    instant = false,
  ) => {
    if (open === navMoreOpen) {
      if (open) {
        revealHeaderImmediately(true);
        if (focusInitialItem) {
          focusPopoverItem(navMoreMenu, focusInitialItem, false);
        }
      } else if (!open && instant && navMoreMenu && !navMoreMenu.hidden) {
        animatePopoverVisibility(navMoreMenu, false, "down", () => !navMoreOpen, true);
      }
      return;
    }
    navMoreOpen = open;
    if (open) {
      ensureUIChromeStyles();
      ensurePopoverStateObserved("navMore");
      dismissDragHint(true);
      setPrototypeTooltipOpen(false);
      navMoreReturnFocus = isEligibleReturnFocus(navMoreBtn, navMoreMenu)
        ? navMoreBtn
        : captureSafeReturnFocus(navMoreBtn, navMoreMenu);
      closePartRailIfOpen();
      revealHeaderImmediately(true);
      syncToggleStateBadges(navMoreMenu, false);
    }
    animatePopoverVisibility(
      navMoreMenu,
      open,
      "down",
      () => !navMoreOpen,
      instant,
    );
    navMoreBtn?.classList.toggle("is-active", open);
    navMoreBtn?.setAttribute("aria-expanded", open ? "true" : "false");
    syncHeaderMenuLockClass();

    if (open) {
      resetRovingTabIndex(navMoreMenu);
      if (focusInitialItem) {
        focusPopoverItem(navMoreMenu, focusInitialItem, false);
      }
    } else {
      const captured = navMoreReturnFocus;
      navMoreReturnFocus = null;
      if (restoreFocus) {
        headerHasExplicitFocus = true;
        restoreFocusSafely(
          captured,
          [navMoreBtn, mobileNavToggleBtn],
          navMoreMenu,
        );
      } else {
        const active = document.activeElement as HTMLElement | null;
        if (active && navMoreMenu?.contains(active)) {
          headerHasExplicitFocus = false;
          active.blur();
        } else if (
          active &&
          active === navMoreBtn &&
          !lastInteractionWasKeyboard &&
          !isKeyboardFocusedElement(navMoreBtn)
        ) {
          headerHasExplicitFocus = false;
          active.blur();
        }
      }
    }
  };

  const setViewMenuOpen = (
    open: boolean,
    restoreFocus = false,
    focusInitialItem?: "first" | "last",
    instant = false,
  ) => {
    if (open === viewMenuOpen) {
      if (open && focusInitialItem) {
        focusPopoverItem(viewMenuPopover, focusInitialItem, false);
      } else if (!open && instant && viewMenuPopover && !viewMenuPopover.hidden) {
        animatePopoverVisibility(
          viewMenuPopover,
          false,
          "up",
          () => !viewMenuOpen,
          true,
        );
      }
      return;
    }
    viewMenuOpen = open;
    if (open) {
      ensureUIChromeStyles();
      ensureBuildStageChromeWired();
      ensurePopoverStateObserved("viewMenu");
      dismissDragHint(true);
      setPrototypeTooltipOpen(false);
      viewMenuReturnFocus = isEligibleReturnFocus(viewMenuBtn, viewMenuPopover)
        ? viewMenuBtn
        : captureSafeReturnFocus(viewMenuBtn, viewMenuPopover);
      closePartRailIfOpen();
      syncToggleStateBadges(viewMenuPopover, false);
    }
    animatePopoverVisibility(
      viewMenuPopover,
      open,
      "up",
      () => !viewMenuOpen,
      instant,
    );
    viewMenuBtn?.classList.toggle("is-open", open);
    viewMenuBtn?.classList.toggle("is-active", open);
    viewMenuBtn?.setAttribute("aria-expanded", open ? "true" : "false");

    if (open) {
      resetRovingTabIndex(viewMenuPopover);
      if (focusInitialItem) {
        focusPopoverItem(viewMenuPopover, focusInitialItem, false);
      }
    } else {
      const captured = viewMenuReturnFocus;
      viewMenuReturnFocus = null;
      if (restoreFocus) {
        restoreFocusSafely(captured, [viewMenuBtn], viewMenuPopover);
      } else {
        const active = document.activeElement as HTMLElement | null;
        if (active && viewMenuPopover?.contains(active)) {
          active.blur();
        }
      }
    }
  };

  const focusMobileNavTarget = (
    which: "first" | "active" | "last" = "first",
  ) => {
    if (!mobileNavSheet) return;
    const focusables = getFocusableElements(mobileNavSheet);
    if (focusables.length === 0) {
      if (!mobileNavSheet.hasAttribute("tabindex")) {
        mobileNavSheet.setAttribute("tabindex", "-1");
      }
      mobileNavSheet.focus({ preventScroll: true });
      return;
    }
    if (which === "last") {
      focusables[focusables.length - 1].focus({ preventScroll: true });
      return;
    }
    if (which === "active") {
      const activeChapterLink =
        mobileNavLinks.find(
          (el) =>
            (el.getAttribute("aria-current") === "true" ||
              el.classList.contains("is-active")) &&
            isElementVisibleFocusable(el),
        ) ??
        mobileNavLinks.find((el) => isElementVisibleFocusable(el)) ??
        focusables[0];
      activeChapterLink.focus({ preventScroll: true });
      return;
    }
    focusables[0].focus({ preventScroll: true });
  };

  const setMobileNavOpen = (
    open: boolean,
    restoreFocus = false,
    instant = false,
    triggerOverride: HTMLElement | null = null,
    focusInitialItem: "first" | "active" | "last" = "first",
  ) => {
    if (open === mobileNavOpen) {
      if (open) {
        focusMobileNavTarget(focusInitialItem);
      } else {
        releaseMobileNavScrollLock();
        if (instant && mobileNavSheet && !mobileNavSheet.hidden) {
          animateMobileSheetVisibility(mobileNavSheet, false, true);
        }
      }
      return;
    }
    mobileNavOpen = open;
    if (open) {
      ensureUIChromeStyles();
      ensureMobileNavSheetWired();
      dismissDragHint(true);
      setPrototypeTooltipOpen(false);
      const preferredTrigger =
        triggerOverride && isEligibleReturnFocus(triggerOverride, mobileNavSheet)
          ? triggerOverride
          : isEligibleReturnFocus(mobileNavToggleBtn, mobileNavSheet)
            ? mobileNavToggleBtn
            : null;
      mobileNavReturnFocus =
        preferredTrigger ??
        captureSafeReturnFocus(
          [mobileNavToggleBtn, navMoreBtn],
          mobileNavSheet,
        );
      closePartRailIfOpen();
      syncMobileNavActiveLink();
    } else {
      // Release chrome scroll lock BEFORE onMobileNavStateChange(false) so Lenis restores
      // the true original documentElement overflow in strict LIFO order.
      releaseMobileNavScrollLock();
    }
    animateMobileSheetVisibility(mobileNavSheet, open, instant);
    for (const btn of mobileNavToggleBtns) {
      btn.classList.toggle("is-active", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.setAttribute(
        "aria-label",
        open ? "Close navigation menu" : "Open navigation menu",
      );
    }
    syncHeaderMenuLockClass();
    onMobileNavStateChange(open);
    if (open) {
      // Acquire body/touch/wheel scroll lock AFTER onMobileNavStateChange(true) so lenis.stop()
      // snapshots the unmodified documentElement overflow instead of our own "hidden" lock.
      acquireMobileNavScrollLock();
    }

    if (open && mobileNavSheet) {
      focusMobileNavTarget(focusInitialItem);
    } else if (!open) {
      const captured = mobileNavReturnFocus;
      mobileNavReturnFocus = null;
      if (restoreFocus) {
        restoreFocusSafely(
          captured,
          [mobileNavToggleBtn, navMoreBtn],
          mobileNavSheet,
        );
      } else {
        const active = document.activeElement as HTMLElement | null;
        if (active && mobileNavSheet?.contains(active)) {
          active.blur();
        }
      }
    }
  };

  const enforceSafeShortcutsReturnFocus = (
    captured: HTMLElement | null,
    forceRestore: boolean,
  ) => {
    if (!shortcutsModal) return;
    const active = document.activeElement as HTMLElement | null;
    const landedUnsafely = Boolean(
      active &&
        active !== document.body &&
        active !== document.documentElement &&
        (active.closest(UNSAFE_RETURN_FOCUS_SELECTOR) ||
          shortcutsModal.contains(active) ||
          !isElementVisibleFocusable(active)),
    );
    const lostFocus =
      !active ||
      active === document.body ||
      active === document.documentElement;

    if (landedUnsafely && active && active !== document.body) {
      active.blur();
    }

    if (landedUnsafely || (forceRestore && lostFocus)) {
      restoreFocusSafely(
        captured,
        [navMoreBtn, mobileNavToggleBtn],
        shortcutsModal,
      );
    }
  };

  const getBtnOpenShortcuts = (): HTMLButtonElement | null => btnOpenShortcuts;

  const ensureShortcutsModalHydrated = () => {
    if (shortcutsHydrated || !shortcutsModal) return;
    shortcutsHydrated = true;
    btnOpenShortcuts =
      (document.getElementById("btn-open-shortcuts") as HTMLButtonElement | null) ??
      null;
    shortcutsCloseBtn =
      shortcutsModal.querySelector<HTMLButtonElement>(
        "#shortcuts-close, .shortcuts-modal-close",
      ) ?? null;
    shortcutsModalCard =
      shortcutsModal.querySelector<HTMLElement>(".shortcuts-modal-card") ?? null;

    // Verify every listed shortcut in ? modal matches an active feature (Spec 6)
    const hasTour = Boolean(document.getElementById("btn-guided-tour"));
    const hasCameraPresets = Boolean(
      document.querySelector("#camera-preset-bar .camera-preset-btn"),
    );
    const hasFilm = Boolean(document.getElementById("action-film-video"));
    const hasSpecs = Boolean(document.getElementById("spec-drawer"));
    const hasAudio = Boolean(document.getElementById("btn-toggle-audio"));
    const filmGroup = shortcutsModal.querySelector<HTMLElement>(
      "#shortcuts-film-group",
    );
    if (filmGroup && !hasFilm) {
      filmGroup.hidden = true;
    }
    shortcutsModal
      .querySelectorAll<HTMLElement>(".shortcut-row")
      .forEach((row) => {
        const insideFilmGroup = Boolean(filmGroup && filmGroup.contains(row));
        const kbdText = Array.from(row.querySelectorAll("kbd"))
          .map((k) => k.textContent?.trim().toUpperCase() ?? "")
          .join(" ");
        if (!hasTour && kbdText === "T") {
          row.hidden = true;
        }
        if (
          !hasCameraPresets &&
          (kbdText === "[ ]" || kbdText === "[" || kbdText === "]")
        ) {
          row.hidden = true;
        }
        if (!insideFilmGroup && !hasSpecs && kbdText === "B") {
          row.hidden = true;
        }
        if (!insideFilmGroup && !hasAudio && kbdText === "M") {
          row.hidden = true;
        }
      });
  };

  const syncShortcutsModalState = () => {
    if (!shortcutsModal) return;
    const nowOpen = isShortcutsOpenNow();
    if (nowOpen === shortcutsModalOpen) return;

    shortcutsModalOpen = nowOpen;
    if (nowOpen) {
      ensureShortcutsModalHydrated();
      dismissDragHint(true);
      setNavMoreOpen(false, false);
      setViewMenuOpen(false, false);
      setMobileNavOpen(false, false);
      if (!shortcutsReturnFocus) {
        shortcutsReturnFocus = captureSafeReturnFocus(
          [navMoreBtn, mobileNavToggleBtn],
          shortcutsModal,
        );
      }
      setContainerInert(shortcutsModal, false);
      shortcutsModal.setAttribute("aria-hidden", "false");
      btnOpenShortcuts?.setAttribute("aria-expanded", "true");

      const active = document.activeElement as HTMLElement | null;
      if (!active || !shortcutsModal.contains(active)) {
        if (isElementVisibleFocusable(shortcutsCloseBtn)) {
          shortcutsCloseBtn.focus({ preventScroll: true });
        } else {
          const focusables = getFocusableElements(shortcutsModal);
          if (focusables.length > 0) {
            focusables[0].focus({ preventScroll: true });
          } else {
            if (!shortcutsModal.hasAttribute("tabindex")) {
              shortcutsModal.setAttribute("tabindex", "-1");
            }
            shortcutsModal.focus({ preventScroll: true });
          }
        }
      }
    } else {
      setContainerInert(shortcutsModal, true);
      shortcutsModal.setAttribute("aria-hidden", "true");
      btnOpenShortcuts?.setAttribute("aria-expanded", "false");
      const captured = shortcutsReturnFocus;
      shortcutsReturnFocus = null;
      enforceSafeShortcutsReturnFocus(captured, true);
    }
  };

  const closeShortcutsModalSafely = (restoreFocus = true) => {
    if (!shortcutsModal || !isShortcutsOpenNow()) return;
    ensureShortcutsModalHydrated();
    // Arm capture-phase focusin shield synchronously before delegating to #shortcuts-close
    shortcutsModalOpen = true;
    const captured = shortcutsReturnFocus;
    // Delegate to the modal's close button first so main.ts syncs Lenis & <main> inert cleanly
    if (shortcutsCloseBtn) {
      shortcutsCloseBtn.click();
    }
    // Standalone fallback if main.ts did not close the modal via #shortcuts-close
    if (isShortcutsOpenNow()) {
      shortcutsModal.classList.remove("is-open");
      shortcutsModal.hidden = true;
      shortcutsModal.setAttribute("aria-hidden", "true");
    }
    shortcutsModalOpen = false;
    shortcutsReturnFocus = null;
    setContainerInert(shortcutsModal, true);
    btnOpenShortcuts?.setAttribute("aria-expanded", "false");
    enforceSafeShortcutsReturnFocus(captured, restoreFocus);
  };

  const ensurePopoverStateObserved = (which: "navMore" | "viewMenu") => {
    if (typeof MutationObserver === "undefined") return;
    if (!popoverStateObserver) {
      popoverStateObserver = new MutationObserver((mutations) => {
        let updateNavMore = false;
        let updateViewMenu = false;
        for (const m of mutations) {
          const target = m.target as Node | null;
          if (!target) continue;
          if (navMoreMenu && navMoreMenu.contains(target)) {
            updateNavMore = true;
          }
          if (viewMenuPopover && viewMenuPopover.contains(target)) {
            updateViewMenu = true;
          }
        }
        if (updateNavMore) syncToggleStateBadges(navMoreMenu, navMoreOpen);
        if (updateViewMenu) {
          syncToggleStateBadges(viewMenuPopover, viewMenuOpen);
          syncViewMenuActiveCountFromDOM(true);
        }
      });
    }
    if (which === "navMore" && navMoreMenu && !navMoreObserved) {
      navMoreObserved = true;
      popoverStateObserver.observe(navMoreMenu, {
        attributes: true,
        attributeFilter: ["aria-pressed", "class"],
        subtree: true,
      });
    }
    if (which === "viewMenu" && viewMenuPopover && !viewMenuObserved) {
      viewMenuObserved = true;
      popoverStateObserver.observe(viewMenuPopover, {
        attributes: true,
        attributeFilter: ["aria-pressed", "class"],
        subtree: true,
      });
    }
  };

  if (navMoreBtn && navMoreMenu) {
    if (!navMoreMenu.hidden) {
      navMoreMenu.hidden = true;
    }
    navMoreMenu.setAttribute("aria-hidden", "true");
    setContainerInert(navMoreMenu, true);
    navMoreBtn.setAttribute("aria-expanded", "false");
    if (!navMoreBtn.hasAttribute("aria-haspopup")) {
      navMoreBtn.setAttribute("aria-haspopup", "true");
    }
    if (!navMoreBtn.hasAttribute("aria-controls") && navMoreMenu.id) {
      navMoreBtn.setAttribute("aria-controls", navMoreMenu.id);
    }
    navMoreBtn.addEventListener(
      "click",
      (e) => {
        e.stopPropagation();
        setViewMenuOpen(false);
        setMobileNavOpen(false);
        const openingViaKeyboard = e.detail === 0;
        setNavMoreOpen(
          !navMoreOpen,
          openingViaKeyboard,
          openingViaKeyboard ? "first" : undefined,
        );
      },
      { signal },
    );
    navMoreBtn.addEventListener(
      "keydown",
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === "Escape" && navMoreOpen) {
          e.preventDefault();
          e.stopPropagation();
          setNavMoreOpen(false, true);
          return;
        }
        if (
          e.key === "ArrowDown" ||
          e.key === "ArrowUp" ||
          (navMoreOpen && (e.key === "Home" || e.key === "End"))
        ) {
          e.preventDefault();
          setViewMenuOpen(false);
          setMobileNavOpen(false);
          setNavMoreOpen(
            true,
            false,
            e.key === "ArrowUp" || e.key === "End" ? "last" : "first",
          );
        }
      },
      { signal },
    );
    const onNavMoreFocusOut = (e: FocusEvent) => {
      if (!navMoreOpen) return;
      const nextFocus = e.relatedTarget as Node | null;
      if (
        nextFocus &&
        !navMoreMenu.contains(nextFocus) &&
        !navMoreBtn.contains(nextFocus)
      ) {
        setNavMoreOpen(false, false);
      }
    };
    navMoreBtn.addEventListener("focusout", onNavMoreFocusOut, { signal });
    navMoreMenu.addEventListener("focusout", onNavMoreFocusOut, { signal });
    navMoreMenu.addEventListener(
      "keydown",
      (e) =>
        handlePopoverMenuKeydown(e, navMoreMenu, () =>
          setNavMoreOpen(false, true),
        ),
      { signal },
    );
    navMoreMenu.addEventListener(
      "click",
      (e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("#btn-open-shortcuts, [data-close-nav-more]")) {
          setNavMoreOpen(false, false);
        }
      },
      { signal },
    );
  }

  const ensureMobileNavSheetWired = () => {
    if (mobileNavSheetWired || !mobileNavSheet) return;
    mobileNavSheetWired = true;
    mobileNavLinks = Array.from(
      mobileNavSheet.querySelectorAll<HTMLElement>(
        ".mobile-nav-link, [data-chapter], [data-scroll-chapter]",
      ),
    );
    const mobileNavCloseBtns = Array.from(
      mobileNavSheet.querySelectorAll<HTMLButtonElement>(
        "#btn-mobile-nav-close, [data-mobile-nav-close]",
      ),
    );
    syncMobileNavActiveLink();

    const desktopChapterNav =
      hudTop?.querySelector<HTMLElement>(".chapter-nav") ??
      document.querySelector<HTMLElement>(".chapter-nav");
    if (desktopChapterNav && typeof MutationObserver !== "undefined") {
      chapterNavObserver = new MutationObserver(() => {
        if (mobileNavOpen) {
          syncMobileNavActiveLink();
        }
      });
      chapterNavObserver.observe(desktopChapterNav, {
        attributes: true,
        attributeFilter: ["aria-current", "class"],
        subtree: true,
      });
    }

    for (const closeBtn of mobileNavCloseBtns) {
      closeBtn.addEventListener(
        "click",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          setMobileNavOpen(false, true);
        },
        { signal },
      );
    }
    const mobileNavLinksWrap =
      mobileNavSheet.querySelector<HTMLElement>(".mobile-nav-links");
    mobileNavSheet.addEventListener(
      "keydown",
      (e) => {
        if (!mobileNavOpen) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setMobileNavOpen(false, true);
          return;
        }
        handlePopoverArrowKeys(e, mobileNavSheet, false);
      },
      { signal },
    );
    mobileNavSheet.addEventListener(
      "click",
      (e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;

        // 1. Chapter navigation link/button: instant close + scroll-lock release, then smooth chapter jump
        const chapterEl = target.closest<HTMLElement>(
          "[data-chapter], [data-scroll-chapter], a[href^='#']",
        );
        if (chapterEl) {
          const ch = resolveChapterFromElement(chapterEl);
          if (ch) {
            e.preventDefault();
            if (ch === "how-built") {
              ensureBuildStageChromeWired();
            }
            syncMobileNavActiveLink(ch);
            setMobileNavOpen(false, false, true);
            onNavigateChapter(ch);
            return;
          }
        }

        // 2. Primary CTA ("Try the kitchen demo"): instant close + scroll-lock release, then smooth demo jump
        if (target.closest("[data-open-kitchen-demo='true']")) {
          e.preventDefault();
          syncMobileNavActiveLink("in-action");
          setMobileNavOpen(false, false, true);
          if (onOpenKitchenDemo) {
            onOpenKitchenDemo();
          } else {
            onNavigateChapter("in-action");
          }
          return;
        }

        // 3. Explicit close controls or backdrop taps (including empty space inside the full-screen sheet)
        if (
          target === mobileNavSheet ||
          target === mobileNavLinksWrap ||
          target.closest(
            "#btn-mobile-nav-close, [data-close-mobile-nav='true'], [data-mobile-nav-close='true'], [data-mobile-nav-backdrop]",
          )
        ) {
          e.preventDefault();
          setMobileNavOpen(false, true);
          return;
        }

        // 4. Any other anchor link inside the sheet closes cleanly
        if (target.closest("a[href]")) {
          setMobileNavOpen(false, false, true);
        }
      },
      { signal },
    );
  };

  if (mobileNavToggleBtn && mobileNavSheet) {
    if (!mobileNavSheet.hidden) {
      mobileNavSheet.hidden = true;
    }
    mobileNavSheet.setAttribute("aria-hidden", "true");
    setContainerInert(mobileNavSheet, true);
    for (const btn of mobileNavToggleBtns) {
      btn.setAttribute("aria-expanded", "false");
      if (!btn.hasAttribute("aria-haspopup")) {
        btn.setAttribute("aria-haspopup", "dialog");
      }
      if (!btn.hasAttribute("aria-controls") && mobileNavSheet.id) {
        btn.setAttribute("aria-controls", mobileNavSheet.id);
      }
    }

    for (const btn of mobileNavToggleBtns) {
      btn.addEventListener(
        "click",
        (e) => {
          e.stopPropagation();
          setNavMoreOpen(false, false, undefined, true);
          setViewMenuOpen(false, false, undefined, true);
          setMobileNavOpen(!mobileNavOpen, mobileNavOpen, false, btn);
        },
        { signal },
      );
      btn.addEventListener(
        "keydown",
        (e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "Escape" && mobileNavOpen) {
            e.preventDefault();
            e.stopPropagation();
            setMobileNavOpen(false, true);
            return;
          }
          if (
            e.key === "ArrowDown" ||
            e.key === "ArrowUp" ||
            (mobileNavOpen && (e.key === "Home" || e.key === "End"))
          ) {
            e.preventDefault();
            setNavMoreOpen(false, false, undefined, true);
            setViewMenuOpen(false, false, undefined, true);
            const targetFocus =
              e.key === "ArrowUp" || e.key === "End"
                ? "last"
                : e.key === "Home"
                  ? "first"
                  : "active";
            setMobileNavOpen(true, false, false, btn, targetFocus);
          }
        },
        { signal },
      );
    }
  }

  const invalidateStageMaxScroll = () => {
    cachedStageMaxScroll = 0;
  };

  const getStageMaxScroll = (): number => {
    if (cachedStageMaxScroll > 0) return cachedStageMaxScroll;
    const vh = Math.max(window.innerHeight || 0, 1);
    if (!cachedScrollSpacerEl || !cachedScrollSpacerEl.isConnected) {
      cachedScrollSpacerEl = document.querySelector<HTMLElement>(".scroll-spacer");
    }
    const spacerH = cachedScrollSpacerEl?.offsetHeight ?? 0;
    if (spacerH > vh) {
      cachedStageMaxScroll = Math.max(spacerH - vh, 1);
      return cachedStageMaxScroll;
    }
    const docMax = Math.max(
      (document.documentElement?.scrollHeight ?? 0) - vh,
      0,
    );
    if (docMax > 0) {
      cachedStageMaxScroll = docMax;
      return cachedStageMaxScroll;
    }
    return Math.max(vh * (TIMELINE_TRACK_VH / 100 - 1), 1);
  };

  const getCurrentStageScrollRatio = (): number | null => {
    if (typeof window === "undefined" || !Number.isFinite(window.scrollY)) {
      return lastReportedScrollRatio;
    }
    const safeY = Math.max(0, window.scrollY);
    if (safeY <= 0) {
      return lastReportedScrollRatio ?? 0;
    }
    const stageMax = getStageMaxScroll();
    if (stageMax <= 0) return lastReportedScrollRatio;
    return Math.max(0, Math.min(1, safeY / stageMax));
  };

  const resolveActiveBuildStageFromDOM = (): BuildSubStage | null => {
    if (lastReportedStage) return lastReportedStage;
    const stepper =
      buildStepperEl && buildStepperEl.isConnected
        ? buildStepperEl
        : document.getElementById("build-stepper");
    if (!stepper) return null;
    const activeBtn = stepper.querySelector<HTMLElement>(
      '[data-build-stage].is-active, [data-build-stage][aria-pressed="true"], .build-step-pill.is-active, .build-step-pill[aria-pressed="true"]',
    );
    return activeBtn ? resolveBuildStageFromElement(activeBtn) : null;
  };

  const findSequentialPartLabelCard = (): HTMLElement | null => {
    if (observedSequentialCard && observedSequentialCard.isConnected) {
      return observedSequentialCard;
    }
    const howBuiltStage =
      document.getElementById("build-stage") ??
      document.getElementById("how-built");
    return (
      howBuiltStage?.querySelector<HTMLElement>(SEQUENTIAL_PART_LABEL_SELECTOR) ??
      document.querySelector<HTMLElement>(SEQUENTIAL_PART_LABEL_SELECTOR)
    );
  };

  const shouldHideSequentialPartLabel = (
    explicitScrollRatio?: number | null,
    explicitStage?: BuildSubStage | null,
  ): boolean => {
    const activeStage =
      explicitStage !== undefined
        ? explicitStage
        : resolveActiveBuildStageFromDOM();
    if (activeStage === "reassemble") {
      return true;
    }
    const ratio =
      explicitScrollRatio !== undefined
        ? explicitScrollRatio
        : getCurrentStageScrollRatio();
    return (
      ratio !== null && ratio >= SEQUENTIAL_DISASSEMBLY_WINDOW.reassembleStart
    );
  };

  const hideSequentialPartLabelCard = (card: HTMLElement | null) => {
    if (!card || !card.isConnected) return;
    lastSequentialPartId = null;
    const active = document.activeElement as HTMLElement | null;
    if (active && card.contains(active)) {
      active.blur();
    }
    const alreadyHidden =
      card.hidden &&
      card.getAttribute("aria-hidden") === "true" &&
      !card.classList.contains("is-visible");
    if (alreadyHidden) return;
    gsap.killTweensOf(card);
    card.classList.remove("is-visible");
    card.setAttribute("aria-hidden", "true");
    card.hidden = true;
    card.style.visibility = "hidden";
    card.style.opacity = "0";
  };

  // Sync #chapter-dots chapter-rail markers to the unified 1650vh timeline
  // (meet-pyro: 0.0, what-is-pyro: 0.10, how-built: 0.19, in-action: 0.69, why-pyro: 0.95).
  const syncChapterRailMarkers = () => {
    if (chapterRailMarkersSynced || signal.aborted) return;
    const rail = document.getElementById("chapter-dots");
    if (!rail) return;
    chapterDotsRailEl = rail;
    chapterRailMarkersSynced = true;
    rail.dataset.timelineVh = String(TIMELINE_TRACK_VH);
    rail
      .querySelectorAll<HTMLElement>(".chapter-dot, [data-chapter]")
      .forEach((dot) => {
        const ch = resolveChapterFromElement(dot);
        if (!ch) return;
        const ratio = CHAPTER_RAIL_MARKER_RATIOS[ch];
        dot.dataset.scrollRatio = String(ratio);
        dot.style.setProperty("--chapter-marker-ratio", String(ratio));
      });
  };

  // Sync #build-stepper build-stage jump markers to the unified 1650vh timeline
  // (assembled: 0.19, disassemble: 0.34, data-flow: 0.49, reassemble: 0.58)
  // and immediately hide the sequential disassembly counter when reassemble activates.
  const syncBuildStageJumpMarkers = () => {
    if (buildStageMarkersSynced || signal.aborted) return;
    const stepper = document.getElementById("build-stepper");
    if (!stepper) return;
    buildStepperEl = stepper;
    buildStageMarkersSynced = true;
    stepper.dataset.timelineVh = String(TIMELINE_TRACK_VH);
    stepper
      .querySelectorAll<HTMLElement>("[data-build-stage], .build-step-pill")
      .forEach((pill) => {
        const stage = resolveBuildStageFromElement(pill);
        if (!stage) return;
        const ratio = BUILD_STAGE_SCROLL_RATIOS[stage];
        pill.dataset.scrollRatio = String(ratio);
        pill.style.setProperty("--stage-ratio", String(ratio));
      });
    if (typeof MutationObserver !== "undefined" && !buildStepperObserver) {
      buildStepperObserver = new MutationObserver(() => {
        if (signal.aborted) return;
        if (resolveActiveBuildStageFromDOM() === "reassemble") {
          hideSequentialPartLabelCard(findSequentialPartLabelCard());
        }
      });
      buildStepperObserver.observe(stepper, {
        attributes: true,
        attributeFilter: ["class", "aria-pressed"],
        subtree: true,
      });
    }
  };

  // Sequential disassembly part counter presentation ("Part X of 14" tabular step header + hairline track):
  // crisp during 0.21..0.45, cleanly hidden during reassemble (>= 0.53), and strictly passive & non-focusable
  // so it never interferes with wheel hover -> click -> X -> scroll dismiss.
  const syncSequentialPartLabelCard = (card: HTMLElement) => {
    if (signal.aborted || !card.isConnected) return;
    if (shouldHideSequentialPartLabel()) {
      hideSequentialPartLabelCard(card);
      return;
    }
    const isHidden =
      card.hidden ||
      card.getAttribute("aria-hidden") === "true" ||
      !card.classList.contains("is-visible");
    if (isHidden) {
      lastSequentialPartId = null;
      return;
    }

    const entry = resolveSequentialPartEntry(card);
    if (!entry) {
      lastSequentialPartId = null;
      return;
    }

    ensureUIChromeStyles();

    let stepRow = card.querySelector<HTMLDivElement>(".part-label-step-row");
    let counterEl = card.querySelector<HTMLSpanElement>(".part-label-step-counter");
    let subsystemEl = card.querySelector<HTMLSpanElement>(".part-label-step-subsystem");
    let progressEl = card.querySelector<HTMLDivElement>(".part-label-step-progress");
    let fillEl = card.querySelector<HTMLSpanElement>(".part-label-step-fill");
    let createdStepChrome = false;

    if (!stepRow || !counterEl || !subsystemEl || !progressEl || !fillEl) {
      createdStepChrome = true;
      stepRow?.remove();
      progressEl?.remove();

      stepRow = document.createElement("div");
      stepRow.className = "part-label-step-row";
      stepRow.dataset.partStepRow = "true";

      counterEl = document.createElement("span");
      counterEl.className = "part-label-step-counter";
      counterEl.dataset.partCounter = "true";

      subsystemEl = document.createElement("span");
      subsystemEl.className = "part-label-step-subsystem";
      subsystemEl.dataset.partSubsystem = "true";

      stepRow.append(counterEl, subsystemEl);

      progressEl = document.createElement("div");
      progressEl.className = "part-label-step-progress";
      progressEl.setAttribute("aria-hidden", "true");

      fillEl = document.createElement("span");
      fillEl.className = "part-label-step-fill";
      progressEl.appendChild(fillEl);

      const nameEl = card.querySelector<HTMLElement>("[data-part-name], .part-label-name");
      if (nameEl && nameEl.parentElement === card) {
        card.insertBefore(stepRow, nameEl);
        card.insertBefore(progressEl, nameEl);
      } else {
        card.prepend(stepRow, progressEl);
      }
    }

    if (card.dataset.stepEnhanced !== "true") {
      card.dataset.stepEnhanced = "true";
    }

    if (
      !createdStepChrome &&
      lastSequentialPartId === entry.meta.id &&
      counterEl.textContent
    ) {
      return;
    }
    const prevPartId = lastSequentialPartId;
    lastSequentialPartId = entry.meta.id;

    const stepLabel = `Part ${entry.index} of ${entry.total}`;
    const ratio = (entry.index / Math.max(1, entry.total)).toFixed(4);
    card.dataset.partIndex = String(entry.index);
    card.dataset.partTotal = String(entry.total);
    counterEl.textContent = stepLabel;
    subsystemEl.textContent = entry.meta.subsystem;
    fillEl.style.setProperty("--part-step-ratio", ratio);

    if (
      prevPartId !== null &&
      !prefersReducedMotion() &&
      typeof counterEl.animate === "function"
    ) {
      counterEl.animate(
        [
          { opacity: 0.65, transform: "translate3d(0, 2px, 0)" },
          { opacity: 1, transform: "translate3d(0, 0, 0)" },
        ],
        {
          duration: 180,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        },
      );
    }
  };

  const attachSequentialPartCardObserver = (card: HTMLElement | null) => {
    if (!card || !card.isConnected || card === observedSequentialCard) return;
    sequentialPartCardObserver?.disconnect();
    observedSequentialCard = card;
    lastSequentialPartId = null;
    syncSequentialPartLabelCard(card);
    if (typeof MutationObserver === "undefined") return;
    sequentialPartCardObserver = new MutationObserver(() => {
      if (!observedSequentialCard || !observedSequentialCard.isConnected) {
        sequentialPartCardObserver?.disconnect();
        sequentialPartCardObserver = null;
        observedSequentialCard = null;
        lastSequentialPartId = null;
        return;
      }
      syncSequentialPartLabelCard(observedSequentialCard);
    });
    sequentialPartCardObserver.observe(card, {
      attributes: true,
      attributeFilter: ["data-component-id", "class", "hidden", "aria-hidden"],
    });
    const nameEl = card.querySelector<HTMLElement>("[data-part-name], .part-label-name");
    if (nameEl) {
      sequentialPartCardObserver.observe(nameEl, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
  };

  const wireSequentialDisassemblyCounter = () => {
    if (signal.aborted) return;
    const howBuiltStage =
      document.getElementById("build-stage") ??
      document.getElementById("how-built");
    const existingCard =
      howBuiltStage?.querySelector<HTMLElement>(SEQUENTIAL_PART_LABEL_SELECTOR) ??
      document.querySelector<HTMLElement>(SEQUENTIAL_PART_LABEL_SELECTOR);
    if (existingCard) {
      attachSequentialPartCardObserver(existingCard);
    }
    if (!howBuiltStage || sequentialPartHostObserver || typeof MutationObserver === "undefined") {
      return;
    }
    sequentialPartHostObserver = new MutationObserver(() => {
      if (observedSequentialCard && observedSequentialCard.isConnected) return;
      const found = howBuiltStage.querySelector<HTMLElement>(
        SEQUENTIAL_PART_LABEL_SELECTOR,
      );
      if (found) {
        attachSequentialPartCardObserver(found);
      }
    });
    sequentialPartHostObserver.observe(howBuiltStage, { childList: true });
  };

  const syncSequentialPartVisibilityForScroll = (
    scrollRatio: number | null,
    explicitStage?: BuildSubStage | null,
  ) => {
    if (signal.aborted) return;
    if (shouldHideSequentialPartLabel(scrollRatio, explicitStage)) {
      hideSequentialPartLabelCard(findSequentialPartLabelCard());
      return;
    }
    if (
      scrollRatio !== null &&
      scrollRatio >= SEQUENTIAL_DISASSEMBLY_WINDOW.start &&
      scrollRatio <= SEQUENTIAL_DISASSEMBLY_WINDOW.end
    ) {
      ensureBuildStageChromeWired();
      const card = findSequentialPartLabelCard();
      if (card) {
        if (card !== observedSequentialCard) {
          attachSequentialPartCardObserver(card);
        } else {
          syncSequentialPartLabelCard(card);
        }
      }
    }
  };

  // Lazily wire Chapter 3 How It's Built View menu, Parts list mutual exclusion,
  // build-stage jump ratios, chapter-rail markers, & sequential part counter
  // so unscrolled mobile Hero boot executes zero non-hero DOM queries or MutationObservers.
  const ensureBuildStageChromeWired = () => {
    if (buildStageChromeWired || signal.aborted) return;
    buildStageChromeWired = true;
    syncChapterRailMarkers();
    syncBuildStageJumpMarkers();
    wireSequentialDisassemblyCounter();

    viewMenuBtn =
      (document.getElementById("btn-view-menu") as HTMLButtonElement | null) ??
      (document.getElementById("btn-build-view-menu") as HTMLButtonElement | null) ??
      document.querySelector<HTMLButtonElement>("[data-view-menu-toggle]");
    viewMenuPopover =
      document.getElementById("hw-view-menu") ??
      document.getElementById("build-view-menu") ??
      document.querySelector<HTMLElement>("[data-view-menu]");
    viewMenuCountEl =
      viewMenuBtn?.querySelector<HTMLElement>("[data-view-active-count]") ?? null;
    partRailBtn =
      (document.getElementById("btn-toggle-part-rail") as HTMLButtonElement | null) ??
      null;
    partRailEl = document.getElementById("part-rail");

    if (viewMenuBtn && viewMenuPopover) {
      const btn = viewMenuBtn;
      const popover = viewMenuPopover;
      if (!popover.hidden) {
        popover.hidden = true;
      }
      popover.setAttribute("aria-hidden", "true");
      setContainerInert(popover, true);
      if (lastViewMenuActiveCount === null) {
        syncViewMenuActiveCountFromDOM(false);
      }
      btn.setAttribute("aria-expanded", "false");
      if (!btn.hasAttribute("aria-haspopup")) {
        btn.setAttribute("aria-haspopup", "true");
      }
      if (!btn.hasAttribute("aria-controls") && popover.id) {
        btn.setAttribute("aria-controls", popover.id);
      }
      btn.addEventListener(
        "click",
        (e) => {
          e.stopPropagation();
          setNavMoreOpen(false);
          setMobileNavOpen(false);
          const openingViaKeyboard = e.detail === 0;
          setViewMenuOpen(
            !viewMenuOpen,
            openingViaKeyboard,
            openingViaKeyboard ? "first" : undefined,
          );
        },
        { signal },
      );
      btn.addEventListener(
        "keydown",
        (e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "Escape" && viewMenuOpen) {
            e.preventDefault();
            e.stopPropagation();
            setViewMenuOpen(false, true);
            return;
          }
          if (
            e.key === "ArrowDown" ||
            e.key === "ArrowUp" ||
            (viewMenuOpen && (e.key === "Home" || e.key === "End"))
          ) {
            e.preventDefault();
            setNavMoreOpen(false);
            setMobileNavOpen(false);
            setViewMenuOpen(
              true,
              false,
              e.key === "ArrowUp" || e.key === "End" ? "last" : "first",
            );
          }
        },
        { signal },
      );
      const onViewMenuFocusOut = (e: FocusEvent) => {
        if (!viewMenuOpen) return;
        const nextFocus = e.relatedTarget as Node | null;
        if (
          nextFocus &&
          !popover.contains(nextFocus) &&
          !btn.contains(nextFocus)
        ) {
          setViewMenuOpen(false, false);
        }
      };
      btn.addEventListener("focusout", onViewMenuFocusOut, { signal });
      popover.addEventListener("focusout", onViewMenuFocusOut, { signal });
      popover.addEventListener(
        "keydown",
        (e) =>
          handlePopoverMenuKeydown(e, popover, () =>
            setViewMenuOpen(false, true),
          ),
        { signal },
      );
      ensurePopoverStateObserved("viewMenu");
    }

    // Clean bidirectional mutual exclusion between Parts list (#part-rail) and View/utility menus
    if (partRailBtn || partRailEl) {
      partRailBtn?.addEventListener(
        "click",
        () => {
          if (suppressPartRailMutualExclusion) return;
          if (viewMenuOpen) setViewMenuOpen(false, false);
          if (navMoreOpen) setNavMoreOpen(false, false);
        },
        { capture: true, signal },
      );
      if (typeof MutationObserver !== "undefined") {
        partRailObserver = new MutationObserver(() => {
          if (suppressPartRailMutualExclusion) return;
          if (isPartRailOpen()) {
            if (viewMenuOpen) setViewMenuOpen(false, false);
            if (navMoreOpen) setNavMoreOpen(false, false);
          }
        });
        if (partRailEl) {
          partRailObserver.observe(partRailEl, {
            attributes: true,
            attributeFilter: ["hidden", "class", "aria-hidden"],
          });
        }
        if (partRailBtn) {
          partRailObserver.observe(partRailBtn, {
            attributes: true,
            attributeFilter: ["aria-expanded", "class"],
          });
        }
      }
    }
  };

  const BUILD_STAGE_CHROME_SELECTOR =
    "#btn-view-menu, #btn-build-view-menu, [data-view-menu-toggle], #hw-view-menu, #build-view-menu, [data-view-menu], #btn-toggle-part-rail, #part-rail, .build-step-pill, [data-build-stage]";

  // Prototype No. 01 bottom-left mark: hover, keyboard focus, touch tap, WCAG Escape dismiss,
  // and viewport-safe clamping so the Gaicom AI Hackathon tooltip never clips on narrow viewports.
  if (prototypeMark && prototypeTooltip) {
    prototypeMark.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType === "touch") return;
        prototypeMarkHovered = true;
        prototypeMark.classList.remove("is-tooltip-dismissed");
        clampPrototypeTooltipPosition();
      },
      { signal },
    );
    prototypeMark.addEventListener(
      "pointerleave",
      () => {
        prototypeMarkHovered = false;
        prototypeMark.classList.remove("is-tooltip-dismissed");
      },
      { signal },
    );
    prototypeMark.addEventListener(
      "focus",
      () => {
        prototypeMark.classList.remove("is-tooltip-dismissed");
        clampPrototypeTooltipPosition();
      },
      { signal },
    );
    prototypeMark.addEventListener(
      "blur",
      () => {
        setPrototypeTooltipOpen(false);
        prototypeMark.classList.remove("is-tooltip-dismissed");
      },
      { signal },
    );
    prototypeMark.addEventListener(
      "click",
      (e) => {
        e.stopPropagation();
        setPrototypeTooltipOpen(!prototypeTooltipOpen);
      },
      { signal },
    );
    prototypeMark.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && isPrototypeTooltipActive()) {
          e.preventDefault();
          e.stopPropagation();
          dismissPrototypeTooltip();
        }
      },
      { signal },
    );
  }

  // Harden #shortcuts-modal inert/aria-hidden, safe return focus, outside click, and focus containment
  if (shortcutsModal) {
    setContainerInert(shortcutsModal, !shortcutsModalOpen);
    shortcutsModal.setAttribute(
      "aria-hidden",
      shortcutsModalOpen ? "false" : "true",
    );
    if (shortcutsModalOpen) {
      ensureShortcutsModalHydrated();
      getBtnOpenShortcuts()?.setAttribute("aria-expanded", "true");
    }

    if (typeof MutationObserver !== "undefined") {
      shortcutsObserver = new MutationObserver(() => {
        syncShortcutsModalState();
      });
      shortcutsObserver.observe(shortcutsModal, {
        attributes: true,
        attributeFilter: ["hidden", "aria-hidden", "class"],
      });
    }

    // Capture safe return focus BEFORE #shortcuts-modal opens via button click or '?' key
    document.addEventListener(
      "click",
      (e) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (target.closest("#btn-open-shortcuts")) {
          ensureShortcutsModalHydrated();
          shortcutsReturnFocus = isEligibleReturnFocus(navMoreBtn, shortcutsModal)
            ? navMoreBtn
            : captureSafeReturnFocus(
                [navMoreBtn, mobileNavToggleBtn],
                shortcutsModal,
              );
        }
      },
      { capture: true, signal },
    );

    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Tab" && isShortcutsOpenNow() && !mobileNavOpen && !isMediaModalOpen()) {
          if (trapDialogTabKey(shortcutsModal, e)) {
            e.stopPropagation();
          }
          return;
        }
        if (
          !isShortcutsOpenNow() &&
          (e.key === "?" || (e.key === "/" && e.shiftKey)) &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey
        ) {
          ensureShortcutsModalHydrated();
          shortcutsReturnFocus = captureSafeReturnFocus(
            [navMoreBtn, mobileNavToggleBtn],
            shortcutsModal,
          );
        }
      },
      { capture: true, signal },
    );

    // Arm close shield synchronously on any click inside an open #shortcuts-modal (X button or backdrop)
    shortcutsModal.addEventListener(
      "click",
      () => {
        if (isShortcutsOpenNow()) {
          ensureShortcutsModalHydrated();
          shortcutsModalOpen = true;
        }
      },
      { capture: true, signal },
    );

    // Dismiss #shortcuts-modal on clicking outside .shortcuts-modal-card (backdrop or outer shell)
    shortcutsModal.addEventListener(
      "click",
      (e) => {
        if (!isShortcutsOpenNow()) return;
        ensureShortcutsModalHydrated();
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (
          target === shortcutsModal ||
          target.dataset.closeShortcuts === "true" ||
          (shortcutsModalCard && !shortcutsModalCard.contains(target))
        ) {
          closeShortcutsModalSafely(true);
        }
      },
      { signal },
    );
  }

  // Capture-phase Tab focus trap for #mobile-nav-sheet so no nested handler can bypass containment
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab" && mobileNavOpen && mobileNavSheet) {
        if (trapDialogTabKey(mobileNavSheet, e)) {
          e.stopPropagation();
        }
      }
    },
    { capture: true, signal },
  );

  // Full keyboard Escape dismissal for overlays, popovers, tooltip, and build log plates
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      if (document.fullscreenElement) return;

      if (mobileNavOpen) {
        e.preventDefault();
        e.stopPropagation();
        setMobileNavOpen(false, true);
        return;
      }

      if (isMediaModalOpen()) return;

      if (isShortcutsOpenNow()) {
        e.preventDefault();
        e.stopPropagation();
        closeShortcutsModalSafely(true);
        return;
      }

      if (isSpecDrawerOpen()) return;

      if (navMoreOpen) {
        e.preventDefault();
        e.stopPropagation();
        setNavMoreOpen(false, true);
        return;
      }

      if (viewMenuOpen) {
        e.preventDefault();
        e.stopPropagation();
        setViewMenuOpen(false, true);
        return;
      }

      if (isPrototypeTooltipActive()) {
        e.preventDefault();
        e.stopPropagation();
        dismissPrototypeTooltip();
        return;
      }

      if (selectedBlueprintSlot !== null) {
        e.preventDefault();
        e.stopPropagation();
        const active = document.activeElement as HTMLElement | null;
        const focusInsideBuildLog = Boolean(
          active &&
            (active === document.body ||
              active === document.documentElement ||
              buildLogSection?.contains(active)),
        );
        selectBlueprintPlate(null, {
          restoreTriggerFocus: focusInsideBuildLog,
        });
      }
    },
    { signal },
  );

  // Enforce strict focus containment for #mobile-nav-sheet & #shortcuts-modal,
  // and synchronously block unsafe focus restoration into #component-callout or #part-rail
  // while #shortcuts-modal is closing.
  document.addEventListener(
    "focusin",
    (e) => {
      const target = e.target as HTMLElement | null;

      if (!buildStageChromeWired && target?.closest(BUILD_STAGE_CHROME_SELECTOR)) {
        ensureBuildStageChromeWired();
      }
      if (!buildLogEnhanced && target?.closest("#build-log")) {
        const focusedSlot =
          target.closest<HTMLElement>(".build-log-entry[data-build-log-slot]")
            ?.dataset.buildLogSlot ?? null;
        ensureBuildLogEnhanced();
        if (focusedSlot) {
          const matchingPlate = blueprintPlates.find((p) => p.slot === focusedSlot);
          if (matchingPlate && target === matchingPlate.entry) {
            matchingPlate.trigger.focus({ preventScroll: true });
          }
        }
      }

      // Synchronous shield: if #shortcuts-modal just hid during closeShortcutsModal()
      // and focus tried to return to an unsafe element (#component-callout / #part-rail),
      // intercept in capture phase before bubble-phase callout focusin can re-lock hover.
      if (
        shortcutsModal &&
        shortcutsModalOpen &&
        !isShortcutsOpenNow() &&
        target &&
        target.closest(UNSAFE_RETURN_FOCUS_SELECTOR)
      ) {
        e.stopImmediatePropagation();
        target.blur();
        const captured = shortcutsReturnFocus;
        shortcutsReturnFocus = null;
        shortcutsModalOpen = false;
        setContainerInert(shortcutsModal, true);
        btnOpenShortcuts?.setAttribute("aria-expanded", "false");
        restoreFocusSafely(
          captured,
          [navMoreBtn, mobileNavToggleBtn],
          shortcutsModal,
        );
        return;
      }

      if (mobileNavOpen && mobileNavSheet) {
        if (target && mobileNavSheet.contains(target)) return;
        const focusables = getFocusableElements(mobileNavSheet);
        if (focusables.length > 0) {
          focusables[0].focus({ preventScroll: true });
        } else {
          if (!mobileNavSheet.hasAttribute("tabindex")) {
            mobileNavSheet.setAttribute("tabindex", "-1");
          }
          mobileNavSheet.focus({ preventScroll: true });
        }
        return;
      }

      if (
        shortcutsModal &&
        isShortcutsOpenNow() &&
        !isMediaModalOpen()
      ) {
        shortcutsModalOpen = true;
        setContainerInert(shortcutsModal, false);
        if (target && shortcutsModal.contains(target)) return;
        const focusables = getFocusableElements(shortcutsModal);
        if (focusables.length > 0) {
          focusables[0].focus({ preventScroll: true });
        } else {
          if (!shortcutsModal.hasAttribute("tabindex")) {
            shortcutsModal.setAttribute("tabindex", "-1");
          }
          shortcutsModal.focus({ preventScroll: true });
        }
      }
    },
    { capture: true, signal },
  );

  // Close popovers, mobile sheet, and shortcuts modal on outside pointerdown
  document.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target as Node | null;
      if (!target) return;
      const targetEl = target instanceof HTMLElement ? target : null;
      if (!buildStageChromeWired && targetEl?.closest(BUILD_STAGE_CHROME_SELECTOR)) {
        ensureBuildStageChromeWired();
      }
      if (!buildLogEnhanced && targetEl?.closest("#build-log")) {
        ensureBuildLogEnhanced();
      }

      if (
        mobileNavOpen &&
        mobileNavSheet &&
        !mobileNavSheet.contains(target) &&
        !mobileNavToggleBtns.some((btn) => btn.contains(target))
      ) {
        setMobileNavOpen(false, true);
      }

      if (
        navMoreOpen &&
        navMoreMenu &&
        navMoreBtn &&
        !navMoreMenu.contains(target) &&
        !navMoreBtn.contains(target)
      ) {
        setNavMoreOpen(false, false);
      }

      if (
        viewMenuOpen &&
        viewMenuPopover &&
        viewMenuBtn &&
        !viewMenuPopover.contains(target) &&
        !viewMenuBtn.contains(target)
      ) {
        setViewMenuOpen(false, false);
      }

      if (
        prototypeTooltipOpen &&
        prototypeMark &&
        !prototypeMark.contains(target)
      ) {
        setPrototypeTooltipOpen(false);
      }

      if (
        shortcutsModal &&
        isShortcutsOpenNow() &&
        shortcutsModalCard &&
        !shortcutsModalCard.contains(target) &&
        !btnOpenShortcuts?.contains(target) &&
        !shortcutsModal.contains(target)
      ) {
        closeShortcutsModalSafely(true);
      }
    },
    { capture: true, signal },
  );

  // 5b. Desktop header auto-hide/reveal hysteresis over #build-log & #site-footer,
  //     plus anchor-click overlay cleanup & focus preservation (SPEC §3.4 & §4.5).
  let headerScrollLastY =
    typeof window !== "undefined" && Number.isFinite(window.scrollY)
      ? Math.max(0, window.scrollY)
      : 0;
  let headerScrollAccumDelta = 0;
  let headerScrollAccumDir: -1 | 0 | 1 = 0;
  let headerLastToggleMs = 0;
  let pendingFooterAnchorHide = false;
  let pendingFooterAnchorTimer: number | null = null;
  let headerPointerBlurTimer: number | null = null;

  hudTop?.addEventListener(
    "pointerdown",
    () => {
      lastHeaderPointerDownMs = performance.now();
    },
    { capture: true, passive: true, signal },
  );

  document.addEventListener(
    "keydown",
    (e) => {
      if (
        e.key === "Tab" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "Home" ||
        e.key === "End" ||
        e.key === "Enter" ||
        e.key === " " ||
        e.key === "Escape"
      ) {
        lastInteractionWasKeyboard = true;
      }
    },
    { capture: true, signal },
  );
  document.addEventListener(
    "pointerdown",
    () => {
      lastInteractionWasKeyboard = false;
    },
    { capture: true, passive: true, signal },
  );

  const isHeaderCurrentlyHidden = (): boolean =>
    Boolean(
      hudTop &&
        (hudTop.classList.contains("is-header-hidden") ||
          hudTop.dataset.hidden === "true"),
    );

  const hasOpenMenuInHeader = (): boolean =>
    Boolean(
      navMoreOpen ||
        mobileNavOpen ||
        hudTop?.querySelector('[aria-expanded="true"]'),
    );

  const hasKeyboardFocusInHeader = (): boolean => {
    if (!hudTop) return false;
    const active = document.activeElement as HTMLElement | null;
    if (!active || !hudTop.contains(active)) return false;
    if (navMoreOpen && navMoreMenu?.contains(active)) return true;
    return (
      headerHasExplicitFocus ||
      lastInteractionWasKeyboard ||
      isKeyboardFocusedElement(active)
    );
  };

  const blurStalePointerFocusInHeader = (): void => {
    if (
      !hudTop ||
      headerHasExplicitFocus ||
      lastInteractionWasKeyboard ||
      hasOpenMenuInHeader()
    ) {
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    if (!active || !hudTop.contains(active)) return;
    if (isKeyboardFocusedElement(active)) return;
    active.blur();
  };

  let cachedFooterBuildLogEl: HTMLElement | null = null;
  let cachedSiteFooterEl: HTMLElement | null = null;

  const getFooterZoneMetrics = (): {
    inFooterZone: boolean;
    overlappingHeading: boolean;
    nearDocBottom: boolean;
    docMax: number;
  } => {
    const hudHeight = Math.max(56, Math.ceil(hudTop?.offsetHeight || 64));
    if (!cachedFooterBuildLogEl || !cachedFooterBuildLogEl.isConnected) {
      cachedFooterBuildLogEl = document.getElementById("build-log");
    }
    if (!cachedSiteFooterEl || !cachedSiteFooterEl.isConnected) {
      cachedSiteFooterEl = document.getElementById("site-footer");
    }
    const buildLogRect = cachedFooterBuildLogEl?.getBoundingClientRect() ?? null;
    const footerRect = cachedSiteFooterEl?.getBoundingClientRect() ?? null;
    const vh = Math.max(window.innerHeight, 1);
    const docMax = Math.max(
      (document.documentElement?.scrollHeight ?? 0) - vh,
      0,
    );
    const scrollY = Number.isFinite(window.scrollY)
      ? Math.max(0, window.scrollY)
      : 0;

    const overlappingHeading = Boolean(
      (buildLogRect &&
        buildLogRect.top <= hudHeight + HEADER_FLOW_OVERLAP_MARGIN_PX &&
        buildLogRect.bottom > 0) ||
        (footerRect &&
          footerRect.top <= hudHeight + HEADER_FLOW_OVERLAP_MARGIN_PX &&
          footerRect.bottom > 0),
    );
    const nearDocBottom =
      docMax > vh &&
      scrollY >= docMax - Math.max(200, Math.round(vh * 0.3)) &&
      Boolean(buildLogRect || footerRect);
    const inFooterZone =
      overlappingHeading ||
      nearDocBottom ||
      Boolean(buildLogRect && buildLogRect.top <= vh * 0.42);

    return { inFooterZone, overlappingHeading, nearDocBottom, docMax };
  };

  const syncHeaderThemeOverFlow = (inFooterZone: boolean): void => {
    if (!hudTop || !inFooterZone) return;
    // #build-log and #site-footer live on pure --bg (#000000) dark studio canvas;
    // ensure scrolled studio glass legibility whenever the header reveals here.
    if (hudTop.dataset.theme !== "studio") {
      hudTop.dataset.theme = "studio";
    }
    if (hudTop.classList.contains("is-in-action")) {
      hudTop.classList.remove("is-in-action");
    }
    hudTop.classList.add("is-scrolled");
    hudTop.dataset.scrolled = "true";
  };

  const setChromeHeaderHidden = (hidden: boolean, instant = false): void => {
    if (!hudTop) return;
    const isMobileViewport = window.innerWidth <= MOBILE_BREAKPOINT_PX;
    const reduced = prefersReducedMotion();
    const lockedOpen = hasOpenMenuInHeader() || hasKeyboardFocusInHeader();
    const effectiveHidden =
      hidden && !isMobileViewport && !reduced && !lockedOpen;

    if (effectiveHidden) {
      blurStalePointerFocusInHeader();
    }

    const currentlyHidden = isHeaderCurrentlyHidden();
    hudTop.dataset.hidden = effectiveHidden ? "true" : "false";
    hudTop.classList.toggle("is-header-hidden", effectiveHidden);
    hudTop.classList.toggle("is-hidden-nav", effectiveHidden);
    hudTop.classList.toggle("is-nav-hidden", effectiveHidden);

    if (instant || reduced || isMobileViewport) {
      gsap.killTweensOf(hudTop);
      if (effectiveHidden) {
        gsap.set(hudTop, { yPercent: -108 });
      } else {
        gsap.set(hudTop, { yPercent: 0, clearProps: "transform" });
      }
      return;
    }

    if (effectiveHidden === currentlyHidden) {
      if (!effectiveHidden) {
        gsap.set(hudTop, { clearProps: "transform" });
      }
      return;
    }

    headerLastToggleMs = performance.now();
    gsap.to(hudTop, {
      yPercent: effectiveHidden ? -108 : 0,
      duration: effectiveHidden ? 0.32 : 0.28,
      ease: effectiveHidden ? "power3.out" : "expo.out",
      overwrite: "auto",
      onComplete: () => {
        if (!signal.aborted && hudTop && hudTop.dataset.hidden !== "true") {
          gsap.set(hudTop, { clearProps: "transform" });
        }
      },
    });
  };

  const clearPendingFooterAnchor = () => {
    pendingFooterAnchorHide = false;
    if (pendingFooterAnchorTimer !== null) {
      window.clearTimeout(pendingFooterAnchorTimer);
      pendingFooterAnchorTimer = null;
    }
  };

  const focusFlowDestination = (hash: string): void => {
    const cleanId = hash.replace(/^#/, "").trim();
    if (!cleanId) return;
    let target: HTMLElement | null = null;
    if (cleanId === "build-log") {
      target =
        document.getElementById("build-log-heading") ??
        document.getElementById("build-log");
    } else if (cleanId === "site-footer") {
      target = document.getElementById("site-footer");
    } else if (cleanId === "main-content") {
      target = document.getElementById("main-content");
    }
    if (!target || target.closest(UNSAFE_RETURN_FOCUS_SELECTOR)) return;
    if (!target.hasAttribute("tabindex") && !target.matches(FOCUSABLE_SELECTOR)) {
      target.setAttribute("tabindex", "-1");
    }
    target.focus({ preventScroll: true });
  };

  // Capture-phase anchor & chapter link handler so open mobile sheets or utility
  // popovers close cleanly BEFORE Lenis processes the click and focus lands safely.
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (!buildStageChromeWired && target.closest(BUILD_STAGE_CHROME_SELECTOR)) {
        ensureBuildStageChromeWired();
      }
      if (!buildLogEnhanced && target.closest("#build-log")) {
        ensureBuildLogEnhanced();
      }

      const anchor = target.closest<HTMLAnchorElement>("a[href^='#']");
      if (anchor) {
        const rawHref = anchor.getAttribute("href")?.trim() ?? "";
        const hashId = rawHref.replace(/^#/, "").trim().toLowerCase();
        const isFlowAnchor =
          hashId === "build-log" ||
          hashId === "site-footer" ||
          hashId === "top" ||
          hashId === "main-content" ||
          isValidChapterValue(hashId);

        if (isFlowAnchor) {
          dismissDragHint(true);
          if (navMoreOpen) setNavMoreOpen(false, false);
          if (viewMenuOpen) setViewMenuOpen(false, false);
          if (mobileNavOpen) setMobileNavOpen(false, false);

          if (hashId === "how-built") {
            ensureBuildStageChromeWired();
          }
          if (hashId === "build-log") {
            ensureBuildLogEnhanced();
          }

          if (hashId === "build-log" || hashId === "site-footer") {
            blurStalePointerFocusInHeader();
            pendingFooterAnchorHide = true;
            if (pendingFooterAnchorTimer !== null) {
              window.clearTimeout(pendingFooterAnchorTimer);
            }
            pendingFooterAnchorTimer = window.setTimeout(() => {
              pendingFooterAnchorTimer = null;
              if (signal.aborted) return;
              const { inFooterZone } = getFooterZoneMetrics();
              if (pendingFooterAnchorHide && inFooterZone) {
                syncHeaderThemeOverFlow(true);
                setChromeHeaderHidden(true);
              }
              pendingFooterAnchorHide = false;
            }, 950);

            queueMicrotask(() => {
              if (!signal.aborted) {
                focusFlowDestination(hashId);
              }
            });
          } else if (hashId === "top") {
            clearPendingFooterAnchor();
            setChromeHeaderHidden(false);
            if (e.detail > 0 && hudTop?.contains(anchor)) {
              queueMicrotask(() => {
                if (!signal.aborted && document.activeElement === anchor) {
                  anchor.blur();
                }
              });
            }
          }
        }
        return;
      }

      // Build-stage pills (#build-stepper [data-build-stage]):
      // sync 1650vh jump ratios (assembled: 0.19, disassemble: 0.34, data-flow: 0.49, reassemble: 0.58),
      // close utility popovers, and hide any sequential disassembly badge cleanly when jumping to reassemble.
      const buildStageTrigger = target.closest<HTMLElement>(
        "button[data-build-stage], [data-build-stage]",
      );
      if (
        buildStageTrigger &&
        !mobileNavSheet?.contains(buildStageTrigger) &&
        !navMoreMenu?.contains(buildStageTrigger) &&
        !viewMenuPopover?.contains(buildStageTrigger)
      ) {
        const stage = resolveBuildStageFromElement(buildStageTrigger);
        if (stage) {
          ensureBuildStageChromeWired();
          dismissDragHint(true);
          if (navMoreOpen) setNavMoreOpen(false, false);
          if (viewMenuOpen) setViewMenuOpen(false, false);
          if (mobileNavOpen) setMobileNavOpen(false, false);
          clearPendingFooterAnchor();
          const jumpRatio = BUILD_STAGE_SCROLL_RATIOS[stage];
          if (
            stage === "reassemble" ||
            jumpRatio >= SEQUENTIAL_DISASSEMBLY_WINDOW.reassembleStart
          ) {
            hideSequentialPartLabelCard(findSequentialPartLabelCard());
          }
          onNavigateBuildStage?.(stage, jumpRatio);
          return;
        }
      }

      // Chapter buttons/links outside #mobile-nav-sheet (e.g. desktop .nav-pill, #chapter-dots, story links).
      // Restrict strictly to interactive button/anchor elements so container state attributes like
      // <header id="hud-top" data-chapter="..."> or stage wrappers never mis-match clicks inside menus.
      const chapterTrigger = target.closest<HTMLElement>(
        "button[data-chapter], a[data-chapter], button[data-scroll-chapter], a[data-scroll-chapter]",
      );
      if (
        chapterTrigger &&
        !mobileNavSheet?.contains(chapterTrigger) &&
        !navMoreMenu?.contains(chapterTrigger) &&
        !viewMenuPopover?.contains(chapterTrigger)
      ) {
        const targetChapter = resolveChapterFromElement(chapterTrigger);
        syncChapterRailMarkers();
        if (targetChapter === "how-built") {
          ensureBuildStageChromeWired();
        } else if (targetChapter) {
          hideSequentialPartLabelCard(findSequentialPartLabelCard());
        }
        dismissDragHint(true);
        if (navMoreOpen) setNavMoreOpen(false, false);
        if (viewMenuOpen) setViewMenuOpen(false, false);
        if (mobileNavOpen) setMobileNavOpen(false, false);
        clearPendingFooterAnchor();

        // Release pointer focus on desktop header nav pills after click so
        // :focus-within never pins #hud-top open when scrolling down to #build-log.
        if (e.detail > 0 && hudTop?.contains(chapterTrigger)) {
          if (headerPointerBlurTimer !== null) {
            window.clearTimeout(headerPointerBlurTimer);
          }
          headerPointerBlurTimer = window.setTimeout(() => {
            headerPointerBlurTimer = null;
            if (
              !signal.aborted &&
              document.activeElement === chapterTrigger &&
              !isKeyboardFocusedElement(chapterTrigger)
            ) {
              chapterTrigger.blur();
            }
          }, 0);
        }
      }
    },
    { capture: true, signal },
  );

  // Reveal header IMMEDIATELY whenever any nav link/button receives keyboard or programmatic focus
  hudTop?.addEventListener(
    "focusin",
    (e) => {
      const target = e.target as HTMLElement | null;
      const fromRecentPointerClick =
        performance.now() - lastHeaderPointerDownMs <= 400;
      if (
        !fromRecentPointerClick ||
        lastInteractionWasKeyboard ||
        isKeyboardFocusedElement(target)
      ) {
        headerHasExplicitFocus = true;
      }
      clearPendingFooterAnchor();
      headerScrollAccumDelta = 0;
      headerScrollAccumDir = 0;
      const { inFooterZone } = getFooterZoneMetrics();
      if (inFooterZone) {
        syncHeaderThemeOverFlow(true);
      }
      revealHeaderImmediately(true);
      // Guard against same-dispatch focusin listeners (e.g. motionSystem) starting a slow reveal tween
      queueMicrotask(() => {
        if (
          !signal.aborted &&
          hudTop &&
          (hudTop.contains(document.activeElement) || hasOpenMenuInHeader()) &&
          (isHeaderCurrentlyHidden() || hudTop.style.transform !== "")
        ) {
          revealHeaderImmediately(true);
        }
      });
    },
    { signal },
  );

  hudTop?.addEventListener(
    "focusout",
    (e) => {
      const next = e.relatedTarget as Node | null;
      if (!next || !hudTop.contains(next)) {
        headerHasExplicitFocus = false;
      }
    },
    { signal },
  );

  // Smooth desktop header auto-hide/reveal hysteresis tuned for Lenis inertia & #build-log / #site-footer
  const headerReducedMotionMq =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  if (
    headerReducedMotionMq &&
    typeof headerReducedMotionMq.addEventListener === "function"
  ) {
    headerReducedMotionMq.addEventListener(
      "change",
      (ev) => {
        if (ev.matches && isHeaderCurrentlyHidden()) {
          headerScrollAccumDelta = 0;
          headerScrollAccumDir = 0;
          setChromeHeaderHidden(false, true);
        }
      },
      { signal },
    );
  }

  window.addEventListener(
    "scroll",
    () => {
      // Close tap-opened Prototype No. 01 tooltip cleanly on scroll
      if (prototypeTooltipOpen) {
        setPrototypeTooltipOpen(false);
      }

      // Wheel hover -> click -> X -> scroll hygiene: never leave stale focus
      // parked inside a dismissed/hidden #component-callout or sequential part label.
      const activeOnScroll = document.activeElement as HTMLElement | null;
      if (
        activeOnScroll &&
        activeOnScroll !== document.body &&
        activeOnScroll !== document.documentElement
      ) {
        const calloutEl = activeOnScroll.closest<HTMLElement>("#component-callout");
        if (
          calloutEl &&
          (!calloutEl.classList.contains("is-active") ||
            calloutEl.getAttribute("aria-hidden") === "true" ||
            calloutEl.hidden)
        ) {
          activeOnScroll.blur();
        } else if (activeOnScroll.closest(SEQUENTIAL_PART_LABEL_SELECTOR)) {
          activeOnScroll.blur();
        }
      }

      const safeY = Number.isFinite(window.scrollY)
        ? Math.max(0, window.scrollY)
        : 0;
      lastReportedScrollRatio = null;
      lastReportedStage = null;

      if (!chapterRailMarkersSynced && safeY > 40) {
        syncChapterRailMarkers();
      }
      if (!buildStageChromeWired && safeY > 180) {
        ensureBuildStageChromeWired();
      }
      if (safeY > 0) {
        syncSequentialPartVisibilityForScroll(getCurrentStageScrollRatio());
      }
      if (!buildLogEnhanced && safeY > 240) {
        armBuildLogObserver();
      }

      if (!hudTop) return;
      const deltaY = safeY - headerScrollLastY;
      headerScrollLastY = safeY;

      if (safeY <= HEADER_TOP_REVEAL_Y_PX) {
        clearPendingFooterAnchor();
        headerScrollAccumDelta = 0;
        headerScrollAccumDir = 0;
        if (isHeaderCurrentlyHidden()) {
          setChromeHeaderHidden(false);
        }
        return;
      }

      const isMobileViewport = window.innerWidth <= MOBILE_BREAKPOINT_PX;
      const reduced = prefersReducedMotion();

      // Avoid forced layout reads on mobile scroll unless transitioning out of Ch. 4 light/action theme
      if (isMobileViewport) {
        if (
          hudTop.classList.contains("is-in-action") ||
          hudTop.dataset.theme !== "studio"
        ) {
          const { inFooterZone } = getFooterZoneMetrics();
          if (inFooterZone) {
            syncHeaderThemeOverFlow(true);
          }
        }
        headerScrollAccumDelta = 0;
        headerScrollAccumDir = 0;
        if (isHeaderCurrentlyHidden() || hudTop.style.transform !== "") {
          revealHeaderImmediately(safeY > 40);
        }
        return;
      }

      const { inFooterZone, overlappingHeading, nearDocBottom, docMax } =
        getFooterZoneMetrics();

      if (inFooterZone) {
        syncHeaderThemeOverFlow(true);
      }

      if (
        reduced ||
        hasOpenMenuInHeader() ||
        viewMenuOpen ||
        isHigherPriorityModalOpen()
      ) {
        headerScrollAccumDelta = 0;
        headerScrollAccumDir = 0;
        if (isHeaderCurrentlyHidden() || hudTop.style.transform !== "") {
          revealHeaderImmediately(safeY > 40);
        }
        return;
      }

      // Filter sub-threshold Lenis inertia tail ticks so deceleration never flickers
      if (Math.abs(deltaY) < HEADER_SCROLL_DEADBAND_PX) return;

      const dir: -1 | 1 = deltaY > 0 ? 1 : -1;
      if (dir !== headerScrollAccumDir) {
        headerScrollAccumDir = dir;
        headerScrollAccumDelta = deltaY;
      } else {
        headerScrollAccumDelta += deltaY;
      }

      // Release stale pointer focus in #hud-top on genuine downward scroll so
      // :focus-within never pins the header open over #build-log / #site-footer,
      // while strictly preserving genuine keyboard focus.
      if (dir > 0 && headerScrollAccumDelta >= 12) {
        blurStalePointerFocusInHeader();
      }

      if (hasKeyboardFocusInHeader()) {
        headerScrollAccumDelta = 0;
        if (isHeaderCurrentlyHidden() || hudTop.style.transform !== "") {
          revealHeaderImmediately(safeY > 40);
        }
        return;
      }

      // Enforce toggle cooldown so Lenis inertia deceleration never ping-pongs
      const now = performance.now();
      const isJump = Math.abs(deltaY) >= HEADER_JUMP_THRESHOLD_PX;
      if (!isJump && now - headerLastToggleMs < HEADER_TOGGLE_COOLDOWN_MS) {
        return;
      }

      // Ignore tiny elastic trackpad rebound at the very bottom of the document
      if (
        dir < 0 &&
        !isJump &&
        docMax > 0 &&
        safeY >= docMax - 4 &&
        isHeaderCurrentlyHidden()
      ) {
        headerScrollAccumDelta = 0;
        return;
      }

      // Scrolling UP: reveal with crisp data-theme legibility
      if (
        dir < 0 &&
        isHeaderCurrentlyHidden() &&
        (headerScrollAccumDelta <= -HEADER_FOOTER_REVEAL_ACCUM_PX ||
          deltaY <= -HEADER_JUMP_THRESHOLD_PX)
      ) {
        clearPendingFooterAnchor();
        headerScrollAccumDelta = 0;
        if (inFooterZone) {
          syncHeaderThemeOverFlow(true);
        }
        setChromeHeaderHidden(false);
        return;
      }

      // Scrolling DOWN into #build-log / #site-footer: cleanly tuck the header away
      if (
        dir > 0 &&
        !isHeaderCurrentlyHidden() &&
        (inFooterZone || overlappingHeading || nearDocBottom || pendingFooterAnchorHide) &&
        (headerScrollAccumDelta >= HEADER_FOOTER_HIDE_ACCUM_PX ||
          deltaY >= HEADER_JUMP_THRESHOLD_PX)
      ) {
        headerScrollAccumDelta = 0;
        setChromeHeaderHidden(true);
      }
    },
    { passive: true, signal },
  );

  // Auto-close mobile nav sheet if viewport widens past mobile breakpoint,
  // close anchored popovers on viewport resize so they never drift offscreen,
  // re-clamp or reset the Prototype No. 01 tooltip across widths (390-1920px),
  // and guarantee #hud-top stays revealed whenever viewport enters mobile range.
  const onViewportResize = () => {
    invalidateStageMaxScroll();
    if (mobileNavOpen && window.innerWidth > MOBILE_BREAKPOINT_PX) {
      setMobileNavOpen(false, false, true);
    }
    if (navMoreOpen) {
      setNavMoreOpen(false, false, undefined, true);
    }
    if (viewMenuOpen) {
      setViewMenuOpen(false, false, undefined, true);
    }
    if (isPrototypeTooltipActive()) {
      clampPrototypeTooltipPosition();
    } else {
      clearPrototypeTooltipClamp();
    }
    if (window.innerWidth <= MOBILE_BREAKPOINT_PX && isHeaderCurrentlyHidden()) {
      setChromeHeaderHidden(false, true);
    }
  };
  window.addEventListener("resize", onViewportResize, {
    passive: true,
    signal,
  });
  window.visualViewport?.addEventListener("resize", onViewportResize, {
    passive: true,
    signal,
  });

  // 5. One-time orbit hint near pointer/finger on first canvas press (Spec 3.3 & 6)
  // Computed before DOM insertion with zero rAF loops and zero offscreen layout probes.
  const collectOrbitHintObstacles = (): {
    obstacles: BoxRect[];
    hudBottom: number;
  } => {
    const obstacles: BoxRect[] = [];
    let hudBottom = 0;

    document
      .querySelectorAll<HTMLElement>(ORBIT_HINT_OBSTACLE_SELECTOR)
      .forEach((el) => {
        if (!isElementVisuallyActive(el)) return;
        const rect = el.getBoundingClientRect();
        if (el.id === "hud-top") {
          hudBottom = Math.max(hudBottom, rect.bottom);
        }
        obstacles.push({
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
        });
      });

    return { obstacles, hudBottom };
  };

  const resolveCollisionFreeHintCoords = (
    clientX: number,
    clientY: number,
    tipW: number,
    tipH: number,
    isTouch: boolean,
  ): { x: number; y: number } | null => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { obstacles, hudBottom } = collectOrbitHintObstacles();

    const minX = 16;
    const maxX = Math.max(minX, vw - tipW - 16);
    const minY = Math.max(16, Math.ceil(hudBottom) + 12);
    const maxY = Math.max(minY, vh - tipH - 16);

    const clamp = (x: number, y: number) => ({
      x: Math.round(Math.max(minX, Math.min(maxX, x))),
      y: Math.round(Math.max(minY, Math.min(maxY, y))),
    });

    const rawCandidates = isTouch
      ? [
          { x: clientX - tipW / 2, y: clientY - tipH - 44 },
          { x: clientX - tipW - 16, y: clientY - tipH - 36 },
          { x: clientX + 16, y: clientY - tipH - 36 },
          { x: clientX - tipW / 2, y: clientY + 34 },
          { x: (vw - tipW) / 2, y: minY + 8 },
        ]
      : [
          { x: clientX + 14, y: clientY - tipH - 14 },
          { x: clientX - tipW - 14, y: clientY - tipH - 14 },
          { x: clientX + 14, y: clientY + 18 },
          { x: clientX - tipW - 14, y: clientY + 18 },
          { x: (vw - tipW) / 2, y: minY + 8 },
        ];

    for (const raw of rawCandidates) {
      const pt = clamp(raw.x, raw.y);
      const box: BoxRect = {
        left: pt.x,
        top: pt.y,
        right: pt.x + tipW,
        bottom: pt.y + tipH,
      };
      const hitsObstacle = obstacles.some((obs) => rectsOverlap(box, obs, 8));
      if (!hitsObstacle) {
        return pt;
      }
    }

    return null;
  };

  const isPreloaderActive = (): boolean => {
    const preloader =
      document.getElementById("preloader") ??
      document.querySelector<HTMLElement>("[data-preloader], .preloader");
    if (!isElementVisuallyActive(preloader)) return false;
    if (typeof window.getComputedStyle === "function") {
      const opacity = Number.parseFloat(window.getComputedStyle(preloader).opacity);
      if (Number.isFinite(opacity) && opacity <= 0.1) return false;
    }
    return true;
  };

  const showDragHintAt = (
    clientX: number,
    clientY: number,
    isTouch: boolean,
  ): boolean => {
    if (prefersReducedMotion()) {
      return false;
    }
    if (dragHintShown || readDragHintSeen()) {
      dragHintTriggerController?.abort();
      dragHintTriggerController = null;
      return false;
    }
    if (
      mobileNavOpen ||
      navMoreOpen ||
      viewMenuOpen ||
      isHigherPriorityModalOpen() ||
      isPreloaderActive()
    ) {
      return false;
    }
    const activeCallout = document.getElementById("component-callout");
    if (isModalContainerOpen(activeCallout)) {
      return false;
    }

    // Resolve collision-free coordinates BEFORE creating or appending any DOM node
    const tipW = isTouch ? 186 : 124;
    const tipH = 32;
    const coords = resolveCollisionFreeHintCoords(
      clientX,
      clientY,
      tipW,
      tipH,
      isTouch,
    );

    if (!coords) {
      return false;
    }

    markDragHintSeen();
    dragHintTriggerController?.abort();
    dragHintTriggerController = null;
    dragHintStartX = clientX;
    dragHintStartY = clientY;
    dragHintPointerDown = true;
    dragHintCoords = coords;
    dragHintDismissing = false;

    const tip = document.createElement("div");
    tip.className = "canvas-drag-tooltip";
    tip.setAttribute("role", "status");
    tip.setAttribute("aria-live", "polite");
    tip.dataset.pointerKind = isTouch ? "touch" : "desktop";
    tip.dataset.triggerSource = "press";
    tip.textContent = isTouch
      ? "Swipe sideways to rotate"
      : "Drag to rotate";
    tip.style.position = "fixed";
    tip.style.left = "0";
    tip.style.top = "0";
    tip.style.pointerEvents = "none";
    tip.style.userSelect = "none";
    tip.style.zIndex = "36";
    tip.style.padding = "6px 12px";
    tip.style.borderRadius = "var(--radius-chip)";
    tip.style.fontFamily = "var(--font-body)";
    tip.style.fontSize = "var(--text-floor)";
    tip.style.fontWeight = "500";
    tip.style.lineHeight = "1.35";
    tip.style.whiteSpace = "nowrap";
    tip.style.color = "var(--ink)";
    tip.style.backgroundColor = "var(--glass-bg-strong)";
    tip.style.border = "1px solid var(--line)";
    tip.style.setProperty("-webkit-backdrop-filter", "var(--glass-blur)");
    tip.style.backdropFilter = "var(--glass-blur)";
    tip.style.boxShadow = "var(--shadow-panel)";
    tip.style.opacity = "1";
    tip.style.transform = `translate3d(${coords.x}px, ${coords.y}px, 0)`;

    dragHintEl = tip;
    document.body.appendChild(tip);

    if (typeof tip.animate === "function") {
      const fromTransform = `translate3d(${coords.x}px, ${coords.y + 4}px, 0)`;
      const enterAnim = tip.animate(
        [
          { opacity: 0, transform: fromTransform },
          {
            opacity: 1,
            transform: `translate3d(${coords.x}px, ${coords.y}px, 0)`,
          },
        ],
        {
          duration: 200,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "forwards",
        },
      );
      dragHintAnimation = enterAnim;
      enterAnim.onfinish = () => {
        if (dragHintAnimation === enterAnim) {
          dragHintAnimation = null;
        }
      };
    }

    // Scoped listeners so the hint fades out immediately on drag, scroll, callout open, key, or tab hide
    const hintAc = new AbortController();
    dragHintDismissController = hintAc;
    dragHintParentAbortHandler = () => removeDragHint();
    signal.addEventListener("abort", dragHintParentAbortHandler, {
      once: true,
    });

    const calloutEl = document.getElementById("component-callout");
    if (calloutEl && typeof MutationObserver !== "undefined") {
      dragHintCalloutObserver = new MutationObserver(() => {
        if (!dragHintEl || dragHintDismissing) return;
        if (
          isModalContainerOpen(calloutEl) ||
          calloutEl.classList.contains("is-open")
        ) {
          dismissDragHint();
        }
      });
      dragHintCalloutObserver.observe(calloutEl, {
        attributes: true,
        attributeFilter: ["hidden", "class", "aria-hidden"],
      });
    }

    const reducedMotionMq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    if (reducedMotionMq && typeof reducedMotionMq.addEventListener === "function") {
      reducedMotionMq.addEventListener(
        "change",
        (ev) => {
          if (ev.matches) dismissDragHint(true);
        },
        { signal: hintAc.signal },
      );
    }

    window.addEventListener(
      "pointerdown",
      (downEvent) => {
        if (!dragHintEl || dragHintDismissing) return;
        if (!downEvent.isPrimary) return;
        dragHintPointerDown = true;
        dragHintStartX = downEvent.clientX;
        dragHintStartY = downEvent.clientY;
      },
      { passive: true, signal: hintAc.signal },
    );
    window.addEventListener(
      "pointermove",
      (moveEvent) => {
        if (!dragHintEl || dragHintDismissing) return;
        const dist = Math.hypot(
          moveEvent.clientX - dragHintStartX,
          moveEvent.clientY - dragHintStartY,
        );
        if (dragHintPointerDown && dist > 10) {
          dismissDragHint();
        } else if (!dragHintPointerDown && dist > 96) {
          dismissDragHint();
        }
      },
      { passive: true, signal: hintAc.signal },
    );
    window.addEventListener(
      "wheel",
      () => dismissDragHint(),
      { passive: true, signal: hintAc.signal },
    );
    window.addEventListener(
      "scroll",
      () => dismissDragHint(),
      { passive: true, signal: hintAc.signal },
    );
    window.addEventListener(
      "keydown",
      () => dismissDragHint(),
      { passive: true, signal: hintAc.signal },
    );
    window.addEventListener(
      "pointerup",
      () => {
        dragHintPointerDown = false;
        queueMicrotask(() => {
          if (!dragHintEl || dragHintDismissing) return;
          const calloutNow = document.getElementById("component-callout");
          if (isModalContainerOpen(calloutNow)) {
            dismissDragHint();
          }
        });
      },
      { passive: true, signal: hintAc.signal },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden || document.visibilityState !== "visible") {
          dismissDragHint(true);
        }
      },
      { signal: hintAc.signal },
    );

    dragHintTimerId = window.setTimeout(
      () => dismissDragHint(),
      isTouch ? 2200 : 1900,
    );
    return true;
  };

  // Defer localStorage read until first canvas press so initial mobile boot does zero sync storage I/O
  if (canvasMount) {
    dragHintTriggerController = new AbortController();
    const triggerSignal = dragHintTriggerController.signal;
    signal.addEventListener(
      "abort",
      () => {
        dragHintTriggerController?.abort();
        dragHintTriggerController = null;
      },
      { once: true },
    );

    canvasMount.addEventListener(
      "pointerdown",
      (e) => {
        if (prefersReducedMotion()) return;
        if (dragHintShown || readDragHintSeen()) {
          dragHintTriggerController?.abort();
          dragHintTriggerController = null;
          return;
        }
        if (!e.isPrimary) return;
        const isTouch = e.pointerType === "touch";
        if (!isTouch && e.button !== 0) return;
        showDragHintAt(e.clientX, e.clientY, isTouch);
      },
      { passive: true, signal: triggerSignal },
    );
  }

  // 7. Interactive polish for the 4 honest engineering blueprint plates in #build-log:
  //    deferred until scrolled near or interacted with so initial Hero mobile boot runs
  //    zero below-the-fold DOM queries, zero DOM mutations, and zero SVG parsing.
  let buildLogSection: HTMLElement | null = null;
  let buildLogEnhanced = false;
  let buildLogObserver: IntersectionObserver | null = null;

  interface BlueprintPlateRecord {
    slot: string;
    paddedSlot: string;
    entry: HTMLElement;
    prevEntryTabIndex: string | null;
    placeholder: HTMLElement;
    svg: SVGElement | null;
    trigger: HTMLButtonElement;
    tabBtn: HTMLButtonElement | null;
    dateText: string;
    noteText: string;
    blueprintDetail: string;
    milestone: BuildLogMilestoneMeta | null;
  }

  const blueprintPlates: BlueprintPlateRecord[] = [];
  let buildLogDetailBar: HTMLElement | null = null;
  let buildLogDetailPanel: HTMLElement | null = null;
  let buildLogDetailPreviewHost: HTMLElement | null = null;
  let buildLogDetailCopyWrap: HTMLElement | null = null;
  let buildLogDetailKickerEl: HTMLElement | null = null;
  let buildLogDetailTitleEl: HTMLElement | null = null;
  let buildLogDetailTextEl: HTMLElement | null = null;
  let buildLogDetailNoteEl: HTMLElement | null = null;
  let buildLogDetailSpecsEl: HTMLDListElement | null = null;
  let buildLogDetailStatusEl: HTMLElement | null = null;
  let buildLogLiveStatusEl: HTMLElement | null = null;
  let selectedBlueprintSlot: string | null = null;

  const syncBlueprintPlateVisuals = (
    plate: BlueprintPlateRecord,
    selected: boolean,
  ) => {
    plate.entry.classList.toggle("is-selected", selected);
    plate.entry.dataset.selected = selected ? "true" : "false";
    plate.trigger.setAttribute("aria-expanded", selected ? "true" : "false");
    if (plate.tabBtn) {
      plate.tabBtn.setAttribute("aria-selected", selected ? "true" : "false");
      plate.tabBtn.setAttribute("tabindex", selected ? "0" : "-1");
    }
  };

  const announceBuildLog = (message: string) => {
    if (!buildLogLiveStatusEl) return;
    buildLogLiveStatusEl.textContent = "";
    queueMicrotask(() => {
      if (!signal.aborted && buildLogLiveStatusEl) {
        buildLogLiveStatusEl.textContent = message;
      }
    });
  };

  const stepBlueprintPlate = (
    delta: number,
    options?: { focusTab?: boolean; focusTrigger?: boolean },
  ) => {
    if (blueprintPlates.length === 0) return;
    const currentIdx = selectedBlueprintSlot
      ? blueprintPlates.findIndex((p) => p.slot === selectedBlueprintSlot)
      : -1;
    const nextIdx =
      currentIdx === -1
        ? 0
        : (currentIdx + delta + blueprintPlates.length) %
          blueprintPlates.length;
    const targetPlate = blueprintPlates[nextIdx];
    selectBlueprintPlate(targetPlate.slot, {
      forceSelect: true,
      direction: delta >= 0 ? 1 : -1,
    });
    if (options?.focusTab && targetPlate.tabBtn) {
      targetPlate.tabBtn.focus({ preventScroll: true });
    } else if (options?.focusTrigger) {
      targetPlate.trigger.focus({ preventScroll: true });
    }
  };

  const renderBlueprintPreviewSvg = (plate: BlueprintPlateRecord) => {
    if (!buildLogDetailPreviewHost) return;
    buildLogDetailPreviewHost.replaceChildren();
    if (plate.svg) {
      const clonedSvg = plate.svg.cloneNode(true) as SVGElement;
      clonedSvg.removeAttribute("id");
      clonedSvg.querySelectorAll("[id]").forEach((node) => {
        node.removeAttribute("id");
      });
      clonedSvg.removeAttribute("role");
      clonedSvg.removeAttribute("aria-label");
      clonedSvg.setAttribute("aria-hidden", "true");
      clonedSvg.setAttribute("focusable", "false");
      buildLogDetailPreviewHost.appendChild(clonedSvg);
    }
    const caption = document.createElement("p");
    caption.className = "build-log-detail-preview-cap";
    caption.textContent = `Plate ${plate.paddedSlot} wireframe — bench photo reserved`;
    buildLogDetailPreviewHost.appendChild(caption);
  };

  const renderBlueprintSpecs = (specs: readonly BuildLogMilestoneSpec[]) => {
    if (!buildLogDetailSpecsEl) return;
    buildLogDetailSpecsEl.replaceChildren();
    if (specs.length === 0) {
      buildLogDetailSpecsEl.hidden = true;
      return;
    }
    buildLogDetailSpecsEl.hidden = false;
    for (const spec of specs) {
      const item = document.createElement("div");
      item.className = "build-log-detail-spec";
      const dt = document.createElement("dt");
      dt.textContent = spec.label;
      const dd = document.createElement("dd");
      dd.textContent = spec.value;
      item.appendChild(dt);
      item.appendChild(dd);
      buildLogDetailSpecsEl.appendChild(item);
    }
  };

  const selectBlueprintPlate = (
    slot: string | null,
    options?: {
      announce?: boolean;
      restoreTriggerFocus?: boolean;
      forceSelect?: boolean;
      instant?: boolean;
      direction?: -1 | 0 | 1;
    },
  ) => {
    const prevSlot = selectedBlueprintSlot;
    const nextSlot =
      slot && prevSlot === slot && !options?.forceSelect ? null : slot;
    selectedBlueprintSlot = nextSlot;

    const prevIdx = prevSlot
      ? blueprintPlates.findIndex((p) => p.slot === prevSlot)
      : -1;
    const nextIdx = nextSlot
      ? blueprintPlates.findIndex((p) => p.slot === nextSlot)
      : -1;
    const slideDir: -1 | 0 | 1 =
      options?.direction ??
      (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx
        ? nextIdx > prevIdx
          ? 1
          : -1
        : 0);

    let activePlate: BlueprintPlateRecord | null = null;
    for (const plate of blueprintPlates) {
      const isSelected = Boolean(nextSlot && plate.slot === nextSlot);
      if (isSelected) activePlate = plate;
      syncBlueprintPlateVisuals(plate, isSelected);
    }

    if (
      buildLogDetailBar &&
      buildLogDetailKickerEl &&
      buildLogDetailTitleEl &&
      buildLogDetailTextEl &&
      buildLogDetailNoteEl &&
      buildLogDetailStatusEl
    ) {
      const reduced = prefersReducedMotion();
      const instant = Boolean(options?.instant || reduced);

      if (activePlate) {
        const totalPadded = String(blueprintPlates.length).padStart(2, "0");
        const milestone = activePlate.milestone;
        if (buildLogDetailPanel && activePlate.tabBtn?.id) {
          buildLogDetailPanel.setAttribute(
            "aria-labelledby",
            activePlate.tabBtn.id,
          );
        }
        buildLogDetailKickerEl.textContent = activePlate.dateText
          ? `Prototype No.\u00A001 — Plate ${activePlate.paddedSlot} of ${totalPadded} (${activePlate.dateText})`
          : `Prototype No.\u00A001 — Plate ${activePlate.paddedSlot} of ${totalPadded}`;
        buildLogDetailTitleEl.textContent =
          milestone?.title ||
          activePlate.blueprintDetail ||
          `Plate ${activePlate.paddedSlot}`;
        buildLogDetailTextEl.textContent =
          milestone?.hardwareContext ||
          activePlate.blueprintDetail ||
          activePlate.noteText;
        const secondaryNote = activePlate.noteText.trim();
        const noteAligned =
          (activePlate.slot !== "3" || /aegis-?drag|passive|0\s+arm|zero/i.test(secondaryNote)) &&
          (activePlate.slot !== "4" || /20%|autonom|aegis-?drag/i.test(secondaryNote));
        buildLogDetailNoteEl.textContent =
          secondaryNote &&
          noteAligned &&
          secondaryNote !== buildLogDetailTextEl.textContent &&
          secondaryNote !== buildLogDetailTitleEl.textContent
            ? `Milestone log: ${secondaryNote}`
            : "";
        buildLogDetailNoteEl.hidden = !buildLogDetailNoteEl.textContent;
        renderBlueprintSpecs(milestone?.specs ?? []);
        buildLogDetailStatusEl.textContent =
          "Bench photo reserved — orthographic wireframe shown until Team LightningLogics adds Prototype No.\u00A001 photography.";
        renderBlueprintPreviewSvg(activePlate);

        const wasHidden = buildLogDetailBar.hidden || prevSlot === null;
        gsap.killTweensOf(buildLogDetailBar);
        if (buildLogDetailCopyWrap) gsap.killTweensOf(buildLogDetailCopyWrap);
        if (buildLogDetailPreviewHost) {
          gsap.killTweensOf(buildLogDetailPreviewHost);
        }

        buildLogDetailBar.hidden = false;
        buildLogDetailBar.setAttribute("aria-hidden", "false");
        setContainerInert(buildLogDetailBar, false);
        buildLogDetailBar.style.pointerEvents = "";

        if (wasHidden) {
          if (instant) {
            gsap.set(buildLogDetailBar, { clearProps: "opacity,transform" });
          } else {
            gsap.fromTo(
              buildLogDetailBar,
              { opacity: 0, y: 8 },
              {
                opacity: 1,
                y: 0,
                duration: 0.28,
                ease: "expo.out",
                overwrite: "auto",
                onComplete: () => {
                  if (
                    !signal.aborted &&
                    buildLogDetailBar &&
                    selectedBlueprintSlot !== null
                  ) {
                    gsap.set(buildLogDetailBar, {
                      clearProps: "opacity,transform",
                    });
                  }
                },
              },
            );
          }

          if (
            typeof window !== "undefined" &&
            window.innerWidth <= MOBILE_BREAKPOINT_PX &&
            typeof buildLogDetailBar.scrollIntoView === "function"
          ) {
            const rect = buildLogDetailBar.getBoundingClientRect();
            const vh = window.innerHeight || 0;
            if (vh > 0 && (rect.top > vh - 72 || rect.bottom < 80)) {
              buildLogDetailBar.scrollIntoView({
                behavior: reduced ? "auto" : "smooth",
                block: "nearest",
              });
            }
          }
        } else if (!instant) {
          const targets = [
            buildLogDetailPreviewHost,
            buildLogDetailCopyWrap,
          ].filter((el): el is HTMLElement => Boolean(el));
          if (targets.length > 0) {
            gsap.fromTo(
              targets,
              { opacity: 0.68, x: slideDir * 8, y: slideDir === 0 ? 3 : 0 },
              {
                opacity: 1,
                x: 0,
                y: 0,
                duration: 0.22,
                ease: "expo.out",
                overwrite: "auto",
                onComplete: () => {
                  if (!signal.aborted) {
                    gsap.set(targets, { clearProps: "opacity,transform" });
                  }
                },
              },
            );
          }
        }

        if (options?.announce !== false) {
          const title = milestone?.title || activePlate.blueprintDetail || activePlate.noteText;
          announceBuildLog(
            activePlate.dateText
              ? `Plate ${activePlate.paddedSlot} of ${totalPadded}, ${activePlate.dateText}: ${title}. Bench photo reserved for Team LightningLogics.`
              : `Plate ${activePlate.paddedSlot} of ${totalPadded}: ${title}. Bench photo reserved for Team LightningLogics.`,
          );
        }
      } else {
        gsap.killTweensOf(buildLogDetailBar);
        buildLogDetailBar.setAttribute("aria-hidden", "true");
        setContainerInert(buildLogDetailBar, true);
        buildLogDetailBar.style.pointerEvents = "none";

        if (options?.restoreTriggerFocus && prevSlot) {
          const prevPlate = blueprintPlates.find((p) => p.slot === prevSlot);
          restoreFocusSafely(
            prevPlate?.trigger ?? null,
            [],
            buildLogDetailBar,
          );
        } else {
          const active = document.activeElement as HTMLElement | null;
          if (active && buildLogDetailBar.contains(active)) {
            active.blur();
          }
        }

        if (instant || buildLogDetailBar.hidden) {
          buildLogDetailBar.hidden = true;
          gsap.set(buildLogDetailBar, { clearProps: "opacity,transform" });
          buildLogDetailBar.style.pointerEvents = "";
        } else {
          const closingBar = buildLogDetailBar;
          gsap.to(closingBar, {
            opacity: 0,
            y: 4,
            duration: 0.16,
            ease: "power3.out",
            overwrite: "auto",
            onComplete: () => {
              if (selectedBlueprintSlot === null && closingBar.isConnected) {
                closingBar.hidden = true;
                gsap.set(closingBar, { clearProps: "opacity,transform" });
                closingBar.style.pointerEvents = "";
              }
            },
          });
        }

        if (prevSlot !== null && options?.announce !== false) {
          announceBuildLog("Blueprint plate inspector closed.");
        }
      }
    }
  };

  const ensureBuildLogEnhanced = () => {
    if (buildLogEnhanced || signal.aborted) return;
    buildLogEnhanced = true;
    buildLogObserver?.disconnect();
    buildLogObserver = null;

    buildLogSection = document.getElementById("build-log");
    const buildLogInner =
      buildLogSection?.querySelector<HTMLElement>(".build-log-inner") ?? null;
    const buildLogEntries = buildLogSection
      ? Array.from(
          buildLogSection.querySelectorAll<HTMLElement>(
            ".build-log-entry[data-build-log-slot]",
          ),
        )
      : [];
    if (!buildLogSection || !buildLogInner || buildLogEntries.length === 0) {
      return;
    }

    ensureUIChromeStyles();
    // Accessible live announcer for screen readers
    const liveStatus = document.createElement("div");
    liveStatus.id = "build-log-live-status";
    liveStatus.className = "sr-only";
    liveStatus.setAttribute("role", "status");
    liveStatus.setAttribute("aria-live", "polite");
    liveStatus.setAttribute("aria-atomic", "true");
    buildLogInner.appendChild(liveStatus);
    buildLogLiveStatusEl = liveStatus;

    // Quiet-instrument blueprint plate inspector (hidden until a plate is selected -> 0 initial layout shift)
    const detailBar = document.createElement("div");
    detailBar.id = "build-log-detail-bar";
    detailBar.className = "build-log-detail-bar";
    detailBar.setAttribute("role", "region");
    detailBar.setAttribute("aria-label", "Selected engineering blueprint plate");
    detailBar.setAttribute("aria-hidden", "true");
    detailBar.hidden = true;
    setContainerInert(detailBar, true);

    const detailHead = document.createElement("div");
    detailHead.className = "build-log-detail-head";

    const detailTabs = document.createElement("div");
    detailTabs.className = "build-log-detail-tabs";
    detailTabs.setAttribute("role", "tablist");
    detailTabs.setAttribute("aria-label", "Build log plates");

    const detailActions = document.createElement("div");
    detailActions.className = "build-log-detail-actions";

    const detailPrev = document.createElement("button");
    detailPrev.type = "button";
    detailPrev.className = "build-log-detail-btn build-log-detail-prev";
    detailPrev.setAttribute("aria-label", "Previous blueprint plate");
    detailPrev.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><path d="M10 3.5L5.5 8L10 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>';
    detailPrev.addEventListener(
      "click",
      () => {
        stepBlueprintPlate(-1);
      },
      { signal },
    );

    const detailNext = document.createElement("button");
    detailNext.type = "button";
    detailNext.className = "build-log-detail-btn build-log-detail-next";
    detailNext.setAttribute("aria-label", "Next blueprint plate");
    detailNext.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>';
    detailNext.addEventListener(
      "click",
      () => {
        stepBlueprintPlate(1);
      },
      { signal },
    );

    const detailClose = document.createElement("button");
    detailClose.type = "button";
    detailClose.className = "build-log-detail-btn build-log-detail-close";
    detailClose.setAttribute("aria-label", "Close blueprint plate preview");
    detailClose.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><path d="M4 4L12 12M12 4L4 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>';
    detailClose.addEventListener(
      "click",
      () => {
        selectBlueprintPlate(null, { restoreTriggerFocus: true });
      },
      { signal },
    );

    detailActions.appendChild(detailPrev);
    detailActions.appendChild(detailNext);
    detailActions.appendChild(detailClose);

    detailHead.appendChild(detailTabs);
    detailHead.appendChild(detailActions);

    const detailPanel = document.createElement("div");
    detailPanel.id = "build-log-detail-panel";
    detailPanel.className = "build-log-detail-panel";
    detailPanel.setAttribute("role", "tabpanel");

    const previewHost = document.createElement("div");
    previewHost.className = "build-log-detail-preview";

    const detailCopy = document.createElement("div");
    detailCopy.className = "build-log-detail-copy";

    const detailKicker = document.createElement("p");
    detailKicker.className = "build-log-detail-kicker";

    const detailTitle = document.createElement("h3");
    detailTitle.className = "build-log-detail-title";

    const detailText = document.createElement("p");
    detailText.className = "build-log-detail-text";

    const detailNote = document.createElement("p");
    detailNote.className = "build-log-detail-note";

    const detailSpecs = document.createElement("dl");
    detailSpecs.className = "build-log-detail-specs";
    detailSpecs.hidden = true;

    const detailStatus = document.createElement("p");
    detailStatus.className = "build-log-detail-status";

    detailCopy.appendChild(detailKicker);
    detailCopy.appendChild(detailTitle);
    detailCopy.appendChild(detailText);
    detailCopy.appendChild(detailNote);
    detailCopy.appendChild(detailSpecs);
    detailCopy.appendChild(detailStatus);

    detailPanel.appendChild(previewHost);
    detailPanel.appendChild(detailCopy);

    detailBar.appendChild(detailHead);
    detailBar.appendChild(detailPanel);

    detailBar.addEventListener(
      "keydown",
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === "Escape" && selectedBlueprintSlot !== null) {
          e.preventDefault();
          e.stopPropagation();
          selectBlueprintPlate(null, { restoreTriggerFocus: true });
          return;
        }
        const inTablist = Boolean(
          (e.target as HTMLElement | null)?.closest('[role="tablist"]'),
        );
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          stepBlueprintPlate(-1, { focusTab: inTablist });
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          stepBlueprintPlate(1, { focusTab: inTablist });
        } else if (e.key === "Home" && blueprintPlates.length > 0) {
          e.preventDefault();
          const firstPlate = blueprintPlates[0];
          selectBlueprintPlate(firstPlate.slot, {
            forceSelect: true,
            direction: -1,
          });
          if (inTablist) firstPlate.tabBtn?.focus({ preventScroll: true });
        } else if (e.key === "End" && blueprintPlates.length > 0) {
          e.preventDefault();
          const lastPlate = blueprintPlates[blueprintPlates.length - 1];
          selectBlueprintPlate(lastPlate.slot, {
            forceSelect: true,
            direction: 1,
          });
          if (inTablist) lastPlate.tabBtn?.focus({ preventScroll: true });
        }
      },
      { signal },
    );

    buildLogInner.appendChild(detailBar);

    buildLogDetailBar = detailBar;
    buildLogDetailPanel = detailPanel;
    buildLogDetailPreviewHost = previewHost;
    buildLogDetailCopyWrap = detailCopy;
    buildLogDetailKickerEl = detailKicker;
    buildLogDetailTitleEl = detailTitle;
    buildLogDetailTextEl = detailText;
    buildLogDetailNoteEl = detailNote;
    buildLogDetailSpecsEl = detailSpecs;
    buildLogDetailStatusEl = detailStatus;

    buildLogEntries.forEach((entry, index) => {
      const slot = entry.dataset.buildLogSlot?.trim() || String(index + 1);
      const paddedSlot = slot.padStart(2, "0");
      const milestone = BUILD_LOG_MILESTONES[slot] ?? null;
      const placeholder = entry.querySelector<HTMLElement>(
        ".build-log-placeholder, .build-log-media",
      );
      if (!placeholder) return;

      // Remove duplicate Tab stop on <li> while the native <button> trigger owns focus
      const prevEntryTabIndex = entry.getAttribute("tabindex");
      if (prevEntryTabIndex !== null) {
        entry.removeAttribute("tabindex");
      }
      entry.dataset.plateEnhanced = "true";

      const svg = placeholder.querySelector<SVGElement>("svg");
      const dateText =
        entry.querySelector<HTMLElement>(".build-log-date")?.textContent?.trim() ??
        "";
      const noteText =
        entry.querySelector<HTMLElement>(".build-log-note")?.textContent?.trim() ??
        "";
      const blueprintDetail = formatBlueprintDetailText(
        svg?.getAttribute("aria-label") ?? null,
      );

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "build-log-plate-trigger";
      trigger.dataset.buildLogTrigger = slot;
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-controls", detailBar.id);
      const milestoneSuffix = milestone ? ` — ${milestone.title}` : "";
      trigger.setAttribute(
        "aria-label",
        dateText
          ? `Plate ${paddedSlot} (${dateText})${milestoneSuffix}: bench photo reserved. Inspect blueprint details`
          : `Plate ${paddedSlot}${milestoneSuffix}: bench photo reserved. Inspect blueprint details`,
      );
      placeholder.appendChild(trigger);

      const tabBtn = document.createElement("button");
      tabBtn.type = "button";
      tabBtn.id = `build-log-tab-${paddedSlot}`;
      tabBtn.className = "build-log-detail-tab";
      tabBtn.setAttribute("role", "tab");
      tabBtn.setAttribute("aria-selected", "false");
      tabBtn.setAttribute("aria-controls", detailPanel.id);
      tabBtn.setAttribute("tabindex", index === 0 ? "0" : "-1");
      tabBtn.setAttribute(
        "aria-label",
        milestone
          ? dateText
            ? `Plate ${paddedSlot}, ${milestone.title}, ${dateText}`
            : `Plate ${paddedSlot}, ${milestone.title}`
          : dateText
            ? `Plate ${paddedSlot}, ${dateText}`
            : `Plate ${paddedSlot}`,
      );
      tabBtn.textContent = `Plate ${paddedSlot}`;
      tabBtn.addEventListener(
        "click",
        () => {
          selectBlueprintPlate(slot, { forceSelect: true });
        },
        { signal },
      );
      detailTabs.appendChild(tabBtn);
      if (index === 0) {
        detailPanel.setAttribute("aria-labelledby", tabBtn.id);
      }

      const record: BlueprintPlateRecord = {
        slot,
        paddedSlot,
        entry,
        prevEntryTabIndex,
        placeholder,
        svg,
        trigger,
        tabBtn,
        dateText,
        noteText,
        blueprintDetail,
        milestone,
      };
      blueprintPlates.push(record);

      trigger.addEventListener(
        "click",
        () => {
          selectBlueprintPlate(slot);
        },
        { signal },
      );

      trigger.addEventListener(
        "keydown",
        (e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "Escape" && selectedBlueprintSlot !== null) {
            e.preventDefault();
            e.stopPropagation();
            selectBlueprintPlate(null, { restoreTriggerFocus: true });
            return;
          }
          if (
            e.key !== "ArrowRight" &&
            e.key !== "ArrowLeft" &&
            e.key !== "ArrowDown" &&
            e.key !== "ArrowUp" &&
            e.key !== "Home" &&
            e.key !== "End"
          ) {
            return;
          }
          const idx = blueprintPlates.indexOf(record);
          if (idx === -1 || blueprintPlates.length === 0) return;
          e.preventDefault();
          let nextIdx = idx;
          let dir: -1 | 1 = 1;
          if (e.key === "Home") {
            nextIdx = 0;
            dir = -1;
          } else if (e.key === "End") {
            nextIdx = blueprintPlates.length - 1;
            dir = 1;
          } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
            nextIdx = (idx + 1) % blueprintPlates.length;
            dir = 1;
          } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            nextIdx =
              (idx - 1 + blueprintPlates.length) % blueprintPlates.length;
            dir = -1;
          }
          blueprintPlates[nextIdx].trigger.focus({ preventScroll: true });
          if (selectedBlueprintSlot !== null) {
            selectBlueprintPlate(blueprintPlates[nextIdx].slot, {
              forceSelect: true,
              direction: dir,
            });
          }
        },
        { signal },
      );

      // Allow clicking the lower meta area to toggle plate selection too, while
      // preserving native text selection on .build-log-note (SPEC §0).
      const metaEl = entry.querySelector<HTMLElement>(".build-log-meta");
      metaEl?.addEventListener(
        "click",
        () => {
          const selectedText = window.getSelection?.()?.toString().trim() ?? "";
          if (selectedText.length > 0) return;
          selectBlueprintPlate(slot);
        },
        { signal },
      );
    });
  };

  const armBuildLogObserver = () => {
    if (buildLogEnhanced || buildLogObserver || signal.aborted) return;
    const target = document.getElementById("build-log");
    if (!target) return;
    if (typeof IntersectionObserver === "undefined") {
      ensureBuildLogEnhanced();
      return;
    }
    buildLogObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          ensureBuildLogEnhanced();
        }
      },
      { rootMargin: "600px 0px" },
    );
    buildLogObserver.observe(target);
  };

  // If deep-linked or already scrolled past Hero at init, wire below-the-fold chrome immediately;
  // unscrolled Hero mobile cold boot skips all non-hero queries/mutations until scroll or interaction.
  const initialHash =
    typeof window !== "undefined"
      ? window.location.hash.replace(/^#/, "").trim().toLowerCase()
      : "";
  if (headerScrollLastY > 40 || isValidChapterValue(initialHash)) {
    syncChapterRailMarkers();
  }
  if (headerScrollLastY > 180 || initialHash === "how-built") {
    ensureBuildStageChromeWired();
  }
  if (headerScrollLastY > 0) {
    syncSequentialPartVisibilityForScroll(getCurrentStageScrollRatio());
  }
  if (initialHash === "build-log") {
    ensureBuildLogEnhanced();
  } else if (headerScrollLastY > 240) {
    armBuildLogObserver();
  }

  const cleanupChromeEnhancements = () => {
    clearPendingFooterAnchor();
    releaseMobileNavScrollLock();
    if (headerPointerBlurTimer !== null) {
      window.clearTimeout(headerPointerBlurTimer);
      headerPointerBlurTimer = null;
    }
    dragHintTriggerController?.abort();
    dragHintTriggerController = null;
    partRailObserver?.disconnect();
    partRailObserver = null;
    buildStepperObserver?.disconnect();
    buildStepperObserver = null;
    if (buildStepperEl) {
      delete buildStepperEl.dataset.timelineVh;
      buildStepperEl
        .querySelectorAll<HTMLElement>("[data-build-stage], .build-step-pill")
        .forEach((pill) => {
          delete pill.dataset.scrollRatio;
          pill.style.removeProperty("--stage-ratio");
        });
      buildStepperEl = null;
    }
    if (chapterDotsRailEl) {
      delete chapterDotsRailEl.dataset.timelineVh;
      chapterDotsRailEl
        .querySelectorAll<HTMLElement>(".chapter-dot, [data-chapter]")
        .forEach((dot) => {
          delete dot.dataset.scrollRatio;
          dot.style.removeProperty("--chapter-marker-ratio");
        });
      chapterDotsRailEl = null;
    }
    chapterRailMarkersSynced = false;
    buildStageMarkersSynced = false;
    cachedScrollSpacerEl = null;
    cachedStageMaxScroll = 0;
    lastReportedScrollRatio = null;
    lastReportedStage = null;
    sequentialPartHostObserver?.disconnect();
    sequentialPartHostObserver = null;
    sequentialPartCardObserver?.disconnect();
    sequentialPartCardObserver = null;
    if (observedSequentialCard) {
      observedSequentialCard.querySelector(".part-label-step-row")?.remove();
      observedSequentialCard.querySelector(".part-label-step-progress")?.remove();
      delete observedSequentialCard.dataset.stepEnhanced;
      delete observedSequentialCard.dataset.partIndex;
      delete observedSequentialCard.dataset.partTotal;
      observedSequentialCard = null;
    }
    lastSequentialPartId = null;
    popoverStateObserver?.disconnect();
    popoverStateObserver = null;
    navMoreObserved = false;
    viewMenuObserved = false;
    buildLogObserver?.disconnect();
    buildLogObserver = null;
    if (navMoreMenu) {
      clearCloseHideTimer(navMoreMenu);
      gsap.killTweensOf(navMoreMenu);
      gsap.set(navMoreMenu, { clearProps: "opacity,transform" });
      navMoreMenu.style.pointerEvents = "";
      navMoreMenu.style.animation = "";
      navMoreMenu.style.transition = "";
      resetRovingTabIndex(navMoreMenu);
      navMoreMenu
        .querySelectorAll(".chrome-state-badge")
        .forEach((badge) => badge.remove());
    }
    if (viewMenuPopover) {
      clearCloseHideTimer(viewMenuPopover);
      gsap.killTweensOf(viewMenuPopover);
      gsap.set(viewMenuPopover, { clearProps: "opacity,transform" });
      viewMenuPopover.style.pointerEvents = "";
      viewMenuPopover.style.animation = "";
      viewMenuPopover.style.transition = "";
      resetRovingTabIndex(viewMenuPopover);
      viewMenuPopover
        .querySelectorAll(".chrome-state-badge")
        .forEach((badge) => badge.remove());
    }
    if (mobileNavSheet) {
      clearCloseHideTimer(mobileNavSheet);
      gsap.killTweensOf(mobileNavSheet);
      gsap.set(mobileNavSheet, { clearProps: "opacity,transform" });
      mobileNavSheet.style.pointerEvents = "";
      mobileNavSheet.style.animation = "";
      mobileNavSheet.style.transition = "";
    }
    if (prototypeMark) {
      prototypeMark.classList.remove("is-tooltip-open", "is-tooltip-dismissed");
    }
    if (prototypeTooltip) {
      prototypeTooltip.style.marginLeft = "";
      prototypeTooltip.style.maxWidth = "";
    }
    prototypeTooltipOpen = false;
    prototypeMarkHovered = false;
    if (hudTop) {
      gsap.killTweensOf(hudTop);
      gsap.set(hudTop, { clearProps: "transform" });
      hudTop.classList.remove(
        "is-header-hidden",
        "is-hidden-nav",
        "is-nav-hidden",
      );
      delete hudTop.dataset.hidden;
    }
    for (const plate of blueprintPlates) {
      plate.entry.classList.remove("is-selected");
      delete plate.entry.dataset.selected;
      delete plate.entry.dataset.plateEnhanced;
      if (plate.prevEntryTabIndex !== null) {
        plate.entry.setAttribute("tabindex", plate.prevEntryTabIndex);
      }
      plate.trigger.remove();
    }
    blueprintPlates.length = 0;
    if (buildLogDetailBar) {
      gsap.killTweensOf(buildLogDetailBar);
      buildLogDetailBar.remove();
    }
    buildLogDetailBar = null;
    buildLogDetailPanel = null;
    buildLogDetailPreviewHost = null;
    buildLogDetailCopyWrap = null;
    buildLogDetailKickerEl = null;
    buildLogDetailTitleEl = null;
    buildLogDetailTextEl = null;
    buildLogDetailNoteEl = null;
    buildLogDetailSpecsEl = null;
    buildLogDetailStatusEl = null;
    buildLogLiveStatusEl?.remove();
    buildLogLiveStatusEl = null;
    buildLogSection = null;
    buildLogEnhanced = false;
    cachedFooterBuildLogEl = null;
    cachedSiteFooterEl = null;
    selectedBlueprintSlot = null;
    lastViewMenuActiveCount = null;
    prototypeTooltipClamped = false;
    releaseUIChromeStyles?.();
    releaseUIChromeStyles = null;
  };

  // Ensure observers and hint timers clean up even if caller aborts `signal` without calling `dispose()`
  signal.addEventListener(
    "abort",
    () => {
      shortcutsObserver?.disconnect();
      shortcutsObserver = null;
      chapterNavObserver?.disconnect();
      chapterNavObserver = null;
      buildLogObserver?.disconnect();
      buildLogObserver = null;
      removeDragHint();
      cleanupChromeEnhancements();
    },
    { once: true },
  );

  return {
    isNavMoreOpen: () => navMoreOpen,
    closeNavMore: (restoreFocus = false) => setNavMoreOpen(false, restoreFocus),
    isViewMenuOpen: () => viewMenuOpen,
    closeViewMenu: (restoreFocus = false) => setViewMenuOpen(false, restoreFocus),
    isMobileNavOpen: () => mobileNavOpen,
    closeMobileNav: (restoreFocus = false) =>
      setMobileNavOpen(false, restoreFocus),
    closeAllMenus() {
      setNavMoreOpen(false);
      setViewMenuOpen(false);
      setMobileNavOpen(false);
    },
    syncViewMenuActiveCount(activeCount: number) {
      const normalized = Math.max(0, Math.round(activeCount));
      if (normalized === 0 && !buildStageChromeWired) {
        lastViewMenuActiveCount = 0;
        return;
      }
      ensureBuildStageChromeWired();
      applyViewMenuActiveCount(normalized, true);
    },
    syncTimelineProgress(
      scrollProgress: number,
      activeStage: BuildSubStage | null = null,
    ) {
      if (signal.aborted || !Number.isFinite(scrollProgress)) return;
      const clamped = Math.max(0, Math.min(1, scrollProgress));
      lastReportedScrollRatio = clamped;
      lastReportedStage = activeStage;
      if (clamped > 0.02) {
        syncChapterRailMarkers();
      }
      if (clamped >= BUILD_STAGE_SCROLL_RATIOS.assembled - 0.02) {
        ensureBuildStageChromeWired();
      }
      syncSequentialPartVisibilityForScroll(clamped, activeStage);
    },
    dispose() {
      shortcutsObserver?.disconnect();
      shortcutsObserver = null;
      chapterNavObserver?.disconnect();
      chapterNavObserver = null;
      buildLogObserver?.disconnect();
      buildLogObserver = null;
      removeDragHint();
      setNavMoreOpen(false, false, undefined, true);
      setViewMenuOpen(false, false, undefined, true);
      setMobileNavOpen(false, false, true);
      cleanupChromeEnhancements();
    },
  };
}
