/**
 * Live Simulated PyroBot 4WD Rover Client (`server/roverSimulator.mjs`)
 *
 * Connects over the real `/ws?role=rover` WebSocket protocol to `server/index.mjs`:
 * - Streams live 640x360 dynamic SVG camera frames (RGB / Thermal Ironbow-WhiteHot-Arctic / Detection)
 *   reacting to steering, standoff distance, fire state, blanket drape, and LED bar.
 * - Simulates 4WD differential drive physics, HC-SR04 standoff, 2x 18650 battery, and thermal cooling.
 * - Runs a local telemetry-grounded On-Car AI responder for bidirectional chat relay testing.
 */

import WebSocket from "ws";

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

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function easeGentleSCurve(t) {
  const u = clamp(t, 0, 1);
  // Smooth Hermite S-curve (3u^2 - 2u^3) for unhurried start, readable mid-arc, and soft settle
  return u * u * (3 - 2 * u);
}

const AUTO_DEPLOY_CONFIDENCE_THRESHOLD = 50;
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

  function renderLiveCameraSvg() {
    const W = 640;
    const H = 360;
    const cx = Math.round(W * 0.52 - sim.xOffset * 2.8);
    const scale = clamp(42 / Math.max(20, sim.standoffCm), 0.55, 1.55);
    const panRx = Math.round(78 * scale);
    const panRy = Math.round(22 * scale);
    const panY = Math.round(236 + (scale - 1) * 26);
    const flicker = Math.sin(sim.phase * 5.2) * 7;
    const flameH = Math.round((96 + flicker) * scale);
    const isThermal = sim.visionMode === "thermal";
    const isDetection = sim.visionMode === "detection";

    const paletteStops =
      sim.palette === "white_hot"
        ? ["#07080a", "#3d424b", "#9ca4b0", "#f3f4f6", "#ffffff"]
        : sim.palette === "arctic"
          ? ["#050914", "#0f3159", "#1d7cb5", "#7fd4ff", "#fff5d6"]
          : ["#080517", "#3d0d5e", "#b3243b", "#ff6a1a", "#fff2a6"];

    const paletteLabel =
      sim.palette === "white_hot"
        ? "WHITE HOT"
        : sim.palette === "arctic"
          ? "ARCTIC"
          : "IRONBOW";
    const modeHudLabel = isThermal
      ? `THERMAL (${paletteLabel})`
      : sim.visionMode.toUpperCase();

    const bgTop = isThermal ? paletteStops[0] : sim.ledBarOn ? "#0d1118" : "#05070a";
    const bgBot = isThermal ? paletteStops[1] : sim.ledBarOn ? "#1b2029" : "#0d1015";
    const counterFill = isThermal ? paletteStops[1] : "#1d222c";
    const panFill = isThermal ? paletteStops[2] : "#353c48";
    const panRim = isThermal ? paletteStops[3] : "#737d8c";

    const boxX = Math.round(cx - panRx * 0.92);
    const boxY = Math.round(panY - flameH - 18);
    const boxW = Math.round(panRx * 1.84);
    const boxH = Math.round(flameH + panRy + 26);

    const flameMarkup = sim.fireActive
      ? `
        <ellipse cx="${cx}" cy="${panY - 4}" rx="${Math.round(panRx * 1.45)}" ry="${Math.round(panRy * 1.9)}" fill="url(#heatGlow)" opacity="0.82"/>
        <path d="M${cx - Math.round(38 * scale)},${panY} Q${cx - Math.round(52 * scale)},${panY - Math.round(flameH * 0.55)} ${cx - Math.round(6 * scale)},${panY - flameH} Q${cx + Math.round(14 * scale)},${panY - Math.round(flameH * 0.65)} ${cx + Math.round(42 * scale)},${panY} Z" fill="url(#flameOuter)"/>
        <path d="M${cx - Math.round(20 * scale)},${panY - 2} Q${cx - Math.round(18 * scale)},${panY - Math.round(flameH * 0.48)} ${cx + Math.round(2 * scale)},${panY - Math.round(flameH * 0.72)} Q${cx + Math.round(22 * scale)},${panY - Math.round(flameH * 0.42)} ${cx + Math.round(22 * scale)},${panY - 2} Z" fill="url(#flameCore)"/>
      `
      : !sim.blanketLoaded
        ? `
          <ellipse cx="${cx}" cy="${panY - 2}" rx="${Math.round(panRx * 1.28)}" ry="${Math.round(panRy * 1.35)}" fill="${isThermal ? paletteStops[2] : "#d8d3c8"}" stroke="${isThermal ? paletteStops[3] : "#f0ece2"}" stroke-width="2"/>
          <path d="M${cx - Math.round(panRx * 0.85)},${panY - 4} Q${cx},${panY - Math.round(panRy * 1.1)} ${cx + Math.round(panRx * 0.85)},${panY - 4}" fill="none" stroke="${isThermal ? paletteStops[4] : "#8f8a80"}" stroke-width="1.5" stroke-dasharray="6 4"/>
          <text x="${cx}" y="${panY + 4}" text-anchor="middle" fill="${isThermal ? "#ffffff" : "#22252b"}" font-family="monospace" font-size="11" font-weight="700">14×14″ FIBERGLASS SEAL</text>
        `
        : "";

    const detectionMarkup =
      isDetection && sim.fireActive
        ? `
          <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="4" fill="none" stroke="#FF6A1A" stroke-width="2" stroke-dasharray="10 6"/>
          <rect x="${boxX}" y="${Math.max(12, boxY - 22)}" width="166" height="20" rx="4" fill="#FF6A1A"/>
          <text x="${boxX + 8}" y="${Math.max(26, boxY - 8)}" fill="#050608" font-family="monospace" font-size="11" font-weight="700">PAN FIRE ${sim.confidence.toFixed(1)}% · ${Math.round(sim.peakTempC)}°C</text>
        `
        : isThermal
          ? `
            <circle cx="${cx}" cy="${panY - Math.round(flameH * 0.35)}" r="10" fill="none" stroke="#ffffff" stroke-width="1.5"/>
            <line x1="${cx - 16}" y1="${panY - Math.round(flameH * 0.35)}" x2="${cx + 16}" y2="${panY - Math.round(flameH * 0.35)}" stroke="#ffffff" stroke-width="1.2"/>
            <line x1="${cx}" y1="${panY - Math.round(flameH * 0.35) - 16}" x2="${cx}" y2="${panY - Math.round(flameH * 0.35) + 16}" stroke="#ffffff" stroke-width="1.2"/>
            <rect x="${cx + 18}" y="${panY - Math.round(flameH * 0.35) - 12}" width="92" height="22" rx="4" fill="rgba(5,6,8,0.82)" stroke="rgba(255,255,255,0.28)"/>
            <text x="${cx + 25}" y="${panY - Math.round(flameH * 0.35) + 3}" fill="#ffffff" font-family="monospace" font-size="11" font-weight="700">MAX ${Math.round(sim.peakTempC)}°C</text>
            <rect x="${W - 28}" y="58" width="12" height="192" rx="4" fill="url(#thermalScale)" stroke="rgba(255,255,255,0.25)"/>
            <text x="${W - 34}" y="68" text-anchor="end" fill="#e5e7eb" font-family="monospace" font-size="10">${Math.round(sim.peakTempC)}°C</text>
            <text x="${W - 34}" y="248" text-anchor="end" fill="#9ca3af" font-family="monospace" font-size="10">${Math.round(sim.ambientTempC)}°C</text>
          `
          : "";

    const passiveDragMarkup =
      sim.deployProgress > 0.01 && sim.blanketLoaded
        ? (() => {
            const p = clamp(sim.deployProgress, 0, 1);
            const dragY = Math.round(panY + 46 * (1 - p) - 2);
            const blanketW = Math.round(panRx * (0.85 + 0.43 * p));
            const blanketH = Math.round(panRy * (0.85 + 0.5 * p));
            return `
              <ellipse cx="${cx}" cy="${dragY}" rx="${blanketW}" ry="${blanketH}" fill="${isThermal ? paletteStops[2] : "#d8d3c8"}" stroke="${isThermal ? paletteStops[3] : "#f0ece2"}" stroke-width="2" opacity="0.92"/>
              <text x="${cx}" y="${dragY + 4}" text-anchor="middle" fill="${isThermal ? "#ffffff" : "#22252b"}" font-family="monospace" font-size="10" font-weight="700">AEGIS-DRAG PASSIVE BLANKET</text>
            `;
          })()
        : "";

    const statusBadgeColor = sim.manualStop
      ? "#dc2626"
      : sim.deploying
        ? "#f59e0b"
        : sim.fireActive
          ? "#FF6A1A"
          : "#22c55e";
    const statusText = sim.manualStop
      ? "E-STOP LATCHED"
      : sim.deploying
        ? "AEGIS-DRAG ACTIVE"
        : sim.fireActive
          ? "FIRE DETECTED"
          : !sim.blanketLoaded
            ? "SMOTHERED"
            : "ALL CLEAR";

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${bgTop}"/>
          <stop offset="100%" stop-color="${bgBot}"/>
        </linearGradient>
        <linearGradient id="thermalScale" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="${paletteStops[0]}"/>
          <stop offset="25%" stop-color="${paletteStops[1]}"/>
          <stop offset="50%" stop-color="${paletteStops[2]}"/>
          <stop offset="75%" stop-color="${paletteStops[3]}"/>
          <stop offset="100%" stop-color="${paletteStops[4]}"/>
        </linearGradient>
        <radialGradient id="heatGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${isThermal ? paletteStops[4] : "#ff8c2b"}" stop-opacity="0.95"/>
          <stop offset="55%" stop-color="${isThermal ? paletteStops[3] : "#ff6a1a"}" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="${isThermal ? paletteStops[1] : "#ff6a1a"}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="flameOuter" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="${isThermal ? paletteStops[3] : "#ff4d00"}"/>
          <stop offset="100%" stop-color="${isThermal ? paletteStops[4] : "#ff9b26"}"/>
        </linearGradient>
        <linearGradient id="flameCore" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="${isThermal ? paletteStops[4] : "#ffd166"}"/>
          <stop offset="100%" stop-color="#ffffff"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#wall)"/>
      <g stroke="rgba(255,255,255,0.06)" stroke-width="1">
        <line x1="0" y1="68" x2="${W}" y2="68"/>
        <line x1="0" y1="112" x2="${W}" y2="112"/>
        <line x1="0" y1="156" x2="${W}" y2="156"/>
        <line x1="0" y1="200" x2="${W}" y2="200"/>
      </g>
      <polygon points="0,208 ${W},208 ${W},${H} 0,${H}" fill="${counterFill}"/>
      <line x1="0" y1="208" x2="${W}" y2="208" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      <ellipse cx="${cx}" cy="${panY + 14}" rx="${Math.round(panRx * 1.18)}" ry="${Math.round(panRy * 1.25)}" fill="#07080b" stroke="${sim.fireActive ? "#FF6A1A" : "rgba(255,255,255,0.14)"}" stroke-width="1.5"/>
      <ellipse cx="${cx}" cy="${panY + 4}" rx="${panRx}" ry="${panRy}" fill="${panFill}" stroke="${panRim}" stroke-width="2"/>
      <line x1="${cx + panRx - 4}" y1="${panY + 2}" x2="${cx + panRx + Math.round(68 * scale)}" y2="${panY - Math.round(14 * scale)}" stroke="${panRim}" stroke-width="${Math.max(4, Math.round(6 * scale))}" stroke-linecap="round"/>
      ${flameMarkup}
      ${passiveDragMarkup}
      ${detectionMarkup}
      <rect x="14" y="14" width="218" height="26" rx="5" fill="rgba(5,6,8,0.78)" stroke="rgba(255,255,255,0.12)"/>
      <circle cx="28" cy="27" r="4.5" fill="${statusBadgeColor}"/>
      <text x="40" y="31" fill="#F3F4F6" font-family="monospace" font-size="11" font-weight="700">UNO Q CSI · ${escapeXml(statusText)}</text>
      <rect x="${W - 252}" y="14" width="238" height="26" rx="5" fill="rgba(5,6,8,0.78)" stroke="rgba(255,255,255,0.12)"/>
      <text x="${W - 242}" y="31" fill="#9AA3AE" font-family="monospace" font-size="11">${escapeXml(modeHudLabel)} · ${Math.round(sim.standoffCm)}cm · ${sim.inferenceMs.toFixed(1)}ms</text>
    </svg>`;

    return Buffer.from(svg, "utf8").toString("base64");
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
      return `Front HC-SR04 ultrasonic standoff reads ${standoff} (target 1.0 ft / 30.5 cm safety stop). Lateral offset is ${sim.xOffset >= 0 ? "+" : ""}${sim.xOffset.toFixed(1)} cm.`;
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
      mime: "image/jpeg",
      width: 640,
      height: 360,
      data: renderLiveCameraSvg(),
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
      sim.standoffCm = Math.round(clamp(42 - progress * 11.5, 30.5, 42) * 10) / 10;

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
          detail: `AEGIS-DRAG passive floor-dragging fiberglass fire blanket sealed across the flame at 30.5 cm (1.0 ft) stop. Confidence dropped to ${sim.confidence.toFixed(1)}%.`,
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
    if (cmd === "reload_blanket" || cmd === "reset_drag") {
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
