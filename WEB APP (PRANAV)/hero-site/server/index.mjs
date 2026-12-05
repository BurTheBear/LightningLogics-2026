#!/usr/bin/env node
/**
 * PyroBot 4WD — Connect Your Pyro Backend Server
 *
 * Full real-time WebSocket + HTTP/MJPEG control & telemetry hub bridging:
 *   - Physical Qualcomm Arduino UNO Q / Freenove 4WD rover (`ws://.../ws?role=rover` or HTTP ingest)
 *   - Built-in live simulated Pyro rover (`POST /api/sim/start` -> `server/roverSimulator.mjs`)
 *   - Operator control dashboards (`ws://.../ws?role=operator` & REST `/api/*`)
 */

import fs from "node:fs";
import http from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import { createRoverSimulator } from "./roverSimulator.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PORT = Number(process.env.PYRO_SERVER_PORT || process.env.PORT || 8787);
const DEFAULT_HOST = process.env.PYRO_SERVER_HOST || "127.0.0.1";
const DEADMAN_TIMEOUT_MS = 650;
const WS_PING_INTERVAL_MS = 25_000;
const CONFIRM_TOKEN_TTL_MS = 20_000;
const MAX_HISTORY_SAMPLES = 180;
const MAX_CHAT_MESSAGES = 120;
const MAX_ALERTS = 40;
const MAX_USED_NONCES = 2000;
const MAX_FRAME_BYTES = 2 * 1024 * 1024;
// Telegram alerts: the server forwards fire / blanket / E-stop alerts to the
// Cloudflare function, which holds the bot token. Off unless PYRO_ALERT_KEY is set.
// Contract: WEB APP (PRANAV)/AI ASSISTANT (ABHI)/telegram/TELEGRAM-ALERTS.md
// `npm run telegram:setup` saves the key in WEB APP (PRANAV)/.pyro-telegram.json (git-ignored).
const TELEGRAM_SAVED = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "../../.pyro-telegram.json"), "utf8"));
  } catch {
    return {};
  }
})();
const TELEGRAM_ALERT_URL =
  process.env.PYRO_TELEGRAM_URL || TELEGRAM_SAVED.url || "https://pyrobot.pages.dev/api/telegram-alert";
const TELEGRAM_ALERT_KEY = process.env.PYRO_ALERT_KEY || TELEGRAM_SAVED.alertKey || "";
const TELEGRAM_LEVELS = new Set(["fire", "deploy", "clear", "estop"]);
const TELEGRAM_REPEAT_MS = 30_000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_MJPEG_CLIENTS = 16;
const AUTO_DEPLOY_CONFIDENCE_THRESHOLD = 50;
const VALID_ALERT_LEVELS = new Set(["fire", "deploy", "clear", "estop", "info"]);
const ALLOWED_CAMERA_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

function normalizeCameraMime(rawMime) {
  const cleaned = sanitizeString(String(rawMime || ""), 64)
    .split(";")[0]
    .trim()
    .toLowerCase();
  return ALLOWED_CAMERA_MIMES.has(cleaned) ? cleaned : "image/jpeg";
}

function detectCameraMime(buffer, rawMime) {
  if (buffer && buffer.length >= 8) {
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return "image/png";
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return "image/jpeg";
    }
    if (
      buffer.length >= 12 &&
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    ) {
      return "image/webp";
    }
  }
  return normalizeCameraMime(rawMime);
}

function clamp(n, min, max, fallback = min) {
  const num = Number(n);
  if (!Number.isFinite(num)) return Math.max(min, Math.min(max, fallback));
  return Math.max(min, Math.min(max, num));
}

function sanitizeString(val, maxLen = 400) {
  if (typeof val !== "string") return "";
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, maxLen);
}

function nowIso() {
  return new Date().toISOString();
}

function decodeUtf8Text(raw) {
  let str;
  if (typeof raw === "string") {
    str = raw;
  } else if (Buffer.isBuffer(raw)) {
    str = raw.toString("utf8");
  } else if (Array.isArray(raw)) {
    str = Buffer.concat(raw).toString("utf8");
  } else if (raw instanceof ArrayBuffer) {
    str = Buffer.from(raw).toString("utf8");
  } else if (ArrayBuffer.isView(raw)) {
    str = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString("utf8");
  } else {
    str = String(raw ?? "");
  }
  return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
}

function parseJsonObject(raw, { allowEmpty = false } = {}) {
  const text = decodeUtf8Text(raw).trim();
  if (!text) {
    if (allowEmpty) return {};
    throw new Error("Empty JSON payload");
  }
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Expected a JSON object");
  }
  return parsed;
}

function parseAllowedOrigins(val) {
  if (!val) return [];
  const list = Array.isArray(val) ? val : String(val).split(",");
  const cleaned = [];
  for (const item of list) {
    const trimmed = String(item || "").trim().replace(/\/+$/, "");
    if (trimmed) cleaned.push(trimmed);
  }
  return cleaned;
}

function isLoopbackAddress(addr) {
  if (!addr) return false;
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

export function createPyroBackend(options = {}) {
  const host = options.host ?? DEFAULT_HOST;
  const port = options.port ?? DEFAULT_PORT;
  const deadmanMs = options.deadmanTimeoutMs ?? DEADMAN_TIMEOUT_MS;
  const wsPingIntervalMs = options.wsPingIntervalMs ?? WS_PING_INTERVAL_MS;
  const exposeLocalPairing = options.exposeLocalPairing !== false;
  const requirePairingOnReads = options.requirePairingOnReads !== false;

  const rawPairingCode = options.pairingCode ?? process.env.PYRO_PAIRING_CODE;
  const pairingCode =
    typeof rawPairingCode === "string" && rawPairingCode.trim()
      ? sanitizeString(rawPairingCode, 64)
      : crypto.randomBytes(3).toString("hex").toUpperCase();

  const extraAllowedOrigins = [
    ...parseAllowedOrigins(process.env.PYRO_ALLOWED_ORIGINS),
    ...parseAllowedOrigins(options.allowedOrigins),
  ];

  let actualPort = port;

  function getAllowedOrigins() {
    return new Set([
      "http://127.0.0.1:3000",
      "http://localhost:3000",
      "http://127.0.0.1:4173",
      "http://localhost:4173",
      "http://127.0.0.1:8787",
      "http://localhost:8787",
      `http://127.0.0.1:${actualPort}`,
      `http://localhost:${actualPort}`,
      ...extraAllowedOrigins,
    ]);
  }

  function checkOrigin(req) {
    const originHeader = req.headers.origin;
    if (originHeader === undefined || originHeader === "") {
      return { allowed: true, origin: null };
    }
    const raw = String(originHeader).trim();
    const normalized = raw.replace(/\/+$/, "");
    if (getAllowedOrigins().has(normalized)) {
      return { allowed: true, origin: raw };
    }
    return { allowed: false, origin: raw };
  }

  function buildCorsHeaders(origin) {
    const headers = {
      Vary: "Origin",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Pyro-Pairing-Code",
    };
    if (origin) {
      headers["Access-Control-Allow-Origin"] = origin;
    }
    return headers;
  }

  function isValidPairingCode(candidate) {
    if (typeof candidate !== "string") return false;
    const trimmed = candidate.trim();
    if (!trimmed) return false;
    const a = Buffer.from(trimmed.toUpperCase(), "utf8");
    const b = Buffer.from(pairingCode.toUpperCase(), "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  function extractPairingCode(req, parsedUrl) {
    const headerVal = req.headers["x-pyro-pairing-code"];
    if (typeof headerVal === "string" && headerVal.trim()) {
      return headerVal.trim();
    }
    if (Array.isArray(headerVal) && headerVal[0]) {
      return String(headerVal[0]).trim();
    }
    const queryVal = parsedUrl.searchParams.get("code");
    if (queryVal && queryVal.trim()) {
      return queryVal.trim();
    }
    return "";
  }

  const operators = new Set();
  const mjpegClients = new Set();
  let activeRover = null;
  let simulator = null;
  let simStartPromise = null;

  const state = {
    startedAt: Date.now(),
    roverConnected: false,
    roverInfo: null,
    lastSeenAt: null,
    simulationRunning: false,
    manualStop: false,
    manualStopReason: null,
    drive: {
      throttle: 0,
      steer: 0,
      speedLimit: 0.65,
      lastDriveAt: 0,
    },
    actuators: {
      passiveDragReady: true,
      ledBarOn: true,
    },
    vision: {
      mode: "detection",
      palette: "ironbow",
      sensitivity: "medium",
    },
    telemetry: {
      status: "disconnected",
      fireActive: false,
      fireExtinguished: null,
      blanketLoaded: null,
      passiveDragReady: null,
      deploying: false,
      confidence: null,
      peakTempC: null,
      ambientTempC: null,
      standoffCm: null,
      xOffsetCm: null,
      deployProgress: null,
      ledBarOn: null,
      throttle: null,
      steer: null,
      inferenceMs: null,
      batteryPct: null,
      batteryV: null,
      wifiRssi: null,
      motorLeftPct: null,
      motorRightPct: null,
      autoDeployThresholdPct: AUTO_DEPLOY_CONFIDENCE_THRESHOLD,
      detections: [],
      updatedAt: null,
    },
    camera: {
      mime: null,
      frameSeq: 0,
      fps: 0,
      width: 640,
      height: 360,
      lastFrameAt: 0,
      buffer: null,
      base64: null,
      frameTimestamps: [],
    },
    alerts: [],
    chat: [
      {
        id: "sys-welcome",
        sender: "system",
        text: `Pyro backend online. Connect a physical UNO Q rover over WebSocket/HTTP or start the built-in simulated Pyro rover to stream live video, autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% protection, and on-car AI telemetry.`,
        timestamp: nowIso(),
      },
    ],
    telemetryHistory: [],
    pendingTokens: new Map(),
    usedNonces: new Set(),
  };

  function safeSendJson(ws, payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  function broadcastToOperators(payload) {
    const encoded = JSON.stringify(payload);
    for (const client of operators) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(encoded);
        } catch {
          // ignore closed socket race
        }
      }
    }
  }

  function sendToRover(payload) {
    if (!activeRover || activeRover.readyState !== WebSocket.OPEN) {
      return false;
    }
    return safeSendJson(activeRover, payload);
  }

  function getPublicStatus() {
    return {
      ok: true,
      serverTime: nowIso(),
      uptimeSec: Math.round((Date.now() - state.startedAt) / 1000),
      roverConnected: state.roverConnected,
      roverInfo: state.roverInfo,
      lastSeenAt: state.lastSeenAt,
      simulationRunning: state.simulationRunning,
      operatorCount: operators.size,
      manualStop: state.manualStop,
      manualStopReason: state.manualStopReason,
      drive: {
        throttle: state.drive.throttle,
        steer: state.drive.steer,
        speedLimit: state.drive.speedLimit,
      },
      actuators: { ...state.actuators },
      vision: { ...state.vision },
      telemetry: { ...state.telemetry },
      camera: {
        connected: Boolean(state.camera.buffer && Date.now() - state.camera.lastFrameAt < 5000),
        mime: state.camera.mime,
        frameSeq: state.camera.frameSeq,
        fps: state.camera.fps,
        width: state.camera.width,
        height: state.camera.height,
        lastFrameAt: state.camera.lastFrameAt || null,
      },
      alerts: state.alerts.slice(-MAX_ALERTS),
      chat: state.chat.slice(-40),
    };
  }

  function appendAlert(input = {}) {
    const src = input && typeof input === "object" ? input : {};
    const code = sanitizeString(String(src.code || src.event || (typeof src.alert === "string" ? src.alert : "") || ""), 48) || undefined;
    const rawLevel = sanitizeString(String(src.level || src.severity || ""), 24).toLowerCase();
    let level;
    if (VALID_ALERT_LEVELS.has(rawLevel)) {
      level = rawLevel;
    } else if (code && /(estop|emergency_stop|manual_stop)/i.test(code)) {
      level = "estop";
    } else if (code && /(deploy)/i.test(code)) {
      level = "deploy";
    } else if (code && /(smother|clear|extinguish)/i.test(code)) {
      level = "clear";
    } else if (rawLevel === "critical" || rawLevel === "danger" || rawLevel === "warning" || rawLevel === "warn" || (code && /fire/i.test(code))) {
      level = "fire";
    } else {
      level = "info";
    }
    const timestamp =
      typeof src.timestamp === "string" && src.timestamp.trim()
        ? sanitizeString(src.timestamp, 48)
        : nowIso();

    if (code === "estop_engaged" || code === "estop_cleared") {
      const latest = state.alerts[state.alerts.length - 1];
      if (latest && latest.code === code) {
        const latestMs = Date.parse(latest.timestamp);
        const currentMs = Date.parse(timestamp);
        if (Number.isFinite(latestMs) && Number.isFinite(currentMs) && Math.abs(currentMs - latestMs) < 1200) {
          return latest;
        }
      }
    }

    const rawConf =
      typeof src.confidence === "number" && Number.isFinite(src.confidence)
        ? Math.round(clamp(src.confidence, 0, 100) * 10) / 10
        : state.telemetry.confidence;

    const fallbackTitle = code
      ? code.replace(/[_-]+/g, " ").replace(/^\w/, (ch) => ch.toUpperCase())
      : "Pyro alert";

    const alert = {
      id: sanitizeString(String(src.id || ""), 64) || crypto.randomUUID(),
      ...(code ? { code } : {}),
      level,
      title: sanitizeString(String(src.title || fallbackTitle), 160) || "Pyro alert",
      detail: sanitizeString(String(src.detail || src.message || ""), 500),
      fireDetected:
        typeof src.fireDetected === "boolean"
          ? src.fireDetected
          : level === "fire" || Boolean(state.telemetry.fireActive),
      confidence: rawConf,
      autonomous: Boolean(src.autonomous || (code && /auto/i.test(code))),
      timestamp,
    };

    state.alerts.push(alert);
    if (state.alerts.length > MAX_ALERTS) {
      state.alerts.splice(0, state.alerts.length - MAX_ALERTS);
    }
    broadcastToOperators({ type: "alert", alert });
    forwardAlertToTelegram(alert);
    return alert;
  }

  const telegramLastSent = new Map();
  function forwardAlertToTelegram(alert) {
    if (!TELEGRAM_ALERT_KEY || !TELEGRAM_LEVELS.has(alert.level)) return;
    // Don't spam the group: the same alert at most once every 30 s.
    const key = `${alert.level}:${alert.code || alert.title}`;
    const now = Date.now();
    if (now - (telegramLastSent.get(key) || 0) < TELEGRAM_REPEAT_MS) return;
    telegramLastSent.set(key, now);
    fetch(TELEGRAM_ALERT_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-pyro-alert-key": TELEGRAM_ALERT_KEY },
      body: JSON.stringify({ alert, simulator: Boolean(state.roverInfo?.isSimulator) }),
      signal: AbortSignal.timeout(8000),
    })
      .then(async (res) => {
        if (!res.ok) console.warn(`[telegram] alert not sent (${res.status}): ${(await res.text()).slice(0, 200)}`);
      })
      .catch((err) => console.warn(`[telegram] alert not sent: ${err.message}`));
  }

  function appendChat(entry) {
    const item = {
      id: entry.id || crypto.randomUUID(),
      sender: entry.sender,
      text: sanitizeString(entry.text, 1200),
      replyTo: entry.replyTo || undefined,
      telemetry: entry.telemetry || undefined,
      timestamp: entry.timestamp || nowIso(),
    };
    state.chat.push(item);
    if (state.chat.length > MAX_CHAT_MESSAGES) {
      state.chat.splice(0, state.chat.length - MAX_CHAT_MESSAGES);
    }
    broadcastToOperators({ type: "chat_message", message: item });
    return item;
  }

  function recordTelemetrySample() {
    state.telemetryHistory.push({
      t: Date.now(),
      confidence: state.telemetry.confidence,
      peakTempC: state.telemetry.peakTempC,
      standoffCm: state.telemetry.standoffCm,
      inferenceMs: state.telemetry.inferenceMs,
      batteryPct: state.telemetry.batteryPct,
    });
    if (state.telemetryHistory.length > MAX_HISTORY_SAMPLES) {
      state.telemetryHistory.splice(0, state.telemetryHistory.length - MAX_HISTORY_SAMPLES);
    }
  }

  function issueConfirmToken(action = "deploy_blanket") {
    if (state.manualStop) {
      return { ok: false, error: "Manual E-stop is active. Reset E-stop before confirming." };
    }
    const nonce = crypto.randomBytes(12).toString("hex");
    const token = `pyro.${action}.${nonce}`;
    const now = Date.now();
    state.pendingTokens.set(token, {
      token,
      nonce,
      action,
      issuedAt: now,
      expiresAt: now + CONFIRM_TOKEN_TTL_MS,
    });
    for (const [k, v] of state.pendingTokens) {
      if (v.expiresAt < now) state.pendingTokens.delete(k);
    }
    return { ok: true, token, nonce, action, expiresAt: now + CONFIRM_TOKEN_TTL_MS };
  }

  function consumeConfirmToken(token, expectedAction) {
    if (state.manualStop) {
      return { ok: false, error: "Manual E-stop interlock active" };
    }
    if (typeof token !== "string" || !token.trim()) {
      return { ok: false, error: "Human confirmation token is required" };
    }
    const record = state.pendingTokens.get(token);
    if (!record) {
      return { ok: false, error: "Invalid, expired, or already-used confirmation token" };
    }
    state.pendingTokens.delete(token);
    if (state.usedNonces.has(record.nonce)) {
      return { ok: false, error: "Confirmation token replay rejected" };
    }
    if (Date.now() > record.expiresAt) {
      return { ok: false, error: "Confirmation token expired" };
    }
    if (record.action !== expectedAction) {
      return { ok: false, error: "Confirmation token action mismatch" };
    }
    state.usedNonces.add(record.nonce);
    if (state.usedNonces.size > MAX_USED_NONCES) {
      const oldest = state.usedNonces.values().next().value;
      if (oldest !== undefined) state.usedNonces.delete(oldest);
    }
    return { ok: true, nonce: record.nonce };
  }

  function triggerEstop(reason = "Operator manual E-stop", { fromWs = false, fromOperator = true } = {}) {
    state.manualStop = true;
    state.manualStopReason = sanitizeString(reason, 200) || "Manual E-stop";
    state.drive.throttle = 0;
    state.drive.steer = 0;
    state.drive.lastDriveAt = 0;
    state.pendingTokens.clear();
    state.telemetry.status = "estop_latched";
    state.telemetry.deploying = false;
    state.telemetry.motorLeftPct = 0;
    state.telemetry.motorRightPct = 0;
    if (state.telemetry.throttle !== null) state.telemetry.throttle = 0;
    if (state.telemetry.steer !== null) state.telemetry.steer = 0;
    state.telemetry.updatedAt = nowIso();

    const relayed = sendToRover({
      type: "command",
      cmd: "estop",
      engaged: true,
      reason: state.manualStopReason,
      timestamp: state.telemetry.updatedAt,
    });
    const estopAck = {
      engaged: true,
      latched: true,
      manualStop: true,
      status: "estop_latched",
      reason: state.manualStopReason,
      delivered: true,
      relayed,
      timestamp: state.telemetry.updatedAt,
    };
    appendAlert({
      code: "estop_engaged",
      level: "estop",
      title: "Emergency stop engaged",
      detail: `${state.manualStopReason}. 4WD drive motors and autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% AEGIS-DRAG smothering frozen until cleared.`,
      fireDetected: Boolean(state.telemetry.fireActive),
      confidence: state.telemetry.confidence,
      autonomous: false,
      timestamp: state.telemetry.updatedAt,
    });
    const ackPayload = {
      type: "command_ack",
      cmd: "estop",
      ok: true,
      delivered: true,
      engaged: true,
      manualStop: true,
      reason: state.manualStopReason,
      relayed,
      estopAck,
    };
    broadcastToOperators({
      type: "estop",
      delivered: true,
      engaged: true,
      manualStop: true,
      reason: state.manualStopReason,
      estopAck,
      status: getPublicStatus(),
    });
    broadcastToOperators({
      type: "estop_ack",
      estopAck,
      engaged: true,
      manualStop: true,
      reason: state.manualStopReason,
      delivered: true,
      relayed,
    });
    if (fromOperator && !fromWs) {
      broadcastToOperators(ackPayload);
    }
    appendChat({
      sender: "system",
      text: `Emergency Stop engaged (${state.manualStopReason}). All 4WD drive motors and autonomous AEGIS-DRAG smothering locked until explicitly cleared.`,
    });
    return ackPayload;
  }

  function clearEstop() {
    state.manualStop = false;
    state.manualStopReason = null;
    const wasSmothered =
      state.telemetry.fireExtinguished === true ||
      state.telemetry.blanketLoaded === false ||
      state.telemetry.passiveDragReady === false ||
      state.telemetry.status === "fire_smothered" ||
      state.telemetry.status === "smothered";
    state.telemetry.status = !state.roverConnected
      ? "disconnected"
      : state.telemetry.fireActive
        ? "fire_detected"
        : wasSmothered
          ? "fire_smothered"
          : "all_clear";
    state.telemetry.updatedAt = nowIso();
    const relayed = sendToRover({
      type: "command",
      cmd: "estop",
      engaged: false,
      timestamp: state.telemetry.updatedAt,
    });
    const estopAck = {
      engaged: false,
      latched: false,
      manualStop: false,
      status: state.telemetry.status,
      reason: null,
      delivered: true,
      relayed,
      timestamp: state.telemetry.updatedAt,
    };
    appendAlert({
      code: "estop_cleared",
      level: "info",
      title: "Emergency stop cleared",
      detail: `Emergency stop interlock cleared. Autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% fire monitoring resumed.`,
      fireDetected: Boolean(state.telemetry.fireActive),
      confidence: state.telemetry.confidence,
      autonomous: false,
      timestamp: state.telemetry.updatedAt,
    });
    broadcastToOperators({
      type: "estop",
      delivered: true,
      engaged: false,
      manualStop: false,
      reason: null,
      estopAck,
      status: getPublicStatus(),
    });
    broadcastToOperators({
      type: "estop_ack",
      estopAck,
      engaged: false,
      manualStop: false,
      reason: null,
      delivered: true,
      relayed,
    });
    appendChat({
      sender: "system",
      text: `Emergency Stop cleared. Autonomous >${AUTO_DEPLOY_CONFIDENCE_THRESHOLD}% fire monitoring and controls re-enabled.`,
    });
    return {
      ok: true,
      cmd: "estop",
      delivered: true,
      engaged: false,
      manualStop: false,
      relayed,
      estopAck,
    };
  }

  function handleCameraFrame(buffer, mime = "image/jpeg", meta = {}) {
    if (!buffer || buffer.length === 0 || buffer.length > MAX_FRAME_BYTES) return false;
    const safeMime = detectCameraMime(buffer, mime);
    const now = Date.now();
    state.lastSeenAt = nowIso();
    state.camera.buffer = buffer;
    state.camera.mime = safeMime;
    state.camera.base64 = buffer.toString("base64");
    state.camera.frameSeq += 1;
    state.camera.lastFrameAt = now;
    if (typeof meta.width === "number" && meta.width > 0) state.camera.width = meta.width;
    if (typeof meta.height === "number" && meta.height > 0) state.camera.height = meta.height;

    state.camera.frameTimestamps.push(now);
    const cutoff = now - 1500;
    while (state.camera.frameTimestamps.length > 0 && state.camera.frameTimestamps[0] < cutoff) {
      state.camera.frameTimestamps.shift();
    }
    state.camera.fps =
      state.camera.frameTimestamps.length >= 2
        ? Math.round(
            ((state.camera.frameTimestamps.length - 1) * 1000) /
              Math.max(1, now - state.camera.frameTimestamps[0]),
          )
        : 1;

    broadcastToOperators({
      type: "camera_frame",
      mime: safeMime,
      seq: state.camera.frameSeq,
      fps: state.camera.fps,
      width: state.camera.width,
      height: state.camera.height,
      timestamp: now,
      data: state.camera.base64,
    });

    if (mjpegClients.size > 0) {
      const header =
        `--pyroframe\r\nContent-Type: ${safeMime}\r\nContent-Length: ${buffer.length}\r\n\r\n`;
      for (const res of mjpegClients) {
        if (res.writableEnded || res.destroyed) {
          mjpegClients.delete(res);
          continue;
        }
        if (res.writableNeedDrain) {
          continue;
        }
        try {
          res.write(header);
          res.write(buffer);
          res.write("\r\n");
        } catch {
          mjpegClients.delete(res);
        }
      }
    }
    return true;
  }

  function ingestTelemetry(raw) {
    if (!raw || typeof raw !== "object") return;
    state.lastSeenAt = nowIso();
    if (raw.estop === true || raw.type === "estop" || raw.manualStop === true) {
      if (!state.manualStop) {
        triggerEstop(typeof raw.reason === "string" ? raw.reason : "Rover hardware E-stop", {
          fromOperator: false,
        });
        return;
      }
    }

    const t = state.telemetry;
    if (typeof raw.confidencePct === "number" || typeof raw.confidence_pct === "number") {
      const pct = raw.confidencePct ?? raw.confidence_pct;
      t.confidence = Math.round(clamp(pct, 0, 100) * 10) / 10;
    } else if (typeof raw.confidenceRatio === "number" || typeof raw.confidence_ratio === "number") {
      const ratio = raw.confidenceRatio ?? raw.confidence_ratio;
      t.confidence = Math.round(clamp(ratio * 100, 0, 100) * 10) / 10;
    } else if (typeof raw.confidence === "number") {
      const explicitRatio =
        raw.confidenceScale === "ratio" ||
        raw.confidenceUnit === "ratio" ||
        raw.confidenceNormalized === true;
      const c = explicitRatio ? raw.confidence * 100 : raw.confidence;
      t.confidence = Math.round(clamp(c, 0, 100) * 10) / 10;
    }
    if (
      typeof raw.autoDeployThresholdPct === "number" ||
      typeof raw.auto_deploy_threshold_pct === "number"
    ) {
      const rawThresh = raw.autoDeployThresholdPct ?? raw.auto_deploy_threshold_pct;
      t.autoDeployThresholdPct = Math.round(
        clamp(rawThresh, 0, 100, AUTO_DEPLOY_CONFIDENCE_THRESHOLD) * 10,
      ) / 10;
    }
    if (typeof raw.peakTempC === "number" || typeof raw.peak_temp_c === "number") {
      t.peakTempC = Math.round(clamp(raw.peakTempC ?? raw.peak_temp_c, -20, 1200) * 10) / 10;
    }
    if (typeof raw.ambientTempC === "number" || typeof raw.ambient_temp_c === "number") {
      t.ambientTempC = Math.round(clamp(raw.ambientTempC ?? raw.ambient_temp_c, -20, 200) * 10) / 10;
    }
    if (typeof raw.standoffCm === "number" || typeof raw.standoff_cm === "number") {
      t.standoffCm = Math.round(clamp(raw.standoffCm ?? raw.standoff_cm, 5, 400));
    }
    if (typeof raw.xOffsetCm === "number" || typeof raw.x_offset_cm === "number") {
      t.xOffsetCm = Math.round(clamp(raw.xOffsetCm ?? raw.x_offset_cm, -200, 200, 0) * 10) / 10;
    }
    if (typeof raw.deployProgress === "number" || typeof raw.deploy_progress === "number") {
      t.deployProgress =
        Math.round(clamp(raw.deployProgress ?? raw.deploy_progress, 0, 1, 0) * 1000) / 1000;
    }
    if (typeof raw.ledBarOn === "boolean" || typeof raw.led_bar_on === "boolean") {
      t.ledBarOn = Boolean(raw.ledBarOn ?? raw.led_bar_on);
      state.actuators.ledBarOn = t.ledBarOn;
    }
    if (typeof raw.throttle === "number") {
      t.throttle = Math.round(clamp(raw.throttle, -1, 1, 0) * 1000) / 1000;
    }
    if (typeof raw.steer === "number") {
      t.steer = Math.round(clamp(raw.steer, -1, 1, 0) * 1000) / 1000;
    }
    if (typeof raw.inferenceMs === "number" || typeof raw.inference_ms === "number") {
      t.inferenceMs = Math.round(clamp(raw.inferenceMs ?? raw.inference_ms, 1, 2000) * 10) / 10;
    }
    if (typeof raw.batteryPct === "number" || typeof raw.battery_pct === "number") {
      t.batteryPct = Math.round(clamp(raw.batteryPct ?? raw.battery_pct, 0, 100));
    }
    if (typeof raw.batteryV === "number" || typeof raw.battery_v === "number") {
      t.batteryV = Math.round(clamp(raw.batteryV ?? raw.battery_v, 5.5, 8.6) * 100) / 100;
    }
    if (typeof raw.wifiRssi === "number" || typeof raw.wifi_rssi === "number") {
      t.wifiRssi = Math.round(clamp(raw.wifiRssi ?? raw.wifi_rssi, -100, -10));
    }
    if (typeof raw.motorLeftPct === "number" || typeof raw.motor_l === "number") {
      t.motorLeftPct = Math.round(clamp(raw.motorLeftPct ?? raw.motor_l, -100, 100, 0));
    }
    if (typeof raw.motorRightPct === "number" || typeof raw.motor_r === "number") {
      t.motorRightPct = Math.round(clamp(raw.motorRightPct ?? raw.motor_r, -100, 100, 0));
    }
    if (typeof raw.passiveDragReady === "boolean" || typeof raw.passive_drag_ready === "boolean") {
      t.passiveDragReady = Boolean(raw.passiveDragReady ?? raw.passive_drag_ready);
      state.actuators.passiveDragReady = t.passiveDragReady;
    }
    if (typeof raw.deploying === "boolean") {
      t.deploying = raw.deploying;
    }
    if (typeof raw.blanketLoaded === "boolean" || typeof raw.blanket_loaded === "boolean") {
      t.blanketLoaded = Boolean(raw.blanketLoaded ?? raw.blanket_loaded);
      if (raw.passiveDragReady === undefined && raw.passive_drag_ready === undefined) {
        t.passiveDragReady = t.blanketLoaded;
        state.actuators.passiveDragReady = t.blanketLoaded;
      }
    }
    if (typeof raw.fireActive === "boolean" || typeof raw.fire_active === "boolean") {
      t.fireActive = Boolean(raw.fireActive ?? raw.fire_active);
    }
    if (typeof raw.fireExtinguished === "boolean" || raw.fireExtinguished === null) {
      t.fireExtinguished = raw.fireExtinguished;
    }
    if (Array.isArray(raw.detections)) {
      t.detections = raw.detections.slice(0, 8);
    }
    if (typeof raw.status === "string" && !state.manualStop) {
      t.status = sanitizeString(raw.status, 48);
      if (
        raw.deploying === undefined &&
        (t.status === "fire_smothered" ||
          t.status === "smothered" ||
          t.status === "all_clear" ||
          t.status === "patrolling" ||
          t.status === "extinguished" ||
          t.status === "estop_latched")
      ) {
        t.deploying = false;
      }
    }
    if (state.manualStop) {
      t.status = "estop_latched";
      t.deploying = false;
      t.motorLeftPct = 0;
      t.motorRightPct = 0;
      if (t.throttle !== null) t.throttle = 0;
      if (t.steer !== null) t.steer = 0;
    }
    t.updatedAt = nowIso();
    recordTelemetrySample();
    broadcastToOperators({ type: "telemetry", telemetry: { ...t }, manualStop: state.manualStop });
  }

  function handleOperatorCommand(payload, { fromWs = false } = {}) {
    if (!payload || typeof payload !== "object") {
      return { ok: false, error: "Invalid command payload" };
    }
    const cmd = sanitizeString(String(payload.cmd ?? payload.command ?? ""), 48).toLowerCase();

    if (cmd === "estop") {
      if (payload.engaged === false) {
        return clearEstop();
      }
      return triggerEstop(payload.reason || "Operator manual E-stop", { fromWs, fromOperator: true });
    }
    if (cmd === "clear_estop") {
      return clearEstop();
    }

    if (cmd === "request_confirm_token") {
      return issueConfirmToken(sanitizeString(String(payload.action || "deploy_blanket"), 48));
    }

    if (cmd === "vision_mode") {
      const mode = sanitizeString(String(payload.mode || "detection"), 24).toLowerCase();
      if (mode === "rgb" || mode === "thermal" || mode === "detection") {
        state.vision.mode = mode;
        sendToRover({ type: "command", cmd: "vision_mode", mode });
        broadcastToOperators({ type: "vision_update", vision: { ...state.vision } });
        return { ok: true, vision: { ...state.vision } };
      }
      return { ok: false, error: "Unsupported vision mode" };
    }

    if (cmd === "thermal_palette") {
      const rawPalette = sanitizeString(String(payload.palette || "ironbow"), 24)
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
      if (rawPalette === "ironbow" || rawPalette === "white_hot" || rawPalette === "arctic") {
        state.vision.palette = rawPalette;
        sendToRover({ type: "command", cmd: "thermal_palette", palette: rawPalette });
        broadcastToOperators({ type: "vision_update", vision: { ...state.vision } });
        return { ok: true, vision: { ...state.vision } };
      }
      return { ok: false, error: "Unsupported thermal palette" };
    }

    if (cmd === "sensitivity") {
      const level = sanitizeString(String(payload.level || "medium"), 24).toLowerCase();
      if (level === "low" || level === "medium" || level === "high") {
        state.vision.sensitivity = level;
        sendToRover({ type: "command", cmd: "sensitivity", level });
        broadcastToOperators({ type: "vision_update", vision: { ...state.vision } });
        return { ok: true, vision: { ...state.vision } };
      }
      return { ok: false, error: "Unsupported sensitivity level" };
    }

    if (cmd === "led_bar" || cmd === "led") {
      state.actuators.ledBarOn = Boolean(payload.enabled ?? payload.on);
      sendToRover({ type: "command", cmd: "led_bar", enabled: state.actuators.ledBarOn });
      broadcastToOperators({ type: "actuators_update", actuators: { ...state.actuators } });
      return { ok: true, actuators: { ...state.actuators } };
    }

    if (cmd === "confirm_extinguished") {
      const deploymentOccurred =
        state.telemetry.blanketLoaded === false ||
        state.telemetry.passiveDragReady === false ||
        state.telemetry.status === "fire_smothered" ||
        state.telemetry.status === "smothered" ||
        state.telemetry.status === "all_clear" ||
        state.telemetry.status === "deployed_awaiting_confirm" ||
        state.telemetry.status === "extinguished";
      if (!deploymentOccurred) {
        return {
          ok: false,
          error: "Cannot confirm fire extinguished before a passive AEGIS-DRAG smother pass has occurred.",
        };
      }
      const extinguished = Boolean(payload.extinguished);
      state.telemetry.fireExtinguished = extinguished;
      state.telemetry.deploying = false;
      if (extinguished) {
        state.telemetry.fireActive = false;
        state.telemetry.blanketLoaded = false;
        state.telemetry.passiveDragReady = false;
        state.actuators.passiveDragReady = false;
        state.telemetry.status = "fire_smothered";
      } else {
        state.telemetry.fireActive = true;
        state.telemetry.status = "fire_detected";
      }
      state.telemetry.updatedAt = nowIso();
      sendToRover({ type: "command", cmd: "confirm_extinguished", extinguished });
      broadcastToOperators({ type: "status", status: getPublicStatus() });
      appendChat({
        sender: "system",
        text: extinguished
          ? "Operator confirmed: fire is smothered. Pyro holding safe standby."
          : "Operator reported: fire still active. Use a UL-listed Class K/ABC extinguisher and evacuate if flare-up grows.",
      });
      return { ok: true, extinguished };
    }

    if (
      cmd === "ignite_test" ||
      cmd === "reload_blanket" ||
      cmd === "reset_drag" ||
      cmd === "reset_passive_drag"
    ) {
      if (state.manualStop) {
        return { ok: false, error: "Manual E-stop active. Clear E-stop first." };
      }
      const isReset =
        cmd === "reload_blanket" || cmd === "reset_drag" || cmd === "reset_passive_drag";
      if (isReset) {
        state.telemetry.fireActive = false;
        state.telemetry.fireExtinguished = null;
        state.telemetry.blanketLoaded = true;
        state.telemetry.passiveDragReady = true;
        state.actuators.passiveDragReady = true;
        state.telemetry.deploying = false;
        state.telemetry.deployProgress = 0;
        if (state.roverConnected) {
          state.telemetry.status = "all_clear";
        }
      } else {
        state.telemetry.fireActive = true;
        state.telemetry.fireExtinguished = null;
        state.telemetry.blanketLoaded = true;
        state.telemetry.passiveDragReady = true;
        state.actuators.passiveDragReady = true;
        state.telemetry.deploying = false;
        state.telemetry.deployProgress = 0;
        if (state.roverConnected) {
          state.telemetry.status = "fire_detected";
        }
      }
      state.telemetry.updatedAt = nowIso();
      const relayed = sendToRover({ type: "command", cmd: isReset ? "reload_blanket" : cmd });
      broadcastToOperators({ type: "status", status: getPublicStatus() });
      return { ok: true, cmd, relayed };
    }

    if (state.manualStop) {
      return {
        ok: false,
        error: "Manual E-stop interlock active. Reset E-stop before moving or smothering.",
      };
    }

    if (cmd === "drive") {
      const speedLimit =
        payload.speedLimit !== undefined
          ? clamp(payload.speedLimit, 0.2, 1.0, state.drive.speedLimit)
          : state.drive.speedLimit;
      const throttle = clamp(payload.throttle ?? 0, -1, 1, 0);
      const steer = clamp(payload.steer ?? 0, -1, 1, 0);
      state.drive.speedLimit = speedLimit;
      state.drive.throttle = throttle;
      state.drive.steer = steer;
      state.drive.lastDriveAt = throttle !== 0 || steer !== 0 ? Date.now() : 0;

      const sent = sendToRover({
        type: "command",
        cmd: "drive",
        throttle,
        steer,
        speedLimit,
      });
      return { ok: true, relayed: sent, drive: { throttle, steer, speedLimit } };
    }

    if (cmd === "stop") {
      state.drive.throttle = 0;
      state.drive.steer = 0;
      state.drive.lastDriveAt = 0;
      sendToRover({ type: "command", cmd: "drive", throttle: 0, steer: 0, speedLimit: state.drive.speedLimit });
      return { ok: true, drive: { throttle: 0, steer: 0, speedLimit: state.drive.speedLimit } };
    }

    if (cmd === "deploy_blanket") {
      if (payload.confirmationToken !== undefined && payload.confirmationToken !== null) {
        const consumed = consumeConfirmToken(payload.confirmationToken, "deploy_blanket");
        if (!consumed.ok) {
          return { ok: false, error: consumed.error };
        }
      }
      if (state.telemetry.blanketLoaded === false) {
        return { ok: false, error: "Passive AEGIS-DRAG blanket already deployed. Reset before next pass." };
      }
      if (state.telemetry.deploying) {
        return { ok: true, alreadyDeploying: true, relayed: false };
      }
      const autonomous = Boolean(payload.autonomous);
      const timestamp = nowIso();
      const sent = sendToRover({
        type: "command",
        cmd: "deploy_blanket",
        autonomous,
        timestamp,
      });
      if (!sent) {
        return {
          ok: false,
          relayed: false,
          error: "No Pyro rover connected to execute passive AEGIS-DRAG floor-drag pass.",
        };
      }
      state.drive.throttle = 0;
      state.drive.steer = 0;
      state.drive.lastDriveAt = 0;
      state.telemetry.status = "deploying";
      state.telemetry.deploying = true;
      state.telemetry.fireExtinguished = null;
      state.telemetry.updatedAt = timestamp;
      broadcastToOperators({ type: "status", status: getPublicStatus() });
      appendChat({
        sender: "system",
        text: "Passive AEGIS-DRAG 4WD floor-drag smother command sent to Pyro (zero arm motors).",
      });
      return { ok: true, relayed: true, autonomous };
    }

    return { ok: false, error: `Unknown command: ${cmd}` };
  }

  function relayOperatorChat(text) {
    const clean = sanitizeString(text, 800);
    if (!clean) return { ok: false, error: "Message cannot be empty" };
    const msg = appendChat({ sender: "operator", text: clean });
    const relayed = sendToRover({
      type: "ai_message",
      id: msg.id,
      text: clean,
      timestamp: msg.timestamp,
    });
    if (!relayed) {
      appendChat({
        sender: "system",
        replyTo: msg.id,
        text: "No Pyro rover is connected right now. Connect your UNO Q rover or click “Start simulated Pyro” to relay messages to the on-car AI.",
      });
    }
    return { ok: true, id: msg.id, relayed };
  }

  const deadmanCheckMs = Math.min(100, Math.max(25, Math.floor(deadmanMs / 3)));
  const deadmanTimer = setInterval(() => {
    if (
      (state.drive.throttle !== 0 || state.drive.steer !== 0) &&
      state.drive.lastDriveAt > 0 &&
      Date.now() - state.drive.lastDriveAt > deadmanMs
    ) {
      state.drive.throttle = 0;
      state.drive.steer = 0;
      state.drive.lastDriveAt = 0;
      state.telemetry.motorLeftPct = 0;
      state.telemetry.motorRightPct = 0;
      if (state.telemetry.throttle !== null) state.telemetry.throttle = 0;
      if (state.telemetry.steer !== null) state.telemetry.steer = 0;
      state.telemetry.updatedAt = nowIso();
      sendToRover({
        type: "command",
        cmd: "drive",
        throttle: 0,
        steer: 0,
        speedLimit: state.drive.speedLimit,
        reason: "deadman_timeout",
      });
      broadcastToOperators({
        type: "deadman_brake",
        drive: { throttle: 0, steer: 0, speedLimit: state.drive.speedLimit },
        telemetry: { ...state.telemetry },
        timestamp: state.telemetry.updatedAt,
      });
    }
  }, deadmanCheckMs);
  deadmanTimer.unref?.();

  function readRequestBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      let settled = false;
      req.on("data", (chunk) => {
        if (settled) return;
        total += chunk.length;
        if (total > MAX_BODY_BYTES) {
          settled = true;
          req.pause();
          const err = new Error("Payload too large");
          err.statusCode = 413;
          reject(err);
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (settled) return;
        settled = true;
        resolve(Buffer.concat(chunks));
      });
      req.on("error", (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      });
    });
  }

  function sendJson(res, statusCode, body, origin = null, extraHeaders = null) {
    if (res.headersSent || res.destroyed) return;
    const json = JSON.stringify(body);
    res.writeHead(statusCode, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(json, "utf8"),
      "Cache-Control": "no-store",
      ...buildCorsHeaders(origin),
      ...(extraHeaders || {}),
    });
    res.end(json);
  }

  function requireHttpPairing(req, res, parsedUrl, origin) {
    const provided = extractPairingCode(req, parsedUrl);
    if (!isValidPairingCode(provided)) {
      sendJson(
        res,
        401,
        { ok: false, error: "Invalid or missing pairing code", pairingRequired: true },
        origin,
      );
      return false;
    }
    return true;
  }

  function detachActiveRover(ws, { notifyOperators = true, logDisconnect = true } = {}) {
    if (activeRover !== ws) return;
    const wasSimulator = Boolean(state.roverInfo?.isSimulator);
    activeRover = null;
    state.roverConnected = false;
    state.roverInfo = null;
    if (wasSimulator) {
      const simToStop = simulator;
      simulator = null;
      state.simulationRunning = false;
      if (simToStop) {
        void simToStop.stop().catch(() => {});
      }
    }
    state.drive.throttle = 0;
    state.drive.steer = 0;
    state.drive.lastDriveAt = 0;
    state.telemetry.status = "disconnected";
    state.telemetry.fireActive = false;
    state.telemetry.deploying = false;
    state.telemetry.motorLeftPct = 0;
    state.telemetry.motorRightPct = 0;
    if (state.telemetry.throttle !== null) state.telemetry.throttle = 0;
    if (state.telemetry.steer !== null) state.telemetry.steer = 0;
    state.telemetry.detections = [];
    state.camera.buffer = null;
    state.camera.base64 = null;
    state.camera.mime = null;
    state.camera.fps = 0;
    state.camera.lastFrameAt = 0;
    state.camera.frameTimestamps = [];
    if (notifyOperators) {
      broadcastToOperators({ type: "status", status: getPublicStatus() });
    }
    if (logDisconnect) {
      appendChat({
        sender: "system",
        text: "Pyro rover disconnected. Camera stream and drive controls paused.",
      });
    }
  }

  async function startSimulator() {
    if (simStartPromise) {
      return simStartPromise;
    }
    if (simulator && state.simulationRunning) {
      return { ok: true, alreadyRunning: true, running: true };
    }
    if (state.roverConnected && !state.roverInfo?.isSimulator && !state.simulationRunning) {
      return { ok: false, error: "A physical Pyro rover is already connected." };
    }
    simStartPromise = (async () => {
      if (simulator) {
        await stopSimulator();
      }
      const connectHost =
        host === "0.0.0.0"
          ? "127.0.0.1"
          : host === "::" || host === "[::]"
            ? "[::1]"
            : host.includes(":") && !host.startsWith("[")
              ? `[${host}]`
              : host;
      const wsUrl = `ws://${connectHost}:${actualPort}/ws?role=rover&sim=1&name=PyroBot%204WD%20Sim%20(UNO%20Q)`;
      const sim = createRoverSimulator({ wsUrl, pairingCode });
      simulator = sim;
      state.simulationRunning = true;
      try {
        await sim.start();
        broadcastToOperators({ type: "status", status: getPublicStatus() });
        return { ok: true, running: true };
      } catch (err) {
        if (simulator === sim) {
          simulator = null;
        }
        state.simulationRunning = false;
        await sim.stop().catch(() => {});
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Failed to start simulator",
        };
      } finally {
        simStartPromise = null;
      }
    })();
    return simStartPromise;
  }

  async function stopSimulator() {
    if (simStartPromise) {
      await simStartPromise.catch(() => {});
    }
    if (!simulator && !state.simulationRunning) {
      return { ok: true, running: false, alreadyStopped: true };
    }
    const sim = simulator;
    simulator = null;
    state.simulationRunning = false;

    const simSocket = activeRover && state.roverInfo?.isSimulator ? activeRover : null;
    if (sim) {
      await sim.stop();
    }
    if (simSocket) {
      detachActiveRover(simSocket, { notifyOperators: false, logDisconnect: true });
      try {
        if (simSocket.readyState === WebSocket.OPEN || simSocket.readyState === WebSocket.CONNECTING) {
          simSocket.terminate();
        }
      } catch {
        // ignore
      }
    }
    broadcastToOperators({ type: "status", status: getPublicStatus() });
    return { ok: true, running: false };
  }

  const httpServer = http.createServer(async (req, res) => {
    const method = req.method || "GET";
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || "/", `http://${req.headers.host || `${host}:${actualPort}`}`);
    } catch {
      sendJson(res, 400, { ok: false, error: "Malformed request URL or Host header" }, null);
      return;
    }
    const pathname = parsedUrl.pathname;

    const originCheck = checkOrigin(req);
    if (!originCheck.allowed) {
      sendJson(res, 403, { ok: false, error: "Forbidden origin" }, null);
      return;
    }

    if (method === "OPTIONS") {
      res.writeHead(204, buildCorsHeaders(originCheck.origin));
      res.end();
      return;
    }

    try {
      if (method === "GET" && pathname === "/api/health") {
        sendJson(
          res,
          200,
          {
            ok: true,
            service: "pyrobot-connect-backend",
            pairingRequired: true,
            roverConnected: state.roverConnected,
            simulationRunning: state.simulationRunning,
            operators: operators.size,
            cameraFps: state.camera.fps,
            uptimeSec: Math.round((Date.now() - state.startedAt) / 1000),
          },
          originCheck.origin,
        );
        return;
      }

      if (method === "GET" && pathname === "/api/pairing") {
        if (!exposeLocalPairing) {
          sendJson(
            res,
            403,
            { ok: false, error: "Local pairing discovery is disabled" },
            originCheck.origin,
          );
          return;
        }
        if (!isLoopbackAddress(req.socket?.remoteAddress)) {
          sendJson(
            res,
            403,
            { ok: false, error: "Pairing discovery is restricted to loopback clients" },
            originCheck.origin,
          );
          return;
        }
        sendJson(res, 200, { ok: true, pairingCode }, originCheck.origin);
        return;
      }

      if (method === "GET" && (pathname === "/api/status" || pathname === "/api/state")) {
        if (requirePairingOnReads && !requireHttpPairing(req, res, parsedUrl, originCheck.origin)) {
          return;
        }
        sendJson(res, 200, getPublicStatus(), originCheck.origin);
        return;
      }

      if (method === "GET" && pathname === "/api/alerts") {
        if (requirePairingOnReads && !requireHttpPairing(req, res, parsedUrl, originCheck.origin)) {
          return;
        }
        sendJson(res, 200, { ok: true, alerts: state.alerts.slice(-MAX_ALERTS) }, originCheck.origin);
        return;
      }

      if (method === "GET" && pathname === "/api/telemetry/history") {
        if (requirePairingOnReads && !requireHttpPairing(req, res, parsedUrl, originCheck.origin)) {
          return;
        }
        sendJson(res, 200, { ok: true, samples: state.telemetryHistory }, originCheck.origin);
        return;
      }

      if (method === "GET" && pathname === "/api/camera/frame") {
        if (requirePairingOnReads && !requireHttpPairing(req, res, parsedUrl, originCheck.origin)) {
          return;
        }
        if (!state.camera.buffer) {
          sendJson(res, 404, { ok: false, error: "No camera frame available yet" }, originCheck.origin);
          return;
        }
        const safeMime = normalizeCameraMime(state.camera.mime || "image/jpeg");
        res.writeHead(200, {
          "Content-Type": safeMime,
          "Content-Length": state.camera.buffer.length,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          ...buildCorsHeaders(originCheck.origin),
        });
        res.end(state.camera.buffer);
        return;
      }

      if (method === "GET" && pathname === "/api/camera/stream") {
        if (requirePairingOnReads && !requireHttpPairing(req, res, parsedUrl, originCheck.origin)) {
          return;
        }
        if (mjpegClients.size >= MAX_MJPEG_CLIENTS) {
          sendJson(
            res,
            503,
            { ok: false, error: "Too many concurrent camera stream viewers" },
            originCheck.origin,
          );
          return;
        }
        res.writeHead(200, {
          "Content-Type": "multipart/x-mixed-replace; boundary=pyroframe",
          "Cache-Control": "no-store, no-cache",
          "X-Content-Type-Options": "nosniff",
          Connection: "keep-alive",
          ...buildCorsHeaders(originCheck.origin),
        });
        mjpegClients.add(res);
        if (state.camera.buffer && state.camera.mime && !res.writableEnded && !res.destroyed) {
          const safeMime = normalizeCameraMime(state.camera.mime);
          res.write(
            `--pyroframe\r\nContent-Type: ${safeMime}\r\nContent-Length: ${state.camera.buffer.length}\r\n\r\n`,
          );
          res.write(state.camera.buffer);
          res.write("\r\n");
        }
        const cleanup = () => {
          mjpegClients.delete(res);
        };
        req.on("close", cleanup);
        res.on("close", cleanup);
        res.on("error", cleanup);
        return;
      }

      if (method === "POST" && pathname === "/api/camera/frame") {
        if (!requireHttpPairing(req, res, parsedUrl, originCheck.origin)) return;
        const body = await readRequestBody(req);
        const contentType = normalizeCameraMime(req.headers["content-type"] || "image/jpeg");
        const accepted = handleCameraFrame(body, contentType);
        sendJson(res, accepted ? 200 : 400, { ok: accepted, seq: state.camera.frameSeq }, originCheck.origin);
        return;
      }

      if (method === "POST" && pathname === "/api/device/telemetry") {
        if (!requireHttpPairing(req, res, parsedUrl, originCheck.origin)) return;
        const body = await readRequestBody(req);
        const parsed = parseJsonObject(body);
        ingestTelemetry(parsed);
        sendJson(res, 200, { ok: true, manualStop: state.manualStop }, originCheck.origin);
        return;
      }

      if (method === "POST" && pathname === "/api/confirm-token") {
        if (!requireHttpPairing(req, res, parsedUrl, originCheck.origin)) return;
        const body = await readRequestBody(req);
        const parsed = parseJsonObject(body, { allowEmpty: true });
        const result = issueConfirmToken(
          sanitizeString(String(parsed.action || "deploy_blanket"), 48) || "deploy_blanket",
        );
        sendJson(res, result.ok ? 200 : 409, result, originCheck.origin);
        return;
      }

      if (method === "POST" && pathname === "/api/command") {
        if (!requireHttpPairing(req, res, parsedUrl, originCheck.origin)) return;
        const body = await readRequestBody(req);
        const parsed = parseJsonObject(body);
        const result = handleOperatorCommand(parsed);
        sendJson(res, result.ok ? 200 : 400, result, originCheck.origin);
        return;
      }

      if (method === "POST" && pathname === "/api/chat") {
        if (!requireHttpPairing(req, res, parsedUrl, originCheck.origin)) return;
        const body = await readRequestBody(req);
        const parsed = parseJsonObject(body);
        const result = relayOperatorChat(parsed.text || "");
        sendJson(res, result.ok ? 200 : 400, result, originCheck.origin);
        return;
      }

      if (method === "POST" && (pathname === "/api/sim/start" || pathname === "/api/simulator/start")) {
        if (!requireHttpPairing(req, res, parsedUrl, originCheck.origin)) return;
        const result = await startSimulator();
        sendJson(res, result.ok ? 200 : 409, result, originCheck.origin);
        return;
      }

      if (method === "POST" && (pathname === "/api/sim/stop" || pathname === "/api/simulator/stop")) {
        if (!requireHttpPairing(req, res, parsedUrl, originCheck.origin)) return;
        const result = await stopSimulator();
        sendJson(res, 200, result, originCheck.origin);
        return;
      }

      sendJson(res, 404, { ok: false, error: "Not found" }, originCheck.origin);
    } catch (err) {
      if (!res.headersSent && !res.destroyed) {
        const statusCode =
          err && typeof err === "object" && typeof err.statusCode === "number"
            ? err.statusCode
            : 400;
        sendJson(
          res,
          statusCode,
          {
            ok: false,
            error: err instanceof Error ? err.message : "Bad request",
          },
          originCheck.origin,
          statusCode === 413 ? { Connection: "close" } : null,
        );
      }
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES + 65536 });

  const wsPingTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (client.isAlive === false) {
        try {
          client.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {
        // ignore
      }
    }
  }, wsPingIntervalMs);
  wsPingTimer.unref?.();

  httpServer.on("upgrade", (req, socket, head) => {
    const originCheck = checkOrigin(req);
    if (!originCheck.allowed) {
      try {
        socket.write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
      } catch {
        // ignore
      }
      socket.destroy();
      return;
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || "/", `http://${req.headers.host || `${host}:${actualPort}`}`);
    } catch {
      try {
        socket.write("HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
      } catch {
        // ignore
      }
      socket.destroy();
      return;
    }
    if (parsedUrl.pathname !== "/ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req, parsedUrl);
    });
  });

  wss.on("connection", (ws, req, parsedUrl) => {
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });
    ws.on("error", () => {
      // swallow transport errors; close handler cleans up state
    });

    const providedCode = extractPairingCode(req, parsedUrl);
    if (!isValidPairingCode(providedCode)) {
      try {
        ws.close(4401, "Invalid pairing code");
      } catch {
        // ignore
      }
      return;
    }

    const role = (parsedUrl.searchParams.get("role") || "operator").toLowerCase();

    if (role === "rover") {
      const isSimConn = parsedUrl.searchParams.get("sim") === "1";
      if (activeRover && activeRover !== ws) {
        const previousRover = activeRover;
        const previousWasSim = Boolean(state.roverInfo?.isSimulator);
        activeRover = null;
        if (previousWasSim && !isSimConn) {
          const simToStop = simulator;
          simulator = null;
          state.simulationRunning = false;
          if (simToStop) {
            void simToStop.stop().catch(() => {});
          }
        }
        try {
          previousRover.close(1000, "Replaced by newer rover connection");
        } catch {
          // ignore
        }
      }
      activeRover = ws;
      state.roverConnected = true;
      state.roverInfo = {
        name: sanitizeString(parsedUrl.searchParams.get("name") || "PyroBot 4WD (UNO Q)", 80),
        connectedAt: nowIso(),
        isSimulator: isSimConn,
      };

      safeSendJson(ws, {
        type: "welcome",
        manualStop: state.manualStop,
        vision: state.vision,
        actuators: state.actuators,
      });
      broadcastToOperators({ type: "status", status: getPublicStatus() });
      appendChat({
        sender: "system",
        text: `${state.roverInfo.name} connected. Live camera, telemetry, drive controls, and on-car AI relay are active.`,
      });

      ws.on("message", (data, isBinary) => {
        ws.isAlive = true;
        if (isBinary) {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
          handleCameraFrame(buf, detectCameraMime(buf, "image/jpeg"));
          return;
        }
        let msg;
        try {
          msg = parseJsonObject(data);
        } catch {
          return;
        }

        if (msg.type === "ping") {
          safeSendJson(ws, { type: "pong", t: msg.t ?? Date.now() });
          return;
        }

        if (msg.type === "hello") {
          state.roverInfo = {
            name: sanitizeString(String(msg.name || state.roverInfo?.name || "PyroBot 4WD"), 80),
            firmware: sanitizeString(String(msg.firmware || "UNO Q"), 48),
            board: sanitizeString(String(msg.board || "Qualcomm Arduino UNO Q"), 64),
            connectedAt: state.roverInfo?.connectedAt || nowIso(),
            isSimulator: Boolean(msg.isSimulator ?? state.roverInfo?.isSimulator),
          };
          broadcastToOperators({ type: "status", status: getPublicStatus() });
          return;
        }

        if (msg.type === "alert") {
          appendAlert(msg.alert && typeof msg.alert === "object" ? msg.alert : msg);
          return;
        }

        if (msg.type === "telemetry" || msg.type === "fire" || msg.type === "clear" || msg.type === "estop") {
          ingestTelemetry(msg.payload || msg);
          return;
        }

        if (msg.type === "camera_frame" && typeof msg.data === "string") {
          const buf = Buffer.from(msg.data, "base64");
          const mime = normalizeCameraMime(msg.mime || "image/jpeg");
          handleCameraFrame(buf, mime, { width: msg.width, height: msg.height });
          return;
        }

        if (msg.type === "ai_reply" && typeof msg.text === "string") {
          appendChat({
            sender: "rover_ai",
            replyTo: typeof msg.replyTo === "string" ? msg.replyTo : undefined,
            text: msg.text,
            telemetry: msg.telemetry || {
              confidence: state.telemetry.confidence,
              peakTempC: state.telemetry.peakTempC,
              standoffCm: state.telemetry.standoffCm,
              status: state.telemetry.status,
            },
          });
        }
      });

      ws.on("close", () => {
        detachActiveRover(ws, { notifyOperators: true, logDisconnect: true });
      });
      return;
    }

    operators.add(ws);
    const initialSnapshot = getPublicStatus();
    safeSendJson(ws, {
      type: "hello",
      state: initialSnapshot,
      status: initialSnapshot,
      alerts: initialSnapshot.alerts,
      history: state.telemetryHistory,
    });
    safeSendJson(ws, {
      type: "status",
      status: initialSnapshot,
      alerts: initialSnapshot.alerts,
      history: state.telemetryHistory,
    });
    if (state.camera.base64) {
      safeSendJson(ws, {
        type: "camera_frame",
        mime: state.camera.mime,
        seq: state.camera.frameSeq,
        fps: state.camera.fps,
        width: state.camera.width,
        height: state.camera.height,
        timestamp: state.camera.lastFrameAt,
        data: state.camera.base64,
      });
    }

    ws.on("message", (data) => {
      ws.isAlive = true;
      let msg;
      try {
        msg = parseJsonObject(data);
      } catch {
        return;
      }

      if (msg.type === "ping") {
        safeSendJson(ws, { type: "pong", t: msg.t ?? Date.now() });
        return;
      }
      const reqId =
        typeof msg.reqId === "string" && msg.reqId.trim()
          ? sanitizeString(msg.reqId, 128)
          : typeof msg.reqId === "number" && Number.isFinite(msg.reqId)
            ? msg.reqId
            : undefined;
      if (msg.type === "request_confirm_token") {
        const resTok = issueConfirmToken(msg.action || "deploy_blanket");
        safeSendJson(ws, {
          type: "confirm_token",
          ...resTok,
          ...(reqId !== undefined ? { reqId } : {}),
        });
        return;
      }
      if (msg.type === "command") {
        const result = handleOperatorCommand(msg, { fromWs: true });
        const ackCmd = sanitizeString(String(msg.cmd ?? result.cmd ?? ""), 48).toLowerCase();
        safeSendJson(ws, {
          type: "command_ack",
          ...result,
          cmd: ackCmd,
          ...(reqId !== undefined ? { reqId } : {}),
        });
        return;
      }
      if (msg.type === "ai_message" && typeof msg.text === "string") {
        const result = relayOperatorChat(msg.text);
        safeSendJson(ws, { type: "chat_ack", ...result });
      }
    });

    ws.on("close", () => {
      operators.delete(ws);
      if (operators.size === 0 && (state.drive.throttle !== 0 || state.drive.steer !== 0)) {
        state.drive.throttle = 0;
        state.drive.steer = 0;
        state.drive.lastDriveAt = 0;
        state.telemetry.motorLeftPct = 0;
        state.telemetry.motorRightPct = 0;
        sendToRover({ type: "command", cmd: "drive", throttle: 0, steer: 0, speedLimit: state.drive.speedLimit });
      }
    });
  });

  async function start() {
    await new Promise((resolve, reject) => {
      httpServer.once("error", reject);
      httpServer.listen(port, host, () => {
        const addr = httpServer.address();
        if (addr && typeof addr === "object") {
          actualPort = addr.port;
        }
        resolve();
      });
    });
    return { host, port: actualPort };
  }

  async function stop() {
    clearInterval(deadmanTimer);
    clearInterval(wsPingTimer);
    await stopSimulator();
    for (const res of mjpegClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    mjpegClients.clear();
    for (const client of operators) {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    operators.clear();
    if (activeRover) {
      try {
        activeRover.terminate();
      } catch {
        // ignore
      }
      activeRover = null;
    }
    state.roverConnected = false;
    state.roverInfo = null;
    await new Promise((resolve) => wss.close(() => resolve()));
    httpServer.closeAllConnections?.();
    await new Promise((resolve) => httpServer.close(() => resolve()));
  }

  return {
    start,
    stop,
    getPublicStatus,
    startSimulator,
    stopSimulator,
    getPort: () => actualPort,
    getPairingCode: () => pairingCode,
  };
}

const isDirectMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectMain) {
  const backend = createPyroBackend();
  backend
    .start()
    .then(({ host, port }) => {
      process.stdout.write(
        `Pyro Connect Backend listening on http://${host}:${port} (WS: ws://${host}:${port}/ws)\n` +
          `Pairing code: ${backend.getPairingCode()}\n`,
      );
    })
    .catch((err) => {
      process.stderr.write(`Failed to start Pyro Connect Backend: ${err?.message || err}\n`);
      process.exit(1);
    });

  const shutdown = async () => {
    await backend.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
