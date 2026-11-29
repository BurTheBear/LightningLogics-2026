/// <reference types="vite/client" />
import "./styles/main.css";
import type { DataTexture } from "three";
import type {
  ActionStageMode,
  BuildSubStage,
  ExperienceCallbacks,
  FrameTelemetry,
  PyroBotExperience,
  PyroBotExperienceOptions,
  ScrollChapter,
  SignalBusId,
} from "./scene/PyroBotExperience";
import type { CameraPresetId } from "./scene/cameraPresets";
import type { HardwarePacket } from "./bridge/hardwareBridge";
import { createLenisController } from "./scroll/lenisScroll";
import type { FoleyChimeKind, FoleyEngine } from "./audio/foley";
import type {
  AIVisionPreviewOptions,
  ThermalPalette,
  VisionMode,
  VisionScenario,
} from "./ui/aiVisionPreview";
import type { ThermalSample } from "./scene/robotEyeCam";
import type { PhoneConsoleOptions } from "./ui/phoneConsole";
import type { LuxuryCursorController } from "./ui/luxuryCursor";
import { ROBOT_COMPONENTS } from "./data/components";
import {
  BUILD_STAGES,
  MEDIA_ASSETS,
  PRIMARY_CTA_LABEL,
  PRODUCT_LINKS,
  SAFETY_SCOPE,
  WHAT_IS_PYRO,
  WHY_CHOOSE_PYRO,
  type BuildStage,
} from "./data/story";
import type { RobotCommand } from "./data/assistant";
import {
  STUDIO_IBL_BOOT_TIMEOUT_MS,
  awaitStudioIblWithTimeout,
  createLazyAIVision,
  createLazyPhoneConsole,
  createLazySpecDrawer,
  disposePrebakedIblPrefetchCache,
  prefetchKitchenIblLazy,
  prefetchStudioIblEarly,
  type LazyAIVisionController,
  type LazyPhoneConsoleController,
  type LazySpecDrawerController,
} from "./chapters/lazyModules";
import {
  createMotionBridge,
  type MotionBridgeController,
  type MotionBridgeOptions,
} from "./chapters/motionBridge";
import {
  deferVideoElement,
  initUIChrome,
  type UIChromeController,
} from "./chapters/uiChrome";
import type { GuidedTourController } from "./chapters/guidedTour";
import type { ActionFilmPlayerController } from "./chapters/actionFilmPlayer";
import type {
  ActiveSignalBusId,
  ProjectedSignalTelemetryResult,
  SignalBusSelection,
  SignalFlowTelemetryController,
} from "./chapters/signalFlowTelemetry";
import type { SiteModalsController } from "./chapters/siteModals";

// ============================================================================
// Types & Constants (5-Chapter / 4-Stage Dark Studio Experience)
// ============================================================================
type ActionMode = ActionStageMode;

type ExtendedExperienceCallbacks = ExperienceCallbacks & {
  onBeforeRender?: (now: number) => void;
  onRobotEyeCaptured?: () => void;
  onSignalBusHover?: (bus: SignalBusId | null) => void;
  onSignalBusClick?: (bus: SignalBusId | null) => void;
  onLivePeakTempChange?: (tempC: number, extinguished?: boolean) => void;
};

type ExtendedPyroBotExperienceOptions = PyroBotExperienceOptions & {
  prebakedStudioTex?: DataTexture | null;
};

type ExtendedPyroBotExperience = PyroBotExperience & {
  renderExternalFrame?: (timeSec?: number) => void;
  setExternalRenderLoop?: (enabled: boolean) => void;
  setStageVisible?: (visible: boolean) => void;
  clearHoverLock?: () => void;
  resumeLiveHoverAt?: (clientX: number, clientY: number) => void;
  setBootProgressCallback?: (
    cb: ((pct: number, label?: string) => void) | null,
  ) => void;
  ensureSecondaryRigsBuilt?: () => void;
  ensureWiringHarnessAsync?: (
    includeExplodedSignals?: boolean,
  ) => Promise<boolean | void> | void;
  disposeSecondaryRigs?: () => void;
  setSignalFlowOverride?: (override: boolean | null) => void;
  setMobileSheetExpanded?: (expanded: boolean) => void;
  previewComponentAngle?: (componentId: string | null) => boolean;
  setScrollProgress?: (
    progress: number,
    options?: { immediate?: boolean },
  ) => void;
  setHighlightedSignalBuses?: (
    buses: readonly ActiveSignalBusId[] | null,
  ) => void;
  setHighlightedSignalBus?: (bus: SignalBusSelection) => void;
  pickSignalBusAt?: (clientX: number, clientY: number) => SignalBusId | null;
  getProjectedSignalTelemetry?: (
    buses?: readonly ActiveSignalBusId[],
  ) => ProjectedSignalTelemetryResult;
  setThermalPalette?: (palette: ThermalPalette) => void;
  sampleThermalTempAt?: (hudX: number, hudY: number) => ThermalSample | null;
  setPanTempC?: (tempC: number, extinguished?: boolean) => void;
  setInductionCooling?: (coolProgress: number) => void;
};

type ExtendedAIVisionPreviewOptions = AIVisionPreviewOptions & {
  onThermalPaletteChange?: (palette: ThermalPalette) => void;
  onLivePeakTempChange?: (tempC: number, extinguished: boolean) => void;
  sampleEyeTempAt?: (hudX: number, hudY: number) => ThermalSample | null;
};

type ExtendedLazyAIVisionController = LazyAIVisionController & {
  setLivePeakTempC?: (tempC: number, extinguished: boolean) => void;
};

type ExtendedPhoneConsoleOptions = PhoneConsoleOptions & {
  onRequestMobileExpand?: () => void;
  onQuickAction?: () => void;
};

type ExtendedMotionBridgeOptions = MotionBridgeOptions & {
  onDisassemblyPartFocus?: (componentId: string | null) => void;
  onSequentialPartReveal?: (componentId: string | null) => void;
};

type ActionChoreographyPhase = "approach" | "fire" | "deploying" | "smothered";

type ExtendedFrameTelemetry = FrameTelemetry & {
  scrollDeployProgress?: number;
  actionPhase?: ActionChoreographyPhase;
  fireActive?: boolean;
  blanketDeployed?: boolean;
};

type ScrollChoreographyPhoneConsole = {
  syncScrollChoreography?: (
    actionPhase: ActionChoreographyPhase,
    scrollDeployProgress: number,
    fireActive: boolean,
    blanketDeployed: boolean,
  ) => void;
};

const SCENARIO_TEMP_C: Record<VisionScenario, number> = {
  fire: 482,
  steam_plume: 95,
  clear: 27,
  decoy_plate: 27,
};
const SMOTHERED_RESIDUAL_TEMP_C = 68;
const POST_DEPLOY_COOLING_TAU_SEC = 1.65;

const WHY_PILLAR_COMPONENT_MAP: Record<string, string> = {
  "unattended-pan-fires": "ai-camera",
  "zero-water-grease": "fire-blanket",
  "local-edge-robotics": "arduino-uno-q",
  "built-for-local-restaurants": "manual-stop",
};

const WHY_PILLAR_COMPONENT_ORDER = [
  "ai-camera",
  "fire-blanket",
  "manual-stop",
  "arduino-uno-q",
] as const;

const CHAPTER_ORDER: readonly ScrollChapter[] = [
  "meet-pyro",
  "what-is-pyro",
  "how-built",
  "in-action",
  "why-pyro",
];

const CHAPTER_SCROLL_TARGETS: Record<ScrollChapter, number> = {
  "meet-pyro": 0,
  "what-is-pyro": 0.11,
  "how-built": 0.23,
  "in-action": 0.69,
  "why-pyro": 0.95,
};

const BUILD_STAGE_ORDER: readonly BuildSubStage[] = [
  "assembled",
  "disassemble",
  "data-flow",
  "reassemble",
];

const BUILD_STAGE_SCROLL_TARGETS: Record<BuildSubStage, number> = {
  assembled: 0.23,
  disassemble: 0.42,
  "data-flow": 0.51,
  reassemble: 0.585,
};

const ACTION_PHASE_ORDER: readonly ActionChoreographyPhase[] = [
  "approach",
  "fire",
  "deploying",
  "smothered",
];

const ACTION_PHASE_SCROLL_TARGETS: Record<ActionChoreographyPhase, number> = {
  approach: 0.65,
  fire: 0.71,
  deploying: 0.80,
  smothered: 0.87,
};

const ACTION_DEPLOY_SCROLL_THRESHOLD = 0.75;
const COMMAND_PANEL_USER_ACTION_WINDOW_MS = 750;

const BUILD_STAGE_MAP = new Map<BuildSubStage, BuildStage>(
  BUILD_STAGES.map((stage) => [stage.id, stage]),
);

const CAMERA_PRESET_ORDER: readonly CameraPresetId[] = [
  "hero",
  "uno-q-macro",
  "blanket-arm",
  "undercarriage",
  "blueprint-top",
  "skillet-smother",
];

const ORBIT_YAW_STEP = 0.2;
const ORBIT_PITCH_STEP = 0.11;
const NAV_SCROLL_DURATION_SEC = 1.25;
const IN_ACTION_PHONE_DELAY_MS = 2_000;
const SCROLL_PIN_CLEAR_DELTA = 0.025;
const CALLOUT_DISMISS_COOLDOWN_MS = 280;
const INTRO_SEEN_SESSION_KEY = "pyrobot:intro-seen:v1";
const LAZY_PREFETCH_SECONDARY_RIGS_PROGRESS = 0.10;
const LAZY_PREFETCH_WIRING_HARNESS_PROGRESS = 0.15;
const LAZY_PREFETCH_IN_ACTION_PROGRESS = 0.52;

function hasSeenIntroThisSession(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.sessionStorage?.getItem(INTRO_SEEN_SESSION_KEY) === "1"
    );
  } catch {
    return false;
  }
}

function markIntroSeenThisSession(): void {
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage?.setItem(INTRO_SEEN_SESSION_KEY, "1");
    }
  } catch {
    // Ignore storage access errors in private/sandboxed contexts
  }
}

// ============================================================================
// DOM & Accessibility Helpers
// ============================================================================
const AUDIO_MUTED_SVG = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
  <path d="M2.5 6.2H5.2L8.7 3.2V12.8L5.2 9.8H2.5V6.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
  <path d="M11.2 6L14 10M14 6L11.2 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
</svg>`;

const AUDIO_ACTIVE_SVG = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
  <path d="M2.5 6.2H5.2L8.7 3.2V12.8L5.2 9.8H2.5V6.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
  <path d="M11 5.6C11.9 6.5 11.9 9.5 11 10.4M12.9 3.9C14.7 5.8 14.7 10.2 12.9 12.1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
</svg>`;

function getEl<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function setInert(el: HTMLElement | null, isInert: boolean): void {
  if (!el || el === document.body || el === document.documentElement) return;
  if (isInert) {
    const active = document.activeElement;
    if (active instanceof HTMLElement && el.contains(active)) {
      active.blur();
    }
    el.setAttribute("inert", "");
  } else {
    el.removeAttribute("inert");
  }
  (el as HTMLElement & { inert: boolean }).inert = isInert;
}

function isValidChapter(value: string | undefined): value is ScrollChapter {
  return (
    value === "meet-pyro" ||
    value === "what-is-pyro" ||
    value === "how-built" ||
    value === "in-action" ||
    value === "why-pyro"
  );
}

function isValidBuildStage(value: string | undefined): value is BuildSubStage {
  return (
    value === "assembled" ||
    value === "disassemble" ||
    value === "data-flow" ||
    value === "reassemble"
  );
}

function isValidActionPhase(
  value: string | undefined,
): value is ActionChoreographyPhase {
  return (
    value === "approach" ||
    value === "fire" ||
    value === "deploying" ||
    value === "smothered"
  );
}

function hydrateLivePhoneClock(): void {
  const phoneClockEl = getEl<HTMLElement>("phone-clock");
  if (!phoneClockEl) return;
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  phoneClockEl.textContent = `${hours}:${minutes}`;
}

function isCameraPresetId(value: string | undefined): value is CameraPresetId {
  return (
    value === "hero" ||
    value === "uno-q-macro" ||
    value === "blanket-arm" ||
    value === "undercarriage" ||
    value === "blueprint-top" ||
    value === "skillet-smother"
  );
}

function parseChapterHash(hash: string): {
  chapter: ScrollChapter;
  actionMode?: ActionMode;
} | null {
  const cleaned = hash.replace(/^#/, "").trim().toLowerCase();
  if (isValidChapter(cleaned)) {
    return { chapter: cleaned };
  }
  if (cleaned === "hardware") return { chapter: "how-built" };
  if (cleaned === "ai-vision") return { chapter: "in-action", actionMode: "vision" };
  if (cleaned === "talk-to-pyro") return { chapter: "in-action", actionMode: "3d" };
  return null;
}

function isTextInputElement(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable
  );
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function computeScrubCoolingTempC(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0.54) return SCENARIO_TEMP_C.fire;
  if (p >= 1) return SMOTHERED_RESIDUAL_TEMP_C;
  const coolT = easeInOutCubic((p - 0.54) / 0.46);
  return Math.round(
    SCENARIO_TEMP_C.fire - (SCENARIO_TEMP_C.fire - SMOTHERED_RESIDUAL_TEMP_C) * coolT,
  );
}

function resolveChapterFromProgress(progress: number): ScrollChapter {
  if (progress < 0.08) return "meet-pyro";
  if (progress < 0.17) return "what-is-pyro";
  if (progress < 0.62) return "how-built";
  if (progress < 0.91) return "in-action";
  return "why-pyro";
}

function resolveBuildStageFromProgress(progress: number): BuildSubStage {
  if (progress < 0.25) return "assembled";
  if (progress < 0.46) return "disassemble";
  if (progress < 0.55) return "data-flow";
  if (progress < 0.62) return "reassemble";
  return "assembled";
}

function computeExplodeFromProgress(progress: number): number {
  if (progress <= 0.25) return 0;
  if (progress < 0.46) return easeInOutCubic((progress - 0.25) / 0.21);
  if (progress <= 0.55) return 1;
  if (progress < 0.62) return 1 - easeInOutCubic((progress - 0.55) / 0.07);
  return 0;
}

function resolveActionPhaseFromProgress(
  progress: number,
): ActionChoreographyPhase {
  if (progress < 0.68) return "approach";
  if (progress < 0.75) return "fire";
  if (progress < 0.85) return "deploying";
  return "smothered";
}

// ============================================================================
// Single Source of Truth: Hydrate Links & Core Copy from src/data/story.ts
// ============================================================================
function deferVideosOnBoot(): void {
  // Defer video network fetches until user clicks Play, opens Film tab, or opens Media Modal (Sec 1.10)
  deferVideoElement(
    getEl<HTMLVideoElement>("pyro-demo-video"),
    getEl<HTMLSourceElement>("pyro-demo-source"),
    MEDIA_ASSETS.actionVideo,
  );
  deferVideoElement(
    getEl<HTMLVideoElement>("action-film-video"),
    getEl<HTMLSourceElement>("action-film-source"),
    MEDIA_ASSETS.actionVideo,
  );
}

function hydrateProductLinks(): void {
  document
    .querySelectorAll<HTMLAnchorElement>('[data-product-link="webApp"]')
    .forEach((anchor) => {
      anchor.href = PRODUCT_LINKS.webAppUrl;
    });

  document
    .querySelectorAll<HTMLAnchorElement>('[data-product-link="repo"]')
    .forEach((anchor) => {
      anchor.href = PRODUCT_LINKS.repoUrl;
    });
}

function hydrateStoryFromData(): void {
  const whatHeading = getEl<HTMLElement>("what-heading");
  if (whatHeading) whatHeading.textContent = WHAT_IS_PYRO.heading;

  const whatBody = getEl<HTMLElement>("what-body");
  if (whatBody && WHAT_IS_PYRO.body) whatBody.textContent = WHAT_IS_PYRO.body;

  const whatHighlights = getEl<HTMLElement>("what-highlights");
  if (whatHighlights) {
    whatHighlights.replaceChildren();
    for (const metric of WHAT_IS_PYRO.highlights) {
      const item = document.createElement("div");
      item.className = "what-stat";

      const valueEl = document.createElement("dt");
      valueEl.className = "what-stat-value tabular";
      valueEl.textContent = metric.value;

      const labelEl = document.createElement("dd");
      labelEl.className = "what-stat-label";
      labelEl.textContent = metric.label;

      item.append(valueEl, labelEl);
      whatHighlights.appendChild(item);
    }
  }

  const whyHeading = getEl<HTMLElement>("why-heading");
  if (whyHeading) whyHeading.textContent = WHY_CHOOSE_PYRO.heading;

  const whySubtitle = getEl<HTMLElement>("why-subtitle");
  if (whySubtitle) whySubtitle.textContent = WHY_CHOOSE_PYRO.subtitle;

  const whyPillars = getEl<HTMLElement>("why-pillars");
  if (whyPillars) {
    whyPillars.replaceChildren();
    WHY_CHOOSE_PYRO.pillars.forEach((pillar, index) => {
      const card = document.createElement("article");
      card.className = "why-pillar";
      card.dataset.pillarId = pillar.id;
      const componentId =
        WHY_PILLAR_COMPONENT_MAP[pillar.id] ?? WHY_PILLAR_COMPONENT_ORDER[index];
      if (componentId) {
        card.dataset.componentId = componentId;
      }
      card.dataset.cursorInteractive = "true";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-pressed", "false");

      const title = document.createElement("h3");
      title.className = "why-pillar-title";
      title.textContent = pillar.title;

      const summary = document.createElement("p");
      summary.className = "why-pillar-copy";
      summary.textContent = pillar.summary;

      card.append(title, summary);
      whyPillars.appendChild(card);
    });
  }

  const safetyNoteEl = getEl<HTMLElement>("why-safety-note");
  if (safetyNoteEl) {
    safetyNoteEl.replaceChildren();
    const titleEl = document.createElement("strong");
    titleEl.textContent = `${SAFETY_SCOPE.title}: `;
    safetyNoteEl.append(
      titleEl,
      document.createTextNode(`${SAFETY_SCOPE.summary} ${SAFETY_SCOPE.notice}`),
    );
  }
}
// ============================================================================
// Lifecycle, Motion Preference & DOM References (Fast First-Paint Hydration)
// ============================================================================
const lifecycle = new AbortController();
const { signal } = lifecycle;
let isDisposed = false;

const prefersReducedMotionQuery =
  typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

const skipLink = document.querySelector<HTMLAnchorElement>(".skip-link");
const stageSticky = getEl<HTMLElement>("stage-sticky");
const mount = getEl<HTMLElement>("canvas-mount");

// Kick off parallel pre-baked Studio IBL prefetch at bootstrap (mobile <= 960px fetches
// compact cubeSize=64 atlas) so it downloads & decodes in parallel with PyroBotExperience.
const studioIblBootPromise: Promise<DataTexture | null> = mount
  ? prefetchStudioIblEarly(window.innerWidth <= 960)
  : Promise.resolve(null);
const scrollTrack =
  document.querySelector<HTMLElement>("main.scroll-track") ??
  document.getElementById("main-content") ??
  document.documentElement;
const siteFooter = getEl<HTMLElement>("site-footer");

const bootLoader = getEl<HTMLElement>("boot-loader");
const webglFallback = getEl<HTMLElement>("webgl-fallback");

// Header & Primary CTAs
const hudTop = getEl<HTMLElement>("hud-top");
const brandReset = getEl<HTMLElement>("brand-reset");
const btnResetView = getEl<HTMLButtonElement>("btn-reset-view");
const btnToggleAudio = getEl<HTMLButtonElement>("btn-toggle-audio");
const btnToggleSensors = getEl<HTMLButtonElement>("btn-toggle-sensors");
const btnOpenShortcuts = getEl<HTMLButtonElement>("btn-open-shortcuts");
const btnOpenSpecs = getEl<HTMLButtonElement>("btn-open-specs");
const btnOpenSpecs2 = getEl<HTMLButtonElement>("btn-open-specs-why");
const btnToggleCommand = getEl<HTMLButtonElement>("btn-toggle-command");
const btnExploreHardware = getEl<HTMLButtonElement>("btn-explore-hardware");
const btnJumpBuild = getEl<HTMLButtonElement>("btn-jump-build");
const scrollCue = getEl<HTMLElement>("scroll-cue");

const syncHeaderChapterAttr = (chapter: ScrollChapter) => {
  if (stageSticky && stageSticky.dataset.chapter !== chapter) {
    stageSticky.dataset.chapter = chapter;
  }
  if (hudTop && hudTop.dataset.chapter !== chapter) {
    hudTop.dataset.chapter = chapter;
  }
};

const syncCommandToggleButton = (isOpen: boolean) => {
  if (!btnToggleCommand) return;
  const showingHide =
    isOpen && (lastChapter !== "in-action" || activeActionMode === "3d");
  btnToggleCommand.classList.toggle("is-active", showingHide);
  btnToggleCommand.setAttribute("aria-expanded", showingHide ? "true" : "false");
  const nextLabel = showingHide ? "Hide console" : PRIMARY_CTA_LABEL;
  if (btnToggleCommand.textContent !== nextLabel) {
    btnToggleCommand.textContent = nextLabel;
  }
};

// Frame-0 chapter, returning-visitor preloader skip & header CTA sync so Hero paints
// immediately with zero preloader flash and zero synchronous layout reads before frame 1.
const isReturningVisitor = hasSeenIntroThisSession();
if (isReturningVisitor && bootLoader) {
  bootLoader.classList.add("is-ready", "is-skipped");
  bootLoader.style.transition = "none";
  bootLoader.style.clipPath = "none";
  bootLoader.style.pointerEvents = "none";
  bootLoader.style.visibility = "hidden";
  bootLoader.style.opacity = "0";
  bootLoader.setAttribute("aria-valuenow", "100");
  bootLoader.setAttribute("aria-hidden", "true");
}

const initialParsedHash = parseChapterHash(window.location.hash);
syncHeaderChapterAttr(initialParsedHash?.chapter ?? "meet-pyro");
syncCommandToggleButton(false);

// Camera Preset Bar (queried lazily on first Ch. 3 / deferred boot access)
const cameraPresetBar = getEl<HTMLElement>("camera-preset-bar");
let cameraPresetButtons: HTMLButtonElement[] = [];
const ensureCameraPresetButtons = (): HTMLButtonElement[] => {
  if (cameraPresetButtons.length === 0 && cameraPresetBar) {
    cameraPresetButtons = Array.from(
      cameraPresetBar.querySelectorAll<HTMLButtonElement>("[data-camera-preset]"),
    );
  }
  return cameraPresetButtons;
};

// 5-Chapter Top Navigation Pills
const navPills: { chapter: ScrollChapter; el: HTMLButtonElement }[] = Array.from(
  document.querySelectorAll<HTMLButtonElement>(".chapter-nav [data-chapter]"),
)
  .map((el) => {
    const ch = el.dataset.chapter;
    return isValidChapter(ch) ? { chapter: ch, el } : null;
  })
  .filter(
    (entry): entry is { chapter: ScrollChapter; el: HTMLButtonElement } =>
      entry !== null,
  );

// 5-Chapter Vertical Progress Dots (hidden in Hero; queried & wired lazily in deferred boot)
const chapterDotsNav = getEl<HTMLElement>("chapter-dots");
let chapterDots: { chapter: ScrollChapter; el: HTMLButtonElement }[] = [];
const ensureChapterDots = (): {
  chapter: ScrollChapter;
  el: HTMLButtonElement;
}[] => {
  if (chapterDots.length === 0 && chapterDotsNav) {
    chapterDots = Array.from(
      chapterDotsNav.querySelectorAll<HTMLButtonElement>(
        ".chapter-dot, [data-chapter]",
      ),
    )
      .map((el, index) => {
        const raw = el.dataset.chapter;
        const chapter = isValidChapter(raw) ? raw : CHAPTER_ORDER[index];
        return chapter ? { chapter, el } : null;
      })
      .filter(
        (entry): entry is { chapter: ScrollChapter; el: HTMLButtonElement } =>
          entry !== null,
      );
  }
  return chapterDots;
};

// Multi-Layer GPU Parallax Backdrop References (Layer 0 Orbs + Layer 1 Depth Grid Veil)
const auraOrbs = Array.from(
  document.querySelectorAll<HTMLElement>(".aura-orb"),
);
const parallaxGridVeil =
  getEl<HTMLElement>("parallax-grid-veil") ??
  document.querySelector<HTMLElement>(".parallax-grid-veil");

// Chapter 1: Hero Stage ("MEET PYRO")
const heroStage = getEl<HTMLElement>("hero-stage");
const heroWordmark = getEl<HTMLElement>("hero-wordmark");
const meetPyroAnchor = getEl<HTMLElement>("meet-pyro");

// Chapter 2: "What is Pyro?" Stage
const whatStage = getEl<HTMLElement>("what-stage");
const whatEditorialEl =
  whatStage?.querySelector<HTMLElement>(".what-editorial") ??
  document.querySelector<HTMLElement>(".what-editorial");

// Chapter 3: "How is Pyro Built?" (4-Stage Stepper + Data Flow + Hardware Bar + Parts Index)
const howBuiltStage = getEl<HTMLElement>("build-stage");
const buildHeaderEl = document.querySelector<HTMLElement>(".build-header");
const buildStepper = getEl<HTMLElement>("build-stepper");
const buildStageTitle = getEl<HTMLElement>("build-stage-title");
const buildStageBody = getEl<HTMLElement>("build-stage-body");
const hwExplodeScrubber = getEl<HTMLInputElement>("hw-explode-scrubber");
const hwExplodeVal = getEl<HTMLElement>("hw-explode-val");
const btnToggleXray = getEl<HTMLButtonElement>("btn-toggle-xray");
const btnToggleSignals = getEl<HTMLButtonElement>("btn-toggle-signals");
const btnToggleGuides = getEl<HTMLButtonElement>("btn-toggle-guides");
const dataFlowCard = getEl<HTMLElement>("data-flow-card");
const dataFlowStepsEl = getEl<HTMLElement>("data-flow-steps");
const signalLegend = getEl<HTMLElement>("signal-legend");
const signalLegendHint = document.querySelector<HTMLElement>(".signal-legend-hint");
const signalTelemetryLayer = getEl<HTMLElement>("signal-telemetry-layer");

let buildStepperButtons: { stage: BuildSubStage; el: HTMLButtonElement }[] = [];
const ensureBuildStepperButtons = (): {
  stage: BuildSubStage;
  el: HTMLButtonElement;
}[] => {
  if (buildStepperButtons.length === 0 && buildStepper) {
    buildStepperButtons = Array.from(
      buildStepper.querySelectorAll<HTMLButtonElement>(
        "[data-build-stage], [data-stage], button",
      ),
    )
      .map((el, idx) => {
        const raw = el.dataset.buildStage ?? el.dataset.stage;
        const stage = isValidBuildStage(raw) ? raw : BUILD_STAGE_ORDER[idx];
        return stage ? { stage, el } : null;
      })
      .filter(
        (entry): entry is { stage: BuildSubStage; el: HTMLButtonElement } =>
          entry !== null,
      );
  }
  return buildStepperButtons;
};

const partIndexWrap = getEl<HTMLElement>("part-index-wrap");
const btnTogglePartRail = getEl<HTMLButtonElement>("btn-toggle-part-rail");
const partRail = getEl<HTMLElement>("part-rail");

// Chapter 4: "See Pyro in Action" (3-Mode Switcher + Film Overlay + Vision Lens Overlay + Phone Console)
const actionStage = getEl<HTMLElement>("action-stage");
const actionHeaderEl = getEl<HTMLElement>("action-header");
const actionMode3dBtn = getEl<HTMLButtonElement>("action-mode-3d");
const actionModeFilmBtn = getEl<HTMLButtonElement>("action-mode-film");
const actionModeVisionBtn = getEl<HTMLButtonElement>("action-mode-vision");
const actionFilmOverlay = getEl<HTMLElement>("action-film-overlay");
const actionFilmVideo = getEl<HTMLVideoElement>("action-film-video");
const actionFilmSource = getEl<HTMLSourceElement>("action-film-source");
const actionVisionOverlay = getEl<HTMLElement>("action-vision-overlay");
const visionPeakTempEl = getEl<HTMLElement>("vision-peak-temp");
const btnToggleRoverPov = getEl<HTMLButtonElement>("btn-toggle-rover-pov");

let actionModeButtons: { mode: ActionMode; el: HTMLButtonElement }[] = [];
const ensureActionModeButtons = (): {
  mode: ActionMode;
  el: HTMLButtonElement;
}[] => {
  if (actionModeButtons.length === 0) {
    const seen = new Set<HTMLButtonElement>();
    for (const pair of [
      { mode: "3d" as const, el: actionMode3dBtn },
      { mode: "film" as const, el: actionModeFilmBtn },
      { mode: "vision" as const, el: actionModeVisionBtn },
    ]) {
      if (pair.el && !seen.has(pair.el)) {
        seen.add(pair.el);
        actionModeButtons.push({ mode: pair.mode, el: pair.el });
      }
    }
  }
  return actionModeButtons;
};

let actionPhaseButtons: {
  phase: ActionChoreographyPhase;
  el: HTMLButtonElement;
}[] = [];
const wiredActionPhaseButtons = new WeakSet<HTMLButtonElement>();
const ensureActionPhaseButtons = (): {
  phase: ActionChoreographyPhase;
  el: HTMLButtonElement;
}[] => {
  if (actionPhaseButtons.length === 0) {
    const root = getEl<HTMLElement>("action-phase-stepper") ?? actionStage;
    if (root) {
      actionPhaseButtons = Array.from(
        root.querySelectorAll<HTMLButtonElement>("[data-action-phase]"),
      )
        .map((el) => {
          const raw = el.dataset.actionPhase;
          return isValidActionPhase(raw) ? { phase: raw, el } : null;
        })
        .filter(
          (
            entry,
          ): entry is {
            phase: ActionChoreographyPhase;
            el: HTMLButtonElement;
          } => entry !== null,
        );
    }
  }
  return actionPhaseButtons;
};

const collectFilmCloseButtons = (): HTMLButtonElement[] => {
  const seen = new Set<HTMLButtonElement>();
  for (const id of ["btn-film-close", "btn-film-to-3d"]) {
    const el = getEl<HTMLButtonElement>(id);
    if (el) seen.add(el);
  }
  actionFilmOverlay
    ?.querySelectorAll<HTMLButtonElement>("[data-close-action-film]")
    .forEach((el) => seen.add(el));
  return Array.from(seen);
};

// Smartphone Console
const commandPanel = getEl<HTMLElement>("command-panel");
const commandClose = getEl<HTMLButtonElement>("command-close");
const btnMobileSheetToggle = getEl<HTMLButtonElement>("btn-mobile-sheet-toggle");
const mobileSheetLabel =
  btnMobileSheetToggle?.querySelector<HTMLElement>(".mobile-sheet-label") ??
  document.querySelector<HTMLElement>(".mobile-sheet-label");
const cmdInput = getEl<HTMLInputElement>("cmd-input");

// Chapter 5: "Why Choose Pyro."
const whyStage = getEl<HTMLElement>("why-stage");
const whyShowcaseEl =
  whyStage?.querySelector<HTMLElement>(".why-showcase") ??
  document.querySelector<HTMLElement>(".why-showcase");

// Hover Pin & Floating Component Callout
const hoverPin = getEl<HTMLElement>("hover-pin");
const calloutAnchorDots = Array.from(
  document.querySelectorAll<HTMLElement>(".callout-anchor"),
);
const callout = getEl<HTMLElement>("component-callout");
const calloutSubsystem = getEl<HTMLElement>("callout-subsystem");
const calloutSpec = getEl<HTMLElement>("callout-spec");
const calloutName = getEl<HTMLElement>("callout-name");
const calloutDesc = getEl<HTMLElement>("callout-desc");
const calloutSpecBtn = getEl<HTMLButtonElement>("callout-spec-btn");
const calloutMobileCloseBtn = getEl<HTMLButtonElement>("callout-mobile-close");

// Guided Tour HUD (DEV-only; tree-shaken in production builds)
const tourBanner = import.meta.env.DEV ? getEl<HTMLElement>("tour-banner") : null;
const tourStepLabel = import.meta.env.DEV ? getEl<HTMLElement>("tour-step-label") : null;
const tourProgressFill = import.meta.env.DEV
  ? getEl<HTMLElement>("tour-progress-fill")
  : null;
const btnTourPause = import.meta.env.DEV
  ? getEl<HTMLButtonElement>("btn-tour-pause")
  : null;
const btnTourNext = import.meta.env.DEV
  ? getEl<HTMLButtonElement>("btn-tour-next")
  : null;
const btnStopTour = import.meta.env.DEV
  ? getEl<HTMLButtonElement>("btn-stop-tour")
  : null;

// Modals & Drawers
const specDrawerEl = getEl<HTMLElement>("spec-drawer");
const mediaModal = getEl<HTMLElement>("media-modal");
const mediaModalClose = getEl<HTMLButtonElement>("media-modal-close");
const btnOpenMedia = getEl<HTMLButtonElement>("btn-open-media");
const btnMediaPreview3d = getEl<HTMLButtonElement>("btn-media-preview-3d");
const mediaVideo = getEl<HTMLVideoElement>("pyro-demo-video");
const mediaVideoSource = getEl<HTMLSourceElement>("pyro-demo-source");
const mediaVideoFallback = getEl<HTMLElement>("media-video-fallback");
const shortcutsModal = getEl<HTMLElement>("shortcuts-modal");
const shortcutsClose = getEl<HTMLButtonElement>("shortcuts-close");

// Defer video fetches immediately (zero-byte network guard); below-the-fold copy/links hydrate after first Hero paint
deferVideosOnBoot();

// ============================================================================
// Silky Lenis Smooth Scroll Controller & Desktop-Only Lazy Luxury Cursor
// ============================================================================
const lenis = createLenisController();
let lenisLocked = false;
let lastCursorHoverActive = false;
let lastCursorHoverLabel = "";

const canUseDesktopLuxuryCursor = (): boolean => {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return (
    window.innerWidth >= 960 &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !window.matchMedia("(pointer: coarse)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
};

let luxuryCursorInstance: LuxuryCursorController | null = null;
let luxuryCursorLoadPromise: Promise<LuxuryCursorController | null> | null =
  null;

const ensureLuxuryCursorLoaded = (): Promise<LuxuryCursorController | null> => {
  if (isDisposed || !canUseDesktopLuxuryCursor()) {
    return Promise.resolve(null);
  }
  if (luxuryCursorInstance) {
    return Promise.resolve(luxuryCursorInstance);
  }
  if (luxuryCursorLoadPromise) {
    return luxuryCursorLoadPromise;
  }
  luxuryCursorLoadPromise = import("./ui/luxuryCursor")
    .then(({ createLuxuryCursor }) => {
      if (isDisposed || !canUseDesktopLuxuryCursor()) {
        luxuryCursorLoadPromise = null;
        return null;
      }
      const ctrl = createLuxuryCursor();
      luxuryCursorInstance = ctrl;
      if (lastCursorHoverActive || lastCursorHoverLabel) {
        ctrl.setInteractiveHover(lastCursorHoverActive, lastCursorHoverLabel);
      }
      return ctrl;
    })
    .catch(() => {
      luxuryCursorLoadPromise = null;
      return null;
    });
  return luxuryCursorLoadPromise;
};

const disposeLuxuryCursorInstance = () => {
  if (luxuryCursorInstance) {
    luxuryCursorInstance.dispose();
    luxuryCursorInstance = null;
  }
  luxuryCursorLoadPromise = null;
};

const luxuryCursor: LuxuryCursorController = {
  setInteractiveHover(active: boolean, label = "") {
    if (luxuryCursorInstance) {
      luxuryCursorInstance.setInteractiveHover(active, label);
    } else if (active && canUseDesktopLuxuryCursor()) {
      void ensureLuxuryCursorLoaded();
    }
  },
  isEnabled: () => luxuryCursorInstance?.isEnabled() ?? false,
  dispose: disposeLuxuryCursorInstance,
};

let luxuryCursorPrimed = false;
const primeLuxuryCursorWhenIdle = () => {
  if (isDisposed || luxuryCursorPrimed || !canUseDesktopLuxuryCursor()) return;
  luxuryCursorPrimed = true;
  void ensureLuxuryCursorLoaded();
};

// ============================================================================
// Lazy Audio Foley Engine (Muted by Default; Loaded Only on First Enable)
// ============================================================================
let foleyInstance: FoleyEngine | null = null;
let foleyLoadPromise: Promise<FoleyEngine | null> | null = null;
let foleyDesiredEnabled = false;
let foleyPendingConfirmChime = false;

const ensureFoleyLoaded = (): Promise<FoleyEngine | null> => {
  if (isDisposed) return Promise.resolve(null);
  if (foleyInstance) return Promise.resolve(foleyInstance);
  if (foleyLoadPromise) return foleyLoadPromise;

  foleyLoadPromise = import("./audio/foley")
    .then(({ createFoleyEngine }) => {
      if (isDisposed) {
        foleyLoadPromise = null;
        return null;
      }
      const engine = createFoleyEngine();
      foleyInstance = engine;
      engine.setEnabled(foleyDesiredEnabled);
      syncAudioButtonUI();
      if (foleyDesiredEnabled && foleyPendingConfirmChime) {
        foleyPendingConfirmChime = false;
        engine.playChime("confirm");
      }
      return engine;
    })
    .catch(() => {
      foleyLoadPromise = null;
      foleyDesiredEnabled = false;
      foleyPendingConfirmChime = false;
      syncAudioButtonUI();
      return null;
    });
  return foleyLoadPromise;
};

const foley: FoleyEngine = {
  setEnabled(enabled: boolean) {
    foleyDesiredEnabled = enabled;
    if (!enabled) {
      foleyPendingConfirmChime = false;
      foleyInstance?.setEnabled(false);
      return;
    }
    if (foleyInstance) {
      foleyInstance.setEnabled(true);
    } else {
      void ensureFoleyLoaded();
    }
  },
  isEnabled: () => (foleyInstance ? foleyInstance.isEnabled() : foleyDesiredEnabled),
  updateContinuous(wheelSpeed: number, fireIntensity: number, active: boolean) {
    if (!foleyInstance || !foleyDesiredEnabled) return;
    foleyInstance.updateContinuous(wheelSpeed, fireIntensity, active);
  },
  playChime(kind: FoleyChimeKind) {
    if (!foleyInstance || !foleyDesiredEnabled) return;
    foleyInstance.playChime(kind);
  },
  dispose() {
    foleyDesiredEnabled = false;
    foleyPendingConfirmChime = false;
    foleyInstance?.dispose();
    foleyInstance = null;
    foleyLoadPromise = null;
  },
};

const syncAudioButtonUI = () => {
  if (!btnToggleAudio) return;
  const on = foley.isEnabled();
  btnToggleAudio.classList.toggle("is-active", on);
  btnToggleAudio.setAttribute("aria-pressed", on ? "true" : "false");
  btnToggleAudio.setAttribute(
    "aria-label",
    on ? "Mute sound effects" : "Enable sound effects",
  );
  // Swap only the icon SVG so sibling label <span> and <kbd> inside #nav-more-menu stay intact
  const existingSvg = btnToggleAudio.querySelector("svg");
  if (existingSvg) {
    existingSvg.outerHTML = on ? AUDIO_ACTIVE_SVG : AUDIO_MUTED_SVG;
  } else {
    btnToggleAudio.innerHTML = on ? AUDIO_ACTIVE_SVG : AUDIO_MUTED_SVG;
  }
};

const toggleAudioFoley = () => {
  const next = !foley.isEnabled();
  if (next) {
    if (foleyInstance) {
      foley.setEnabled(true);
      foley.playChime("confirm");
    } else {
      foleyPendingConfirmChime = true;
      foley.setEnabled(true);
    }
  } else {
    foley.setEnabled(false);
  }
  syncAudioButtonUI();
};

document.addEventListener(
  "visibilitychange",
  () => {
    const visible = document.visibilityState === "visible";
    if (!visible) {
      foley.updateContinuous(0, 0, false);
      actionFilmPlayer?.pause();
      if (actionFilmVideo && !actionFilmVideo.paused) {
        actionFilmVideo.pause();
      }
      parallaxLastFrameMs = 0;
    }
    guidedTour?.onVisibilityChange(visible);
  },
  { signal },
);
// ============================================================================
// Cached Layout Metrics & UI State (Zero Per-Frame Layout Reads)
// ============================================================================
interface SafeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

let viewportW = Math.max(window.innerWidth, 1);
let viewportH = Math.max(window.innerHeight, 1);
let maxScroll = 1;
let stageMaxScroll = 1;
let cachedStageOriginX = 0;
let cachedStageOriginY = 0;
let cachedStageWidth = viewportW;
let cachedStageHeight = viewportH;
let cachedCanvasOffsetX = 0;
let cachedCanvasOffsetY = 0;
interface CachedCalloutDims {
  width: number;
  height: number;
  borderX: number;
}

let cachedCalloutWidth = Math.min(312, viewportW - 32);
let cachedCalloutHeight = 152;
let cachedCalloutBorderX = 1;
let cachedCalloutStubWidth = 0;
let cachedHudTopHeight = 0;
const calloutDimCache = new Map<string, CachedCalloutDims>();
let lastLeaderLenStr = "";
let lastLeaderAngleStr = "";
let lastHoverPinTransformStr = "";
let lastCalloutTransformStr = "";
let lastAnchorDotsVisible: boolean | null = null;
let cachedWhatEditorialRect: SafeRect | null = null;
let cachedWhatStageRect: SafeRect | null = null;
let cachedWhyShowcaseRect: SafeRect | null = null;
let cachedWhyStageRect: SafeRect | null = null;
let cachedBuildHeaderRect: SafeRect | null = null;
let cachedBuildStageRect: SafeRect | null = null;
let cachedActionHeaderRect: SafeRect | null = null;
let cachedActionStageRect: SafeRect | null = null;
let cachedDataFlowRect: SafeRect | null = null;
let cachedCommandPanelRect: SafeRect | null = null;
let cachedPartRailRect: SafeRect | null = null;
let cachedTourBannerRect: SafeRect | null = null;
let cachedMobileBottomSheetTop: number | null = null;

const refreshStageFrameMetrics = () => {
  if (stageSticky) {
    const stageRect = stageSticky.getBoundingClientRect();
    cachedStageOriginX = stageRect.left;
    cachedStageOriginY = stageRect.top;
    cachedStageWidth = stageRect.width > 0 ? stageRect.width : viewportW;
    cachedStageHeight = stageRect.height > 0 ? stageRect.height : viewportH;
  } else {
    cachedStageOriginX = 0;
    cachedStageOriginY = 0;
    cachedStageWidth = viewportW;
    cachedStageHeight = viewportH;
  }
  if (mount) {
    const mountRect = mount.getBoundingClientRect();
    cachedCanvasOffsetX = mountRect.left - cachedStageOriginX;
    cachedCanvasOffsetY = mountRect.top - cachedStageOriginY;
  } else {
    cachedCanvasOffsetX = 0;
    cachedCanvasOffsetY = 0;
  }
};

const measureCalloutDimensions = (componentId?: string) => {
  if (!callout || callout.hidden) return;
  const rect = callout.getBoundingClientRect();
  const width =
    rect.width > 0
      ? rect.width
      : callout.offsetWidth || Math.min(312, viewportW - 32);
  const height =
    rect.height > 0 ? rect.height : callout.offsetHeight || 152;
  const borderX = callout.clientLeft > 0 ? callout.clientLeft : 1;
  cachedCalloutWidth = width;
  cachedCalloutHeight = height;
  cachedCalloutBorderX = borderX;
  if (componentId && rect.width > 0 && rect.height > 0) {
    calloutDimCache.set(componentId, { width, height, borderX });
  }
  if (
    cachedCalloutStubWidth === 0 &&
    typeof window.getComputedStyle === "function" &&
    callout.dataset.side
  ) {
    const stubW = Number.parseFloat(
      window.getComputedStyle(callout, "::before").width,
    );
    if (Number.isFinite(stubW) && stubW >= 12 && stubW <= 40) {
      cachedCalloutStubWidth = stubW;
    }
  }
};

const measureSafeRect = (el: HTMLElement | null): SafeRect | null => {
  if (!el || el.hidden) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return {
    left: rect.left - cachedStageOriginX,
    top: rect.top - cachedStageOriginY,
    right: rect.right - cachedStageOriginX,
    bottom: rect.bottom - cachedStageOriginY,
  };
};

const measureMobileBottomSheetTop = (): number | null => {
  const isLandscapeMobile = viewportW <= 960 && viewportH <= 520;
  if (viewportW > 960 || isLandscapeMobile) return null;
  const activeBottomSheet: HTMLElement | null =
    lastCommandOpen === true
      ? commandPanel
      : lastShowWhat === true
        ? whatStage
        : lastShowGuide === true
          ? howBuiltStage
          : lastShowWhy === true
            ? whyStage
            : null;
  if (!activeBottomSheet || activeBottomSheet.hidden) return null;
  const height = activeBottomSheet.offsetHeight;
  const rect = activeBottomSheet.getBoundingClientRect();
  const bottomMargin = activeBottomSheet === commandPanel ? 0 : 10;
  const restingTop =
    height > 0 && height < viewportH
      ? viewportH - height - bottomMargin
      : null;
  const rectTop =
    rect.height > 0 && rect.top > 0 && rect.top < viewportH ? rect.top : null;
  if (restingTop !== null && rectTop !== null) {
    return Math.min(restingTop, rectTop);
  }
  return restingTop ?? rectTop;
};

const refreshSafeZoneMetrics = () => {
  refreshStageFrameMetrics();
  cachedHudTopHeight = hudTop ? Math.ceil(hudTop.offsetHeight) : 0;
  cachedWhatEditorialRect =
    lastShowWhat === true ? measureSafeRect(whatEditorialEl) : null;
  cachedWhatStageRect =
    lastShowWhat === true ? measureSafeRect(whatStage) : null;
  cachedWhyShowcaseRect =
    lastShowWhy === true ? measureSafeRect(whyShowcaseEl) : null;
  cachedWhyStageRect =
    lastShowWhy === true ? measureSafeRect(whyStage) : null;
  cachedBuildHeaderRect =
    lastShowGuide === true ? measureSafeRect(buildHeaderEl) : null;
  cachedBuildStageRect =
    lastShowGuide === true ? measureSafeRect(howBuiltStage) : null;
  cachedActionHeaderRect =
    lastShowActionStage === true ? measureSafeRect(actionHeaderEl) : null;
  cachedActionStageRect =
    lastShowActionStage === true ? measureSafeRect(actionStage) : null;
  cachedDataFlowRect =
    lastShowDataFlow === true ? measureSafeRect(dataFlowCard) : null;
  cachedCommandPanelRect =
    lastCommandOpen === true ? measureSafeRect(commandPanel) : null;
  cachedPartRailRect =
    partRailExpanded && lastShowPartIndex === true
      ? measureSafeRect(partRail)
      : null;
  cachedTourBannerRect =
    import.meta.env.DEV && tourActive && tourBanner && !tourBanner.hidden
      ? measureSafeRect(tourBanner)
      : null;
  cachedMobileBottomSheetTop = measureMobileBottomSheetTop();
};

let layoutMetricsReady = false;

const seedHeroViewportMetrics = () => {
  viewportW = Math.max(window.innerWidth, 1);
  viewportH = Math.max(window.innerHeight, 1);
  cachedStageOriginX = 0;
  cachedStageOriginY = 0;
  cachedStageWidth = viewportW;
  cachedStageHeight = viewportH;
  cachedCanvasOffsetX = 0;
  cachedCanvasOffsetY = 0;
  // Pure math estimate for 1650vh track until deferred boot or first real scroll measures DOM
  const estimatedTravel = Math.max(viewportH * 15.5, 1);
  maxScroll = estimatedTravel;
  stageMaxScroll = estimatedTravel;
};

const refreshLayoutMetrics = () => {
  layoutMetricsReady = true;
  viewportW = Math.max(window.innerWidth, 1);
  viewportH = Math.max(window.innerHeight, 1);
  if (mobileSheetExpanded && viewportH <= 520) {
    applyMobileSheetExpanded(false);
  }
  const trackHeight = Math.max(
    scrollTrack.offsetHeight,
    document.documentElement.scrollHeight,
    document.body?.scrollHeight ?? 0,
  );
  maxScroll = Math.max(trackHeight - viewportH, 1);
  const buildLogEl = document.getElementById("build-log") ?? siteFooter;
  const stageEndTop = buildLogEl
    ? Math.round(buildLogEl.getBoundingClientRect().top + window.scrollY)
    : trackHeight;
  stageMaxScroll = Math.max(
    Math.min(stageEndTop - viewportH, maxScroll),
    Math.min(viewportH, maxScroll),
    1,
  );
  refreshSafeZoneMetrics();
  if (viewportW <= 960) {
    clearWhatCardParallax();
    clearDataFlowCardParallax();
    clearWhyCardParallax();
  }
};

const ensureLayoutMetricsReady = () => {
  if (!layoutMetricsReady) {
    refreshLayoutMetrics();
  }
};

const getStageProgressFromScrollY = (scrollY: number): number => {
  if (scrollY <= 0) return 0;
  ensureLayoutMetricsReady();
  if (stageMaxScroll <= 0) return 0;
  return Math.max(0, Math.min(1, scrollY / stageMaxScroll));
};

const getStageProgress = (): number => getStageProgressFromScrollY(lenis.getScrollY());

// Smooth callout, hover-bridge & wheel-bug-proof selection state
let calloutX = 0;
let calloutY = 0;
let calloutInitialized = false;
let lastCalloutSide: "left" | "right" | null = null;
let lastComponentId: string | null = null;
let recentHoveredId: string | null = null;
let recentHoverClearTimer: number | null = null;
let calloutHovered = false;
let calloutPinnedId: string | null = null;
let pinnedChipId: string | null = null;
let partChipHoveredId: string | null = null;
let pinnedAtScrollProgress: number | null = null;
let dismissedAtScrollProgress: number | null = null;
let calloutDismissCooldownUntil = 0;
let dismissedComponentId: string | null = null;
let programmaticPinJumpUntil = 0;

// Transient non-locking disassembly part preview state (pinned How It's Built)
const ROBOT_COMPONENT_BY_ID = new Map(
  ROBOT_COMPONENTS.map((comp) => [comp.id, comp]),
);
const DISASSEMBLY_PREVIEW_ORDER = [...ROBOT_COMPONENTS].sort(
  (a, b) => a.stagger[1] - b.stagger[1],
);
let disassemblyPreviewId: string | null = null;
let disassemblyPreviewActive = false;
let motionOwnsDisassemblyPreview = false;
let disassemblyPreviewCard: HTMLElement | null = null;
let disassemblyPreviewNameEl: HTMLElement | null = null;
let disassemblyPreviewFactEl: HTMLElement | null = null;

// Guarded overlay state (prevents redundant DOM mutations inside rAF)
let lastChapter: ScrollChapter | null = null;
let lastBuildStage: BuildSubStage | null = null;
let lastActionPhase: ActionChoreographyPhase | null = null;
let lastActionPhaseSyncedCount = -1;
let lastScrollProgress = 0;
let lastScrollDeployProgress = 0;
let lastTelemetryFireActive = false;
let lastTelemetryBlanketDeployed = false;
let lastScrollPercent = 0;
let lastCounterReveal = 0;
let lastHeroHidden: boolean | null = null;
let lastShowWhat: boolean | null = null;
let lastShowGuide: boolean | null = null;
let lastDimGuide: boolean | null = null;
let lastShowPartIndex: boolean | null = null;
let partRailExpanded = false;
let lastShowDataFlow: boolean | null = null;
let lastShowActionStage: boolean | null = null;
let lastShowActionFilm: boolean | null = null;
let lastShowActionVision: boolean | null = null;
let lastShowWhy: boolean | null = null;
let lastCommandOpen: boolean | null = null;
let lastChapterDotsHidden: boolean | null = null;
let lastCameraPresetBarHidden: boolean | null = null;
let lastCalloutActive = false;

// Inspector, Action Mode & Expansion states
let activeActionMode: ActionMode = "3d";
let pendingActionModeOnEnter: ActionMode | null = null;
let pendingFilmSeekSec: number | null = null;
let sensorsEnabled = false;
let xrayEnabled = false;
let signalFlowEnabled = false;
let signalFlowOverride: boolean | null = null;
let cadGuidesEnabled = false;
let roverPovActive = false;
let activeCameraPreset: CameraPresetId = "hero";
let manualExplodeOverride: number | null = null;
let lastScrubberInt = -1;
let activeScenario: VisionScenario = "fire";
let activeVisionMode: VisionMode = "rgb";
let activeThermalPalette: ThermalPalette = "ironbow";
let phoneConsoleReady = false;
let slowMoActive = false;
let whyPillarHoveredComponentId: string | null = null;
let whyPillarDroveFocus = false;
const whyPillarElements: HTMLElement[] = [];

// Multi-Layer GPU Parallax Driver State (stepped in the single GSAP ticker)
let parallaxPointerTargetX = 0;
let parallaxPointerTargetY = 0;
let parallaxPointerX = 0;
let parallaxPointerY = 0;
let parallaxNeedsStep = false;
let heroScrollProgress = 0;
let parallaxLastFrameMs = 0;
let orbParallaxStyled = false;
let gridParallaxStyled = false;
let heroParallaxStyled = false;
let whatCardParallaxStyled = false;
let dataFlowCardParallaxStyled = false;
let whyCardParallaxStyled = false;
let dataFlowShownAtMs = 0;
const ORB_DEPTH_SCALES = [1.0, 0.86, 0.74] as const;
const lastOrbTransforms: string[] = [];
let lastGridTransform = "";
let lastHeroTransform = "";
let lastWhatCardTransform = "";
let lastDataFlowCardTransform = "";
let lastWhyCardTransform = "";

// Command drawer state & 2-second In Action kitchen-only beat
let commandDrawerPinned = false;
let commandDismissedInAction = false;
let inActionChapter = false;
let autoReleasePinInAction = false;
let mobileSheetExpanded = false;
let inActionPhoneDelayTimerId: number | null = null;
let inActionPhoneBeatReady = false;
let inActionImmediateConsole = false;

// Pointer modality, Reset View gating & single-ticker coalesced post-paint layout sync
let lastInputPointerType = "mouse";
let experienceOrbitDirty = false;
let genuineUserOrbitActive = false;
let lastResetViewVisible: boolean | null = null;

const LAYOUT_SYNC_WHAT = 1 << 0;
const LAYOUT_SYNC_WHY = 1 << 1;
const LAYOUT_SYNC_GUIDE = 1 << 2;
const LAYOUT_SYNC_PART_RAIL = 1 << 3;
const LAYOUT_SYNC_TOUR = 1 << 4;
const LAYOUT_SYNC_CMD_NO_TRANSITION = 1 << 5;

let pendingLayoutSyncMask = 0;
let commandPanelNoTransitionTicks = 0;
let deferredLayoutFallbackRafId: number | null = null;

// Monotonic post-deploy cooling & replay scrub telemetry sync state
let postDeployCoolingActive = false;
let postDeployCoolingTempC = SCENARIO_TEMP_C.fire;
let postDeployCoolingLastSec = 0;
let lastSyncedPanTempRounded = -1;
let lastSyncedPanExtinguished: boolean | null = null;
let lastSent3DCoolProgress = -1;
let deployScrubActive = false;
let lastScrubFirePhase: "fire" | "smothered" | null = null;
let lastCommandPanelUserInteractionMs = 0;
let suppressingPrematureDeploySync = false;

if (commandPanel) {
  const markCommandPanelUserInteraction = () => {
    lastCommandPanelUserInteractionMs = performance.now();
  };
  commandPanel.addEventListener("pointerdown", markCommandPanelUserInteraction, {
    capture: true,
    passive: true,
    signal,
  });
  commandPanel.addEventListener("click", markCommandPanelUserInteraction, {
    capture: true,
    passive: true,
    signal,
  });
  commandPanel.addEventListener("keydown", markCommandPanelUserInteraction, {
    capture: true,
    passive: true,
    signal,
  });
  commandPanel.addEventListener("submit", markCommandPanelUserInteraction, {
    capture: true,
    passive: true,
    signal,
  });
}

const isTouchOrMobileInteraction = (pointerType?: string): boolean =>
  viewportW <= 960 ||
  window.innerWidth <= 960 ||
  pointerType === "touch" ||
  lastInputPointerType === "touch" ||
  (typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches);

window.addEventListener(
  "pointerdown",
  (e) => {
    if (e.pointerType) {
      lastInputPointerType = e.pointerType;
    }
  },
  { passive: true, capture: true, signal },
);

const flushDeferredLayoutSync = () => {
  if (isDisposed) return;
  if (deferredLayoutFallbackRafId !== null) {
    window.cancelAnimationFrame(deferredLayoutFallbackRafId);
    deferredLayoutFallbackRafId = null;
  }
  const mask = pendingLayoutSyncMask;
  if (mask === 0 && commandPanelNoTransitionTicks === 0) return;
  pendingLayoutSyncMask = 0;

  if ((mask & LAYOUT_SYNC_WHAT) !== 0 && lastShowWhat === true) {
    cachedWhatEditorialRect = measureSafeRect(whatEditorialEl);
    cachedWhatStageRect = measureSafeRect(whatStage);
  }
  if ((mask & LAYOUT_SYNC_WHY) !== 0 && lastShowWhy === true) {
    cachedWhyShowcaseRect = measureSafeRect(whyShowcaseEl);
    cachedWhyStageRect = measureSafeRect(whyStage);
  }
  if ((mask & LAYOUT_SYNC_GUIDE) !== 0 && lastShowGuide === true) {
    cachedBuildHeaderRect = measureSafeRect(buildHeaderEl);
    cachedBuildStageRect = measureSafeRect(howBuiltStage);
  }
  if (
    (mask & LAYOUT_SYNC_PART_RAIL) !== 0 &&
    partRailExpanded &&
    lastShowPartIndex === true
  ) {
    cachedPartRailRect = measureSafeRect(partRail);
  }
  if (import.meta.env.DEV && (mask & LAYOUT_SYNC_TOUR) !== 0 && tourActive) {
    cachedTourBannerRect = measureSafeRect(tourBanner);
  }
  if (commandPanelNoTransitionTicks > 0) {
    commandPanelNoTransitionTicks -= 1;
    if (commandPanelNoTransitionTicks === 0) {
      commandPanel?.classList.remove("no-transition");
    }
  }
};

const scheduleDeferredLayoutSync = (flag: number) => {
  if (isDisposed) return;
  if (flag === LAYOUT_SYNC_CMD_NO_TRANSITION) {
    commandPanelNoTransitionTicks = 2;
  } else {
    pendingLayoutSyncMask |= flag;
  }
  // When motionBridge's single gsap.ticker is active, onTick flushes this on the next frame with zero standalone RAFs.
  if (!motionBridge && deferredLayoutFallbackRafId === null) {
    deferredLayoutFallbackRafId = window.requestAnimationFrame(() => {
      deferredLayoutFallbackRafId = null;
      flushDeferredLayoutSync();
    });
  }
};

// Hash sync guard
let hashSyncEnabled = false;
let pendingHashTarget: ScrollChapter | null = null;

// Timers & lazy-load tracking
let fallbackDeployTimerId: number | null = null;
let servoChimeTimerId: number | null = null;
let commandFocusTimerId: number | null = null;
let pendingFocusCommandInput = false;
let secondaryRigsRequested = false;
let kitchenIblPrefetched = false;
let wiringHarnessRequested = false;
let wiringHarnessExplodedRequested = false;
let inActionModulesPrefetched = false;
let externalRenderLoopActive = false;

// Lazy Guided Tour controller (DEV-only)
let guidedTour: GuidedTourController | null = null;
let guidedTourPromise: Promise<GuidedTourController | null> | null = null;
let tourActive = false;

const chipMap = new Map<string, HTMLButtonElement>();
let experience: ExtendedPyroBotExperience | null = null;
let webglAvailable = false;
let webglFallbackNeeded = false;
let motionBridge: MotionBridgeController | null = null;
let uiChrome: UIChromeController | null = null;

const syncWebglFallbackVisibility = () => {
  if (!webglFallback) return;
  const shouldShow =
    webglFallbackNeeded &&
    !webglAvailable &&
    (lastChapter === null || lastChapter === "meet-pyro") &&
    lastCommandOpen !== true;
  webglFallback.hidden = !shouldShow;
};

const syncUrlHash = (chapter: ScrollChapter) => {
  const targetHash = `#${chapter}`;
  if (window.location.hash === targetHash) return;
  try {
    history.replaceState(null, "", targetHash);
  } catch {
    // Ignore history restrictions in sandboxed/file contexts
  }
};

const setExperienceScrollProgress = (
  exp: ExtendedPyroBotExperience | null,
  progress: number,
  options?: { immediate?: boolean },
) => {
  if (!exp) return;
  exp.setScrollProgress(progress, options);
};

const scrollToRatio = (
  ratio: number,
  options?: { immediate?: boolean; duration?: number },
) => {
  if (lenisLocked) return;
  ensureLayoutMetricsReady();
  const clamped = Math.max(0, Math.min(1, ratio));
  const targetY = Math.round(stageMaxScroll * clamped);
  const immediate =
    options?.immediate === true || Boolean(prefersReducedMotionQuery?.matches);

  if (immediate) {
    lenis.scrollTo(targetY, { immediate: true });
    if (experience) {
      setExperienceScrollProgress(experience, clamped, { immediate: true });
    }
    syncOverlaysWithout3D(clamped);
  } else {
    lenis.scrollTo(targetY, {
      duration: options?.duration ?? NAV_SCROLL_DURATION_SEC,
    });
  }
};

// ============================================================================
// Synced Post-Deploy Monotonic Cooling & WebGL Fallback Deployment Timer
// ============================================================================
const syncVisionPeakTempDom = (tempC: number, extinguished: boolean) => {
  const rounded = Math.round(Math.max(0, Math.min(999, tempC)));
  const extVision = aiVision as ExtendedLazyAIVisionController;
  if (typeof extVision.setLivePeakTempC === "function") {
    extVision.setLivePeakTempC(rounded, extinguished);
  }
  // Keep #vision-peak-temp locked with #phone-ops-temp even when AI Vision overlay is closed or unloaded
  if (!aiVision.isLoaded() || lastShowActionVision !== true) {
    const el =
      visionPeakTempEl && visionPeakTempEl.isConnected
        ? visionPeakTempEl
        : getEl<HTMLElement>("vision-peak-temp");
    const nextText = `${rounded}°C`;
    if (el && el.textContent !== nextText) {
      el.textContent = nextText;
    }
  }
};

const computeInductionCoolProgress = (
  tempC: number,
  extinguished: boolean,
): number => {
  if (!extinguished || activeScenario !== "fire" || !Number.isFinite(tempC)) {
    return 0;
  }
  const span = Math.max(1, SCENARIO_TEMP_C.fire - SMOTHERED_RESIDUAL_TEMP_C);
  return Math.max(0, Math.min(1, (SCENARIO_TEMP_C.fire - tempC) / span));
};

const syncCoolingToExperience = (
  exp: ExtendedPyroBotExperience | null,
  tempC: number,
  extinguished: boolean,
  force = false,
) => {
  if (!exp || !Number.isFinite(tempC)) return;
  const clampedTemp = Math.max(0, Math.min(999, tempC));
  const coolProgress = computeInductionCoolProgress(clampedTemp, extinguished);
  if (force || Math.abs(coolProgress - lastSent3DCoolProgress) > 1e-3) {
    lastSent3DCoolProgress = coolProgress;
    exp.setInductionCooling?.(coolProgress);
  }
  exp.setPanTempC?.(clampedTemp, extinguished);
};

const pushSyncedPanTemp = (
  tempC: number,
  extinguished: boolean,
  force = false,
) => {
  if (!Number.isFinite(tempC)) return;
  const clampedTemp = Math.max(0, Math.min(999, tempC));
  const rounded = Math.round(clampedTemp);
  const roundedChanged = rounded !== lastSyncedPanTempRounded;
  const extinguishedChanged = extinguished !== lastSyncedPanExtinguished;

  if (roundedChanged || extinguishedChanged || force) {
    lastSyncedPanTempRounded = rounded;
    lastSyncedPanExtinguished = extinguished;
    if (phoneConsoleReady) {
      phoneConsole.setLivePanTempC(rounded, extinguished);
    }
    syncVisionPeakTempDom(rounded, extinguished);
  }

  // Forward smooth floating-point cooling progress to 3D PyroBotExperience / kitchenCounter
  if (
    experience &&
    (force ||
      roundedChanged ||
      extinguishedChanged ||
      Math.abs(
        computeInductionCoolProgress(clampedTemp, extinguished) -
          lastSent3DCoolProgress,
      ) > 1e-3)
  ) {
    syncCoolingToExperience(
      experience,
      clampedTemp,
      extinguished,
      force || extinguishedChanged,
    );
  }
};

const stopPostDeployCooling = () => {
  postDeployCoolingActive = false;
  postDeployCoolingLastSec = 0;
};

const startPostDeployCooling = () => {
  deployScrubActive = false;
  lastScrubFirePhase = null;
  if (prefersReducedMotionQuery?.matches) {
    stopPostDeployCooling();
    postDeployCoolingTempC = SMOTHERED_RESIDUAL_TEMP_C;
    pushSyncedPanTemp(SMOTHERED_RESIDUAL_TEMP_C, true, true);
    return;
  }
  const startTemp = Math.max(
    SMOTHERED_RESIDUAL_TEMP_C,
    Math.min(SCENARIO_TEMP_C.fire, postDeployCoolingTempC),
  );
  postDeployCoolingTempC = startTemp;
  postDeployCoolingActive = startTemp > SMOTHERED_RESIDUAL_TEMP_C;
  postDeployCoolingLastSec = 0;
  pushSyncedPanTemp(startTemp, true, true);
};

const stepTickerCooling = (timeSec: number) => {
  if (!postDeployCoolingActive || deployScrubActive || isDisposed) return;
  if (activeScenario !== "fire" || phoneConsole.getState().status !== "extinguished") {
    stopPostDeployCooling();
    return;
  }
  if (prefersReducedMotionQuery?.matches) {
    stopPostDeployCooling();
    postDeployCoolingTempC = SMOTHERED_RESIDUAL_TEMP_C;
    pushSyncedPanTemp(SMOTHERED_RESIDUAL_TEMP_C, true);
    return;
  }
  const dt =
    postDeployCoolingLastSec > 0
      ? Math.min(0.05, Math.max(0, timeSec - postDeployCoolingLastSec))
      : 1 / 60;
  postDeployCoolingLastSec = timeSec;

  const decay = Math.exp(-dt / POST_DEPLOY_COOLING_TAU_SEC);
  const nextTemp =
    SMOTHERED_RESIDUAL_TEMP_C +
    (postDeployCoolingTempC - SMOTHERED_RESIDUAL_TEMP_C) * decay;

  // Strictly monotonic cooling: never bounce upward; settle cleanly at 68°C
  postDeployCoolingTempC = Math.min(postDeployCoolingTempC, nextTemp);
  if (postDeployCoolingTempC <= SMOTHERED_RESIDUAL_TEMP_C + 0.45) {
    postDeployCoolingTempC = SMOTHERED_RESIDUAL_TEMP_C;
    stopPostDeployCooling();
  }
  pushSyncedPanTemp(postDeployCoolingTempC, true);
};

const cancelFallbackDeployTimer = () => {
  if (fallbackDeployTimerId !== null) {
    window.clearTimeout(fallbackDeployTimerId);
    fallbackDeployTimerId = null;
  }
};

const scheduleFallbackDeployTimer = () => {
  cancelFallbackDeployTimer();
  fallbackDeployTimerId = window.setTimeout(() => {
    fallbackDeployTimerId = null;
    if (isDisposed) return;
    foley.playChime("steam");
    phoneConsole.onDeploymentFinished();
    const state = phoneConsole.getState();
    aiVision.setZone(state.fireZone, state.zoneId);
    aiVision.setFireState(false, 0, state.standoffCm, state.inferenceMs, true);
    startPostDeployCooling();
  }, 2000);
};

// ============================================================================
// Overlay, Stage, Stepper & 3-Mode Action Appliers
// ============================================================================
const syncEffectiveFocus = () => {
  experience?.setFocusedComponent(
    calloutPinnedId ??
      pinnedChipId ??
      partChipHoveredId ??
      whyPillarHoveredComponentId,
  );
};

const clearOrbParallax = () => {
  if (!orbParallaxStyled) return;
  for (let i = 0; i < auraOrbs.length; i += 1) {
    const orb = auraOrbs[i];
    orb.style.transform = "";
    orb.style.animation = "";
  }
  lastOrbTransforms.length = 0;
  orbParallaxStyled = false;
};

const clearGridVeilParallax = () => {
  if (!gridParallaxStyled || !parallaxGridVeil) return;
  parallaxGridVeil.style.transform = "";
  lastGridTransform = "";
  gridParallaxStyled = false;
};

const clearHeroWordmarkParallax = () => {
  if (heroWordmark && heroParallaxStyled) {
    heroWordmark.style.transform = "";
    heroWordmark.style.transition = "";
    lastHeroTransform = "";
    heroParallaxStyled = false;
  }
};

const clearWhatCardParallax = () => {
  if (!whatCardParallaxStyled || !whatEditorialEl) return;
  whatEditorialEl.style.transform = "";
  lastWhatCardTransform = "";
  whatCardParallaxStyled = false;
};

const clearDataFlowCardParallax = () => {
  if (!dataFlowCardParallaxStyled || !dataFlowCard) return;
  dataFlowCard.style.transform = "";
  dataFlowCard.style.transition = "";
  lastDataFlowCardTransform = "";
  dataFlowCardParallaxStyled = false;
};

const clearWhyCardParallax = () => {
  if (!whyCardParallaxStyled || !whyShowcaseEl) return;
  whyShowcaseEl.style.transform = "";
  lastWhyCardTransform = "";
  whyCardParallaxStyled = false;
};

const clearAllParallaxLayers = () => {
  parallaxNeedsStep = false;
  parallaxLastFrameMs = 0;
  parallaxPointerTargetX = 0;
  parallaxPointerTargetY = 0;
  parallaxPointerX = 0;
  parallaxPointerY = 0;
  clearOrbParallax();
  clearGridVeilParallax();
  clearHeroWordmarkParallax();
  clearWhatCardParallax();
  clearDataFlowCardParallax();
  clearWhyCardParallax();
};

const applyHeroWordmarkTransform = () => {
  if (
    !heroWordmark ||
    lastHeroHidden === true ||
    lastChapter !== "meet-pyro" ||
    prefersReducedMotionQuery?.matches
  ) {
    clearHeroWordmarkParallax();
    return;
  }
  const p = Math.max(0, Math.min(1, heroScrollProgress / 0.08));
  const scale = 1 + p * 0.06;
  const scrollCounterY = p * Math.min(viewportH * 0.13, 115) * 0.55;
  const pointerActive = viewportW >= 768;
  const tx = pointerActive ? -parallaxPointerX * 16 : 0;
  const ty = (pointerActive ? -parallaxPointerY * 9 : 0) - scrollCounterY;

  if (!heroParallaxStyled) {
    heroWordmark.style.transition =
      "opacity 520ms var(--ease-out-quint), visibility 520ms linear";
    heroParallaxStyled = true;
  }
  const nextTransform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
  if (nextTransform !== lastHeroTransform) {
    heroWordmark.style.transform = nextTransform;
    lastHeroTransform = nextTransform;
  }
};

const applyMultiLayerParallax = (now = performance.now()) => {
  if (prefersReducedMotionQuery?.matches) {
    clearAllParallaxLayers();
    return;
  }

  const pointerActive = viewportW >= 768;
  const isDesktopCards = viewportW > 960;
  const px = pointerActive ? parallaxPointerX : 0;
  const py = pointerActive ? parallaxPointerY : 0;
  const scrollSpan = Math.min(viewportH * 0.28, 240);
  const centeredScroll = heroScrollProgress - 0.5;
  const showBackdropPlanes = lastChapter !== "in-action";

  // Layer 0: Deep ambient aura orbs (0.18x scroll drift + +/-18px / +/-10px pointer shift)
  if (showBackdropPlanes && auraOrbs.length > 0) {
    const baseScrollY = -centeredScroll * scrollSpan * 0.18;
    for (let i = 0; i < auraOrbs.length; i += 1) {
      const orb = auraOrbs[i];
      const depth = ORB_DEPTH_SCALES[i] ?? 0.8;
      if (!orbParallaxStyled) {
        orb.style.animation = "none";
      }
      const ox = px * 18 * depth;
      const oy = py * 10 * depth + baseScrollY * depth;
      const nextTransform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0)`;
      if (lastOrbTransforms[i] !== nextTransform) {
        orb.style.transform = nextTransform;
        lastOrbTransforms[i] = nextTransform;
      }
    }
    orbParallaxStyled = true;
  } else {
    clearOrbParallax();
  }

  // Layer 1: Architectural depth grid veil (0.34x scroll shift + +/-10px / +/-6px pointer shift)
  if (showBackdropPlanes && parallaxGridVeil) {
    const gx = px * 10;
    const gy = py * 6 - centeredScroll * scrollSpan * 0.34;
    const nextTransform = `translate3d(${gx.toFixed(2)}px, ${gy.toFixed(2)}px, 0)`;
    if (nextTransform !== lastGridTransform) {
      parallaxGridVeil.style.transform = nextTransform;
      lastGridTransform = nextTransform;
    }
    gridParallaxStyled = true;
  } else {
    clearGridVeilParallax();
  }

  // Layer 2: Monumental "MEET PYRO" wordmark (0.55x scroll counter-drift + +/-16px / +/-9px + scale)
  applyHeroWordmarkTransform();

  // Layer 3: Active foreground glass editorial cards (+/-5px / +/-3px desktop pointer counter-drift)
  if (!isDesktopCards) {
    clearWhatCardParallax();
    clearDataFlowCardParallax();
    clearWhyCardParallax();
    return;
  }

  const cardTx = -px * 5;
  const cardTy = -py * 3;
  const cardTransform = `translate3d(${cardTx.toFixed(2)}px, ${cardTy.toFixed(2)}px, 0)`;

  if (whatEditorialEl && lastShowWhat === true) {
    if (cardTransform !== lastWhatCardTransform) {
      whatEditorialEl.style.transform = cardTransform;
      lastWhatCardTransform = cardTransform;
    }
    whatCardParallaxStyled = true;
  } else {
    clearWhatCardParallax();
  }

  if (
    dataFlowCard &&
    lastShowDataFlow === true &&
    now - dataFlowShownAtMs >= 420
  ) {
    if (!dataFlowCardParallaxStyled) {
      dataFlowCard.style.transition =
        "opacity 0.34s var(--ease-out-quint), visibility 0.34s linear";
      dataFlowCardParallaxStyled = true;
    }
    if (cardTransform !== lastDataFlowCardTransform) {
      dataFlowCard.style.transform = cardTransform;
      lastDataFlowCardTransform = cardTransform;
    }
  } else if (lastShowDataFlow !== true) {
    clearDataFlowCardParallax();
  }

  if (whyShowcaseEl && lastShowWhy === true) {
    if (cardTransform !== lastWhyCardTransform) {
      whyShowcaseEl.style.transform = cardTransform;
      lastWhyCardTransform = cardTransform;
    }
    whyCardParallaxStyled = true;
  } else {
    clearWhyCardParallax();
  }
};

const stepParallaxPointer = (now: number): boolean => {
  const dt =
    parallaxLastFrameMs === 0
      ? 1 / 60
      : Math.min(0.05, Math.max(0.001, (now - parallaxLastFrameMs) / 1000));
  parallaxLastFrameMs = now;

  const alpha = 1 - Math.exp(-10 * dt);
  const dx = parallaxPointerTargetX - parallaxPointerX;
  const dy = parallaxPointerTargetY - parallaxPointerY;
  parallaxPointerX += dx * alpha;
  parallaxPointerY += dy * alpha;

  if (Math.abs(dx) < 0.0008 && Math.abs(dy) < 0.0008) {
    parallaxPointerX = parallaxPointerTargetX;
    parallaxPointerY = parallaxPointerTargetY;
    return true;
  }
  return false;
};

const updateMultiLayerParallax = (
  scrollProgress: number,
  now = performance.now(),
) => {
  heroScrollProgress = scrollProgress;
  if (prefersReducedMotionQuery?.matches) {
    clearAllParallaxLayers();
    return;
  }
  const settled = stepParallaxPointer(now);
  parallaxNeedsStep = !settled;
  applyMultiLayerParallax(now);
};

const stepTickerParallax = (now: number) => {
  if (!parallaxNeedsStep || isDisposed) return;
  if (prefersReducedMotionQuery?.matches) {
    clearAllParallaxLayers();
    return;
  }
  const settled = stepParallaxPointer(now);
  applyMultiLayerParallax(now);
  if (settled) {
    parallaxNeedsStep = false;
    parallaxLastFrameMs = 0;
  }
};

const scheduleParallaxTick = () => {
  if (isDisposed || prefersReducedMotionQuery?.matches) {
    clearAllParallaxLayers();
    return;
  }
  parallaxNeedsStep = true;
};

prefersReducedMotionQuery?.addEventListener?.(
  "change",
  () => {
    if (prefersReducedMotionQuery.matches) {
      clearAllParallaxLayers();
      disposeLuxuryCursorInstance();
    } else {
      applyMultiLayerParallax();
      if (canUseDesktopLuxuryCursor()) {
        void ensureLuxuryCursorLoaded();
      }
    }
  },
  { signal },
);

window.addEventListener(
  "pointermove",
  (e) => {
    if (e.pointerType) {
      lastInputPointerType = e.pointerType;
    }
    if (e.pointerType === "touch") return;
    if (firstHeroFrameCommitted && !luxuryCursorPrimed && canUseDesktopLuxuryCursor()) {
      luxuryCursorPrimed = true;
      void ensureLuxuryCursorLoaded();
    }
    if (viewportW < 768 || prefersReducedMotionQuery?.matches) {
      return;
    }
    parallaxPointerTargetX = Math.max(
      -1,
      Math.min(1, (e.clientX / viewportW - 0.5) * 2),
    );
    parallaxPointerTargetY = Math.max(
      -1,
      Math.min(1, (e.clientY / viewportH - 0.5) * 2),
    );
    scheduleParallaxTick();
  },
  { passive: true, signal },
);

const resetParallaxPointerTarget = () => {
  if (parallaxPointerTargetX === 0 && parallaxPointerTargetY === 0) return;
  parallaxPointerTargetX = 0;
  parallaxPointerTargetY = 0;
  scheduleParallaxTick();
};

const releaseTransientHoverOnViewportExit = () => {
  resetParallaxPointerTarget();
  const hadTransient =
    calloutHovered ||
    calloutPinnedId !== null ||
    partChipHoveredId !== null ||
    whyPillarHoveredComponentId !== null;
  if (!hadTransient) return;
  calloutHovered = false;
  calloutPinnedId = null;
  partChipHoveredId = null;
  if (whyPillarHoveredComponentId !== null) {
    whyPillarHoveredComponentId = null;
    for (const pillarEl of whyPillarElements) {
      pillarEl.classList.remove("is-hovered");
    }
    if (whyPillarDroveFocus && !pinnedChipId) {
      whyPillarDroveFocus = false;
      previewExperienceComponentAngle(experience, null);
    }
  }
  syncEffectiveFocus();
  if (pinnedChipId === null) {
    hideComponentCalloutElement();
  }
};

document.documentElement.addEventListener(
  "pointerleave",
  releaseTransientHoverOnViewportExit,
  { passive: true, signal },
);
window.addEventListener("blur", releaseTransientHoverOnViewportExit, { signal });

// Rapid-sweep recovery from #hud-top onto the 3D stage: immediately lift any
// post-dismiss cooldown when the user sweeps their pointer out of the top nav
// bar so hovering any of the 14 components activates on the first frame.
hudTop?.addEventListener(
  "pointerleave",
  (e) => {
    if (
      isTouchOrMobileInteraction(e.pointerType) ||
      specDrawer.isOpen() ||
      pinnedChipId !== null ||
      calloutPinnedId !== null
    ) {
      return;
    }
    if (dismissedComponentId !== null || calloutDismissCooldownUntil > 0) {
      calloutDismissCooldownUntil = 0;
      dismissedComponentId = null;
      dismissedAtScrollProgress = null;
    }
  },
  { passive: true, signal },
);

const isResetViewBlockedByOverlay = (): boolean =>
  specDrawer.isOpen() ||
  isMediaModalOpen() ||
  isShortcutsModalOpen() ||
  (uiChrome?.isMobileNavOpen() ?? false) ||
  lastShowActionFilm === true ||
  lastShowActionVision === true ||
  mobileSheetExpanded ||
  (viewportW <= 960 &&
    (lastCommandOpen === true || (uiChrome?.isViewMenuOpen() ?? false)));

const syncResetViewVisibility = () => {
  if (!btnResetView) return;
  const shouldShow =
    experienceOrbitDirty &&
    genuineUserOrbitActive &&
    !isResetViewBlockedByOverlay();
  if (
    shouldShow === lastResetViewVisible &&
    btnResetView.hidden === !shouldShow
  ) {
    return;
  }
  lastResetViewVisible = shouldShow;
  btnResetView.hidden = !shouldShow;
  btnResetView.classList.toggle("is-visible", shouldShow);
  btnResetView.setAttribute("aria-hidden", shouldShow ? "false" : "true");
};

const applyResetViewVisibility = (dirty: boolean) => {
  experienceOrbitDirty = dirty;
  if (!dirty) {
    genuineUserOrbitActive = false;
  }
  syncResetViewVisibility();
};

const resetCameraOrbitOnNavigation = () => {
  genuineUserOrbitActive = false;
  experienceOrbitDirty = false;
  if (roverPovActive) {
    setRoverPovActive(false);
  }
  if (activeCameraPreset !== "hero") {
    syncCameraPresetUI("hero");
  }
  experience?.resetView();
  syncResetViewVisibility();
};

const applyHeroState = (hidden: boolean) => {
  if (hidden === lastHeroHidden) return;
  lastHeroHidden = hidden;
  if (hidden) {
    clearHeroWordmarkParallax();
  }
  if (heroStage) {
    heroStage.classList.toggle("is-hidden", hidden);
    heroStage.setAttribute("aria-hidden", hidden ? "true" : "false");
    setInert(heroStage, hidden);
  }
  if (heroWordmark) {
    heroWordmark.classList.toggle("is-hidden", hidden);
    heroWordmark.setAttribute("aria-hidden", "true");
  }
  if (!hidden) {
    applyHeroWordmarkTransform();
  }
};

const applyWhatStageState = (visible: boolean) => {
  if (visible === lastShowWhat) return;
  if (visible) {
    ensureDeferredBootReady();
  }
  lastShowWhat = visible;
  if (!visible) {
    clearWhatCardParallax();
  }
  if (!whatStage) return;
  whatStage.classList.toggle("is-visible", visible);
  whatStage.setAttribute("aria-hidden", visible ? "false" : "true");
  setInert(whatStage, !visible);
  cachedWhatEditorialRect = visible ? measureSafeRect(whatEditorialEl) : null;
  cachedWhatStageRect = visible ? measureSafeRect(whatStage) : null;
  cachedMobileBottomSheetTop = measureMobileBottomSheetTop();
  if (visible) {
    scheduleDeferredLayoutSync(LAYOUT_SYNC_WHAT);
  }
};

const applyWhyStageState = (visible: boolean) => {
  if (visible === lastShowWhy) return;
  if (visible) {
    ensureDeferredBootReady();
  }
  lastShowWhy = visible;
  if (!visible) {
    clearWhyCardParallax();
    if (whyPillarDroveFocus) {
      whyPillarDroveFocus = false;
      previewExperienceComponentAngle(experience, null);
    }
    if (whyPillarHoveredComponentId !== null) {
      whyPillarHoveredComponentId = null;
      syncEffectiveFocus();
    }
    for (const pillarEl of whyPillarElements) {
      pillarEl.classList.remove("is-hovered");
    }
    syncWhyPillarPressedState();
  }
  if (!whyStage) return;
  whyStage.classList.toggle("is-visible", visible);
  whyStage.setAttribute("aria-hidden", visible ? "false" : "true");
  setInert(whyStage, !visible);
  cachedWhyShowcaseRect = visible ? measureSafeRect(whyShowcaseEl) : null;
  cachedWhyStageRect = visible ? measureSafeRect(whyStage) : null;
  cachedMobileBottomSheetTop = measureMobileBottomSheetTop();
  if (visible) {
    scheduleDeferredLayoutSync(LAYOUT_SYNC_WHY);
  }
};

const applyPartRailExpanded = (expanded: boolean) => {
  if (expanded) {
    ensurePartRailPopulated();
  }
  partRailExpanded = expanded;
  const railVisible = expanded && lastShowPartIndex === true;
  if (!railVisible && partChipHoveredId !== null) {
    partChipHoveredId = null;
    syncEffectiveFocus();
  }
  partIndexWrap?.classList.toggle("is-open", railVisible);
  btnTogglePartRail?.classList.toggle("is-open", railVisible);
  btnTogglePartRail?.setAttribute("aria-expanded", railVisible ? "true" : "false");
  if (partRail) {
    partRail.hidden = !railVisible;
    partRail.classList.toggle("is-open", railVisible);
    partRail.classList.toggle("is-visible", railVisible);
    partRail.setAttribute("aria-hidden", railVisible ? "false" : "true");
    setInert(partRail, !railVisible);
  }
  cachedPartRailRect = railVisible ? measureSafeRect(partRail) : null;
  if (railVisible) {
    scheduleDeferredLayoutSync(LAYOUT_SYNC_PART_RAIL);
  }
};

const applyPartIndexState = (visible: boolean) => {
  if (visible === lastShowPartIndex) return;
  if (visible) {
    ensurePartRailPopulated();
  }
  lastShowPartIndex = visible;
  if (partIndexWrap) {
    partIndexWrap.classList.toggle("is-visible", visible);
    partIndexWrap.setAttribute("aria-hidden", visible ? "false" : "true");
    setInert(partIndexWrap, !visible);
    if (!visible && partRailExpanded) {
      applyPartRailExpanded(false);
    } else {
      applyPartRailExpanded(partRailExpanded);
    }
  } else if (partRail) {
    partRail.hidden = !visible;
    partRail.classList.toggle("is-visible", visible);
    partRail.setAttribute("aria-hidden", visible ? "false" : "true");
    setInert(partRail, !visible);
  }
};

// ============================================================================
// Lazy Chapter 3 Data Flow Signal Telemetry & Bus Highlight Controller
// ============================================================================
let signalTelemetryCtrl: SignalFlowTelemetryController | null = null;
let signalTelemetryPromise: Promise<SignalFlowTelemetryController | null> | null =
  null;

const pushHighlightedSignalBusToExperience = (
  exp: ExtendedPyroBotExperience | null,
  buses: readonly ActiveSignalBusId[] | null,
) => {
  if (!exp) return;
  const list = buses && buses.length > 0 ? buses : null;
  if (typeof exp.setHighlightedSignalBuses === "function") {
    exp.setHighlightedSignalBuses(list);
  } else {
    exp.setHighlightedSignalBus?.(
      list === null ? null : list.length === 1 ? list[0] : list,
    );
  }
};

const ensureSignalTelemetry = (): Promise<SignalFlowTelemetryController | null> => {
  if (isDisposed) return Promise.resolve(null);
  if (signalTelemetryCtrl) return Promise.resolve(signalTelemetryCtrl);
  if (signalTelemetryPromise) return signalTelemetryPromise;

  signalTelemetryPromise = import("./chapters/signalFlowTelemetry")
    .then(({ createSignalFlowTelemetryController }) => {
      if (isDisposed) {
        signalTelemetryPromise = null;
        return null;
      }
      const ctrl = createSignalFlowTelemetryController({
        signal,
        isDisposed: () => isDisposed,
        dataFlowStepsEl,
        signalLegendHint,
        signalTelemetryLayer,
        getViewport: () => ({ width: viewportW, height: viewportH }),
        getSafeBounds: () => ({
          hudTopHeight: cachedHudTopHeight,
          dataFlowRect: cachedDataFlowRect,
          buildHeaderRect: cachedBuildHeaderRect,
          partRailRect:
            partRailExpanded && lastShowPartIndex === true
              ? cachedPartRailRect
              : null,
          tourBannerRect: tourActive ? cachedTourBannerRect : null,
        }),
        canShowChips: () =>
          lastShowDataFlow === true &&
          lastShowActionFilm !== true &&
          lastShowActionVision !== true &&
          !specDrawer.isOpen() &&
          !isMediaModalOpen() &&
          !isShortcutsModalOpen(),
        getSimState: () => phoneConsole.getState(),
        getProjectedTelemetry: (buses) =>
          typeof experience?.getProjectedSignalTelemetry === "function"
            ? experience.getProjectedSignalTelemetry(buses)
            : null,
        pushHighlightToExperience: (buses) => {
          pushHighlightedSignalBusToExperience(experience, buses);
        },
        onUserInteraction: () => stopGuidedTour(),
      });
      signalTelemetryCtrl = ctrl;
      return ctrl;
    })
    .catch(() => {
      signalTelemetryPromise = null;
      return null;
    });
  return signalTelemetryPromise;
};

const getEffectiveSignalBuses = (): readonly ActiveSignalBusId[] | null =>
  signalTelemetryCtrl?.getEffectiveBuses() ?? null;

const updateSignalTelemetryChips = () => {
  signalTelemetryCtrl?.updateChips();
};

const clearHighlightedSignalBus = () => {
  signalTelemetryCtrl?.clearHighlight();
};

const isEffectiveSignalFlowActive = (): boolean => {
  const autoFlow = lastChapter === "how-built" && lastBuildStage === "data-flow";
  if (signalFlowOverride !== null) return signalFlowOverride;
  return signalFlowEnabled || autoFlow;
};

const syncViewMenuActiveCount = () => {
  const activeCount =
    (xrayEnabled ? 1 : 0) +
    (isEffectiveSignalFlowActive() ? 1 : 0) +
    (cadGuidesEnabled ? 1 : 0) +
    (sensorsEnabled ? 1 : 0);
  uiChrome?.syncViewMenuActiveCount(activeCount);
};

const syncDataFlowVisibility = () => {
  const inHowBuilt = lastChapter === "how-built" && lastCommandOpen !== true;
  const effectiveFlow = isEffectiveSignalFlowActive();
  const shouldShow = inHowBuilt && effectiveFlow;

  if (btnToggleSignals) {
    btnToggleSignals.classList.toggle("is-active", effectiveFlow);
    btnToggleSignals.setAttribute("aria-pressed", effectiveFlow ? "true" : "false");
  }
  syncViewMenuActiveCount();

  if (effectiveFlow) {
    ensureWiringHarness(true);
    void ensureSignalTelemetry();
  }

  if (experience) {
    if (typeof experience.setSignalFlowOverride === "function") {
      experience.setSignalFlowOverride(signalFlowOverride);
    }
    experience.setSignalFlow(effectiveFlow);
  }

  if (shouldShow === lastShowDataFlow) return;
  lastShowDataFlow = shouldShow;
  if (shouldShow) {
    dataFlowShownAtMs = performance.now();
  } else {
    clearDataFlowCardParallax();
  }
  stageSticky?.classList.toggle("has-data-flow", shouldShow);

  if (dataFlowCard) {
    dataFlowCard.hidden = !shouldShow;
    dataFlowCard.classList.toggle("is-visible", shouldShow);
    dataFlowCard.setAttribute("aria-hidden", shouldShow ? "false" : "true");
    setInert(dataFlowCard, !shouldShow);
    cachedDataFlowRect = shouldShow ? measureSafeRect(dataFlowCard) : null;
  } else {
    cachedDataFlowRect = null;
  }

  if (signalLegend) {
    signalLegend.hidden = !shouldShow;
    signalLegend.classList.toggle("is-visible", shouldShow);
    signalLegend.setAttribute("aria-hidden", shouldShow ? "false" : "true");
  }

  if (!shouldShow) {
    clearHighlightedSignalBus();
  }

  syncChapterDotsVisibility();
};

const syncBuildStepperButtonsUI = (stage: BuildSubStage) => {
  const buttons = ensureBuildStepperButtons();
  const activeIdx = BUILD_STAGE_ORDER.indexOf(stage);
  for (const item of buttons) {
    const idx = BUILD_STAGE_ORDER.indexOf(item.stage);
    const isActive = item.stage === stage;
    const isComplete = idx >= 0 && activeIdx >= 0 && idx < activeIdx;
    item.el.classList.toggle("is-active", isActive);
    item.el.classList.toggle("is-complete", isComplete);
    item.el.setAttribute("aria-pressed", isActive ? "true" : "false");
    if (isActive) {
      item.el.setAttribute("aria-current", "step");
    } else {
      item.el.removeAttribute("aria-current");
    }
  }
};

const applyBuildStageUI = (stage: BuildSubStage) => {
  const prevStage = lastBuildStage;
  if (stage === prevStage) return;
  lastBuildStage = stage;
  signalFlowOverride = null;

  if (
    prevStage !== null &&
    !specDrawer.isOpen() &&
    performance.now() >= programmaticPinJumpUntil &&
    (pinnedChipId !== null ||
      calloutPinnedId !== null ||
      calloutHovered ||
      partChipHoveredId !== null ||
      lastCalloutActive ||
      lastComponentId !== null ||
      recentHoveredId !== null ||
      whyPillarHoveredComponentId !== null)
  ) {
    clearHoverLock();
  }

  if (stageSticky) {
    stageSticky.dataset.buildStage = stage;
  }
  howBuiltStage?.setAttribute("data-build-stage", stage);

  const meta = BUILD_STAGE_MAP.get(stage);
  if (meta) {
    if (buildStageTitle) {
      buildStageTitle.textContent = meta.title;
    }
    if (buildStageBody) buildStageBody.textContent = meta.summary;
  }

  if (hwExplodeScrubber) {
    const currentPct =
      lastScrubberInt >= 0
        ? lastScrubberInt
        : Math.max(
            0,
            Math.min(100, Number.parseInt(hwExplodeScrubber.value, 10) || 0),
          );
    const stageLabel = meta?.label ?? "Full assembly";
    hwExplodeScrubber.setAttribute(
      "aria-valuetext",
      `${currentPct}% disassembled — ${stageLabel}`,
    );
  }

  if (deferredBootDone || lastChapter === "how-built") {
    syncBuildStepperButtonsUI(stage);
  }

  syncDataFlowVisibility();
  syncCameraPresetBarVisibility();
};
const syncRoverPovButtonUI = () => {
  if (!btnToggleRoverPov) return;
  btnToggleRoverPov.classList.toggle("is-active", roverPovActive);
  btnToggleRoverPov.setAttribute("aria-pressed", roverPovActive ? "true" : "false");
};

const setRoverPovActive = (next: boolean) => {
  if (roverPovActive === next) {
    syncRoverPovButtonUI();
    aiVision.setRoverPovActive(roverPovActive);
    return;
  }
  roverPovActive = next;
  if (next) {
    genuineUserOrbitActive = true;
  }
  syncRoverPovButtonUI();
  aiVision.setRoverPovActive(roverPovActive);
  experience?.setRoverPov(roverPovActive);
  syncResetViewVisibility();
};

const syncActionModeButtonsUI = () => {
  if (stageSticky) {
    stageSticky.dataset.actionMode = activeActionMode;
  }
  const buttons = ensureActionModeButtons();
  for (const item of buttons) {
    const isActive = item.mode === activeActionMode;
    item.el.classList.toggle("is-active", isActive);
    if (item.el.getAttribute("role") === "tab") {
      item.el.setAttribute("aria-selected", isActive ? "true" : "false");
    } else {
      item.el.setAttribute("aria-pressed", isActive ? "true" : "false");
    }
  }
};

const syncActionPhaseStepperUI = (phase: ActionChoreographyPhase) => {
  const buttons = ensureActionPhaseButtons();
  if (buttons.length > 0) {
    wireActionPhaseStepperListeners();
  }
  if (phase === lastActionPhase && buttons.length === lastActionPhaseSyncedCount) {
    return;
  }
  lastActionPhase = phase;
  lastActionPhaseSyncedCount = buttons.length;
  if (stageSticky) {
    stageSticky.dataset.actionPhase = phase;
  }
  actionStage?.setAttribute("data-action-phase", phase);
  const activeIdx = ACTION_PHASE_ORDER.indexOf(phase);
  for (const item of buttons) {
    const idx = ACTION_PHASE_ORDER.indexOf(item.phase);
    const isActive = item.phase === phase;
    const isComplete = idx >= 0 && activeIdx >= 0 && idx < activeIdx;
    item.el.classList.toggle("is-active", isActive);
    item.el.classList.toggle("is-complete", isComplete);
    item.el.setAttribute("aria-pressed", isActive ? "true" : "false");
    if (isActive) {
      item.el.setAttribute("aria-current", "step");
    } else {
      item.el.removeAttribute("aria-current");
    }
  }
};

// Lazy Cinema Player Controller (loaded dynamically only when Action Film tab opens)
let actionFilmPlayer: ActionFilmPlayerController | null = null;
let actionFilmPlayerPromise: Promise<ActionFilmPlayerController | null> | null =
  null;

const ensureActionFilmPlayer = (): Promise<ActionFilmPlayerController | null> => {
  if (isDisposed) return Promise.resolve(null);
  if (actionFilmPlayer) return Promise.resolve(actionFilmPlayer);
  if (actionFilmPlayerPromise) return actionFilmPlayerPromise;

  actionFilmPlayerPromise = import("./chapters/actionFilmPlayer")
    .then(({ createActionFilmPlayer }) => {
      if (isDisposed) {
        actionFilmPlayerPromise = null;
        return null;
      }
      const ctrl = createActionFilmPlayer({
        overlay: actionFilmOverlay,
        video: actionFilmVideo,
        source: actionFilmSource,
        videoUrl: MEDIA_ASSETS.actionVideo,
        signal,
        isDisposed: () => isDisposed,
        onUserInteraction: () => stopGuidedTour(),
      });
      actionFilmPlayer = ctrl;
      return ctrl;
    })
    .catch(() => {
      actionFilmPlayerPromise = null;
      return null;
    });
  return actionFilmPlayerPromise;
};

const stepTickerFilmProgress = () => {
  actionFilmPlayer?.stepTicker();
};

const syncActionOverlays = () => {
  const inAction = lastChapter === "in-action";
  const showStage = inAction;

  if (showStage !== lastShowActionStage) {
    lastShowActionStage = showStage;
    if (actionStage) {
      actionStage.classList.toggle("is-visible", showStage);
      actionStage.setAttribute("aria-hidden", showStage ? "false" : "true");
      setInert(actionStage, !showStage);
      cachedActionHeaderRect = showStage ? measureSafeRect(actionHeaderEl) : null;
      cachedActionStageRect = showStage ? measureSafeRect(actionStage) : null;
    }
  }

  let overlayStateChanged = false;

  const showFilm = inAction && activeActionMode === "film";
  if (showFilm !== lastShowActionFilm) {
    lastShowActionFilm = showFilm;
    overlayStateChanged = true;
    if (actionFilmOverlay) {
      actionFilmOverlay.hidden = !showFilm;
      actionFilmOverlay.classList.toggle("is-visible", showFilm);
      actionFilmOverlay.setAttribute("aria-hidden", showFilm ? "false" : "true");
      setInert(actionFilmOverlay, !showFilm);
    }
    if (showFilm) {
      const seekSec = pendingFilmSeekSec;
      pendingFilmSeekSec = null;
      if (actionFilmPlayer) {
        actionFilmPlayer.open(seekSec);
      } else {
        void ensureActionFilmPlayer().then((ctrl) => {
          if (!isDisposed && lastShowActionFilm === true) {
            ctrl?.open(seekSec);
          }
        });
      }
    } else {
      pendingFilmSeekSec = null;
      actionFilmPlayer?.close();
      if (actionFilmVideo && !actionFilmVideo.paused) {
        actionFilmVideo.pause();
      }
    }
    motionBridge?.refreshStageVisibility();
  }

  const showVision = inAction && activeActionMode === "vision";
  if (showVision !== lastShowActionVision) {
    lastShowActionVision = showVision;
    overlayStateChanged = true;
    if (actionVisionOverlay) {
      actionVisionOverlay.hidden = !showVision;
      actionVisionOverlay.classList.toggle("is-visible", showVision);
      actionVisionOverlay.setAttribute("aria-hidden", showVision ? "false" : "true");
      setInert(actionVisionOverlay, !showVision);
    }
    if (showVision) {
      void aiVision.ensureLoaded();
    }
    aiVision.setVisible(showVision);
    if (showVision) {
      aiVision.setRoverPovActive(roverPovActive);
      syncRoverPovButtonUI();
    } else if (roverPovActive) {
      setRoverPovActive(false);
    }
    experience?.setVisionPreviewMode(activeVisionMode, showVision);
  }

  if (overlayStateChanged) {
    syncChapterDotsVisibility();
    syncResetViewVisibility();
  }
};

const cancelCommandFocusTimer = () => {
  if (commandFocusTimerId !== null) {
    window.clearTimeout(commandFocusTimerId);
    commandFocusTimerId = null;
  }
};

const setActionMode = (mode: ActionMode, options?: { fromUser?: boolean }) => {
  if (options?.fromUser) {
    stopGuidedTour();
  }
  pendingActionModeOnEnter = null;
  activeActionMode = mode;
  syncActionModeButtonsUI();
  // Sync film/vision overlays BEFORE experience.setActionMode so closing Film/Vision
  // refreshes stage visibility (setStageVisible(true)) before 3D kitchen & console wake.
  syncActionOverlays();
  experience?.setActionMode(mode);

  if (lastChapter === "in-action") {
    cancelInActionPhoneDelay();
    if (mode === "3d") {
      commandDismissedInAction = false;
      inActionPhoneBeatReady = true;
      inActionImmediateConsole = false;
      void phoneConsole.ensureLoaded();
      applyCommandPanelState(true);
      motionBridge?.refreshStageVisibility();
    } else {
      if (mode === "vision") {
        void aiVision.ensureLoaded();
      }
      commandDrawerPinned = false;
      autoReleasePinInAction = false;
      inActionImmediateConsole = false;
      pendingFocusCommandInput = false;
      cancelCommandFocusTimer();
      applyCommandPanelState(false);
    }
  }

  syncCommandToggleButton(lastCommandOpen === true);
  syncCameraPresetBarVisibility();
  syncChapterDotsVisibility();
};

let deferredBootDone = false;
let deferredSlice1Done = false;
let deferredSlice2Done = false;
let deferredSlice3Done = false;
let deferredBootScheduled = false;
let deferredBootRafId: number | null = null;
let deferredBootIdleId: number | null = null;
let deferredBootTimerId: number | null = null;
let deferredBootFallbackTimerId: number | null = null;
let firstHeroFrameCommitted = isReturningVisitor;
let bootLoaderDismissed = isReturningVisitor;
let initialAIVisionSeeded = false;
let partRailPopulated = false;
let whyPillarsWired = false;
let belowFoldListenersWired = false;

const wireActionAndPresetListeners = () => {
  for (const item of ensureActionModeButtons()) {
    item.el.addEventListener(
      "click",
      () => setActionMode(item.mode, { fromUser: true }),
      { signal },
    );
  }

  for (const closeBtn of collectFilmCloseButtons()) {
    closeBtn.addEventListener(
      "click",
      () => setActionMode("3d", { fromUser: true }),
      { signal },
    );
  }
};

// Camera Presets
const syncCameraPresetUI = (id: CameraPresetId) => {
  activeCameraPreset = id;
  for (const btn of ensureCameraPresetButtons()) {
    const isActive = btn.dataset.cameraPreset === id;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-pressed", isActive ? "true" : "false");
  }
};

const selectCameraPreset = (id: CameraPresetId) => {
  stopGuidedTour();
  whyPillarDroveFocus = false;
  if (roverPovActive) {
    setRoverPovActive(false);
  }
  genuineUserOrbitActive = id !== "hero";
  syncCameraPresetUI(id);
  experience?.setCameraPreset(id);
  syncResetViewVisibility();
};

const cycleCameraPreset = (delta: -1 | 1) => {
  const currentIdx = CAMERA_PRESET_ORDER.indexOf(activeCameraPreset);
  const baseIdx = currentIdx >= 0 ? currentIdx : 0;
  const nextIdx =
    (baseIdx + delta + CAMERA_PRESET_ORDER.length) % CAMERA_PRESET_ORDER.length;
  selectCameraPreset(CAMERA_PRESET_ORDER[nextIdx]);
};

const wireCameraPresetListeners = () => {
  for (const btn of ensureCameraPresetButtons()) {
    btn.addEventListener(
      "click",
      () => {
        const raw = btn.dataset.cameraPreset;
        if (isCameraPresetId(raw)) {
          selectCameraPreset(raw);
        }
      },
      { signal },
    );
  }
};

const mobileHudMedia =
  typeof window.matchMedia === "function"
    ? window.matchMedia("(max-width: 960px)")
    : null;

const syncMobileHudHeight = () => {
  const h = hudTop ? Math.ceil(hudTop.offsetHeight) : 0;
  cachedHudTopHeight = h;
  const isMobile =
    mobileHudMedia !== null
      ? mobileHudMedia.matches
      : window.innerWidth <= 960;
  if (!isMobile || !hudTop) {
    document.documentElement.style.removeProperty("--mobile-hud-h");
    return;
  }
  if (h > 0) {
    document.documentElement.style.setProperty("--mobile-hud-h", `${h}px`);
  }
};

let hudTopResizeObserver: ResizeObserver | null = null;
const ensureHudTopObserver = () => {
  if (isDisposed || hudTopResizeObserver || !hudTop) return;
  if (typeof ResizeObserver !== "undefined") {
    hudTopResizeObserver = new ResizeObserver(() => {
      syncMobileHudHeight();
    });
    hudTopResizeObserver.observe(hudTop);
  }
  mobileHudMedia?.addEventListener?.("change", syncMobileHudHeight, { signal });
  syncMobileHudHeight();
};

document.fonts?.ready.then(() => {
  if (!isDisposed) {
    calloutDimCache.clear();
    cachedCalloutStubWidth = 0;
    signalTelemetryCtrl?.clearSizeCache();
    if (lastComponentId && callout && !callout.hidden) {
      measureCalloutDimensions(lastComponentId);
    }
  }
});

const applyMobileSheetExpanded = (expanded: boolean) => {
  if (expanded && window.innerHeight <= 520) return;
  if (
    !expanded &&
    !mobileSheetExpanded &&
    !commandPanel?.classList.contains("is-mobile-expanded") &&
    btnMobileSheetToggle?.getAttribute("aria-expanded") === "false"
  ) {
    return;
  }
  mobileSheetExpanded = expanded;
  commandPanel?.classList.toggle("is-mobile-expanded", expanded);
  if (btnMobileSheetToggle) {
    btnMobileSheetToggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    btnMobileSheetToggle.classList.toggle("is-expanded", expanded);
  }
  if (mobileSheetLabel) {
    mobileSheetLabel.textContent = expanded
      ? "Collapse panel"
      : "Swipe up for controls";
  }
  experience?.setMobileSheetExpanded?.(expanded);
  cachedMobileBottomSheetTop = measureMobileBottomSheetTop();
  syncResetViewVisibility();
};

const syncCameraPresetBarVisibility = () => {
  if (!cameraPresetBar) return;
  const inHowBuiltAssembled =
    lastChapter === "how-built" && lastBuildStage === "assembled";
  const shouldHide =
    !inHowBuiltAssembled ||
    lastCommandOpen === true ||
    specDrawer.isOpen() ||
    isMediaModalOpen() ||
    isShortcutsModalOpen();
  if (shouldHide === lastCameraPresetBarHidden) return;
  lastCameraPresetBarHidden = shouldHide;
  cameraPresetBar.classList.toggle("is-hidden", shouldHide);
  cameraPresetBar.setAttribute("aria-hidden", shouldHide ? "true" : "false");
  setInert(cameraPresetBar, shouldHide);
};

const syncChapterDotsVisibility = () => {
  if (!chapterDotsNav) return;
  const shouldHide =
    lastChapter === "meet-pyro" ||
    lastShowDataFlow === true ||
    lastCommandOpen === true ||
    activeActionMode === "film" ||
    lastShowActionVision === true ||
    specDrawer.isOpen() ||
    isMediaModalOpen() ||
    isShortcutsModalOpen();
  if (shouldHide === lastChapterDotsHidden) return;
  lastChapterDotsHidden = shouldHide;
  chapterDotsNav.classList.toggle("is-hidden", shouldHide);
  chapterDotsNav.setAttribute("aria-hidden", shouldHide ? "true" : "false");
  setInert(chapterDotsNav, shouldHide);
};

const applyCommandPanelState = (isOpen: boolean) => {
  if (isOpen === lastCommandOpen) {
    syncCommandToggleButton(isOpen);
    return;
  }
  lastCommandOpen = isOpen;
  if (commandPanel) {
    commandPanel.classList.toggle("is-open", isOpen);
    commandPanel.classList.toggle("is-visible", isOpen);
    commandPanel.setAttribute("aria-hidden", isOpen ? "false" : "true");
    setInert(commandPanel, !isOpen);
  }
  if (!isOpen && mobileSheetExpanded) {
    applyMobileSheetExpanded(false);
  }
  syncCommandToggleButton(isOpen);
  if (isOpen) {
    seedInitialAIVisionState();
    void phoneConsole.ensureLoaded();
    applyHeroState(true);
    if (
      pinnedChipId !== null ||
      calloutPinnedId !== null ||
      calloutHovered ||
      partChipHoveredId !== null ||
      lastCalloutActive ||
      whyPillarHoveredComponentId !== null
    ) {
      clearHoverLock({ resetViewIfWhy: lastChapter === "why-pyro" });
    } else if (lastChapter === "why-pyro" && whyPillarDroveFocus) {
      whyPillarDroveFocus = false;
      previewExperienceComponentAngle(experience, null);
    }
    if (pendingFocusCommandInput) {
      pendingFocusCommandInput = false;
      if (!isTouchOrMobileInteraction()) {
        cancelCommandFocusTimer();
        commandFocusTimerId = window.setTimeout(() => {
          commandFocusTimerId = null;
          if (
            !isDisposed &&
            lastCommandOpen === true &&
            !isTouchOrMobileInteraction()
          ) {
            cmdInput?.focus({ preventScroll: true });
          }
        }, 220);
      }
    }
  } else {
    pendingFocusCommandInput = false;
    cancelCommandFocusTimer();
    if (lastChapter === "meet-pyro" && heroScrollProgress < 0.08) {
      applyHeroState(false);
    }
  }
  cachedCommandPanelRect = isOpen ? measureSafeRect(commandPanel) : null;
  cachedMobileBottomSheetTop = measureMobileBottomSheetTop();
  experience?.setCommandDrawerOpen(isOpen);
  syncChapterDotsVisibility();
  syncCameraPresetBarVisibility();
  syncDataFlowVisibility();
  syncResetViewVisibility();
  syncWebglFallbackVisibility();
};

const syncWhyPillarPressedState = () => {
  for (const pillarEl of whyPillarElements) {
    const compId = pillarEl.dataset.componentId;
    const isLocked =
      lastChapter === "why-pyro" && Boolean(compId) && pinnedChipId === compId;
    pillarEl.classList.toggle("is-active", isLocked);
    pillarEl.setAttribute("aria-pressed", isLocked ? "true" : "false");
  }
};

const updatePinnedChipAttributes = () => {
  chipMap.forEach((btn, id) => {
    const isPinned = id === pinnedChipId;
    btn.setAttribute("aria-pressed", isPinned ? "true" : "false");
    btn.classList.toggle("is-active", isPinned || id === lastComponentId);
  });
  syncWhyPillarPressedState();
};

const hideDisassemblyPartPreview = () => {
  disassemblyPreviewId = null;
  if (!disassemblyPreviewActive && !disassemblyPreviewCard) return;
  disassemblyPreviewActive = false;
  if (disassemblyPreviewCard) {
    disassemblyPreviewCard.classList.remove("is-visible");
    disassemblyPreviewCard.setAttribute("aria-hidden", "true");
    disassemblyPreviewCard.hidden = true;
  }
};

const ensureDisassemblyPreviewCard = (): HTMLElement | null => {
  if (disassemblyPreviewCard && disassemblyPreviewCard.isConnected) {
    return disassemblyPreviewCard;
  }
  const existing =
    howBuiltStage?.querySelector<HTMLElement>(
      "[data-sequential-part-label], .build-part-label, .part-label-card",
    ) ?? null;
  if (existing) {
    disassemblyPreviewCard = existing;
    disassemblyPreviewNameEl = existing.querySelector<HTMLElement>(
      "[data-part-name], .part-label-name",
    );
    disassemblyPreviewFactEl = existing.querySelector<HTMLElement>(
      "[data-part-fact], .part-label-fact",
    );
    return existing;
  }
  if (!howBuiltStage) return null;

  const card = document.createElement("div");
  card.className = "build-part-label part-label-card";
  card.dataset.sequentialPartLabel = "true";
  card.setAttribute("aria-hidden", "true");
  card.hidden = true;
  // Position quietly in the outer right safe gutter so it never covers the robot arm or top-left header
  card.style.top = "clamp(5.25rem, 11vh, 7rem)";
  card.style.right = "calc(var(--page-gutter, clamp(1.25rem, 3.2vw, 3rem)) + 2.5rem)";
  card.style.left = "auto";

  const nameEl = document.createElement("p");
  nameEl.className = "part-label-name";
  nameEl.dataset.partName = "true";

  const factEl = document.createElement("p");
  factEl.className = "part-label-fact";
  factEl.dataset.partFact = "true";

  card.append(nameEl, factEl);
  howBuiltStage.appendChild(card);

  disassemblyPreviewCard = card;
  disassemblyPreviewNameEl = nameEl;
  disassemblyPreviewFactEl = factEl;
  return card;
};

const isDisassemblyPreviewBlocked = (): boolean =>
  viewportW <= 960 ||
  lastChapter !== "how-built" ||
  lastBuildStage !== "disassemble" ||
  lastShowDataFlow === true ||
  lastCommandOpen === true ||
  lastCalloutActive ||
  pinnedChipId !== null ||
  calloutPinnedId !== null ||
  calloutHovered ||
  partChipHoveredId !== null ||
  recentHoveredId !== null ||
  lastComponentId !== null ||
  whyPillarHoveredComponentId !== null ||
  specDrawer.isOpen() ||
  isMediaModalOpen() ||
  isShortcutsModalOpen() ||
  performance.now() < calloutDismissCooldownUntil;

/**
 * Shows a transient, strictly non-locking part label preview during pinned
 * disassembly when the user is not hovering, pinning, or dismissing.
 * Never sets forcedHoverId or calls experience.setFocusedComponent().
 */
const handleDisassemblyPartFocus = (componentId: string | null) => {
  if (!componentId || isDisassemblyPreviewBlocked()) {
    hideDisassemblyPartPreview();
    return;
  }
  const comp = ROBOT_COMPONENT_BY_ID.get(componentId);
  if (!comp) {
    hideDisassemblyPartPreview();
    return;
  }
  const card = ensureDisassemblyPreviewCard();
  if (!card) return;

  if (disassemblyPreviewId !== comp.id) {
    disassemblyPreviewId = comp.id;
    if (disassemblyPreviewNameEl) {
      disassemblyPreviewNameEl.textContent = comp.name;
    }
    if (disassemblyPreviewFactEl) {
      disassemblyPreviewFactEl.textContent = comp.spec;
    }
  }
  if (!disassemblyPreviewActive || card.hidden) {
    disassemblyPreviewActive = true;
    card.hidden = false;
    card.setAttribute("aria-hidden", "false");
    card.classList.add("is-visible");
  }
};

const resolveDisassemblyPartIdForExplode = (explodeProgress: number): string | null => {
  if (explodeProgress < 0.36) return null;
  let latestId: string | null = null;
  for (const comp of DISASSEMBLY_PREVIEW_ORDER) {
    if (explodeProgress >= comp.stagger[1] - 0.04) {
      latestId = comp.id;
    }
  }
  return latestId;
};

const hideHoverAnchorDot = () => {
  lastLeaderLenStr = "";
  lastLeaderAngleStr = "";
  lastHoverPinTransformStr = "";
  lastAnchorDotsVisible = false;
  if (hoverPin) {
    hoverPin.classList.remove("is-active");
    hoverPin.hidden = true;
    hoverPin.setAttribute("aria-hidden", "true");
    hoverPin.style.transform = "";
    hoverPin.style.removeProperty("--leader-len");
    hoverPin.style.removeProperty("--leader-angle");
  }
  for (const dot of calloutAnchorDots) {
    dot.classList.remove("is-active");
    dot.hidden = true;
    dot.setAttribute("aria-hidden", "true");
  }
};

const hideComponentCalloutElement = () => {
  if (
    callout &&
    document.activeElement instanceof HTMLElement &&
    callout.contains(document.activeElement)
  ) {
    document.activeElement.blur();
  }
  lastCalloutActive = false;
  lastCalloutSide = null;
  lastCalloutTransformStr = "";
  calloutInitialized = false;
  hideHoverAnchorDot();
  if (callout) {
    callout.classList.remove("is-active");
    callout.removeAttribute("data-side");
    callout.setAttribute("aria-hidden", "true");
    callout.style.transform = "";
    callout.hidden = true;
  }
};

/**
 * Completely releases any pinned/hovered/locked 3D component selection and callout state.
 * Prevents the Wheel Hover/Click/X-Out/Scroll bug where forcedHoverId or a mobile banner
 * stays trapped after closing the callout or spec drawer, ending a touch drag, or scrolling away.
 */
const clearHoverLock = (options?: { resetViewIfWhy?: boolean }) => {
  if (recentHoverClearTimer !== null) {
    window.clearTimeout(recentHoverClearTimer);
    recentHoverClearTimer = null;
  }

  const hadPinned = pinnedChipId !== null;
  dismissedComponentId =
    lastComponentId ??
    pinnedChipId ??
    calloutPinnedId ??
    partChipHoveredId ??
    recentHoveredId;
  calloutHovered = false;
  calloutPinnedId = null;
  pinnedChipId = null;
  partChipHoveredId = null;
  recentHoveredId = null;
  whyPillarHoveredComponentId = null;
  whyPillarDroveFocus = false;
  lastComponentId = null;
  pinnedAtScrollProgress = null;
  dismissedAtScrollProgress = getStageProgress();
  calloutDismissCooldownUntil = performance.now() + CALLOUT_DISMISS_COOLDOWN_MS;

  hideDisassemblyPartPreview();

  if (
    callout &&
    document.activeElement instanceof HTMLElement &&
    callout.contains(document.activeElement)
  ) {
    document.activeElement.blur();
  }

  for (const pillarEl of whyPillarElements) {
    pillarEl.classList.remove("is-hovered");
  }
  document
    .querySelectorAll<HTMLElement>(".why-pillar.is-hovered")
    .forEach((el) => el.classList.remove("is-hovered"));

  updatePinnedChipAttributes();

  // Explicitly clear BOTH forced focus and hover lock in PyroBotExperience
  experience?.setFocusedComponent(null);
  if (experience && typeof experience.clearHoverLock === "function") {
    experience.clearHoverLock();
  }

  hideComponentCalloutElement();

  if (lastCursorHoverActive || lastCursorHoverLabel) {
    lastCursorHoverActive = false;
    lastCursorHoverLabel = "";
    luxuryCursor.setInteractiveHover(false, "");
  }

  if (
    (options?.resetViewIfWhy && hadPinned && lastChapter === "why-pyro") ||
    (hadPinned && !genuineUserOrbitActive && experienceOrbitDirty)
  ) {
    experience?.resetView();
  }
};

const clearComponentSelection = (options?: { resetViewIfWhy?: boolean }) => {
  clearHoverLock(options);
};

const setPinnedComponent = (componentId: string | null) => {
  if (componentId === null) {
    clearHoverLock();
    return;
  }
  ensurePartRailPopulated();
  calloutDismissCooldownUntil = 0;
  dismissedComponentId = null;
  dismissedAtScrollProgress = null;
  hideDisassemblyPartPreview();
  pinnedChipId = componentId;
  pinnedAtScrollProgress = getStageProgress();
  updatePinnedChipAttributes();
  syncEffectiveFocus();
};

const clearManualExplodeOverride = () => {
  if (manualExplodeOverride !== null) {
    manualExplodeOverride = null;
    experience?.setManualExplodeOverride(null);
  }
};

// ============================================================================
// Modal Accessibility Sync: <main> inert + Lenis Scroll Lock + Aria States
// ============================================================================
const isMediaModalOpen = (): boolean => Boolean(mediaModal && !mediaModal.hidden);
const isShortcutsModalOpen = (): boolean =>
  Boolean(shortcutsModal && !shortcutsModal.hidden);

const syncModalOverlayState = () => {
  const specsOpen = specDrawer.isOpen();
  const mediaOpen = isMediaModalOpen();
  const shortcutsOpen = isShortcutsModalOpen();
  const mobileNavOpen = uiChrome?.isMobileNavOpen() ?? false;
  const anyModalOpen = specsOpen || mediaOpen || shortcutsOpen || mobileNavOpen;

  const specsExpanded = specsOpen ? "true" : "false";
  btnOpenSpecs?.setAttribute("aria-expanded", specsExpanded);
  btnOpenSpecs2?.setAttribute("aria-expanded", specsExpanded);

  mediaModal?.setAttribute("aria-hidden", mediaOpen ? "false" : "true");
  shortcutsModal?.setAttribute("aria-hidden", shortcutsOpen ? "false" : "true");

  setInert(hudTop, anyModalOpen);
  setInert(scrollTrack, anyModalOpen);
  setInert(siteFooter, anyModalOpen);
  setInert(skipLink, anyModalOpen);
  document.body.classList.toggle("is-modal-open", anyModalOpen);

  // Lock/unlock Lenis cleanly whenever #spec-drawer, #media-modal, #shortcuts-modal, or mobile nav opens/closes
  if (anyModalOpen && !lenisLocked) {
    lenisLocked = true;
    lenis.stop();
  } else if (!anyModalOpen && lenisLocked) {
    lenisLocked = false;
    lenis.start();
  }

  syncChapterDotsVisibility();
  syncCameraPresetBarVisibility();
  syncResetViewVisibility();
  motionBridge?.refreshStageVisibility();
};

// ============================================================================
// Strict 3-Way E-Stop-Safe Sync: AI Vision <-> Smartphone Console <-> 3D Rover
// ============================================================================
const syncVisionScenarioToSystems = (
  scenario: VisionScenario,
  syncVisionPreview = false,
) => {
  activeScenario = scenario;
  stopPostDeployCooling();
  deployScrubActive = false;
  lastScrubFirePhase = null;
  if (syncVisionPreview) {
    aiVision.setScenario(scenario);
  }

  cancelFallbackDeployTimer();
  experience?.setDeployScrub(null);

  const lockedTempC = SCENARIO_TEMP_C[scenario];
  postDeployCoolingTempC = lockedTempC;

  if (scenario === "clear") {
    experience?.setScenario("fire");
    experience?.setFireActiveSync(false);
    phoneConsole.syncExternalFireToggle(false);
    pushSyncedPanTemp(lockedTempC, false, true);
  } else if (scenario === "decoy_plate" || scenario === "steam_plume") {
    experience?.setScenario(scenario);
    phoneConsole.syncExternalFireToggle(false);
    if (scenario === "decoy_plate") {
      phoneConsole.recordFalseAlarmRejected("Orange Ceramic Plate", lockedTempC, 2.1);
    } else {
      phoneConsole.recordFalseAlarmRejected("Boiling Water Steam", lockedTempC, 4.8);
      foley.playChime("steam");
    }
    pushSyncedPanTemp(lockedTempC, false, true);
  } else {
    experience?.setScenario("fire");
    experience?.setFireActiveSync(true);
    phoneConsole.syncExternalFireToggle(true);
    pushSyncedPanTemp(lockedTempC, false, true);
    foley.playChime("alert");
  }

  const synced = phoneConsole.getState();
  aiVision.setZone(synced.fireZone, synced.zoneId);
  aiVision.setFireState(
    scenario === "fire" ? synced.fireActive : false,
    scenario === "fire" ? synced.confidence : 0,
    synced.standoffCm,
    synced.inferenceMs,
    false,
  );
};

const aiVisionOptions: ExtendedAIVisionPreviewOptions = {
  onScenarioChange: (scenario) => {
    stopGuidedTour();
    syncVisionScenarioToSystems(scenario, false);
  },
  onModeChange: (mode: VisionMode) => {
    activeVisionMode = mode;
    experience?.setVisionPreviewMode(
      activeVisionMode,
      lastShowActionVision === true,
    );
  },
  onThermalPaletteChange: (palette: ThermalPalette) => {
    activeThermalPalette = palette;
    experience?.setThermalPalette(palette);
  },
  onLivePeakTempChange: (tempC: number, extinguished: boolean) => {
    if (!phoneConsoleReady || deployScrubActive || !Number.isFinite(tempC)) return;
    if (activeScenario === "steam_plume") {
      pushSyncedPanTemp(SCENARIO_TEMP_C.steam_plume, false);
      return;
    }
    if (activeScenario === "decoy_plate") {
      pushSyncedPanTemp(SCENARIO_TEMP_C.decoy_plate, false);
      return;
    }
    if (activeScenario === "clear" && !extinguished) {
      pushSyncedPanTemp(SCENARIO_TEMP_C.clear, false);
      return;
    }
    if (extinguished) {
      const clamped = Math.max(
        SMOTHERED_RESIDUAL_TEMP_C,
        Math.min(SCENARIO_TEMP_C.fire, tempC),
      );
      postDeployCoolingTempC = postDeployCoolingActive
        ? Math.min(postDeployCoolingTempC, clamped)
        : clamped;
      if (postDeployCoolingTempC <= SMOTHERED_RESIDUAL_TEMP_C + 0.45) {
        postDeployCoolingTempC = SMOTHERED_RESIDUAL_TEMP_C;
        stopPostDeployCooling();
      }
      pushSyncedPanTemp(postDeployCoolingTempC, true);
      return;
    }
    const state = phoneConsole.getState();
    if (state.fireActive && state.status !== "deploying") {
      pushSyncedPanTemp(SCENARIO_TEMP_C.fire, false);
    } else {
      pushSyncedPanTemp(tempC, false);
    }
  },
  sampleEyeTempAt: (x: number, y: number) =>
    experience?.sampleThermalTempAt(x, y) ?? null,
  getLiveEyeCanvas: () => experience?.getRobotEyeCanvas() ?? null,
  getLiveEyeFrame: () => experience?.getRobotEyeFrame() ?? null,
  onToggleRoverPov: (active?: boolean) => {
    stopGuidedTour();
    const next = typeof active === "boolean" ? active : !roverPovActive;
    setRoverPovActive(next);
  },
};

const aiVision: LazyAIVisionController = createLazyAIVision(
  aiVisionOptions,
  actionVisionOverlay,
);

const setVisionMode = (mode: VisionMode) => {
  activeVisionMode = mode;
  experience?.setVisionPreviewMode(activeVisionMode, lastShowActionVision === true);
  aiVision.setMode(mode);
};
const phoneConsoleOptions: ExtendedPhoneConsoleOptions = {
  onStateChange: (state, command) => {
    if (command) {
      switch (command) {
        case "ignite_fire":
          cancelFallbackDeployTimer();
          stopPostDeployCooling();
          deployScrubActive = false;
          lastScrubFirePhase = null;
          activeScenario = "fire";
          postDeployCoolingTempC = SCENARIO_TEMP_C.fire;
          aiVision.setScenario("fire");
          pushSyncedPanTemp(SCENARIO_TEMP_C.fire, false, true);
          foley.playChime("alert");
          break;
        case "deploy_blanket": {
          const currentScrollProgress = Math.max(
            lastScrollProgress,
            getStageProgress(),
          );
          const isExplicitUserDeploy =
            tourActive ||
            performance.now() - lastCommandPanelUserInteractionMs <=
              COMMAND_PANEL_USER_ACTION_WINDOW_MS;
          if (
            lastChapter === "in-action" &&
            currentScrollProgress < ACTION_DEPLOY_SCROLL_THRESHOLD &&
            !isExplicitUserDeploy
          ) {
            cancelFallbackDeployTimer();
            stopPostDeployCooling();
            deployScrubActive = false;
            lastScrubFirePhase = null;
            if (!suppressingPrematureDeploySync) {
              suppressingPrematureDeploySync = true;
              try {
                phoneConsole.syncExternalFireToggle(true);
              } finally {
                suppressingPrematureDeploySync = false;
              }
            }
            return;
          }
          stopPostDeployCooling();
          deployScrubActive = false;
          lastScrubFirePhase = null;
          activeScenario = "fire";
          postDeployCoolingTempC = SCENARIO_TEMP_C.fire;
          aiVision.setScenario("fire");
          foley.playChime("confirm");
          if (servoChimeTimerId !== null) {
            window.clearTimeout(servoChimeTimerId);
          }
          servoChimeTimerId = window.setTimeout(() => {
            servoChimeTimerId = null;
            if (!isDisposed) {
              foley.playChime("servo");
            }
          }, 140);

          if (
            lastChapter !== "in-action" ||
            activeActionMode !== "3d" ||
            manualExplodeOverride !== null
          ) {
            clearManualExplodeOverride();
            setPinnedComponent(null);
            scrollToChapter("in-action", { openConsole: true, actionMode: "3d" });
          }

          if (!experience || !webglAvailable) {
            scheduleFallbackDeployTimer();
          }
          break;
        }
        case "manual_stop":
          cancelFallbackDeployTimer();
          stopPostDeployCooling();
          deployScrubActive = false;
          lastScrubFirePhase = null;
          foley.playChime("estop");
          break;
        case "reset_system":
        case "dismiss_alert": {
          cancelFallbackDeployTimer();
          stopPostDeployCooling();
          deployScrubActive = false;
          lastScrubFirePhase = null;
          activeScenario = state.fireActive ? "fire" : "clear";
          const nextTemp = SCENARIO_TEMP_C[activeScenario];
          postDeployCoolingTempC = nextTemp;
          aiVision.setScenario(activeScenario);
          pushSyncedPanTemp(nextTemp, false, true);
          break;
        }
        default:
          break;
      }

      experience?.executeCommand(command);
    }

    aiVision.setZone(state.fireZone, state.zoneId);
    aiVision.setFireState(
      state.fireActive,
      state.confidence,
      state.standoffCm,
      state.inferenceMs,
      state.status === "extinguished",
    );
  },
  onZoneChange: (zoneLabel, standoffCm) => {
    const state = phoneConsole.getState();
    experience?.setZoneStation(state.zoneId);
    experience?.setStandoffCm(standoffCm);
    aiVision.setZone(zoneLabel, state.zoneId);
    aiVision.setFireState(
      state.fireActive,
      state.confidence,
      standoffCm,
      state.inferenceMs,
      state.status === "extinguished",
    );
  },
  onStandoffChange: (cm) => {
    experience?.setStandoffCm(cm);
    const state = phoneConsole.getState();
    aiVision.setFireState(
      state.fireActive,
      state.confidence,
      cm,
      state.inferenceMs,
      state.status === "extinguished",
    );
  },
  onSensitivityChange: (level, effectiveConfidence) => {
    aiVision.setSensitivity?.(level);
    const state = phoneConsole.getState();
    aiVision.setFireState(
      state.fireActive,
      effectiveConfidence,
      state.standoffCm,
      state.inferenceMs,
      state.status === "extinguished",
    );
  },
  onSlowMoChange: (slow) => {
    slowMoActive = slow;
    experience?.setSlowMo(slow);
  },
  onDeployScrub: (progress) => {
    stopPostDeployCooling();
    const p = Math.max(0, Math.min(1, progress));
    deployScrubActive = true;
    activeScenario = "fire";
    experience?.setDeployScrub(p);

    const isSmothered = p >= 0.72;
    const scrubTempC = computeScrubCoolingTempC(p);
    postDeployCoolingTempC = scrubTempC;
    pushSyncedPanTemp(scrubTempC, isSmothered);

    const nextPhase: "fire" | "smothered" = isSmothered ? "smothered" : "fire";
    if (nextPhase !== lastScrubFirePhase) {
      lastScrubFirePhase = nextPhase;
      const state = phoneConsole.getState();
      aiVision.setZone(state.fireZone, state.zoneId);
      aiVision.setFireState(
        !isSmothered,
        isSmothered ? 0 : state.confidence,
        state.standoffCm,
        state.inferenceMs,
        isSmothered,
      );
    }
    aiVision.notifyEyeFrameReady?.();
  },
  onHardwarePacket: (packet: HardwarePacket) => {
    if (packet.type === "estop") {
      experience?.executeCommand("manual_stop");
      return;
    }

    cancelFallbackDeployTimer();
    stopPostDeployCooling();
    deployScrubActive = false;
    lastScrubFirePhase = null;
    const state = phoneConsole.getState();
    const standoffCm = Number.isFinite(packet.standoff_cm)
      ? Math.round(packet.standoff_cm)
      : state.standoffCm;
    const inferenceMs =
      typeof packet.inference_ms === "number" && Number.isFinite(packet.inference_ms)
        ? Math.round(packet.inference_ms)
        : state.inferenceMs;
    const rawConfidence = Number.isFinite(packet.confidence) ? packet.confidence : 0;
    const confidencePct =
      rawConfidence <= 1
        ? Number((rawConfidence * 100).toFixed(1))
        : Number(rawConfidence.toFixed(1));

    const isFire = packet.type === "fire";
    const wasFire = activeScenario === "fire" && state.fireActive;
    activeScenario = isFire ? "fire" : "clear";
    const nextTemp = SCENARIO_TEMP_C[activeScenario];
    postDeployCoolingTempC = nextTemp;

    aiVision.setScenario(activeScenario);
    experience?.setScenario("fire");
    experience?.setFireActiveSync(isFire);
    experience?.setStandoffCm(standoffCm);
    if (state.zoneId) {
      experience?.setZoneStation(state.zoneId);
    }
    if (isFire && !wasFire) {
      foley.playChime("alert");
    }
    pushSyncedPanTemp(nextTemp, false, true);

    aiVision.setZone(state.fireZone, state.zoneId);
    aiVision.setFireState(
      isFire,
      isFire ? confidencePct : 0,
      standoffCm,
      inferenceMs,
      false,
    );
  },
  onHardwareEstop: () => {
    cancelFallbackDeployTimer();
    stopPostDeployCooling();
    deployScrubActive = false;
    lastScrubFirePhase = null;
    stopGuidedTour();
    foley.playChime("estop");
    experience?.executeCommand("manual_stop");
    const state = phoneConsole.getState();
    aiVision.setZone(state.fireZone, state.zoneId);
    aiVision.setFireState(
      state.fireActive,
      state.confidence,
      state.standoffCm,
      state.inferenceMs,
      state.status === "extinguished",
    );
  },
  onRequestMobileExpand: () => applyMobileSheetExpanded(true),
  onQuickAction: () => stopGuidedTour(),
  getLiveEyeCanvas: () => experience?.getRobotEyeCanvas() ?? null,
};
const phoneConsole: LazyPhoneConsoleController = createLazyPhoneConsole(
  phoneConsoleOptions,
  commandPanel,
  (ctrl) => {
    const loadedState = ctrl.getState();
    aiVision.setSensitivity(loadedState.sensitivity);
    aiVision.setZone(loadedState.fireZone, loadedState.zoneId);
    aiVision.setFireState(
      loadedState.fireActive,
      loadedState.confidence,
      loadedState.standoffCm,
      loadedState.inferenceMs,
      loadedState.status === "extinguished",
    );
    if (lastChapter === "in-action") {
      const phase =
        lastActionPhase ?? resolveActionPhaseFromProgress(lastScrollProgress);
      (ctrl as ScrollChoreographyPhoneConsole).syncScrollChoreography?.(
        phase,
        lastScrollDeployProgress,
        lastTelemetryFireActive,
        lastTelemetryBlanketDeployed,
      );
    }
  },
);
phoneConsoleReady = true;

// Seed initial AI Vision buffered state lazily (deferred out of Hero boot; idempotent)
const seedInitialAIVisionState = () => {
  if (initialAIVisionSeeded || isDisposed) return;
  initialAIVisionSeeded = true;
  const initialState = phoneConsole.getState();
  aiVision.setSensitivity(initialState.sensitivity);
  aiVision.setZone(initialState.fireZone, initialState.zoneId);
  aiVision.setFireState(
    initialState.fireActive,
    initialState.confidence,
    initialState.standoffCm,
    initialState.inferenceMs,
    initialState.status === "extinguished",
  );
};

const prefetchKitchenIbl = () => {
  if (kitchenIblPrefetched || isDisposed) return;
  kitchenIblPrefetched = true;
  void prefetchKitchenIblLazy().then((tex) => {
    if (!tex && !isDisposed) {
      kitchenIblPrefetched = false;
    }
  });
};

const prefetchInActionModules = () => {
  prefetchKitchenIbl();
  if (inActionModulesPrefetched || isDisposed) return;
  inActionModulesPrefetched = true;
  seedInitialAIVisionState();
  void phoneConsole.ensureLoaded();
  void aiVision.ensureLoaded();
};

const ensureSecondaryRigs = () => {
  if (isDisposed) return;
  prefetchKitchenIbl();
  if (secondaryRigsRequested) return;
  if (experience) {
    secondaryRigsRequested = true;
    experience.ensureSecondaryRigsBuilt?.();
  }
};

const ensureWiringHarness = (includeExplodedSignals = false) => {
  if (isDisposed || !experience) return;
  if (
    includeExplodedSignals
      ? wiringHarnessExplodedRequested
      : wiringHarnessRequested
  ) {
    return;
  }
  if (typeof experience.ensureWiringHarnessAsync === "function") {
    wiringHarnessRequested = true;
    if (includeExplodedSignals) {
      wiringHarnessExplodedRequested = true;
    }
    void Promise.resolve(
      experience.ensureWiringHarnessAsync(includeExplodedSignals),
    ).catch(() => {
      wiringHarnessRequested = false;
      if (includeExplodedSignals) {
        wiringHarnessExplodedRequested = false;
      }
    });
  }
};

// ============================================================================
// Lazy BOM Spec Drawer Initialization & Wiring (with CSV & 3D .GLB Export)
// ============================================================================
let specDrawerCloseHandled = false;

const specDrawer: LazySpecDrawerController = createLazySpecDrawer(
  async () => {
    const { initSpecDrawer } = await import("./ui/specDrawer");
    return initSpecDrawer({
      onSelectPart: (componentId) => {
        specDrawerCloseHandled = true;
        specDrawer.close();
        clearComponentSelection();
        syncModalOverlayState();
        stopGuidedTour();
        programmaticPinJumpUntil = performance.now() + 1450;
        scrollToBuildStage("disassemble");
        setPinnedComponent(componentId);
        experience?.focusComponentAngle(componentId);
      },
      onClose: () => {
        // CRITICAL: Closing via X, Escape, or backdrop MUST always clear hover lock & pin
        specDrawerCloseHandled = true;
        clearComponentSelection();
        syncModalOverlayState();
      },
      onExportGLB: () =>
        experience
          ? experience.exportGLB()
          : Promise.reject(new Error("3D experience is not ready yet.")),
    });
  },
  specDrawerEl,
  () => {
    specDrawerCloseHandled = true;
    clearComponentSelection();
    syncModalOverlayState();
  },
  () => syncModalOverlayState(),
);

const openSpecDrawer = (componentId?: string) => {
  // Release any active hover lock & blur #component-callout before specDrawer captures returnFocusEl
  clearComponentSelection();
  specDrawerCloseHandled = false;
  ensureDeferredBootReady();
  ensureSpecDrawerObserver();
  stopGuidedTour();
  uiChrome?.closeAllMenus();
  closeMediaModal();
  closeShortcutsModal();
  specDrawer.open(componentId);
  syncModalOverlayState();
};

const closeSpecDrawer = () => {
  specDrawerCloseHandled = true;
  if (!specDrawer.isOpen()) {
    clearComponentSelection();
    return;
  }
  specDrawer.close();
  clearComponentSelection();
  syncModalOverlayState();
};

let lastObservedSpecDrawerOpen = false;
let specObserver: MutationObserver | null = null;
const ensureSpecDrawerObserver = () => {
  if (isDisposed || specObserver || !specDrawerEl) return;
  if (typeof MutationObserver !== "undefined") {
    specObserver = new MutationObserver(() => {
      const nowOpen =
        !specDrawerEl.hidden &&
        specDrawerEl.getAttribute("aria-hidden") !== "true";
      if (nowOpen) {
        specDrawerCloseHandled = false;
      } else if (lastObservedSpecDrawerOpen && !specDrawerCloseHandled) {
        specDrawerCloseHandled = true;
        clearComponentSelection();
      }
      lastObservedSpecDrawerOpen = nowOpen;
      syncModalOverlayState();
    });
    specObserver.observe(specDrawerEl, {
      attributes: true,
      attributeFilter: ["hidden", "aria-hidden"],
    });
  }
};

// ============================================================================
// Clickable Hover Callout — Pin Component While Pointer Hovers Visible Card
// ============================================================================
if (callout) {
  const canPinFromCalloutInteraction = (): boolean =>
    lastCalloutActive &&
    !callout.hidden &&
    callout.getAttribute("aria-hidden") !== "true" &&
    performance.now() >= calloutDismissCooldownUntil &&
    !specDrawer.isOpen();

  callout.addEventListener(
    "pointerenter",
    (e) => {
      if (isTouchOrMobileInteraction(e.pointerType)) return;
      if (!canPinFromCalloutInteraction()) return;
      calloutHovered = true;
      const targetId = lastComponentId ?? recentHoveredId ?? pinnedChipId;
      if (targetId) {
        calloutPinnedId = targetId;
        pinnedAtScrollProgress = getStageProgress();
        syncEffectiveFocus();
      }
    },
    { signal },
  );

  callout.addEventListener(
    "pointerleave",
    (e) => {
      const wasActive = calloutHovered || calloutPinnedId !== null;
      calloutHovered = false;
      calloutPinnedId = null;
      if (wasActive) {
        syncEffectiveFocus();
        // Desktop unlocked hover-glide only: never resume hover after explicit dismiss, scroll, touch, or open drawer
        if (
          pinnedChipId === null &&
          whyPillarHoveredComponentId === null &&
          !callout.hidden &&
          !specDrawer.isOpen() &&
          dismissedComponentId === null &&
          performance.now() >= calloutDismissCooldownUntil &&
          !isTouchOrMobileInteraction(e.pointerType) &&
          experience &&
          typeof experience.resumeLiveHoverAt === "function"
        ) {
          experience.resumeLiveHoverAt(e.clientX, e.clientY);
        }
      }
    },
    { signal },
  );

  callout.addEventListener(
    "focusin",
    (e) => {
      if (isTouchOrMobileInteraction()) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("#callout-mobile-close, .callout-mobile-close")) {
        return;
      }
      if (!canPinFromCalloutInteraction()) {
        if (
          document.activeElement instanceof HTMLElement &&
          callout.contains(document.activeElement)
        ) {
          document.activeElement.blur();
        }
        return;
      }
      calloutHovered = true;
      const targetId = lastComponentId ?? recentHoveredId ?? pinnedChipId;
      if (targetId) {
        calloutPinnedId = targetId;
        pinnedAtScrollProgress = getStageProgress();
        syncEffectiveFocus();
      }
    },
    { signal },
  );

  callout.addEventListener(
    "focusout",
    (e) => {
      const next = e.relatedTarget as Node | null;
      if (next && callout.contains(next)) return;
      const wasActive = calloutHovered || calloutPinnedId !== null;
      calloutHovered = false;
      calloutPinnedId = null;
      if (wasActive) {
        syncEffectiveFocus();
      }
    },
    { signal },
  );
}

const dismissComponentCallout = () => {
  clearComponentSelection({ resetViewIfWhy: true });
};

// Outside-click dismissal: clicking anywhere outside the callout, 3D canvas, part rail, or pillars
// releases any pinned component lock so a pinned wheel callout can never trap subsequent hovers.
document.addEventListener(
  "pointerdown",
  (e) => {
    if (
      specDrawer.isOpen() ||
      (pinnedChipId === null &&
        calloutPinnedId === null &&
        !calloutHovered &&
        partChipHoveredId === null &&
        whyPillarHoveredComponentId === null)
    ) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest(
        "#component-callout, #canvas-mount, #part-rail, .why-pillar, #spec-drawer",
      )
    ) {
      return;
    }
    clearComponentSelection({ resetViewIfWhy: lastChapter === "why-pyro" });
  },
  { passive: true, signal },
);

calloutSpecBtn?.addEventListener(
  "pointerdown",
  (e) => {
    e.stopPropagation();
  },
  { signal },
);

calloutSpecBtn?.addEventListener(
  "click",
  (e) => {
    e.stopPropagation();
    const targetId =
      calloutPinnedId ?? lastComponentId ?? recentHoveredId ?? pinnedChipId;
    openSpecDrawer(targetId ?? undefined);
  },
  { signal },
);

calloutMobileCloseBtn?.addEventListener(
  "pointerdown",
  (e) => {
    e.stopPropagation();
  },
  { signal },
);

calloutMobileCloseBtn?.addEventListener(
  "click",
  () => {
    // Let click bubble cleanly to document so motionSystem.ts passive dismiss listeners
    // also suppress sequential disassembly cards immediately.
    dismissComponentCallout();
  },
  { signal },
);

// ============================================================================
// Sensor Overlay & Chapter 3 Hardware Inspector Bar Controls
// ============================================================================
const setSensorsEnabled = (next: boolean) => {
  sensorsEnabled = next;
  btnToggleSensors?.classList.toggle("is-active", sensorsEnabled);
  btnToggleSensors?.setAttribute("aria-pressed", sensorsEnabled ? "true" : "false");
  experience?.setSensorOverlay(sensorsEnabled);
  syncViewMenuActiveCount();
};

const setXRayEnabled = (next: boolean) => {
  xrayEnabled = next;
  btnToggleXray?.classList.toggle("is-active", xrayEnabled);
  btnToggleXray?.setAttribute("aria-pressed", xrayEnabled ? "true" : "false");
  experience?.setXRayMode(xrayEnabled);
  syncViewMenuActiveCount();
};

const setSignalFlowEnabled = (next: boolean) => {
  signalFlowEnabled = next;
  signalFlowOverride = next;
  syncDataFlowVisibility();
};

const toggleSignalFlow = () => {
  const next = !isEffectiveSignalFlowActive();
  signalFlowOverride = next;
  if (lastBuildStage !== "data-flow") {
    signalFlowEnabled = next;
  }
  syncDataFlowVisibility();
};

const setCadGuidesEnabled = (next: boolean) => {
  cadGuidesEnabled = next;
  btnToggleGuides?.classList.toggle("is-active", cadGuidesEnabled);
  btnToggleGuides?.setAttribute("aria-pressed", cadGuidesEnabled ? "true" : "false");
  experience?.setCadGuides(cadGuidesEnabled);
  syncViewMenuActiveCount();
};

const syncExplodeScrubberUI = (pct: number, force = false) => {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const stageMeta = lastBuildStage ? BUILD_STAGE_MAP.get(lastBuildStage) : undefined;
  const stageLabel = stageMeta?.label ?? "Full assembly";
  const valueText = `${clamped}% disassembled — ${stageLabel}`;
  if (
    !force &&
    clamped === lastScrubberInt &&
    hwExplodeScrubber?.getAttribute("aria-valuetext") === valueText
  ) {
    return;
  }
  lastScrubberInt = clamped;
  if (
    hwExplodeScrubber &&
    (force || document.activeElement !== hwExplodeScrubber)
  ) {
    hwExplodeScrubber.value = String(clamped);
  }
  if (hwExplodeScrubber) {
    hwExplodeScrubber.style.setProperty("--explode-pct", `${clamped}%`);
    hwExplodeScrubber.setAttribute("aria-valuetext", valueText);
  }
  if (hwExplodeVal) {
    hwExplodeVal.textContent = `${clamped}%`;
  }
};

// ============================================================================
// Expandable Parts Index (Deferred After First Hero Paint)
// ============================================================================
const ensurePartRailPopulated = () => {
  if (partRailPopulated || isDisposed || !partRail) return;
  partRailPopulated = true;
  partRail.replaceChildren();
  const frag = document.createDocumentFragment();
  for (const comp of ROBOT_COMPONENTS) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "part-chip";
    chip.textContent = comp.shortLabel;
    chip.title = comp.name;
    chip.setAttribute("aria-pressed", "false");

    chip.addEventListener(
      "pointerenter",
      (e) => {
        if (
          isTouchOrMobileInteraction(e.pointerType) ||
          specDrawer.isOpen() ||
          performance.now() < calloutDismissCooldownUntil
        ) {
          return;
        }
        partChipHoveredId = comp.id;
        pinnedAtScrollProgress = getStageProgress();
        syncEffectiveFocus();
      },
      { signal },
    );
    chip.addEventListener(
      "pointerleave",
      () => {
        if (partChipHoveredId === comp.id) {
          partChipHoveredId = null;
        }
        syncEffectiveFocus();
      },
      { signal },
    );
    chip.addEventListener(
      "focus",
      () => {
        if (
          isTouchOrMobileInteraction() ||
          specDrawer.isOpen() ||
          performance.now() < calloutDismissCooldownUntil
        ) {
          return;
        }
        partChipHoveredId = comp.id;
        pinnedAtScrollProgress = getStageProgress();
        syncEffectiveFocus();
      },
      { signal },
    );
    chip.addEventListener(
      "blur",
      () => {
        if (partChipHoveredId === comp.id) {
          partChipHoveredId = null;
        }
        syncEffectiveFocus();
      },
      { signal },
    );
    chip.addEventListener(
      "click",
      () => {
        stopGuidedTour();
        const nextPinned = pinnedChipId === comp.id ? null : comp.id;
        setPinnedComponent(nextPinned);
        if (nextPinned) {
          experience?.focusComponentAngle(nextPinned);
        }
      },
      { signal },
    );

    chipMap.set(comp.id, chip);
    frag.appendChild(chip);
  }
  partRail.appendChild(frag);
  updatePinnedChipAttributes();
};

const wireChapter3HardwareListeners = () => {
  btnToggleSensors?.addEventListener(
    "click",
    () => setSensorsEnabled(!sensorsEnabled),
    { signal },
  );
  btnToggleXray?.addEventListener("click", () => setXRayEnabled(!xrayEnabled), {
    signal,
  });
  btnToggleSignals?.addEventListener("click", toggleSignalFlow, { signal });
  btnToggleGuides?.addEventListener(
    "click",
    () => setCadGuidesEnabled(!cadGuidesEnabled),
    { signal },
  );
  hwExplodeScrubber?.addEventListener(
    "input",
    () => {
      stopGuidedTour();
      const pct = Number.parseInt(hwExplodeScrubber.value, 10);
      if (!Number.isFinite(pct)) return;
      const clamped = Math.max(0, Math.min(100, pct));
      syncExplodeScrubberUI(clamped, true);
      manualExplodeOverride = clamped / 100;
      experience?.setManualExplodeOverride(manualExplodeOverride);
    },
    { signal },
  );
  btnTogglePartRail?.addEventListener(
    "click",
    () => {
      stopGuidedTour();
      applyPartRailExpanded(!partRailExpanded);
    },
    { signal },
  );
};

// ============================================================================
// Direct 3D Tap + Physical E-Stop Callback Handler
// ============================================================================
const triggerPhysicalEstopToggle = () => {
  stopGuidedTour();
  const state = phoneConsole.getState();
  if (state.manualStop) {
    phoneConsole.sendQuery("Reset manual stop");
  } else {
    phoneConsole.sendQuery("Trigger manual emergency stop");
  }
};

let canvasDownX = 0;
let canvasDownY = 0;
let canvasPointerActive = false;
let canvasDownBusClickSeq = 0;

if (mount) {
  mount.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      canvasPointerActive = true;
      canvasDownX = e.clientX;
      canvasDownY = e.clientY;
      canvasDownBusClickSeq = signalTelemetryCtrl?.getClickSeq() ?? 0;
    },
    { signal },
  );

  mount.addEventListener(
    "pointermove",
    (e) => {
      if (!canvasPointerActive) return;
      const dx = Math.abs(e.clientX - canvasDownX);
      const dy = Math.abs(e.clientY - canvasDownY);
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        whyPillarDroveFocus = false;
        if (e.pointerType !== "touch") {
          if (!genuineUserOrbitActive) {
            genuineUserOrbitActive = true;
            syncResetViewVisibility();
          }
        } else if (dx > 10 && dx > dy * 1.2) {
          if (!genuineUserOrbitActive) {
            genuineUserOrbitActive = true;
            syncResetViewVisibility();
          }
        }
      }
      if (tourActive && dist > 8) {
        stopGuidedTour();
      }
    },
    { signal },
  );

  mount.addEventListener(
    "pointerup",
    (e) => {
      if (!canvasPointerActive) return;
      canvasPointerActive = false;
      const moved = Math.hypot(e.clientX - canvasDownX, e.clientY - canvasDownY);
      if (moved >= 6) {
        if (
          e.pointerType === "touch" &&
          !specDrawer.isOpen() &&
          performance.now() >= programmaticPinJumpUntil
        ) {
          clearHoverLock();
        }
        return;
      }

      const downBusClickSeq = canvasDownBusClickSeq;
      if ((signalTelemetryCtrl?.getClickSeq() ?? 0) !== downBusClickSeq) {
        return;
      }

      const pickedBus =
        typeof experience?.pickSignalBusAt === "function"
          ? experience.pickSignalBusAt(e.clientX, e.clientY)
          : null;
      if (pickedBus) {
        return;
      }

      const picked = experience
        ? experience.pickComponentAt(e.clientX, e.clientY)
        : null;

      if (picked) {
        if (e.pointerType === "touch") {
          if (pinnedChipId === picked) {
            openSpecDrawer(picked);
          } else {
            setPinnedComponent(picked);
            experience?.focusComponentAngle(picked);
          }
        } else if (lastChapter === "how-built") {
          openSpecDrawer(picked);
        } else {
          const unpinning = pinnedChipId === picked;
          if (unpinning) {
            clearComponentSelection({ resetViewIfWhy: true });
          } else {
            setPinnedComponent(picked);
          }
        }
      } else {
        if (
          pinnedChipId ||
          calloutPinnedId ||
          calloutHovered ||
          partChipHoveredId ||
          lastCalloutActive ||
          lastComponentId !== null ||
          recentHoveredId !== null ||
          whyPillarHoveredComponentId
        ) {
          clearComponentSelection({ resetViewIfWhy: true });
        }
        if (signalTelemetryCtrl?.hasPinnedBus()) {
          queueMicrotask(() => {
            if (
              !isDisposed &&
              (signalTelemetryCtrl?.getClickSeq() ?? 0) === downBusClickSeq &&
              signalTelemetryCtrl?.hasPinnedBus()
            ) {
              clearHighlightedSignalBus();
            }
          });
        }
      }
    },
    { signal },
  );

  mount.addEventListener(
    "pointercancel",
    () => {
      canvasPointerActive = false;
    },
    { signal },
  );
}
const cancelInActionPhoneDelay = () => {
  if (inActionPhoneDelayTimerId !== null) {
    window.clearTimeout(inActionPhoneDelayTimerId);
    inActionPhoneDelayTimerId = null;
  }
};

const syncChapterDotsActiveState = (chapter: ScrollChapter) => {
  if (chapterDots.length === 0) return;
  for (const dot of chapterDots) {
    const isCurrent = dot.chapter === chapter;
    dot.el.classList.toggle("is-active", isCurrent);
    if (isCurrent) {
      dot.el.setAttribute("aria-current", "step");
    } else {
      dot.el.removeAttribute("aria-current");
    }
  }
};

// ============================================================================
// Chapter Nav & Overlay Update Helper (Works Both With & Before 3D Engine)
// ============================================================================
const updateChapterNav = (chapter: ScrollChapter) => {
  if (chapter === lastChapter) return;
  const prevChapter = lastChapter;
  lastChapter = chapter;

  syncHeaderChapterAttr(chapter);
  hudTop?.classList.toggle("is-in-action", chapter === "in-action");
  motionBridge?.notifyChapter(chapter);
  uiChrome?.closeViewMenu();

  // Trigger lazy secondary 3D rigs, wiring harness & In Action modules ahead of arrival
  if (chapter === "what-is-pyro" || chapter === "how-built" || chapter === "in-action") {
    ensureSecondaryRigs();
  }
  if (chapter === "what-is-pyro") {
    ensureWiringHarness(false);
  }
  if (chapter === "how-built") {
    ensureWiringHarness(true);
    void ensureSignalTelemetry();
  }
  if (chapter === "in-action") {
    prefetchInActionModules();
  }

  // Unconditionally clear any pinned/hovered/locked state across ANY chapter transition
  // unless spec drawer is open or a deliberate BOM part-focus jump is in flight
  if (
    prevChapter !== null &&
    !specDrawer.isOpen() &&
    performance.now() >= programmaticPinJumpUntil
  ) {
    const leavingWhy = prevChapter === "why-pyro";
    if (whyPillarDroveFocus) {
      whyPillarDroveFocus = false;
      previewExperienceComponentAngle(experience, null);
    }
    clearHoverLock({ resetViewIfWhy: leavingWhy });
    if (!tourActive) {
      resetCameraOrbitOnNavigation();
    }
  }

  // Release manual Chapter 3 explode override, per-visit signal override & bus highlight cleanly when leaving "how-built"
  if (prevChapter === "how-built" && chapter !== "how-built") {
    signalFlowOverride = null;
    clearManualExplodeOverride();
    clearHighlightedSignalBus();
  }

  // Leaving Chapter 4 ("in-action") or entering Chapter 5 ("why-pyro"):
  // clear any pinned action drawer, expanded mobile sheet, film playback, or rover POV
  if (
    (prevChapter === "in-action" && chapter !== "in-action") ||
    chapter === "why-pyro"
  ) {
    cancelInActionPhoneDelay();
    inActionPhoneBeatReady = false;
    inActionImmediateConsole = false;
    commandDrawerPinned = false;
    autoReleasePinInAction = false;
    if (mobileSheetExpanded) {
      applyMobileSheetExpanded(false);
    }
    applyCommandPanelState(false);
    if (roverPovActive) {
      setRoverPovActive(false);
    }
    if (actionFilmPlayer) {
      actionFilmPlayer.pause();
    } else if (actionFilmVideo && !actionFilmVideo.paused) {
      actionFilmVideo.pause();
    }
    if (activeActionMode !== "3d") {
      activeActionMode = "3d";
      syncActionModeButtonsUI();
      experience?.setActionMode("3d");
    }
    if (chapter === "why-pyro" && !specDrawer.isOpen()) {
      hideComponentCalloutElement();
    }
  }

  // Entering Chapter 4 ("in-action"): schedule 2-second kitchen-only beat unless opened via CTA or reduced motion
  if (chapter === "in-action" && prevChapter !== "in-action") {
    if (pendingActionModeOnEnter) {
      activeActionMode = pendingActionModeOnEnter;
      pendingActionModeOnEnter = null;
      syncActionModeButtonsUI();
      experience?.setActionMode(activeActionMode);
    }
    const immediateReveal = Boolean(
      inActionImmediateConsole ||
        prefersReducedMotionQuery?.matches ||
        tourActive ||
        activeActionMode !== "3d",
    );
    motionBridge?.notifyInActionEntered({ immediate: immediateReveal });
    cancelInActionPhoneDelay();
    if (immediateReveal) {
      inActionPhoneBeatReady = true;
      inActionImmediateConsole = false;
    } else {
      inActionPhoneBeatReady = false;
      inActionPhoneDelayTimerId = window.setTimeout(() => {
        inActionPhoneDelayTimerId = null;
        if (
          isDisposed ||
          lastChapter !== "in-action" ||
          activeActionMode !== "3d" ||
          commandDismissedInAction
        ) {
          return;
        }
        inActionPhoneBeatReady = true;
        applyCommandPanelState(true);
      }, IN_ACTION_PHONE_DELAY_MS);
    }
  }

  // Chapter heading reveals are owned by GSAP SplitText in motionSystem.ts (zero layout shift).

  syncActionOverlays();
  syncCommandToggleButton(lastCommandOpen === true);
  syncDataFlowVisibility();
  syncCameraPresetBarVisibility();
  syncChapterDotsVisibility();
  syncWebglFallbackVisibility();

  for (const pill of navPills) {
    const isCurrent = pill.chapter === chapter;
    pill.el.classList.toggle("is-active", isCurrent);
    if (isCurrent) {
      pill.el.setAttribute("aria-current", "true");
      if (viewportW <= 960 && typeof pill.el.scrollIntoView === "function") {
        pill.el.scrollIntoView({
          inline: "center",
          block: "nearest",
          behavior: prefersReducedMotionQuery?.matches ? "auto" : "smooth",
        });
      }
    } else {
      pill.el.removeAttribute("aria-current");
    }
  }

  syncChapterDotsActiveState(chapter);

  if (hashSyncEnabled) {
    if (pendingHashTarget) {
      if (chapter === pendingHashTarget) {
        pendingHashTarget = null;
        syncUrlHash(chapter);
      }
    } else {
      syncUrlHash(chapter);
    }
  }
};

const syncChapterOverlays = (
  chapter: ScrollChapter,
  buildStage: BuildSubStage,
  scrollProgress: number,
  explodeProgress: number,
  hasVisibleHover: boolean,
) => {
  // 1. Smartphone Command Panel auto-open in Chapter 4 Live 3D Kitchen mode (respects 2s kitchen-only beat)
  const enteredAction = chapter === "in-action";
  if (!enteredAction && inActionChapter) {
    commandDismissedInAction = false;
  }
  if (enteredAction && autoReleasePinInAction) {
    commandDrawerPinned = false;
    autoReleasePinInAction = false;
  }
  inActionChapter = enteredAction;

  if (enteredAction && pendingActionModeOnEnter) {
    activeActionMode = pendingActionModeOnEnter;
    pendingActionModeOnEnter = null;
    syncActionModeButtonsUI();
    experience?.setActionMode(activeActionMode);
  }

  updateChapterNav(chapter);

  const autoOpenPhone =
    enteredAction &&
    activeActionMode === "3d" &&
    !commandDismissedInAction &&
    inActionPhoneBeatReady;
  const isCommandOpen = commandDrawerPinned || autoOpenPhone;

  applyCommandPanelState(isCommandOpen);
  applyBuildStageUI(buildStage);
  motionBridge?.syncExplodeFromScroll(explodeProgress, scrollProgress);

  // 2. Chapter 1 ("Meet Pyro") Dark Studio Hero + Live Depth Parallax / Scroll Spread
  heroScrollProgress = scrollProgress;
  const heroHidden =
    chapter !== "meet-pyro" || scrollProgress >= 0.08 || isCommandOpen;
  applyHeroState(heroHidden);
  if (!heroHidden && chapter === "meet-pyro") {
    applyHeroWordmarkTransform();
  }

  // 3. Chapter 2 ("What is Pyro?")
  applyWhatStageState(chapter === "what-is-pyro" && !isCommandOpen);

  // 4. Chapter 3 ("How is Pyro Built?" — 4-Stage Choreography + Parts Index + Data Flow)
  const showGuide = chapter === "how-built" && !isCommandOpen;
  if (showGuide !== lastShowGuide) {
    lastShowGuide = showGuide;
    if (howBuiltStage) {
      howBuiltStage.classList.toggle("is-visible", showGuide);
      howBuiltStage.setAttribute("aria-hidden", showGuide ? "false" : "true");
      setInert(howBuiltStage, !showGuide);
    }
    cachedBuildHeaderRect = showGuide ? measureSafeRect(buildHeaderEl) : null;
    cachedBuildStageRect = showGuide ? measureSafeRect(howBuiltStage) : null;
    cachedMobileBottomSheetTop = measureMobileBottomSheetTop();
    if (showGuide) {
      scheduleDeferredLayoutSync(LAYOUT_SYNC_GUIDE);
    }
  }

  const dimGuide = showGuide && hasVisibleHover;
  if (dimGuide !== lastDimGuide) {
    lastDimGuide = dimGuide;
    howBuiltStage?.classList.toggle("is-dimmed", dimGuide);
  }

  if (
    showGuide &&
    hwExplodeScrubber &&
    manualExplodeOverride === null &&
    document.activeElement !== hwExplodeScrubber
  ) {
    syncExplodeScrubberUI(explodeProgress * 100);
  }

  const showPartIndex = showGuide;
  applyPartIndexState(showPartIndex);
  syncDataFlowVisibility();

  // 5. Chapter 4 ("See Pyro in Action" — 3-Mode Switcher + Film / Vision Overlays)
  syncActionOverlays();

  // 6. Chapter 5 ("Why Choose Pyro.")
  applyWhyStageState(chapter === "why-pyro" && !isCommandOpen);
};

const syncOverlaysWithout3D = (progress: number) => {
  lastScrollProgress = progress;
  lastScrollPercent = Math.round(progress * 100);
  const chapter = resolveChapterFromProgress(progress);
  const buildStage = resolveBuildStageFromProgress(progress);
  const explodeProgress =
    manualExplodeOverride !== null
      ? manualExplodeOverride
      : computeExplodeFromProgress(progress);
  syncChapterOverlays(chapter, buildStage, progress, explodeProgress, false);
  if (chapter === "in-action") {
    const phase = resolveActionPhaseFromProgress(progress);
    const deployP = Math.max(
      0,
      Math.min(1, (progress - ACTION_DEPLOY_SCROLL_THRESHOLD) / 0.1),
    );
    const fireActive =
      phase === "fire" || (phase === "deploying" && deployP < 0.72);
    const blanketDeployed = phase === "smothered" || deployP >= 0.92;
    lastScrollDeployProgress = deployP;
    lastTelemetryFireActive = fireActive;
    lastTelemetryBlanketDeployed = blanketDeployed;
    (phoneConsole as ScrollChoreographyPhoneConsole).syncScrollChoreography?.(
      phase,
      deployP,
      fireActive,
      blanketDeployed,
    );
    syncActionPhaseStepperUI(phase);
  }
  updateMultiLayerParallax(progress);
};

// ============================================================================
// Smart Desktop Callout Quadrant Avoidance & 1px Technical Leader Helpers
// ============================================================================
function computeRectOverlapArea(a: SafeRect, b: SafeRect): number {
  const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  if (ox <= 0) return 0;
  const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (oy <= 0) return 0;
  return ox * oy;
}

const CALLOUT_STUB_LEN = 20;

const updateCalloutLeaderLine = (
  ax: number,
  ay: number,
  cardX: number,
  cardY: number,
  cardW: number,
  cardH: number,
  isPortraitMobile: boolean,
) => {
  if (!callout || !hoverPin) return;
  if (isPortraitMobile) {
    if (callout.hasAttribute("data-side")) {
      callout.removeAttribute("data-side");
    }
    if (lastLeaderLenStr !== "0px") {
      lastLeaderLenStr = "0px";
      hoverPin.style.setProperty("--leader-len", "0px");
    }
    if (lastLeaderAngleStr !== "0deg") {
      lastLeaderAngleStr = "0deg";
      hoverPin.style.setProperty("--leader-angle", "0deg");
    }
    return;
  }

  // CSS #component-callout::before is positioned relative to the card's padding box
  // (inset by border-left/right = cachedCalloutBorderX, 1px). Its horizontal elbow stub
  // (CALLOUT_STUB_LEN = 20px canonical, or cached CSS ::before width) extends to
  // (cardX + borderX - stubLen) on data-side="right" and (cardX + cardW - borderX + stubLen)
  // on data-side="left" along the exact card midline. Uses cached dimensions only (zero reflow).
  const borderX = cachedCalloutBorderX;
  const stubLen =
    cachedCalloutStubWidth > 0 ? cachedCalloutStubWidth : CALLOUT_STUB_LEN;
  const cardMidY = cardY + cardH * 0.5;
  const rightStubTipX = cardX + borderX - stubLen;
  const leftStubTipX = cardX + cardW - borderX + stubLen;
  let targetX: number;
  let targetY: number;

  if (rightStubTipX >= ax + 4) {
    if (callout.dataset.side !== "right") {
      callout.dataset.side = "right";
    }
    // 0.5px overlap into the stub tip guarantees a seamless 1px hairline joint at any angle/DPR
    targetX = cardX + borderX - stubLen + 0.5;
    targetY = cardMidY;
  } else if (leftStubTipX <= ax - 4) {
    if (callout.dataset.side !== "left") {
      callout.dataset.side = "left";
    }
    targetX = cardX + cardW - borderX + stubLen - 0.5;
    targetY = cardMidY;
  } else if (cardX >= ax + 2) {
    if (callout.hasAttribute("data-side")) {
      callout.removeAttribute("data-side");
    }
    targetX = cardX + 0.5;
    targetY = cardMidY;
  } else if (cardX + cardW <= ax - 2) {
    if (callout.hasAttribute("data-side")) {
      callout.removeAttribute("data-side");
    }
    targetX = cardX + cardW - 0.5;
    targetY = cardMidY;
  } else {
    if (callout.hasAttribute("data-side")) {
      callout.removeAttribute("data-side");
    }
    // Connect directly to nearest edge point of the card when placed vertically above/below
    targetX = Math.max(cardX + 14, Math.min(cardX + cardW - 14, ax));
    targetY = ay < cardMidY ? cardY + 0.5 : cardY + cardH - 0.5;
  }

  const dx = targetX - ax;
  const dy = targetY - ay;
  const len = Math.hypot(dx, dy);
  const angleDeg = Math.atan2(dy, dx) * (180 / Math.PI);
  const nextLenStr = `${len.toFixed(2)}px`;
  const nextAngleStr = `${angleDeg.toFixed(3)}deg`;

  if (nextLenStr !== lastLeaderLenStr) {
    lastLeaderLenStr = nextLenStr;
    hoverPin.style.setProperty("--leader-len", nextLenStr);
  }
  if (nextAngleStr !== lastLeaderAngleStr) {
    lastLeaderAngleStr = nextAngleStr;
    hoverPin.style.setProperty("--leader-angle", nextAngleStr);
  }
};

// ============================================================================
// Frame Telemetry Handler (Zero :root Writes, Zero Per-Frame Layout Reads)
// ============================================================================
const handleFrame = (t: FrameTelemetry) => {
  if (!firstHeroFrameCommitted && webglAvailable) {
    dismissBootLoaderOnFirstFrame();
  }
  const extT = t as ExtendedFrameTelemetry;
  const scrollDeployProgress = Math.max(
    0,
    Math.min(1, extT?.scrollDeployProgress ?? 0),
  );
  const rawActionPhase = extT?.actionPhase ?? "approach";
  const actionPhase: ActionChoreographyPhase = isValidActionPhase(rawActionPhase)
    ? rawActionPhase
    : "approach";
  const telemetryFireActive =
    extT?.fireActive ??
    (actionPhase === "fire" ||
      (actionPhase === "deploying" && scrollDeployProgress < 0.72));
  const telemetryBlanketDeployed =
    extT?.blanketDeployed ??
    (actionPhase === "smothered" || scrollDeployProgress >= 0.92);

  lastScrollProgress = t.scrollProgress;
  lastScrollPercent = Math.round(t.scrollProgress * 100);
  lastCounterReveal = t.counterReveal;
  lastScrollDeployProgress = scrollDeployProgress;
  lastTelemetryFireActive = telemetryFireActive;
  lastTelemetryBlanketDeployed = telemetryBlanketDeployed;

  // Enforce scroll-delta pin auto-clear even when scroll advances outside Lenis (e.g. direct/native jump)
  if (
    !specDrawer.isOpen() &&
    performance.now() >= programmaticPinJumpUntil &&
    (pinnedChipId !== null ||
      calloutPinnedId !== null ||
      calloutHovered ||
      partChipHoveredId !== null ||
      whyPillarHoveredComponentId !== null) &&
    pinnedAtScrollProgress !== null &&
    Math.abs(t.scrollProgress - pinnedAtScrollProgress) >= SCROLL_PIN_CLEAR_DELTA
  ) {
    clearHoverLock({ resetViewIfWhy: lastChapter === "why-pyro" });
  } else if (
    dismissedAtScrollProgress !== null &&
    Math.abs(t.scrollProgress - dismissedAtScrollProgress) >= 0.004
  ) {
    // Scroll advanced past a dismiss outside Lenis (native/keyboard jump): lift cooldown immediately
    calloutDismissCooldownUntil = 0;
    dismissedComponentId = null;
    dismissedAtScrollProgress = null;
  }

  let inDismissCooldown = performance.now() < calloutDismissCooldownUntil;
  if (
    inDismissCooldown &&
    t.hovered.component !== null &&
    t.hovered.visible &&
    (dismissedComponentId === null ||
      t.hovered.component.id !== dismissedComponentId)
  ) {
    // Pointer moved onto a different part (or any new part after an unpinned chapter/stage clear):
    // lift cooldown immediately so hovering all 14 parts works with zero delay.
    calloutDismissCooldownUntil = 0;
    dismissedComponentId = null;
    dismissedAtScrollProgress = null;
    inDismissCooldown = false;
  } else if (!inDismissCooldown && dismissedComponentId !== null) {
    dismissedComponentId = null;
  }
  const suppressCallout =
    lastShowActionVision === true ||
    lastShowActionFilm === true ||
    inDismissCooldown;
  const active = suppressCallout ? null : t.hovered.component;
  const hasVisibleHover = !suppressCallout && active !== null && t.hovered.visible;

  syncChapterOverlays(
    t.chapter,
    t.buildStage,
    t.scrollProgress,
    t.explodeProgress,
    hasVisibleHover,
  );

  if (t.chapter === "in-action") {
    (phoneConsole as ScrollChoreographyPhoneConsole).syncScrollChoreography?.(
      actionPhase,
      scrollDeployProgress,
      telemetryFireActive,
      telemetryBlanketDeployed,
    );
    syncActionPhaseStepperUI(actionPhase);
  }

  // Sync transient non-locking disassembly preview during pinned How It's Built
  if (hasVisibleHover || suppressCallout) {
    hideDisassemblyPartPreview();
  } else if (!motionOwnsDisassemblyPreview) {
    if (t.chapter === "how-built" && t.buildStage === "disassemble") {
      handleDisassemblyPartFocus(
        resolveDisassemblyPartIdForExplode(t.explodeProgress),
      );
    } else if (disassemblyPreviewActive) {
      hideDisassemblyPartPreview();
    }
  }

  // Multi-Layer GPU Parallax Driver (Orbs 0.18x, Grid 0.34x, Wordmark 0.55x, Glass Cards)
  updateMultiLayerParallax(t.scrollProgress);

  // Update floating live 3D protocol telemetry pills in 03 Data Flow
  updateSignalTelemetryChips();

  // Sync luxury hairline cursor expansion for 3D raycasted robot components
  const nextCursorLabel = hasVisibleHover && active ? active.shortLabel : "";
  if (
    hasVisibleHover !== lastCursorHoverActive ||
    nextCursorLabel !== lastCursorHoverLabel
  ) {
    lastCursorHoverActive = hasVisibleHover;
    lastCursorHoverLabel = nextCursorLabel;
    luxuryCursor.setInteractiveHover(hasVisibleHover, nextCursorLabel);
  }

  // Hover Pin & Floating Component Callout (Measure ONLY on component change)
  if (!callout || !hoverPin) return;

  if (suppressCallout) {
    if (lastCalloutActive || !callout.hidden) {
      hideComponentCalloutElement();
    }
    return;
  }

  const activeId = active ? active.id : null;
  if (activeId !== lastComponentId) {
    if (lastComponentId && !activeId) {
      recentHoveredId = lastComponentId;
      if (recentHoverClearTimer !== null) {
        window.clearTimeout(recentHoverClearTimer);
      }
      recentHoverClearTimer = window.setTimeout(() => {
        recentHoverClearTimer = null;
        if (!calloutHovered) {
          recentHoveredId = null;
        }
      }, 220);
    } else if (activeId) {
      recentHoveredId = activeId;
    }

    lastComponentId = activeId;
    chipMap.forEach((btn, id) => {
      btn.classList.toggle("is-active", id === activeId || id === pinnedChipId);
    });

    if (active) {
      calloutInitialized = false;
      if (callout.hidden) {
        callout.hidden = false;
      }
      if (calloutSubsystem) calloutSubsystem.textContent = active.subsystem;
      if (calloutSpec) calloutSpec.textContent = active.spec;
      if (calloutName) calloutName.textContent = active.name;
      if (calloutDesc) calloutDesc.textContent = active.description;
      const cachedDims = calloutDimCache.get(active.id);
      if (cachedDims) {
        cachedCalloutWidth = cachedDims.width;
        cachedCalloutHeight = cachedDims.height;
        cachedCalloutBorderX = cachedDims.borderX;
      } else {
        measureCalloutDimensions(active.id);
      }
    }
  }

  if (hasVisibleHover && active) {
    if (callout.hidden) {
      callout.hidden = false;
      const cachedDims = calloutDimCache.get(active.id);
      if (cachedDims) {
        cachedCalloutWidth = cachedDims.width;
        cachedCalloutHeight = cachedDims.height;
        cachedCalloutBorderX = cachedDims.borderX;
      } else {
        measureCalloutDimensions(active.id);
      }
    }

    const stageW = cachedStageWidth > 0 ? cachedStageWidth : viewportW;
    const stageH = cachedStageHeight > 0 ? cachedStageHeight : viewportH;
    // Transform projected #canvas-mount coordinates into the exact #stage-sticky coordinate frame
    // shared by both #hover-pin and #component-callout, clamping edge-grazing anchors into view.
    const rawAx = t.hovered.anchorX + cachedCanvasOffsetX;
    const rawAy = t.hovered.anchorY + cachedCanvasOffsetY;
    const ax = Math.max(8, Math.min(stageW - 8, rawAx));
    const ay = Math.max(8, Math.min(stageH - 8, rawAy));

    const isMobile = viewportW <= 960;
    const isLandscapeMobile = viewportW <= 960 && viewportH <= 520;
    const isPortraitMobile = isMobile && !isLandscapeMobile;
    const marginX = isLandscapeMobile ? 12 : Math.max(20, Math.round(stageW * 0.022));
    const rightEdgeGutter =
      !isMobile && lastChapterDotsHidden !== true
        ? Math.max(marginX, 52)
        : marginX;
    const cardWidth = Math.min(cachedCalloutWidth, stageW - marginX * 2);
    const cardHeight = cachedCalloutHeight;

    // Dynamically clamp top/bottom using #hud-top.offsetHeight, open bottom rails/banners & portrait bottom sheets
    const hudHeight =
      cachedHudTopHeight > 0
        ? cachedHudTopHeight
        : isLandscapeMobile
          ? 48
          : isMobile
            ? 104
            : 72;
    let topBound = isLandscapeMobile
      ? Math.max(56, hudHeight + 8)
      : Math.max(isMobile ? hudHeight + 10 : 84, hudHeight + 14);
    if (isPortraitMobile && lastShowActionStage === true && cachedActionHeaderRect) {
      topBound = Math.max(topBound, cachedActionHeaderRect.bottom + 10);
    }

    let bottomBound = isLandscapeMobile
      ? stageH - 12
      : isPortraitMobile
        ? stageH - 20
        : stageH - 84;
    if (isPortraitMobile && cachedMobileBottomSheetTop !== null) {
      bottomBound = Math.min(bottomBound, cachedMobileBottomSheetTop - 10);
    }
    if (!isMobile && partRailExpanded && lastShowPartIndex === true && cachedPartRailRect) {
      bottomBound = Math.min(bottomBound, cachedPartRailRect.top - 14);
    }
    if (tourActive && cachedTourBannerRect) {
      bottomBound = Math.min(bottomBound, cachedTourBannerRect.top - 14);
    }
    const maxCardY = Math.max(topBound, bottomBound - cardHeight);

    // Reserve horizontal safe zones (#command-panel & #data-flow-card on desktop; #command-panel & left stages on landscape mobile)
    let leftBound = marginX;
    let rightBound = stageW - rightEdgeGutter;
    if (lastCommandOpen === true && (!isMobile || isLandscapeMobile)) {
      const fallbackCmdLeft = isLandscapeMobile
        ? Math.round(stageW * 0.52) - 12
        : stageW - 436;
      const cmdLeft = cachedCommandPanelRect
        ? isLandscapeMobile
          ? cachedCommandPanelRect.left - 12
          : Math.min(cachedCommandPanelRect.left - 18, stageW - 436)
        : fallbackCmdLeft;
      rightBound = Math.min(rightBound, Math.max(cmdLeft, cardWidth + leftBound));
    }
    if (lastShowDataFlow === true && !isMobile) {
      const dataFlowLeft = cachedDataFlowRect
        ? cachedDataFlowRect.left - 18
        : stageW - 410;
      rightBound = Math.min(
        rightBound,
        Math.max(dataFlowLeft, cardWidth + leftBound),
      );
    }

    if (isLandscapeMobile && lastCommandOpen !== true) {
      const leftHalfRect =
        (lastShowWhat === true && cachedWhatStageRect) ||
        (lastShowGuide === true && cachedBuildStageRect) ||
        (lastShowWhy === true && cachedWhyStageRect) ||
        null;
      if (leftHalfRect) {
        leftBound = Math.max(
          leftBound,
          Math.min(
            leftHalfRect.right + 12,
            Math.max(marginX, rightBound - cardWidth),
          ),
        );
      }
    }

    const maxCardX = Math.max(leftBound, rightBound - cardWidth);
    const clampX = (x: number) => Math.max(leftBound, Math.min(maxCardX, x));
    const clampY = (y: number) => Math.max(topBound, Math.min(maxCardY, y));

    let targetCardX = clampX(ax + (isLandscapeMobile ? 28 : 56));
    let targetCardY = clampY(ay - cardHeight * 0.5);
    let chosenSide: "left" | "right" = targetCardX >= ax ? "right" : "left";

    // Smart Desktop / Landscape Quadrant Avoidance: keep away from robot center/arm & active editorial panels
    if (!isPortraitMobile) {
      const exclusionRects: SafeRect[] = [];
      let stageLeft = leftBound;
      if (isLandscapeMobile) {
        if (lastShowWhat === true && cachedWhatStageRect) {
          exclusionRects.push(cachedWhatStageRect);
          stageLeft = Math.max(stageLeft, cachedWhatStageRect.right + 12);
        }
        if (lastShowGuide === true && cachedBuildStageRect) {
          exclusionRects.push(cachedBuildStageRect);
          stageLeft = Math.max(stageLeft, cachedBuildStageRect.right + 12);
        }
        if (lastShowWhy === true && cachedWhyStageRect) {
          exclusionRects.push(cachedWhyStageRect);
          stageLeft = Math.max(stageLeft, cachedWhyStageRect.right + 12);
        }
        if (lastShowActionStage === true && cachedActionStageRect) {
          exclusionRects.push(cachedActionStageRect);
        }
      } else {
        if (lastShowWhat === true && cachedWhatEditorialRect) {
          exclusionRects.push(cachedWhatEditorialRect);
          stageLeft = Math.max(stageLeft, cachedWhatEditorialRect.right + 16);
        }
        if (lastShowWhy === true && cachedWhyShowcaseRect) {
          exclusionRects.push(cachedWhyShowcaseRect);
          stageLeft = Math.max(stageLeft, cachedWhyShowcaseRect.right + 16);
        }
        if (lastShowGuide === true && cachedBuildHeaderRect) {
          exclusionRects.push(cachedBuildHeaderRect);
        }
        if (lastShowActionStage === true && cachedActionHeaderRect) {
          exclusionRects.push(cachedActionHeaderRect);
        }
        if (lastShowDataFlow === true && cachedDataFlowRect) {
          exclusionRects.push(cachedDataFlowRect);
        }
        if (lastCommandOpen === true && cachedCommandPanelRect) {
          exclusionRects.push(cachedCommandPanelRect);
        }
      }

      const openStageW = Math.max(220, rightBound - stageLeft);
      const openStageH = Math.max(220, bottomBound - topBound);
      const robotCenterX = stageLeft + openStageW * 0.5;
      const robotCenterY = topBound + openStageH * 0.52;
      const coreHalfW = Math.min(205, openStageW * 0.25);
      const coreHalfH = Math.min(180, openStageH * 0.27);
      const robotCoreRect: SafeRect = {
        left: robotCenterX - coreHalfW,
        right: robotCenterX + coreHalfW,
        top: robotCenterY - coreHalfH,
        bottom: robotCenterY + coreHalfH,
      };
      const anchorKeepoutRect: SafeRect = {
        left: ax - 32,
        right: ax + 32,
        top: ay - 32,
        bottom: ay + 32,
      };

      const outerSide: "left" | "right" = ax >= robotCenterX ? "right" : "left";
      const gapX = isLandscapeMobile ? 28 : 56;
      const pad = isLandscapeMobile ? 12 : 16;
      const stubClearance = CALLOUT_STUB_LEN - cachedCalloutBorderX + 6;

      const candidates: Array<{ x: number; y: number; side: "left" | "right" }> = [
        // 1. Outer side pushed clear of the robot core silhouette
        {
          x: clampX(Math.max(ax + gapX, robotCoreRect.right + 18)),
          y: clampY(ay - cardHeight * 0.5),
          side: "right",
        },
        {
          x: clampX(Math.min(ax - gapX - cardWidth, robotCoreRect.left - cardWidth - 18)),
          y: clampY(ay - cardHeight * 0.5),
          side: "left",
        },
        // 2. Direct outer/inner side next to anchor with clean 20px stub + leader gap
        {
          x: clampX(ax + gapX),
          y: clampY(ay - cardHeight * 0.5),
          side: "right",
        },
        {
          x: clampX(ax - gapX - cardWidth),
          y: clampY(ay - cardHeight * 0.5),
          side: "left",
        },
        // 3. Flanking upper/lower corners (ideal for overhead blanket/arm with crisp diagonal leader + 20px stub)
        {
          x: clampX(ax + gapX),
          y: clampY(Math.max(topBound + 4, ay + 24)),
          side: "right",
        },
        {
          x: clampX(ax - gapX - cardWidth),
          y: clampY(Math.max(topBound + 4, ay + 24)),
          side: "left",
        },
        // 4. Clean open-stage perimeter corners (guaranteed editorial & arm avoidance)
        { x: clampX(maxCardX), y: clampY(topBound + 4), side: "right" },
        { x: clampX(maxCardX), y: clampY(bottomBound - cardHeight - 4), side: "right" },
        { x: clampX(stageLeft + 8), y: clampY(topBound + 4), side: "left" },
        { x: clampX(stageLeft + 8), y: clampY(bottomBound - cardHeight - 4), side: "left" },
        // 5. Fallback vertically above/below robot core when horizontal flanks are occupied
        {
          x: clampX(outerSide === "right" ? Math.max(ax - cardWidth * 0.25, stageLeft + 8) : ax - cardWidth * 0.75),
          y: clampY(Math.min(ay - cardHeight - 28, robotCoreRect.top - cardHeight - 12)),
          side: outerSide,
        },
        {
          x: clampX(outerSide === "right" ? Math.max(ax - cardWidth * 0.25, stageLeft + 8) : ax - cardWidth * 0.75),
          y: clampY(Math.max(ay + 28, robotCoreRect.bottom + 12)),
          side: outerSide,
        },
      ];

      let bestScore = Number.POSITIVE_INFINITY;
      let bestCandidate = candidates[0];

      for (const cand of candidates) {
        const paddedCard: SafeRect = {
          left: cand.x - pad,
          top: cand.y - pad,
          right: cand.x + cardWidth + pad,
          bottom: cand.y + cardHeight + pad,
        };
        const rawCard: SafeRect = {
          left: cand.x,
          top: cand.y,
          right: cand.x + cardWidth,
          bottom: cand.y + cardHeight,
        };

        let score = 0;
        for (const excl of exclusionRects) {
          score += computeRectOverlapArea(paddedCard, excl) * 120;
        }
        score += computeRectOverlapArea(rawCard, robotCoreRect) * 28;
        score += computeRectOverlapArea(rawCard, anchorKeepoutRect) * 260;

        const hasHorizontalStubRoom =
          cand.x - stubClearance >= ax ||
          cand.x + cardWidth + stubClearance <= ax;
        if (!hasHorizontalStubRoom) {
          score += 650;
        }

        const cardCenterX = cand.x + cardWidth * 0.5;
        const cardCenterY = cand.y + cardHeight * 0.5;
        const dist = Math.hypot(cardCenterX - ax, cardCenterY - ay);
        score += dist * 0.45;

        const isOuter =
          (outerSide === "right" && cardCenterX >= ax) ||
          (outerSide === "left" && cardCenterX <= ax);
        if (isOuter) {
          score -= 220;
        }
        if (calloutInitialized && lastCalloutSide === cand.side) {
          score -= 85;
        }

        if (score < bestScore) {
          bestScore = score;
          bestCandidate = cand;
        }
      }

      targetCardX = bestCandidate.x;
      targetCardY = bestCandidate.y;
      chosenSide = bestCandidate.side;
    }

    lastCalloutSide = chosenSide;

    if (!calloutInitialized) {
      calloutX = targetCardX;
      calloutY = targetCardY;
      calloutInitialized = true;
    } else if (!calloutHovered) {
      calloutX += (targetCardX - calloutX) * 0.24;
      calloutY += (targetCardY - calloutY) * 0.24;
    }

    const showDesktopAnchor =
      !isMobile && window.innerWidth > 960 && !callout.hidden;

    if (showDesktopAnchor) {
      if (hoverPin.hidden) {
        hoverPin.hidden = false;
      }
      const nextPinTransform = `translate3d(${ax.toFixed(1)}px, ${ay.toFixed(1)}px, 0)`;
      if (nextPinTransform !== lastHoverPinTransformStr) {
        lastHoverPinTransformStr = nextPinTransform;
        hoverPin.style.transform = nextPinTransform;
      }
      if (lastAnchorDotsVisible !== true) {
        lastAnchorDotsVisible = true;
        for (const dot of calloutAnchorDots) {
          dot.hidden = false;
          dot.classList.add("is-active");
          dot.setAttribute("aria-hidden", "false");
        }
      }
    } else {
      hideHoverAnchorDot();
    }

    if (!isPortraitMobile) {
      const nextCalloutTransform = `translate3d(${calloutX.toFixed(1)}px, ${calloutY.toFixed(1)}px, 0)`;
      if (nextCalloutTransform !== lastCalloutTransformStr) {
        lastCalloutTransformStr = nextCalloutTransform;
        callout.style.transform = nextCalloutTransform;
      }
    } else if (lastCalloutTransformStr !== "" || callout.style.transform) {
      lastCalloutTransformStr = "";
      callout.style.transform = "";
    }
    updateCalloutLeaderLine(
      ax,
      ay,
      calloutX,
      calloutY,
      cardWidth,
      cardHeight,
      !showDesktopAnchor,
    );

    if (!lastCalloutActive) {
      lastCalloutActive = true;
      if (showDesktopAnchor) {
        hoverPin.classList.add("is-active");
      }
      callout.classList.add("is-active");
      callout.setAttribute("aria-hidden", "false");
    } else if (showDesktopAnchor && !hoverPin.classList.contains("is-active")) {
      hoverPin.classList.add("is-active");
    }
  } else if (
    lastCalloutActive &&
    (!calloutHovered || t.hovered.component === null)
  ) {
    calloutHovered = false;
    calloutPinnedId = null;
    hideComponentCalloutElement();
  } else if (callout.hidden || viewportW <= 960 || window.innerWidth <= 960) {
    hideHoverAnchorDot();
  }
};

// ============================================================================
// Lenis Scroll Subscription & Chapter / Sub-Stage Navigation
// ============================================================================
const unsubscribeLenis = lenis.onScroll((_rawProgress, scrollY, velocity) => {
  if (isDisposed) return;
  const progress = getStageProgressFromScrollY(scrollY);

  if (!deferredBootDone && progress >= 0.04) {
    ensureDeferredBootReady();
  }

  // Lazy-trigger secondary 3D rigs, wiring harness & In Action UI modules before the user arrives
  if (progress >= LAZY_PREFETCH_SECONDARY_RIGS_PROGRESS) {
    ensureSecondaryRigs();
  }
  if (progress >= LAZY_PREFETCH_WIRING_HARNESS_PROGRESS) {
    ensureWiringHarness(progress >= 0.23);
    void ensureSignalTelemetry();
  }
  if (progress >= LAZY_PREFETCH_IN_ACTION_PROGRESS) {
    prefetchInActionModules();
  }

  // Clear any pinned component automatically when scrolling away (Wheel Hover/Click/Scroll fix)
  if (
    !specDrawer.isOpen() &&
    performance.now() >= programmaticPinJumpUntil &&
    (pinnedChipId !== null ||
      calloutPinnedId !== null ||
      calloutHovered ||
      partChipHoveredId !== null ||
      whyPillarHoveredComponentId !== null) &&
    (pinnedAtScrollProgress === null ||
      Math.abs(progress - pinnedAtScrollProgress) >= SCROLL_PIN_CLEAR_DELTA)
  ) {
    clearComponentSelection();
  } else if (
    dismissedAtScrollProgress !== null &&
    Math.abs(progress - dismissedAtScrollProgress) >= 0.004
  ) {
    // User scrolled away after X/Escape/drawer dismiss (scrollbar, trackpad, keyboard, or wheel):
    // immediately lift cooldown so hovering any of the other 14 parts works with zero lag.
    calloutDismissCooldownUntil = 0;
    dismissedComponentId = null;
    dismissedAtScrollProgress = null;
  }

  if (experience) {
    experience.setScrollProgress(progress);
    experience.setScrollVelocity(velocity);
  } else {
    syncOverlaysWithout3D(progress);
  }
});

const syncScroll = () => {
  const progress = getStageProgress();
  if (progress >= LAZY_PREFETCH_SECONDARY_RIGS_PROGRESS) {
    ensureSecondaryRigs();
  }
  if (progress >= LAZY_PREFETCH_WIRING_HARNESS_PROGRESS) {
    ensureWiringHarness(progress >= 0.23);
    void ensureSignalTelemetry();
  }
  if (progress >= LAZY_PREFETCH_IN_ACTION_PROGRESS) {
    prefetchInActionModules();
  }
  if (experience) {
    experience.setScrollProgress(progress);
  } else {
    syncOverlaysWithout3D(progress);
  }
};

const scrollToChapter = (
  chapter: ScrollChapter,
  options?: {
    instant?: boolean;
    openConsole?: boolean;
    actionMode?: ActionMode;
    duration?: number;
  },
) => {
  if (chapter !== "meet-pyro") {
    ensureDeferredBootReady();
  }
  const ratio = CHAPTER_SCROLL_TARGETS[chapter];
  const requestedActionMode = options?.actionMode;

  if (!tourActive) {
    programmaticPinJumpUntil = 0;
    if (
      pinnedChipId !== null ||
      calloutPinnedId !== null ||
      calloutHovered ||
      partChipHoveredId !== null ||
      lastCalloutActive ||
      lastComponentId !== null ||
      recentHoveredId !== null ||
      whyPillarHoveredComponentId !== null
    ) {
      clearHoverLock();
    }
    resetCameraOrbitOnNavigation();
  }

  if (chapter === "what-is-pyro") {
    ensureSecondaryRigs();
    ensureWiringHarness(false);
  }
  if (chapter === "how-built" || chapter === "in-action") {
    ensureSecondaryRigs();
    if (chapter === "how-built") {
      ensureWiringHarness(true);
      void ensureSignalTelemetry();
    }
  }
  if (chapter === "in-action") {
    prefetchInActionModules();
    const modeToUse: ActionMode = requestedActionMode ?? "3d";
    if (lastChapter === "in-action") {
      setActionMode(modeToUse);
    } else {
      pendingActionModeOnEnter = modeToUse;
      activeActionMode = modeToUse;
      syncActionModeButtonsUI();
    }
  } else {
    pendingActionModeOnEnter = null;
  }

  const effectiveMode = chapter === "in-action" ? (requestedActionMode ?? "3d") : "3d";
  const shouldOpenConsole =
    options?.openConsole ?? (chapter === "in-action" && effectiveMode === "3d");

  if (shouldOpenConsole) {
    commandDismissedInAction = false;
    if (chapter === "in-action") {
      inActionImmediateConsole = true;
      inActionPhoneBeatReady = true;
      cancelInActionPhoneDelay();
      // Do NOT open #command-panel prematurely while animated scroll is still outside in-action;
      // syncChapterOverlays opens it cleanly the moment Lenis arrives at in-action (0.62+).
      commandDrawerPinned = false;
      autoReleasePinInAction = false;
      if (lastChapter === "in-action" || options?.instant === true) {
        if (options?.instant === true && commandPanel) {
          commandPanelNoTransitionTicks = 0;
          commandPanel.classList.add("no-transition");
        }
        applyCommandPanelState(true);
        if (options?.instant === true && commandPanel) {
          void commandPanel.offsetHeight;
          scheduleDeferredLayoutSync(LAYOUT_SYNC_CMD_NO_TRANSITION);
        }
      } else {
        applyCommandPanelState(false);
      }
    } else {
      commandDrawerPinned = true;
      autoReleasePinInAction = false;
      applyCommandPanelState(true);
    }
  } else {
    inActionImmediateConsole = false;
    commandDrawerPinned = false;
    autoReleasePinInAction = false;
    applyCommandPanelState(false);
  }

  pendingHashTarget = chapter;
  syncUrlHash(chapter);

  scrollToRatio(ratio, {
    immediate: options?.instant === true,
    duration: options?.duration ?? NAV_SCROLL_DURATION_SEC,
  });
};

const scrollToBuildStage = (
  stage: BuildSubStage,
  options?: { instant?: boolean; duration?: number },
) => {
  ensureDeferredBootReady();
  ensureSecondaryRigs();
  ensureWiringHarness(true);
  void ensureSignalTelemetry();
  clearManualExplodeOverride();
  if (!specDrawer.isOpen() && performance.now() >= programmaticPinJumpUntil) {
    clearHoverLock();
  }
  commandDrawerPinned = false;
  autoReleasePinInAction = false;
  applyCommandPanelState(false);
  pendingHashTarget = "how-built";
  syncUrlHash("how-built");

  const ratio = BUILD_STAGE_SCROLL_TARGETS[stage];
  scrollToRatio(ratio, {
    immediate: options?.instant === true,
    duration: options?.duration ?? NAV_SCROLL_DURATION_SEC,
  });
};

const wireBuildStepperListeners = () => {
  for (const item of ensureBuildStepperButtons()) {
    item.el.addEventListener(
      "click",
      () => {
        stopGuidedTour();
        programmaticPinJumpUntil = 0;
        scrollToBuildStage(item.stage);
      },
      { signal },
    );
  }
};

const scrollToActionPhase = (
  phase: ActionChoreographyPhase,
  options?: { instant?: boolean; duration?: number },
) => {
  ensureDeferredBootReady();
  ensureSecondaryRigs();
  prefetchInActionModules();
  clearManualExplodeOverride();
  deployScrubActive = false;
  lastScrubFirePhase = null;
  experience?.setDeployScrub(null);
  if (phase === "approach" || phase === "fire") {
    stopPostDeployCooling();
  }
  if (!specDrawer.isOpen() && performance.now() >= programmaticPinJumpUntil) {
    clearHoverLock();
  }
  if (activeActionMode !== "3d") {
    setActionMode("3d", { fromUser: true });
  }
  pendingHashTarget = "in-action";
  syncUrlHash("in-action");

  const ratio = ACTION_PHASE_SCROLL_TARGETS[phase];
  scrollToRatio(ratio, {
    immediate: options?.instant === true,
    duration: options?.duration ?? NAV_SCROLL_DURATION_SEC,
  });
};

const wireActionPhaseStepperListeners = () => {
  for (const item of ensureActionPhaseButtons()) {
    if (wiredActionPhaseButtons.has(item.el)) continue;
    wiredActionPhaseButtons.add(item.el);
    item.el.addEventListener(
      "click",
      () => {
        stopGuidedTour();
        programmaticPinJumpUntil = 0;
        scrollToActionPhase(item.phase);
      },
      { signal },
    );
  }
};
// ============================================================================
// Lazy-Loaded Guided Tour Controller (Loaded Dynamically Only If Started)
// ============================================================================
const ensureGuidedTour = (): Promise<GuidedTourController | null> => {
  if (!import.meta.env.DEV || isDisposed) return Promise.resolve(null);
  if (guidedTour) return Promise.resolve(guidedTour);
  if (guidedTourPromise) return guidedTourPromise;

  guidedTourPromise = import("./chapters/guidedTour")
    .then(({ createGuidedTourController }) => {
      if (isDisposed) return null;
      guidedTour = createGuidedTourController({
        tourBanner,
        tourStepLabel,
        tourProgressFill,
        btnGuidedTour: null,
        btnTourPause,
        chapterScrollTargets: CHAPTER_SCROLL_TARGETS,
        buildStageScrollTargets: BUILD_STAGE_SCROLL_TARGETS,
        isDisposed: () => isDisposed,
        onBeforeStart: () => {
          closeSpecDrawer();
          closeMediaModal();
          closeShortcutsModal();
          applyPartRailExpanded(false);
          clearComponentSelection();
          clearManualExplodeOverride();
          setRoverPovActive(false);
          prefetchInActionModules();
          ensureSecondaryRigs();
        },
        onStopScrollSnap: () => {
          if (!isDisposed && !lenisLocked) {
            lenis.scrollTo(Math.round(lenis.getScrollY()), {
              immediate: true,
            });
          }
        },
        onTourVisibilityChange: (active) => {
          tourActive = active;
          cachedTourBannerRect = active ? measureSafeRect(tourBanner) : null;
          if (active) {
            scheduleDeferredLayoutSync(LAYOUT_SYNC_TOUR);
          }
        },
        scrollToRatio,
        setPendingHash: (chapter) => {
          pendingHashTarget = chapter;
          syncUrlHash(chapter);
        },
        setXRayEnabled,
        setSignalFlowEnabled,
        setPinnedComponent,
        focusComponentAngle: (id) => experience?.focusComponentAngle(id),
        resetView: () => experience?.resetView(),
        replayIntro: () => experience?.replayIntro(),
        setRoverPovActive,
        closeCommandPanelForTour: () => {
          commandDrawerPinned = false;
          autoReleasePinInAction = false;
          commandDismissedInAction = false;
          applyCommandPanelState(false);
        },
        setPendingActionMode: (mode) => {
          pendingActionModeOnEnter = mode;
          if (mode) {
            activeActionMode = mode;
            syncActionModeButtonsUI();
          }
        },
        setActionMode: (mode) => setActionMode(mode),
        getActionMode: () => activeActionMode,
        setVisionMode,
        getVisionMode: () => activeVisionMode,
        syncVisionScenarioToSystems,
        getActiveScenario: () => activeScenario,
        getPhoneState: () => phoneConsole.getState(),
        sendPhoneQuery: (text) => phoneConsole.sendQuery(text),
        setPhoneZone: (zoneId) => phoneConsole.setZone(zoneId),
        ensureFireReady: () => {
          activeScenario = "fire";
          aiVision.setScenario("fire");
          experience?.setScenario("fire");
          const preState = phoneConsole.getState();
          if (
            preState.manualStop ||
            !preState.fireActive ||
            !preState.blanketLoaded
          ) {
            experience?.setFireActiveSync(true);
            phoneConsole.syncExternalFireToggle(true);
            const synced = phoneConsole.getState();
            aiVision.setZone(synced.fireZone, synced.zoneId);
            aiVision.setFireState(
              synced.fireActive,
              synced.confidence,
              synced.standoffCm,
              synced.inferenceMs,
              false,
            );
          }
        },
      });
      return guidedTour;
    })
    .catch(() => {
      guidedTourPromise = null;
      return null;
    });
  return guidedTourPromise;
};

function stopGuidedTour(): void {
  if (!import.meta.env.DEV || !tourActive) return;
  guidedTour?.stop();
  tourActive = false;
}

const startGuidedTour = () => {
  if (!import.meta.env.DEV) return;
  void ensureGuidedTour().then((ctrl) => {
    if (!isDisposed) ctrl?.start();
  });
};

const toggleTourPause = () => {
  if (!import.meta.env.DEV) return;
  guidedTour?.togglePause();
};

const advanceTourStep = () => {
  if (!import.meta.env.DEV) return;
  guidedTour?.advanceStep();
};

const wireGuidedTourListeners = () => {
  if (!import.meta.env.DEV) return;
  btnTourPause?.addEventListener("click", () => toggleTourPause(), { signal });
  btnTourNext?.addEventListener("click", () => advanceTourStep(), { signal });
  btnStopTour?.addEventListener("click", () => stopGuidedTour(), { signal });
};

// ============================================================================
// Chapter 5 Pillar 3D Hover Coupling
// ============================================================================
function previewExperienceComponentAngle(
  exp: ExtendedPyroBotExperience | null,
  componentId: string | null,
): boolean {
  if (!exp) return false;
  if (typeof exp.previewComponentAngle === "function") {
    return Boolean(exp.previewComponentAngle(componentId));
  }
  if (componentId) {
    exp.focusComponentAngle(componentId);
    return true;
  }
  return false;
}

const wireWhyPillarHoverCoupling = () => {
  const pillarsContainer = getEl<HTMLElement>("why-pillars");
  const pillars = Array.from(
    document.querySelectorAll<HTMLElement>("#why-pillars .why-pillar, .why-pillar"),
  );
  const seen = new Set<HTMLElement>();
  let index = 0;

  const activatePillarPreview = (
    pillarEl: HTMLElement,
    partId: string,
    pointerType?: string,
  ) => {
    if (
      isTouchOrMobileInteraction(pointerType) ||
      lastChapter !== "why-pyro" ||
      lastShowWhy !== true ||
      lastCommandOpen === true ||
      tourActive ||
      specDrawer.isOpen() ||
      isMediaModalOpen() ||
      isShortcutsModalOpen()
    ) {
      return;
    }
    whyPillarHoveredComponentId = partId;
    for (const el of whyPillarElements) {
      if (el !== pillarEl) {
        el.classList.remove("is-hovered");
      }
    }
    pillarEl.classList.add("is-hovered");
    syncEffectiveFocus();
    if (!pinnedChipId) {
      whyPillarDroveFocus = Boolean(
        previewExperienceComponentAngle(experience, partId),
      );
    }
  };

  const togglePillarInspect = (componentId: string) => {
    stopGuidedTour();
    if (!experience || !webglAvailable) {
      openSpecDrawer(componentId);
      return;
    }
    if (lastChapter !== "why-pyro") {
      openSpecDrawer(componentId);
      return;
    }
    if (pinnedChipId === componentId) {
      clearComponentSelection({ resetViewIfWhy: true });
    } else {
      whyPillarHoveredComponentId = componentId;
      whyPillarDroveFocus = false;
      setPinnedComponent(componentId);
      experience.focusComponentAngle(componentId);
    }
  };

  const releasePillarGroupFocus = () => {
    if (whyPillarHoveredComponentId !== null) {
      whyPillarHoveredComponentId = null;
    }
    syncEffectiveFocus();
    if (
      whyPillarDroveFocus &&
      lastChapter === "why-pyro" &&
      !pinnedChipId &&
      !calloutPinnedId &&
      !tourActive
    ) {
      whyPillarDroveFocus = false;
      previewExperienceComponentAngle(experience, null);
    }
  };

  for (const pillarEl of pillars) {
    if (seen.has(pillarEl)) continue;
    seen.add(pillarEl);

    const pillarId = pillarEl.dataset.pillarId;
    const componentId =
      pillarEl.dataset.componentId ??
      (pillarId ? WHY_PILLAR_COMPONENT_MAP[pillarId] : undefined) ??
      WHY_PILLAR_COMPONENT_ORDER[index];
    index++;
    if (!componentId) continue;

    pillarEl.dataset.componentId = componentId;
    if (!pillarEl.hasAttribute("tabindex")) {
      pillarEl.tabIndex = 0;
    }
    pillarEl.setAttribute("role", "button");
    pillarEl.setAttribute("aria-pressed", "false");
    whyPillarElements.push(pillarEl);

    pillarEl.addEventListener(
      "pointerenter",
      (e) => {
        if (isTouchOrMobileInteraction(e.pointerType)) return;
        activatePillarPreview(pillarEl, componentId, e.pointerType);
      },
      { signal },
    );

    pillarEl.addEventListener(
      "pointerleave",
      () => {
        pillarEl.classList.remove("is-hovered");
        if (whyPillarHoveredComponentId === componentId) {
          whyPillarHoveredComponentId = null;
          syncEffectiveFocus();
        }
      },
      { signal },
    );

    pillarEl.addEventListener(
      "focus",
      () => {
        if (isTouchOrMobileInteraction() || !pillarEl.matches(":focus-visible")) {
          return;
        }
        activatePillarPreview(pillarEl, componentId);
      },
      { signal },
    );

    pillarEl.addEventListener(
      "blur",
      (e) => {
        pillarEl.classList.remove("is-hovered");
        if (whyPillarHoveredComponentId === componentId) {
          whyPillarHoveredComponentId = null;
          syncEffectiveFocus();
        }
        const nextFocused = e.relatedTarget as Node | null;
        const staysInPillars = Boolean(
          nextFocused && pillarsContainer?.contains(nextFocused),
        );
        if (!staysInPillars) {
          releasePillarGroupFocus();
        }
      },
      { signal },
    );

    pillarEl.addEventListener(
      "click",
      () => togglePillarInspect(componentId),
      { signal },
    );

    pillarEl.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
        e.preventDefault();
        togglePillarInspect(componentId);
      },
      { signal },
    );
  }

  pillarsContainer?.addEventListener(
    "pointerleave",
    () => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        pillarsContainer.contains(active) &&
        active.matches(":focus-visible")
      ) {
        return;
      }
      releasePillarGroupFocus();
    },
    { signal },
  );
};

// Deferred after first Hero paint via ensureDeferredBootReady()

// ============================================================================
// Lazy-Loaded Media & Keyboard Shortcuts Modals (Loaded Only on First Open)
// ============================================================================
let siteModalsCtrl: SiteModalsController | null = null;
let siteModalsPromise: Promise<SiteModalsController | null> | null = null;

const ensureSiteModals = (): Promise<SiteModalsController | null> => {
  if (isDisposed) return Promise.resolve(null);
  if (siteModalsCtrl) return Promise.resolve(siteModalsCtrl);
  if (siteModalsPromise) return siteModalsPromise;

  siteModalsPromise = import("./chapters/siteModals")
    .then(({ createSiteModalsController }) => {
      if (isDisposed) {
        siteModalsPromise = null;
        return null;
      }
      const ctrl = createSiteModalsController({
        signal,
        mediaModal,
        mediaModalClose,
        btnMediaPreview3d,
        mediaVideo,
        mediaVideoSource,
        mediaVideoFallback,
        mediaVideoUrl: MEDIA_ASSETS.actionVideo,
        shortcutsModal,
        shortcutsClose,
        onBeforeOpen: () => {
          stopGuidedTour();
          uiChrome?.closeAllMenus();
          closeSpecDrawer();
          clearComponentSelection();
          if (actionFilmVideo && !actionFilmVideo.paused) {
            actionFilmVideo.pause();
          }
        },
        onVisibilityChange: () => syncModalOverlayState(),
        onInspectPart: (partId) => {
          stopGuidedTour();
          programmaticPinJumpUntil = performance.now() + 1450;
          scrollToBuildStage("disassemble");
          setPinnedComponent(partId);
          experience?.focusComponentAngle(partId);
        },
        onPreview3d: () => {
          scrollToChapter("in-action", { openConsole: true, actionMode: "3d" });
          const current = phoneConsole.getState();
          if (current.manualStop || !current.fireActive || !current.blanketLoaded) {
            phoneConsole.sendQuery("Simulate a pan fire");
          }
        },
      });
      siteModalsCtrl = ctrl;
      return ctrl;
    })
    .catch(() => {
      siteModalsPromise = null;
      return null;
    });
  return siteModalsPromise;
};

function openMediaModal(trigger?: HTMLElement | null): void {
  if (!mediaModal) return;
  ensureDeferredBootReady();
  if (siteModalsCtrl) {
    siteModalsCtrl.openMedia(trigger);
    return;
  }
  void ensureSiteModals().then((ctrl) => {
    if (!isDisposed) ctrl?.openMedia(trigger);
  });
}

function closeMediaModal(): void {
  siteModalsCtrl?.closeMedia();
}

function openShortcutsModal(trigger?: HTMLElement | null): void {
  if (!shortcutsModal) return;
  ensureDeferredBootReady();
  if (siteModalsCtrl) {
    siteModalsCtrl.openShortcuts(trigger);
    return;
  }
  void ensureSiteModals().then((ctrl) => {
    if (!isDisposed) ctrl?.openShortcuts(trigger);
  });
}

function closeShortcutsModal(): void {
  siteModalsCtrl?.closeShortcuts();
}

// ============================================================================
// Skip-to-Content Link, Chapter Nav, CTAs, Command Drawer & Reset
// ============================================================================
skipLink?.addEventListener(
  "click",
  (e) => {
    e.preventDefault();
    stopGuidedTour();
    closeMediaModal();
    closeShortcutsModal();
    closeSpecDrawer();
    scrollToChapter("meet-pyro", { instant: true, openConsole: false });
    applyHeroState(false);
    meetPyroAnchor?.focus({ preventScroll: true });
  },
  { signal },
);

for (const pill of navPills) {
  pill.el.addEventListener(
    "click",
    () => {
      stopGuidedTour();
      const attrChapter = pill.el.dataset.chapter;
      const target = isValidChapter(attrChapter) ? attrChapter : pill.chapter;
      scrollToChapter(target);
    },
    { signal },
  );
}

brandReset?.addEventListener(
  "click",
  (e) => {
    e.preventDefault();
    stopGuidedTour();
    scrollToChapter("meet-pyro");
  },
  { signal },
);

btnExploreHardware?.addEventListener(
  "click",
  () => {
    stopGuidedTour();
    const attrChapter = btnExploreHardware.dataset.chapter;
    if (attrChapter === "in-action") {
      openTalkToPyroAndFocus();
      return;
    }
    scrollToChapter(isValidChapter(attrChapter) ? attrChapter : "what-is-pyro");
  },
  { signal },
);

const openTalkToPyroAndFocus = () => {
  ensureDeferredBootReady();
  prefetchKitchenIbl();
  stopGuidedTour();
  uiChrome?.closeAllMenus();
  closeSpecDrawer();
  closeMediaModal();
  closeShortcutsModal();
  clearManualExplodeOverride();
  if (
    pinnedChipId !== null ||
    calloutPinnedId !== null ||
    calloutHovered ||
    partChipHoveredId !== null ||
    lastCalloutActive ||
    lastComponentId !== null ||
    recentHoveredId !== null ||
    whyPillarHoveredComponentId !== null
  ) {
    clearHoverLock();
  }
  pendingFocusCommandInput = !isTouchOrMobileInteraction();
  scrollToChapter("in-action", { openConsole: true, actionMode: "3d" });
  if (lastChapter === "in-action" && lastCommandOpen === true && pendingFocusCommandInput) {
    pendingFocusCommandInput = false;
    cancelCommandFocusTimer();
    commandFocusTimerId = window.setTimeout(() => {
      commandFocusTimerId = null;
      if (!isDisposed && lastCommandOpen === true && !isTouchOrMobileInteraction()) {
        cmdInput?.focus({ preventScroll: true });
      }
    }, 220);
  }
};

const closeCommandPanel = (restoreFocus = true) => {
  stopGuidedTour();
  cancelInActionPhoneDelay();
  cancelCommandFocusTimer();
  pendingFocusCommandInput = false;
  inActionImmediateConsole = false;
  commandDrawerPinned = false;
  autoReleasePinInAction = false;
  if (inActionChapter || lastChapter === "in-action") {
    commandDismissedInAction = true;
  }
  applyCommandPanelState(false);
  if (restoreFocus && btnToggleCommand?.isConnected) {
    btnToggleCommand.focus({ preventScroll: true });
  }
};

btnToggleCommand?.addEventListener(
  "click",
  () => {
    ensureDeferredBootReady();
    stopGuidedTour();
    uiChrome?.closeAllMenus();

    const showingHide =
      lastCommandOpen === true &&
      (lastChapter !== "in-action" || activeActionMode === "3d");
    if (showingHide) {
      closeCommandPanel(false);
      return;
    }

    closeSpecDrawer();
    closeMediaModal();
    closeShortcutsModal();

    if (lastChapter === "in-action") {
      prefetchKitchenIbl();
      if (
        pinnedChipId !== null ||
        calloutPinnedId !== null ||
        calloutHovered ||
        partChipHoveredId !== null ||
        lastCalloutActive ||
        lastComponentId !== null ||
        recentHoveredId !== null ||
        whyPillarHoveredComponentId !== null
      ) {
        clearHoverLock();
      }
      cancelInActionPhoneDelay();
      pendingFocusCommandInput = !isTouchOrMobileInteraction();

      if (activeActionMode !== "3d") {
        // In Chapter 4 on AI action film or AI vision lens: switch smoothly back to
        // Live 3D kitchen AND open the phone console so the button always matches its label.
        commandDrawerPinned = false;
        autoReleasePinInAction = false;
        inActionImmediateConsole = false;
        setActionMode("3d", { fromUser: true });
      } else {
        // In Chapter 4 Live 3D kitchen with console closed: open the console immediately.
        commandDrawerPinned = false;
        autoReleasePinInAction = false;
        commandDismissedInAction = false;
        inActionPhoneBeatReady = true;
        inActionImmediateConsole = false;
        void phoneConsole.ensureLoaded();
        applyCommandPanelState(true);
        motionBridge?.refreshStageVisibility();
      }

      if (window.innerWidth <= 960 && window.innerHeight > 520) {
        applyMobileSheetExpanded(true);
      }
      return;
    }

    // All other chapters (Meet Pyro, What is Pyro, How It's Built, Why Pyro, or footer):
    // scroll smoothly to In Action and open the Live 3D kitchen demo + phone console.
    openTalkToPyroAndFocus();
  },
  { signal },
);

const wireBelowFoldListeners = () => {
  if (belowFoldListenersWired || isDisposed) return;
  belowFoldListenersWired = true;

  btnToggleAudio?.addEventListener("click", toggleAudioFoley, { signal });
  syncAudioButtonUI();

  for (const dot of ensureChapterDots()) {
    dot.el.addEventListener(
      "click",
      () => {
        stopGuidedTour();
        scrollToChapter(dot.chapter);
      },
      { signal },
    );
  }
  syncChapterDotsActiveState(lastChapter ?? "meet-pyro");

  wireActionAndPresetListeners();
  wireActionPhaseStepperListeners();
  wireCameraPresetListeners();
  wireChapter3HardwareListeners();
  wireBuildStepperListeners();
  wireGuidedTourListeners();

  btnOpenSpecs?.addEventListener("click", () => openSpecDrawer(), { signal });
  btnOpenSpecs2?.addEventListener("click", () => openSpecDrawer(), { signal });
  btnOpenMedia?.addEventListener("click", () => openMediaModal(btnOpenMedia), {
    signal,
  });
  btnOpenShortcuts?.addEventListener(
    "click",
    () => {
      if (isShortcutsModalOpen()) {
        closeShortcutsModal();
      } else {
        openShortcutsModal(btnOpenShortcuts);
      }
    },
    { signal },
  );

  btnJumpBuild?.addEventListener(
    "click",
    () => {
      stopGuidedTour();
      const attrChapter = btnJumpBuild.dataset.chapter;
      scrollToChapter(isValidChapter(attrChapter) ? attrChapter : "how-built");
    },
    { signal },
  );

  commandClose?.addEventListener(
    "click",
    (e) => closeCommandPanel(e.detail === 0),
    { signal },
  );

  btnMobileSheetToggle?.addEventListener(
    "click",
    () => {
      applyMobileSheetExpanded(!mobileSheetExpanded);
    },
    { signal },
  );

  if (import.meta.env.DEV) {
    const deployActionsDelegateRoot: EventTarget =
      commandPanel ?? stageSticky ?? document;
    deployActionsDelegateRoot.addEventListener(
      "click",
      (e) => {
        const target = e.target as HTMLElement | null;
        if (
          target?.closest(
            "#deploy-scrubber-bar [data-mobile-reset], #deploy-replay-bar [data-mobile-reset], #deploy-scrubber-bar [data-mobile-reignite], #deploy-replay-bar [data-mobile-reignite]",
          )
        ) {
          stopGuidedTour();
        }
      },
      { signal },
    );
  }

  btnResetView?.addEventListener(
    "click",
    () => {
      whyPillarDroveFocus = false;
      if (
        pinnedChipId !== null ||
        calloutPinnedId !== null ||
        calloutHovered ||
        partChipHoveredId !== null ||
        whyPillarHoveredComponentId !== null
      ) {
        clearComponentSelection({ resetViewIfWhy: lastChapter === "why-pyro" });
      }
      resetCameraOrbitOnNavigation();
    },
    { signal },
  );
};

const EARLY_BOOT_DELEGATE_SELECTOR = [
  "#btn-nav-more",
  "#btn-toggle-audio",
  "#btn-mobile-nav-toggle",
  "#btn-mobile-menu",
  "[data-nav-more-toggle]",
  "[data-mobile-nav-toggle]",
  "#btn-view-menu",
  "[data-view-menu-toggle]",
  "#btn-open-specs",
  "#btn-open-specs-why",
  "#btn-open-media",
  "#btn-open-shortcuts",
  "#btn-jump-build",
  "#btn-reset-view",
  "#command-close",
  "#btn-mobile-sheet-toggle",
  "#chapter-dots",
  "#build-stage",
  "#action-stage",
  "#action-phase-stepper",
  "#why-stage",
  "#what-stage",
  "#camera-preset-bar",
  "#command-panel",
  "#build-log",
  'a[href^="#"]',
].join(", ");

let earlyBootDelegateAc: AbortController | null = null;

const teardownEarlyBootDelegation = () => {
  if (earlyBootDelegateAc) {
    earlyBootDelegateAc.abort();
    earlyBootDelegateAc = null;
  }
};

const ensureUIChromeReady = () => {
  if (uiChrome || isDisposed) return;
  uiChrome = initUIChrome({
    signal,
    canvasMount: mount,
    shortcutsModal,
    prefersReducedMotion: () => Boolean(prefersReducedMotionQuery?.matches),
    onNavigateChapter: (chapter) => {
      stopGuidedTour();
      scrollToChapter(chapter);
    },
    onOpenKitchenDemo: openTalkToPyroAndFocus,
    onMobileNavStateChange: () => {
      syncModalOverlayState();
    },
  });
};

const attachEarlyBootDelegation = () => {
  if (deferredBootDone || isDisposed || earlyBootDelegateAc) return;
  const ac = new AbortController();
  earlyBootDelegateAc = ac;
  const onEarlyInteract = (e: Event) => {
    if (deferredBootDone || isDisposed) {
      teardownEarlyBootDelegation();
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest(EARLY_BOOT_DELEGATE_SELECTOR)) {
      ensureDeferredBootReady();
    }
  };
  document.addEventListener("pointerdown", onEarlyInteract, {
    capture: true,
    passive: true,
    signal: ac.signal,
  });
  document.addEventListener("click", onEarlyInteract, {
    capture: true,
    signal: ac.signal,
  });
  document.addEventListener(
    "input",
    (e) => {
      if (deferredBootDone || isDisposed) {
        teardownEarlyBootDelegation();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest("#hw-explode-scrubber")) {
        ensureDeferredBootReady();
      }
    },
    { capture: true, signal: ac.signal },
  );
  document.addEventListener(
    "keydown",
    () => {
      ensureDeferredBootReady();
    },
    { capture: true, once: true, signal: ac.signal },
  );
};

const cancelDeferredBootSchedule = () => {
  deferredBootScheduled = false;
  if (deferredBootRafId !== null) {
    window.cancelAnimationFrame(deferredBootRafId);
    deferredBootRafId = null;
  }
  if (deferredBootIdleId !== null && typeof window.cancelIdleCallback === "function") {
    window.cancelIdleCallback(deferredBootIdleId);
    deferredBootIdleId = null;
  }
  if (deferredBootTimerId !== null) {
    window.clearTimeout(deferredBootTimerId);
    deferredBootTimerId = null;
  }
  if (deferredBootFallbackTimerId !== null) {
    window.clearTimeout(deferredBootFallbackTimerId);
    deferredBootFallbackTimerId = null;
  }
};

/**
 * Slice 1 (post-first-frame idle micro-slice): layout metrics, UI chrome & #build-log
 * observers, below-the-fold listeners (modal triggers, foley audio toggle, guided tour
 * controls), and header/drawer observers.
 */
const runDeferredBootSlice1 = () => {
  if (deferredSlice1Done || isDisposed) return;
  deferredSlice1Done = true;
  ensureLayoutMetricsReady();
  ensureUIChromeReady();
  wireBelowFoldListeners();
  ensureHudTopObserver();
  ensureSpecDrawerObserver();
};

/**
 * Slice 2 (post-first-frame idle micro-slice): below-the-fold DOM copy/links, Why Pyro
 * pillar coupling, 14-chip part rail, and non-hero telemetry/UI state sync.
 */
const runDeferredBootSlice2 = () => {
  if (deferredSlice2Done || isDisposed) return;
  deferredSlice2Done = true;
  deferredBootDone = true;
  cancelDeferredBootSchedule();
  teardownEarlyBootDelegation();

  hydrateProductLinks();
  hydrateStoryFromData();
  hydrateLivePhoneClock();
  seedInitialAIVisionState();
  if (!whyPillarsWired) {
    whyPillarsWired = true;
    wireWhyPillarHoverCoupling();
  }
  ensurePartRailPopulated();

  syncChapterDotsActiveState(lastChapter ?? "meet-pyro");
  syncRoverPovButtonUI();
  syncActionModeButtonsUI();
  syncActionPhaseStepperUI(lastActionPhase ?? "approach");
  syncCameraPresetUI(activeCameraPreset);
  syncBuildStepperButtonsUI(lastBuildStage ?? "assembled");
  syncExplodeScrubberUI(lastScrubberInt >= 0 ? lastScrubberInt : 0, true);
  syncViewMenuActiveCount();
};

/**
 * Slice 3 (low-priority idle micro-slice): non-critical desktop-only luxury cursor warm-up
 * after first 3D Hero frame & below-the-fold hydration settle. Foley audio, site modals,
 * and guided tour chunks stay strictly on-demand (zero bytes during initial load).
 */
const runDeferredBootSlice3 = () => {
  if (deferredSlice3Done || isDisposed) return;
  deferredSlice3Done = true;
  primeLuxuryCursorWhenIdle();
};

/**
 * Synchronously completes any pending deferred boot slices on demand whenever the user
 * clicks, scrolls past the hero, presses a key, or deep-links before idle slices finish.
 */
const ensureDeferredBootReady = () => {
  if (deferredBootDone || isDisposed) return;
  cancelDeferredBootSchedule();
  teardownEarlyBootDelegation();
  runDeferredBootSlice1();
  runDeferredBootSlice2();
  if (!deferredSlice3Done) {
    scheduleBootTask(() => {
      runDeferredBootSlice3();
    }, 900);
  }
};

const scheduleBootTask = (task: () => void, idleTimeoutMs: number) => {
  if (isDisposed) return;
  if (typeof window.requestIdleCallback === "function") {
    deferredBootIdleId = window.requestIdleCallback(
      () => {
        deferredBootIdleId = null;
        task();
      },
      { timeout: idleTimeoutMs },
    );
  } else {
    deferredBootTimerId = window.setTimeout(() => {
      deferredBootTimerId = null;
      task();
    }, 0);
  }
};

const scheduleDeferredBoot = () => {
  if (deferredBootDone || deferredBootScheduled || isDisposed) return;
  deferredBootScheduled = true;
  if (deferredBootFallbackTimerId !== null) {
    window.clearTimeout(deferredBootFallbackTimerId);
    deferredBootFallbackTimerId = null;
  }
  const runFirstSlice = () => {
    deferredBootRafId = null;
    if (deferredBootDone || isDisposed) return;
    scheduleBootTask(() => {
      if (deferredBootDone || isDisposed) return;
      runDeferredBootSlice1();
      if (deferredBootDone || isDisposed) return;
      // Yield back to the main thread before Slice 2 so no boot slice impacts TBT
      scheduleBootTask(() => {
        runDeferredBootSlice2();
        if (isDisposed || deferredSlice3Done) return;
        scheduleBootTask(() => {
          runDeferredBootSlice3();
        }, 900);
      }, 420);
    }, 240);
  };
  deferredBootRafId = window.requestAnimationFrame(runFirstSlice);
};

const dismissBootLoaderOnFirstFrame = () => {
  if (isDisposed) return;
  firstHeroFrameCommitted = true;
  if (!bootLoaderDismissed) {
    bootLoaderDismissed = true;
    motionBridge?.setBootProgress(100, "Ready");
    motionBridge?.completePreloader();
    markIntroSeenThisSession();
    if (!motionBridge && bootLoader) {
      bootLoader.style.setProperty("--boot-progress", "1");
      bootLoader.classList.add("is-ready");
      bootLoader.setAttribute("aria-valuenow", "100");
      bootLoader.setAttribute("aria-hidden", "true");
    }
  }
  if (!deferredBootDone) {
    scheduleDeferredBoot();
  } else if (!deferredSlice3Done) {
    scheduleBootTask(() => {
      runDeferredBootSlice3();
    }, 900);
  }
};

// ============================================================================
// Global Resize, Hash & User-Interruption Listeners
// ============================================================================
const onUserWheel = (e: WheelEvent) => {
  if (Math.abs(e.deltaY) > 3) {
    // Release any pinned component / hover lock immediately when user scrolls away
    if (
      !specDrawer.isOpen() &&
      !isMediaModalOpen() &&
      !isShortcutsModalOpen() &&
      (pinnedChipId !== null ||
        calloutPinnedId !== null ||
        calloutHovered ||
        partChipHoveredId !== null ||
        lastCalloutActive ||
        lastComponentId !== null ||
        recentHoveredId !== null ||
        whyPillarHoveredComponentId !== null)
    ) {
      programmaticPinJumpUntil = 0;
      clearComponentSelection({ resetViewIfWhy: lastChapter === "why-pyro" });
    } else if (dismissedComponentId !== null || calloutDismissCooldownUntil > 0) {
      // Once the user scrolls away after X-dismissing a part or closing Spec Drawer,
      // immediately release cooldown so hovering any of the other 14 parts works with zero lag.
      calloutDismissCooldownUntil = 0;
      dismissedComponentId = null;
      dismissedAtScrollProgress = null;
    }
  }
  if (Math.abs(e.deltaY) > 12) {
    pendingHashTarget = null;
    if (lastChapter !== "in-action") {
      inActionImmediateConsole = false;
      pendingFocusCommandInput = false;
      pendingActionModeOnEnter = null;
    }
    if (tourActive) {
      stopGuidedTour();
    }
  }
};

let mobileTouchDragStartX: number | null = null;
let mobileTouchDragStartY: number | null = null;
let mobileTouchDragMoved = false;

const onUserTouchStart = (e: TouchEvent) => {
  lastInputPointerType = "touch";
  pendingHashTarget = null;
  if (lastChapter !== "in-action") {
    inActionImmediateConsole = false;
    pendingFocusCommandInput = false;
    pendingActionModeOnEnter = null;
  }
  if (e.touches.length === 1) {
    mobileTouchDragStartX = e.touches[0].clientX;
    mobileTouchDragStartY = e.touches[0].clientY;
    mobileTouchDragMoved = false;
  } else {
    mobileTouchDragStartX = null;
    mobileTouchDragStartY = null;
    mobileTouchDragMoved = false;
  }
  if (!tourActive) return;
  const target = e.target as HTMLElement | null;
  if (target && tourBanner?.contains(target)) {
    return;
  }
  stopGuidedTour();
};

const onUserTouchMove = (e: TouchEvent) => {
  if (
    mobileTouchDragMoved ||
    mobileTouchDragStartX === null ||
    mobileTouchDragStartY === null ||
    e.touches.length !== 1
  ) {
    return;
  }
  const dx = e.touches[0].clientX - mobileTouchDragStartX;
  const dy = e.touches[0].clientY - mobileTouchDragStartY;
  if (Math.hypot(dx, dy) >= 8) {
    mobileTouchDragMoved = true;
    if (
      !specDrawer.isOpen() &&
      (pinnedChipId !== null ||
        calloutPinnedId !== null ||
        calloutHovered ||
        partChipHoveredId !== null ||
        lastCalloutActive ||
        lastComponentId !== null ||
        recentHoveredId !== null ||
        whyPillarHoveredComponentId !== null)
    ) {
      programmaticPinJumpUntil = 0;
      clearHoverLock();
    } else if (dismissedComponentId !== null || calloutDismissCooldownUntil > 0) {
      calloutDismissCooldownUntil = 0;
      dismissedComponentId = null;
      dismissedAtScrollProgress = null;
    }
  }
};

const onUserTouchEnd = () => {
  const didDrag = mobileTouchDragMoved;
  mobileTouchDragStartX = null;
  mobileTouchDragStartY = null;
  mobileTouchDragMoved = false;
  if (
    didDrag &&
    !specDrawer.isOpen() &&
    performance.now() >= programmaticPinJumpUntil
  ) {
    clearHoverLock();
  }
};

window.addEventListener("wheel", onUserWheel, { passive: true, signal });
window.addEventListener("touchstart", onUserTouchStart, {
  passive: true,
  signal,
});
window.addEventListener("touchmove", onUserTouchMove, {
  passive: true,
  signal,
});
window.addEventListener("touchend", onUserTouchEnd, {
  passive: true,
  signal,
});
window.addEventListener("touchcancel", onUserTouchEnd, {
  passive: true,
  signal,
});
window.addEventListener(
  "resize",
  () => {
    syncMobileHudHeight();
    refreshLayoutMetrics();
    calloutDimCache.clear();
    cachedCalloutStubWidth = 0;
    lenis.resize();
    if (!canUseDesktopLuxuryCursor()) {
      disposeLuxuryCursorInstance();
    }
    if (viewportW <= 960) {
      hideHoverAnchorDot();
      if (disassemblyPreviewActive) {
        hideDisassemblyPartPreview();
      }
    }
    syncResetViewVisibility();
    if (lastComponentId && callout && !callout.hidden) {
      measureCalloutDimensions(lastComponentId);
    }
    syncScroll();
  },
  { passive: true, signal },
);

window.addEventListener(
  "hashchange",
  () => {
    const parsed = parseChapterHash(window.location.hash);
    if (parsed && (parsed.chapter !== lastChapter || parsed.actionMode)) {
      stopGuidedTour();
      scrollToChapter(parsed.chapter, { actionMode: parsed.actionMode });
    }
  },
  { signal },
);
// ============================================================================
// Centralized Escape Priority & Global Keyboard Shortcuts
// ============================================================================
window.addEventListener(
  "keydown",
  (e) => {
    // Strict topmost Escape priority:
    // fullscreen -> mobileNav -> mediaModal -> shortcutsModal -> specDrawer -> navMore/viewMenu -> tour -> roverPov -> actionOverlay -> partRail -> commandPanel -> pinnedSignalBus -> pinnedComponent
    if (e.key === "Escape") {
      if (document.fullscreenElement) return;
      if (uiChrome?.isMobileNavOpen()) {
        e.preventDefault();
        uiChrome.closeMobileNav(true);
        return;
      }
      if (isMediaModalOpen()) {
        e.preventDefault();
        closeMediaModal();
        return;
      }
      if (isShortcutsModalOpen()) {
        e.preventDefault();
        closeShortcutsModal();
        return;
      }
      if (specDrawer.isOpen()) {
        e.preventDefault();
        closeSpecDrawer();
        return;
      }
      if (uiChrome?.isNavMoreOpen()) {
        e.preventDefault();
        uiChrome.closeNavMore(true);
        return;
      }
      if (uiChrome?.isViewMenuOpen()) {
        e.preventDefault();
        uiChrome.closeViewMenu(true);
        return;
      }
      if (tourActive) {
        e.preventDefault();
        stopGuidedTour();
        return;
      }
      if (roverPovActive) {
        e.preventDefault();
        setRoverPovActive(false);
        return;
      }
      if (lastChapter === "in-action" && activeActionMode !== "3d") {
        e.preventDefault();
        setActionMode("3d", { fromUser: true });
        return;
      }
      if (partRailExpanded) {
        e.preventDefault();
        applyPartRailExpanded(false);
        return;
      }
      if (lastCommandOpen === true) {
        e.preventDefault();
        closeCommandPanel(true);
        return;
      }
      if (signalTelemetryCtrl?.hasPinnedBus()) {
        e.preventDefault();
        clearHighlightedSignalBus();
        return;
      }
      if (
        lastComponentId !== null ||
        recentHoveredId !== null ||
        pinnedChipId !== null ||
        calloutPinnedId !== null ||
        calloutHovered ||
        partChipHoveredId !== null ||
        lastCalloutActive ||
        whyPillarHoveredComponentId !== null ||
        (callout !== null && !callout.hidden)
      ) {
        e.preventDefault();
        dismissComponentCallout();
        return;
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const activeEl = document.activeElement;
    if (isTextInputElement(activeEl)) return;

    // Keyboard-initiated page scroll immediately releases any pinned part lock
    // (or clears post-dismiss cooldown so hovering all 14 parts works right away).
    if (
      !specDrawer.isOpen() &&
      !isMediaModalOpen() &&
      !isShortcutsModalOpen() &&
      lastShowActionFilm !== true &&
      (e.key === "PageDown" ||
        e.key === "PageUp" ||
        e.key === "Home" ||
        e.key === "End" ||
        (e.key === " " && activeEl === document.body) ||
        ((e.key === "ArrowDown" || e.key === "ArrowUp") && activeEl !== mount))
    ) {
      if (
        pinnedChipId !== null ||
        calloutPinnedId !== null ||
        calloutHovered ||
        partChipHoveredId !== null ||
        lastCalloutActive ||
        whyPillarHoveredComponentId !== null
      ) {
        programmaticPinJumpUntil = 0;
        clearHoverLock({ resetViewIfWhy: lastChapter === "why-pyro" });
      } else if (dismissedComponentId !== null || calloutDismissCooldownUntil > 0) {
        calloutDismissCooldownUntil = 0;
        dismissedComponentId = null;
        dismissedAtScrollProgress = null;
      }
    }

    if (e.key === "?") {
      e.preventDefault();
      if (isShortcutsModalOpen()) {
        closeShortcutsModal();
      } else {
        openShortcutsModal();
      }
      return;
    }

    if (isMediaModalOpen() || isShortcutsModalOpen()) return;

    const lower = e.key.toLowerCase();

    if (lower === "b") {
      e.preventDefault();
      if (specDrawer.isOpen()) {
        closeSpecDrawer();
      } else {
        openSpecDrawer();
      }
      return;
    }

    if (specDrawer.isOpen()) return;

    if (lastShowActionFilm === true) {
      actionFilmPlayer?.handleKeydown(e, activeEl, mount);
      return;
    }

    const chapterNum = Number.parseInt(e.key, 10);
    if (chapterNum >= 1 && chapterNum <= CHAPTER_ORDER.length && e.key.length === 1) {
      e.preventDefault();
      stopGuidedTour();
      scrollToChapter(CHAPTER_ORDER[chapterNum - 1]);
      return;
    }

    switch (lower) {
      case "s":
        e.preventDefault();
        setSensorsEnabled(!sensorsEnabled);
        return;
      case "d":
        e.preventDefault();
        setCadGuidesEnabled(!cadGuidesEnabled);
        return;
      case "f":
        e.preventDefault();
        toggleSignalFlow();
        return;
      case "e":
        e.preventDefault();
        triggerPhysicalEstopToggle();
        return;
      case "[":
      case "]":
        if (ensureCameraPresetButtons().length > 0) {
          e.preventDefault();
          cycleCameraPreset(lower === "[" ? -1 : 1);
        }
        return;
      case "v":
        e.preventDefault();
        stopGuidedTour();
        setRoverPovActive(!roverPovActive);
        return;
      case "r":
        e.preventDefault();
        clearComponentSelection();
        resetCameraOrbitOnNavigation();
        return;
      case "m":
        e.preventDefault();
        if (!e.repeat) toggleAudioFoley();
        return;
      case "x":
        e.preventDefault();
        setXRayEnabled(!xrayEnabled);
        return;
    }

    // Scope 3D camera orbit Arrow keys strictly to #canvas-mount focus
    if (!mount || activeEl !== mount) return;

    const arrowStep: Record<string, readonly [number, number]> = {
      ArrowLeft: [-ORBIT_YAW_STEP, 0],
      ArrowRight: [ORBIT_YAW_STEP, 0],
      ArrowUp: [0, ORBIT_PITCH_STEP],
      ArrowDown: [0, -ORBIT_PITCH_STEP],
    };
    const delta = arrowStep[e.key];
    if (delta) {
      e.preventDefault();
      whyPillarDroveFocus = false;
      genuineUserOrbitActive = true;
      experience?.nudgeOrbit(delta[0], delta[1]);
      syncResetViewVisibility();
    }
  },
  { signal },
);

// ============================================================================
// Single GSAP Ticker & Initial Lightweight Hero Paint State
// ============================================================================
const motionBridgeOptions: ExtendedMotionBridgeOptions = {
  lenis,
  stageEl: stageSticky,
  hudTopEl: hudTop,
  bootLoaderEl: bootLoader,
  scrollCueEl: scrollCue,
  isHeaderLockedOpen: () =>
    Boolean(
      uiChrome?.isNavMoreOpen() ||
        uiChrome?.isMobileNavOpen() ||
        uiChrome?.isViewMenuOpen() ||
        specDrawer.isOpen() ||
        isMediaModalOpen() ||
        isShortcutsModalOpen(),
    ),
  isBlockingOverlayOpen: () =>
    Boolean(
      specDrawer.isOpen() ||
        isMediaModalOpen() ||
        isShortcutsModalOpen() ||
        uiChrome?.isMobileNavOpen() ||
        lastShowActionFilm === true,
    ),
  isUserInspectingPart: () =>
    Boolean(
      lastCalloutActive ||
        pinnedChipId !== null ||
        calloutPinnedId !== null ||
        calloutHovered ||
        partChipHoveredId !== null ||
        performance.now() < calloutDismissCooldownUntil,
    ),
  onClearHoverLock: () => {
    if (!specDrawer.isOpen() && performance.now() >= programmaticPinJumpUntil) {
      clearHoverLock();
    }
  },
  onDisassemblyPartFocus: (componentId: string | null) => {
    motionOwnsDisassemblyPreview = true;
    handleDisassemblyPartFocus(componentId);
  },
  onSequentialPartReveal: (componentId: string | null) => {
    motionOwnsDisassemblyPreview = true;
    handleDisassemblyPartFocus(componentId);
  },
  onPhoneConsoleReveal: () => {
    if (
      !isDisposed &&
      lastChapter === "in-action" &&
      activeActionMode === "3d" &&
      !commandDismissedInAction
    ) {
      cancelInActionPhoneDelay();
      inActionPhoneBeatReady = true;
      applyCommandPanelState(true);
    }
  },
  onHeroDollyStart: () => {
    experience?.replayIntro();
  },
  onTick: (timeSec, stageVisible) => {
    if (isDisposed) return;
    if (pendingLayoutSyncMask !== 0 || commandPanelNoTransitionTicks > 0) {
      flushDeferredLayoutSync();
    }
    const nowMs = timeSec * 1000;
    if (externalRenderLoopActive && stageVisible && experience) {
      experience.renderExternalFrame?.(timeSec);
    }
    stepTickerCooling(timeSec);
    stepTickerParallax(nowMs);
    stepTickerFilmProgress();
  },
  onStageVisibilityChange: (visible) => {
    experience?.setStageVisible?.(visible);
  },
};

motionBridge = createMotionBridge(motionBridgeOptions);
if (isReturningVisitor) {
  motionBridge.completePreloader();
}

const rawInitialHash = window.location.hash.replace(/^#/, "").trim().toLowerCase();
const needsImmediateDeferredBoot =
  Boolean(initialParsedHash) ||
  rawInitialHash === "build-log" ||
  rawInitialHash === "site-footer" ||
  window.scrollY > 40;

// Keep Hero initial boot strictly free of synchronous layout thrash before frame 1:
// measure DOM scroll geometry synchronously only for deep-links or mid-page reloads.
if (needsImmediateDeferredBoot) {
  refreshLayoutMetrics();
} else {
  seedHeroViewportMetrics();
}

hideComponentCalloutElement();
applyResetViewVisibility(false);
applyMobileSheetExpanded(false);
if (import.meta.env.DEV && tourBanner) {
  tourBanner.hidden = true;
  tourBanner.setAttribute("aria-hidden", "true");
}
syncModalOverlayState();

if (initialParsedHash) {
  ensureDeferredBootReady();
  scrollToChapter(initialParsedHash.chapter, {
    instant: true,
    actionMode: initialParsedHash.actionMode,
    openConsole:
      initialParsedHash.chapter === "in-action" &&
      (initialParsedHash.actionMode ?? "3d") === "3d",
  });
} else {
  syncScroll();
  if (needsImmediateDeferredBoot) {
    ensureDeferredBootReady();
  } else {
    attachEarlyBootDelegation();
    // Wait until the first sharp 3D Hero frame commits before running below-the-fold idle
    // hydration slices; keep a non-blocking safety fallback if WebGL is slow or unavailable.
    deferredBootFallbackTimerId = window.setTimeout(() => {
      deferredBootFallbackTimerId = null;
      if (!deferredBootDone && !isDisposed) {
        scheduleDeferredBoot();
      }
    }, 2500);
  }
}
hashSyncEnabled = true;

// Yield one animation frame (with fast background-tab fallback) so the browser commits
// the Hero DOM + Archivo first paint before synchronous WebGL/Three.js construction runs.
const waitForFirstHeroPaint = (): Promise<void> =>
  new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(finish, 32);
    window.requestAnimationFrame(() => {
      window.clearTimeout(timer);
      finish();
    });
  });

const STUDIO_IBL_HERO_RACE_MS = Math.min(STUDIO_IBL_BOOT_TIMEOUT_MS, 250);

// ============================================================================
// Lazy-Load Three.js 3D Experience After Instant Dark Studio DOM Hydration
// ============================================================================
void (async () => {
  if (!mount) {
    dismissBootLoaderOnFirstFrame();
    return;
  }
  try {
    motionBridge?.setBootProgress(35, "Loading 3D engine");
    const [{ PyroBotExperience: PyroBotExperienceCtor }, prebakedStudioTex] =
      await Promise.all([
        import("./scene/PyroBotExperience"),
        awaitStudioIblWithTimeout(
          studioIblBootPromise,
          STUDIO_IBL_HERO_RACE_MS,
        ),
        waitForFirstHeroPaint(),
      ]);

    if (isDisposed) return;
    motionBridge?.setBootProgress(55, "Building PyroBot rover");

    let failedInCtor = false;
    const experienceCallbacks: ExtendedExperienceCallbacks = {
      onFrame: handleFrame,
      onReady: () => {
        webglAvailable = true;
        dismissBootLoaderOnFirstFrame();
      },
      onOrbitDirty: (dirty) => {
        applyResetViewVisibility(dirty);
      },
      onCameraPresetChange: (id) => {
        syncCameraPresetUI(id);
      },
      onRoverPovChange: (enabled) => {
        roverPovActive = enabled;
        syncRoverPovButtonUI();
        aiVision.setRoverPovActive(enabled);
        syncResetViewVisibility();
      },
      onDeployComplete: () => {
        cancelFallbackDeployTimer();
        phoneConsole.onDeploymentFinished();
        const state = phoneConsole.getState();
        aiVision.setZone(state.fireZone, state.zoneId);
        aiVision.setFireState(
          false,
          0,
          state.standoffCm,
          state.inferenceMs,
          true,
        );
        startPostDeployCooling();
      },
      onPhysicalEstopClick: () => {
        triggerPhysicalEstopToggle();
      },
      onSignalBusHover: (bus) => {
        if (signalTelemetryCtrl) {
          signalTelemetryCtrl.on3dHover(bus);
        } else if (bus) {
          void ensureSignalTelemetry().then((ctrl) => {
            if (!isDisposed) ctrl?.on3dHover(bus);
          });
        }
      },
      onSignalBusClick: (bus) => {
        if (signalTelemetryCtrl) {
          signalTelemetryCtrl.on3dClick(bus);
        } else if (bus) {
          void ensureSignalTelemetry().then((ctrl) => {
            if (!isDisposed) ctrl?.on3dClick(bus);
          });
        }
      },
      onAudioUpdate: (wheelSpeed, fireIntensity) => {
        foley.updateContinuous(
          wheelSpeed,
          fireIntensity,
          document.visibilityState === "visible",
        );
      },
      onSteamPuff: () => {
        foley.playChime("steam");
      },
      onLiveConfidenceChange: (pct) => {
        phoneConsole.setLiveConfidence(pct);
      },
      onLivePeakTempChange: (tempC, extinguished) => {
        if (deployScrubActive || !Number.isFinite(tempC)) return;
        const state = phoneConsole.getState();
        const isExtinguished =
          typeof extinguished === "boolean"
            ? extinguished
            : state.status === "extinguished";
        if (activeScenario === "steam_plume") {
          pushSyncedPanTemp(SCENARIO_TEMP_C.steam_plume, false);
          return;
        }
        if (activeScenario === "decoy_plate") {
          pushSyncedPanTemp(SCENARIO_TEMP_C.decoy_plate, false);
          return;
        }
        if (activeScenario === "clear" && !isExtinguished) {
          pushSyncedPanTemp(SCENARIO_TEMP_C.clear, false);
          return;
        }
        if (isExtinguished) {
          const clamped = Math.max(
            SMOTHERED_RESIDUAL_TEMP_C,
            Math.min(SCENARIO_TEMP_C.fire, tempC),
          );
          postDeployCoolingTempC = postDeployCoolingActive
            ? Math.min(postDeployCoolingTempC, clamped)
            : clamped;
          if (postDeployCoolingTempC <= SMOTHERED_RESIDUAL_TEMP_C + 0.45) {
            postDeployCoolingTempC = SMOTHERED_RESIDUAL_TEMP_C;
            stopPostDeployCooling();
          }
          pushSyncedPanTemp(postDeployCoolingTempC, true);
        } else if (state.status === "deploying") {
          const clamped = Math.max(
            SMOTHERED_RESIDUAL_TEMP_C,
            Math.min(SCENARIO_TEMP_C.fire, tempC),
          );
          postDeployCoolingTempC = Math.min(postDeployCoolingTempC, clamped);
          pushSyncedPanTemp(postDeployCoolingTempC, false);
        } else if (state.fireActive) {
          pushSyncedPanTemp(SCENARIO_TEMP_C.fire, false);
        } else {
          pushSyncedPanTemp(tempC, false);
        }
      },
      onRobotEyeCaptured: () => {
        phoneConsole.refreshAlertThumb();
        aiVision.notifyEyeFrameReady?.();
        if (deployScrubActive) return;
        const eyeFrame = experience?.getRobotEyeFrame();
        if (!eyeFrame || !Number.isFinite(eyeFrame.peakTempC)) return;
        const state = phoneConsole.getState();
        if (activeScenario === "steam_plume") {
          pushSyncedPanTemp(SCENARIO_TEMP_C.steam_plume, false);
          return;
        }
        if (activeScenario === "decoy_plate") {
          pushSyncedPanTemp(SCENARIO_TEMP_C.decoy_plate, false);
          return;
        }
        if (activeScenario === "clear" && state.status !== "extinguished") {
          pushSyncedPanTemp(SCENARIO_TEMP_C.clear, false);
          return;
        }
        if (state.status === "extinguished") {
          // While monotonic post-deploy cooling is active, let the smooth ticker curve govern descent without snaps
          if (!postDeployCoolingActive) {
            const clamped = Math.max(
              SMOTHERED_RESIDUAL_TEMP_C,
              Math.min(postDeployCoolingTempC, eyeFrame.peakTempC),
            );
            postDeployCoolingTempC = clamped;
            pushSyncedPanTemp(clamped, true);
          }
          return;
        }
        if (state.status === "deploying") {
          const clamped = Math.max(
            SMOTHERED_RESIDUAL_TEMP_C,
            Math.min(SCENARIO_TEMP_C.fire, eyeFrame.peakTempC),
          );
          postDeployCoolingTempC = Math.min(postDeployCoolingTempC, clamped);
          pushSyncedPanTemp(postDeployCoolingTempC, false);
          return;
        }
        if (state.fireActive) {
          pushSyncedPanTemp(SCENARIO_TEMP_C.fire, false);
        }
      },
      onWebGLFallback: () => {
        failedInCtor = true;
        webglAvailable = false;
        webglFallbackNeeded = true;
        externalRenderLoopActive = false;
        wiringHarnessRequested = false;
        wiringHarnessExplodedRequested = false;
        experience = null;
        dismissBootLoaderOnFirstFrame();
        syncWebglFallbackVisibility();
      },
      onWebGLRestored: () => {
        webglAvailable = true;
        webglFallbackNeeded = false;
        experience = exp;
        if (
          typeof exp.setExternalRenderLoop === "function" &&
          typeof exp.renderExternalFrame === "function"
        ) {
          exp.setExternalRenderLoop(true);
          externalRenderLoopActive = true;
        }
        syncWebglFallbackVisibility();
      },
    };
    const experienceOptions: ExtendedPyroBotExperienceOptions = {
      initialScrollProgress: getStageProgress(),
      ...(prebakedStudioTex ? { prebakedStudioTex } : {}),
    };
    const exp = new PyroBotExperienceCtor(
      mount,
      experienceCallbacks,
      experienceOptions,
    ) as ExtendedPyroBotExperience;

    if (isDisposed) {
      exp.dispose();
      return;
    }

    if (failedInCtor) {
      experience = null;
      return;
    }

    experience = exp;
    webglAvailable = true;

    // Wire real boot progress milestones & single GSAP ticker external render loop
    exp.setBootProgressCallback?.((pct: number, label?: string) => {
      motionBridge?.setBootProgress(pct, label);
    });
    if (
      typeof exp.setExternalRenderLoop === "function" &&
      typeof exp.renderExternalFrame === "function"
    ) {
      exp.setExternalRenderLoop(true);
      externalRenderLoopActive = true;
    }
    if (motionBridge) {
      exp.setStageVisible?.(motionBridge.isStageVisible());
    }

    exp.setCommandDrawerOpen(lastCommandOpen === true);
    exp.setMobileSheetExpanded?.(mobileSheetExpanded);
    exp.setActionMode(activeActionMode);
    const initialProgress = getStageProgress();
    setExperienceScrollProgress(exp, initialProgress, { immediate: true });
    exp.setScrollVelocity(lenis.getVelocity());
    if (
      initialProgress >= LAZY_PREFETCH_SECONDARY_RIGS_PROGRESS ||
      lastChapter === "how-built" ||
      lastChapter === "in-action"
    ) {
      ensureSecondaryRigs();
    }
    if (
      initialProgress >= LAZY_PREFETCH_WIRING_HARNESS_PROGRESS ||
      lastChapter === "how-built"
    ) {
      ensureWiringHarness(lastChapter === "how-built" || initialProgress >= 0.23);
      void ensureSignalTelemetry();
    }

    const effectiveBuses = getEffectiveSignalBuses();
    if (effectiveBuses && effectiveBuses.length > 0) {
      pushHighlightedSignalBusToExperience(exp, effectiveBuses);
    }

    // Sync any controls toggled while 3D chunk was loading
    const liveState = phoneConsole.getState();
    exp.setZoneStation(liveState.zoneId);
    exp.setStandoffCm(liveState.standoffCm);
    exp.setSensorOverlay(sensorsEnabled);
    exp.setXRayMode(xrayEnabled);
    if (typeof exp.setSignalFlowOverride === "function") {
      exp.setSignalFlowOverride(signalFlowOverride);
    }
    exp.setSignalFlow(isEffectiveSignalFlowActive());
    exp.setCadGuides(cadGuidesEnabled);
    exp.setVisionPreviewMode(activeVisionMode, lastShowActionVision === true);
    exp.setThermalPalette(activeThermalPalette);
    exp.setRoverPov(roverPovActive);
    if (activeCameraPreset !== "hero") {
      exp.setCameraPreset(activeCameraPreset);
    }
    exp.setSlowMo(slowMoActive);
    if (manualExplodeOverride !== null) {
      exp.setManualExplodeOverride(manualExplodeOverride);
    }

    const currentScenario = activeScenario as VisionScenario;
    if (currentScenario === "decoy_plate" || currentScenario === "steam_plume") {
      exp.setScenario(currentScenario);
    } else if (currentScenario === "clear") {
      exp.setScenario("fire");
      exp.setFireActiveSync(false);
    } else if (liveState.manualStop) {
      exp.executeCommand("manual_stop");
    } else if (!liveState.fireActive) {
      exp.setFireActiveSync(false);
    }

    if (lastSyncedPanExtinguished !== null && lastSyncedPanTempRounded >= 0) {
      syncCoolingToExperience(
        exp,
        postDeployCoolingActive ? postDeployCoolingTempC : lastSyncedPanTempRounded,
        lastSyncedPanExtinguished,
        true,
      );
    }

    if (calloutPinnedId || pinnedChipId || partChipHoveredId) {
      syncEffectiveFocus();
    }
  } catch {
    webglAvailable = false;
    webglFallbackNeeded = true;
    externalRenderLoopActive = false;
    experience = null;
    dismissBootLoaderOnFirstFrame();
    syncWebglFallbackVisibility();
  }
})();

// ============================================================================
// Clean HMR & Pagehide Resource Disposal
// ============================================================================
const disposeAll = () => {
  if (isDisposed) return;
  isDisposed = true;
  cancelDeferredBootSchedule();
  teardownEarlyBootDelegation();
  calloutDimCache.clear();

  stopGuidedTour();
  stopPostDeployCooling();
  deployScrubActive = false;
  lastScrubFirePhase = null;
  lastActionPhase = null;
  lastActionPhaseSyncedCount = -1;
  lastScrollProgress = 0;
  lastScrollDeployProgress = 0;
  lastTelemetryFireActive = false;
  lastTelemetryBlanketDeployed = false;
  lastCommandPanelUserInteractionMs = 0;
  suppressingPrematureDeploySync = false;
  actionPhaseButtons = [];
  lastSyncedPanTempRounded = -1;
  lastSyncedPanExtinguished = null;
  lastSent3DCoolProgress = -1;
  partChipHoveredId = null;
  dismissedComponentId = null;
  dismissedAtScrollProgress = null;
  calloutDismissCooldownUntil = 0;
  programmaticPinJumpUntil = 0;
  kitchenIblPrefetched = false;
  wiringHarnessRequested = false;
  wiringHarnessExplodedRequested = false;
  actionFilmPlayer?.dispose();
  actionFilmPlayer = null;
  actionFilmPlayerPromise = null;
  signalTelemetryCtrl?.dispose();
  signalTelemetryCtrl = null;
  signalTelemetryPromise = null;
  siteModalsCtrl?.dispose();
  siteModalsCtrl = null;
  siteModalsPromise = null;
  clearAllParallaxLayers();
  cancelFallbackDeployTimer();
  cancelInActionPhoneDelay();
  hideDisassemblyPartPreview();
  disassemblyPreviewCard = null;
  disassemblyPreviewNameEl = null;
  disassemblyPreviewFactEl = null;

  motionBridge?.destroy();
  motionBridge = null;
  uiChrome?.dispose();
  uiChrome = null;
  externalRenderLoopActive = false;

  if (servoChimeTimerId !== null) {
    window.clearTimeout(servoChimeTimerId);
    servoChimeTimerId = null;
  }
  cancelCommandFocusTimer();
  pendingFocusCommandInput = false;
  specDrawerCloseHandled = false;
  if (recentHoverClearTimer !== null) {
    window.clearTimeout(recentHoverClearTimer);
    recentHoverClearTimer = null;
  }
  pendingLayoutSyncMask = 0;
  commandPanelNoTransitionTicks = 0;
  if (deferredLayoutFallbackRafId !== null) {
    window.cancelAnimationFrame(deferredLayoutFallbackRafId);
    deferredLayoutFallbackRafId = null;
  }
  commandPanel?.classList.remove("no-transition");

  if (actionFilmVideo) {
    actionFilmVideo.pause();
  }
  if (mediaVideo && !mediaVideo.paused) {
    mediaVideo.pause();
  }

  specObserver?.disconnect();
  specObserver = null;
  hudTopResizeObserver?.disconnect();
  hudTopResizeObserver = null;
  document.documentElement.style.removeProperty("--mobile-hud-h");

  unsubscribeLenis();
  lenis.dispose();

  lifecycle.abort();

  experience?.dispose();
  experience = null;
  webglAvailable = false;
  disposePrebakedIblPrefetchCache();

  phoneConsole.dispose();
  aiVision.dispose();
  specDrawer.dispose();
  foley.dispose();
  luxuryCursor.dispose();

  document.body.classList.remove("is-modal-open");
  setInert(hudTop, false);
  setInert(scrollTrack, false);
  setInert(siteFooter, false);
  setInert(skipLink, false);

  if (import.meta.env.DEV) {
    delete (window as unknown as Record<string, unknown>).__pyroDebug;
  }
};

window.addEventListener("pagehide", disposeAll, { once: true, signal });

if (import.meta.hot) {
  import.meta.hot.dispose(disposeAll);
}

// ============================================================================
// Dev-Only Debug Handle (Strictly Gated Behind import.meta.env.DEV)
// ============================================================================
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__pyroDebug = {
    setFocusedComponent: (id: string | null) => setPinnedComponent(id),
    clearHoverLock: () => clearHoverLock(),
    clearComponentSelection: () => clearHoverLock(),
    focusComponentAngle: (id: string) => experience?.focusComponentAngle(id),
    executeCommand: (cmd: RobotCommand) => experience?.executeCommand(cmd),
    setFireActiveSync: (active: boolean) => experience?.setFireActiveSync(active),
    setScenario: (scenario: VisionScenario) =>
      syncVisionScenarioToSystems(scenario, true),
    setSensors: (on: boolean) => setSensorsEnabled(on),
    setXRay: (on: boolean) => setXRayEnabled(on),
    setSignalFlow: (on: boolean) => setSignalFlowEnabled(on),
    setCadGuides: (on: boolean) => setCadGuidesEnabled(on),
    setRoverPov: (on: boolean) => setRoverPovActive(on),
    setCameraPreset: (id: CameraPresetId) => selectCameraPreset(id),
    setActionMode: (mode: ActionMode) => setActionMode(mode),
    setMobileSheetExpanded: (on: boolean) => applyMobileSheetExpanded(on),
    captureMultiAngleSnapshots: () =>
      experience?.captureMultiAngleSnapshots() ?? null,
    setAudio: (on: boolean) => {
      foley.setEnabled(on);
      syncAudioButtonUI();
    },
    sendQuery: (text: string) => {
      lastCommandPanelUserInteractionMs = performance.now();
      phoneConsole.sendQuery(text);
    },
    setZone: (zoneId: string) => phoneConsole.setZone(zoneId),
    setVisionMode: (mode: VisionMode) => setVisionMode(mode),
    scrollToChapter: (
      chapter: ScrollChapter,
      options?: Parameters<typeof scrollToChapter>[1],
    ) => scrollToChapter(chapter, options),
    scrollToBuildStage: (
      stage: BuildSubStage,
      options?: Parameters<typeof scrollToBuildStage>[1],
    ) => scrollToBuildStage(stage, options),
    scrollToActionPhase: (
      phase: ActionChoreographyPhase,
      options?: Parameters<typeof scrollToActionPhase>[1],
    ) => scrollToActionPhase(phase, options),
    resetView: () => {
      resetCameraOrbitOnNavigation();
    },
    startGuidedTour: () => startGuidedTour(),
    pauseGuidedTour: () => toggleTourPause(),
    nextTourStep: () => advanceTourStep(),
    stopGuidedTour: () => stopGuidedTour(),
    openSpecDrawer: (id?: string) => openSpecDrawer(id),
    closeSpecDrawer: () => closeSpecDrawer(),
    openMediaModal: () => openMediaModal(),
    closeMediaModal: () => closeMediaModal(),
    openShortcutsModal: () => openShortcutsModal(),
    closeShortcutsModal: () => closeShortcutsModal(),
    exportGLB: () => experience?.exportGLB(),
    getState: () => ({
      simState: phoneConsole.getState(),
      commandOpen: lastCommandOpen === true,
      chapter: lastChapter,
      buildStage: lastBuildStage,
      actionPhase: lastActionPhase,
      scrollDeployProgress: lastScrollDeployProgress,
      actionMode: activeActionMode,
      counterReveal: lastCounterReveal,
      scrollPercent: lastScrollPercent,
      lenisProgress: lenis.getProgress(),
      lenisVelocity: lenis.getVelocity(),
      lenisLocked,
      activeComponentId: lastComponentId,
      pinnedComponentId: pinnedChipId,
      partRailExpanded,
      tourActive,
      tourPaused: guidedTour?.isPaused() ?? false,
      sensorsEnabled,
      xrayEnabled,
      signalFlowEnabled: isEffectiveSignalFlowActive(),
      signalFlowOverride,
      cadGuidesEnabled,
      roverPovActive,
      activeCameraPreset,
      mobileSheetExpanded,
      activeScenario,
      activeVisionMode,
      audioEnabled: foley.isEnabled(),
      specDrawerOpen: specDrawer.isOpen(),
      mediaModalOpen: isMediaModalOpen(),
      shortcutsModalOpen: isShortcutsModalOpen(),
      experienceReady: experience !== null && webglAvailable,
    }),
  };
}
