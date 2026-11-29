import Lenis, { type VirtualScrollData } from "lenis";

export interface LenisScrollToOptions {
  immediate?: boolean;
  duration?: number;
  offset?: number;
}

export interface LenisControllerOptions {
  /**
   * When true, disables the internal requestAnimationFrame loop from creation;
   * callers drive updates via `raf(timeMs)` (for example from `gsap.ticker`).
   */
  externallyDriven?: boolean;
}

export type LenisScrollCallback = (
  progress: number,
  scrollY: number,
  velocity: number,
) => void;

export type LenisProgrammaticScrollCallback = (
  targetY: number,
  hash?: string,
) => void;

export type LenisScrollInterruptCallback = () => void;

export interface LenisController {
  raf(timeMs: number): void;
  setExternallyDriven(enabled: boolean): void;
  isExternallyDriven(): boolean;
  getProgress(): number;
  getStageProgress(): number;
  getDocumentProgress(): number;
  getStageMaxScroll(): number;
  getDocumentMaxScroll(): number;
  getScrollY(): number;
  getVelocity(): number;
  scrollTo(
    target: number | string | HTMLElement,
    options?: LenisScrollToOptions,
  ): void;
  stop(): void;
  start(): void;
  resize(): void;
  onScroll(cb: LenisScrollCallback): () => void;
  onProgrammaticScroll?(cb: LenisProgrammaticScrollCallback): () => void;
  onScrollInterrupt?(cb: LenisScrollInterruptCallback): () => void;
  dispose(): void;
}

// Tuned for frame-rate-independent damping across 60Hz/120Hz/144Hz displays on the
// 1650vh showcase:
// - Mouse wheel: silky, weighted studio glide (lerp 0.095, wheelMultiplier 0.82)
//   with soft delta clamping so fast flicks never blast past Reassemble -> Pan Fire -> 180° Swing
// - Precision touchpad / trackpad / high-res smooth wheel: composed tracking
//   (lerp 0.20) so OS ballistic inertia stays crisp without double-damping
const LENIS_CONFIG = {
  lerp: 0.095,
  trackpadLerp: 0.20,
  smoothWheel: true,
  syncTouch: false,
  wheelMultiplier: 0.82,
  touchMultiplier: 1.35,
  firefoxLineBoost: 1.45,
  maxWheelDeltaPx: 200,
  trackpadMaxDeltaPx: 48,
  trackpadWindowMs: 180,
  trackpadRapidCadenceMs: 24,
  directionReverseBrakePx: 8,
  canvasOrbitAxisRatio: 1.35,
  canvasOrbitMinDeltaPx: 8,
} as const;

const DEFAULT_STAGE_VIEWPORT_TRAVEL = 15.5;
const ANCHOR_SCROLL_DURATION_SEC = 0.92;
const ANCHOR_SCROLL_MIN_DURATION_SEC = 0.38;
const ANCHOR_DURATION_REF_PX = 3600;
// Smoothly bound frame deltas:
// - Normal 20–240Hz cadence passes through cleanly up to MAX_RAF_DELTA_MS (50ms,
//   matching motionSystem.ts MAX_TICK_DELTA_MS so smooth scrolls never double-clamp).
// - Genuine background tab return, window occlusion, or OS suspend (> BACKGROUND_WAKE_GAP_MS)
//   clamps to a single nominal 60fps step so scroll inertia never lurches on wake.
const NOMINAL_FRAME_MS = 1000 / 60;
const MAX_RAF_DELTA_MS = 50;
const BACKGROUND_WAKE_GAP_MS = 500;
const FIXED_HEADER_EXTRA_GAP_PX = 20;
const RESIZE_DEBOUNCE_MS = 90;
const FLOW_ANCHOR_SETTLE_MS = 480;
const FLOW_ANCHOR_TOLERANCE_PX = 64;

// Canonical 1650vh sticky-stage chapter targets & bands matching main.ts & motionSystem.ts
const CHAPTER_HASH_TARGETS: Readonly<
  Record<string, { ratio: number; min: number; max: number }>
> = {
  "meet-pyro": { ratio: 0.0, min: 0.0, max: 0.08 },
  "hero-stage": { ratio: 0.0, min: 0.0, max: 0.08 },
  "what-is-pyro": { ratio: 0.11, min: 0.08, max: 0.17 },
  "what-stage": { ratio: 0.11, min: 0.08, max: 0.17 },
  "how-built": { ratio: 0.23, min: 0.17, max: 0.62 },
  "build-stage": { ratio: 0.23, min: 0.17, max: 0.62 },
  hardware: { ratio: 0.23, min: 0.17, max: 0.62 },
  "in-action": { ratio: 0.69, min: 0.62, max: 0.91 },
  "action-stage": { ratio: 0.69, min: 0.62, max: 0.91 },
  "ai-vision": { ratio: 0.69, min: 0.62, max: 0.91 },
  "talk-to-pyro": { ratio: 0.69, min: 0.62, max: 0.91 },
  "why-pyro": { ratio: 0.95, min: 0.91, max: 1.0 },
  "why-stage": { ratio: 0.95, min: 0.91, max: 1.0 },
};

// Monotonic C2 power3.out curve (SPEC §4.2): exact 0 -> 1 endpoints, controlled
// departure slope (no frame-1 camera whip), and zero-velocity / zero-overshoot settle.
export const STUDIO_SCROLL_EASING = (t: number): number => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const inv = 1 - t;
  return 1 - inv * inv * inv;
};

// Surfaces that must NEVER trap wheel or touch scroll (SPEC §1.1 & §6)
const NEVER_PREVENT_SELECTOR =
  ".what-editorial, .why-showcase, #canvas-mount, #canvas-mount canvas";
const NEVER_PREVENT_ANCESTOR_SELECTOR =
  ".what-editorial, .why-showcase, #canvas-mount";
const STAGE_SECTION_SELECTOR =
  "#hero-stage, #what-stage, #build-stage, #action-stage, #why-stage";
const KEYBOARD_SCROLL_KEYS = new Set([
  "PageUp",
  "PageDown",
  "Home",
  "End",
  "ArrowUp",
  "ArrowDown",
  " ",
  "Spacebar",
]);
const KEYBOARD_SCROLL_SYNC_WINDOW_MS = 320;
const INTERACTIVE_SPACE_SELECTOR =
  'button, a[href], summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]';
const ARROW_WIDGET_SELECTOR =
  '#canvas-mount, [role="slider"], [role="listbox"], [role="menu"], [role="menubar"], [role="tablist"], [role="radiogroup"], [role="combobox"], [role="tree"]';

const ALWAYS_PREVENT_SELECTOR = [
  "[data-lenis-prevent]",
  "#spec-drawer",
  "#command-panel.is-open",
  "#command-panel.is-visible",
  "#media-modal",
  "#shortcuts-modal",
  "#mobile-nav-sheet",
  '[role="dialog"]',
  '[aria-modal="true"]',
].join(", ");

const CONDITIONAL_SCROLLABLE_PREVENT_SELECTOR = [
  ".spec-drawer-body",
  ".phone-body",
  "#cmd-messages",
  ".phone-details-content",
  ".supervisor-tools",
  ".cmd-quick-drawer",
  ".data-flow-steps",
  ".vision-card",
  ".story-panel",
].join(", ");

const SCROLLABLE_OVERFLOW_VALUES = new Set(["auto", "scroll", "overlay"]);
const NATIVE_VELOCITY_SETTLE_MS = 140;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function getSafeWindowScrollY(): number {
  return Number.isFinite(window.scrollY) ? Math.max(0, window.scrollY) : 0;
}

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" && document.visibilityState === "hidden"
  );
}

function getNativeMaxScroll(viewportH = Math.max(window.innerHeight, 1)): number {
  const docEl = document.documentElement;
  const body = document.body;
  const scrollHeight = Math.max(
    docEl?.scrollHeight ?? 0,
    body?.scrollHeight ?? 0,
  );
  return Math.max(scrollHeight - viewportH, 0);
}

/**
 * Computes the exact pixel travel of the 900vh sticky 3D stage (ending right
 * where in-flow `#build-log` / `#site-footer` enters the viewport), matching
 * `main.ts`'s `stageMaxScroll` formula across all viewports.
 * Called ONLY during resize/observer/anchor refreshes — never on active scroll ticks.
 */
function computeStageMaxScroll(
  docMaxScroll: number,
  viewportH = Math.max(window.innerHeight, 1),
  buildLogEl: HTMLElement | null = document.getElementById("build-log") ??
    document.getElementById("site-footer"),
  spacerEl: HTMLElement | null = document.querySelector<HTMLElement>(
    ".scroll-spacer",
  ),
): number {
  if (!Number.isFinite(docMaxScroll) || docMaxScroll <= 0) return 0;
  const scrollY = getSafeWindowScrollY();

  if (buildLogEl) {
    const stageEndTop = Math.round(
      buildLogEl.getBoundingClientRect().top + scrollY,
    );
    if (stageEndTop > viewportH) {
      return Math.max(
        Math.min(stageEndTop - viewportH, docMaxScroll),
        Math.min(viewportH, docMaxScroll),
        1,
      );
    }
  }

  if (spacerEl) {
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

function computeProgress(scrollY: number, limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return 0;
  return clamp01(scrollY / limit);
}

function softClampDelta(delta: number, knee: number): number {
  const abs = Math.abs(delta);
  if (abs <= knee) return delta;
  const compressed = knee + Math.min(knee * 0.3, (abs - knee) * 0.22);
  return Math.sign(delta) * compressed;
}

function isVerticallyScrollable(node: HTMLElement): boolean {
  if (node.scrollHeight <= node.clientHeight + 1) return false;
  const { overflowY } = window.getComputedStyle(node);
  return SCROLLABLE_OVERFLOW_VALUES.has(overflowY);
}

function shouldPreventLenis(node: HTMLElement): boolean {
  if (
    node.matches(NEVER_PREVENT_SELECTOR) ||
    node.closest(NEVER_PREVENT_ANCESTOR_SELECTOR) !== null
  ) {
    return false;
  }
  if (node.matches(ALWAYS_PREVENT_SELECTOR)) {
    return true;
  }
  if (node.matches(CONDITIONAL_SCROLLABLE_PREVENT_SELECTOR)) {
    return isVerticallyScrollable(node);
  }
  return false;
}

function getFixedHeaderOffsetPx(
  hudEl: HTMLElement | null = document.getElementById("hud-top"),
): number {
  if (!hudEl) return 0;
  const style = window.getComputedStyle(hudEl);
  if (style.display === "none" || style.visibility === "hidden") return 0;
  if (style.position !== "fixed" && style.position !== "sticky") return 0;
  const rect = hudEl.getBoundingClientRect();
  const height = Math.max(hudEl.offsetHeight, rect.height);
  return height > 0 ? Math.ceil(height) : 0;
}

function isCanvasTouchTarget(target: EventTarget | null): boolean {
  if (target instanceof Element) {
    return Boolean(target.closest("#canvas-mount, canvas"));
  }
  if (target instanceof Node && target.parentElement) {
    return Boolean(target.parentElement.closest("#canvas-mount, canvas"));
  }
  return false;
}

function isEditableOrNestedScrollKeyTarget(
  target: EventTarget | null,
  key: string,
): boolean {
  const el =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : document.activeElement;
  if (!el) return false;
  if (el instanceof HTMLElement) {
    const tag = el.tagName;
    if (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      el.isContentEditable
    ) {
      return true;
    }
  }
  if (el.closest(ALWAYS_PREVENT_SELECTOR)) {
    return true;
  }
  if (
    (key === " " || key === "Spacebar") &&
    el.closest(INTERACTIVE_SPACE_SELECTOR)
  ) {
    return true;
  }
  if (
    (key === "ArrowUp" || key === "ArrowDown") &&
    el.closest(ARROW_WIDGET_SELECTOR)
  ) {
    return true;
  }
  const nestedScrollable = el.closest<HTMLElement>(
    CONDITIONAL_SCROLLABLE_PREVENT_SELECTOR,
  );
  if (nestedScrollable && isVerticallyScrollable(nestedScrollable)) {
    return true;
  }
  return false;
}

function safeDecodeHashId(hash: string): string {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function createLenisController(
  _options: LenisControllerOptions = {},
): LenisController {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      raf() {},
      setExternallyDriven() {},
      isExternallyDriven() {
        return true;
      },
      getProgress() {
        return 0;
      },
      getStageProgress() {
        return 0;
      },
      getDocumentProgress() {
        return 0;
      },
      getStageMaxScroll() {
        return 0;
      },
      getDocumentMaxScroll() {
        return 0;
      },
      getScrollY() {
        return 0;
      },
      getVelocity() {
        return 0;
      },
      scrollTo() {},
      stop() {},
      start() {},
      resize() {},
      onScroll() {
        return () => {};
      },
      onProgrammaticScroll() {
        return () => {};
      },
      onScrollInterrupt() {
        return () => {};
      },
      dispose() {},
    };
  }

  const listeners = new Set<LenisScrollCallback>();
  let listenerSnapshot: LenisScrollCallback[] = [];
  let listenersDirty = false;
  const programmaticListeners = new Set<LenisProgrammaticScrollCallback>();
  let programmaticSnapshot: LenisProgrammaticScrollCallback[] = [];
  let programmaticDirty = false;
  const interruptListeners = new Set<LenisScrollInterruptCallback>();
  let interruptSnapshot: LenisScrollInterruptCallback[] = [];
  let interruptDirty = false;
  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let lenis: Lenis | null = null;
  let unsubscribeLenisScroll: (() => void) | null = null;
  // Strictly externally driven via the single gsap.ticker — zero internal rAF loops.
  const externallyDriven = true;
  let isStopped = false;
  let isHiddenPaused = false;
  let isProgrammaticScrolling = false;
  let lockedScrollY: number | null = null;
  let lockedScrollGuardAttached = false;
  let restoringLockedScroll = false;
  let savedHtmlOverflow: string | null = null;
  let disposed = false;
  let suppressInternalSyncEmit = false;
  let scrollToRevision = 0;
  let popStateSyncTimer: number | null = null;
  let flowAnchorSettleTimer: number | null = null;
  let resizeDebounceTimer: number | null = null;
  let pendingLenisDimensionSync = false;
  let activeFlowAnchor: {
    hash: string;
    targetY: number;
    revision: number;
  } | null = null;
  let pendingKeyboardScrollSyncUntil = 0;
  const initialScrollY = getSafeWindowScrollY();
  const initialHash = window.location.hash;
  const initialHashId = safeDecodeHashId(initialHash).trim().toLowerCase();
  const isColdHeroBoot =
    initialScrollY <= 40 &&
    (!initialHashId ||
      initialHashId === "top" ||
      initialHashId === "meet-pyro" ||
      initialHashId === "hero-stage");
  let lastKeyboardSyncedY = initialScrollY;

  // Input-device classification state (distinguishes Windows precision touchpads /
  // macOS trackpads from notched mouse wheels without over-damping trackpads).
  let lastTrackpadEventMs = -Infinity;
  let lastWheelEventMs = -Infinity;

  // Touch gesture axis tracking over the 3D canvas so horizontal touch orbit
  // never triggers Lenis scroll bookkeeping while vertical swipes glide natively.
  let activeTouchOnCanvas = false;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchAxisLock: "undecided" | "horizontal" | "vertical" = "undecided";

  // Monotonic clock state prevents negative or multi-second jump deltas when
  // resuming from a hidden tab, OS suspend, or scroll lock.
  let lastRawTimeMs: number | null = null;
  let monotonicTimeMs = 0;
  let needsClockReanchor = false;

  let prefersReducedMotion = reducedMotionQuery?.matches ?? false;
  let nativeAttached = false;
  let lastNativeScrollY = initialScrollY;
  let nativeVelocity = 0;
  let nativeVelocityTimer: number | null = null;
  let cachedViewportW = Math.max(window.innerWidth, 1);
  let cachedViewportH = Math.max(window.innerHeight, 1);
  let cachedBuildLogEl: HTMLElement | null =
    document.getElementById("build-log") ??
    document.getElementById("site-footer");
  let cachedSpacerEl: HTMLElement | null =
    document.querySelector<HTMLElement>(".scroll-spacer");
  let cachedHudTopEl: HTMLElement | null = document.getElementById("hud-top");
  let cachedMaxScroll = 0;
  let cachedStageMaxScroll = 0;
  let limitsMeasured = false;
  let stageMaxScrollMeasured = false;
  let maxScrollObserver: ResizeObserver | null = null;
  const observedWidths = new WeakMap<Element, number>();
  const observedHeights = new WeakMap<Element, number>();
  const visualViewportRef = window.visualViewport ?? null;

  const getCachedBuildLogEl = (): HTMLElement | null => {
    if (cachedBuildLogEl && cachedBuildLogEl.isConnected) {
      return cachedBuildLogEl;
    }
    cachedBuildLogEl =
      document.getElementById("build-log") ??
      document.getElementById("site-footer");
    return cachedBuildLogEl;
  };

  const getCachedSpacerEl = (): HTMLElement | null => {
    if (cachedSpacerEl && cachedSpacerEl.isConnected) {
      return cachedSpacerEl;
    }
    cachedSpacerEl = document.querySelector<HTMLElement>(".scroll-spacer");
    return cachedSpacerEl;
  };

  const getCachedHudTopEl = (): HTMLElement | null => {
    if (cachedHudTopEl && cachedHudTopEl.isConnected) {
      return cachedHudTopEl;
    }
    cachedHudTopEl = document.getElementById("hud-top");
    return cachedHudTopEl;
  };

  const resetRafClock = (): void => {
    lastRawTimeMs = null;
    monotonicTimeMs = 0;
    needsClockReanchor = false;
  };

  const cancelPendingDebouncedResize = (): void => {
    if (resizeDebounceTimer !== null) {
      window.clearTimeout(resizeDebounceTimer);
      resizeDebounceTimer = null;
    }
    pendingLenisDimensionSync = false;
  };

  const refreshCachedScrollLimits = (syncLenisDimensions = false): void => {
    if (disposed) return;
    cancelPendingDebouncedResize();
    cachedViewportW = Math.max(window.innerWidth, 1);
    cachedViewportH = Math.max(window.innerHeight, 1);
    if (lenis && lenis.dimensions) {
      if (syncLenisDimensions) {
        lenis.dimensions.resize();
      }
      const lenisLimit = Number.isFinite(lenis.limit)
        ? Math.max(lenis.limit, 0)
        : 0;
      const bodyScrollH = document.body?.scrollHeight ?? 0;
      const bodyLimit = Math.max(bodyScrollH - cachedViewportH, 0);
      cachedMaxScroll = Math.max(lenisLimit, bodyLimit);
      if (!syncLenisDimensions && lenisLimit <= 0 && cachedMaxScroll > 0) {
        lenis.dimensions.resize();
      }
    } else {
      cachedMaxScroll = getNativeMaxScroll(cachedViewportH);
    }
    const docLimit =
      cachedMaxScroll > 0
        ? cachedMaxScroll
        : lenis && lenis.limit > 0
          ? lenis.limit
          : 0;
    cachedStageMaxScroll = computeStageMaxScroll(
      docLimit,
      cachedViewportH,
      getCachedBuildLogEl(),
      getCachedSpacerEl(),
    );
    limitsMeasured = true;
    stageMaxScrollMeasured = true;
  };

  const ensureStageLimitsMeasured = (): void => {
    if (stageMaxScrollMeasured && limitsMeasured) return;
    refreshCachedScrollLimits(!limitsMeasured);
  };

  // Pre-allocated debounced resize flush — zero closures allocated per resize/ResizeObserver tick.
  const flushDebouncedScrollLimits = (): void => {
    resizeDebounceTimer = null;
    if (disposed) return;
    const syncDimensions = pendingLenisDimensionSync;
    pendingLenisDimensionSync = false;
    refreshCachedScrollLimits(syncDimensions);
  };

  const scheduleDebouncedScrollLimits = (syncDimensions: boolean): void => {
    if (disposed) return;
    if (syncDimensions) {
      pendingLenisDimensionSync = true;
    }
    if (resizeDebounceTimer !== null) {
      window.clearTimeout(resizeDebounceTimer);
    }
    resizeDebounceTimer = window.setTimeout(
      flushDebouncedScrollLimits,
      RESIZE_DEBOUNCE_MS,
    );
  };

  const onMaxScrollResizeObserved = (entries: ResizeObserverEntry[]): void => {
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
      // a redundant 90ms delayed layout measurement spike.
      if (prevW === undefined || prevH === undefined) {
        continue;
      }
      if (Math.abs(w - prevW) >= 1 || Math.abs(h - prevH) >= 1) {
        changed = true;
      }
    }
    if (changed) {
      scheduleDebouncedScrollLimits(true);
    }
  };

  const onViewportResize = (): void => {
    scheduleDebouncedScrollLimits(true);
  };

  const onVisualViewportResize = (): void => {
    if (disposed) return;
    // Ignore pinch-zoom visualViewport events and spurious mobile initial-load
    // visualViewport resizes when the layout viewport dimensions did not change.
    if (visualViewportRef && visualViewportRef.scale > 1.01) return;
    const nextW = Math.max(window.innerWidth, 1);
    const nextH = Math.max(window.innerHeight, 1);
    if (
      Math.abs(nextW - cachedViewportW) < 1 &&
      Math.abs(nextH - cachedViewportH) < 1
    ) {
      return;
    }
    scheduleDebouncedScrollLimits(true);
  };

  const getEffectiveDocumentMaxScroll = (): number => {
    if (cachedMaxScroll > 0) return cachedMaxScroll;
    if (lenis && lenis.limit > 0) return lenis.limit;
    return 0;
  };

  const getEffectiveStageMaxScroll = (): number => {
    const docLimit = getEffectiveDocumentMaxScroll();
    if (cachedStageMaxScroll > 0) {
      return docLimit > 0
        ? Math.min(cachedStageMaxScroll, docLimit)
        : cachedStageMaxScroll;
    }
    return docLimit;
  };

  const getCurrentScrollY = (): number => {
    if (lenis && Number.isFinite(lenis.scroll)) {
      return lenis.scroll;
    }
    return getSafeWindowScrollY();
  };

  const computeStageProgress = (scrollY: number): number => {
    return computeProgress(scrollY, getEffectiveStageMaxScroll());
  };

  const computeDocumentProgress = (scrollY: number): number => {
    return computeProgress(scrollY, getEffectiveDocumentMaxScroll());
  };

  if (typeof ResizeObserver !== "undefined") {
    maxScrollObserver = new ResizeObserver(onMaxScrollResizeObserved);
    if (document.documentElement) {
      maxScrollObserver.observe(document.documentElement);
    }
    if (document.body && document.body !== document.documentElement) {
      maxScrollObserver.observe(document.body);
    }
    if (cachedSpacerEl) maxScrollObserver.observe(cachedSpacerEl);
    const buildLogEl = document.getElementById("build-log");
    if (buildLogEl) maxScrollObserver.observe(buildLogEl);
    const footerEl = document.getElementById("site-footer");
    if (footerEl) maxScrollObserver.observe(footerEl);
  }
  window.addEventListener("resize", onViewportResize, {
    passive: true,
  });
  visualViewportRef?.addEventListener("resize", onVisualViewportResize, {
    passive: true,
  });
  document.fonts?.ready.then(() => {
    if (disposed) return;
    const hasActiveAnchor = Boolean(
      activeFlowAnchor &&
        scrollToRevision === activeFlowAnchor.revision &&
        !isStopped,
    );
    // Skip forced layout during cold Hero boot at scrollY <= 40 with no active flow anchor;
    // if font loading actually alters document or section height, maxScrollObserver catches it.
    if (!hasActiveAnchor && getCurrentScrollY() <= 40) {
      return;
    }
    refreshCachedScrollLimits(true);
    if (hasActiveAnchor && activeFlowAnchor) {
      const flowTarget = resolveFlowAnchorTarget(activeFlowAnchor.hash);
      if (
        flowTarget &&
        Math.abs(getCurrentScrollY() - flowTarget.targetY) > 2 &&
        Math.abs(getCurrentScrollY() - activeFlowAnchor.targetY) <=
          FLOW_ANCHOR_TOLERANCE_PX
      ) {
        performScrollTo(
          flowTarget.targetY,
          { immediate: true },
          activeFlowAnchor.hash,
        );
      }
    }
  });

  const notify = (progress: number, scrollY: number, velocity: number): void => {
    if (listeners.size === 0) return;
    if (listenersDirty) {
      listenerSnapshot = Array.from(listeners);
      listenersDirty = false;
    }
    const safeProgress = clamp01(progress);
    const safeScrollY = Number.isFinite(scrollY) ? scrollY : 0;
    const safeVelocity = Number.isFinite(velocity) ? velocity : 0;
    const snap = listenerSnapshot;
    for (let i = 0; i < snap.length; i += 1) {
      snap[i](safeProgress, safeScrollY, safeVelocity);
    }
  };

  const notifyProgrammaticScroll = (targetY: number, hash?: string): void => {
    if (programmaticListeners.size === 0) return;
    if (programmaticDirty) {
      programmaticSnapshot = Array.from(programmaticListeners);
      programmaticDirty = false;
    }
    const snap = programmaticSnapshot;
    for (let i = 0; i < snap.length; i += 1) {
      snap[i](targetY, hash);
    }
  };

  const notifyScrollInterrupt = (): void => {
    if (interruptListeners.size === 0) return;
    if (interruptDirty) {
      interruptSnapshot = Array.from(interruptListeners);
      interruptDirty = false;
    }
    const snap = interruptSnapshot;
    for (let i = 0; i < snap.length; i += 1) {
      snap[i]();
    }
  };

  const syncPendingKeyboardScroll = (): void => {
    if (pendingKeyboardScrollSyncUntil <= 0 || !lenis) return;
    if (lenis.isScrolling === "smooth") {
      pendingKeyboardScrollSyncUntil = 0;
      return;
    }
    const nativeY = getSafeWindowScrollY();
    const lenisY = Number.isFinite(lenis.scroll) ? lenis.scroll : nativeY;
    const expired = nowMs() >= pendingKeyboardScrollSyncUntil;
    if (Math.abs(lenisY - nativeY) > 0.5) {
      const deltaY = nativeY - lastKeyboardSyncedY;
      lenis.animatedScroll = nativeY;
      lenis.targetScroll = nativeY;
      lastKeyboardSyncedY = nativeY;
      notify(computeStageProgress(nativeY), nativeY, deltaY);
    } else if (expired) {
      lastKeyboardSyncedY = nativeY;
    }
    if (expired) {
      pendingKeyboardScrollSyncUntil = 0;
    }
  };

  const stepLenisRaf = (rawTimeMs: number): void => {
    if (disposed || !lenis) return;
    if (isStopped || isHiddenPaused || isDocumentHidden()) {
      needsClockReanchor = true;
      return;
    }
    const safeRaw = Number.isFinite(rawTimeMs) ? rawTimeMs : nowMs();

    if (
      lastRawTimeMs === null ||
      needsClockReanchor ||
      safeRaw < lastRawTimeMs
    ) {
      // Anchor on first tick, visibility resume, scroll-lock resume, or non-monotonic clock
      // so Lenis never sees a negative or tab-sleep delta.
      if (monotonicTimeMs <= 0) {
        monotonicTimeMs = Math.max(1, safeRaw);
      }
      lastRawTimeMs = safeRaw;
      needsClockReanchor = false;
      lenis.time = monotonicTimeMs;
      lenis.raf(monotonicTimeMs);
      syncPendingKeyboardScroll();
      return;
    }

    const rawDeltaMs = safeRaw - lastRawTimeMs;
    lastRawTimeMs = safeRaw;
    // Clamp background wake / occlusion / GC pauses to a single nominal 60fps step
    // so scroll inertia never lurches after returning to the tab.
    const clampedDeltaMs =
      rawDeltaMs > BACKGROUND_WAKE_GAP_MS
        ? NOMINAL_FRAME_MS
        : Math.min(rawDeltaMs, MAX_RAF_DELTA_MS);
    monotonicTimeMs += clampedDeltaMs;
    lenis.raf(monotonicTimeMs);
    syncPendingKeyboardScroll();
  };

  const cancelInFlightSmoothInertia = (): void => {
    isProgrammaticScrolling = false;
    if (!lenis || isStopped || isHiddenPaused) return;
    suppressInternalSyncEmit = true;
    try {
      lenis.stop();
      lenis.start();
    } finally {
      suppressInternalSyncEmit = false;
    }
    needsClockReanchor = true;
  };

  const onVisibilityChange = (): void => {
    if (disposed) return;
    if (isDocumentHidden()) {
      needsClockReanchor = true;
      if (lenis && !isStopped && !isHiddenPaused) {
        isHiddenPaused = true;
        suppressInternalSyncEmit = true;
        try {
          // Pause Lenis cleanly without mutating overflow so stale momentum never resumes on tab wake
          lenis.stop();
        } finally {
          suppressInternalSyncEmit = false;
        }
      }
      return;
    }

    needsClockReanchor = true;
    refreshCachedScrollLimits();
    if (isHiddenPaused) {
      isHiddenPaused = false;
      if (lenis && !isStopped) {
        suppressInternalSyncEmit = true;
        try {
          lenis.start();
        } finally {
          suppressInternalSyncEmit = false;
        }
        const syncedY = getCurrentScrollY();
        notify(computeStageProgress(syncedY), syncedY, 0);
      }
    }
  };

  const clearActiveFlowAnchor = (): void => {
    activeFlowAnchor = null;
    if (flowAnchorSettleTimer !== null) {
      window.clearTimeout(flowAnchorSettleTimer);
      flowAnchorSettleTimer = null;
    }
  };

  const restoreActiveFlowAnchorHashIfParked = (): void => {
    if (disposed || !activeFlowAnchor) return;
    if (scrollToRevision !== activeFlowAnchor.revision) {
      clearActiveFlowAnchor();
      return;
    }
    const distance = Math.abs(getCurrentScrollY() - activeFlowAnchor.targetY);
    if (distance > FLOW_ANCHOR_TOLERANCE_PX) {
      clearActiveFlowAnchor();
      return;
    }
    if (window.location.hash !== activeFlowAnchor.hash) {
      try {
        window.history.replaceState(null, "", activeFlowAnchor.hash);
      } catch {
        // Ignore SecurityError in sandboxed/opaque contexts
      }
    }
  };

  const scheduleFlowAnchorHashSettle = (
    hash: string,
    targetY: number,
    revision: number,
  ): void => {
    clearActiveFlowAnchor();
    if (!hash || !hash.startsWith("#")) return;
    activeFlowAnchor = { hash, targetY, revision };
    flowAnchorSettleTimer = window.setTimeout(() => {
      flowAnchorSettleTimer = null;
      restoreActiveFlowAnchorHashIfParked();
    }, FLOW_ANCHOR_SETTLE_MS);
  };

  const onPageShow = (event: PageTransitionEvent): void => {
    if (disposed || !event.persisted) return;
    needsClockReanchor = true;
    clearActiveFlowAnchor();
    refreshCachedScrollLimits();
    syncLenisToNativeScroll();
  };

  const onWindowTouchCancel = (): void => {
    activeTouchOnCanvas = false;
    touchAxisLock = "undecided";
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pageshow", onPageShow);
  window.addEventListener("touchcancel", onWindowTouchCancel, {
    passive: true,
  });

  const clearNativeVelocityTimer = (): void => {
    if (nativeVelocityTimer !== null) {
      window.clearTimeout(nativeVelocityTimer);
      nativeVelocityTimer = null;
    }
  };

  const isReducedMotionActive = (): boolean =>
    prefersReducedMotion || Boolean(reducedMotionQuery?.matches);

  const computeAnchorDurationSec = (targetY: number): number => {
    const dist = Math.abs(targetY - getCurrentScrollY());
    const t = Math.max(0, Math.min(1, dist / ANCHOR_DURATION_REF_PX));
    return (
      ANCHOR_SCROLL_MIN_DURATION_SEC +
      (ANCHOR_SCROLL_DURATION_SEC - ANCHOR_SCROLL_MIN_DURATION_SEC) * t
    );
  };

  const restoreLockedScrollIfDrifted = (): void => {
    if (
      disposed ||
      !isStopped ||
      lockedScrollY === null ||
      restoringLockedScroll
    ) {
      return;
    }
    const clampedLockedY = Math.max(
      0,
      Math.min(lockedScrollY, getEffectiveDocumentMaxScroll()),
    );
    const nativeY = getSafeWindowScrollY();
    if (Math.abs(nativeY - clampedLockedY) > 0.5) {
      restoringLockedScroll = true;
      try {
        window.scrollTo({ top: clampedLockedY, left: 0, behavior: "instant" });
      } finally {
        restoringLockedScroll = false;
      }
    }
    if (lenis) {
      lenis.animatedScroll = clampedLockedY;
      lenis.targetScroll = clampedLockedY;
      lenis.velocity = 0;
    }
  };

  const onLockedScrollGuard = (): void => {
    restoreLockedScrollIfDrifted();
  };

  const attachLockedScrollGuard = (): void => {
    if (lockedScrollGuardAttached) return;
    lockedScrollGuardAttached = true;
    window.addEventListener("scroll", onLockedScrollGuard, { passive: true });
  };

  const detachLockedScrollGuard = (): void => {
    if (!lockedScrollGuardAttached) return;
    lockedScrollGuardAttached = false;
    window.removeEventListener("scroll", onLockedScrollGuard);
  };

  const onNativeScroll = (): void => {
    if (disposed) return;
    if (isStopped) {
      restoreLockedScrollIfDrifted();
      return;
    }
    const scrollY = getSafeWindowScrollY();
    if ((!stageMaxScrollMeasured || !limitsMeasured) && scrollY > 0) {
      ensureStageLimitsMeasured();
    }
    nativeVelocity = scrollY - lastNativeScrollY;
    lastNativeScrollY = scrollY;
    notify(computeStageProgress(scrollY), scrollY, nativeVelocity);

    clearNativeVelocityTimer();
    nativeVelocityTimer = window.setTimeout(() => {
      nativeVelocityTimer = null;
      if (disposed || isStopped || nativeVelocity === 0) return;
      nativeVelocity = 0;
      const currentY = getSafeWindowScrollY();
      notify(computeStageProgress(currentY), currentY, 0);
    }, NATIVE_VELOCITY_SETTLE_MS);
  };

  const attachNativeFallback = (isInitialBoot = false): void => {
    if (nativeAttached) return;
    nativeAttached = true;
    lastNativeScrollY = isInitialBoot ? initialScrollY : getSafeWindowScrollY();
    nativeVelocity = 0;
    if (isInitialBoot && isColdHeroBoot) {
      const estimatedTravel = Math.max(
        Math.round(cachedViewportH * DEFAULT_STAGE_VIEWPORT_TRAVEL),
        1,
      );
      cachedMaxScroll = estimatedTravel;
      cachedStageMaxScroll = estimatedTravel;
      limitsMeasured = false;
      stageMaxScrollMeasured = false;
    } else if (!limitsMeasured || !stageMaxScrollMeasured) {
      refreshCachedScrollLimits(false);
    }
    window.addEventListener("scroll", onNativeScroll, { passive: true });
  };

  const detachNativeFallback = (): void => {
    if (!nativeAttached) return;
    nativeAttached = false;
    clearNativeVelocityTimer();
    nativeVelocity = 0;
    window.removeEventListener("scroll", onNativeScroll);
  };

  const normalizeVirtualScroll = (data: VirtualScrollData): boolean => {
    if (disposed || !lenis) return true;
    const ev = data.event;

    // Mobile native touch pass-through & 3D canvas gesture harmony:
    // - Because syncTouch is false, native browser compositor handles vertical swipes
    //   at full 60/120fps without Lenis's per-touchmove composedPath/getComputedStyle
    //   traversal or preventDefault interference.
    // - On touchstart, immediately halt any in-flight smooth scroll so native vertical
    //   swipes NEVER fight leftover Lenis momentum for even a single frame.
    // - On horizontal touch orbit over #canvas-mount, stay completely out of Lenis's way.
    // - Only yield to Lenis's nested-prevent check when page scroll is explicitly locked
    //   (isStopped / isLocked, e.g. modal/drawer open).
    if (
      ev.type === "touchstart" ||
      ev.type === "touchmove" ||
      ev.type === "touchend"
    ) {
      const touchEvent = ev as TouchEvent;
      const lockedForOverlay = isStopped || isHiddenPaused || lenis.isLocked;

      if (ev.type === "touchstart") {
        // Never interfere with multi-touch pinch-zoom gestures.
        if (touchEvent.touches && touchEvent.touches.length > 1) {
          activeTouchOnCanvas = false;
          touchAxisLock = "undecided";
          return false;
        }
        const touch = touchEvent.touches?.[0];
        activeTouchOnCanvas = isCanvasTouchTarget(ev.target);
        touchAxisLock = "undecided";
        if (touch) {
          touchStartX = touch.clientX;
          touchStartY = touch.clientY;
        }
        if (!lockedForOverlay && (lenis.isScrolling === "smooth" || isProgrammaticScrolling)) {
          const wasProgrammatic = isProgrammaticScrolling;
          if (wasProgrammatic) {
            scrollToRevision += 1;
            clearActiveFlowAnchor();
          }
          cancelInFlightSmoothInertia();
          if (wasProgrammatic) {
            notifyScrollInterrupt();
          }
        }
        return lockedForOverlay;
      }

      if (ev.type === "touchmove") {
        // Never interfere with multi-touch pinch-zoom gestures
        if (touchEvent.touches && touchEvent.touches.length > 1) {
          return false;
        }
        if (activeTouchOnCanvas) {
          const touch = touchEvent.touches?.[0];
          if (touch && touchAxisLock === "undecided") {
            const totalDx = Math.abs(touch.clientX - touchStartX);
            const totalDy = Math.abs(touch.clientY - touchStartY);
            if (Math.max(totalDx, totalDy) >= LENIS_CONFIG.canvasOrbitMinDeltaPx) {
              touchAxisLock =
                totalDx > totalDy * LENIS_CONFIG.canvasOrbitAxisRatio
                  ? "horizontal"
                  : "vertical";
            }
          }
          if (touchAxisLock === "horizontal") {
            return false;
          }
          if (touchAxisLock === "undecided") {
            return lockedForOverlay;
          }
        }
        clearActiveFlowAnchor();
        if (!lockedForOverlay) {
          if (lenis.isScrolling === "smooth" || isProgrammaticScrolling) {
            const wasProgrammatic = isProgrammaticScrolling;
            if (wasProgrammatic) {
              scrollToRevision += 1;
            }
            cancelInFlightSmoothInertia();
            if (wasProgrammatic) {
              notifyScrollInterrupt();
            }
          }
          return false;
        }
        return true;
      }

      if (ev.type === "touchend") {
        const wasHorizontalCanvasOrbit =
          activeTouchOnCanvas && touchAxisLock === "horizontal";
        activeTouchOnCanvas = false;
        touchAxisLock = "undecided";
        return lockedForOverlay && !wasHorizontalCanvasOrbit;
      }
      return lockedForOverlay;
    }

    if (ev.type !== "wheel") return true;

    // While a modal or #spec-drawer holds scroll lock, do not mutate background
    // wheel/trackpad state or active anchor tracking; Lenis's prevent check lets
    // inner drawer bodies scroll natively while overflow:hidden blocks the page.
    if (isStopped || isHiddenPaused) return true;

    const wheelEvent = ev as WheelEvent;
    // Never interfere with browser pinch-to-zoom gestures.
    if (wheelEvent.ctrlKey) return true;
    clearActiveFlowAnchor();

    // Smoothly cancel any in-flight programmatic anchor/chapter jump on manual wheel
    // input so wheel delta applies strictly from current visual scroll with zero jump
    // or stale onArrival hash rewrite, and release header quiet-mode immediately.
    if (isProgrammaticScrolling) {
      isProgrammaticScrolling = false;
      scrollToRevision += 1;
      lenis.targetScroll = lenis.animatedScroll;
      notifyScrollInterrupt();
    }

    if (!Number.isFinite(data.deltaX)) data.deltaX = 0;
    if (!Number.isFinite(data.deltaY)) data.deltaY = 0;

    // Classify precision touchpad / trackpad vs discrete notched mouse wheel.
    const rawDeltaY = Number.isFinite(wheelEvent.deltaY)
      ? wheelEvent.deltaY
      : 0;
    const rawDeltaX = Number.isFinite(wheelEvent.deltaX)
      ? wheelEvent.deltaX
      : 0;
    const rawAbsY = Math.abs(rawDeltaY);
    const rawAbsX = Math.abs(rawDeltaX);
    const tNow = nowMs();
    const wheelCadenceMs = tNow - lastWheelEventMs;
    lastWheelEventMs = tNow;

    let isTrackpad = false;
    if (wheelEvent.deltaMode === 0) {
      const hasFractionalDelta =
        !Number.isInteger(rawDeltaY) || !Number.isInteger(rawDeltaX);
      const isMidTrackpadStream =
        tNow - lastTrackpadEventMs <= LENIS_CONFIG.trackpadWindowMs &&
        wheelCadenceMs > 0 &&
        wheelCadenceMs <= 32;
      const isNotchedStep =
        !isMidTrackpadStream &&
        rawAbsY >= 80 &&
        rawAbsX === 0 &&
        (rawAbsY % 100 === 0 || rawAbsY % 120 === 0 || rawAbsY % 40 === 0);
      const isFinePixelGesture =
        rawAbsY > 0 &&
        rawAbsY <= LENIS_CONFIG.trackpadMaxDeltaPx &&
        !isNotchedStep;
      const isRapidSmoothStream =
        !isNotchedStep &&
        rawAbsY > 0 &&
        wheelCadenceMs > 0 &&
        wheelCadenceMs <= LENIS_CONFIG.trackpadRapidCadenceMs;
      const hasHorizontalComponent = rawAbsX > 0;

      if (
        hasFractionalDelta ||
        isFinePixelGesture ||
        isRapidSmoothStream ||
        hasHorizontalComponent ||
        isMidTrackpadStream
      ) {
        lastTrackpadEventMs = tNow;
        isTrackpad = true;
      } else if (
        !isNotchedStep &&
        tNow - lastTrackpadEventMs <= LENIS_CONFIG.trackpadWindowMs
      ) {
        // Keep high-velocity trackpad swipes on the trackpad curve mid-gesture.
        lastTrackpadEventMs = tNow;
        isTrackpad = true;
      } else {
        lastTrackpadEventMs = -Infinity;
      }
    } else {
      lastTrackpadEventMs = -Infinity;
    }

    lenis.options.lerp = isTrackpad
      ? LENIS_CONFIG.trackpadLerp
      : LENIS_CONFIG.lerp;

    // Normalize Firefox DOM_DELTA_LINE (1) where Lenis's 100/6 factor yields half
    // Chromium's pixel detent, then soft-clamp extreme free-spin spikes.
    if (wheelEvent.deltaMode === 1) {
      data.deltaY *= LENIS_CONFIG.firefoxLineBoost;
      data.deltaX *= LENIS_CONFIG.firefoxLineBoost;
    }

    if (wheelEvent.deltaMode === 2) {
      const pageCap = Math.max(cachedViewportH * 0.85, 320);
      data.deltaY = softClampDelta(data.deltaY, pageCap);
    } else {
      const wheelCap = Math.max(
        LENIS_CONFIG.maxWheelDeltaPx,
        Math.round(cachedViewportH * 0.28),
      );
      data.deltaY = softClampDelta(data.deltaY, wheelCap);
    }

    // Instant crisp braking on wheel direction reversal against active smooth momentum:
    // prevents floaty overshoot when user flicks back up while scrolling down (or vice versa).
    if (lenis.isScrolling === "smooth" && data.deltaY !== 0) {
      const remainingInertia = lenis.targetScroll - lenis.animatedScroll;
      if (
        Math.abs(remainingInertia) > LENIS_CONFIG.directionReverseBrakePx &&
        Math.sign(remainingInertia) === -Math.sign(data.deltaY)
      ) {
        lenis.targetScroll = lenis.animatedScroll;
      }
    }

    return true;
  };

  const computeFlowElementTargetY = (
    targetEl: HTMLElement,
    extraOffset = 0,
  ): number => {
    const rect = targetEl.getBoundingClientRect();
    const targetStyle = window.getComputedStyle(targetEl);
    const rootStyle = window.getComputedStyle(document.documentElement);
    const scrollMarginTop =
      Number.parseFloat(targetStyle.scrollMarginTop) || 0;
    const scrollPaddingTop =
      Number.parseFloat(rootStyle.scrollPaddingTop) || 0;
    const cssOffset = scrollMarginTop + scrollPaddingTop;
    const headerHeight = getFixedHeaderOffsetPx(getCachedHudTopEl());
    const headerClearance =
      headerHeight > 0 ? headerHeight + FIXED_HEADER_EXTRA_GAP_PX : 0;
    const effectiveOffset = Math.max(cssOffset, headerClearance);
    const rawY =
      rect.top + getSafeWindowScrollY() - effectiveOffset + extraOffset;
    return Math.max(0, Math.min(rawY, getEffectiveDocumentMaxScroll()));
  };

  const performScrollTo = (
    target: number | string | HTMLElement,
    scrollOpts?: LenisScrollToOptions,
    flowHashToPreserve?: string,
    skipLimitRefresh = false,
  ): void => {
    if (disposed || isStopped) return;
    scrollToRevision += 1;
    const myRevision = scrollToRevision;
    clearActiveFlowAnchor();
    if (!skipLimitRefresh) {
      refreshCachedScrollLimits(true);
    }

    const extraOffset =
      typeof scrollOpts?.offset === "number" &&
      Number.isFinite(scrollOpts.offset)
        ? scrollOpts.offset
        : 0;

    let resolvedY: number | null = null;
    let preserveHash = flowHashToPreserve;
    const isNamedTarget = typeof target !== "number";

    if (typeof target === "number") {
      resolvedY = (Number.isFinite(target) ? target : 0) + extraOffset;
    } else if (typeof target === "string") {
      const trimmed = target.trim();
      const normalizedHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
      const flowTarget = resolveFlowAnchorTarget(normalizedHash);
      if (flowTarget) {
        resolvedY = flowTarget.targetY + extraOffset;
        if (!preserveHash) {
          preserveHash = normalizedHash;
        }
      } else {
        const chapterTarget = resolveChapterHashTarget(normalizedHash);
        if (chapterTarget) {
          resolvedY = chapterTarget.targetY + extraOffset;
        } else {
          let el: HTMLElement | null = null;
          try {
            el = document.querySelector<HTMLElement>(trimmed);
          } catch {
            el = null;
          }
          if (el && !el.closest("#stage-sticky")) {
            resolvedY = computeFlowElementTargetY(el, extraOffset);
          }
        }
      }
    } else if (target instanceof HTMLElement) {
      if (!target.closest("#stage-sticky")) {
        resolvedY = computeFlowElementTargetY(target, extraOffset);
        if (!preserveHash && target.id) {
          preserveHash = `#${target.id}`;
        }
      } else {
        const stageHost = target.matches(STAGE_SECTION_SELECTOR)
          ? target
          : target.closest<HTMLElement>(STAGE_SECTION_SELECTOR);
        const chapterHash = target.id
          ? `#${target.id}`
          : stageHost?.id
            ? `#${stageHost.id}`
            : "";
        const chapterTarget = chapterHash
          ? resolveChapterHashTarget(chapterHash)
          : null;
        if (chapterTarget) {
          resolvedY = chapterTarget.targetY + extraOffset;
        }
      }
    }

    if (resolvedY === null) return;

    // Always clamp to full document limit so scrolling into #build-log and #site-footer is unconstrained
    const docMaxScroll = getEffectiveDocumentMaxScroll();
    const clampedY = Math.max(0, Math.min(resolvedY, docMaxScroll));
    pendingKeyboardScrollSyncUntil = 0;
    notifyProgrammaticScroll(clampedY, preserveHash);
    const immediate =
      isReducedMotionActive() ||
      Boolean(scrollOpts?.immediate) ||
      scrollOpts?.duration === 0;

    const onArrival = (): void => {
      if (scrollToRevision === myRevision) {
        isProgrammaticScrolling = false;
      }
      if (!preserveHash || disposed || scrollToRevision !== myRevision) return;
      scheduleFlowAnchorHashSettle(preserveHash, clampedY, myRevision);
      restoreActiveFlowAnchorHashIfParked();
    };

    if (preserveHash) {
      activeFlowAnchor = {
        hash: preserveHash,
        targetY: clampedY,
        revision: myRevision,
      };
    }

    if (lenis) {
      // Prevent Lenis from skipping scrollTo when a prior wheel target coincides with
      // clampedY while animatedScroll has not yet reached it.
      if (
        Math.abs(lenis.animatedScroll - clampedY) > 0.5 &&
        Math.abs(lenis.targetScroll - clampedY) <= 0.5
      ) {
        lenis.targetScroll = lenis.animatedScroll;
      }
      if (immediate) {
        isProgrammaticScrolling = false;
        if (lenis.isScrolling === "smooth") {
          cancelInFlightSmoothInertia();
        }
        lenis.scrollTo(clampedY, { immediate: true, onComplete: onArrival });
      } else if (
        typeof scrollOpts?.duration === "number" &&
        Number.isFinite(scrollOpts.duration) &&
        scrollOpts.duration > 0
      ) {
        isProgrammaticScrolling = true;
        lenis.scrollTo(clampedY, {
          duration: scrollOpts.duration,
          easing: STUDIO_SCROLL_EASING,
          onComplete: onArrival,
        });
      } else if (isNamedTarget) {
        isProgrammaticScrolling = true;
        lenis.scrollTo(clampedY, {
          duration: computeAnchorDurationSec(clampedY),
          easing: STUDIO_SCROLL_EASING,
          onComplete: onArrival,
        });
      } else {
        isProgrammaticScrolling = true;
        lenis.scrollTo(clampedY, {
          lerp: LENIS_CONFIG.lerp,
          onComplete: onArrival,
        });
      }
      return;
    }

    isProgrammaticScrolling = false;

    // Force instant native jump under prefers-reduced-motion even if CSS sets scroll-behavior: smooth.
    window.scrollTo({ top: clampedY, left: 0, behavior: "instant" });
    lastNativeScrollY = getSafeWindowScrollY();
    nativeVelocity = 0;
    notify(computeStageProgress(lastNativeScrollY), lastNativeScrollY, 0);
    onArrival();
  };

  const syncLenisToNativeScroll = (): void => {
    if (disposed) return;
    refreshCachedScrollLimits();
    const nativeY = getSafeWindowScrollY();
    if (lenis) {
      if (!isStopped && !isHiddenPaused) {
        cancelInFlightSmoothInertia();
      } else {
        needsClockReanchor = true;
      }
      const syncedY = Number.isFinite(lenis.scroll) ? lenis.scroll : nativeY;
      notify(computeStageProgress(syncedY), syncedY, 0);
      return;
    }
    lastNativeScrollY = nativeY;
    nativeVelocity = 0;
    notify(computeStageProgress(nativeY), nativeY, 0);
  };

  /**
   * Resolves genuine in-flow document anchors (e.g. `#top`, `#build-log`, `#site-footer`)
   * while yielding sticky-stage chapter hashes (e.g. `#meet-pyro`, `#how-built`, `#in-action`)
   * to the chapter hash resolver.
   */
  const resolveFlowAnchorTarget = (
    hash: string,
  ): { element: HTMLElement | null; targetY: number; id: string } | null => {
    if (!hash || !hash.startsWith("#")) return null;
    const id = safeDecodeHashId(hash);
    if (!id || id.toLowerCase() === "top") {
      return {
        element: document.getElementById("top") ?? document.body,
        targetY: 0,
        id: "top",
      };
    }

    const targetEl = document.getElementById(id);
    if (!targetEl) return null;
    // Elements inside #stage-sticky are position:sticky overlays mapped by chapter progress.
    if (targetEl.closest("#stage-sticky")) return null;

    const clampedY = computeFlowElementTargetY(targetEl);
    return { element: targetEl, targetY: clampedY, id };
  };

  /**
   * Resolves sticky-stage chapter hashes (`#meet-pyro`, `#what-is-pyro`,
   * `#how-built`, `#in-action`, `#why-pyro`, stage section IDs like `#what-stage` /
   * `#build-stage` / `#action-stage` / `#why-stage`, plus elements inside them)
   * to their exact pixel coordinate on the 900vh `.scroll-spacer` track.
   */
  const resolveChapterHashTarget = (
    hash: string,
  ): {
    targetY: number;
    min: number;
    max: number;
    id: string;
  } | null => {
    if (!hash || !hash.startsWith("#")) return null;
    const rawId = safeDecodeHashId(hash).trim();
    const normalizedId = rawId.toLowerCase();
    let spec = CHAPTER_HASH_TARGETS[normalizedId];
    let resolvedId = normalizedId;
    if (!spec && rawId) {
      const targetEl = document.getElementById(rawId);
      const stageSection = targetEl?.closest<HTMLElement>(STAGE_SECTION_SELECTOR);
      const stageId = stageSection?.id.toLowerCase();
      if (stageId && CHAPTER_HASH_TARGETS[stageId]) {
        spec = CHAPTER_HASH_TARGETS[stageId];
        resolvedId = stageId;
      }
    }
    if (!spec) return null;
    const stageMax = getEffectiveStageMaxScroll();
    const targetY = Math.max(
      0,
      Math.min(Math.round(stageMax * spec.ratio), getEffectiveDocumentMaxScroll()),
    );
    return { targetY, min: spec.min, max: spec.max, id: resolvedId };
  };

  // Preserve native same-page anchor links (both in-flow anchors like #build-log /
  // #site-footer and sticky-stage section anchors like #what-stage / #build-stage /
  // #action-stage / #why-stage) and push history entries so Back/Forward always works.
  const onAnchorClick = (event: MouseEvent): void => {
    if (disposed || isStopped || event.defaultPrevented) return;
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const target = event.target;
    const anchor =
      target instanceof Element
        ? target.closest<HTMLAnchorElement>("a[href]")
        : null;
    if (!anchor) return;
    if (anchor.hasAttribute("download")) return;
    if (anchor.target && anchor.target !== "_self") return;

    let parsedUrl: URL;
    let currentUrl: URL;
    try {
      parsedUrl = new URL(anchor.href, window.location.href);
      currentUrl = new URL(window.location.href);
    } catch {
      return;
    }

    if (
      parsedUrl.origin !== currentUrl.origin ||
      parsedUrl.pathname !== currentUrl.pathname ||
      parsedUrl.search !== currentUrl.search ||
      !parsedUrl.hash
    ) {
      return;
    }

    refreshCachedScrollLimits(true);

    const resolvedFlow = resolveFlowAnchorTarget(parsedUrl.hash);
    if (resolvedFlow) {
      event.preventDefault();

      if (window.location.hash !== parsedUrl.hash) {
        try {
          window.history.pushState(null, "", parsedUrl.hash);
        } catch {
          // Ignore SecurityError in sandboxed/opaque contexts
        }
      }

      if (isReducedMotionActive()) {
        performScrollTo(
          resolvedFlow.targetY,
          { immediate: true },
          parsedUrl.hash,
          true,
        );
      } else {
        performScrollTo(
          resolvedFlow.targetY,
          { duration: computeAnchorDurationSec(resolvedFlow.targetY) },
          parsedUrl.hash,
          true,
        );
      }

      if (
        resolvedFlow.element &&
        resolvedFlow.element.hasAttribute("tabindex") &&
        typeof resolvedFlow.element.focus === "function"
      ) {
        resolvedFlow.element.focus({ preventScroll: true });
      }
      return;
    }

    const resolvedChapter = resolveChapterHashTarget(parsedUrl.hash);
    if (!resolvedChapter) return;

    event.preventDefault();

    if (window.location.hash !== parsedUrl.hash) {
      try {
        window.history.pushState(null, "", parsedUrl.hash);
      } catch {
        // Ignore SecurityError in sandboxed/opaque contexts
      }
    }

    if (isReducedMotionActive()) {
      performScrollTo(resolvedChapter.targetY, { immediate: true }, undefined, true);
    } else {
      performScrollTo(
        resolvedChapter.targetY,
        {
          duration: computeAnchorDurationSec(resolvedChapter.targetY),
        },
        undefined,
        true,
      );
    }
  };

  const landHashTargetIfUnhandled = (
    targetHash: string,
    revBefore: number,
    preserveBandOnRestore: boolean,
  ): void => {
    if (disposed || isStopped || scrollToRevision !== revBefore) return;
    refreshCachedScrollLimits();
    const hash = targetHash || window.location.hash;

    const flowTarget = resolveFlowAnchorTarget(hash);
    if (flowTarget) {
      const currentY = getCurrentScrollY();
      const distance = Math.abs(currentY - flowTarget.targetY);
      if (preserveBandOnRestore) {
        const tolerance =
          flowTarget.id === "top"
            ? 40
            : Math.max(window.innerHeight * 0.55, 220);
        if (distance <= tolerance) {
          syncLenisToNativeScroll();
          scheduleFlowAnchorHashSettle(hash, currentY, scrollToRevision);
          restoreActiveFlowAnchorHashIfParked();
          return;
        }
      }
      if (isReducedMotionActive()) {
        performScrollTo(flowTarget.targetY, { immediate: true }, hash);
      } else if (distance > 4) {
        performScrollTo(
          flowTarget.targetY,
          { duration: computeAnchorDurationSec(flowTarget.targetY) },
          hash,
        );
      } else {
        syncLenisToNativeScroll();
        scheduleFlowAnchorHashSettle(hash, flowTarget.targetY, scrollToRevision);
        restoreActiveFlowAnchorHashIfParked();
      }
      return;
    }

    const chapterTarget = resolveChapterHashTarget(hash);
    if (chapterTarget) {
      const currentY = getCurrentScrollY();
      const stageMax = getEffectiveStageMaxScroll();
      const stageProgress = computeStageProgress(currentY);
      // On browser Back/Forward, preserve native restored scroll position when it
      // already sits inside the target chapter's stage band (never past stage end into #build-log).
      const insideStageBounds =
        stageMax <= 0 || currentY <= stageMax + 48;
      const inChapterBand =
        insideStageBounds &&
        stageProgress >= Math.max(0, chapterTarget.min - 0.005) &&
        stageProgress <= Math.min(1, chapterTarget.max + 0.005) &&
        (chapterTarget.id !== "meet-pyro" || currentY <= 40);

      if (preserveBandOnRestore && inChapterBand) {
        syncLenisToNativeScroll();
        return;
      }

      if (isReducedMotionActive()) {
        performScrollTo(chapterTarget.targetY, { immediate: true });
      } else if (Math.abs(currentY - chapterTarget.targetY) > 4) {
        performScrollTo(chapterTarget.targetY, {
          duration: computeAnchorDurationSec(chapterTarget.targetY),
        });
      } else {
        syncLenisToNativeScroll();
      }
      return;
    }

    syncLenisToNativeScroll();
  };

  // Sync Lenis cleanly on hashchange (e.g. URL bar fragment edits or Back/Forward
  // across hash entries) without prematurely emitting scroll notifications that could
  // overwrite window.location.hash before app-level hashchange listeners read it.
  const onHashChange = (): void => {
    if (disposed) return;
    if (popStateSyncTimer !== null) {
      window.clearTimeout(popStateSyncTimer);
      popStateSyncTimer = null;
    }
    clearActiveFlowAnchor();
    const incomingHash = window.location.hash;
    const revBefore = scrollToRevision;
    if (lenis && !isStopped && !isHiddenPaused) {
      cancelInFlightSmoothInertia();
    } else {
      needsClockReanchor = true;
    }

    queueMicrotask(() => {
      landHashTargetIfUnhandled(incomingHash, revBefore, false);
    });
  };

  // Cancel stale smooth inertia on browser Back/Forward so native scroll restoration
  // is never overwritten, and land cleanly on the target chapter/anchor if restoration missed.
  const onPopState = (): void => {
    if (disposed) return;
    clearActiveFlowAnchor();
    const incomingHash = window.location.hash;
    const revBefore = scrollToRevision;
    if (lenis && !isStopped && !isHiddenPaused) {
      cancelInFlightSmoothInertia();
    } else {
      needsClockReanchor = true;
    }

    if (popStateSyncTimer !== null) {
      window.clearTimeout(popStateSyncTimer);
    }
    // Defer one task so any paired hashchange (and app-level chapter router) runs first.
    popStateSyncTimer = window.setTimeout(() => {
      popStateSyncTimer = null;
      landHashTargetIfUnhandled(incomingHash, revBefore, true);
    }, 0);
  };

  // Native keyboard scroll (PageUp/PageDown/Home/End/ArrowUp/ArrowDown/Space) sync:
  // Never calls preventDefault(); immediately halts conflicting smooth wheel/anchor
  // inertia so native keyboard jumps never snap back or overshoot, and keeps Lenis +
  // ScrollTrigger locked to window.scrollY via the existing ticker.
  const onKeyboardScrollKeydown = (event: KeyboardEvent): void => {
    if (disposed || isStopped || isHiddenPaused || event.defaultPrevented) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!KEYBOARD_SCROLL_KEYS.has(event.key)) return;
    if (isEditableOrNestedScrollKeyTarget(event.target, event.key)) return;

    clearActiveFlowAnchor();
    if (lenis) {
      if (lenis.isScrolling === "smooth" || isProgrammaticScrolling) {
        const wasProgrammatic = isProgrammaticScrolling;
        if (wasProgrammatic) {
          scrollToRevision += 1;
        }
        cancelInFlightSmoothInertia();
        if (wasProgrammatic) {
          notifyScrollInterrupt();
        }
      }
      lastKeyboardSyncedY = getSafeWindowScrollY();
      pendingKeyboardScrollSyncUntil = nowMs() + KEYBOARD_SCROLL_SYNC_WINDOW_MS;
    }
  };

  document.addEventListener("click", onAnchorClick);
  window.addEventListener("hashchange", onHashChange);
  window.addEventListener("popstate", onPopState);
  window.addEventListener("keydown", onKeyboardScrollKeydown, {
    passive: true,
  });

  const destroyLenisInstance = (): void => {
    resetRafClock();
    isHiddenPaused = false;
    isProgrammaticScrolling = false;
    if (unsubscribeLenisScroll) {
      unsubscribeLenisScroll();
      unsubscribeLenisScroll = null;
    }
    if (lenis) {
      lenis.destroy();
      lenis = null;
    }
  };

  const mountLenisInstance = (isInitialBoot = false): void => {
    if (disposed || lenis) return;
    resetRafClock();

    const instance = new Lenis({
      lerp: LENIS_CONFIG.lerp,
      smoothWheel: LENIS_CONFIG.smoothWheel,
      syncTouch: LENIS_CONFIG.syncTouch,
      wheelMultiplier: LENIS_CONFIG.wheelMultiplier,
      touchMultiplier: LENIS_CONFIG.touchMultiplier,
      orientation: "vertical",
      gestureOrientation: "vertical",
      // Dimensions are kept in sync by our single debounced, allocation-free ResizeObserver
      // & resize listener above, avoiding duplicate ResizeObservers and per-event debounce closures.
      autoResize: false,
      autoRaf: false,
      anchors: false,
      autoToggle: false,
      stopInertiaOnNavigate: false,
      allowNestedScroll: true,
      respectReducedMotion: true,
      prevent: shouldPreventLenis,
      virtualScroll: normalizeVirtualScroll,
    });

    unsubscribeLenisScroll = instance.on("scroll", (current) => {
      if (suppressInternalSyncEmit || isStopped) return;
      if (!stageMaxScrollMeasured && current.scroll > 0) {
        ensureStageLimitsMeasured();
      }
      notify(
        computeStageProgress(current.scroll),
        current.scroll,
        current.velocity,
      );
    });

    lenis = instance;
    // Reuse the Dimensions pass Lenis constructor just executed instead of running a
    // second synchronous dimensions.resize() + getBoundingClientRect() during Hero cold boot.
    if (isInitialBoot && isColdHeroBoot) {
      cachedViewportW = Math.max(
        instance.dimensions?.width || window.innerWidth,
        1,
      );
      cachedViewportH = Math.max(
        instance.dimensions?.height || window.innerHeight,
        1,
      );
      const lenisLimit = Number.isFinite(instance.limit)
        ? Math.max(instance.limit, 0)
        : 0;
      const estimatedStage = Math.max(
        Math.round(cachedViewportH * DEFAULT_STAGE_VIEWPORT_TRAVEL),
        1,
      );
      cachedMaxScroll = lenisLimit > 0 ? lenisLimit : estimatedStage;
      cachedStageMaxScroll =
        lenisLimit > 0 ? Math.min(estimatedStage, lenisLimit) : estimatedStage;
      limitsMeasured = lenisLimit > 0;
      stageMaxScrollMeasured = false;
    } else {
      refreshCachedScrollLimits(false);
    }
    if (isStopped) {
      suppressInternalSyncEmit = true;
      try {
        instance.stop();
        if (lockedScrollY !== null) {
          instance.animatedScroll = lockedScrollY;
          instance.targetScroll = lockedScrollY;
          instance.velocity = 0;
        }
      } finally {
        suppressInternalSyncEmit = false;
      }
    } else if (isDocumentHidden()) {
      isHiddenPaused = true;
      suppressInternalSyncEmit = true;
      try {
        instance.stop();
      } finally {
        suppressInternalSyncEmit = false;
      }
    }
  };

  const applyScrollLockStyle = (locked: boolean): void => {
    const docEl = document.documentElement;
    if (!docEl) return;
    if (locked) {
      if (savedHtmlOverflow === null) {
        savedHtmlOverflow = docEl.style.overflow;
      }
      // Use "hidden" (never "clip") so Chromium preserves position:fixed hit-testing when scrollY > 0.
      docEl.style.overflow = "hidden";
    } else if (savedHtmlOverflow !== null) {
      if (savedHtmlOverflow) {
        docEl.style.overflow = savedHtmlOverflow;
      } else {
        docEl.style.removeProperty("overflow");
      }
      savedHtmlOverflow = null;
    }
  };

  const syncMotionMode = (isInitialBoot = false): void => {
    if (disposed) return;
    if (prefersReducedMotion) {
      destroyLenisInstance();
      attachNativeFallback(isInitialBoot);
    } else {
      detachNativeFallback();
      mountLenisInstance(isInitialBoot);
    }
  };

  const onReducedMotionChange = (event: MediaQueryListEvent): void => {
    if (disposed) return;
    prefersReducedMotion = event.matches;
    syncMotionMode(false);
    if (!isStopped) {
      const currentY = getCurrentScrollY();
      notify(computeStageProgress(currentY), currentY, 0);
    }
  };

  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", onReducedMotionChange);
    } else if (typeof reducedMotionQuery.addListener === "function") {
      reducedMotionQuery.addListener(onReducedMotionChange);
    }
  }

  syncMotionMode(true);

  // Align initial deep-links to in-flow anchors (#build-log, #site-footer) or
  // stage-section aliases (#what-stage, #build-stage, #action-stage, #why-stage)
  // if synchronous app bootstrap did not already claim the initial hash.
  const initialFlowHash = window.location.hash;
  if (
    initialFlowHash &&
    initialFlowHash !== "#" &&
    safeDecodeHashId(initialFlowHash).toLowerCase() !== "top"
  ) {
    const revAtInit = scrollToRevision;
    queueMicrotask(() => {
      if (disposed || isStopped || scrollToRevision !== revAtInit) return;
      refreshCachedScrollLimits(true);
      const flowTarget = resolveFlowAnchorTarget(initialFlowHash);
      if (flowTarget) {
        performScrollTo(
          flowTarget.targetY,
          { immediate: true },
          initialFlowHash,
          true,
        );
        return;
      }
      const chapterTarget = resolveChapterHashTarget(initialFlowHash);
      if (chapterTarget) {
        performScrollTo(chapterTarget.targetY, { immediate: true }, undefined, true);
      }
    });
  }

  return {
    raf(timeMs: number): void {
      if (disposed) return;
      if (lenis) {
        stepLenisRaf(timeMs);
      }
    },

    setExternallyDriven(_enabled: boolean): void {
      // Strictly externally driven via the single gsap.ticker (zero internal rAF loops).
    },

    isExternallyDriven(): boolean {
      return externallyDriven;
    },

    getProgress(): number {
      return computeStageProgress(getCurrentScrollY());
    },

    getStageProgress(): number {
      return computeStageProgress(getCurrentScrollY());
    },

    getDocumentProgress(): number {
      return computeDocumentProgress(getCurrentScrollY());
    },

    getStageMaxScroll(): number {
      return getEffectiveStageMaxScroll();
    },

    getDocumentMaxScroll(): number {
      return getEffectiveDocumentMaxScroll();
    },

    getScrollY(): number {
      return getCurrentScrollY();
    },

    getVelocity(): number {
      if (lenis) {
        return Number.isFinite(lenis.velocity) ? lenis.velocity : 0;
      }
      return nativeVelocity;
    },

    scrollTo(
      target: number | string | HTMLElement,
      scrollOpts?: LenisScrollToOptions,
    ): void {
      performScrollTo(target, scrollOpts);
    },

    stop(): void {
      if (disposed || isStopped) return;
      const frozenY = Math.max(
        0,
        Math.min(getCurrentScrollY(), getEffectiveDocumentMaxScroll()),
      );
      isStopped = true;
      isHiddenPaused = false;
      isProgrammaticScrolling = false;
      lockedScrollY = frozenY;
      pendingKeyboardScrollSyncUntil = 0;
      clearNativeVelocityTimer();
      nativeVelocity = 0;
      applyScrollLockStyle(true);
      attachLockedScrollGuard();
      if (lenis) {
        suppressInternalSyncEmit = true;
        try {
          lenis.stop();
          lenis.animatedScroll = frozenY;
          lenis.targetScroll = frozenY;
          lenis.velocity = 0;
        } finally {
          suppressInternalSyncEmit = false;
        }
      }
      restoreLockedScrollIfDrifted();
    },

    start(): void {
      if (disposed || !isStopped) return;
      const savedLockedY = lockedScrollY;
      isStopped = false;
      lockedScrollY = null;
      detachLockedScrollGuard();
      applyScrollLockStyle(false);
      needsClockReanchor = true;
      pendingKeyboardScrollSyncUntil = 0;
      lastTrackpadEventMs = -Infinity;
      lastWheelEventMs = -Infinity;
      refreshCachedScrollLimits(true);
      const docMax = getEffectiveDocumentMaxScroll();
      const resumeY = Math.max(
        0,
        Math.min(savedLockedY ?? getSafeWindowScrollY(), docMax),
      );
      if (Math.abs(getSafeWindowScrollY() - resumeY) > 0.5) {
        window.scrollTo({ top: resumeY, left: 0, behavior: "instant" });
      }
      lastNativeScrollY = resumeY;
      nativeVelocity = 0;
      if (isDocumentHidden()) {
        isHiddenPaused = true;
        return;
      }
      isHiddenPaused = false;
      if (lenis) {
        suppressInternalSyncEmit = true;
        try {
          lenis.start();
          lenis.animatedScroll = resumeY;
          lenis.targetScroll = resumeY;
          lenis.velocity = 0;
        } finally {
          suppressInternalSyncEmit = false;
        }
      }
    },

    resize(): void {
      if (disposed) return;
      cancelPendingDebouncedResize();
      if (lenis) {
        // Call lenis.resize() once to update dimensions & sync animatedScroll/targetScroll,
        // then refresh cached stage/document limits without double-resizing dimensions.
        lenis.resize();
        refreshCachedScrollLimits(false);
        return;
      }
      refreshCachedScrollLimits(false);
      const scrollY = getSafeWindowScrollY();
      lastNativeScrollY = scrollY;
      notify(computeStageProgress(scrollY), scrollY, 0);
    },

    onScroll(cb: LenisScrollCallback): () => void {
      if (disposed) return () => {};
      listeners.add(cb);
      listenersDirty = true;
      return () => {
        if (listeners.delete(cb)) {
          listenersDirty = true;
        }
      };
    },

    onProgrammaticScroll(cb: LenisProgrammaticScrollCallback): () => void {
      if (disposed) return () => {};
      programmaticListeners.add(cb);
      programmaticDirty = true;
      return () => {
        if (programmaticListeners.delete(cb)) {
          programmaticDirty = true;
        }
      };
    },

    onScrollInterrupt(cb: LenisScrollInterruptCallback): () => void {
      if (disposed) return () => {};
      interruptListeners.add(cb);
      interruptDirty = true;
      return () => {
        if (interruptListeners.delete(cb)) {
          interruptDirty = true;
        }
      };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      pendingKeyboardScrollSyncUntil = 0;

      if (popStateSyncTimer !== null) {
        window.clearTimeout(popStateSyncTimer);
        popStateSyncTimer = null;
      }
      cancelPendingDebouncedResize();
      clearActiveFlowAnchor();

      maxScrollObserver?.disconnect();
      maxScrollObserver = null;
      window.removeEventListener("resize", onViewportResize);
      visualViewportRef?.removeEventListener(
        "resize",
        onVisualViewportResize,
      );
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("touchcancel", onWindowTouchCancel);
      document.removeEventListener("click", onAnchorClick);
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyboardScrollKeydown);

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

      destroyLenisInstance();
      detachNativeFallback();
      detachLockedScrollGuard();
      lockedScrollY = null;
      if (isStopped) {
        isStopped = false;
        applyScrollLockStyle(false);
      }
      listeners.clear();
      listenerSnapshot = [];
      listenersDirty = false;
      programmaticListeners.clear();
      programmaticSnapshot = [];
      programmaticDirty = false;
      interruptListeners.clear();
      interruptSnapshot = [];
      interruptDirty = false;
    },
  };
}
