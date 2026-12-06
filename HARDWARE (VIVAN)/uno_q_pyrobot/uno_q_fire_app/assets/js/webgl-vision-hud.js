/**
 * PyroBot Live Webcam Optical Viewport HUD
 *
 * Precision optical overlay layered seamlessly over the Arduino UNO Q camera
 * feed (`#live-stream`), with ACK-paced zero-bufferbloat binary WebSocket
 * (`/ws/camera`) primary transport, automatic MJPEG (`/api/stream.mjpg`) and
 * `/api/snapshot.jpg` fallback, smoothly interpolated targeting reticles,
 * center ±14% deadband alignment corridor, top bearing compass tick tape,
 * and selectable `optical` / `thermal` / `raw` HUD modes.
 *
 * Export contract:
 *   initVisionHud({ imgEl, canvasEl, fpsEl, msEl, fireTagsEl, obsTagsEl, overlayEl, modeButtons })
 *     -> { update(state), setMode(mode), dispose() }
 */

const VALID_MODES = new Set(["optical", "thermal", "raw"]);
const DEFAULT_SRC_WIDTH = 1280;
const DEFAULT_SRC_HEIGHT = 720;
const CAMERA_HFOV_DEG = 70.42;
const CENTER_DEADBAND_NORM = 0.22; // matches python/main.py (±14% of dx_norm dead-straight fire pursuit band)
const COMPASS_SPAN_DEG = 35.0; // -35° ... 0° ... +35°

let activeStreamUrl = "/api/stream.mjpg";
let activeSnapshotUrl = "/api/snapshot.jpg";
const LOCAL_HD_BASE = "http://127.0.0.1:7001";

const COLORS = {
  fire: "#FC734D",
  fireBright: "#FFA184",
  fireRgb: "252, 115, 77",
  candle: "#2ECC71",
  candleBright: "#7DF5AE",
  candleRgb: "46, 204, 113",
  smoke: "#94A3B8",
  smokeBright: "#CBD5E1",
  smokeRgb: "148, 163, 184",
  person: "#F59E0B",
  personBright: "#FDE68A",
  personRgb: "245, 158, 11",
  obstacle: "#0297DE",
  obstacleBright: "#38BDF8",
  obstacleRgb: "2, 151, 222",
  estop: "#E5484D",
  estopRgb: "229, 72, 77",
  ink: "#EAF4FA",
  inkRgb: "234, 244, 250",
  obsidian: "#02070A",
};

const FONT_MONO =
  '"JetBrains Mono", "IBM Plex Mono", "SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function dampFactor(speed, dtSec, instant) {
  if (instant) return 1;
  return 1 - Math.exp(-speed * Math.max(0, dtSec));
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatObstacleName(label) {
  switch (label) {
    case "person":
      return "PERSON";
    case "furniture_obstacle":
      return "FURNITURE";
    case "kitchen_appliance":
      return "APPLIANCE";
    case "dynamic_pet":
      return "PET";
    default:
      return String(label || "OBSTACLE")
        .replaceAll("_", " ")
        .toUpperCase();
  }
}

function formatTagLabel(label) {
  switch (label) {
    case "dangerous_fire":
      return "Dangerous Fire";
    case "safe_candle_or_flame":
      return "Safe Candle";
    case "smoke":
      return "Smoke";
    case "person":
      return "Person";
    case "furniture_obstacle":
      return "Furniture";
    case "kitchen_appliance":
      return "Appliance";
    case "dynamic_pet":
      return "Pet";
    default:
      return String(label || "Unknown")
        .replaceAll("_", " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function computeIoU(a, b) {
  const ix1 = Math.max(a[0], b[0]);
  const iy1 = Math.max(a[1], b[1]);
  const ix2 = Math.min(a[2], b[2]);
  const iy2 = Math.min(a[3], b[3]);
  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
  const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
  return inter / (areaA + areaB - inter);
}

function normalizeModeButtons(modeButtons) {
  const entries = [];
  if (!modeButtons) return entries;

  const inferMode = (el) => {
    if (!el) return null;
    const raw =
      el.dataset?.hudMode ||
      el.dataset?.mode ||
      el.dataset?.visionMode ||
      el.getAttribute?.("data-hud-mode") ||
      el.getAttribute?.("data-mode") ||
      el.textContent ||
      "";
    const norm = String(raw).trim().toLowerCase();
    if (VALID_MODES.has(norm)) return norm;
    if (norm.includes("thermal")) return "thermal";
    if (norm.includes("raw")) return "raw";
    if (norm.includes("optical")) return "optical";
    return null;
  };

  if (
    typeof modeButtons[Symbol.iterator] === "function" &&
    !(modeButtons instanceof Element)
  ) {
    for (const el of modeButtons) {
      const m = inferMode(el);
      if (el && m) entries.push({ mode: m, el });
    }
  } else if (typeof modeButtons === "object") {
    for (const [key, el] of Object.entries(modeButtons)) {
      const m = VALID_MODES.has(key.toLowerCase())
        ? key.toLowerCase()
        : inferMode(el);
      if (el && m) entries.push({ mode: m, el });
    }
  }
  return entries;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCornerBrackets(ctx, x, y, w, h, armLen) {
  const len = Math.min(armLen, w * 0.42, h * 0.42);
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // Bottom-right
  ctx.moveTo(x + w, y + h - len);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - len, y + h);
  // Bottom-left
  ctx.moveTo(x + len, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - len);
  ctx.stroke();
}

export function initVisionHud({
  imgEl = null,
  canvasEl = null,
  fpsEl = null,
  msEl = null,
  fireTagsEl = null,
  obsTagsEl = null,
  overlayEl = null,
  modeButtons = null,
} = {}) {
  let disposed = false;
  let mode = "optical";
  let latestState = null;

  // Motion preference
  const motionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotion = Boolean(motionQuery?.matches);

  // Canvas & sizing state
  const ctx = canvasEl ? canvasEl.getContext("2d") : null;
  let canvasCssW = 0;
  let canvasCssH = 0;
  let dpr = 1;
  let rafId = null;
  let lastRafTs = 0;

  if (canvasEl) {
    canvasEl.style.pointerEvents = "none";
  }

  // Smoothly interpolated telemetry state
  let smoothBearing = 0;
  let targetBearing = 0;
  let trackSeq = 1;
  /** @type {Map<number, object>} */
  const tracks = new Map();

  // DOM diff caches to avoid redundant repaints
  let lastFireTagsKey = "";
  let lastObsTagsKey = "";
  let lastFpsText = "";
  let lastMsText = "";
  let overlayHidden = false;
  let overlayHideTimer = null;

  // Stream resilience state (WS camera primary + MJPEG & snapshot fallback)
  let transportMode = "ws"; // "ws" | "mjpeg" | "snapshot"
  let wsCamera = null;
  let wsReconnectTimer = null;
  let wsFailCount = 0;
  let wsStartedAt = performance.now();
  let lastWsFrameTs = performance.now();
  let wsDeliveredCurrentConn = false;
  let pendingBlob = null;
  let wsDecoding = false;
  let wsVideoCanvas = null;
  let wsVideoCtx = null;
  let wsVideoVisible = false;
  let pendingRevokeObjectUrl = null;
  let mjpegErrorCount = 0;
  let mjpegReconnectTimer = null;
  let mjpegConnectedAt = 0;
  let mjpegStartedAt = performance.now();
  let lastSeenFrameCount = 0;
  let lastFrameCountAdvanceTs = 0;
  let snapshotTimer = null;
  let snapshotController = null;
  let activeObjectUrl = null;
  let mjpegRecoveryTimer = null;
  let mjpegProbeImg = null;
  let stallCheckInterval = null;

  // Normalized mode buttons
  const boundModeButtons = normalizeModeButtons(modeButtons);
  const buttonHandlers = [];

  function syncModeButtonsUI() {
    for (const entry of boundModeButtons) {
      const isActive = entry.mode === mode;
      entry.el.setAttribute("aria-pressed", String(isActive));
      entry.el.classList.toggle("is-active", isActive);
      entry.el.classList.toggle("active", isActive);
      if (entry.el.dataset) {
        entry.el.dataset.active = String(isActive);
      }
    }
  }

  for (const entry of boundModeButtons) {
    const handler = (ev) => {
      ev.preventDefault?.();
      setMode(entry.mode);
    };
    entry.el.addEventListener("click", handler);
    buttonHandlers.push({ el: entry.el, handler });
  }
  syncModeButtonsUI();

  // -------------------------------------------------------------------------
  // Stream Manager: ACK-paced /ws/camera primary + MJPEG & snapshot fallback
  // -------------------------------------------------------------------------

  function clearWsTimers() {
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
  }

  function ensureWsVideoCanvas() {
    if (wsVideoCanvas && wsVideoCtx) return true;
    if (!imgEl || !imgEl.parentElement || typeof document === "undefined") return false;
    const c = document.createElement("canvas");
    c.setAttribute("aria-hidden", "true");
    c.style.position = "absolute";
    c.style.inset = "0";
    c.style.width = "100%";
    c.style.height = "100%";
    c.style.objectFit = "contain";
    c.style.zIndex = "1";
    c.style.pointerEvents = "none";
    c.style.display = "none";
    const ctx2d = c.getContext("2d", { alpha: false, desynchronized: true });
    if (!ctx2d) return false;
    imgEl.parentElement.insertBefore(c, imgEl);
    wsVideoCanvas = c;
    wsVideoCtx = ctx2d;
    return true;
  }

  function hideWsVideoCanvas() {
    wsVideoVisible = false;
    if (wsVideoCanvas) {
      wsVideoCanvas.style.display = "none";
    }
    if (imgEl) {
      imgEl.style.visibility = "";
    }
  }

  async function drainWsFrame() {
    if (wsDecoding) return;
    wsDecoding = true;
    try {
      while (!disposed && transportMode === "ws" && pendingBlob) {
        const nextBlob = pendingBlob;
        pendingBlob = null; // single-slot drop-oldest: always render ONLY the latest arrived frame
        if (typeof createImageBitmap === "function" && ensureWsVideoCanvas()) {
          let bmp = null;
          try {
            bmp = await createImageBitmap(nextBlob);
            if (disposed || transportMode !== "ws") {
              bmp.close();
              break;
            }
            if (pendingBlob) {
              // Newer frame arrived while decoding -> discard stale bitmap immediately
              bmp.close();
              continue;
            }
            if (wsVideoCanvas.width !== bmp.width || wsVideoCanvas.height !== bmp.height) {
              wsVideoCanvas.width = bmp.width;
              wsVideoCanvas.height = bmp.height;
            }
            wsVideoCtx.drawImage(bmp, 0, 0);
            bmp.close();
            bmp = null;
            if (!wsVideoVisible) {
              wsVideoVisible = true;
              wsVideoCanvas.style.display = "block";
              if (imgEl) imgEl.style.visibility = "hidden";
              syncCanvasSize();
            }
          } catch (_) {
            if (bmp) {
              try {
                bmp.close();
              } catch (_) {}
            }
          }
        } else if (imgEl) {
          const nextUrl = URL.createObjectURL(nextBlob);
          const prevUrl = activeObjectUrl;
          activeObjectUrl = nextUrl;
          revokePendingObjectUrl();
          if (prevUrl) pendingRevokeObjectUrl = prevUrl;
          imgEl.src = nextUrl;
        }
      }
    } finally {
      wsDecoding = false;
      if (!disposed && transportMode === "ws" && pendingBlob) {
        drainWsFrame();
      }
    }
  }

  function stopWsCamera() {
    clearWsTimers();
    pendingBlob = null;
    wsDeliveredCurrentConn = false;
    hideWsVideoCanvas();
    if (wsCamera) {
      const ws = wsCamera;
      wsCamera = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (
          ws.readyState === WebSocket.OPEN ||
          ws.readyState === WebSocket.CONNECTING
        ) {
          ws.close();
        }
      } catch (_) {}
    }
  }

  function clearMjpegTimers() {
    if (mjpegReconnectTimer) {
      clearTimeout(mjpegReconnectTimer);
      mjpegReconnectTimer = null;
    }
  }

  function stopSnapshotLoop() {
    if (snapshotTimer) {
      clearTimeout(snapshotTimer);
      snapshotTimer = null;
    }
    if (snapshotController) {
      snapshotController.abort();
      snapshotController = null;
    }
    if (mjpegRecoveryTimer) {
      clearTimeout(mjpegRecoveryTimer);
      mjpegRecoveryTimer = null;
    }
    if (mjpegProbeImg) {
      mjpegProbeImg.onload = null;
      mjpegProbeImg.onerror = null;
      mjpegProbeImg.removeAttribute("src");
      mjpegProbeImg = null;
    }
  }

  function revokePendingObjectUrl() {
    if (pendingRevokeObjectUrl) {
      URL.revokeObjectURL(pendingRevokeObjectUrl);
      pendingRevokeObjectUrl = null;
    }
  }

  function revokeActiveObjectUrl() {
    revokePendingObjectUrl();
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
  }

  function connectWsCamera() {
    if (disposed || !imgEl) return;
    stopWsCamera();
    stopSnapshotLoop();
    clearMjpegTimers();

    if (
      typeof WebSocket === "undefined" ||
      typeof window === "undefined" ||
      !window.location ||
      !window.location.host
    ) {
      connectMjpeg(true);
      return;
    }

    transportMode = "ws";
    wsStartedAt = performance.now();
    wsDeliveredCurrentConn = false;

    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${wsProto}//${window.location.host}/ws/camera`;

    let ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch (_) {
      wsFailCount += 1;
      if (wsFailCount >= 2) {
        connectMjpeg(true);
      } else {
        wsReconnectTimer = setTimeout(() => {
          wsReconnectTimer = null;
          connectWsCamera();
        }, 700);
      }
      return;
    }

    ws.binaryType = "blob";
    wsCamera = ws;

    let deliveredFrame = false;
    let closed = false;

    const handleWsClosed = () => {
      if (closed) return;
      closed = true;
      if (wsCamera === ws) {
        wsCamera = null;
      }
      pendingBlob = null;
      if (disposed || transportMode !== "ws") return;

      if (deliveredFrame) {
        wsFailCount = 0;
        wsReconnectTimer = setTimeout(() => {
          wsReconnectTimer = null;
          connectWsCamera();
        }, 800);
        return;
      }

      wsFailCount += 1;
      if (wsFailCount >= 2) {
        connectMjpeg(true);
      } else {
        wsReconnectTimer = setTimeout(() => {
          wsReconnectTimer = null;
          connectWsCamera();
        }, 700);
      }
    };

    ws.onmessage = (ev) => {
      if (disposed || wsCamera !== ws || transportMode !== "ws") return;
      const data = ev.data;
      const blob =
        data instanceof Blob
          ? data
          : data instanceof ArrayBuffer
            ? new Blob([data], { type: "image/jpeg" })
            : null;
      if (!blob || blob.size === 0) return;

      deliveredFrame = true;
      wsDeliveredCurrentConn = true;
      wsFailCount = 0;
      lastWsFrameTs = performance.now();

      // Immediate "k" ACK on arrival overlaps next frame transit with createImageBitmap decode!
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send("k");
        } catch (_) {}
      }

      // Single-slot drop-oldest queue: always render ONLY the latest arrived frame
      pendingBlob = blob;
      drainWsFrame();
    };

    ws.onerror = () => {
      if (wsCamera !== ws) return;
      try {
        ws.close();
      } catch (_) {}
      handleWsClosed();
    };

    ws.onclose = () => {
      handleWsClosed();
    };
  }

  function connectMjpeg(forceReload = false) {
    if (disposed || !imgEl) return;
    stopWsCamera();
    stopSnapshotLoop();
    clearMjpegTimers();
    transportMode = "mjpeg";
    mjpegStartedAt = performance.now();

    const currentAttr = imgEl.getAttribute("src") || "";
    const alreadyLiveMjpeg =
      !forceReload &&
      currentAttr.includes(activeStreamUrl) &&
      imgEl.complete &&
      imgEl.naturalWidth > 0;

    if (!alreadyLiveMjpeg) {
      revokeActiveObjectUrl();
      imgEl.crossOrigin = "anonymous";
      imgEl.src = `${activeStreamUrl}?t=${Date.now()}`;
    } else {
      mjpegConnectedAt = performance.now();
    }
  }

  // Upgrade automatically to local 30 FPS 720p HD webcam bridge when running on localhost (350ms fast timeout)
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost")
  ) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 350);
    fetch(`${LOCAL_HD_BASE}/health`, { cache: "no-store", signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        clearTimeout(tid);
        if (!disposed && info && info.ok) {
          activeStreamUrl = `${LOCAL_HD_BASE}/stream.mjpg`;
          activeSnapshotUrl = `${LOCAL_HD_BASE}/snapshot.jpg`;
          connectMjpeg(true);
        }
      })
      .catch(() => clearTimeout(tid));
  }

  async function fetchNextSnapshot() {
    if (disposed || !imgEl || transportMode !== "snapshot") return;

    if (typeof document !== "undefined" && document.hidden) {
      snapshotTimer = setTimeout(fetchNextSnapshot, 600);
      return;
    }

    if (snapshotController) {
      snapshotController.abort();
    }
    const controller = new AbortController();
    snapshotController = controller;
    const timeoutId = setTimeout(() => controller.abort(), 3200);

    try {
      const res = await fetch(`${activeSnapshotUrl}?t=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (disposed || transportMode !== "snapshot") return;

      const nextUrl = URL.createObjectURL(blob);
      const prevUrl = activeObjectUrl;
      activeObjectUrl = nextUrl;
      imgEl.src = nextUrl;
      if (prevUrl) {
        // Delay revocation slightly so browser finishes decoding the swap
        setTimeout(() => URL.revokeObjectURL(prevUrl), 250);
      }
      snapshotTimer = setTimeout(fetchNextSnapshot, 95);
    } catch (_) {
      clearTimeout(timeoutId);
      if (disposed || transportMode !== "snapshot") return;
      // Direct img fallback if fetch/blob failed transiently
      snapshotTimer = setTimeout(fetchNextSnapshot, 900);
    }
  }

  function scheduleMjpegRecoveryProbe() {
    if (disposed || transportMode !== "snapshot") return;
    if (mjpegRecoveryTimer) clearTimeout(mjpegRecoveryTimer);

    // Periodically test whether MJPEG stream recovered cleanly in background
    mjpegRecoveryTimer = setTimeout(() => {
      if (disposed || transportMode !== "snapshot") return;
      if (typeof document !== "undefined" && document.hidden) {
        scheduleMjpegRecoveryProbe();
        return;
      }

      const probe = new Image();
      mjpegProbeImg = probe;
      let settled = false;

      const finishProbe = (ok) => {
        if (settled) return;
        settled = true;
        probe.onload = null;
        probe.onerror = null;
        probe.removeAttribute("src");
        if (mjpegProbeImg === probe) mjpegProbeImg = null;
        if (disposed || transportMode !== "snapshot") return;
        if (ok) {
          mjpegErrorCount = 0;
          connectMjpeg(true);
        } else {
          scheduleMjpegRecoveryProbe();
        }
      };

      const probeTimeout = setTimeout(() => finishProbe(false), 3000);
      probe.onload = () => {
        clearTimeout(probeTimeout);
        finishProbe(probe.naturalWidth > 0);
      };
      probe.onerror = () => {
        clearTimeout(probeTimeout);
        finishProbe(false);
      };
      probe.src = `${activeStreamUrl}?probe=${Date.now()}`;
    }, 18000);
  }

  function activateSnapshotFallback() {
    if (disposed || !imgEl || transportMode === "snapshot") return;
    stopWsCamera();
    clearMjpegTimers();
    transportMode = "snapshot";
    fetchNextSnapshot();
    scheduleMjpegRecoveryProbe();
  }

  function onImgLoad() {
    if (disposed) return;
    if (transportMode === "ws") {
      if (activeObjectUrl && imgEl && imgEl.src === activeObjectUrl) {
        revokePendingObjectUrl();
      }
    } else if (transportMode === "mjpeg") {
      mjpegErrorCount = 0;
      mjpegConnectedAt = performance.now();
    }
    syncCanvasSize();
  }

  function onImgError() {
    if (disposed || !imgEl) return;
    if (transportMode === "ws") {
      if (activeObjectUrl && imgEl.src === activeObjectUrl) {
        revokePendingObjectUrl();
      }
      return;
    }
    if (transportMode === "snapshot") {
      // Snapshot loop handles its own backoff
      return;
    }
    mjpegErrorCount += 1;
    clearMjpegTimers();
    if (mjpegErrorCount >= 2) {
      activateSnapshotFallback();
    } else {
      mjpegReconnectTimer = setTimeout(() => {
        connectMjpeg(true);
      }, 950);
    }
  }

  if (imgEl) {
    imgEl.addEventListener("load", onImgLoad);
    imgEl.addEventListener("error", onImgError);
    connectWsCamera();

    // Watchdog: detect WS/MJPEG stalls and fall back cleanly
    stallCheckInterval = setInterval(() => {
      if (disposed || !imgEl) return;
      if (typeof document !== "undefined" && document.hidden) return;

      const now = performance.now();
      const hasLiveFrames = lastSeenFrameCount > 0;

      if (transportMode === "ws") {
        const wsSilentStall =
          hasLiveFrames &&
          now - lastFrameCountAdvanceTs < 4500 &&
          wsDeliveredCurrentConn &&
          now - lastWsFrameTs > 5000;
        if ((hasLiveFrames && !wsDeliveredCurrentConn && now - wsStartedAt > 4500) || wsSilentStall) {
          if (wsCamera) {
            try {
              wsCamera.close();
            } catch (_) {}
          } else if (!wsReconnectTimer) {
            wsFailCount += 1;
            if (wsFailCount >= 2) {
              connectMjpeg(true);
            } else {
              connectWsCamera();
            }
          }
        }
        return;
      }

      if (transportMode !== "mjpeg") return;

      const recentlyAdvanced =
        hasLiveFrames && now - lastFrameCountAdvanceTs < 4500;

      // Case 1: Backend has live frames, but <img> still has no decoded frame
      if (hasLiveFrames && imgEl.naturalWidth === 0) {
        if (now - mjpegStartedAt > 2400) {
          if (mjpegErrorCount === 0) {
            // Try one clean MJPEG kick first in case initial stream started before first frame existed
            mjpegErrorCount = 1;
            connectMjpeg(true);
          } else {
            activateSnapshotFallback();
          }
        }
        return;
      }

      // Keep native MJPEG active once connected; only reload on real image errors (never kill MJPEG on a still scene)
      if (recentlyAdvanced && imgEl.naturalWidth === 0 && now - mjpegStartedAt > 4000) {
        connectMjpeg(true);
      }
    }, 2500);
  }

  // -------------------------------------------------------------------------
  // Canvas Geometry & Detection Coordinate Mapping (640x480 -> displayed rect)
  // -------------------------------------------------------------------------

  function syncCanvasSize() {
    if (!canvasEl || !ctx) return;
    const rect = canvasEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 1.5);

    if (
      w !== canvasCssW ||
      h !== canvasCssH ||
      nextDpr !== dpr ||
      canvasEl.width !== Math.round(w * nextDpr) ||
      canvasEl.height !== Math.round(h * nextDpr)
    ) {
      canvasCssW = w;
      canvasCssH = h;
      dpr = nextDpr;
      canvasEl.width = Math.round(w * dpr);
      canvasEl.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function getSourceDimensions() {
    if (
      latestState &&
      Array.isArray(latestState.frame_size) &&
      latestState.frame_size.length === 2
    ) {
      const [sw, sh] = latestState.frame_size;
      if (sw > 0 && sh > 0) return { srcW: sw, srcH: sh };
    }
    if (
      wsVideoVisible &&
      wsVideoCanvas &&
      wsVideoCanvas.width > 0 &&
      wsVideoCanvas.height > 0
    ) {
      return { srcW: wsVideoCanvas.width, srcH: wsVideoCanvas.height };
    }
    if (
      imgEl &&
      imgEl.naturalWidth > 0 &&
      imgEl.naturalHeight > 0 &&
      lastSeenFrameCount > 0
    ) {
      return { srcW: imgEl.naturalWidth, srcH: imgEl.naturalHeight };
    }
    return { srcW: DEFAULT_SRC_WIDTH, srcH: DEFAULT_SRC_HEIGHT };
  }

  function getVideoViewportRect() {
    const { srcW, srcH } = getSourceDimensions();
    if (!canvasEl) {
      return { vx: 0, vy: 0, vw: srcW, vh: srcH, srcW, srcH };
    }

    const canvasRect = canvasEl.getBoundingClientRect();
    const cw = canvasRect.width || canvasCssW || DEFAULT_SRC_WIDTH;
    const ch = canvasRect.height || canvasCssH || DEFAULT_SRC_HEIGHT;

    if (!imgEl) {
      return { vx: 0, vy: 0, vw: cw, vh: ch, srcW, srcH };
    }

    const imgRect = imgEl.getBoundingClientRect();
    if (imgRect.width < 2 || imgRect.height < 2) {
      return { vx: 0, vy: 0, vw: cw, vh: ch, srcW, srcH };
    }

    const ox = imgRect.left - canvasRect.left;
    const oy = imgRect.top - canvasRect.top;
    const boxW = imgRect.width;
    const boxH = imgRect.height;
    const imgAspect = srcW / Math.max(1, srcH);
    const boxAspect = boxW / Math.max(1, boxH);
    const objectFit = (getComputedStyle(imgEl).objectFit || "contain").toLowerCase();

    let vx = ox;
    let vy = oy;
    let vw = boxW;
    let vh = boxH;

    if (objectFit === "contain" || objectFit === "scale-down") {
      if (boxAspect > imgAspect) {
        vh = boxH;
        vw = boxH * imgAspect;
        vx = ox + (boxW - vw) * 0.5;
        vy = oy;
      } else {
        vw = boxW;
        vh = boxW / imgAspect;
        vx = ox;
        vy = oy + (boxH - vh) * 0.5;
      }
    } else if (objectFit === "cover") {
      if (boxAspect > imgAspect) {
        vw = boxW;
        vh = boxW / imgAspect;
        vx = ox;
        vy = oy + (boxH - vh) * 0.5;
      } else {
        vh = boxH;
        vw = boxH * imgAspect;
        vx = ox + (boxW - vw) * 0.5;
        vy = oy;
      }
    }

    return { vx, vy, vw, vh, srcW, srcH };
  }

  // -------------------------------------------------------------------------
  // Smooth Reticle Tracking (Greedy IoU + Center Proximity Matching)
  // -------------------------------------------------------------------------

  function reconcileDetections(fireDets, obsDets, now) {
    const incoming = [];

    if (Array.isArray(fireDets)) {
      for (let i = 0; i < fireDets.length; i++) {
        const d = fireDets[i];
        if (!d || !Array.isArray(d.bbox_xyxy) || d.bbox_xyxy.length !== 4) continue;
        const box = d.bbox_xyxy.map(Number);
        if (box.some((n) => !Number.isFinite(n))) continue;
        incoming.push({
          kind: "fire",
          label: String(d.label || "dangerous_fire"),
          confidence: Number(d.confidence) || 0,
          distanceCm: Number.isFinite(Number(d.distance_cm)) ? Number(d.distance_cm) : null,
          box,
          isPrimary: i === 0 && d.label === "dangerous_fire",
        });
      }
    }

    if (Array.isArray(obsDets)) {
      for (let i = 0; i < obsDets.length; i++) {
        const d = obsDets[i];
        if (!d || !Array.isArray(d.bbox_xyxy) || d.bbox_xyxy.length !== 4) continue;
        const box = d.bbox_xyxy.map(Number);
        if (box.some((n) => !Number.isFinite(n))) continue;
        incoming.push({
          kind: "obstacle",
          label: String(d.label || "obstacle"),
          confidence: Number(d.confidence) || 0,
          distanceCm: Number.isFinite(Number(d.distance_cm)) ? Number(d.distance_cm) : null,
          box,
          isPrimary: false,
        });
      }
    }

    // Mark all existing tracks unmatched initially
    const matchedTrackIds = new Set();
    const { srcW, srcH } = getSourceDimensions();
    const diag = Math.hypot(srcW, srcH);

    for (const item of incoming) {
      let bestId = null;
      let bestScore = -1;

      const icx = (item.box[0] + item.box[2]) * 0.5;
      const icy = (item.box[1] + item.box[3]) * 0.5;

      for (const [id, tr] of tracks.entries()) {
        if (matchedTrackIds.has(id)) continue;
        if (tr.kind !== item.kind || tr.label !== item.label) continue;

        const iou = computeIoU(tr.targetBox, item.box);
        const tcx = (tr.targetBox[0] + tr.targetBox[2]) * 0.5;
        const tcy = (tr.targetBox[1] + tr.targetBox[3]) * 0.5;
        const distNorm = Math.hypot(icx - tcx, icy - tcy) / Math.max(1, diag);

        if (iou > 0.08 || distNorm < 0.24) {
          const score = iou * 2.0 + (1 - distNorm);
          if (score > bestScore) {
            bestScore = score;
            bestId = id;
          }
        }
      }

      if (bestId !== null) {
        const tr = tracks.get(bestId);
        matchedTrackIds.add(bestId);
        tr.targetBox = item.box.slice();
        tr.targetConfidence = item.confidence;
        tr.distanceCm = item.distanceCm;
        tr.isPrimary = item.isPrimary;
        tr.alphaTarget = 1;
        tr.lastSeenTs = now;
      } else {
        const id = trackSeq++;
        matchedTrackIds.add(id);
        tracks.set(id, {
          id,
          kind: item.kind,
          label: item.label,
          currBox: item.box.slice(),
          targetBox: item.box.slice(),
          currConfidence: item.confidence,
          targetConfidence: item.confidence,
          distanceCm: item.distanceCm,
          isPrimary: item.isPrimary,
          alpha: reducedMotion ? 1 : 0.08,
          alphaTarget: 1,
          scalePulse: reducedMotion ? 1 : 1.07,
          createdTs: now,
          lastSeenTs: now,
        });
      }
    }

    for (const [id, tr] of tracks.entries()) {
      if (!matchedTrackIds.has(id)) {
        tr.alphaTarget = 0;
        tr.isPrimary = false;
      }
    }
  }

  function stepInterpolation(dtSec) {
    const posT = dampFactor(16.0, dtSec, reducedMotion);
    const alphaInT = dampFactor(14.0, dtSec, reducedMotion);
    const alphaOutT = dampFactor(11.0, dtSec, reducedMotion);
    const bearingT = dampFactor(11.5, dtSec, reducedMotion);
    const pulseT = dampFactor(9.5, dtSec, reducedMotion);

    smoothBearing = lerp(smoothBearing, targetBearing, bearingT);

    for (const [id, tr] of tracks.entries()) {
      for (let i = 0; i < 4; i++) {
        tr.currBox[i] = lerp(tr.currBox[i], tr.targetBox[i], posT);
      }
      tr.currConfidence = lerp(tr.currConfidence, tr.targetConfidence, posT);
      tr.scalePulse = lerp(tr.scalePulse, 1.0, pulseT);

      const aT = tr.alphaTarget > tr.alpha ? alphaInT : alphaOutT;
      tr.alpha = lerp(tr.alpha, tr.alphaTarget, aT);

      if (tr.alphaTarget === 0 && tr.alpha < 0.025) {
        tracks.delete(id);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Canvas Rendering Layers
  // -------------------------------------------------------------------------

  function drawThermalAtmosphere(c, hud, vp, timeSec) {
    const { x, y, w, h } = hud;

    // 1. Subtle thermal bloom around detected fires & persons
    c.save();
    c.globalCompositeOperation = "screen";

    for (const tr of tracks.values()) {
      if (tr.alpha < 0.03) continue;
      const sx = vp.vw / Math.max(1, vp.srcW);
      const sy = vp.vh / Math.max(1, vp.srcH);
      const bx1 = vp.vx + tr.currBox[0] * sx;
      const by1 = vp.vy + tr.currBox[1] * sy;
      const bx2 = vp.vx + tr.currBox[2] * sx;
      const by2 = vp.vy + tr.currBox[3] * sy;
      const cx = (bx1 + bx2) * 0.5;
      const cy = (by1 + by2) * 0.5;
      const bw = Math.max(24, bx2 - bx1);
      const bh = Math.max(24, by2 - by1);
      const radius = Math.max(bw, bh) * 1.15;
      const breath = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(timeSec * 4.2 + tr.id);

      if (tr.label === "dangerous_fire") {
        const grad = c.createRadialGradient(cx, cy, radius * 0.06, cx, cy, radius * breath);
        grad.addColorStop(0, `rgba(255, 224, 178, ${0.28 * tr.alpha})`);
        grad.addColorStop(0.32, `rgba(${COLORS.fireRgb}, ${0.24 * tr.alpha})`);
        grad.addColorStop(0.68, `rgba(${COLORS.estopRgb}, ${0.11 * tr.alpha})`);
        grad.addColorStop(1, "rgba(252, 115, 77, 0)");
        c.fillStyle = grad;
        c.beginPath();
        c.arc(cx, cy, radius * breath, 0, Math.PI * 2);
        c.fill();
      } else if (tr.label === "safe_candle_or_flame") {
        const grad = c.createRadialGradient(cx, cy, radius * 0.05, cx, cy, radius * 0.85);
        grad.addColorStop(0, `rgba(125, 245, 174, ${0.16 * tr.alpha})`);
        grad.addColorStop(0.5, `rgba(${COLORS.candleRgb}, ${0.09 * tr.alpha})`);
        grad.addColorStop(1, "rgba(46, 204, 113, 0)");
        c.fillStyle = grad;
        c.beginPath();
        c.arc(cx, cy, radius * 0.85, 0, Math.PI * 2);
        c.fill();
      } else if (tr.label === "person") {
        const grad = c.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius * 0.8);
        grad.addColorStop(0, `rgba(${COLORS.personRgb}, ${0.13 * tr.alpha})`);
        grad.addColorStop(1, "rgba(245, 158, 11, 0)");
        c.fillStyle = grad;
        c.beginPath();
        c.arc(cx, cy, radius * 0.8, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();

    // 2. Subtle contrast vignette
    const vcx = x + w * 0.5;
    const vcy = y + h * 0.5;
    const innerR = Math.min(w, h) * 0.28;
    const outerR = Math.hypot(w * 0.55, h * 0.55);
    const vig = c.createRadialGradient(vcx, vcy, innerR, vcx, vcy, outerR);
    vig.addColorStop(0, "rgba(2, 7, 10, 0)");
    vig.addColorStop(0.7, "rgba(2, 7, 10, 0.16)");
    vig.addColorStop(1, "rgba(2, 7, 10, 0.48)");
    c.fillStyle = vig;
    c.fillRect(x, y, w, h);

    // 3. Fine horizontal thermal scanlines
    c.save();
    c.fillStyle = "rgba(2, 7, 10, 0.12)";
    for (let sy = Math.floor(y); sy < y + h; sy += 4) {
      c.fillRect(x, sy, w, 1);
    }

    // Gentle thermal scanline sweep bar
    if (!reducedMotion) {
      const sweepY = y + ((timeSec * 46) % (h + 80)) - 40;
      const sweepGrad = c.createLinearGradient(0, sweepY - 26, 0, sweepY + 12);
      sweepGrad.addColorStop(0, "rgba(252, 115, 77, 0)");
      sweepGrad.addColorStop(0.75, "rgba(252, 115, 77, 0.07)");
      sweepGrad.addColorStop(1, "rgba(255, 224, 178, 0.12)");
      c.fillStyle = sweepGrad;
      c.fillRect(x, sweepY - 26, w, 38);
    }

    // 4. Right-margin precision IR palette scale bar
    if (w > 260 && h > 160) {
      const barH = clamp(h * 0.28, 74, 128);
      const barW = 5;
      const bx = x + w - 22;
      const by = y + (h - barH) * 0.5;

      const scaleGrad = c.createLinearGradient(0, by, 0, by + barH);
      scaleGrad.addColorStop(0, "#FFF1D6");
      scaleGrad.addColorStop(0.25, COLORS.fire);
      scaleGrad.addColorStop(0.55, "#8E2A45");
      scaleGrad.addColorStop(0.82, COLORS.obstacle);
      scaleGrad.addColorStop(1, "#07131A");

      c.fillStyle = "rgba(2, 7, 10, 0.55)";
      drawRoundedRectPath(c, bx - 2, by - 2, barW + 4, barH + 4, 3);
      c.fill();

      c.fillStyle = scaleGrad;
      drawRoundedRectPath(c, bx, by, barW, barH, 2);
      c.fill();

      c.font = `600 8px ${FONT_MONO}`;
      c.fillStyle = "rgba(234, 244, 250, 0.72)";
      c.textAlign = "center";
      c.textBaseline = "bottom";
      c.fillText("HI", bx + barW * 0.5, by - 5);
      c.textBaseline = "top";
      c.fillText("LO", bx + barW * 0.5, by + barH + 5);
    }

    c.restore();
  }

  function drawOpticalFrame(c, hud, nav, safety, timeSec) {
    const { x, y, w, h } = hud;
    const inset = clamp(Math.min(w, h) * 0.028, 10, 18);
    const fx = x + inset;
    const fy = y + inset;
    const fw = Math.max(20, w - inset * 2);
    const fh = Math.max(20, h - inset * 2);
    const arm = clamp(Math.min(fw, fh) * 0.065, 16, 30);

    const isEstop = Boolean(safety?.manual_stop) || nav?.action === "ESTOP_HALT";
    const isPersonHold = nav?.person_clear === false || nav?.action === "HOLD_PERSON_NEARBY";
    const isFire = Boolean(nav?.is_dangerous_fire);

    let accentRgb = COLORS.inkRgb;
    let accentAlpha = 0.62;
    if (isEstop) {
      accentRgb = COLORS.estopRgb;
      accentAlpha = 0.92;
    } else if (isPersonHold) {
      accentRgb = COLORS.personRgb;
      accentAlpha = 0.88;
    } else if (isFire) {
      accentRgb = COLORS.fireRgb;
      accentAlpha = 0.85;
    }

    c.save();

    // Primary optical corner brackets
    c.strokeStyle = `rgba(${accentRgb}, ${accentAlpha})`;
    c.lineWidth = 1.6;
    c.lineCap = "square";
    drawCornerBrackets(c, fx, fy, fw, fh, arm);

    // Subtle secondary inner miter accents
    c.strokeStyle = `rgba(${COLORS.inkRgb}, 0.22)`;
    c.lineWidth = 0.75;
    drawCornerBrackets(c, fx + 5, fy + 5, fw - 10, fh - 10, arm * 0.42);

    // Delicate side horizon midpoint ticks
    const midY = fy + fh * 0.5;
    c.strokeStyle = `rgba(${COLORS.inkRgb}, 0.26)`;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(fx, midY);
    c.lineTo(fx + 8, midY);
    c.moveTo(fx + fw - 8, midY);
    c.lineTo(fx + fw, midY);
    c.stroke();

    // Bottom optical engraving strip (left: mode/transport, right: corridor/status)
    if (fw > 220 && fh > 140) {
      const labelY = fy + fh - 6;
      const modeTag = mode === "thermal" ? "THERMAL IR" : "OPTICAL";
      const linkTag = transportMode === "snapshot" ? "SNAP" : "LIVE";
      const pulse = reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(timeSec * 3.0);

      // Left live indicator dot
      const dotColor =
        lastSeenFrameCount > 0
          ? isFire
            ? `rgba(${COLORS.fireRgb}, ${pulse})`
            : `rgba(${COLORS.candleRgb}, ${pulse})`
          : "rgba(148, 163, 184, 0.6)";
      c.fillStyle = dotColor;
      c.beginPath();
      c.arc(fx + 14, labelY - 4, 2.6, 0, Math.PI * 2);
      c.fill();

      c.font = `600 9.5px ${FONT_MONO}`;
      c.textAlign = "left";
      c.textBaseline = "bottom";
      c.fillStyle = `rgba(${COLORS.inkRgb}, 0.72)`;
      let leftText = `${modeTag} · ${linkTag}`;
      if (nav?.standoff_cm != null) {
        const cmVal = Number(nav.standoff_cm);
        leftText += Number.isFinite(cmVal)
          ? ` · ~${cmVal < 20 ? cmVal.toFixed(2) : Math.round(cmVal)}CM`
          : "";
      }
      c.fillText(leftText, fx + 22, labelY);

      // Right status readout
      const isConfirmingFire = nav?.action === "CONFIRMING_FIRE";
      const isStandoffReady =
        Boolean(nav?.standoff_locked) ||
        nav?.action === "DRAG_BLANKET_READY" ||
        nav?.action === "FIRE_STANDOFF_HOLD" ||
        isConfirmingFire;
      let statusText = "PATROL CLEAR";
      let statusColor = `rgba(${COLORS.obstacleRgb}, 0.85)`;
      if (isEstop) {
        statusText = "E-STOP LATCHED";
        statusColor = COLORS.estop;
      } else if (isPersonHold) {
        statusText = "PERSON SAFETY HOLD";
        statusColor = COLORS.personBright;
      } else if (isConfirmingFire) {
        statusText = "CONFIRMING FIRE · 0.25 FT";
        statusColor = COLORS.fireBright;
      } else if (isStandoffReady) {
        statusText = "0.25 FT · AEGIS-DRAG READY";
        statusColor = COLORS.fireBright;
      } else if (isFire) {
        statusText = "FIRE TRACKING";
        statusColor = COLORS.fire;
      } else if (nav?.action === "IGNORE_SAFE_FLAME") {
        statusText = "SAFE CANDLE IMMUNE";
        statusColor = COLORS.candleBright;
      } else if (String(nav?.action || "").includes("SMOKE")) {
        statusText = "SMOKE WATCH";
        statusColor = COLORS.smokeBright;
      }

      c.textAlign = "right";
      c.fillStyle = statusColor;
      c.fillText(statusText, fx + fw - 12, labelY);
    }

    c.restore();
  }

  function drawSceneVerifierBadge(c, hud, verifier) {
    if (!verifier || typeof verifier !== "object") return;
    if (hud.w < 190 || hud.h < 120) return;

    const sceneClassRaw = String(verifier.scene_class || "").trim().toLowerCase();
    const sceneClassText = (verifier.scene_class ? String(verifier.scene_class) : "UNKNOWN")
      .replaceAll("_", " ")
      .toUpperCase();
    const fireLevelText = (verifier.fire_level ? String(verifier.fire_level) : "NONE")
      .replaceAll("_", " ")
      .toUpperCase();
    const dangerProb = clamp(Number(verifier.is_dangerous_prob) || 0, 0, 1);
    const dangerPct = Math.round(dangerProb * 100);

    let accentColor = COLORS.smokeBright;
    let accentRgb = COLORS.smokeRgb;
    if (sceneClassRaw === "dangerous_fire" || dangerProb >= 0.5) {
      accentColor = COLORS.fire;
      accentRgb = COLORS.fireRgb;
    } else if (sceneClassRaw === "safe_controlled_fire") {
      accentColor = COLORS.candle;
      accentRgb = COLORS.candleRgb;
    } else if (sceneClassRaw === "no_fire") {
      accentColor = COLORS.obstacle;
      accentRgb = COLORS.obstacleRgb;
    }

    const prefixText = "ATHARV V5: ";
    const detailText = `${sceneClassText} · LEVEL ${fireLevelText} · DANGER ${dangerPct}%`;
    const fullText = prefixText + detailText;

    const inset = clamp(Math.min(hud.w, hud.h) * 0.028, 10, 18);
    const fx = hud.x + inset;
    const fy = hud.y + inset;
    const fw = Math.max(20, hud.w - inset * 2);
    const fh = Math.max(20, hud.h - inset * 2);
    const maxPillW = Math.max(120, fw - 20);

    c.save();

    let fontSize = 9.5;
    c.font = `700 ${fontSize}px ${FONT_MONO}`;
    if (c.measureText(fullText).width + 24 > maxPillW) {
      fontSize = 8.5;
      c.font = `700 ${fontSize}px ${FONT_MONO}`;
    }

    const prefixW = c.measureText(prefixText).width;
    const fullTextW = c.measureText(fullText).width;
    const pillW = Math.min(maxPillW, fullTextW + 24);
    const pillH = 20;
    const pillX = fx + 10;
    const pillY = Math.max(fy + 56, fy + fh - 22 - pillH);

    drawRoundedRectPath(c, pillX, pillY, pillW, pillH, 5);
    c.fillStyle = "rgba(2, 7, 10, 0.84)";
    c.fill();
    c.strokeStyle = `rgba(${accentRgb}, 0.82)`;
    c.lineWidth = 1;
    c.stroke();

    // Clip text neatly inside pill bounds if viewport is very narrow
    c.save();
    drawRoundedRectPath(c, pillX + 1, pillY + 1, pillW - 2, pillH - 2, 4);
    c.clip();

    // Accent indicator dot
    c.fillStyle = accentColor;
    c.beginPath();
    c.arc(pillX + 9, pillY + pillH * 0.5, 2.6, 0, Math.PI * 2);
    c.fill();

    // Crisp monochrome + accent label
    const textY = pillY + pillH * 0.5 + 0.5;
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = accentColor;
    c.fillText(prefixText, pillX + 16, textY);
    c.fillStyle = COLORS.ink;
    c.fillText(detailText, pillX + 16 + prefixW, textY);

    c.restore();
    c.restore();
  }

  function drawDeadbandCorridor(c, hud, vp, nav) {
    const cx = vp.vx + vp.vw * 0.5;
    const cy = vp.vy + vp.vh * 0.5;
    const halfBand = vp.vw * (CENTER_DEADBAND_NORM * 0.5); // ±7% width => ±14% dx_norm

    const topY = hud.y + 56;
    const botY = hud.y + hud.h - 28;
    if (botY <= topY + 24) return;

    const leftX = cx - halfBand;
    const rightX = cx + halfBand;

    const isFire = Boolean(nav?.is_dangerous_fire);
    const inCorridor =
      isFire && Math.abs(Number(nav?.dx_norm) || 0) <= CENTER_DEADBAND_NORM;

    const railRgb = inCorridor
      ? COLORS.fireRgb
      : isFire
      ? COLORS.fireRgb
      : COLORS.obstacleRgb;
    const railAlpha = inCorridor ? 0.62 : isFire ? 0.34 : 0.28;

    c.save();

    // Subtle corridor fill when fire is aligned inside ±14% deadband
    if (inCorridor) {
      const bandGrad = c.createLinearGradient(0, topY, 0, botY);
      bandGrad.addColorStop(0, "rgba(252, 115, 77, 0.01)");
      bandGrad.addColorStop(0.5, "rgba(252, 115, 77, 0.065)");
      bandGrad.addColorStop(1, "rgba(252, 115, 77, 0.01)");
      c.fillStyle = bandGrad;
      c.fillRect(leftX, topY, halfBand * 2, botY - topY);
    }

    // Left & right ±14% alignment rails (segmented vertical precision lines)
    c.strokeStyle = `rgba(${railRgb}, ${railAlpha})`;
    c.lineWidth = inCorridor ? 1.25 : 1;
    c.setLineDash([6, 6]);
    c.beginPath();
    c.moveTo(leftX, topY);
    c.lineTo(leftX, botY);
    c.moveTo(rightX, topY);
    c.lineTo(rightX, botY);
    c.stroke();
    c.setLineDash([]);

    // Top & bottom serif end-caps + inward graduation ticks
    c.strokeStyle = `rgba(${railRgb}, ${Math.min(0.9, railAlpha + 0.28)})`;
    c.lineWidth = 1.2;
    const cap = 6;
    c.beginPath();
    // Top inward serifs
    c.moveTo(leftX, topY);
    c.lineTo(leftX + cap, topY);
    c.moveTo(rightX, topY);
    c.lineTo(rightX - cap, topY);
    // Bottom inward serifs
    c.moveTo(leftX, botY);
    c.lineTo(leftX + cap, botY);
    c.moveTo(rightX, botY);
    c.lineTo(rightX - cap, botY);
    // Midpoint inward ticks
    for (const frac of [0.25, 0.5, 0.75]) {
      const ty = lerp(topY, botY, frac);
      const tLen = frac === 0.5 ? 7 : 4;
      c.moveTo(leftX, ty);
      c.lineTo(leftX + tLen, ty);
      c.moveTo(rightX, ty);
      c.lineTo(rightX - tLen, ty);
    }
    c.stroke();

    // Open-center optical crosshair at frame center
    const gap = 8;
    const arm = 15;
    c.strokeStyle = `rgba(${inCorridor ? COLORS.fireRgb : COLORS.inkRgb}, ${
      inCorridor ? 0.75 : 0.36
    })`;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(cx - arm, cy);
    c.lineTo(cx - gap, cy);
    c.moveTo(cx + gap, cy);
    c.lineTo(cx + arm, cy);
    c.moveTo(cx, cy - arm);
    c.lineTo(cx, cy - gap);
    c.moveTo(cx, cy + gap);
    c.lineTo(cx, cy + arm);
    c.stroke();

    // Center micro dot
    c.fillStyle = `rgba(${inCorridor ? COLORS.fireRgb : COLORS.obstacleRgb}, 0.85)`;
    c.beginPath();
    c.arc(cx, cy, 1.8, 0, Math.PI * 2);
    c.fill();

    // ±14% micro label at bottom of corridor
    if (hud.w > 240) {
      c.font = `600 8.5px ${FONT_MONO}`;
      c.textAlign = "center";
      c.textBaseline = "top";
      c.fillStyle = `rgba(${railRgb}, ${inCorridor ? 0.92 : 0.58})`;
      c.fillText("±14%", cx, botY + 3);
    }

    c.restore();
  }

  function drawBearingCompass(c, hud, nav) {
    const tapeW = clamp(hud.w * 0.56, 200, 400);
    const tapeH = 34;
    const tx = hud.x + (hud.w - tapeW) * 0.5;
    const ty = hud.y + 12;

    if (hud.w < 190 || hud.h < 120) return;

    const padX = 18;
    const trackX = tx + padX;
    const trackW = tapeW - padX * 2;
    const degToX = (deg) =>
      trackX + ((deg + COMPASS_SPAN_DEG) / (COMPASS_SPAN_DEG * 2)) * trackW;

    const isFire = Boolean(nav?.is_dangerous_fire);
    const isPersonHold = nav?.person_clear === false;
    const isCandle = nav?.action === "IGNORE_SAFE_FLAME";
    const isSmoke = String(nav?.action || "").includes("SMOKE");

    let markerColor = COLORS.obstacleBright;
    let markerRgb = COLORS.obstacleRgb;
    if (isPersonHold) {
      markerColor = COLORS.personBright;
      markerRgb = COLORS.personRgb;
    } else if (isFire) {
      markerColor = COLORS.fire;
      markerRgb = COLORS.fireRgb;
    } else if (isCandle) {
      markerColor = COLORS.candleBright;
      markerRgb = COLORS.candleRgb;
    } else if (isSmoke) {
      markerColor = COLORS.smokeBright;
      markerRgb = COLORS.smokeRgb;
    }

    c.save();

    // Smoked-glass precision bezel
    drawRoundedRectPath(c, tx, ty, tapeW, tapeH, 8);
    c.fillStyle = "rgba(2, 7, 10, 0.64)";
    c.fill();
    c.strokeStyle = `rgba(${COLORS.inkRgb}, 0.16)`;
    c.lineWidth = 1;
    c.stroke();

    // Highlighted ±14% center band (±4.93° for 70.4° HFOV) along baseline
    const deadbandDeg = CENTER_DEADBAND_NORM * (CAMERA_HFOV_DEG * 0.5);
    const dbLeft = degToX(-deadbandDeg);
    const dbRight = degToX(deadbandDeg);
    const baseLineY = ty + tapeH - 6;

    c.fillStyle = `rgba(${isFire ? COLORS.fireRgb : COLORS.obstacleRgb}, 0.24)`;
    c.fillRect(dbLeft, baseLineY - 2, dbRight - dbLeft, 3);

    // Baseline hairline
    c.strokeStyle = `rgba(${COLORS.inkRgb}, 0.18)`;
    c.lineWidth = 0.75;
    c.beginPath();
    c.moveTo(trackX, baseLineY);
    c.lineTo(trackX + trackW, baseLineY);
    c.stroke();

    // Horological tick graduations (-30° ... 0° ... +30°)
    c.font = `500 8.5px ${FONT_MONO}`;
    c.textAlign = "center";
    c.textBaseline = "top";

    for (let deg = -30; deg <= 30; deg += 2) {
      const px = degToX(deg);
      const isMajor = deg % 10 === 0;
      const isMid = !isMajor && deg % 5 === 0;
      const tickH = isMajor ? 8 : isMid ? 5.5 : 3.2;

      c.strokeStyle =
        deg === 0
          ? `rgba(${COLORS.inkRgb}, 0.85)`
          : isMajor
          ? `rgba(${COLORS.inkRgb}, 0.52)`
          : isMid
          ? `rgba(${COLORS.inkRgb}, 0.34)`
          : `rgba(${COLORS.inkRgb}, 0.18)`;
      c.lineWidth = deg === 0 ? 1.25 : 0.85;

      c.beginPath();
      c.moveTo(px, baseLineY - tickH);
      c.lineTo(px, baseLineY);
      c.stroke();

      if (isMajor) {
        c.fillStyle =
          deg === 0
            ? `rgba(${COLORS.inkRgb}, 0.9)`
            : `rgba(${COLORS.inkRgb}, 0.56)`;
        const lbl = deg === 0 ? "0°" : `${deg > 0 ? "+" : ""}${deg}°`;
        c.fillText(lbl, px, ty + 5);
      }
    }

    // Live animated target bearing marker
    const clampedDeg = clamp(smoothBearing, -COMPASS_SPAN_DEG, COMPASS_SPAN_DEG);
    const mx = degToX(clampedDeg);
    const overflowLeft = smoothBearing < -COMPASS_SPAN_DEG - 0.5;
    const overflowRight = smoothBearing > COMPASS_SPAN_DEG + 0.5;

    // Vertical luminous needle inside tape
    c.strokeStyle = `rgba(${markerRgb}, 0.85)`;
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(mx, ty + 2);
    c.lineTo(mx, baseLineY + 2);
    c.stroke();

    // Precision inverted pointer triangle at bottom rim
    c.fillStyle = markerColor;
    c.beginPath();
    c.moveTo(mx, baseLineY - 2);
    c.lineTo(mx - 4.5, baseLineY + 5);
    c.lineTo(mx + 4.5, baseLineY + 5);
    c.closePath();
    c.fill();

    // Compact live numeric degree pill beneath the marker
    const signedDeg = Math.abs(smoothBearing) < 0.05 ? 0 : smoothBearing;
    const degText = `${signedDeg > 0 ? "+" : ""}${signedDeg.toFixed(1)}°`;
    const pillText = overflowLeft
      ? `◀ ${degText}`
      : overflowRight
      ? `${degText} ▶`
      : degText;

    c.font = `700 9.5px ${FONT_MONO}`;
    const pillW = Math.max(44, c.measureText(pillText).width + 12);
    const pillH = 16;
    const pillX = clamp(mx - pillW * 0.5, tx, tx + tapeW - pillW);
    const pillY = ty + tapeH + 4;

    drawRoundedRectPath(c, pillX, pillY, pillW, pillH, 4);
    c.fillStyle = "rgba(2, 7, 10, 0.82)";
    c.fill();
    c.strokeStyle = `rgba(${markerRgb}, 0.72)`;
    c.lineWidth = 1;
    c.stroke();

    c.fillStyle = markerColor;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(pillText, pillX + pillW * 0.5, pillY + pillH * 0.5 + 0.5);

    c.restore();
  }

  function drawReticleTag(c, hud, x, y, boxH, text, accentColor, accentRgb, bgAlpha = 0.82) {
    c.save();
    c.font = `700 10px ${FONT_MONO}`;
    const padX = 7;
    const textW = c.measureText(text).width;
    const pillW = textW + padX * 2 + 9;
    const pillH = 18;

    let tagX = clamp(x, hud.x + 8, hud.x + hud.w - pillW - 8);
    let tagY = y - pillH - 6;
    // Flip below reticle if colliding with top bearing compass area
    if (tagY < hud.y + 58) {
      tagY = Math.min(y + boxH + 6, hud.y + hud.h - pillH - 22);
    }

    drawRoundedRectPath(c, tagX, tagY, pillW, pillH, 4);
    c.fillStyle = `rgba(2, 7, 10, ${bgAlpha})`;
    c.fill();
    c.strokeStyle = `rgba(${accentRgb}, 0.72)`;
    c.lineWidth = 1;
    c.stroke();

    // Accent status dot
    c.fillStyle = accentColor;
    c.beginPath();
    c.arc(tagX + 7, tagY + pillH * 0.5, 2.5, 0, Math.PI * 2);
    c.fill();

    // Label text
    c.fillStyle = COLORS.ink;
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillText(text, tagX + 13, tagY + pillH * 0.5 + 0.5);
    c.restore();
  }

  function drawTargetingReticles(c, hud, vp, nav, timeSec) {
    const sx = vp.vw / Math.max(1, vp.srcW);
    const sy = vp.vh / Math.max(1, vp.srcH);
    const originX = vp.vx + vp.vw * 0.5;
    const originY = hud.y + hud.h - 22;

    // Sort so obstacles render beneath fire/candle/smoke locks
    const ordered = Array.from(tracks.values()).sort((a, b) => {
      const rank = (t) =>
        t.label === "dangerous_fire"
          ? 3
          : t.label === "safe_candle_or_flame"
          ? 2
          : t.label === "smoke"
          ? 1
          : 0;
      return rank(a) - rank(b);
    });

    for (const tr of ordered) {
      if (tr.alpha < 0.03) continue;

      const rawX1 = vp.vx + tr.currBox[0] * sx;
      const rawY1 = vp.vy + tr.currBox[1] * sy;
      const rawX2 = vp.vx + tr.currBox[2] * sx;
      const rawY2 = vp.vy + tr.currBox[3] * sy;

      const cx = (rawX1 + rawX2) * 0.5;
      const cy = (rawY1 + rawY2) * 0.5;
      const bw = Math.max(24, (rawX2 - rawX1) * tr.scalePulse);
      const bh = Math.max(24, (rawY2 - rawY1) * tr.scalePulse);
      const bx = cx - bw * 0.5;
      const by = cy - bh * 0.5;
      const confPct = Math.round(clamp(tr.currConfidence, 0, 1) * 100);

      c.save();
      c.globalAlpha = clamp(tr.alpha, 0, 1);

      if (tr.label === "dangerous_fire") {
        // Cantaloupe #FC734D precision corner-bracket lock
        const pulse = reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(timeSec * 5.2);
        const arm = clamp(Math.min(bw, bh) * 0.24, 10, 26);

        // Subtle optical guidance vector from bottom-center to primary fire
        if (tr.isPrimary) {
          c.save();
          c.strokeStyle = `rgba(${COLORS.fireRgb}, 0.52)`;
          c.lineWidth = 1.15;
          c.setLineDash([4, 5]);
          c.beginPath();
          c.moveTo(originX, originY);
          c.lineTo(cx, cy);
          c.stroke();
          c.setLineDash([]);
          c.restore();
        }

        // Translucent warm interior wash
        c.fillStyle = `rgba(${COLORS.fireRgb}, ${0.065 * pulse})`;
        c.fillRect(bx, by, bw, bh);

        // Ultra-fine hairline perimeter
        c.strokeStyle = `rgba(${COLORS.fireRgb}, 0.34)`;
        c.lineWidth = 0.85;
        c.strokeRect(bx, by, bw, bh);

        // High-craft luminous corner brackets
        c.save();
        c.strokeStyle = COLORS.fire;
        c.lineWidth = 2.2;
        c.lineCap = "square";
        c.shadowColor = `rgba(${COLORS.fireRgb}, 0.55)`;
        c.shadowBlur = 9;
        drawCornerBrackets(c, bx, by, bw, bh, arm);
        c.restore();

        // Precision side midpoint ticks
        c.strokeStyle = `rgba(${COLORS.fireRgb}, 0.72)`;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(bx - 4, cy);
        c.lineTo(bx + 3, cy);
        c.moveTo(bx + bw - 3, cy);
        c.lineTo(bx + bw + 4, cy);
        c.moveTo(cx, by - 4);
        c.lineTo(cx, by + 3);
        c.moveTo(cx, by + bh - 3);
        c.lineTo(cx, by + bh + 4);
        c.stroke();

        // Center target lock ring & core pip
        const ringR = clamp(Math.min(bw, bh) * 0.12, 6, 13);
        c.strokeStyle = `rgba(${COLORS.fireRgb}, ${0.78 * pulse})`;
        c.lineWidth = 1.1;
        c.beginPath();
        c.arc(cx, cy, ringR, 0, Math.PI * 2);
        c.stroke();

        c.fillStyle = COLORS.fireBright;
        c.beginPath();
        c.arc(cx, cy, 2.3, 0, Math.PI * 2);
        c.fill();

        let tag = `FIRE LOCK · ${confPct}%`;
        const dCm = tr.distanceCm ?? (tr.isPrimary ? nav?.standoff_cm : null);
        const distSuffix =
          typeof dCm === "number" && Number.isFinite(dCm) && dCm > 0
            ? ` · ~${(dCm / 30.48).toFixed(2)}FT (${dCm < 20 ? dCm.toFixed(2) : Math.round(dCm)}CM)`
            : "";
        const isConfirming = nav?.action === "CONFIRMING_FIRE";
        const isStandoffLock =
          Boolean(nav?.standoff_locked) ||
          nav?.action === "DRAG_BLANKET_READY" ||
          nav?.action === "FIRE_STANDOFF_HOLD" ||
          isConfirming;
        if (tr.isPrimary && isConfirming) {
          tag = `CONFIRMING FIRE · 0.25 FT · ${confPct}%${distSuffix}`;
        } else if (tr.isPrimary && isStandoffLock) {
          tag = `0.25 FT · AEGIS-DRAG READY · ${confPct}%${distSuffix}`;
        } else {
          tag += distSuffix;
        }
        drawReticleTag(c, hud, bx, by, bh, tag, COLORS.fire, COLORS.fireRgb, 0.86);
      } else if (tr.label === "safe_candle_or_flame") {
        // Emerald calm frame labeled SAFE CANDLE
        const arm = clamp(Math.min(bw, bh) * 0.22, 9, 22);

        drawRoundedRectPath(c, bx, by, bw, bh, 6);
        c.fillStyle = `rgba(${COLORS.candleRgb}, 0.06)`;
        c.fill();
        c.strokeStyle = `rgba(${COLORS.candleRgb}, 0.48)`;
        c.lineWidth = 1.25;
        c.stroke();

        c.strokeStyle = COLORS.candleBright;
        c.lineWidth = 1.8;
        drawCornerBrackets(c, bx - 1, by - 1, bw + 2, bh + 2, arm);

        drawReticleTag(
          c,
          hud,
          bx,
          by,
          bh,
          `SAFE CANDLE · ${confPct}%`,
          COLORS.candle,
          COLORS.candleRgb,
          0.84
        );
      } else if (tr.label === "smoke") {
        // Cool slate segmented frame
        const arm = clamp(Math.min(bw, bh) * 0.2, 8, 20);

        c.fillStyle = `rgba(${COLORS.smokeRgb}, 0.05)`;
        c.fillRect(bx, by, bw, bh);

        c.strokeStyle = `rgba(${COLORS.smokeRgb}, 0.56)`;
        c.lineWidth = 1.1;
        c.setLineDash([5, 4]);
        c.strokeRect(bx, by, bw, bh);
        c.setLineDash([]);

        c.strokeStyle = COLORS.smokeBright;
        c.lineWidth = 1.6;
        drawCornerBrackets(c, bx, by, bw, bh, arm);

        drawReticleTag(
          c,
          hud,
          bx,
          by,
          bh,
          `SMOKE · ${confPct}%`,
          COLORS.smokeBright,
          COLORS.smokeRgb,
          0.82
        );
      } else if (tr.label === "person") {
        // Amber safety bracket
        const arm = clamp(Math.min(bw, bh) * 0.22, 10, 24);
        const holding = nav?.person_clear === false;

        c.fillStyle = `rgba(${COLORS.personRgb}, ${holding ? 0.1 : 0.05})`;
        c.fillRect(bx, by, bw, bh);

        c.strokeStyle = `rgba(${COLORS.personRgb}, 0.42)`;
        c.lineWidth = 1;
        c.strokeRect(bx, by, bw, bh);

        c.strokeStyle = COLORS.person;
        c.lineWidth = 2.1;
        drawCornerBrackets(c, bx, by, bw, bh, arm);

        // Secondary inner safety bracket echo
        c.strokeStyle = `rgba(${COLORS.personRgb}, 0.55)`;
        c.lineWidth = 1;
        drawCornerBrackets(c, bx + 4, by + 4, Math.max(8, bw - 8), Math.max(8, bh - 8), arm * 0.5);

        const pDist =
          typeof tr.distanceCm === "number" && Number.isFinite(tr.distanceCm) && tr.distanceCm > 0
            ? ` · ~${(tr.distanceCm / 30.48).toFixed(1)}FT (${Math.round(tr.distanceCm)}CM)`
            : "";
        const tag = `PERSON · ${confPct}%${pDist}`;
        drawReticleTag(c, hud, bx, by, bh, tag, COLORS.person, COLORS.personRgb, 0.86);
      } else {
        // Obstacles in electric blue #0297DE
        const arm = clamp(Math.min(bw, bh) * 0.2, 8, 22);

        c.fillStyle = `rgba(${COLORS.obstacleRgb}, 0.045)`;
        c.fillRect(bx, by, bw, bh);

        c.strokeStyle = `rgba(${COLORS.obstacleRgb}, 0.34)`;
        c.lineWidth = 0.9;
        c.strokeRect(bx, by, bw, bh);

        c.strokeStyle = COLORS.obstacle;
        c.lineWidth = 1.85;
        drawCornerBrackets(c, bx, by, bw, bh, arm);

        const oDist =
          typeof tr.distanceCm === "number" && Number.isFinite(tr.distanceCm) && tr.distanceCm > 0
            ? ` · ~${(tr.distanceCm / 30.48).toFixed(1)}FT (${Math.round(tr.distanceCm)}CM)`
            : "";
        const tag = `${formatObstacleName(tr.label)} · ${confPct}%${oDist}`;
        drawReticleTag(
          c,
          hud,
          bx,
          by,
          bh,
          tag,
          COLORS.obstacleBright,
          COLORS.obstacleRgb,
          0.82
        );
      }

      c.restore();
    }
  }

  function renderFrame(nowMs) {
    if (!canvasEl || !ctx) return;
    syncCanvasSize();

    const w = canvasCssW;
    const h = canvasCssH;
    ctx.clearRect(0, 0, w, h);

    if (mode === "raw" || w < 2 || h < 2) {
      return;
    }

    const vp = getVideoViewportRect();
    const hudLeft = clamp(vp.vx, 0, w);
    const hudTop = clamp(vp.vy, 0, h);
    const hudRight = clamp(vp.vx + vp.vw, 0, w);
    const hudBottom = clamp(vp.vy + vp.vh, 0, h);
    const hud = {
      x: hudLeft,
      y: hudTop,
      w: Math.max(0, hudRight - hudLeft),
      h: Math.max(0, hudBottom - hudTop),
    };

    if (hud.w < 16 || hud.h < 16) return;

    const nav = latestState?.navigation || {};
    const safety = latestState?.safety || {};
    const timeSec = nowMs * 0.001;

    ctx.save();
    // Clip cleanly to the active video viewport rectangle
    ctx.beginPath();
    ctx.rect(hud.x, hud.y, hud.w, hud.h);
    ctx.clip();

    if (mode === "thermal") {
      drawThermalAtmosphere(ctx, hud, vp, timeSec);
    }

    drawDeadbandCorridor(ctx, hud, vp, nav);
    drawTargetingReticles(ctx, hud, vp, nav, timeSec);
    drawOpticalFrame(ctx, hud, nav, safety, timeSec);
    drawSceneVerifierBadge(ctx, hud, latestState?.scene_verifier);
    drawBearingCompass(ctx, hud, nav);

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Animation Loop Lifecycle
  // -------------------------------------------------------------------------

  const MIN_HUD_FRAME_MS = 22;

  function tick(nowMs) {
    if (disposed) return;
    rafId = null;

    if (mode === "raw" || (typeof document !== "undefined" && document.hidden)) {
      return;
    }

    if (lastRafTs > 0 && nowMs - lastRafTs < MIN_HUD_FRAME_MS) {
      rafId = requestAnimationFrame(tick);
      return;
    }

    const dtSec = lastRafTs > 0 ? Math.min(0.1, (nowMs - lastRafTs) / 1000) : 0.022;
    lastRafTs = nowMs;

    stepInterpolation(dtSec);
    renderFrame(nowMs);

    rafId = requestAnimationFrame(tick);
  }

  function ensureLoopRunning() {
    if (disposed || !canvasEl || !ctx) return;
    if (mode === "raw") {
      stopLoop();
      ctx.clearRect(0, 0, canvasCssW, canvasCssH);
      return;
    }
    if (typeof document !== "undefined" && document.hidden) return;
    if (rafId === null) {
      lastRafTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // -------------------------------------------------------------------------
  // DOM Updates: Metrics, Tags, Waiting Overlay
  // -------------------------------------------------------------------------

  function renderTagStrip(container, items, emptyText, isFireStrip) {
    if (!container) return;
    const list = Array.isArray(items) ? items.slice(0, 6) : [];
    const key =
      list.length === 0
        ? `empty:${emptyText}`
        : list
            .map((d) => `${d.label}:${Math.round((Number(d.confidence) || 0) * 100)}`)
            .join("|");

    if (isFireStrip) {
      if (key === lastFireTagsKey) return;
      lastFireTagsKey = key;
    } else {
      if (key === lastObsTagsKey) return;
      lastObsTagsKey = key;
    }

    if (list.length === 0) {
      container.innerHTML = `<span class="tag muted">${escapeHtml(emptyText)}</span>`;
      return;
    }

    container.innerHTML = list
      .map((d) => {
        const label = String(d.label || "");
        const pct = Math.round(clamp(Number(d.confidence) || 0, 0, 1) * 100);
        const cls =
          label === "dangerous_fire"
            ? "fire"
            : label === "safe_candle_or_flame"
            ? "candle"
            : label === "smoke"
            ? "smoke"
            : label === "person"
            ? "person"
            : "obstacle";
        return `<span class="tag ${cls}" data-label="${escapeHtml(label)}">${escapeHtml(
          formatTagLabel(label)
        )} ${pct}%</span>`;
      })
      .join("");
  }

  function syncWaitingOverlay(frameCount) {
    if (!overlayEl) return;
    const shouldHide = frameCount > 0;
    if (shouldHide === overlayHidden) return;
    overlayHidden = shouldHide;

    if (overlayHideTimer) {
      clearTimeout(overlayHideTimer);
      overlayHideTimer = null;
    }

    if (shouldHide) {
      overlayEl.setAttribute("aria-hidden", "true");
      overlayEl.classList.add("is-hidden");
      overlayEl.style.pointerEvents = "none";
      if (reducedMotion) {
        overlayEl.style.opacity = "0";
        overlayEl.classList.add("hidden");
      } else {
        overlayEl.style.transition = overlayEl.style.transition || "opacity 260ms ease";
        overlayEl.style.opacity = "0";
        overlayHideTimer = setTimeout(() => {
          if (overlayHidden && overlayEl) {
            overlayEl.classList.add("hidden");
          }
        }, 280);
      }
    } else {
      overlayEl.classList.remove("hidden", "is-hidden");
      overlayEl.setAttribute("aria-hidden", "false");
      overlayEl.style.pointerEvents = "";
      overlayEl.style.opacity = "";
    }
  }

  // -------------------------------------------------------------------------
  // Observers & Global Listeners
  // -------------------------------------------------------------------------

  const resizeObserver =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (disposed) return;
          syncCanvasSize();
          if (mode !== "raw") {
            renderFrame(performance.now());
          }
        })
      : null;

  if (resizeObserver) {
    if (canvasEl) resizeObserver.observe(canvasEl);
    if (imgEl && imgEl !== canvasEl) resizeObserver.observe(imgEl);
    if (imgEl?.parentElement && imgEl.parentElement !== canvasEl) {
      resizeObserver.observe(imgEl.parentElement);
    }
  }

  function onWindowResize() {
    if (disposed) return;
    syncCanvasSize();
    if (mode !== "raw") {
      renderFrame(performance.now());
    }
  }

  function onVisibilityChange() {
    if (disposed) return;
    if (document.hidden) {
      stopLoop();
    } else {
      lastRafTs = performance.now();
      ensureLoopRunning();
    }
  }

  function onMotionChange(ev) {
    reducedMotion = Boolean(ev.matches);
  }

  if (typeof window !== "undefined") {
    window.addEventListener("resize", onWindowResize, { passive: true });
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  if (motionQuery) {
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", onMotionChange);
    } else if (typeof motionQuery.addListener === "function") {
      motionQuery.addListener(onMotionChange);
    }
  }

  // -------------------------------------------------------------------------
  // Public API: update(state), setMode(mode), dispose()
  // -------------------------------------------------------------------------

  function update(state) {
    if (disposed || !state) return;
    latestState = state;
    const now = performance.now();

    const frameCount = Number(state.frame_count) || 0;
    const prevFrameCount = lastSeenFrameCount;
    if (frameCount !== lastSeenFrameCount) {
      lastSeenFrameCount = frameCount;
      lastFrameCountAdvanceTs = now;
    }

    // Kick MJPEG once frames first start arriving if <img> hasn't decoded yet
    if (
      imgEl &&
      transportMode === "mjpeg" &&
      prevFrameCount === 0 &&
      frameCount > 0 &&
      imgEl.naturalWidth === 0 &&
      now - mjpegStartedAt > 1200
    ) {
      connectMjpeg(true);
    }

    // Metrics
    if (fpsEl) {
      const fpsText = `${Number(state.fps || 0).toFixed(1)} FPS`;
      if (fpsText !== lastFpsText) {
        lastFpsText = fpsText;
        fpsEl.textContent = fpsText;
      }
    }

    if (msEl) {
      const fireMs = Math.round(Number(state.inference_ms?.fire || 0));
      const obsMs = Math.round(Number(state.inference_ms?.obstacle || 0));
      const rawVerMs = state.inference_ms?.verifier;
      const hasVerifierMs =
        rawVerMs !== undefined &&
        rawVerMs !== null &&
        Number.isFinite(Number(rawVerMs));
      const msText = hasVerifierMs
        ? `Fire: ${fireMs} ms · Obs: ${obsMs} ms · Verifier: ${Math.round(Number(rawVerMs))} ms`
        : `Fire: ${fireMs} ms · Obs: ${obsMs} ms`;
      if (msText !== lastMsText) {
        lastMsText = msText;
        msEl.textContent = msText;
      }
    }

    // Detection tag strips
    renderTagStrip(fireTagsEl, state.fire_detections, "No fire", true);
    renderTagStrip(obsTagsEl, state.obstacle_detections, "Path clear", false);

    // Waiting overlay
    syncWaitingOverlay(frameCount);

    // Update target bearing & reticles
    const nav = state.navigation || {};
    targetBearing = Number.isFinite(Number(nav.bearing_deg))
      ? Number(nav.bearing_deg)
      : 0;

    reconcileDetections(state.fire_detections, state.obstacle_detections, now);

    if (mode !== "raw") {
      ensureLoopRunning();
    }
  }

  function setMode(nextMode) {
    if (disposed) return mode;
    const normalized = String(nextMode || "").trim().toLowerCase();
    if (!VALID_MODES.has(normalized)) return mode;

    mode = normalized;
    syncModeButtonsUI();

    const videoWrap = imgEl?.closest?.(".video-wrap") || canvasEl?.closest?.(".video-wrap");
    if (videoWrap) {
      videoWrap.dataset.hudMode = mode;
    }

    if (canvasEl) {
      if (mode === "raw") {
        canvasEl.style.opacity = "0";
        canvasEl.setAttribute("aria-hidden", "true");
        stopLoop();
        if (ctx) ctx.clearRect(0, 0, canvasCssW, canvasCssH);
      } else {
        canvasEl.style.opacity = "1";
        canvasEl.setAttribute("aria-hidden", "false");
        ensureLoopRunning();
        renderFrame(performance.now());
      }
    }

    return mode;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    stopLoop();
    stopWsCamera();
    clearMjpegTimers();
    stopSnapshotLoop();
    revokeActiveObjectUrl();
    if (wsVideoCanvas && wsVideoCanvas.parentElement) {
      wsVideoCanvas.parentElement.removeChild(wsVideoCanvas);
    }
    wsVideoCanvas = null;
    wsVideoCtx = null;

    if (stallCheckInterval) {
      clearInterval(stallCheckInterval);
      stallCheckInterval = null;
    }
    if (overlayHideTimer) {
      clearTimeout(overlayHideTimer);
      overlayHideTimer = null;
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
    }
    if (imgEl) {
      imgEl.removeEventListener("load", onImgLoad);
      imgEl.removeEventListener("error", onImgError);
    }
    for (const { el, handler } of buttonHandlers) {
      el.removeEventListener("click", handler);
    }
    buttonHandlers.length = 0;

    if (typeof window !== "undefined") {
      window.removeEventListener("resize", onWindowResize);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    if (motionQuery) {
      if (typeof motionQuery.removeEventListener === "function") {
        motionQuery.removeEventListener("change", onMotionChange);
      } else if (typeof motionQuery.removeListener === "function") {
        motionQuery.removeListener(onMotionChange);
      }
    }

    tracks.clear();
    if (ctx && canvasEl) {
      ctx.clearRect(0, 0, canvasCssW, canvasCssH);
    }
  }

  // Initial canvas setup & loop start
  syncCanvasSize();
  ensureLoopRunning();

  return {
    update,
    setMode,
    dispose,
  };
}
