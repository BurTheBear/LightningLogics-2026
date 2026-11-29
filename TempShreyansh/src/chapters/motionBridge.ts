import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type {
  LenisController,
  LenisScrollToOptions,
} from "../scroll/lenisScroll";
import type { ScrollChapter } from "../scene/PyroBotExperience";
import type { RobotComponentMeta } from "../data/components";

gsap.registerPlugin(ScrollTrigger);
if (typeof window !== "undefined") {
  ScrollTrigger.config({
    ignoreMobileResize: true,
    // Avoid synchronous DOMContentLoaded/load/visibilitychange ScrollTrigger.refresh()
    // forced reflows during mobile cold boot; below-fold refreshes run via motionSystem
    // and explicit resize/refresh hooks.
    autoRefreshEvents: "resize",
  });
}

export type BridgeTheme = "hero" | "studio" | "kitchen";

/**
 * Shared Integration Contract for src/motion/motionSystem.ts (Round 1 Motion Agent).
 */
export interface MotionSystemHandle {
  tick: (timeSec?: number) => void;
  setBootProgress: (pct: number, label?: string) => void;
  completePreloader: () => void;
  notifyChapter: (id: ScrollChapter) => void;
  notifyInActionEntered: (options?: { immediate?: boolean }) => void;
  syncExplodeFromScroll: (progress: number, scrollRatio?: number) => void;
  refresh?: () => void;
  destroy: () => void;
}

interface MotionSystemModule {
  initMotionSystem?: (opts: Record<string, unknown>) => MotionSystemHandle;
}

export interface MotionBridgeOptions {
  lenis: LenisController;
  stageEl: HTMLElement | null;
  hudTopEl: HTMLElement | null;
  bootLoaderEl: HTMLElement | null;
  scrollCueEl: HTMLElement | null;
  isHeaderLockedOpen: () => boolean;
  isBlockingOverlayOpen: () => boolean;
  isUserInspectingPart?: () => boolean;
  onClearHoverLock?: () => void;
  onDisassemblyPartFocus?: (componentId: string | null) => void;
  onPhoneConsoleReveal?: () => void;
  onHeroDollyStart?: () => void;
  onIntroComplete?: () => void;
  onExplodeProgress?: (
    explodeProgress: number,
    source: "scroll" | "reduced-motion",
  ) => void;
  onSequentialPartReveal?: (
    componentId: string | null,
    meta: RobotComponentMeta | null,
  ) => void;
  onDataFlowDraw?: (progress: number) => void;
  onKitchenBlendChange?: (blend: number) => void;
  onThemeChange?: (theme: BridgeTheme, chapter: ScrollChapter) => void;
  onTick: (timeSec: number, stageVisible: boolean) => void;
  onStageVisibilityChange: (visible: boolean) => void;
}

export interface MotionBridgeController {
  setBootProgress: (pct: number, label?: string) => void;
  completePreloader: () => void;
  notifyChapter: (id: ScrollChapter) => void;
  notifyInActionEntered: (options?: { immediate?: boolean }) => void;
  syncExplodeFromScroll: (progress: number, scrollRatio?: number) => void;
  scrollToSection: (
    target: ScrollChapter | string | HTMLElement | number,
    options?: LenisScrollToOptions,
  ) => void;
  refresh: () => void;
  refreshStageVisibility: () => void;
  isStageVisible: () => boolean;
  destroy: () => void;
}

// Header & scroll cue hysteresis constants tuned for smooth Lenis inertia without jitter
const MOBILE_HEADER_PIN_MAX_WIDTH = 960;
const HEADER_SCROLLED_SHOW_PX = 40;
const HEADER_SCROLLED_CLEAR_PX = 24;
const SCROLL_CUE_HIDE_PX = 40;
const SCROLL_CUE_SHOW_PX = 20;
const HEADER_HIDE_MIN_SCROLL_Y = 420;
const HEADER_HIDE_MIN_PROGRESS = 0.08;
const HEADER_HIDE_ACCUM_PX = 44;
const HEADER_REVEAL_ACCUM_PX = 26;
const HEADER_NOISE_DEADBAND_PX = 2;
const HEADER_FAST_JUMP_PX = 140;
const HEADER_TOGGLE_COOLDOWN_MS = 360;
const HEADER_HIDE_TWEEN_SEC = 0.36;
const HEADER_REVEAL_TWEEN_SEC = 0.34;
const PROGRAMMATIC_HEADER_QUIET_MS = 950;
const RESIZE_DEBOUNCE_MS = 90;
const HUD_TRANSFORM_FREE_TRANSITION =
  "opacity 260ms var(--ease-out-expo), background-color 280ms var(--ease-out-expo), border-color 280ms var(--ease-out-expo)";

// Canonical 1650vh .scroll-spacer chapter ratios matching PyroBotExperience, motionSystem & main.ts
const DEFAULT_STAGE_VIEWPORT_TRAVEL = 15.5;
const MEET_PYRO_END_RATIO = 0.08;
const HOW_BUILT_START_RATIO = 0.17;
const HOW_BUILT_END_RATIO = 0.62;
const IN_ACTION_END_RATIO = 0.91;
const HOW_BUILT_PIN_VIEWPORT_MULT = 2.5;

const CHAPTER_RATIO_BANDS: ReadonlyArray<{
  readonly id: ScrollChapter;
  readonly startRatio: number;
  readonly endRatio: number;
}> = [
  { id: "meet-pyro", startRatio: 0.0, endRatio: MEET_PYRO_END_RATIO },
  { id: "what-is-pyro", startRatio: MEET_PYRO_END_RATIO, endRatio: HOW_BUILT_START_RATIO },
  { id: "how-built", startRatio: HOW_BUILT_START_RATIO, endRatio: HOW_BUILT_END_RATIO },
  { id: "in-action", startRatio: HOW_BUILT_END_RATIO, endRatio: IN_ACTION_END_RATIO },
  { id: "why-pyro", startRatio: IN_ACTION_END_RATIO, endRatio: 1.0 },
];

interface CachedChapterBand {
  readonly id: ScrollChapter;
  readonly startRatio: number;
  readonly endRatio: number;
  startPx: number;
  endPx: number;
}

interface CachedBridgeBounds {
  viewportW: number;
  viewportH: number;
  isMobileViewport: boolean;
  docMaxScroll: number;
  stageMaxScroll: number;
  hasFlowBelowStage: boolean;
  stageOcclusionY: number;
  howBuiltStartPx: number;
  howBuiltEndPx: number;
  howBuiltPinDistancePx: number;
  heroClearY: number;
  buildLogTopPx: number | null;
  siteFooterTopPx: number | null;
  chapters: readonly CachedChapterBand[];
}

// Sequential Chapter 3 part-reveal coordination timings (synced with motionSystem's
// 160ms outgoing fade-out & 200ms clear fade-out so main.ts never clobbers mid-fade)
const SEQUENTIAL_SWAP_MIDPOINT_SEC = 0.165;
const SEQUENTIAL_CLEAR_FADEOUT_SEC = 0.22;
const DISMISS_RESCRUB_THRESHOLD = 0.03;
const MANUAL_SLIDER_SYNC_EPSILON = 0.025;
const MANUAL_SLIDER_SETTLE_GRACE_MS = 650;
const DISMISS_TRIGGER_SELECTOR =
  "#callout-mobile-close, .callout-mobile-close, #spec-drawer-close, .spec-drawer-close, #spec-drawer-backdrop, .spec-drawer-backdrop";
const NAV_CHAPTER_LINK_SELECTOR =
  ".chapter-nav [data-chapter], .mobile-nav-links [data-chapter]";
const IMMEDIATE_IN_ACTION_OPTS: Readonly<{ immediate: true }> = Object.freeze({
  immediate: true,
});
const REDUCED_MOTION_SCROLL_OPTS: Readonly<LenisScrollToOptions> = Object.freeze({
  immediate: true,
  duration: 0,
});

const CHAPTER_TARGET_ALIASES: Readonly<Record<string, ScrollChapter>> = {
  "meet-pyro": "meet-pyro",
  "hero-stage": "meet-pyro",
  top: "meet-pyro",
  "what-is-pyro": "what-is-pyro",
  "what-stage": "what-is-pyro",
  "how-built": "how-built",
  "build-stage": "how-built",
  hardware: "how-built",
  "in-action": "in-action",
  "action-stage": "in-action",
  "ai-vision": "in-action",
  "talk-to-pyro": "in-action",
  "why-pyro": "why-pyro",
  "why-stage": "why-pyro",
};

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function resolveChapterFromStageProgress(stageProgress: number): ScrollChapter {
  const p = clamp01(stageProgress);
  if (p < MEET_PYRO_END_RATIO) return "meet-pyro";
  if (p < HOW_BUILT_START_RATIO) return "what-is-pyro";
  if (p < HOW_BUILT_END_RATIO) return "how-built";
  if (p < IN_ACTION_END_RATIO) return "in-action";
  return "why-pyro";
}

function resolveChapterFromNavigationTarget(
  target: ScrollChapter | string | HTMLElement | number,
): ScrollChapter | null {
  if (typeof target === "string") {
    const clean = target.trim().replace(/^#/, "").toLowerCase();
    return CHAPTER_TARGET_ALIASES[clean] ?? null;
  }
  if (typeof HTMLElement !== "undefined" && target instanceof HTMLElement) {
    const fromData = target.dataset.chapter?.trim().toLowerCase();
    if (fromData && CHAPTER_TARGET_ALIASES[fromData]) {
      return CHAPTER_TARGET_ALIASES[fromData];
    }
    const cleanId = target.id.trim().toLowerCase();
    if (cleanId && CHAPTER_TARGET_ALIASES[cleanId]) {
      return CHAPTER_TARGET_ALIASES[cleanId];
    }
  }
  return null;
}

// Discover optional src/motion/motionSystem.ts cleanly without breaking builds
// when parallel swarm agents have not yet merged it.
const motionSystemLoaders = import.meta.glob<MotionSystemModule>(
  "../motion/motionSystem.ts",
);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function measureFlowElementTop(el: HTMLElement | null, scrollY: number): number | null {
  if (!el || !el.isConnected) return null;
  const top = Math.round(el.getBoundingClientRect().top + scrollY);
  return Number.isFinite(top) && top > 0 ? top : null;
}

/**
 * Fallback computation of the 900vh `.scroll-spacer` stage travel when a caller
 * passes a mock LenisController without `getStageMaxScroll()`.
 * Called ONLY inside `refreshCachedBounds()` on resize / pin refresh — never on scroll ticks.
 */
function measureStageMaxScrollFallback(
  viewportH: number,
  docMaxScroll: number,
  flowStageEndTop: number | null,
  spacerEl: HTMLElement | null,
): number {
  if (docMaxScroll <= 0) return 0;

  if (flowStageEndTop !== null && flowStageEndTop > viewportH) {
    return Math.max(
      Math.min(flowStageEndTop - viewportH, docMaxScroll),
      Math.min(viewportH, docMaxScroll),
      1,
    );
  }

  if (spacerEl && spacerEl.isConnected) {
    const spacerTravel = Math.round(spacerEl.offsetHeight - viewportH);
    if (spacerTravel > 0) {
      return Math.max(
        Math.min(spacerTravel, docMaxScroll),
        Math.min(viewportH, docMaxScroll),
        1,
      );
    }
  }

  return docMaxScroll;
}

export function createMotionBridge(
  options: MotionBridgeOptions,
): MotionBridgeController {
  const {
    lenis,
    stageEl,
    hudTopEl,
    bootLoaderEl,
    scrollCueEl,
    isHeaderLockedOpen,
    isBlockingOverlayOpen,
    isUserInspectingPart,
    onClearHoverLock,
    onDisassemblyPartFocus,
    onPhoneConsoleReveal,
    onHeroDollyStart,
    onIntroComplete,
    onExplodeProgress,
    onSequentialPartReveal,
    onDataFlowDraw,
    onKitchenBlendChange,
    onThemeChange,
    onTick,
    onStageVisibilityChange,
  } = options;

  // Claim external-driven Lenis ownership synchronously before frame 1 so Lenis
  // never starts or runs its own requestAnimationFrame loop.
  lenis.setExternallyDriven(true);
  gsap.ticker.lagSmoothing(0);

  // Capture initial transition before mutating style; write happens AFTER initial
  // refreshCachedBounds() so Hero boot performs Pure Read -> Pure Write (zero reflow).
  const initialHudTransition = hudTopEl ? hudTopEl.style.transition : "";

  let disposed = false;
  let motionSystem: MotionSystemHandle | null = null;
  let tickerOwner: "none" | "fallback" | "motionSystem" = "none";
  let preloaderCompleted = false;
  let lastBootPct = 0;
  let lastBootLabel = "Initializing";
  let lastChapter: ScrollChapter = "meet-pyro";
  let lastScrollObservedChapter: ScrollChapter = "meet-pyro";
  let lastClearedEdgeChapter: ScrollChapter | null = null;

  // Header & cue hysteresis state
  let lastScrollY =
    typeof lenis.getScrollY === "function"
      ? lenis.getScrollY()
      : typeof window !== "undefined"
        ? window.scrollY
        : 0;
  const rawInitialHash =
    typeof window !== "undefined"
      ? window.location.hash.replace(/^#/, "").trim().toLowerCase()
      : "";
  const isColdHeroBoot =
    lastScrollY <= 40 &&
    (!rawInitialHash ||
      rawInitialHash === "top" ||
      rawInitialHash === "meet-pyro" ||
      rawInitialHash === "hero-stage");
  let boundsMeasuredFromDom = false;
  let lastFallbackTickScrollY = lastScrollY;
  let scrollTriggerUpdatedThisTick = false;
  let accumScrollDelta = 0;
  let accumScrollDir: -1 | 0 | 1 = 0;
  let lastHeaderToggleMs = -HEADER_TOGGLE_COOLDOWN_MS;
  let headerTweenEndMs = 0;
  let programmaticScrollQuietUntil = 0;
  let programmaticTargetY: number | null = null;
  let headerHidden = false;
  let headerScrolled = false;
  let scrollCueDismissed = false;
  let resizeDebounceTimer: number | null = null;

  let stageIntersecting = true;
  let stageOccludedByFlow = false;
  let effectiveStageVisible = true;
  let preloaderSafetyTimer: number | null = null;
  let motionSystemScrollCb:
    | ((progress: number, scrollY: number, velocity: number) => void)
    | null = null;
  const reducedMotionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let prefersReducedMotion = reducedMotionQuery?.matches ?? false;

  // Cached DOM references (queried once on init/refresh, never inside active scroll ticks)
  let buildLogEl: HTMLElement | null =
    typeof document !== "undefined"
      ? document.getElementById("build-log")
      : null;
  let siteFooterEl: HTMLElement | null =
    typeof document !== "undefined"
      ? document.getElementById("site-footer")
      : null;
  let spacerEl: HTMLElement | null =
    typeof document !== "undefined"
      ? document.querySelector<HTMLElement>(".scroll-spacer")
      : null;
  const explodeScrubberEl: HTMLInputElement | null =
    typeof document !== "undefined"
      ? (document.getElementById("hw-explode-scrubber") as HTMLInputElement | null)
      : null;
  const buildStepperEl: HTMLElement | null =
    typeof document !== "undefined"
      ? document.getElementById("build-stepper")
      : null;

  // Manual explode slider bidirectional sync state
  let isPointerScrubbingSlider = false;
  let manualExplodeOverrideActive = false;
  let manualExplodeValue = 0;
  let manualExplodeSetAtMs = -Infinity;

  let lastExplodeProgress = 0;
  let sequentialDismissSuppressed = false;
  let dismissedAtExplodeProgress = 0;
  let lastForwardedSequentialPartId: string | null = null;
  let partRevealSyncCall: gsap.core.Tween | null = null;
  let partClearSyncCall: gsap.core.Tween | null = null;
  const visualViewportRef =
    typeof window !== "undefined" ? (window.visualViewport ?? null) : null;

  // Pre-allocated mutable chapter band slots updated in place on resize/refresh
  // so refreshCachedBounds() performs zero per-call object or array allocations.
  const cachedChapterBands: CachedChapterBand[] = CHAPTER_RATIO_BANDS.map(
    (band) => ({
      id: band.id,
      startRatio: band.startRatio,
      endRatio: band.endRatio,
      startPx: 0,
      endPx: 0,
    }),
  );

  // Cached chapter & stage pixel bounds — refreshed ONLY on init, resize,
  // ResizeObserver, ScrollTrigger refreshInit, fonts.ready, and explicit refresh().
  const bounds: CachedBridgeBounds = {
    viewportW: typeof window !== "undefined" ? Math.max(window.innerWidth, 1) : 1440,
    viewportH: typeof window !== "undefined" ? Math.max(window.innerHeight, 1) : 900,
    isMobileViewport:
      typeof window !== "undefined"
        ? window.innerWidth <= MOBILE_HEADER_PIN_MAX_WIDTH
        : false,
    docMaxScroll: 0,
    stageMaxScroll: 0,
    hasFlowBelowStage: Boolean(buildLogEl || siteFooterEl),
    stageOcclusionY: 0,
    howBuiltStartPx: 0,
    howBuiltEndPx: 0,
    howBuiltPinDistancePx: Math.round(
      (typeof window !== "undefined" ? Math.max(window.innerHeight, 1) : 900) *
        HOW_BUILT_PIN_VIEWPORT_MULT,
    ),
    heroClearY: HEADER_HIDE_MIN_SCROLL_Y,
    buildLogTopPx: null,
    siteFooterTopPx: null,
    chapters: cachedChapterBands,
  };

  const cancelPendingDebouncedResize = (): void => {
    if (resizeDebounceTimer !== null) {
      window.clearTimeout(resizeDebounceTimer);
      resizeDebounceTimer = null;
    }
  };

  const refreshCachedBounds = (): void => {
    if (disposed || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }
    cancelPendingDebouncedResize();
    if (!buildLogEl || !buildLogEl.isConnected) {
      buildLogEl = document.getElementById("build-log");
    }
    if (!siteFooterEl || !siteFooterEl.isConnected) {
      siteFooterEl = document.getElementById("site-footer");
    }
    if (!spacerEl || !spacerEl.isConnected) {
      spacerEl = document.querySelector<HTMLElement>(".scroll-spacer");
    }

    const viewportW = Math.max(window.innerWidth, 1);
    const viewportH = Math.max(window.innerHeight, 1);
    const scrollY = Number.isFinite(window.scrollY) ? Math.max(0, window.scrollY) : 0;

    const fromLenisDoc =
      typeof lenis.getDocumentMaxScroll === "function"
        ? lenis.getDocumentMaxScroll()
        : 0;
    let docMaxScroll =
      Number.isFinite(fromLenisDoc) && fromLenisDoc > 0 ? fromLenisDoc : 0;
    if (docMaxScroll <= 0) {
      const docEl = document.documentElement;
      const body = document.body;
      const scrollHeight = Math.max(
        docEl?.scrollHeight ?? 0,
        body?.scrollHeight ?? 0,
      );
      docMaxScroll = Math.max(scrollHeight - viewportH, 0);
    }

    const buildLogTopPx = measureFlowElementTop(buildLogEl, scrollY);
    const siteFooterTopPx =
      buildLogTopPx !== null
        ? null
        : measureFlowElementTop(siteFooterEl, scrollY);
    const flowStageEndTop = buildLogTopPx ?? siteFooterTopPx;

    const fromLenisStage =
      typeof lenis.getStageMaxScroll === "function"
        ? lenis.getStageMaxScroll()
        : 0;
    const stageMaxScroll =
      Number.isFinite(fromLenisStage) && fromLenisStage > 0
        ? fromLenisStage
        : measureStageMaxScrollFallback(
            viewportH,
            docMaxScroll,
            flowStageEndTop,
            spacerEl,
          );

    bounds.viewportW = viewportW;
    bounds.viewportH = viewportH;
    bounds.isMobileViewport = viewportW <= MOBILE_HEADER_PIN_MAX_WIDTH;
    bounds.docMaxScroll = docMaxScroll;
    bounds.stageMaxScroll = stageMaxScroll;
    bounds.buildLogTopPx = buildLogTopPx;
    bounds.siteFooterTopPx = siteFooterTopPx;
    bounds.hasFlowBelowStage = Boolean(buildLogEl || siteFooterEl);
    bounds.stageOcclusionY =
      flowStageEndTop !== null
        ? flowStageEndTop
        : stageMaxScroll > 0
          ? stageMaxScroll + viewportH
          : 0;
    bounds.howBuiltStartPx = Math.round(stageMaxScroll * HOW_BUILT_START_RATIO);
    bounds.howBuiltEndPx = Math.round(stageMaxScroll * HOW_BUILT_END_RATIO);
    bounds.howBuiltPinDistancePx = Math.round(
      viewportH * HOW_BUILT_PIN_VIEWPORT_MULT,
    );
    bounds.heroClearY = Math.max(viewportH * 0.72, HEADER_HIDE_MIN_SCROLL_Y);
    for (let i = 0; i < cachedChapterBands.length; i += 1) {
      const band = cachedChapterBands[i];
      band.startPx = Math.round(stageMaxScroll * band.startRatio);
      band.endPx = Math.round(stageMaxScroll * band.endRatio);
    }
    boundsMeasuredFromDom = true;
  };

  // Pure viewport math seed for cold Hero boot (zero getBoundingClientRect / scrollHeight
  // forced reflow before Frame 1). Exact DOM bounds measure once lazily on first scroll,
  // scrollToSection(), resize, or ScrollTrigger refreshInit.
  const seedHeroBounds = (): void => {
    if (disposed || typeof window === "undefined") return;
    const viewportW = Math.max(window.innerWidth, 1);
    const viewportH = Math.max(window.innerHeight, 1);
    const estimatedStageMax = Math.max(
      Math.round(viewportH * DEFAULT_STAGE_VIEWPORT_TRAVEL),
      1,
    );
    const fromLenisStage =
      typeof lenis.getStageMaxScroll === "function"
        ? lenis.getStageMaxScroll()
        : 0;
    const stageMaxScroll =
      Number.isFinite(fromLenisStage) && fromLenisStage > 0
        ? fromLenisStage
        : estimatedStageMax;
    const fromLenisDoc =
      typeof lenis.getDocumentMaxScroll === "function"
        ? lenis.getDocumentMaxScroll()
        : 0;
    const docMaxScroll =
      Number.isFinite(fromLenisDoc) && fromLenisDoc > 0
        ? fromLenisDoc
        : stageMaxScroll;

    bounds.viewportW = viewportW;
    bounds.viewportH = viewportH;
    bounds.isMobileViewport = viewportW <= MOBILE_HEADER_PIN_MAX_WIDTH;
    bounds.docMaxScroll = docMaxScroll;
    bounds.stageMaxScroll = stageMaxScroll;
    bounds.buildLogTopPx = null;
    bounds.siteFooterTopPx = null;
    bounds.hasFlowBelowStage = Boolean(buildLogEl || siteFooterEl);
    bounds.stageOcclusionY = stageMaxScroll + viewportH;
    bounds.howBuiltStartPx = Math.round(stageMaxScroll * HOW_BUILT_START_RATIO);
    bounds.howBuiltEndPx = Math.round(stageMaxScroll * HOW_BUILT_END_RATIO);
    bounds.howBuiltPinDistancePx = Math.round(
      viewportH * HOW_BUILT_PIN_VIEWPORT_MULT,
    );
    bounds.heroClearY = Math.max(viewportH * 0.72, HEADER_HIDE_MIN_SCROLL_Y);
    for (let i = 0; i < cachedChapterBands.length; i += 1) {
      const band = cachedChapterBands[i];
      band.startPx = Math.round(stageMaxScroll * band.startRatio);
      band.endPx = Math.round(stageMaxScroll * band.endRatio);
    }
    boundsMeasuredFromDom = false;
  };

  const ensureBoundsMeasured = (): void => {
    if (!boundsMeasuredFromDom) {
      refreshCachedBounds();
    }
  };

  if (isColdHeroBoot) {
    seedHeroBounds();
  } else {
    refreshCachedBounds();
  }

  // Pure Write Pass after initial bounds read: let GSAP own transform on #hud-top
  // from frame 0 without CSS double-transitioning or write-before-read boot reflow.
  if (hudTopEl) {
    hudTopEl.style.transition = HUD_TRANSFORM_FREE_TRANSITION;
  }

  // Initialize scroll-observed chapter to the real starting scroll position (e.g. reload mid-page)
  lastScrollObservedChapter = resolveChapterFromStageProgress(
    bounds.stageMaxScroll > 0 ? clamp01(lastScrollY / bounds.stageMaxScroll) : 0,
  );

  const cancelPendingSequentialPartSync = (): void => {
    if (partRevealSyncCall) {
      partRevealSyncCall.kill();
      partRevealSyncCall = null;
    }
    if (partClearSyncCall) {
      partClearSyncCall.kill();
      partClearSyncCall = null;
    }
  };

  const isInspectingOrDismissed = (): boolean =>
    Boolean(
      sequentialDismissSuppressed ||
        isUserInspectingPart?.() ||
        isBlockingOverlayOpen(),
    );

  const emitSequentialPartCallbacks = (
    componentId: string | null,
    meta: RobotComponentMeta | null,
  ): void => {
    if (disposed) return;
    if (componentId === lastForwardedSequentialPartId) return;
    lastForwardedSequentialPartId = componentId;
    onDisassemblyPartFocus?.(componentId);
    onSequentialPartReveal?.(componentId, meta);
  };

  /**
   * Coordinates motionSystem's GSAP sequential part label cross-fade with main.ts's
   * non-locking preview callbacks so text never pops mid-fade and fade-out never snaps,
   * while strictly yielding to manual hover, click, X/Escape dismiss, and clearHoverLock().
   */
  const handleCoordinatedSequentialPartReveal = (
    componentId: string | null,
    meta: RobotComponentMeta | null,
  ): void => {
    if (disposed) return;
    cancelPendingSequentialPartSync();

    const desktopViewport = !bounds.isMobileViewport;
    const blocked =
      !desktopViewport ||
      lastChapter !== "how-built" ||
      isInspectingOrDismissed();

    if (!componentId || !meta || blocked) {
      if (lastForwardedSequentialPartId === null) return;
      // Clear immediately on manual inspection, dismiss, overlay, mobile, reduced motion,
      // or chapter exit so zero stale card ever lingers or fights clearHoverLock().
      if (blocked || prefersReducedMotion) {
        emitSequentialPartCallbacks(null, null);
        return;
      }
      // Natural boundary fade-out inside Disassemble: let motionSystem's 200ms fade complete.
      partClearSyncCall = gsap.delayedCall(SEQUENTIAL_CLEAR_FADEOUT_SEC, () => {
        partClearSyncCall = null;
        if (!disposed) {
          emitSequentialPartCallbacks(null, null);
        }
      });
      return;
    }

    if (componentId === lastForwardedSequentialPartId) return;

    // When cross-fading between two already-visible sequential parts, sync main.ts at
    // motionSystem's outgoing fade midpoint (165ms) so outgoing text never pops early.
    if (
      lastForwardedSequentialPartId !== null &&
      !prefersReducedMotion
    ) {
      partRevealSyncCall = gsap.delayedCall(
        SEQUENTIAL_SWAP_MIDPOINT_SEC,
        () => {
          partRevealSyncCall = null;
          if (
            disposed ||
            lastChapter !== "how-built" ||
            bounds.isMobileViewport ||
            isInspectingOrDismissed()
          ) {
            return;
          }
          emitSequentialPartCallbacks(componentId, meta);
        },
      );
      return;
    }

    emitSequentialPartCallbacks(componentId, meta);
  };

  let suppressNextMotionSystemClear = false;
  let suppressNextProgrammaticClear = false;

  const handleCoordinatedClearHoverLock = (): void => {
    if (disposed) return;
    cancelPendingSequentialPartSync();
    if (lastForwardedSequentialPartId !== null) {
      emitSequentialPartCallbacks(null, null);
    }
    onClearHoverLock?.();
  };

  const handleManualPartDismiss = (): void => {
    if (disposed) return;
    sequentialDismissSuppressed = true;
    dismissedAtExplodeProgress = lastExplodeProgress;
    cancelPendingSequentialPartSync();
    if (lastForwardedSequentialPartId !== null) {
      emitSequentialPartCallbacks(null, null);
    }
  };

  const onDocumentDismissClick = (ev: MouseEvent): void => {
    const target = ev.target;
    if (
      target instanceof Element &&
      target.closest(DISMISS_TRIGGER_SELECTOR)
    ) {
      handleManualPartDismiss();
    }
  };

  const onDocumentDismissKeydown = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape") {
      handleManualPartDismiss();
    }
  };

  if (typeof document !== "undefined") {
    // Use capture phase so stopPropagation() on #callout-mobile-close or modal close
    // buttons can never swallow manual part dismissal before motionBridge sees it.
    document.addEventListener("click", onDocumentDismissClick, {
      capture: true,
      passive: true,
    });
    document.addEventListener("keydown", onDocumentDismissKeydown, {
      passive: true,
    });
  }

  // Pure cached math during active scroll ticks — zero DOM layout reads.
  // Reads Lenis's live cached stage travel first so scroll ratios forwarded to
  // motionSystem stay 100% locked to the actual 1650vh .scroll-spacer height even
  // during resize debounce windows, falling back to cached bridge bounds or raw progress.
  const getStageProgressFromScrollY = (
    scrollY: number,
    fallbackProgress?: number,
  ): number => {
    const safeY = Number.isFinite(scrollY) ? Math.max(0, scrollY) : 0;
    const lenisStageMax =
      typeof lenis.getStageMaxScroll === "function"
        ? lenis.getStageMaxScroll()
        : 0;
    const stageMax =
      Number.isFinite(lenisStageMax) && lenisStageMax > 0
        ? lenisStageMax
        : bounds.stageMaxScroll;
    if (Number.isFinite(stageMax) && stageMax > 0) {
      return clamp01(safeY / stageMax);
    }
    if (
      typeof fallbackProgress === "number" &&
      Number.isFinite(fallbackProgress)
    ) {
      return clamp01(fallbackProgress);
    }
    return 0;
  };

  // Pre-allocated ScrollTrigger bound accessors (zero per-refresh closure allocation).
  const getHowBuiltStartPx = (): number => bounds.howBuiltStartPx;
  const getHowBuiltEndPx = (): number => bounds.howBuiltEndPx;
  const getHowBuiltPinEndValue = (): string =>
    `+=${bounds.howBuiltPinDistancePx}`;

  /**
   * Aligns motionSystem's sticky-stage `how-built-scrub` (and flow `how-built-pin`)
   * ScrollTrigger to the cached 900vh `.scroll-spacer` stage travel across every
   * viewport and `gsap.matchMedia()` refresh cycle with zero reflows on scroll ticks.
   */
  const alignHowBuiltScrubTrigger = (): void => {
    if (disposed) return;
    refreshCachedBounds();
    const scrubTrigger = ScrollTrigger.getById("how-built-scrub");
    if (scrubTrigger) {
      scrubTrigger.vars.start = getHowBuiltStartPx;
      scrubTrigger.vars.end = getHowBuiltEndPx;
    }
    const pinTrigger = ScrollTrigger.getById("how-built-pin");
    if (pinTrigger) {
      pinTrigger.vars.end = getHowBuiltPinEndValue;
    }
  };

  ScrollTrigger.addEventListener("refreshInit", alignHowBuiltScrubTrigger);

  // Refreshes ScrollTrigger only when triggers are actually registered (avoiding
  // forced layout during deferred Hero boot) and prevents double refreshCachedBounds()
  // calls because ScrollTrigger.refresh() invokes our refreshInit listener once.
  const syncTriggersOrBounds = (mode: "safe" | "sync" = "safe"): void => {
    if (disposed) return;
    if (ScrollTrigger.getAll().length > 0) {
      ScrollTrigger.refresh(mode === "safe");
    } else {
      alignHowBuiltScrubTrigger();
    }
  };

  // Bidirectional manual explode slider & stepper sync:
  // Keeps manual slider overrides (mouse, touch, or keyboard arrows) smoothly in sync
  // with motionSystem so ScrollTrigger's scrub never clobbers an active override,
  // and releases cleanly on stepper clicks or chapter exit.
  const onExplodeSliderPointerDown = (): void => {
    isPointerScrubbingSlider = true;
  };
  const onExplodeSliderPointerEnd = (): void => {
    isPointerScrubbingSlider = false;
  };
  const onExplodeSliderInput = (): void => {
    if (disposed || !explodeScrubberEl) return;
    const pct = Number.parseFloat(explodeScrubberEl.value);
    if (!Number.isFinite(pct)) return;
    const normalized = clamp01(pct / 100);
    manualExplodeOverrideActive = true;
    manualExplodeValue = normalized;
    manualExplodeSetAtMs =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    lastExplodeProgress = normalized;
    if (
      sequentialDismissSuppressed &&
      Math.abs(normalized - dismissedAtExplodeProgress) >=
        DISMISS_RESCRUB_THRESHOLD &&
      !isUserInspectingPart?.() &&
      !isBlockingOverlayOpen()
    ) {
      sequentialDismissSuppressed = false;
    }
    motionSystem?.syncExplodeFromScroll?.(
      normalized,
      getStageProgressFromScrollY(lenis.getScrollY()),
    );
  };
  const onBuildStepperClick = (): void => {
    manualExplodeOverrideActive = false;
    isPointerScrubbingSlider = false;
  };

  if (explodeScrubberEl) {
    explodeScrubberEl.addEventListener("pointerdown", onExplodeSliderPointerDown, {
      passive: true,
    });
    explodeScrubberEl.addEventListener("pointerup", onExplodeSliderPointerEnd, {
      passive: true,
    });
    explodeScrubberEl.addEventListener("pointercancel", onExplodeSliderPointerEnd, {
      passive: true,
    });
    explodeScrubberEl.addEventListener("blur", onExplodeSliderPointerEnd);
    explodeScrubberEl.addEventListener("change", onExplodeSliderPointerEnd);
    explodeScrubberEl.addEventListener("input", onExplodeSliderInput, {
      passive: true,
    });
  }
  buildStepperEl?.addEventListener("click", onBuildStepperClick, {
    passive: true,
  });

  // Stage-ratio-bridged Lenis adapter passed to motionSystem so kitchen cross-fade
  // (0.62..0.68 enter / 0.90..0.94 exit) and chapter thresholds stay 100% locked to
  // the 1650vh stage travel across all desktop & mobile viewports.
  const bridgedLenisForMotion = {
    raf(timeMs: number): void {
      if (disposed) return;
      lenis.raf(timeMs);
    },
    getProgress(): number {
      return getStageProgressFromScrollY(lenis.getScrollY());
    },
    getStageProgress(): number {
      return getStageProgressFromScrollY(lenis.getScrollY());
    },
    getStageMaxScroll(): number {
      const lenisStageMax =
        typeof lenis.getStageMaxScroll === "function"
          ? lenis.getStageMaxScroll()
          : 0;
      return Number.isFinite(lenisStageMax) && lenisStageMax > 0
        ? lenisStageMax
        : bounds.stageMaxScroll;
    },
    getScrollY(): number {
      return lenis.getScrollY();
    },
    getVelocity(): number {
      return lenis.getVelocity();
    },
    onScroll(
      cb: (progress: number, scrollY: number, velocity: number) => void,
    ): () => void {
      motionSystemScrollCb = cb;
      const unsub = lenis.onScroll((rawProgress, scrollY, velocity) => {
        if (disposed) return;
        if (!boundsMeasuredFromDom && scrollY > 0) {
          ensureBoundsMeasured();
        }
        cb(
          getStageProgressFromScrollY(scrollY, rawProgress),
          scrollY,
          velocity,
        );
        reconcileHudTopAfterMotionSystem();
      });
      return () => {
        if (motionSystemScrollCb === cb) {
          motionSystemScrollCb = null;
        }
        unsub();
      };
    },
  };

  const bootBarEl =
    bootLoaderEl?.querySelector<HTMLElement>(
      ".preloader-line, .boot-loader-bar, .preloader-line-fill, [data-boot-bar]",
    ) ?? null;
  const bootLabelEl =
    bootLoaderEl?.querySelector<HTMLElement>("[data-boot-label]") ?? null;
  let lastDomBootNow = "";
  let lastDomBootText = "";
  let lastDomBootProgressVar = "";
  let lastDomBootBarTransform = "";

  const applyBootDOM = (
    pct: number,
    label?: string,
    skipBarTransform = false,
  ) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const ratioStr = (clamped / 100).toFixed(4);
    if (bootLoaderEl) {
      const nowStr = String(clamped);
      if (nowStr !== lastDomBootNow) {
        lastDomBootNow = nowStr;
        bootLoaderEl.setAttribute("aria-valuenow", nowStr);
      }
      if (label && label !== lastDomBootText) {
        lastDomBootText = label;
        bootLoaderEl.setAttribute("aria-valuetext", label);
      }
      if (ratioStr !== lastDomBootProgressVar) {
        lastDomBootProgressVar = ratioStr;
        bootLoaderEl.style.setProperty("--boot-progress", ratioStr);
      }
    }
    if (bootBarEl && !skipBarTransform) {
      const nextTransform = `scaleX(${ratioStr})`;
      if (nextTransform !== lastDomBootBarTransform) {
        lastDomBootBarTransform = nextTransform;
        bootBarEl.style.transform = nextTransform;
      }
    }
    if (bootLabelEl && label && bootLabelEl.textContent !== label) {
      bootLabelEl.textContent = label;
    }
  };

  const setBootProgress = (pct: number, label?: string) => {
    if (disposed || preloaderCompleted) return;
    const clamped = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
    // Ignore stale lower-percentage milestone replays (e.g. out-of-order replays when
    // pre-baked Studio IBL advances boot rapidly) so progress & label stay strictly monotonic.
    if (clamped < lastBootPct) return;
    const nextPct = Math.max(lastBootPct, clamped);
    const nextLabel = label || lastBootLabel;
    if (nextPct === lastBootPct && nextLabel === lastBootLabel) return;
    lastBootPct = nextPct;
    lastBootLabel = nextLabel;
    // Let motionSystem smoothly tween bootBarEl once mounted instead of snapping scaleX first.
    applyBootDOM(lastBootPct, lastBootLabel, Boolean(motionSystem));
    motionSystem?.setBootProgress?.(lastBootPct, lastBootLabel);
  };

  const completePreloader = () => {
    if (disposed || preloaderCompleted) return;
    preloaderCompleted = true;
    if (preloaderSafetyTimer !== null) {
      window.clearTimeout(preloaderSafetyTimer);
      preloaderSafetyTimer = null;
    }
    lastBootPct = 100;
    lastBootLabel = "Ready";
    applyBootDOM(100, "Ready", false);
    if (bootLoaderEl) {
      // Dismiss #boot-loader immediately on first ready frame with zero artificial
      // delay: unlock interaction immediately, clear any held clip-path (keeping
      // .is-skipped intact for returning visitors), and let CSS .is-ready exit cleanly.
      bootLoaderEl.style.pointerEvents = "none";
      if (
        !bootLoaderEl.classList.contains("is-skipped") &&
        bootLoaderEl.style.clipPath
      ) {
        bootLoaderEl.style.clipPath = "";
      }
      bootLoaderEl.classList.add("is-ready");
      bootLoaderEl.setAttribute("aria-hidden", "true");
    }
    // Notify motionSystem AFTER marking .is-ready so it skips its 1.05s GSAP veil
    // hold and runs hero reveal + idle scheduling right away without blocking boot.
    motionSystem?.completePreloader?.();
  };

  // Never let the preloader hang indefinitely even if a slow device stalls WebGL init
  preloaderSafetyTimer = window.setTimeout(() => {
    preloaderSafetyTimer = null;
    if (!disposed && !preloaderCompleted) {
      completePreloader();
    }
  }, 3500);

  const isReducedMotionActive = (): boolean =>
    prefersReducedMotion || Boolean(reducedMotionQuery?.matches);

  let cachedNavChapterLinks: HTMLElement[] | null = null;
  let lastSyncedNavChapter: ScrollChapter | null = null;

  const getNavChapterLinks = (): HTMLElement[] => {
    if (typeof document === "undefined") return [];
    if (cachedNavChapterLinks && cachedNavChapterLinks.length > 0) {
      let allConnected = true;
      for (let i = 0; i < cachedNavChapterLinks.length; i += 1) {
        if (!cachedNavChapterLinks[i].isConnected) {
          allConnected = false;
          break;
        }
      }
      if (allConnected) {
        return cachedNavChapterLinks;
      }
    }
    cachedNavChapterLinks = Array.from(
      document.querySelectorAll<HTMLElement>(NAV_CHAPTER_LINK_SELECTOR),
    );
    return cachedNavChapterLinks;
  };

  // Keep aria-current="true" and .is-active synced cleanly across desktop .chapter-nav
  // and mobile .mobile-nav-links without redundant attribute writes on hot paths.
  const syncNavAriaCurrent = (chapter: ScrollChapter): void => {
    if (disposed) return;
    const links = getNavChapterLinks();
    if (links.length === 0) return;
    lastSyncedNavChapter = chapter;
    for (let i = 0; i < links.length; i += 1) {
      const link = links[i];
      const isCurrent = link.dataset.chapter === chapter;
      if (link.classList.contains("is-active") !== isCurrent) {
        link.classList.toggle("is-active", isCurrent);
      }
      const hasCurrent = link.getAttribute("aria-current") === "true";
      if (isCurrent && !hasCurrent) {
        link.setAttribute("aria-current", "true");
      } else if (!isCurrent && link.hasAttribute("aria-current")) {
        link.removeAttribute("aria-current");
      }
    }
  };

  const applyHeaderHidden = (hidden: boolean, instant = false) => {
    if (!hudTopEl) return;
    const isMobileViewport = bounds.isMobileViewport;
    const reduced = isReducedMotionActive();
    const effectiveHidden = hidden && !isMobileViewport && !reduced;
    // Reconcile cached state with DOM in case uiChrome.ts toggled #hud-top over #build-log/#site-footer.
    const domHidden =
      hudTopEl.dataset.hidden === "true" ||
      hudTopEl.classList.contains("is-header-hidden");
    if (domHidden !== headerHidden) {
      headerHidden = domHidden;
    }
    if (headerHidden === effectiveHidden) {
      // Ensure mobile & reduced-motion viewports never retain stale hidden attributes or inline transforms,
      // while avoiding redundant gsap.set / getComputedStyle work on every scroll tick once already clean.
      if (
        !effectiveHidden &&
        (isMobileViewport || reduced) &&
        (hudTopEl.dataset.hidden === "true" ||
          hudTopEl.classList.contains("is-header-hidden") ||
          hudTopEl.classList.contains("is-hidden-nav") ||
          hudTopEl.classList.contains("is-nav-hidden") ||
          hudTopEl.style.transform !== "")
      ) {
        hudTopEl.dataset.hidden = "false";
        hudTopEl.classList.remove(
          "is-header-hidden",
          "is-hidden-nav",
          "is-nav-hidden",
        );
        gsap.killTweensOf(hudTopEl);
        gsap.set(hudTopEl, { clearProps: "transform" });
        headerTweenEndMs = 0;
      }
      return;
    }
    headerHidden = effectiveHidden;
    const toggleAtMs = nowMs();
    lastHeaderToggleMs = toggleAtMs;
    hudTopEl.dataset.hidden = effectiveHidden ? "true" : "false";
    hudTopEl.classList.toggle("is-header-hidden", effectiveHidden);
    hudTopEl.classList.toggle("is-hidden-nav", effectiveHidden);
    hudTopEl.classList.toggle("is-nav-hidden", effectiveHidden);

    if (instant || reduced || isMobileViewport) {
      gsap.killTweensOf(hudTopEl);
      headerTweenEndMs = 0;
      if (effectiveHidden) {
        gsap.set(hudTopEl, { yPercent: -108 });
      } else {
        gsap.set(hudTopEl, { yPercent: 0, clearProps: "transform" });
      }
      return;
    }

    const durationSec = effectiveHidden
      ? HEADER_HIDE_TWEEN_SEC
      : HEADER_REVEAL_TWEEN_SEC;
    headerTweenEndMs = toggleAtMs + durationSec * 1000;
    gsap.to(hudTopEl, {
      yPercent: effectiveHidden ? -108 : 0,
      duration: durationSec,
      ease: effectiveHidden ? "power3.out" : "expo.out",
      overwrite: "auto",
      onComplete: () => {
        if (!headerHidden && !disposed && hudTopEl) {
          gsap.set(hudTopEl, { clearProps: "transform" });
        }
      },
    });
  };

  /**
   * Synchronously reconciles `#hud-top` after `motionSystem.ts`'s `handleScrollMetrics`
   * runs on the same scroll tick, preventing `motionSystem`'s un-hysteretic 6px/10px
   * hide/reveal or 40px scrolled check from fighting `motionBridge`'s hysteresis or
   * causing mid-transition flicker before the browser paints.
   */
  const reconcileHudTopAfterMotionSystem = (): void => {
    if (disposed || !hudTopEl) return;

    const wantScrolledStr = headerScrolled ? "true" : "false";
    if (hudTopEl.dataset.scrolled !== wantScrolledStr) {
      hudTopEl.classList.toggle("is-scrolled", headerScrolled);
      hudTopEl.dataset.scrolled = wantScrolledStr;
    }

    const wantHidden =
      headerHidden && !bounds.isMobileViewport && !isReducedMotionActive();
    const domHidden =
      hudTopEl.dataset.hidden === "true" ||
      hudTopEl.classList.contains("is-header-hidden");

    if (domHidden === wantHidden) return;

    hudTopEl.dataset.hidden = wantHidden ? "true" : "false";
    hudTopEl.classList.toggle("is-header-hidden", wantHidden);
    hudTopEl.classList.toggle("is-hidden-nav", wantHidden);
    hudTopEl.classList.toggle("is-nav-hidden", wantHidden);

    const remainingMs = headerTweenEndMs - nowMs();
    if (wantHidden) {
      if (remainingMs > 32) {
        gsap.to(hudTopEl, {
          yPercent: -108,
          duration: remainingMs / 1000,
          ease: "power3.out",
          overwrite: "auto",
        });
      } else {
        gsap.killTweensOf(hudTopEl);
        gsap.set(hudTopEl, { yPercent: -108 });
      }
    } else if (
      bounds.isMobileViewport ||
      isReducedMotionActive() ||
      remainingMs <= 32
    ) {
      gsap.killTweensOf(hudTopEl);
      gsap.set(hudTopEl, { yPercent: 0, clearProps: "transform" });
    } else {
      gsap.to(hudTopEl, {
        yPercent: 0,
        duration: remainingMs / 1000,
        ease: "expo.out",
        overwrite: "auto",
        onComplete: () => {
          if (!headerHidden && !disposed && hudTopEl) {
            gsap.set(hudTopEl, { clearProps: "transform" });
          }
        },
      });
    }
  };

  // Pure cached threshold check — zero DOM queries or layout reads on scroll ticks.
  const computeStageOccludedByFlow = (scrollY: number): boolean => {
    if (!bounds.hasFlowBelowStage || bounds.stageOcclusionY <= 0) return false;
    // #stage-sticky is position:fixed (100dvh); once #build-log/#site-footer top
    // reaches <= 0 (scrollY >= stageOcclusionY), the opaque flow content covers it.
    return scrollY >= bounds.stageOcclusionY;
  };

  const updateEffectiveStageVisibility = () => {
    const tabVisible = document.visibilityState === "visible";
    const blocking = isBlockingOverlayOpen();
    if ((blocking || isHeaderLockedOpen()) && headerHidden) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      applyHeaderHidden(false);
    }
    if (blocking && lastForwardedSequentialPartId !== null) {
      cancelPendingSequentialPartSync();
      emitSequentialPartCallbacks(null, null);
    }
    const nextVisible =
      stageIntersecting && !stageOccludedByFlow && tabVisible && !blocking;
    if (nextVisible === effectiveStageVisible) return;
    effectiveStageVisible = nextVisible;
    onStageVisibilityChange(nextVisible);
  };

  let stageObserver: IntersectionObserver | null = null;
  if (stageEl && typeof IntersectionObserver !== "undefined") {
    stageObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        stageIntersecting = entry.isIntersecting || entry.intersectionRatio > 0;
        updateEffectiveStageVisibility();
      },
      { threshold: [0, 0.01] },
    );
    stageObserver.observe(stageEl);
  }

  const onVisibilityChange = () => {
    if (disposed) return;
    updateEffectiveStageVisibility();
    if (document.visibilityState === "visible") {
      // Keep single ticker free of lag-smoothing catch-up bursts after tab sleep
      gsap.ticker.lagSmoothing(0);
      if (ScrollTrigger.getAll().length > 0) {
        ScrollTrigger.update();
      }
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  // Pre-allocated debounced resize & ResizeObserver flush — zero closures allocated per event.
  const flushDebouncedBoundsRefresh = (): void => {
    resizeDebounceTimer = null;
    if (disposed) return;
    alignHowBuiltScrubTrigger();
    if (bounds.isMobileViewport) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      applyHeaderHidden(false, true);
      cancelPendingSequentialPartSync();
      if (lastForwardedSequentialPartId !== null) {
        emitSequentialPartCallbacks(null, null);
      }
    }
    const nextOccluded = computeStageOccludedByFlow(lenis.getScrollY());
    if (nextOccluded !== stageOccludedByFlow) {
      stageOccludedByFlow = nextOccluded;
      updateEffectiveStageVisibility();
    }
  };

  const scheduleDebouncedBoundsRefresh = (): void => {
    if (disposed) return;
    if (resizeDebounceTimer !== null) {
      window.clearTimeout(resizeDebounceTimer);
    }
    resizeDebounceTimer = window.setTimeout(
      flushDebouncedBoundsRefresh,
      RESIZE_DEBOUNCE_MS,
    );
  };

  const observedWidths = new WeakMap<Element, number>();
  const observedHeights = new WeakMap<Element, number>();

  const onBoundsResizeObserved = (entries: ResizeObserverEntry[]): void => {
    if (disposed) return;
    let changed = false;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const target = entry.target;
      const box = entry.borderBoxSize?.[0];
      const w = Math.round(box ? box.inlineSize : entry.contentRect.width);
      const h = Math.round(box ? box.blockSize : entry.contentRect.height);
      const prevW = observedWidths.get(target);
      const prevH = observedHeights.get(target);
      observedWidths.set(target, w);
      observedHeights.set(target, h);
      // Skip initial ResizeObserver delivery on mount so cold boot never triggers
      // a redundant 90ms delayed alignHowBuiltScrubTrigger / getBoundingClientRect spike.
      if (prevW === undefined || prevH === undefined) {
        continue;
      }
      if (Math.abs(w - prevW) >= 1 || Math.abs(h - prevH) >= 1) {
        changed = true;
      }
    }
    if (changed) {
      scheduleDebouncedBoundsRefresh();
    }
  };

  let boundsResizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    boundsResizeObserver = new ResizeObserver(onBoundsResizeObserved);
    if (spacerEl) boundsResizeObserver.observe(spacerEl);
    if (buildLogEl) boundsResizeObserver.observe(buildLogEl);
    if (siteFooterEl) boundsResizeObserver.observe(siteFooterEl);
  }

  const onWindowResize = (): void => {
    if (disposed) return;
    // Pin the 56px mobile header immediately upon crossing <= 960px without waiting for debounce.
    const nowMobile = window.innerWidth <= MOBILE_HEADER_PIN_MAX_WIDTH;
    if (nowMobile && !bounds.isMobileViewport) {
      bounds.isMobileViewport = true;
      accumScrollDelta = 0;
      accumScrollDir = 0;
      applyHeaderHidden(false, true);
      cancelPendingSequentialPartSync();
      if (lastForwardedSequentialPartId !== null) {
        emitSequentialPartCallbacks(null, null);
      }
    }
    scheduleDebouncedBoundsRefresh();
  };

  const onVisualViewportResize = (): void => {
    if (disposed) return;
    // Ignore pinch-zoom visualViewport events and spurious mobile initial-load
    // visualViewport resizes when layout viewport dimensions did not change.
    if (visualViewportRef && visualViewportRef.scale > 1.01) return;
    const nextW = Math.max(window.innerWidth, 1);
    const nextH = Math.max(window.innerHeight, 1);
    if (
      Math.abs(nextW - bounds.viewportW) < 1 &&
      Math.abs(nextH - bounds.viewportH) < 1
    ) {
      return;
    }
    onWindowResize();
  };

  window.addEventListener("resize", onWindowResize, { passive: true });
  visualViewportRef?.addEventListener("resize", onVisualViewportResize, {
    passive: true,
  });

  const onReducedMotionChange = (event: MediaQueryListEvent) => {
    if (disposed) return;
    prefersReducedMotion = event.matches;
    if (prefersReducedMotion) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      cancelPendingSequentialPartSync();
      applyHeaderHidden(false, true);
      if (!motionSystem && scrollCueEl) {
        scrollCueDismissed = true;
        scrollCueEl.classList.add("is-scrolled-past");
      }
      if (
        lastChapter === "how-built" &&
        !manualExplodeOverrideActive &&
        lastExplodeProgress < 0.5
      ) {
        onExplodeProgress?.(1, "reduced-motion");
      }
    }
    syncTriggersOrBounds("safe");
  };
  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", onReducedMotionChange);
    } else if (typeof reducedMotionQuery.addListener === "function") {
      reducedMotionQuery.addListener(onReducedMotionChange);
    }
  }

  // Honor calm initial reduced-motion state immediately on boot
  if (prefersReducedMotion && !motionSystem && scrollCueEl) {
    scrollCueDismissed = true;
    scrollCueEl.classList.add("is-scrolled-past");
  }

  const onHeaderFocusIn = () => {
    accumScrollDelta = 0;
    accumScrollDir = 0;
    applyHeaderHidden(false);
  };
  hudTopEl?.addEventListener("focusin", onHeaderFocusIn);

  // Header scroll glass, directional accumulated-travel hysteresis, and scroll cue fade
  const updateHeaderAndCueFromScroll = (
    progress: number,
    scrollY: number,
    velocity: number,
  ) => {
    const safeY = Number.isFinite(scrollY) ? Math.max(0, scrollY) : 0;
    const now = nowMs();

    // Scrolled glass hysteresis (40px show / 24px clear)
    const nextScrolled = headerScrolled
      ? safeY > HEADER_SCROLLED_CLEAR_PX || progress > 0.01
      : safeY >= HEADER_SCROLLED_SHOW_PX || progress > 0.015;
    if (nextScrolled !== headerScrolled) {
      headerScrolled = nextScrolled;
      hudTopEl?.classList.toggle("is-scrolled", nextScrolled);
      if (hudTopEl) {
        hudTopEl.dataset.scrolled = nextScrolled ? "true" : "false";
      }
    }

    // Fallback scroll cue visibility hysteresis (40px hide / 20px show) when motionSystem not yet mounted
    if (!motionSystem) {
      const nextDismissed = prefersReducedMotion
        ? true
        : scrollCueDismissed
          ? safeY > SCROLL_CUE_SHOW_PX
          : safeY >= SCROLL_CUE_HIDE_PX || progress >= 0.025;
      if (nextDismissed !== scrollCueDismissed) {
        scrollCueDismissed = nextDismissed;
        scrollCueEl?.classList.toggle("is-scrolled-past", nextDismissed);
      }
    }

    const deltaY = safeY - lastScrollY;
    lastScrollY = safeY;

    const isMobileViewport = bounds.isMobileViewport;
    const reduced = isReducedMotionActive();
    const pastHero =
      lastChapter !== "meet-pyro" &&
      (progress > HEADER_HIDE_MIN_PROGRESS || safeY > bounds.heroClearY);
    const focusInsideHeader = Boolean(
      hudTopEl && hudTopEl.contains(document.activeElement),
    );
    const lockedOpen =
      isMobileViewport ||
      reduced ||
      !pastHero ||
      isHeaderLockedOpen() ||
      isBlockingOverlayOpen() ||
      focusInsideHeader;

    if (lockedOpen) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      applyHeaderHidden(false, isMobileViewport || reduced);
      return;
    }

    // Reconcile if uiChrome.ts toggled #hud-top over #build-log / #site-footer so the two never fight.
    if (hudTopEl) {
      const domHidden =
        hudTopEl.dataset.hidden === "true" ||
        hudTopEl.classList.contains("is-header-hidden");
      if (domHidden !== headerHidden) {
        headerHidden = domHidden;
        accumScrollDelta = 0;
        accumScrollDir = 0;
        lastHeaderToggleMs = now;
        return;
      }
    }

    // Keep #hud-top calm during programmatic chapter/anchor jumps so ease-out
    // deceleration never flickers the header mid-flight.
    if (programmaticScrollQuietUntil > 0) {
      const arrivedAtProgrammaticTarget =
        programmaticTargetY !== null &&
        Math.abs(safeY - programmaticTargetY) <= 4 &&
        Math.abs(velocity) < 0.08;
      if (arrivedAtProgrammaticTarget || now >= programmaticScrollQuietUntil) {
        programmaticScrollQuietUntil = 0;
        programmaticTargetY = null;
      } else {
        accumScrollDelta = 0;
        accumScrollDir = 0;
        return;
      }
    }

    // Ignore sub-threshold floating-point Lenis settle drift
    if (Math.abs(deltaY) < HEADER_NOISE_DEADBAND_PX) return;

    const dir: -1 | 1 = deltaY > 0 ? 1 : -1;

    // Ignore tiny elastic trackpad rebound at the very bottom of the document (#site-footer)
    if (
      dir < 0 &&
      headerHidden &&
      bounds.docMaxScroll > 0 &&
      safeY >= bounds.docMaxScroll - 6 &&
      Math.abs(deltaY) < 40
    ) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      return;
    }

    // Enforce full transition cooldown without banking jitter during the animation
    // so rapid scroll direction reversals can never ping-pong #hud-top.
    const isFastJump = Math.abs(deltaY) >= HEADER_FAST_JUMP_PX;
    if (!isFastJump && now - lastHeaderToggleMs < HEADER_TOGGLE_COOLDOWN_MS) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      return;
    }

    if (dir !== accumScrollDir) {
      accumScrollDir = dir;
      accumScrollDelta = deltaY;
    } else {
      accumScrollDelta += deltaY;
    }

    if (
      !headerHidden &&
      (accumScrollDelta >= HEADER_HIDE_ACCUM_PX || deltaY >= HEADER_FAST_JUMP_PX)
    ) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      applyHeaderHidden(true);
    } else if (
      headerHidden &&
      (accumScrollDelta <= -HEADER_REVEAL_ACCUM_PX ||
        deltaY <= -HEADER_FAST_JUMP_PX)
    ) {
      accumScrollDelta = 0;
      accumScrollDir = 0;
      applyHeaderHidden(false);
    }
  };

  // Sync Lenis scroll events with hysteresis header controller (and ScrollTrigger during fallback)
  const unsubLenis = lenis.onScroll((rawProgress, scrollY, velocity) => {
    if (disposed) return;
    if (!boundsMeasuredFromDom && scrollY > 0) {
      ensureBoundsMeasured();
    }
    const stageProgress = getStageProgressFromScrollY(scrollY, rawProgress);
    const scrollChapter = resolveChapterFromStageProgress(stageProgress);

    // Immediately clear any lingering 3D hover/pin lock the moment continuous scrolling
    // crosses ANY chapter boundary (even before the next 3D frame calls notifyChapter).
    if (scrollChapter !== lastScrollObservedChapter) {
      const prevObserved = lastScrollObservedChapter;
      lastScrollObservedChapter = scrollChapter;
      if (prevObserved === "how-built" && scrollChapter !== "how-built") {
        manualExplodeOverrideActive = false;
        isPointerScrubbingSlider = false;
      }
      sequentialDismissSuppressed = false;
      lastClearedEdgeChapter = scrollChapter;
      handleCoordinatedClearHoverLock();
    }

    if (lastSyncedNavChapter !== scrollChapter) {
      syncNavAriaCurrent(scrollChapter);
    }
    if (hudTopEl && hudTopEl.dataset.chapter !== scrollChapter) {
      hudTopEl.dataset.chapter = scrollChapter;
    }
    const nextOccluded = computeStageOccludedByFlow(scrollY);
    if (nextOccluded !== stageOccludedByFlow) {
      stageOccludedByFlow = nextOccluded;
      if (nextOccluded) {
        // Leaving the 900vh 3D stage into #build-log / #site-footer: release any hover lock.
        handleCoordinatedClearHoverLock();
      }
      updateEffectiveStageVisibility();
    }
    // Keep sequential disassembly previews strictly decoupled from active user hover/pin locks.
    if (lastForwardedSequentialPartId !== null && isInspectingOrDismissed()) {
      cancelPendingSequentialPartSync();
      emitSequentialPartCallbacks(null, null);
    }
    // Keep motionSystem synced to an active manual explode slider override while scrolling
    // inside How It's Built so ScrollTrigger's scrub fallback never snaps the slider back.
    if (
      manualExplodeOverrideActive &&
      lastChapter === "how-built" &&
      motionSystem
    ) {
      motionSystem.syncExplodeFromScroll?.(manualExplodeValue, stageProgress);
    }
    if (tickerOwner === "fallback") {
      lastFallbackTickScrollY = scrollY;
      if (ScrollTrigger.getAll().length > 0) {
        ScrollTrigger.update();
      }
      scrollTriggerUpdatedThisTick = true;
    }
    updateHeaderAndCueFromScroll(stageProgress, scrollY, velocity);
  });

  // Always release any lingering component hover lock or callout on programmatic
  // Lenis scrollTo / anchor-link / hash jumps so nothing survives across sections.
  const unsubProgrammaticScroll =
    lenis.onProgrammaticScroll?.((targetY, hash) => {
      if (disposed) return;
      accumScrollDelta = 0;
      accumScrollDir = 0;
      programmaticTargetY = targetY;
      if (targetY <= HEADER_SCROLLED_CLEAR_PX) {
        programmaticScrollQuietUntil = 0;
        applyHeaderHidden(false, isReducedMotionActive());
      } else {
        programmaticScrollQuietUntil = nowMs() + PROGRAMMATIC_HEADER_QUIET_MS;
      }
      const targetChapter =
        (hash ? resolveChapterFromNavigationTarget(hash) : null) ??
        resolveChapterFromStageProgress(getStageProgressFromScrollY(targetY));
      if (lastSyncedNavChapter !== targetChapter) {
        syncNavAriaCurrent(targetChapter);
      }
      if (hudTopEl && hudTopEl.dataset.chapter !== targetChapter) {
        hudTopEl.dataset.chapter = targetChapter;
      }
      if (suppressNextProgrammaticClear) return;
      handleCoordinatedClearHoverLock();
    }) ?? null;

  // Immediately exit programmatic quiet mode when manual wheel/touch/keyboard cancels
  // an in-flight anchor or chapter jump so #hud-top responds without a 950ms dead zone.
  const unsubScrollInterrupt =
    lenis.onScrollInterrupt?.(() => {
      if (disposed) return;
      programmaticScrollQuietUntil = 0;
      programmaticTargetY = null;
    }) ?? null;

  // Fallback single GSAP ticker used ONLY before src/motion/motionSystem.ts takes over.
  // Once motionSystem initializes, this fallback ticker is removed BEFORE motionSystem binds
  // so exactly ONE gsap.ticker drives Lenis + ScrollTrigger + 3D rendering at all times.
  const onFallbackGsapTick = (timeSec: number) => {
    if (disposed || tickerOwner !== "fallback") return;
    if (document.visibilityState === "hidden") return;
    scrollTriggerUpdatedThisTick = false;
    lenis.raf(timeSec * 1000);
    // Avoid idle window.scrollY layout reads under reduced motion (where native scroll
    // events already drive unsubLenis & ScrollTrigger.update); in Lenis mode getScrollY()
    // reads the cached lenis.scroll number with zero DOM layout access.
    if (!scrollTriggerUpdatedThisTick && !prefersReducedMotion) {
      const currentY = lenis.getScrollY();
      if (currentY !== lastFallbackTickScrollY) {
        lastFallbackTickScrollY = currentY;
        if (ScrollTrigger.getAll().length > 0) {
          ScrollTrigger.update();
        }
      }
    }
    onTick(timeSec, effectiveStageVisible);
  };

  const attachFallbackTicker = () => {
    if (disposed || tickerOwner !== "none") return;
    lenis.setExternallyDriven(true);
    gsap.ticker.lagSmoothing(0);
    gsap.ticker.add(onFallbackGsapTick);
    tickerOwner = "fallback";
  };

  const detachFallbackTicker = () => {
    if (tickerOwner !== "fallback") return;
    gsap.ticker.remove(onFallbackGsapTick);
    tickerOwner = "none";
  };

  attachFallbackTicker();

  // Bind src/motion/motionSystem.ts cleanly when present
  const loaderEntries = Object.values(motionSystemLoaders);
  if (loaderEntries.length > 0) {
    void loaderEntries[0]()
      .then((mod) => {
        if (disposed || typeof mod?.initMotionSystem !== "function") return;

        // Hand off single-ticker ownership cleanly BEFORE initMotionSystem attaches its ticker
        detachFallbackTicker();
        lenis.setExternallyDriven(true);
        gsap.ticker.lagSmoothing(0);

        const onMotionSystemClearHoverLock = (): void => {
          if (suppressNextMotionSystemClear) return;
          handleCoordinatedClearHoverLock();
        };

        const motionOpts: Record<string, unknown> = {
          lenis: bridgedLenisForMotion,
          onRenderFrame: (timeSec: number) => {
            if (disposed) return;
            onTick(timeSec, effectiveStageVisible);
          },
          onHeroDollyStart,
          onIntroComplete,
          onPhoneConsoleReveal,
          onClearHoverLock: onMotionSystemClearHoverLock,
          // Mirror motionBridge's authoritative visibility state so motionSystem never
          // prematurely hides while visible (returns true -> no-op) and never triggers
          // needsMobileRecovery to un-hide #hud-top right after motionBridge hides it.
          isOverlayOpen: () => !headerHidden,
          isUserInspectingPart: isInspectingOrDismissed,
        };

        if (onExplodeProgress) {
          motionOpts.onExplodeProgress = onExplodeProgress;
        }
        // Single coordinated receiver prevents motionSystem's dual-emit from
        // invoking main.ts twice synchronously or clobbering GSAP's cross-fade.
        if (onDisassemblyPartFocus || onSequentialPartReveal) {
          motionOpts.onSequentialPartReveal =
            handleCoordinatedSequentialPartReveal;
        }
        if (onDataFlowDraw) {
          motionOpts.onDataFlowDraw = onDataFlowDraw;
        }
        if (onKitchenBlendChange) {
          motionOpts.onKitchenBlendChange = onKitchenBlendChange;
        }
        if (onThemeChange) {
          motionOpts.onThemeChange = onThemeChange;
        }

        let handle: MotionSystemHandle;
        try {
          handle = mod.initMotionSystem(motionOpts);
        } catch {
          attachFallbackTicker();
          return;
        }

        if (disposed) {
          handle?.destroy?.();
          return;
        }
        motionSystem = handle;
        tickerOwner = "motionSystem";
        lenis.setExternallyDriven(true);
        gsap.ticker.lagSmoothing(0);

        // Claim Chapter 3 sequential part-card ownership cleanly once motionSystem
        // mounts so main.ts's un-animated handleFrame fallback stops competing with GSAP.
        onDisassemblyPartFocus?.(null);

        // Immediately align how-built-scrub ScrollTrigger and sync motionSystem's
        // initial scroll/kitchen-blend state to the exact 900vh stage ratio (crucial
        // for deep-links like #in-action or #why-pyro and mid-page reloads), while
        // skipping redundant layout reads during cold Hero boot before triggers mount.
        const currentY = lenis.getScrollY();
        if (
          ScrollTrigger.getAll().length > 0 ||
          currentY > 40 ||
          !isColdHeroBoot
        ) {
          syncTriggersOrBounds(currentY <= 40 ? "safe" : "sync");
        }
        if (
          currentY > 0 ||
          lastChapter !== "meet-pyro" ||
          headerScrolled ||
          headerHidden
        ) {
          motionSystemScrollCb?.(
            getStageProgressFromScrollY(currentY),
            currentY,
            lenis.getVelocity(),
          );
          reconcileHudTopAfterMotionSystem();
        }

        if (preloaderCompleted) {
          motionSystem.completePreloader?.();
        } else if (lastBootPct > 0) {
          motionSystem.setBootProgress?.(lastBootPct, lastBootLabel);
        }
        motionSystem.notifyChapter?.(lastChapter);
      })
      .catch(() => {
        // Restore fallback single-ticker cleanly if motionSystem failed to load
        if (!disposed && !motionSystem) {
          attachFallbackTicker();
        }
      });
  }

  // Initial milestone once DOM & fonts are ready
  setBootProgress(15, "Loading styles and fonts");
  document.fonts?.ready.then(() => {
    if (disposed) return;
    if (!preloaderCompleted && lastBootPct < 28) {
      setBootProgress(28, "Fonts ready");
    }
    // Skip forced layout during cold Hero boot at scrollY <= 40 before ScrollTriggers mount;
    // genuine height shifts are detected cleanly by boundsResizeObserver.
    if (
      ScrollTrigger.getAll().length > 0 ||
      lenis.getScrollY() > 40 ||
      !isColdHeroBoot
    ) {
      syncTriggersOrBounds("safe");
    }
  });

  return {
    setBootProgress,
    completePreloader,
    notifyChapter(id: ScrollChapter) {
      const prevChapter = lastChapter;
      lastChapter = id;
      lastScrollObservedChapter = id;
      const theme: BridgeTheme =
        id === "meet-pyro" ? "hero" : id === "in-action" ? "kitchen" : "studio";
      if (stageEl) {
        stageEl.dataset.theme = theme;
      }
      if (hudTopEl) {
        hudTopEl.dataset.theme = theme;
        hudTopEl.dataset.chapter = id;
      }
      if (lastSyncedNavChapter !== id) {
        syncNavAriaCurrent(id);
      }
      if (id === "meet-pyro") {
        accumScrollDelta = 0;
        accumScrollDir = 0;
        applyHeaderHidden(false);
      }
      const alreadyClearedOnScrollEdge = lastClearedEdgeChapter === id;
      lastClearedEdgeChapter = null;
      if (prevChapter !== id) {
        if (prevChapter === "how-built" && id !== "how-built") {
          manualExplodeOverrideActive = false;
          isPointerScrubbingSlider = false;
        }
        sequentialDismissSuppressed = false;
        // Always notify onClearHoverLock on chapter transitions (whether or not
        // motionSystem is mounted or already synced) so no forcedHoverId survives.
        if (!alreadyClearedOnScrollEdge) {
          handleCoordinatedClearHoverLock();
        }
      }
      if (
        id === "how-built" &&
        isReducedMotionActive() &&
        !manualExplodeOverrideActive &&
        lastExplodeProgress < 0.5 &&
        !motionSystem
      ) {
        onExplodeProgress?.(1, "reduced-motion");
      }
      if (motionSystem?.notifyChapter) {
        suppressNextMotionSystemClear = prevChapter !== id;
        try {
          motionSystem.notifyChapter(id);
        } finally {
          suppressNextMotionSystemClear = false;
        }
      }
    },
    notifyInActionEntered(opts?: { immediate?: boolean }) {
      motionSystem?.notifyInActionEntered?.(
        isReducedMotionActive() ? IMMEDIATE_IN_ACTION_OPTS : opts,
      );
    },
    scrollToSection(
      target: ScrollChapter | string | HTMLElement | number,
      scrollOpts?: LenisScrollToOptions,
    ) {
      if (disposed) return;
      ensureBoundsMeasured();
      const reduced = isReducedMotionActive();
      const effectiveOpts: LenisScrollToOptions | undefined = reduced
        ? scrollOpts
          ? { ...scrollOpts, immediate: true, duration: 0 }
          : REDUCED_MOTION_SCROLL_OPTS
        : scrollOpts;
      const targetChapter = resolveChapterFromNavigationTarget(target);
      if (targetChapter) {
        syncNavAriaCurrent(targetChapter);
        if (targetChapter === "meet-pyro") {
          programmaticScrollQuietUntil = 0;
          applyHeaderHidden(false, reduced);
        } else {
          programmaticScrollQuietUntil = nowMs() + PROGRAMMATIC_HEADER_QUIET_MS;
        }
      } else {
        programmaticScrollQuietUntil = nowMs() + PROGRAMMATIC_HEADER_QUIET_MS;
      }
      accumScrollDelta = 0;
      accumScrollDir = 0;
      manualExplodeOverrideActive = false;
      isPointerScrubbingSlider = false;
      sequentialDismissSuppressed = false;
      handleCoordinatedClearHoverLock();
      suppressNextProgrammaticClear = true;
      try {
        lenis.scrollTo(target, effectiveOpts);
      } finally {
        suppressNextProgrammaticClear = false;
      }
      if (effectiveOpts?.immediate || effectiveOpts?.duration === 0) {
        programmaticScrollQuietUntil = 0;
        programmaticTargetY = null;
        ScrollTrigger.update();
      }
    },
    syncExplodeFromScroll(progress: number, scrollRatio?: number) {
      const clampedExplode = clamp01(progress);
      if (lastForwardedSequentialPartId !== null && isInspectingOrDismissed()) {
        cancelPendingSequentialPartSync();
        emitSequentialPartCallbacks(null, null);
      }
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      if (
        manualExplodeOverrideActive &&
        !isPointerScrubbingSlider &&
        document.activeElement !== explodeScrubberEl &&
        now - manualExplodeSetAtMs >= MANUAL_SLIDER_SETTLE_GRACE_MS &&
        Math.abs(clampedExplode - manualExplodeValue) >
          MANUAL_SLIDER_SYNC_EPSILON
      ) {
        // Upstream (main.ts / guided tour / stepper) released the manual override
        manualExplodeOverrideActive = false;
      }
      const effectiveExplode =
        manualExplodeOverrideActive && lastChapter === "how-built"
          ? manualExplodeValue
          : clampedExplode;
      lastExplodeProgress = effectiveExplode;
      if (
        sequentialDismissSuppressed &&
        Math.abs(effectiveExplode - dismissedAtExplodeProgress) >=
          DISMISS_RESCRUB_THRESHOLD &&
        !isUserInspectingPart?.() &&
        !isBlockingOverlayOpen()
      ) {
        sequentialDismissSuppressed = false;
      }
      const effectiveScrollRatio =
        typeof scrollRatio === "number" && Number.isFinite(scrollRatio)
          ? clamp01(scrollRatio)
          : getStageProgressFromScrollY(lenis.getScrollY());
      motionSystem?.syncExplodeFromScroll?.(
        effectiveExplode,
        effectiveScrollRatio,
      );
    },
    refresh() {
      lenis.resize();
      if (motionSystem?.refresh) {
        // motionSystem.refresh() invokes ScrollTrigger.refresh(), which triggers
        // our refreshInit listener (alignHowBuiltScrubTrigger) once with zero double reads.
        motionSystem.refresh();
      } else {
        syncTriggersOrBounds("sync");
      }
      const currentY = lenis.getScrollY();
      const nextOccluded = computeStageOccludedByFlow(currentY);
      if (nextOccluded !== stageOccludedByFlow) {
        stageOccludedByFlow = nextOccluded;
        updateEffectiveStageVisibility();
      }
      motionSystemScrollCb?.(
        getStageProgressFromScrollY(currentY),
        currentY,
        lenis.getVelocity(),
      );
      reconcileHudTopAfterMotionSystem();
    },
    refreshStageVisibility: updateEffectiveStageVisibility,
    isStageVisible: () => effectiveStageVisible,
    destroy() {
      if (disposed) return;
      disposed = true;
      cancelPendingDebouncedResize();
      cancelPendingSequentialPartSync();
      lastForwardedSequentialPartId = null;
      cachedNavChapterLinks = null;
      lastSyncedNavChapter = null;
      motionSystemScrollCb = null;
      programmaticScrollQuietUntil = 0;
      programmaticTargetY = null;
      headerTweenEndMs = 0;
      ScrollTrigger.removeEventListener(
        "refreshInit",
        alignHowBuiltScrubTrigger,
      );
      boundsResizeObserver?.disconnect();
      boundsResizeObserver = null;
      if (explodeScrubberEl) {
        explodeScrubberEl.removeEventListener(
          "pointerdown",
          onExplodeSliderPointerDown,
        );
        explodeScrubberEl.removeEventListener(
          "pointerup",
          onExplodeSliderPointerEnd,
        );
        explodeScrubberEl.removeEventListener(
          "pointercancel",
          onExplodeSliderPointerEnd,
        );
        explodeScrubberEl.removeEventListener("blur", onExplodeSliderPointerEnd);
        explodeScrubberEl.removeEventListener(
          "change",
          onExplodeSliderPointerEnd,
        );
        explodeScrubberEl.removeEventListener("input", onExplodeSliderInput);
      }
      buildStepperEl?.removeEventListener("click", onBuildStepperClick);
      if (preloaderSafetyTimer !== null) {
        window.clearTimeout(preloaderSafetyTimer);
        preloaderSafetyTimer = null;
      }
      if (tickerOwner === "fallback") {
        detachFallbackTicker();
        gsap.ticker.lagSmoothing(500, 33);
      }
      motionSystem?.destroy?.();
      motionSystem = null;
      tickerOwner = "none";
      if (hudTopEl) {
        hudTopEl.removeEventListener("focusin", onHeaderFocusIn);
        gsap.killTweensOf(hudTopEl);
        gsap.set(hudTopEl, { clearProps: "transform" });
        hudTopEl.style.transition = initialHudTransition;
        hudTopEl.classList.remove(
          "is-header-hidden",
          "is-hidden-nav",
          "is-nav-hidden",
        );
        delete hudTopEl.dataset.hidden;
      }
      unsubLenis();
      unsubProgrammaticScroll?.();
      unsubScrollInterrupt?.();
      stageObserver?.disconnect();
      stageObserver = null;
      document.removeEventListener("click", onDocumentDismissClick, {
        capture: true,
      });
      document.removeEventListener("keydown", onDocumentDismissKeydown);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("resize", onWindowResize);
      visualViewportRef?.removeEventListener("resize", onVisualViewportResize);
      if (reducedMotionQuery) {
        if (typeof reducedMotionQuery.removeEventListener === "function") {
          reducedMotionQuery.removeEventListener(
            "change",
            onReducedMotionChange,
          );
        } else if (typeof reducedMotionQuery.removeListener === "function") {
          reducedMotionQuery.removeListener(onReducedMotionChange);
        }
      }
    },
  };
}
