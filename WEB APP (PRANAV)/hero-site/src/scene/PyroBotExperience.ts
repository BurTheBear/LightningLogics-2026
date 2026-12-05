import * as THREE from "three";
import { ROBOT_COMPONENTS, type RobotComponentMeta } from "../data/components";
import type { RobotAlertState, RobotCommand } from "../data/assistant";
import * as buildRobotMod from "./buildRobot";
import {
  ARM_SHOULDER_Y,
  ARM_SHOULDER_Z,
  BLANKET_STOWED_Y,
  BLANKET_STOWED_Z,
  WHEEL_RADIUS,
  type BuildRobotOptions,
  type BuiltFreenoveRobot,
  type ComponentRig,
} from "./buildRobot";
import {
  CAMERA_DAMPING,
  CAMERA_PRESETS,
  CHAPTER_FRAMING_CONFIG,
  INTRO_CAMERA_CONFIG,
  SCROLL_CAMERA_KEYFRAMES,
  createCameraPresetState,
  dampScalar,
  dampingAlpha,
  easeIntroDolly,
  getCameraPreset,
  stepPresetTransition,
  type CameraPreset,
  type CameraPresetId,
  type CameraPresetState,
} from "./cameraPresets";
import {
  createStudioEnvironment,
  type StudioEnvironment,
  type StudioEnvironmentOptions,
} from "./environment";
import { getCachedPrebakedIbl, prefetchPrebakedIbl } from "./prebakedIbl";
import type { ExplodedGuidesRig } from "./explodedGuides";
import type { FireCooktopRig, FireScenario } from "./fireEffect";
import type { KitchenCounterRig } from "./kitchenCounter";
import type { UnoMatrixMode } from "./materials";
import type {
  Box2D,
  RobotEyeFilter,
  RobotEyeFrame,
  RobotEyeRig,
  ThermalPalette,
  ThermalSample,
  WorldFeatureAnchors,
} from "./robotEyeCam";
import type { SensorOverlayRig } from "./sensorOverlay";
import type { SignalBusHighlight, SignalBusId } from "./wiringHarness";

export { CAMERA_PRESETS };
export type {
  Box2D,
  CameraPreset,
  CameraPresetId,
  FireScenario,
  RobotEyeFrame,
  SignalBusHighlight,
  SignalBusId,
  ThermalPalette,
  ThermalSample,
};

export interface ProjectedSignalTelemetry {
  bus: SignalBusId;
  x: number;
  y: number;
  visible: boolean;
}
export type ScrollChapter =
  | "meet-pyro"
  | "what-is-pyro"
  | "how-built"
  | "in-action"
  | "why-pyro";
export type BuildSubStage =
  | "assembled"
  | "disassemble"
  | "data-flow"
  | "reassemble";
export type ActionChoreographyPhase =
  | "approach"
  | "fire"
  | "deploying"
  | "smothered";
export type ActionStageMode = "3d" | "film" | "vision";
export type BootMilestone = "three-ready" | "robot-built" | "first-frame";
export type BootProgressCallback = (
  pct: number,
  label?: string,
  milestone?: BootMilestone,
) => void;

export interface PyroBotExperienceOptions {
  initialScrollProgress?: number;
  externalRenderLoop?: boolean;
  prebakedStudioTex?: THREE.DataTexture | null;
  prebakedStudioPromise?: Promise<THREE.DataTexture | null>;
  onBootProgress?: BootProgressCallback;
  onRobotEyeCaptured?: () => void;
  onSignalBusHover?: (bus: SignalBusId | null) => void;
  onSignalBusClick?: (bus: SignalBusId | null) => void;
}

interface HarnessFadeMaterialRecord {
  mat: THREE.Material;
  baseOpacity: number;
  baseTransparent: boolean;
}

const SIGNAL_BUS_ENDPOINT_IDS: Record<SignalBusId, readonly string[]> = {
  power: ["battery-pack", "freenove-shield"],
  csi: ["ai-camera", "arduino-uno-q"],
  ultrasonic: ["ultrasonic-head", "freenove-shield"],
  pwm: [
    "arduino-uno-q",
    "freenove-shield",
    "blanket-arm",
    "tt-motors",
    "led-and-ir",
  ],
  estop: ["manual-stop", "freenove-shield"],
  wifi: ["arduino-uno-q"],
};

interface HorologyPivotEntry {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  side: number;
  frontSign: number;
}

interface StandoffSplayEntry {
  obj: THREE.Object3D;
  baseX: number;
  baseZ: number;
  splayX: number;
  splayZ: number;
}

export interface HoverSnapshot {
  component: RobotComponentMeta | null;
  anchorX: number;
  anchorY: number;
  visible: boolean;
}

export interface FrameTelemetry {
  introProgress: number;
  scrollProgress: number;
  explodeProgress: number;
  chapter: ScrollChapter;
  buildStage: BuildSubStage;
  counterReveal: number;
  scrollDeployProgress: number;
  actionPhase: ActionChoreographyPhase;
  separatedCount: number;
  robotState: RobotAlertState;
  hovered: HoverSnapshot;
}

export interface ExperienceCallbacks {
  onBeforeRender?: (now: number) => void;
  onFrame: (telemetry: FrameTelemetry) => void;
  onReady?: () => void;
  onBootProgress?: BootProgressCallback;
  onDeployComplete?: () => void;
  onLiveConfidenceChange?: (pct: number) => void;
  onOrbitDirty?: (dirty: boolean) => void;
  onWebGLFallback?: () => void;
  onWebGLRestored?: () => void;
  onPhysicalEstopClick?: () => void;
  onAudioUpdate?: (wheelSpeed: number, fireIntensity: number) => void;
  onSteamPuff?: () => void;
  onRoverPovChange?: (enabled: boolean) => void;
  onCameraPresetChange?: (id: CameraPresetId) => void;
  onRobotEyeCaptured?: () => void;
  onSignalBusHover?: (bus: SignalBusId | null) => void;
  onSignalBusClick?: (bus: SignalBusId | null) => void;
}

const BOOT_MILESTONE_META: Record<
  BootMilestone,
  { progress: number; label: string }
> = {
  "three-ready": { progress: 45, label: "3D engine ready" },
  "robot-built": { progress: 78, label: "PyroBot assembled" },
  "first-frame": { progress: 100, label: "Stage ready" },
};

const COUNTER_APPROACH_Z = 0.095;
const DEPLOY_APPROACH_Z = 0.115;
const DEPLOY_DURATION = 2.0;
const STRAIGHT_ARM_DEPLOY_RAD = Math.PI * 0.97;
const SCROLL_DEPLOY_DAMP_LAMBDA = 5.5;
const MANUAL_OVERRIDE_SCROLL_RELEASE_DELTA = 0.025;
const DEPLOY_ARC_DURATION_SEC = 1.15;
const DEPLOY_DRAPE_START_SEC = 1.05;
const DEPLOY_DRAPE_END_SEC = 1.95;
const DEPLOY_HANDOFF_SEC = 1.16;
const DEPLOY_EXTINGUISH_START_SEC = 1.10;
const DEPLOY_EXTINGUISH_END_SEC = 1.38;
const DEPLOY_STEAM_PUFF_SEC = 1.24;
const AUTONOMOUS_DEPLOY_CONFIDENCE_MIN = 50;
const DEFAULT_STANDOFF_CM = 42;
const COOKTOP_WORLD_POS = new THREE.Vector3(0, 0, 0.46);
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const MAX_DESKTOP_DPR = 1.5;
const MAX_MOBILE_DPR = 1.35;
const MIN_FRAME_MS = 22;
const VISION_EYE_INTERVAL_MS = 125;
const PHONE_EYE_INTERVAL_MS = 1200;
const HERO_BOOT_WINDOW_MS = 2200;
const IDLE_WARMUP_DELAY_MS = 2400;
const OVERLAY_IDLE_DELAY_MS = 6600;
const SECONDARY_IDLE_DELAY_MS = 7800;
const MOBILE_UNSCROLLED_QUIET_FALLBACK_MS = 11000;
const MOBILE_OVERLAY_IDLE_DELAY_MS = 11000;
const MOBILE_SECONDARY_IDLE_DELAY_MS = 12800;
const MOBILE_POST_INTERACTION_OVERLAY_DELAY_MS = 650;
const MOBILE_POST_INTERACTION_SECONDARY_DELAY_MS = 1500;
const SECONDARY_SCROLL_TRIGGER = 0.14;
const WIRING_HARNESS_CHAPTER3_TRIGGER = 0.17;
const SECONDARY_URGENT_SCROLL_TRIGGER = 0.54;
const IDLE_SETTLE_MS = 2000;
const CLOTH_PREWARM_MAX_TICKS = 40;
const PRECOMPILE_BATCH_MAX_MATERIALS = 1;
const IDLE_PRECOMPILE_MAX_MATERIALS_PER_TURN = 2;
const PRECOMPILE_SLICE_BUDGET_MS = 8;
const MOBILE_PRECOMPILE_SLICE_BUDGET_MS = 6;
const STUDIO_IBL_READY_TIMEOUT_MS = 350;
const MOBILE_BOOT_SHADOW_DEFER_FRAMES = 5;
const MOBILE_ROBOT_BUILD_SLICE_BUDGET_MS = 4.5;
const POST_SMOTHER_COOLING_RATE = 0.65;
const POST_SMOTHER_COOLING_SETTLE_SEC = 6.5;
const HOVER_UNLOCK_SCROLL_DELTA = 0.05;
const HOVER_REENABLE_MOVE_PX = 3;
const DISMISS_SYNTHETIC_GUARD_MS = 220;
const DISMISS_SYNTHETIC_MOVE_PX = 2;
const UI_OVERLAY_RAYCAST_SELECTOR =
  ".hud-top, .what-editorial, .build-header, .data-flow-card, .hw-tools-bar, .part-rail, .action-header, .action-film-card, .vision-card, .command-panel, .why-showcase, .camera-preset-bar, .tour-banner, #spec-drawer, #shortcuts-modal, #media-modal, #site-footer";
const SCROLLABLE_OVERLAY_WHEEL_SELECTOR =
  "#spec-drawer, #command-panel, #shortcuts-modal, #media-modal";

type PrecompilePassMode = "screen" | "offscreen" | "both";

function hashShaderSource(src: string): string {
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

type ParallelShaderCompileExt = {
  COMPLETION_STATUS_KHR: number;
};

type IdleDeadlineLike = { didTimeout: boolean; timeRemaining: () => number };
type IdleCallbackWindow = Window & {
  requestIdleCallback?: (
    cb: (deadline: IdleDeadlineLike) => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
};

function getComponentPivotGroup(rig: ComponentRig): THREE.Group {
  return (rig as ComponentRig & { pivotGroup?: THREE.Group }).pivotGroup ?? rig.group;
}

function extractHorologyPivots(
  items: ReadonlyArray<unknown> | undefined,
): HorologyPivotEntry[] {
  if (!items || items.length === 0) return [];
  const entries: HorologyPivotEntry[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const rec = item as {
      group?: THREE.Group;
      pivot?: THREE.Group;
      baseX?: number;
      baseZ?: number;
      side?: number;
    };
    const group =
      item instanceof THREE.Group ? item : rec.group ?? rec.pivot ?? null;
    if (!group) continue;
    const baseX =
      typeof rec.baseX === "number"
        ? rec.baseX
        : typeof group.userData.baseX === "number"
          ? group.userData.baseX
          : group.position.x;
    const baseZ =
      typeof rec.baseZ === "number"
        ? rec.baseZ
        : typeof group.userData.baseZ === "number"
          ? group.userData.baseZ
          : group.position.z;
    const side =
      typeof rec.side === "number"
        ? rec.side
        : typeof group.userData.side === "number"
          ? group.userData.side
          : Math.sign(baseX) || 1;
    const frontSign = Math.sign(baseZ) || 0;
    entries.push({ group, baseX, baseZ, side, frontSign });
  }
  return entries;
}

function easeOutQuint(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 5);
}

function easeInOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function smootherstep(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function createCameraSplines(): {
  posCurve: THREE.CatmullRomCurve3;
  lookCurve: THREE.CatmullRomCurve3;
} {
  // 21 evenly-spaced control points mirrored directly from SCROLL_CAMERA_KEYFRAMES (cameraPresets.ts)
  const posCurve = new THREE.CatmullRomCurve3(
    SCROLL_CAMERA_KEYFRAMES.map(
      (kf) => new THREE.Vector3(kf.position[0], kf.position[1], kf.position[2]),
    ),
    false,
    "centripetal",
    0.5,
  );

  const lookCurve = new THREE.CatmullRomCurve3(
    SCROLL_CAMERA_KEYFRAMES.map(
      (kf) => new THREE.Vector3(kf.lookAt[0], kf.lookAt[1], kf.lookAt[2]),
    ),
    false,
    "centripetal",
    0.5,
  );

  return { posCurve, lookCurve };
}

export class PyroBotExperience {
  private container: HTMLElement;
  private callbacks: ExperienceCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private robot: BuiltFreenoveRobot | null = null;
  private env: StudioEnvironment | null = null;
  private fireCooktop: FireCooktopRig | null = null;
  private kitchenCounter: KitchenCounterRig | null = null;
  private sensorOverlay: SensorOverlayRig | null = null;
  private explodedGuides: ExplodedGuidesRig | null = null;
  private robotEye: RobotEyeRig | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;

  private camPosSpline: THREE.CatmullRomCurve3;
  private camLookSpline: THREE.CatmullRomCurve3;
  private readonly introCamStart = new THREE.Vector3(
    ...INTRO_CAMERA_CONFIG.startPosition,
  );

  // Attached sensor-cone sub-pivots (live on headPanGroup & cameraTiltGroup across exploded stages)
  private sensorOverlayEnabled = false;
  private cadGuidesEnabled = false;
  private ultrasonicConePivot: THREE.Object3D | null = null;
  private ultrasonicFloorArcPivot: THREE.Object3D | null = null;
  private cameraFrustumGroup: THREE.Object3D | null = null;
  private trajectoryGroup: THREE.Object3D | null = null;

  // Lazy-initialization, single-ticker, offscreen pause, and 2s idle-settle state
  private bootProgressCallback: BootProgressCallback | null = null;
  private readonly bootMilestonesFired: BootMilestone[] = [];
  private externalRenderLoop = false;
  private lastExternalTimeSec: number | null = null;
  private stageVisible = true;
  private stageIntersecting = true;
  private readonly bootStartMs = performance.now();
  private lastActivityMs = performance.now();
  private isIdleSettled = false;
  private wokeFromIdle = false;
  private overlayRigsBuilt = false;
  private secondaryRigsBuilt = false;
  private secondaryRigsDisposedExplicitly = false;
  private wiringHarnessFadeReady = false;
  private wiringHarnessStaticLoaded = false;
  private wiringHarnessExplodedLoaded = false;
  private wiringHarnessStaticPromise: Promise<boolean> | null = null;
  private wiringHarnessExplodedPromise: Promise<boolean> | null = null;
  private wiringHarnessParent: THREE.Object3D | null = null;
  private explodedSignalParent: THREE.Object3D | null = null;
  private pendingZoneStation: string | null = null;
  private pendingThermalPalette: ThermalPalette | null = null;
  private pendingInductionCooling = 0;
  private prevSentInductionCooling = -1;
  private dataFlowDrawProgress = 0;
  private sensorOverlayPromise: Promise<SensorOverlayRig | null> | null = null;
  private explodedGuidesPromise: Promise<ExplodedGuidesRig | null> | null = null;
  private fireCooktopPromise: Promise<FireCooktopRig | null> | null = null;
  private kitchenCounterPromise: Promise<KitchenCounterRig | null> | null = null;
  private robotEyePromise: Promise<RobotEyeRig | null> | null = null;
  private kitchenEnvReady = false;
  private kitchenEnvPromise: Promise<void> | null = null;
  private initialPrebakedStudioTex: THREE.DataTexture | null = null;
  private initialPrebakedStudioPromise: Promise<THREE.DataTexture | null> | null = null;
  private studioEnvReady = false;
  private lastStudioEnvHeight = 0;
  private overlayBuildPromise: Promise<void> | null = null;
  private secondaryBuildPromise: Promise<void> | null = null;
  private overlayBuildGeneration = 0;
  private secondaryBuildGeneration = 0;
  private urgentWakeResolvers: Array<() => void> = [];
  private overlayIdleTimeoutId: number | null = null;
  private overlayIdleId: number | null = null;
  private secondaryIdleTimeoutId: number | null = null;
  private secondaryIdleId: number | null = null;
  private hasRealUserInteraction = false;
  private mobileLazyDeferredForInteraction = false;
  private heroOffscreenIdleTimeoutId: number | null = null;
  private heroOffscreenIdleId: number | null = null;
  private lastResizeW = 0;
  private lastResizeH = 0;
  private lastResizeDpr = 0;
  private lastResizeEnvReady = false;
  private shaderCompileInFlight = false;
  private shaderCompileQueued = false;
  private compileQueueTail: Promise<void> = Promise.resolve();
  private parallelCompileExt: ParallelShaderCompileExt | null | undefined = undefined;
  private robotEyeReadPending = false;
  private lastPointerType = "mouse";
  private lastResolvedChapter: ScrollChapter = "meet-pyro";
  private prevViewOffsetY = 0;
  private prevViewOffsetW = 0;
  private prevViewOffsetH = 0;

  // Dynamic DPR & mobile GPU safeguards
  private mobileSheetExpanded = false;
  private lastMobileExpandedRenderMs = -Infinity;
  private lastRenderedFrameMs = -Infinity;
  private currentDprCap = MAX_DESKTOP_DPR;
  private dynamicDprCeiling = MAX_DESKTOP_DPR;
  private wasMobileViewport: boolean | null = null;
  private perfWindowFrames = 0;
  private perfWindowMs = 0;
  private perfFastStreakFrames = 0;

  // Idle shader pre-compile & incremental cloth pre-warm state
  private warmupTimeoutId: number | null = null;
  private warmupIdleId: number | null = null;
  private clothIdleId: number | null = null;
  private clothFallbackTimerId: number | null = null;
  private shadersPrewarmed = false;
  private initialShadersReady = false;
  private shadowDepthPrecompileReady = false;
  private readonly compiledMaterialUuids = new Set<string>();
  private readonly compiledOffscreenMaterialUuids = new Set<string>();
  private readonly compiledShaderKeys = new Set<string>();
  private readonly compiledOffscreenShaderKeys = new Set<string>();
  private readonly compiledShadowDepthKeys = new Set<string>();
  private shadowDepthPrecompileMats: THREE.MeshDepthMaterial[] = [];
  private shadowPrecompileScene: THREE.Scene | null = null;
  private shadowPrecompileCamera: THREE.OrthographicCamera | null = null;
  private shadowPrecompilePlaceholderTex: THREE.DataTexture | null = null;
  private readonly uploadedTextureUuids = new Set<string>();
  private precompileOffscreenRT: THREE.WebGLRenderTarget | null = null;
  private readonly activePrecompileCancels = new Set<() => void>();
  private precompileUrgent = false;
  private lastScrollOrDragMs = 0;
  private clothPrewarmTicks = 0;
  private prevShowCooktop = false;

  // Static wiring harness smooth fade state (dedicated cloned materials disposed cleanly)
  private wiringHarnessFadeMats: HarnessFadeMaterialRecord[] = [];
  private wiringHarnessShadowMeshes: THREE.Mesh[] = [];
  private prevWiringHarnessAlpha = 1;

  // Reduced-motion & lifecycle state
  private motionQuery: MediaQueryList | null = null;
  private reducedMotion = false;
  private webglFailed = false;
  private contextLost = false;
  private disposed = false;
  private readySignaled = false;
  private isHidden = false;

  // Raycasting & pointer tracking
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2(-99, -99);
  private tempPickNdc = new THREE.Vector2();
  private pointerSmooth = new THREE.Vector2(0, 0);
  private pointerPx = { x: 0, y: 0 };
  private pointerActive = false;
  private pointerOverUi = false;
  private pointerDirty = false;
  private lastCanvasPointerMoveMs = 0;
  private frameCount = 0;
  private prevFrameScrollSmooth = 0;
  private prevFrameExplode = 0;
  private prevFrameTruck = 0;
  private prevFrameYaw = 0;
  private prevFramePitch = 0;

  // Interactive camera orbit offsets (drag / keyboard Arrow + R)
  private isDragging = false;
  private touchDragGesture: "undecided" | "horizontal-orbit" | "vertical-scroll" =
    "undecided";
  private dragStartX = 0;
  private dragStartY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownMoved = 0;
  private userYawTarget = 0;
  private userYaw = 0;
  private userPitchTarget = 0;
  private userPitch = 0;
  private orbitDirty = false;
  private userOrbitDirtyEligible = false;
  private isPreviewOrbit = false;
  private onRobotEyeCaptured?: () => void;
  private onSignalBusHover?: (bus: SignalBusId | null) => void;
  private onSignalBusClick?: (bus: SignalBusId | null) => void;
  private activeCameraPreset: CameraPresetId = "hero";
  private presetState: CameraPresetState = createCameraPresetState("hero");
  private presetTarget: CameraPreset = getCameraPreset("hero");

  // Scroll, intro & framing timelines
  private scrollTarget = 0;
  private scrollSmooth = 0;
  private scrollVelocityTarget = 0;
  private scrollFovBreath = 0;
  private introElapsed = 0;
  private readonly introDuration = INTRO_CAMERA_CONFIG.durationSec;
  private commandDrawerOpen = false;
  private drawerWeightSmooth = 0;
  private truckNdcSmooth = 0;
  private snapTruckNextFrame = false;
  private counterRevealSmooth = 0;
  private actionMode: ActionStageMode = "3d";
  private isExportingGLB = false;

  // Interactive Lab & Inspector controls
  private manualExplodeOverride: number | null = null;
  private explodeSmooth = 0;
  private xrayMode = false;
  private signalFlowEnabled = false;
  private signalFlowOverride: boolean | null = null;
  private highlightedSignalBus: SignalBusHighlight = null;
  private hoveredSignalBus: SignalBusId | null = null;
  private suppressedHoverSignalBus: SignalBusId | null = null;
  private explodedSignalsActive = false;
  private prevExplodedSignalsActive = false;
  private visionPreviewMode: RobotEyeFilter = "rgb";
  private aiVisionActive = false;
  private lastVisionEyeCaptureTime = -Infinity;
  private lastPhoneEyeCaptureTime = -Infinity;
  private mobileInitialEyeCaptured = false;
  private mobileEyeSettleTimer = 0;
  private robotEyeCanvas: HTMLCanvasElement | null = null;
  private robotEyeFrame: RobotEyeFrame | null = null;
  private lastActiveFireIntensity = 0;
  private currentScenario: FireScenario = "fire";
  private roverPovEnabled = false;
  private roverPovBlend = 0;
  private povYawSmooth = 0;
  private povPitchSmooth = 0;
  private baseFov = 31;
  private standoffCmTarget = DEFAULT_STANDOFF_CM;
  private standoffCmSmooth = DEFAULT_STANDOFF_CM;
  private slowMo = false;
  private deployScrub: number | null = null;
  private inFireStage = false;
  private lastEmittedConfidence: number | null = null;
  private wheelPivotEntries: HorologyPivotEntry[] = [];
  private motorGroupEntries: HorologyPivotEntry[] = [];
  private standoffMeshEntries: StandoffSplayEntry[] = [];
  private stowedStrapPivots: Array<{
    pivot: THREE.Group;
    phase: number;
    curX: number;
    curZ: number;
  }> = [];

  // Smart shadow-map throttling & settle trackers
  private shadowsDirty = true;
  private prevIntroActive = false;
  private prevExplodeProgress = 0;
  private prevCounterReveal = 0;
  private prevCounterVisible = false;
  private componentsSettled = false;
  private prevShadowHeadYaw = 0;
  private prevShadowCameraTilt = 0;
  private prevShadowShoulderX = 0;
  private prevShadowBlanketPivotX = 0;
  private prevShadowEstopPress = 0;

  // Live robot simulation & mechanical state
  private robotState: RobotAlertState = "fire_detected";
  private fireActive = true;
  private fireIntensity = 1;
  private blanketDeployed = false;
  private manualStop = false;
  private alertLevelSmooth = 0;

  private scanTimer = 0;
  private readonly scanDuration = 1.8;

  private deployActive = false;
  private deployElapsed = 0;
  private steamPuffTriggered = false;
  private deployCompletedNotified = false;
  private scrollDeploySmooth = 0;
  private prevScrollDeploySmooth = 0;
  private scrollSteamPuffTriggered = false;
  private scrollSmotherAge = 0;
  private userManualActionOverride = false;
  private manualOverrideAnchorScroll = 0;

  // Kinematics state (single-pivot straight arm with rigidly attached pre-spread blanket)
  private estopBaseY = 0;
  private armShoulderOrigin = new THREE.Vector3(0, ARM_SHOULDER_Y, ARM_SHOULDER_Z);
  private blanketPivotBasePos = new THREE.Vector3(0, BLANKET_STOWED_Y, BLANKET_STOWED_Z);
  private blanketPivotBaseRotX = 0;
  private upperJawBaseX = 0;
  private lowerJawBaseX = 0;
  private wristBaseX = 0;
  private chassisNudgeZ = 0;
  private prevRobotZ = 0;
  private wheelAngle = 0;
  private currentHeadYaw = 0;
  private currentCameraTilt = 0;
  private currentShoulderX = 0;
  private currentBlanketPivotX = 0;
  private estopPressSmooth = 0;

  // Hover highlight & non-hovered cool-mist dimming
  private hoveredId: string | null = null;
  private lastHoveredId: string | null = null;
  private forcedHoverId: string | null = null;
  private forcedHoverTargetScroll: number | null = null;
  private cachedHoveredRig: ComponentRig | null = null;
  private hoveredAnchorObject: THREE.Object3D | null = null;
  private hoveredHitObject: THREE.Object3D | null = null;
  private suppressHoverUntilMove = false;
  private suppressOriginClientX = Number.NaN;
  private suppressOriginClientY = Number.NaN;
  private dismissGuardUntilMs = 0;
  private dismissGuardClientX = Number.NaN;
  private dismissGuardClientY = Number.NaN;
  private lastPointerClientX = Number.NaN;
  private lastPointerClientY = Number.NaN;
  private componentDimAmounts: number[] = [];
  private readonly activeBusEndpoints = new Set<string>();
  private hoverNavySheen = new THREE.Color("#1e3a6e");
  private hoverSilverSheen = new THREE.Color("#8ca8c8");
  private dimMistColor = new THREE.Color("#dbe4f0");
  private dimSlateColor = new THREE.Color("#1e293b");
  private colorTmp = new THREE.Color();
  private colorNavy = new THREE.Color("#2563eb");
  private colorAmber = new THREE.Color("#f59e0b");
  private colorCyan = new THREE.Color("#0ea5e9");
  private colorCrimson = new THREE.Color("#ef4444");
  private colorEmerald = new THREE.Color("#10b981");
  private colorOff = new THREE.Color("#141a24");

  // Persistent zero-allocation telemetry payload
  private readonly telemetryState: FrameTelemetry = {
    introProgress: 0,
    scrollProgress: 0,
    explodeProgress: 0,
    chapter: "meet-pyro",
    buildStage: "assembled",
    counterReveal: 0,
    scrollDeployProgress: 0,
    actionPhase: "approach",
    separatedCount: 0,
    robotState: "fire_detected",
    hovered: {
      component: null,
      anchorX: 0,
      anchorY: 0,
      visible: false,
    },
  };

  // Reusable scratch vectors (zero per-frame allocations)
  private tempVec = new THREE.Vector3();
  private tempCamPos = new THREE.Vector3();
  private tempTarget = new THREE.Vector3();
  private tempOffset = new THREE.Vector3();
  private tempForward = new THREE.Vector3();
  private tempRight = new THREE.Vector3();
  private tempUpAxis = new THREE.Vector3();
  private tempPovPos = new THREE.Vector3();
  private tempPovLook = new THREE.Vector3();
  private readonly fallbackFlameAnchor = new THREE.Vector3();
  private readonly fallbackDecoyAnchor = new THREE.Vector3();
  private readonly fallbackSteamAnchor = new THREE.Vector3();
  private readonly fallbackPanAnchor = new THREE.Vector3();

  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private cleanupEvents: () => void = () => {};

  constructor(
    container: HTMLElement,
    callbacks: ExperienceCallbacks,
    options?: PyroBotExperienceOptions,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.bootProgressCallback =
      options?.onBootProgress ?? callbacks.onBootProgress ?? null;
    this.externalRenderLoop = Boolean(options?.externalRenderLoop);
    this.initialPrebakedStudioTex = options?.prebakedStudioTex ?? null;
    this.initialPrebakedStudioPromise = options?.prebakedStudioPromise ?? null;
    this.onRobotEyeCaptured = options?.onRobotEyeCaptured;
    this.onSignalBusHover = options?.onSignalBusHover;
    this.onSignalBusClick = options?.onSignalBusClick;

    const splines = createCameraSplines();
    this.camPosSpline = splines.posCurve;
    this.camLookSpline = splines.lookCurve;

    const initialScroll =
      typeof options?.initialScrollProgress === "number" &&
      Number.isFinite(options.initialScrollProgress)
        ? THREE.MathUtils.clamp(options.initialScrollProgress, 0, 1)
        : 0;
    this.scrollTarget = initialScroll;
    this.scrollSmooth = initialScroll;
    this.lastResolvedChapter = this.resolveChapter(initialScroll);
    if (initialScroll > 0) {
      this.explodeSmooth = this.computeExplodeProgress(initialScroll);
      this.counterRevealSmooth = this.computeCounterReveal(initialScroll);
      this.scrollDeploySmooth = this.computeScrollDeployProgress(initialScroll);
      this.prevScrollDeploySmooth = this.scrollDeploySmooth;
      if (this.lastResolvedChapter === "in-action") {
        this.fireActive = this.scrollDeploySmooth < 0.68;
        this.blanketDeployed = this.scrollDeploySmooth >= 0.92;
      }
      this.snapTruckNextFrame = true;
    }

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.reducedMotion = this.motionQuery.matches;
    }
    this.isHidden =
      typeof document !== "undefined" && document.visibilityState === "hidden";

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
      const width = Math.max(container.clientWidth || window.innerWidth, 1);
      const height = Math.max(container.clientHeight || window.innerHeight, 1);
      const isMobile = width <= 960;
      const maxDpr = isMobile ? MAX_MOBILE_DPR : MAX_DESKTOP_DPR;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      this.wasMobileViewport = isMobile;
      this.dynamicDprCeiling = maxDpr;
      this.currentDprCap = dpr;

      // Consume cached pre-baked Studio IBL or start parallel prefetch immediately so
      // network download overlaps WebGLRenderer + Hero robot assembly (zero runtime PMREM bake).
      if (!this.initialPrebakedStudioTex) {
        const cachedStudio = getCachedPrebakedIbl("studio");
        if (cachedStudio) {
          this.initialPrebakedStudioTex = cachedStudio;
        } else if (!this.initialPrebakedStudioPromise) {
          this.initialPrebakedStudioPromise = prefetchPrebakedIbl(
            "studio",
            isMobile,
          ).catch(() => null);
        }
      }

      const cfg = CHAPTER_FRAMING_CONFIG;
      this.baseFov =
        width <= cfg.breakpoints.mobileFovMaxWidth
          ? cfg.baseFov.mobile
          : width <= cfg.breakpoints.tabletFovMaxWidth
            ? cfg.baseFov.tablet
            : cfg.baseFov.desktop;
      this.lastResizeW = width;
      this.lastResizeH = height;
      this.lastResizeDpr = dpr;
      this.lastResizeEnvReady = false;

      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      // Avoid synchronous gl.getProgramInfoLog/getShaderInfoLog ANGLE D3D11 main-thread stalls in production
      renderer.debug.checkShaderErrors = Boolean(import.meta.env?.DEV);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.appendChild(renderer.domElement);

      this.renderer = renderer;

      const scene = new THREE.Scene();
      this.scene = scene;

      const initialFov = this.baseFov + 2.5 * this.counterRevealSmooth;
      const camera = new THREE.PerspectiveCamera(initialFov, width / height, 0.04, 28);
      camera.userData.showroomView = true;
      camera.position.copy(this.introCamStart);
      this.camera = camera;

      if (this.reducedMotion || initialScroll > 0.05) {
        this.introElapsed = this.introDuration;
        this.prevRobotZ = 0;
      } else {
        this.prevRobotZ = -0.42;
      }

      this.bindEvents();

      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
      if (typeof IntersectionObserver !== "undefined") {
        this.intersectionObserver = new IntersectionObserver(
          (entries) => {
            const entry = entries[entries.length - 1];
            if (!entry) return;
            // Ignore transient 0x0 initial layout observations
            if (
              entry.boundingClientRect.width === 0 &&
              entry.boundingClientRect.height === 0
            ) {
              return;
            }
            const nextIntersecting = entry.isIntersecting;
            if (this.stageIntersecting !== nextIntersecting) {
              this.stageIntersecting = nextIntersecting;
              if (!this.isStageRenderable()) {
                this.stopLoop();
              } else {
                this.queueShadowsDirty();
                this.pointerDirty = true;
                this.wakeIdle();
              }
            }
          },
          { threshold: 0 },
        );
        this.intersectionObserver.observe(this.container);
      }

      this.lastTime = performance.now();
      this.lastActivityMs = this.lastTime;
      // Split studio environment creation, robot assembly, 1-shader-per-rAF precompile,
      // texture upload, and Frame 1 draw across separate yielded animation frames so Hero
      // boot never blocks the main thread inside a single long task.
      void this.bootstrapFirstFrameAsync(initialScroll);
    } catch {
      this.webglFailed = true;
      this.cleanupPartialInit();
      this.callbacks.onWebGLFallback?.();
    }
  }

  public setBootProgressCallback(cb: BootProgressCallback | null): void {
    this.bootProgressCallback = cb;
    if (!cb) return;
    for (const milestone of this.bootMilestonesFired) {
      const meta = BOOT_MILESTONE_META[milestone];
      cb(meta.progress, meta.label, milestone);
    }
  }

  public setExternalRenderLoop(enabled: boolean): void {
    if (this.webglFailed || this.disposed) return;
    const next = Boolean(enabled);
    if (this.externalRenderLoop === next) return;
    this.externalRenderLoop = next;
    this.lastExternalTimeSec = null;
    if (next) {
      this.stopLoop();
    } else if (
      !this.isHidden &&
      !this.contextLost &&
      this.isStageRenderable() &&
      !this.isIdleSettled
    ) {
      this.startLoop();
    }
  }

  public renderExternalFrame(timeSec?: number): void {
    // Guarantee zero redundant internal RAF whenever externally driven by gsap.ticker
    if (!this.externalRenderLoop || this.rafId !== 0) {
      this.externalRenderLoop = true;
      this.stopLoop();
    }
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      this.isHidden ||
      (typeof document !== "undefined" && document.hidden) ||
      !this.initialShadersReady ||
      !this.isStageRenderable()
    ) {
      return;
    }
    if (this.isIdleSettled) {
      if (typeof timeSec === "number" && Number.isFinite(timeSec)) {
        this.lastExternalTimeSec = timeSec;
      }
      return;
    }

    const now = performance.now();
    // Smooth GPU duty-cycle pacing (~45 FPS max, <= 70% GPU/CPU cap)
    if (now - this.lastRenderedFrameMs < MIN_FRAME_MS) {
      return;
    }
    const vw = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const vh = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const isPortraitMobile = vw <= 960 && vh > 520;
    if (isPortraitMobile && this.mobileSheetExpanded) {
      if (now - this.lastMobileExpandedRenderMs < 55) {
        return;
      }
      this.lastMobileExpandedRenderMs = now;
    }
    this.lastRenderedFrameMs = now;

    let externalRawDt: number | undefined;
    if (typeof timeSec === "number" && Number.isFinite(timeSec)) {
      if (this.lastExternalTimeSec !== null) {
        const deltaSec = timeSec - this.lastExternalTimeSec;
        if (deltaSec >= 0 && deltaSec <= 0.25) {
          externalRawDt = deltaSec;
        }
      }
      this.lastExternalTimeSec = timeSec;
    }

    this.renderFrame(now, externalRawDt);
  }

  public setStageVisible(visible: boolean): void {
    if (this.webglFailed || this.disposed) return;
    const next = Boolean(visible);
    if (this.stageVisible === next) return;
    this.stageVisible = next;
    if (!next) {
      if (!this.forcedHoverId) {
        this.hoveredId = null;
        this.lastHoveredId = null;
        this.cachedHoveredRig = null;
        this.hoveredAnchorObject = null;
        this.hoveredHitObject = null;
        this.telemetryState.hovered.component = null;
        this.telemetryState.hovered.anchorX = 0;
        this.telemetryState.hovered.anchorY = 0;
        this.telemetryState.hovered.visible = false;
        this.componentsSettled = false;
      }
      this.stopLoop();
      return;
    }
    this.queueShadowsDirty();
    this.pointerDirty = true;
    this.wakeIdle();
    if (
      !this.externalRenderLoop &&
      !this.isHidden &&
      !this.contextLost &&
      this.isStageRenderable()
    ) {
      this.startLoop();
    }
  }

  public ensureWiringHarnessAsync(
    includeExplodedSignals = false,
  ): Promise<boolean> {
    if (this.disposed || this.webglFailed || !this.scene || !this.robot) {
      return Promise.resolve(false);
    }
    return this.ensureWiringHarnessBuiltAsync(
      Boolean(includeExplodedSignals),
      false,
    );
  }

  public ensureSecondaryRigsBuilt(): void {
    if (this.disposed || this.webglFailed || !this.scene || !this.robot) {
      return;
    }
    this.secondaryRigsDisposedExplicitly = false;
    this.cancelSecondaryIdleSchedule();
    if (!this.secondaryRigsBuilt) {
      if (!this.precompileUrgent) {
        this.promoteDeferredBuildsUrgent();
      }
      void this.ensureSecondaryRigsBuiltAsync(true);
    }
  }

  public disposeSecondaryRigs(): void {
    this.secondaryRigsDisposedExplicitly = true;
    this.secondaryRigsBuilt = false;
    this.precompileUrgent = false;
    this.secondaryBuildGeneration++;
    this.fireCooktopPromise = null;
    this.kitchenCounterPromise = null;
    this.robotEyePromise = null;
    this.secondaryBuildPromise = null;
    this.wakeIdleDelayResolvers();
    this.cancelSecondaryIdleSchedule();
    this.cancelClothPrewarmSchedule();
    this.robotEyeReadPending = false;
    this.clothPrewarmTicks = 0;
    this.prevShowCooktop = false;
    this.prevSentInductionCooling = -1;

    if (this.robotEye) {
      this.robotEye.camera.removeFromParent();
      this.robotEye.dispose();
      this.robotEye = null;
    }
    this.robotEyeCanvas = null;
    this.robotEyeFrame = null;

    if (this.kitchenCounter) {
      this.kitchenCounter.group.removeFromParent();
      this.kitchenCounter.dispose();
      this.kitchenCounter = null;
    }

    if (this.fireCooktop) {
      const flameLightSlot = this.getFlameLightSlot();
      if (flameLightSlot) {
        flameLightSlot.intensity = 0;
        if (this.scene && flameLightSlot.parent !== this.scene) {
          this.scene.add(flameLightSlot);
        }
      }
      this.fireCooktop.group.removeFromParent();
      this.fireCooktop.dispose();
      this.fireCooktop = null;
    }

    this.shadowsDirty = true;
  }

  public setScrollProgress(
    progress: number,
    opts?: { immediate?: boolean },
  ): void {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    const changed = Math.abs(clamped - this.scrollTarget) > 1e-5;
    this.scrollTarget = clamped;

    if (changed) {
      this.lastScrollOrDragMs = performance.now();
    }
    if (clamped > 0.005) {
      this.markRealUserInteraction();
    }

    // Trigger lazy overlay, wiringHarness, and secondary rig builds progressively without
    // breaking scroll pauses during early chapters; promote urgent only when nearing In Action.
    if (!this.overlayRigsBuilt && clamped >= 0.14) {
      this.ensureOverlayRigsBuilt(false);
    }
    if (
      !this.wiringHarnessExplodedLoaded &&
      clamped >= WIRING_HARNESS_CHAPTER3_TRIGGER
    ) {
      void this.ensureWiringHarnessBuiltAsync(true, clamped >= 0.48);
    }
    if (
      !this.secondaryRigsBuilt &&
      !this.secondaryRigsDisposedExplicitly &&
      clamped >= SECONDARY_SCROLL_TRIGGER
    ) {
      if (clamped >= SECONDARY_URGENT_SCROLL_TRIGGER) {
        this.ensureSecondaryRigsBuilt();
      } else {
        this.cancelSecondaryIdleSchedule();
        void this.ensureSecondaryRigsBuiltAsync(false);
      }
    }

    const nextChapter = this.resolveChapter(clamped);

    // Honor explicit interactive overrides (Replay / Test fire / Scrub / E-stop)
    // until the user scrolls meaningfully again or leaves the action chapter
    if (this.deployActive) {
      this.manualOverrideAnchorScroll = clamped;
    } else if (this.userManualActionOverride && !this.manualStop) {
      const anchorChapter = this.resolveChapter(this.manualOverrideAnchorScroll);
      const leftInAction =
        nextChapter !== "in-action" && anchorChapter === "in-action";
      const movedMeaningfully =
        Math.abs(clamped - this.manualOverrideAnchorScroll) >
        MANUAL_OVERRIDE_SCROLL_RELEASE_DELTA;
      if (leftInAction || movedMeaningfully) {
        this.userManualActionOverride = false;
        this.deployScrub = null;
        this.prevScrollDeploySmooth = this.scrollDeploySmooth;
      }
    }

    // Never allow a clicked/locked component (e.g. wheels) to remain trapped across chapter boundaries
    // or after scrolling > 0.05 away from the locked scroll position
    if (
      this.forcedHoverId !== null &&
      (this.forcedHoverTargetScroll === null ||
        nextChapter !== this.lastResolvedChapter ||
        nextChapter !== this.resolveChapter(this.forcedHoverTargetScroll) ||
        Math.abs(clamped - this.forcedHoverTargetScroll) > 0.08 ||
        Math.abs(clamped - this.forcedHoverTargetScroll) > HOVER_UNLOCK_SCROLL_DELTA)
    ) {
      this.clearHoverLock();
      this.dismissGuardUntilMs = 0;
      this.dismissGuardClientX = Number.NaN;
      this.dismissGuardClientY = Number.NaN;
    } else if (
      this.lastPointerType === "touch" &&
      (nextChapter !== this.lastResolvedChapter || changed)
    ) {
      this.clearTransientTouchHover();
    } else if (
      this.forcedHoverId === null &&
      (nextChapter !== this.lastResolvedChapter ||
        Math.abs(clamped - this.scrollSmooth) > 0.015)
    ) {
      this.dismissGuardUntilMs = 0;
      this.dismissGuardClientX = Number.NaN;
      this.dismissGuardClientY = Number.NaN;
      // Clear unlocked hover cache immediately across fast scroll bursts or chapter jumps so
      // stationary cursors never stay latched on rubber-wheels while scrolling past them.
      if (
        this.hoveredId !== null ||
        this.cachedHoveredRig !== null ||
        this.hoveredHitObject !== null
      ) {
        this.hoveredId = null;
        this.lastHoveredId = null;
        this.cachedHoveredRig = null;
        this.hoveredAnchorObject = null;
        this.hoveredHitObject = null;
        this.telemetryState.hovered.component = null;
        this.telemetryState.hovered.anchorX = 0;
        this.telemetryState.hovered.anchorY = 0;
        this.telemetryState.hovered.visible = false;
        this.componentsSettled = false;
        if (!this.isDragging && this.renderer) {
          this.renderer.domElement.style.cursor = "grab";
        }
      }
      // Only suppress stationary-cursor hover during scroll momentum when the user has NOT moved
      // their canvas pointer after the latest scroll/drag input (prevents Lenis tail momentum
      // from blocking a fresh hover onto a different component right after dismissing wheels).
      if (
        this.lastCanvasPointerMoveMs < this.lastScrollOrDragMs &&
        performance.now() - this.lastCanvasPointerMoveMs > 180
      ) {
        this.suppressHoverUntilMove = true;
        this.suppressOriginClientX = this.lastPointerClientX;
        this.suppressOriginClientY = this.lastPointerClientY;
      }
    }

    if (changed || opts?.immediate) {
      this.pointerDirty = true;
      this.wakeIdle();
    }

    if (opts?.immediate) {
      this.scrollSmooth = clamped;
      this.explodeSmooth =
        this.manualExplodeOverride !== null
          ? this.manualExplodeOverride
          : this.computeExplodeProgress(clamped);
      const rawCounter = this.computeCounterReveal(clamped);
      const chapter = this.resolveChapter(clamped);
      const presetNeedsCounter =
        this.explodeSmooth <= 0.05 &&
        this.activeCameraPreset === "skillet-smother";
      const explicitKitchenOverrideInWhy =
        this.commandDrawerOpen || presetNeedsCounter;
      const inPureWhyStudio =
        chapter === "why-pyro" && !explicitKitchenOverrideInWhy;
      const drawerNeedsCounter =
        chapter !== "meet-pyro" &&
        !inPureWhyStudio &&
        this.explodeSmooth <= 0.05 &&
        (this.commandDrawerOpen ||
          this.deployActive ||
          this.deployScrub !== null);
      this.counterRevealSmooth =
        (chapter === "meet-pyro" && !presetNeedsCounter) || inPureWhyStudio
          ? 0
          : presetNeedsCounter || drawerNeedsCounter
            ? 1
            : rawCounter;
      if (inPureWhyStudio) {
        this.alertLevelSmooth = 0;
      }
      const immediateScrollDeploy = this.computeScrollDeployProgress(clamped);
      this.scrollDeploySmooth = immediateScrollDeploy;
      this.prevScrollDeploySmooth = immediateScrollDeploy;
      if (immediateScrollDeploy < 0.42) {
        this.scrollSteamPuffTriggered = false;
        this.scrollSmotherAge = 0;
      }
      if (
        chapter === "in-action" &&
        !this.manualStop &&
        !this.deployActive &&
        this.deployScrub === null &&
        !this.userManualActionOverride &&
        this.currentScenario === "fire"
      ) {
        this.fireActive = immediateScrollDeploy < 0.68;
        this.blanketDeployed = immediateScrollDeploy >= 0.92;
      }
      this.snapTruckNextFrame = true;
      this.shadowsDirty = true;
      this.pointerDirty = true;
    }
  }

  public setScrollVelocity(v: number): void {
    if (this.webglFailed || this.disposed) return;
    const next = Number.isFinite(v) ? Math.abs(v) : 0;
    this.scrollVelocityTarget = next;
    if (next > 0.05) {
      this.lastScrollOrDragMs = performance.now();
      this.wakeIdle();
    }
  }

  private normalizeSignalBusHighlight(
    bus: SignalBusHighlight | undefined,
  ): SignalBusHighlight {
    if (!bus) return null;
    if (typeof bus === "string") {
      return Object.prototype.hasOwnProperty.call(SIGNAL_BUS_ENDPOINT_IDS, bus)
        ? bus
        : null;
    }
    if (Array.isArray(bus)) {
      const deduped: SignalBusId[] = [];
      for (let i = 0; i < bus.length; i++) {
        const id = bus[i];
        if (
          typeof id === "string" &&
          Object.prototype.hasOwnProperty.call(SIGNAL_BUS_ENDPOINT_IDS, id)
        ) {
          const validBus = id as SignalBusId;
          if (!deduped.includes(validBus)) {
            deduped.push(validBus);
          }
        }
      }
      if (deduped.length === 0) return null;
      return deduped.length === 1 ? deduped[0] : deduped;
    }
    return null;
  }

  private signalBusHighlightsEqual(
    a: SignalBusHighlight,
    b: SignalBusHighlight,
  ): boolean {
    if (a === b) return true;
    if (a === null || b === null) return false;
    if (typeof a === "string" || typeof b === "string") return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  public setHighlightedSignalBus(bus: SignalBusHighlight): void {
    if (this.webglFailed || this.disposed) return;
    const nextHighlight = this.normalizeSignalBusHighlight(bus);
    if (nextHighlight === null) {
      if (this.hoveredSignalBus !== null) {
        this.suppressedHoverSignalBus = this.hoveredSignalBus;
        this.setHoveredSignalBus(null);
      }
    } else {
      this.suppressedHoverSignalBus = null;
      if (
        !this.wiringHarnessExplodedLoaded &&
        (this.explodeSmooth > 0.12 ||
          this.scrollSmooth >= WIRING_HARNESS_CHAPTER3_TRIGGER)
      ) {
        void this.ensureWiringHarnessBuiltAsync(true, true);
      }
    }
    if (this.signalBusHighlightsEqual(this.highlightedSignalBus, nextHighlight)) {
      return;
    }
    // Preserve ongoing this.dataFlowDrawProgress so step/pill bus spotlight changes cross-fade smoothly
    this.highlightedSignalBus = nextHighlight;
    this.componentsSettled = false;
    this.wakeIdle();
  }

  public setHighlightedSignalBuses(
    buses: readonly SignalBusId[] | null,
  ): void {
    this.setHighlightedSignalBus(buses);
  }

  public setMobileSheetExpanded(v: boolean): void {
    if (this.webglFailed || this.disposed) return;
    const next = Boolean(v);
    if (this.mobileSheetExpanded === next) return;
    this.mobileSheetExpanded = next;
    this.lastMobileExpandedRenderMs = -Infinity;
    if (next && this.commandDrawerOpen) {
      this.lastPhoneEyeCaptureTime = -Infinity;
    }
    this.wakeIdle();
  }

  public setActionMode(mode: ActionStageMode): void {
    if (this.webglFailed || this.disposed) return;
    if (mode === "vision" && !this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly) {
      this.ensureSecondaryRigsBuilt();
    }
    if (this.actionMode !== mode) {
      const prevMode = this.actionMode;
      this.actionMode = mode;
      if (mode === "3d" && (prevMode === "film" || prevMode === "vision")) {
        this.mobileInitialEyeCaptured = false;
        this.lastPhoneEyeCaptureTime = -Infinity;
      }
      if (mode === "vision") {
        this.lastVisionEyeCaptureTime = -Infinity;
      }
      if (prevMode === "film") {
        this.componentsSettled = false;
      }
      this.shadowsDirty = true;
      this.wakeIdle();
    }
  }

  public replayIntro(): void {
    if (this.webglFailed || this.disposed) return;
    this.introElapsed = this.reducedMotion ? this.introDuration : 0;
    this.prevRobotZ = this.reducedMotion ? this.chassisNudgeZ : -0.42 + this.chassisNudgeZ;
    this.clearCameraPresetToHero();
    this.isPreviewOrbit = false;
    this.userOrbitDirtyEligible = false;
    this.userYawTarget = 0;
    this.userPitchTarget = 0;
    this.syncOrbitDirty();
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();
  }

  public resetView(): void {
    if (this.webglFailed || this.disposed) return;
    const wasPov = this.roverPovEnabled;
    this.roverPovEnabled = false;
    this.clearCameraPresetToHero();
    this.isPreviewOrbit = false;
    this.userOrbitDirtyEligible = false;
    this.userYawTarget = 0;
    this.userPitchTarget = 0;
    this.syncOrbitDirty();
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();
    if (wasPov) {
      this.callbacks.onRoverPovChange?.(false);
    }
  }

  public setCameraPreset(id: CameraPresetId): void {
    if (this.webglFailed || this.disposed) return;
    const preset = getCameraPreset(id);
    const resolvedId = preset.id;
    const changed = this.activeCameraPreset !== resolvedId;
    const wasPov = this.roverPovEnabled;

    if (
      resolvedId === "skillet-smother" &&
      !this.secondaryRigsBuilt &&
      !this.secondaryRigsDisposedExplicitly
    ) {
      this.ensureSecondaryRigsBuilt();
    }

    this.activeCameraPreset = resolvedId;
    this.presetTarget = preset;
    this.roverPovEnabled = false;
    this.isPreviewOrbit = false;
    this.userOrbitDirtyEligible = false;
    this.userYawTarget = 0;
    this.userPitchTarget = 0;

    if (this.reducedMotion) {
      stepPresetTransition(this.presetState, this.presetTarget, 0, { instant: true });
    }

    this.syncOrbitDirty();
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();

    if (wasPov) {
      this.callbacks.onRoverPovChange?.(false);
    }
    if (changed) {
      this.callbacks.onCameraPresetChange?.(resolvedId);
    }
  }

  public getActiveCameraPreset(): CameraPresetId {
    return this.activeCameraPreset;
  }

  public setRoverPov(enabled: boolean): void {
    if (this.webglFailed || this.disposed) return;
    if (this.roverPovEnabled === enabled) return;
    this.roverPovEnabled = enabled;
    if (enabled) {
      this.clearCameraPresetToHero();
      this.isPreviewOrbit = false;
      this.userOrbitDirtyEligible = false;
      this.userYawTarget = 0;
      this.userPitchTarget = 0;
    }
    this.syncOrbitDirty();
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();
    this.callbacks.onRoverPovChange?.(enabled);
  }

  public isRoverPov(): boolean {
    return this.roverPovEnabled;
  }

  public nudgeOrbit(deltaYaw: number, deltaPitch: number): void {
    if (this.webglFailed || this.disposed) return;
    this.clearCameraPresetToHero();
    this.isPreviewOrbit = false;
    this.userOrbitDirtyEligible = true;
    this.userYawTarget += deltaYaw;
    if (
      this.counterRevealSmooth > 0.5 ||
      this.resolveChapter(this.scrollSmooth) === "in-action"
    ) {
      this.userYawTarget = THREE.MathUtils.clamp(this.userYawTarget, -0.85, 0.85);
    }
    this.userPitchTarget = THREE.MathUtils.clamp(
      this.userPitchTarget + deltaPitch,
      -0.44,
      0.48,
    );
    this.syncOrbitDirty();
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();
  }

  public clearHoverLock(): void {
    this.forcedHoverId = null;
    this.forcedHoverTargetScroll = null;
    this.hoveredId = null;
    this.lastHoveredId = null;
    this.cachedHoveredRig = null;
    this.hoveredAnchorObject = null;
    this.hoveredHitObject = null;
    this.suppressedHoverSignalBus = null;
    this.setHoveredSignalBus(null);
    this.isDragging = false;
    this.touchDragGesture = "undecided";
    this.container.classList.remove("is-dragging");
    this.pointerActive = false;
    this.pointerOverUi = false;
    this.pointerNDC.set(-99, -99);
    // Clear any prior scroll-suppression lock cleanly so moving the pointer onto another
    // component (after X / Escape / scroll) resumes live hovering immediately; use a short
    // non-touch 0px guard only to ignore synthetic pointermove at the exact dismissed point.
    this.suppressHoverUntilMove = false;
    this.suppressOriginClientX = Number.NaN;
    this.suppressOriginClientY = Number.NaN;
    if (
      this.lastPointerType !== "touch" &&
      Number.isFinite(this.lastPointerClientX) &&
      Number.isFinite(this.lastPointerClientY)
    ) {
      this.dismissGuardUntilMs = performance.now() + DISMISS_SYNTHETIC_GUARD_MS;
      this.dismissGuardClientX = this.lastPointerClientX;
      this.dismissGuardClientY = this.lastPointerClientY;
    } else {
      this.dismissGuardUntilMs = 0;
      this.dismissGuardClientX = Number.NaN;
      this.dismissGuardClientY = Number.NaN;
    }
    this.pointerDirty = true;
    this.componentsSettled = false;
    this.telemetryState.hovered.component = null;
    this.telemetryState.hovered.anchorX = 0;
    this.telemetryState.hovered.anchorY = 0;
    this.telemetryState.hovered.visible = false;
    if (this.renderer) {
      this.renderer.domElement.style.cursor = "grab";
    }
    this.wakeIdle();
  }

  /**
   * Re-enables live canvas raycasting at an active desktop pointer position
   * (e.g. immediately after the pointer leaves #component-callout onto another 3D part).
   * Never invoked on explicit dismiss/scroll/touch paths.
   */
  public resumeLiveHoverAt(clientX: number, clientY: number): void {
    const isDesktopViewport =
      !this.wasMobileViewport &&
      (typeof window === "undefined" || window.innerWidth > 960);
    if (
      this.webglFailed ||
      this.disposed ||
      this.isHidden ||
      !this.isStageRenderable() ||
      !this.renderer ||
      !isDesktopViewport ||
      this.forcedHoverId !== null ||
      this.isDragging ||
      this.lastPointerType === "touch" ||
      !Number.isFinite(clientX) ||
      !Number.isFinite(clientY)
    ) {
      return;
    }
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return;
    }
    const topEl =
      typeof document.elementFromPoint === "function"
        ? document.elementFromPoint(clientX, clientY)
        : null;
    const blockingOverlay =
      topEl && topEl !== dom
        ? topEl.closest(UI_OVERLAY_RAYCAST_SELECTOR)
        : null;
    if (
      blockingOverlay &&
      !blockingOverlay.hasAttribute("hidden") &&
      blockingOverlay.getAttribute("aria-hidden") !== "true" &&
      !(
        blockingOverlay.id === "component-callout" &&
        !blockingOverlay.classList.contains("is-active")
      )
    ) {
      return;
    }
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    this.lastPointerClientX = clientX;
    this.lastPointerClientY = clientY;
    this.suppressHoverUntilMove = false;
    this.suppressOriginClientX = Number.NaN;
    this.suppressOriginClientY = Number.NaN;
    this.dismissGuardUntilMs = 0;
    this.dismissGuardClientX = Number.NaN;
    this.dismissGuardClientY = Number.NaN;
    this.hoveredHitObject = null;
    this.hoveredAnchorObject = null;
    this.pointerPx.x = x;
    this.pointerPx.y = y;
    this.pointerNDC.x = (x / rect.width) * 2 - 1;
    this.pointerNDC.y = -(y / rect.height) * 2 + 1;
    this.pointerActive = true;
    this.pointerOverUi = false;
    this.lastCanvasPointerMoveMs = performance.now();
    this.pointerDirty = true;
    this.componentsSettled = false;
    this.wakeIdle();
  }

  private clearTransientTouchHover(): void {
    this.pointerActive = false;
    this.pointerOverUi = false;
    this.pointerNDC.set(-99, -99);
    this.suppressHoverUntilMove = false;
    this.suppressOriginClientX = Number.NaN;
    this.suppressOriginClientY = Number.NaN;
    this.dismissGuardUntilMs = 0;
    this.dismissGuardClientX = Number.NaN;
    this.dismissGuardClientY = Number.NaN;
    this.suppressedHoverSignalBus = null;
    this.setHoveredSignalBus(null);
    if (!this.forcedHoverId) {
      this.hoveredId = null;
      this.lastHoveredId = null;
      this.cachedHoveredRig = null;
      this.hoveredAnchorObject = null;
      this.hoveredHitObject = null;
      this.telemetryState.hovered.component = null;
      this.telemetryState.hovered.anchorX = 0;
      this.telemetryState.hovered.anchorY = 0;
      this.telemetryState.hovered.visible = false;
    }
    this.pointerDirty = true;
    this.componentsSettled = false;
    if (!this.isDragging && this.renderer) {
      this.renderer.domElement.style.cursor = "grab";
    }
  }

  public setFocusedComponent(id: string | null): void {
    if (id === null) {
      this.clearHoverLock();
      return;
    }
    this.forcedHoverId = id;
    this.forcedHoverTargetScroll = this.scrollTarget;
    this.suppressHoverUntilMove = false;
    this.suppressOriginClientX = Number.NaN;
    this.suppressOriginClientY = Number.NaN;
    this.dismissGuardUntilMs = 0;
    this.dismissGuardClientX = Number.NaN;
    this.dismissGuardClientY = Number.NaN;
    this.hoveredAnchorObject = null;
    this.hoveredHitObject = null;
    this.pointerDirty = true;
    this.componentsSettled = false;
    this.wakeIdle();
  }

  public focusComponentAngle(componentId: string): void {
    if (this.webglFailed || this.disposed) return;
    const meta = ROBOT_COMPONENTS.find((c) => c.id === componentId);
    if (!meta) return;

    this.clearCameraPresetToHero();
    this.isPreviewOrbit = false;
    this.userOrbitDirtyEligible = false;
    const [yaw, pitch] = meta.focusAngles;
    this.userYawTarget = yaw;
    this.userPitchTarget = THREE.MathUtils.clamp(pitch, -0.44, 0.48);
    this.syncOrbitDirty();
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();
  }

  public previewComponentAngle(componentId: string | null): boolean {
    if (this.webglFailed || this.disposed) return false;
    if (!componentId) {
      if (this.isPreviewOrbit) {
        this.isPreviewOrbit = false;
        this.userOrbitDirtyEligible = false;
        this.userYawTarget = 0;
        this.userPitchTarget = 0;
        this.syncOrbitDirty();
        this.shadowsDirty = true;
        this.pointerDirty = true;
        this.wakeIdle();
      }
      return false;
    }
    if (this.orbitDirty && !this.isPreviewOrbit) return false;
    const meta = ROBOT_COMPONENTS.find((c) => c.id === componentId);
    if (!meta) return false;

    this.clearCameraPresetToHero();
    const [yaw, pitch] = meta.focusAngles;
    this.userYawTarget = yaw;
    this.userPitchTarget = THREE.MathUtils.clamp(pitch, -0.44, 0.48);
    this.isPreviewOrbit = true;
    this.userOrbitDirtyEligible = false;
    this.syncOrbitDirty();
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();
    return true;
  }

  public pickSignalBusAt(clientX: number, clientY: number): SignalBusId | null {
    if (
      !this.robot ||
      !this.camera ||
      !this.renderer ||
      !this.explodedSignalsActive ||
      this.webglFailed ||
      this.disposed
    ) {
      return null;
    }
    const signalProxies = this.getSignalHitProxies();
    if (signalProxies.length === 0) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.tempPickNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.camera.updateMatrixWorld();
    this.robot.root.updateMatrixWorld();
    this.raycaster.setFromCamera(this.tempPickNdc, this.camera);
    const sigHits = this.raycaster.intersectObjects(signalProxies, false);
    for (const hit of sigHits) {
      if (!this.isObjectWorldVisible(hit.object)) continue;
      const bus = this.extractSignalBus(hit.object);
      if (bus) return bus;
    }
    return null;
  }

  public pickComponentAt(clientX: number, clientY: number): string | null {
    if (!this.robot || !this.camera || !this.renderer || this.webglFailed || this.disposed) {
      return null;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.tempPickNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.camera.updateMatrixWorld();
    this.robot.root.updateMatrixWorld();
    this.raycaster.setFromCamera(this.tempPickNdc, this.camera);
    if (this.explodedSignalsActive) {
      const signalProxies = this.getSignalHitProxies();
      if (signalProxies.length > 0) {
        const sigHits = this.raycaster.intersectObjects(signalProxies, false);
        for (const hit of sigHits) {
          if (!this.isObjectWorldVisible(hit.object)) continue;
          if (this.extractSignalBus(hit.object)) {
            return null;
          }
        }
      }
    }
    const hits = this.raycaster.intersectObjects(this.robot.hitProxies, false);
    if (hits.length > 0) {
      return (hits[0].object.userData.componentId as string) || null;
    }
    if (
      this.cachedHoveredRig &&
      this.hoveredHitObject &&
      this.hoveredHitObject.parent &&
      !this.suppressHoverUntilMove &&
      this.hoveredId === this.cachedHoveredRig.meta.id &&
      (this.hoveredHitObject.userData?.componentId as string | undefined) ===
        this.cachedHoveredRig.meta.id &&
      this.cachedHoveredRig.hoverAmount > 0.01
    ) {
      const liftY =
        ((this.cachedHoveredRig.group.userData.lastHoverLiftY as number) || 0) *
        this.robot.root.scale.y;
      if (liftY > 1e-4) {
        this.raycaster.ray.origin.y += liftY;
        const unliftedHits = this.raycaster.intersectObject(
          this.hoveredHitObject,
          false,
        );
        this.raycaster.ray.origin.y -= liftY;
        if (
          unliftedHits.length > 0 &&
          this.isObjectWorldVisible(this.hoveredHitObject)
        ) {
          return this.cachedHoveredRig.meta.id;
        }
      }
    }
    return null;
  }

  public setSensorOverlay(on: boolean): void {
    if (this.webglFailed || this.disposed) return;
    this.sensorOverlayEnabled = Boolean(on);
    if (this.sensorOverlayEnabled && !this.sensorOverlay) {
      void this.ensureSensorOverlayBuiltAsync();
    }
    this.sensorOverlay?.setEnabled(this.sensorOverlayEnabled);
    const coneVis = this.sensorOverlayEnabled && !this.isExportingGLB;
    if (this.ultrasonicConePivot) this.ultrasonicConePivot.visible = coneVis;
    if (this.cameraFrustumGroup) this.cameraFrustumGroup.visible = coneVis;
    this.wakeIdle();
  }

  public setCadGuides(on: boolean): void {
    if (this.webglFailed || this.disposed) return;
    this.cadGuidesEnabled = Boolean(on);
    if (this.cadGuidesEnabled && !this.explodedGuides) {
      void this.ensureExplodedGuidesBuiltAsync();
    }
    this.explodedGuides?.setEnabled(this.cadGuidesEnabled);
    this.wakeIdle();
  }

  public setVisionPreviewMode(mode: RobotEyeFilter, active: boolean): void {
    if (this.webglFailed || this.disposed) return;
    const modeChanged = this.visionPreviewMode !== mode;
    const activeChanged = this.aiVisionActive !== active;
    this.visionPreviewMode = mode;
    this.aiVisionActive = active;
    if (active && !this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly) {
      this.ensureSecondaryRigsBuilt();
    }
    if (this.robotEye) {
      this.robotEye.active = active || this.commandDrawerOpen;
    }
    if (!active && !this.commandDrawerOpen) {
      this.robotEyeCanvas = null;
      this.robotEyeFrame = null;
      this.wakeIdle();
      return;
    }
    this.wakeIdle();
    // Immediately refresh robotEye offscreen buffer when switching filter or activating
    if (
      active &&
      (modeChanged || activeChanged || !this.robotEyeFrame) &&
      this.explodeSmooth <= 0.05 &&
      !this.contextLost &&
      !this.isHidden &&
      this.isStageRenderable()
    ) {
      this.lastVisionEyeCaptureTime = performance.now();
      this.renderRobotEyePass(this.lastActiveFireIntensity);
    } else if (!active && this.commandDrawerOpen) {
      this.mobileInitialEyeCaptured = false;
      this.lastPhoneEyeCaptureTime = -Infinity;
    }
  }

  public setThermalPalette(palette: ThermalPalette): void {
    if (this.webglFailed || this.disposed) return;
    this.pendingThermalPalette = palette;
    if (!this.robotEye) return;
    this.robotEye.setThermalPalette(palette);
    this.wakeIdle();
    if (
      this.aiVisionActive &&
      this.visionPreviewMode === "thermal" &&
      this.explodeSmooth <= 0.05 &&
      !this.contextLost &&
      !this.isHidden &&
      this.isStageRenderable()
    ) {
      this.lastVisionEyeCaptureTime = performance.now();
      this.renderRobotEyePass(this.lastActiveFireIntensity);
    }
  }

  public sampleThermalTempAt(hudX: number, hudY: number): ThermalSample | null {
    if (this.webglFailed || this.disposed || !this.robotEye) return null;
    return this.robotEye.sampleTempAt(hudX, hudY);
  }

  public getBusTelemetryAnchor(bus: SignalBusId, out: THREE.Vector3): boolean {
    if (this.webglFailed || this.disposed || !this.robot || !this.explodedSignalsActive) {
      return false;
    }
    const robotWithTelemetry = this.robot as BuiltFreenoveRobot & {
      getBusTelemetryAnchor?: (bus: SignalBusId, out: THREE.Vector3) => boolean;
    };
    return robotWithTelemetry.getBusTelemetryAnchor
      ? robotWithTelemetry.getBusTelemetryAnchor(bus, out)
      : false;
  }

  public getProjectedSignalTelemetry(
    busesOverride?: readonly SignalBusId[] | null,
  ): Array<{
    bus: SignalBusId;
    x: number;
    y: number;
    visible: boolean;
  }> {
    if (
      this.webglFailed ||
      this.disposed ||
      !this.robot ||
      !this.camera ||
      !this.explodedSignalsActive
    ) {
      return [];
    }
    let buses: readonly SignalBusId[];
    if (busesOverride !== undefined) {
      if (!busesOverride || busesOverride.length === 0) return [];
      buses = busesOverride;
    } else {
      const effectiveBus: SignalBusHighlight =
        this.hoveredSignalBus ?? this.highlightedSignalBus;
      if (effectiveBus === null) return [];
      buses = typeof effectiveBus === "string" ? [effectiveBus] : effectiveBus;
      if (buses.length === 0) return [];
    }

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return [];

    const projected: ProjectedSignalTelemetry[] = [];
    const seen = new Set<SignalBusId>();
    for (const bus of buses) {
      if (seen.has(bus)) continue;
      seen.add(bus);
      if (!this.getBusTelemetryAnchor(bus, this.tempVec)) {
        projected.push({ bus, x: 0, y: 0, visible: false });
        continue;
      }
      this.tempVec.project(this.camera);
      const x = (this.tempVec.x * 0.5 + 0.5) * w;
      const y = (-this.tempVec.y * 0.5 + 0.5) * h;
      const visible =
        this.tempVec.z >= -1 &&
        this.tempVec.z <= 1 &&
        x >= -40 &&
        x <= w + 40 &&
        y >= -40 &&
        y <= h + 40;
      projected.push({ bus, x, y, visible });
    }
    return projected;
  }

  public getRobotEyeFrame(): RobotEyeFrame | null {
    if (
      this.webglFailed ||
      this.disposed ||
      (!this.aiVisionActive && !this.commandDrawerOpen)
    ) {
      return null;
    }
    return this.robotEyeFrame;
  }

  public getRobotEyeCanvas(): HTMLCanvasElement | null {
    if (
      this.webglFailed ||
      this.disposed ||
      (!this.aiVisionActive && !this.commandDrawerOpen)
    ) {
      return null;
    }
    return this.robotEyeFrame?.canvas ?? this.robotEyeCanvas;
  }

  public captureStudioSnapshot(): string | null {
    if (
      !this.renderer ||
      !this.scene ||
      !this.camera ||
      this.webglFailed ||
      this.contextLost ||
      this.disposed
    ) {
      return null;
    }
    const gl = this.renderer.getContext();
    if (!gl || gl.isContextLost()) {
      return null;
    }

    const robot = this.robot;
    const prevWristX = robot ? robot.wristGroup.rotation.x : 0;
    const prevUpperJawX = robot ? robot.upperJawGroup.rotation.x : 0;
    const prevLowerJawX = robot ? robot.lowerJawGroup.rotation.x : 0;
    const prevBlanketPivotVis = robot ? robot.blanketPivotGroup.visible : true;

    try {
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL("image/jpeg", 0.9);
    } catch {
      return null;
    } finally {
      if (robot) {
        robot.wristGroup.rotation.x = prevWristX;
        robot.upperJawGroup.rotation.x = prevUpperJawX;
        robot.lowerJawGroup.rotation.x = prevLowerJawX;
        robot.blanketPivotGroup.visible = prevBlanketPivotVis;
      }
    }
  }

  public captureMultiAngleSnapshots(): { chassis: string; arm: string; vision: string } | null {
    if (
      !this.renderer ||
      !this.scene ||
      !this.camera ||
      !this.robot ||
      !this.env ||
      this.webglFailed ||
      this.contextLost ||
      this.disposed
    ) {
      return null;
    }
    const gl = this.renderer.getContext();
    if (!gl || gl.isContextLost()) {
      return null;
    }

    const cam = this.camera;
    const robot = this.robot;

    // Save live camera state
    const prevCamPos = cam.position.clone();
    const prevCamQuat = cam.quaternion.clone();
    const prevCamFov = cam.fov;
    const hadViewOffset = this.prevViewOffsetY !== 0;
    const savedViewOffsetY = this.prevViewOffsetY;
    const savedViewOffsetW = this.prevViewOffsetW;
    const savedViewOffsetH = this.prevViewOffsetH;
    if (hadViewOffset) {
      cam.clearViewOffset();
    }

    // Save live robot root & actuator poses
    const prevRootPos = robot.root.position.clone();
    const prevRootRot = robot.root.rotation.clone();
    const prevHeadYaw = robot.headPanGroup.rotation.y;
    const prevCamTilt = robot.cameraTiltGroup.rotation.x;
    const prevShoulderX = robot.armShoulderGroup.rotation.x;
    const prevElbowX = robot.armElbowGroup.rotation.x;
    const prevWristX = robot.wristGroup.rotation.x;
    const prevUpperJawX = robot.upperJawGroup.rotation.x;
    const prevLowerJawX = robot.lowerJawGroup.rotation.x;
    const prevBlanketPivotX = robot.blanketPivotGroup.rotation.x;
    const prevBlanketPivotPos = robot.blanketPivotGroup.position.clone();
    const prevBlanketPivotVis = robot.blanketPivotGroup.visible;
    const prevBlanketMeshVis = robot.blanketMesh.visible;
    const prevWiringVis = robot.wiringHarnessGroup ? robot.wiringHarnessGroup.visible : true;
    const prevWiringAlpha = this.prevWiringHarnessAlpha;
    const prevExplodedSignalVis = robot.explodedSignalGroup
      ? robot.explodedSignalGroup.visible
      : false;

    // Save overlay, cooktop & kitchen counter visibility
    const prevCooktopVis = this.fireCooktop ? this.fireCooktop.group.visible : false;
    const prevCounterReveal = this.counterRevealSmooth;
    const prevSensorVis = this.sensorOverlay ? this.sensorOverlay.group.visible : false;
    const prevUltrasonicConeVis = this.ultrasonicConePivot ? this.ultrasonicConePivot.visible : false;
    const prevCameraFrustumVis = this.cameraFrustumGroup ? this.cameraFrustumGroup.visible : false;
    const prevGuidesVis = this.explodedGuides ? this.explodedGuides.group.visible : false;

    // Save exploded component poses & material tints so close-ups are always crisp assembled studio shots
    const savedWheelPos = this.wheelPivotEntries.map((entry) => ({
      x: entry.group.position.x,
      z: entry.group.position.z,
      rotY: entry.group.rotation.y,
    }));
    const savedMotorPos = this.motorGroupEntries.map((entry) => ({
      x: entry.group.position.x,
      z: entry.group.position.z,
    }));
    const savedStandoffPos = this.standoffMeshEntries.map((entry) => ({
      x: entry.obj.position.x,
      z: entry.obj.position.z,
    }));
    const savedStrapRots = this.stowedStrapPivots.map((entry) => ({
      x: entry.pivot.rotation.x,
      z: entry.pivot.rotation.z,
    }));
    const savedComponents = robot.components.map((rig) => {
      const pivot = getComponentPivotGroup(rig);
      return {
        pos: rig.group.position.clone(),
        rot: pivot.rotation.clone(),
        scale: pivot.scale.clone(),
        mats: rig.materials.map((rec) => ({
          color: rec.mat.color.clone(),
          emissive: rec.mat.emissive ? rec.mat.emissive.clone() : null,
          emissiveIntensity: rec.mat.emissiveIntensity,
        })),
      };
    });

    const aspect = Math.max(cam.aspect, 0.5);
    const portraitScale = aspect < 1.0 ? Math.min(1.52, 1.04 / aspect) : 1.0;

    const renderStudioAngle = (
      pos: [number, number, number],
      target: [number, number, number],
      fov: number,
    ): string => {
      const tx = target[0];
      const ty = target[1];
      const tz = target[2];
      cam.position.set(
        tx + (pos[0] - tx) * portraitScale,
        ty + (pos[1] - ty) * portraitScale,
        tz + (pos[2] - tz) * portraitScale,
      );
      cam.fov = fov;
      cam.updateProjectionMatrix();
      cam.lookAt(tx, ty, tz);
      cam.updateMatrixWorld(true);
      this.renderer!.render(this.scene!, cam);
      return this.renderer!.domElement.toDataURL("image/jpeg", 0.9);
    };

    try {
      // Stage clean studio lighting & assembled rover at world origin
      robot.root.position.set(0, 0, 0);
      robot.root.rotation.set(0, 0, 0);
      robot.headPanGroup.rotation.y = 0;
      robot.cameraTiltGroup.rotation.x = 0.03;
      robot.armShoulderGroup.rotation.x = 0;
      robot.armElbowGroup.rotation.x = 0;
      robot.wristGroup.rotation.x = this.wristBaseX;
      robot.upperJawGroup.rotation.x = this.upperJawBaseX;
      robot.lowerJawGroup.rotation.x = this.lowerJawBaseX;
      robot.blanketPivotGroup.rotation.x = this.blanketPivotBaseRotX;
      robot.blanketPivotGroup.position.copy(this.blanketPivotBasePos);
      robot.blanketPivotGroup.visible = true;
      robot.blanketMesh.visible = true;
      if (robot.wiringHarnessGroup) {
        robot.wiringHarnessGroup.visible = true;
        this.applyWiringHarnessOpacity(1);
      }
      if (robot.explodedSignalGroup) {
        robot.explodedSignalGroup.visible = false;
      }

      for (const entry of this.wheelPivotEntries) {
        entry.group.position.x = entry.baseX;
        entry.group.position.z = entry.baseZ;
        entry.group.rotation.y = 0;
      }
      for (const entry of this.motorGroupEntries) {
        entry.group.position.x = entry.baseX;
        entry.group.position.z = entry.baseZ;
      }
      for (const entry of this.standoffMeshEntries) {
        entry.obj.position.x = entry.baseX;
        entry.obj.position.z = entry.baseZ;
      }
      for (const entry of this.stowedStrapPivots) {
        entry.pivot.rotation.x = 0;
        entry.pivot.rotation.z = 0;
      }
      for (const rig of robot.components) {
        const pivot = getComponentPivotGroup(rig);
        rig.group.position.set(0, 0, 0);
        pivot.rotation.set(0, 0, 0);
        pivot.scale.setScalar(1);
        for (const rec of rig.materials) {
          rec.mat.color.copy(rec.baseColor);
          if (
            rec.mat.emissive &&
            rec.mat !== robot.unoStatusLed &&
            rec.mat !== robot.unoLedMatrixMat
          ) {
            rec.mat.emissive.copy(rec.baseEmissive);
            rec.mat.emissiveIntensity = rec.baseEmissiveIntensity;
          }
        }
      }

      if (this.fireCooktop) this.fireCooktop.setVisible(false);
      if (this.kitchenCounter) this.kitchenCounter.setRevealProgress(0);
      if (this.sensorOverlay) this.sensorOverlay.group.visible = false;
      if (this.ultrasonicConePivot) this.ultrasonicConePivot.visible = false;
      if (this.cameraFrustumGroup) this.cameraFrustumGroup.visible = false;
      if (this.explodedGuides) this.explodedGuides.group.visible = false;
      this.syncAllOptionalGroupMatrixAutoUpdate();

      this.env.update(this.elapsed, 1, 0, 0, 0, 0, true, 0, 0, 0, 0);
      robot.root.updateMatrixWorld(true);
      this.renderer.shadowMap.needsUpdate = true;

      // 1: UNO Q & Upper Deck 3/4 (aligned with -X, +Z studio baseline)
      const chassis = renderStudioAngle([-0.34, 0.34, 0.36], [0.0, 0.13, 0.01], 32);
      // 2: Suppression Arm & Folded 14×14″ Blanket side-3/4
      const arm = renderStudioAngle([-0.46, 0.30, 0.16], [0.0, 0.22, 0.02], 34);
      // 3: Front AI Camera & HC-SR04 Ultrasonic macro (aimed directly at y = 0.092 sensor stack)
      const vision = renderStudioAngle([-0.14, 0.135, 0.44], [0.0, 0.092, 0.132], 30);

      return { chassis, arm, vision };
    } catch {
      return null;
    } finally {
      // Immediately restore exact live camera, robot, overlays, and studio lighting state
      robot.root.position.copy(prevRootPos);
      robot.root.rotation.copy(prevRootRot);
      robot.headPanGroup.rotation.y = prevHeadYaw;
      robot.cameraTiltGroup.rotation.x = prevCamTilt;
      robot.armShoulderGroup.rotation.x = prevShoulderX;
      robot.armElbowGroup.rotation.x = prevElbowX;
      robot.wristGroup.rotation.x = prevWristX;
      robot.upperJawGroup.rotation.x = prevUpperJawX;
      robot.lowerJawGroup.rotation.x = prevLowerJawX;
      robot.blanketPivotGroup.rotation.x = prevBlanketPivotX;
      robot.blanketPivotGroup.position.copy(prevBlanketPivotPos);
      robot.blanketPivotGroup.visible = prevBlanketPivotVis;
      robot.blanketMesh.visible = prevBlanketMeshVis;
      if (robot.wiringHarnessGroup) {
        robot.wiringHarnessGroup.visible = prevWiringVis;
        this.applyWiringHarnessOpacity(prevWiringAlpha);
      }
      if (robot.explodedSignalGroup) {
        robot.explodedSignalGroup.visible = prevExplodedSignalVis;
      }

      for (let i = 0; i < this.wheelPivotEntries.length; i++) {
        this.wheelPivotEntries[i].group.position.x = savedWheelPos[i].x;
        this.wheelPivotEntries[i].group.position.z = savedWheelPos[i].z;
        this.wheelPivotEntries[i].group.rotation.y = savedWheelPos[i].rotY;
      }
      for (let i = 0; i < this.motorGroupEntries.length; i++) {
        this.motorGroupEntries[i].group.position.x = savedMotorPos[i].x;
        this.motorGroupEntries[i].group.position.z = savedMotorPos[i].z;
      }
      for (let i = 0; i < this.standoffMeshEntries.length; i++) {
        this.standoffMeshEntries[i].obj.position.x = savedStandoffPos[i].x;
        this.standoffMeshEntries[i].obj.position.z = savedStandoffPos[i].z;
      }
      for (let i = 0; i < this.stowedStrapPivots.length; i++) {
        this.stowedStrapPivots[i].pivot.rotation.x = savedStrapRots[i].x;
        this.stowedStrapPivots[i].pivot.rotation.z = savedStrapRots[i].z;
      }
      for (let i = 0; i < robot.components.length; i++) {
        const rig = robot.components[i];
        const pivot = getComponentPivotGroup(rig);
        const snap = savedComponents[i];
        rig.group.position.copy(snap.pos);
        pivot.rotation.copy(snap.rot);
        pivot.scale.copy(snap.scale);
        for (let m = 0; m < rig.materials.length; m++) {
          const rec = rig.materials[m];
          const mSnap = snap.mats[m];
          rec.mat.color.copy(mSnap.color);
          if (rec.mat.emissive && mSnap.emissive) {
            rec.mat.emissive.copy(mSnap.emissive);
            rec.mat.emissiveIntensity = mSnap.emissiveIntensity;
          }
        }
      }

      if (this.fireCooktop) this.fireCooktop.setVisible(prevCooktopVis);
      if (this.kitchenCounter) {
        this.kitchenCounter.setRevealProgress(prevCounterReveal);
        (
          this.kitchenCounter as KitchenCounterRig & {
            setRobotZ?: (robotZ: number) => void;
          }
        ).setRobotZ?.(robot.root.position.z);
      }
      if (this.sensorOverlay) this.sensorOverlay.group.visible = prevSensorVis;
      if (this.ultrasonicConePivot) this.ultrasonicConePivot.visible = prevUltrasonicConeVis;
      if (this.cameraFrustumGroup) this.cameraFrustumGroup.visible = prevCameraFrustumVis;
      if (this.explodedGuides) this.explodedGuides.group.visible = prevGuidesVis;
      this.syncAllOptionalGroupMatrixAutoUpdate();
      this.componentsSettled = false;

      const introT = this.introElapsed / this.introDuration;
      this.env.update(
        this.elapsed,
        introT,
        this.explodeSmooth,
        this.pointerSmooth.x,
        this.pointerSmooth.y,
        this.alertLevelSmooth,
        this.reducedMotion,
        robot.root.position.z,
        0,
        robot.root.rotation.y,
        prevCounterReveal,
      );

      cam.position.copy(prevCamPos);
      cam.quaternion.copy(prevCamQuat);
      cam.fov = prevCamFov;
      if (hadViewOffset && savedViewOffsetW > 0 && savedViewOffsetH > 0) {
        cam.setViewOffset(
          savedViewOffsetW,
          savedViewOffsetH,
          0,
          savedViewOffsetY,
          savedViewOffsetW,
          savedViewOffsetH,
        );
      } else {
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld(true);
      robot.root.updateMatrixWorld(true);

      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = true;
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setStandoffCm(cm: number): void {
    if (this.webglFailed || this.disposed) return;
    this.standoffCmTarget = THREE.MathUtils.clamp(cm, 35, 60);
    this.mobileInitialEyeCaptured = false;
    this.mobileEyeSettleTimer = 0.22;
    this.lastPhoneEyeCaptureTime = -Infinity;
    this.lastVisionEyeCaptureTime = -Infinity;
    this.shadowsDirty = true;
    this.wakeIdle();
  }

  public setManualExplodeOverride(val: number | null): void {
    if (this.webglFailed || this.disposed) return;
    this.manualExplodeOverride = val === null ? null : THREE.MathUtils.clamp(val, 0, 1);
    if (val !== null && val > 0.01) {
      if (!this.overlayRigsBuilt) {
        this.ensureOverlayRigsBuilt(true);
      }
      if (!this.wiringHarnessExplodedLoaded && val > 0.12) {
        void this.ensureWiringHarnessBuiltAsync(true, true);
      }
    }
    this.shadowsDirty = true;
    this.pointerDirty = true;
    this.wakeIdle();
  }

  public setExplodeOverride(val: number | null): void {
    this.setManualExplodeOverride(val);
  }

  public setXRayMode(on: boolean): void {
    if (this.webglFailed || this.disposed) return;
    if (this.xrayMode !== on) {
      this.xrayMode = on;
      if (on && !this.wiringHarnessStaticLoaded) {
        void this.ensureWiringHarnessBuiltAsync(false, true);
      }
      this.robot?.setXRayMode(on);
      this.shadowsDirty = true;
      this.wakeIdle();
    }
  }

  public setSignalFlow(on: boolean): void {
    if (this.webglFailed || this.disposed) return;
    this.signalFlowEnabled = on;
    if (on && !this.wiringHarnessExplodedLoaded) {
      void this.ensureWiringHarnessBuiltAsync(true, true);
    }
    if (!on && this.signalFlowOverride !== true) {
      this.dataFlowDrawProgress = 0;
      this.robot?.updateSignalFlow(this.elapsed, false);
      this.robot?.updateExplodedSignalFlow(this.elapsed, false, this.explodeSmooth, null, false, 0);
      this.explodedSignalsActive = false;
      this.prevExplodedSignalsActive = false;
      this.suppressedHoverSignalBus = null;
      this.setHoveredSignalBus(null);
    }
    this.wakeIdle();
  }

  public setSignalFlowOverride(v: boolean | null): void {
    if (this.webglFailed || this.disposed) return;
    if (this.signalFlowOverride === v) return;
    this.signalFlowOverride = v;
    if (v === true && !this.wiringHarnessExplodedLoaded) {
      void this.ensureWiringHarnessBuiltAsync(true, true);
    }
    if (v === false) {
      this.dataFlowDrawProgress = 0;
      this.robot?.updateSignalFlow(this.elapsed, false);
      this.robot?.updateExplodedSignalFlow(this.elapsed, false, this.explodeSmooth, null, false, 0);
      this.explodedSignalsActive = false;
      this.prevExplodedSignalsActive = false;
      this.suppressedHoverSignalBus = null;
      this.setHoveredSignalBus(null);
    }
    this.wakeIdle();
  }

  private markManualActionOverride(): void {
    this.userManualActionOverride = true;
    this.manualOverrideAnchorScroll = this.scrollTarget;
  }

  public setScenario(scenario: FireScenario): void {
    if (this.webglFailed || this.disposed) return;
    this.currentScenario = scenario;
    if (scenario !== "fire" || this.resolveChapter(this.scrollTarget) === "in-action") {
      this.markManualActionOverride();
    }
    if (!this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly) {
      this.ensureSecondaryRigsBuilt();
    }
    this.fireCooktop?.setScenario(scenario);

    this.deployActive = false;
    this.deployElapsed = 0;
    this.deployScrub = null;
    this.steamPuffTriggered = false;
    this.scrollSteamPuffTriggered = false;
    this.scrollSmotherAge = 0;
    this.deployCompletedNotified = false;
    this.blanketDeployed = false;

    this.fireCooktop?.setBlanketDrape(0);
    this.resetInductionCooling();
    if (this.robot?.blanketPivotGroup) {
      this.robot.blanketPivotGroup.visible = true;
    }
    if (this.robot?.blanketMesh) {
      this.robot.blanketMesh.visible = true;
    }

    if (scenario === "fire") {
      this.fireActive = true;
      this.fireIntensity = 1;
      if (!this.manualStop) {
        this.robotState = "fire_detected";
      }
      this.emitLiveConfidence(96.4);
    } else {
      this.fireActive = false;
      this.fireIntensity = 0;
      if (!this.manualStop) {
        this.robotState = this.scanTimer > 0 ? "scanning" : "patrolling";
      }
      this.emitLiveConfidence(0.0);
    }
    this.mobileInitialEyeCaptured = false;
    this.lastPhoneEyeCaptureTime = -Infinity;
    this.lastVisionEyeCaptureTime = -Infinity;
    this.shadowsDirty = true;
    this.wakeIdle();
  }

  public setZoneStation(zoneId: string): void {
    if (this.webglFailed || this.disposed) return;
    this.pendingZoneStation = zoneId;
    this.fireCooktop?.setZoneStation(zoneId);
    this.kitchenCounter?.setZone(zoneId);
    this.mobileInitialEyeCaptured = false;
    this.mobileEyeSettleTimer = 0.22;
    this.lastPhoneEyeCaptureTime = -Infinity;
    this.lastVisionEyeCaptureTime = -Infinity;
    this.shadowsDirty = true;
    this.wakeIdle();
  }

  public setSlowMo(slow: boolean): void {
    this.slowMo = slow;
  }

  public setDeployScrub(progress: number | null): void {
    if (this.webglFailed || this.disposed) return;
    if (
      progress !== null &&
      !this.secondaryRigsBuilt &&
      !this.secondaryRigsDisposedExplicitly
    ) {
      this.ensureSecondaryRigsBuilt();
    }
    const cooktopWithSmother = this.fireCooktop as
      | (FireCooktopRig & { setSmotherAge?: (ageSec: number) => void })
      | null;
    if (progress === null) {
      this.deployScrub = null;
      this.shadowsDirty = true;
      this.wakeIdle();
      return;
    }
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    this.markManualActionOverride();
    this.deployScrub = p;
    this.deployActive = false;
    const t = p * DEPLOY_DURATION;
    this.deployElapsed = t;
    if (t < 1.24) {
      this.steamPuffTriggered = false;
      cooktopWithSmother?.setSmotherAge?.(-1);
    } else if (cooktopWithSmother?.setSmotherAge) {
      this.steamPuffTriggered = true;
      cooktopWithSmother.setSmotherAge(t - 1.24);
    }
    this.shadowsDirty = true;
    this.wakeIdle();
  }

  public async exportGLB(): Promise<void> {
    if (!this.robot || this.webglFailed || this.disposed || this.isExportingGLB) return;

    this.isExportingGLB = true;
    const prevSensorVis = this.sensorOverlay ? this.sensorOverlay.group.visible : false;
    const prevUltrasonicConeVis = this.ultrasonicConePivot ? this.ultrasonicConePivot.visible : false;
    const prevCameraFrustumVis = this.cameraFrustumGroup ? this.cameraFrustumGroup.visible : false;
    const prevGuidesVis = this.explodedGuides ? this.explodedGuides.group.visible : false;
    const prevExplodedSignalVis = this.robot.explodedSignalGroup
      ? this.robot.explodedSignalGroup.visible
      : false;
    const prevCooktopVis = this.fireCooktop ? this.fireCooktop.group.visible : false;
    const prevCounterVis = this.kitchenCounter ? this.kitchenCounter.group.visible : false;
    const eyeCamParent = this.robotEye?.camera.parent ?? null;

    let result: ArrayBuffer | { [key: string]: unknown };
    try {
      const { GLTFExporter } = await import(
        "three/examples/jsm/exporters/GLTFExporter.js"
      );
      if (this.disposed || !this.robot) return;
      const exporter = new GLTFExporter();

      if (this.sensorOverlay) this.sensorOverlay.group.visible = false;
      if (this.ultrasonicConePivot) this.ultrasonicConePivot.visible = false;
      if (this.cameraFrustumGroup) this.cameraFrustumGroup.visible = false;
      if (this.explodedGuides) this.explodedGuides.group.visible = false;
      if (this.robot.explodedSignalGroup) this.robot.explodedSignalGroup.visible = false;
      if (this.fireCooktop) this.fireCooktop.setVisible(false);
      if (this.kitchenCounter) this.kitchenCounter.group.visible = false;
      if (this.robotEye && eyeCamParent) {
        eyeCamParent.remove(this.robotEye.camera);
      }

      result = await exporter.parseAsync(this.robot.root, {
        binary: true,
        onlyVisible: true,
      });
    } finally {
      this.isExportingGLB = false;
      if (this.sensorOverlay) this.sensorOverlay.group.visible = prevSensorVis;
      if (this.ultrasonicConePivot) this.ultrasonicConePivot.visible = prevUltrasonicConeVis;
      if (this.cameraFrustumGroup) this.cameraFrustumGroup.visible = prevCameraFrustumVis;
      if (this.explodedGuides) this.explodedGuides.group.visible = prevGuidesVis;
      if (this.robot?.explodedSignalGroup) {
        this.robot.explodedSignalGroup.visible = prevExplodedSignalVis;
      }
      if (this.fireCooktop) this.fireCooktop.setVisible(prevCooktopVis);
      if (this.kitchenCounter) this.kitchenCounter.group.visible = prevCounterVis;
      if (this.robotEye && eyeCamParent && !this.disposed) {
        eyeCamParent.add(this.robotEye.camera);
      }
      this.shadowsDirty = true;
    }

    const blob =
      result instanceof ArrayBuffer
        ? new Blob([result], { type: "model/gltf-binary" })
        : new Blob([JSON.stringify(result)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "pyrobot-4wd.glb";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  public setCommandDrawerOpen(open: boolean): void {
    if (this.commandDrawerOpen !== open) {
      this.commandDrawerOpen = open;
      this.mobileInitialEyeCaptured = false;
      if (open && !this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly) {
        this.ensureSecondaryRigsBuilt();
      }
      if (this.robotEye) {
        this.robotEye.active = this.aiVisionActive || open;
      }
      if (open) {
        this.lastPhoneEyeCaptureTime = -Infinity;
      } else if (!this.aiVisionActive) {
        this.robotEyeCanvas = null;
        this.robotEyeFrame = null;
      }
      this.shadowsDirty = true;
      this.wakeIdle();
    }
  }

  public setFireActiveSync(active: boolean): void {
    if (this.webglFailed || this.disposed) return;

    if (this.resolveChapter(this.scrollTarget) === "in-action") {
      this.markManualActionOverride();
    }
    if (active && !this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly) {
      this.ensureSecondaryRigsBuilt();
    }

    this.deployActive = false;
    this.deployElapsed = 0;
    this.deployScrub = null;
    this.steamPuffTriggered = false;
    this.scrollSteamPuffTriggered = false;
    this.scrollSmotherAge = 0;
    this.deployCompletedNotified = false;
    this.blanketDeployed = false;

    this.fireCooktop?.setBlanketDrape(0);
    this.resetInductionCooling();
    if (this.robot?.blanketPivotGroup) {
      this.robot.blanketPivotGroup.visible = true;
    }
    if (this.robot?.blanketMesh) {
      this.robot.blanketMesh.visible = true;
    }

    if (active) {
      this.currentScenario = "fire";
      this.fireCooktop?.setScenario("fire");
      this.fireActive = true;
      this.fireIntensity = 1;
      if (!this.manualStop) {
        this.robotState = "fire_detected";
      }
      this.emitLiveConfidence(96.4);
    } else {
      this.fireActive = false;
      this.fireIntensity = 0;
      if (!this.manualStop) {
        this.robotState = this.scanTimer > 0 ? "scanning" : "patrolling";
      }
      this.emitLiveConfidence(0.0);
    }

    this.mobileInitialEyeCaptured = false;
    this.lastPhoneEyeCaptureTime = -Infinity;
    this.lastVisionEyeCaptureTime = -Infinity;
    this.shadowsDirty = true;
    this.wakeIdle();
  }

  public triggerCommand(cmd: RobotCommand): void {
    this.executeCommand(cmd);
  }

  /**
   * Autonomous fire-blanket deployment trigger (no human permission gate).
   * When confidencePct is supplied, deploys autonomously whenever confidence > 80%.
   * Manual E-Stop immediately freezes the arm and locks out deployment.
   */
  public triggerDeployBlanket(confidencePct?: number): boolean {
    if (this.webglFailed || this.disposed || this.manualStop) {
      return false;
    }
    if (
      typeof confidencePct === "number" &&
      Number.isFinite(confidencePct) &&
      confidencePct <= AUTONOMOUS_DEPLOY_CONFIDENCE_MIN
    ) {
      return false;
    }
    if (this.deployActive) {
      return true;
    }
    this.executeCommand("deploy_blanket");
    return true;
  }

  public executeCommand(cmd: RobotCommand): void {
    if (this.webglFailed || this.disposed) return;
    this.wakeIdle();

    switch (cmd) {
      case "scan": {
        if (this.manualStop) return;
        this.scanTimer = this.scanDuration;
        if (!this.fireActive && !this.blanketDeployed) {
          this.robotState = "scanning";
        }
        this.shadowsDirty = true;
        break;
      }

      case "ignite_fire": {
        if (!this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly) {
          this.ensureSecondaryRigsBuilt();
        }
        this.markManualActionOverride();
        this.manualStop = false;
        this.deployActive = false;
        this.deployElapsed = 0;
        this.deployScrub = null;
        this.steamPuffTriggered = false;
        this.scrollSteamPuffTriggered = false;
        this.scrollSmotherAge = 0;
        this.deployCompletedNotified = false;
        this.fireActive = true;
        this.fireIntensity = 1;
        this.blanketDeployed = false;
        this.robotState = "fire_detected";
        this.emitLiveConfidence(96.4);

        this.currentScenario = "fire";
        this.fireCooktop?.setScenario("fire");
        this.fireCooktop?.setBlanketDrape(0);
        this.resetInductionCooling();
        if (this.robot?.blanketPivotGroup) {
          this.robot.blanketPivotGroup.visible = true;
        }
        if (this.robot?.blanketMesh) {
          this.robot.blanketMesh.visible = true;
        }
        this.mobileInitialEyeCaptured = false;
        this.lastPhoneEyeCaptureTime = -Infinity;
        this.lastVisionEyeCaptureTime = -Infinity;
        this.shadowsDirty = true;
        break;
      }

      case "deploy_blanket": {
        if (this.manualStop) return;
        if (!this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly) {
          this.ensureSecondaryRigsBuilt();
        }
        this.markManualActionOverride();
        this.deployActive = true;
        this.deployElapsed = 0;
        this.deployScrub = null;
        this.steamPuffTriggered = false;
        this.scrollSteamPuffTriggered = false;
        this.scrollSmotherAge = 0;
        this.deployCompletedNotified = false;
        this.fireActive = true;
        this.fireIntensity = 1;
        this.blanketDeployed = false;
        this.robotState = "deploying";
        this.emitLiveConfidence(96.4);

        this.currentScenario = "fire";
        this.fireCooktop?.setScenario("fire");
        this.fireCooktop?.setBlanketDrape(0);
        this.resetInductionCooling();
        if (this.robot?.blanketPivotGroup) {
          this.robot.blanketPivotGroup.visible = true;
        }
        if (this.robot?.blanketMesh) {
          this.robot.blanketMesh.visible = true;
        }
        this.mobileInitialEyeCaptured = false;
        this.lastPhoneEyeCaptureTime = -Infinity;
        this.lastVisionEyeCaptureTime = -Infinity;
        this.shadowsDirty = true;
        break;
      }

      case "manual_stop": {
        // Freeze arm, wheels, blanket, and head in place immediately; fire stays burning
        this.markManualActionOverride();
        this.manualStop = true;
        this.deployActive = false;
        this.deployScrub = null;
        this.scanTimer = 0;
        this.robotState = "estopped";
        this.shadowsDirty = true;
        break;
      }

      case "reset_system": {
        this.markManualActionOverride();
        this.manualStop = false;
        this.deployActive = false;
        this.deployElapsed = 0;
        this.deployScrub = null;
        this.steamPuffTriggered = false;
        this.scrollSteamPuffTriggered = false;
        this.scrollSmotherAge = 0;
        this.deployCompletedNotified = false;
        this.scanTimer = 0;
        this.fireActive = false;
        this.fireIntensity = 0;
        this.blanketDeployed = false;
        this.robotState = "patrolling";
        this.emitLiveConfidence(0.0);

        this.fireCooktop?.setBlanketDrape(0);
        this.resetInductionCooling();
        if (this.robot?.blanketPivotGroup) {
          this.robot.blanketPivotGroup.visible = true;
        }
        if (this.robot?.blanketMesh) {
          this.robot.blanketMesh.visible = true;
        }
        this.mobileInitialEyeCaptured = false;
        this.lastPhoneEyeCaptureTime = -Infinity;
        this.lastVisionEyeCaptureTime = -Infinity;
        this.shadowsDirty = true;
        break;
      }

      case "dismiss_alert": {
        if (this.manualStop || this.deployActive) return;
        this.markManualActionOverride();
        this.scanTimer = 0;
        this.deployScrub = null;
        this.scrollSteamPuffTriggered = false;
        this.scrollSmotherAge = 0;
        // Hold blanket arm stowed cleanly while KEEPING fireActive & fireIntensity burning
        this.blanketDeployed = false;
        this.robotState = this.fireActive ? "fire_detected" : "patrolling";
        this.fireCooktop?.setBlanketDrape(0);
        this.resetInductionCooling();
        if (this.robot?.blanketPivotGroup) {
          this.robot.blanketPivotGroup.visible = true;
        }
        if (this.robot?.blanketMesh) {
          this.robot.blanketMesh.visible = true;
        }
        this.mobileInitialEyeCaptured = false;
        this.lastPhoneEyeCaptureTime = -Infinity;
        this.lastVisionEyeCaptureTime = -Infinity;
        this.shadowsDirty = true;
        break;
      }
    }
  }

  private resetInductionCooling(): void {
    this.pendingInductionCooling = 0;
    const cooktopWithSmother = this.fireCooktop as
      | (FireCooktopRig & { setSmotherAge?: (ageSec: number) => void })
      | null;
    cooktopWithSmother?.setSmotherAge?.(-1);
    if (this.kitchenCounter) {
      const kitchenCounterExt = this.kitchenCounter as KitchenCounterRig & {
        setInductionCooling?: (coolProgress: number) => void;
      };
      kitchenCounterExt.setInductionCooling?.(0);
      this.prevSentInductionCooling = 0;
    } else {
      this.prevSentInductionCooling = -1;
    }
  }

  public getComponents(): RobotComponentMeta[] {
    return ROBOT_COMPONENTS;
  }

  private emitBootMilestone(milestone: BootMilestone): void {
    if (!this.bootMilestonesFired.includes(milestone)) {
      this.bootMilestonesFired.push(milestone);
    }
    const meta = BOOT_MILESTONE_META[milestone];
    this.bootProgressCallback?.(meta.progress, meta.label, milestone);
  }

  private isStageRenderable(): boolean {
    return this.stageVisible && this.stageIntersecting;
  }

  private syncHiddenGroupMatrixAutoUpdate(
    group: THREE.Object3D | null | undefined,
  ): void {
    if (!group) return;
    const shouldAutoUpdate = group.visible;
    if (group.matrixWorldAutoUpdate !== shouldAutoUpdate) {
      group.matrixWorldAutoUpdate = shouldAutoUpdate;
      if (shouldAutoUpdate) {
        group.updateMatrixWorld(true);
      }
    }
  }

  private syncAllOptionalGroupMatrixAutoUpdate(): void {
    this.syncHiddenGroupMatrixAutoUpdate(this.kitchenCounter?.group);
    this.syncHiddenGroupMatrixAutoUpdate(this.fireCooktop?.group);
    this.syncHiddenGroupMatrixAutoUpdate(this.explodedGuides?.group);
    this.syncHiddenGroupMatrixAutoUpdate(this.sensorOverlay?.group);
    this.syncHiddenGroupMatrixAutoUpdate(this.robot?.wiringHarnessGroup);
    this.syncHiddenGroupMatrixAutoUpdate(this.robot?.explodedSignalGroup);
  }

  private wakeIdle(options?: { userInput?: boolean }): void {
    const now = performance.now();
    if (options?.userInput !== false) {
      this.lastActivityMs = now;
    }
    if (this.isIdleSettled) {
      this.isIdleSettled = false;
      this.wokeFromIdle = true;
      this.lastTime = now;
      this.lastExternalTimeSec = null;
      if (
        !this.externalRenderLoop &&
        !this.disposed &&
        !this.webglFailed &&
        !this.contextLost &&
        !this.isHidden &&
        this.isStageRenderable()
      ) {
        this.startLoop();
      }
    }
  }

  private queueShadowsDirty(): void {
    if (!this.shadowsDirty && !this.renderer?.shadowMap.needsUpdate) {
      this.shadowsDirty = true;
    }
  }

  private getPrecompileOffscreenRT(): THREE.WebGLRenderTarget {
    if (!this.precompileOffscreenRT) {
      this.precompileOffscreenRT = new THREE.WebGLRenderTarget(1, 1, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      });
    }
    return this.precompileOffscreenRT;
  }

  private disposePrecompileOffscreenRT(): void {
    if (this.precompileOffscreenRT) {
      this.precompileOffscreenRT.dispose();
      this.precompileOffscreenRT = null;
    }
  }

  private getShadowPrecompileScene(): THREE.Scene {
    if (!this.shadowPrecompileScene) {
      this.shadowPrecompileScene = new THREE.Scene();
    }
    return this.shadowPrecompileScene;
  }

  private getShadowPrecompileCamera(): THREE.OrthographicCamera {
    if (!this.shadowPrecompileCamera) {
      this.shadowPrecompileCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 9.5);
    }
    return this.shadowPrecompileCamera;
  }

  private getShadowPrecompilePlaceholderTex(): THREE.DataTexture {
    if (!this.shadowPrecompilePlaceholderTex) {
      const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      tex.needsUpdate = true;
      this.shadowPrecompilePlaceholderTex = tex;
    }
    return this.shadowPrecompilePlaceholderTex;
  }

  private disposeShadowPrecompileResources(): void {
    for (const mat of this.shadowDepthPrecompileMats) {
      mat.map = null;
      mat.alphaMap = null;
      mat.displacementMap = null;
      mat.dispose();
    }
    this.shadowDepthPrecompileMats = [];
    this.compiledShadowDepthKeys.clear();
    if (this.shadowPrecompilePlaceholderTex) {
      this.shadowPrecompilePlaceholderTex.dispose();
      this.shadowPrecompilePlaceholderTex = null;
    }
    this.shadowPrecompileScene = null;
    this.shadowPrecompileCamera = null;
  }

  private getFlameLightSlot(): THREE.PointLight | undefined {
    return (
      this.env as (StudioEnvironment & { flameLightSlot?: THREE.PointLight }) | null
    )?.flameLightSlot;
  }

  private ensureWiringHarnessFadeReady(): void {
    if (
      this.wiringHarnessFadeReady ||
      !this.robot?.wiringHarnessGroup ||
      (!this.wiringHarnessStaticLoaded &&
        this.robot.wiringHarnessGroup.children.length === 0)
    ) {
      return;
    }
    this.wiringHarnessFadeReady = true;
    const clonedMap = new Map<THREE.Material, THREE.Material>();
    const cloneHarnessMat = (src: THREE.Material): THREE.Material => {
      const existing = clonedMap.get(src);
      if (existing) return existing;
      const cloned = src.clone();
      if (this.compiledMaterialUuids.has(src.uuid)) {
        this.compiledMaterialUuids.add(cloned.uuid);
      }
      clonedMap.set(src, cloned);
      this.wiringHarnessFadeMats.push({
        mat: cloned,
        baseOpacity: cloned.opacity,
        baseTransparent: cloned.transparent,
      });
      return cloned;
    };
    const registerStaticHarnessNode = (obj: THREE.Object3D): void => {
      if (obj.name === "SignalPowerFlow_Group") return;
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => cloneHarnessMat(m));
        } else if (mesh.material) {
          mesh.material = cloneHarnessMat(mesh.material);
        }
        this.wiringHarnessShadowMeshes.push(mesh);
      }
      for (const child of obj.children) {
        registerStaticHarnessNode(child);
      }
    };
    registerStaticHarnessNode(this.robot.wiringHarnessGroup);
  }

  private ensureWiringHarnessBuiltAsync(
    includeExploded = false,
    urgent = false,
  ): Promise<boolean> {
    if (this.disposed || this.webglFailed || !this.robot || !this.scene) {
      return Promise.resolve(false);
    }
    if (!includeExploded && this.wiringHarnessStaticLoaded) {
      return Promise.resolve(true);
    }
    if (includeExploded && this.wiringHarnessExplodedLoaded) {
      return Promise.resolve(true);
    }
    if (includeExploded && this.wiringHarnessExplodedPromise) {
      return this.wiringHarnessExplodedPromise;
    }
    if (!includeExploded && this.wiringHarnessStaticPromise) {
      return this.wiringHarnessStaticPromise;
    }

    const gen = this.overlayBuildGeneration;
    const promise = (async (): Promise<boolean> => {
      if (includeExploded && this.wiringHarnessStaticPromise) {
        await this.wiringHarnessStaticPromise;
      }
      if (
        this.disposed ||
        this.webglFailed ||
        !this.robot ||
        !this.scene ||
        gen !== this.overlayBuildGeneration
      ) {
        return false;
      }
      if (!includeExploded && this.wiringHarnessStaticLoaded) {
        return true;
      }
      if (includeExploded && this.wiringHarnessExplodedLoaded) {
        return true;
      }

      if (!urgent) {
        const slotReady = await this.waitForPrecompileSlot(false);
        if (
          !slotReady ||
          this.disposed ||
          this.webglFailed ||
          !this.robot ||
          !this.scene ||
          gen !== this.overlayBuildGeneration
        ) {
          return false;
        }
      } else {
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          !this.robot ||
          !this.scene ||
          gen !== this.overlayBuildGeneration
        ) {
          return false;
        }
      }

      const harnessGroup = this.robot.wiringHarnessGroup;
      const explodedGroup = this.robot.explodedSignalGroup;
      const needStatic = !this.wiringHarnessStaticLoaded;
      const needExploded = includeExploded && !this.wiringHarnessExplodedLoaded;

      if (harnessGroup && harnessGroup.parent) {
        this.wiringHarnessParent = harnessGroup.parent;
      }
      if (explodedGroup && explodedGroup.parent) {
        this.explodedSignalParent = explodedGroup.parent;
      }

      // Detach target groups while populating & precompiling so no uncompiled shader renders mid-scroll
      let detachedStatic = false;
      let detachedExploded = false;
      if (needStatic && harnessGroup && harnessGroup.parent) {
        harnessGroup.parent.remove(harnessGroup);
        detachedStatic = true;
      }
      if (needExploded && explodedGroup) {
        explodedGroup.visible = false;
        if (explodedGroup.parent) {
          explodedGroup.parent.remove(explodedGroup);
          detachedExploded = true;
        }
      }

      try {
        const robotWithLazyHarness = this.robot as BuiltFreenoveRobot & {
          ensureWiringHarnessAsync?: (
            includeExploded?: boolean,
          ) => Promise<boolean>;
        };
        let ok = false;
        if (typeof robotWithLazyHarness.ensureWiringHarnessAsync === "function") {
          ok = await robotWithLazyHarness.ensureWiringHarnessAsync(includeExploded);
        } else if (typeof this.robot.ensureWiringHarness === "function") {
          ok = Boolean(this.robot.ensureWiringHarness(includeExploded));
        } else {
          ok = true;
        }

        if (
          !ok ||
          this.disposed ||
          this.webglFailed ||
          !this.robot ||
          !this.scene ||
          gen !== this.overlayBuildGeneration
        ) {
          return false;
        }

        if (needStatic && harnessGroup) {
          await this.yieldOutOfFrame();
          if (
            this.disposed ||
            this.webglFailed ||
            !this.robot ||
            gen !== this.overlayBuildGeneration
          ) {
            return false;
          }
          await this.precompileDetachedGroupAsync(harnessGroup, {
            passMode: "both",
          });
          if (
            this.disposed ||
            this.webglFailed ||
            !this.robot ||
            gen !== this.overlayBuildGeneration
          ) {
            return false;
          }
          await this.yieldOutOfFrame();
          if (
            this.disposed ||
            this.webglFailed ||
            !this.robot ||
            gen !== this.overlayBuildGeneration
          ) {
            return false;
          }
          if (
            detachedStatic &&
            this.wiringHarnessParent &&
            harnessGroup.parent !== this.wiringHarnessParent
          ) {
            this.wiringHarnessParent.add(harnessGroup);
          }
          detachedStatic = false;
          this.wiringHarnessStaticLoaded = true;
          this.ensureWiringHarnessFadeReady();
          this.syncHiddenGroupMatrixAutoUpdate(harnessGroup);
          if (harnessGroup.visible) {
            this.queueShadowsDirty();
          }
          // Render the newly mounted static harness without resetting the 2s studio idle clock
          this.wakeIdle({ userInput: false });
        }

        if (needExploded && explodedGroup) {
          await this.yieldOutOfFrame();
          if (
            this.disposed ||
            this.webglFailed ||
            !this.robot ||
            gen !== this.overlayBuildGeneration
          ) {
            return false;
          }
          explodedGroup.visible = false;
          await this.precompileDetachedGroupAsync(explodedGroup);
          if (
            this.disposed ||
            this.webglFailed ||
            !this.robot ||
            gen !== this.overlayBuildGeneration
          ) {
            return false;
          }
          await this.yieldOutOfFrame();
          if (
            this.disposed ||
            this.webglFailed ||
            !this.robot ||
            gen !== this.overlayBuildGeneration
          ) {
            return false;
          }
          if (
            detachedExploded &&
            this.explodedSignalParent &&
            explodedGroup.parent !== this.explodedSignalParent
          ) {
            this.explodedSignalParent.add(explodedGroup);
          }
          detachedExploded = false;
          this.wiringHarnessExplodedLoaded = true;
          this.syncHiddenGroupMatrixAutoUpdate(explodedGroup);
          if (this.explodeSmooth > 0.12 || this.signalFlowEnabled || this.signalFlowOverride === true) {
            this.wakeIdle({ userInput: false });
          }
        }

        return true;
      } catch {
        return false;
      } finally {
        if (
          !this.disposed &&
          detachedStatic &&
          harnessGroup &&
          this.wiringHarnessParent &&
          !harnessGroup.parent
        ) {
          this.wiringHarnessParent.add(harnessGroup);
        }
        if (
          !this.disposed &&
          detachedExploded &&
          explodedGroup &&
          this.explodedSignalParent &&
          !explodedGroup.parent
        ) {
          explodedGroup.visible = false;
          this.explodedSignalParent.add(explodedGroup);
        }
        if (includeExploded) {
          if (!this.wiringHarnessExplodedLoaded) {
            this.wiringHarnessExplodedPromise = null;
          }
        } else if (!this.wiringHarnessStaticLoaded) {
          this.wiringHarnessStaticPromise = null;
        }
      }
    })();

    if (includeExploded) {
      this.wiringHarnessExplodedPromise = promise;
    } else {
      this.wiringHarnessStaticPromise = promise;
    }
    return promise;
  }

  private wakeIdleDelayResolvers(): void {
    if (this.urgentWakeResolvers.length === 0) return;
    const resolvers = this.urgentWakeResolvers.splice(0, this.urgentWakeResolvers.length);
    for (const resolve of resolvers) {
      resolve();
    }
  }

  private promoteDeferredBuildsUrgent(): void {
    this.precompileUrgent = true;
    // Wake pending non-urgent idle delays on a fresh post-frame macrotask rather than
    // collapsing queued rig builders into the current scroll/render frame microtask turn.
    void this.yieldOutOfFrame().then(() => {
      if (!this.disposed && !this.webglFailed && !this.contextLost) {
        this.wakeIdleDelayResolvers();
      }
    });
  }

  private yieldToMainThread(urgent: boolean, idleTimeoutMs = 450): Promise<void> {
    if (typeof window === "undefined") {
      return Promise.resolve();
    }
    // Always yield past a paint frame into a fresh macrotask even when urgent=true so heavy
    // deferred rig steps never stack inside gsap.ticker's rAF callback during scroll jumps.
    if (urgent) {
      return this.yieldOutOfFrame();
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      let timerId: number | null = null;
      let idleId: number | null = null;
      const idleWin = window as IdleCallbackWindow;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        if (idleId !== null) {
          idleWin.cancelIdleCallback?.(idleId);
          idleId = null;
        }
        const idx = this.urgentWakeResolvers.indexOf(finish);
        if (idx !== -1) this.urgentWakeResolvers.splice(idx, 1);
        resolve();
      };
      this.urgentWakeResolvers.push(finish);
      if (typeof idleWin.requestIdleCallback === "function") {
        idleId = idleWin.requestIdleCallback(finish, { timeout: idleTimeoutMs });
      } else {
        timerId = window.setTimeout(finish, 32);
      }
    }).then(() => this.yieldToMacrotask());
  }

  private ensureSensorOverlayBuiltAsync(): Promise<SensorOverlayRig | null> {
    if (this.sensorOverlay) return Promise.resolve(this.sensorOverlay);
    if (this.disposed || this.webglFailed || !this.scene || !this.robot) {
      return Promise.resolve(null);
    }
    if (this.sensorOverlayPromise) return this.sensorOverlayPromise;
    const gen = this.overlayBuildGeneration;
    const promise = (async (): Promise<SensorOverlayRig | null> => {
      try {
        const { createSensorOverlay } = await import("./sensorOverlay");
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          !this.scene ||
          !this.robot ||
          gen !== this.overlayBuildGeneration
        ) {
          return null;
        }
        if (this.sensorOverlay) return this.sensorOverlay;
        const sensorOverlay = createSensorOverlay();
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          !this.scene ||
          !this.robot ||
          gen !== this.overlayBuildGeneration
        ) {
          sensorOverlay.dispose();
          return null;
        }
        await this.precompileDetachedGroupAsync(sensorOverlay.group);
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          !this.scene ||
          !this.robot ||
          gen !== this.overlayBuildGeneration
        ) {
          sensorOverlay.dispose();
          return null;
        }
        this.robot.root.add(sensorOverlay.group);
        this.sensorOverlay = sensorOverlay;
        this.ultrasonicConePivot =
          sensorOverlay.group.getObjectByName("UltrasonicConePivot") ?? null;
        this.ultrasonicFloorArcPivot =
          sensorOverlay.group.getObjectByName("UltrasonicFloorRangeArc") ?? null;
        this.cameraFrustumGroup =
          sensorOverlay.group.getObjectByName("AICameraOpticalFrustum") ?? null;
        this.trajectoryGroup =
          sensorOverlay.group.getObjectByName("BlanketArmReachTrajectory") ?? null;

        if (this.ultrasonicConePivot) {
          this.ultrasonicConePivot.position.set(0, 0, 0.01);
          this.ultrasonicConePivot.rotation.set(0, 0, 0);
          this.ultrasonicConePivot.visible =
            this.sensorOverlayEnabled && !this.isExportingGLB;
          this.robot.headPanGroup.add(this.ultrasonicConePivot);
        }
        if (this.cameraFrustumGroup) {
          this.cameraFrustumGroup.position.set(0, -0.08, -0.142);
          this.cameraFrustumGroup.rotation.set(0, 0, 0);
          this.cameraFrustumGroup.visible =
            this.sensorOverlayEnabled && !this.isExportingGLB;
          this.robot.cameraTiltGroup.add(this.cameraFrustumGroup);
        }
        sensorOverlay.setEnabled(this.sensorOverlayEnabled);
        this.syncHiddenGroupMatrixAutoUpdate(sensorOverlay.group);
        if (this.sensorOverlayEnabled) {
          this.wakeIdle();
        }
        return sensorOverlay;
      } catch {
        return null;
      } finally {
        if (!this.sensorOverlay) {
          this.sensorOverlayPromise = null;
        }
      }
    })();
    this.sensorOverlayPromise = promise;
    return promise;
  }

  private ensureExplodedGuidesBuiltAsync(): Promise<ExplodedGuidesRig | null> {
    if (this.explodedGuides) return Promise.resolve(this.explodedGuides);
    if (this.disposed || this.webglFailed || !this.scene || !this.robot) {
      return Promise.resolve(null);
    }
    if (this.explodedGuidesPromise) return this.explodedGuidesPromise;
    const gen = this.overlayBuildGeneration;
    const promise = (async (): Promise<ExplodedGuidesRig | null> => {
      try {
        const { createExplodedGuides } = await import("./explodedGuides");
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          !this.scene ||
          !this.robot ||
          gen !== this.overlayBuildGeneration
        ) {
          return null;
        }
        if (this.explodedGuides) return this.explodedGuides;
        const explodedGuides = createExplodedGuides();
        explodedGuides.setEnabled(this.cadGuidesEnabled);
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          !this.scene ||
          !this.robot ||
          gen !== this.overlayBuildGeneration
        ) {
          explodedGuides.dispose();
          return null;
        }
        await this.precompileDetachedGroupAsync(explodedGuides.group);
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          !this.scene ||
          !this.robot ||
          gen !== this.overlayBuildGeneration
        ) {
          explodedGuides.dispose();
          return null;
        }
        this.scene.add(explodedGuides.group);
        this.explodedGuides = explodedGuides;
        this.syncHiddenGroupMatrixAutoUpdate(explodedGuides.group);
        if (this.cadGuidesEnabled || this.explodeSmooth > 0.01) {
          this.wakeIdle();
        }
        return explodedGuides;
      } catch {
        return null;
      } finally {
        if (!this.explodedGuides) {
          this.explodedGuidesPromise = null;
        }
      }
    })();
    this.explodedGuidesPromise = promise;
    return promise;
  }

  private ensureOverlayRigsBuiltAsync(urgent = false): Promise<void> {
    if (this.overlayRigsBuilt) return Promise.resolve();
    if (this.disposed || this.webglFailed || !this.scene || !this.robot) {
      return Promise.resolve();
    }
    if (urgent && !this.precompileUrgent) {
      this.promoteDeferredBuildsUrgent();
    }
    if (this.overlayBuildPromise) return this.overlayBuildPromise;
    this.cancelOverlayIdleSchedule();
    const gen = this.overlayBuildGeneration;
    const promise = (async () => {
      try {
        await this.ensureWiringHarnessBuiltAsync(false, urgent);
        if (
          this.disposed ||
          this.webglFailed ||
          gen !== this.overlayBuildGeneration
        ) {
          return;
        }
        await this.yieldToMainThread(urgent, 360);
        if (
          this.disposed ||
          this.webglFailed ||
          gen !== this.overlayBuildGeneration
        ) {
          return;
        }
        await this.ensureSensorOverlayBuiltAsync();
        if (
          this.disposed ||
          this.webglFailed ||
          gen !== this.overlayBuildGeneration
        ) {
          return;
        }
        await this.yieldToMainThread(urgent, 420);
        if (
          this.disposed ||
          this.webglFailed ||
          gen !== this.overlayBuildGeneration
        ) {
          return;
        }
        await this.ensureExplodedGuidesBuiltAsync();
        if (
          !this.disposed &&
          !this.webglFailed &&
          gen === this.overlayBuildGeneration &&
          this.sensorOverlay &&
          this.explodedGuides
        ) {
          this.overlayRigsBuilt = true;
        }
      } finally {
        this.overlayBuildPromise = null;
      }
    })();
    this.overlayBuildPromise = promise;
    return promise;
  }

  private ensureOverlayRigsBuilt(urgent = false): void {
    void this.ensureOverlayRigsBuiltAsync(urgent);
  }

  private ensureFireCooktopBuiltAsync(): Promise<FireCooktopRig | null> {
    if (this.fireCooktop) return Promise.resolve(this.fireCooktop);
    if (
      this.disposed ||
      this.webglFailed ||
      this.secondaryRigsDisposedExplicitly ||
      !this.scene ||
      !this.robot
    ) {
      return Promise.resolve(null);
    }
    if (this.fireCooktopPromise) return this.fireCooktopPromise;
    const gen = this.secondaryBuildGeneration;
    const promise = (async (): Promise<FireCooktopRig | null> => {
      try {
        type FireEffectModule = {
          createFireCooktopRig: (
            blanketMaterial: THREE.MeshStandardMaterial,
            aluminumMaterial: THREE.MeshStandardMaterial,
            darkMaterial: THREE.MeshStandardMaterial,
            externalFlameLight?: THREE.PointLight,
          ) => FireCooktopRig;
          createFireCooktopRigAsync?: (
            blanketMaterial: THREE.MeshStandardMaterial,
            aluminumMaterial: THREE.MeshStandardMaterial,
            darkMaterial: THREE.MeshStandardMaterial,
            externalFlameLight?: THREE.PointLight,
            yieldSlice?: () => Promise<void>,
          ) => Promise<FireCooktopRig>;
        };
        const fireMod = (await import("./fireEffect")) as unknown as FireEffectModule;
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          return null;
        }
        if (this.fireCooktop) return this.fireCooktop;
        const flameLightSlot = this.getFlameLightSlot();
        const yieldSlice = this.createRigYieldSlice();
        const createFireCooktopRigAsync = fireMod.createFireCooktopRigAsync;
        const createFireCooktopRig = fireMod.createFireCooktopRig;
        const fireCooktop =
          typeof createFireCooktopRigAsync === "function"
            ? await createFireCooktopRigAsync(
                this.robot.materials.fiberglassBlanket,
                this.robot.materials.brushedAluminum,
                this.robot.materials.darkAnodized,
                flameLightSlot,
                yieldSlice,
              )
            : createFireCooktopRig(
                this.robot.materials.fiberglassBlanket,
                this.robot.materials.brushedAluminum,
                this.robot.materials.darkAnodized,
                flameLightSlot,
              );
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          if (flameLightSlot) {
            flameLightSlot.intensity = 0;
            if (this.scene && flameLightSlot.parent !== this.scene) {
              this.scene.add(flameLightSlot);
            }
          }
          fireCooktop.dispose();
          return null;
        }
        fireCooktop.group.position.copy(COOKTOP_WORLD_POS);
        fireCooktop.setVisible(false);
        const initialDrape = this.blanketDeployed
          ? 1
          : this.deployScrub !== null && this.deployElapsed >= DEPLOY_DRAPE_START_SEC
            ? THREE.MathUtils.clamp(
                (this.deployElapsed - DEPLOY_DRAPE_START_SEC) /
                  (DEPLOY_DRAPE_END_SEC - DEPLOY_DRAPE_START_SEC),
                0,
                1,
              )
            : !this.userManualActionOverride && this.scrollDeploySmooth > 0.45
              ? THREE.MathUtils.clamp((this.scrollDeploySmooth - 0.45) / 0.55, 0, 1)
              : 0;
        fireCooktop.setBlanketDrape(initialDrape);
        fireCooktop.setPixelRatio(this.currentDprCap);
        fireCooktop.setScenario(this.currentScenario);
        if (this.pendingZoneStation) {
          fireCooktop.setZoneStation(this.pendingZoneStation);
        }
        (
          fireCooktop as FireCooktopRig & {
            setViewportMobile?: (mobile: boolean) => void;
          }
        ).setViewportMobile?.(Boolean(this.wasMobileViewport));

        // Keep pre-mounted flameLightSlot attached to this.scene while precompiling the detached
        // cooktop rig so NUM_POINT_LIGHTS never drops to 0 and forces a full-scene recompile.
        let detachedFlameLightParent: THREE.Object3D | null = null;
        if (flameLightSlot && flameLightSlot.parent !== this.scene) {
          detachedFlameLightParent = flameLightSlot.parent;
          flameLightSlot.intensity = 0;
          this.scene.add(flameLightSlot);
        }

        // Precompile EVERY unique shader material in fireCooktop for BOTH screen and
        // offscreen-RT (LinearSRGBColorSpace + NoToneMapping used by robotEyeCam) in
        // 1-material-per-rAF detached batches BEFORE adding the rig to the live scene.
        await this.precompileDetachedGroupAsync(fireCooktop.group, {
          passMode: "both",
        });
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          if (flameLightSlot) {
            flameLightSlot.intensity = 0;
            if (this.scene && flameLightSlot.parent !== this.scene) {
              this.scene.add(flameLightSlot);
            }
          }
          fireCooktop.dispose();
          return null;
        }
        if (detachedFlameLightParent && flameLightSlot) {
          detachedFlameLightParent.add(flameLightSlot);
        }
        this.scene.add(fireCooktop.group);
        this.fireCooktop = fireCooktop;
        this.syncHiddenGroupMatrixAutoUpdate(fireCooktop.group);
        // Skip redundant shadowMap.needsUpdate rebuild on mount when cooktop is still hidden
        // or a shadow rebuild is already queued.
        if (fireCooktop.group.visible) {
          this.queueShadowsDirty();
        }
        if (
          this.counterRevealSmooth > 0.01 ||
          this.aiVisionActive ||
          this.commandDrawerOpen ||
          this.activeCameraPreset === "skillet-smother"
        ) {
          this.wakeIdle();
        }
        this.scheduleIdleClothPrewarm();
        return fireCooktop;
      } catch {
        return null;
      } finally {
        if (!this.fireCooktop) {
          this.fireCooktopPromise = null;
        }
      }
    })();
    this.fireCooktopPromise = promise;
    return promise;
  }

  private async ensureKitchenEnvReadyAsync(): Promise<void> {
    if (
      this.kitchenEnvReady ||
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      !this.env
    ) {
      return;
    }
    const envExt = this.env as StudioEnvironment & {
      ensureKitchenEnvReady?: () => void | Promise<void>;
      ensureKitchenEnvReadyAsync?: (
        yieldSlice?: () => Promise<void>,
      ) => Promise<void>;
    };
    if (
      typeof envExt.ensureKitchenEnvReadyAsync !== "function" &&
      typeof envExt.ensureKitchenEnvReady !== "function"
    ) {
      this.kitchenEnvReady = true;
      return;
    }
    if (this.kitchenEnvPromise) {
      return this.kitchenEnvPromise;
    }
    const promise = (async () => {
      try {
        // Prefetch pre-baked Kitchen CubeUV IBL outside the WebGL compile mutex so network
        // I/O never stalls other shader compiles (falls back to runtime PMREM inside env only if unavailable).
        if (!getCachedPrebakedIbl("kitchen")) {
          await prefetchPrebakedIbl(
            "kitchen",
            Boolean(this.wasMobileViewport),
          ).catch(() => null);
        }
        if (
          this.disposed ||
          this.webglFailed ||
          this.contextLost ||
          !this.env
        ) {
          return;
        }
        await this.runSerializedCompile(async () => {
          // Adopt cached pre-baked Kitchen IBL (or fallback slice-baked PMREM) in its own yielded frame slice
          const slotReady = await this.waitForPrecompileSlot(
            this.precompileUrgent,
          );
          if (
            !slotReady ||
            this.disposed ||
            this.webglFailed ||
            this.contextLost ||
            !this.env
          ) {
            return;
          }
          await this.yieldOutOfFrame();
          if (
            this.disposed ||
            this.webglFailed ||
            this.contextLost ||
            !this.env
          ) {
            return;
          }
          if (typeof envExt.ensureKitchenEnvReadyAsync === "function") {
            await envExt.ensureKitchenEnvReadyAsync(() =>
              this.yieldOutOfFrame(),
            );
          } else {
            await envExt.ensureKitchenEnvReady?.();
          }
          if (!this.disposed && !this.webglFailed && !this.contextLost) {
            this.kitchenEnvReady = true;
            await this.yieldToMacrotask();
            this.wakeIdle({ userInput: false });
          }
        });
      } catch {
        // Non-fatal: studio PMREM fallback remains active
        if (!this.disposed && !this.webglFailed && !this.contextLost) {
          this.kitchenEnvReady = true;
        }
      } finally {
        this.kitchenEnvPromise = null;
      }
    })();
    this.kitchenEnvPromise = promise;
    return promise;
  }

  private ensureKitchenCounterBuiltAsync(): Promise<KitchenCounterRig | null> {
    if (this.kitchenCounter) return Promise.resolve(this.kitchenCounter);
    if (
      this.disposed ||
      this.webglFailed ||
      this.secondaryRigsDisposedExplicitly ||
      !this.scene ||
      !this.robot
    ) {
      return Promise.resolve(null);
    }
    if (this.kitchenCounterPromise) return this.kitchenCounterPromise;
    const gen = this.secondaryBuildGeneration;
    const promise = (async (): Promise<KitchenCounterRig | null> => {
      try {
        type KitchenCounterModule = {
          createKitchenCounter: (
            brushedNormal: THREE.CanvasTexture,
          ) => KitchenCounterRig;
          createKitchenCounterAsync?: (
            brushedNormal: THREE.CanvasTexture,
            yieldSlice?: () => Promise<void>,
          ) => Promise<KitchenCounterRig>;
        };
        const counterMod = (await import(
          "./kitchenCounter"
        )) as unknown as KitchenCounterModule;
        // Start lazy pre-baked Kitchen IBL fetch in parallel with kitchenCounter synthesis
        // (never fetched during Hero boot; overlaps geometry + shader precompile).
        if (!getCachedPrebakedIbl("kitchen")) {
          void prefetchPrebakedIbl(
            "kitchen",
            Boolean(this.wasMobileViewport),
          ).catch(() => null);
        }
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          return null;
        }
        if (this.kitchenCounter) return this.kitchenCounter;
        const brushedNormal = ((
          this.robot.materials as { brushedNormal?: THREE.CanvasTexture | null }
        ).brushedNormal ??
          (this.robot.materials.brushedAluminum
            .normalMap as THREE.CanvasTexture)) as THREE.CanvasTexture;
        const yieldSlice = this.createRigYieldSlice();
        const kitchenCounter =
          typeof counterMod.createKitchenCounterAsync === "function"
            ? await counterMod.createKitchenCounterAsync(brushedNormal, yieldSlice)
            : counterMod.createKitchenCounter(brushedNormal);
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          kitchenCounter.dispose();
          return null;
        }
        kitchenCounter.setRevealProgress(this.counterRevealSmooth);
        if (this.pendingZoneStation) {
          kitchenCounter.setZone(this.pendingZoneStation);
        }
        const kitchenCounterExt = kitchenCounter as KitchenCounterRig & {
          setViewportMobile?: (mobile: boolean) => void;
          setRobotZ?: (robotZ: number) => void;
          setInductionCooling?: (coolProgress: number) => void;
        };
        kitchenCounterExt.setViewportMobile?.(Boolean(this.wasMobileViewport));
        kitchenCounterExt.setRobotZ?.(this.robot.root.position.z);
        kitchenCounterExt.setInductionCooling?.(this.pendingInductionCooling);
        this.prevSentInductionCooling = this.pendingInductionCooling;
        // Precompile EVERY unique shader material in kitchenCounter for BOTH screen and
        // offscreen-RT (robotEyeCam) in 1-material-per-rAF detached batches BEFORE adding to scene.
        await this.precompileDetachedGroupAsync(kitchenCounter.group, {
          passMode: "both",
        });
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          kitchenCounter.dispose();
          return null;
        }
        // Bake lazy kitchen environment PMREM in its own yielded macrotask right before counter mount
        await this.ensureKitchenEnvReadyAsync();
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          kitchenCounter.dispose();
          return null;
        }
        this.scene.add(kitchenCounter.group);
        this.kitchenCounter = kitchenCounter;
        this.syncHiddenGroupMatrixAutoUpdate(kitchenCounter.group);
        // Skip redundant shadowMap.needsUpdate rebuild on mount when counter is hidden
        // or a shadow rebuild is already queued.
        if (kitchenCounter.group.visible) {
          this.queueShadowsDirty();
        }
        if (
          this.counterRevealSmooth > 0.01 ||
          this.aiVisionActive ||
          this.commandDrawerOpen ||
          this.activeCameraPreset === "skillet-smother"
        ) {
          this.wakeIdle();
        }
        return kitchenCounter;
      } catch {
        return null;
      } finally {
        if (!this.kitchenCounter) {
          this.kitchenCounterPromise = null;
        }
      }
    })();
    this.kitchenCounterPromise = promise;
    return promise;
  }

  private ensureRobotEyeBuiltAsync(): Promise<RobotEyeRig | null> {
    if (this.robotEye) return Promise.resolve(this.robotEye);
    if (
      this.disposed ||
      this.webglFailed ||
      this.secondaryRigsDisposedExplicitly ||
      !this.scene ||
      !this.robot
    ) {
      return Promise.resolve(null);
    }
    if (this.robotEyePromise) return this.robotEyePromise;
    const gen = this.secondaryBuildGeneration;
    const promise = (async (): Promise<RobotEyeRig | null> => {
      try {
        const { createRobotEyeRig } = await import("./robotEyeCam");
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          return null;
        }
        if (this.robotEye) return this.robotEye;
        const robotEye = createRobotEyeRig();
        robotEye.camera.position.set(0, 0.018, 0.03);
        robotEye.camera.rotation.set(0.01, Math.PI, 0);
        // Hold active = false while prewarming so robotEyeCam always yields an animation frame
        // & scroll pause between each of its 5 fullscreen post-process shaders (never slamming D3D11)
        robotEye.active = false;
        if (this.pendingThermalPalette) {
          robotEye.setThermalPalette(this.pendingThermalPalette);
        }
        this.robot.cameraTiltGroup.add(robotEye.camera);

        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          robotEye.camera.removeFromParent();
          robotEye.dispose();
          return null;
        }

        // Ensure hero robot offscreen-RT shader variants are precompiled 1-per-rAF BEFORE
        // robotEye renders its first Pass 0 (already cached on desktop; prevents link spikes on mobile).
        await this.precompileDetachedGroupAsync(this.robot.root, {
          passMode: "offscreen",
        });
        await this.yieldOutOfFrame();
        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          robotEye.camera.removeFromParent();
          robotEye.dispose();
          return null;
        }

        // Pre-compile offscreen linear-RT thermal/RGB/bbox post shaders sequentially through the
        // global compile queue so they never overlap with other compileAsync() waves.
        if (this.renderer && this.scene && robotEye.prewarmShadersAsync) {
          await this.runSerializedCompile(async () => {
            const canPrewarm = await this.waitForPrecompileSlot(
              this.precompileUrgent || this.aiVisionActive || this.commandDrawerOpen,
            );
            if (
              canPrewarm &&
              !this.disposed &&
              !this.webglFailed &&
              !this.secondaryRigsDisposedExplicitly &&
              this.renderer &&
              this.scene &&
              gen === this.secondaryBuildGeneration
            ) {
              await this.yieldOutOfFrame();
              if (
                !this.disposed &&
                !this.webglFailed &&
                !this.secondaryRigsDisposedExplicitly &&
                this.renderer &&
                this.scene &&
                gen === this.secondaryBuildGeneration
              ) {
                await robotEye.prewarmShadersAsync?.(this.renderer, this.scene);
                await this.yieldOutOfFrame();
              }
            }
          });
        }

        if (
          this.disposed ||
          this.webglFailed ||
          this.secondaryRigsDisposedExplicitly ||
          !this.scene ||
          !this.robot ||
          gen !== this.secondaryBuildGeneration
        ) {
          robotEye.camera.removeFromParent();
          robotEye.dispose();
          return null;
        }

        robotEye.active = this.aiVisionActive || this.commandDrawerOpen;
        this.robotEye = robotEye;
        if (this.aiVisionActive || this.commandDrawerOpen) {
          this.lastVisionEyeCaptureTime = -Infinity;
          this.lastPhoneEyeCaptureTime = -Infinity;
          this.mobileInitialEyeCaptured = false;
          this.wakeIdle();
        }
        return robotEye;
      } catch {
        return null;
      } finally {
        if (!this.robotEye) {
          this.robotEyePromise = null;
        }
      }
    })();
    this.robotEyePromise = promise;
    return promise;
  }

  private ensureSecondaryRigsBuiltAsync(urgent = false): Promise<void> {
    if (this.secondaryRigsBuilt) return Promise.resolve();
    if (
      this.disposed ||
      this.webglFailed ||
      this.secondaryRigsDisposedExplicitly ||
      !this.scene ||
      !this.robot
    ) {
      return Promise.resolve();
    }
    if (urgent && !this.precompileUrgent) {
      this.promoteDeferredBuildsUrgent();
    }
    if (this.secondaryBuildPromise) return this.secondaryBuildPromise;
    const gen = this.secondaryBuildGeneration;
    const aborted = () =>
      this.disposed ||
      this.webglFailed ||
      this.secondaryRigsDisposedExplicitly ||
      gen !== this.secondaryBuildGeneration;

    const promise = (async () => {
      try {
        // Staggered macrotask-yielded build: keep mandatory yieldOutOfFrame()
        // boundaries between every heavy step even when urgent=true so rapid programmatic
        // scroll jumps into In Action never stack into gsap.ticker or a > 120 ms long task.
        await this.yieldOutOfFrame();
        if (aborted()) return;

        await this.ensureOverlayRigsBuiltAsync(urgent);
        if (aborted()) return;

        await this.yieldToMainThread(urgent, 320);
        await this.yieldOutOfFrame();
        if (aborted()) return;
        await this.ensureWiringHarnessBuiltAsync(true, urgent);
        if (aborted()) return;

        await this.yieldToMainThread(urgent, 500);
        await this.yieldOutOfFrame();
        if (aborted()) return;
        await this.ensureFireCooktopBuiltAsync();
        if (aborted()) return;

        await this.yieldToMainThread(urgent, 650);
        await this.yieldOutOfFrame();
        if (aborted()) return;
        await this.ensureKitchenCounterBuiltAsync();
        if (aborted()) return;

        await this.yieldToMainThread(urgent, 320);
        await this.yieldOutOfFrame();
        if (aborted()) return;
        await this.ensureKitchenEnvReadyAsync();
        if (aborted()) return;

        await this.yieldToMainThread(urgent, 450);
        await this.yieldOutOfFrame();
        if (aborted()) return;
        await this.ensureRobotEyeBuiltAsync();
        if (aborted()) return;

        if (this.fireCooktop && this.kitchenCounter && this.robotEye) {
          this.secondaryRigsBuilt = true;
          this.precompileUrgent = false;
        }
      } finally {
        this.secondaryBuildPromise = null;
      }
    })();
    this.secondaryBuildPromise = promise;
    return promise;
  }

  private cancelOverlayIdleSchedule(): void {
    if (typeof window === "undefined") return;
    const idleWin = window as IdleCallbackWindow;
    if (this.overlayIdleTimeoutId !== null) {
      window.clearTimeout(this.overlayIdleTimeoutId);
      this.overlayIdleTimeoutId = null;
    }
    if (this.overlayIdleId !== null) {
      idleWin.cancelIdleCallback?.(this.overlayIdleId);
      this.overlayIdleId = null;
    }
  }

  private cancelSecondaryIdleSchedule(): void {
    if (typeof window === "undefined") return;
    const idleWin = window as IdleCallbackWindow;
    if (this.secondaryIdleTimeoutId !== null) {
      window.clearTimeout(this.secondaryIdleTimeoutId);
      this.secondaryIdleTimeoutId = null;
    }
    if (this.secondaryIdleId !== null) {
      idleWin.cancelIdleCallback?.(this.secondaryIdleId);
      this.secondaryIdleId = null;
    }
  }

  private cancelClothPrewarmSchedule(): void {
    if (typeof window === "undefined") return;
    const idleWin = window as IdleCallbackWindow;
    if (this.clothIdleId !== null) {
      idleWin.cancelIdleCallback?.(this.clothIdleId);
      this.clothIdleId = null;
    }
    if (this.clothFallbackTimerId !== null) {
      window.clearTimeout(this.clothFallbackTimerId);
      this.clothFallbackTimerId = null;
    }
  }

  private cancelHeroOffscreenIdleSchedule(): void {
    if (typeof window === "undefined") return;
    const idleWin = window as IdleCallbackWindow;
    if (this.heroOffscreenIdleTimeoutId !== null) {
      window.clearTimeout(this.heroOffscreenIdleTimeoutId);
      this.heroOffscreenIdleTimeoutId = null;
    }
    if (this.heroOffscreenIdleId !== null) {
      idleWin.cancelIdleCallback?.(this.heroOffscreenIdleId);
      this.heroOffscreenIdleId = null;
    }
  }

  private scheduleHeroOffscreenPrecompile(): void {
    if (
      this.wasMobileViewport ||
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      !this.robot ||
      typeof window === "undefined"
    ) {
      return;
    }
    this.cancelHeroOffscreenIdleSchedule();
    const remainingBootMs = Math.max(
      0,
      HERO_BOOT_WINDOW_MS - (performance.now() - this.bootStartMs),
    );
    const delayMs = Math.max(remainingBootMs + 120, 200);
    const idleWin = window as IdleCallbackWindow;
    this.heroOffscreenIdleTimeoutId = window.setTimeout(() => {
      this.heroOffscreenIdleTimeoutId = null;
      if (this.disposed || this.webglFailed || this.contextLost || !this.robot) {
        return;
      }
      const run = () => {
        this.heroOffscreenIdleId = null;
        if (this.disposed || this.webglFailed || this.contextLost || !this.robot) {
          return;
        }
        void this.precompileDetachedGroupAsync(this.robot.root, {
          fastBoot: false,
          passMode: "offscreen",
        }).finally(() => {
          if (!this.disposed && !this.webglFailed && !this.contextLost) {
            this.env?.setReflectorPrecompileReady?.(true);
            this.wakeIdle({ userInput: false });
          }
        });
      };
      if (typeof idleWin.requestIdleCallback === "function") {
        this.heroOffscreenIdleId = idleWin.requestIdleCallback(run, {
          timeout: 600,
        });
      } else {
        run();
      }
    }, delayMs);
  }

  private getPrecompileSliceBudgetMs(): number {
    return this.wasMobileViewport
      ? MOBILE_PRECOMPILE_SLICE_BUDGET_MS
      : PRECOMPILE_SLICE_BUDGET_MS;
  }

  private markRealUserInteraction(): void {
    if (this.hasRealUserInteraction) return;
    this.hasRealUserInteraction = true;
    if (
      this.mobileLazyDeferredForInteraction &&
      !this.disposed &&
      !this.webglFailed &&
      !this.contextLost &&
      this.initialShadersReady &&
      (!this.overlayRigsBuilt ||
        (!this.secondaryRigsBuilt && !this.secondaryRigsDisposedExplicitly))
    ) {
      this.mobileLazyDeferredForInteraction = false;
      this.scheduleLazyBuilds(this.scrollTarget);
    }
  }

  private scheduleLazyBuilds(initialScroll: number): void {
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      typeof window === "undefined"
    ) {
      return;
    }

    // If deep-linked past Hero, build the required lazy rigs right after first paint
    if (initialScroll >= SECONDARY_SCROLL_TRIGGER) {
      this.mobileLazyDeferredForInteraction = false;
      this.ensureSecondaryRigsBuilt();
      return;
    }

    const vw = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const isMobileViewport = Boolean(this.wasMobileViewport) || vw <= 960;
    const unscrolledMobile =
      isMobileViewport &&
      Math.max(initialScroll, this.scrollTarget) < SECONDARY_SCROLL_TRIGGER;
    const deferUntilInteractionOrQuiet =
      unscrolledMobile && !this.hasRealUserInteraction;
    this.mobileLazyDeferredForInteraction = deferUntilInteractionOrQuiet;

    const remainingBootMs = Math.max(
      0,
      HERO_BOOT_WINDOW_MS - (performance.now() - this.bootStartMs),
    );
    const overlayIdleDelayMs = deferUntilInteractionOrQuiet
      ? Math.max(MOBILE_OVERLAY_IDLE_DELAY_MS, MOBILE_UNSCROLLED_QUIET_FALLBACK_MS)
      : unscrolledMobile
        ? Math.max(MOBILE_POST_INTERACTION_OVERLAY_DELAY_MS, remainingBootMs + 150)
        : Math.max(OVERLAY_IDLE_DELAY_MS, remainingBootMs + 150);
    const secondaryIdleDelayMs = deferUntilInteractionOrQuiet
      ? Math.max(
          MOBILE_SECONDARY_IDLE_DELAY_MS,
          MOBILE_UNSCROLLED_QUIET_FALLBACK_MS + 1800,
        )
      : unscrolledMobile
        ? Math.max(MOBILE_POST_INTERACTION_SECONDARY_DELAY_MS, remainingBootMs + 750)
        : Math.max(SECONDARY_IDLE_DELAY_MS, remainingBootMs + 900);
    const idleTimeoutMs = isMobileViewport ? 2500 : 800;
    const secondaryIdleTimeoutMs = isMobileViewport ? 2500 : 2200;

    const idleWin = window as IdleCallbackWindow;
    // Tier 1: defer explodedGuides + sensorOverlay to idle after first frame
    // (on unscrolled mobile, wait for first real user interaction or >= 11s quiet fallback)
    this.cancelOverlayIdleSchedule();
    this.overlayIdleTimeoutId = window.setTimeout(() => {
      this.overlayIdleTimeoutId = null;
      if (this.disposed || this.webglFailed || this.contextLost) return;
      this.mobileLazyDeferredForInteraction = false;
      if (typeof idleWin.requestIdleCallback === "function") {
        this.overlayIdleId = idleWin.requestIdleCallback(
          () => {
            this.overlayIdleId = null;
            this.ensureOverlayRigsBuilt();
          },
          { timeout: idleTimeoutMs },
        );
      } else {
        this.ensureOverlayRigsBuilt();
      }
    }, overlayIdleDelayMs);

    // Tier 2: defer kitchenCounter + fireCooktop + robotEye + wiring harness fade prep
    // to idle time after hero is interactive (or earlier on scroll >= SECONDARY_SCROLL_TRIGGER)
    if (!this.secondaryRigsDisposedExplicitly) {
      this.cancelSecondaryIdleSchedule();
      this.secondaryIdleTimeoutId = window.setTimeout(() => {
        this.secondaryIdleTimeoutId = null;
        if (
          this.disposed ||
          this.webglFailed ||
          this.contextLost ||
          this.secondaryRigsDisposedExplicitly
        ) {
          return;
        }
        this.mobileLazyDeferredForInteraction = false;
        if (typeof idleWin.requestIdleCallback === "function") {
          this.secondaryIdleId = idleWin.requestIdleCallback(
            () => {
              this.secondaryIdleId = null;
              if (!this.secondaryRigsDisposedExplicitly) {
                void this.ensureSecondaryRigsBuiltAsync(false);
              }
            },
            { timeout: secondaryIdleTimeoutMs },
          );
        } else {
          void this.ensureSecondaryRigsBuiltAsync(false);
        }
      }, secondaryIdleDelayMs);
    }
  }

  private applyWiringHarnessOpacity(alpha: number): void {
    const clamped = THREE.MathUtils.clamp(alpha, 0, 1);
    if (clamped < 0.995 && !this.wiringHarnessFadeReady) {
      this.ensureWiringHarnessFadeReady();
    }
    this.prevWiringHarnessAlpha = clamped;
    if (!this.wiringHarnessFadeReady) return;
    const isTransparent = clamped < 0.995;
    for (const rec of this.wiringHarnessFadeMats) {
      const nextTransparent = rec.baseTransparent || isTransparent;
      if (rec.mat.transparent !== nextTransparent) {
        rec.mat.transparent = nextTransparent;
        rec.mat.needsUpdate = true;
      }
      rec.mat.opacity = rec.baseOpacity * clamped;
      rec.mat.depthWrite = !isTransparent;
    }
    for (const mesh of this.wiringHarnessShadowMeshes) {
      mesh.castShadow = !isTransparent && mesh.userData.noShadow !== true;
    }
  }

  private disposeWiringHarnessFadeMaterials(): void {
    for (const rec of this.wiringHarnessFadeMats) {
      rec.mat.dispose();
    }
    this.wiringHarnessFadeMats = [];
    this.wiringHarnessShadowMeshes = [];
    this.wiringHarnessFadeReady = false;
  }

  private cancelActivePrecompileWaits(): void {
    if (this.activePrecompileCancels.size === 0) return;
    const cancels = Array.from(this.activePrecompileCancels);
    this.activePrecompileCancels.clear();
    for (const cancel of cancels) {
      cancel();
    }
  }

  private cancelIdleWarmup(): void {
    this.cancelActivePrecompileWaits();
    if (typeof window === "undefined") return;
    const idleWin = window as IdleCallbackWindow;
    this.cancelOverlayIdleSchedule();
    this.cancelSecondaryIdleSchedule();
    this.cancelHeroOffscreenIdleSchedule();
    if (this.warmupTimeoutId !== null) {
      window.clearTimeout(this.warmupTimeoutId);
      this.warmupTimeoutId = null;
    }
    if (this.warmupIdleId !== null) {
      idleWin.cancelIdleCallback?.(this.warmupIdleId);
      this.warmupIdleId = null;
    }
    this.cancelClothPrewarmSchedule();
  }

  private markMaterialsCompiled(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const renderable = obj as THREE.Object3D & {
        isMesh?: boolean;
        isLine?: boolean;
        isPoints?: boolean;
        isSprite?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      if (
        !renderable.isMesh &&
        !renderable.isLine &&
        !renderable.isPoints &&
        !renderable.isSprite
      ) {
        return;
      }
      const matField = renderable.material;
      if (!matField) return;
      if (Array.isArray(matField)) {
        for (const m of matField) {
          if (m) this.compiledMaterialUuids.add(m.uuid);
        }
      } else {
        this.compiledMaterialUuids.add(matField.uuid);
      }
    });
  }

  private hasUncompiledMaterials(root: THREE.Object3D): boolean {
    let foundUncompiled = false;
    root.traverse((obj) => {
      if (foundUncompiled) return;
      const renderable = obj as THREE.Object3D & {
        isMesh?: boolean;
        isLine?: boolean;
        isPoints?: boolean;
        isSprite?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      if (
        !renderable.isMesh &&
        !renderable.isLine &&
        !renderable.isPoints &&
        !renderable.isSprite
      ) {
        return;
      }
      const matField = renderable.material;
      if (!matField) return;
      if (Array.isArray(matField)) {
        for (const m of matField) {
          if (m && !this.compiledMaterialUuids.has(m.uuid)) {
            foundUncompiled = true;
            return;
          }
        }
      } else if (!this.compiledMaterialUuids.has(matField.uuid)) {
        foundUncompiled = true;
      }
    });
    return foundUncompiled;
  }

  private isUserActivelyInteracting(strictScrollOnly = false): boolean {
    const now = performance.now();
    if (strictScrollOnly) {
      return (
        this.isDragging ||
        this.scrollVelocityTarget > 0.22 ||
        now - this.lastScrollOrDragMs < 140
      );
    }
    return (
      this.isDragging ||
      Math.abs(this.scrollTarget - this.scrollSmooth) > 0.0035 ||
      this.scrollVelocityTarget > 0.08 ||
      now - this.lastScrollOrDragMs < 260
    );
  }

  private getParallelCompileExt(
    gl: WebGLRenderingContext | WebGL2RenderingContext,
  ): ParallelShaderCompileExt | null {
    if (this.parallelCompileExt !== undefined) {
      return this.parallelCompileExt;
    }
    try {
      const ext = gl.getExtension(
        "KHR_parallel_shader_compile",
      ) as ParallelShaderCompileExt | null;
      this.parallelCompileExt =
        ext && typeof ext.COMPLETION_STATUS_KHR === "number" ? ext : null;
    } catch {
      this.parallelCompileExt = null;
    }
    return this.parallelCompileExt;
  }

  private runSerializedCompile<T>(task: () => Promise<T>): Promise<T> {
    const run = this.compileQueueTail.then(task, task);
    this.compileQueueTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private computeMaterialShaderKey(
    obj: THREE.Object3D,
    mat: THREE.Material,
  ): string {
    const anyObj = obj as THREE.Object3D & {
      isInstancedMesh?: boolean;
      instanceColor?: THREE.InstancedBufferAttribute | null;
      isSkinnedMesh?: boolean;
      isPoints?: boolean;
      isLine?: boolean;
      isLineSegments?: boolean;
      isSprite?: boolean;
      geometry?: THREE.BufferGeometry;
    };
    const geo = anyObj.geometry;
    const objFlags =
      (anyObj.isInstancedMesh ? 1 : 0) |
      (anyObj.instanceColor ? 2 : 0) |
      (anyObj.isSkinnedMesh ? 4 : 0) |
      (anyObj.isPoints ? 8 : 0) |
      (anyObj.isLine ? 16 : 0) |
      (anyObj.isLineSegments ? 32 : 0) |
      (anyObj.isSprite ? 64 : 0) |
      (obj.receiveShadow ? 128 : 0) |
      (geo?.attributes?.color ? 256 : 0) |
      (geo?.attributes?.uv1 ? 512 : 0) |
      (geo?.attributes?.tangent ? 1024 : 0) |
      (geo?.morphAttributes?.position?.length ? 2048 : 0) |
      (this.scene?.environment ? 4096 : 0);

    const customCacheKey =
      typeof mat.customProgramCacheKey === "function"
        ? mat.customProgramCacheKey()
        : "";
    const hasCustomBeforeCompile =
      mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;

    if (
      (mat as THREE.ShaderMaterial).isShaderMaterial ||
      (mat as THREE.RawShaderMaterial).isRawShaderMaterial
    ) {
      const sm = mat as THREE.ShaderMaterial;
      const defines = sm.defines
        ? Object.keys(sm.defines)
            .sort()
            .map((k) => `${k}=${String(sm.defines[k])}`)
            .join(",")
        : "";
      const vs = sm.vertexShader || "";
      const fs = sm.fragmentShader || "";
      const shaderFlags =
        (sm.transparent ? 1 : 0) |
        (sm.toneMapped ? 2 : 0) |
        (sm.fog ? 4 : 0) |
        (sm.lights ? 8 : 0) |
        (sm.clipping ? 16 : 0) |
        ((sm.side & 3) << 5) |
        (sm.vertexColors ? 128 : 0) |
        (sm.depthTest ? 256 : 0) |
        (sm.depthWrite ? 512 : 0) |
        ((sm.blending & 7) << 10);
      return `SH|${mat.type}|${objFlags}|${shaderFlags}|${customCacheKey}|${defines}|${vs.length}:${fs.length}|${hashShaderSource(vs)}|${hashShaderSource(fs)}`;
    }

    const std = mat as THREE.MeshPhysicalMaterial & {
      sizeAttenuation?: boolean;
      flatShading?: boolean;
      wireframe?: boolean;
      alphaHash?: boolean;
    };
    const mapMask =
      (std.map ? 1 : 0) |
      (std.normalMap ? 2 : 0) |
      (std.bumpMap ? 4 : 0) |
      (std.roughnessMap ? 8 : 0) |
      (std.metalnessMap ? 16 : 0) |
      (std.emissiveMap ? 32 : 0) |
      (std.aoMap ? 64 : 0) |
      (std.alphaMap ? 128 : 0) |
      (std.envMap ? 256 : 0) |
      (std.lightMap ? 512 : 0) |
      (std.displacementMap ? 1024 : 0) |
      (std.clearcoatMap ? 2048 : 0) |
      (std.clearcoatNormalMap ? 4096 : 0) |
      (std.clearcoatRoughnessMap ? 8192 : 0) |
      (std.sheenColorMap ? 16384 : 0) |
      (std.transmissionMap ? 32768 : 0) |
      (std.thicknessMap ? 65536 : 0) |
      (std.specularIntensityMap ? 131072 : 0) |
      (std.specularColorMap ? 262144 : 0) |
      (std.iridescenceMap ? 524288 : 0);

    const matFlags =
      (mat.transparent ? 1 : 0) |
      (mat.alphaTest > 0 ? 2 : 0) |
      (std.alphaHash ? 4 : 0) |
      (mat.vertexColors ? 8 : 0) |
      (std.flatShading ? 16 : 0) |
      (std.wireframe ? 32 : 0) |
      ((mat.side & 3) << 6) |
      (mat.toneMapped ? 256 : 0) |
      (std.fog ? 512 : 0) |
      (mat.dithering ? 1024 : 0) |
      (mat.premultipliedAlpha ? 2048 : 0) |
      ((std.clearcoat ?? 0) > 0 ? 4096 : 0) |
      ((std.sheen ?? 0) > 0 ? 8192 : 0) |
      ((std.transmission ?? 0) > 0 ? 16384 : 0) |
      ((std.iridescence ?? 0) > 0 ? 32768 : 0) |
      (std.sizeAttenuation === false ? 65536 : 0) |
      (std.normalMapType === THREE.ObjectSpaceNormalMap ? 131072 : 0);

    // If a material patches shaders via onBeforeCompile without a customProgramCacheKey,
    // keep its UUID in the key so it is never falsely deduplicated.
    const customSuffix = hasCustomBeforeCompile
      ? customCacheKey || `obc:${mat.uuid}`
      : customCacheKey;
    const envCubeUvHeight =
      (
        this.scene?.environment as
          | { image?: { height?: number } }
          | null
          | undefined
      )?.image?.height ?? 0;

    return `PBR|${mat.type}|${objFlags}|${mapMask}|${matFlags}|e${envCubeUvHeight}|${customSuffix}`;
  }

  /**
   * Yields to a brand-new standalone macrotask (MessageChannel when available,
   * falling back to setTimeout(0)) so heavy WebGL boot/precompile continuations
   * never coalesce into gsap.ticker's requestAnimationFrame task.
   */
  private yieldToMacrotask(): Promise<void> {
    if (typeof window === "undefined") {
      return new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      let timerId: number | null = null;
      let channel: MessageChannel | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.activePrecompileCancels.delete(finish);
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        if (channel) {
          channel.port1.onmessage = null;
          try {
            channel.port1.close();
            channel.port2.close();
          } catch {
            // Ignore already-closed ports
          }
          channel = null;
        }
        resolve();
      };
      this.activePrecompileCancels.add(finish);
      if (typeof MessageChannel === "function") {
        try {
          channel = new MessageChannel();
          channel.port1.onmessage = finish;
          channel.port2.postMessage(null);
          return;
        } catch {
          if (channel) {
            channel.port1.onmessage = null;
            try {
              channel.port1.close();
              channel.port2.close();
            } catch {
              // Ignore
            }
            channel = null;
          }
        }
      }
      timerId = window.setTimeout(finish, 0);
    });
  }

  private async yieldOutOfFrame(): Promise<void> {
    await this.waitForNextAnimationFrame();
    if (this.disposed || this.webglFailed || this.contextLost) return;
    await this.yieldToMacrotask();
  }

  private waitForNextAnimationFrame(): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    if (this.isHidden) {
      return new Promise((resolve) => {
        let settled = false;
        let timerId: number | null = null;
        const finish = () => {
          if (settled) return;
          settled = true;
          this.activePrecompileCancels.delete(finish);
          if (timerId !== null) {
            window.clearTimeout(timerId);
            timerId = null;
          }
          resolve();
        };
        this.activePrecompileCancels.add(finish);
        timerId = window.setTimeout(finish, 24);
      });
    }
    return new Promise((resolve) => {
      let settled = false;
      let raf = 0;
      let fallbackTimer: number | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.activePrecompileCancels.delete(finish);
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        resolve();
      };
      this.activePrecompileCancels.add(finish);
      raf = requestAnimationFrame(finish);
      fallbackTimer = window.setTimeout(finish, 120);
    });
  }

  private waitForIdleSlice(timeoutMs: number): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    const idleWin = window as IdleCallbackWindow;
    return new Promise((resolve) => {
      let settled = false;
      let timerId: number | null = null;
      let idleId: number | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.activePrecompileCancels.delete(finish);
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        if (idleId !== null) {
          idleWin.cancelIdleCallback?.(idleId);
          idleId = null;
        }
        resolve();
      };
      this.activePrecompileCancels.add(finish);
      if (typeof idleWin.requestIdleCallback === "function") {
        idleId = idleWin.requestIdleCallback(
          (deadline) => {
            idleId = null;
            if (deadline.timeRemaining() >= 4 || deadline.didTimeout) {
              finish();
            } else {
              timerId = window.setTimeout(finish, 16);
            }
          },
          { timeout: timeoutMs },
        );
      } else {
        timerId = window.setTimeout(finish, Math.min(timeoutMs, 32));
      }
    });
  }

  private waitInterruptibleTimeout(
    ms: number,
    wakeOnUrgent = false,
  ): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    return new Promise<void>((resolve) => {
      let settled = false;
      let timerId: number | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.activePrecompileCancels.delete(finish);
        if (wakeOnUrgent) {
          const wakeIdx = this.urgentWakeResolvers.indexOf(finish);
          if (wakeIdx !== -1) this.urgentWakeResolvers.splice(wakeIdx, 1);
        }
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        resolve();
      };
      this.activePrecompileCancels.add(finish);
      if (wakeOnUrgent) {
        this.urgentWakeResolvers.push(finish);
      }
      timerId = window.setTimeout(finish, ms);
    });
  }

  private createRigYieldSlice(): () => Promise<void> {
    return async (): Promise<void> => {
      if (this.disposed || this.webglFailed || this.contextLost) {
        return;
      }
      // Yield past a paint frame into a fresh macrotask so each geometry/texture
      // build chunk runs outside gsap.ticker's rAF callback (< 50 ms task).
      await this.yieldOutOfFrame();
      if (this.disposed || this.webglFailed || this.contextLost) {
        return;
      }
      // Pause background rig construction while the user is actively scrolling or dragging;
      // even when urgent, wait briefly during active pointer drag / peak wheel velocity.
      while (
        !this.disposed &&
        !this.webglFailed &&
        !this.contextLost &&
        this.isUserActivelyInteracting(this.precompileUrgent)
      ) {
        const pauseWindow = this.precompileUrgent ? 140 : 260;
        const waitMs = Math.max(
          48,
          Math.min(180, pauseWindow - (performance.now() - this.lastScrollOrDragMs)),
        );
        await this.waitInterruptibleTimeout(waitMs, false);
      }
    };
  }

  private async waitForPrecompileSlot(urgent = false): Promise<boolean> {
    while (!this.disposed && !this.webglFailed && !this.contextLost) {
      await this.waitForNextAnimationFrame();
      if (this.disposed || this.webglFailed || this.contextLost) return false;

      const isUrgentNow = urgent || this.precompileUrgent;
      if (this.isUserActivelyInteracting(isUrgentNow)) {
        // Pause precompiling while the user scrolls or drags so ANGLE D3D11 never stalls scroll frames.
        // Do NOT register in urgentWakeResolvers so scroll events cannot short-circuit the pause.
        const pauseWindow = isUrgentNow ? 140 : 260;
        const waitMs = Math.max(
          48,
          Math.min(200, pauseWindow - (performance.now() - this.lastScrollOrDragMs)),
        );
        await this.waitInterruptibleTimeout(waitMs, false);
        continue;
      }

      if (!isUrgentNow) {
        await this.waitForIdleSlice(260);
        if (this.disposed || this.webglFailed || this.contextLost) return false;
        if (this.isUserActivelyInteracting(false)) {
          continue;
        }
      } else {
        // Exit rAF into a fresh macrotask so urgent precompile never merges into gsap.ticker
        await this.yieldToMacrotask();
        if (this.disposed || this.webglFailed || this.contextLost) return false;
      }
      return true;
    }
    return false;
  }

  private async initHeroRobotRigAsync(): Promise<void> {
    if (!this.renderer || !this.scene || this.robot) return;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const buildOpts: BuildRobotOptions = {
      deferWiringHarness: true,
      deferExplodedSignals: true,
      ...(this.wasMobileViewport
        ? { sliceBudgetMs: MOBILE_ROBOT_BUILD_SLICE_BUDGET_MS }
        : {}),
    };
    const buildMod = buildRobotMod as unknown as {
      buildFreenovePyroBot: (
        maxAnisotropy: number,
        options?: BuildRobotOptions,
      ) => BuiltFreenoveRobot;
      buildFreenovePyroBotAsync?: (
        maxAnisotropy: number,
        options?: BuildRobotOptions,
      ) => Promise<BuiltFreenoveRobot>;
    };
    const robot: BuiltFreenoveRobot =
      typeof buildMod.buildFreenovePyroBotAsync === "function"
        ? await buildMod.buildFreenovePyroBotAsync(maxAniso, buildOpts)
        : buildMod.buildFreenovePyroBot(maxAniso, buildOpts);
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      !this.renderer ||
      !this.scene ||
      this.robot
    ) {
      robot.dispose();
      return;
    }
    this.robot = robot;
    this.wiringHarnessParent = robot.wiringHarnessGroup?.parent ?? null;
    this.explodedSignalParent = robot.explodedSignalGroup?.parent ?? null;
    this.wiringHarnessStaticLoaded =
      typeof robot.isWiringHarnessBuilt === "function"
        ? robot.isWiringHarnessBuilt()
        : Boolean(
            robot.wiringHarnessGroup &&
              robot.wiringHarnessGroup.children.length > 0,
          );
    this.wiringHarnessExplodedLoaded = Boolean(
      robot.explodedSignalGroup &&
        robot.explodedSignalGroup.children.length > 0,
    );
    this.scene.add(robot.root);

    this.componentDimAmounts = robot.components.map(() => 0);

    // Register symmetric horology wheel pivots & TT motor groups for ±X outward disassembly slide
    const robotExt = robot as BuiltFreenoveRobot & {
      wheelPivots?: ReadonlyArray<unknown>;
      motorGroups?: ReadonlyArray<unknown>;
    };
    this.wheelPivotEntries =
      extractHorologyPivots(robotExt.wheelPivots).length > 0
        ? extractHorologyPivots(robotExt.wheelPivots)
        : extractHorologyPivots(robot.wheelSpins);
    const explicitMotors = extractHorologyPivots(robotExt.motorGroups);
    if (explicitMotors.length > 0) {
      this.motorGroupEntries = explicitMotors;
    } else {
      const motorRig = robot.components.find((c) => c.meta.id === "tt-motors");
      const fallbackMotors = motorRig
        ? motorRig.group.children.filter(
            (child): child is THREE.Group =>
              child instanceof THREE.Group && Math.abs(child.position.x) > 0.01,
          )
        : [];
      this.motorGroupEntries = extractHorologyPivots(fallbackMotors);
    }

    // Register the 6 brass hex standoff pillars for subtle radial horology splay (±0.010 m) in exploded view
    const standoffRig = robot.components.find(
      (c) => c.meta.id === "brass-standoffs",
    );
    if (standoffRig) {
      standoffRig.group.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh || obj.userData.isHitProxy) return;
        const baseX = obj.position.x;
        const baseZ = obj.position.z;
        const r = Math.hypot(baseX, baseZ);
        if (r < 0.01) return;
        this.standoffMeshEntries.push({
          obj,
          baseX,
          baseZ,
          splayX: (baseX / r) * 0.01,
          splayZ: (baseZ / r) * 0.01,
        });
      });
    }

    this.estopBaseY = robot.estopCapGroup ? robot.estopCapGroup.position.y : 0;
    this.armShoulderOrigin.copy(robot.armShoulderGroup.position);
    this.upperJawBaseX = robot.upperJawGroup.rotation.x;
    this.lowerJawBaseX = robot.lowerJawGroup.rotation.x;
    this.wristBaseX = robot.wristGroup.rotation.x;

    robot.armShoulderGroup.rotation.x = 0;
    robot.armElbowGroup.rotation.x = 0;
    robot.wristGroup.rotation.x = this.wristBaseX;
    robot.upperJawGroup.rotation.x = this.upperJawBaseX;
    robot.lowerJawGroup.rotation.x = this.lowerJawBaseX;
    this.currentShoulderX = 0;
    this.prevShadowShoulderX = 0;

    if (robot.blanketPivotGroup) {
      this.blanketPivotBasePos.copy(robot.blanketPivotGroup.position);
      this.blanketPivotBaseRotX = robot.blanketPivotGroup.rotation.x;
      this.currentBlanketPivotX = this.blanketPivotBaseRotX;
      this.prevShadowBlanketPivotX = this.blanketPivotBaseRotX;
      robot.blanketPivotGroup.rotation.x = this.currentBlanketPivotX;

      // Mount lightweight stitch-anchored pendulum pivots on stowed crimson pull straps
      const strapMeshes: THREE.Mesh[] = [];
      robot.blanketPivotGroup.traverse((obj) => {
        if (
          (obj as THREE.Mesh).isMesh &&
          obj.name === "FireBlanket_WovenCrimsonPullStrap"
        ) {
          strapMeshes.push(obj as THREE.Mesh);
        }
      });
      strapMeshes.forEach((strapMesh, idx) => {
        const ribbonParent = strapMesh.parent;
        if (!ribbonParent) return;
        const rawAnchor =
          (strapMesh.userData as { strapAnchorLocal?: unknown } | undefined)
            ?.strapAnchorLocal ??
          (ribbonParent.userData as { strapAnchorLocal?: unknown } | undefined)
            ?.strapAnchorLocal;
        let ax = idx === 0 ? -0.02 : 0.018;
        let ay = -0.0032;
        let az = idx === 0 ? 0.0212 : 0.0205;
        if (
          Array.isArray(rawAnchor) &&
          rawAnchor.length >= 3 &&
          typeof rawAnchor[0] === "number" &&
          typeof rawAnchor[1] === "number" &&
          typeof rawAnchor[2] === "number"
        ) {
          ax = rawAnchor[0];
          ay = rawAnchor[1];
          az = rawAnchor[2];
        } else if (rawAnchor && typeof rawAnchor === "object") {
          const vec = rawAnchor as { x?: unknown; y?: unknown; z?: unknown };
          if (
            typeof vec.x === "number" &&
            typeof vec.y === "number" &&
            typeof vec.z === "number"
          ) {
            ax = vec.x;
            ay = vec.y;
            az = vec.z;
          }
        }
        const pivot = new THREE.Group();
        pivot.name = `FireBlanket_StrapPendulumPivot_${idx}`;
        pivot.position.set(ax, ay, az);
        ribbonParent.add(pivot);
        strapMesh.position.set(
          strapMesh.position.x - ax,
          strapMesh.position.y - ay,
          strapMesh.position.z - az,
        );
        pivot.add(strapMesh);
        this.stowedStrapPivots.push({
          pivot,
          phase: idx * 0.85,
          curX: 0,
          curZ: 0,
        });
      });
    }

    if (this.xrayMode) {
      robot.setXRayMode(true);
    }
    this.emitBootMilestone("robot-built");
  }

  private async bootstrapFirstFrameAsync(initialScroll: number): Promise<void> {
    if (
      this.disposed ||
      this.webglFailed ||
      !this.renderer ||
      !this.scene ||
      !this.camera
    ) {
      return;
    }

    try {
      // Yield to a fresh macrotask right after constructor so Hero DOM/CSS paint and
      // gsap.ticker's rAF callback never stack on top of WebGLRenderer initialization.
      await this.yieldToMacrotask();
      if (this.disposed || this.webglFailed || this.contextLost || !this.renderer || !this.scene) {
        return;
      }

      // Slice 1: Studio environment + lights + pre-baked Studio CubeUV IBL (zero runtime PMREM on happy path)
      if (!this.env) {
        const isMobile = Boolean(this.wasMobileViewport);
        const prebakedStudioTex =
          this.initialPrebakedStudioTex ?? getCachedPrebakedIbl("studio") ?? null;
        this.initialPrebakedStudioTex = null;
        const envOptions: StudioEnvironmentOptions = {
          prebakedStudioTex,
          isMobile,
          onStudioEnvReady: (texture) => {
            if (this.disposed || this.webglFailed || this.contextLost) return;
            const prevHeight = this.lastStudioEnvHeight;
            const nextHeight =
              (texture as { image?: { height?: number } } | null)?.image?.height ?? 0;
            this.lastStudioEnvHeight = nextHeight;
            this.studioEnvReady = true;
            if (prevHeight > 0 && nextHeight > 0 && prevHeight !== nextHeight) {
              this.compiledShaderKeys.clear();
              this.compiledOffscreenShaderKeys.clear();
            }
            if (this.initialShadersReady) {
              // Refresh studio reflections cleanly without resetting the 2s stillness settle clock
              this.wakeIdle({ userInput: false });
            }
          },
        };
        this.env = createStudioEnvironment(this.scene, this.renderer, envOptions);
        this.lastStudioEnvHeight =
          (
            this.scene.environment as
              | { image?: { height?: number } }
              | null
              | undefined
          )?.image?.height ?? 0;
        if (prebakedStudioTex) {
          this.studioEnvReady = true;
        }
        // Hold desktop studioReflector allocation until robot offscreen-RT shaders are
        // precompiled one-per-frame so Reflector.onBeforeRender never triggers a synchronous
        // 300+ ms getProgramParameter stall on its first capture.
        if (!isMobile) {
          this.env.setReflectorPrecompileReady?.(false);
        }
        // Enforce PCFSoftShadowMap after environment init (eliminates VSM stripes & grey frustum wedge)
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.shadowMap.needsUpdate = false;
        // Sync env viewport/size from constructor measurements without triggering a forced layout read
        this.env.setViewportMobile?.(isMobile);
        this.env.resize?.(
          this.lastResizeW,
          this.lastResizeH,
          this.currentDprCap,
        );
        this.lastResizeEnvReady = true;
        this.emitBootMilestone("three-ready");
      }

      // Yield cleanly between environment setup and hero robot assembly (full frame yield on mobile)
      if (this.wasMobileViewport) {
        await this.yieldOutOfFrame();
      } else {
        await this.yieldToMacrotask();
      }
      if (this.disposed || this.webglFailed || this.contextLost || !this.renderer || !this.scene) {
        return;
      }

      // Slice 2: Hero 14-part robot geometry + textures (runs concurrently with in-flight Studio IBL prefetch)
      if (!this.robot) {
        await this.initHeroRobotRigAsync();
      }
      if (
        this.disposed ||
        this.webglFailed ||
        this.contextLost ||
        !this.renderer ||
        !this.scene ||
        !this.robot
      ) {
        return;
      }

      // Await pre-baked Studio IBL readiness with a short timeout guard so Hero Frame 1
      // paints immediately on mount without stalling on slow network IBL fetches
      // (onStudioEnvReady upgrades reflections seamlessly if IBL resolves afterward).
      const studioEnvReadyPromise =
        this.env?.studioEnvReadyPromise ?? this.initialPrebakedStudioPromise ?? null;
      this.initialPrebakedStudioPromise = null;
      if (studioEnvReadyPromise && !this.studioEnvReady) {
        const remainingGuardMs = Math.max(
          80,
          Math.min(
            STUDIO_IBL_READY_TIMEOUT_MS,
            STUDIO_IBL_READY_TIMEOUT_MS - (performance.now() - this.bootStartMs),
          ),
        );
        await Promise.race([
          studioEnvReadyPromise.catch(() => undefined),
          this.waitInterruptibleTimeout(remainingGuardMs),
        ]);
        if (
          this.disposed ||
          this.webglFailed ||
          this.contextLost ||
          !this.renderer ||
          !this.scene
        ) {
          return;
        }
        this.lastStudioEnvHeight =
          (
            this.scene.environment as
              | { image?: { height?: number } }
              | null
              | undefined
          )?.image?.height ?? this.lastStudioEnvHeight;
      }

      // Yield cleanly before starting time-sliced screen shader precompilation
      await this.yieldToMacrotask();
      if (this.disposed || this.webglFailed || this.contextLost || !this.renderer || !this.scene) {
        return;
      }

      const gl = this.renderer.getContext();
      if (gl && !gl.isContextLost()) {
        try {
          // Yield per unique hero screen shader permutation while respecting KHR_parallel_shader_compile.
          await this.precompileDetachedGroupAsync(this.scene, {
            fastBoot: true,
            passMode: "screen",
          });
          if (!this.disposed && !this.contextLost && this.scene) {
            this.markMaterialsCompiled(this.scene);
          }
        } catch {
          // Non-fatal: continue to first frame render
        }
      }

      if (this.disposed || this.webglFailed || this.contextLost) {
        return;
      }

      // Yield between material precompile slices and incremental GPU texture upload slices
      await this.yieldToMacrotask();
      if (this.disposed || this.webglFailed || this.contextLost || !this.renderer || !this.scene) {
        return;
      }

      await this.preuploadTexturesAsync(this.scene, true);
      if (this.disposed || this.webglFailed || this.contextLost || !this.renderer) {
        return;
      }

      // Yield into a clean macrotask then immediately paint Hero Frame 1 without blocking on overlays
      await this.yieldToMacrotask();
      if (this.disposed || this.webglFailed || this.contextLost || !this.renderer) {
        return;
      }

      // Split Frame 1 main pass and incremental shadow-depth shader precompilation onto separate
      // frames/macrotasks so first paint and Hero Frame 2 never stack synchronous depth shader compiles.
      this.renderer.shadowMap.needsUpdate = false;
      this.shadowsDirty = true;
      this.shadowDepthPrecompileReady = false;
      this.initialShadersReady = true;
      this.shadersPrewarmed = true;
      this.lastTime = performance.now();
      this.lastActivityMs = this.bootStartMs;
      this.renderFrame(this.lastTime);
      this.emitBootMilestone("first-frame");

      if (
        !this.externalRenderLoop &&
        !this.isHidden &&
        !this.disposed &&
        !this.contextLost &&
        this.isStageRenderable()
      ) {
        this.startLoop();
      }

      // Strictly defer hero shadow-depth warmup and secondary rig scheduling until AFTER Hero Frame 2
      // has painted so Frame 1/2 stay TBT-clean and never run compileAsync in the same tick as hero geometry creation.
      const effectiveInitialScroll = Math.max(initialScroll, this.scrollTarget);
      if (effectiveInitialScroll >= 0.14 && !this.overlayRigsBuilt) {
        this.ensureOverlayRigsBuilt(false);
      }
      if (
        effectiveInitialScroll >= WIRING_HARNESS_CHAPTER3_TRIGGER &&
        !this.wiringHarnessExplodedLoaded
      ) {
        void this.ensureWiringHarnessBuiltAsync(true, effectiveInitialScroll >= 0.42);
      }

      const heroRobotRoot = this.robot?.root ?? null;
      void (async () => {
        const minFramesBeforeShadow = this.wasMobileViewport
          ? MOBILE_BOOT_SHADOW_DEFER_FRAMES
          : 2;
        const maxWaits = this.wasMobileViewport ? 12 : 6;
        for (let waits = 0; waits < maxWaits; waits++) {
          if (this.disposed || this.webglFailed || this.contextLost) return;
          if (this.frameCount >= minFramesBeforeShadow) break;
          await this.waitForNextAnimationFrame();
        }
        if (this.disposed || this.webglFailed || this.contextLost) return;

        // Yield cleanly out of rAF past Hero Frame 2 (extra frames on mobile past veil lift)
        // before launching incremental shadow-depth warmup or arming idle secondary-rig schedules.
        await this.yieldOutOfFrame();
        if (this.wasMobileViewport) {
          await this.yieldOutOfFrame();
        }
        if (this.disposed || this.webglFailed || this.contextLost) return;

        if (heroRobotRoot && this.robot) {
          try {
            await this.precompileShadowDepthShadersAsync(heroRobotRoot, {
              fastBoot: true,
            });
          } finally {
            if (!this.disposed && !this.webglFailed && !this.contextLost) {
              this.shadowDepthPrecompileReady = true;
              this.shadowsDirty = true;
              // Wake for the settled shadow bake without resetting the 2s studio idle timer
              this.wakeIdle({ userInput: false });
            }
          }
          // Defer desktop offscreen-RT shader precompile past the 2.2s hero boot window + idle callback
          this.scheduleHeroOffscreenPrecompile();
        } else {
          this.shadowDepthPrecompileReady = true;
          this.env?.setReflectorPrecompileReady?.(true);
        }

        if (!this.disposed && !this.webglFailed && !this.contextLost) {
          this.scheduleLazyBuilds(Math.max(initialScroll, this.scrollTarget));
        }
      })();
    } catch {
      this.webglFailed = true;
      this.cleanupPartialInit();
      this.callbacks.onWebGLFallback?.();
    }
  }

  private async preuploadTexturesAsync(
    root: THREE.Object3D,
    fastBoot = false,
  ): Promise<void> {
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      !this.renderer ||
      typeof this.renderer.initTexture !== "function"
    ) {
      return;
    }
    const gl = this.renderer.getContext();
    if (!gl || gl.isContextLost()) return;

    const pending: THREE.Texture[] = [];
    const seen = new Set<string>();
    const enqueueTex = (candidate: unknown): void => {
      if (!candidate || typeof candidate !== "object") return;
      const tex = candidate as THREE.Texture;
      if (!tex.isTexture || !tex.uuid) return;
      if (this.uploadedTextureUuids.has(tex.uuid) || seen.has(tex.uuid)) return;
      seen.add(tex.uuid);
      pending.push(tex);
    };

    const texKeys = [
      "map",
      "normalMap",
      "roughnessMap",
      "metalnessMap",
      "emissiveMap",
      "aoMap",
      "bumpMap",
      "alphaMap",
      "envMap",
      "lightMap",
      "displacementMap",
    ] as const;

    // Enqueue scene.environment (pre-baked CubeUV DataTexture) so it uploads in its own
    // macrotask slice before Hero Frame 1 instead of stalling the first draw call.
    enqueueTex((root as THREE.Scene).environment);

    root.traverse((obj) => {
      if (obj.userData?.isHitProxy === true) return;
      const matField = (obj as THREE.Object3D & {
        material?: THREE.Material | THREE.Material[];
      }).material;
      if (!matField) return;
      const mats = Array.isArray(matField) ? matField : [matField];
      for (const mat of mats) {
        if (!mat || mat.visible === false) continue;
        const rec = mat as unknown as Record<string, unknown>;
        for (const k of texKeys) {
          enqueueTex(rec[k]);
        }
        const uniforms = (mat as THREE.ShaderMaterial).uniforms;
        if (uniforms && typeof uniforms === "object") {
          for (const key of Object.keys(uniforms)) {
            enqueueTex(uniforms[key]?.value);
          }
        }
      }
    });

    if (pending.length === 0) return;

    let idx = 0;
    while (idx < pending.length) {
      if (
        this.disposed ||
        this.webglFailed ||
        this.contextLost ||
        !this.renderer
      ) {
        return;
      }
      if (fastBoot) {
        await this.yieldToMacrotask();
      } else {
        const ready = await this.waitForPrecompileSlot(this.precompileUrgent);
        if (!ready) return;
      }
      if (
        this.disposed ||
        this.webglFailed ||
        this.contextLost ||
        !this.renderer
      ) {
        return;
      }
      const activeGl = this.renderer.getContext();
      if (!activeGl || activeGl.isContextLost()) return;

      const sliceStart = performance.now();
      const sliceBudgetMs = this.getPrecompileSliceBudgetMs();
      const maxTexPerSlice = this.wasMobileViewport ? 1 : 2;
      let uploadedInSlice = 0;
      while (idx < pending.length) {
        const tex = pending[idx++];
        try {
          this.renderer.initTexture(tex);
          this.uploadedTextureUuids.add(tex.uuid);
        } catch {
          // Non-fatal: WebGL uploads lazily on first draw
        }
        uploadedInSlice++;
        if (
          uploadedInSlice >= maxTexPerSlice ||
          performance.now() - sliceStart >= sliceBudgetMs
        ) {
          break;
        }
      }
    }
  }

  private precompileDetachedGroupAsync(
    group: THREE.Object3D,
    optionsOrFastBoot:
      | boolean
      | { fastBoot?: boolean; passMode?: PrecompilePassMode } = false,
  ): Promise<void> {
    const fastBoot =
      typeof optionsOrFastBoot === "boolean"
        ? optionsOrFastBoot
        : Boolean(optionsOrFastBoot.fastBoot);
    const passMode: PrecompilePassMode =
      typeof optionsOrFastBoot === "boolean"
        ? "screen"
        : optionsOrFastBoot.passMode ?? "screen";
    const wantScreen = passMode === "screen" || passMode === "both";
    const wantOffscreen = passMode === "offscreen" || passMode === "both";

    return this.runSerializedCompile(async () => {
      if (
        this.disposed ||
        this.webglFailed ||
        this.contextLost ||
        !this.renderer ||
        !this.scene ||
        !this.camera
      ) {
        return;
      }
      const gl = this.renderer.getContext();
      if (!gl || gl.isContextLost()) return;
      const parallelExt = this.getParallelCompileExt(gl);

      const collectTargetsForPass = (
        isOffscreen: boolean,
      ): Array<{
        obj: THREE.Object3D;
        materialUuids: string[];
        shaderKeys: string[];
      }> => {
        const compiledUuids = isOffscreen
          ? this.compiledOffscreenMaterialUuids
          : this.compiledMaterialUuids;
        const compiledKeys = isOffscreen
          ? this.compiledOffscreenShaderKeys
          : this.compiledShaderKeys;
        const queuedShaderKeys = new Set<string>();
        const targets: Array<{
          obj: THREE.Object3D;
          materialUuids: string[];
          shaderKeys: string[];
        }> = [];
        const collectPostOrder = (node: THREE.Object3D): void => {
          for (let i = 0; i < node.children.length; i++) {
            collectPostOrder(node.children[i]);
          }
          if (node.userData?.isHitProxy === true) {
            return;
          }
          const renderable = node as THREE.Object3D & {
            isMesh?: boolean;
            isLine?: boolean;
            isPoints?: boolean;
            isSprite?: boolean;
            material?: THREE.Material | THREE.Material[];
          };
          if (
            !renderable.isMesh &&
            !renderable.isLine &&
            !renderable.isPoints &&
            !renderable.isSprite
          ) {
            return;
          }
          const matField = renderable.material;
          if (!matField) return;
          const mats = Array.isArray(matField) ? matField : [matField];
          const newUuids: string[] = [];
          const newKeys: string[] = [];
          for (const m of mats) {
            if (!m || m.visible === false || compiledUuids.has(m.uuid)) continue;
            const shaderKey = this.computeMaterialShaderKey(node, m);
            if (
              compiledKeys.has(shaderKey) ||
              queuedShaderKeys.has(shaderKey)
            ) {
              compiledUuids.add(m.uuid);
              continue;
            }
            queuedShaderKeys.add(shaderKey);
            newUuids.push(m.uuid);
            newKeys.push(shaderKey);
          }
          if (newKeys.length > 0) {
            targets.push({
              obj: node,
              materialUuids: newUuids,
              shaderKeys: newKeys,
            });
          }
        };
        collectPostOrder(group);
        return targets;
      };

      const runPass = async (isOffscreen: boolean): Promise<void> => {
        const targets = collectTargetsForPass(isOffscreen);
        if (targets.length === 0) return;

        const compiledUuids = isOffscreen
          ? this.compiledOffscreenMaterialUuids
          : this.compiledMaterialUuids;
        const compiledKeys = isOffscreen
          ? this.compiledOffscreenShaderKeys
          : this.compiledShaderKeys;
        let materialsInIdleTurn = 0;

        for (let cursor = 0; cursor < targets.length; cursor++) {
          if (
            this.disposed ||
            this.webglFailed ||
            this.contextLost ||
            !this.renderer ||
            !this.scene ||
            !this.camera
          ) {
            return;
          }

          const entry = targets[cursor];
          let stillNeeded = false;
          for (const key of entry.shaderKeys) {
            if (!compiledKeys.has(key)) {
              stillNeeded = true;
              break;
            }
          }
          if (!stillNeeded) {
            for (const uuid of entry.materialUuids) {
              compiledUuids.add(uuid);
            }
            continue;
          }

          // Isolate fastBoot Hero compiles in cleanly yielded slices (animation-frame boundary
          // on mobile <= 960px to keep Mobile Lighthouse TBT low, standalone macrotasks on desktop),
          // and cap idle precompile waves to <= 2 materials per requestIdleCallback turn.
          if (fastBoot) {
            if (this.wasMobileViewport) {
              await this.yieldOutOfFrame();
            } else {
              await this.yieldToMacrotask();
            }
            if (
              this.disposed ||
              this.webglFailed ||
              this.contextLost ||
              !this.renderer ||
              !this.scene ||
              !this.camera
            ) {
              return;
            }
          } else {
            if (
              materialsInIdleTurn === 0 ||
              materialsInIdleTurn >= IDLE_PRECOMPILE_MAX_MATERIALS_PER_TURN ||
              this.isUserActivelyInteracting(this.precompileUrgent)
            ) {
              if (materialsInIdleTurn > 0) {
                await this.yieldToMacrotask();
              }
              materialsInIdleTurn = 0;
              const slotReady = await this.waitForPrecompileSlot(
                this.precompileUrgent,
              );
              if (
                !slotReady ||
                this.disposed ||
                this.webglFailed ||
                this.contextLost ||
                !this.renderer ||
                !this.scene ||
                !this.camera
              ) {
                return;
              }
            } else {
              await this.yieldToMacrotask();
              if (
                this.disposed ||
                this.webglFailed ||
                this.contextLost ||
                !this.renderer ||
                !this.scene ||
                !this.camera
              ) {
                return;
              }
              if (this.isUserActivelyInteracting(this.precompileUrgent)) {
                materialsInIdleTurn = 0;
                const slotReady = await this.waitForPrecompileSlot(
                  this.precompileUrgent,
                );
                if (
                  !slotReady ||
                  this.disposed ||
                  this.webglFailed ||
                  this.contextLost ||
                  !this.renderer ||
                  !this.scene ||
                  !this.camera
                ) {
                  return;
                }
              }
            }
          }

          const activeGl = this.renderer.getContext();
          if (!activeGl || activeGl.isContextLost()) return;

          // Isolate strictly this single renderable: Three's compile() uses scene.traverse()
          // which ignores child.visible = false, so temporarily splice children out and restore
          // synchronously in finally before awaiting compilePromise.
          const prevGroupVis = group.visible;
          const prevObjVis = entry.obj.visible;
          const prevRenderTarget = this.renderer.getRenderTarget();
          const detachedChildren =
            entry.obj.children.length > 0
              ? entry.obj.children.splice(0, entry.obj.children.length)
              : null;
          let compilePromise: Promise<THREE.Object3D> | null = null;
          const sliceStartMs = performance.now();

          group.visible = true;
          entry.obj.visible = true;

          try {
            if (isOffscreen) {
              this.renderer.setRenderTarget(this.getPrecompileOffscreenRT());
            } else if (prevRenderTarget !== null) {
              this.renderer.setRenderTarget(null);
            }
            if (PRECOMPILE_BATCH_MAX_MATERIALS >= 1) {
              compilePromise = this.renderer.compileAsync(
                entry.obj,
                this.camera,
                this.scene,
              );
            }
          } catch {
            // Non-fatal: WebGL compiles lazily on demand
          } finally {
            if (this.renderer.getRenderTarget() !== prevRenderTarget) {
              this.renderer.setRenderTarget(prevRenderTarget);
            }
            if (detachedChildren) {
              entry.obj.children.push(...detachedChildren);
            }
            entry.obj.visible = prevObjVis;
            group.visible = prevGroupVis;
          }

          const syncSetupElapsed = performance.now() - sliceStartMs;
          if (compilePromise) {
            try {
              // Poll KHR_parallel_shader_compile COMPLETION_STATUS_KHR before advancing
              await compilePromise;
              if (!this.disposed && !this.contextLost) {
                for (const key of entry.shaderKeys) {
                  compiledKeys.add(key);
                }
                for (const uuid of entry.materialUuids) {
                  compiledUuids.add(uuid);
                }
                materialsInIdleTurn++;
                // Yield out of the current batch whenever slice budget (<= 6 ms mobile / <= 8 ms desktop)
                // is exceeded, parallel compile extension is absent, or the <= 2 material turn cap is reached.
                const sliceBudgetMs = this.getPrecompileSliceBudgetMs();
                const sliceElapsed = performance.now() - sliceStartMs;
                if (
                  !parallelExt ||
                  syncSetupElapsed >= sliceBudgetMs ||
                  sliceElapsed >= sliceBudgetMs ||
                  this.wasMobileViewport ||
                  materialsInIdleTurn >= IDLE_PRECOMPILE_MAX_MATERIALS_PER_TURN
                ) {
                  materialsInIdleTurn = IDLE_PRECOMPILE_MAX_MATERIALS_PER_TURN;
                  await this.yieldToMacrotask();
                }
              }
            } catch {
              // Non-fatal
            }
          }
        }
      };

      if (wantScreen) {
        await runPass(false);
      }
      if (
        wantOffscreen &&
        !this.disposed &&
        !this.webglFailed &&
        !this.contextLost
      ) {
        if (wantScreen) {
          await this.yieldToMacrotask();
        }
        if (!this.disposed && !this.webglFailed && !this.contextLost) {
          await runPass(true);
        }
      }
      if (
        wantScreen &&
        wantOffscreen &&
        !this.disposed &&
        !this.webglFailed &&
        !this.contextLost
      ) {
        await this.yieldToMacrotask();
        if (!this.disposed && !this.webglFailed && !this.contextLost) {
          await this.precompileShadowDepthLockedAsync(group, fastBoot);
        }
      }

      if (
        !fastBoot &&
        wantScreen &&
        !this.disposed &&
        !this.webglFailed &&
        !this.contextLost
      ) {
        await this.yieldToMacrotask();
        if (!this.disposed && !this.webglFailed && !this.contextLost) {
          await this.preuploadTexturesAsync(group, false);
        }
      }

      if (!this.disposed && !this.contextLost && wantScreen) {
        this.markMaterialsCompiled(group);
      }
    });
  }

  private computeShadowDepthKey(
    obj: THREE.Object3D,
    mat: THREE.Material,
  ): string {
    const anyObj = obj as THREE.Object3D & {
      isInstancedMesh?: boolean;
      isSkinnedMesh?: boolean;
      isPoints?: boolean;
      isLine?: boolean;
      isLineSegments?: boolean;
      customDepthMaterial?: THREE.Material;
      geometry?: THREE.BufferGeometry;
    };
    if (anyObj.customDepthMaterial) {
      return `SD_CUSTOM|${anyObj.customDepthMaterial.uuid}|${anyObj.isInstancedMesh ? 1 : 0}|${anyObj.isSkinnedMesh ? 2 : 0}`;
    }
    const std = mat as THREE.MeshStandardMaterial & {
      wireframe?: boolean;
      displacementMap?: THREE.Texture | null;
      displacementScale?: number;
      alphaMap?: THREE.Texture | null;
      map?: THREE.Texture | null;
    };
    const effectiveSide =
      mat.shadowSide !== null
        ? mat.shadowSide
        : mat.side === THREE.FrontSide
          ? THREE.BackSide
          : mat.side === THREE.BackSide
            ? THREE.FrontSide
            : THREE.DoubleSide;
    const hasMap = Boolean(std.map);
    const mapChannel = hasMap && std.map ? std.map.channel : 0;
    const hasAlphaMap = Boolean(std.alphaMap);
    const alphaMapChannel = hasAlphaMap && std.alphaMap ? std.alphaMap.channel : 0;
    const hasAlphaTest = mat.alphaTest > 0;
    const hasDisp =
      Boolean(std.displacementMap) &&
      (typeof std.displacementScale !== "number" || std.displacementScale !== 0);
    const clipCount =
      this.renderer?.localClippingEnabled &&
      mat.clipShadows &&
      Array.isArray(mat.clippingPlanes)
        ? mat.clippingPlanes.length
        : 0;
    const geo = anyObj.geometry;
    const objFlags =
      (anyObj.isInstancedMesh ? 1 : 0) |
      (anyObj.isSkinnedMesh ? 2 : 0) |
      (anyObj.isPoints ? 4 : 0) |
      (anyObj.isLine ? 8 : 0) |
      (anyObj.isLineSegments ? 16 : 0) |
      (geo?.morphAttributes?.position?.length ? 32 : 0) |
      (std.wireframe ? 64 : 0) |
      (hasMap ? 128 : 0) |
      (hasAlphaMap ? 256 : 0) |
      (hasAlphaTest ? 512 : 0) |
      (hasDisp ? 1024 : 0);
    return `SD|${objFlags}|${effectiveSide}|${mapChannel}|${alphaMapChannel}|${clipCount}`;
  }

  private async precompileShadowDepthLockedAsync(
    group: THREE.Object3D,
    fastBoot = false,
  ): Promise<void> {
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      !this.renderer ||
      !this.scene ||
      !this.camera
    ) {
      return;
    }
    const gl = this.renderer.getContext();
    if (!gl || gl.isContextLost()) return;
    const parallelExt = this.getParallelCompileExt(gl);

    const queuedKeys = new Set<string>();
    const targets: Array<{
      obj: THREE.Object3D;
      srcMat: THREE.Material;
      depthKey: string;
    }> = [];

    const collectPostOrder = (node: THREE.Object3D): void => {
      for (let i = 0; i < node.children.length; i++) {
        collectPostOrder(node.children[i]);
      }
      if (!node.castShadow || node.userData?.isHitProxy === true) {
        return;
      }
      const renderable = node as THREE.Object3D & {
        isMesh?: boolean;
        isLine?: boolean;
        isPoints?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      if (!renderable.isMesh && !renderable.isLine && !renderable.isPoints) {
        return;
      }
      const matField = renderable.material;
      if (!matField) return;
      const mats = Array.isArray(matField) ? matField : [matField];
      for (const m of mats) {
        if (!m || m.visible === false) continue;
        const depthKey = this.computeShadowDepthKey(node, m);
        if (
          this.compiledShadowDepthKeys.has(depthKey) ||
          queuedKeys.has(depthKey)
        ) {
          continue;
        }
        queuedKeys.add(depthKey);
        targets.push({ obj: node, srcMat: m, depthKey });
      }
    };
    collectPostOrder(group);

    if (targets.length === 0) return;

    const shadowScene = this.getShadowPrecompileScene();
    const shadowCam = this.getShadowPrecompileCamera();
    let materialsInIdleTurn = 0;

    for (let cursor = 0; cursor < targets.length; cursor++) {
      if (
        this.disposed ||
        this.webglFailed ||
        this.contextLost ||
        !this.renderer ||
        !this.scene ||
        !this.camera
      ) {
        return;
      }

      const entry = targets[cursor];
      if (this.compiledShadowDepthKeys.has(entry.depthKey)) {
        continue;
      }

      // Isolate fastBoot shadow-depth compiles cleanly (animation-frame boundary on mobile <= 960px
      // to keep Mobile Lighthouse TBT low, standalone macrotask on desktop), and cap idle shadow-depth
      // waves to <= 2 materials per requestIdleCallback turn.
      if (fastBoot) {
        if (this.wasMobileViewport) {
          await this.yieldOutOfFrame();
        } else {
          await this.yieldToMacrotask();
        }
        if (
          this.disposed ||
          this.webglFailed ||
          this.contextLost ||
          !this.renderer
        ) {
          return;
        }
      } else {
        if (
          materialsInIdleTurn === 0 ||
          materialsInIdleTurn >= IDLE_PRECOMPILE_MAX_MATERIALS_PER_TURN ||
          this.isUserActivelyInteracting(this.precompileUrgent)
        ) {
          if (materialsInIdleTurn > 0) {
            await this.yieldToMacrotask();
          }
          materialsInIdleTurn = 0;
          const slotReady = await this.waitForPrecompileSlot(this.precompileUrgent);
          if (
            !slotReady ||
            this.disposed ||
            this.webglFailed ||
            this.contextLost ||
            !this.renderer
          ) {
            return;
          }
        } else {
          await this.yieldToMacrotask();
          if (
            this.disposed ||
            this.webglFailed ||
            this.contextLost ||
            !this.renderer
          ) {
            return;
          }
          if (this.isUserActivelyInteracting(this.precompileUrgent)) {
            materialsInIdleTurn = 0;
            const slotReady = await this.waitForPrecompileSlot(this.precompileUrgent);
            if (
              !slotReady ||
              this.disposed ||
              this.webglFailed ||
              this.contextLost ||
              !this.renderer
            ) {
              return;
            }
          }
        }
      }

      const activeGl = this.renderer.getContext();
      if (!activeGl || activeGl.isContextLost()) return;

      const meshLike = entry.obj as THREE.Object3D & {
        material: THREE.Material | THREE.Material[];
        customDepthMaterial?: THREE.Material;
      };
      let depthMat: THREE.Material;
      if (meshLike.customDepthMaterial) {
        depthMat = meshLike.customDepthMaterial;
      } else {
        const src = entry.srcMat as THREE.MeshStandardMaterial & {
          wireframe?: boolean;
          displacementMap?: THREE.Texture | null;
          displacementScale?: number;
          displacementBias?: number;
          alphaMap?: THREE.Texture | null;
          map?: THREE.Texture | null;
        };
        const synthesized = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
        });
        synthesized.side =
          src.shadowSide !== null
            ? src.shadowSide
            : src.side === THREE.FrontSide
              ? THREE.BackSide
              : src.side === THREE.BackSide
                ? THREE.FrontSide
                : THREE.DoubleSide;
        synthesized.wireframe = Boolean(src.wireframe);
        synthesized.alphaTest = src.alphaTest;
        const placeholder = this.getShadowPrecompilePlaceholderTex();
        if (src.map) {
          synthesized.map = src.map.channel === 0 ? placeholder : src.map;
        }
        if (src.alphaMap) {
          synthesized.alphaMap =
            src.alphaMap.channel === 0 ? placeholder : src.alphaMap;
        }
        if (
          src.displacementMap &&
          (typeof src.displacementScale !== "number" || src.displacementScale !== 0)
        ) {
          synthesized.displacementMap =
            src.displacementMap.channel === 0 ? placeholder : src.displacementMap;
          synthesized.displacementScale = src.displacementScale ?? 1;
          synthesized.displacementBias = src.displacementBias ?? 0;
        }
        if (
          this.renderer.localClippingEnabled &&
          src.clipShadows &&
          Array.isArray(src.clippingPlanes) &&
          src.clippingPlanes.length > 0
        ) {
          synthesized.clipShadows = true;
          synthesized.clippingPlanes = src.clippingPlanes;
          synthesized.clipIntersection = src.clipIntersection;
        }
        // Retain the tiny depth material template so Three's WebGLPrograms cache
        // keeps program.usedTimes >= 1 and returns an instant cache hit on shadow bake.
        this.shadowDepthPrecompileMats.push(synthesized);
        depthMat = synthesized;
      }

      const prevGroupVis = group.visible;
      const prevObjVis = entry.obj.visible;
      const prevMat = meshLike.material;
      const prevRenderTarget = this.renderer.getRenderTarget();
      const detachedChildren =
        entry.obj.children.length > 0
          ? entry.obj.children.splice(0, entry.obj.children.length)
          : null;
      let compilePromise: Promise<THREE.Object3D> | null = null;
      const sliceStartMs = performance.now();

      group.visible = true;
      entry.obj.visible = true;
      meshLike.material = depthMat;

      try {
        this.renderer.setRenderTarget(this.getPrecompileOffscreenRT());
        compilePromise = this.renderer.compileAsync(
          entry.obj,
          shadowCam,
          shadowScene,
        );
      } catch {
        // Non-fatal: WebGLShadowMap compiles lazily on demand
      } finally {
        if (this.renderer.getRenderTarget() !== prevRenderTarget) {
          this.renderer.setRenderTarget(prevRenderTarget);
        }
        meshLike.material = prevMat;
        if (detachedChildren) {
          entry.obj.children.push(...detachedChildren);
        }
        entry.obj.visible = prevObjVis;
        group.visible = prevGroupVis;
      }

      const syncSetupElapsed = performance.now() - sliceStartMs;
      if (compilePromise) {
        try {
          await compilePromise;
          if (!this.disposed && !this.contextLost) {
            this.compiledShadowDepthKeys.add(entry.depthKey);
            materialsInIdleTurn++;
            const sliceBudgetMs = this.getPrecompileSliceBudgetMs();
            const sliceElapsed = performance.now() - sliceStartMs;
            if (
              this.wasMobileViewport ||
              this.precompileUrgent ||
              !parallelExt ||
              syncSetupElapsed >= sliceBudgetMs ||
              sliceElapsed >= sliceBudgetMs ||
              materialsInIdleTurn >= IDLE_PRECOMPILE_MAX_MATERIALS_PER_TURN
            ) {
              materialsInIdleTurn = IDLE_PRECOMPILE_MAX_MATERIALS_PER_TURN;
              await this.yieldToMacrotask();
            }
          }
        } catch {
          // Non-fatal
        }
      }
    }
  }

  private precompileShadowDepthShadersAsync(
    group: THREE.Object3D,
    options?: { fastBoot?: boolean },
  ): Promise<void> {
    const fastBoot = Boolean(options?.fastBoot);
    return this.runSerializedCompile(() =>
      this.precompileShadowDepthLockedAsync(group, fastBoot),
    );
  }

  private scheduleIdleWarmup(): void {
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      typeof window === "undefined"
    ) {
      return;
    }
    if (this.warmupTimeoutId !== null) {
      window.clearTimeout(this.warmupTimeoutId);
      this.warmupTimeoutId = null;
    }
    const idleWin = window as IdleCallbackWindow;
    if (this.warmupIdleId !== null) {
      idleWin.cancelIdleCallback?.(this.warmupIdleId);
      this.warmupIdleId = null;
    }
    const vw = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const isUnscrolledMobile =
      (Boolean(this.wasMobileViewport) || vw <= 960) &&
      !this.hasRealUserInteraction &&
      this.scrollTarget < SECONDARY_SCROLL_TRIGGER;
    const remainingBootMs = Math.max(
      0,
      HERO_BOOT_WINDOW_MS - (performance.now() - this.bootStartMs),
    );
    const delayMs = isUnscrolledMobile
      ? MOBILE_UNSCROLLED_QUIET_FALLBACK_MS
      : Math.max(IDLE_WARMUP_DELAY_MS, remainingBootMs + 200);
    this.warmupTimeoutId = window.setTimeout(() => {
      this.warmupTimeoutId = null;
      if (this.disposed || this.webglFailed || this.contextLost) return;
      if (typeof idleWin.requestIdleCallback === "function") {
        this.warmupIdleId = idleWin.requestIdleCallback(
          () => {
            this.warmupIdleId = null;
            void this.warmUpShadersAsync();
          },
          { timeout: 1200 },
        );
      } else {
        void this.warmUpShadersAsync();
      }
    }, delayMs);
  }

  private async warmUpShadersAsync(forceRecompile = false): Promise<void> {
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      !this.renderer ||
      !this.scene ||
      !this.camera
    ) {
      return;
    }
    const gl = this.renderer.getContext();
    if (!gl || gl.isContextLost()) return;

    if (this.shaderCompileInFlight) {
      if (forceRecompile) {
        this.shaderCompileQueued = true;
      }
      return;
    }

    if (forceRecompile) {
      this.compiledMaterialUuids.clear();
      this.compiledOffscreenMaterialUuids.clear();
      this.compiledShaderKeys.clear();
      this.compiledOffscreenShaderKeys.clear();
      this.disposeShadowPrecompileResources();
    }

    // Skip redundant full-scene compileAsync passes whenever all mounted materials
    // have already been precompiled individually.
    if ((!this.shadersPrewarmed || forceRecompile) && this.hasUncompiledMaterials(this.scene)) {
      this.shaderCompileInFlight = true;
      try {
        await this.precompileDetachedGroupAsync(this.scene);
        if (
          !this.disposed &&
          !this.contextLost &&
          this.scene &&
          !this.hasUncompiledMaterials(this.scene)
        ) {
          this.shadersPrewarmed = true;
        }
      } catch {
        // Non-fatal: WebGL compiles remaining shaders lazily on demand
      } finally {
        this.shaderCompileInFlight = false;
      }

      if (this.shaderCompileQueued && !this.disposed && !this.contextLost) {
        this.shaderCompileQueued = false;
        void this.warmUpShadersAsync(true);
        return;
      }
    } else if (!this.disposed && !this.contextLost) {
      this.shadersPrewarmed = true;
    }

    if (!this.disposed && !this.contextLost) {
      this.scheduleIdleClothPrewarm();
    }
  }

  private scheduleIdleClothPrewarm(): void {
    if (
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      !this.fireCooktop ||
      this.clothPrewarmTicks >= CLOTH_PREWARM_MAX_TICKS ||
      this.clothIdleId !== null ||
      this.clothFallbackTimerId !== null ||
      typeof window === "undefined"
    ) {
      return;
    }

    const runStep = () => {
      if (
        this.disposed ||
        this.webglFailed ||
        this.contextLost ||
        !this.fireCooktop ||
        this.clothPrewarmTicks >= CLOTH_PREWARM_MAX_TICKS
      ) {
        return;
      }
      const cooktopPrewarm = this.fireCooktop as FireCooktopRig & {
        stepClothPrewarm?: (budgetMs?: number) => boolean;
        isClothPrewarmed?: () => boolean;
      };
      if (cooktopPrewarm.isClothPrewarmed?.()) {
        this.clothPrewarmTicks = CLOTH_PREWARM_MAX_TICKS;
        return;
      }
      if (
        !this.isHidden &&
        !this.prevShowCooktop &&
        !this.isUserActivelyInteracting() &&
        this.scrollSmooth < 0.62 &&
        this.actionMode !== "film"
      ) {
        if (typeof cooktopPrewarm.stepClothPrewarm === "function") {
          const done = cooktopPrewarm.stepClothPrewarm(4);
          this.clothPrewarmTicks = done
            ? CLOTH_PREWARM_MAX_TICKS
            : this.clothPrewarmTicks + 1;
        } else {
          this.fireCooktop.update(0, this.elapsed, 0, this.reducedMotion);
          this.clothPrewarmTicks++;
        }
      }
      if (this.clothPrewarmTicks < CLOTH_PREWARM_MAX_TICKS) {
        this.scheduleIdleClothPrewarm();
      }
    };

    const idleWin = window as IdleCallbackWindow;
    if (typeof idleWin.requestIdleCallback === "function") {
      this.clothIdleId = idleWin.requestIdleCallback(
        () => {
          this.clothIdleId = null;
          runStep();
        },
        { timeout: 600 },
      );
    } else {
      this.clothFallbackTimerId = window.setTimeout(() => {
        this.clothFallbackTimerId = null;
        runStep();
      }, 48);
    }
  }

  private cleanupPartialInit(): void {
    this.cancelIdleWarmup();
    this.compiledMaterialUuids.clear();
    this.compiledOffscreenMaterialUuids.clear();
    this.compiledShaderKeys.clear();
    this.compiledOffscreenShaderKeys.clear();
    this.disposeShadowPrecompileResources();
    this.shadowDepthPrecompileReady = false;
    this.uploadedTextureUuids.clear();
    this.disposePrecompileOffscreenRT();
    this.parallelCompileExt = undefined;
    this.precompileUrgent = false;
    this.mobileLazyDeferredForInteraction = false;
    this.overlayBuildGeneration++;
    this.secondaryBuildGeneration++;
    this.sensorOverlayPromise = null;
    this.explodedGuidesPromise = null;
    this.wiringHarnessStaticPromise = null;
    this.wiringHarnessExplodedPromise = null;
    this.wiringHarnessStaticLoaded = false;
    this.wiringHarnessExplodedLoaded = false;
    this.wiringHarnessParent = null;
    this.explodedSignalParent = null;
    this.fireCooktopPromise = null;
    this.kitchenCounterPromise = null;
    this.robotEyePromise = null;
    this.kitchenEnvReady = false;
    this.kitchenEnvPromise = null;
    this.initialPrebakedStudioTex = null;
    this.initialPrebakedStudioPromise = null;
    this.studioEnvReady = false;
    this.lastStudioEnvHeight = 0;
    this.overlayBuildPromise = null;
    this.secondaryBuildPromise = null;
    this.wakeIdleDelayResolvers();
    this.robotEyeReadPending = false;
    this.overlayRigsBuilt = false;
    this.secondaryRigsBuilt = false;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.disposeWiringHarnessFadeMaterials();
    this.robotEye?.dispose();
    this.robotEye = null;
    this.robotEyeCanvas = null;
    this.robotEyeFrame = null;
    if (this.explodedGuides) {
      this.explodedGuides.group.removeFromParent();
      this.explodedGuides.dispose();
      this.explodedGuides = null;
    }
    this.ultrasonicConePivot?.removeFromParent();
    this.ultrasonicConePivot = null;
    this.ultrasonicFloorArcPivot = null;
    this.cameraFrustumGroup?.removeFromParent();
    this.cameraFrustumGroup = null;
    this.trajectoryGroup = null;
    this.sensorOverlay?.dispose();
    this.sensorOverlay = null;
    if (this.kitchenCounter) {
      this.kitchenCounter.group.removeFromParent();
      this.kitchenCounter.dispose();
      this.kitchenCounter = null;
    }
    this.fireCooktop?.dispose();
    this.fireCooktop = null;
    this.robot?.dispose();
    this.robot = null;
    this.wheelPivotEntries = [];
    this.motorGroupEntries = [];
    this.standoffMeshEntries = [];
    this.stowedStrapPivots = [];
    this.env?.dispose();
    this.env = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
  }

  private clearCameraPresetToHero(): void {
    if (this.activeCameraPreset === "hero") return;
    this.activeCameraPreset = "hero";
    this.presetTarget = getCameraPreset("hero");
    if (this.reducedMotion) {
      stepPresetTransition(this.presetState, this.presetTarget, 0, { instant: true });
    }
    this.callbacks.onCameraPresetChange?.("hero");
  }

  private startLoop(): void {
    if (
      this.rafId !== 0 ||
      this.externalRenderLoop ||
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      this.isHidden ||
      !this.initialShadersReady ||
      !this.isStageRenderable() ||
      this.isIdleSettled
    ) {
      return;
    }
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private syncOrbitDirty(): void {
    const nextDirty =
      this.roverPovEnabled ||
      this.activeCameraPreset !== "hero" ||
      (this.userOrbitDirtyEligible &&
        !this.isPreviewOrbit &&
        (Math.abs(this.userYawTarget) > 0.04 ||
          Math.abs(this.userPitchTarget) > 0.04));
    if (nextDirty !== this.orbitDirty) {
      this.orbitDirty = nextDirty;
      this.callbacks.onOrbitDirty?.(nextDirty);
    }
  }

  private notifyRobotEyeCaptured(): void {
    this.onRobotEyeCaptured?.();
    if (
      this.callbacks.onRobotEyeCaptured &&
      this.callbacks.onRobotEyeCaptured !== this.onRobotEyeCaptured
    ) {
      this.callbacks.onRobotEyeCaptured();
    }
  }

  public getSignalHitProxies(): THREE.Mesh[] {
    const proxies = this.robot?.signalHitProxies;
    return proxies && proxies.length > 0 ? proxies : [];
  }

  private isObjectWorldVisible(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  private extractSignalBus(obj: THREE.Object3D | null | undefined): SignalBusId | null {
    let cur: THREE.Object3D | null | undefined = obj;
    for (let depth = 0; cur && depth < 4; depth++) {
      const ud = cur.userData;
      const candidate =
        ud?.signalBus ?? ud?.signalBusId ?? ud?.busId ?? ud?.bus ?? ud?.busType;
      if (
        typeof candidate === "string" &&
        Object.prototype.hasOwnProperty.call(SIGNAL_BUS_ENDPOINT_IDS, candidate)
      ) {
        return candidate as SignalBusId;
      }
      cur = cur.parent;
    }
    return null;
  }

  private setHoveredSignalBus(bus: SignalBusId | null): void {
    if (this.hoveredSignalBus === bus) return;
    this.hoveredSignalBus = bus;
    this.componentsSettled = false;
    this.onSignalBusHover?.(bus);
    if (
      this.callbacks.onSignalBusHover &&
      this.callbacks.onSignalBusHover !== this.onSignalBusHover
    ) {
      this.callbacks.onSignalBusHover(bus);
    }
  }

  private notifySignalBusClick(bus: SignalBusId | null): void {
    const hasCallback = Boolean(this.onSignalBusClick || this.callbacks.onSignalBusClick);
    const isSamePinnedBus =
      bus !== null &&
      (this.highlightedSignalBus === bus ||
        (Array.isArray(this.highlightedSignalBus) &&
          this.highlightedSignalBus.length === 1 &&
          this.highlightedSignalBus[0] === bus));
    if (!hasCallback) {
      if (bus === null || isSamePinnedBus) {
        this.setHighlightedSignalBus(null);
        if (isSamePinnedBus && bus !== null) {
          this.suppressedHoverSignalBus = bus;
          this.setHoveredSignalBus(null);
        }
      } else {
        this.setHighlightedSignalBus(bus);
      }
      return;
    }
    this.onSignalBusClick?.(bus);
    if (
      this.callbacks.onSignalBusClick &&
      this.callbacks.onSignalBusClick !== this.onSignalBusClick
    ) {
      this.callbacks.onSignalBusClick(bus);
    }
    if (bus !== null && isSamePinnedBus && this.highlightedSignalBus === null) {
      this.suppressedHoverSignalBus = bus;
      this.setHoveredSignalBus(null);
    }
  }

  private emitLiveConfidence(pct: number): void {
    const rounded = Math.round(THREE.MathUtils.clamp(pct, 0, 100) * 10) / 10;
    if (this.lastEmittedConfidence !== rounded) {
      this.lastEmittedConfidence = rounded;
      this.callbacks.onLiveConfidenceChange?.(rounded);
    }
  }

  private renderRobotEyePass(
    activeFireIntensity: number,
    filterOverride?: RobotEyeFilter,
    forceMobileSnapshot = false,
  ): void {
    const eyeNeeded = this.aiVisionActive || this.commandDrawerOpen;
    if (
      !this.robotEye ||
      !this.renderer ||
      !this.scene ||
      !eyeNeeded ||
      !this.isStageRenderable() ||
      this.robotEyeReadPending
    ) {
      return;
    }
    const eyeExt = this.robotEye as RobotEyeRig & {
      isReadPending?: () => boolean;
      renderOffscreenAsync?: (
        renderer: THREE.WebGLRenderer,
        scene: THREE.Scene,
        filter: RobotEyeFilter,
        isFireActive?: boolean,
        anchors?: WorldFeatureAnchors | null,
        isExtinguished?: boolean,
        fireIntensity?: number,
        postSmotherAgeSec?: number,
      ) => Promise<RobotEyeFrame | null>;
    };
    if (typeof eyeExt.isReadPending === "function" && eyeExt.isReadPending()) {
      return;
    }
    // Never run continuous offscreen gl.readPixels on portrait mobile (vw <= 960 && vh > 520)
    // while the phone sheet is collapsed (landscape mobile has a side-by-side 48% dock and stays live)
    const vw = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const vh = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const isPortraitMobile = vw <= 960 && vh > 520;
    if (
      isPortraitMobile &&
      !this.mobileSheetExpanded &&
      !this.aiVisionActive &&
      !forceMobileSnapshot
    ) {
      return;
    }

    const prevSensorVis = this.sensorOverlay ? this.sensorOverlay.group.visible : false;
    const prevUltrasonicConeVis = this.ultrasonicConePivot ? this.ultrasonicConePivot.visible : false;
    const prevCameraFrustumVis = this.cameraFrustumGroup ? this.cameraFrustumGroup.visible : false;
    const prevGuidesVis = this.explodedGuides ? this.explodedGuides.group.visible : false;
    const cooktopWithEmbers = this.fireCooktop as
      | (FireCooktopRig & { setEmberVisible?: (visible: boolean) => void })
      | null;
    const fallbackEmberObj =
      !cooktopWithEmbers?.setEmberVisible && this.fireCooktop
        ? this.fireCooktop.group.getObjectByName("Rising_Ember_Sparks") ?? null
        : null;
    const prevFallbackEmberVis = fallbackEmberObj ? fallbackEmberObj.visible : false;
    if (this.sensorOverlay) this.sensorOverlay.group.visible = false;
    if (this.ultrasonicConePivot) this.ultrasonicConePivot.visible = false;
    if (this.cameraFrustumGroup) this.cameraFrustumGroup.visible = false;
    if (this.explodedGuides) this.explodedGuides.group.visible = false;
    if (cooktopWithEmbers?.setEmberVisible) {
      cooktopWithEmbers.setEmberVisible(false);
    } else if (fallbackEmberObj) {
      fallbackEmberObj.visible = false;
    }

    const restoreOverlayVisibility = () => {
      if (this.sensorOverlay) this.sensorOverlay.group.visible = prevSensorVis;
      if (this.ultrasonicConePivot) this.ultrasonicConePivot.visible = prevUltrasonicConeVis;
      if (this.cameraFrustumGroup) this.cameraFrustumGroup.visible = prevCameraFrustumVis;
      if (this.explodedGuides) this.explodedGuides.group.visible = prevGuidesVis;
      if (cooktopWithEmbers?.setEmberVisible) {
        cooktopWithEmbers.setEmberVisible(true);
      } else if (fallbackEmberObj) {
        fallbackEmberObj.visible = prevFallbackEmberVis;
      }
    };

    try {
      const isEyeFireActive =
        this.inFireStage && this.fireActive && activeFireIntensity > 0.08;
      const isExtinguished =
        this.inFireStage && !this.fireActive && this.blanketDeployed;
      type ExtendedWorldFeatureAnchors = WorldFeatureAnchors & {
        panCenter?: THREE.Vector3 | null;
        panRadius?: number;
        panHeight?: number;
        postSmotherAgeSec?: number;
      };
      const cooktopWithAnchors = this.fireCooktop as
        | (FireCooktopRig & {
            getWorldFeatureAnchors?: () => ExtendedWorldFeatureAnchors;
            getPostSmotherAge?: () => number;
          })
        | null;
      const postSmotherAgeSec = cooktopWithAnchors?.getPostSmotherAge?.() ?? 0;
      let anchors: ExtendedWorldFeatureAnchors | null = null;
      if (this.fireCooktop && this.fireCooktop.group.visible) {
        this.fireCooktop.group.updateMatrixWorld();
        this.fireCooktop.group.localToWorld(
          this.fallbackPanAnchor.set(0, 0.039, 0),
        );
      }
      if (cooktopWithAnchors?.getWorldFeatureAnchors) {
        const rawAnchors: ExtendedWorldFeatureAnchors =
          cooktopWithAnchors.getWorldFeatureAnchors();
        anchors = {
          ...rawAnchors,
          panCenter:
            rawAnchors.panCenter ?? (this.fireCooktop ? this.fallbackPanAnchor : null),
          panRadius: rawAnchors.panRadius ?? 0.1115,
          panHeight: rawAnchors.panHeight ?? 0.068,
          flameHeight: rawAnchors.flameHeight ?? 0.175,
          flameRadius: rawAnchors.flameRadius ?? 0.082,
          fireIntensity: activeFireIntensity,
          postSmotherAgeSec,
        };
      } else if (this.fireCooktop) {
        const pos = this.fireCooktop.group.position;
        this.fallbackFlameAnchor.set(pos.x, pos.y + 0.125, pos.z);
        this.fallbackDecoyAnchor.set(pos.x - 0.225, pos.y + 0.009, pos.z - 0.04);
        this.fallbackSteamAnchor.set(pos.x, pos.y + 0.135, pos.z);
        anchors = {
          flameCenter:
            this.currentScenario === "fire" && isEyeFireActive
              ? this.fallbackFlameAnchor
              : null,
          decoyCenter:
            this.currentScenario === "decoy_plate" ? this.fallbackDecoyAnchor : null,
          steamCenter:
            this.currentScenario === "steam_plume" ? this.fallbackSteamAnchor : null,
          panCenter: this.fallbackPanAnchor,
          panRadius: 0.1115,
          panHeight: 0.068,
          flameHeight: 0.175,
          flameRadius: 0.082,
          fireIntensity: activeFireIntensity,
          postSmotherAgeSec,
        };
      }

      const activeFilter =
        filterOverride ?? (this.aiVisionActive ? this.visionPreviewMode : "rgb");

      if (typeof eyeExt.renderOffscreenAsync === "function") {
        this.robotEyeReadPending = true;
        const asyncPromise = eyeExt.renderOffscreenAsync(
          this.renderer,
          this.scene,
          activeFilter,
          isEyeFireActive,
          anchors,
          isExtinguished,
          activeFireIntensity,
        );
        // The WebGL render target pass runs synchronously before async pixel readback resolves
        restoreOverlayVisibility();
        void asyncPromise
          .then((frame) => {
            if (
              this.disposed ||
              this.contextLost ||
              (!this.aiVisionActive && !this.commandDrawerOpen)
            ) {
              return;
            }
            this.robotEyeFrame = frame;
            this.robotEyeCanvas = frame ? frame.canvas : null;
            if (this.robotEyeCanvas) {
              if (forceMobileSnapshot) {
                this.mobileInitialEyeCaptured = true;
              }
              this.notifyRobotEyeCaptured();
            }
          })
          .catch(() => {
            // Non-fatal: next scheduled capture retries cleanly
          })
          .finally(() => {
            this.robotEyeReadPending = false;
          });
        return;
      }

      const rawResult = this.robotEye.renderOffscreen(
        this.renderer,
        this.scene,
        activeFilter,
        isEyeFireActive,
        anchors,
        isExtinguished,
        activeFireIntensity,
      ) as RobotEyeFrame | Promise<RobotEyeFrame | null> | null;

      if (
        rawResult &&
        typeof (rawResult as Promise<RobotEyeFrame | null>).then === "function"
      ) {
        this.robotEyeReadPending = true;
        restoreOverlayVisibility();
        void (rawResult as Promise<RobotEyeFrame | null>)
          .then((frame) => {
            if (
              this.disposed ||
              this.contextLost ||
              (!this.aiVisionActive && !this.commandDrawerOpen)
            ) {
              return;
            }
            this.robotEyeFrame = frame;
            this.robotEyeCanvas = frame ? frame.canvas : null;
            if (this.robotEyeCanvas) {
              if (forceMobileSnapshot) {
                this.mobileInitialEyeCaptured = true;
              }
              this.notifyRobotEyeCaptured();
            }
          })
          .catch(() => {
            // Non-fatal
          })
          .finally(() => {
            this.robotEyeReadPending = false;
          });
        return;
      }

      this.robotEyeFrame = rawResult as RobotEyeFrame | null;
      this.robotEyeCanvas = this.robotEyeFrame ? this.robotEyeFrame.canvas : null;
      restoreOverlayVisibility();
    } catch {
      restoreOverlayVisibility();
    }
  }

  private bindEvents(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;

    const onPointerMove = (e: PointerEvent) => {
      this.lastPointerType = e.pointerType || "mouse";

      // Self-heal if mouse/pen button was released outside browser window/DevTools or over a modal/drawer
      if (this.isDragging && e.pointerType !== "touch" && e.buttons === 0) {
        this.isDragging = false;
        this.touchDragGesture = "undecided";
        this.container.classList.remove("is-dragging");
        dom.style.cursor = "grab";
        this.pointerDirty = true;
      }

      if (e.pointerType === "touch") {
        // Touch gestures NEVER latch hover coordinates or trigger sticky hover callouts
        this.pointerActive = false;
        this.pointerOverUi = false;
        this.pointerNDC.set(-99, -99);
        this.suppressHoverUntilMove = false;
        this.suppressOriginClientX = Number.NaN;
        this.suppressOriginClientY = Number.NaN;
        this.dismissGuardUntilMs = 0;
        this.dismissGuardClientX = Number.NaN;
        this.dismissGuardClientY = Number.NaN;
        this.markRealUserInteraction();
      } else {
        const prevClientX = this.lastPointerClientX;
        const prevClientY = this.lastPointerClientY;
        this.lastPointerClientX = e.clientX;
        this.lastPointerClientY = e.clientY;
        if (
          e.isTrusted &&
          (Math.abs(e.movementX) > 0 ||
            Math.abs(e.movementY) > 0 ||
            (Number.isFinite(prevClientX) &&
              Number.isFinite(prevClientY) &&
              Math.hypot(e.clientX - prevClientX, e.clientY - prevClientY) >= 1))
        ) {
          this.markRealUserInteraction();
        }
        const rect = dom.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.pointerPx.x = x;
        this.pointerPx.y = y;

        const targetEl = e.target instanceof Element ? e.target : null;
        const blockingUi =
          targetEl && targetEl !== dom
            ? targetEl.closest(UI_OVERLAY_RAYCAST_SELECTOR)
            : null;
        const isBlockingUiActive = Boolean(
          blockingUi &&
            !blockingUi.hasAttribute("hidden") &&
            blockingUi.getAttribute("aria-hidden") !== "true",
        );

        // Zero-lag canvas handoff (P2-1): whenever pointermove lands on the WebGL canvas
        // or outside any active blocking UI overlay, clear pointerOverUi immediately so
        // sweeping straight down out of #hud-top or #build-header activates #hover-pin
        // on the very next frame.
        if (targetEl === dom || !isBlockingUiActive) {
          this.pointerOverUi = false;
          this.pointerDirty = true;
        }

        // Ignore synthetic 0px pointermove events emitted right after closing a callout/drawer
        // under a stationary cursor, or sub-threshold jitter during wheel scroll; any genuine
        // pointer motion immediately unlocks hovering all 14 parts.
        let stillSuppressed = false;
        const nowMoveMs = performance.now();
        if (this.dismissGuardUntilMs > 0) {
          if (nowMoveMs >= this.dismissGuardUntilMs) {
            this.dismissGuardUntilMs = 0;
            this.dismissGuardClientX = Number.NaN;
            this.dismissGuardClientY = Number.NaN;
          } else {
            const hasGuardOrigin =
              Number.isFinite(this.dismissGuardClientX) &&
              Number.isFinite(this.dismissGuardClientY);
            const movedSinceDismiss = hasGuardOrigin
              ? Math.hypot(
                  e.clientX - this.dismissGuardClientX,
                  e.clientY - this.dismissGuardClientY,
                )
              : DISMISS_SYNTHETIC_MOVE_PX;
            if (movedSinceDismiss >= DISMISS_SYNTHETIC_MOVE_PX) {
              this.dismissGuardUntilMs = 0;
              this.dismissGuardClientX = Number.NaN;
              this.dismissGuardClientY = Number.NaN;
            } else {
              stillSuppressed = true;
            }
          }
        }
        if (!stillSuppressed && this.suppressHoverUntilMove) {
          const hasOrigin =
            Number.isFinite(this.suppressOriginClientX) &&
            Number.isFinite(this.suppressOriginClientY);
          const movedPx = hasOrigin
            ? Math.hypot(
                e.clientX - this.suppressOriginClientX,
                e.clientY - this.suppressOriginClientY,
              )
            : HOVER_REENABLE_MOVE_PX;
          if (movedPx >= HOVER_REENABLE_MOVE_PX) {
            this.suppressHoverUntilMove = false;
            this.suppressOriginClientX = Number.NaN;
            this.suppressOriginClientY = Number.NaN;
          } else {
            stillSuppressed = true;
          }
        }

        if (stillSuppressed) {
          this.pointerActive = false;
          this.pointerOverUi = false;
          this.pointerNDC.set(-99, -99);
          this.pointerDirty = true;
        } else {
          this.pointerNDC.x = (x / Math.max(rect.width, 1)) * 2 - 1;
          this.pointerNDC.y = -(y / Math.max(rect.height, 1)) * 2 + 1;
          this.pointerActive = true;
          if (targetEl === dom || !isBlockingUiActive) {
            this.pointerOverUi = false;
            if (!this.isDragging) {
              this.lastCanvasPointerMoveMs = nowMoveMs;
            }
          } else {
            this.pointerOverUi = true;
          }
          this.pointerDirty = true;
        }
      }
      this.wakeIdle();

      if (this.isDragging) {
        const totalDx = Math.abs(e.clientX - this.pointerDownX);
        const totalDy = Math.abs(e.clientY - this.pointerDownY);
        this.pointerDownMoved = Math.max(
          this.pointerDownMoved,
          Math.hypot(totalDx, totalDy),
        );

        const dx = e.clientX - this.dragStartX;
        const dy = e.clientY - this.dragStartY;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;

        if (e.pointerType === "touch") {
          // Lock touch gesture direction from cumulative displacement so mobile vertical
          // swipes NEVER trigger sticky hover/callout or falsify orbitDirty.
          if (
            this.touchDragGesture === "undecided" &&
            Math.max(totalDx, totalDy) >= 8
          ) {
            this.touchDragGesture =
              totalDx > totalDy * 1.35 ? "horizontal-orbit" : "vertical-scroll";
          }
          if (this.touchDragGesture === "vertical-scroll") {
            this.lastScrollOrDragMs = performance.now();
            this.clearTransientTouchHover();
            if (this.forcedHoverId !== null) {
              this.clearHoverLock();
            }
            return;
          }
          if (this.touchDragGesture === "horizontal-orbit" && Math.abs(dx) > 0) {
            this.lastScrollOrDragMs = performance.now();
            this.container.classList.add("is-dragging");
            this.clearCameraPresetToHero();
            this.isPreviewOrbit = false;
            this.userOrbitDirtyEligible = true;
            this.userYawTarget -= dx * 0.0075;
            if (
              this.counterRevealSmooth > 0.5 ||
              this.resolveChapter(this.scrollSmooth) === "in-action"
            ) {
              this.userYawTarget = THREE.MathUtils.clamp(
                this.userYawTarget,
                -0.85,
                0.85,
              );
            }
            this.syncOrbitDirty();
          }
        } else if (
          this.pointerDownMoved > 4 &&
          (Math.abs(dx) > 0 || Math.abs(dy) > 0)
        ) {
          this.lastScrollOrDragMs = performance.now();
          this.container.classList.add("is-dragging");
          this.clearCameraPresetToHero();
          this.isPreviewOrbit = false;
          this.userOrbitDirtyEligible = true;
          this.userYawTarget -= dx * 0.0075;
          if (
            this.counterRevealSmooth > 0.5 ||
            this.resolveChapter(this.scrollSmooth) === "in-action"
          ) {
            this.userYawTarget = THREE.MathUtils.clamp(
              this.userYawTarget,
              -0.85,
              0.85,
            );
          }
          this.userPitchTarget = THREE.MathUtils.clamp(
            this.userPitchTarget + dy * 0.0045,
            -0.44,
            0.48,
          );
          this.syncOrbitDirty();
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.markRealUserInteraction();
      this.lastPointerType = e.pointerType || "mouse";
      this.touchDragGesture = "undecided";
      if (e.pointerType === "touch") {
        this.clearTransientTouchHover();
      }
      this.isDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.pointerDownMoved = 0;
      this.wakeIdle();
      if (e.pointerType !== "touch") {
        dom.style.cursor = "grabbing";
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      this.touchDragGesture = "undecided";
      if (e.pointerType === "touch") {
        this.lastPointerType = "touch";
        this.clearTransientTouchHover();
      }
      if (!this.isDragging) return;
      const moved = Math.max(
        this.pointerDownMoved,
        Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY),
      );
      this.isDragging = false;
      this.pointerDirty = true;
      this.wakeIdle();
      this.container.classList.remove("is-dragging");
      dom.style.cursor = this.hoveredId || this.hoveredSignalBus ? "pointer" : "grab";

      // Clicking/tapping a 3D optical waveguide, motor manifold, or Wi-Fi ring directly isolates that bus;
      // clicking the 3D crimson E-Stop mushroom in "in-action" toggles E-Stop live
      if (moved < 6) {
        if (this.explodedSignalsActive) {
          const pickedBus = this.pickSignalBusAt(e.clientX, e.clientY);
          if (pickedBus) {
            this.notifySignalBusClick(pickedBus);
            return;
          }
          if (
            this.highlightedSignalBus !== null &&
            e.target === dom &&
            !this.pickComponentAt(e.clientX, e.clientY)
          ) {
            this.notifySignalBusClick(null);
          }
        }
        const chapter = this.resolveChapter(this.scrollSmooth);
        const inFireChapters = chapter === "in-action" || this.commandDrawerOpen;
        if (inFireChapters && this.pickComponentAt(e.clientX, e.clientY) === "manual-stop") {
          this.callbacks.onPhysicalEstopClick?.();
        }
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      this.touchDragGesture = "undecided";
      this.pointerActive = false;
      this.pointerOverUi = false;
      this.pointerNDC.set(-99, -99);
      this.suppressedHoverSignalBus = null;
      this.setHoveredSignalBus(null);
      if (e.pointerType === "touch") {
        this.lastPointerType = "touch";
        this.clearTransientTouchHover();
      } else if (!this.forcedHoverId) {
        this.hoveredId = null;
        this.lastHoveredId = null;
        this.cachedHoveredRig = null;
        this.hoveredAnchorObject = null;
        this.hoveredHitObject = null;
        this.suppressHoverUntilMove = false;
        this.suppressOriginClientX = Number.NaN;
        this.suppressOriginClientY = Number.NaN;
        this.dismissGuardUntilMs = 0;
        this.dismissGuardClientX = Number.NaN;
        this.dismissGuardClientY = Number.NaN;
        this.telemetryState.hovered.component = null;
        this.telemetryState.hovered.anchorX = 0;
        this.telemetryState.hovered.anchorY = 0;
        this.telemetryState.hovered.visible = false;
      }
      this.componentsSettled = false;
      this.pointerDirty = true;
      if (!this.isDragging) return;
      this.isDragging = false;
      this.wakeIdle();
      this.container.classList.remove("is-dragging");
      dom.style.cursor = this.hoveredId || this.hoveredSignalBus ? "pointer" : "grab";
    };

    const onPointerEnter = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      this.lastPointerType = e.pointerType || "mouse";
      this.lastPointerClientX = e.clientX;
      this.lastPointerClientY = e.clientY;
      this.pointerOverUi = false;
      if (this.isDragging && e.buttons === 0) {
        this.isDragging = false;
        this.touchDragGesture = "undecided";
        this.container.classList.remove("is-dragging");
      }
      let guardBlocksEnter = false;
      if (this.dismissGuardUntilMs > 0) {
        if (performance.now() >= this.dismissGuardUntilMs) {
          this.dismissGuardUntilMs = 0;
          this.dismissGuardClientX = Number.NaN;
          this.dismissGuardClientY = Number.NaN;
        } else {
          const hasGuardOrigin =
            Number.isFinite(this.dismissGuardClientX) &&
            Number.isFinite(this.dismissGuardClientY);
          const movedSinceDismiss = hasGuardOrigin
            ? Math.hypot(
                e.clientX - this.dismissGuardClientX,
                e.clientY - this.dismissGuardClientY,
              )
            : DISMISS_SYNTHETIC_MOVE_PX;
          if (movedSinceDismiss >= DISMISS_SYNTHETIC_MOVE_PX) {
            this.dismissGuardUntilMs = 0;
            this.dismissGuardClientX = Number.NaN;
            this.dismissGuardClientY = Number.NaN;
          } else {
            guardBlocksEnter = true;
          }
        }
      }
      if (!guardBlocksEnter && this.suppressHoverUntilMove) {
        const hasOrigin =
          Number.isFinite(this.suppressOriginClientX) &&
          Number.isFinite(this.suppressOriginClientY);
        const movedPx = hasOrigin
          ? Math.hypot(
              e.clientX - this.suppressOriginClientX,
              e.clientY - this.suppressOriginClientY,
            )
          : HOVER_REENABLE_MOVE_PX;
        if (movedPx >= HOVER_REENABLE_MOVE_PX) {
          this.suppressHoverUntilMove = false;
          this.suppressOriginClientX = Number.NaN;
          this.suppressOriginClientY = Number.NaN;
        }
      }
      if (!guardBlocksEnter && !this.suppressHoverUntilMove) {
        const rect = dom.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.pointerPx.x = x;
        this.pointerPx.y = y;
        this.pointerNDC.x = (x / Math.max(rect.width, 1)) * 2 - 1;
        this.pointerNDC.y = -(y / Math.max(rect.height, 1)) * 2 + 1;
        this.pointerActive = true;
        this.pointerOverUi = false;
        this.lastCanvasPointerMoveMs = performance.now();
      }
      this.pointerDirty = true;
      this.wakeIdle();
    };

    const onPointerLeave = () => {
      this.pointerActive = false;
      this.pointerOverUi = false;
      this.isDragging = false;
      this.touchDragGesture = "undecided";
      this.container.classList.remove("is-dragging");
      this.suppressedHoverSignalBus = null;
      this.setHoveredSignalBus(null);
      if (!this.forcedHoverId) {
        this.hoveredId = null;
        this.lastHoveredId = null;
        this.cachedHoveredRig = null;
        this.hoveredAnchorObject = null;
        this.hoveredHitObject = null;
        this.suppressHoverUntilMove = false;
        this.suppressOriginClientX = Number.NaN;
        this.suppressOriginClientY = Number.NaN;
        this.dismissGuardUntilMs = 0;
        this.dismissGuardClientX = Number.NaN;
        this.dismissGuardClientY = Number.NaN;
        this.telemetryState.hovered.component = null;
        this.telemetryState.hovered.anchorX = 0;
        this.telemetryState.hovered.anchorY = 0;
        this.telemetryState.hovered.visible = false;
      }
      this.componentsSettled = false;
      this.pointerDirty = true;
      this.pointerNDC.set(-99, -99);
      dom.style.cursor = "default";
      this.wakeIdle();
    };

    const onWindowBlur = () => {
      this.pointerActive = false;
      this.pointerOverUi = false;
      this.isDragging = false;
      this.touchDragGesture = "undecided";
      this.container.classList.remove("is-dragging");
      this.suppressedHoverSignalBus = null;
      this.setHoveredSignalBus(null);
      if (!this.forcedHoverId) {
        this.hoveredId = null;
        this.lastHoveredId = null;
        this.cachedHoveredRig = null;
        this.hoveredAnchorObject = null;
        this.hoveredHitObject = null;
        this.suppressHoverUntilMove = false;
        this.suppressOriginClientX = Number.NaN;
        this.suppressOriginClientY = Number.NaN;
        this.dismissGuardUntilMs = 0;
        this.dismissGuardClientX = Number.NaN;
        this.dismissGuardClientY = Number.NaN;
        this.telemetryState.hovered.component = null;
        this.telemetryState.hovered.anchorX = 0;
        this.telemetryState.hovered.anchorY = 0;
        this.telemetryState.hovered.visible = false;
      }
      this.componentsSettled = false;
      this.pointerDirty = true;
      this.pointerNDC.set(-99, -99);
      dom.style.cursor = "grab";
    };

    const onWheelActivity = (e: WheelEvent) => {
      this.markRealUserInteraction();
      this.lastScrollOrDragMs = performance.now();
      const targetEl = e.target instanceof Element ? e.target : null;
      const inScrollableOverlay = Boolean(
        targetEl && targetEl.closest(SCROLLABLE_OVERLAY_WHEEL_SELECTOR),
      );
      if (!inScrollableOverlay && (Math.abs(e.deltaY) > 2 || Math.abs(e.deltaX) > 2)) {
        this.dismissGuardUntilMs = 0;
        this.dismissGuardClientX = Number.NaN;
        this.dismissGuardClientY = Number.NaN;
        const hasWheelCoords =
          Number.isFinite(e.clientX) &&
          Number.isFinite(e.clientY) &&
          (e.clientX !== 0 || e.clientY !== 0);
        const originX = hasWheelCoords ? e.clientX : this.lastPointerClientX;
        const originY = hasWheelCoords ? e.clientY : this.lastPointerClientY;
        if (this.forcedHoverId !== null) {
          this.clearHoverLock();
          this.dismissGuardUntilMs = 0;
          this.dismissGuardClientX = Number.NaN;
          this.dismissGuardClientY = Number.NaN;
          this.suppressHoverUntilMove = true;
          this.suppressOriginClientX = originX;
          this.suppressOriginClientY = originY;
        } else {
          // Clear any unlocked hover and require genuine pointer motion before re-latching
          // so fast wheel bursts can never leave rubber-wheels latched under a stationary cursor.
          if (
            this.hoveredId !== null ||
            this.cachedHoveredRig !== null ||
            this.hoveredHitObject !== null
          ) {
            this.hoveredId = null;
            this.lastHoveredId = null;
            this.cachedHoveredRig = null;
            this.hoveredAnchorObject = null;
            this.hoveredHitObject = null;
            this.telemetryState.hovered.component = null;
            this.telemetryState.hovered.anchorX = 0;
            this.telemetryState.hovered.anchorY = 0;
            this.telemetryState.hovered.visible = false;
            this.componentsSettled = false;
            if (!this.isDragging) {
              dom.style.cursor = "grab";
            }
          }
          this.pointerActive = false;
          this.pointerNDC.set(-99, -99);
          this.suppressHoverUntilMove = true;
          this.suppressOriginClientX = originX;
          this.suppressOriginClientY = originY;
          this.pointerDirty = true;
        }
      }
      this.wakeIdle();
    };

    const onScrollActivity = () => {
      if (
        (typeof window !== "undefined" && window.scrollY > 4) ||
        this.scrollTarget > 0.005
      ) {
        this.markRealUserInteraction();
      }
      this.lastScrollOrDragMs = performance.now();
      this.pointerDirty = true;
      this.wakeIdle();
    };

    const onKeyDownActivity = (e: KeyboardEvent) => {
      this.markRealUserInteraction();
      if (e.key === "Escape" && (this.forcedHoverId !== null || this.hoveredId !== null)) {
        this.clearHoverLock();
      }
      this.wakeIdle();
    };

    const onUserActivity = () => {
      this.markRealUserInteraction();
      this.wakeIdle();
    };

    const onVisibilityChange = () => {
      this.isHidden = document.visibilityState === "hidden";
      if (this.isHidden) {
        this.stopLoop();
      } else {
        this.wakeIdle();
        if (!this.externalRenderLoop && this.isStageRenderable()) {
          this.startLoop();
        }
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.compiledMaterialUuids.clear();
      this.compiledOffscreenMaterialUuids.clear();
      this.compiledShaderKeys.clear();
      this.compiledOffscreenShaderKeys.clear();
      this.disposeShadowPrecompileResources();
      this.shadowDepthPrecompileReady = false;
      this.uploadedTextureUuids.clear();
      this.disposePrecompileOffscreenRT();
      this.parallelCompileExt = undefined;
      this.robotEyeReadPending = false;
      this.stopLoop();
      this.callbacks.onWebGLFallback?.();
    };

    const onContextRestored = () => {
      this.contextLost = false;
      this.compiledMaterialUuids.clear();
      this.compiledOffscreenMaterialUuids.clear();
      this.compiledShaderKeys.clear();
      this.compiledOffscreenShaderKeys.clear();
      this.disposeShadowPrecompileResources();
      this.shadowDepthPrecompileReady = false;
      this.uploadedTextureUuids.clear();
      this.disposePrecompileOffscreenRT();
      this.parallelCompileExt = undefined;
      this.kitchenEnvReady = false;
      this.kitchenEnvPromise = null;
      if (this.scene?.environment) {
        this.scene.environment.needsUpdate = true;
      }
      this.shadersPrewarmed = false;
      this.shadowsDirty = true;
      this.handleResize();
      this.callbacks.onWebGLRestored?.();
      if (this.robot) {
        const heroRobotRoot = this.robot.root;
        void (async () => {
          try {
            await this.precompileShadowDepthShadersAsync(heroRobotRoot, {
              fastBoot: true,
            });
          } finally {
            if (!this.disposed && !this.webglFailed && !this.contextLost) {
              this.shadowDepthPrecompileReady = true;
              this.shadowsDirty = true;
              this.wakeIdle();
            }
          }
        })();
      } else {
        this.shadowDepthPrecompileReady = true;
      }
      this.scheduleIdleWarmup();
      if (this.kitchenCounter) {
        void this.ensureKitchenEnvReadyAsync();
      }
      this.wakeIdle();
      if (!this.externalRenderLoop && this.isStageRenderable()) {
        this.startLoop();
      }
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      this.reducedMotion = e.matches;
      if (this.reducedMotion && this.introElapsed < this.introDuration) {
        this.introElapsed = this.introDuration;
      }
      this.shadowsDirty = true;
      this.wakeIdle();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("wheel", onWheelActivity, { passive: true });
    window.addEventListener("scroll", onScrollActivity, { passive: true });
    window.addEventListener("touchstart", onUserActivity, { passive: true });
    window.addEventListener("keydown", onKeyDownActivity, { passive: true });
    window.addEventListener("blur", onWindowBlur, { passive: true });
    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointerenter", onPointerEnter, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    dom.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibilityChange);
    dom.addEventListener("webglcontextlost", onContextLost, false);
    dom.addEventListener("webglcontextrestored", onContextRestored, false);

    const mq = this.motionQuery;
    if (mq && typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onReducedMotionChange);
    }

    this.cleanupEvents = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("wheel", onWheelActivity);
      window.removeEventListener("scroll", onScrollActivity);
      window.removeEventListener("touchstart", onUserActivity);
      window.removeEventListener("keydown", onKeyDownActivity);
      window.removeEventListener("blur", onWindowBlur);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointerenter", onPointerEnter);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      dom.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      dom.removeEventListener("webglcontextlost", onContextLost, false);
      dom.removeEventListener("webglcontextrestored", onContextRestored, false);
      if (mq && typeof mq.removeEventListener === "function") {
        mq.removeEventListener("change", onReducedMotionChange);
      }
    };
  }

  private handleResize(): void {
    if (!this.renderer || !this.camera || this.disposed) return;
    const w = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const isMobile = w <= 960;
    const maxDpr = isMobile ? MAX_MOBILE_DPR : MAX_DESKTOP_DPR;
    if (this.wasMobileViewport !== isMobile) {
      this.wasMobileViewport = isMobile;
      this.dynamicDprCeiling = maxDpr;
      this.perfWindowFrames = 0;
      this.perfWindowMs = 0;
      this.perfFastStreakFrames = 0;
    }
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      maxDpr,
      this.dynamicDprCeiling,
    );
    const envReady = Boolean(this.env);
    if (
      w === this.lastResizeW &&
      h === this.lastResizeH &&
      Math.abs(dpr - this.lastResizeDpr) < 1e-3 &&
      envReady === this.lastResizeEnvReady
    ) {
      return;
    }
    this.lastResizeW = w;
    this.lastResizeH = h;
    this.lastResizeDpr = dpr;
    this.lastResizeEnvReady = envReady;
    this.currentDprCap = dpr;

    const cfg = CHAPTER_FRAMING_CONFIG;
    this.baseFov =
      w <= cfg.breakpoints.mobileFovMaxWidth
        ? cfg.baseFov.mobile
        : w <= cfg.breakpoints.tabletFovMaxWidth
          ? cfg.baseFov.tablet
          : cfg.baseFov.desktop;
    const resizePovEase =
      this.roverPovBlend * this.roverPovBlend * (3 - 2 * this.roverPovBlend);
    this.camera.aspect = w / h;
    this.camera.fov =
      this.baseFov +
      10 * resizePovEase +
      2.5 * this.counterRevealSmooth * (1 - resizePovEase) +
      this.scrollFovBreath;
    if (this.prevViewOffsetY !== 0) {
      this.camera.setViewOffset(w, h, 0, this.prevViewOffsetY, w, h);
      this.prevViewOffsetW = w;
      this.prevViewOffsetH = h;
    } else {
      this.camera.updateProjectionMatrix();
    }

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.fireCooktop?.setPixelRatio(dpr);
    (
      this.kitchenCounter as
        | (KitchenCounterRig & { setViewportMobile?: (mobile: boolean) => void })
        | null
    )?.setViewportMobile?.(isMobile);
    (
      this.fireCooktop as
        | (FireCooktopRig & { setViewportMobile?: (mobile: boolean) => void })
        | null
    )?.setViewportMobile?.(isMobile);
    const envExt = this.env as
      | (StudioEnvironment & {
          setViewportMobile?: (mobile: boolean) => void;
          resize?: (width: number, height: number, dpr: number) => void;
        })
      | null;
    envExt?.setViewportMobile?.(isMobile);
    envExt?.resize?.(w, h, dpr);
    this.shadowsDirty = true;
    this.wakeIdle({ userInput: this.frameCount > 0 });
  }

  private resolveChapter(scroll: number): ScrollChapter {
    if (scroll < 0.08) return "meet-pyro";
    if (scroll < 0.17) return "what-is-pyro";
    if (scroll < 0.62) return "how-built";
    if (scroll < 0.91) return "in-action";
    return "why-pyro";
  }

  private resolveBuildSubStage(scroll: number): BuildSubStage {
    if (scroll < 0.21) return "assembled";
    if (scroll < 0.45) return "disassemble";
    if (scroll < 0.53) return "data-flow";
    if (scroll < 0.62) return "reassemble";
    return "assembled";
  }

  private resolveActionPhase(scroll: number): ActionChoreographyPhase {
    if (scroll < 0.68) return "approach";
    if (scroll < 0.75) return "fire";
    if (scroll < 0.84) return "deploying";
    return "smothered";
  }

  private computeExplodeProgress(scroll: number): number {
    if (scroll <= 0.21) return 0;
    if (scroll < 0.45) {
      const t = (scroll - 0.21) / 0.24;
      // Gentle, nearly uniform progression across 0.21..0.45 (24% of 1650vh = ~396vh)
      // so every single one of the 14 components receives generous, unhurried one-by-one travel
      return THREE.MathUtils.lerp(t, smootherstep(t), 0.25);
    }
    if (scroll <= 0.53) return 1;
    if (scroll < 0.62) {
      return 1 - smootherstep((scroll - 0.53) / 0.09);
    }
    return 0;
  }

  private computeCounterReveal(scroll: number): number {
    if (scroll <= 0.62) return 0;
    if (scroll < 0.68) {
      return smootherstep((scroll - 0.62) / 0.06);
    }
    if (scroll <= 0.90) return 1;
    if (scroll < 0.94) {
      return 1 - smootherstep((scroll - 0.90) / 0.04);
    }
    return 0;
  }

  private computeScrollDeployProgress(scroll: number): number {
    if (scroll <= 0.75) return 0;
    if (scroll < 0.84) {
      return smootherstep((scroll - 0.75) / 0.09);
    }
    if (scroll < 0.91) return 1;
    return 0;
  }

  private resolveHitAnchorObject(
    componentId: string,
    hitObject: THREE.Object3D,
  ): THREE.Object3D | null {
    if (componentId === "rubber-wheels" && this.wheelPivotEntries.length > 0) {
      let cur: THREE.Object3D | null = hitObject;
      while (cur) {
        for (const entry of this.wheelPivotEntries) {
          if (entry.group === cur) {
            return entry.group;
          }
        }
        cur = cur.parent;
      }
    } else if (componentId === "tt-motors" && this.motorGroupEntries.length > 0) {
      let cur: THREE.Object3D | null = hitObject;
      while (cur) {
        for (const entry of this.motorGroupEntries) {
          if (entry.group === cur) {
            return entry.group;
          }
        }
        cur = cur.parent;
      }
    } else if (
      componentId === "brass-standoffs" &&
      this.standoffMeshEntries.length > 0
    ) {
      let cur: THREE.Object3D | null = hitObject;
      while (cur) {
        for (const entry of this.standoffMeshEntries) {
          if (entry.obj === cur) {
            return entry.obj;
          }
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  private resolveHoveredAnchorWorldPosition(
    rig: ComponentRig,
    out: THREE.Vector3,
  ): void {
    const activeId = rig.meta.id;
    const blanketOnCooktop =
      activeId === "fire-blanket" &&
      Boolean(
        this.robot?.blanketPivotGroup &&
          !this.robot.blanketPivotGroup.visible &&
          this.fireCooktop?.group.visible,
      );
    if (!blanketOnCooktop && this.robot) {
      const resolvedByRobot = (
        this.robot as BuiltFreenoveRobot & {
          resolveHitAnchor?: (
            id: string,
            hit: THREE.Object3D | null,
            out: THREE.Vector3,
          ) => boolean;
        }
      ).resolveHitAnchor?.(activeId, this.hoveredHitObject, out);
      if (
        resolvedByRobot &&
        Number.isFinite(out.x) &&
        Number.isFinite(out.y) &&
        Number.isFinite(out.z)
      ) {
        return;
      }
    }
    if (activeId === "fire-blanket" && this.robot) {
      if (this.robot.blanketPivotGroup && this.robot.blanketPivotGroup.visible) {
        const targetObj = this.robot.blanketMesh ?? this.robot.blanketPivotGroup;
        targetObj.updateWorldMatrix(true, false);
        targetObj.getWorldPosition(out);
        return;
      }
      if (this.fireCooktop && this.fireCooktop.group.visible) {
        this.fireCooktop.group.updateWorldMatrix(true, false);
        out.set(0, 0.085, 0);
        this.fireCooktop.group.localToWorld(out);
        return;
      }
    }
    if (
      activeId === "blanket-arm" &&
      this.robot?.armElbowGroup &&
      Math.abs(this.currentShoulderX) > 0.08
    ) {
      this.robot.armElbowGroup.updateWorldMatrix(true, false);
      this.robot.armElbowGroup.getWorldPosition(out);
      return;
    }
    if (
      this.hoveredAnchorObject &&
      (activeId === "rubber-wheels" ||
        activeId === "tt-motors" ||
        activeId === "brass-standoffs")
    ) {
      this.hoveredAnchorObject.updateWorldMatrix(true, false);
      this.hoveredAnchorObject.getWorldPosition(out);
      return;
    }
    rig.anchor.updateWorldMatrix(true, false);
    rig.anchor.getWorldPosition(out);
  }

  private updateRaycasting(explodeProgress: number): ComponentRig | null {
    if (!this.robot || !this.camera || !this.renderer) return null;

    // Suppress transient raycasting over floating HUD overlays, after dismiss/wheel-scroll
    // (until real pointer motion), or during fast scroll glides, while allowing immediate
    // fresh raycasting as soon as the user moves the pointer onto any of the 14 parts.
    const scrollDelta = Math.abs(this.scrollTarget - this.scrollSmooth);
    const freshCanvasPointerMove =
      this.pointerActive &&
      !this.pointerOverUi &&
      !this.isDragging &&
      performance.now() - this.lastCanvasPointerMoveMs < 180;
    const scrollGlidingFast =
      scrollDelta >
      (freshCanvasPointerMove || this.hoveredId !== null ? 0.025 : 0.008);
    if (
      !this.forcedHoverId &&
      (this.suppressHoverUntilMove || this.pointerOverUi || scrollGlidingFast)
    ) {
      if (scrollGlidingFast) {
        this.pointerDirty = true;
      } else {
        this.pointerDirty = false;
      }
      if (this.pointerOverUi) {
        this.suppressedHoverSignalBus = null;
      }
      this.hoveredId = null;
      this.lastHoveredId = null;
      this.cachedHoveredRig = null;
      this.hoveredAnchorObject = null;
      this.hoveredHitObject = null;
      this.setHoveredSignalBus(null);
      if (!this.isDragging) {
        this.renderer.domElement.style.cursor = "grab";
      }
      return null;
    }

    // Belt-and-suspenders invariant: an unlocked hover can never remain latched while
    // the pointer is inactive (e.g., after pointerleave, modal close, or touch scroll).
    if (!this.forcedHoverId && !this.pointerActive) {
      this.pointerDirty = false;
      this.hoveredId = null;
      this.lastHoveredId = null;
      this.cachedHoveredRig = null;
      this.hoveredAnchorObject = null;
      this.hoveredHitObject = null;
      this.setHoveredSignalBus(null);
      if (!this.isDragging) {
        this.renderer.domElement.style.cursor = "grab";
      }
      return null;
    }

    if (!this.explodedSignalsActive) {
      this.suppressedHoverSignalBus = null;
      if (this.hoveredSignalBus !== null) {
        this.setHoveredSignalBus(null);
      }
    }

    const isTransitioningExplode = explodeProgress > 0.005 && explodeProgress < 0.995;
    const isScrollSettling = scrollDelta > CAMERA_DAMPING.settleEpsilon;
    const shouldCast =
      this.pointerDirty ||
      ((isTransitioningExplode || isScrollSettling) && this.frameCount % 2 === 0);

    if (!shouldCast) {
      if (!this.forcedHoverId && this.hoveredId === null) {
        this.cachedHoveredRig = null;
        this.hoveredAnchorObject = null;
        this.hoveredHitObject = null;
        return null;
      }
      return this.cachedHoveredRig;
    }
    this.pointerDirty = isScrollSettling;

    let activeId: string | null = this.forcedHoverId;
    let nextSignalBus: SignalBusId | null = null;
    let suppressedSignalHit = false;
    let nextAnchorObject: THREE.Object3D | null =
      activeId && activeId === this.hoveredId ? this.hoveredAnchorObject : null;
    let nextHitObject: THREE.Object3D | null =
      activeId && activeId === this.hoveredId ? this.hoveredHitObject : null;

    if (!activeId && this.pointerActive && !this.isDragging) {
      this.camera.updateMatrixWorld();
      this.robot.root.updateMatrixWorld();
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      // Raycast 3D optical waveguides, motor manifold & Wi-Fi rings FIRST when exploded signals are active
      if (this.explodedSignalsActive) {
        const signalProxies = this.getSignalHitProxies();
        if (signalProxies.length > 0) {
          const sigHits = this.raycaster.intersectObjects(signalProxies, false);
          for (const hit of sigHits) {
            if (!this.isObjectWorldVisible(hit.object)) continue;
            const bus = this.extractSignalBus(hit.object);
            if (bus) {
              nextSignalBus = bus;
              break;
            }
          }
        }
      }
      if (this.suppressedHoverSignalBus !== null) {
        if (nextSignalBus === this.suppressedHoverSignalBus) {
          nextSignalBus = null;
          suppressedSignalHit = true;
        } else {
          this.suppressedHoverSignalBus = null;
        }
      }
      // Fast Hit-Proxy Raycasting: intersect ONLY the 14 lightweight hitProxies when no waveguide is hit
      if (!nextSignalBus && !suppressedSignalHit) {
        const hits = this.raycaster.intersectObjects(this.robot.hitProxies, false);
        if (hits.length > 0) {
          activeId = (hits[0].object.userData.componentId as string) || null;
          nextHitObject = activeId ? hits[0].object : null;
          nextAnchorObject = activeId
            ? this.resolveHitAnchorObject(activeId, hits[0].object)
            : null;
        } else if (
          this.cachedHoveredRig &&
          this.hoveredHitObject &&
          this.hoveredHitObject.parent &&
          this.hoveredId === this.cachedHoveredRig.meta.id &&
          (this.hoveredHitObject.userData?.componentId as string | undefined) ===
            this.cachedHoveredRig.meta.id &&
          this.cachedHoveredRig.hoverAmount > 0.01
        ) {
          // Prevent lower-edge hover oscillation: lifting a hovered part upward by hoverLiftY
          // must not pull its hitProxy above the stationary cursor ray and strobe the callout.
          const liftY =
            ((this.cachedHoveredRig.group.userData.lastHoverLiftY as number) || 0) *
            this.robot.root.scale.y;
          if (liftY > 1e-4) {
            this.raycaster.ray.origin.y += liftY;
            const unliftedHits = this.raycaster.intersectObject(
              this.hoveredHitObject,
              false,
            );
            this.raycaster.ray.origin.y -= liftY;
            if (
              unliftedHits.length > 0 &&
              this.isObjectWorldVisible(this.hoveredHitObject)
            ) {
              activeId = this.cachedHoveredRig.meta.id;
              nextHitObject = this.hoveredHitObject;
              nextAnchorObject = this.resolveHitAnchorObject(
                activeId,
                this.hoveredHitObject,
              );
            } else {
              nextHitObject = null;
              nextAnchorObject = null;
            }
          } else {
            nextHitObject = null;
            nextAnchorObject = null;
          }
        } else {
          nextHitObject = null;
          nextAnchorObject = null;
        }
      } else {
        nextHitObject = null;
        nextAnchorObject = null;
      }
    } else if (this.suppressedHoverSignalBus !== null && !this.isDragging) {
      this.suppressedHoverSignalBus = null;
    }

    this.setHoveredSignalBus(nextSignalBus);
    this.hoveredId = activeId;
    this.hoveredHitObject = activeId ? nextHitObject : null;
    this.hoveredAnchorObject = activeId ? nextAnchorObject : null;
    if (this.lastHoveredId !== activeId) {
      this.lastHoveredId = activeId;
      this.componentsSettled = false;
    }
    if (!this.isDragging) {
      this.renderer.domElement.style.cursor =
        activeId || nextSignalBus ? "pointer" : "grab";
    }

    this.cachedHoveredRig = activeId
      ? this.robot.components.find((c) => c.meta.id === activeId) ?? null
      : null;
    return this.cachedHoveredRig;
  }

  private updateStatusLeds(introT: number, chapter: ScrollChapter): void {
    if (!this.robot) return;

    // P2.2: Keep Chapters 1–2 in calm patrol standby (never pulsing red fire strobe on Hero/Hardware)
    const inCalmStandby = !this.inFireStage && !this.manualStop;
    const activeFireVisual =
      this.inFireStage && (this.fireActive || this.deployActive || this.deployScrub !== null);

    // Bug #5: Actively pulse Arduino UNO Q heartbeat status LED
    const unoLed = this.robot.unoStatusLed;
    if (unoLed) {
      if (this.manualStop) {
        unoLed.emissiveIntensity = 0.35;
      } else if (this.reducedMotion) {
        unoLed.emissiveIntensity = activeFireVisual ? 1.85 : 1.25;
      } else {
        const rate = activeFireVisual ? 4.4 : 2.6;
        const primary = Math.pow(0.5 + 0.5 * Math.sin(this.elapsed * rate), 2);
        const secondary = Math.pow(0.5 + 0.5 * Math.sin(this.elapsed * rate - 0.72), 6);
        const beat = Math.min(1, primary * 0.75 + secondary * 0.65);
        unoLed.emissiveIntensity = (activeFireVisual ? 1.0 : 0.75) + beat * 1.85;
      }
    }

    // Update Qualcomm Arduino UNO Q dynamic 8×13 LED matrix display & subtle pulse
    const isSmotheredSafe =
      this.robotState === "extinguished" ||
      (!this.fireActive &&
        (this.blanketDeployed ||
          (this.deployScrub ?? 0) * DEPLOY_DURATION >= DEPLOY_EXTINGUISH_END_SEC ||
          (this.deployActive && this.deployElapsed >= DEPLOY_EXTINGUISH_END_SEC) ||
          (!this.userManualActionOverride && this.scrollDeploySmooth >= 0.68)));
    const matrixMode: UnoMatrixMode = this.manualStop
      ? "estop"
      : inCalmStandby
        ? "patrol"
        : isSmotheredSafe
          ? "extinguished"
          : this.fireActive || this.deployActive || this.deployScrub !== null
            ? "alert"
            : "patrol";
    this.robot.updateUnoMatrix(matrixMode, this.elapsed);

    const unoMatrix = this.robot.unoLedMatrixMat;
    if (unoMatrix) {
      if (this.manualStop) {
        unoMatrix.emissiveIntensity = 0.35;
      } else if (this.reducedMotion) {
        unoMatrix.emissiveIntensity =
          matrixMode === "extinguished"
            ? 1.95
            : matrixMode === "patrol"
              ? 1.68
              : chapter === "how-built"
                ? 1.48
                : activeFireVisual
                  ? 1.15
                  : 1.05;
      } else {
        const rate = activeFireVisual ? 3.8 : 1.9;
        const shimmer =
          0.5 +
          0.32 * Math.sin(this.elapsed * rate) +
          0.18 * Math.sin(this.elapsed * (rate * 2.13) + 0.9);
        if (matrixMode === "extinguished") {
          unoMatrix.emissiveIntensity = 1.95 + shimmer * 0.16;
        } else if (matrixMode === "patrol") {
          unoMatrix.emissiveIntensity = 1.45 + shimmer * 0.45;
        } else {
          unoMatrix.emissiveIntensity =
            chapter === "how-built"
              ? 1.15 + shimmer * 0.65
              : (activeFireVisual ? 0.78 : 0.56) + shimmer * 0.55;
        }
      }
    }

    // 8-LED front RGB status bar
    const leds = this.robot.rgbLedMats;
    const count = leds.length;
    if (count === 0) return;

    const bootSweep = easeOutQuint(THREE.MathUtils.clamp((introT - 0.06) / 0.62, 0, 1));
    const motion = this.reducedMotion ? 0 : 1;

    for (let i = 0; i < count; i++) {
      const mat = leds[i];
      const norm = count > 1 ? i / (count - 1) : 0.5;

      if (this.manualStop) {
        const strobe = motion ? (Math.sin(this.elapsed * 14) > 0 ? 1.0 : 0.2) : 0.9;
        mat.color.copy(this.colorCrimson);
        mat.emissive.copy(this.colorCrimson);
        mat.emissiveIntensity = 0.7 + strobe * 2.4;
      } else if (inCalmStandby) {
        if (introT < 0.85 && !this.reducedMotion) {
          const head = bootSweep * 1.2;
          const trail = THREE.MathUtils.clamp(1 - Math.abs(norm - head) * 3.0, 0, 1);
          const lit = norm <= head ? 0.55 + trail * 0.45 : 0.08;
          const col = this.colorTmp.copy(this.colorNavy).lerp(this.colorCyan, trail * 0.7);
          mat.color.copy(col);
          mat.emissive.copy(col);
          mat.emissiveIntensity = lit * 1.95;
        } else {
          // Serene cyan / deep-navy patrol wave across Chapters 1–2
          const wave = 0.5 + motion * 0.5 * Math.sin(this.elapsed * 2.2 - norm * Math.PI * 1.35);
          const col = this.colorTmp.copy(this.colorNavy).lerp(this.colorCyan, 0.3 + wave * 0.7);
          mat.color.copy(col);
          mat.emissive.copy(col);
          mat.emissiveIntensity = 0.75 + wave * 1.15;
        }
      } else if (this.robotState === "extinguished") {
        const calm = 0.8 + motion * 0.2 * Math.sin(this.elapsed * 2.2 - norm * 1.4);
        mat.color.copy(this.colorEmerald);
        mat.emissive.copy(this.colorEmerald);
        mat.emissiveIntensity = 1.5 * calm;
      } else if (
        this.deployActive ||
        (!this.userManualActionOverride &&
          !this.manualStop &&
          this.scrollDeploySmooth > 0.02 &&
          this.scrollDeploySmooth < 0.92)
      ) {
        const progress = this.deployActive
          ? THREE.MathUtils.clamp(this.deployElapsed / DEPLOY_DURATION, 0, 1)
          : this.scrollDeploySmooth;
        const col = this.colorTmp
          .copy(this.colorAmber)
          .lerp(this.colorEmerald, Math.max(0, (progress - 0.55) / 0.45));
        const wave = 0.72 + motion * 0.28 * Math.sin(this.elapsed * 10 - Math.abs(norm - 0.5) * 8);
        mat.color.copy(col);
        mat.emissive.copy(col);
        mat.emissiveIntensity = 2.4 * wave;
      } else if (this.scanTimer > 0) {
        const scannerPos = 0.5 + 0.5 * Math.sin(this.elapsed * 11.0);
        const dist = Math.abs(norm - scannerPos);
        const glow = Math.max(0, 1 - dist * 3.4);
        const accent = this.fireActive ? this.colorAmber : this.colorCyan;
        const col = this.colorTmp.copy(this.colorOff).lerp(accent, 0.25 + glow * 0.75);
        mat.color.copy(col);
        mat.emissive.copy(accent);
        mat.emissiveIntensity = 0.45 + glow * 2.7;
      } else if (this.fireActive) {
        const pulse = 0.55 + motion * 0.45 * Math.sin(this.elapsed * 7.2 + norm * 2.2);
        mat.color.copy(this.colorCrimson);
        mat.emissive.copy(this.colorCrimson);
        mat.emissiveIntensity = (0.9 + pulse * 2.1) * bootSweep;
      } else {
        const sweep = 0.55 + motion * 0.45 * Math.sin(this.elapsed * 2.6 - norm * Math.PI * 1.3);
        mat.color.copy(this.colorCyan);
        mat.emissive.copy(this.colorCyan);
        mat.emissiveIntensity = 0.8 + sweep * 1.3;
      }
    }
  }

  private updateFireAndDeployment(
    dt: number,
    rawDt: number,
    chapter: ScrollChapter,
    explodeProgress: number,
    counterReveal: number,
  ): number {
    if (!this.robot) return 0;

    const presetNeedsCooktop =
      explodeProgress <= 0.05 && this.activeCameraPreset === "skillet-smother";
    const explicitKitchenOverrideInWhy =
      this.commandDrawerOpen || presetNeedsCooktop;
    const inPureWhyStudio =
      chapter === "why-pyro" && !explicitKitchenOverrideInWhy;
    const inFireStage =
      explodeProgress <= 0.05 &&
      (presetNeedsCooktop ||
        (!inPureWhyStudio &&
          (counterReveal > 0.01 ||
            chapter === "in-action" ||
            (chapter !== "meet-pyro" &&
              (this.commandDrawerOpen || this.deployActive || this.deployScrub !== null)))));
    this.inFireStage = inFireStage;

    const showCooktop =
      Boolean(this.fireCooktop) &&
      !this.isExportingGLB &&
      !inPureWhyStudio &&
      (presetNeedsCooktop || chapter !== "meet-pyro") &&
      inFireStage &&
      counterReveal > 0.06;
    this.fireCooktop?.setVisible(showCooktop);

    // Sync recessed induction cooktop & skillet vertical glide identically to kitchenCounter (-0.26 * (1 - p)^3)
    const counterInv = Math.pow(1 - THREE.MathUtils.clamp(counterReveal, 0, 1), 3);
    const counterSlideY = -0.26 * counterInv;
    this.fireCooktop?.group.position.set(
      COOKTOP_WORLD_POS.x,
      COOKTOP_WORLD_POS.y + counterSlideY,
      COOKTOP_WORLD_POS.z,
    );

    // Smoothly depress or release manual E-stop mushroom cap (-0.008m travel)
    const targetEstop = this.manualStop ? 1 : 0;
    this.estopPressSmooth += (targetEstop - this.estopPressSmooth) * (1 - Math.exp(-18 * dt));
    if (this.robot.estopCapGroup) {
      this.robot.estopCapGroup.position.y = this.estopBaseY - this.estopPressSmooth * 0.008;
    }

    // Update active scan timer (only when not E-stopped)
    if (!this.manualStop && this.scanTimer > 0) {
      this.scanTimer = Math.max(0, this.scanTimer - dt);
      if (this.scanTimer === 0 && this.robotState === "scanning") {
        this.robotState = this.fireActive ? "fire_detected" : "patrolling";
      }
    }

    // Always restore stowed 14×14″ blanket in Chapter 5 ("why-pyro"), Exploded View,
    // or any non-action chapter without active deployment/drawer so hardware stays complete
    const restoreStowedBlanket =
      chapter === "why-pyro" ||
      explodeProgress > 0.05 ||
      (chapter !== "in-action" &&
        !this.deployActive &&
        this.deployScrub === null &&
        !this.commandDrawerOpen) ||
      counterReveal <= 0.01;

    // Mechanical deployment & standoff kinematics (frozen immediately on E-Stop)
    if (!this.manualStop) {
      // Smoothly damp rover standoff distance relative to world-space cooktop at z = 0.46
      const standoffDamp = 1 - Math.exp(-8 * dt);
      this.standoffCmSmooth += (this.standoffCmTarget - this.standoffCmSmooth) * standoffDamp;
      const counterRollApproach = THREE.MathUtils.smoothstep(counterReveal, 0.04, 0.96);
      const standoffBlend =
        (this.commandDrawerOpen || this.deployActive || this.deployScrub !== null
          ? 1
          : counterRollApproach) *
        (1 - explodeProgress);
      // Advance PyroBot cleanly forward (+0.095 m across counter reveal 0.62..0.68 -> +0.115 m on deploy)
      // calibrated to ARM_SHOULDER_Z = 0.056 + boomLen ~0.212 m vs skillet rear rim z ~0.35 m (center 0.46 m)
      const baseApproachZ = COUNTER_APPROACH_Z * counterRollApproach * (1 - explodeProgress);
      const activeStandoffZ = THREE.MathUtils.clamp(
        baseApproachZ + ((DEFAULT_STANDOFF_CM - this.standoffCmSmooth) / 100) * standoffBlend,
        -0.18,
        DEPLOY_APPROACH_Z,
      );

      let targetNudgeZ = activeStandoffZ;
      let targetShoulderX = 0;

      const isScrubbing = this.deployScrub !== null;
      const isScrollDriven =
        chapter === "in-action" &&
        !this.deployActive &&
        !isScrubbing &&
        !this.userManualActionOverride &&
        this.currentScenario === "fire" &&
        explodeProgress <= 0.05;

      if (this.deployActive || isScrubbing) {
        let t: number;
        if (isScrubbing) {
          t = (this.deployScrub ?? 0) * DEPLOY_DURATION;
          this.deployElapsed = t;
        } else {
          // Wall-clock 2.0s blanket deployment regardless of GPU/headless FPS
          const deployDt = rawDt * (this.slowMo ? 0.25 : 1.0);
          this.deployElapsed = Math.min(this.deployElapsed + deployDt, DEPLOY_DURATION);
          t = this.deployElapsed;
        }

        // 0.00..0.65s: Rover drives smoothly from standoff Z to DEPLOY_APPROACH_Z (zero floating gap over skillet)
        const rollP = easeOutQuint(THREE.MathUtils.clamp(t / 0.65, 0, 1));
        targetNudgeZ = THREE.MathUtils.lerp(activeStandoffZ, DEPLOY_APPROACH_Z, rollP);

        // 0.00..1.15s: Single straight 180° forward arc (0 -> Math.PI * 0.97) swinging the
        // straight arm and its attached pre-spread fire blanket over the rover onto the skillet
        const swingP = easeInOutCubic(
          THREE.MathUtils.clamp(t / DEPLOY_ARC_DURATION_SEC, 0, 1),
        );
        targetShoulderX = swingP * STRAIGHT_ARM_DEPLOY_RAD;

        // 1.05..1.95s: As the straight arm settles flat over the pan rim (~180°), hand off to
        // fireCooktop.setBlanketDrape(0 -> 1) + steam puff while the arm rests over the skillet
        if (t < DEPLOY_DRAPE_START_SEC) {
          if (this.robot.blanketPivotGroup) {
            this.robot.blanketPivotGroup.visible = true;
          }
          if (this.robot.blanketMesh) {
            this.robot.blanketMesh.visible = true;
          }
          this.fireCooktop?.setBlanketDrape(0);
        } else {
          if (this.robot.blanketPivotGroup) {
            this.robot.blanketPivotGroup.visible = t < DEPLOY_HANDOFF_SEC;
          }
          if (this.robot.blanketMesh) {
            this.robot.blanketMesh.visible = true;
          }
          const drapeP = THREE.MathUtils.clamp(
            (t - DEPLOY_DRAPE_START_SEC) /
              (DEPLOY_DRAPE_END_SEC - DEPLOY_DRAPE_START_SEC),
            0,
            1,
          );
          this.fireCooktop?.setBlanketDrape(drapeP);
        }

        // Tie flame extinction & live AI confidence (96.4% -> 0.0%) cleanly to blanket smothering
        if (t < DEPLOY_EXTINGUISH_START_SEC) {
          this.fireActive = true;
          this.fireIntensity = 1;
          this.emitLiveConfidence(96.4);
        } else {
          const extinguishP = easeInOutCubic(
            THREE.MathUtils.clamp(
              (t - DEPLOY_EXTINGUISH_START_SEC) /
                (DEPLOY_EXTINGUISH_END_SEC - DEPLOY_EXTINGUISH_START_SEC),
              0,
              1,
            ),
          );
          this.fireIntensity = Math.max(0, 1 - extinguishP);
          this.emitLiveConfidence(96.4 * (1 - extinguishP));
          if (t >= DEPLOY_STEAM_PUFF_SEC && !this.steamPuffTriggered) {
            this.steamPuffTriggered = true;
            this.fireCooktop?.triggerSteamPuff();
            this.callbacks.onSteamPuff?.();
          }
          if (t >= DEPLOY_EXTINGUISH_END_SEC) {
            this.fireActive = false;
            this.fireIntensity = 0;
            this.emitLiveConfidence(0.0);
          } else {
            this.fireActive = true;
          }
        }

        if (isScrubbing) {
          const p = this.deployScrub ?? 0;
          this.blanketDeployed = p >= 0.995;
          this.robotState =
            p <= 0.01 ? "fire_detected" : p >= 0.995 ? "extinguished" : "deploying";
        } else if (t >= DEPLOY_DURATION) {
          // 2.00s: Complete ONLY without E-Stop -> invoke onDeployComplete()
          this.deployActive = false;
          this.fireActive = false;
          this.fireIntensity = 0;
          this.blanketDeployed = true;
          this.fireCooktop?.setBlanketDrape(1);
          this.robotState = "extinguished";
          this.emitLiveConfidence(0.0);
          if (!this.deployCompletedNotified) {
            this.deployCompletedNotified = true;
            this.mobileInitialEyeCaptured = false;
            this.lastPhoneEyeCaptureTime = -Infinity;
            this.lastVisionEyeCaptureTime = -Infinity;
            this.callbacks.onDeployComplete?.();
          }
        }
      } else if (isScrollDriven) {
        // Bidirectional 100% scroll-triggered straight-arm & blanket choreography across in-action
        const p = this.scrollDeploySmooth;
        const rollP = easeOutQuint(THREE.MathUtils.clamp(p / 0.38, 0, 1));
        targetNudgeZ = THREE.MathUtils.lerp(activeStandoffZ, DEPLOY_APPROACH_Z, rollP);

        // 0.00..0.62: Smooth 180° straight arm swing (0 -> Math.PI * 0.97)
        const swingP = easeInOutCubic(THREE.MathUtils.clamp(p / 0.62, 0, 1));
        targetShoulderX = swingP * STRAIGHT_ARM_DEPLOY_RAD;

        // 0.45..1.00: Smooth blanket drape (0 -> 1) with clean arm-to-skillet handoff
        if (p <= 0.45) {
          if (this.robot.blanketPivotGroup) {
            this.robot.blanketPivotGroup.visible = true;
          }
          if (this.robot.blanketMesh) {
            this.robot.blanketMesh.visible = true;
          }
          this.fireCooktop?.setBlanketDrape(0);
        } else {
          if (this.robot.blanketPivotGroup) {
            this.robot.blanketPivotGroup.visible = p < 0.52;
          }
          if (this.robot.blanketMesh) {
            this.robot.blanketMesh.visible = true;
          }
          const drapeP = THREE.MathUtils.clamp((p - 0.45) / 0.55, 0, 1);
          this.fireCooktop?.setBlanketDrape(drapeP);
        }

        // Trigger steam puff once as scrollDeploySmooth crosses 0.58 upward
        // (also catches deep-link / lazy cooktop mount already >= 0.58);
        // cleanly re-ignite & hide cloth when scrolling back below 0.42
        const crossedSteamUpward =
          this.prevScrollDeploySmooth < 0.58 && p >= 0.58;
        if (
          (crossedSteamUpward || (p >= 0.58 && !this.scrollSteamPuffTriggered)) &&
          !this.scrollSteamPuffTriggered &&
          this.fireCooktop
        ) {
          this.scrollSteamPuffTriggered = true;
          this.fireCooktop.triggerSteamPuff();
          this.callbacks.onSteamPuff?.();
        } else if (p < 0.42) {
          if (
            this.prevScrollDeploySmooth >= 0.42 ||
            this.scrollSteamPuffTriggered ||
            this.scrollSmotherAge > 0
          ) {
            this.scrollSteamPuffTriggered = false;
            this.scrollSmotherAge = 0;
            this.resetInductionCooling();
          }
          this.fireCooktop?.setBlanketDrape(0);
        }

        // Smoothly advance smotherAge while scrollDeploySmooth >= 0.88 (resetting to 0 when scrolling back up)
        if (p >= 0.88) {
          this.scrollSmotherAge += dt;
        } else {
          this.scrollSmotherAge = 0;
        }

        // Bidirectional flame extinction & live AI confidence (re-ignites smoothly on scroll-up)
        if (p <= 0.42) {
          this.fireIntensity = 1;
          this.emitLiveConfidence(96.4);
        } else if (p < 0.68) {
          const extinguishP = easeInOutCubic(
            THREE.MathUtils.clamp((p - 0.42) / 0.26, 0, 1),
          );
          this.fireIntensity = Math.max(0, 1 - extinguishP);
          this.emitLiveConfidence(96.4 * (1 - extinguishP));
        } else {
          this.fireIntensity = 0;
          this.emitLiveConfidence(0.0);
        }

        this.fireActive = p < 0.68;
        this.blanketDeployed = p >= 0.92;
        if (this.scanTimer > 0) {
          this.robotState = "scanning";
        } else if (this.blanketDeployed) {
          this.robotState = "extinguished";
        } else if (p > 0.02) {
          this.robotState = "deploying";
        } else {
          this.robotState = "fire_detected";
        }
        this.prevScrollDeploySmooth = p;
      } else if (
        restoreStowedBlanket &&
        !this.userManualActionOverride &&
        (this.blanketDeployed || this.scrollSteamPuffTriggered || this.scrollSmotherAge > 0)
      ) {
        // Cleanly re-stow arm & reset smother state when leaving in-action into obsidian studio
        this.scrollSteamPuffTriggered = false;
        this.scrollSmotherAge = 0;
        this.blanketDeployed = false;
        this.fireActive = true;
        this.fireIntensity = 1;
        this.robotState = "fire_detected";
        this.fireCooktop?.setBlanketDrape(0);
        this.resetInductionCooling();
        this.prevScrollDeploySmooth = this.scrollDeploySmooth;
        targetNudgeZ = activeStandoffZ;
        targetShoulderX = 0;
      } else if (this.blanketDeployed) {
        targetNudgeZ = DEPLOY_APPROACH_Z * counterReveal;
        // Rest straight arm cleanly flat over the blanketed skillet (~180°);
        // smoothly return to stowed 0 on Chapter 5 studio return / Exploded View / Reset
        targetShoulderX = restoreStowedBlanket ? 0 : STRAIGHT_ARM_DEPLOY_RAD;
      } else {
        targetNudgeZ = activeStandoffZ;
        // Stowed straight back/upright at 0 with pre-spread blanket attached along arm
        targetShoulderX = 0;
      }

      const mechRate = isScrubbing ? 32 : this.deployActive ? 22 : isScrollDriven ? 16 : 11;
      const mechStepDt = this.deployActive ? rawDt : dt;
      const mechDamp = 1 - Math.exp(-mechRate * mechStepDt);
      this.chassisNudgeZ += (targetNudgeZ - this.chassisNudgeZ) * mechDamp;
      this.currentShoulderX += (targetShoulderX - this.currentShoulderX) * mechDamp;
      if (Math.abs(targetShoulderX - this.currentShoulderX) < 1e-4) {
        this.currentShoulderX = targetShoulderX;
      }

      // Single-pivot straight arm: lock elbow, wrist, and jaws strictly to 0 / base
      this.robot.armShoulderGroup.rotation.x = this.currentShoulderX;
      this.robot.armElbowGroup.rotation.x = 0;
      this.robot.wristGroup.rotation.x = this.wristBaseX;
      this.robot.upperJawGroup.rotation.x = this.upperJawBaseX;
      this.robot.lowerJawGroup.rotation.x = this.lowerJawBaseX;

      // Rigid single-pivot polar FK around (0, ARM_SHOULDER_Y, ARM_SHOULDER_Z) so the
      // attached pre-spread blanket rotates 1-to-1 with the straight arm with zero drift
      const sX = this.currentShoulderX;
      this.currentBlanketPivotX = this.blanketPivotBaseRotX + sX;
      if (
        this.robot.blanketPivotGroup &&
        this.robot.blanketPivotGroup.parent !== this.robot.armShoulderGroup &&
        this.robot.blanketPivotGroup.parent !== this.robot.armElbowGroup
      ) {
        const shoulderY = this.armShoulderOrigin.y;
        const shoulderZ = this.armShoulderOrigin.z;
        const rY = this.blanketPivotBasePos.y - shoulderY;
        const rZ = this.blanketPivotBasePos.z - shoulderZ;
        const cosS = Math.cos(sX);
        const sinS = Math.sin(sX);
        this.robot.blanketPivotGroup.position.set(
          this.blanketPivotBasePos.x,
          shoulderY + (rY * cosS - rZ * sinS),
          shoulderZ + (rY * sinS + rZ * cosS),
        );
        this.robot.blanketPivotGroup.rotation.x = this.currentBlanketPivotX;
      }

      // Subtle damped idle pendulum sway (±0.022 rad) on stowed blanket pull straps
      if (this.stowedStrapPivots.length > 0) {
        const strapActive =
          !this.reducedMotion &&
          !this.deployActive &&
          !isScrubbing &&
          !(isScrollDriven && this.scrollDeploySmooth > 0.02) &&
          (!this.blanketDeployed || restoreStowedBlanket);
        const swayDamp = 1 - Math.exp(-6.5 * dt);
        for (const entry of this.stowedStrapPivots) {
          const targetRx = strapActive
            ? Math.sin(this.elapsed * 1.65 + entry.phase) * 0.017 +
              Math.sin(this.elapsed * 2.75 + entry.phase * 1.7) * 0.005
            : 0;
          const targetRz = strapActive
            ? Math.cos(this.elapsed * 1.35 + entry.phase) * 0.007
            : 0;
          entry.curX += (targetRx - entry.curX) * swayDamp;
          entry.curZ += (targetRz - entry.curZ) * swayDamp;
          entry.pivot.rotation.x = entry.curX;
          entry.pivot.rotation.z = entry.curZ;
        }
      }
    }

    if (restoreStowedBlanket) {
      if (this.robot.blanketPivotGroup) {
        this.robot.blanketPivotGroup.visible = true;
      }
      if (this.robot.blanketMesh) {
        this.robot.blanketMesh.visible = true;
      }
    } else if (this.blanketDeployed && !this.deployActive && this.deployScrub === null) {
      if (this.robot.blanketPivotGroup) {
        this.robot.blanketPivotGroup.visible = false;
      }
    }

    // Update live GLSL flame, embers, and steam puff (ignites smoothly as counter glides into place)
    const fireRevealGain = THREE.MathUtils.smoothstep(counterReveal, 0.35, 0.92);
    const activeFireIntensity = showCooktop ? this.fireIntensity * fireRevealGain : 0;
    const cooktopDt = this.deployActive ? rawDt * (this.slowMo ? 0.25 : 1.0) : dt;
    if (this.fireCooktop) {
      if (showCooktop) {
        this.fireCooktop.update(cooktopDt, this.elapsed, activeFireIntensity, this.reducedMotion);
        if (!this.blanketDeployed && !this.deployActive && this.deployScrub === null) {
          this.clothPrewarmTicks = Math.min(CLOTH_PREWARM_MAX_TICKS, this.clothPrewarmTicks + 1);
        }
      } else if (this.prevShowCooktop) {
        this.fireCooktop.update(0, this.elapsed, 0, this.reducedMotion);
      } else if (
        this.shadersPrewarmed &&
        this.clothPrewarmTicks < CLOTH_PREWARM_MAX_TICKS &&
        this.frameCount % 3 === 0 &&
        !this.isUserActivelyInteracting()
      ) {
        // Incremental idle cloth pre-warming (<= 4 ms slice amortized during Chapters 1–3)
        const cooktopPrewarm = this.fireCooktop as FireCooktopRig & {
          stepClothPrewarm?: (budgetMs?: number) => boolean;
        };
        if (typeof cooktopPrewarm.stepClothPrewarm === "function") {
          const done = cooktopPrewarm.stepClothPrewarm(4);
          this.clothPrewarmTicks = done
            ? CLOTH_PREWARM_MAX_TICKS
            : this.clothPrewarmTicks + 1;
        } else {
          this.fireCooktop.update(0, this.elapsed, 0, this.reducedMotion);
          this.clothPrewarmTicks++;
        }
      }
    }
    this.prevShowCooktop = showCooktop;
    return activeFireIntensity;
  }

  private tick = (now: number): void => {
    if (
      this.externalRenderLoop ||
      this.disposed ||
      this.webglFailed ||
      this.contextLost ||
      this.isHidden ||
      (typeof document !== "undefined" && document.hidden) ||
      !this.isStageRenderable() ||
      this.isIdleSettled
    ) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);
    // Smooth GPU duty-cycle pacing (~45 FPS max, <= 70% GPU/CPU cap)
    if (now - this.lastRenderedFrameMs < MIN_FRAME_MS) {
      return;
    }
    const vw = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const vh = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const isPortraitMobile = vw <= 960 && vh > 520;
    if (isPortraitMobile && this.mobileSheetExpanded) {
      // Throttle WebGL rendering to ~18 fps (55.5 ms) ONLY on portrait mobile while command sheet covers the viewport
      if (now - this.lastMobileExpandedRenderMs < 55) {
        return;
      }
      this.lastMobileExpandedRenderMs = now;
    }
    this.lastRenderedFrameMs = now;
    this.renderFrame(now);
  };

  private renderFrame(now: number, externalRawDt?: number): void {
    if (
      !this.renderer ||
      !this.scene ||
      !this.camera ||
      !this.robot ||
      !this.env
    ) {
      return;
    }

    // Advance external scroll engine (Lenis) only when self-driving internal rAF;
    // when externalRenderLoop is true, gsap.ticker drives Lenis + Three.js in one loop.
    if (!this.externalRenderLoop) {
      this.callbacks.onBeforeRender?.(now);
    }

    this.frameCount++;

    const rawFrameMs =
      typeof externalRawDt === "number"
        ? externalRawDt * 1000
        : Math.max(now - this.lastTime, 0);
    const rawDt =
      typeof externalRawDt === "number"
        ? Math.min(externalRawDt, 0.25)
        : Math.min(rawFrameMs / 1000, 0.25);
    const dt = Math.min(rawDt, CAMERA_DAMPING.maxDtSeconds);
    this.lastTime = now;

    const justWokeFromIdle = this.wokeFromIdle;
    this.wokeFromIdle = false;

    // Rolling-FPS dynamic DPR safeguard with recovery hysteresis:
    // ignore first 60 frames after init; step down if 30-frame avg > 28 ms;
    // step back up cleanly after 120 consecutive fast frames (avg < 18 ms)
    const curViewportW = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const curViewportH = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const isMobileSheetThrottled =
      curViewportW <= 960 && curViewportH > 520 && this.mobileSheetExpanded;
    if (this.mobileEyeSettleTimer > 0) {
      this.mobileEyeSettleTimer = Math.max(0, this.mobileEyeSettleTimer - dt);
    }
    if (
      !justWokeFromIdle &&
      !isMobileSheetThrottled &&
      this.actionMode !== "film" &&
      this.frameCount > 60 &&
      rawFrameMs > 0 &&
      rawFrameMs < 200
    ) {
      this.perfWindowMs += rawFrameMs;
      this.perfWindowFrames++;
      if (this.perfWindowFrames >= 30) {
        const avgMs = this.perfWindowMs / this.perfWindowFrames;
        this.perfWindowFrames = 0;
        this.perfWindowMs = 0;
        const curW = Math.max(this.container.clientWidth || window.innerWidth, 1);
        const isMob = curW <= 960;
        const maxCeiling = isMob ? MAX_MOBILE_DPR : MAX_DESKTOP_DPR;
        let ceilingChanged = false;

        if (avgMs > 42 && this.dynamicDprCeiling > 1.0) {
          this.perfFastStreakFrames = 0;
          if (this.dynamicDprCeiling > 1.35) {
            this.dynamicDprCeiling = 1.35;
          } else if (this.dynamicDprCeiling > 1.15) {
            this.dynamicDprCeiling = 1.15;
          } else {
            this.dynamicDprCeiling = 1.0;
          }
          ceilingChanged = true;
        } else if (avgMs < 30 && this.dynamicDprCeiling < maxCeiling) {
          this.perfFastStreakFrames += 30;
          if (this.perfFastStreakFrames >= 120) {
            this.perfFastStreakFrames = 0;
            if (this.dynamicDprCeiling < 1.15) {
              this.dynamicDprCeiling = Math.min(1.15, maxCeiling);
            } else if (this.dynamicDprCeiling < 1.35) {
              this.dynamicDprCeiling = Math.min(1.35, maxCeiling);
            } else {
              this.dynamicDprCeiling = maxCeiling;
            }
            ceilingChanged = true;
          }
        } else {
          this.perfFastStreakFrames = 0;
        }

        if (ceilingChanged) {
          const nextDpr = Math.min(
            window.devicePixelRatio || 1,
            maxCeiling,
            this.dynamicDprCeiling,
          );
          if (Math.abs(nextDpr - this.currentDprCap) > 0.01) {
            this.currentDprCap = nextDpr;
            this.renderer.setPixelRatio(nextDpr);
            this.fireCooktop?.setPixelRatio(nextDpr);
            const envExt = this.env as
              | (StudioEnvironment & {
                  resize?: (width: number, height: number, dpr: number) => void;
                })
              | null;
            envExt?.resize?.(curW, curViewportH, nextDpr);
            this.shadowsDirty = true;
          }
        }
      }
    }

    this.elapsed += dt;
    this.introElapsed = this.reducedMotion
      ? this.introDuration
      : Math.min(this.introElapsed + dt, this.introDuration);

    const introT = this.introElapsed / this.introDuration;
    const introEase = easeIntroDolly(introT);
    const motion = this.reducedMotion ? 0 : 1;

    // Heavy, zero-overshoot exponential camera damping harmonized with CAMERA_DAMPING (Section 3.13)
    this.scrollSmooth = dampScalar(
      this.scrollSmooth,
      this.scrollTarget,
      CAMERA_DAMPING.scrollLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );

    this.scrollVelocityTarget *= Math.exp(-8 * dt);
    const velNorm = THREE.MathUtils.clamp(this.scrollVelocityTarget / 42, 0, 1);
    const targetFovBreath = this.reducedMotion ? 0 : velNorm * 1.2;
    this.scrollFovBreath = dampScalar(
      this.scrollFovBreath,
      targetFovBreath,
      CAMERA_DAMPING.fovBreathLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );

    const ptrTargetX = this.pointerActive
      ? this.pointerNDC.x
      : motion * Math.sin(this.elapsed * 0.42) * 0.18;
    const ptrTargetY = this.pointerActive
      ? this.pointerNDC.y
      : motion * Math.cos(this.elapsed * 0.34) * 0.12;
    const ptrDamp = dampingAlpha(CAMERA_DAMPING.pointerLambda, dt);
    this.pointerSmooth.x += (ptrTargetX - this.pointerSmooth.x) * ptrDamp;
    this.pointerSmooth.y += (ptrTargetY - this.pointerSmooth.y) * ptrDamp;

    this.userYaw = dampScalar(
      this.userYaw,
      this.userYawTarget,
      CAMERA_DAMPING.orbitLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );
    this.userPitch = dampScalar(
      this.userPitch,
      this.userPitchTarget,
      CAMERA_DAMPING.orbitLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );
    const presetChanged = stepPresetTransition(this.presetState, this.presetTarget, dt, {
      instant: this.reducedMotion,
    });
    this.syncOrbitDirty();

    const chapter = this.resolveChapter(this.scrollSmooth);
    const buildStage = this.resolveBuildSubStage(this.scrollSmooth);
    if (chapter !== this.lastResolvedChapter) {
      this.lastResolvedChapter = chapter;
      if (this.forcedHoverId !== null) {
        this.clearHoverLock();
        this.dismissGuardUntilMs = 0;
        this.dismissGuardClientX = Number.NaN;
        this.dismissGuardClientY = Number.NaN;
      } else if (this.lastPointerType === "touch") {
        this.clearTransientTouchHover();
      } else if (
        this.hoveredId !== null ||
        this.cachedHoveredRig !== null ||
        this.hoveredHitObject !== null
      ) {
        this.hoveredId = null;
        this.lastHoveredId = null;
        this.cachedHoveredRig = null;
        this.hoveredAnchorObject = null;
        this.hoveredHitObject = null;
        this.telemetryState.hovered.component = null;
        this.telemetryState.hovered.anchorX = 0;
        this.telemetryState.hovered.anchorY = 0;
        this.telemetryState.hovered.visible = false;
        this.componentsSettled = false;
        this.pointerDirty = true;
        if (!this.isDragging && this.renderer) {
          this.renderer.domElement.style.cursor = "grab";
        }
      }
    } else if (
      this.forcedHoverId !== null &&
      (this.forcedHoverTargetScroll === null ||
        Math.abs(this.scrollSmooth - this.forcedHoverTargetScroll) >
          HOVER_UNLOCK_SCROLL_DELTA)
    ) {
      this.clearHoverLock();
      this.dismissGuardUntilMs = 0;
      this.dismissGuardClientX = Number.NaN;
      this.dismissGuardClientY = Number.NaN;
    }
    const targetExplode =
      this.manualExplodeOverride !== null
        ? this.manualExplodeOverride
        : this.computeExplodeProgress(this.scrollSmooth);
    this.explodeSmooth = dampScalar(
      this.explodeSmooth,
      targetExplode,
      CAMERA_DAMPING.explodeLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );
    const explodeProgress = this.explodeSmooth;

    // Smooth commercial kitchen counter reveal across 0.62..0.68 (0->1) and 0.90..0.94 (1->0),
    // enforcing pure #000000 studio return in Chapter 5 Why Pyro unless explicitly overridden
    const rawCounterTarget = this.computeCounterReveal(this.scrollSmooth);
    const presetNeedsCounter =
      explodeProgress <= 0.05 && this.activeCameraPreset === "skillet-smother";
    const explicitKitchenOverrideInWhy =
      this.commandDrawerOpen || presetNeedsCounter;
    const inPureWhyStudio =
      chapter === "why-pyro" && !explicitKitchenOverrideInWhy;
    const drawerNeedsCounter =
      chapter !== "meet-pyro" &&
      !inPureWhyStudio &&
      explodeProgress <= 0.05 &&
      (this.commandDrawerOpen || this.deployActive || this.deployScrub !== null);
    const targetCounterReveal = inPureWhyStudio
      ? 0
      : presetNeedsCounter || drawerNeedsCounter
        ? 1
        : rawCounterTarget;
    this.counterRevealSmooth = dampScalar(
      this.counterRevealSmooth,
      targetCounterReveal,
      CAMERA_DAMPING.counterRevealLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );
    if (chapter === "meet-pyro" && !presetNeedsCounter) {
      this.counterRevealSmooth = 0;
    } else if (this.counterRevealSmooth < 0.002 && targetCounterReveal === 0) {
      this.counterRevealSmooth = 0;
    }
    const counterReveal = this.counterRevealSmooth;

    const actionPhase = this.resolveActionPhase(this.scrollSmooth);
    const targetScrollDeploy = this.computeScrollDeployProgress(this.scrollSmooth);
    this.scrollDeploySmooth = dampScalar(
      this.scrollDeploySmooth,
      targetScrollDeploy,
      SCROLL_DEPLOY_DAMP_LAMBDA,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );

    // Ensure lazy rigs exist if scroll / counter / explode reached them before idle timers fired
    if (!this.overlayRigsBuilt && (explodeProgress > 0.01 || this.scrollSmooth >= 0.14)) {
      this.ensureOverlayRigsBuilt(explodeProgress > 0.05);
    }
    if (
      !this.wiringHarnessExplodedLoaded &&
      (this.scrollSmooth >= WIRING_HARNESS_CHAPTER3_TRIGGER || explodeProgress > 0.08)
    ) {
      void this.ensureWiringHarnessBuiltAsync(
        true,
        chapter === "how-built" && buildStage === "data-flow",
      );
    }
    if (
      !this.secondaryRigsBuilt &&
      !this.secondaryRigsDisposedExplicitly &&
      (this.scrollSmooth >= SECONDARY_SCROLL_TRIGGER ||
        counterReveal > 0.01 ||
        presetNeedsCounter ||
        drawerNeedsCounter)
    ) {
      if (
        this.scrollSmooth >= SECONDARY_URGENT_SCROLL_TRIGGER ||
        counterReveal > 0.01 ||
        presetNeedsCounter ||
        drawerNeedsCounter
      ) {
        this.ensureSecondaryRigsBuilt();
      } else {
        this.cancelSecondaryIdleSchedule();
        void this.ensureSecondaryRigsBuiltAsync(false);
      }
    }

    // Pause all WebGL rendering while Cinema Player covers the viewport in "film" mode
    // (Lenis scroll & lightweight telemetry keep ticking so scrolling out resumes instantaneously)
    if (this.actionMode === "film" && chapter === "in-action") {
      if (!this.readySignaled) {
        this.readySignaled = true;
        this.callbacks.onReady?.();
      }
      this.telemetryState.introProgress = introT;
      this.telemetryState.scrollProgress = this.scrollSmooth;
      this.telemetryState.explodeProgress = explodeProgress;
      this.telemetryState.chapter = chapter;
      this.telemetryState.buildStage = buildStage;
      this.telemetryState.counterReveal = counterReveal;
      this.telemetryState.scrollDeployProgress = this.scrollDeploySmooth;
      this.telemetryState.actionPhase = actionPhase;
      this.telemetryState.separatedCount = 0;
      this.telemetryState.robotState = this.robotState;
      this.telemetryState.hovered.component = null;
      this.telemetryState.hovered.visible = false;
      this.callbacks.onFrame(this.telemetryState);
      return;
    }

    // Auto-activate optical-waveguide signal-flow conduits in "how-built" -> "data-flow" (0.45..0.53),
    // while honoring explicit user Signal Flow override (true/false)
    const autoDataFlow =
      chapter === "how-built" && buildStage === "data-flow" && explodeProgress > 0.45;
    const effectiveSignalFlow =
      this.signalFlowOverride !== null
        ? this.signalFlowOverride
        : this.signalFlowEnabled || autoDataFlow;

    // -----------------------------------------------------------------------
    // 1. Fire Cooktop, Deployment Actuation, Wheel Physics & Sensor Tracking
    // -----------------------------------------------------------------------
    // P2.7: Step X-Ray opacity transition inside main rAF loop & mark shadows dirty while animating
    const xrayStepping = Boolean(this.robot.stepXRay(dt));
    if (xrayStepping) {
      this.shadowsDirty = true;
    }

    const activeFireIntensity = this.updateFireAndDeployment(
      dt,
      rawDt,
      chapter,
      explodeProgress,
      counterReveal,
    );
    this.lastActiveFireIntensity = activeFireIntensity;

    // Smoothly fade static wiringHarnessGroup across explode ∈ [0.05, 0.22] instead of abrupt pop at 0.08
    if (
      this.robot.wiringHarnessGroup &&
      (this.wiringHarnessStaticLoaded ||
        this.robot.wiringHarnessGroup.children.length > 0)
    ) {
      const fadeStart = this.xrayMode || effectiveSignalFlow ? 0.14 : 0.05;
      const fadeEnd = this.xrayMode || effectiveSignalFlow ? 0.30 : 0.22;
      const harnessAlpha =
        1 - THREE.MathUtils.smoothstep(explodeProgress, fadeStart, fadeEnd);
      this.robot.wiringHarnessGroup.visible = harnessAlpha > 0.01;
      if (Math.abs(harnessAlpha - this.prevWiringHarnessAlpha) > 0.002) {
        this.applyWiringHarnessOpacity(harnessAlpha);
      }
    }

    const rollIn = this.reducedMotion
      ? 0
      : 1 - easeOutQuint(THREE.MathUtils.clamp(introT / 0.62, 0, 1));
    const introLift = motion * Math.sin(THREE.MathUtils.clamp(introT, 0, 1) * Math.PI) * 0.006;
    const explodeRootLift =
      THREE.MathUtils.smoothstep(explodeProgress, 0.56, 0.92) * 0.125;
    const nextRobotZ = -rollIn * 0.42 + this.chassisNudgeZ;

    this.robot.root.position.set(0, explodeRootLift + introLift, nextRobotZ);

    // Keep rover facing world-space cooktop (+Z) on the stainless kitchen counter;
    // restrict idleSway strictly to explodeProgress > 0.1 so stationary tires never slide on the floor
    const introTurn = 0.35 * (1 - introEase) * (1 - counterReveal);
    const explodeTurn = explodeProgress * 0.12;
    const idleSway =
      this.manualStop || this.reducedMotion || explodeProgress <= 0.1
        ? 0
        : Math.sin(this.elapsed * 0.35) *
          0.045 *
          THREE.MathUtils.smoothstep(explodeProgress, 0.1, 0.35) *
          (1 - counterReveal);

    this.robot.root.rotation.set(0, introTurn + explodeTurn + idleSway, 0);

    // Wheels spin ONLY from actual translational velocity (deltaZ / WHEEL_RADIUS) -> zero slip, 0 RPM when stationary
    const deltaZ = nextRobotZ - this.prevRobotZ;
    this.prevRobotZ = nextRobotZ;
    if (!this.manualStop && Math.abs(deltaZ) > 1e-6) {
      this.wheelAngle += deltaZ / WHEEL_RADIUS;
      for (const w of this.robot.wheelSpins) {
        w.rotation.x = this.wheelAngle;
      }
    }

    const wheelSpeed = !this.manualStop && dt > 1e-5 ? Math.abs(deltaZ) / dt : 0;
    this.callbacks.onAudioUpdate?.(wheelSpeed, activeFireIntensity);

    // HC-SR04 Ultrasonic Pan Head + AI Camera Tilt Tracking
    if (!this.manualStop) {
      const inCooktopView =
        explodeProgress <= 0.05 &&
        (presetNeedsCounter ||
          counterReveal > 0.05 ||
          chapter === "in-action" ||
          (chapter !== "meet-pyro" &&
            (this.commandDrawerOpen || this.deployActive || this.deployScrub !== null)));

      let targetHeadYaw: number;
      let targetCameraTilt: number;

      if (this.scanTimer > 0) {
        targetHeadYaw = Math.sin(this.elapsed * 8.2) * 0.6;
        targetCameraTilt = 0.08 + Math.sin(this.elapsed * 5.2) * 0.14;
      } else if (introT < 0.88 && !this.reducedMotion) {
        targetHeadYaw =
          Math.sin(THREE.MathUtils.clamp((introT - 0.26) / 0.58, 0, 1) * Math.PI * 2) * 0.44;
        targetCameraTilt = 0.06 * Math.sin(introT * Math.PI);
      } else if (inCooktopView) {
        targetHeadYaw = motion * Math.sin(this.elapsed * 2.0) * 0.055;
        const approachPitch = (this.chassisNudgeZ / DEPLOY_APPROACH_Z) * 0.04;
        targetCameraTilt =
          0.02 +
          approachPitch +
          motion * Math.sin(this.elapsed * 1.7) * 0.025 -
          this.pointerSmooth.y * 0.05;
      } else {
        targetHeadYaw = motion * Math.sin(this.elapsed * 0.85) * 0.24 + this.pointerSmooth.x * 0.16;
        targetCameraTilt =
          -this.pointerSmooth.y * 0.15 + motion * Math.sin(this.elapsed * 0.65) * 0.03;
      }

      const headDamp = 1 - Math.exp(-10 * dt);
      this.currentHeadYaw += (targetHeadYaw - this.currentHeadYaw) * headDamp;
      this.currentCameraTilt += (targetCameraTilt - this.currentCameraTilt) * headDamp;

      this.robot.headPanGroup.rotation.y = this.currentHeadYaw;
      this.robot.cameraTiltGroup.rotation.x = this.currentCameraTilt;
    }

    // Update Sensor & Signal Flow Overlays (cones ride on headPanGroup & cameraTiltGroup across exploded stages)
    if (this.sensorOverlay && !this.isExportingGLB) {
      this.sensorOverlay.update(
        this.elapsed,
        this.standoffCmSmooth / 100,
        this.currentHeadYaw,
        true,
        nextRobotZ,
      );
      const conesActive = this.sensorOverlayEnabled;
      if (this.ultrasonicConePivot) {
        this.ultrasonicConePivot.rotation.y = 0;
        this.ultrasonicConePivot.visible = conesActive;
      }
      if (this.cameraFrustumGroup) {
        this.cameraFrustumGroup.visible = conesActive;
      }
      const showGroundOverlays = explodeProgress <= 0.15;
      if (this.ultrasonicFloorArcPivot) {
        this.ultrasonicFloorArcPivot.visible = showGroundOverlays;
      }
      if (this.trajectoryGroup) {
        this.trajectoryGroup.visible = showGroundOverlays;
      }
    }
    const staticSignalActive =
      effectiveSignalFlow && !this.manualStop && explodeProgress <= 0.28;
    if (staticSignalActive && !this.wiringHarnessStaticLoaded) {
      void this.ensureWiringHarnessBuiltAsync(false, true);
    } else if (this.wiringHarnessStaticLoaded || !staticSignalActive) {
      this.robot.updateSignalFlow(this.elapsed, staticSignalActive);
    }

    // -----------------------------------------------------------------------
    // 2. Staggered 14-Part Disassembly + Horology Outward Slide + Luminance-Aware Dimming
    // -----------------------------------------------------------------------
    let separatedCount = 0;
    let wheelEased = 0;
    let motorEased = 0;
    let standoffEased = 0;
    const explodedSignalsEnabled = effectiveSignalFlow && !this.manualStop;
    const explodedSignalsTargetActive =
      explodedSignalsEnabled && explodeProgress > 0.14;
    const targetDataFlowDraw = explodedSignalsTargetActive
      ? autoDataFlow &&
        !this.signalFlowEnabled &&
        this.signalFlowOverride !== true &&
        this.highlightedSignalBus === null &&
        this.hoveredSignalBus === null
        ? THREE.MathUtils.smoothstep(this.scrollSmooth, 0.445, 0.485)
        : 1
      : 0;
    if (this.reducedMotion) {
      this.dataFlowDrawProgress = targetDataFlowDraw;
    } else {
      const drawRate = targetDataFlowDraw > this.dataFlowDrawProgress ? 5.2 : 7.5;
      this.dataFlowDrawProgress +=
        (targetDataFlowDraw - this.dataFlowDrawProgress) *
        (1 - Math.exp(-drawRate * dt));
      if (Math.abs(targetDataFlowDraw - this.dataFlowDrawProgress) < 0.002) {
        this.dataFlowDrawProgress = targetDataFlowDraw;
      }
    }
    this.explodedSignalsActive =
      explodedSignalsTargetActive && this.dataFlowDrawProgress > 0.05;
    const hoveredRig = this.updateRaycasting(explodeProgress);
    const anyHover = hoveredRig !== null;

    // Bi-directional Bus Spotlight: in 03 Data Flow with an active or directly hovered signal bus,
    // gently dim non-endpoint components (0.68) so the active bus + its endpoint modules pop
    this.activeBusEndpoints.clear();
    const effectiveHighlightedBus: SignalBusHighlight =
      this.hoveredSignalBus ?? this.highlightedSignalBus;
    const highlightedBusList: readonly SignalBusId[] =
      effectiveHighlightedBus === null
        ? []
        : typeof effectiveHighlightedBus === "string"
          ? [effectiveHighlightedBus]
          : effectiveHighlightedBus;
    const busSpotlightActive =
      effectiveSignalFlow &&
      explodeProgress > 0.2 &&
      highlightedBusList.length > 0;
    if (busSpotlightActive) {
      for (const bus of highlightedBusList) {
        const endpoints = SIGNAL_BUS_ENDPOINT_IDS[bus];
        if (endpoints) {
          for (const id of endpoints) this.activeBusEndpoints.add(id);
        }
      }
    }

    let allHoverRigTargetsSettled = true;
    if (
      explodeProgress === 0 &&
      !anyHover &&
      !busSpotlightActive &&
      this.componentsSettled
    ) {
      // Early-out: assembled chassis with zero hover & all 14 components already at rest
    } else {
      const dimDamp = 1 - Math.exp(-12 * dt);
      let allSettled = explodeProgress === 0 && !anyHover && !busSpotlightActive;

      for (let rigIdx = 0; rigIdx < this.robot.components.length; rigIdx++) {
        const rig = this.robot.components[rigIdx];
        const { meta, group } = rig;
        const [sStart, sEnd] = meta.stagger;
        const localT = THREE.MathUtils.clamp(
          (explodeProgress - sStart) / Math.max(sEnd - sStart, 0.001),
          0,
          1,
        );
        // Quintic smootherstep (6t^5 - 15t^4 + 10t^3) + gentle vertical lift arc so every single
        // component glides smoothly out one by one with zero snapping at rest or full explode
        const localEased = smootherstep(localT);
        const liftArcY =
          Math.sin(localEased * Math.PI) *
          (meta.explodeOffset[1] >= 0 ? 0.018 : -0.01);

        if (meta.id === "rubber-wheels") wheelEased = localEased;
        if (meta.id === "tt-motors") motorEased = localEased;
        if (meta.id === "brass-standoffs") standoffEased = localEased;

        if (localEased > 0.18) separatedCount++;

        const isHovered = hoveredRig === rig;
        const isBusEndpoint =
          busSpotlightActive && this.activeBusEndpoints.has(meta.id);
        const targetHover = isHovered ? 1 : 0;
        rig.hoverAmount += (targetHover - rig.hoverAmount) * (1 - Math.exp(-14 * dt));
        if (Math.abs(targetHover - rig.hoverAmount) < 1e-4) {
          rig.hoverAmount = targetHover;
        }

        const hoverDim = anyHover && !isHovered && explodeProgress > 0.2 ? 1 : 0;
        const busDim =
          busSpotlightActive && !isBusEndpoint && !isHovered ? 0.68 : 0;
        const targetDim = Math.max(hoverDim, busDim);
        let dimWeight =
          this.componentDimAmounts[rigIdx] +
          (targetDim - this.componentDimAmounts[rigIdx]) * dimDamp;
        if (Math.abs(targetDim - dimWeight) < 1e-4) {
          dimWeight = targetDim;
        }
        this.componentDimAmounts[rigIdx] = dimWeight;

        const floatMix = localEased * motion;
        const floatY =
          Math.sin(this.elapsed * 1.35 + meta.floatPhase) * meta.floatAmp * floatMix * explodeProgress;
        const floatX =
          Math.cos(this.elapsed * 0.9 + meta.floatPhase) *
          meta.floatAmp *
          0.42 *
          floatMix *
          explodeProgress;
        const hoverLiftY = rig.hoverAmount * (0.012 + localEased * 0.015);
        group.userData.lastHoverLiftY = hoverLiftY;

        const pivot = getComponentPivotGroup(rig);
        group.position.set(
          meta.explodeOffset[0] * localEased + floatX,
          meta.explodeOffset[1] * localEased + liftArcY + floatY + hoverLiftY,
          meta.explodeOffset[2] * localEased,
        );
        pivot.rotation.set(
          meta.explodeRotation[0] * localEased +
            motion * Math.sin(this.elapsed * 0.78 + meta.floatPhase) * 0.01 * localEased,
          meta.explodeRotation[1] * localEased,
          meta.explodeRotation[2] * localEased +
            motion * Math.cos(this.elapsed * 0.68 + meta.floatPhase) * 0.008 * localEased,
        );

        const targetScale = 1 + rig.hoverAmount * 0.036;
        rig.currentScale += (targetScale - rig.currentScale) * (1 - Math.exp(-14 * dt));
        if (Math.abs(rig.currentScale - targetScale) < 1e-4) {
          rig.currentScale = targetScale;
        }
        pivot.scale.setScalar(rig.currentScale);

        if (
          Math.abs(rig.hoverAmount - targetHover) > 1e-4 ||
          Math.abs(dimWeight - targetDim) > 1e-4 ||
          Math.abs(rig.currentScale - targetScale) > 1e-4
        ) {
          allHoverRigTargetsSettled = false;
        }

        if (
          allSettled &&
          (rig.hoverAmount > 0 || dimWeight > 0 || Math.abs(rig.currentScale - 1) > 0)
        ) {
          allSettled = false;
        }

        const dimFactor = 1 - dimWeight * 0.24;
        const spotlightSheen = isBusEndpoint && !anyHover ? 0.18 : 0;

        // Luminance-aware non-hovered dimming: dark parts dim only 0.10 toward #1e293b (preserving obsidian acrylic)
        for (const rec of rig.materials) {
          const lum =
            rec.baseColor.r * 0.299 + rec.baseColor.g * 0.587 + rec.baseColor.b * 0.114;
          if (lum < 0.22) {
            rec.mat.color.copy(rec.baseColor).lerp(this.dimSlateColor, dimWeight * 0.1);
          } else {
            rec.mat.color.copy(rec.baseColor).lerp(this.dimMistColor, dimWeight * 0.36);
          }

          if (
            rec.mat.emissive &&
            rec.mat !== this.robot.unoStatusLed &&
            rec.mat !== this.robot.unoLedMatrixMat
          ) {
            const sheenColor = lum < 0.26 ? this.hoverSilverSheen : this.hoverNavySheen;
            const sheenMix = Math.max(rig.hoverAmount * 0.58, spotlightSheen);
            rec.mat.emissive.copy(rec.baseEmissive).lerp(sheenColor, sheenMix);
            rec.mat.emissiveIntensity =
              rec.baseEmissiveIntensity * dimFactor +
              rig.hoverAmount * (0.28 + motion * 0.06 * Math.sin(this.elapsed * 5.0)) +
              spotlightSheen * 0.32;
          }
        }
      }

      // Horology outward ±X slide (front 0.082 vs rear 0.098), ±0.024 m axial Z spread & symmetrized showcase toe-out
      // (side = +1 right wheels -0.74, side = -1 left wheels +0.56 so all 4 bright yellow 5-spoke rims show equal ~38° aperture)
      for (const entry of this.wheelPivotEntries) {
        const wheelSlideX = entry.frontSign > 0 ? 0.082 : 0.098;
        entry.group.position.x = entry.baseX + entry.side * wheelSlideX * wheelEased;
        entry.group.position.z = entry.baseZ + entry.frontSign * 0.024 * wheelEased;
        entry.group.rotation.y = (entry.side > 0 ? -0.74 : +0.56) * wheelEased;
      }
      for (const entry of this.motorGroupEntries) {
        entry.group.position.x = entry.baseX + entry.side * 0.028 * motorEased;
        entry.group.position.z = entry.baseZ + entry.frontSign * 0.024 * motorEased;
      }
      for (const entry of this.standoffMeshEntries) {
        entry.obj.position.x = entry.baseX + entry.splayX * standoffEased;
        entry.obj.position.z = entry.baseZ + entry.splayZ * standoffEased;
      }

      this.componentsSettled = allSettled;
    }

    // P0.5: Vivid Exploded Signal Flow — auto-activated in "how-built" -> "data-flow" (0.46..0.56) or manual toggle
    const isWifiHighlighted = highlightedBusList.includes("wifi");
    const wifiActive = effectiveSignalFlow && isWifiHighlighted;
    const keepExplodedSignalsVisible =
      explodedSignalsTargetActive || this.dataFlowDrawProgress > 0.002;
    if (keepExplodedSignalsVisible && !this.wiringHarnessExplodedLoaded) {
      void this.ensureWiringHarnessBuiltAsync(true, true);
    } else if (keepExplodedSignalsVisible || this.prevExplodedSignalsActive) {
      const updateExplodedSignals = this.robot.updateExplodedSignalFlow as (
        elapsed: number,
        enabled: boolean,
        explodeProgress: number,
        highlightedBus?: SignalBusHighlight,
        wifiActive?: boolean,
        drawProgress?: number,
      ) => void;
      updateExplodedSignals(
        this.elapsed,
        keepExplodedSignalsVisible,
        explodeProgress,
        effectiveHighlightedBus,
        wifiActive,
        this.dataFlowDrawProgress,
      );
      this.prevExplodedSignalsActive = keepExplodedSignalsVisible;
    }

    // Update UNO Q heartbeat LED, live 8×13 LED matrix & front 8-LED RGB status bar
    this.updateStatusLeds(introT, chapter);

    // -----------------------------------------------------------------------
    // 3. Smooth CatmullRomCurve3 Camera Choreography + Responsive Framing
    // -----------------------------------------------------------------------
    const u = THREE.MathUtils.clamp(this.scrollSmooth, 0, 1);
    this.camPosSpline.getPoint(u, this.tempCamPos);
    this.camLookSpline.getPoint(u, this.tempTarget);

    // Opening hero reveal push-in blends smoothly into spline start
    if (introEase < 0.999) {
      const introWeight = (1 - introEase) * (1 - THREE.MathUtils.smoothstep(u, 0.0, 0.08));
      this.tempCamPos.lerp(this.introCamStart, introWeight);
    }

    const vw = Math.max(this.container.clientWidth || window.innerWidth, 1);
    const vh = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const cfg = CHAPTER_FRAMING_CONFIG;
    const isDesktop = vw >= cfg.breakpoints.desktopMinWidth;
    const isCompact = vw <= cfg.breakpoints.compactMaxWidth;
    const isLandscapeMobile =
      !isDesktop && vh <= cfg.breakpoints.landscapeMobileMaxHeight;
    const isPortraitMobile = !isDesktop && !isLandscapeMobile;

    const heroW = 1 - THREE.MathUtils.smoothstep(u, 0.06, 0.10);
    const whatIsW =
      THREE.MathUtils.smoothstep(u, 0.06, 0.10) *
      (1 - THREE.MathUtils.smoothstep(u, 0.15, 0.19));
    const howBuiltW =
      THREE.MathUtils.smoothstep(u, 0.15, 0.19) *
      (1 - THREE.MathUtils.smoothstep(u, 0.60, 0.64));
    const dataFlowW =
      THREE.MathUtils.smoothstep(u, 0.43, 0.47) *
      (1 - THREE.MathUtils.smoothstep(u, 0.51, 0.55));
    const reassembleW =
      THREE.MathUtils.smoothstep(u, 0.53, 0.56) *
      (1 - THREE.MathUtils.smoothstep(u, 0.60, 0.63));
    const inActionW =
      THREE.MathUtils.smoothstep(u, 0.60, 0.65) *
      (1 - THREE.MathUtils.smoothstep(u, 0.89, 0.93));
    const whyPyroW = THREE.MathUtils.smoothstep(u, 0.90, 0.94);
    const drawerTarget = this.commandDrawerOpen && chapter !== "meet-pyro" ? 1 : 0;
    this.drawerWeightSmooth = dampScalar(
      this.drawerWeightSmooth,
      drawerTarget,
      CAMERA_DAMPING.truckLambda * 2.2,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );
    const effectiveActionW = Math.max(inActionW, this.drawerWeightSmooth);
    const nonActionW = 1 - effectiveActionW;
    const portraitHeroW = heroW * nonActionW;
    const portraitBuildW = howBuiltW * nonActionW;
    const portraitWhyW = whyPyroW * nonActionW;

    // Portrait Kitchen calibrated elevated pitch so rover + burning skillet + backsplash sit cleanly framed
    if (isPortraitMobile && effectiveActionW > 1e-4) {
      this.tempCamPos.y = THREE.MathUtils.lerp(
        this.tempCamPos.y,
        cfg.portraitMobile.inActionCamY,
        effectiveActionW,
      );
    }

    // Compute view offset and apply user drag / Arrow-key orbit, 360° assembled showcase & preset around lookAt
    this.tempOffset.subVectors(this.tempCamPos, this.tempTarget);

    let distScale = isLandscapeMobile
      ? cfg.landscapeMobile.baseDistanceScale
      : isCompact
        ? cfg.portraitMobile.baseDistanceScale
        : 1.0;
    if (isPortraitMobile) {
      if (portraitHeroW > 1e-4) {
        distScale = THREE.MathUtils.lerp(
          distScale,
          cfg.portraitMobile.heroDistanceScale,
          portraitHeroW,
        );
      }
      if (portraitBuildW > 1e-4 && explodeProgress > 1e-4) {
        distScale = THREE.MathUtils.lerp(
          distScale,
          cfg.portraitMobile.howBuiltExplodedDistanceScale,
          portraitBuildW * explodeProgress,
        );
      }
      if (effectiveActionW > 1e-4) {
        const mobileActionPullback = Math.max(
          cfg.portraitMobile.inActionMinDistanceScale,
          cfg.portraitMobile.inActionAspectFactor /
            Math.max(this.camera.aspect, cfg.portraitMobile.inActionMinAspect),
        );
        distScale = THREE.MathUtils.lerp(
          distScale,
          mobileActionPullback,
          effectiveActionW,
        );
      }
      if (portraitWhyW > 1e-4) {
        distScale = THREE.MathUtils.lerp(
          distScale,
          cfg.portraitMobile.whyPyroDistanceScale,
          portraitWhyW,
        );
      }
    } else if (isDesktop) {
      const narrowEditorialW = Math.max(whatIsW, whyPyroW);
      if (vw < cfg.desktop.narrowEditorialWidthStart && narrowEditorialW > 1e-4) {
        // Gentle extra pullback on narrow desktop (961–1180px) so Chapter 2 straps & Chapter 5 silhouette clear #chapter-dots even at 1024px
        const narrowT = THREE.MathUtils.clamp(
          (cfg.desktop.narrowEditorialWidthStart - vw) /
            (cfg.desktop.narrowEditorialWidthStart -
              cfg.desktop.narrowEditorialWidthEnd),
          0,
          1,
        );
        const narrowPullback =
          1.0 + narrowT * cfg.desktop.narrowEditorialMaxExtraPullback;
        distScale *= THREE.MathUtils.lerp(
          1.0,
          narrowPullback,
          narrowEditorialW * nonActionW,
        );
      }
      if (
        this.camera.aspect < cfg.desktop.kitchenTargetAspect &&
        effectiveActionW > 1e-4
      ) {
        // Smoothly ensure BOTH PyroBot and burning skillet fit cleanly in left <= 54% on 961..1200px screens
        const aspectZoom = THREE.MathUtils.clamp(
          cfg.desktop.kitchenTargetAspect /
            Math.max(this.camera.aspect, cfg.desktop.kitchenMinAspectClamp),
          1.0,
          cfg.desktop.kitchenMaxPullbackScale,
        );
        distScale *= THREE.MathUtils.lerp(1.0, aspectZoom, effectiveActionW);
      }
    }
    this.tempOffset.multiplyScalar(distScale * this.presetState.distanceScale);

    // Portrait mobile lookAt anchoring (390×844 Hero + Kitchen rover-skillet pair midpoint)
    if (isPortraitMobile) {
      if (portraitHeroW > 1e-4) {
        this.tempTarget.y = THREE.MathUtils.lerp(
          this.tempTarget.y,
          cfg.portraitMobile.heroLookAtY,
          portraitHeroW,
        );
        this.tempTarget.z = THREE.MathUtils.lerp(
          this.tempTarget.z,
          cfg.portraitMobile.heroLookAtZ,
          portraitHeroW,
        );
      }
      if (effectiveActionW > 1e-4) {
        this.tempTarget.x = THREE.MathUtils.lerp(
          this.tempTarget.x,
          cfg.portraitMobile.inActionLookAt[0],
          effectiveActionW,
        );
        this.tempTarget.y = THREE.MathUtils.lerp(
          this.tempTarget.y,
          cfg.portraitMobile.inActionLookAt[1],
          effectiveActionW,
        );
        this.tempTarget.z = THREE.MathUtils.lerp(
          this.tempTarget.z,
          cfg.portraitMobile.inActionLookAt[2],
          effectiveActionW,
        );
      }
    }

    this.tempTarget.x += this.presetState.targetOffset[0];
    this.tempTarget.y += this.presetState.targetOffset[1];
    this.tempTarget.z += this.presetState.targetOffset[2];

    // Continuous 360° sculptural showcase orbit across "how-built" -> "assembled" (0.17..0.21)
    const assembledShowcaseYaw =
      !this.reducedMotion &&
      this.activeCameraPreset === "hero" &&
      u > 0.17 &&
      u < 0.21
        ? easeInOutCubic(THREE.MathUtils.clamp((u - 0.17) / 0.04, 0, 1)) * Math.PI * 2
        : 0;

    // Showroom orbit: scrolling swings the camera around the rover in the opening
    // and closing chapters (the middle chapters keep their own choreography)
    const showroomYaw =
      !this.reducedMotion && this.activeCameraPreset === "hero"
        ? 0.5 *
            THREE.MathUtils.smoothstep(u, 0.0, 0.08) *
            (1 - THREE.MathUtils.smoothstep(u, 0.12, 0.17)) -
          0.45 * THREE.MathUtils.smoothstep(u, 0.91, 1.0)
        : 0;

    let totalYaw =
      this.userYaw + this.presetState.yawRad + assembledShowcaseYaw + showroomYaw;
    const totalPitch = this.userPitch + this.presetState.pitchRad;

    // Backsplash occlusion guard: keep camera on the counter-front (-Z) side during kitchen scenes
    // so an earlier Hero orbit/touch drag can never swing the camera behind the z=+0.72 backsplash wall into black space
    const kitchenGuardW = Math.max(
      effectiveActionW,
      THREE.MathUtils.smoothstep(counterReveal, 0.05, 0.40),
    );
    if (kitchenGuardW > 1e-4 && this.activeCameraPreset === "hero") {
      const yawRange = isPortraitMobile
        ? cfg.kitchenGuards.portraitMobileYawRange
        : cfg.kitchenGuards.desktopYawRange;
      const clampedKitchenYaw = THREE.MathUtils.clamp(
        totalYaw,
        yawRange[0],
        yawRange[1],
      );
      totalYaw = THREE.MathUtils.lerp(totalYaw, clampedKitchenYaw, kitchenGuardW);
    }

    if (Math.abs(totalYaw) > 1e-5) {
      this.tempOffset.applyAxisAngle(WORLD_UP, totalYaw);
    }
    if (Math.abs(totalPitch) > 1e-5) {
      this.tempRight.crossVectors(WORLD_UP, this.tempOffset);
      if (this.tempRight.lengthSq() > 1e-6) {
        this.tempRight.normalize();
        const horizLen = Math.hypot(this.tempOffset.x, this.tempOffset.z);
        const currentElev = Math.atan2(this.tempOffset.y, horizLen);
        const rawPitch = totalPitch * 0.85;
        const clampedPitch = Math.max(rawPitch, currentElev - 1.48);
        this.tempOffset.applyAxisAngle(this.tempRight, clampedPitch);
        if (this.tempOffset.y < 0.08 - this.tempTarget.y) {
          this.tempOffset.y = 0.08 - this.tempTarget.y;
        }
      }
    }

    // Responsive horizontal framing truck in NDC units mirrored directly from CHAPTER_FRAMING_CONFIG
    const actionTruckNdc =
      this.actionMode === "film"
        ? cfg.desktop.truckNdc.inActionFilm
        : this.actionMode === "vision"
          ? cfg.desktop.truckNdc.inActionVision
          : cfg.desktop.truckNdc.inAction3d;
    let targetTruckNdc = 0;
    if (isDesktop) {
      targetTruckNdc =
        whatIsW * cfg.desktop.truckNdc.whatIsPyro * nonActionW +
        dataFlowW * cfg.desktop.truckNdc.dataFlow * nonActionW +
        reassembleW * cfg.desktop.truckNdc.reassemble * nonActionW +
        effectiveActionW * actionTruckNdc +
        whyPyroW * cfg.desktop.truckNdc.whyPyro * nonActionW;
    } else if (isPortraitMobile) {
      targetTruckNdc = cfg.portraitMobile.heroTruckNdc * portraitHeroW;
    } else if (isLandscapeMobile) {
      const landscapeActionTruckNdc =
        this.actionMode === "3d"
          ? cfg.landscapeMobile.truckNdc.inAction3d
          : cfg.landscapeMobile.truckNdc.inActionAlt;
      targetTruckNdc =
        whatIsW * cfg.landscapeMobile.truckNdc.whatIsPyro * nonActionW +
        howBuiltW * cfg.landscapeMobile.truckNdc.howBuilt * nonActionW +
        effectiveActionW * landscapeActionTruckNdc +
        whyPyroW * cfg.landscapeMobile.truckNdc.whyPyro * nonActionW;
    }

    if (this.snapTruckNextFrame || this.reducedMotion) {
      this.truckNdcSmooth = targetTruckNdc;
      this.snapTruckNextFrame = false;
    } else {
      this.truckNdcSmooth = dampScalar(
        this.truckNdcSmooth,
        targetTruckNdc,
        CAMERA_DAMPING.truckLambda,
        dt,
        CAMERA_DAMPING.settleEpsilon,
      );
    }

    const distToTarget = this.tempOffset.length();
    const previewPovEase =
      this.roverPovBlend * this.roverPovBlend * (3 - 2 * this.roverPovBlend);
    const previewFov =
      this.baseFov +
      10 * previewPovEase +
      2.5 * counterReveal * (1 - previewPovEase) +
      this.scrollFovBreath;
    const halfH = distToTarget * Math.tan(THREE.MathUtils.degToRad(previewFov * 0.5));
    const halfW = halfH * this.camera.aspect;

    this.tempForward.copy(this.tempOffset).negate().normalize();
    this.tempRight.crossVectors(this.tempForward, WORLD_UP);
    if (this.tempRight.lengthSq() > 1e-6) {
      this.tempRight.normalize();
    } else {
      this.tempRight.set(1, 0, 0);
    }
    this.tempUpAxis.crossVectors(this.tempRight, this.tempForward).normalize();

    const truckMeters = this.truckNdcSmooth * halfW;
    this.tempTarget.addScaledVector(this.tempRight, truckMeters);

    this.tempCamPos.copy(this.tempTarget).add(this.tempOffset);

    // Subtle pointer parallax & idle breathing (disabled under prefers-reduced-motion)
    const parallaxX = motion * this.pointerSmooth.x * 0.055;
    const parallaxY = motion * this.pointerSmooth.y * 0.032;
    const breathX = motion * Math.cos(this.elapsed * 0.48) * 0.008;
    const breathY = motion * Math.sin(this.elapsed * 0.68) * 0.006;

    this.tempCamPos.addScaledVector(this.tempRight, parallaxX + breathX);
    this.tempCamPos.addScaledVector(this.tempUpAxis, parallaxY + breathY);

    // Final world-space safety clamp: keep non-POV kitchen camera strictly in front of backsplash & hood
    if (counterReveal > 0.08 && this.tempCamPos.z > cfg.kitchenGuards.maxCameraZ) {
      this.tempCamPos.z = cfg.kitchenGuards.maxCameraZ;
    }

    // Interactive Rover POV Mode (monotonic smoothstep easing + damped optical look, zero overshoot)
    const targetPov = this.roverPovEnabled
      ? 1 - THREE.MathUtils.smoothstep(explodeProgress, 0.08, 0.25)
      : 0;
    this.roverPovBlend = dampScalar(
      this.roverPovBlend,
      targetPov,
      CAMERA_DAMPING.povBlendLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );
    const povEase =
      this.roverPovBlend * this.roverPovBlend * (3 - 2 * this.roverPovBlend);
    const targetPovYaw =
      this.roverPovBlend > 1e-4
        ? THREE.MathUtils.clamp(this.userYaw, -0.55, 0.55) * 0.22
        : 0;
    const targetPovPitch =
      this.roverPovBlend > 1e-4
        ? THREE.MathUtils.clamp(this.userPitch, -0.35, 0.35) * 0.16
        : 0;
    this.povYawSmooth = dampScalar(
      this.povYawSmooth,
      targetPovYaw,
      CAMERA_DAMPING.orbitLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );
    this.povPitchSmooth = dampScalar(
      this.povPitchSmooth,
      targetPovPitch,
      CAMERA_DAMPING.orbitLambda,
      dt,
      CAMERA_DAMPING.settleEpsilon,
      this.reducedMotion,
    );

    if (povEase > 1e-4) {
      this.robot.root.updateMatrixWorld(true);
      this.tempPovPos.set(0, 0.262, 0.048);
      this.robot.root.localToWorld(this.tempPovPos);

      this.tempPovLook.set(
        COOKTOP_WORLD_POS.x + this.povYawSmooth,
        0.105 + this.povPitchSmooth,
        COOKTOP_WORLD_POS.z,
      );

      this.tempCamPos.lerp(this.tempPovPos, povEase);
      this.tempTarget.lerp(this.tempPovLook, povEase);
    }

    // Architectural vertical lens shift (camera.setViewOffset) on portrait mobile mirrored from CHAPTER_FRAMING_CONFIG
    const desiredViewOffsetY =
      isPortraitMobile && povEase < 0.99
        ? Math.round(
            (portraitHeroW * cfg.portraitMobile.heroViewOffsetYRatio +
              effectiveActionW * cfg.portraitMobile.inActionViewOffsetYRatio +
              portraitBuildW *
                THREE.MathUtils.lerp(
                  cfg.portraitMobile.howBuiltAssembledViewOffsetYRatio,
                  cfg.portraitMobile.howBuiltExplodedViewOffsetYRatio,
                  explodeProgress,
                ) +
              whatIsW * nonActionW * cfg.portraitMobile.whatIsPyroViewOffsetYRatio +
              portraitWhyW * cfg.portraitMobile.whyPyroViewOffsetYRatio) *
              vh *
              (1 - povEase),
          )
        : 0;

    const desiredFov =
      this.baseFov +
      10 * povEase +
      2.5 * counterReveal * (1 - povEase) +
      this.scrollFovBreath;
    const fovChanged = Math.abs(desiredFov - this.camera.fov) > 1e-3;
    const viewOffsetChanged =
      desiredViewOffsetY !== this.prevViewOffsetY ||
      (desiredViewOffsetY !== 0 &&
        (vw !== this.prevViewOffsetW || vh !== this.prevViewOffsetH));

    if (fovChanged) {
      this.camera.fov = desiredFov;
    }
    if (viewOffsetChanged) {
      if (desiredViewOffsetY === 0) {
        this.camera.clearViewOffset();
      } else {
        this.camera.setViewOffset(vw, vh, 0, desiredViewOffsetY, vw, vh);
      }
      this.prevViewOffsetY = desiredViewOffsetY;
      this.prevViewOffsetW = vw;
      this.prevViewOffsetH = vh;
    } else if (fovChanged) {
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.tempCamPos);
    this.camera.lookAt(this.tempTarget);

    // If scroll, explode, framing truck, orbit, preset, FOV, or lens shift moved the camera
    // after Step 2 raycasting, force fresh raycasting next frame so hover never latches onto a stale hit
    const cameraRigMoved =
      Math.abs(this.scrollSmooth - this.prevFrameScrollSmooth) > 1e-4 ||
      Math.abs(explodeProgress - this.prevFrameExplode) > 1e-4 ||
      Math.abs(this.truckNdcSmooth - this.prevFrameTruck) > 1e-4 ||
      Math.abs(this.userYaw - this.prevFrameYaw) > 1e-4 ||
      Math.abs(this.userPitch - this.prevFramePitch) > 1e-4 ||
      presetChanged ||
      fovChanged ||
      viewOffsetChanged;
    if (cameraRigMoved) {
      this.pointerDirty = true;
    }
    this.prevFrameScrollSmooth = this.scrollSmooth;
    this.prevFrameExplode = explodeProgress;
    this.prevFrameTruck = this.truckNdcSmooth;
    this.prevFrameYaw = this.userYaw;
    this.prevFramePitch = this.userPitch;

    // Dark studio environment (nightMix = 0, counterMix = counterReveal),
    // enforcing pure #000000 studio return (alert = 0 & counterMix = 0) in Chapter 5 Why Pyro
    const targetAlert = inPureWhyStudio
      ? 0
      : this.manualStop ||
          (this.fireActive &&
            explodeProgress <= 0.05 &&
            (presetNeedsCounter ||
              (chapter !== "meet-pyro" &&
                (counterReveal > 0.2 || chapter === "in-action" || this.commandDrawerOpen))))
        ? 1
        : 0;
    this.alertLevelSmooth += (targetAlert - this.alertLevelSmooth) * (1 - Math.exp(-5 * dt));
    if (targetAlert === 0 && this.alertLevelSmooth < 0.002) {
      this.alertLevelSmooth = 0;
    } else if (targetAlert === 1 && this.alertLevelSmooth > 0.998) {
      this.alertLevelSmooth = 1;
    }
    const envAlert = inPureWhyStudio ? 0 : this.alertLevelSmooth;
    const rawEnvCounterMix = inPureWhyStudio ? 0 : counterReveal;
    // Never let env.update() trigger a synchronous buildKitchenPMREM() inside renderFrame()
    // during rapid programmatic scroll jumps; kick off yielded ensureKitchenEnvReadyAsync()
    // and hold envCounterMix below the 0.17 PMREM swap threshold until async bake completes.
    if (rawEnvCounterMix >= 0.15 && !this.kitchenEnvReady) {
      void this.ensureKitchenEnvReadyAsync();
    }
    const envCounterMix =
      !this.kitchenEnvReady && rawEnvCounterMix >= 0.17
        ? 0.16
        : rawEnvCounterMix;

    this.env.update(
      this.elapsed,
      introT,
      explodeProgress,
      this.pointerSmooth.x,
      this.pointerSmooth.y,
      envAlert,
      this.reducedMotion,
      this.robot.root.position.z,
      0,
      this.robot.root.rotation.y,
      envCounterMix,
    );

    // Compute post-smother induction cooling progress synchronized with panTempC (482°C active -> 68°C smothered)
    let inductionCoolProgress = 0;
    if (this.deployScrub !== null) {
      const scrubP = THREE.MathUtils.clamp(this.deployScrub, 0, 1);
      inductionCoolProgress =
        scrubP <= 0.54 ? 0 : easeInOutCubic((scrubP - 0.54) / 0.46);
    } else if (
      !this.fireActive &&
      activeFireIntensity <= 0.05 &&
      (this.blanketDeployed ||
        (this.deployActive && this.deployElapsed >= 1.24) ||
        this.scrollSmotherAge > 0)
    ) {
      if (this.reducedMotion && this.blanketDeployed) {
        inductionCoolProgress = 1;
      } else {
        const cooktopWithAge = this.fireCooktop as
          | (FireCooktopRig & { getPostSmotherAge?: () => number })
          | null;
        const postSmotherAge = Math.max(
          0,
          this.scrollSmotherAge,
          cooktopWithAge?.getPostSmotherAge?.() ??
            Math.max(0, this.deployElapsed - 1.24),
        );
        // Newton's-law exponential cooling aligned with fireEffect.ts, robotEyeCam.ts, and main.ts (482°C -> 68°C)
        const coolNorm = 1 - Math.exp(-postSmotherAge * POST_SMOTHER_COOLING_RATE);
        const settleNorm =
          1 - Math.exp(-POST_SMOTHER_COOLING_SETTLE_SEC * POST_SMOTHER_COOLING_RATE);
        inductionCoolProgress = THREE.MathUtils.clamp(
          coolNorm / settleNorm,
          0,
          1,
        );
      }
    }
    this.pendingInductionCooling = inductionCoolProgress;

    if (this.kitchenCounter && !this.isExportingGLB) {
      this.kitchenCounter.setRevealProgress(counterReveal);
      const kitchenCounterExt = this.kitchenCounter as KitchenCounterRig & {
        setRobotZ?: (robotZ: number) => void;
        setInductionCooling?: (coolProgress: number) => void;
      };
      kitchenCounterExt.setRobotZ?.(this.robot.root.position.z);
      if (Math.abs(inductionCoolProgress - this.prevSentInductionCooling) > 1e-4) {
        kitchenCounterExt.setInductionCooling?.(inductionCoolProgress);
        this.prevSentInductionCooling = inductionCoolProgress;
      }
      this.kitchenCounter.update(this.elapsed, activeFireIntensity);
    }

    // Architectural CAD dimension brackets & vertical explode axis guides
    if (this.explodedGuides && !this.isExportingGLB) {
      this.explodedGuides.update(
        explodeProgress,
        0,
        this.robot.root.position.z,
        this.robot.root.rotation.y,
        explodeRootLift,
      );
    }

    // Smart shadow-map throttling: rebake ONLY on actual shadow-caster motion or counter visibility transitions
    // (never on camera scroll/orbit/hover or idle 0.018 rad arm breath).
    // During introElapsed < introDuration, throttle intro rebakes to |deltaZ| > 0.004 or every 4th frame
    // instead of 60 Hz during Lighthouse TTI, then bake one crisp settled shadow as intro completes.
    const introActive = this.introElapsed < this.introDuration;
    const introJustSettled = !introActive && this.prevIntroActive;
    const introMotionTick =
      introActive &&
      (this.wasMobileViewport
        ? this.frameCount % 8 === 0
        : Math.abs(deltaZ) > 0.004 || this.frameCount % 4 === 0);
    const explodeMoving = Math.abs(explodeProgress - this.prevExplodeProgress) > 1e-4;
    const counterMoving = Math.abs(counterReveal - this.prevCounterReveal) > 1e-4;
    const counterVisibleNow = Boolean(this.kitchenCounter?.group.visible);
    const counterVisToggled = counterVisibleNow !== this.prevCounterVisible;
    const counterCrossedThreshold =
      (this.prevCounterReveal > 0 && counterReveal === 0) ||
      (this.prevCounterReveal === 0 && counterReveal > 0) ||
      (this.prevCounterReveal < 0.45 && counterReveal >= 0.45) ||
      (this.prevCounterReveal >= 0.45 && counterReveal < 0.45);
    const standoffMoving =
      !this.manualStop && Math.abs(this.standoffCmTarget - this.standoffCmSmooth) > 0.05;
    const mechMoving =
      this.deployActive ||
      this.deployScrub !== null ||
      Math.abs(targetScrollDeploy - this.scrollDeploySmooth) > 1e-4 ||
      (!introActive && Math.abs(deltaZ) > 1e-5) ||
      Math.abs(this.currentShoulderX - this.prevShadowShoulderX) > 0.025 ||
      Math.abs(this.currentBlanketPivotX - this.prevShadowBlanketPivotX) > 0.025 ||
      Math.abs(this.estopPressSmooth - this.prevShadowEstopPress) > 0.025;
    const headPanTick =
      !introActive &&
      this.frameCount % 10 === 0 &&
      (this.scanTimer > 0 ||
        Math.abs(this.currentHeadYaw - this.prevShadowHeadYaw) > 0.012 ||
        Math.abs(this.currentCameraTilt - this.prevShadowCameraTilt) > 0.012);

    if (this.frameCount === 1 || !this.shadowDepthPrecompileReady) {
      // Hold initial shadow-map bake until Frame 1 has painted and incremental hero
      // shadow-depth shader precompilation completes (prevents Frame 2 shader-compile stalls).
      this.renderer.shadowMap.needsUpdate = false;
      this.shadowsDirty = true;
    } else if (
      this.shadowsDirty ||
      introMotionTick ||
      introJustSettled ||
      explodeMoving ||
      counterMoving ||
      counterVisToggled ||
      counterCrossedThreshold ||
      standoffMoving ||
      mechMoving ||
      headPanTick
    ) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
      this.prevShadowHeadYaw = this.currentHeadYaw;
      this.prevShadowCameraTilt = this.currentCameraTilt;
      this.prevShadowShoulderX = this.currentShoulderX;
      this.prevShadowBlanketPivotX = this.currentBlanketPivotX;
      this.prevShadowEstopPress = this.estopPressSmooth;
    }
    this.prevIntroActive = introActive;
    this.prevExplodeProgress = explodeProgress;
    this.prevCounterReveal = counterReveal;
    this.prevCounterVisible = counterVisibleNow;

    // Skip Three.js updateMatrixWorld traversals across static hidden optional groups
    this.syncAllOptionalGroupMatrixAutoUpdate();

    // Direct native WebGL2 MSAA on dark studio stage
    this.renderer.render(this.scene, this.camera);

    // Live 3D Robot-Eye PiP pass:
    // - Continuous (~125 ms) ONLY when AI Vision Lens is open (this.aiVisionActive)
    // - Throttled to 1200 ms (or on-demand on zone/fire/deploy state change) when only #command-panel is open
    // - Suppressed while actively scrolling so gl.readPixels never stalls scroll smoothness
    if (counterReveal < 0.05) {
      this.mobileInitialEyeCaptured = false;
      this.mobileEyeSettleTimer = 0;
    }
    const isScrolling = Math.abs(this.scrollTarget - this.scrollSmooth) > 0.004;
    if (this.robotEye && explodeProgress <= 0.05 && !isScrolling) {
      if (this.aiVisionActive) {
        if (now - this.lastVisionEyeCaptureTime >= VISION_EYE_INTERVAL_MS) {
          this.lastVisionEyeCaptureTime = now;
          this.renderRobotEyePass(activeFireIntensity);
        }
      } else if (this.commandDrawerOpen) {
        if (!isPortraitMobile || this.mobileSheetExpanded) {
          if (now - this.lastPhoneEyeCaptureTime >= PHONE_EYE_INTERVAL_MS) {
            this.lastPhoneEyeCaptureTime = now;
            this.renderRobotEyePass(activeFireIntensity, "rgb");
            if (!this.robotEyeReadPending && this.robotEyeCanvas) {
              this.notifyRobotEyeCaptured();
            }
          }
        } else if (
          !this.mobileInitialEyeCaptured &&
          counterReveal >= 0.95 &&
          this.mobileEyeSettleTimer <= 0 &&
          (this.manualStop ||
            Math.abs(this.standoffCmTarget - this.standoffCmSmooth) < 0.25)
        ) {
          this.lastPhoneEyeCaptureTime = now;
          this.renderRobotEyePass(activeFireIntensity, "rgb", true);
          if (!this.robotEyeReadPending && this.robotEyeCanvas) {
            this.mobileInitialEyeCaptured = true;
            this.notifyRobotEyeCaptured();
          }
        }
      }
    }

    if (!this.readySignaled) {
      this.readySignaled = true;
      this.callbacks.onReady?.();
    }

    // -----------------------------------------------------------------------
    // 4. Project Hovered Component 3D Anchor to Screen Space (Zero-Alloc Telemetry)
    // -----------------------------------------------------------------------
    let anchorX = this.pointerPx.x;
    let anchorY = this.pointerPx.y;
    let visible = false;

    if (hoveredRig) {
      this.camera.updateMatrixWorld();
      this.resolveHoveredAnchorWorldPosition(hoveredRig, this.tempVec);
      this.tempVec.project(this.camera);
      const w = Math.max(this.container.clientWidth || window.innerWidth, 1);
      const h = Math.max(this.container.clientHeight || window.innerHeight, 1);
      const rawX = (this.tempVec.x * 0.5 + 0.5) * w;
      const rawY = (-this.tempVec.y * 0.5 + 0.5) * h;
      const padX = Math.min(12, w * 0.1);
      const padY = Math.min(12, h * 0.1);
      const inFrontOfCamera =
        this.tempVec.z >= -1 &&
        this.tempVec.z <= 1 &&
        Number.isFinite(rawX) &&
        Number.isFinite(rawY);
      if (inFrontOfCamera) {
        anchorX = THREE.MathUtils.clamp(rawX, padX, Math.max(padX, w - padX));
        anchorY = THREE.MathUtils.clamp(rawY, padY, Math.max(padY, h - padY));
        visible = true;
      } else {
        anchorX = THREE.MathUtils.clamp(this.pointerPx.x, padX, Math.max(padX, w - padX));
        anchorY = THREE.MathUtils.clamp(this.pointerPx.y, padY, Math.max(padY, h - padY));
        visible = false;
      }
    }

    this.telemetryState.introProgress = introT;
    this.telemetryState.scrollProgress = this.scrollSmooth;
    this.telemetryState.explodeProgress = explodeProgress;
    this.telemetryState.chapter = chapter;
    this.telemetryState.buildStage = buildStage;
    this.telemetryState.counterReveal = counterReveal;
    this.telemetryState.scrollDeployProgress = this.scrollDeploySmooth;
    this.telemetryState.actionPhase = actionPhase;
    this.telemetryState.separatedCount = separatedCount;
    this.telemetryState.robotState = this.robotState;
    this.telemetryState.hovered.component = hoveredRig ? hoveredRig.meta : null;
    this.telemetryState.hovered.anchorX = anchorX;
    this.telemetryState.hovered.anchorY = anchorY;
    this.telemetryState.hovered.visible = visible;

    this.callbacks.onFrame(this.telemetryState);

    // -----------------------------------------------------------------------
    // 5. 2-Second Stillness Settle in Hero / Studio Views (Section 2.6)
    //    Drops to demand-only rendering until pointer, scroll, resize, or animation wakes it.
    // -----------------------------------------------------------------------
    const inCalmStudioView =
      (chapter === "meet-pyro" ||
        chapter === "what-is-pyro" ||
        chapter === "why-pyro" ||
        (chapter === "how-built" &&
          explodeProgress <= 0.001 &&
          !effectiveSignalFlow)) &&
      !this.inFireStage &&
      counterReveal <= 0.001 &&
      activeFireIntensity <= 0.001 &&
      !this.aiVisionActive &&
      !this.commandDrawerOpen &&
      !this.deployActive &&
      this.deployScrub === null &&
      this.scanTimer <= 0 &&
      !this.manualStop &&
      !this.isDragging &&
      !this.isExportingGLB;

    const kinematicsSettled =
      introT >= 0.999 &&
      Math.abs(this.scrollTarget - this.scrollSmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(this.userYawTarget - this.userYaw) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(this.userPitchTarget - this.userPitch) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetExplode - this.explodeSmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetCounterReveal - this.counterRevealSmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetScrollDeploy - this.scrollDeploySmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetTruckNdc - this.truckNdcSmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(drawerTarget - this.drawerWeightSmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetPov - this.roverPovBlend) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetPovYaw - this.povYawSmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetPovPitch - this.povPitchSmooth) <= CAMERA_DAMPING.settleEpsilon &&
      Math.abs(targetAlert - this.alertLevelSmooth) <= 0.002 &&
      Math.abs(targetDataFlowDraw - this.dataFlowDrawProgress) <= 0.002 &&
      this.scrollFovBreath <= CAMERA_DAMPING.settleEpsilon &&
      !presetChanged &&
      !xrayStepping &&
      allHoverRigTargetsSettled &&
      Math.abs(deltaZ) <= 1e-6 &&
      Math.abs(this.currentShoulderX) <= 1e-3 &&
      this.shadowDepthPrecompileReady &&
      !this.shadowsDirty &&
      !this.pointerDirty;

    if (
      inCalmStudioView &&
      kinematicsSettled &&
      now - this.lastActivityMs >= IDLE_SETTLE_MS
    ) {
      this.isIdleSettled = true;
      if (!this.externalRenderLoop) {
        this.stopLoop();
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.cancelIdleWarmup();
    this.compiledMaterialUuids.clear();
    this.compiledOffscreenMaterialUuids.clear();
    this.compiledShaderKeys.clear();
    this.compiledOffscreenShaderKeys.clear();
    this.disposeShadowPrecompileResources();
    this.shadowDepthPrecompileReady = false;
    this.uploadedTextureUuids.clear();
    this.disposePrecompileOffscreenRT();
    this.hoveredAnchorObject = null;
    this.hoveredHitObject = null;
    this.suppressHoverUntilMove = false;
    this.dismissGuardUntilMs = 0;
    this.dismissGuardClientX = Number.NaN;
    this.dismissGuardClientY = Number.NaN;
    this.parallelCompileExt = undefined;
    this.precompileUrgent = false;
    this.mobileLazyDeferredForInteraction = false;
    this.touchDragGesture = "undecided";
    this.userOrbitDirtyEligible = false;
    this.overlayBuildGeneration++;
    this.secondaryBuildGeneration++;
    this.sensorOverlayPromise = null;
    this.explodedGuidesPromise = null;
    this.wiringHarnessStaticPromise = null;
    this.wiringHarnessExplodedPromise = null;
    this.wiringHarnessStaticLoaded = false;
    this.wiringHarnessExplodedLoaded = false;
    this.wiringHarnessParent = null;
    this.explodedSignalParent = null;
    this.fireCooktopPromise = null;
    this.kitchenCounterPromise = null;
    this.robotEyePromise = null;
    this.kitchenEnvReady = false;
    this.kitchenEnvPromise = null;
    this.initialPrebakedStudioTex = null;
    this.initialPrebakedStudioPromise = null;
    this.studioEnvReady = false;
    this.lastStudioEnvHeight = 0;
    this.overlayBuildPromise = null;
    this.secondaryBuildPromise = null;
    this.wakeIdleDelayResolvers();
    this.robotEyeReadPending = false;
    this.isDragging = false;
    this.container.classList.remove("is-dragging");
    this.stopLoop();
    this.cleanupEvents();
    this.cleanupEvents = () => {};

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    this.robotEye?.dispose();
    this.robotEye = null;
    this.robotEyeCanvas = null;
    this.robotEyeFrame = null;

    if (this.explodedGuides) {
      this.explodedGuides.group.removeFromParent();
      this.explodedGuides.dispose();
      this.explodedGuides = null;
    }

    this.ultrasonicConePivot?.removeFromParent();
    this.ultrasonicConePivot = null;
    this.ultrasonicFloorArcPivot = null;
    this.cameraFrustumGroup?.removeFromParent();
    this.cameraFrustumGroup = null;
    this.trajectoryGroup = null;
    this.sensorOverlay?.dispose();
    this.sensorOverlay = null;

    this.disposeWiringHarnessFadeMaterials();
    this.robot?.dispose();
    this.robot = null;
    this.wheelPivotEntries = [];
    this.motorGroupEntries = [];
    this.standoffMeshEntries = [];
    this.stowedStrapPivots = [];

    if (this.kitchenCounter) {
      this.kitchenCounter.group.removeFromParent();
      this.kitchenCounter.dispose();
      this.kitchenCounter = null;
    }

    this.fireCooktop?.dispose();
    this.fireCooktop = null;

    this.env?.dispose();
    this.env = null;

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
  }
}