/**
 * Desktop precision hairline cursor.
 *
 * Renders a lightweight, compositor-only (`transform: translate3d` + `opacity`)
 * trailing 1px industrial hairline ring, subtle 4-axis calibration ticks, quiet
 * part hint, and center micro-dot on desktop fine-pointer devices while strictly
 * preserving the native OS cursor everywhere (`cursor: none` is never applied).
 *
 * Guarantees:
 * - Unmounted and strictly parked off-screen (-200, -200, opacity 0, visibility
 *   hidden, will-change: auto) until the first real in-viewport desktop mousemove
 *   event (preserving 0 bright pixels in the top-left [0..44] hero corner).
 * - Zero-lag suppression of `#luxury-cursor` `[data-precision-cursor='label']`
 *   (opacity: 0, textContent: '') whenever `#hover-pin` or `#component-callout`
 *   is active, or over modals, drawers, inputs, selects, buttons, links, Hero
 *   magnetic CTA, or UI panels.
 * - Strictly suppresses over native buttons, links, magnetic CTAs, inputs,
 *   selects, textareas, editorial copy panels, drawers, modals, dialogs, media
 *   controls, and UI panels while keeping the native OS cursor 100% visible,
 *   with explicit interactive reticle feedback on `#nav-talk-pyro`,
 *   `#nav-connect-pyro`, and `.action-phase-pill`.
 * - Completely disabled (zero rAF, zero listeners, zero DOM artifacts) on
 *   coarse/touch pointers, narrow viewports (<= 960px), and
 *   `prefers-reduced-motion: reduce` (including live runtime changes).
 * - Silky 60fps critically-damped spring with zero layout reads on idle frames
 *   that cancels its rAF loop immediately once coordinates settle within
 *   0.15px of target (and only wakes on genuine pointermove), plus cancels
 *   immediately on pointerleave, blur, tab hidden, scroll, or modal open
 *   (0% idle CPU/GPU).
 *
 * Exported symbol names (`createLuxuryCursor`, `LuxuryCursorOptions`,
 * `LuxuryCursorController`) are preserved for backward compatibility.
 */

export interface LuxuryCursorOptions {
  /** Base ring diameter in CSS pixels (default: 14). */
  baseSize?: number;
  /** Expanded native 1:1 ring diameter when hovering interactive targets (default: 28). */
  hoverSize?: number;
  /** Spring damping responsiveness for the trailing hairline ring (default: 20). */
  damping?: number;
  /** Optional custom CSS selector for automatic interactive DOM hover detection. */
  interactiveSelector?: string;
  /** Root container to mount the precision hairline cursor elements into (default: document.body). */
  container?: HTMLElement;
}

export interface LuxuryCursorController {
  /**
   * Programmatically toggle interactive hover expansion (e.g. for 3D raycasted robot components).
   * An optional concise label renders subtly beside the expanded reticle.
   */
  setInteractiveHover: (active: boolean, label?: string) => void;
  /** Returns whether the desktop precision hairline cursor is currently active. */
  isEnabled: () => boolean;
  /** Detach all listeners, stop animation frames, and remove cursor elements. */
  dispose: () => void;
}

const DEFAULT_BASE_SIZE = 14;
const DEFAULT_HOVER_SIZE = 28;
const DEFAULT_DAMPING = 20;
const DOT_SIZE = 2;
const RETICLE_PADDING_PX = 6;
const RETICLE_TICK_LEN_PX = 4;
const OFFSCREEN_COORD = -200;
const OFFSCREEN_TRANSFORM = `translate3d(${OFFSCREEN_COORD}px,${OFFSCREEN_COORD}px,0)`;
const OFFSCREEN_RING_TRANSFORM = `${OFFSCREEN_TRANSFORM} scale(1)`;
const ACTIVE_VIEWPORT_EDGE_PX = 2;
const VIEWPORT_EDGE_GUARD_PX = 24;
const HEADER_CHROME_DEFAULT_HEIGHT_PX = 64;
const HEADER_CHROME_BUFFER_PX = 4;
const INACTIVITY_FADE_MS = 1600;
const FADE_OUT_PARK_MS = 165;
const CLICK_PULSE_DURATION_MS = 120;
const CLICK_PULSE_START_SCALE = 0.86;
const TOUCH_COOLDOWN_MS = 800;
const MIN_DESKTOP_WIDTH_PX = 960;
const IDLE_SLEEP_POS_EPSILON_PX = 0.15;
const IDLE_SLEEP_POS_EPSILON_SQ =
  IDLE_SLEEP_POS_EPSILON_PX * IDLE_SLEEP_POS_EPSILON_PX;
const IDLE_SLEEP_VEL_EPSILON_PX_S = 9;
const IDLE_SLEEP_VEL_EPSILON_SQ =
  IDLE_SLEEP_VEL_EPSILON_PX_S * IDLE_SLEEP_VEL_EPSILON_PX_S;
const IDLE_SLEEP_SCALE_EPSILON = 0.002;
const SETTLE_RAMP_START_MS = 45;
const STATIONARY_SLEEP_MS = 260;
const POINTER_MOVE_EPSILON_PX = 0.15;
const MAX_DT_SECONDS = 0.05;
const OVERLAY_CACHE_TTL_MS = 500;
const LABEL_FADE_IN_TRANSITION =
  "opacity 120ms cubic-bezier(0.22, 1, 0.36, 1)";

// Never obscure native controls, links, buttons, inputs, selects, text panels, video controls, modals, drawers, or nav chrome.
// Native pointer visibility is preserved everywhere (custom styling never hides the system cursor).
// Compile-time string literals avoid module-load Array/join allocations on mobile/touch cold boot.
const NATIVE_FORM_CONTROL_SELECTOR =
  "input, textarea, select, option, optgroup, label, fieldset, datalist, " +
  '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], ' +
  '[contenteditable]:not([contenteditable="false"]), ' +
  '[role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"], ' +
  '[role="slider"], [role="listbox"], [role="checkbox"], [role="radio"], [role="switch"]';

const UI_PANEL_SUPPRESS_SELECTOR =
  "#hud-top, .hud-top, header, nav, footer, #site-footer, " +
  ".hero-title-wrap, .hero-intro-whisper, .hero-ctas, .hero-prototype-mark, " +
  ".hero-prototype-tooltip, .webgl-fallback-card, .what-editorial, .build-header, " +
  ".why-showcase, #build-log, #camera-preset-bar, .camera-preset-bar, " +
  "#signal-legend, .signal-legend, #signal-telemetry-layer, #chapter-dots, " +
  ".chapter-dots, .hud-actions, .hud-menu-wrap, .nav-more-menu, .nav-more-popover, " +
  ".build-bottom-dock, .hw-tools-bar, .hw-view-menu, [data-view-menu], " +
  ".part-index-wrap, .part-rail, .build-stepper, .build-stage-tabs, " +
  ".action-header, .action-mode-switcher, #deploy-scrubber-bar, .deploy-scrubber-bar, " +
  ".deploy-scrubber-row, #command-panel, .command-panel, .phone-bezel, " +
  ".phone-details-disclosure, #cmd-quick-drawer, #cmd-json-drawer, .vision-card, " +
  "#action-vision-overlay, .action-vision-overlay, #action-film-overlay, " +
  ".action-film-overlay, .action-film-frame, .film-topbar, .film-scrubber-wrap, " +
  ".film-scrub-tooltip, .film-beats, .canvas-drag-tooltip, #data-flow-card, " +
  ".data-flow-card, #sequential-part-label, .sequential-part-label, " +
  "[data-sequential-part-label], .motion-part-label, .disassembly-preview-card, " +
  "#spec-drawer, .spec-drawer, .spec-drawer-backdrop, #shortcuts-modal, " +
  ".shortcuts-modal, .shortcuts-modal-backdrop, #media-modal, .media-modal, " +
  ".media-modal-backdrop, #mobile-nav-sheet, .mobile-nav-sheet, #component-callout, " +
  ".component-callout, #tour-banner, .tour-banner, video, audio, iframe, dialog, " +
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="menubar"], ' +
  '[role="toolbar"], [role="tablist"], [aria-modal="true"], [data-cursor-native], ' +
  NATIVE_FORM_CONTROL_SELECTOR;

// Aligned 1:1 with MAGNETIC_CTA_SELECTOR in src/motion/motionSystem.ts plus all native buttons/links
// so the magnetic CTA pull + 1px inner highlight always align cleanly with the native OS pointer.
const NATIVE_CONTROL_SUPPRESS_SELECTOR =
  'a, a[href], area[href], button, [type="button"], [type="submit"], [type="reset"], ' +
  '[role="link"], [role="button"], [role="tab"], [role="menuitem"], ' +
  '[role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], summary, details, ' +
  '[data-magnetic-cta], [data-magnetic-active="true"], #btn-explore-hardware, ' +
  "#btn-toggle-command, .cta-pill, .cta-btn, .cta-btn--primary, .cta-btn--navy, " +
  ".cta-link, .nav-btn, .nav-btn--primary, .nav-btn--navy, .nav-pill, " +
  ".brand-lockup, .skip-link";

const BLOCKING_OVERLAY_SELECTOR =
  "#action-film-overlay, .action-film-overlay, #spec-drawer, .spec-drawer, " +
  "#shortcuts-modal, .shortcuts-modal, #media-modal, .media-modal, " +
  '#mobile-nav-sheet, .mobile-nav-sheet, dialog[open], [role="dialog"][aria-modal="true"], ' +
  '[role="alertdialog"]';

const ENHANCED_INTERACTIVE_SELECTOR =
  "#nav-talk-pyro, #nav-connect-pyro, .action-phase-pill";

const DEFAULT_INTERACTIVE_SELECTOR =
  `[data-cursor-interactive], ${ENHANCED_INTERACTIVE_SELECTOR}`;

const NOOP_CONTROLLER: LuxuryCursorController = {
  setInteractiveHover: () => {},
  isEnabled: () => false,
  dispose: () => {},
};

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" && document.visibilityState === "hidden"
  );
}

function nowMs(): number {
  return typeof performance !== "undefined" &&
    typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function estimateChipWidthPx(text: string): number {
  let width = 18; // 8px left + 8px right padding + 2px border
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    if (
      ch === 32 || // space
      ch === 46 || // .
      ch === 44 || // ,
      ch === 105 || // i
      ch === 108 || // l
      ch === 106 || // j
      ch === 116 || // t
      ch === 102 || // f
      ch === 114 || // r
      ch === 73 // I
    ) {
      width += 4.3;
    } else if ((ch >= 65 && ch <= 90) || ch === 109 || ch === 119) {
      width += 8.2;
    } else {
      width += 7.1;
    }
  }
  return Math.ceil(width);
}

function addMediaChangeListener(
  query: MediaQueryList,
  listener: (event: MediaQueryListEvent) => void,
): void {
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", listener);
  } else if (typeof query.addListener === "function") {
    query.addListener(listener);
  }
}

function removeMediaChangeListener(
  query: MediaQueryList,
  listener: (event: MediaQueryListEvent) => void,
): void {
  if (typeof query.removeEventListener === "function") {
    query.removeEventListener("change", listener);
  } else if (typeof query.removeListener === "function") {
    query.removeListener(listener);
  }
}

export function createLuxuryCursor(
  options: LuxuryCursorOptions = {},
): LuxuryCursorController {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    !document.documentElement ||
    typeof window.matchMedia !== "function"
  ) {
    return NOOP_CONTROLLER;
  }

  // Zero-allocation fast bail on narrow/mobile viewports before any matchMedia calls.
  if (
    typeof window.innerWidth !== "number" ||
    !(window.innerWidth > MIN_DESKTOP_WIDTH_PX)
  ) {
    return NOOP_CONTROLLER;
  }

  // Short-circuit reduced motion, coarse/touch pointers, and non-hover environments
  // with zero listeners, zero MutationObservers, zero rAF, and zero DOM artifacts.
  let reducedMotionQuery: MediaQueryList;
  let coarsePointerQuery: MediaQueryList;
  let hoverNoneQuery: MediaQueryList;
  let desktopHoverQuery: MediaQueryList;
  try {
    reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotionQuery.matches) {
      return NOOP_CONTROLLER;
    }
    coarsePointerQuery = window.matchMedia("(pointer: coarse)");
    if (coarsePointerQuery.matches) {
      return NOOP_CONTROLLER;
    }
    hoverNoneQuery = window.matchMedia("(hover: none)");
    if (hoverNoneQuery.matches) {
      return NOOP_CONTROLLER;
    }
    desktopHoverQuery = window.matchMedia(
      "(hover: hover) and (pointer: fine)",
    );
    if (!desktopHoverQuery.matches) {
      return NOOP_CONTROLLER;
    }
  } catch {
    return NOOP_CONTROLLER;
  }

  const isReducedMotionPreferred = (): boolean => reducedMotionQuery.matches;

  let viewportWidth = window.innerWidth;
  let viewportHeight = window.innerHeight;

  const isDesktopEnvironmentSupported = (): boolean =>
    viewportWidth > MIN_DESKTOP_WIDTH_PX &&
    !isReducedMotionPreferred() &&
    !coarsePointerQuery.matches &&
    !hoverNoneQuery.matches &&
    desktopHoverQuery.matches;

  const baseSize = Math.max(8, options.baseSize ?? DEFAULT_BASE_SIZE);
  const hoverSize = Math.max(baseSize, options.hoverSize ?? DEFAULT_HOVER_SIZE);
  const idleScale = baseSize / hoverSize;
  const reticleSize = hoverSize + RETICLE_PADDING_PX;
  const damping = Math.max(1, options.damping ?? DEFAULT_DAMPING);
  const interactiveSelector = options.interactiveSelector
    ? `${options.interactiveSelector}, ${ENHANCED_INTERACTIVE_SELECTOR}`
    : DEFAULT_INTERACTIVE_SELECTOR;
  const mountTarget = options.container ?? document.body;

  let disposed = false;
  let enabled = true;
  let visible = false;
  let pointerIdle = false;
  let suppressedInPanel = false;
  let overEnhancedInteractive = false;
  let hasPointerPosition = false;
  let pressed = false;
  let domHover = false;
  let domLabel = "";
  let externalHover = false;
  let externalLabel = "";
  let labelVisible = false;
  let reticleVisible = false;
  let lastTouchTimeMs = -Infinity;
  let lastInspectedTarget: EventTarget | null = null;

  const baseSpringOmega = Math.max(16, damping * 1.65);

  let targetX = OFFSCREEN_COORD;
  let targetY = OFFSCREEN_COORD;
  let ringX = OFFSCREEN_COORD;
  let ringY = OFFSCREEN_COORD;
  let velX = 0;
  let velY = 0;
  let currentScale = idleScale;
  let targetScale = idleScale;

  let rafId = 0;
  let idleTimerId = 0;
  let hideParkTimerId = 0;
  let lastTimestamp = -1;
  let clickPulseStartMs = 0;
  let lastActivityMs = 0;
  let stationaryElapsedMs = 0;
  let isParkedOffscreen = true;
  let labelParkedOffscreen = true;
  let disabledByTouch = false;
  let touchWakeListenerAttached = false;

  let cachedHeaderEl: HTMLElement | null = null;
  let headerLookupDone = false;
  let cachedCalloutEl: HTMLElement | null = null;
  let cachedHoverPinEl: HTMLElement | null = null;
  let calloutObserver: MutationObserver | null = null;
  let observedCalloutEl: HTMLElement | null = null;
  let hoverPinObserver: MutationObserver | null = null;
  let observedHoverPinEl: HTMLElement | null = null;
  let bodyModalObserver: MutationObserver | null = null;
  let cachedHeaderHeight = HEADER_CHROME_DEFAULT_HEIGHT_PX;
  let cachedOverlays: HTMLElement[] | null = null;
  let cachedVideos: HTMLVideoElement[] | null = null;
  let cachedOverlayBlocked = false;
  let lastOverlayScanMs = -Infinity;
  let cachedLabelText = "";
  let cachedLabelWidth = 0;
  let lastRootVisible = false;
  let lastInteractiveState = false;
  let lastRingOpacity = "";
  let lastReticleOpacity = "";
  let lastDotOpacity = "";
  let lastLabelOpacity = "";
  let lastRingTransform = "";
  let lastReticleTransform = "";
  let lastDotTransform = "";
  let lastLabelTransform = "";

  let root: HTMLDivElement | null = null;
  let ring: HTMLDivElement | null = null;
  let reticle: HTMLDivElement | null = null;
  let dot: HTMLDivElement | null = null;
  let labelEl: HTMLDivElement | null = null;
  let mounted = false;
  let activeListenersAttached = false;

  const invalidateOverlayCache = (): void => {
    lastOverlayScanMs = -Infinity;
  };

  const refreshOverlayCachesIfStale = (): void => {
    const now = nowMs();
    if (
      cachedOverlays !== null &&
      cachedVideos !== null &&
      now - lastOverlayScanMs < OVERLAY_CACHE_TTL_MS
    ) {
      return;
    }
    lastOverlayScanMs = now;
    if (typeof document.querySelectorAll !== "function") {
      cachedOverlays = [];
      cachedVideos = [];
      return;
    }
    cachedOverlays = Array.from(
      document.querySelectorAll<HTMLElement>(BLOCKING_OVERLAY_SELECTOR),
    );
    cachedVideos = Array.from(
      document.querySelectorAll<HTMLVideoElement>("video"),
    );
  };

  const isOverlayOrMediaBlockingCached = (): boolean =>
    Boolean(document.body?.classList?.contains("is-modal-open")) ||
    cachedOverlayBlocked;

  const isOverlayOrMediaBlocking = (): boolean => {
    if (document.body?.classList?.contains("is-modal-open")) {
      cachedOverlayBlocked = true;
      return true;
    }
    refreshOverlayCachesIfStale();
    if (cachedOverlays) {
      for (let i = 0; i < cachedOverlays.length; i += 1) {
        const el = cachedOverlays[i];
        if (
          el.isConnected &&
          ((!el.hidden && el.getAttribute("aria-hidden") !== "true") ||
            el.classList?.contains("is-open"))
        ) {
          cachedOverlayBlocked = true;
          return true;
        }
      }
    }
    if (cachedVideos) {
      for (let i = 0; i < cachedVideos.length; i += 1) {
        const video = cachedVideos[i];
        if (video.isConnected && !video.paused && !video.ended) {
          cachedOverlayBlocked = true;
          return true;
        }
      }
    }
    cachedOverlayBlocked = false;
    return false;
  };

  const refreshHeaderMetrics = (): void => {
    const hudEl =
      cachedHeaderEl && cachedHeaderEl.isConnected
        ? cachedHeaderEl
        : typeof document.getElementById === "function"
          ? document.getElementById("hud-top")
          : null;
    cachedHeaderEl = hudEl;
    headerLookupDone = true;
    if (!hudEl || typeof hudEl.getBoundingClientRect !== "function") {
      cachedHeaderHeight = HEADER_CHROME_DEFAULT_HEIGHT_PX;
      return;
    }
    const rect = hudEl.getBoundingClientRect();
    cachedHeaderHeight =
      rect.height > 0
        ? Math.max(HEADER_CHROME_DEFAULT_HEIGHT_PX, Math.ceil(rect.height))
        : HEADER_CHROME_DEFAULT_HEIGHT_PX;
  };

  const getHeaderChromeBottomPx = (): number => {
    let hudEl =
      cachedHeaderEl && cachedHeaderEl.isConnected ? cachedHeaderEl : null;
    if (!hudEl && !headerLookupDone) {
      hudEl =
        typeof document.getElementById === "function"
          ? document.getElementById("hud-top")
          : null;
      cachedHeaderEl = hudEl;
      headerLookupDone = true;
    }
    if (!hudEl) {
      return VIEWPORT_EDGE_GUARD_PX;
    }
    if (
      hudEl.classList?.contains("is-header-hidden") ||
      hudEl.dataset.hidden === "true"
    ) {
      return VIEWPORT_EDGE_GUARD_PX;
    }
    return cachedHeaderHeight + HEADER_CHROME_BUFFER_PX;
  };

  const isInsideActiveViewport = (clientX: number, clientY: number): boolean => {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return false;
    }
    const vw = viewportWidth;
    const vh = viewportHeight;
    return (
      clientX > ACTIVE_VIEWPORT_EDGE_PX &&
      clientY > ACTIVE_VIEWPORT_EDGE_PX &&
      clientX < vw - ACTIVE_VIEWPORT_EDGE_PX &&
      clientY < vh - ACTIVE_VIEWPORT_EDGE_PX
    );
  };

  const isNearEdgeOrHeaderChrome = (
    clientX: number,
    clientY: number,
  ): boolean => {
    const vw = viewportWidth;
    const vh = viewportHeight;
    if (
      clientX <= VIEWPORT_EDGE_GUARD_PX ||
      clientY <= VIEWPORT_EDGE_GUARD_PX ||
      clientX >= vw - VIEWPORT_EDGE_GUARD_PX ||
      clientY >= vh - VIEWPORT_EDGE_GUARD_PX
    ) {
      return true;
    }
    if (clientY <= getHeaderChromeBottomPx()) {
      return true;
    }
    return false;
  };

  const getCalloutElement = (): HTMLElement | null => {
    if (cachedCalloutEl && cachedCalloutEl.isConnected !== false) {
      return cachedCalloutEl;
    }
    if (typeof document.getElementById === "function") {
      const byId = document.getElementById("component-callout");
      cachedCalloutEl = byId;
      return byId;
    }
    if (typeof document.querySelector === "function") {
      const bySelector = document.querySelector<HTMLElement>(
        "#component-callout",
      );
      cachedCalloutEl = bySelector;
      return bySelector;
    }
    cachedCalloutEl = null;
    return null;
  };

  const getHoverPinElement = (): HTMLElement | null => {
    if (cachedHoverPinEl && cachedHoverPinEl.isConnected !== false) {
      return cachedHoverPinEl;
    }
    if (typeof document.getElementById === "function") {
      const byId = document.getElementById("hover-pin");
      cachedHoverPinEl = byId;
      return byId;
    }
    if (typeof document.querySelector === "function") {
      const bySelector = document.querySelector<HTMLElement>("#hover-pin");
      cachedHoverPinEl = bySelector;
      return bySelector;
    }
    cachedHoverPinEl = null;
    return null;
  };

  const isOverlayElementActive = (
    el: HTMLElement | null,
    activeFallbackSelector: string,
  ): boolean => {
    if (!el) {
      if (
        typeof document.getElementById !== "function" &&
        typeof document.querySelector === "function"
      ) {
        const activeMatch = document.querySelector<HTMLElement>(
          activeFallbackSelector,
        );
        if (
          activeMatch &&
          activeMatch.isConnected !== false &&
          !activeMatch.hidden &&
          activeMatch.style?.display !== "none"
        ) {
          return true;
        }
      }
      return false;
    }
    if (
      el.isConnected === false ||
      el.hidden ||
      el.style?.display === "none"
    ) {
      return false;
    }
    if (el.classList && typeof el.classList.contains === "function") {
      return el.classList.contains("is-active");
    }
    const className = typeof el.className === "string" ? el.className : "";
    return /\bis-active\b/.test(className);
  };

  // Deduplicates the cursor's floating part label whenever either #hover-pin
  // or the single-part #component-callout card + 1px leader line is active (SPEC §3.7 & §4.8).
  const isPartOverlayActive = (): boolean =>
    isOverlayElementActive(
      getCalloutElement(),
      "#component-callout.is-active",
    ) || isOverlayElementActive(getHoverPinElement(), "#hover-pin.is-active");

  const isSyntheticEvent = (event: Event): boolean =>
    "isTrusted" in event && event.isTrusted === false;

  const ensureElements = (): void => {
    if (root) return;

    const halfHover = hoverSize / 2;
    const halfReticle = reticleSize / 2;
    const halfDot = DOT_SIZE / 2;

    // Precision hairline cursor overlay container (zero layout participation, never hides native cursor)
    const nextRoot = document.createElement("div");
    nextRoot.id = "luxury-cursor";
    nextRoot.setAttribute("aria-hidden", "true");
    nextRoot.dataset.precisionCursor = "root";
    nextRoot.style.cssText = [
      "position:fixed",
      "inset:0",
      "pointer-events:none",
      "z-index:2147483640",
      "overflow:hidden",
      "contain:strict",
      "user-select:none",
      "opacity:0",
      "visibility:hidden",
      `transform:${OFFSCREEN_TRANSFORM}`,
    ].join(";");

    // Native 1:1 crisp 1px industrial ring at hoverSize (scaled down cleanly when idle; zero upscale blur)
    const nextRing = document.createElement("div");
    nextRing.dataset.precisionCursor = "ring";
    nextRing.style.cssText = [
      "position:fixed",
      "top:0",
      "left:0",
      `width:${hoverSize}px`,
      `height:${hoverSize}px`,
      `margin-left:${-halfHover}px`,
      `margin-top:${-halfHover}px`,
      "border-radius:9999px",
      "box-sizing:border-box",
      "border:1px solid rgba(243, 244, 246, 0.56)",
      "background:transparent",
      "opacity:0",
      "visibility:hidden",
      "will-change:auto",
      "transition:opacity 150ms cubic-bezier(0.22, 1, 0.36, 1)",
      `transform:${OFFSCREEN_RING_TRANSFORM}`,
    ].join(";");

    // Native 1:1 4-axis hairline calibration ticks around the 1px ring for 3D part hover (harmonizes with #hover-pin without doubling)
    const nextReticle = document.createElement("div");
    nextReticle.dataset.precisionCursor = "reticle";
    nextReticle.style.cssText = [
      "position:fixed",
      "top:0",
      "left:0",
      `width:${reticleSize}px`,
      `height:${reticleSize}px`,
      `margin-left:${-halfReticle}px`,
      `margin-top:${-halfReticle}px`,
      "box-sizing:border-box",
      "opacity:0",
      "visibility:hidden",
      "will-change:auto",
      "transition:opacity 140ms cubic-bezier(0.22, 1, 0.36, 1)",
      `transform:${OFFSCREEN_RING_TRANSFORM}`,
    ].join(";");

    const tickColor = "rgba(243, 244, 246, 0.46)";
    const tickSpecs = [
      `top:0;left:50%;width:1px;height:${RETICLE_TICK_LEN_PX}px;margin-left:-0.5px;background:${tickColor}`,
      `bottom:0;left:50%;width:1px;height:${RETICLE_TICK_LEN_PX}px;margin-left:-0.5px;background:${tickColor}`,
      `left:0;top:50%;width:${RETICLE_TICK_LEN_PX}px;height:1px;margin-top:-0.5px;background:${tickColor}`,
      `right:0;top:50%;width:${RETICLE_TICK_LEN_PX}px;height:1px;margin-top:-0.5px;background:${tickColor}`,
    ];
    for (let i = 0; i < tickSpecs.length; i += 1) {
      const tickMark = document.createElement("div");
      tickMark.style.cssText = ["position:absolute", tickSpecs[i]].join(";");
      nextReticle.appendChild(tickMark);
    }

    // Quiet center reference micro-dot (tracks exact pointer with zero lag, softens on 3D hover to avoid doubling #hover-pin)
    const nextDot = document.createElement("div");
    nextDot.dataset.precisionCursor = "dot";
    nextDot.style.cssText = [
      "position:fixed",
      "top:0",
      "left:0",
      `width:${DOT_SIZE}px`,
      `height:${DOT_SIZE}px`,
      `margin-left:${-halfDot}px`,
      `margin-top:${-halfDot}px`,
      "border-radius:9999px",
      "background:var(--ink, #F3F4F6)",
      "opacity:0",
      "visibility:hidden",
      "will-change:auto",
      "transition:opacity 140ms ease",
      `transform:${OFFSCREEN_TRANSFORM}`,
    ].join(";");

    // Quiet part hint for 3D components / tagged controls (Archivo, 13px floor, sentence case, 8px chip radius, no backdrop-filter)
    const nextLabel = document.createElement("div");
    nextLabel.dataset.precisionCursor = "label";
    nextLabel.style.cssText = [
      "position:fixed",
      "top:0",
      "left:0",
      "padding:3px 8px",
      "border-radius:8px",
      "background:rgba(13, 16, 21, 0.88)",
      "border:1px solid var(--line, rgba(255, 255, 255, 0.08))",
      "color:rgba(243, 244, 246, 0.84)",
      'font-family:"Archivo","Archivo Fallback",system-ui,-apple-system,sans-serif',
      "font-size:13px",
      "font-weight:500",
      "font-variant-numeric:tabular-nums",
      "letter-spacing:0.01em",
      "line-height:1.2",
      "white-space:nowrap",
      "opacity:0",
      "visibility:hidden",
      "will-change:auto",
      "transition:none",
      `transform:${OFFSCREEN_TRANSFORM}`,
    ].join(";");

    nextRoot.appendChild(nextRing);
    nextRoot.appendChild(nextReticle);
    nextRoot.appendChild(nextDot);
    nextRoot.appendChild(nextLabel);

    root = nextRoot;
    ring = nextRing;
    reticle = nextReticle;
    dot = nextDot;
    labelEl = nextLabel;
    lastRootVisible = false;
    lastRingOpacity = "0";
    lastReticleOpacity = "0";
    lastDotOpacity = "0";
    lastLabelOpacity = "0";
    lastRingTransform = OFFSCREEN_RING_TRANSFORM;
    lastReticleTransform = OFFSCREEN_RING_TRANSFORM;
    lastDotTransform = OFFSCREEN_TRANSFORM;
    lastLabelTransform = OFFSCREEN_TRANSFORM;
    isParkedOffscreen = true;
    labelParkedOffscreen = true;
  };

  const mount = (): void => {
    if (mounted || disposed || !mountTarget) return;
    ensureElements();
    if (!root) return;
    // Read header metrics BEFORE mutating the DOM to avoid a write-then-read forced layout
    refreshHeaderMetrics();
    mountTarget.appendChild(root);
    mounted = true;
    syncPartOverlayObservers();
    syncBodyModalObserver();
  };

  const unmount = (): void => {
    if (!mounted || !root) return;
    root.remove();
    mounted = false;
  };

  const stopLoop = (): void => {
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTimestamp = -1;
  };

  const clearIdleTimer = (): void => {
    if (idleTimerId !== 0) {
      window.clearTimeout(idleTimerId);
      idleTimerId = 0;
    }
  };

  const clearHideParkTimer = (): void => {
    if (hideParkTimerId !== 0) {
      window.clearTimeout(hideParkTimerId);
      hideParkTimerId = 0;
    }
  };

  const hideLabelElement = (): void => {
    labelVisible = false;
    cachedLabelText = "";
    cachedLabelWidth = 0;
    if (!labelEl) {
      lastLabelOpacity = "0";
      labelParkedOffscreen = true;
      return;
    }
    if (labelEl.textContent !== "") {
      labelEl.textContent = "";
    }
    if (!labelParkedOffscreen || lastLabelOpacity !== "0") {
      // Zero-lag suppression: kill opacity transition so computed opacity drops to 0 immediately
      labelEl.style.transition = "none";
      labelEl.style.opacity = "0";
      labelEl.style.visibility = "hidden";
      labelEl.style.willChange = "auto";
      labelEl.style.transform = OFFSCREEN_TRANSFORM;
      lastLabelOpacity = "0";
      lastLabelTransform = OFFSCREEN_TRANSFORM;
      labelParkedOffscreen = true;
    }
  };

  const parkElementsOffscreen = (): void => {
    clearHideParkTimer();
    targetX = OFFSCREEN_COORD;
    targetY = OFFSCREEN_COORD;
    ringX = OFFSCREEN_COORD;
    ringY = OFFSCREEN_COORD;
    velX = 0;
    velY = 0;
    currentScale = idleScale;
    targetScale = idleScale;
    stationaryElapsedMs = 0;
    reticleVisible = false;
    hideLabelElement();

    if (
      isParkedOffscreen &&
      !lastRootVisible &&
      lastRingOpacity === "0" &&
      lastReticleOpacity === "0" &&
      lastDotOpacity === "0"
    ) {
      return;
    }

    if (root) {
      root.style.opacity = "0";
      root.style.visibility = "hidden";
      root.style.transform = OFFSCREEN_TRANSFORM;
      lastRootVisible = false;
    }
    if (ring) {
      ring.style.opacity = "0";
      ring.style.visibility = "hidden";
      ring.style.willChange = "auto";
      ring.style.transform = OFFSCREEN_RING_TRANSFORM;
      lastRingOpacity = "0";
      lastRingTransform = OFFSCREEN_RING_TRANSFORM;
    }
    if (reticle) {
      reticle.style.opacity = "0";
      reticle.style.visibility = "hidden";
      reticle.style.willChange = "auto";
      reticle.style.transform = OFFSCREEN_RING_TRANSFORM;
      lastReticleOpacity = "0";
      lastReticleTransform = OFFSCREEN_RING_TRANSFORM;
    }
    if (dot) {
      dot.style.opacity = "0";
      dot.style.visibility = "hidden";
      dot.style.willChange = "auto";
      dot.style.transform = OFFSCREEN_TRANSFORM;
      lastDotOpacity = "0";
      lastDotTransform = OFFSCREEN_TRANSFORM;
    }
    isParkedOffscreen = true;
  };

  const computeTargetScale = (): number => {
    const isInteractive = externalHover || domHover;
    const baseTarget = isInteractive ? 1 : idleScale;
    return pressed ? baseTarget * 0.88 : baseTarget;
  };

  const isWithinSleepBand = (): boolean => {
    if (clickPulseStartMs !== 0) return false;
    const dx = targetX - ringX;
    const dy = targetY - ringY;
    const speedSq = velX * velX + velY * velY;
    return (
      dx * dx + dy * dy <= IDLE_SLEEP_POS_EPSILON_SQ &&
      speedSq <= IDLE_SLEEP_VEL_EPSILON_SQ &&
      Math.abs(targetScale - currentScale) <= IDLE_SLEEP_SCALE_EPSILON
    );
  };

  const activeLabelText = (allowDomRefresh = false): string => {
    // Suppress duplicate floating text label whenever #hover-pin or #component-callout is active
    // or while over a modal/drawer/input/select/button/link/panel.
    if (
      suppressedInPanel ||
      isPartOverlayActive() ||
      (allowDomRefresh
        ? isOverlayOrMediaBlocking()
        : isOverlayOrMediaBlockingCached())
    ) {
      return "";
    }
    if (externalHover && externalLabel) return externalLabel;
    if (domHover && domLabel) return domLabel;
    return "";
  };

  const canRenderVisible = (): boolean =>
    !disposed &&
    enabled &&
    !isReducedMotionPreferred() &&
    visible &&
    hasPointerPosition &&
    !pointerIdle &&
    !suppressedInPanel &&
    !isDocumentHidden();

  const syncVisualState = (): void => {
    const isInteractive = externalHover || domHover;
    targetScale = computeTargetScale();

    if (!root || !ring || !reticle || !dot || !labelEl) {
      labelVisible = false;
      reticleVisible = false;
      stopLoop();
      return;
    }

    if (!canRenderVisible()) {
      hideLabelElement();
      if (lastInteractiveState) {
        delete root.dataset.interactive;
        lastInteractiveState = false;
      }
      if (lastRootVisible || root.style.visibility !== "hidden") {
        root.style.opacity = "0";
        root.style.visibility = "hidden";
        root.style.transform = OFFSCREEN_TRANSFORM;
        lastRootVisible = false;
      }
      if (lastRingOpacity !== "0" || ring.style.visibility !== "hidden") {
        ring.style.opacity = "0";
        ring.style.visibility = "hidden";
        ring.style.willChange = "auto";
        ring.style.transform = OFFSCREEN_RING_TRANSFORM;
        lastRingOpacity = "0";
        lastRingTransform = OFFSCREEN_RING_TRANSFORM;
      }
      if (lastReticleOpacity !== "0" || reticle.style.visibility !== "hidden") {
        reticle.style.opacity = "0";
        reticle.style.visibility = "hidden";
        reticle.style.willChange = "auto";
        reticle.style.transform = OFFSCREEN_RING_TRANSFORM;
        lastReticleOpacity = "0";
        lastReticleTransform = OFFSCREEN_RING_TRANSFORM;
      }
      if (lastDotOpacity !== "0" || dot.style.visibility !== "hidden") {
        dot.style.opacity = "0";
        dot.style.visibility = "hidden";
        dot.style.willChange = "auto";
        dot.style.transform = OFFSCREEN_TRANSFORM;
        lastDotOpacity = "0";
        lastDotTransform = OFFSCREEN_TRANSFORM;
      }
      reticleVisible = false;
      isParkedOffscreen = true;
      stopLoop();
      return;
    }

    clearHideParkTimer();
    isParkedOffscreen = false;

    if (!lastRootVisible) {
      root.style.transform = "none";
      root.style.visibility = "visible";
      root.style.opacity = "1";
      lastRootVisible = true;
    }

    if (isInteractive !== lastInteractiveState) {
      if (isInteractive) {
        root.dataset.interactive = "true";
      } else {
        delete root.dataset.interactive;
      }
      lastInteractiveState = isInteractive;
    }

    if (lastRingOpacity !== "1") {
      ring.style.willChange = "transform,opacity";
      ring.style.visibility = "visible";
      ring.style.opacity = "1";
      lastRingOpacity = "1";
    }

    // Crisp 1:1 4-axis hairline calibration ticks frame hovered interactive targets (compositor opacity only)
    const nextReticleOpacity = isInteractive ? "1" : "0";
    if (nextReticleOpacity !== lastReticleOpacity) {
      if (isInteractive && hasPointerPosition) {
        // Position reticle synchronously before flipping visibility so it never flashes at stale coordinates
        const hoverProgress =
          idleScale < 1
            ? Math.max(
                0,
                Math.min(1, (currentScale - idleScale) / (1 - idleScale)),
              )
            : 1;
        const reticleScale = 0.9 + 0.1 * hoverProgress;
        const nextReticleTransform = `translate3d(${ringX.toFixed(2)}px,${ringY.toFixed(2)}px,0) scale(${reticleScale.toFixed(4)})`;
        if (nextReticleTransform !== lastReticleTransform) {
          reticle.style.transform = nextReticleTransform;
          lastReticleTransform = nextReticleTransform;
        }
      }
      reticle.style.willChange = isInteractive ? "transform,opacity" : "auto";
      reticle.style.visibility = isInteractive ? "visible" : "hidden";
      reticle.style.opacity = nextReticleOpacity;
      lastReticleOpacity = nextReticleOpacity;
    }
    reticleVisible = isInteractive;

    // Step center dot back softly on interactive hover so it never visually doubles against #hover-pin::before
    const nextDotOpacity = isInteractive ? "0.42" : "0.72";
    if (nextDotOpacity !== lastDotOpacity) {
      dot.style.willChange = "transform,opacity";
      dot.style.visibility = "visible";
      dot.style.opacity = nextDotOpacity;
      lastDotOpacity = nextDotOpacity;
    }

    const nextLabel = activeLabelText(false);
    if (nextLabel) {
      if (cachedLabelText !== nextLabel) {
        cachedLabelText = nextLabel;
        labelEl.textContent = nextLabel;
        // Estimate width arithmetically to avoid any synchronous layout flush during hover transitions
        cachedLabelWidth = estimateChipWidthPx(nextLabel);
      }
      if (lastLabelOpacity !== "1" || labelEl.style.visibility !== "visible") {
        labelEl.style.willChange = "transform,opacity";
        labelEl.style.transition = LABEL_FADE_IN_TRANSITION;
        labelEl.style.visibility = "visible";
        labelEl.style.opacity = "1";
        lastLabelOpacity = "1";
        labelParkedOffscreen = false;
      }
      labelVisible = true;
    } else {
      hideLabelElement();
    }
  };

  // Single-timer inactivity fade (avoids per-mousemove clearTimeout/setTimeout churn)
  const scheduleIdleFade = (): void => {
    pointerIdle = false;
    if (idleTimerId !== 0) return;
    const armTimer = (delayMs: number): void => {
      idleTimerId = window.setTimeout(() => {
        idleTimerId = 0;
        if (disposed || !visible) return;
        const elapsed = nowMs() - lastActivityMs;
        if (elapsed < INACTIVITY_FADE_MS - 16) {
          armTimer(Math.max(32, INACTIVITY_FADE_MS - elapsed));
          return;
        }
        fadeOutGracefully();
      }, delayMs);
    };
    armTimer(INACTIVITY_FADE_MS);
  };

  const fadeOutGracefully = (): void => {
    clearIdleTimer();
    stopLoop();
    const hadVisiblePosition = mounted && visible && hasPointerPosition;
    pointerIdle = true;
    visible = false;
    hasPointerPosition = false;
    velX = 0;
    velY = 0;
    stationaryElapsedMs = 0;
    pressed = false;
    clickPulseStartMs = 0;
    reticleVisible = false;
    hideLabelElement();

    if (!hadVisiblePosition || !root || !ring || !reticle || !dot || !labelEl) {
      parkElementsOffscreen();
      return;
    }

    // Smoothly fade opacity to 0 at the last valid in-viewport coordinates (never jumping to 0,0),
    // then park off-screen + visibility:hidden once the 150ms fade finishes.
    isParkedOffscreen = false;
    ring.style.opacity = "0";
    lastRingOpacity = "0";
    reticle.style.opacity = "0";
    lastReticleOpacity = "0";
    dot.style.opacity = "0";
    lastDotOpacity = "0";

    clearHideParkTimer();
    hideParkTimerId = window.setTimeout(() => {
      hideParkTimerId = 0;
      if (!disposed && !canRenderVisible()) {
        parkElementsOffscreen();
      }
    }, FADE_OUT_PARK_MS);
  };

  const computeClickPulseScale = (currentMs: number): number => {
    if (clickPulseStartMs === 0) return 1;
    const elapsed = Math.max(
      currentMs - clickPulseStartMs,
      stationaryElapsedMs,
    );
    if (elapsed >= CLICK_PULSE_DURATION_MS) {
      clickPulseStartMs = 0;
      return 1;
    }
    const progress = Math.max(
      0,
      Math.min(1, elapsed / CLICK_PULSE_DURATION_MS),
    );
    const eased = 1 - Math.pow(1 - progress, 3);
    return CLICK_PULSE_START_SCALE + (1 - CLICK_PULSE_START_SCALE) * eased;
  };

  const applyTransforms = (pulseScale = 1): void => {
    if (!ring || !reticle || !dot || !labelEl || !hasPointerPosition) return;
    const renderScale = currentScale * pulseScale;
    const rx = ringX.toFixed(2);
    const ry = ringY.toFixed(2);
    const nextRingTransform = `translate3d(${rx}px,${ry}px,0) scale(${renderScale.toFixed(4)})`;
    if (nextRingTransform !== lastRingTransform) {
      ring.style.transform = nextRingTransform;
      lastRingTransform = nextRingTransform;
    }
    const nextDotTransform = `translate3d(${targetX.toFixed(2)}px,${targetY.toFixed(2)}px,0)`;
    if (nextDotTransform !== lastDotTransform) {
      dot.style.transform = nextDotTransform;
      lastDotTransform = nextDotTransform;
    }
    if (reticleVisible || externalHover || domHover) {
      const hoverProgress =
        idleScale < 1
          ? Math.max(0, Math.min(1, (currentScale - idleScale) / (1 - idleScale)))
          : 1;
      const reticleScale = (0.9 + 0.1 * hoverProgress) * pulseScale;
      const nextReticleTransform = `translate3d(${rx}px,${ry}px,0) scale(${reticleScale.toFixed(4)})`;
      if (nextReticleTransform !== lastReticleTransform) {
        reticle.style.transform = nextReticleTransform;
        lastReticleTransform = nextReticleTransform;
      }
    }
    if (labelVisible) {
      if (isPartOverlayActive() || activeLabelText(false).length === 0) {
        hideLabelElement();
      } else {
        const halfSpan = reticleSize * 0.5 + 10;
        const canPlaceLeft = ringX - halfSpan - cachedLabelWidth >= 12;
        const canPlaceRight =
          ringX + halfSpan + cachedLabelWidth + 12 <= viewportWidth;
        const placeLeft = !canPlaceRight && canPlaceLeft;
        const labelOffsetX = placeLeft
          ? Math.max(8, ringX - halfSpan - cachedLabelWidth)
          : Math.min(viewportWidth - cachedLabelWidth - 8, ringX + halfSpan);
        const labelOffsetY = Math.max(
          8,
          Math.min(viewportHeight - 36, ringY - 12),
        );
        const nextLabelTransform = `translate3d(${labelOffsetX.toFixed(2)}px,${labelOffsetY.toFixed(2)}px,0)`;
        if (nextLabelTransform !== lastLabelTransform) {
          labelEl.style.transform = nextLabelTransform;
          lastLabelTransform = nextLabelTransform;
        }
        labelParkedOffscreen = false;
      }
    }
  };

  const disconnectCalloutObserver = (): void => {
    if (calloutObserver) {
      calloutObserver.disconnect();
      calloutObserver = null;
    }
    observedCalloutEl = null;
  };

  const disconnectHoverPinObserver = (): void => {
    if (hoverPinObserver) {
      hoverPinObserver.disconnect();
      hoverPinObserver = null;
    }
    observedHoverPinEl = null;
  };

  const disconnectPartOverlayObservers = (): void => {
    disconnectCalloutObserver();
    disconnectHoverPinObserver();
  };

  const handlePartOverlayMutation = (): void => {
    if (disposed || !enabled) return;
    if (isPartOverlayActive()) {
      // Suppress duplicate floating label synchronously before paint without disturbing the 1px reticle or waking rAF
      hideLabelElement();
      return;
    }
    if (canRenderVisible() && activeLabelText().length > 0) {
      syncVisualState();
      applyTransforms(1);
    }
  };

  const disconnectBodyModalObserver = (): void => {
    if (bodyModalObserver) {
      bodyModalObserver.disconnect();
      bodyModalObserver = null;
    }
  };

  const handleBodyClassMutation = (): void => {
    if (disposed || !enabled) return;
    invalidateOverlayCache();
    if (document.body?.classList?.contains("is-modal-open")) {
      hideTransiently();
    }
  };

  const syncBodyModalObserver = (): void => {
    if (
      disposed ||
      !enabled ||
      !document.body ||
      typeof MutationObserver !== "function"
    ) {
      disconnectBodyModalObserver();
      return;
    }
    if (bodyModalObserver) return;
    try {
      bodyModalObserver = new MutationObserver(handleBodyClassMutation);
      bodyModalObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ["class"],
      });
    } catch {
      disconnectBodyModalObserver();
    }
  };

  const syncPartOverlayObservers = (): void => {
    if (disposed || !enabled || typeof MutationObserver !== "function") {
      disconnectPartOverlayObservers();
      return;
    }

    const calloutEl = getCalloutElement();
    if (!calloutEl || calloutEl.isConnected === false) {
      disconnectCalloutObserver();
    } else if (!calloutObserver || observedCalloutEl !== calloutEl) {
      disconnectCalloutObserver();
      try {
        calloutObserver = new MutationObserver(handlePartOverlayMutation);
        calloutObserver.observe(calloutEl, {
          attributes: true,
          attributeFilter: ["class", "hidden", "style", "aria-hidden"],
        });
        observedCalloutEl = calloutEl;
      } catch {
        disconnectCalloutObserver();
      }
    }

    const hoverPinEl = getHoverPinElement();
    if (!hoverPinEl || hoverPinEl.isConnected === false) {
      disconnectHoverPinObserver();
    } else if (!hoverPinObserver || observedHoverPinEl !== hoverPinEl) {
      disconnectHoverPinObserver();
      try {
        hoverPinObserver = new MutationObserver(handlePartOverlayMutation);
        hoverPinObserver.observe(hoverPinEl, {
          attributes: true,
          attributeFilter: ["class", "hidden", "style", "aria-hidden"],
        });
        observedHoverPinEl = hoverPinEl;
      } catch {
        disconnectHoverPinObserver();
      }
    }
  };

  const tick = (rafNow: number): void => {
    rafId = 0;
    if (isReducedMotionPreferred()) {
      if (enabled) setEnabledState(false);
      else stopLoop();
      return;
    }
    if (!canRenderVisible()) {
      stopLoop();
      return;
    }

    const frameNow = Number.isFinite(rafNow) ? rafNow : nowMs();
    const dt =
      lastTimestamp < 0
        ? 1 / 60
        : Math.min(
            MAX_DT_SECONDS,
            Math.max(0.001, (frameNow - lastTimestamp) / 1000),
          );
    lastTimestamp = frameNow;
    stationaryElapsedMs += dt * 1000;

    if (labelVisible && isPartOverlayActive()) {
      hideLabelElement();
    }

    const currentMs = nowMs();
    const idleMs = Math.max(
      lastActivityMs > 0 ? currentMs - lastActivityMs : 0,
      stationaryElapsedMs,
    );

    // Smoothly ramp spring stiffness once stationary (>45ms) so the critically-damped
    // reticle settles naturally within 0.15px with zero overshoot or visual snap.
    const settleProgress =
      idleMs > SETTLE_RAMP_START_MS
        ? Math.min(
            1,
            (idleMs - SETTLE_RAMP_START_MS) /
              (STATIONARY_SLEEP_MS - SETTLE_RAMP_START_MS),
          )
        : 0;
    const omega = baseSpringOmega * (1 + settleProgress * 0.7);
    const springDecay = Math.exp(-omega * dt);

    // Exact analytical critically-damped spring (zero overshoot, C1 smooth at any refresh rate)
    const dx0 = ringX - targetX;
    const dy0 = ringY - targetY;
    const bx = velX + omega * dx0;
    const by = velY + omega * dy0;
    ringX = targetX + (dx0 + bx * dt) * springDecay;
    ringY = targetY + (dy0 + by * dt) * springDecay;
    velX = (velX - omega * bx * dt) * springDecay;
    velY = (velY - omega * by * dt) * springDecay;

    const scaleDamping = damping * (0.95 + settleProgress * 1.15);
    const scaleFactor = 1 - Math.exp(-scaleDamping * dt);
    currentScale += (targetScale - currentScale) * scaleFactor;

    const pulseScale = computeClickPulseScale(currentMs);

    // Cancel rAF immediately once converged within 0.15px (or safety cutoff) for 0% idle CPU/GPU
    const stationaryExpired =
      clickPulseStartMs === 0 && idleMs >= STATIONARY_SLEEP_MS;

    if (isWithinSleepBand() || stationaryExpired) {
      ringX = targetX;
      ringY = targetY;
      velX = 0;
      velY = 0;
      currentScale = targetScale;
      applyTransforms(1);
      stopLoop();
      return;
    }

    applyTransforms(pulseScale);
    rafId = window.requestAnimationFrame(tick);
  };

  const ensureLoop = (): void => {
    if (!canRenderVisible() || rafId !== 0) {
      return;
    }
    if (isWithinSleepBand()) {
      ringX = targetX;
      ringY = targetY;
      velX = 0;
      velY = 0;
      currentScale = targetScale;
      applyTransforms(1);
      return;
    }
    lastTimestamp = -1;
    rafId = window.requestAnimationFrame(tick);
  };

  const resolveTargetElement = (target: EventTarget | null): Element | null => {
    if (target instanceof Element) return target;
    if (
      target &&
      typeof target === "object" &&
      "parentElement" in target &&
      (target as Node).parentElement instanceof Element
    ) {
      return (target as Node).parentElement;
    }
    return null;
  };

  const resolveEnhancedInteractiveElement = (
    targetEl: Element | null,
  ): Element | null => {
    if (!targetEl || typeof targetEl.closest !== "function") {
      return null;
    }
    const enhancedEl = targetEl.closest(ENHANCED_INTERACTIVE_SELECTOR);
    if (!enhancedEl) return null;
    if (
      enhancedEl.getAttribute("disabled") !== null ||
      enhancedEl.getAttribute("aria-disabled") === "true" ||
      enhancedEl.closest(BLOCKING_OVERLAY_SELECTOR) !== null
    ) {
      return null;
    }
    return enhancedEl;
  };

  const inspectDomTarget = (target: EventTarget | null, force = false): void => {
    const targetEl = resolveTargetElement(target);
    if (
      !force &&
      target === lastInspectedTarget &&
      !(
        suppressedInPanel &&
        targetEl !== null &&
        (!targetEl.isConnected ||
          (typeof targetEl.closest === "function" &&
            targetEl.closest('[hidden], [aria-hidden="true"]') !== null))
      )
    ) {
      return;
    }
    lastInspectedTarget = target;

    if (!targetEl || typeof targetEl.closest !== "function") {
      suppressedInPanel = false;
      overEnhancedInteractive = false;
      domHover = false;
      domLabel = "";
      return;
    }

    // Explicit opt-in interactive controls (#nav-talk-pyro, #nav-connect-pyro, .action-phase-pill)
    // receive smooth precision cursor feedback with zero lag while preserving the native OS pointer.
    const enhancedEl = resolveEnhancedInteractiveElement(targetEl);
    if (enhancedEl !== null) {
      suppressedInPanel = false;
      overEnhancedInteractive = true;
      domHover = true;
      domLabel = enhancedEl.getAttribute("data-cursor-label")?.trim() ?? "";
      return;
    }
    overEnhancedInteractive = false;

    // Strictly preserve the native OS cursor over all other buttons, links, magnetic CTAs,
    // inputs, selects, text fields, drawers, modals, dialogs, video controls, and nav/UI panels.
    if (
      targetEl.closest(UI_PANEL_SUPPRESS_SELECTOR) !== null ||
      targetEl.closest(NATIVE_CONTROL_SUPPRESS_SELECTOR) !== null
    ) {
      suppressedInPanel = true;
      domHover = false;
      domLabel = "";
      return;
    }

    suppressedInPanel = false;
    const interactiveEl = targetEl.closest(interactiveSelector);
    domHover = interactiveEl !== null;
    domLabel =
      interactiveEl?.getAttribute("data-cursor-label")?.trim() ?? "";
  };

  const suppressOverPanel = (): void => {
    clearIdleTimer();
    clearHideParkTimer();
    stopLoop();
    pointerIdle = true;
    visible = false;
    hasPointerPosition = false;
    overEnhancedInteractive = false;
    domHover = false;
    domLabel = "";
    pressed = false;
    clickPulseStartMs = 0;
    parkElementsOffscreen();
  };

  const hideTransiently = (): void => {
    suppressedInPanel = false;
    overEnhancedInteractive = false;
    lastInspectedTarget = null;
    suppressOverPanel();
  };

  const handleClickPulse = (event: MouseEvent): void => {
    if (isReducedMotionPreferred()) {
      if (enabled) setEnabledState(false);
      return;
    }
    if (!enabled || disposed || isDocumentHidden() || isSyntheticEvent(event)) {
      return;
    }
    invalidateOverlayCache();
    if (event.detail === 0 && event.clientX === 0 && event.clientY === 0) {
      return;
    }
    if (!isInsideActiveViewport(event.clientX, event.clientY)) {
      hideTransiently();
      return;
    }

    inspectDomTarget(event.target, true);

    if (
      !overEnhancedInteractive &&
      isNearEdgeOrHeaderChrome(event.clientX, event.clientY)
    ) {
      hideTransiently();
      return;
    }

    // Check whether clicking revealed a suppressed overlay, link, or button directly under the pointer
    if (
      !suppressedInPanel &&
      typeof document.elementFromPoint === "function"
    ) {
      const topEl = document.elementFromPoint(event.clientX, event.clientY);
      if (
        topEl &&
        typeof topEl.closest === "function" &&
        resolveEnhancedInteractiveElement(topEl) === null &&
        (topEl.closest(UI_PANEL_SUPPRESS_SELECTOR) !== null ||
          topEl.closest(NATIVE_CONTROL_SUPPRESS_SELECTOR) !== null)
      ) {
        suppressedInPanel = true;
        overEnhancedInteractive = false;
        domHover = false;
        domLabel = "";
      }
    }

    if (suppressedInPanel || isOverlayOrMediaBlocking()) {
      hideTransiently();
      return;
    }

    if (!canRenderVisible()) {
      syncVisualState();
      stopLoop();
      return;
    }

    const now = nowMs();
    clickPulseStartMs = now;
    lastActivityMs = now;
    stationaryElapsedMs = 0;
    scheduleIdleFade();
    syncVisualState();
    applyTransforms(CLICK_PULSE_START_SCALE);
    ensureLoop();
  };

  const handlePointerMove = (event: PointerEvent): void => {
    if (isSyntheticEvent(event)) {
      return;
    }
    if (isReducedMotionPreferred()) {
      if (enabled) setEnabledState(false);
      return;
    }
    if (event.pointerType !== "mouse") {
      if (event.pointerType === "touch") {
        lastTouchTimeMs = nowMs();
        disabledByTouch = true;
        if (enabled) setEnabledState(false);
      } else if (visible || hasPointerPosition || rafId !== 0) {
        hideTransiently();
      }
      return;
    }
    const now = nowMs();
    if (now - lastTouchTimeMs < TOUCH_COOLDOWN_MS) {
      return;
    }
    if (!isDesktopEnvironmentSupported()) {
      if (enabled) setEnabledState(false);
      return;
    }
    if (isDocumentHidden()) {
      hideTransiently();
      return;
    }
    if (!enabled) {
      disabledByTouch = false;
      setEnabledState(true);
    }

    // Never reveal until a genuine fine-pointer move lands inside the active viewport.
    if (!isInsideActiveViewport(event.clientX, event.clientY)) {
      if (visible || hasPointerPosition || rafId !== 0) {
        fadeOutGracefully();
      }
      return;
    }

    const movedSignificantly =
      !hasPointerPosition ||
      Math.abs(event.clientX - targetX) >= POINTER_MOVE_EPSILON_PX ||
      Math.abs(event.clientY - targetY) >= POINTER_MOVE_EPSILON_PX;

    const wasSuppressed = suppressedInPanel;
    const prevDomHover = domHover;
    const prevDomLabel = domLabel;
    inspectDomTarget(event.target);
    if (suppressedInPanel) {
      suppressOverPanel();
      return;
    }
    if (
      !overEnhancedInteractive &&
      isNearEdgeOrHeaderChrome(event.clientX, event.clientY)
    ) {
      if (visible || hasPointerPosition || rafId !== 0) {
        fadeOutGracefully();
      }
      return;
    }
    if (isOverlayOrMediaBlocking()) {
      hideTransiently();
      return;
    }

    // Ignore layout-shift or zero-delta pointermove events at the exact same coordinates
    // so an already-settled or faded ring never wakes rAF without genuine pointer travel.
    if (!movedSignificantly) {
      if (!visible || pointerIdle) {
        return;
      }
      if (domHover !== prevDomHover || domLabel !== prevDomLabel) {
        lastActivityMs = now;
        stationaryElapsedMs = 0;
      }
      syncVisualState();
      if (!isWithinSleepBand() && rafId === 0) {
        ensureLoop();
      }
      return;
    }

    // Lazy-mount DOM elements only on the first genuine in-viewport desktop mouse movement
    if (!mounted) {
      mount();
    }

    const wasHidden =
      !visible || pointerIdle || !hasPointerPosition || wasSuppressed;
    targetX = event.clientX;
    targetY = event.clientY;
    hasPointerPosition = true;
    visible = true;
    lastActivityMs = now;
    stationaryElapsedMs = 0;
    targetScale = computeTargetScale();

    scheduleIdleFade();

    if (wasHidden) {
      // Position at exact pointer coordinates BEFORE flipping visibility/opacity so (0,0) can never flash
      ringX = targetX;
      ringY = targetY;
      velX = 0;
      velY = 0;
      currentScale = targetScale;
      applyTransforms(1);
      syncVisualState();
      applyTransforms(1);
      stopLoop();
      return;
    }

    syncVisualState();
    if (dot) {
      const nextDotTransform = `translate3d(${targetX.toFixed(2)}px,${targetY.toFixed(2)}px,0)`;
      if (nextDotTransform !== lastDotTransform) {
        dot.style.transform = nextDotTransform;
        lastDotTransform = nextDotTransform;
      }
    }
    ensureLoop();
  };

  const handlePointerDown = (event: PointerEvent): void => {
    if (isSyntheticEvent(event)) {
      return;
    }
    if (isReducedMotionPreferred()) {
      if (enabled) setEnabledState(false);
      return;
    }
    if (event.pointerType !== "mouse") {
      if (event.pointerType === "touch") {
        lastTouchTimeMs = nowMs();
        disabledByTouch = true;
        if (enabled) setEnabledState(false);
      } else if (visible || hasPointerPosition || rafId !== 0) {
        hideTransiently();
      }
      return;
    }
    if (!isInsideActiveViewport(event.clientX, event.clientY)) {
      hideTransiently();
      return;
    }
    inspectDomTarget(event.target, true);
    if (
      suppressedInPanel ||
      (!overEnhancedInteractive &&
        isNearEdgeOrHeaderChrome(event.clientX, event.clientY))
    ) {
      hideTransiently();
      return;
    }
    if (!canRenderVisible()) {
      return;
    }
    pressed = true;
    lastActivityMs = nowMs();
    stationaryElapsedMs = 0;
    syncVisualState();
    ensureLoop();
  };

  const handlePointerUp = (event: PointerEvent): void => {
    if (
      !enabled ||
      isSyntheticEvent(event) ||
      event.pointerType !== "mouse" ||
      !pressed
    ) {
      return;
    }
    pressed = false;
    if (!canRenderVisible()) {
      stopLoop();
      return;
    }
    lastActivityMs = nowMs();
    stationaryElapsedMs = 0;
    syncVisualState();
    ensureLoop();
  };

  const handlePointerLeave = (): void => {
    if (!enabled) return;
    suppressedInPanel = false;
    overEnhancedInteractive = false;
    lastInspectedTarget = null;
    domHover = false;
    domLabel = "";
    fadeOutGracefully();
  };

  const handleWindowMouseOut = (event: MouseEvent): void => {
    if (event.relatedTarget === null) {
      handlePointerLeave();
    }
  };

  const handleWindowBlur = (): void => {
    handlePointerLeave();
  };

  const handleVisibilityChange = (): void => {
    if (isDocumentHidden()) {
      stopLoop();
      hideTransiently();
    }
  };

  const handleKeyDown = (): void => {
    invalidateOverlayCache();
  };

  const handleFocusIn = (event: FocusEvent): void => {
    if (!enabled || disposed) return;
    const targetEl = resolveTargetElement(event.target);
    if (!targetEl || typeof targetEl.closest !== "function") return;
    if (
      targetEl.closest(NATIVE_FORM_CONTROL_SELECTOR) !== null ||
      targetEl.closest(BLOCKING_OVERLAY_SELECTOR) !== null
    ) {
      hideTransiently();
    }
  };

  const handleMediaPlay = (event: Event): void => {
    if (!enabled || disposed) return;
    invalidateOverlayCache();
    const target = event.target;
    if (target instanceof Element && target.tagName === "VIDEO") {
      hideTransiently();
    }
  };

  const attachActiveListeners = (): void => {
    if (activeListenersAttached || disposed) return;
    activeListenersAttached = true;
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    window.addEventListener("pointerdown", handlePointerDown, {
      passive: true,
    });
    window.addEventListener("pointerup", handlePointerUp, { passive: true });
    window.addEventListener("pointercancel", handlePointerLeave, {
      passive: true,
    });
    window.addEventListener("pointerleave", handlePointerLeave, {
      passive: true,
    });
    window.addEventListener("click", handleClickPulse, { passive: true });
    window.addEventListener("keydown", handleKeyDown, { passive: true });
    window.addEventListener("scroll", hideTransiently, {
      passive: true,
      capture: true,
    });
    window.addEventListener("wheel", hideTransiently, {
      passive: true,
      capture: true,
    });
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("pagehide", handleWindowBlur);
    window.addEventListener("contextmenu", hideTransiently, { passive: true });
    window.addEventListener("mouseout", handleWindowMouseOut, {
      passive: true,
    });
    document.documentElement.addEventListener(
      "mouseleave",
      handlePointerLeave,
    );
    document.documentElement.addEventListener(
      "pointerleave",
      handlePointerLeave,
    );
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("fullscreenchange", hideTransiently);
    document.addEventListener("focusin", handleFocusIn, { passive: true });
    document.addEventListener("play", handleMediaPlay, true);
    if (mounted) {
      syncPartOverlayObservers();
      syncBodyModalObserver();
    }
  };

  const detachActiveListeners = (): void => {
    if (!activeListenersAttached) return;
    activeListenersAttached = false;
    disconnectPartOverlayObservers();
    disconnectBodyModalObserver();
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerLeave);
    window.removeEventListener("pointerleave", handlePointerLeave);
    window.removeEventListener("click", handleClickPulse);
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("scroll", hideTransiently, true);
    window.removeEventListener("wheel", hideTransiently, true);
    window.removeEventListener("blur", handleWindowBlur);
    window.removeEventListener("pagehide", handleWindowBlur);
    window.removeEventListener("contextmenu", hideTransiently);
    window.removeEventListener("mouseout", handleWindowMouseOut);
    document.documentElement.removeEventListener(
      "mouseleave",
      handlePointerLeave,
    );
    document.documentElement.removeEventListener(
      "pointerleave",
      handlePointerLeave,
    );
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    document.removeEventListener("fullscreenchange", hideTransiently);
    document.removeEventListener("focusin", handleFocusIn);
    document.removeEventListener("play", handleMediaPlay, true);
  };

  const handleTouchWakePointerMove = (event: PointerEvent): void => {
    if (
      disposed ||
      enabled ||
      isSyntheticEvent(event) ||
      isReducedMotionPreferred() ||
      event.pointerType !== "mouse"
    ) {
      return;
    }
    if (nowMs() - lastTouchTimeMs < TOUCH_COOLDOWN_MS) return;
    if (!isDesktopEnvironmentSupported()) {
      detachTouchWakeListener();
      return;
    }
    if (!isInsideActiveViewport(event.clientX, event.clientY)) {
      return;
    }
    const enhancedEl = resolveEnhancedInteractiveElement(
      resolveTargetElement(event.target),
    );
    if (
      enhancedEl === null &&
      isNearEdgeOrHeaderChrome(event.clientX, event.clientY)
    ) {
      return;
    }
    disabledByTouch = false;
    detachTouchWakeListener();
    setEnabledState(true);
    handlePointerMove(event);
  };

  const attachTouchWakeListener = (): void => {
    if (
      touchWakeListenerAttached ||
      disposed ||
      !isDesktopEnvironmentSupported()
    ) {
      return;
    }
    touchWakeListenerAttached = true;
    window.addEventListener("pointermove", handleTouchWakePointerMove, {
      passive: true,
    });
  };

  const detachTouchWakeListener = (): void => {
    if (!touchWakeListenerAttached) return;
    touchWakeListenerAttached = false;
    window.removeEventListener("pointermove", handleTouchWakePointerMove);
  };

  const setEnabledState = (nextEnabled: boolean): void => {
    if (enabled === nextEnabled) return;
    enabled = nextEnabled;
    if (enabled) {
      detachTouchWakeListener();
      attachActiveListeners();
      parkElementsOffscreen();
    } else {
      clearIdleTimer();
      clearHideParkTimer();
      stopLoop();
      lastInspectedTarget = null;
      visible = false;
      pointerIdle = false;
      suppressedInPanel = false;
      overEnhancedInteractive = false;
      hasPointerPosition = false;
      pressed = false;
      clickPulseStartMs = 0;
      domHover = false;
      domLabel = "";
      lastRootVisible = false;
      lastInteractiveState = false;
      lastRingOpacity = "";
      lastReticleOpacity = "";
      lastDotOpacity = "";
      lastLabelOpacity = "";
      lastRingTransform = "";
      lastReticleTransform = "";
      lastDotTransform = "";
      lastLabelTransform = "";
      isParkedOffscreen = false;
      labelParkedOffscreen = false;
      headerLookupDone = false;
      cachedOverlayBlocked = false;
      detachActiveListeners();
      parkElementsOffscreen();
      unmount();
      if (disabledByTouch && isDesktopEnvironmentSupported()) {
        attachTouchWakeListener();
      } else {
        detachTouchWakeListener();
      }
    }
  };

  const handleTouchStart = (): void => {
    lastTouchTimeMs = nowMs();
    disabledByTouch = true;
    if (enabled) {
      setEnabledState(false);
    }
  };

  const handleMediaChange = (): void => {
    viewportWidth = window.innerWidth;
    viewportHeight = window.innerHeight;
    headerLookupDone = false;
    invalidateOverlayCache();
    const supported = isDesktopEnvironmentSupported();
    if (!supported) {
      disabledByTouch = false;
      detachTouchWakeListener();
      setEnabledState(false);
      return;
    }
    if (mounted) {
      refreshHeaderMetrics();
    }
    if (!disabledByTouch) {
      setEnabledState(true);
    }
    if (
      visible &&
      hasPointerPosition &&
      (!isInsideActiveViewport(targetX, targetY) ||
        (!overEnhancedInteractive &&
          isNearEdgeOrHeaderChrome(targetX, targetY)))
    ) {
      hideTransiently();
    }
  };

  // Attach listeners only on confirmed desktop fine-pointer environments;
  // DOM elements remain unmounted until the first real in-viewport mousemove.
  attachActiveListeners();

  window.addEventListener("resize", handleMediaChange, { passive: true });
  window.addEventListener("touchstart", handleTouchStart, { passive: true });
  addMediaChangeListener(desktopHoverQuery, handleMediaChange);
  addMediaChangeListener(coarsePointerQuery, handleMediaChange);
  addMediaChangeListener(hoverNoneQuery, handleMediaChange);
  addMediaChangeListener(reducedMotionQuery, handleMediaChange);

  const setInteractiveHover = (active: boolean, label?: string): void => {
    if (disposed) return;
    if (isReducedMotionPreferred()) {
      if (enabled) setEnabledState(false);
      return;
    }
    const prevExternalHover = externalHover;
    const nextExternalLabel = active && label ? label.trim() : "";
    const hoverStateChanged =
      active !== externalHover || nextExternalLabel !== externalLabel;
    externalHover = active;
    externalLabel = nextExternalLabel;
    if (!enabled || !mounted) return;

    const prevActiveLabel = activeLabelText(false);
    syncPartOverlayObservers();
    syncBodyModalObserver();

    if (isOverlayOrMediaBlocking()) {
      targetScale = computeTargetScale();
      currentScale = targetScale;
      hideTransiently();
      return;
    }

    // If a previously suppressed panel/drawer was closed via keyboard (Escape), release suppression
    const lastTargetEl = resolveTargetElement(lastInspectedTarget);
    if (
      suppressedInPanel &&
      lastTargetEl !== null &&
      (!lastTargetEl.isConnected ||
        (typeof lastTargetEl.closest === "function" &&
          lastTargetEl.closest('[hidden], [aria-hidden="true"]') !== null))
    ) {
      suppressedInPanel = false;
      lastInspectedTarget = null;
    }

    if (isDocumentHidden() || suppressedInPanel) {
      targetScale = computeTargetScale();
      currentScale = targetScale;
      syncVisualState();
      stopLoop();
      return;
    }

    const overlayActive = isPartOverlayActive();
    if (overlayActive) {
      hideLabelElement();
    }
    const nextActiveLabel = overlayActive ? "" : activeLabelText(false);
    const labelDesynced =
      (overlayActive && labelVisible) ||
      nextActiveLabel !== prevActiveLabel ||
      (nextActiveLabel.length > 0 && !labelVisible && canRenderVisible());

    if (!hoverStateChanged && !labelDesynced) {
      return;
    }

    syncVisualState();
    if (canRenderVisible()) {
      const hoverChanged = active !== prevExternalHover;
      const labelChanged = nextActiveLabel !== prevActiveLabel;
      if (hoverChanged || labelChanged) {
        lastActivityMs = nowMs();
        stationaryElapsedMs = 0;
        applyTransforms();
      }
      if (hoverChanged || !isWithinSleepBand()) {
        ensureLoop();
      }
    } else {
      currentScale = targetScale;
      stopLoop();
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    clickPulseStartMs = 0;
    lastInspectedTarget = null;
    overEnhancedInteractive = false;
    cachedHeaderEl = null;
    headerLookupDone = false;
    cachedCalloutEl = null;
    cachedHoverPinEl = null;
    cachedOverlays = null;
    cachedVideos = null;
    cachedOverlayBlocked = false;
    cachedLabelText = "";
    cachedLabelWidth = 0;
    lastRootVisible = false;
    lastInteractiveState = false;
    lastRingOpacity = "";
    lastReticleOpacity = "";
    lastDotOpacity = "";
    lastLabelOpacity = "";
    lastRingTransform = "";
    lastReticleTransform = "";
    lastDotTransform = "";
    lastLabelTransform = "";
    labelParkedOffscreen = false;
    clearIdleTimer();
    clearHideParkTimer();
    stopLoop();
    disconnectPartOverlayObservers();
    disconnectBodyModalObserver();
    detachActiveListeners();
    detachTouchWakeListener();
    window.removeEventListener("resize", handleMediaChange);
    window.removeEventListener("touchstart", handleTouchStart);
    removeMediaChangeListener(desktopHoverQuery, handleMediaChange);
    removeMediaChangeListener(coarsePointerQuery, handleMediaChange);
    removeMediaChangeListener(hoverNoneQuery, handleMediaChange);
    removeMediaChangeListener(reducedMotionQuery, handleMediaChange);
    parkElementsOffscreen();
    unmount();
    root = null;
    ring = null;
    reticle = null;
    dot = null;
    labelEl = null;
  };

  return {
    setInteractiveHover,
    isEnabled: () => enabled && !disposed && !isReducedMotionPreferred(),
    dispose,
  };
}
