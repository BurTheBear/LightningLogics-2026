import type {
  ActionStageMode,
  BuildSubStage,
  ScrollChapter,
} from "../scene/PyroBotExperience";
import type { VisionMode, VisionScenario } from "../ui/aiVisionPreview";
import type { RobotSimState } from "../data/assistant";

export type ActionBeat = "fire" | "swing" | "smothered";

interface TourStepDef {
  atMs: number;
  caption?: string;
  run?: () => void;
}

export interface GuidedTourDeps {
  tourBanner: HTMLElement | null;
  tourStepLabel: HTMLElement | null;
  tourProgressFill: HTMLElement | null;
  btnGuidedTour?: HTMLButtonElement | null;
  btnTourPause: HTMLButtonElement | null;
  chapterScrollTargets: Record<ScrollChapter, number>;
  buildStageScrollTargets: Record<BuildSubStage, number>;
  actionBeatScrollTargets?: Partial<Record<ActionBeat, number>>;
  isDisposed: () => boolean;
  onBeforeStart: () => void;
  onStopScrollSnap: () => void;
  onTourVisibilityChange: (active: boolean) => void;
  scrollToRatio: (ratio: number, options?: { duration?: number }) => void;
  setPendingHash: (chapter: ScrollChapter) => void;
  setXRayEnabled: (on: boolean) => void;
  setSignalFlowEnabled: (on: boolean) => void;
  setPinnedComponent: (id: string | null) => void;
  clearHoverLock?: () => void;
  focusComponentAngle: (id: string) => void;
  resetView: () => void;
  replayIntro: () => void;
  setRoverPovActive: (on: boolean) => void;
  closeCommandPanelForTour: () => void;
  setPendingActionMode: (mode: ActionStageMode | null) => void;
  setActionMode: (mode: ActionStageMode) => void;
  getActionMode: () => ActionStageMode;
  setVisionMode: (mode: VisionMode) => void;
  getVisionMode: () => VisionMode;
  syncVisionScenarioToSystems: (
    scenario: VisionScenario,
    syncVision: boolean,
  ) => void;
  getActiveScenario: () => VisionScenario;
  getPhoneState: () => RobotSimState;
  sendPhoneQuery: (text: string) => void;
  setPhoneZone: (zoneId: string) => void;
  ensureFireReady: () => void;
  prefersReducedMotion?: () => boolean;
}

export interface GuidedTourController {
  start: () => void;
  stop: () => void;
  togglePause: () => void;
  advanceStep: () => void;
  isActive: () => boolean;
  isPaused: () => boolean;
  onVisibilityChange: (visible: boolean) => void;
  dispose: () => void;
}

const TOUR_DURATION_MS = 36_000;
const MANUAL_WHEEL_STOP_THRESHOLD_PX = 12;

// Aligned with the unified 1650vh chapter timeline:
// meet-pyro: 0, what-is-pyro: 0.11,
// how-built (assembled: 0.19, disassemble: 0.34, data-flow: 0.49, reassemble: 0.58),
// in-action (fire: 0.71, 180° swing: 0.80, smothered: 0.87),
// why-pyro: 0.95
export const DEFAULT_CHAPTER_SCROLL_TARGETS: Record<ScrollChapter, number> = {
  "meet-pyro": 0.0,
  "what-is-pyro": 0.11,
  "how-built": 0.19,
  "in-action": 0.71,
  "why-pyro": 0.95,
};

export const DEFAULT_BUILD_STAGE_SCROLL_TARGETS: Record<BuildSubStage, number> = {
  assembled: 0.19,
  disassemble: 0.34,
  "data-flow": 0.49,
  reassemble: 0.58,
};

export const DEFAULT_ACTION_BEAT_SCROLL_TARGETS: Record<ActionBeat, number> = {
  fire: 0.71,
  swing: 0.8,
  smothered: 0.87,
};

function setBannerInert(el: HTMLElement | null, isInert: boolean): void {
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

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function createGuidedTourController(
  deps: GuidedTourDeps,
): GuidedTourController {
  let active = false;
  let paused = false;
  let pausedByVisibility = false;
  let disposed = false;
  let elapsedMs = 0;
  let lastTickMs: number | null = null;
  let nextStepIdx = 0;
  let timeline: TourStepDef[] = [];
  let rafId: number | null = null;
  let reducedStepTimerId: ReturnType<typeof setTimeout> | null = null;
  let reducedStepScheduledAtMs: number | null = null;
  let activeListenersController: AbortController | null = null;
  let reducedMotionMql: MediaQueryList | null = null;
  let reducedMotionChangeHandler: (() => void) | null = null;
  let reducedMotionCached: boolean | null = null;

  let activatedXray = false;
  let activatedSignalFlow = false;
  let pinnedFocus = false;

  const isExternallyDisposed = () => disposed || deps.isDisposed();

  const isDocumentHidden = (): boolean =>
    typeof document !== "undefined" &&
    (document.hidden === true || document.visibilityState !== "visible");

  const readReducedMotionPreference = (): boolean => {
    if (deps.prefersReducedMotion) {
      return deps.prefersReducedMotion();
    }
    if (reducedMotionMql) {
      return reducedMotionMql.matches;
    }
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function"
    ) {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  };

  const isReducedMotion = (): boolean => {
    if (deps.prefersReducedMotion) {
      return deps.prefersReducedMotion();
    }
    if (reducedMotionCached !== null) {
      return reducedMotionCached;
    }
    return readReducedMotionPreference();
  };

  const scrollToStepRatio = (ratio: number, durationSec: number) => {
    deps.scrollToRatio(ratio, {
      duration: isReducedMotion() ? 0 : durationSec,
    });
  };

  const canRun = (): boolean =>
    active &&
    !paused &&
    !pausedByVisibility &&
    !isExternallyDisposed() &&
    !isDocumentHidden();

  const cancelRaf = () => {
    if (rafId !== null) {
      if (typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
      rafId = null;
    }
  };

  const cancelReducedTimer = () => {
    if (reducedStepTimerId !== null) {
      clearTimeout(reducedStepTimerId);
      reducedStepTimerId = null;
    }
    reducedStepScheduledAtMs = null;
  };

  const cancelFrame = () => {
    cancelRaf();
    cancelReducedTimer();
    lastTickMs = null;
  };

  const detachActiveListeners = () => {
    if (activeListenersController) {
      activeListenersController.abort();
      activeListenersController = null;
    }
    if (reducedMotionMql && reducedMotionChangeHandler) {
      if (typeof reducedMotionMql.removeEventListener === "function") {
        reducedMotionMql.removeEventListener("change", reducedMotionChangeHandler);
      } else if (typeof reducedMotionMql.removeListener === "function") {
        reducedMotionMql.removeListener(reducedMotionChangeHandler);
      }
    }
    reducedMotionMql = null;
    reducedMotionChangeHandler = null;
    reducedMotionCached = null;
  };

  const isTourControlTarget = (target: EventTarget | null): boolean => {
    if (!target || typeof Node === "undefined" || !(target instanceof Node)) {
      return false;
    }
    return Boolean(
      (deps.tourBanner && deps.tourBanner.contains(target)) ||
        (deps.btnGuidedTour && deps.btnGuidedTour.contains(target)),
    );
  };

  const setCaption = (text: string) => {
    if (deps.tourStepLabel) {
      deps.tourStepLabel.textContent = text;
    }
  };

  const setProgress = (ratio: number) => {
    if (!deps.tourProgressFill) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    deps.tourProgressFill.style.transform = `scaleX(${clamped.toFixed(4)})`;
  };

  const syncPauseUI = () => {
    const effectivelyPaused = paused || pausedByVisibility;
    if (deps.btnTourPause) {
      deps.btnTourPause.textContent = paused ? "Resume" : "Pause";
      deps.btnTourPause.setAttribute("aria-pressed", paused ? "true" : "false");
    }
    deps.tourBanner?.classList.toggle("is-paused", effectivelyPaused);
    if (deps.tourBanner) {
      if (pausedByVisibility && !paused) {
        deps.tourBanner.dataset.pausedReason = "visibility";
      } else {
        delete deps.tourBanner.dataset.pausedReason;
      }
      if (active && isReducedMotion()) {
        deps.tourBanner.dataset.reducedMotion = "true";
      } else {
        delete deps.tourBanner.dataset.reducedMotion;
      }
    }
  };

  const releaseFocusFromHiddenBanner = () => {
    if (typeof document === "undefined" || !deps.tourBanner) return;
    const activeEl = document.activeElement as HTMLElement | null;
    if (!activeEl || !deps.tourBanner.contains(activeEl)) return;

    const trigger = deps.btnGuidedTour;
    if (
      trigger &&
      trigger.isConnected &&
      !trigger.hidden &&
      !trigger.disabled &&
      !trigger.closest('[hidden], [inert], [aria-hidden="true"]') &&
      trigger.getClientRects().length > 0
    ) {
      trigger.focus({ preventScroll: true });
      return;
    }
    activeEl.blur();
  };

  const syncBannerUI = (isNowActive: boolean) => {
    if (!isNowActive) {
      releaseFocusFromHiddenBanner();
    }
    if (deps.tourBanner) {
      deps.tourBanner.hidden = !isNowActive;
      deps.tourBanner.classList.toggle("is-visible", isNowActive);
      deps.tourBanner.setAttribute("aria-hidden", isNowActive ? "false" : "true");
      setBannerInert(deps.tourBanner, !isNowActive);
    }
    if (deps.btnGuidedTour) {
      deps.btnGuidedTour.classList.toggle("is-active", isNowActive);
      deps.btnGuidedTour.setAttribute(
        "aria-pressed",
        isNowActive ? "true" : "false",
      );
    }
    deps.onTourVisibilityChange(isNowActive);
    syncPauseUI();
  };

  const cleanupTemporaryStates = (exitingTour = false) => {
    if (activatedXray) {
      activatedXray = false;
      deps.setXRayEnabled(false);
    }
    if (activatedSignalFlow) {
      activatedSignalFlow = false;
      deps.setSignalFlowEnabled(false);
    }
    const hadPinnedFocus = pinnedFocus;
    if (hadPinnedFocus || exitingTour) {
      pinnedFocus = false;
      deps.setPinnedComponent(null);
      deps.clearHoverLock?.();
      if (hadPinnedFocus) {
        deps.resetView();
      }
    }
    if (exitingTour) {
      deps.setPendingActionMode(null);
      if (deps.getActiveScenario() === "decoy_plate") {
        deps.syncVisionScenarioToSystems("fire", true);
      }
      if (deps.getVisionMode() !== "rgb") {
        deps.setVisionMode("rgb");
      }
      if (deps.getActionMode() === "vision") {
        deps.setActionMode("3d");
      }
    }
  };

  const stop = () => {
    cancelFrame();
    detachActiveListeners();
    if (!active) {
      paused = false;
      pausedByVisibility = false;
      setBannerInert(deps.tourBanner, true);
      return;
    }
    active = false;
    paused = false;
    pausedByVisibility = false;
    elapsedMs = 0;
    lastTickMs = null;
    nextStepIdx = 0;
    timeline = [];
    deps.onStopScrollSnap();
    cleanupTemporaryStates(true);
    setCaption("Guided tour");
    setProgress(0);
    syncBannerUI(false);
  };

  const resolveChapterTarget = (chapter: ScrollChapter): number => {
    const supplied = deps.chapterScrollTargets?.[chapter];
    return typeof supplied === "number" && Number.isFinite(supplied)
      ? supplied
      : DEFAULT_CHAPTER_SCROLL_TARGETS[chapter];
  };

  const resolveBuildStageTarget = (stage: BuildSubStage): number => {
    const supplied = deps.buildStageScrollTargets?.[stage];
    return typeof supplied === "number" && Number.isFinite(supplied)
      ? supplied
      : DEFAULT_BUILD_STAGE_SCROLL_TARGETS[stage];
  };

  const resolveActionBeatTarget = (beat: ActionBeat): number => {
    const supplied = deps.actionBeatScrollTargets?.[beat];
    if (typeof supplied === "number" && Number.isFinite(supplied)) {
      return supplied;
    }
    if (beat === "fire") {
      return resolveChapterTarget("in-action");
    }
    return DEFAULT_ACTION_BEAT_SCROLL_TARGETS[beat];
  };

  const buildTimeline = (): TourStepDef[] => [
    {
      atMs: 0,
      caption: "1/5 — Meet Pyro, an autonomous kitchen pan-fire rover",
      run: () => {
        cleanupTemporaryStates(false);
        deps.setRoverPovActive(false);
        deps.closeCommandPanelForTour();
        deps.setPinnedComponent(null);
        deps.clearHoverLock?.();
        deps.setPendingHash("meet-pyro");
        deps.resetView();
        if (!isReducedMotion()) {
          deps.replayIntro();
        }
        scrollToStepRatio(resolveChapterTarget("meet-pyro"), 1.0);
      },
    },
    {
      atMs: 3_800,
      caption: "2/5 — What it is: local UNO Q vision, autonomous above 20% confidence",
      run: () => {
        deps.setPendingHash("what-is-pyro");
        scrollToStepRatio(resolveChapterTarget("what-is-pyro"), 1.3);
      },
    },
    {
      atMs: 7_400,
      caption: "3/5 — How it’s built: 14 parts with passive AEGIS-DRAG blanket (0 arm motors)",
      run: () => {
        deps.setPendingHash("how-built");
        scrollToStepRatio(resolveBuildStageTarget("assembled"), 1.2);
      },
    },
    {
      atMs: 10_600,
      caption: "3/5 — Slow 1-by-1 disassembly: X-Ray chassis and Qualcomm Arduino UNO Q",
      run: () => {
        scrollToStepRatio(resolveBuildStageTarget("disassemble"), 2.2);
        activatedXray = true;
        deps.setXRayEnabled(true);
        pinnedFocus = true;
        deps.setPinnedComponent("arduino-uno-q");
        deps.focusComponentAngle("arduino-uno-q");
      },
    },
    {
      atMs: 15_000,
      caption: "3/5 — Data flow: >20% vision to passive AEGIS-DRAG 4WD pass & instant E-stop loop",
      run: () => {
        if (activatedXray) {
          activatedXray = false;
          deps.setXRayEnabled(false);
        }
        activatedSignalFlow = true;
        deps.setSignalFlowEnabled(true);
        pinnedFocus = true;
        deps.setPinnedComponent("fire-blanket");
        deps.focusComponentAngle("fire-blanket");
        scrollToStepRatio(resolveBuildStageTarget("data-flow"), 1.5);
      },
    },
    {
      atMs: 18_800,
      caption: "3/5 — Clean full reassembly: all 14 parts seated with pre-spread 14×14″ blanket ready",
      run: () => {
        if (activatedXray) {
          activatedXray = false;
          deps.setXRayEnabled(false);
        }
        if (activatedSignalFlow) {
          activatedSignalFlow = false;
          deps.setSignalFlowEnabled(false);
        }
        pinnedFocus = false;
        deps.setPinnedComponent(null);
        deps.clearHoverLock?.();
        deps.resetView();
        scrollToStepRatio(resolveBuildStageTarget("reassemble"), 1.6);
      },
    },
    {
      atMs: 22_400,
      caption: "4/5 — In action: rolling onto the kitchen line facing the live pan fire",
      run: () => {
        cleanupTemporaryStates(false);
        deps.setRoverPovActive(false);
        deps.closeCommandPanelForTour();
        deps.setPendingHash("in-action");
        deps.setPendingActionMode(null);
        deps.syncVisionScenarioToSystems("fire", true);
        deps.setVisionMode("rgb");
        deps.setActionMode("3d");
        deps.ensureFireReady();
        const current = deps.getPhoneState();
        if (
          current.manualStop ||
          !current.fireActive ||
          !current.blanketLoaded
        ) {
          deps.sendPhoneQuery("Simulate a pan fire");
        }
        scrollToStepRatio(resolveActionBeatTarget("fire"), 1.5);
      },
    },
    {
      atMs: 26_200,
      caption: "4/5 — Scroll-triggered AEGIS-DRAG pass: 4WD chassis stops at 0.25 ft (7.62 cm) so front yellow blanket covers fire directly",
      run: () => {
        deps.setPendingHash("in-action");
        deps.setPendingActionMode(null);
        deps.setActionMode("3d");
        scrollToStepRatio(resolveActionBeatTarget("swing"), 1.8);
      },
    },
    {
      atMs: 30_000,
      caption: "4/5 — Fire smothered: blanket draped flat with zero water & instant E-stop override",
      run: () => {
        deps.setPendingHash("in-action");
        deps.setActionMode("3d");
        scrollToStepRatio(resolveActionBeatTarget("smothered"), 1.4);
      },
    },
    {
      atMs: 33_200,
      caption: "5/5 — Why it matters: autonomous pan-fire protection for small kitchens",
      run: () => {
        deps.closeCommandPanelForTour();
        deps.setPendingHash("why-pyro");
        scrollToStepRatio(resolveChapterTarget("why-pyro"), 1.5);
      },
    },
  ];

  const executeStep = (step: TourStepDef) => {
    if (step.caption) {
      setCaption(step.caption);
    }
    step.run?.();
  };

  const runDueSteps = (): boolean => {
    while (
      nextStepIdx < timeline.length &&
      elapsedMs >= timeline[nextStepIdx].atMs
    ) {
      const step = timeline[nextStepIdx++];
      executeStep(step);
      if (!canRun()) {
        cancelFrame();
        return false;
      }
    }
    return true;
  };

  const scheduleReducedStepTimer = () => {
    if (reducedStepTimerId !== null || !canRun()) return;
    const nextTargetMs =
      nextStepIdx < timeline.length
        ? timeline[nextStepIdx].atMs
        : TOUR_DURATION_MS;
    const delayMs = Math.max(0, Math.round(nextTargetMs - elapsedMs));
    reducedStepScheduledAtMs = Date.now();
    reducedStepTimerId = setTimeout(() => {
      reducedStepTimerId = null;
      reducedStepScheduledAtMs = null;
      if (isExternallyDisposed()) {
        cancelFrame();
        detachActiveListeners();
        active = false;
        return;
      }
      if (!active || paused || pausedByVisibility) {
        cancelFrame();
        return;
      }
      if (isDocumentHidden()) {
        cancelFrame();
        pausedByVisibility = true;
        syncPauseUI();
        return;
      }
      elapsedMs = nextTargetMs;
      setProgress(elapsedMs / TOUR_DURATION_MS);

      if (!runDueSteps()) return;
      if (elapsedMs >= TOUR_DURATION_MS) {
        stop();
        return;
      }
      scheduleNextDriver();
    }, delayMs);
  };

  const scheduleNextFrame = (preserveLastTick = false) => {
    if (
      rafId !== null ||
      !canRun() ||
      typeof window === "undefined" ||
      typeof window.requestAnimationFrame !== "function"
    ) {
      return;
    }
    if (!preserveLastTick) {
      lastTickMs = null;
    }
    rafId = window.requestAnimationFrame(tick);
  };

  const scheduleNextDriver = (preserveLastTick = false) => {
    if (!canRun()) {
      cancelFrame();
      return;
    }
    // Under prefers-reduced-motion, use discrete step timeouts with zero rAF loop
    if (isReducedMotion()) {
      cancelRaf();
      scheduleReducedStepTimer();
      return;
    }
    cancelReducedTimer();
    scheduleNextFrame(preserveLastTick);
  };

  const tick = (now: number) => {
    rafId = null;
    if (isExternallyDisposed()) {
      cancelFrame();
      detachActiveListeners();
      active = false;
      return;
    }
    if (!active || paused || pausedByVisibility) {
      cancelFrame();
      return;
    }
    if (isDocumentHidden()) {
      cancelFrame();
      pausedByVisibility = true;
      syncPauseUI();
      return;
    }
    if (isReducedMotion()) {
      syncPauseUI();
      scheduleNextDriver();
      return;
    }

    const dt =
      lastTickMs === null ? 0 : Math.min(Math.max(now - lastTickMs, 0), 100);
    lastTickMs = now;
    elapsedMs += dt;
    setProgress(elapsedMs / TOUR_DURATION_MS);

    if (!runDueSteps()) return;
    if (elapsedMs >= TOUR_DURATION_MS) {
      stop();
      return;
    }
    scheduleNextDriver(true);
  };

  const capturePartialReducedElapsed = () => {
    if (reducedStepScheduledAtMs !== null) {
      const delta = Math.max(0, Date.now() - reducedStepScheduledAtMs);
      elapsedMs = Math.min(TOUR_DURATION_MS, elapsedMs + delta);
      reducedStepScheduledAtMs = null;
    }
  };

  const handleVisibilityChange = (visible: boolean) => {
    if (isExternallyDisposed() || !active) {
      cancelFrame();
      return;
    }
    const effectivelyVisible = visible && !isDocumentHidden();
    if (!effectivelyVisible) {
      capturePartialReducedElapsed();
      cancelFrame();
      if (!pausedByVisibility) {
        pausedByVisibility = true;
        syncPauseUI();
      }
    } else {
      const wasVisibilityPaused = pausedByVisibility;
      pausedByVisibility = false;
      if (wasVisibilityPaused) {
        syncPauseUI();
      }
      scheduleNextDriver();
    }
  };

  const attachActiveListeners = () => {
    detachActiveListeners();
    if (typeof AbortController === "undefined") return;
    const ac = new AbortController();
    activeListenersController = ac;
    const { signal } = ac;

    if (typeof document !== "undefined") {
      document.addEventListener(
        "visibilitychange",
        () => handleVisibilityChange(!isDocumentHidden()),
        { signal },
      );
      document.addEventListener("freeze", () => handleVisibilityChange(false), {
        signal,
      });
    }

    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", () => handleVisibilityChange(false), {
        signal,
      });

      // Immediately cancel tour & rAF loop on manual user scroll or interaction outside tour controls
      window.addEventListener(
        "wheel",
        (e: WheelEvent) => {
          if (!active || isTourControlTarget(e.target)) return;
          if (
            Math.abs(e.deltaY) > MANUAL_WHEEL_STOP_THRESHOLD_PX ||
            Math.abs(e.deltaX) > MANUAL_WHEEL_STOP_THRESHOLD_PX
          ) {
            stop();
          }
        },
        { passive: true, signal },
      );

      window.addEventListener(
        "touchstart",
        (e: TouchEvent) => {
          if (!active || isTourControlTarget(e.target)) return;
          stop();
        },
        { passive: true, signal },
      );

      window.addEventListener(
        "pointerdown",
        (e: PointerEvent) => {
          if (!active || !e.isPrimary || isTourControlTarget(e.target)) return;
          stop();
        },
        { passive: true, signal },
      );

      window.addEventListener(
        "keydown",
        (e: KeyboardEvent) => {
          if (!active) return;
          if (e.key === "Escape") {
            if (
              e.defaultPrevented ||
              (typeof document !== "undefined" && document.fullscreenElement)
            ) {
              return;
            }
            e.preventDefault();
            stop();
            return;
          }
          if (isTourControlTarget(e.target) || isEditableElement(e.target)) {
            return;
          }
          if (
            e.key === "PageDown" ||
            e.key === "PageUp" ||
            e.key === "Home" ||
            e.key === "End" ||
            e.key === "ArrowDown" ||
            e.key === "ArrowUp" ||
            e.key === " "
          ) {
            stop();
          }
        },
        { signal },
      );

      if (typeof window.matchMedia === "function") {
        reducedMotionMql = window.matchMedia("(prefers-reduced-motion: reduce)");
        reducedMotionCached = reducedMotionMql.matches;
        reducedMotionChangeHandler = () => {
          reducedMotionCached = reducedMotionMql ? reducedMotionMql.matches : null;
          if (!active || isExternallyDisposed()) return;
          capturePartialReducedElapsed();
          cancelFrame();
          syncPauseUI();
          scheduleNextDriver();
        };
        if (typeof reducedMotionMql.addEventListener === "function") {
          reducedMotionMql.addEventListener("change", reducedMotionChangeHandler);
        } else if (typeof reducedMotionMql.addListener === "function") {
          reducedMotionMql.addListener(reducedMotionChangeHandler);
        }
      }
    }
  };

  setBannerInert(deps.tourBanner, true);

  const start = () => {
    if (isExternallyDisposed()) return;
    stop();
    deps.onBeforeStart();
    deps.setPhoneZone("grill");
    deps.ensureFireReady();

    active = true;
    paused = false;
    pausedByVisibility = isDocumentHidden();
    elapsedMs = 0;
    lastTickMs = null;
    nextStepIdx = 0;
    timeline = buildTimeline();
    setProgress(0);
    syncBannerUI(true);
    attachActiveListeners();

    if (timeline.length > 0) {
      const first = timeline[0];
      nextStepIdx = 1;
      executeStep(first);
    }

    if (canRun()) {
      scheduleNextDriver();
    }
  };

  const togglePause = () => {
    if (!active || isExternallyDisposed()) return;
    paused = !paused;
    if (paused) {
      capturePartialReducedElapsed();
      cancelFrame();
    } else {
      scheduleNextDriver();
    }
    syncPauseUI();
  };

  const advanceStep = () => {
    if (!active || isExternallyDisposed()) return;
    let nextIdx = nextStepIdx;
    while (nextIdx < timeline.length && !timeline[nextIdx].caption) {
      nextIdx++;
    }
    if (nextIdx >= timeline.length) {
      stop();
      return;
    }

    cancelFrame();
    const targetStep = timeline[nextIdx];
    elapsedMs = targetStep.atMs;
    nextStepIdx = nextIdx + 1;
    lastTickMs = null;
    setProgress(elapsedMs / TOUR_DURATION_MS);

    executeStep(targetStep);

    if (!canRun()) {
      cancelFrame();
      syncPauseUI();
    } else {
      scheduleNextDriver();
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelFrame();
    detachActiveListeners();
    stop();
  };

  return {
    start,
    stop,
    togglePause,
    advanceStep,
    isActive: () => active,
    isPaused: () => paused || pausedByVisibility,
    onVisibilityChange: handleVisibilityChange,
    dispose,
  };
}
