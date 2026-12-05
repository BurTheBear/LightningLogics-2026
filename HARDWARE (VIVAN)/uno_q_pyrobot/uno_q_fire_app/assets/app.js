import { initBackdrop } from "./js/webgl-backdrop.js";
import { initRobotTwin } from "./js/three-pyrobot-twin.js";
import { initTacticalRadar } from "./js/three-radar-tactical.js";
import { initVisionHud } from "./js/webgl-vision-hud.js";
import { initMotionSystem } from "./js/motion-lenis-gsap.js";
import { initModelManager } from "./js/model-loader-ui.js";
import { initMovementController } from "./js/movement-control-ui.js";

const POLL_INTERVAL_MS = 120;
const STREAM_RETRY_MS = 1500;

const $ = (id) => document.getElementById(id);

function safeInit(name, fn) {
  try {
    return fn() || null;
  } catch (err) {
    console.warn(`[PyroBot] ${name} unavailable (running in graceful fallback):`, err);
    return null;
  }
}

function fanOutState(modules, state) {
  for (const [name, mod] of modules) {
    if (!mod) continue;
    try {
      if (typeof mod.update === "function") {
        mod.update(state);
      } else if (typeof mod.applyState === "function") {
        mod.applyState(state);
      } else if (typeof mod.setState === "function") {
        mod.setState(state);
      } else if (typeof mod.updateFromState === "function") {
        mod.updateFromState(state);
      }
    } catch (err) {
      console.warn(`[PyroBot] ${name} update failed:`, err);
    }
  }
}

function setBoardLinkStatus(online) {
  const pill = $("pill-board-link");
  if (!pill) return;
  pill.textContent = online ? "UNO Q Online" : "Reconnecting…";
  pill.classList.toggle("ok", online);
  pill.classList.toggle("offline", !online);
  pill.dataset.status = online ? "online" : "offline";
}

function updateFallbackVisionUi(state) {
  if (!state) return;
  const fpsEl = $("metric-fps");
  if (fpsEl) fpsEl.textContent = `${Number(state.fps || 0).toFixed(1)} FPS`;

  const msEl = $("metric-ms");
  if (msEl) {
    const fms = state.inference_ms ? state.inference_ms.fire : 0;
    const oms = state.inference_ms ? state.inference_ms.obstacle : 0;
    msEl.textContent = `Fire: ${fms} ms · Obs: ${oms} ms`;
  }

  const overlay = $("vision-status-overlay");
  if (overlay) {
    overlay.classList.toggle("hidden", (state.frame_count || 0) > 0);
  }
}

function updateFallbackMovementUi(state) {
  if (!state) return;
  const nav = state.navigation || {};
  const safety = state.safety || {};

  const heroAction = $("hero-action");
  if (heroAction) heroAction.textContent = nav.action || "WAITING";

  const heroDirection = $("hero-direction");
  if (heroDirection) {
    heroDirection.textContent = nav.direction_text || "Waiting for live frames…";
  }

  const heroStandoff = $("hero-standoff");
  if (heroStandoff) {
    heroStandoff.textContent =
      nav.standoff_cm != null ? `~${Math.round(nav.standoff_cm)} cm` : "—";
  }

  const heroFps = $("hero-fps");
  if (heroFps) {
    heroFps.textContent = `${Number(state.fps || 0).toFixed(1)} FPS`;
  }

  const heroModel = $("hero-model-name");
  if (heroModel) {
    heroModel.textContent = state.fire_model ? state.fire_model.name : "No Model";
  }

  const navAction = $("nav-action-code");
  if (navAction) navAction.textContent = nav.action || "WAITING";

  const navArrow = $("nav-arrow");
  if (navArrow) navArrow.textContent = nav.arrow || "•";

  const navText = $("nav-text");
  if (navText) navText.textContent = nav.direction_text || "Waiting for frames…";

  const twinBlanket = $("twin-blanket-readout");
  if (twinBlanket) {
    twinBlanket.textContent = safety.manual_stop
      ? "AEGIS-DRAG: Locked (E-STOP)"
      : "AEGIS-DRAG: Passive Blanket · Zero Arm Motors";
  }
}

function wireCameraPresets(twin) {
  const buttons = Array.from(document.querySelectorAll(".cam-preset-btn"));
  if (buttons.length === 0) return;

  for (const btn of buttons) {
    btn.addEventListener("click", () => {
      const preset = btn.dataset.preset || "hero";
      for (const other of buttons) {
        const active = other === btn;
        other.classList.toggle("active", active);
        other.setAttribute("aria-pressed", String(active));
      }
      if (twin && typeof twin.setCameraPreset === "function") {
        try {
          twin.setCameraPreset(preset);
        } catch (err) {
          console.warn("[PyroBot] Twin camera preset failed:", err);
        }
      }
    });
  }
}

function wireSectionNavigation(motion) {
  const buttons = Array.from(document.querySelectorAll("[data-scroll-target]"));
  for (const btn of buttons) {
    btn.addEventListener("click", () => {
      const selector = btn.getAttribute("data-scroll-target");
      if (!selector) return;
      if (motion && typeof motion.scrollToSection === "function") {
        try {
          motion.scrollToSection(selector);
          return;
        } catch (err) {
          console.warn("[PyroBot] Motion scroll fallback:", err);
        }
      }
      const target = document.querySelector(selector);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }
}

function wireFallbackMjpegRecovery() {
  const img = $("live-stream");
  const overlay = $("vision-status-overlay");
  if (!img) return;

  if (!img.getAttribute("src")) {
    img.src = `/api/stream.mjpg?t=${Date.now()}`;
  }

  let retryTimer = null;

  img.addEventListener("load", () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (overlay) overlay.classList.add("hidden");
  });

  img.addEventListener("error", () => {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      img.src = `/api/stream.mjpg?t=${Date.now()}`;
    }, STREAM_RETRY_MS);
  });
}

function boot() {
  let pollInFlight = false;
  let pollQueued = false;
  let pollNow = () => {};

  // 1. Initialize motion & non-WebGL operational controllers first so AI model
  //    loading, live webcam guidance, and hardware E-STOP always work 100%.
  const motion = safeInit("motion-lenis-gsap", () => initMotionSystem());

  const modelManager = safeInit("model-loader-ui", () =>
    initModelManager(document, {
      onStateRefresh: () => pollNow(),
    })
  );

  const movementController = safeInit("movement-control-ui", () =>
    initMovementController(document, {
      onStateRefresh: () => pollNow(),
      onAlertTransition: (level) => {
        if (motion && typeof motion.pulseAlert === "function") {
          try {
            motion.pulseAlert(level);
          } catch (err) {
            console.warn("[PyroBot] Alert pulse skipped:", err);
          }
        }
      },
    })
  );

  // 2. Initialize WebGL / Canvas / Three.js visual layers inside isolated try/catch blocks.
  const backdrop = safeInit("webgl-backdrop", () =>
    initBackdrop($("webgl-backdrop"))
  );

  const visionHud = safeInit("webgl-vision-hud", () =>
    initVisionHud({
      imgEl: $("live-stream"),
      canvasEl: $("vision-hud-canvas"),
      fpsEl: $("metric-fps"),
      msEl: $("metric-ms"),
      fireTagsEl: $("fire-tags"),
      obsTagsEl: $("obs-tags"),
      overlayEl: $("vision-status-overlay"),
      modeButtons: document.querySelectorAll(".hud-mode-btn"),
    })
  );

  const twin = safeInit("three-pyrobot-twin", () =>
    initRobotTwin($("three-twin-stage"))
  );

  const radar = safeInit("three-radar-tactical", () =>
    initTacticalRadar($("three-radar-stage"))
  );

  // 3. Wire topbar section scroll, 3D twin camera presets, and fallback MJPEG recovery.
  wireSectionNavigation(motion);
  wireCameraPresets(twin);
  if (!visionHud) {
    wireFallbackMjpegRecovery();
  }

  const modules = [
    ["movement-control-ui", movementController],
    ["model-loader-ui", modelManager],
    ["webgl-vision-hud", visionHud],
    ["three-pyrobot-twin", twin],
    ["three-radar-tactical", radar],
    ["webgl-backdrop", backdrop],
    ["motion-lenis-gsap", motion],
  ];

  // 4. Poll GET /api/status every 220ms with in-flight guard + queued immediate follow-up
  pollNow = async () => {
    if (pollInFlight) {
      pollQueued = true;
      return;
    }
    pollInFlight = true;
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) {
        setBoardLinkStatus(false);
        return;
      }
      const state = await res.json();
      if (!movementController) setBoardLinkStatus(true);
      if (!visionHud) updateFallbackVisionUi(state);
      if (!movementController) updateFallbackMovementUi(state);
      fanOutState(modules, state);
    } catch (_) {
      setBoardLinkStatus(false);
    } finally {
      pollInFlight = false;
      if (pollQueued) {
        pollQueued = false;
        pollNow();
      }
    }
  };

  pollNow();
  setInterval(pollNow, POLL_INTERVAL_MS);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}

