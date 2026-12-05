/**
 * Live Simulated PyroBot 4WD Rover Client (`server/roverSimulator.mjs`)
 *
 * Connects over the real `/ws?role=rover` WebSocket protocol to `server/index.mjs`:
 * - Streams live 320x180 binary PNG camera frames (RGB / Thermal Ironbow-WhiteHot-Arctic / Detection)
 *   rendered with pure Node `zlib.deflateSync` (zero external dependencies) reacting to steering,
 *   standoff distance, fire state, passive AEGIS-DRAG blanket drape, and LED bar.
 * - Simulates 4WD differential drive physics, HC-SR04 standoff, 2x 18650 battery, and thermal cooling.
 * - Runs a local telemetry-grounded On-Car AI responder for bidirectional chat relay testing.
 */

import zlib from "node:zlib";
import WebSocket from "ws";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}

function parseHexRgb(hex) {
  const clean = String(hex || "#000000").replace(/^#/, "");
  const num = Number.parseInt(clean.length === 6 ? clean : "000000", 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function encodeRgbPng(width, height, rgbBytes, textChunks = []) {
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: Truecolor RGB
  ihdr[10] = 0; // compression: deflate
  ihdr[11] = 0; // filter: standard
  ihdr[12] = 0; // interlace: none

  const stride = width * 3;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0; // filter type 0 (None)
    raw.set(rgbBytes.subarray(y * stride, (y + 1) * stride), rowOff + 1);
  }
  const idatData = zlib.deflateSync(raw, { level: 6 });

  const chunks = [PNG_SIGNATURE, makePngChunk("IHDR", ihdr)];
  for (const [key, value] of textChunks) {
    const payload = Buffer.concat([
      Buffer.from(String(key).slice(0, 79), "latin1"),
      Buffer.from([0]),
      Buffer.from(String(value), "latin1"),
    ]);
    chunks.push(makePngChunk("tEXt", payload));
  }
  chunks.push(makePngChunk("IDAT", idatData), makePngChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

function clamp(n, min, max, fallback = min) {
  const num = Number(n);
  if (!Number.isFinite(num)) return Math.max(min, Math.min(max, fallback));
  return Math.max(min, Math.min(max, num));
}

function mixDifferentialDrive(throttle, steer, speedLimit) {
  const rawLeft = throttle + steer * 0.7;
  const rawRight = throttle - steer * 0.7;
  const peak = Math.max(1, Math.abs(rawLeft), Math.abs(rawRight));
  return {
    left: clamp((rawLeft / peak) * speedLimit, -1, 1, 0),
    right: clamp((rawRight / peak) * speedLimit, -1, 1, 0),
  };
}

function easeGentleSCurve(t) {
  const u = clamp(t, 0, 1);
  // Smooth Hermite S-curve (3u^2 - 2u^3) for unhurried start, readable mid-arc, and soft settle
  return u * u * (3 - 2 * u);
}

const AUTO_DEPLOY_CONFIDENCE_THRESHOLD = 20;
const AUTO_DEPLOY_HOLD_MS = 1800;
const DEPLOY_DURATION_MS = 2200;
const DEPLOY_TICK_MS = 100;
const DEPLOY_EXTINGUISH_PROGRESS = 0.68;

export function createRoverSimulator({ wsUrl, pairingCode } = {}) {
  let resolvedWsUrl = wsUrl;
  if (pairingCode && resolvedWsUrl) {
    try {
      const parsed = new URL(resolvedWsUrl);
      if (!parsed.searchParams.has("code")) {
        parsed.searchParams.set("code", String(pairingCode));
      }
      resolvedWsUrl = parsed.toString();
    } catch {
      const sep = resolvedWsUrl.includes("?") ? "&" : "?";
      resolvedWsUrl = `${resolvedWsUrl}${sep}code=${encodeURIComponent(String(pairingCode))}`;
    }
  }

  let ws = null;
  let tickTimer = null;
  let frameTimer = null;
  let deployTimer = null;
  const replyTimers = new Set();
  let running = false;
  let alertSeq = 0;

  function clearAllTimers() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (frameTimer) {
      clearInterval(frameTimer);
      frameTimer = null;
    }
    if (deployTimer) {
      clearInterval(deployTimer);
      deployTimer = null;
    }
    for (const timer of replyTimers) clearTimeout(timer);
    replyTimers.clear();
  }

  const sim = {
    xOffset: 0,
    standoffCm: 42,
    throttle: 0,
    steer: 0,
    speedLimit: 0.65,
    motorLeftPct: 0,
    motorRightPct: 0,
    ledBarOn: true,
    manualStop: false,
    fireActive: true,
    fireExtinguished: null,
    blanketLoaded: true,
    passiveDragReady: true,
    deploying: false,
    deployProgress: 0,
    status: "fire_detected",
    peakTempC: 482,
    ambientTempC: 24.4,
    confidence: 86.2,
    inferenceMs: 17.8,
    batteryFloat: 86.0,
    batteryPct: 86,
    batteryV: 7.92,
    wifiRssi: -47,
    visionMode: "detection",
    palette: "ironbow",
    sensitivity: "medium",
    phase: 0,
    fireStartedAt: Date.now(),
    confidenceHoldSince: null,
    fireAlertEmitted: false,
  };

  function computeConfidence() {
    if (!sim.fireActive) {
      return Math.round(clamp(2.4 + Math.sin(sim.phase * 1.1) * 0.7, 0.5, 8.9) * 10) / 10;
    }
    const sensBias = sim.sensitivity === "high" ? 1.8 : sim.sensitivity === "low" ? -3.4 : 0;
    const distPenalty = Math.max(0, (sim.standoffCm - 65) * 0.14);
    const steerPenalty = Math.abs(sim.xOffset) * 0.12;
    const elapsedSec = Math.max(0, (Date.now() - sim.fireStartedAt) / 1000);
    const ramp = clamp(elapsedSec / 0.9, 0, 1);
    const baseConf = 84.5 + ramp * 11.9;
    const jitter = Math.sin(sim.phase * 2.3) * 0.45;
    return Math.round(clamp(baseConf + sensBias - distPenalty - steerPenalty + jitter, 62, 99.4) * 10) / 10;
  }

  function emitAlert({ level, code, title, detail, fireDetected, confidence, autonomous }) {
    alertSeq += 1;
    const alert = {
      id: `alert-${Date.now()}-${alertSeq}`,
      ...(code ? { code } : {}),
      level,
      title,
      detail,
      fireDetected: Boolean(fireDetected),
      confidence:
        typeof confidence === "number" && Number.isFinite(confidence)
          ? Math.round(clamp(confidence, 0, 100) * 10) / 10
          : sim.confidence,
      autonomous: Boolean(autonomous),
      timestamp: new Date().toISOString(),
    };
    sendJson({ type: "alert", alert });
    return alert;
  }

  const FRAME_W = 320;
  const FRAME_H = 180;
  const frameRgb = new Uint8Array(FRAME_W * FRAME_H * 3);

  function blendPixel(x, y, r, g, b, alpha = 1) {
    if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H || alpha <= 0) return;
    const idx = (y * FRAME_W + x) * 3;
    if (alpha >= 0.999) {
      frameRgb[idx] = r;
      frameRgb[idx + 1] = g;
      frameRgb[idx + 2] = b;
      return;
    }
    const inv = 1 - alpha;
    frameRgb[idx] = Math.round(frameRgb[idx] * inv + r * alpha);
    frameRgb[idx + 1] = Math.round(frameRgb[idx + 1] * inv + g * alpha);
    frameRgb[idx + 2] = Math.round(frameRgb[idx + 2] * inv + b * alpha);
  }

  function fillRect(x0, y0, w, h, rgb, alpha = 1) {
    const startX = Math.max(0, Math.round(x0));
    const endX = Math.min(FRAME_W - 1, Math.round(x0 + w - 1));
    const startY = Math.max(0, Math.round(y0));
    const endY = Math.min(FRAME_H - 1, Math.round(y0 + h - 1));
    const [r, g, b] = rgb;
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        blendPixel(x, y, r, g, b, alpha);
      }
    }
  }

  function strokeRect(x0, y0, w, h, rgb, thickness = 1, dashed = false) {
    const sx = Math.round(x0);
    const sy = Math.round(y0);
    const ex = Math.round(x0 + w);
    const ey = Math.round(y0 + h);
    const [r, g, b] = rgb;
    for (let x = sx; x <= ex; x++) {
      if (dashed && Math.floor((x - sx) / 5) % 2 === 1) continue;
      for (let t = 0; t < thickness; t++) {
        blendPixel(x, sy + t, r, g, b, 1);
        blendPixel(x, ey - t, r, g, b, 1);
      }
    }
    for (let y = sy; y <= ey; y++) {
      if (dashed && Math.floor((y - sy) / 5) % 2 === 1) continue;
      for (let t = 0; t < thickness; t++) {
        blendPixel(sx + t, y, r, g, b, 1);
        blendPixel(ex - t, y, r, g, b, 1);
      }
    }
  }

  function fillEllipse(cx, cy, rx, ry, rgb, alpha = 1, radialFalloff = false) {
    if (rx <= 0 || ry <= 0) return;
    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(FRAME_W - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(FRAME_H - 1, Math.ceil(cy + ry));
    const [r, g, b] = rgb;
    for (let y = minY; y <= maxY; y++) {
      const dy = (y - cy) / ry;
      const dy2 = dy * dy;
      if (dy2 > 1) continue;
      for (let x = minX; x <= maxX; x++) {
        const dx = (x - cx) / rx;
        const d2 = dx * dx + dy2;
        if (d2 <= 1) {
          const a = radialFalloff ? alpha * Math.max(0, 1 - Math.sqrt(d2)) : alpha;
          blendPixel(x, y, r, g, b, a);
        }
      }
    }
  }

  function renderLiveCameraPng() {
    const cx = Math.round(FRAME_W * 0.52 - sim.xOffset * 1.4);
    const scale = clamp(42 / Math.max(20, sim.standoffCm), 0.55, 1.55);
    const panRx = Math.round(39 * scale);
    const panRy = Math.round(11 * scale);
    const panY = Math.round(118 + (scale - 1) * 13);
    const flicker = Math.sin(sim.phase * 5.2) * 3.5;
    const flameH = Math.round((48 + flicker) * scale);
    const isThermal = sim.visionMode === "thermal";
    const isDetection = sim.visionMode === "detection";

    const paletteHexes =
      sim.palette === "white_hot"
        ? ["#07080a", "#3d424b", "#9ca4b0", "#f3f4f6", "#ffffff"]
        : sim.palette === "arctic"
          ? ["#050914", "#0f3159", "#1d7cb5", "#7fd4ff", "#fff5d6"]
          : ["#080517", "#3d0d5e", "#b3243b", "#ff6a1a", "#fff2a6"];
    const pal = paletteHexes.map(parseHexRgb);

    const paletteLabel =
      sim.palette === "white_hot"
        ? "WHITE HOT"
        : sim.palette === "arctic"
          ? "ARCTIC"
          : "IRONBOW";
    const modeHudLabel = isThermal ? `THERMAL (${paletteLabel})` : sim.visionMode.toUpperCase();

    const bgTop = isThermal ? pal[0] : parseHexRgb(sim.ledBarOn ? "#0d1118" : "#05070a");
    const bgBot = isThermal ? pal[1] : parseHexRgb(sim.ledBarOn ? "#1b2029" : "#0d1015");
    const counterRgb = isThermal ? pal[1] : parseHexRgb("#1d222c");
    const panRgb = isThermal ? pal[2] : parseHexRgb("#353c48");
    const panRimRgb = isThermal ? pal[3] : parseHexRgb("#737d8c");

    // 1. Background wall gradient + countertop lower deck
    const counterY = 104;
    for (let y = 0; y < FRAME_H; y++) {
      let r;
      let g;
      let b;
      if (y < counterY) {
        const t = y / counterY;
        r = Math.round(bgTop[0] + (bgBot[0] - bgTop[0]) * t);
        g = Math.round(bgTop[1] + (bgBot[1] - bgTop[1]) * t);
        b = Math.round(bgTop[2] + (bgBot[2] - bgTop[2]) * t);
        if (y === 34 || y === 56 || y === 78 || y === 100) {
          r = Math.min(255, r + 10);
          g = Math.min(255, g + 10);
          b = Math.min(255, b + 12);
        }
      } else if (y === counterY) {
        r = Math.min(255, counterRgb[0] + 28);
        g = Math.min(255, counterRgb[1] + 28);
        b = Math.min(255, counterRgb[2] + 30);
      } else {
        r = counterRgb[0];
        g = counterRgb[1];
        b = counterRgb[2];
      }
      const rowStart = y * FRAME_W * 3;
      for (let x = 0; x < FRAME_W; x++) {
        const off = rowStart + x * 3;
        frameRgb[off] = r;
        frameRgb[off + 1] = g;
        frameRgb[off + 2] = b;
      }
    }

    // 2. Burner base, skillet rim & body, and skillet handle
    fillEllipse(cx, panY + 7, Math.round(panRx * 1.18), Math.round(panRy * 1.25), [7, 8, 11], 1);
    fillEllipse(cx, panY + 2, panRx + 1, panRy + 1, panRimRgb, 1);
    fillEllipse(cx, panY + 2, Math.max(2, panRx - 2), Math.max(2, panRy - 2), panRgb, 1);
    const handleLen = Math.round(34 * scale);
    for (let i = 0; i < handleLen; i++) {
      const hx = cx + panRx - 2 + i;
      const hy = Math.round(panY + 1 - (i / Math.max(1, handleLen)) * 7 * scale);
      fillRect(hx, hy - 1, 2, 3, panRimRgb, 1);
    }

    // 3. Active flame OR passive AEGIS-DRAG fiberglass blanket
    if (sim.fireActive) {
      const glowRgb = isThermal ? pal[3] : [255, 118, 28];
      const outerRgb = isThermal ? pal[3] : [255, 92, 16];
      const coreRgb = isThermal ? pal[4] : [255, 224, 128];
      fillEllipse(cx, panY - 4, Math.round(panRx * 1.35), Math.round(panRy * 1.9), glowRgb, 0.72, true);
      for (let dy = 0; dy < flameH; dy++) {
        const u = dy / Math.max(1, flameH);
        const halfW = Math.max(1, Math.round((1 - u * u) * 20 * scale));
        const sway = Math.round(Math.sin(sim.phase * 5.2 + u * 3.1) * 2.5 * u);
        fillRect(cx - halfW + sway, panY - dy, halfW * 2, 1, outerRgb, 0.92);
        if (u < 0.72) {
          const coreW = Math.max(1, Math.round((1 - (u / 0.72) ** 2) * 10 * scale));
          fillRect(cx - coreW + sway, panY - dy, coreW * 2, 1, coreRgb, 0.95);
        }
      }
    } else if (!sim.blanketLoaded) {
      fillEllipse(
        cx,
        panY - 1,
        Math.round(panRx * 1.28),
        Math.round(panRy * 1.35),
        isThermal ? pal[2] : [216, 211, 200],
        0.96,
      );
      fillEllipse(
        cx,
        panY - 1,
        Math.round(panRx * 1.15),
        Math.round(panRy * 1.1),
        isThermal ? pal[3] : [235, 230, 220],
        0.45,
      );
    }

    // Passive AEGIS-DRAG glide overlay during active smother pass
    if (sim.deployProgress > 0.01 && sim.blanketLoaded) {
      const p = clamp(sim.deployProgress, 0, 1);
      const dragY = Math.round(panY + 23 * (1 - p) - 1);
      const blanketW = Math.round(panRx * (0.85 + 0.43 * p));
      const blanketH = Math.round(panRy * (0.85 + 0.5 * p));
      fillEllipse(
        cx,
        dragY,
        blanketW,
        blanketH,
        isThermal ? pal[2] : [216, 211, 200],
        0.92,
      );
    }

    // 4. Detection bounding box OR Thermal crosshair + right-edge FLIR scale bar
    if (isDetection && sim.fireActive) {
      const boxX = Math.round(cx - panRx * 0.92);
      const boxY = Math.round(panY - flameH - 9);
      const boxW = Math.round(panRx * 1.84);
      const boxH = Math.round(flameH + panRy + 13);
      strokeRect(boxX, boxY, boxW, boxH, [255, 106, 26], 2, true);
      fillRect(boxX, Math.max(6, boxY - 11), Math.min(92, boxW), 10, [255, 106, 26], 1);
    } else if (isThermal) {
      const targetY = Math.round(panY - flameH * 0.35);
      fillRect(cx - 8, targetY, 17, 1, [255, 255, 255], 0.9);
      fillRect(cx, targetY - 8, 1, 17, [255, 255, 255], 0.9);
      const barX = FRAME_W - 16;
      const barTop = 28;
      const barH = 96;
      for (let i = 0; i < barH; i++) {
        const norm = 1 - i / Math.max(1, barH - 1);
        const scaled = norm * (pal.length - 1);
        const lo = Math.min(pal.length - 1, Math.floor(scaled));
        const hi = Math.min(pal.length - 1, lo + 1);
        const f = scaled - lo;
        const rgb = [
          Math.round(pal[lo][0] + (pal[hi][0] - pal[lo][0]) * f),
          Math.round(pal[lo][1] + (pal[hi][1] - pal[lo][1]) * f),
          Math.round(pal[lo][2] + (pal[hi][2] - pal[lo][2]) * f),
        ];
        fillRect(barX, barTop + i, 8, 1, rgb, 1);
      }
      strokeRect(barX, barTop, 8, barH, [220, 224, 232], 1, false);
    }

    // 5. Status pill (top-left) + mode pill (top-right)
    const statusBadgeRgb = parseHexRgb(
      sim.manualStop
        ? "#dc2626"
        : sim.deploying
          ? "#f59e0b"
          : sim.fireActive
            ? "#FF6A1A"
            : "#22c55e",
    );
    const statusText = sim.manualStop
      ? "E-STOP LATCHED"
      : sim.deploying
        ? "AEGIS-DRAG ACTIVE"
        : sim.fireActive
          ? "FIRE DETECTED"
          : !sim.blanketLoaded
            ? "SMOTHERED"
            : "ALL CLEAR";

    fillRect(7, 7, 108, 13, [5, 6, 8], 0.8);
    fillEllipse(14, 13, 3, 3, statusBadgeRgb, 1);
    fillRect(FRAME_W - 124, 7, 117, 13, [5, 6, 8], 0.8);
    fillRect(FRAME_W - 118, 12, 24, 3, isThermal ? pal[3] : isDetection ? [255, 106, 26] : [154, 163, 174], 0.9);

    const hudMeta = JSON.stringify({
      hud: `UNO Q CSI · ${statusText}`,
      mode: modeHudLabel,
      visionMode: sim.visionMode,
      palette: sim.palette,
      paletteStops: paletteHexes,
      fireActive: sim.fireActive,
      confidence: sim.confidence,
      peakTempC: Math.round(sim.peakTempC),
      standoffCm: Math.round(sim.standoffCm),
      passiveDragReady: sim.passiveDragReady,
    });

    const pngBuf = encodeRgbPng(FRAME_W, FRAME_H, frameRgb, [["PyroMeta", hudMeta]]);
    return pngBuf.toString("base64");
  }

  function answerOnCarAi(text) {
    const q = String(text || "").toLowerCase();
    const conf = `${sim.confidence.toFixed(1)}%`;
    const temp = `${Math.round(sim.peakTempC)}°C`;
    const amb = `${sim.ambientTempC.toFixed(1)}°C`;
    const standoff = `${Math.round(sim.standoffCm)} cm`;
    const modeDesc =
      sim.visionMode === "thermal"
        ? `thermal (${sim.palette.replace("_", " ")})`
        : sim.visionMode;

    if (sim.manualStop) {
      return `Emergency Stop is latched on the UNO Q hardware interlock. All 4WD drive motors and autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% AEGIS-DRAG floor-drag smothering are frozen (reading ${temp}, standoff ${standoff}, vision ${modeDesc}). Clear E-stop to resume monitoring.`;
    }
    if (/(see|camera|vision|look|detect|status|report|scan|mode|palette|led)/.test(q)) {
      if (sim.fireActive) {
        return `On-device UNO Q vision (${modeDesc}, sensitivity ${sim.sensitivity}, LED bar ${sim.ledBarOn ? "on" : "off"}) sees an active small fire at ${standoff} standoff (${conf} confidence, peak ${temp}, ambient ${amb}, inference ${sim.inferenceMs.toFixed(1)} ms). Passive AEGIS-DRAG blanket is ${sim.passiveDragReady ? `ready for autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% 4WD floor-drag smothering` : "already draped over the fire"}.`;
      }
      return `Camera feed (${modeDesc}) is all clear at ${standoff} standoff (confidence ${conf}, surface ${temp}, ambient ${amb}). ${!sim.blanketLoaded ? "Previous fire was smothered by the 100% passive AEGIS-DRAG floor-dragging fiberglass blanket." : "No active flame detected."}`;
    }
    if (/(temp|heat|hot|thermal|degree|cool)/.test(q)) {
      return `Radiometric thermal peak is ${temp} against ${amb} kitchen ambient in ${modeDesc} view (${sim.fireActive ? "active flame" : "post-smother cooling"}).`;
    }
    if (/(standoff|distance|close|far|ultrasonic|hc-sr04)/.test(q)) {
      return `Front HC-SR04 ultrasonic standoff reads ${standoff} (target 0.25 ft / 7.62 cm exact camera-to-fire stop so the front yellow fire blanket covers the fire directly). Lateral offset is ${sim.xOffset >= 0 ? "+" : ""}${sim.xOffset.toFixed(1)} cm.`;
    }
    if (/(battery|power|volt|wifi|signal|health|self.?test|motor|drive)/.test(q)) {
      return `System self-check nominal: 2× 18650 pack at ${sim.batteryPct}% (${sim.batteryV.toFixed(2)} V), Wi-Fi ${sim.wifiRssi} dBm, 4WD motors L:${sim.motorLeftPct}% / R:${sim.motorRightPct}%, AEGIS-DRAG passive blanket ${sim.passiveDragReady ? "ready" : "deployed"} (zero arm motors), vision ${modeDesc}, E-stop clear.`;
    }
    if (/(deploy|blanket|smother|extinguish|drag|aegis)/.test(q)) {
      if (!sim.blanketLoaded) {
        return `The 100% passive AEGIS-DRAG 14×14″ woven fiberglass fire blanket is already draped over the fire source (current peak ${temp}, status ${sim.status}). Reset passive drag state for the next run.`;
      }
      return `Pyro uses a 100% passive AEGIS-DRAG floor-dragging fire blanket with zero arm motors or servos. Above ${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% fire confidence, the 4WD chassis drives cleanly to drag the trailing fiberglass blanket across the fire and smother it (current confidence ${conf}, peak ${temp}, standoff ${standoff}).`;
    }
    if (/(water|spill|clean|extinguisher)/.test(q)) {
      return `Pyro uses a dry passive 14×14″ fiberglass floor-dragging blanket (AEGIS-DRAG) for small contained fires only — zero water on grease and no spill cleanup. For large or spreading fires, evacuate and use a UL-listed Class K extinguisher.`;
    }
    return `UNO Q on-car AI received “${text.slice(0, 80)}”. Live readout (${modeDesc}): ${sim.fireActive ? "active fire" : !sim.blanketLoaded ? "smothered" : "all clear"}, confidence ${conf}, peak ${temp} (ambient ${amb}), standoff ${standoff}, AEGIS-DRAG ${sim.passiveDragReady ? "ready" : "deployed"}, battery ${sim.batteryPct}% (${sim.batteryV.toFixed(2)} V). Autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% protection active.`;
  }

  function sendJson(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(obj));
      } catch {
        // ignore closed socket race
      }
    }
  }

  function buildTelemetryPayload() {
    return {
      status: sim.manualStop ? "estop_latched" : sim.status,
      fireActive: sim.fireActive,
      fireExtinguished: sim.fireExtinguished,
      blanketLoaded: sim.blanketLoaded,
      passiveDragReady: sim.passiveDragReady,
      deploying: sim.deploying,
      confidence: sim.confidence,
      peakTempC: Math.round(sim.peakTempC * 10) / 10,
      ambientTempC: sim.ambientTempC,
      standoffCm: Math.round(sim.standoffCm),
      xOffsetCm: Math.round(sim.xOffset * 10) / 10,
      deployProgress: Math.round(sim.deployProgress * 1000) / 1000,
      ledBarOn: sim.ledBarOn,
      throttle: sim.throttle,
      steer: sim.steer,
      inferenceMs: sim.inferenceMs,
      batteryPct: sim.batteryPct,
      batteryV: sim.batteryV,
      wifiRssi: sim.wifiRssi,
      motorLeftPct: sim.motorLeftPct,
      motorRightPct: sim.motorRightPct,
      autoDeployThresholdPct: AUTO_DEPLOY_CONFIDENCE_THRESHOLD,
      detections: sim.fireActive
        ? [
            {
              label: "pan_fire",
              confidence: sim.confidence,
              tempC: Math.round(sim.peakTempC),
              standoffCm: Math.round(sim.standoffCm),
            },
          ]
        : [],
    };
  }

  function emitTelemetry() {
    sendJson({
      type: "telemetry",
      payload: buildTelemetryPayload(),
    });
  }

  function emitCameraFrame() {
    if (!running || !ws || ws.readyState !== WebSocket.OPEN) return;
    sendJson({
      type: "camera_frame",
      mime: "image/png",
      width: FRAME_W,
      height: FRAME_H,
      data: renderLiveCameraPng(),
    });
  }

  function startPassiveDragSmother({ autonomous = true } = {}) {
    if (!running || sim.manualStop || sim.deploying || !sim.blanketLoaded) {
      return false;
    }
    if (deployTimer) {
      clearInterval(deployTimer);
      deployTimer = null;
    }

    const startProgress = clamp(sim.deployProgress, 0, 0.99);
    const remainingDurationMs = Math.max(120, Math.round(DEPLOY_DURATION_MS * (1 - startProgress)));
    const deployStartedAt = Date.now();

    sim.deploying = true;
    sim.confidenceHoldSince = null;
    sim.throttle = 0.45;
    sim.steer = 0;
    sim.motorLeftPct = 35;
    sim.motorRightPct = 35;
    sim.status = "deploying";
    sim.fireExtinguished = null;
    sim.deployProgress = startProgress;

    emitAlert({
      level: "deploy",
      code: autonomous ? "autonomous_deploy" : "manual_deploy",
      title: autonomous
        ? `Autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% AEGIS-DRAG pass triggered`
        : "AEGIS-DRAG passive floor-drag smother triggered",
      detail: autonomous
        ? `Vision confidence ${sim.confidence.toFixed(1)}% exceeded ${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% threshold. 4WD chassis dragging passive fiberglass fire blanket across the flame (zero arm motors).`
        : "Direct passive floor-drag smother command accepted. 4WD chassis dragging AEGIS-DRAG fire blanket across the flame.",
      fireDetected: sim.fireActive,
      confidence: sim.confidence,
      autonomous,
    });
    emitTelemetry();
    emitCameraFrame();

    deployTimer = setInterval(() => {
      if (!running || sim.manualStop) {
        if (deployTimer) {
          clearInterval(deployTimer);
          deployTimer = null;
        }
        sim.deploying = false;
        return;
      }

      const elapsedRatio = clamp((Date.now() - deployStartedAt) / remainingDurationMs, 0, 1);
      const easedRatio = easeGentleSCurve(elapsedRatio);
      const rawProgress = clamp(startProgress + (1 - startProgress) * easedRatio, 0, 1);
      const finished = elapsedRatio >= 1 || rawProgress >= 0.9995;
      const progress = finished ? 1 : Math.min(0.999, Math.max(sim.deployProgress, Math.round(rawProgress * 1000) / 1000));
      sim.deployProgress = progress;
      sim.standoffCm = Math.round(clamp(42 - progress * 34.38, 7.62, 42) * 100) / 100;

      let fireJustExtinguished = false;
      if (progress >= DEPLOY_EXTINGUISH_PROGRESS && sim.fireActive) {
        sim.fireActive = false;
        sim.fireExtinguished = true;
        sim.confidence = computeConfidence();
        fireJustExtinguished = true;
      }

      if (finished) {
        if (deployTimer) {
          clearInterval(deployTimer);
          deployTimer = null;
        }
        sim.deploying = false;
        sim.deployProgress = 1;
        sim.throttle = 0;
        sim.steer = 0;
        sim.motorLeftPct = 0;
        sim.motorRightPct = 0;
        sim.blanketLoaded = false;
        sim.passiveDragReady = false;
        sim.fireActive = false;
        sim.fireExtinguished = true;
        sim.status = "fire_smothered";
        sim.confidence = computeConfidence();
        emitTelemetry();
        emitCameraFrame();
        emitAlert({
          level: "clear",
          code: "fire_smothered",
          title: "Fire smothered — All clear",
          detail: `AEGIS-DRAG passive yellow fiberglass fire blanket sealed directly over the flame at 0.25 ft (7.62 cm) camera-to-fire stop. Confidence dropped to ${sim.confidence.toFixed(1)}%.`,
          fireDetected: false,
          confidence: sim.confidence,
          autonomous,
        });
        sendJson({
          type: "ai_reply",
          text: `Passive AEGIS-DRAG 14×14″ fiberglass blanket ${autonomous ? "autonomously " : ""}dragged across the fire via 4WD chassis. Fire smothered — all clear (${sim.confidence.toFixed(1)}% confidence).`,
          telemetry: buildTelemetryPayload(),
        });
        return;
      }

      emitTelemetry();
      if (fireJustExtinguished) {
        emitCameraFrame();
      }
    }, DEPLOY_TICK_MS);
    deployTimer.unref?.();
    return true;
  }

  function engageEstop(reason = "Operator emergency stop") {
    if (deployTimer) {
      clearInterval(deployTimer);
      deployTimer = null;
    }
    const wasDeploying = sim.deploying;
    sim.deploying = false;
    sim.manualStop = true;
    sim.confidenceHoldSince = null;
    sim.throttle = 0;
    sim.steer = 0;
    sim.motorLeftPct = 0;
    sim.motorRightPct = 0;
    sim.status = "estop_latched";

    emitAlert({
      level: "estop",
      code: "estop_engaged",
      title: "Emergency stop engaged",
      detail: wasDeploying
        ? `${reason}. 4WD AEGIS-DRAG smother pass frozen at ${Math.round(sim.deployProgress * 100)}% and autonomous drive locked out.`
        : `${reason}. All 4WD motors halted and autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% smothering locked out until cleared.`,
      fireDetected: sim.fireActive,
      confidence: sim.confidence,
      autonomous: false,
    });
    emitTelemetry();
    emitCameraFrame();
  }

  function releaseEstop() {
    sim.manualStop = false;
    sim.confidenceHoldSince =
      sim.fireActive && sim.blanketLoaded && sim.confidence > AUTO_DEPLOY_CONFIDENCE_THRESHOLD
        ? Date.now()
        : null;
    const wasSmothered =
      sim.fireExtinguished === true || !sim.blanketLoaded || !sim.passiveDragReady;
    sim.status = sim.fireActive
      ? "fire_detected"
      : wasSmothered
        ? "fire_smothered"
        : "all_clear";

    emitAlert({
      level: "info",
      code: "estop_cleared",
      title: "Emergency stop cleared",
      detail: `Emergency stop released. Autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% fire monitoring resumed.`,
      fireDetected: sim.fireActive,
      confidence: sim.confidence,
      autonomous: false,
    });
    emitTelemetry();
    emitCameraFrame();
  }

  function handleCommand(cmdMsg) {
    const cmd = String(cmdMsg.cmd || "").toLowerCase();
    if (cmd === "estop") {
      if (cmdMsg.engaged === false) {
        releaseEstop();
      } else {
        engageEstop(typeof cmdMsg.reason === "string" && cmdMsg.reason.trim() ? cmdMsg.reason.trim() : "Operator emergency stop");
      }
      return;
    }
    if (cmd === "clear_estop") {
      releaseEstop();
      return;
    }
    if (cmd === "vision_mode") {
      const mode = String(cmdMsg.mode || "detection").toLowerCase();
      if (mode === "rgb" || mode === "thermal" || mode === "detection") {
        sim.visionMode = mode;
        emitCameraFrame();
      }
      return;
    }
    if (cmd === "thermal_palette") {
      const palette = String(cmdMsg.palette || "ironbow")
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
      if (palette === "ironbow" || palette === "white_hot" || palette === "arctic") {
        sim.palette = palette;
        emitCameraFrame();
      }
      return;
    }
    if (cmd === "sensitivity") {
      const level = String(cmdMsg.level || "medium").toLowerCase();
      if (level === "low" || level === "medium" || level === "high") {
        sim.sensitivity = level;
        sim.confidence = computeConfidence();
        emitTelemetry();
        emitCameraFrame();
      }
      return;
    }
    if (cmd === "led_bar" || cmd === "led") {
      sim.ledBarOn = Boolean(cmdMsg.enabled ?? cmdMsg.on);
      emitTelemetry();
      emitCameraFrame();
      return;
    }
    if (cmd === "confirm_extinguished") {
      sim.fireExtinguished = Boolean(cmdMsg.extinguished);
      if (sim.fireExtinguished) {
        sim.fireActive = false;
        sim.blanketLoaded = false;
        sim.passiveDragReady = false;
        sim.deploying = false;
        sim.deployProgress = 1;
        sim.status = "fire_smothered";
      } else {
        sim.fireActive = true;
        sim.fireStartedAt = Date.now();
        sim.status = "fire_detected";
      }
      sim.confidence = computeConfidence();
      emitTelemetry();
      emitCameraFrame();
      return;
    }
    if (cmd === "ignite_test") {
      if (deployTimer) {
        clearInterval(deployTimer);
        deployTimer = null;
      }
      sim.deploying = false;
      sim.fireActive = true;
      sim.fireExtinguished = null;
      sim.blanketLoaded = true;
      sim.passiveDragReady = true;
      sim.deployProgress = 0;
      sim.standoffCm = 42;
      sim.peakTempC = 482;
      sim.fireStartedAt = Date.now();
      sim.status = sim.manualStop ? "estop_latched" : "fire_detected";
      sim.confidence = computeConfidence();
      sim.fireAlertEmitted = true;
      sim.confidenceHoldSince =
        !sim.manualStop && sim.confidence > AUTO_DEPLOY_CONFIDENCE_THRESHOLD ? Date.now() : null;
      emitAlert({
        level: "fire",
        code: "fire_detected",
        title: "Pan fire detected",
        detail: `Live pan fire ignited (${sim.confidence.toFixed(1)}% confidence, ${Math.round(sim.peakTempC)}°C). Autonomous AEGIS-DRAG passive smother armed above ${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}%.`,
        fireDetected: true,
        confidence: sim.confidence,
        autonomous: true,
      });
      emitTelemetry();
      emitCameraFrame();
      return;
    }
    if (cmd === "reload_blanket" || cmd === "reset_drag" || cmd === "reset_passive_drag") {
      if (deployTimer) {
        clearInterval(deployTimer);
        deployTimer = null;
      }
      sim.deploying = false;
      sim.fireActive = false;
      sim.fireExtinguished = null;
      sim.blanketLoaded = true;
      sim.passiveDragReady = true;
      sim.deployProgress = 0;
      sim.standoffCm = 42;
      sim.throttle = 0;
      sim.steer = 0;
      sim.motorLeftPct = 0;
      sim.motorRightPct = 0;
      sim.peakTempC = 26.5;
      sim.confidenceHoldSince = null;
      sim.fireAlertEmitted = false;
      sim.status = sim.manualStop ? "estop_latched" : "all_clear";
      sim.confidence = computeConfidence();
      emitAlert({
        level: "clear",
        code: "all_clear",
        title: "AEGIS-DRAG reset — All clear",
        detail: "Passive 14×14″ fiberglass floor-dragging blanket reset and ready. Calm monitoring active.",
        fireDetected: false,
        confidence: sim.confidence,
        autonomous: false,
      });
      emitTelemetry();
      emitCameraFrame();
      return;
    }
    if (sim.manualStop) return;

    if (cmd === "stop") {
      sim.throttle = 0;
      sim.steer = 0;
      sim.motorLeftPct = 0;
      sim.motorRightPct = 0;
      emitTelemetry();
      return;
    }
    if (cmd === "drive") {
      sim.throttle = clamp(cmdMsg.throttle ?? 0, -1, 1, 0);
      sim.steer = clamp(cmdMsg.steer ?? 0, -1, 1, 0);
      if (typeof cmdMsg.speedLimit === "number" && Number.isFinite(cmdMsg.speedLimit)) {
        sim.speedLimit = clamp(cmdMsg.speedLimit, 0.2, 1.0, sim.speedLimit);
      }
      const { left, right } = mixDifferentialDrive(sim.throttle, sim.steer, sim.speedLimit);
      sim.motorLeftPct = Math.round(left * 100);
      sim.motorRightPct = Math.round(right * 100);
      emitTelemetry();
      return;
    }
    if (cmd === "deploy_blanket") {
      startPassiveDragSmother({ autonomous: Boolean(cmdMsg.autonomous) });
    }
  }

  function start() {
    return new Promise((resolve, reject) => {
      running = true;
      let settled = false;
      const socket = new WebSocket(resolvedWsUrl);
      ws = socket;

      const finishStart = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      socket.on("close", () => {
        running = false;
        clearAllTimers();
        if (ws === socket) {
          ws = null;
        }
      });

      socket.once("open", () => {
        if (!running) {
          try {
            socket.terminate();
          } catch {
            // ignore
          }
          finishStart();
          return;
        }
        sim.fireStartedAt = Date.now();
        sim.confidence = computeConfidence();
        sendJson({
          type: "hello",
          name: "PyroBot 4WD Simulator (UNO Q · AEGIS-DRAG)",
          board: "Qualcomm Arduino UNO Q",
          firmware: "pyro-sim-3.0-aegis-drag",
          isSimulator: true,
        });
        emitTelemetry();
        emitCameraFrame();
        if (sim.fireActive && !sim.fireAlertEmitted) {
          sim.fireAlertEmitted = true;
          sim.confidenceHoldSince =
            !sim.manualStop && sim.blanketLoaded && sim.confidence > AUTO_DEPLOY_CONFIDENCE_THRESHOLD
              ? Date.now()
              : null;
          emitAlert({
            level: "fire",
            code: "fire_detected",
            title: "Pan fire detected",
            detail: `Live pan flare-up detected (${sim.confidence.toFixed(1)}% confidence, ${Math.round(sim.peakTempC)}°C). Holding briefly before autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% AEGIS-DRAG floor-drag smother.`,
            fireDetected: true,
            confidence: sim.confidence,
            autonomous: true,
          });
        }

        tickTimer = setInterval(() => {
          sim.phase += 0.2;
          let motorLoad = 0;
          if (!sim.manualStop) {
            const { left, right } = mixDifferentialDrive(sim.throttle, sim.steer, sim.speedLimit);
            sim.motorLeftPct = Math.round(left * 100);
            sim.motorRightPct = Math.round(right * 100);
            motorLoad = (Math.abs(left) + Math.abs(right)) * 0.5;
            if (!sim.deploying) {
              sim.standoffCm = clamp(sim.standoffCm - sim.throttle * sim.speedLimit * 4.2, 18, 130);
              sim.xOffset = clamp(sim.xOffset + sim.steer * sim.speedLimit * 2.8, -38, 38);
            }
          } else {
            sim.motorLeftPct = 0;
            sim.motorRightPct = 0;
          }

          const targetTemp = sim.fireActive
            ? 482 + Math.sin(sim.phase * 1.4) * 2.5
            : !sim.blanketLoaded
              ? 68
              : 27;
          sim.peakTempC += (targetTemp - sim.peakTempC) * (sim.fireActive ? 0.22 : 0.14);
          sim.ambientTempC =
            Math.round((24.2 + (sim.fireActive ? 0.3 : 0) + Math.sin(sim.phase * 0.25) * 0.2) * 10) /
            10;
          sim.confidence = computeConfidence();
          sim.inferenceMs = Math.round((17.6 + Math.sin(sim.phase * 0.9) * 0.8) * 10) / 10;
          sim.wifiRssi = Math.round(-47 + Math.sin(sim.phase * 0.4) * 2);
          sim.batteryFloat = clamp(sim.batteryFloat - (0.001 + motorLoad * 0.004), 15, 100);
          sim.batteryPct = Math.round(sim.batteryFloat);
          sim.batteryV =
            Math.round((6.6 + (sim.batteryFloat / 100) * 1.54 - motorLoad * 0.12) * 100) / 100;

          if (sim.fireActive && !sim.fireAlertEmitted) {
            sim.fireAlertEmitted = true;
            emitAlert({
              level: "fire",
              code: "fire_detected",
              title: "Pan fire detected",
              detail: `Live pan flare-up detected (${sim.confidence.toFixed(1)}% confidence, ${Math.round(sim.peakTempC)}°C). Holding briefly before autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% AEGIS-DRAG floor-drag smother.`,
              fireDetected: true,
              confidence: sim.confidence,
              autonomous: true,
            });
          }

          if (
            sim.fireActive &&
            sim.blanketLoaded &&
            !sim.manualStop &&
            !sim.deploying &&
            sim.confidence > AUTO_DEPLOY_CONFIDENCE_THRESHOLD
          ) {
            if (sim.confidenceHoldSince === null) {
              sim.confidenceHoldSince = Date.now();
            } else if (Date.now() - sim.confidenceHoldSince >= AUTO_DEPLOY_HOLD_MS) {
              startPassiveDragSmother({ autonomous: true });
              return;
            }
          } else if (!sim.deploying) {
            sim.confidenceHoldSince = null;
          }

          emitTelemetry();
        }, 150);
        tickTimer.unref?.();

        frameTimer = setInterval(() => {
          emitCameraFrame();
        }, 125);
        frameTimer.unref?.();

        finishStart();
      });

      socket.on("message", (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString("utf8"));
        } catch {
          return;
        }
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "welcome") {
          sim.manualStop = Boolean(msg.manualStop);
          if (sim.manualStop) {
            sim.status = "estop_latched";
            sim.confidenceHoldSince = null;
          }
          if (msg.vision?.mode) sim.visionMode = msg.vision.mode;
          if (msg.vision?.palette) sim.palette = msg.vision.palette;
          if (msg.vision?.sensitivity) sim.sensitivity = msg.vision.sensitivity;
          if (typeof msg.actuators?.ledBarOn === "boolean") {
            sim.ledBarOn = msg.actuators.ledBarOn;
          }
          emitCameraFrame();
          return;
        }
        if (msg.type === "command") {
          handleCommand(msg);
          return;
        }
        if (msg.type === "ai_message" && typeof msg.text === "string") {
          const reply = answerOnCarAi(msg.text);
          const timer = setTimeout(() => {
            replyTimers.delete(timer);
            if (!running) return;
            sendJson({
              type: "ai_reply",
              replyTo: msg.id,
              text: reply,
              telemetry: buildTelemetryPayload(),
            });
          }, 180);
          replyTimers.add(timer);
        }
      });

      socket.on("error", (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
    });
  }

  async function stop() {
    running = false;
    clearAllTimers();

    const socket = ws;
    ws = null;
    if (!socket) return;

    if (socket.readyState === WebSocket.CLOSED) return;

    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(forceTimer);
        resolve();
      };
      const forceTimer = setTimeout(() => {
        try {
          socket.terminate();
        } catch {
          // ignore
        }
        finish();
      }, 300);
      forceTimer.unref?.();

      socket.once("close", finish);
      try {
        if (socket.readyState === WebSocket.OPEN) {
          socket.close(1000, "Simulator stopped");
        } else {
          socket.terminate();
        }
      } catch {
        finish();
      }
    });
  }

  return { start, stop };
}
