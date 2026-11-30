import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { Flip } from "gsap/Flip";
import { ROBOT_COMPONENTS, type RobotComponentMeta } from "../data/components.ts";

// ============================================================================
// Public Types & Integration Contract
// ============================================================================

export type MotionChapterId =
  | "meet-pyro"
  | "what-is-pyro"
  | "how-built"
  | "in-action"
  | "why-pyro";

export type MotionTheme = "hero" | "studio" | "kitchen";

export interface MotionLenisLike {
  raf(timeMs: number): void;
  getProgress?(): number;
  getVelocity?(): number;
  onScroll?(
    cb: (progress: number, scrollY: number, velocity: number) => void,
  ): () => void;
  on?(event: "scroll", cb: (...args: unknown[]) => void): (() => void) | void;
}

export interface MotionSystemOptions {
  /** Lenis controller driven inside the single unified gsap.ticker loop. */
  lenis?: MotionLenisLike | null;
  /** Primary 3D render callback driven inside the same gsap.ticker loop. */
  onRenderFrame?: (timeSec: number, deltaMs: number) => void;
  /** Alias for onRenderFrame (supports callers passing render3D). */
  render3D?: (timeSec: number) => void;
  /** Fires when "Meet Pyro" SplitText characters rise so the 3D dolly-in stays synced. */
  onHeroDollyStart?: () => void;
  /** Fires once preloader + intro completes (or immediately for returning visitors). */
  onIntroComplete?: () => void;
  /**
   * Fires when pinned disassembly scrubs explode progress (0..1)
   * or when reduced motion directly reveals the exploded state.
   */
  onExplodeProgress?: (
    explodeProgress: number,
    source: "scroll" | "reduced-motion",
  ) => void;
  /**
   * Optional callback tracking sequential disassembly part separation milestones
   * as the user scrubs through How It's Built (null when cleared or during manual inspection).
   * Purely visual/informational — never locks 3D hover or fights X dismiss.
   */
  onDisassemblyPartFocus?: (componentId: string | null) => void;
  /** Fires as each of the 14 components reaches its exploded position (one card at a time). */
  onSequentialPartReveal?: (
    componentId: string | null,
    meta: RobotComponentMeta | null,
  ) => void;
  /** Fires during the Data Flow draw reveal (0..1) so shader/SVG conduits animate once. */
  onDataFlowDraw?: (progress: number) => void;
  /** Fires during studio-to-kitchen background & ambient crossfade (0 = studio, 1 = kitchen). */
  onKitchenBlendChange?: (blend: number) => void;
  /** Fires when the active section theme changes ("hero" | "studio" | "kitchen"). */
  onThemeChange?: (theme: MotionTheme, chapter: MotionChapterId) => void;
  /** Fires after the 2s kitchen-only beat when #command-panel slides into view. */
  onPhoneConsoleReveal?: () => void;
  /**
   * Fires on chapter transitions to release any active hover/part lock
   * (Wheel Hover/Click/Close/Scroll Bug Contract).
   */
  onClearHoverLock?: () => void;
  /** Predicate returning true while a modal, drawer, or menu is open (keeps header visible). */
  isOverlayOpen?: () => boolean;
  /** Predicate returning true while the user is manually hovering/inspecting a 3D part. */
  isUserInspectingPart?: () => boolean;
  /** Optional DOM root (defaults to document). */
  root?: Document | HTMLElement;
  /** Custom sessionStorage key used to skip intro for returning visitors in the same session. */
  introSessionKey?: string;
}

export interface MotionSystemController {
  /** Manually advance one unified ticker step (Lenis + ScrollTrigger + 3D render). */
  tick(timeSec?: number): void;
  /** Drive the preloader 1px progress line (0..100) and optional milestone label. */
  setBootProgress(pct: number, label?: string): void;
  /** Finish the preloader lift and play the SplitText "Meet Pyro" hero intro (idempotent). */
  completePreloader(): void;
  /** Notify the motion system when the active chapter changes. */
  notifyChapter(id: MotionChapterId | string): void;
  /** Notify entry into In Action for the 2s kitchen-only beat + phone console slide-in. */
  notifyInActionEntered(options?: { immediate?: boolean }): void;
  /** Sync explode progress (0..1) from scroll into sequential part labels, Data Flow & scrubber. */
  syncExplodeFromScroll(progress: number, scrollRatio?: number): void;
  /** Refresh ScrollTrigger measurements and re-seat Flip pills after lazy DOM mounts. */
  refresh(): void;
  /** Cleanly revert gsap.matchMedia(), ScrollTriggers, SplitText instances, ticker & listeners. */
  destroy(): void;
}

// ============================================================================
// Constants & Ordered Hardware Metadata
// ============================================================================

const DEFAULT_INTRO_SESSION_KEY = "pyrobot:intro-seen:v1";

const SCROLL_CUE_HIDE_PX = 40;
const SCROLL_CUE_SHOW_PX = 20;

const HEADER_SCROLL_GLASS_PX = 40;
const HEADER_HIDE_DELTA_PX = 10;
const HEADER_SHOW_DELTA_PX = 6;
const HERO_EXIT_SCROLL_RATIO = 0.12;

const HOW_BUILT_START_RATIO = 0.17;
const HOW_BUILT_END_RATIO = 0.62;
const DISASSEMBLE_START_RATIO = 0.21;
const DISASSEMBLE_END_RATIO = 0.45;
const KITCHEN_CROSSFADE_START_RATIO = 0.62;
const KITCHEN_CROSSFADE_END_RATIO = 0.68;
const KITCHEN_EXIT_START_RATIO = 0.90;
const KITCHEN_EXIT_END_RATIO = 0.94;

const DATA_FLOW_START_RATIO = 0.45;
const DATA_FLOW_END_RATIO = 0.53;

const IN_ACTION_KITCHEN_BEAT_SEC = 2.0;
const MAX_MAGNETIC_OFFSET_PX = 6;

const CHAPTER_TO_THEME: Record<MotionChapterId, MotionTheme> = {
  "meet-pyro": "hero",
  "what-is-pyro": "studio",
  "how-built": "studio",
  "in-action": "kitchen",
  "why-pyro": "studio",
};

const CHAPTER_SECTION_SELECTORS: ReadonlyArray<{
  chapter: MotionChapterId;
  selector: string;
  theme: MotionTheme;
  headingSelector: string;
  bodySelector: string;
}> = [
  {
    chapter: "meet-pyro",
    selector: "#hero-stage",
    theme: "hero",
    headingSelector: "#hero-wordmark",
    bodySelector: ".hero-intro-whisper",
  },
  {
    chapter: "what-is-pyro",
    selector: "#what-stage",
    theme: "studio",
    headingSelector: "#what-heading",
    bodySelector: ".what-body",
  },
  {
    chapter: "how-built",
    selector: "#build-stage",
    theme: "studio",
    headingSelector: "#build-stage-title",
    bodySelector: ".build-stage-body",
  },
  {
    chapter: "in-action",
    selector: "#action-stage",
    theme: "kitchen",
    headingSelector: "#action-heading",
    bodySelector: ".action-mode-switcher",
  },
  {
    chapter: "why-pyro",
    selector: "#why-stage",
    theme: "studio",
    headingSelector: "#why-heading",
    bodySelector: ".why-pillars",
  },
];

const MAGNETIC_CTA_SELECTOR = [
  "[data-magnetic-cta]",
  "#btn-explore-hardware",
  "#btn-toggle-command",
  ".cta-pill",
  ".cta-btn--primary",
  ".cta-btn--navy",
  ".nav-btn--primary",
  ".nav-btn--navy",
].join(", ");

const SEGMENTED_CONTROL_SELECTOR = [
  "[data-flip-group]",
  ".action-mode-switcher",
  ".build-stepper",
  ".vision-mode-tabs",
  ".vision-palette-pills",
  ".role-switcher",
  ".supervisor-view-tabs",
  ".supervisor-sens-group",
  ".camera-preset-bar",
].join(", ");

const REVEAL_IMAGE_SELECTOR = [
  "[data-reveal-image]",
  ".build-log-photo",
  ".build-log-media",
  ".why-frame-media",
  ".action-film-frame",
].join(", ");

const PART_LABEL_SELECTOR = [
  "[data-sequential-part-label]",
  ".motion-part-label",
  ".build-part-label",
  ".part-label-card",
].join(", ");

const PART_CARD_MIN_EXPLODE = 0.05;
const PART_MILESTONE_LEAD = 0.035;
const PART_MILESTONE_HYSTERESIS = 0.012;
const DISMISS_RESCRUB_THRESHOLD = 0.03;
const EXTERNAL_SYNC_FRESHNESS_MS = 280;
// Clamp frame deltas in the single gsap.ticker so tab switches, GC pauses,
// or lazy module resolves never inject scroll/camera jumps.
const MAX_TICK_DELTA_MS = 50;
// Micro-slice startup budgets so no single gsap.ticker or idle motion callback
// exceeds the 32 ms frame budget during boot on desktop or 4x-throttled mobile.
const MOBILE_BREAKPOINT_PX = 960;
const MOBILE_HERO_SCROLL_THRESHOLD_PX = 24;
const IDLE_SLICE_BUDGET_MS = 8;
const MOBILE_IDLE_SLICE_BUDGET_MS = 4;
const MAX_FLIP_GROUPS_PER_IDLE_SLICE = 2;
const MOBILE_MAX_FLIP_GROUPS_PER_IDLE_SLICE = 1;
const HEAVY_TICK_THRESHOLD_MS = 24;
const HEAVY_TICK_COOLDOWN_MS = 120;
const MOBILE_HEAVY_TICK_COOLDOWN_MS = 240;
const IDLE_SLICE_TIMEOUT_MS = 1200;
const IDLE_SLICE_FALLBACK_MS = 32;
const DESKTOP_INTER_SLICE_DELAY_MS = 32;
const MOBILE_INTER_SLICE_DELAY_MS = 80;
const INITIAL_WEBGL_FRAME_WAIT_DESKTOP_MS = 400;
const INITIAL_WEBGL_FRAME_WAIT_MOBILE_MS = 900;
const REFRESH_MAX_YIELD_RETRIES = 8;
const PRELOADER_IDLE_FALLBACK_MS = 2800;
// On mobile (<=960px) while the user has not scrolled past the Hero (scrollY < 24px),
// keep below-fold ScrollTriggers, FLIP segmented controls, and ScrollTrigger.refresh()
// deferred past the initial mobile Lighthouse TBT boot window, while flushing
// instantaneously the moment the user scrolls or interacts.
const MOBILE_BOOT_IDLE_COOLDOWN_MS = 10000;
const MOBILE_PRELOADER_IDLE_FALLBACK_MS = 12000;
const PRELOADER_FAILSAFE_MS = 2600;
const FONTS_SETTLE_MAX_WAIT_MS = 1800;

// Exact 14 sequential one-by-one stagger[1] arrival endpoints matching components.ts
const PART_MILESTONES: readonly number[] = [
  0.085, 0.16, 0.235, 0.31, 0.385, 0.46, 0.535, 0.61, 0.685, 0.76, 0.835,
  0.91, 0.965, 1.0,
];

// Deterministic sequential arrival order matching PyroBotExperience explode stagger[1]
const SEQUENTIAL_COMPONENTS: readonly RobotComponentMeta[] = [
  ...ROBOT_COMPONENTS,
].sort((a, b) => a.stagger[1] - b.stagger[1]);

let scrollTriggerPluginRegistered = false;
let splitTextPluginRegistered = false;
let flipPluginRegistered = false;

function ensureScrollTriggerPlugin(): void {
  if (scrollTriggerPluginRegistered) return;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({
    ignoreMobileResize: true,
    // Avoid synchronous DOMContentLoaded/load/visibilitychange ScrollTrigger.refresh()
    // forced reflows during Hero boot; below-the-fold refresh is deferred after hero paint.
    autoRefreshEvents: "resize",
  });
  scrollTriggerPluginRegistered = true;
}

function ensureSplitTextPlugin(): void {
  if (splitTextPluginRegistered) return;
  gsap.registerPlugin(SplitText);
  splitTextPluginRegistered = true;
}

function ensureFlipPlugin(): void {
  if (flipPluginRegistered) return;
  gsap.registerPlugin(Flip);
  flipPluginRegistered = true;
}

// ============================================================================
// Pure Math & DOM Helpers
// ============================================================================

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function gentleSmoothstep(t: number): number {
  const c = clamp01(t);
  const smooth = c * c * (3 - 2 * c);
  return c * 0.6 + smooth * 0.4;
}

/**
 * Mirrors PyroBotExperience.computeExplodeProgress(scroll) across the unified 1650vh
 * How It's Built range (scroll 0.17..0.62 -> local 0..1):
 * <= 0.21 assembled (0), 0.21..0.45 gentle disassembly (0..1),
 * 0.45..0.53 Data Flow hold (1), 0.53..0.62 reassemble (1..0), reaching 0 before kitchen starts.
 */
function computeExplodeFromLocalBuildProgress(localP: number): number {
  const scroll =
    HOW_BUILT_START_RATIO +
    clamp01(localP) * (HOW_BUILT_END_RATIO - HOW_BUILT_START_RATIO);
  if (scroll <= DISASSEMBLE_START_RATIO) return 0;
  if (scroll < DISASSEMBLE_END_RATIO) {
    return gentleSmoothstep(
      (scroll - DISASSEMBLE_START_RATIO) /
        (DISASSEMBLE_END_RATIO - DISASSEMBLE_START_RATIO),
    );
  }
  if (scroll <= DATA_FLOW_END_RATIO) return 1;
  if (scroll < HOW_BUILT_END_RATIO) {
    return (
      1 -
      easeInOutCubic(
        (scroll - DATA_FLOW_END_RATIO) /
          (HOW_BUILT_END_RATIO - DATA_FLOW_END_RATIO),
      )
    );
  }
  return 0;
}

/**
 * Studio-to-kitchen ambient blend (0 = black studio, 1 = warm kitchen tone) on the unified 1650vh timeline:
 * <= 0.62 pure studio (0), blends 0..1 across 0.62..0.68, holds kitchen (1) across 0.68..0.90,
 * blends 1..0 across 0.90..0.94, and returns to pure studio (0) at >= 0.94.
 */
function computeKitchenBlendFromScroll(scrollRatio: number): number {
  const s = clamp01(scrollRatio);
  if (s <= KITCHEN_CROSSFADE_START_RATIO) return 0;
  if (s < KITCHEN_CROSSFADE_END_RATIO) {
    return easeInOutCubic(
      (s - KITCHEN_CROSSFADE_START_RATIO) /
        (KITCHEN_CROSSFADE_END_RATIO - KITCHEN_CROSSFADE_START_RATIO),
    );
  }
  if (s <= KITCHEN_EXIT_START_RATIO) return 1;
  if (s < KITCHEN_EXIT_END_RATIO) {
    return (
      1 -
      easeInOutCubic(
        (s - KITCHEN_EXIT_START_RATIO) /
          (KITCHEN_EXIT_END_RATIO - KITCHEN_EXIT_START_RATIO),
      )
    );
  }
  return 0;
}

function isMotionChapterId(id: string): id is MotionChapterId {
  return (
    id === "meet-pyro" ||
    id === "what-is-pyro" ||
    id === "how-built" ||
    id === "in-action" ||
    id === "why-pyro"
  );
}

function isPureStudioChapter(chapter: MotionChapterId): boolean {
  return (
    chapter === "meet-pyro" ||
    chapter === "what-is-pyro" ||
    chapter === "why-pyro"
  );
}

function isNonHeroHash(hash: string): boolean {
  const normalized = hash.replace(/^#/, "").trim().toLowerCase();
  return (
    normalized.length > 0 &&
    normalized !== "top" &&
    normalized !== "meet-pyro" &&
    normalized !== "hero-stage"
  );
}

function readSessionFlag(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSessionFlag(key: string): void {
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Ignore storage restriction errors in sandboxed/private browsing contexts.
  }
}

function getNativeMaxScroll(): number {
  const docEl = document.documentElement;
  const body = document.body;
  const scrollHeight = Math.max(
    docEl?.scrollHeight ?? 0,
    body?.scrollHeight ?? 0,
  );
  return Math.max(scrollHeight - window.innerHeight, 0);
}

function getStageMaxScroll(
  scrollSpacer: HTMLElement | null,
  cachedMax?: number,
): number {
  if (typeof cachedMax === "number" && cachedMax > 0) {
    return cachedMax;
  }
  if (scrollSpacer && scrollSpacer.offsetHeight > 0) {
    return Math.max(scrollSpacer.offsetHeight - window.innerHeight, 1);
  }
  return getNativeMaxScroll();
}

function getScrollProgressFallback(
  scrollSpacer: HTMLElement | null = null,
  scrollY: number = window.scrollY,
  cachedMax?: number,
): number {
  const maxScroll = getStageMaxScroll(scrollSpacer, cachedMax);
  if (maxScroll <= 0) return 0;
  const safeY = Number.isFinite(scrollY) ? Math.max(0, scrollY) : 0;
  return clamp01(safeY / maxScroll);
}

function isElementInFlowLayout(el: HTMLElement): boolean {
  const pos = window.getComputedStyle(el).position;
  return pos !== "absolute" && pos !== "fixed";
}

function findActiveSegmentOption(container: HTMLElement): HTMLElement | null {
  return (
    container.querySelector<HTMLElement>(
      'button.is-active, [role="tab"].is-active, button[aria-pressed="true"], [role="tab"][aria-selected="true"]',
    ) ?? container.querySelector<HTMLElement>('button, [role="tab"]')
  );
}

// ============================================================================
// Motion System Factory
// ============================================================================

export function initMotionSystem(
  opts: MotionSystemOptions = {},
): MotionSystemController {
  // Safe SSR / Node test no-op controller
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      tick() {},
      setBootProgress() {},
      completePreloader() {},
      notifyChapter() {},
      notifyInActionEntered() {},
      syncExplodeFromScroll() {},
      refresh() {},
      destroy() {},
    };
  }

  const root: Document | HTMLElement = opts.root ?? document;
  const query = <T extends Element = HTMLElement>(selector: string): T | null =>
    root.querySelector<T>(selector);
  const queryAll = <T extends Element = HTMLElement>(selector: string): T[] =>
    Array.from(root.querySelectorAll<T>(selector));

  const introSessionKey = opts.introSessionKey ?? DEFAULT_INTRO_SESSION_KEY;
  const returningVisitor = readSessionFlag(introSessionKey);

  // ==========================================================================
  // Boot Phase 1 — Pure Read Pass (BEFORE any plugin registration or DOM writes)
  // Eliminates all interleaved read-write forced reflows during initial boot.
  // ==========================================================================
  const initialViewportW = window.innerWidth;
  const initialViewportH = window.innerHeight;
  const initialScrollY = Number.isFinite(window.scrollY)
    ? Math.max(0, window.scrollY)
    : 0;
  const initialHash = window.location.hash;
  const initialReducedMotion =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

  // Core DOM anchors (all queried defensively so partial DOM updates remain safe)
  const stageSticky = query<HTMLElement>("#stage-sticky");
  const scrollSpacer = query<HTMLElement>(".scroll-spacer");
  const hudTop = query<HTMLElement>("#hud-top");
  const bootLoader = query<HTMLElement>("#boot-loader, .boot-loader");
  const bootLoaderBar =
    bootLoader?.querySelector<HTMLElement>(
      ".preloader-line, .boot-loader-bar, [data-boot-bar]",
    ) ?? null;
  const bootLoaderLabel =
    bootLoader?.querySelector<HTMLElement>(
      "#boot-loader-label, .boot-loader-label, [data-boot-label]",
    ) ?? null;
  const scrollCue = query<HTMLElement>("#scroll-cue, .scroll-cue");
  const scrollCueRunner =
    scrollCue?.querySelector<HTMLElement>(
      ".scroll-cue-runner, .scroll-track-runner",
    ) ?? null;
  const heroWordmark = query<HTMLElement>(
    "#hero-wordmark, [data-hero-headline], .hero-backdrop-wordmark",
  );
  const heroLead = query<HTMLElement>(".hero-lead");
  const heroCta = query<HTMLElement>(".hero-ctas, #btn-explore-hardware");
  const buildStage = query<HTMLElement>("#build-stage");
  const buildLogSection = query<HTMLElement>("#build-log");
  const explodeScrubber = query<HTMLInputElement>("#hw-explode-scrubber");
  const explodeReadout = query<HTMLElement>("#hw-explode-val");
  const dataFlowCard = query<HTMLElement>("#data-flow-card");
  const commandPanel = query<HTMLElement>("#command-panel");
  const actionFilmOverlay = query<HTMLElement>("#action-film-overlay");
  const actionVisionOverlay = query<HTMLElement>("#action-vision-overlay");
  const componentCalloutEl = query<HTMLElement>("#component-callout");
  const specDrawerEl = query<HTMLElement>("#spec-drawer");

  const initialSpacerHeight =
    initialScrollY > 0 && scrollSpacer ? scrollSpacer.offsetHeight : -1;
  const initialHudTransition = hudTop ? hudTop.style.transition : "";
  const chaptersNeedingTheme: Array<{
    el: HTMLElement;
    theme: MotionTheme;
  }> = [];
  for (const cfg of CHAPTER_SECTION_SELECTORS) {
    const sectionEl = query<HTMLElement>(cfg.selector);
    if (sectionEl && !sectionEl.dataset.theme) {
      chaptersNeedingTheme.push({ el: sectionEl, theme: cfg.theme });
    }
  }

  // Register only ScrollTrigger up front (SplitText & Flip register lazily on first use,
  // avoiding Flip's body offsetParent test-div reflow during Hero boot).
  ensureScrollTriggerPlugin();

  // Mutable runtime state
  let destroyed = false;
  let isReducedMotion = initialReducedMotion;
  let bootPct = 0;
  let preloaderCompleted = false;
  let bootBarStyled = false;
  let lastBootAriaNow = "";
  let lastBootAriaText = "";
  let lastBootLabelText = "";
  let lastBootBarTransform = "";
  const bootBarState = { scaleX: 0 };
  let bootBarTween: gsap.core.Tween | null = null;
  let introTimeline: gsap.core.Timeline | null = null;
  let heroWordmarkSplit: SplitText | null = null;
  let pendingPreloaderRafId: number | null = null;
  let pendingPreloaderTimerId: number | null = null;
  let pendingHeroSplitRafId: number | null = null;
  let pendingHeroSplitTimerId: number | null = null;
  let pendingReturnIntroRafId: number | null = null;
  let pendingReturnIntroTimerId: number | null = null;
  let preloaderFailsafeTimerId: number | null = null;
  let buildLogRevealed = false;
  let buildLogTween: gsap.core.Tween | null = null;
  let currentChapter: MotionChapterId = "meet-pyro";
  let currentTheme: MotionTheme = "hero";
  let lastHeaderTheme: MotionTheme | null = null;
  let lastHeaderChapter: MotionChapterId | null = null;
  let lastHeaderScrolled: boolean | null = null;
  let headerHidden = false;
  let scrollCueHidden = initialScrollY > SCROLL_CUE_HIDE_PX;
  let scrollCueReducedApplied = false;
  let reducedPreloaderFadeTween: gsap.core.Tween | null = null;
  let cachedViewportW = initialViewportW;
  let cachedViewportH = initialViewportH;
  let cachedSpacerHeight = initialSpacerHeight > 0 ? initialSpacerHeight : -1;
  let cachedStageMaxScroll =
    cachedSpacerHeight > 0
      ? Math.max(cachedSpacerHeight - initialViewportH, 1)
      : -1;
  let cachedNativeMaxScroll = -1;
  let lastScrollY = initialScrollY;
  let lastScrollRatio = 0;
  let lastExplodeProgress = 0;
  let lastScrubberPct = -1;
  let lastKitchenBlend = -1;
  let lastKitchenCssVal = "";
  let lastWashOpacity = "";
  let lastWashVisibility = "";
  let targetKitchenBlend = -1;
  const kitchenBlendState = { value: 0 };
  let kitchenBlendTween: gsap.core.Tween | null = null;
  let activeSequentialPartId: string | null = null;
  let activeSequentialIndex = -1;
  let sequentialPartCardEl: HTMLElement | null = null;
  let checkedInitialPartLabelDom = false;
  let createdSequentialPartCard = false;
  let sequentialCardVisible = false;
  let sequentialCardFadingOut = false;
  let partLabelTimeline: gsap.core.Timeline | null = null;
  let suppressSequentialUntilScrub = false;
  let dismissedAtExplodeProgress = 0;
  let lastExternalExplodeSyncAt = 0;
  let dataFlowDrawnThisVisit = false;
  let dataFlowDrawTween: gsap.core.Tween | null = null;
  let isUserScrubbingExplode = false;
  let inActionDelayCall: gsap.core.Tween | null = null;
  let phoneSlideTween: gsap.core.Tween | null = null;
  let phoneRevealedForActionVisit = false;
  let awaitingPanelOpenForSlideIn = false;
  let kitchenWashEl: HTMLElement | null = null;
  let createdKitchenWash = false;
  let lastTickedScrollY = initialScrollY;
  let hasScrolledSinceBoot = initialScrollY > 0;
  let scrollDirtyFromEvent = false;
  let tickerInitialized = false;
  let firstRenderCompleted = false;
  let inTickerFrame = false;
  let postPreloaderFrameCount = 0;
  let preloaderCompletedAtMs = -Infinity;
  let isBelowFoldReady = false;
  let lastHeavyTickAtMs = -Infinity;
  let lastRawTickTimeSec: number | null = null;
  let clampedElapsedSec = 0;
  let scrollTriggerUpdatedThisTick = false;
  let pendingRefreshTimerId: number | null = null;
  let pendingRefreshIdleId: number | null = null;
  let pendingRefreshQueued = false;
  let pendingRefreshSafe = true;
  let pendingRefreshPreferIdle = false;
  let pendingRefreshRetries = 0;
  let pendingRefreshReseatPills = false;
  let pendingRefreshWaitingForFonts = false;
  let fontsSettleTimerId: number | null = null;
  const bootStartedAtMs = nowMs();
  let fontsSettled =
    typeof document.fonts === "undefined" ||
    document.fonts.status === "loaded";
  let dispatchPendingFontRefresh: (() => void) | null = null;
  if (!fontsSettled && typeof document.fonts?.ready?.then === "function") {
    void document.fonts.ready.then(() => {
      fontsSettled = true;
      if (fontsSettleTimerId !== null) {
        window.clearTimeout(fontsSettleTimerId);
        fontsSettleTimerId = null;
      }
      if (!destroyed && pendingRefreshWaitingForFonts) {
        pendingRefreshWaitingForFonts = false;
        dispatchPendingFontRefresh?.();
      }
    });
  }
  let reseatPillsAfterRefresh: (() => void) | null = null;
  let bindNewSegmentedGroups: (() => void) | null = null;
  let flushBelowFoldMount: (() => void) | null = null;
  let scheduleDeferredFlushMount:
    | ((options?: { triggerRefresh?: boolean; safe?: boolean }) => void)
    | null = null;
  let kickBelowFoldSlices: (() => void) | null = null;
  let startScrollCueLoopIfReady: (() => void) | null = null;
  const prevHudTransition = initialHudTransition;

  const revealedChapters = new Set<MotionChapterId>();
  const revealedImages = new WeakSet<Element>();
  const activeSplits = new Set<SplitText>();
  const titleSplitMap = new Map<MotionChapterId, SplitText>();
  const magneticRectCache = new Map<HTMLElement, DOMRect>();
  const persistentCleanups: Array<() => void> = [];
  const flipControllers: Array<{
    group: HTMLElement;
    sync: (animate: boolean) => void;
  }> = [];

  // Cached stage & viewport geometry — invalidated strictly on resize / refreshInit
  // so hot scroll frames and ScrollTrigger callbacks never force synchronous reflows.
  const invalidateCachedLayoutMetrics = (): void => {
    cachedViewportW = window.innerWidth;
    cachedViewportH = window.innerHeight;
    cachedSpacerHeight = -1;
    cachedStageMaxScroll = -1;
    cachedNativeMaxScroll = -1;
    magneticRectCache.clear();
  };

  // True while inside gsap.ticker or before the first two post-preloader WebGL frames
  // complete (bounded by a short wall-clock ceiling so headless/paused tickers never stall).
  const isInInitialWebGLFrames = (): boolean => {
    if (inTickerFrame) return true;
    if (preloaderCompleted && postPreloaderFrameCount < 2) {
      const maxWaitMs =
        cachedViewportW <= MOBILE_BREAKPOINT_PX
          ? INITIAL_WEBGL_FRAME_WAIT_MOBILE_MS
          : INITIAL_WEBGL_FRAME_WAIT_DESKTOP_MS;
      if (nowMs() - preloaderCompletedAtMs < maxWaitMs) {
        return true;
      }
    }
    return false;
  };

  const cancelPendingScrollTriggerRefresh = (): void => {
    if (pendingRefreshTimerId !== null) {
      window.clearTimeout(pendingRefreshTimerId);
      pendingRefreshTimerId = null;
    }
    if (
      pendingRefreshIdleId !== null &&
      typeof window.cancelIdleCallback === "function"
    ) {
      window.cancelIdleCallback(pendingRefreshIdleId);
      pendingRefreshIdleId = null;
    }
    if (fontsSettleTimerId !== null) {
      window.clearTimeout(fontsSettleTimerId);
      fontsSettleTimerId = null;
    }
    pendingRefreshQueued = false;
    pendingRefreshSafe = true;
    pendingRefreshPreferIdle = false;
    pendingRefreshRetries = 0;
    pendingRefreshReseatPills = false;
    pendingRefreshWaitingForFonts = false;
    dispatchPendingFontRefresh = null;
  };

  /**
   * Coalesced macrotask / idle ScrollTrigger.refresh() scheduler.
   * Guarantees ScrollTrigger.refresh() NEVER runs synchronously inside gsap.ticker
   * or in the same animation frame as Frame-1/Frame-2 WebGL renderExternalFrame(),
   * waits once for document.fonts.ready on idle boot refreshes, and skips
   * ScrollTrigger.refresh() altogether when zero triggers exist (avoiding GSAP's
   * internal 100vh probe-div forced reflow).
   */
  const scheduleScrollTriggerRefresh = (options?: {
    safe?: boolean;
    preferIdle?: boolean;
    reseatPills?: boolean;
  }): void => {
    if (destroyed) return;
    const reqSafe = options?.safe ?? true;
    const reqPreferIdle = options?.preferIdle ?? false;
    const reqReseatPills = options?.reseatPills ?? false;

    if (!reqSafe) pendingRefreshSafe = false;
    if (reqReseatPills) pendingRefreshReseatPills = true;
    if (!pendingRefreshQueued) {
      pendingRefreshPreferIdle = reqPreferIdle;
    } else if (!reqPreferIdle && pendingRefreshPreferIdle) {
      pendingRefreshPreferIdle = false;
      if (pendingRefreshWaitingForFonts) {
        pendingRefreshWaitingForFonts = false;
        if (fontsSettleTimerId !== null) {
          window.clearTimeout(fontsSettleTimerId);
          fontsSettleTimerId = null;
        }
        dispatchPendingFontRefresh?.();
      }
    }

    if (pendingRefreshQueued) return;
    pendingRefreshQueued = true;
    pendingRefreshRetries = 0;

    const executeRefresh = (): void => {
      pendingRefreshTimerId = null;
      pendingRefreshIdleId = null;
      if (destroyed) {
        cancelPendingScrollTriggerRefresh();
        return;
      }

      const isMobile = cachedViewportW <= MOBILE_BREAKPOINT_PX;
      const heavyCooldownMs = isMobile
        ? MOBILE_HEAVY_TICK_COOLDOWN_MS
        : HEAVY_TICK_COOLDOWN_MS;
      const sinceHeavyMs = nowMs() - lastHeavyTickAtMs;
      const needsYield =
        inTickerFrame ||
        isInInitialWebGLFrames() ||
        sinceHeavyMs < heavyCooldownMs;

      if (needsYield && pendingRefreshRetries < REFRESH_MAX_YIELD_RETRIES) {
        pendingRefreshRetries += 1;
        const retryDelayMs = inTickerFrame
          ? 0
          : Math.max(
              isMobile ? MOBILE_INTER_SLICE_DELAY_MS : IDLE_SLICE_FALLBACK_MS,
              sinceHeavyMs < heavyCooldownMs
                ? Math.ceil(heavyCooldownMs - sinceHeavyMs)
                : IDLE_SLICE_FALLBACK_MS,
            );
        pendingRefreshTimerId = window.setTimeout(
          dispatchRefreshMacrotask,
          retryDelayMs,
        );
        return;
      }

      const useSafe = pendingRefreshSafe;
      const shouldReseat = pendingRefreshReseatPills;
      pendingRefreshQueued = false;
      pendingRefreshSafe = true;
      pendingRefreshPreferIdle = false;
      pendingRefreshRetries = 0;
      pendingRefreshReseatPills = false;
      pendingRefreshWaitingForFonts = false;
      dispatchPendingFontRefresh = null;

      invalidateCachedLayoutMetrics();
      if (ScrollTrigger.getAll().length > 0) {
        if (useSafe) {
          ScrollTrigger.refresh(true);
        } else {
          ScrollTrigger.refresh();
        }
      }
      if (shouldReseat && isBelowFoldReady) {
        reseatPillsAfterRefresh?.();
      }
    };

    const dispatchRefreshMacrotask = (): void => {
      pendingRefreshTimerId = null;
      if (destroyed) {
        cancelPendingScrollTriggerRefresh();
        return;
      }
      if (
        pendingRefreshPreferIdle &&
        typeof window.requestIdleCallback === "function"
      ) {
        pendingRefreshIdleId = window.requestIdleCallback(
          () => {
            pendingRefreshIdleId = null;
            // Yield via setTimeout(0) out of rAF-tail idle callbacks so ScrollTrigger.refresh()
            // executes in its own clean macrotask, decoupled from WebGL animation frames.
            pendingRefreshTimerId = window.setTimeout(executeRefresh, 0);
          },
          { timeout: IDLE_SLICE_TIMEOUT_MS },
        );
      } else {
        executeRefresh();
      }
    };

    const enqueueInitialDispatch = (): void => {
      if (destroyed || !pendingRefreshQueued) return;
      const initialDelayMs =
        pendingRefreshPreferIdle && cachedViewportW <= MOBILE_BREAKPOINT_PX
          ? MOBILE_INTER_SLICE_DELAY_MS
          : 0;
      pendingRefreshTimerId = window.setTimeout(
        dispatchRefreshMacrotask,
        initialDelayMs,
      );
    };

    // Batch idle boot refreshes cleanly once after fonts settle (bounded so slow fonts never stall)
    const remainingFontWaitMs =
      FONTS_SETTLE_MAX_WAIT_MS - (nowMs() - bootStartedAtMs);
    if (
      pendingRefreshPreferIdle &&
      !fontsSettled &&
      remainingFontWaitMs > 0
    ) {
      pendingRefreshWaitingForFonts = true;
      dispatchPendingFontRefresh = enqueueInitialDispatch;
      fontsSettleTimerId = window.setTimeout(() => {
        fontsSettleTimerId = null;
        fontsSettled = true;
        if (!destroyed && pendingRefreshWaitingForFonts) {
          pendingRefreshWaitingForFonts = false;
          dispatchPendingFontRefresh?.();
        }
      }, Math.ceil(remainingFontWaitMs));
      return;
    }

    enqueueInitialDispatch();
  };

  const getHeroScrollFlushThreshold = (): number =>
    cachedViewportW <= MOBILE_BREAKPOINT_PX
      ? MOBILE_HERO_SCROLL_THRESHOLD_PX
      : 1;

  const getCachedStageMaxScroll = (): number => {
    if (cachedStageMaxScroll > 0) {
      return cachedStageMaxScroll;
    }
    if (scrollSpacer) {
      if (cachedSpacerHeight <= 0) {
        const h = scrollSpacer.offsetHeight;
        if (h > 0) {
          cachedSpacerHeight = h;
        }
      }
      if (cachedSpacerHeight > 0) {
        cachedStageMaxScroll = Math.max(
          cachedSpacerHeight - cachedViewportH,
          1,
        );
        return cachedStageMaxScroll;
      }
    }
    if (cachedNativeMaxScroll < 0) {
      cachedNativeMaxScroll = getNativeMaxScroll();
    }
    return cachedNativeMaxScroll;
  };

  if (scrollSpacer && typeof ResizeObserver !== "undefined") {
    const spacerObserver = new ResizeObserver((entries) => {
      if (destroyed) return;
      const entry = entries[0];
      if (!entry) return;
      const borderSize = entry.borderBoxSize?.[0]?.blockSize;
      const nextH =
        typeof borderSize === "number" && borderSize > 0
          ? Math.round(borderSize)
          : Math.round(entry.contentRect.height);
      if (nextH > 0) {
        cachedSpacerHeight = nextH;
        cachedStageMaxScroll = Math.max(nextH - cachedViewportH, 1);
      }
    });
    spacerObserver.observe(scrollSpacer);
    persistentCleanups.push(() => spacerObserver.disconnect());
  }

  ScrollTrigger.addEventListener("refreshInit", invalidateCachedLayoutMetrics);
  persistentCleanups.push(() =>
    ScrollTrigger.removeEventListener(
      "refreshInit",
      invalidateCachedLayoutMetrics,
    ),
  );

  lastScrollRatio =
    initialScrollY > 0
      ? getScrollProgressFallback(
          scrollSpacer,
          initialScrollY,
          getCachedStageMaxScroll(),
        )
      : 0;

  // Boot Phase 2 — Pure Write Pass (after all initial reads have settled)
  if (hudTop) {
    // Let GSAP own transform on #hud-top without CSS double-transitioning
    hudTop.style.transition =
      "opacity 260ms var(--ease-out-expo), background-color 280ms var(--ease-out-expo), border-color 280ms var(--ease-out-expo)";
  }

  // Ensure canonical data-theme attributes exist on every chapter section
  for (const item of chaptersNeedingTheme) {
    item.el.dataset.theme = item.theme;
  }

  // Dedicated GPU-composited warm kitchen ambient backdrop layer (animates opacity only)
  const ensureKitchenWash = (): HTMLElement | null => {
    if (kitchenWashEl) return kitchenWashEl;
    const existing = query<HTMLElement>(".motion-kitchen-wash");
    if (existing) {
      kitchenWashEl = existing;
      return existing;
    }
    if (!stageSticky) return null;
    const wash = document.createElement("div");
    wash.className = "motion-kitchen-wash";
    wash.setAttribute("aria-hidden", "true");
    wash.style.position = "absolute";
    wash.style.inset = "0";
    wash.style.zIndex = "0";
    wash.style.pointerEvents = "none";
    wash.style.opacity = "0";
    wash.style.visibility = "hidden";
    wash.style.background =
      "radial-gradient(ellipse 88% 74% at 62% 50%, rgba(255, 106, 26, 0.085) 0%, rgba(26, 16, 10, 0.68) 52%, rgba(10, 7, 5, 0.42) 100%)";
    stageSticky.insertBefore(wash, stageSticky.firstChild);
    kitchenWashEl = wash;
    createdKitchenWash = true;
    return wash;
  };

  const commitKitchenBlendValue = (blend: number): void => {
    const clamped = clamp01(blend);
    const snapped = clamped <= 0.001 ? 0 : clamped >= 0.999 ? 1 : clamped;
    if (snapped === lastKitchenBlend) {
      if (
        snapped === 0 &&
        currentChapter === "why-pyro" &&
        lastKitchenCssVal !== "0"
      ) {
        lastKitchenCssVal = "0";
        document.documentElement.style.setProperty("--kitchen-blend", "0");
      }
      return;
    }
    if (
      snapped !== 0 &&
      snapped !== 1 &&
      Math.abs(snapped - lastKitchenBlend) < 0.0015
    ) {
      return;
    }
    lastKitchenBlend = snapped;

    const nextCssVal =
      snapped === 0 ? "0" : snapped === 1 ? "1" : snapped.toFixed(4);
    const skipInitialHeroRootWrite =
      snapped === 0 &&
      lastKitchenCssVal === "" &&
      currentChapter === "meet-pyro";
    if (!skipInitialHeroRootWrite && nextCssVal !== lastKitchenCssVal) {
      lastKitchenCssVal = nextCssVal;
      document.documentElement.style.setProperty("--kitchen-blend", nextCssVal);
    }
    // Lazily create the warm wash layer only once blend > 0 so Hero boot creates zero extra DOM
    const wash = snapped > 0 ? ensureKitchenWash() : kitchenWashEl;
    if (wash) {
      if (nextCssVal !== lastWashOpacity) {
        lastWashOpacity = nextCssVal;
        wash.style.opacity = nextCssVal;
      }
      const nextVis = snapped === 0 ? "hidden" : "visible";
      if (nextVis !== lastWashVisibility) {
        lastWashVisibility = nextVis;
        wash.style.visibility = snapped === 0 ? "hidden" : "visible";
      }
    }
    opts.onKitchenBlendChange?.(snapped);
  };

  const applyKitchenBlend = (blend: number, instant = false): void => {
    const clamped = clamp01(blend);
    if (
      !instant &&
      Math.abs(clamped - targetKitchenBlend) < 0.0015 &&
      (kitchenBlendTween !== null || Math.abs(clamped - lastKitchenBlend) < 0.0015)
    ) {
      return;
    }
    targetKitchenBlend = clamped;

    if (isReducedMotion || instant || lastKitchenBlend < 0) {
      kitchenBlendTween?.kill();
      kitchenBlendTween = null;
      kitchenBlendState.value = clamped;
      commitKitchenBlendValue(clamped);
      return;
    }

    kitchenBlendTween?.kill();
    kitchenBlendTween = gsap.to(kitchenBlendState, {
      value: clamped,
      duration: 0.22,
      ease: "power2.out",
      overwrite: true,
      onUpdate: () => {
        if (!destroyed) {
          commitKitchenBlendValue(kitchenBlendState.value);
        }
      },
      onComplete: () => {
        kitchenBlendTween = null;
        if (!destroyed) {
          commitKitchenBlendValue(clamped);
        }
      },
    });
  };

  const applyHeaderTheme = (
    theme: MotionTheme,
    chapter: MotionChapterId,
  ): void => {
    if (hudTop) {
      if (theme !== lastHeaderTheme) {
        lastHeaderTheme = theme;
        if (hudTop.dataset.theme !== theme) {
          hudTop.dataset.theme = theme;
        }
      }
      if (chapter !== lastHeaderChapter) {
        lastHeaderChapter = chapter;
        if (hudTop.dataset.chapter !== chapter) {
          hudTop.dataset.chapter = chapter;
        }
      }
    }
    if (theme !== currentTheme) {
      currentTheme = theme;
      opts.onThemeChange?.(theme, chapter);
    }
  };

  const setHeaderHidden = (hidden: boolean, instant = false): void => {
    if (!hudTop) return;
    const effectiveHidden = hidden && cachedViewportW > 960;
    const needsMobileRecovery =
      !effectiveHidden &&
      (hudTop.dataset.hidden === "true" ||
        hudTop.classList.contains("is-header-hidden"));
    if (headerHidden === effectiveHidden && !needsMobileRecovery) return;
    headerHidden = effectiveHidden;
    hudTop.dataset.hidden = effectiveHidden ? "true" : "false";
    hudTop.classList.toggle("is-header-hidden", effectiveHidden);

    if (isReducedMotion || instant) {
      if (effectiveHidden) {
        gsap.set(hudTop, { yPercent: -108 });
      } else {
        gsap.set(hudTop, { yPercent: 0, clearProps: "transform" });
      }
      return;
    }

    gsap.to(hudTop, {
      yPercent: effectiveHidden ? -108 : 0,
      duration: effectiveHidden ? 0.36 : 0.34,
      ease: effectiveHidden ? "power3.out" : "expo.out",
      overwrite: "auto",
      onComplete: () => {
        if (!effectiveHidden && !destroyed && hudTop) {
          gsap.set(hudTop, { clearProps: "transform" });
        }
      },
    });
  };

  const setScrollCueRunnerPaused = (paused: boolean): void => {
    if (!scrollCueRunner) return;
    const nextState = paused ? "paused" : "";
    if (scrollCueRunner.style.animationPlayState !== nextState) {
      scrollCueRunner.style.animationPlayState = nextState;
    }
  };

  const updateScrollCueVisibility = (scrollY: number): void => {
    if (!scrollCue) return;
    if (isReducedMotion) {
      if (scrollCueReducedApplied) return;
      scrollCueReducedApplied = true;
      setScrollCueRunnerPaused(true);
      scrollCue.classList.add("is-faded");
      scrollCue.dataset.scrolled = "true";
      scrollCue.style.opacity = "0";
      scrollCue.style.visibility = "hidden";
      scrollCue.setAttribute("aria-hidden", "true");
      scrollCueHidden = true;
      return;
    }
    scrollCueReducedApplied = false;

    if (!scrollCueHidden && scrollY > SCROLL_CUE_HIDE_PX) {
      scrollCueHidden = true;
      setScrollCueRunnerPaused(true);
      scrollCue.classList.add("is-faded");
      scrollCue.dataset.scrolled = "true";
      scrollCue.style.transition = "none";
      gsap.to(scrollCue, {
        opacity: 0,
        xPercent: -50,
        y: 8,
        duration: 0.45,
        ease: "power3.out",
        overwrite: "auto",
        onComplete: () => {
          if (scrollCueHidden && scrollCue) {
            scrollCue.style.visibility = "hidden";
            scrollCue.setAttribute("aria-hidden", "true");
          }
        },
      });
    } else if (scrollCueHidden && scrollY <= SCROLL_CUE_SHOW_PX) {
      scrollCueHidden = false;
      scrollCue.classList.remove("is-faded");
      scrollCue.dataset.scrolled = "false";
      scrollCue.style.transition = "none";
      scrollCue.style.visibility = "visible";
      scrollCue.removeAttribute("aria-hidden");
      if (preloaderCompleted) {
        setScrollCueRunnerPaused(false);
      }
      gsap.fromTo(
        scrollCue,
        { opacity: 0, xPercent: -50, y: 8 },
        {
          opacity: 1,
          xPercent: -50,
          y: 0,
          duration: 0.45,
          ease: "power3.out",
          overwrite: "auto",
          onComplete: () => {
            if (!scrollCueHidden && !destroyed && scrollCue) {
              // Clear inline styles so CSS .hero-stage.is-hidden #scroll-cue stays authoritative
              gsap.set(scrollCue, {
                clearProps: "opacity,transform,visibility,transition",
              });
            }
          },
        },
      );
    }
  };

  const handleScrollMetrics = (scrollRatio: number, scrollY: number): void => {
    if (destroyed) return;
    const safeY = Number.isFinite(scrollY) ? Math.max(0, scrollY) : 0;
    // Always normalize against .scroll-spacer travel height when present so #build-log
    // and #site-footer below the 1650vh stage never shift Chapter 5 Why Pyro into kitchen-exit.
    // Skips offsetHeight at scrollY=0 (Hero boot) and short-circuits via cachedSpacerHeight on scroll.
    const hasStageSpacer =
      safeY > 0 &&
      (cachedSpacerHeight > 0 ||
        Boolean(scrollSpacer && scrollSpacer.offsetHeight > 0));
    const safeRatio =
      safeY <= 0
        ? 0
        : hasStageSpacer
          ? getScrollProgressFallback(
              scrollSpacer,
              safeY,
              getCachedStageMaxScroll(),
            )
          : clamp01(scrollRatio);
    const deltaY = safeY - lastScrollY;
    const ratioJump = Math.abs(safeRatio - lastScrollRatio);
    lastScrollY = safeY;
    lastScrollRatio = safeRatio;

    if (deltaY !== 0 && magneticRectCache.size > 0) {
      magneticRectCache.clear();
    }
    if (safeY >= getHeroScrollFlushThreshold() && !isBelowFoldReady) {
      flushBelowFoldMount?.();
    }

    // 4.6: Hero scroll cue fade after 40px
    updateScrollCueVisibility(safeY);

    // 4.4: Ensure sequential part label fades cleanly once reassemble begins (>= 0.53)
    // and is hard-hidden before kitchen transition (>= 0.62) so zero card ever lingers.
    if (
      safeRatio >= DATA_FLOW_END_RATIO &&
      (activeSequentialPartId !== null || sequentialCardVisible)
    ) {
      clearSequentialPartFocus(
        safeRatio >= HOW_BUILT_END_RATIO || currentChapter !== "how-built",
      );
    }

    // 4.5: Studio-to-kitchen background & ambient crossfade (0.62..0.68 in, 0.68..0.90 hold, 0.90..0.94 out).
    // Force pure #000000 studio (0) whenever in meet-pyro, what-is-pyro, or why-pyro.
    const resolvedKitchenBlend = isPureStudioChapter(currentChapter)
      ? 0
      : computeKitchenBlendFromScroll(safeRatio);
    const snapKitchenZero =
      resolvedKitchenBlend === 0 &&
      (isPureStudioChapter(currentChapter) ||
        ratioJump > 0.08 ||
        safeRatio >= KITCHEN_EXIT_END_RATIO ||
        safeRatio <= KITCHEN_CROSSFADE_START_RATIO);
    applyKitchenBlend(resolvedKitchenBlend, snapKitchenZero);

    // 4.5: Header scrolled state + hide on scroll down / reveal on scroll up after hero
    if (hudTop) {
      const isScrolled = safeY > HEADER_SCROLL_GLASS_PX;
      if (isScrolled !== lastHeaderScrolled) {
        lastHeaderScrolled = isScrolled;
        if (hudTop.classList.contains("is-scrolled") !== isScrolled) {
          hudTop.classList.toggle("is-scrolled", isScrolled);
        }
        const nextScrolledAttr = isScrolled ? "true" : "false";
        if (hudTop.dataset.scrolled !== nextScrolledAttr) {
          hudTop.dataset.scrolled = nextScrolledAttr;
        }
      }

      const pastHero =
        safeRatio > HERO_EXIT_SCROLL_RATIO ||
        safeY > Math.max(cachedViewportH * 0.72, 420);
      const overlayActive = opts.isOverlayOpen?.() ?? false;
      const focusInsideHeader =
        !isReducedMotion &&
        pastHero &&
        !overlayActive &&
        cachedViewportW > 960 &&
        hudTop.contains(document.activeElement);

      if (
        isReducedMotion ||
        !pastHero ||
        overlayActive ||
        cachedViewportW <= 960 ||
        focusInsideHeader
      ) {
        setHeaderHidden(false);
      } else if (deltaY > HEADER_HIDE_DELTA_PX) {
        setHeaderHidden(true);
      } else if (deltaY < -HEADER_SHOW_DELTA_PX) {
        setHeaderHidden(false);
      }
    }
  };

  // Reveal header whenever keyboard focus enters it
  if (hudTop) {
    const onHeaderFocusIn = (): void => setHeaderHidden(false);
    hudTop.addEventListener("focusin", onHeaderFocusIn);
    persistentCleanups.push(() =>
      hudTop.removeEventListener("focusin", onHeaderFocusIn),
    );
  }

  // Bidirectional slider tracking so scroll syncing never fights manual scrubbing
  if (explodeScrubber) {
    const onStartScrub = (): void => {
      isUserScrubbingExplode = true;
      lastScrubberPct = -1;
    };
    const onEndScrub = (): void => {
      isUserScrubbingExplode = false;
      lastScrubberPct = -1;
    };
    explodeScrubber.addEventListener("pointerdown", onStartScrub, {
      passive: true,
    });
    explodeScrubber.addEventListener("pointerup", onEndScrub, {
      passive: true,
    });
    explodeScrubber.addEventListener("pointercancel", onEndScrub, {
      passive: true,
    });
    explodeScrubber.addEventListener("change", onEndScrub);
    explodeScrubber.addEventListener("blur", onEndScrub);
    persistentCleanups.push(() => {
      explodeScrubber.removeEventListener("pointerdown", onStartScrub);
      explodeScrubber.removeEventListener("pointerup", onEndScrub);
      explodeScrubber.removeEventListener("pointercancel", onEndScrub);
      explodeScrubber.removeEventListener("change", onEndScrub);
      explodeScrubber.removeEventListener("blur", onEndScrub);
    });
  }

  // Stepper clicks immediately release any manual slider lock
  const buildStepperEl = query<HTMLElement>("#build-stepper");
  if (buildStepperEl) {
    const onStepperClick = (): void => {
      isUserScrubbingExplode = false;
      lastScrubberPct = -1;
    };
    buildStepperEl.addEventListener("click", onStepperClick);
    persistentCleanups.push(() =>
      buildStepperEl.removeEventListener("click", onStepperClick),
    );
  }

  // ==========================================================================
  // 4.4 Sequential Part Label Reveal & Data Flow Draw Reveal
  // ==========================================================================

  const isManualInspectionActive = (): boolean => {
    if (opts.isUserInspectingPart?.()) return true;
    const callout =
      componentCalloutEl ?? query<HTMLElement>("#component-callout");
    if (callout?.classList.contains("is-active")) return true;
    const drawer = specDrawerEl ?? query<HTMLElement>("#spec-drawer");
    if (
      drawer &&
      !drawer.hidden &&
      (drawer.classList.contains("is-open") ||
        drawer.classList.contains("is-visible"))
    ) {
      return true;
    }
    return false;
  };

  const isDataFlowCardVisible = (): boolean => {
    if (!dataFlowCard) return false;
    return !dataFlowCard.hidden && dataFlowCard.classList.contains("is-visible");
  };

  const positionAutoSequentialCard = (card: HTMLElement): void => {
    if (!createdSequentialPartCard) return;
    if (cachedViewportW <= 960) {
      card.style.top = "auto";
      card.style.right = "var(--page-gutter, clamp(1.25rem, 3.2vw, 3rem))";
      card.style.left = "var(--page-gutter, clamp(1.25rem, 3.2vw, 3rem))";
      card.style.bottom = "clamp(5.75rem, 13vh, 7.25rem)";
      card.style.maxWidth = "18rem";
    } else {
      card.style.top = "clamp(4.75rem, 8vh, 5.75rem)";
      card.style.right = "var(--page-gutter, clamp(1.25rem, 3.2vw, 3rem))";
      card.style.left = "auto";
      card.style.bottom = "auto";
      card.style.maxWidth = "18rem";
    }
  };

  const ensureSequentialPartLabelCard = (): HTMLElement | null => {
    if (sequentialPartCardEl && sequentialPartCardEl.isConnected) {
      return sequentialPartCardEl;
    }
    const existing = query<HTMLElement>(PART_LABEL_SELECTOR);
    if (existing) {
      sequentialPartCardEl = existing;
      existing.style.transition = "none";
      return existing;
    }
    if (!buildStage) return null;

    const card = document.createElement("aside");
    card.className = "build-part-label part-label-card motion-part-label";
    card.dataset.sequentialPartLabel = "true";
    card.setAttribute("aria-hidden", "true");
    card.style.position = "absolute";
    card.style.zIndex = "4";
    card.style.pointerEvents = "none";
    card.style.transition = "none";
    card.style.opacity = "0";
    card.style.visibility = "hidden";

    const nameEl = document.createElement("p");
    nameEl.className = "part-label-name";
    nameEl.dataset.partName = "true";

    const factEl = document.createElement("p");
    factEl.className = "part-label-fact";
    factEl.dataset.partFact = "true";

    card.appendChild(nameEl);
    card.appendChild(factEl);
    buildStage.appendChild(card);

    sequentialPartCardEl = card;
    createdSequentialPartCard = true;
    positionAutoSequentialCard(card);
    return card;
  };

  const writeSequentialPartContent = (
    card: HTMLElement,
    meta: RobotComponentMeta,
  ): void => {
    const nameEl = card.querySelector<HTMLElement>(
      "[data-part-name], .part-label-name",
    );
    const factEl = card.querySelector<HTMLElement>(
      "[data-part-fact], .part-label-fact",
    );
    if (nameEl) nameEl.textContent = meta.name;
    if (factEl) factEl.textContent = meta.spec;
    card.dataset.componentId = meta.id;
  };

  const updateSequentialPartLabelDom = (
    meta: RobotComponentMeta | null,
    options?: { immediate?: boolean },
  ): void => {
    const labelCard = meta
      ? ensureSequentialPartLabelCard()
      : (sequentialPartCardEl ?? query<HTMLElement>(PART_LABEL_SELECTOR));
    if (!labelCard) return;

    partLabelTimeline?.kill();
    partLabelTimeline = null;
    labelCard.style.transition = "none";

    if (!meta) {
      sequentialCardVisible = false;
      if (options?.immediate) {
        sequentialCardFadingOut = false;
        labelCard.classList.remove("is-visible");
        labelCard.setAttribute("aria-hidden", "true");
        labelCard.hidden = true;
        delete labelCard.dataset.componentId;
        gsap.set(labelCard, { opacity: 0, y: 0, visibility: "hidden" });
        return;
      }

      sequentialCardFadingOut = true;
      const tl = gsap.timeline({
        onComplete: () => {
          sequentialCardFadingOut = false;
          if (destroyed) return;
          labelCard.classList.remove("is-visible");
          labelCard.setAttribute("aria-hidden", "true");
          labelCard.hidden = true;
          labelCard.style.visibility = "hidden";
          delete labelCard.dataset.componentId;
          partLabelTimeline = null;
        },
      });
      partLabelTimeline = tl;

      if (isReducedMotion) {
        tl.to(labelCard, {
          opacity: 0,
          duration: 0.18,
          ease: "power3.out",
        });
      } else {
        tl.to(labelCard, {
          opacity: 0,
          y: 6,
          duration: 0.2,
          ease: "power3.out",
        });
      }
      return;
    }

    sequentialCardFadingOut = false;
    const wasVisible =
      sequentialCardVisible && labelCard.classList.contains("is-visible");
    positionAutoSequentialCard(labelCard);
    labelCard.hidden = false;
    sequentialCardVisible = true;

    if (isReducedMotion) {
      writeSequentialPartContent(labelCard, meta);
      labelCard.classList.add("is-visible");
      labelCard.setAttribute("aria-hidden", "false");
      labelCard.style.visibility = "visible";
      gsap.fromTo(
        labelCard,
        { opacity: 0, y: 0 },
        { opacity: 1, y: 0, duration: 0.2, ease: "power3.out", overwrite: "auto" },
      );
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        partLabelTimeline = null;
      },
    });
    partLabelTimeline = tl;

    if (wasVisible) {
      // Fade outgoing part card cleanly out before swapping to the next part
      tl.to(labelCard, {
        opacity: 0,
        y: -6,
        duration: 0.16,
        ease: "power3.out",
      });
      tl.call(() => {
        if (destroyed) return;
        writeSequentialPartContent(labelCard, meta);
      });
      tl.fromTo(
        labelCard,
        { opacity: 0, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.28,
          ease: "expo.out",
        },
      );
    } else {
      writeSequentialPartContent(labelCard, meta);
      labelCard.classList.add("is-visible");
      labelCard.setAttribute("aria-hidden", "false");
      labelCard.style.visibility = "visible";
      tl.fromTo(
        labelCard,
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.34,
          ease: "expo.out",
        },
      );
    }
  };

  const emitSequentialPartChange = (
    meta: RobotComponentMeta | null,
    options?: { immediate?: boolean },
  ): void => {
    const nextId = meta?.id ?? null;
    const nextIndex = meta
      ? SEQUENTIAL_COMPONENTS.findIndex((c) => c.id === meta.id)
      : -1;
    if (nextId === activeSequentialPartId) return;
    activeSequentialPartId = nextId;
    activeSequentialIndex = nextIndex;
    updateSequentialPartLabelDom(meta, options);
    opts.onDisassemblyPartFocus?.(nextId);
    opts.onSequentialPartReveal?.(nextId, meta);
  };

  const clearSequentialPartFocus = (immediate = false): void => {
    if (!sequentialPartCardEl && !checkedInitialPartLabelDom) {
      checkedInitialPartLabelDom = true;
      sequentialPartCardEl = query<HTMLElement>(PART_LABEL_SELECTOR);
    }
    const labelCard = sequentialPartCardEl;
    // Allow an in-flight animated fade-out to finish cleanly across consecutive scroll frames
    // instead of killing and restarting it every frame; immediate=true still snaps hidden at once.
    if (
      !immediate &&
      activeSequentialPartId === null &&
      sequentialCardFadingOut &&
      partLabelTimeline !== null
    ) {
      return;
    }
    const cardStillVisible = Boolean(
      labelCard &&
        (!labelCard.hidden || labelCard.classList.contains("is-visible")),
    );
    if (
      activeSequentialPartId === null &&
      !partLabelTimeline &&
      !cardStillVisible
    ) {
      return;
    }
    activeSequentialPartId = null;
    activeSequentialIndex = -1;
    updateSequentialPartLabelDom(null, { immediate });
    opts.onDisassemblyPartFocus?.(null);
    opts.onSequentialPartReveal?.(null, null);
  };

  const getSequentialPartMilestone = (index: number): number => {
    const endpoint =
      index >= 0 && index < PART_MILESTONES.length
        ? PART_MILESTONES[index]
        : (SEQUENTIAL_COMPONENTS[index]?.stagger[1] ?? 1);
    return Math.max(PART_CARD_MIN_EXPLODE, endpoint - PART_MILESTONE_LEAD);
  };

  const resolveSequentialPartForExplode = (
    explodeProgress: number,
  ): RobotComponentMeta | null => {
    if (explodeProgress < PART_CARD_MIN_EXPLODE) return null;

    let candidateIndex = -1;
    for (let i = 0; i < SEQUENTIAL_COMPONENTS.length; i += 1) {
      const milestone = getSequentialPartMilestone(i);
      if (explodeProgress >= milestone) {
        candidateIndex = i;
      }
    }

    // Apply subtle boundary hysteresis when scrubbing near a milestone transition
    if (
      activeSequentialIndex >= 0 &&
      activeSequentialIndex < SEQUENTIAL_COMPONENTS.length &&
      candidateIndex !== activeSequentialIndex
    ) {
      const currentMilestone = getSequentialPartMilestone(activeSequentialIndex);
      if (
        candidateIndex < activeSequentialIndex &&
        explodeProgress >= currentMilestone - PART_MILESTONE_HYSTERESIS
      ) {
        return SEQUENTIAL_COMPONENTS[activeSequentialIndex];
      }
    }

    return candidateIndex >= 0 ? SEQUENTIAL_COMPONENTS[candidateIndex] : null;
  };

  // Passive dismiss listeners: NEVER fight X close or Escape dismiss on callout/spec drawer
  const handleManualPartDismiss = (): void => {
    suppressSequentialUntilScrub = true;
    dismissedAtExplodeProgress = lastExplodeProgress;
    clearSequentialPartFocus(false);
  };

  const onDocumentDismissClick = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest(
        "#callout-mobile-close, #spec-drawer-close, .spec-drawer-backdrop",
      )
    ) {
      handleManualPartDismiss();
      return;
    }
    // Clicking "Try the kitchen demo" during the 2s kitchen beat reveals the console immediately
    if (
      inActionDelayCall !== null &&
      target.closest('[data-open-kitchen-demo="true"]')
    ) {
      notifyInActionEntered({ immediate: true });
    }
  };
  document.addEventListener("click", onDocumentDismissClick, { passive: true });
  persistentCleanups.push(() =>
    document.removeEventListener("click", onDocumentDismissClick),
  );

  const onDocumentDismissKeydown = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape") {
      handleManualPartDismiss();
    }
  };
  document.addEventListener("keydown", onDocumentDismissKeydown, {
    passive: true,
  });
  persistentCleanups.push(() =>
    document.removeEventListener("keydown", onDocumentDismissKeydown),
  );

  const onWindowResize = (): void => {
    invalidateCachedLayoutMetrics();
    if (cachedViewportW <= 960) {
      clearSequentialPartFocus(true);
      return;
    }
    if (sequentialPartCardEl && createdSequentialPartCard) {
      positionAutoSequentialCard(sequentialPartCardEl);
    }
  };
  window.addEventListener("resize", onWindowResize, {
    passive: true,
  });
  persistentCleanups.push(() =>
    window.removeEventListener("resize", onWindowResize),
  );
  const visualViewportRef = window.visualViewport ?? null;
  if (visualViewportRef) {
    visualViewportRef.addEventListener("resize", onWindowResize, {
      passive: true,
    });
    persistentCleanups.push(() =>
      visualViewportRef.removeEventListener("resize", onWindowResize),
    );
  }

  const onVisibilityChange = (): void => {
    if (destroyed) return;
    if (document.visibilityState === "hidden") {
      // Drop raw tick anchor so resume clamps delta strictly <= MAX_TICK_DELTA_MS
      lastRawTickTimeSec = null;
      return;
    }
    gsap.ticker.lagSmoothing(0);
    lastRawTickTimeSec = null;
    if (
      window.innerWidth !== cachedViewportW ||
      window.innerHeight !== cachedViewportH
    ) {
      invalidateCachedLayoutMetrics();
      if (isBelowFoldReady) {
        scheduleScrollTriggerRefresh({ safe: true, preferIdle: false });
      }
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  persistentCleanups.push(() =>
    document.removeEventListener("visibilitychange", onVisibilityChange),
  );

  const onHashChange = (): void => {
    if (destroyed) return;
    if (isNonHeroHash(window.location.hash)) {
      flushBelowFoldMount?.();
    }
  };
  window.addEventListener("hashchange", onHashChange, { passive: true });
  persistentCleanups.push(() =>
    window.removeEventListener("hashchange", onHashChange),
  );

  const triggerDataFlowDraw = (): void => {
    if (dataFlowDrawnThisVisit) return;
    dataFlowDrawnThisVisit = true;

    const svgPaths = queryAll<SVGGeometryElement>(
      "#data-flow-card svg path, #data-flow-card svg line, #signal-telemetry-layer svg path, [data-signal-draw] path, [data-signal-draw] line",
    );

    if (isReducedMotion) {
      for (const pathEl of svgPaths) {
        pathEl.style.strokeDasharray = "";
        pathEl.style.strokeDashoffset = "0";
      }
      if (dataFlowCard) {
        gsap.set(dataFlowCard, { clipPath: "none", opacity: 1 });
      }
      opts.onDataFlowDraw?.(1);
      return;
    }

    // Pure Read Pass: measure all SVG path lengths BEFORE any style writes (zero interleaved reflow)
    const measuredPaths: Array<{ el: SVGGeometryElement; len: number }> = [];
    for (const pathEl of svgPaths) {
      try {
        const len = pathEl.getTotalLength();
        if (Number.isFinite(len) && len > 0) {
          measuredPaths.push({ el: pathEl, len });
        }
      } catch {
        // Non-measurable SVG element; skip silently.
      }
    }

    // Pure Write Pass: prepare SVG paths for crisp strokeDashoffset draw
    for (const { el, len } of measuredPaths) {
      el.style.strokeDasharray = String(len);
      el.style.strokeDashoffset = String(len);
    }

    if (measuredPaths.length > 0) {
      gsap.to(
        measuredPaths.map((p) => p.el),
        {
          strokeDashoffset: 0,
          duration: 0.95,
          stagger: 0.06,
          ease: "expo.out",
          overwrite: "auto",
        },
      );
    }

    if (dataFlowCard && !dataFlowCard.hidden) {
      gsap.fromTo(
        dataFlowCard,
        { clipPath: "inset(0% 0% 100% 0%)", opacity: 0 },
        {
          clipPath: "inset(0% 0% 0% 0%)",
          opacity: 1,
          duration: 0.85,
          ease: "expo.out",
          clearProps: "clipPath",
          overwrite: "auto",
        },
      );
    }

    // Proxy draw progress 0 -> 1 for 3D shader/conduit synchronization
    dataFlowDrawTween?.kill();
    const proxy = { value: 0 };
    dataFlowDrawTween = gsap.to(proxy, {
      value: 1,
      duration: 0.95,
      ease: "expo.out",
      onUpdate: () => {
        opts.onDataFlowDraw?.(proxy.value);
      },
    });
  };

  // ==========================================================================
  // 4.7 Chapter Title SplitText, Single-Block Body & Image Clip-Path Reveals
  // ==========================================================================

  const animateImageRevealChecked = (
    container: Element,
    delaySec = 0,
  ): void => {
    revealedImages.add(container);

    const innerMedia =
      container instanceof HTMLImageElement
        ? container
        : container.querySelector<HTMLElement>("img, video, picture");

    if (isReducedMotion) {
      gsap.fromTo(
        container,
        { opacity: 0 },
        {
          opacity: 1,
          duration: 0.25,
          delay: Math.min(delaySec, 0.05),
          ease: "power3.out",
          clearProps: "opacity,clipPath,transform",
          overwrite: "auto",
        },
      );
      if (innerMedia) {
        gsap.set(innerMedia, { clearProps: "transform" });
      }
      return;
    }

    if (innerMedia && innerMedia !== container) {
      gsap.fromTo(
        container,
        { clipPath: "inset(100% 0% 0% 0%)" },
        {
          clipPath: "inset(0% 0% 0% 0%)",
          duration: 1.1,
          delay: delaySec,
          ease: "expo.out",
          clearProps: "clipPath",
          overwrite: "auto",
        },
      );
      gsap.fromTo(
        innerMedia,
        { scale: 1.06 },
        {
          scale: 1,
          duration: 1.1,
          delay: delaySec,
          ease: "expo.out",
          clearProps: "transform",
          overwrite: "auto",
        },
      );
    } else {
      // Media frame slots or direct image elements: animate clip-path + 1.06 -> 1 scale together
      gsap.fromTo(
        container,
        { clipPath: "inset(100% 0% 0% 0%)", scale: 1.06 },
        {
          clipPath: "inset(0% 0% 0% 0%)",
          scale: 1,
          duration: 1.1,
          delay: delaySec,
          ease: "expo.out",
          clearProps: "clipPath,transform",
          overwrite: "auto",
        },
      );
    }
  };

  const animateImageReveal = (container: Element, delaySec = 0): void => {
    if (revealedImages.has(container)) return;
    // Skip frames currently hidden inside unmounted/hidden overlays (revealed when opened)
    if (
      container instanceof HTMLElement &&
      (container.closest("[hidden]") !== null ||
        container.getBoundingClientRect().width <= 0)
    ) {
      return;
    }
    animateImageRevealChecked(container, delaySec);
  };

  // Pure Read Pass: collect visible image containers before any GSAP writes (zero forced reflow)
  const collectReadyImageFrames = (
    containers: readonly Element[],
    staggerSec = 0.07,
  ): Array<{ el: Element; delaySec: number }> => {
    const ready: Array<{ el: Element; delaySec: number }> = [];
    for (let idx = 0; idx < containers.length; idx += 1) {
      const container = containers[idx];
      if (revealedImages.has(container)) continue;
      if (
        container instanceof HTMLElement &&
        (container.closest("[hidden]") !== null ||
          container.getBoundingClientRect().width <= 0)
      ) {
        continue;
      }
      ready.push({ el: container, delaySec: idx * staggerSec });
    }
    return ready;
  };

  // Batch visibility reads BEFORE any GSAP clip-path/transform writes (eliminates N-1 reflows)
  const animateImageRevealBatch = (
    containers: readonly Element[],
    staggerSec = 0.07,
  ): void => {
    if (containers.length === 0) return;
    const ready = collectReadyImageFrames(containers, staggerSec);
    for (const item of ready) {
      animateImageRevealChecked(item.el, item.delaySec);
    }
  };

  const resetBuildLogStyles = (): void => {
    if (buildLogTween) {
      buildLogTween.kill();
      buildLogTween = null;
    }
    if (
      buildLogSection &&
      (buildLogSection.style.opacity || buildLogSection.style.transform)
    ) {
      gsap.set(buildLogSection, { clearProps: "transform,opacity" });
    }
  };

  // Reveal film poster frame cleanly the first time #action-film-overlay opens
  if (actionFilmOverlay && typeof MutationObserver !== "undefined") {
    const filmRevealObserver = new MutationObserver(() => {
      if (destroyed || actionFilmOverlay.hidden) return;
      const frames = Array.from(
        actionFilmOverlay.querySelectorAll<Element>(REVEAL_IMAGE_SELECTOR),
      );
      animateImageRevealBatch(frames, 0);
    });
    filmRevealObserver.observe(actionFilmOverlay, {
      attributes: true,
      attributeFilter: ["hidden", "class"],
    });
    persistentCleanups.push(() => filmRevealObserver.disconnect());
  }

  const revealChapterEntrance = (chapter: MotionChapterId): void => {
    if (chapter === "meet-pyro" || revealedChapters.has(chapter)) return;
    revealedChapters.add(chapter);

    const cfg = CHAPTER_SECTION_SELECTORS.find((c) => c.chapter === chapter);
    if (!cfg) return;

    // Pure Read Pass: query targets & measure visible media frames BEFORE SplitText/GSAP writes
    const sectionEl = query<HTMLElement>(cfg.selector);
    const headingEl = query<HTMLElement>(cfg.headingSelector);
    const bodyEl = query<HTMLElement>(cfg.bodySelector);
    const readyChapterImages = sectionEl
      ? collectReadyImageFrames(
          Array.from(sectionEl.querySelectorAll<Element>(REVEAL_IMAGE_SELECTOR)),
          0.07,
        )
      : [];
    const canSplitHeading = Boolean(
      !isReducedMotion &&
        !titleSplitMap.has(chapter) &&
        headingEl &&
        headingEl.offsetWidth > 0 &&
        headingEl.textContent?.trim(),
    );

    if (isReducedMotion) {
      if (headingEl) {
        gsap.fromTo(
          headingEl,
          { opacity: 0 },
          {
            opacity: 1,
            duration: 0.25,
            ease: "power3.out",
            clearProps: "opacity,transform",
            overwrite: "auto",
          },
        );
      }
      if (bodyEl) {
        gsap.fromTo(
          bodyEl,
          { opacity: 0, y: 0 },
          {
            opacity: 1,
            duration: 0.25,
            ease: "power3.out",
            clearProps: "opacity,transform",
            overwrite: "auto",
          },
        );
      }
    } else {
      // Chapter title SplitText line rise from mask (0.9s, stagger 0.08, expo.out)
      // Lazily split on first visible reveal, then revert on completion so dynamic title
      // updates (#build-stage-title) and responsive wrapping remain pristine.
      let titleSplit = titleSplitMap.get(chapter) ?? null;
      if (!titleSplit && canSplitHeading && headingEl) {
        ensureSplitTextPlugin();
        titleSplit = SplitText.create(headingEl, {
          type: "lines",
          mask: "lines",
          linesClass: "motion-split-line",
          aria: "auto",
        });
        titleSplitMap.set(chapter, titleSplit);
        activeSplits.add(titleSplit);
      }

      if (titleSplit && titleSplit.lines.length > 0 && headingEl) {
        const splitToRevert = titleSplit;
        const firstLine = splitToRevert.lines[0];
        gsap.fromTo(
          splitToRevert.lines,
          { yPercent: 105, opacity: 0 },
          {
            yPercent: 0,
            opacity: 1,
            duration: 0.9,
            stagger: 0.08,
            ease: "expo.out",
            clearProps: "transform,opacity",
            overwrite: "auto",
            onComplete: () => {
              // Only revert if the DOM still owns these split lines (guards against mid-tween textContent swaps)
              if (firstLine && headingEl.contains(firstLine)) {
                splitToRevert.revert();
              }
              activeSplits.delete(splitToRevert);
              if (titleSplitMap.get(chapter) === splitToRevert) {
                titleSplitMap.delete(chapter);
              }
            },
          },
        );
      } else if (headingEl) {
        gsap.fromTo(
          headingEl,
          { y: 18, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.9,
            ease: "expo.out",
            clearProps: "transform,opacity",
            overwrite: "auto",
          },
        );
      }

      // Single-block panel body rise (opacity + 16px, 0.7s, power3.out)
      // Never double-animate a container that wraps the SplitText heading.
      if (bodyEl && (!headingEl || !bodyEl.contains(headingEl))) {
        gsap.fromTo(
          bodyEl,
          { opacity: 0, y: 16 },
          {
            opacity: 1,
            y: 0,
            duration: 0.7,
            delay: 0.12,
            ease: "power3.out",
            clearProps: "transform,opacity",
            overwrite: "auto",
          },
        );
      }
    }

    // Pure Write Pass: animate pre-measured visible poster frames inside this chapter
    for (const item of readyChapterImages) {
      animateImageRevealChecked(item.el, item.delaySec);
    }
  };

  // ==========================================================================
  // 4.7 Phone Console: 2s Kitchen-Only Beat then Slide-In (xPercent 110 -> 0)
  // ==========================================================================

  const isAction3DModeActive = (): boolean => {
    const filmOpen = Boolean(
      actionFilmOverlay &&
        !actionFilmOverlay.hidden &&
        actionFilmOverlay.classList.contains("is-visible"),
    );
    const visionOpen = Boolean(
      actionVisionOverlay &&
        !actionVisionOverlay.hidden &&
        actionVisionOverlay.classList.contains("is-visible"),
    );
    return !filmOpen && !visionOpen;
  };

  const cleanupPhoneSlideTween = (panel?: HTMLElement | null): void => {
    if (phoneSlideTween) {
      phoneSlideTween.kill();
      phoneSlideTween = null;
    }
    const target = panel ?? commandPanel ?? query<HTMLElement>("#command-panel");
    if (target) {
      target.classList.remove("no-transition");
      gsap.set(target, { clearProps: "transform,opacity" });
    }
  };

  const cancelPendingPhoneReveal = (): void => {
    if (inActionDelayCall) {
      inActionDelayCall.kill();
      inActionDelayCall = null;
    }
    awaitingPanelOpenForSlideIn = false;
  };

  const reseatVisibleFlipPills = (
    within?: ParentNode | null,
    bindNew = true,
  ): void => {
    if (destroyed) return;
    if (bindNew) {
      if (inTickerFrame || isInInitialWebGLFrames()) {
        // Never synchronously flush below-fold mounts or getComputedStyle scans inside gsap.ticker
        if (!isBelowFoldReady) {
          flushBelowFoldMount?.();
          return;
        }
      } else {
        flushBelowFoldMount?.();
        bindNewSegmentedGroups?.();
      }
    }
    for (const ctrl of flipControllers) {
      if (!within || within.contains(ctrl.group)) {
        ctrl.sync(false);
      }
    }
  };
  reseatPillsAfterRefresh = () => reseatVisibleFlipPills(null, false);

  const runPhoneSlideInTween = (panel: HTMLElement): void => {
    if (destroyed) return;
    awaitingPanelOpenForSlideIn = false;
    phoneSlideTween?.kill();
    phoneSlideTween = null;

    // Disable CSS transform/opacity transition while GSAP owns the 0.9s expo.out slide-in
    panel.classList.add("no-transition");

    const finishSlide = (): void => {
      phoneSlideTween = null;
      if (!panel) return;
      // Clear inline styles so CSS .is-open / closing transitions remain authoritative
      gsap.set(panel, { clearProps: "transform,opacity" });
      panel.classList.remove("no-transition");
      reseatVisibleFlipPills(panel);
    };

    if (isReducedMotion) {
      phoneSlideTween = gsap.fromTo(
        panel,
        { opacity: 0 },
        {
          opacity: 1,
          duration: 0.24,
          ease: "power3.out",
          overwrite: "auto",
          onComplete: finishSlide,
          onInterrupt: finishSlide,
        },
      );
      return;
    }

    const isPortraitMobileSheet =
      cachedViewportW <= 960 && cachedViewportH > 520;
    const isDesktopCentered = cachedViewportW > 960;

    if (isPortraitMobileSheet) {
      phoneSlideTween = gsap.fromTo(
        panel,
        { xPercent: 0, yPercent: 100, opacity: 0 },
        {
          xPercent: 0,
          yPercent: 0,
          opacity: 1,
          duration: 0.65,
          ease: "expo.out",
          overwrite: "auto",
          onComplete: finishSlide,
          onInterrupt: finishSlide,
        },
      );
      return;
    }

    const baseYPercent = isDesktopCentered ? -50 : 0;
    phoneSlideTween = gsap.fromTo(
      panel,
      { xPercent: 110, yPercent: baseYPercent, opacity: 0 },
      {
        xPercent: 0,
        yPercent: baseYPercent,
        opacity: 1,
        duration: 0.9,
        ease: "expo.out",
        overwrite: "auto",
        onComplete: finishSlide,
        onInterrupt: finishSlide,
      },
    );
  };

  // Observe #command-panel opening so GSAP slide-in syncs cleanly with main.ts's applyCommandPanelState
  // and Flip pills inside the console re-seat without layout thrash once visible.
  if (commandPanel && typeof MutationObserver !== "undefined") {
    let wasCommandOpen =
      commandPanel.classList.contains("is-open") ||
      commandPanel.classList.contains("is-visible");
    const cmdObserver = new MutationObserver(() => {
      if (destroyed) return;
      const isOpenNow =
        commandPanel.classList.contains("is-open") ||
        commandPanel.classList.contains("is-visible");
      if (isOpenNow && !wasCommandOpen) {
        wasCommandOpen = true;
        if (awaitingPanelOpenForSlideIn || inActionDelayCall !== null) {
          cancelPendingPhoneReveal();
          phoneRevealedForActionVisit = true;
          runPhoneSlideInTween(commandPanel);
        } else {
          reseatVisibleFlipPills(commandPanel);
        }
      } else if (!isOpenNow && wasCommandOpen) {
        wasCommandOpen = false;
        cleanupPhoneSlideTween(commandPanel);
      }
    });
    cmdObserver.observe(commandPanel, {
      attributes: true,
      attributeFilter: ["class"],
    });
    persistentCleanups.push(() => cmdObserver.disconnect());
  }

  // Re-seat Flip segmented pills cleanly when AI Vision overlay or supervisor tabs unhide
  if (typeof MutationObserver !== "undefined") {
    const dynamicFlipContainers = [
      actionVisionOverlay,
      query<HTMLElement>("#vision-palette-row"),
      query<HTMLElement>("#supervisor-view-tabs"),
      specDrawerEl,
    ].filter((el): el is HTMLElement => el !== null);

    for (const container of dynamicFlipContainers) {
      let wasVisible = !container.hidden;
      const visObserver = new MutationObserver(() => {
        if (destroyed) return;
        const isNowVisible =
          !container.hidden &&
          (!container.classList.contains("action-vision-overlay") ||
            container.classList.contains("is-visible"));
        if (isNowVisible && !wasVisible) {
          wasVisible = true;
          queueMicrotask(() => {
            if (!destroyed) reseatVisibleFlipPills(container);
          });
        } else if (!isNowVisible) {
          wasVisible = false;
        }
      });
      visObserver.observe(container, {
        attributes: true,
        attributeFilter: ["hidden", "class"],
      });
      persistentCleanups.push(() => visObserver.disconnect());
    }
  }

  const executePhoneConsoleSlideIn = (): void => {
    inActionDelayCall = null;
    if (destroyed) return;
    if (currentChapter !== "in-action" || !isAction3DModeActive()) {
      awaitingPanelOpenForSlideIn = false;
      return;
    }

    phoneRevealedForActionVisit = true;
    opts.onPhoneConsoleReveal?.();

    const panel = commandPanel ?? query<HTMLElement>("#command-panel");
    if (!panel) return;

    const alreadyOpen =
      panel.classList.contains("is-open") ||
      panel.classList.contains("is-visible");
    if (alreadyOpen) {
      runPhoneSlideInTween(panel);
    } else {
      // Wait for main.ts's applyCommandPanelState(true) in the same frame/tick
      awaitingPanelOpenForSlideIn = true;
    }
  };

  const notifyInActionEntered = (options?: { immediate?: boolean }): void => {
    if (destroyed) return;
    flushBelowFoldMount?.();
    cancelPendingPhoneReveal();

    if (options?.immediate || isReducedMotion) {
      executePhoneConsoleSlideIn();
      return;
    }

    if (phoneRevealedForActionVisit) return;

    inActionDelayCall = gsap.delayedCall(
      IN_ACTION_KITCHEN_BEAT_SEC,
      executePhoneConsoleSlideIn,
    );
  };

  // ==========================================================================
  // 4.3 Preloader & "Meet Pyro" SplitText Intro
  // ==========================================================================

  const finalizePreloaderDom = (skipped = false): void => {
    if (!bootLoader) return;
    bootLoader.classList.add("is-ready");
    if (skipped) {
      bootLoader.classList.add("is-skipped");
      bootLoader.style.transition = "none";
      bootLoader.style.clipPath = "none";
    }
    bootLoader.setAttribute("aria-valuenow", "100");
    bootLoader.setAttribute("aria-hidden", "true");
    bootLoader.style.pointerEvents = "none";
    bootLoader.style.visibility = "hidden";
    bootLoader.style.opacity = "0";
  };

  const revertHeroWordmarkSplit = (): void => {
    if (!heroWordmarkSplit) return;
    const split = heroWordmarkSplit;
    heroWordmarkSplit = null;
    split.revert();
    activeSplits.delete(split);
  };

  const cancelPendingIntroSlices = (): void => {
    if (pendingPreloaderRafId !== null) {
      window.cancelAnimationFrame(pendingPreloaderRafId);
      pendingPreloaderRafId = null;
    }
    if (pendingPreloaderTimerId !== null) {
      window.clearTimeout(pendingPreloaderTimerId);
      pendingPreloaderTimerId = null;
    }
    if (pendingHeroSplitRafId !== null) {
      window.cancelAnimationFrame(pendingHeroSplitRafId);
      pendingHeroSplitRafId = null;
    }
    if (pendingHeroSplitTimerId !== null) {
      window.clearTimeout(pendingHeroSplitTimerId);
      pendingHeroSplitTimerId = null;
    }
    if (pendingReturnIntroRafId !== null) {
      window.cancelAnimationFrame(pendingReturnIntroRafId);
      pendingReturnIntroRafId = null;
    }
    if (pendingReturnIntroTimerId !== null) {
      window.clearTimeout(pendingReturnIntroTimerId);
      pendingReturnIntroTimerId = null;
    }
    if (preloaderFailsafeTimerId !== null) {
      window.clearTimeout(preloaderFailsafeTimerId);
      preloaderFailsafeTimerId = null;
    }
  };

  const clearHeroIntroInlineProps = (hadActiveIntro = true): void => {
    // Kill any running intro tweens and clear inline styles directly (zero CSSPlugin getComputedStyle)
    // so CSS .is-hidden, main.ts parallax, and guaranteed opacity: 1 remain authoritative.
    const heroTargets = [heroWordmark, heroLead, heroCta].filter(
      (el): el is HTMLElement => el !== null,
    );
    if (hadActiveIntro && heroTargets.length > 0) {
      gsap.killTweensOf(heroTargets);
    }
    for (const el of heroTargets) {
      if (el.style.transform) el.style.transform = "";
      if (el.style.opacity) el.style.opacity = "";
      if (el.style.clipPath) el.style.clipPath = "";
      if (el.style.visibility) el.style.visibility = "";
    }
  };

  const applyBootBarScale = (scaleX: number): void => {
    if (!bootLoaderBar) return;
    if (!bootBarStyled) {
      bootBarStyled = true;
      bootLoaderBar.style.animation = "none";
      bootLoaderBar.style.transition = "none";
      bootLoaderBar.style.transformOrigin = "left center";
    }
    const clamped = clamp01(scaleX);
    const nextTransform =
      clamped <= 0.0001
        ? "scaleX(0)"
        : clamped >= 0.9999
          ? "scaleX(1)"
          : `scaleX(${clamped.toFixed(4)})`;
    if (nextTransform !== lastBootBarTransform) {
      lastBootBarTransform = nextTransform;
      bootLoaderBar.style.transform = nextTransform;
    }
  };

  const revealHeroFinalImmediately = (hadActiveIntro = true): void => {
    cancelPendingIntroSlices();
    bootBarTween?.kill();
    bootBarTween = null;
    reducedPreloaderFadeTween?.kill();
    reducedPreloaderFadeTween = null;
    introTimeline?.kill();
    introTimeline = null;
    revertHeroWordmarkSplit();
    finalizePreloaderDom(true);
    clearHeroIntroInlineProps(hadActiveIntro);
  };

  const setBootProgress = (pct: number, label?: string): void => {
    if (destroyed || preloaderCompleted) return;
    const clamped = clamp(pct, 0, 100);
    bootPct = Math.max(bootPct, clamped);

    if (bootLoader) {
      const nextNow = String(Math.round(bootPct));
      if (nextNow !== lastBootAriaNow) {
        lastBootAriaNow = nextNow;
        bootLoader.setAttribute("aria-valuenow", nextNow);
      }
      if (label && label !== lastBootAriaText) {
        lastBootAriaText = label;
        bootLoader.setAttribute("aria-valuetext", label);
      }
    }
    if (bootLoaderLabel && label && label !== lastBootLabelText) {
      lastBootLabelText = label;
      bootLoaderLabel.textContent = label;
    }
    if (bootLoaderBar) {
      const ratio = bootPct / 100;
      if (isReducedMotion || bootPct <= 0) {
        bootBarTween?.kill();
        bootBarTween = null;
        bootBarState.scaleX = ratio;
        applyBootBarScale(ratio);
      } else {
        // Tween a plain numeric proxy (zero getComputedStyle forced reflow during boot milestones)
        bootBarTween?.kill();
        bootBarTween = gsap.to(bootBarState, {
          scaleX: ratio,
          duration: 0.2,
          ease: "power3.out",
          overwrite: true,
          onUpdate: () => {
            if (!destroyed) applyBootBarScale(bootBarState.scaleX);
          },
          onComplete: () => {
            bootBarTween = null;
            if (!destroyed) applyBootBarScale(ratio);
          },
        });
      }
    }
  };

  const finishIntroAndScheduleIdle = (): void => {
    if (destroyed) return;
    opts.onIntroComplete?.();
    startScrollCueLoopIfReady?.();
    kickBelowFoldSlices?.();
  };

  const startPreloaderIntroSequence = (loaderAlreadyReady: boolean): void => {
    if (destroyed) return;
    bootBarTween?.kill();
    bootBarTween = null;
    reducedPreloaderFadeTween?.kill();
    reducedPreloaderFadeTween = null;

    // Reduced motion branch: no clip-path lift, no SplitText, no camera dolly — crisp <=200ms fade
    if (isReducedMotion) {
      bootBarState.scaleX = 1;
      applyBootBarScale(1);
      revertHeroWordmarkSplit();
      clearHeroIntroInlineProps(false);
      if (bootLoader && !loaderAlreadyReady) {
        bootLoader.style.transition = "none";
        bootLoader.style.pointerEvents = "none";
        const fadeProxy = { opacity: 1 };
        let lastFadeStr = "1";
        reducedPreloaderFadeTween = gsap.to(fadeProxy, {
          opacity: 0,
          duration: 0.18,
          ease: "power3.out",
          onUpdate: () => {
            if (destroyed || !bootLoader) return;
            const nextStr =
              fadeProxy.opacity <= 0.001
                ? "0"
                : fadeProxy.opacity >= 0.999
                  ? "1"
                  : fadeProxy.opacity.toFixed(3);
            if (nextStr !== lastFadeStr) {
              lastFadeStr = nextStr;
              bootLoader.style.opacity = nextStr;
            }
          },
          onComplete: () => {
            reducedPreloaderFadeTween = null;
            finalizePreloaderDom(false);
            finishIntroAndScheduleIdle();
          },
          onInterrupt: () => {
            reducedPreloaderFadeTween = null;
            finalizePreloaderDom(false);
          },
        });
      } else {
        finalizePreloaderDom(false);
        finishIntroAndScheduleIdle();
      }
      return;
    }

    // Snappy full-motion intro (~1.0s total), driven via numeric proxies so zero
    // GSAP CSSPlugin getComputedStyle() calls fire during cold boot on desktop or mobile.
    introTimeline?.kill();
    revertHeroWordmarkSplit();

    const tl = gsap.timeline({
      onComplete: () => {
        introTimeline = null;
        if (!destroyed) {
          revertHeroWordmarkSplit();
          clearHeroIntroInlineProps(true);
          finishIntroAndScheduleIdle();
        }
      },
      onInterrupt: () => {
        introTimeline = null;
        revertHeroWordmarkSplit();
        finalizePreloaderDom(false);
        clearHeroIntroInlineProps(true);
      },
    });
    introTimeline = tl;

    // 1. Snap 1px progress line crisply to 100% via numeric proxy (scaleX only, 0.08s, zero getComputedStyle)
    if (bootLoaderBar && !loaderAlreadyReady) {
      tl.to(bootBarState, {
        scaleX: 1,
        duration: 0.08,
        ease: "power3.out",
        onUpdate: () => {
          if (!destroyed) applyBootBarScale(bootBarState.scaleX);
        },
        onComplete: () => {
          if (!destroyed) applyBootBarScale(1);
        },
      });
    }

    // 2. Brisk preloader veil lift via clip-path: inset(0 0 100% 0) over 0.48s expo.out
    //    using a pure numeric proxy (zero CSSPlugin getComputedStyle forced reflow).
    if (bootLoader && !loaderAlreadyReady) {
      bootLoader.style.transition = "none";
      bootLoader.style.visibility = "visible";
      bootLoader.style.opacity = "1";
      bootLoader.style.clipPath = "inset(0% 0% 0% 0%)";
      const veilProxy = { bottomPct: 0 };
      let lastVeilClip = "inset(0% 0% 0% 0%)";
      let pointerReleased = false;
      tl.to(
        veilProxy,
        {
          bottomPct: 100,
          duration: 0.48,
          ease: "expo.out",
          onUpdate: () => {
            if (destroyed || !bootLoader) return;
            const pct = veilProxy.bottomPct;
            if (!pointerReleased && pct >= 85) {
              pointerReleased = true;
              bootLoader.style.pointerEvents = "none";
            }
            const nextClip =
              pct <= 0.02
                ? "inset(0% 0% 0% 0%)"
                : pct >= 99.98
                  ? "inset(0% 0% 100% 0%)"
                  : `inset(0% 0% ${pct.toFixed(2)}% 0%)`;
            if (nextClip !== lastVeilClip) {
              lastVeilClip = nextClip;
              bootLoader.style.clipPath = nextClip;
            }
          },
          onComplete: () => finalizePreloaderDom(false),
        },
        bootLoaderBar ? "-=0.02" : 0,
      );
      // Begin hero reveal briskly once expo.out clears the viewport (~0.16s)
      tl.addLabel("heroReveal", "-=0.38");
    } else {
      if (bootLoader) {
        finalizePreloaderDom(false);
      }
      // Minimal 0.04s beat lets the single-frame SplitText micro-slice land before chars rise
      tl.addLabel("heroReveal", 0.04);
    }

    const heroVisible = Boolean(
      heroWordmark &&
        !heroWordmark.classList.contains("is-hidden") &&
        lastScrollY <= SCROLL_CUE_HIDE_PX &&
        currentChapter === "meet-pyro",
    );

    tl.call(
      () => {
        if (!destroyed) {
          opts.onHeroDollyStart?.();
        }
      },
      undefined,
      "heroReveal",
    );

    // 3. Micro-slice "Meet Pyro" SplitText creation onto a clean single-frame boundary
    //    right as the veil lifts, avoiding collision with Frame-1 WebGL commit while
    //    keeping the character rise silky and immediate (zero multi-second stall).
    if (heroVisible && heroWordmark && heroWordmark.textContent?.trim()) {
      const targetTimeline = tl;
      let heroSplitYieldCount = 0;
      const runHeroSplitMicroSlice = (): void => {
        pendingHeroSplitRafId = null;
        if (
          destroyed ||
          isReducedMotion ||
          introTimeline !== targetTimeline ||
          currentChapter !== "meet-pyro" ||
          lastScrollY > SCROLL_CUE_HIDE_PX ||
          !heroWordmark ||
          heroWordmark.classList.contains("is-hidden")
        ) {
          return;
        }
        const currentTlTime = targetTimeline.time();
        if (currentTlTime > 0.65) {
          // Veil has already lifted under heavy CPU throttling; avoid flashing the visible headline.
          return;
        }
        if (inTickerFrame && heroSplitYieldCount < 1) {
          heroSplitYieldCount += 1;
          pendingHeroSplitTimerId = window.setTimeout(() => {
            pendingHeroSplitTimerId = null;
            runHeroSplitMicroSlice();
          }, 0);
          return;
        }
        ensureSplitTextPlugin();
        const heroSplit = SplitText.create(heroWordmark, {
          type: "lines,chars",
          mask: "lines",
          linesClass: "motion-split-line",
          charsClass: "motion-split-char",
          aria: "auto",
        });
        heroWordmarkSplit = heroSplit;
        activeSplits.add(heroSplit);

        const chars = heroSplit.chars;
        if (chars.length > 0) {
          // Pure Write Pass right after SplitText DOM mutation (zero post-split getComputedStyle reflow)
          const charStates: Array<{ p: number }> = [];
          const lastCharP: number[] = [];
          for (let i = 0; i < chars.length; i += 1) {
            const charEl = chars[i] as HTMLElement;
            charEl.style.opacity = "0";
            charEl.style.transform = "translate3d(0, 110%, 0)";
            charStates.push({ p: 0 });
            lastCharP.push(0);
          }

          const revealLabelTime =
            typeof targetTimeline.labels.heroReveal === "number"
              ? targetTimeline.labels.heroReveal
              : 0;
          const insertAt = Math.max(revealLabelTime, currentTlTime);
          const staggerSpan = Math.max(0, chars.length - 1) * 0.028;
          const charDuration = Math.min(
            0.68,
            Math.max(0.45, 1.15 - insertAt - staggerSpan),
          );
          targetTimeline.to(
            charStates,
            {
              p: 1,
              duration: charDuration,
              stagger: 0.028,
              ease: "expo.out",
              onUpdate: () => {
                if (destroyed || heroWordmarkSplit !== heroSplit) return;
                for (let i = 0; i < chars.length; i += 1) {
                  const nextP = charStates[i].p;
                  if (Math.abs(nextP - lastCharP[i]) < 0.0005 && nextP !== 1) {
                    continue;
                  }
                  if (lastCharP[i] === 1 && nextP === 1) continue;
                  lastCharP[i] = nextP;
                  const charEl = chars[i] as HTMLElement;
                  if (nextP >= 0.999) {
                    charEl.style.opacity = "1";
                    charEl.style.transform = "";
                  } else {
                    const yPct = (1 - nextP) * 110;
                    charEl.style.opacity = nextP.toFixed(3);
                    charEl.style.transform = `translate3d(0, ${yPct.toFixed(2)}%, 0)`;
                  }
                }
              },
              onComplete: () => {
                // Restore clean DOM after rise so main.ts parallax & responsive layout stay pristine
                revertHeroWordmarkSplit();
              },
            },
            insertAt,
          );
        } else {
          revertHeroWordmarkSplit();
        }
      };

      const scheduleHeroSplitMacrotask = (): void => {
        pendingHeroSplitRafId = null;
        if (destroyed || isReducedMotion || introTimeline !== targetTimeline) {
          return;
        }
        // Yield out of rAF via setTimeout(0) so SplitText never shares a frame with WebGL renderExternalFrame()
        pendingHeroSplitTimerId = window.setTimeout(() => {
          pendingHeroSplitTimerId = null;
          runHeroSplitMicroSlice();
        }, 0);
      };

      pendingHeroSplitRafId = window.requestAnimationFrame(
        scheduleHeroSplitMacrotask,
      );
    }

    // 4. Lead line & CTA glide in briskly (0.42s, stagger 0.08s, y: 10 at heroReveal+=0.14)
    //    via pure numeric proxies (zero getComputedStyle forced reflow) so the primary CTA
    //    reaches full luminous opacity cleanly while total intro completes in ~1.0s.
    const heroSubElements = [heroLead, heroCta].filter(
      (el): el is HTMLElement => el !== null,
    );
    if (heroVisible && heroSubElements.length > 0) {
      const subStates: Array<{ p: number }> = [];
      const lastSubP: number[] = [];
      for (let i = 0; i < heroSubElements.length; i += 1) {
        const el = heroSubElements[i];
        el.style.opacity = "0";
        el.style.transform = "translate3d(0, 10px, 0)";
        subStates.push({ p: 0 });
        lastSubP.push(0);
      }
      tl.to(
        subStates,
        {
          p: 1,
          duration: 0.42,
          stagger: 0.08,
          ease: "power3.out",
          onUpdate: () => {
            if (destroyed) return;
            for (let i = 0; i < heroSubElements.length; i += 1) {
              const nextP = subStates[i].p;
              if (Math.abs(nextP - lastSubP[i]) < 0.0005 && nextP !== 1) {
                continue;
              }
              if (lastSubP[i] === 1 && nextP === 1) continue;
              lastSubP[i] = nextP;
              const el = heroSubElements[i];
              if (nextP >= 0.999) {
                el.style.opacity = "";
                el.style.transform = "";
              } else {
                const yPx = (1 - nextP) * 10;
                el.style.opacity = nextP.toFixed(3);
                el.style.transform = `translate3d(0, ${yPx.toFixed(2)}px, 0)`;
              }
            }
          },
          onComplete: () => {
            if (destroyed) return;
            for (const el of heroSubElements) {
              if (el.style.opacity) el.style.opacity = "";
              if (el.style.transform) el.style.transform = "";
            }
          },
        },
        "heroReveal+=0.14",
      );
    } else {
      if (heroVisible && loaderAlreadyReady) {
        // Keep timeline alive across the single-frame SplitText micro-slice when sub-elements are absent
        tl.to({}, { duration: 0.08 }, "heroReveal");
      }
      clearHeroIntroInlineProps(false);
    }
  };

  const completePreloader = (): void => {
    if (destroyed || preloaderCompleted) return;
    preloaderCompleted = true;
    preloaderCompletedAtMs = nowMs();
    postPreloaderFrameCount = 0;
    bootPct = 100;
    writeSessionFlag(introSessionKey);

    if (bootLoader) {
      bootLoader.setAttribute("aria-valuenow", "100");
    }

    // Capture readiness BEFORE motionBridge synchronously adds .is-ready on return,
    // and lock transition/visibility so CSS never fights the next-turn GSAP lift.
    const loaderAlreadyReady =
      !bootLoader ||
      bootLoader.classList.contains("is-ready") ||
      bootLoader.style.visibility === "hidden" ||
      bootLoader.getAttribute("aria-hidden") === "true";

    if (bootLoader && !loaderAlreadyReady) {
      bootLoader.style.transition = "none";
      bootLoader.style.visibility = "visible";
      bootLoader.style.opacity = "1";
    }

    // Yield via macrotask off the WebGL Frame-1 renderExternalFrame() tick so the veil
    // lift setup never stacks inside Frame-1 or Frame-2's gsap.ticker animation frame.
    cancelPendingIntroSlices();
    pendingPreloaderTimerId = window.setTimeout(() => {
      pendingPreloaderTimerId = null;
      startPreloaderIntroSequence(loaderAlreadyReady);
    }, 0);
  };

  // Returning visitor in the same session skips preloader + intro straight to final state
  // with zero flash, zero SplitText, and zero synchronous ScrollTrigger refresh on WebGL tick 1.
  if (returningVisitor) {
    preloaderCompleted = true;
    preloaderCompletedAtMs = nowMs();
    postPreloaderFrameCount = 0;
    bootPct = 100;
    finalizePreloaderDom(true);
    clearHeroIntroInlineProps(false);
    pendingReturnIntroRafId = window.requestAnimationFrame(() => {
      pendingReturnIntroRafId = null;
      if (destroyed) return;
      pendingReturnIntroTimerId = window.setTimeout(() => {
        pendingReturnIntroTimerId = null;
        if (!destroyed) {
          finishIntroAndScheduleIdle();
        }
      }, 0);
    });
  } else {
    if (bootLoaderBar) {
      // Initialize progress bar at 0% scaleX via pure style write (zero GSAP getComputedStyle reflow)
      bootBarState.scaleX = 0;
      applyBootBarScale(0);
    }
    // Self-canceling watchdog ensures the preloader can never stall even if an external loader hangs
    if (bootLoader) {
      preloaderFailsafeTimerId = window.setTimeout(() => {
        preloaderFailsafeTimerId = null;
        if (!destroyed && !preloaderCompleted) {
          completePreloader();
        }
      }, PRELOADER_FAILSAFE_MS);
    }
  }

  const syncExplodeInternal = (
    progress: number,
    scrollRatio: number | undefined,
    source: "external" | "internal",
  ): void => {
    if (destroyed) return;
    if (source === "external") {
      lastExternalExplodeSyncAt =
        typeof performance !== "undefined" ? performance.now() : Date.now();
    }

    const clampedExplode = clamp01(progress);
    const effectiveScroll =
      typeof scrollRatio === "number" && Number.isFinite(scrollRatio)
        ? clamp01(scrollRatio)
        : lastScrollRatio;
    lastExplodeProgress = clampedExplode;

    // Release post-dismiss suppression only after the user meaningfully scrubs disassembly again
    if (
      suppressSequentialUntilScrub &&
      Math.abs(clampedExplode - dismissedAtExplodeProgress) >=
        DISMISS_RESCRUB_THRESHOLD
    ) {
      suppressSequentialUntilScrub = false;
    }

    // Keep explode slider & tabular readout synced with scroll unless user is dragging it
    if (!isUserScrubbingExplode) {
      const pct = Math.round(clampedExplode * 100);
      if (pct !== lastScrubberPct) {
        lastScrubberPct = pct;
        if (explodeScrubber && explodeScrubber.value !== String(pct)) {
          explodeScrubber.value = String(pct);
        }
        if (explodeReadout) {
          const nextText = `${pct}%`;
          if (explodeReadout.textContent !== nextText) {
            explodeReadout.textContent = nextText;
          }
        }
      }
    }

    // Data Flow draw reveal (fires once per visit to Data Flow sub-stage inside How It's Built)
    const inDataFlow =
      currentChapter === "how-built" &&
      effectiveScroll >= DATA_FLOW_START_RATIO &&
      effectiveScroll <= DATA_FLOW_END_RATIO &&
      clampedExplode >= 0.72;
    if (inDataFlow) {
      triggerDataFlowDraw();
    } else if (
      effectiveScroll < DATA_FLOW_START_RATIO - 0.02 ||
      effectiveScroll > DATA_FLOW_END_RATIO + 0.02
    ) {
      dataFlowDrawnThisVisit = false;
    }

    // Sequential part label reveal as each part reaches its exploded position:
    // Active strictly on desktop (>960px) across How It's Built -> Disassemble (0.21..0.45).
    // Yields immediately whenever manual hover/selection is active, after X dismiss until re-scrub,
    // while #data-flow-card occupies the top-right slot (0.45..0.53), or once reassemble begins (>= 0.53)
    // so nothing ever lingers onto the kitchen transition (>= 0.62).
    const manualActive = isManualInspectionActive();
    const blockForDataFlow = inDataFlow || isDataFlowCardVisible();
    const inReassembleOrLater = effectiveScroll >= DATA_FLOW_END_RATIO;
    const inDisassembleWindow =
      effectiveScroll >= DISASSEMBLE_START_RATIO &&
      effectiveScroll <= DISASSEMBLE_END_RATIO;
    const desktopViewport = cachedViewportW > 960;

    if (
      !desktopViewport ||
      manualActive ||
      suppressSequentialUntilScrub ||
      blockForDataFlow ||
      inReassembleOrLater ||
      currentChapter !== "how-built" ||
      !inDisassembleWindow
    ) {
      clearSequentialPartFocus(
        currentChapter !== "how-built" ||
          !desktopViewport ||
          effectiveScroll >= HOW_BUILT_END_RATIO,
      );
    } else {
      const nextPart = resolveSequentialPartForExplode(clampedExplode);
      emitSequentialPartChange(nextPart);
    }
  };

  const syncExplodeFromScroll = (
    progress: number,
    scrollRatio?: number,
  ): void => {
    if (progress > 0.001) {
      flushBelowFoldMount?.();
    }
    syncExplodeInternal(progress, scrollRatio, "external");
  };

  // ==========================================================================
  // 4.1–4.9 gsap.matchMedia() Motion & Reduced-Motion Branches
  // ==========================================================================

  const mm = gsap.matchMedia();

  mm.add(
    {
      fullMotion: "(prefers-reduced-motion: no-preference)",
      reducedMotion: "(prefers-reduced-motion: reduce)",
      canHover: "(hover: hover) and (pointer: fine)",
      isDesktop: "(min-width: 961px)",
    },
    (context) => {
      const conditions = context.conditions ?? {};
      const reduced = Boolean(conditions.reducedMotion);
      const isDesktop = Boolean(conditions.isDesktop);
      // ScrollTrigger.isTouch === 1 is touch-only; 0 is mouse-only, 2 is hybrid laptop (mouse + touch).
      const canHover =
        Boolean(conditions.canHover) && ScrollTrigger.isTouch !== 1;
      isReducedMotion = reduced;

      const localCleanups: Array<() => void> = [];
      const localSplits: SplitText[] = [];

      // Keep mobile header strictly pinned when crossing desktop -> mobile breakpoint
      if (!isDesktop) {
        setHeaderHidden(false, true);
      }

      // Complete reduced-motion bypass: revert any lingering SplitText, finish any mid-flight
      // intro/beat cleanly, disable pins/scrubs/scroll-cue/magnetic hover, keep header visible
      if (reduced) {
        if (
          introTimeline ||
          pendingPreloaderRafId !== null ||
          pendingPreloaderTimerId !== null ||
          pendingHeroSplitRafId !== null ||
          pendingHeroSplitTimerId !== null
        ) {
          revealHeroFinalImmediately(introTimeline !== null);
        }
        if (inActionDelayCall) {
          cancelPendingPhoneReveal();
          executePhoneConsoleSlideIn();
        }
        if (kitchenBlendTween || isPureStudioChapter(currentChapter)) {
          applyKitchenBlend(
            isPureStudioChapter(currentChapter)
              ? 0
              : targetKitchenBlend >= 0
                ? targetKitchenBlend
                : computeKitchenBlendFromScroll(lastScrollRatio),
            true,
          );
        }
        if (dataFlowDrawTween) {
          dataFlowDrawTween.kill();
          dataFlowDrawTween = null;
          if (dataFlowDrawnThisVisit) {
            opts.onDataFlowDraw?.(1);
          }
        }
        revertHeroWordmarkSplit();
        for (const split of Array.from(activeSplits)) {
          split.revert();
        }
        activeSplits.clear();
        titleSplitMap.clear();
        resetBuildLogStyles();
        setHeaderHidden(false, true);
      }

      // ---- 4.6 Hero Scroll Cue (1px x 48px vertical line, GPU compositor 1.6s runner loop) ----
      const ensureScrollCueLoop = (): void => {
        if (destroyed || reduced || !scrollCue || !scrollCueRunner) return;
        setScrollCueRunnerPaused(scrollCueHidden || !preloaderCompleted);
      };
      startScrollCueLoopIfReady = ensureScrollCueLoop;

      if (scrollCue) {
        if (reduced) {
          setScrollCueRunnerPaused(true);
          scrollCue.classList.add("is-faded");
          scrollCue.dataset.scrolled = "true";
          scrollCue.style.opacity = "0";
          scrollCue.style.visibility = "hidden";
          scrollCue.setAttribute("aria-hidden", "true");
          scrollCueHidden = true;
          scrollCueReducedApplied = true;
        } else {
          scrollCueReducedApplied = false;
          scrollCueHidden = lastScrollY > SCROLL_CUE_HIDE_PX;
          if (scrollCue.classList.contains("is-faded") !== scrollCueHidden) {
            scrollCue.classList.toggle("is-faded", scrollCueHidden);
          }
          const nextCueScrolled = scrollCueHidden ? "true" : "false";
          if (scrollCue.dataset.scrolled !== nextCueScrolled) {
            scrollCue.dataset.scrolled = nextCueScrolled;
          }
          if (scrollCueHidden) {
            scrollCue.style.visibility = "hidden";
            gsap.set(scrollCue, { opacity: 0, xPercent: -50, y: 8 });
            scrollCue.setAttribute("aria-hidden", "true");
          } else {
            if (
              scrollCue.style.opacity ||
              scrollCue.style.transform ||
              scrollCue.style.visibility ||
              scrollCue.style.transition
            ) {
              scrollCue.style.opacity = "";
              scrollCue.style.transform = "";
              scrollCue.style.visibility = "";
              scrollCue.style.transition = "";
            }
            scrollCue.removeAttribute("aria-hidden");
          }

          if (scrollCueRunner) {
            // Pause GPU-composited CSS @keyframes scroll-cue-travel behind the preloader,
            // then resume on the compositor thread once preloader completes (zero main-thread ticks).
            setScrollCueRunnerPaused(
              scrollCueHidden || !preloaderCompleted || !firstRenderCompleted,
            );
          }
        }
      }

      // ---- 4.8 Magnetic Primary CTA (<=6px + elastic.out(1, 0.5) + cursor highlight) ----
      // Strictly desktop (>=961px) fine-pointer mouse only; disabled on touch & reduced motion.
      // Lazily instantiates quickTo tweens & caches DOMRect on pointerenter so boot has
      // zero tween allocation and pointermove performs zero forced layout reads.
      if (!reduced && canHover && isDesktop) {
        const magneticTargets = new Set<HTMLElement>(
          queryAll<HTMLElement>(MAGNETIC_CTA_SELECTOR),
        );

        for (const btn of magneticTargets) {
          if (btn.matches("[data-product-link], .cta-btn--outline")) {
            continue;
          }
          let quickX: gsap.QuickToFunc | null = null;
          let quickY: gsap.QuickToFunc | null = null;
          let lastMxPx = Number.NaN;
          let lastMyPx = Number.NaN;

          const ensureQuickTo = (): void => {
            if (quickX && quickY) return;
            quickX = gsap.quickTo(btn, "x", {
              duration: 0.24,
              ease: "power3.out",
              overwrite: "auto",
            });
            quickY = gsap.quickTo(btn, "y", {
              duration: 0.24,
              ease: "power3.out",
              overwrite: "auto",
            });
          };

          const onPointerReset = (): void => {
            magneticRectCache.delete(btn);
            lastMxPx = Number.NaN;
            lastMyPx = Number.NaN;
            const wasActive =
              btn.dataset.magneticActive === "true" || quickX !== null;
            quickX = null;
            quickY = null;
            if (!wasActive) return;
            btn.dataset.magneticActive = "false";
            gsap.to(btn, {
              x: 0,
              y: 0,
              duration: 0.6,
              ease: "elastic.out(1, 0.5)",
              overwrite: true,
              onComplete: () => {
                if (btn.dataset.magneticActive !== "true") {
                  gsap.set(btn, { clearProps: "x,y,transform,willChange" });
                }
              },
            });
          };

          const onPointerEnter = (ev: PointerEvent): void => {
            if (ev.pointerType !== "mouse" || cachedViewportW <= 960) return;
            // Read rect BEFORE writing willChange so pointerenter never forces a reflow
            const rect = btn.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              magneticRectCache.set(btn, rect);
            }
            ensureQuickTo();
            btn.style.willChange = "transform";
          };

          const onPointerDown = (ev: PointerEvent): void => {
            if (ev.pointerType !== "mouse") {
              onPointerReset();
            }
          };

          const onPointerMove = (ev: PointerEvent): void => {
            if (ev.pointerType !== "mouse" || cachedViewportW <= 960) return;
            let rect = magneticRectCache.get(btn);
            if (!rect) {
              rect = btn.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              magneticRectCache.set(btn, rect);
            }
            ensureQuickTo();

            const relX = ev.clientX - rect.left;
            const relY = ev.clientY - rect.top;
            const normX = clamp((relX / rect.width - 0.5) * 2, -1, 1);
            const normY = clamp((relY / rect.height - 0.5) * 2, -1, 1);

            // Clamp Euclidean pull radius strictly <= 6px in every direction
            let dx = normX * MAX_MAGNETIC_OFFSET_PX;
            let dy = normY * MAX_MAGNETIC_OFFSET_PX;
            const dist = Math.hypot(dx, dy);
            if (dist > MAX_MAGNETIC_OFFSET_PX) {
              const scale = MAX_MAGNETIC_OFFSET_PX / dist;
              dx *= scale;
              dy *= scale;
            }

            quickX?.(dx);
            quickY?.(dy);

            // 1px inner highlight cursor coordinates (skip redundant DOM writes when unchanged)
            const roundedMx = Math.round(relX);
            const roundedMy = Math.round(relY);
            if (roundedMx !== lastMxPx) {
              lastMxPx = roundedMx;
              btn.style.setProperty("--mx", `${roundedMx}px`);
            }
            if (roundedMy !== lastMyPx) {
              lastMyPx = roundedMy;
              btn.style.setProperty("--my", `${roundedMy}px`);
            }
            if (btn.dataset.magneticActive !== "true") {
              btn.dataset.magneticActive = "true";
            }
          };

          btn.addEventListener("pointerenter", onPointerEnter, {
            passive: true,
          });
          btn.addEventListener("pointerdown", onPointerDown, { passive: true });
          btn.addEventListener("pointermove", onPointerMove, { passive: true });
          btn.addEventListener("pointerleave", onPointerReset);
          btn.addEventListener("pointercancel", onPointerReset);
          btn.addEventListener("blur", onPointerReset);

          localCleanups.push(() => {
            btn.removeEventListener("pointerenter", onPointerEnter);
            btn.removeEventListener("pointerdown", onPointerDown);
            btn.removeEventListener("pointermove", onPointerMove);
            btn.removeEventListener("pointerleave", onPointerReset);
            btn.removeEventListener("pointercancel", onPointerReset);
            btn.removeEventListener("blur", onPointerReset);
            quickX = null;
            quickY = null;
            magneticRectCache.delete(btn);
            gsap.killTweensOf(btn);
            delete btn.dataset.magneticActive;
            btn.style.removeProperty("--mx");
            btn.style.removeProperty("--my");
            gsap.set(btn, { clearProps: "x,y,transform,willChange" });
          });
        }
      }

      // ---- 4.8 Flip Segmented Control Active-Pill Sliding (Batched Read -> Write, GPU Transform Only) ----
      flipControllers.length = 0;
      const boundSegmentedGroups = new WeakSet<HTMLElement>();
      let groupIdx = 0;

      const bindSegmentedGroupsBatch = (
        budgetMs?: number,
        maxGroupsPerSlice: number = MAX_FLIP_GROUPS_PER_IDLE_SLICE,
      ): boolean => {
        const startMs =
          typeof budgetMs === "number" && typeof performance !== "undefined"
            ? performance.now()
            : 0;
        const segmentedGroups = queryAll<HTMLElement>(SEGMENTED_CONTROL_SELECTOR);
        if (segmentedGroups.length === 0) return true;

        // Phase 1 (Pure Read Pass): inspect computed position & active options before ANY DOM writes
        // to eliminate interleaved read-write layout thrashing across segmented groups.
        const pendingGroups: Array<{
          group: HTMLElement;
          buttons: HTMLElement[];
          groupNeedsRelative: boolean;
          buttonNeedsRelative: boolean[];
        }> = [];
        let hasMore = false;

        for (const group of segmentedGroups) {
          if (boundSegmentedGroups.has(group)) continue;
          if (
            typeof budgetMs === "number" &&
            (pendingGroups.length >= maxGroupsPerSlice ||
              (pendingGroups.length >= 1 &&
                typeof performance !== "undefined" &&
                performance.now() - startMs >= budgetMs))
          ) {
            hasMore = true;
            break;
          }
          const buttons = Array.from(
            group.querySelectorAll<HTMLElement>('button, [role="tab"]'),
          );
          if (buttons.length < 2) continue;
          boundSegmentedGroups.add(group);
          const groupNeedsRelative =
            window.getComputedStyle(group).position === "static";
          const buttonNeedsRelative = buttons.map(
            (btn) => window.getComputedStyle(btn).position === "static",
          );
          pendingGroups.push({
            group,
            buttons,
            groupNeedsRelative,
            buttonNeedsRelative,
          });
        }

        if (pendingGroups.length === 0) {
          return !hasMore;
        }

        // Phase 2 (Pure Write Pass): apply positioning, create GPU-composited pill & seat initially.
        for (const spec of pendingGroups) {
          const { group, buttons, groupNeedsRelative, buttonNeedsRelative } =
            spec;
          groupIdx += 1;
          const flipId = `pyro-seg-pill-${groupIdx}`;

          const prevGroupPosition = group.style.position;
          if (groupNeedsRelative) {
            group.style.position = "relative";
          }
          group.dataset.flipSegmented = "true";

          // Ensure buttons isolate z-index cleanly so pill stays behind button text
          const buttonPrevStyles: Array<{
            el: HTMLElement;
            pos: string;
            isolation: string;
            zIndex: string;
            bg: string;
          }> = [];
          for (let i = 0; i < buttons.length; i += 1) {
            const btn = buttons[i];
            buttonPrevStyles.push({
              el: btn,
              pos: btn.style.position,
              isolation: btn.style.isolation,
              zIndex: btn.style.zIndex,
              bg: btn.style.backgroundColor,
            });
            if (buttonNeedsRelative[i]) {
              btn.style.position = "relative";
            }
            btn.style.isolation = "isolate";
            if (!btn.style.zIndex) {
              btn.style.zIndex = "1";
            }
          }

          const pill = document.createElement("span");
          pill.className = "motion-flip-pill";
          pill.setAttribute("aria-hidden", "true");
          pill.dataset.flipId = flipId;
          pill.style.position = "absolute";
          pill.style.inset = "0";
          pill.style.borderRadius = "inherit";
          pill.style.backgroundColor = "var(--ink, #F3F4F6)";
          pill.style.pointerEvents = "none";
          pill.style.zIndex = "-1";
          pill.style.transition = "none";

          let currentActiveBtn: HTMLElement | null = null;
          let syncScheduled = false;
          let flipGen = 0;

          const clearPillInlineTransform = (): void => {
            if (!pill.style.transform && !pill.style.willChange) return;
            gsap.set(pill, {
              clearProps:
                "transform,willChange,width,height,top,left,x,y,scaleX,scaleY",
            });
          };

          const syncPill = (animate: boolean): void => {
            const nextActive = findActiveSegmentOption(group);
            if (!nextActive) return;

            if (
              currentActiveBtn === nextActive &&
              pill.parentElement === nextActive
            ) {
              if (nextActive.style.backgroundColor !== "transparent") {
                nextActive.style.backgroundColor = "transparent";
              }
              if (!animate) {
                flipGen += 1;
                if (flipPluginRegistered) {
                  Flip.killFlipsOf(pill, true);
                }
                clearPillInlineTransform();
              }
              return;
            }

            // Pure Read Pass BEFORE any style/DOM mutation: verify visible rects & capture Flip state
            let flipState: Flip.FlipState | null = null;
            if (
              animate &&
              !reduced &&
              pill.isConnected &&
              pill.parentElement !== null &&
              pill.parentElement !== nextActive &&
              group.isConnected &&
              group.closest("[hidden]") === null
            ) {
              const prevRect = pill.getBoundingClientRect();
              const nextRect = nextActive.getBoundingClientRect();
              if (
                prevRect.width > 0 &&
                prevRect.height > 0 &&
                nextRect.width > 0 &&
                nextRect.height > 0
              ) {
                const groupStyle = window.getComputedStyle(group);
                if (
                  groupStyle.display !== "none" &&
                  groupStyle.visibility !== "hidden" &&
                  parseFloat(groupStyle.opacity || "1") > 0.02
                ) {
                  ensureFlipPlugin();
                  flipState = Flip.getState(pill, { simple: true });
                }
              }
            }

            // Pure Write Pass: swap button backgrounds, reparent pill, animate GPU transform only
            if (currentActiveBtn && currentActiveBtn !== nextActive) {
              currentActiveBtn.style.backgroundColor = "";
            }
            nextActive.style.backgroundColor = "transparent";

            if (flipState) {
              const myGen = ++flipGen;
              pill.style.willChange = "transform";
              nextActive.appendChild(pill);
              currentActiveBtn = nextActive;
              // Pure GPU-composited transform Flip (scaleX/scaleY + translate only, zero width/left reflow).
              // Generation guard prevents rapid mid-flight clicks from wiping the newly inverted transform.
              Flip.from(flipState, {
                duration: 0.34,
                ease: "expo.out",
                scale: true,
                simple: true,
                absolute: false,
                overwrite: true,
                onComplete: () => {
                  if (flipGen === myGen) clearPillInlineTransform();
                },
                onInterrupt: () => {
                  if (flipGen === myGen) clearPillInlineTransform();
                },
              });
            } else {
              flipGen += 1;
              if (currentActiveBtn !== null) {
                if (flipPluginRegistered) {
                  Flip.killFlipsOf(pill, true);
                }
                clearPillInlineTransform();
              }
              nextActive.appendChild(pill);
              currentActiveBtn = nextActive;
            }
          };

          const scheduleSyncAnimated = (): void => {
            if (syncScheduled || destroyed) return;
            syncScheduled = true;
            queueMicrotask(() => {
              syncScheduled = false;
              if (!destroyed) syncPill(true);
            });
          };

          // Initial seat (no animation, zero layout read)
          syncPill(false);
          flipControllers.push({ group, sync: syncPill });

          const observer = new MutationObserver(scheduleSyncAnimated);
          observer.observe(group, {
            subtree: true,
            attributes: true,
            attributeFilter: ["class", "aria-pressed", "aria-selected"],
          });

          const onGroupClick = (): void => {
            // Coalesce with MutationObserver so a single click never double-flips
            scheduleSyncAnimated();
          };
          group.addEventListener("click", onGroupClick);

          localCleanups.push(() => {
            observer.disconnect();
            group.removeEventListener("click", onGroupClick);
            flipGen += 1;
            if (flipPluginRegistered) {
              Flip.killFlipsOf(pill, true);
            }
            pill.remove();
            delete group.dataset.flipSegmented;
            group.style.position = prevGroupPosition;
            for (const rec of buttonPrevStyles) {
              rec.el.style.position = rec.pos;
              rec.el.style.isolation = rec.isolation;
              rec.el.style.zIndex = rec.zIndex;
              rec.el.style.backgroundColor = rec.bg;
            }
          });
        }

        return !hasMore;
      };

      const bindSegmentedGroupsNow = (): void => {
        bindSegmentedGroupsBatch(undefined);
      };

      // ---- Micro-Sliced Below-the-Fold ScrollTriggers & Segmented Controls ----
      // Defer non-critical Chapters 2-5 ScrollTrigger setups & segmented FLIP pills into
      // post-first-frame idle micro-slices (<= 10 ms each) so startup stays completely
      // free of long tasks, while flushing synchronously on scroll / chapter / interaction.
      let contextDisposed = false;
      let slice1TriggersDone = false;
      let slice2PinDone = false;
      let slice3FlipDone = false;
      let slice4RefreshDone = false;
      let belowFoldMounted = false;
      let asyncCreatedTriggers = 0;
      let cachedBuildIsFlow = false;
      let deferredRafId: number | null = null;
      let deferredIdleId: number | null = null;
      let deferredTimeoutId: number | null = null;
      let deferredFlushTimerId: number | null = null;
      let deferredFlushNeedsRefresh = false;
      let deferredFlushRefreshSafe = true;
      let deferredFlushRetries = 0;
      let fallbackMountTimerId: number | null = null;
      let mobileBootCooldownTimerId: number | null = null;
      let mobileCooldownElapsed = false;
      let mobileInteractionFlushAttached = false;

      const cancelDeferredBelowFoldTimers = (): void => {
        if (deferredRafId !== null) {
          window.cancelAnimationFrame(deferredRafId);
          deferredRafId = null;
        }
        if (
          deferredIdleId !== null &&
          typeof window.cancelIdleCallback === "function"
        ) {
          window.cancelIdleCallback(deferredIdleId);
          deferredIdleId = null;
        }
        if (deferredTimeoutId !== null) {
          window.clearTimeout(deferredTimeoutId);
          deferredTimeoutId = null;
        }
        if (deferredFlushTimerId !== null) {
          window.clearTimeout(deferredFlushTimerId);
          deferredFlushTimerId = null;
        }
        deferredFlushNeedsRefresh = false;
        deferredFlushRefreshSafe = true;
        deferredFlushRetries = 0;
        if (fallbackMountTimerId !== null) {
          window.clearTimeout(fallbackMountTimerId);
          fallbackMountTimerId = null;
        }
        if (mobileBootCooldownTimerId !== null) {
          window.clearTimeout(mobileBootCooldownTimerId);
          mobileBootCooldownTimerId = null;
        }
      };

      const runSlice1FlowTriggers = (asyncMode: boolean): void => {
        if (slice1TriggersDone || contextDisposed || destroyed) return;
        slice1TriggersDone = true;

        context.add(() => {
          // Pure Read Pass: classify all in-flow elements once BEFORE creating any ScrollTriggers
          const flowChapters: Array<{
            cfg: (typeof CHAPTER_SECTION_SELECTORS)[number];
            sectionEl: HTMLElement;
          }> = [];
          for (const cfg of CHAPTER_SECTION_SELECTORS) {
            const sectionEl = query<HTMLElement>(cfg.selector);
            if (sectionEl && isElementInFlowLayout(sectionEl)) {
              flowChapters.push({ cfg, sectionEl });
            }
          }

          const buildLogFrames = new Set<Element>();
          const logMediaFrames = buildLogSection
            ? Array.from(
                buildLogSection.querySelectorAll<HTMLElement>(
                  ".build-log-photo, .build-log-media, [data-reveal-image]",
                ),
              )
            : [];
          for (const el of logMediaFrames) {
            buildLogFrames.add(el);
          }

          const standaloneFlowImages: HTMLElement[] = [];
          for (const frame of queryAll<HTMLElement>(REVEAL_IMAGE_SELECTOR)) {
            if (buildLogFrames.has(frame)) continue;
            if (frame.closest("[hidden]") !== null) continue;
            if (isElementInFlowLayout(frame)) {
              standaloneFlowImages.push(frame);
            }
          }

          cachedBuildIsFlow =
            !reduced &&
            flowChapters.some((entry) => entry.cfg.chapter === "how-built");

          // Pure Write Pass: instantiate chapter theme, build-log & standalone image ScrollTriggers
          for (const { cfg, sectionEl } of flowChapters) {
            ScrollTrigger.create({
              id: `theme-${cfg.chapter}`,
              trigger: sectionEl,
              start: "top 55%",
              end: "bottom 55%",
              onToggle: (self) => {
                if (!self.isActive || destroyed) return;
                const themeAttr = sectionEl.dataset.theme;
                const resolvedTheme: MotionTheme =
                  themeAttr === "hero" ||
                  themeAttr === "studio" ||
                  themeAttr === "kitchen"
                    ? themeAttr
                    : cfg.theme;
                applyHeaderTheme(resolvedTheme, cfg.chapter);
                revealChapterEntrance(cfg.chapter);
              },
            });
            if (asyncMode) asyncCreatedTriggers += 1;
          }

          if (buildLogSection) {
            if (reduced) {
              // Reduced motion: bypass translateY/reveal completely; keep #build-log cleanly visible
              resetBuildLogStyles();
            } else {
              const realBuildLogPhotos = logMediaFrames.filter(
                (el) =>
                  !el.classList.contains("build-log-placeholder") ||
                  el.querySelector("img, picture, video") !== null,
              );
              const triggerBuildLogReveal = (): void => {
                if (buildLogRevealed || destroyed) return;
                buildLogRevealed = true;
                if (isReducedMotion) {
                  resetBuildLogStyles();
                  return;
                }
                // Pure Read Pass before writes for any populated build photos
                const readyPhotos = collectReadyImageFrames(
                  realBuildLogPhotos,
                  0.07,
                );
                // Subtle single-block entrance (opacity + translateY(12px), 0.7s, power3.out)
                buildLogTween?.kill();
                buildLogTween = gsap.fromTo(
                  buildLogSection,
                  { opacity: 0, y: 12 },
                  {
                    opacity: 1,
                    y: 0,
                    duration: 0.7,
                    ease: "power3.out",
                    clearProps: "transform,opacity",
                    overwrite: "auto",
                    onComplete: () => {
                      buildLogTween = null;
                    },
                    onInterrupt: () => {
                      buildLogTween = null;
                      if (buildLogSection) {
                        gsap.set(buildLogSection, {
                          clearProps: "transform,opacity",
                        });
                      }
                    },
                  },
                );
                for (const item of readyPhotos) {
                  animateImageRevealChecked(item.el, item.delaySec);
                }
              };

              ScrollTrigger.create({
                id: "build-log-reveal",
                trigger: buildLogSection,
                start: "top 92%",
                once: true,
                onEnter: triggerBuildLogReveal,
                onEnterBack: triggerBuildLogReveal,
              });
              if (asyncMode) asyncCreatedTriggers += 1;
            }
          }

          if (!reduced) {
            for (const frame of standaloneFlowImages) {
              ScrollTrigger.create({
                trigger: frame,
                start: "top 86%",
                once: true,
                onEnter: () => animateImageReveal(frame),
              });
              if (asyncMode) asyncCreatedTriggers += 1;
            }
          }
        });
      };

      const runSlice2HowBuiltPin = (asyncMode: boolean): void => {
        if (slice2PinDone || contextDisposed || destroyed) return;
        slice2PinDone = true;

        context.add(() => {
          // ---- 4.4 Pinned Disassembly (How It's Built, +=380% flow pin / 1650vh scrub, scrub 0.6) ----
          if (!buildStage) return;

          if (reduced) {
            // Reduced motion: 0 pin spacers, 0 scrubbed triggers; expose exploded view directly
            if (dataFlowCard) {
              gsap.set(dataFlowCard, { clipPath: "none", opacity: 1 });
            }
            if (currentChapter === "how-built") {
              opts.onExplodeProgress?.(1, "reduced-motion");
            }
            return;
          }

          if (cachedBuildIsFlow) {
            // Flow layout: pin #build-stage for +=380% travel with smooth bidirectional scrub: 0.6.
            const disassemblyProxy = { localProgress: 0 };
            let lastFlowPinP = -1;
            gsap.to(disassemblyProxy, {
              localProgress: 1,
              ease: "none",
              onUpdate: () => {
                if (destroyed) return;
                const localP = clamp01(disassemblyProxy.localProgress);
                if (
                  localP === lastFlowPinP ||
                  (localP !== 0 &&
                    localP !== 1 &&
                    Math.abs(localP - lastFlowPinP) < 0.0004)
                ) {
                  return;
                }
                lastFlowPinP = localP;

                const explode = computeExplodeFromLocalBuildProgress(localP);
                const virtualScroll =
                  HOW_BUILT_START_RATIO +
                  localP * (HOW_BUILT_END_RATIO - HOW_BUILT_START_RATIO);
                opts.onExplodeProgress?.(explode, "scroll");
                syncExplodeInternal(explode, virtualScroll, "internal");

                // Keep How It's Built (0.17..0.62) in pure studio; kitchen blend begins at 0.62..0.68.
                if (isPureStudioChapter(currentChapter)) {
                  applyKitchenBlend(0, true);
                } else {
                  applyKitchenBlend(computeKitchenBlendFromScroll(virtualScroll));
                }
              },
              scrollTrigger: {
                id: "how-built-pin",
                trigger: buildStage,
                start: "top top",
                end: "+=380%",
                pin: true,
                pinSpacing: true,
                scrub: 0.6,
                anticipatePin: 1,
                invalidateOnRefresh: true,
                onEnter: () => applyHeaderTheme("studio", "how-built"),
                onEnterBack: () => applyHeaderTheme("studio", "how-built"),
                onLeave: () => {
                  clearSequentialPartFocus(true);
                  opts.onClearHoverLock?.();
                },
                onLeaveBack: () => {
                  clearSequentialPartFocus(true);
                  applyKitchenBlend(0, true);
                  opts.onClearHoverLock?.();
                },
              },
            });
            if (asyncMode) asyncCreatedTriggers += 1;
          } else if (scrollSpacer) {
            // Sticky-stage + scroll-spacer layout: bidirectional scrub: 0.6 across How It's Built.
            const pinProxy = { localProgress: 0 };
            let lastScrubP = -1;
            gsap.to(pinProxy, {
              localProgress: 1,
              ease: "none",
              onUpdate: () => {
                if (destroyed) return;
                const localP = clamp01(pinProxy.localProgress);
                if (
                  localP === lastScrubP ||
                  (localP !== 0 &&
                    localP !== 1 &&
                    Math.abs(localP - lastScrubP) < 0.0004)
                ) {
                  return;
                }
                lastScrubP = localP;

                // Yield to live 3D handleFrame sync when active so the two never ping-pong
                const now =
                  typeof performance !== "undefined"
                    ? performance.now()
                    : Date.now();
                if (
                  now - lastExternalExplodeSyncAt <
                  EXTERNAL_SYNC_FRESHNESS_MS
                ) {
                  return;
                }
                const explode = computeExplodeFromLocalBuildProgress(localP);
                const virtualScroll =
                  HOW_BUILT_START_RATIO +
                  localP * (HOW_BUILT_END_RATIO - HOW_BUILT_START_RATIO);
                syncExplodeInternal(explode, virtualScroll, "internal");
              },
              scrollTrigger: {
                id: "how-built-scrub",
                trigger: scrollSpacer,
                start: () =>
                  Math.round(getCachedStageMaxScroll() * HOW_BUILT_START_RATIO),
                end: () =>
                  Math.round(getCachedStageMaxScroll() * HOW_BUILT_END_RATIO),
                scrub: 0.6,
                invalidateOnRefresh: true,
                onEnter: () => applyHeaderTheme("studio", "how-built"),
                onEnterBack: () => applyHeaderTheme("studio", "how-built"),
                onLeave: () => {
                  clearSequentialPartFocus(true);
                  opts.onClearHoverLock?.();
                },
                onLeaveBack: () => {
                  clearSequentialPartFocus(true);
                  applyKitchenBlend(0, true);
                  opts.onClearHoverLock?.();
                },
              },
            });
            if (asyncMode) asyncCreatedTriggers += 1;
          }
        });
      };

      const runSlice3FlipGroups = (
        budgetMs?: number,
        maxGroupsPerSlice: number = MAX_FLIP_GROUPS_PER_IDLE_SLICE,
      ): boolean => {
        if (slice3FlipDone || contextDisposed || destroyed) return true;
        let allBound = true;
        context.add(() => {
          allBound = bindSegmentedGroupsBatch(budgetMs, maxGroupsPerSlice);
        });
        if (allBound) {
          slice3FlipDone = true;
        }
        return allBound;
      };

      const onMobileUserInteractionFlush = (): void => {
        if (belowFoldMounted || contextDisposed || destroyed) {
          detachMobileInteractionListeners();
          return;
        }
        flushBelowFoldSync();
      };

      const detachMobileInteractionListeners = (): void => {
        if (!mobileInteractionFlushAttached) return;
        mobileInteractionFlushAttached = false;
        window.removeEventListener(
          "touchstart",
          onMobileUserInteractionFlush,
          true,
        );
        window.removeEventListener(
          "pointerdown",
          onMobileUserInteractionFlush,
          true,
        );
        window.removeEventListener("wheel", onMobileUserInteractionFlush, true);
        window.removeEventListener(
          "keydown",
          onMobileUserInteractionFlush,
          true,
        );
      };

      const attachMobileInteractionListeners = (): void => {
        if (mobileInteractionFlushAttached || belowFoldMounted || contextDisposed) {
          return;
        }
        mobileInteractionFlushAttached = true;
        window.addEventListener("touchstart", onMobileUserInteractionFlush, {
          passive: true,
          capture: true,
        });
        window.addEventListener("pointerdown", onMobileUserInteractionFlush, {
          passive: true,
          capture: true,
        });
        window.addEventListener("wheel", onMobileUserInteractionFlush, {
          passive: true,
          capture: true,
        });
        window.addEventListener("keydown", onMobileUserInteractionFlush, {
          passive: true,
          capture: true,
        });
      };

      const runSlice4SafeRefresh = (asyncMode: boolean): void => {
        if (slice4RefreshDone || contextDisposed || destroyed) return;
        slice4RefreshDone = true;
        belowFoldMounted = true;
        isBelowFoldReady = true;
        cancelDeferredBelowFoldTimers();
        detachMobileInteractionListeners();
        // Flow-layout pinning adds a +=380% pin-spacer that shifts downstream triggers,
        // so schedule a coalesced macrotask/idle refresh after async pin creation.
        // Sticky-stage how-built-scrub evaluates its exact pixel bounds on creation
        // without forcing a global refresh reflow.
        if (
          asyncMode &&
          cachedBuildIsFlow &&
          asyncCreatedTriggers > 0 &&
          !destroyed
        ) {
          scheduleScrollTriggerRefresh({ safe: true, preferIdle: true });
        }
      };

      const flushBelowFoldSync = (): void => {
        if (belowFoldMounted || contextDisposed || destroyed) return;
        cancelDeferredBelowFoldTimers();
        detachMobileInteractionListeners();
        runSlice1FlowTriggers(false);
        runSlice2HowBuiltPin(false);
        runSlice3FlipGroups(undefined);
        slice4RefreshDone = true;
        belowFoldMounted = true;
        isBelowFoldReady = true;
        if (cachedBuildIsFlow && !reduced && !destroyed) {
          // Always yield ScrollTrigger.refresh(true) via coalesced macrotask
          scheduleScrollTriggerRefresh({ safe: true, preferIdle: false });
        }
      };

      /**
       * Yields below-fold mount + optional ScrollTrigger.refresh() to a coalesced macrotask
       * so scroll/chapter/explode callbacks inside gsap.ticker / renderExternalFrame()
       * never stack layout setup onto Frame-1/Frame-2 WebGL rendering.
       */
      const scheduleDeferredFlush = (options?: {
        triggerRefresh?: boolean;
        safe?: boolean;
      }): void => {
        if (contextDisposed || destroyed) return;
        if (options?.triggerRefresh) {
          deferredFlushNeedsRefresh = true;
          if (options.safe === false) {
            deferredFlushRefreshSafe = false;
          }
        }
        if (deferredFlushTimerId !== null) return;

        const runDeferredFlush = (): void => {
          deferredFlushTimerId = null;
          if (contextDisposed || destroyed) return;

          if (
            (inTickerFrame || isInInitialWebGLFrames()) &&
            deferredFlushRetries < REFRESH_MAX_YIELD_RETRIES
          ) {
            deferredFlushRetries += 1;
            deferredFlushTimerId = window.setTimeout(
              runDeferredFlush,
              inTickerFrame ? 0 : IDLE_SLICE_FALLBACK_MS,
            );
            return;
          }

          const shouldRefresh = deferredFlushNeedsRefresh;
          const useSafe = deferredFlushRefreshSafe;
          deferredFlushNeedsRefresh = false;
          deferredFlushRefreshSafe = true;
          deferredFlushRetries = 0;

          if (!belowFoldMounted) {
            flushBelowFoldSync();
          }
          if (shouldRefresh) {
            bindSegmentedGroupsNow();
            scheduleScrollTriggerRefresh({
              safe: useSafe,
              preferIdle: false,
              reseatPills: true,
            });
          } else if (currentChapter !== "meet-pyro") {
            reseatVisibleFlipPills(null, false);
          }
        };

        deferredFlushTimerId = window.setTimeout(runDeferredFlush, 0);
      };

      const requestBelowFoldFlush = (): void => {
        if (belowFoldMounted || contextDisposed || destroyed) return;
        if (inTickerFrame || isInInitialWebGLFrames()) {
          scheduleDeferredFlush({ triggerRefresh: false });
          return;
        }
        flushBelowFoldSync();
      };

      const isInMobileHeroBootWindow = (): boolean =>
        !isDesktop &&
        cachedViewportW <= MOBILE_BREAKPOINT_PX &&
        !mobileCooldownElapsed &&
        lastScrollY < MOBILE_HERO_SCROLL_THRESHOLD_PX &&
        currentChapter === "meet-pyro";

      const scheduleNextIdleSlice = (): void => {
        if (
          belowFoldMounted ||
          contextDisposed ||
          destroyed ||
          deferredRafId !== null ||
          deferredIdleId !== null ||
          deferredTimeoutId !== null ||
          deferredFlushTimerId !== null ||
          mobileBootCooldownTimerId !== null
        ) {
          return;
        }

        // On mobile viewports (<=960px) while the user has not scrolled past the Hero
        // (window.scrollY < 24px), hold off below-fold ScrollTrigger & FLIP layout-reading
        // slices past the initial mobile Lighthouse TBT boot window. Any scroll >= 24px or
        // user interaction cancels this timer and flushes cleanly in <1 frame.
        if (isInMobileHeroBootWindow()) {
          if (fallbackMountTimerId !== null) {
            window.clearTimeout(fallbackMountTimerId);
            fallbackMountTimerId = null;
          }
          attachMobileInteractionListeners();
          mobileBootCooldownTimerId = window.setTimeout(() => {
            mobileBootCooldownTimerId = null;
            mobileCooldownElapsed = true;
            if (!belowFoldMounted && !contextDisposed && !destroyed) {
              scheduleNextIdleSlice();
            }
          }, MOBILE_BOOT_IDLE_COOLDOWN_MS);
          return;
        }

        const isMobileSliceMode =
          !isDesktop || cachedViewportW <= MOBILE_BREAKPOINT_PX;
        const heavyCooldownMs = isMobileSliceMode
          ? MOBILE_HEAVY_TICK_COOLDOWN_MS
          : HEAVY_TICK_COOLDOWN_MS;
        const interSliceDelayMs = isMobileSliceMode
          ? MOBILE_INTER_SLICE_DELAY_MS
          : DESKTOP_INTER_SLICE_DELAY_MS;
        const flipBudgetMs = isMobileSliceMode
          ? MOBILE_IDLE_SLICE_BUDGET_MS
          : IDLE_SLICE_BUDGET_MS;
        const flipMaxGroups = isMobileSliceMode
          ? MOBILE_MAX_FLIP_GROUPS_PER_IDLE_SLICE
          : MAX_FLIP_GROUPS_PER_IDLE_SLICE;

        const runIdleStep = (): void => {
          if (belowFoldMounted || contextDisposed || destroyed) return;

          // Never pile below-fold setup onto Frame-1/Frame-2 WebGL rendering or a heavy tick
          const sinceHeavyMs = nowMs() - lastHeavyTickAtMs;
          if (
            inTickerFrame ||
            isInInitialWebGLFrames() ||
            sinceHeavyMs < heavyCooldownMs
          ) {
            const backoffMs = Math.max(
              interSliceDelayMs,
              sinceHeavyMs < heavyCooldownMs
                ? Math.ceil(heavyCooldownMs - sinceHeavyMs)
                : IDLE_SLICE_FALLBACK_MS,
            );
            deferredTimeoutId = window.setTimeout(() => {
              deferredTimeoutId = null;
              scheduleNextIdleSlice();
            }, backoffMs);
            return;
          }

          if (!slice1TriggersDone) {
            runSlice1FlowTriggers(true);
            scheduleNextIdleSlice();
            return;
          }
          if (!slice2PinDone) {
            runSlice2HowBuiltPin(true);
            scheduleNextIdleSlice();
            return;
          }
          if (!slice3FlipDone) {
            runSlice3FlipGroups(flipBudgetMs, flipMaxGroups);
            scheduleNextIdleSlice();
            return;
          }
          runSlice4SafeRefresh(true);
        };

        const enqueueIdleStep = (): void => {
          deferredTimeoutId = null;
          if (belowFoldMounted || contextDisposed || destroyed) return;
          if (typeof window.requestIdleCallback === "function") {
            deferredIdleId = window.requestIdleCallback(
              (deadline) => {
                deferredIdleId = null;
                if (belowFoldMounted || contextDisposed || destroyed) return;
                // Break out of rAF-tail idle callbacks into a clean macrotask so below-fold
                // ScrollTrigger setup never shares an animation frame with renderExternalFrame().
                const hasHeadroom =
                  deadline.didTimeout || deadline.timeRemaining() >= 6;
                deferredTimeoutId = window.setTimeout(
                  () => {
                    deferredTimeoutId = null;
                    runIdleStep();
                  },
                  hasHeadroom ? 0 : interSliceDelayMs,
                );
              },
              { timeout: IDLE_SLICE_TIMEOUT_MS },
            );
          } else {
            deferredTimeoutId = window.setTimeout(() => {
              deferredTimeoutId = null;
              runIdleStep();
            }, 0);
          }
        };

        // Always yield via macrotask (never chained inside requestAnimationFrame) so initial
        // below-fold slices and ScrollTrigger.refresh() stay decoupled from WebGL frames.
        const yieldMs = slice1TriggersDone
          ? interSliceDelayMs
          : isMobileSliceMode
            ? MOBILE_INTER_SLICE_DELAY_MS
            : 0;
        deferredTimeoutId = window.setTimeout(enqueueIdleStep, yieldMs);
      };

      bindNewSegmentedGroups = bindSegmentedGroupsNow;
      flushBelowFoldMount = requestBelowFoldFlush;
      scheduleDeferredFlushMount = scheduleDeferredFlush;
      kickBelowFoldSlices = scheduleNextIdleSlice;

      // Guarantee instant FLIP pill binding if the user interacts with any segmented control
      // before idle slices finish.
      const onSegmentedInteractionFlush = (ev: Event): void => {
        if (slice3FlipDone || destroyed) return;
        const target = ev.target;
        if (
          target instanceof Element &&
          target.closest(SEGMENTED_CONTROL_SELECTOR)
        ) {
          flushBelowFoldSync();
        }
      };
      root.addEventListener("pointerdown", onSegmentedInteractionFlush, {
        passive: true,
        capture: true,
      });
      root.addEventListener("focusin", onSegmentedInteractionFlush, {
        passive: true,
        capture: true,
      });
      localCleanups.push(() => {
        root.removeEventListener(
          "pointerdown",
          onSegmentedInteractionFlush,
          true,
        );
        root.removeEventListener("focusin", onSegmentedInteractionFlush, true);
      });

      const heroFlushThreshold = isDesktop
        ? 1
        : MOBILE_HERO_SCROLL_THRESHOLD_PX;
      const shouldMountBelowFoldNow =
        lastScrollY >= heroFlushThreshold ||
        currentChapter !== "meet-pyro" ||
        isNonHeroHash(initialHash);

      if (shouldMountBelowFoldNow) {
        flushBelowFoldSync();
      } else {
        if (!isDesktop) {
          attachMobileInteractionListeners();
        }
        // Wait for preloader/first-frame completion before pumping below-the-fold idle slices,
        // with a longer mobile boot fallback so Lighthouse's mobile boot window stays 100% clean.
        if (preloaderCompleted && firstRenderCompleted) {
          scheduleNextIdleSlice();
        } else {
          const fallbackDelayMs = isDesktop
            ? PRELOADER_IDLE_FALLBACK_MS
            : MOBILE_PRELOADER_IDLE_FALLBACK_MS;
          fallbackMountTimerId = window.setTimeout(() => {
            fallbackMountTimerId = null;
            if (!belowFoldMounted && !contextDisposed && !destroyed) {
              if (!isDesktop && isInMobileHeroBootWindow()) {
                mobileCooldownElapsed = true;
              }
              scheduleNextIdleSlice();
            }
          }, fallbackDelayMs);
        }
      }

      const onScrollTriggerRefresh = (): void => {
        if (destroyed || !belowFoldMounted) return;
        reseatVisibleFlipPills(null, false);
      };
      ScrollTrigger.addEventListener("refresh", onScrollTriggerRefresh);
      localCleanups.push(() =>
        ScrollTrigger.removeEventListener("refresh", onScrollTriggerRefresh),
      );

      // Return matchMedia cleanup callback (reverted automatically on media change or destroy)
      return () => {
        contextDisposed = true;
        isBelowFoldReady = false;
        cancelDeferredBelowFoldTimers();
        detachMobileInteractionListeners();
        flushBelowFoldMount = null;
        scheduleDeferredFlushMount = null;
        bindNewSegmentedGroups = null;
        kickBelowFoldSlices = null;
        startScrollCueLoopIfReady = null;
        setScrollCueRunnerPaused(false);
        resetBuildLogStyles();
        for (const fn of localCleanups) {
          fn();
        }
        for (const split of localSplits) {
          split.revert();
          activeSplits.delete(split);
        }
        for (const split of titleSplitMap.values()) {
          split.revert();
          activeSplits.delete(split);
        }
        titleSplitMap.clear();
        flipControllers.length = 0;
      };
    },
  );

  // ==========================================================================
  // 4.1 & 2.2 Single Unified gsap.ticker Loop (Lenis + ScrollTrigger + 3D)
  // ==========================================================================

  gsap.ticker.lagSmoothing(0);

  // Lightweight passive scroll-dirty marker so runUnifiedTick() never forces
  // a window.scrollY layout read during idle/boot ticks.
  const onPassiveScrollDirty = (): void => {
    scrollDirtyFromEvent = true;
    hasScrolledSinceBoot = true;
  };
  window.addEventListener("scroll", onPassiveScrollDirty, { passive: true });
  persistentCleanups.push(() =>
    window.removeEventListener("scroll", onPassiveScrollDirty),
  );

  if (opts.lenis) {
    if (typeof opts.lenis.onScroll === "function") {
      const unsub = opts.lenis.onScroll((progress, scrollY) => {
        scrollDirtyFromEvent = false;
        const safeY = Number.isFinite(scrollY) ? Math.max(0, scrollY) : 0;
        lastTickedScrollY = safeY;
        if (safeY > 0) hasScrolledSinceBoot = true;
        handleScrollMetrics(progress, scrollY);
        if (isBelowFoldReady) {
          ScrollTrigger.update();
          scrollTriggerUpdatedThisTick = true;
        }
      });
      persistentCleanups.push(unsub);
    } else if (typeof opts.lenis.on === "function") {
      const maybeUnsub = opts.lenis.on("scroll", () => {
        scrollDirtyFromEvent = false;
        const y = window.scrollY;
        const safeY = Number.isFinite(y) ? Math.max(0, y) : 0;
        lastTickedScrollY = safeY;
        if (safeY > 0) hasScrolledSinceBoot = true;
        handleScrollMetrics(
          getScrollProgressFallback(
            scrollSpacer,
            y,
            getCachedStageMaxScroll(),
          ),
          y,
        );
        if (isBelowFoldReady) {
          ScrollTrigger.update();
          scrollTriggerUpdatedThisTick = true;
        }
      });
      if (typeof maybeUnsub === "function") {
        persistentCleanups.push(maybeUnsub);
      }
    }
  } else {
    const onNativeScroll = (): void => {
      scrollDirtyFromEvent = false;
      const y = window.scrollY;
      const safeY = Number.isFinite(y) ? Math.max(0, y) : 0;
      lastTickedScrollY = safeY;
      if (safeY > 0) hasScrolledSinceBoot = true;
      handleScrollMetrics(
        getScrollProgressFallback(scrollSpacer, y, getCachedStageMaxScroll()),
        y,
      );
      if (isBelowFoldReady) {
        ScrollTrigger.update();
        scrollTriggerUpdatedThisTick = true;
      }
    };
    window.addEventListener("scroll", onNativeScroll, { passive: true });
    persistentCleanups.push(() =>
      window.removeEventListener("scroll", onNativeScroll),
    );
  }

  const runUnifiedTick = (timeSec: number, deltaMs: number): void => {
    if (destroyed) return;
    inTickerFrame = true;
    try {
      const measureTickCost =
        !firstRenderCompleted ||
        !preloaderCompleted ||
        !isBelowFoldReady ||
        postPreloaderFrameCount <= 4;
      const tickStartMs =
        measureTickCost || !Number.isFinite(timeSec) ? nowMs() : 0;
      const rawTimeSec = Number.isFinite(timeSec)
        ? timeSec
        : tickStartMs / 1000;

      // Monotonic frame-delta clamping (<= MAX_TICK_DELTA_MS) prevents tab switches,
      // GC pauses, or lazy dynamic-import resolves from causing scroll or camera jumps.
      const isFirstTick = !tickerInitialized;
      let rawDeltaMs: number;
      if (isFirstTick) {
        tickerInitialized = true;
        clampedElapsedSec = rawTimeSec;
        lastRawTickTimeSec = rawTimeSec;
        rawDeltaMs = Number.isFinite(deltaMs) ? deltaMs : 16.667;
      } else if (lastRawTickTimeSec !== null) {
        const elapsedDeltaMs = (rawTimeSec - lastRawTickTimeSec) * 1000;
        rawDeltaMs =
          Number.isFinite(elapsedDeltaMs) && elapsedDeltaMs >= 0
            ? elapsedDeltaMs
            : Number.isFinite(deltaMs)
              ? deltaMs
              : 16.667;
        lastRawTickTimeSec = rawTimeSec;
      } else {
        // First tick after returning from a hidden tab: step smoothly by <= 16.667ms
        lastRawTickTimeSec = rawTimeSec;
        rawDeltaMs = Math.min(
          Number.isFinite(deltaMs) && deltaMs >= 0 ? deltaMs : 16.667,
          16.667,
        );
      }

      const clampedDeltaMs = clamp(rawDeltaMs, 0, MAX_TICK_DELTA_MS);
      if (!isFirstTick && clampedDeltaMs > 0) {
        clampedElapsedSec += clampedDeltaMs / 1000;
      }

      scrollTriggerUpdatedThisTick = false;

      if (opts.lenis) {
        opts.lenis.raf(clampedElapsedSec * 1000);
      }

      // Read window.scrollY ONLY if Lenis did not already emit & update ScrollTrigger this tick
      // AND a scroll event or active Lenis velocity occurred — zero forced reflows on idle/boot
      // or active Lenis smooth-scroll frames.
      if (!scrollTriggerUpdatedThisTick) {
        const hasLenisVelocity = Boolean(
          opts.lenis &&
            typeof opts.lenis.getVelocity === "function" &&
            Math.abs(opts.lenis.getVelocity()) > 0.001,
        );
        if (scrollDirtyFromEvent || hasLenisVelocity) {
          scrollDirtyFromEvent = false;
          const currentScrollY = window.scrollY;
          if (currentScrollY !== lastTickedScrollY) {
            lastTickedScrollY = currentScrollY;
            if (currentScrollY > 0) {
              hasScrolledSinceBoot = true;
              if (
                currentScrollY >= getHeroScrollFlushThreshold() &&
                !isBelowFoldReady
              ) {
                flushBelowFoldMount?.();
              }
            }
            if (isBelowFoldReady) {
              ScrollTrigger.update();
            }
          }
        }
      }

      if (opts.onRenderFrame) {
        opts.onRenderFrame(clampedElapsedSec, clampedDeltaMs);
      } else if (opts.render3D) {
        opts.render3D(clampedElapsedSec);
      }

      if (preloaderCompleted) {
        postPreloaderFrameCount += 1;
      }

      if (measureTickCost) {
        const tickEndMs = nowMs();
        if (tickEndMs - tickStartMs >= HEAVY_TICK_THRESHOLD_MS) {
          lastHeavyTickAtMs = tickEndMs;
        }
      }

      if (!firstRenderCompleted) {
        firstRenderCompleted = true;
        if (preloaderCompleted) {
          startScrollCueLoopIfReady?.();
          kickBelowFoldSlices?.();
        }
      }
    } finally {
      inTickerFrame = false;
    }
  };

  const tickerCallback: gsap.TickerCallback = (timeSec, deltaMs) => {
    if (document.visibilityState === "hidden") {
      lastRawTickTimeSec = null;
      return;
    }
    runUnifiedTick(timeSec, deltaMs);
  };
  gsap.ticker.add(tickerCallback);

  // Initialize header theme & scroll metrics using initial read values (zero extra reflow)
  applyHeaderTheme(CHAPTER_TO_THEME[currentChapter], currentChapter);
  handleScrollMetrics(lastScrollRatio, initialScrollY);

  // ==========================================================================
  // Public Controller Methods
  // ==========================================================================

  const notifyChapter = (id: MotionChapterId | string): void => {
    if (destroyed || !isMotionChapterId(id)) return;
    const prevChapter = currentChapter;
    currentChapter = id;

    if (id !== "meet-pyro") {
      flushBelowFoldMount?.();
    }

    // Refresh stage scroll ratio directly against .scroll-spacer so notifyChapter
    // never relies on stale doc-normalized progress when main.ts fires ahead of Lenis.
    // On Hero boot before any scroll has occurred, short-circuit without forcing a window.scrollY reflow.
    const canSkipScrollYRead =
      id === "meet-pyro" &&
      prevChapter === "meet-pyro" &&
      !scrollDirtyFromEvent &&
      !hasScrolledSinceBoot &&
      lastTickedScrollY === 0;
    const safeY = canSkipScrollYRead
      ? 0
      : Number.isFinite(window.scrollY)
        ? Math.max(0, window.scrollY)
        : 0;
    const stageRatio =
      safeY <= 0
        ? 0
        : getScrollProgressFallback(
            scrollSpacer,
            safeY,
            getCachedStageMaxScroll(),
          );
    lastScrollRatio = stageRatio;

    applyHeaderTheme(CHAPTER_TO_THEME[id], id);

    // Explicitly enforce pure #000000 studio (kitchenBlend = 0) on Why Pyro, Meet Pyro,
    // and What is Pyro so warm kitchen wash NEVER bleeds into Chapter 5 on desktop or mobile.
    if (isPureStudioChapter(id)) {
      applyKitchenBlend(0, true);
    } else {
      applyKitchenBlend(computeKitchenBlendFromScroll(stageRatio), isReducedMotion);
    }

    // If the user scrolls out of the hero while the intro timeline is still playing,
    // finish cleanly so SplitText wrappers are reverted and CSS .is-hidden stays clean.
    if (
      id !== "meet-pyro" &&
      (introTimeline ||
        pendingPreloaderRafId !== null ||
        pendingPreloaderTimerId !== null ||
        pendingHeroSplitRafId !== null ||
        pendingHeroSplitTimerId !== null)
    ) {
      revealHeroFinalImmediately(introTimeline !== null);
      opts.onIntroComplete?.();
    }

    // Chapter transitions always release any lingering hover/part focus lock
    // (enforces Wheel Hover/Click/Close/Scroll Bug Contract #5)
    // and immediately clear any sequential part label card so zero stale card lingers into Action/Why.
    if (prevChapter !== id) {
      suppressSequentialUntilScrub = false;
      opts.onClearHoverLock?.();
      clearSequentialPartFocus(true);
    }

    // Cancel any pending 2s In Action beat when navigating away from In Action
    if (prevChapter === "in-action" && id !== "in-action") {
      cancelPendingPhoneReveal();
      cleanupPhoneSlideTween();
      phoneRevealedForActionVisit = false;
    }

    // Reset Data Flow one-shot draw state when leaving How It's Built
    if (prevChapter === "how-built" && id !== "how-built") {
      dataFlowDrawnThisVisit = false;
    }

    // Reduced-motion How It's Built: expose exploded view directly without scroll pinning
    if (id === "how-built" && isReducedMotion && lastExplodeProgress < 0.5) {
      opts.onExplodeProgress?.(1, "reduced-motion");
    }

    // Trigger chapter entrance (SplitText title lines + single-block body rise + image reveals)
    revealChapterEntrance(id);

    // Re-seat Flip segmented pills once entering non-hero chapters or when lazy controls appear
    if (id !== "meet-pyro") {
      reseatVisibleFlipPills(null, true);
    }
  };

  const refresh = (): void => {
    if (destroyed) return;
    invalidateCachedLayoutMetrics();
    if (inTickerFrame || isInInitialWebGLFrames()) {
      scheduleDeferredFlushMount?.({ triggerRefresh: true, safe: false });
      return;
    }
    flushBelowFoldMount?.();
    bindNewSegmentedGroups?.();
    scheduleScrollTriggerRefresh({
      safe: false,
      preferIdle: false,
      reseatPills: true,
    });
  };

  const tick = (timeSec?: number): void => {
    const resolvedTime =
      typeof timeSec === "number" && Number.isFinite(timeSec)
        ? timeSec
        : gsap.ticker.time;
    runUnifiedTick(resolvedTime, gsap.ticker.deltaRatio() * 16.667);
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;

    gsap.ticker.remove(tickerCallback);
    gsap.ticker.lagSmoothing(500, 33);

    cancelPendingIntroSlices();
    cancelPendingScrollTriggerRefresh();
    bootBarTween?.kill();
    bootBarTween = null;
    reducedPreloaderFadeTween?.kill();
    reducedPreloaderFadeTween = null;
    introTimeline?.kill();
    introTimeline = null;
    setScrollCueRunnerPaused(false);
    revertHeroWordmarkSplit();
    kitchenBlendTween?.kill();
    kitchenBlendTween = null;
    partLabelTimeline?.kill();
    partLabelTimeline = null;
    sequentialCardFadingOut = false;
    dataFlowDrawTween?.kill();
    dataFlowDrawTween = null;
    resetBuildLogStyles();
    cancelPendingPhoneReveal();
    cleanupPhoneSlideTween();

    mm.revert();

    for (const split of Array.from(activeSplits)) {
      split.revert();
    }
    activeSplits.clear();
    titleSplitMap.clear();

    for (const cleanup of persistentCleanups) {
      cleanup();
    }
    persistentCleanups.length = 0;
    magneticRectCache.clear();
    flushBelowFoldMount = null;
    scheduleDeferredFlushMount = null;
    reseatPillsAfterRefresh = null;

    if (createdSequentialPartCard && sequentialPartCardEl) {
      sequentialPartCardEl.remove();
    }
    sequentialPartCardEl = null;

    if (createdKitchenWash && kitchenWashEl) {
      kitchenWashEl.remove();
    }
    kitchenWashEl = null;

    if (hudTop) {
      gsap.set(hudTop, { clearProps: "transform" });
      hudTop.style.transition = prevHudTransition;
      hudTop.classList.remove("is-header-hidden");
      delete hudTop.dataset.hidden;
    }
    document.documentElement.style.removeProperty("--kitchen-blend");
  };

  return {
    tick,
    setBootProgress,
    completePreloader,
    notifyChapter,
    notifyInActionEntered,
    syncExplodeFromScroll,
    refresh,
    destroy,
  };
}
