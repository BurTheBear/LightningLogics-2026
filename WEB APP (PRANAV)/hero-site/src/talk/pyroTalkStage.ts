import * as THREE from "three";
import { COMPONENT_BY_ID, type RobotComponentMeta } from "../data/components";
import {
  ARM_SHOULDER_Y,
  ARM_SHOULDER_Z,
  buildFreenovePyroBotAsync,
  type BuiltFreenoveRobot,
} from "../scene/buildRobot";
import {
  createStudioEnvironment,
  type StudioEnvironment,
} from "../scene/environment";
import type { UnoMatrixMode } from "../scene/materials";
import {
  getCachedPrebakedIbl,
  prefetchPrebakedIbl,
} from "../scene/prebakedIbl";

export type PyroTalkMood =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "alert"
  | "arm-demo";

export interface PyroTalkStageController {
  mount: (container: HTMLElement) => Promise<void>;
  setMood: (mood: PyroTalkMood) => void;
  focusPart: (partId: string | null) => void;
  dispose: () => void;
}

const DESKTOP_BREAKPOINT_PX = 900;
const DESKTOP_MAX_DPR = 1.5;
const MOBILE_MAX_DPR = 1.35;
const MAX_DT_SEC = 0.05;
const MIN_FRAME_MS = 22;

// Graceful slow 180° straight CNC arm preview cycle (0 -> 1.15 rad -> poised hold -> 0)
const ARM_DEMO_PEAK_RAD = 1.15;
const ARM_DEMO_REDUCED_RAD = 0.72;
const ARM_DEMO_RISE_SEC = 2.1;
const ARM_DEMO_HOLD_END_SEC = 3.25;
const ARM_DEMO_RETURN_END_SEC = 5.35;
const ARM_DEMO_CYCLE_SEC = 6.2;

// Subtle desktop pointer parallax limits (radians)
const PARALLAX_YAW_MAX_RAD = 0.06;
const PARALLAX_PITCH_MAX_RAD = 0.03;

const PART_ID_ALIASES: Readonly<Record<string, string>> = {
  arm: "blanket-arm",
  "180-arm": "blanket-arm",
  "cnc-arm": "blanket-arm",
  blanket: "fire-blanket",
  "fire-blanket": "fire-blanket",
  uno: "arduino-uno-q",
  "uno-q": "arduino-uno-q",
  compute: "arduino-uno-q",
  camera: "ai-camera",
  vision: "ai-camera",
  ultrasonic: "ultrasonic-head",
  head: "ultrasonic-head",
  sonar: "ultrasonic-head",
  estop: "manual-stop",
  "e-stop": "manual-stop",
  stop: "manual-stop",
  "upper-deck": "upper-deck",
  deck: "upper-deck",
  shield: "freenove-shield",
  standoffs: "brass-standoffs",
  brass: "brass-standoffs",
  battery: "battery-pack",
  "lower-deck": "lower-deck",
  motors: "tt-motors",
  wheels: "rubber-wheels",
  leds: "led-and-ir",
  rgb: "led-and-ir",
  ir: "led-and-ir",
};

function resolveComponentMeta(partId: string | null): RobotComponentMeta | null {
  if (!partId) return null;
  const trimmed = partId.trim().toLowerCase();
  if (!trimmed) return null;
  const canonical = PART_ID_ALIASES[trimmed] ?? trimmed;
  return COMPONENT_BY_ID.get(canonical) ?? null;
}

function easeInOutCubic(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function sampleArmDemoAngle(elapsedSec: number): number {
  const phase = ((elapsedSec % ARM_DEMO_CYCLE_SEC) + ARM_DEMO_CYCLE_SEC) % ARM_DEMO_CYCLE_SEC;
  if (phase < ARM_DEMO_RISE_SEC) {
    return ARM_DEMO_PEAK_RAD * easeInOutCubic(phase / ARM_DEMO_RISE_SEC);
  }
  if (phase < ARM_DEMO_HOLD_END_SEC) {
    return ARM_DEMO_PEAK_RAD;
  }
  if (phase < ARM_DEMO_RETURN_END_SEC) {
    const t = (phase - ARM_DEMO_HOLD_END_SEC) / (ARM_DEMO_RETURN_END_SEC - ARM_DEMO_HOLD_END_SEC);
    return ARM_DEMO_PEAK_RAD * (1 - easeInOutCubic(t));
  }
  return 0;
}

function dampAlpha(lambda: number, dt: number): number {
  return 1 - Math.exp(-lambda * Math.min(Math.max(dt, 0), MAX_DT_SEC));
}

export function createPyroTalkStage(): PyroTalkStageController {
  let mounted = false;
  let disposed = false;
  let contextLost = false;

  let containerEl: HTMLElement | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let env: StudioEnvironment | null = null;
  let robot: BuiltFreenoveRobot | null = null;
  let resizeObserver: ResizeObserver | null = null;

  let rafId = 0;
  let lastFrameMs = 0;
  let lastRenderedMs = -Infinity;
  let elapsed = 0;
  let introElapsed = 0;
  let armDemoElapsed = 0;

  let viewportWidth = 1280;
  let viewportHeight = 800;
  let isMobileViewport = false;
  let reducedMotion = false;
  let motionMediaQuery: MediaQueryList | null = null;

  let currentMood: PyroTalkMood = "idle";
  let focusedPartId: string | null = null;
  let focusedMeta: RobotComponentMeta | null = null;

  // Damped camera & pointer state
  let pointerTargetX = 0;
  let pointerTargetY = 0;
  let pointerX = 0;
  let pointerY = 0;

  let currentRootYaw = 0;
  let currentHeadYaw = 0;
  let currentCamTilt = 0.025;
  let currentShoulderX = 0;
  let currentAlertLevel = 0;
  let focusWeight = 0;

  // Captured initial robot rig baselines for exact 1-to-1 straight-arm polar FK
  const armShoulderOrigin = new THREE.Vector3(0, ARM_SHOULDER_Y, ARM_SHOULDER_Z);
  const blanketPivotBasePos = new THREE.Vector3();
  let blanketPivotBaseRotX = 1.24;
  let wristBaseX = 0;
  let upperJawBaseX = 0;
  let lowerJawBaseX = 0;
  const specialLedMats = new Set<THREE.Material>();

  // Pre-allocated scratch math objects (zero per-frame allocations)
  const desiredCamPos = new THREE.Vector3(-0.86, 0.295, 1.0);
  const currentCamPos = new THREE.Vector3(-0.96, 0.34, 1.14);
  const desiredTarget = new THREE.Vector3(0.16, 0.168, 0.09);
  const currentTarget = new THREE.Vector3(0.16, 0.168, 0.09);
  const baseTarget = new THREE.Vector3();
  const focusTarget = new THREE.Vector3();
  const camOffset = new THREE.Vector3();
  const camSpherical = new THREE.Spherical();
  const accentTargetPos = new THREE.Vector3(0.55, 0.42, -0.35);

  const colorTmp = new THREE.Color();
  const colorAccentTarget = new THREE.Color("#c8e3ff");
  const colorNavy = new THREE.Color("#1d4ed8");
  const colorCyan = new THREE.Color("#38bdf8");
  const colorWarmAmber = new THREE.Color("#ffb870");
  const colorEmeraldDeep = new THREE.Color("#059669");
  const colorEmeraldBright = new THREE.Color("#34d399");
  const colorFlameAlert = new THREE.Color("#ff6a1a");
  const colorAmberAlert = new THREE.Color("#ffb020");
  const colorGoldRim = new THREE.Color("#ffcf96");
  const colorCoolStudio = new THREE.Color("#c8e3ff");
  const colorFocusSheen = new THREE.Color("#88c4ff");

  const readReducedMotion = (): boolean => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  };

  const stopLoop = () => {
    if (rafId !== 0 && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
    }
    rafId = 0;
  };

  const computeDesiredCameraPose = (outPos: THREE.Vector3, outTarget: THREE.Vector3) => {
    const aspect = Math.max(viewportWidth / Math.max(viewportHeight, 1), 0.45);
    const mobile = isMobileViewport;

    if (mobile) {
      // Center PyroBot cleanly in the upper viewport above mobile controls
      const portraitZoom = aspect < 0.85 ? THREE.MathUtils.clamp(0.92 / aspect, 1.0, 1.38) : 1.0;
      baseTarget.set(0.0, 0.068, 0.025);
      camOffset.set(-0.78 * portraitZoom, 0.285 * portraitZoom, 1.06 * portraitZoom);
    } else {
      // Offset lookAt rightward so PyroBot sits heroically in the left-center 55% of viewport
      const aspectShift = THREE.MathUtils.clamp(aspect / 1.65, 0.86, 1.12);
      const wideZoom = aspect < 1.35 ? THREE.MathUtils.clamp(1.35 / aspect, 1.0, 1.16) : 1.0;
      baseTarget.set(0.16 * aspectShift, 0.168, 0.105 * aspectShift);
      camOffset.set(-0.86 * wideZoom, 0.132 * wideZoom, 0.90 * wideZoom);
    }

    // Subtle profile pullback & headroom lift during arm-demo so the full 180° arc frames cleanly
    if (currentMood === "arm-demo") {
      baseTarget.y += 0.042;
      camOffset.multiplyScalar(1.12);
    }

    outTarget.copy(baseTarget);

    if (focusedMeta && focusWeight > 0.001) {
      const [ax, ay, az] = focusedMeta.anchorLocal;
      if (mobile) {
        focusTarget.set(ax * 0.65, ay - 0.045, az * 0.65);
      } else {
        const aspectShift = THREE.MathUtils.clamp(aspect / 1.65, 0.86, 1.12);
        focusTarget.set(
          ax * 0.55 + 0.125 * aspectShift,
          THREE.MathUtils.lerp(0.168, ay, 0.72),
          az * 0.55 + 0.075 * aspectShift,
        );
      }
      outTarget.lerp(focusTarget, focusWeight);

      const [focusYaw, focusPitch] = focusedMeta.focusAngles;
      camSpherical.setFromVector3(camOffset);
      camSpherical.theta += focusYaw * 0.52 * focusWeight;
      camSpherical.phi = THREE.MathUtils.clamp(
        camSpherical.phi + focusPitch * 0.42 * focusWeight,
        0.58,
        1.42,
      );
      camSpherical.radius *= THREE.MathUtils.lerp(1.0, 0.78, focusWeight);
      camOffset.setFromSpherical(camSpherical);
    }

    // Damped pointer parallax on desktop (strictly disabled on mobile & reduced-motion)
    if (!mobile && !reducedMotion) {
      camSpherical.setFromVector3(camOffset);
      camSpherical.theta += -pointerX * PARALLAX_YAW_MAX_RAD;
      camSpherical.phi = THREE.MathUtils.clamp(
        camSpherical.phi + pointerY * PARALLAX_PITCH_MAX_RAD,
        0.62,
        1.42,
      );
      camOffset.setFromSpherical(camSpherical);
    }

    outPos.copy(outTarget).add(camOffset);
  };

  const applyResize = () => {
    if (!containerEl || !renderer || !camera || disposed) return;
    const rect = containerEl.getBoundingClientRect();
    const nextW = Math.max(Math.round(rect.width || containerEl.clientWidth || window.innerWidth || 1280), 1);
    const nextH = Math.max(Math.round(rect.height || containerEl.clientHeight || window.innerHeight || 720), 1);
    const nextMobile = nextW <= DESKTOP_BREAKPOINT_PX;
    const maxDpr = nextMobile ? MOBILE_MAX_DPR : DESKTOP_MAX_DPR;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    viewportWidth = nextW;
    viewportHeight = nextH;
    isMobileViewport = nextMobile;

    renderer.setPixelRatio(dpr);
    renderer.setSize(nextW, nextH, false);

    camera.aspect = nextW / nextH;
    camera.fov = nextMobile ? (camera.aspect < 0.72 ? 41.5 : 38.5) : 33.5;
    camera.updateProjectionMatrix();

    if (env) {
      env.setViewportMobile(nextMobile);
      env.resize?.(nextW, nextH, dpr);
    }
  };

  const updateMoodLightingAndLeds = (dt: number) => {
    if (!robot || !env) return;

    const motion = reducedMotion ? 0 : 1;
    let targetAlert = 0;
    let accentIntensity = 0.06;
    let matrixMode: UnoMatrixMode = "patrol";
    let matrixTime = elapsed;
    let unoMatrixIntensity = 1.55;
    let unoStatusIntensity = 1.25;
    let camLedIntensity = 0.35;

    switch (currentMood) {
      case "idle": {
        targetAlert = 0;
        colorAccentTarget.copy(colorCoolStudio);
        accentIntensity = 0.06;
        accentTargetPos.set(0.55, 0.44, -0.42);
        matrixMode = "patrol";
        matrixTime = elapsed;
        const beat = motion
          ? Math.pow(0.5 + 0.5 * Math.sin(elapsed * 2.4), 2)
          : 0.5;
        unoStatusIntensity = 0.85 + beat * 1.15;
        unoMatrixIntensity = 1.48 + (motion ? 0.25 * Math.sin(elapsed * 1.8) : 0);
        camLedIntensity = 0.28 + (motion ? 0.14 * (0.5 + 0.5 * Math.sin(elapsed * 1.4)) : 0.08);
        break;
      }
      case "listening": {
        targetAlert = 0.06;
        colorAccentTarget.copy(colorWarmAmber);
        accentIntensity = 0.5 + (motion ? 0.12 * Math.sin(elapsed * 2.4) : 0);
        accentTargetPos.set(0.58, 0.42, -0.45);
        matrixMode = "patrol";
        matrixTime = elapsed * 1.35;
        unoStatusIntensity = 1.35 + (motion ? 0.75 * (0.5 + 0.5 * Math.sin(elapsed * 3.1)) : 0.35);
        unoMatrixIntensity = 1.72 + (motion ? 0.24 * Math.sin(elapsed * 2.6) : 0);
        camLedIntensity = 0.85 + (motion ? 0.45 * (0.5 + 0.5 * Math.sin(elapsed * 3.6)) : 0.25);
        break;
      }
      case "thinking": {
        targetAlert = 0;
        colorAccentTarget.copy(colorCyan);
        accentIntensity = 0.32 + (motion ? 0.16 * (0.5 + 0.5 * Math.sin(elapsed * 3.8)) : 0.06);
        accentTargetPos.set(-0.42, 0.44, 0.38);
        matrixMode = "patrol";
        matrixTime = elapsed * 2.25;
        unoStatusIntensity = 1.25 + (motion ? 1.15 * (0.5 + 0.5 * Math.sin(elapsed * 5.2)) : 0.5);
        unoMatrixIntensity =
          1.68 +
          (motion
            ? 0.42 * Math.sin(elapsed * 4.4) + 0.18 * Math.sin(elapsed * 9.2 + 0.6)
            : 0.2);
        camLedIntensity = 0.65 + (motion ? 0.85 * (0.5 + 0.5 * Math.sin(elapsed * 6.4)) : 0.35);
        break;
      }
      case "speaking": {
        targetAlert = 0;
        colorAccentTarget.copy(colorEmeraldBright);
        accentIntensity = 0.36 + (motion ? 0.12 * (0.5 + 0.5 * Math.sin(elapsed * 2.8)) : 0.05);
        accentTargetPos.set(0.48, 0.38, 0.34);
        matrixMode = "extinguished";
        matrixTime = elapsed * 1.1;
        unoStatusIntensity = 1.45 + (motion ? 0.65 * (0.5 + 0.5 * Math.sin(elapsed * 3.0)) : 0.3);
        unoMatrixIntensity = 1.88 + (motion ? 0.2 * Math.sin(elapsed * 2.8) : 0.08);
        camLedIntensity = 0.42;
        break;
      }
      case "alert": {
        const pulse = motion ? 0.5 + 0.5 * Math.sin(elapsed * 7.2) : 0.8;
        targetAlert = 0.72 + pulse * 0.28;
        colorAccentTarget.copy(colorFlameAlert);
        accentIntensity = 1.05 + pulse * 0.85;
        accentTargetPos.set(0.52, 0.34, 0.42);
        matrixMode = "alert";
        matrixTime = elapsed * 1.45;
        unoStatusIntensity = 1.4 + pulse * 1.35;
        unoMatrixIntensity = 1.45 + pulse * 0.75;
        camLedIntensity = 1.25 + pulse * 0.9;
        break;
      }
      case "arm-demo": {
        targetAlert = 0.12;
        colorAccentTarget.copy(colorGoldRim);
        accentIntensity = 0.54 + (motion ? 0.1 * Math.sin(elapsed * 2.0) : 0);
        accentTargetPos.set(0.56, 0.5, -0.32);
        matrixMode = "patrol";
        matrixTime = elapsed * 1.4;
        unoStatusIntensity = 1.35 + (motion ? 0.7 * (0.5 + 0.5 * Math.sin(elapsed * 3.2)) : 0.35);
        unoMatrixIntensity = 1.65 + (motion ? 0.22 * Math.sin(elapsed * 2.4) : 0.1);
        camLedIntensity = 0.75;
        break;
      }
    }

    const lightDamp = dampAlpha(6.5, dt);
    currentAlertLevel += (targetAlert - currentAlertLevel) * lightDamp;

    if (env.flameLightSlot) {
      env.flameLightSlot.distance = 1.55;
      env.flameLightSlot.color.lerp(colorAccentTarget, lightDamp);
      env.flameLightSlot.intensity += (accentIntensity - env.flameLightSlot.intensity) * lightDamp;
      env.flameLightSlot.position.lerp(accentTargetPos, lightDamp);
    }

    // Update Arduino UNO Q dynamic LED matrix & heartbeat status LED
    robot.updateUnoMatrix(matrixMode, matrixTime);
    if (robot.unoStatusLed) {
      robot.unoStatusLed.emissiveIntensity = unoStatusIntensity;
    }
    if (robot.unoLedMatrixMat) {
      robot.unoLedMatrixMat.emissiveIntensity = unoMatrixIntensity;
    }
    if (robot.materials.cameraLedAmber) {
      robot.materials.cameraLedAmber.emissiveIntensity = camLedIntensity;
    }

    // Update front 8-LED WS2812B RGB status bar to mirror Pyro's live mood
    const leds = robot.rgbLedMats;
    const count = leds.length;
    for (let i = 0; i < count; i++) {
      const mat = leds[i];
      const norm = count > 1 ? i / (count - 1) : 0.5;

      if (currentMood === "alert") {
        const sweep = motion ? 0.5 + 0.5 * Math.sin(elapsed * 8.4 - norm * Math.PI * 1.8) : 0.85;
        colorTmp.copy(colorFlameAlert).lerp(colorAmberAlert, sweep * 0.45);
        mat.color.copy(colorTmp);
        mat.emissive.copy(colorTmp);
        mat.emissiveIntensity = 1.25 + sweep * 1.75;
      } else if (currentMood === "speaking") {
        const wave = motion ? 0.5 + 0.5 * Math.sin(elapsed * 3.2 - norm * Math.PI * 1.4) : 0.65;
        colorTmp.copy(colorEmeraldDeep).lerp(colorEmeraldBright, 0.35 + wave * 0.65);
        mat.color.copy(colorTmp);
        mat.emissive.copy(colorTmp);
        mat.emissiveIntensity = 0.95 + wave * 1.25;
      } else if (currentMood === "thinking") {
        const scannerPos = motion ? 0.5 + 0.5 * Math.sin(elapsed * 4.2) : 0.5;
        const glow = Math.exp(-Math.pow((norm - scannerPos) * 4.2, 2));
        colorTmp.copy(colorNavy).lerp(colorCyan, 0.25 + glow * 0.75);
        mat.color.copy(colorTmp);
        mat.emissive.copy(colorTmp);
        mat.emissiveIntensity = 0.55 + glow * 2.15;
      } else if (currentMood === "listening") {
        const breathe = motion ? 0.5 + 0.5 * Math.sin(elapsed * 2.8 - Math.abs(norm - 0.5) * 3.2) : 0.7;
        colorTmp.copy(colorCyan).lerp(colorWarmAmber, 0.35 + breathe * 0.45);
        mat.color.copy(colorTmp);
        mat.emissive.copy(colorTmp);
        mat.emissiveIntensity = 0.85 + breathe * 1.25;
      } else if (currentMood === "arm-demo") {
        const wave = motion ? 0.5 + 0.5 * Math.sin(elapsed * 3.0 - norm * Math.PI * 1.5) : 0.65;
        colorTmp.copy(colorWarmAmber).lerp(colorGoldRim, wave);
        mat.color.copy(colorTmp);
        mat.emissive.copy(colorTmp);
        mat.emissiveIntensity = 0.9 + wave * 1.1;
      } else {
        // Serene idle cyan / deep-navy studio patrol wave
        const wave = motion ? 0.5 + 0.5 * Math.sin(elapsed * 2.0 - norm * Math.PI * 1.35) : 0.5;
        colorTmp.copy(colorNavy).lerp(colorCyan, 0.3 + wave * 0.7);
        mat.color.copy(colorTmp);
        mat.emissive.copy(colorTmp);
        mat.emissiveIntensity = 0.7 + wave * 1.05;
      }
    }
  };

  const updateComponentFocusHighlight = (dt: number) => {
    if (!robot) return;
    const rate = dampAlpha(7.5, dt);
    const targetFocusWeight = focusedMeta ? 1 : 0;
    focusWeight += (targetFocusWeight - focusWeight) * rate;
    if (Math.abs(targetFocusWeight - focusWeight) < 1e-4) {
      focusWeight = targetFocusWeight;
    }

    for (const rig of robot.components) {
      const isFocused = focusedPartId !== null && rig.meta.id === focusedPartId;
      const targetHover = isFocused ? 1 : 0;
      const prevHover = rig.hoverAmount;
      rig.hoverAmount += (targetHover - rig.hoverAmount) * rate;
      if (Math.abs(targetHover - rig.hoverAmount) < 1e-4) {
        rig.hoverAmount = targetHover;
      }
      if (Math.abs(rig.hoverAmount - prevHover) < 1e-5 && rig.hoverAmount === 0) {
        continue;
      }
      const mix = rig.hoverAmount * 0.34;
      for (const rec of rig.materials) {
        if (specialLedMats.has(rec.mat)) continue;
        rec.mat.emissive.copy(rec.baseEmissive).lerp(colorFocusSheen, mix);
        rec.mat.emissiveIntensity =
          rec.baseEmissiveIntensity + rig.hoverAmount * 0.24;
      }
    }
  };

  const updateRobotKinematics = (dt: number) => {
    if (!robot) return;
    const motion = reducedMotion ? 0 : 1;

    let targetRootYaw = 0;
    let targetHeadYaw = 0;
    let targetCamTilt = 0.025;
    let targetShoulderX = 0;

    switch (currentMood) {
      case "idle":
        targetRootYaw = motion ? Math.sin(elapsed * 0.42) * 0.14 : 0.04;
        targetHeadYaw = motion ? Math.sin(elapsed * 0.56 + 0.5) * 0.11 : 0;
        targetCamTilt = 0.025 + (motion ? Math.sin(elapsed * 0.48) * 0.018 : 0);
        targetShoulderX = 0;
        break;
      case "listening":
        targetRootYaw = -0.05 + (motion ? Math.sin(elapsed * 0.52) * 0.035 : 0);
        // Ultrasonic head & AI camera turn gently toward viewer camera on front-left
        targetHeadYaw = -0.44 + (motion ? Math.sin(elapsed * 1.1) * 0.045 : 0);
        targetCamTilt = -0.075 + (motion ? Math.sin(elapsed * 0.85) * 0.02 : 0);
        targetShoulderX = 0;
        break;
      case "thinking":
        targetRootYaw = motion ? Math.sin(elapsed * 0.35) * 0.07 : 0.02;
        targetHeadYaw = -0.1 + (motion ? Math.sin(elapsed * 2.1) * 0.15 : 0);
        targetCamTilt = 0.02 + (motion ? Math.sin(elapsed * 3.3 + 0.7) * 0.055 : 0);
        targetShoulderX = 0;
        break;
      case "speaking":
        targetRootYaw = -0.04 + (motion ? Math.sin(elapsed * 0.58) * 0.05 : 0);
        targetHeadYaw = -0.34 + (motion ? Math.sin(elapsed * 1.3) * 0.06 : 0);
        // Smooth confident nod on head/camera tilt
        targetCamTilt = -0.015 + (motion ? Math.sin(elapsed * 3.1) * 0.075 : 0);
        targetShoulderX = 0;
        break;
      case "alert":
        targetRootYaw = motion ? Math.sin(elapsed * 1.5) * 0.025 : 0;
        targetHeadYaw = motion ? Math.sin(elapsed * 3.6) * 0.045 : 0;
        targetCamTilt = 0.075;
        targetShoulderX = 0;
        break;
      case "arm-demo":
        armDemoElapsed += dt;
        targetRootYaw = 0.14 + (motion ? Math.sin(elapsed * 0.45) * 0.045 : 0);
        targetHeadYaw = -0.22;
        targetCamTilt = 0.04;
        targetShoulderX = reducedMotion
          ? ARM_DEMO_REDUCED_RAD
          : sampleArmDemoAngle(armDemoElapsed);
        break;
    }

    const yawDamp = dampAlpha(3.4, dt);
    const headDamp = dampAlpha(7.5, dt);
    const armDamp = dampAlpha(currentMood === "arm-demo" ? 5.2 : 4.2, dt);

    currentRootYaw += (targetRootYaw - currentRootYaw) * yawDamp;
    currentHeadYaw += (targetHeadYaw - currentHeadYaw) * headDamp;
    currentCamTilt += (targetCamTilt - currentCamTilt) * headDamp;
    currentShoulderX += (targetShoulderX - currentShoulderX) * armDamp;
    if (Math.abs(targetShoulderX - currentShoulderX) < 1e-4) {
      currentShoulderX = targetShoulderX;
    }

    robot.root.rotation.y = currentRootYaw;
    robot.headPanGroup.rotation.y = currentHeadYaw;
    robot.cameraTiltGroup.rotation.x = currentCamTilt;

    // Single rigid straight 180° CNC arm: lock legacy elbow/wrist/jaw sub-groups to base
    robot.armShoulderGroup.rotation.x = currentShoulderX;
    robot.armElbowGroup.rotation.x = 0;
    robot.wristGroup.rotation.x = wristBaseX;
    robot.upperJawGroup.rotation.x = upperJawBaseX;
    robot.lowerJawGroup.rotation.x = lowerJawBaseX;

    // Rigid single-pivot polar FK around (0, ARM_SHOULDER_Y, ARM_SHOULDER_Z) so the
    // attached pre-spread 14×14″ fiberglass blanket tracks armShoulderGroup 1-to-1
    if (
      robot.blanketPivotGroup &&
      robot.blanketPivotGroup.parent !== robot.armShoulderGroup &&
      robot.blanketPivotGroup.parent !== robot.armElbowGroup
    ) {
      const rY = blanketPivotBasePos.y - armShoulderOrigin.y;
      const rZ = blanketPivotBasePos.z - armShoulderOrigin.z;
      const cosS = Math.cos(currentShoulderX);
      const sinS = Math.sin(currentShoulderX);
      robot.blanketPivotGroup.position.set(
        blanketPivotBasePos.x,
        armShoulderOrigin.y + (rY * cosS - rZ * sinS),
        armShoulderOrigin.z + (rY * sinS + rZ * cosS),
      );
      robot.blanketPivotGroup.rotation.x = blanketPivotBaseRotX + currentShoulderX;
    }
  };

  const renderFrame = (nowMs: number) => {
    rafId = 0;
    if (disposed || contextLost || !renderer || !scene || !camera || !env || !robot) {
      return;
    }
    if (typeof document !== "undefined" && document.hidden) {
      return;
    }

    // Smooth GPU duty-cycle pacing (~45 FPS max, <= 70% GPU/CPU budget)
    if (lastRenderedMs > 0 && nowMs - lastRenderedMs < MIN_FRAME_MS) {
      rafId = requestAnimationFrame(renderFrame);
      return;
    }
    lastRenderedMs = nowMs;

    const rawDt = lastFrameMs > 0 ? (nowMs - lastFrameMs) * 0.001 : 1 / 45;
    lastFrameMs = nowMs;
    const dt = THREE.MathUtils.clamp(Number.isFinite(rawDt) ? rawDt : 1 / 60, 0, MAX_DT_SEC);

    elapsed += dt;
    introElapsed = Math.min(introElapsed + dt, 2.0);

    // Smooth pointer parallax damping
    const ptrDamp = dampAlpha(5.2, dt);
    const activeTargetX = !isMobileViewport && !reducedMotion ? pointerTargetX : 0;
    const activeTargetY = !isMobileViewport && !reducedMotion ? pointerTargetY : 0;
    pointerX += (activeTargetX - pointerX) * ptrDamp;
    pointerY += (activeTargetY - pointerY) * ptrDamp;

    updateComponentFocusHighlight(dt);
    updateRobotKinematics(dt);
    updateMoodLightingAndLeds(dt);

    computeDesiredCameraPose(desiredCamPos, desiredTarget);
    const camDamp = dampAlpha(reducedMotion ? 10 : 3.8, dt);
    currentCamPos.lerp(desiredCamPos, camDamp);
    currentTarget.lerp(desiredTarget, camDamp);

    camera.position.copy(currentCamPos);
    camera.lookAt(currentTarget);

    const introProgress = reducedMotion
      ? 1
      : THREE.MathUtils.smoothstep(introElapsed, 0, 1.35);

    env.update(
      elapsed,
      introProgress,
      0, // explodeProgress = 0 (assembled studio hero)
      pointerX,
      pointerY,
      currentAlertLevel,
      reducedMotion,
      0, // robotZ
      0, // nightMix
      currentRootYaw,
      0, // counterMix = 0 (pure studio backdrop & floor)
    );

    renderer.render(scene, camera);

    if (!disposed && !contextLost && !(typeof document !== "undefined" && document.hidden)) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  const startLoop = () => {
    if (
      disposed ||
      contextLost ||
      rafId !== 0 ||
      !renderer ||
      !scene ||
      !camera ||
      !env ||
      !robot
    ) {
      return;
    }
    if (typeof document !== "undefined" && document.hidden) {
      return;
    }
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(renderFrame);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (disposed || isMobileViewport || reducedMotion) return;
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    pointerTargetX = THREE.MathUtils.clamp((event.clientX / w) * 2 - 1, -1, 1);
    pointerTargetY = THREE.MathUtils.clamp((event.clientY / h) * 2 - 1, -1, 1);
  };

  const onPointerReset = () => {
    pointerTargetX = 0;
    pointerTargetY = 0;
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  };

  const onMotionPreferenceChange = (event: MediaQueryListEvent) => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      pointerTargetX = 0;
      pointerTargetY = 0;
    }
  };

  const onWindowResize = () => {
    applyResize();
  };

  const onContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    stopLoop();
  };

  const onContextRestored = () => {
    if (disposed) return;
    contextLost = false;
    applyResize();
    startLoop();
  };

  const mount = async (container: HTMLElement): Promise<void> => {
    if (disposed || mounted) return;
    mounted = true;
    containerEl = container;

    const initialRect = container.getBoundingClientRect();
    viewportWidth = Math.max(
      Math.round(initialRect.width || container.clientWidth || window.innerWidth || 1280),
      1,
    );
    viewportHeight = Math.max(
      Math.round(initialRect.height || container.clientHeight || window.innerHeight || 720),
      1,
    );
    isMobileViewport = viewportWidth <= DESKTOP_BREAKPOINT_PX;
    reducedMotion = readReducedMotion();

    // Kick off instant pre-baked Studio CubeUV IBL prefetch immediately alongside robot build
    const studioIblPromise = prefetchPrebakedIbl("studio", isMobileViewport).catch(() => null);

    let webglRenderer: THREE.WebGLRenderer;
    try {
      webglRenderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      mounted = false;
      return;
    }

    if (disposed) {
      webglRenderer.dispose();
      return;
    }

    webglRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    webglRenderer.toneMappingExposure = 1.08;
    webglRenderer.outputColorSpace = THREE.SRGBColorSpace;
    webglRenderer.shadowMap.enabled = true;
    webglRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    webglRenderer.setClearColor(0x040507, 1);

    const canvas = webglRenderer.domElement;
    canvas.id = "talk-3d-canvas";
    canvas.className = "talk-3d-canvas";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.setAttribute("aria-hidden", "true");

    canvas.addEventListener("webglcontextlost", onContextLost, false);
    canvas.addEventListener("webglcontextrestored", onContextRestored, false);

    container.appendChild(canvas);
    renderer = webglRenderer;

    const nextScene = new THREE.Scene();
    scene = nextScene;

    const nextCamera = new THREE.PerspectiveCamera(
      isMobileViewport ? 38.5 : 33.5,
      viewportWidth / Math.max(viewportHeight, 1),
      0.04,
      28,
    );
    // Opt into ShowroomBackdrop rendering inside createStudioEnvironment
    nextCamera.userData.showroomView = true;
    camera = nextCamera;

    applyResize();

    // Build PyroBot asynchronously in parallel with pre-baked Studio IBL decoding
    const maxAnisotropy = Math.min(webglRenderer.capabilities.getMaxAnisotropy(), 8);
    const [prebakedStudioTex, builtRobot] = await Promise.all([
      studioIblPromise,
      buildFreenovePyroBotAsync(maxAnisotropy, {
        deferWiringHarness: true,
        deferExplodedSignals: true,
      }),
    ]);

    if (disposed) {
      builtRobot.dispose();
      return;
    }

    // Studio environment internally mounts prebaked Studio IBL + three-point rig + ShowroomBackdrop
    const studioEnv = createStudioEnvironment(nextScene, webglRenderer, {
      prebakedStudioTex: prebakedStudioTex ?? getCachedPrebakedIbl("studio"),
      isMobile: isMobileViewport,
    });
    studioEnv.setCounterRevealed(0);
    studioEnv.setViewportMobile(isMobileViewport);
    studioEnv.resize?.(viewportWidth, viewportHeight, webglRenderer.getPixelRatio());
    env = studioEnv;

    robot = builtRobot;
    nextScene.add(builtRobot.root);

    // Record exact stowed rig baselines for zero-drift 1-to-1 blanket-arm polar FK
    armShoulderOrigin.copy(builtRobot.armShoulderGroup.position);
    blanketPivotBasePos.copy(builtRobot.blanketPivotGroup.position);
    blanketPivotBaseRotX = builtRobot.blanketPivotGroup.rotation.x;
    wristBaseX = builtRobot.wristGroup.rotation.x;
    upperJawBaseX = builtRobot.upperJawGroup.rotation.x;
    lowerJawBaseX = builtRobot.lowerJawGroup.rotation.x;

    specialLedMats.clear();
    if (builtRobot.unoStatusLed) specialLedMats.add(builtRobot.unoStatusLed);
    if (builtRobot.unoLedMatrixMat) specialLedMats.add(builtRobot.unoLedMatrixMat);
    if (builtRobot.materials.cameraLedAmber) specialLedMats.add(builtRobot.materials.cameraLedAmber);
    for (const ledMat of builtRobot.rgbLedMats) {
      specialLedMats.add(ledMat);
    }

    // Set graceful opening camera pose (gentle studio settle-in unless reduced-motion)
    computeDesiredCameraPose(desiredCamPos, desiredTarget);
    currentTarget.copy(desiredTarget);
    if (reducedMotion) {
      currentCamPos.copy(desiredCamPos);
      introElapsed = 2.0;
    } else {
      currentCamPos.copy(desiredCamPos).add(
        camOffset.copy(desiredCamPos).sub(desiredTarget).multiplyScalar(0.11),
      );
      currentCamPos.y += 0.035;
    }
    nextCamera.position.copy(currentCamPos);
    nextCamera.lookAt(currentTarget);

    // Attach observers & listeners
    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(() => {
        applyResize();
      });
      resizeObserver.observe(container);
    }
    window.addEventListener("resize", onWindowResize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointercancel", onPointerReset, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerReset, {
      passive: true,
    });
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (typeof window.matchMedia === "function") {
      motionMediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (typeof motionMediaQuery.addEventListener === "function") {
        motionMediaQuery.addEventListener("change", onMotionPreferenceChange);
      }
    }

    // Render frame 0 immediately if visible, then hand off to rAF loop
    if (!document.hidden) {
      renderFrame(performance.now());
    }
  };

  const setMood = (mood: PyroTalkMood) => {
    if (disposed) return;
    if (mood === "arm-demo" && currentMood !== "arm-demo") {
      armDemoElapsed = 0;
    }
    currentMood = mood;
  };

  const focusPart = (partId: string | null) => {
    if (disposed) return;
    const meta = resolveComponentMeta(partId);
    focusedMeta = meta;
    focusedPartId = meta ? meta.id : null;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    mounted = false;
    stopLoop();

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }

    if (typeof window !== "undefined") {
      window.removeEventListener("resize", onWindowResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointercancel", onPointerReset);
    }
    if (typeof document !== "undefined") {
      document.documentElement.removeEventListener("pointerleave", onPointerReset);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    if (motionMediaQuery && typeof motionMediaQuery.removeEventListener === "function") {
      motionMediaQuery.removeEventListener("change", onMotionPreferenceChange);
      motionMediaQuery = null;
    }

    if (robot) {
      if (scene) {
        scene.remove(robot.root);
      }
      robot.dispose();
      robot = null;
    }

    if (env) {
      env.dispose();
      env = null;
    }

    if (renderer) {
      const canvas = renderer.domElement;
      canvas.removeEventListener("webglcontextlost", onContextLost, false);
      canvas.removeEventListener("webglcontextrestored", onContextRestored, false);
      renderer.dispose();
      if (canvas.parentElement) {
        canvas.parentElement.removeChild(canvas);
      }
      renderer = null;
    }

    specialLedMats.clear();
    scene = null;
    camera = null;
    containerEl = null;
    focusedMeta = null;
    focusedPartId = null;
  };

  return {
    mount,
    setMood,
    focusPart,
    dispose,
  };
}
