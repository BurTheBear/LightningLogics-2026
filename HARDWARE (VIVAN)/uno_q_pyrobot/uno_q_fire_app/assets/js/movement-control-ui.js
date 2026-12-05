/**
 * PyroBot Fire Vision — Movement Guidance & Safety Controls UI Module
 *
 * Keeps all header telemetry pills, hero KPI readouts, movement guidance card,
 * differential wheel bars, radar/digital-twin stats, safety activity log, and
 * hardware-backed safety controls synchronized with the Arduino UNO Q + STM32U585
 * FastAPI bridge.
 */

const VALID_LOG_LEVELS = new Set(["fire", "deploy", "estop", "clear", "info"]);

function resolveElement(elements, id, aliases = []) {
  if (elements && typeof elements === "object") {
    if (typeof elements.querySelector === "function") {
      const found = elements.querySelector(`#${id}`);
      if (found) return found;
    } else {
      if (elements[id]) return elements[id];
      for (const alias of aliases) {
        if (elements[alias]) return elements[alias];
      }
    }
  }
  return typeof document !== "undefined" ? document.getElementById(id) : null;
}

function setText(el, text) {
  if (!el) return;
  const next = String(text);
  if (el.textContent !== next) {
    el.textContent = next;
  }
}

function formatSignedPct(value) {
  const rounded = Math.round(Number(value) || 0);
  const safe = rounded === 0 ? 0 : Math.max(-100, Math.min(100, rounded));
  return `${safe > 0 ? "+" : ""}${safe}%`;
}

function formatSignedDeg(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return "0°";
  const rounded = Math.round(num * 10) / 10;
  if (rounded === 0) return "0°";
  const str = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${rounded > 0 ? "+" : ""}${str}°`;
}

function formatStandoff(cm) {
  if (cm === null || cm === undefined) return "—";
  const num = Number(cm);
  if (!Number.isFinite(num)) return "—";
  return num < 20 ? `~${num.toFixed(2)} cm` : `~${Math.round(num)} cm`;
}

function formatFps(fps) {
  const num = Number(fps);
  return `${Number.isFinite(num) ? num.toFixed(1) : "0.0"} FPS`;
}

function formatActionLabel(action) {
  if (!action) return "WAITING";
  return String(action).replace(/_/g, " ");
}

function normalizeLogLevel(rawLevel) {
  const lower = String(rawLevel || "info").trim().toLowerCase();
  if (VALID_LOG_LEVELS.has(lower)) return lower;
  if (lower.includes("fire") || lower.includes("flame") || lower.includes("danger")) return "fire";
  if (lower.includes("deploy") || lower.includes("blanket")) return "deploy";
  if (lower.includes("estop") || lower.includes("stop") || lower.includes("halt")) return "estop";
  if (lower.includes("clear") || lower.includes("ok") || lower.includes("safe")) return "clear";
  return "info";
}

function formatLogTimestamp(ts) {
  if (!ts) return "";
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return String(ts);
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function updateWheelBar(barEl, pct) {
  if (!barEl) return;
  const clamped = Math.max(-100, Math.min(100, Number(pct) || 0));
  const scale = Math.abs(clamped) / 100;
  barEl.style.transform = `scaleX(${scale.toFixed(3)})`;
  barEl.classList.toggle("reverse", clamped < 0);
}

function isTypingTarget(target) {
  if (!target || typeof Element === "undefined" || !(target instanceof Element)) {
    return false;
  }
  const tag = target.tagName;
  if (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    tag === "BUTTON" ||
    tag === "A"
  ) {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return Boolean(
    target.closest &&
      target.closest(
        'input, textarea, select, button, a, [role="button"], #dropzone-model, [contenteditable="true"], [contenteditable=""]'
      )
  );
}

async function postJson(url, payload = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || (data && data.ok === false)) {
    const detail = data && (data.detail || data.error) ? data.detail || data.error : `HTTP ${res.status}`;
    throw new Error(`${url} failed: ${detail}`);
  }
  return data;
}

export function initMovementController(elements, { onStateRefresh, onAlertTransition } = {}) {
  const dom = {
    // Header pills
    pillCamera: resolveElement(elements, "pill-camera", ["pillCamera", "cameraPill"]),
    pillStm32: resolveElement(elements, "pill-stm32", ["pillStm32", "stm32Pill"]),
    pillBoardLink: resolveElement(elements, "pill-board-link", ["pillBoardLink", "boardLinkPill"]),

    // Hero KPI strip
    heroAction: resolveElement(elements, "hero-action", ["heroAction"]),
    heroDirection: resolveElement(elements, "hero-direction", ["heroDirection"]),
    heroStandoff: resolveElement(elements, "hero-standoff", ["heroStandoff"]),
    heroFps: resolveElement(elements, "hero-fps", ["heroFps"]),
    heroModelName: resolveElement(elements, "hero-model-name", ["heroModelName"]),

    // Movement Guidance Card
    moveCard: resolveElement(elements, "move-card", ["moveCard"]),
    navActionCode: resolveElement(elements, "nav-action-code", ["navActionCode"]),
    navArrow: resolveElement(elements, "nav-arrow", ["navArrow"]),
    navText: resolveElement(elements, "nav-text", ["navText"]),
    navSub: resolveElement(elements, "nav-sub", ["navSub"]),
    motorLeft: resolveElement(elements, "motor-left", ["motorLeft"]),
    motorRight: resolveElement(elements, "motor-right", ["motorRight"]),
    barLeft: resolveElement(elements, "bar-left", ["barLeft"]),
    barRight: resolveElement(elements, "bar-right", ["barRight"]),
    navStandoff: resolveElement(elements, "nav-standoff", ["navStandoff"]),
    navBearing: resolveElement(elements, "nav-bearing", ["navBearing"]),

    // Radar & Digital Twin readouts
    radarBearing: resolveElement(elements, "radar-bearing", ["radarBearing"]),
    radarStandoff: resolveElement(elements, "radar-standoff", ["radarStandoff"]),
    radarClearance: resolveElement(elements, "radar-clearance", ["radarClearance"]),
    twinBlanketReadout: resolveElement(elements, "twin-blanket-readout", ["twinBlanketReadout"]),
    twinDriveReadout: resolveElement(elements, "twin-drive-readout", ["twinDriveReadout"]),
    aegisDragPanel: resolveElement(elements, "aegis-drag-panel", ["aegisDragPanel"]),
    aegisDragStatus: resolveElement(elements, "aegis-drag-status", ["aegisDragStatus"]),

    // Safety & Activity Log
    eventLog: resolveElement(elements, "event-log", ["eventLog"]),

    // Interactive Controls
    btnEstop: resolveElement(elements, "btn-estop", ["btnEstop", "estopBtn"]),
    btnClearEstop: resolveElement(elements, "btn-clear-estop", ["btnClearEstop", "clearEstopBtn"]),
    chkMotors: resolveElement(elements, "chk-motors", ["chkMotors", "motorsCheckbox"]),
    chkAutopatrol: resolveElement(elements, "chk-autopatrol", ["chkAutopatrol", "autoPatrolCheckbox"]),

    // Direct 4WD Manual Drive & 100% Pivot Controls
    driveLinkStatus: resolveElement(elements, "drive-link-status", ["driveLinkStatus"]),
    btnDriveFwd: resolveElement(elements, "btn-drive-fwd", ["btnDriveFwd"]),
    btnDriveLeft: resolveElement(elements, "btn-drive-left", ["btnDriveLeft"]),
    btnDriveStop: resolveElement(elements, "btn-drive-stop", ["btnDriveStop"]),
    btnDriveRight: resolveElement(elements, "btn-drive-right", ["btnDriveRight"]),
    btnDriveRev: resolveElement(elements, "btn-drive-rev", ["btnDriveRev"]),
  };

  const pending = new Set();
  const cleanups = [];
  let lastState = null;
  let lastLogSignature = null;
  let lastAlertLevel = "clear";
  let destroyed = false;

  // Persistent zero-lag /ws/control channel with automatic POST /api/drive fallback
  const MANUAL_DRIVE_DURATION_MS = 550;
  const MANUAL_DRIVE_HEARTBEAT_MS = 200;
  let controlWs = null;
  let controlWsRetryTimer = null;
  let driveHeartbeatTimer = null;
  let activePointerDrive = null; // { throttle, steer, speed_limit, el }
  const heldDriveKeys = new Set();

  function setDriveLinkBadge(label, status) {
    if (!dom.driveLinkStatus) return;
    setText(dom.driveLinkStatus, label);
    dom.driveLinkStatus.dataset.status = status;
  }

  function connectControlWs() {
    if (destroyed) return;
    if (
      typeof WebSocket === "undefined" ||
      typeof window === "undefined" ||
      !window.location ||
      !window.location.host
    ) {
      setDriveLinkBadge("HTTP DRIVE", "http");
      return;
    }
    if (
      controlWs &&
      (controlWs.readyState === WebSocket.OPEN || controlWs.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}/ws/control`;
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      setDriveLinkBadge("HTTP DRIVE", "http");
      return;
    }
    controlWs = ws;
    ws.onopen = () => {
      if (destroyed || controlWs !== ws) return;
      setDriveLinkBadge("WS LIVE", "ws");
    };
    ws.onclose = () => {
      if (controlWs === ws) controlWs = null;
      if (destroyed) return;
      setDriveLinkBadge("HTTP FALLBACK", "http");
      if (!controlWsRetryTimer) {
        controlWsRetryTimer = setTimeout(() => {
          controlWsRetryTimer = null;
          connectControlWs();
        }, 2000);
      }
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {}
    };
  }

  function sendManualCommand(payload) {
    if (controlWs && controlWs.readyState === WebSocket.OPEN) {
      try {
        controlWs.send(JSON.stringify(payload));
        return;
      } catch {}
    }
    // Automatic HTTP fallback when /ws/control is reconnecting
    const httpBody =
      payload.cmd === "stop"
        ? { throttle: 0, steer: 0, speed_limit: 1.0, duration_ms: 0 }
        : {
            throttle: payload.throttle,
            steer: payload.steer,
            speed_limit: payload.speed_limit,
            duration_ms: payload.duration_ms,
          };
    postJson("/api/drive", httpBody).catch(() => {});
  }

  function computeDesiredManualVector() {
    if (activePointerDrive) {
      return {
        throttle: activePointerDrive.throttle,
        steer: activePointerDrive.steer,
        speed_limit: activePointerDrive.speed_limit,
      };
    }
    let throttle = 0;
    let steer = 0;
    if (heldDriveKeys.has("fwd")) throttle += 1;
    if (heldDriveKeys.has("rev")) throttle -= 1;
    if (heldDriveKeys.has("right")) steer += 1;
    if (heldDriveKeys.has("left")) steer -= 1;
    if (throttle === 0 && steer === 0) return null;
    // Full ±1.0 steer and speed_limit = 1.0 guarantee immediate 100% opposing 4WD tank pivots!
    return { throttle, steer, speed_limit: 1.0 };
  }

  function syncDriveButtonHighlights() {
    const vec = computeDesiredManualVector();
    if (dom.btnDriveFwd) dom.btnDriveFwd.classList.toggle("is-active", Boolean(vec && vec.throttle > 0));
    if (dom.btnDriveRev) dom.btnDriveRev.classList.toggle("is-active", Boolean(vec && vec.throttle < 0));
    if (dom.btnDriveLeft) dom.btnDriveLeft.classList.toggle("is-active", Boolean(vec && vec.steer < 0));
    if (dom.btnDriveRight) dom.btnDriveRight.classList.toggle("is-active", Boolean(vec && vec.steer > 0));
  }

  function stopDriveHeartbeat() {
    if (driveHeartbeatTimer) {
      clearInterval(driveHeartbeatTimer);
      driveHeartbeatTimer = null;
    }
  }

  function issueStopManualDrive() {
    activePointerDrive = null;
    heldDriveKeys.clear();
    stopDriveHeartbeat();
    syncDriveButtonHighlights();
    sendManualCommand({ cmd: "stop", throttle: 0, steer: 0, duration_ms: 0 });
  }

  function dispatchCurrentManualVector() {
    const isEstop = Boolean(lastState && lastState.safety && lastState.safety.manual_stop);
    if (isEstop) {
      stopDriveHeartbeat();
      syncDriveButtonHighlights();
      return;
    }
    const vec = computeDesiredManualVector();
    syncDriveButtonHighlights();
    if (!vec) {
      stopDriveHeartbeat();
      sendManualCommand({ cmd: "stop", throttle: 0, steer: 0, duration_ms: 0 });
      return;
    }
    sendManualCommand({
      cmd: "drive",
      throttle: vec.throttle,
      steer: vec.steer,
      speed_limit: vec.speed_limit,
      duration_ms: MANUAL_DRIVE_DURATION_MS,
    });
    if (!driveHeartbeatTimer) {
      driveHeartbeatTimer = setInterval(() => {
        const cur = computeDesiredManualVector();
        const estopNow = Boolean(lastState && lastState.safety && lastState.safety.manual_stop);
        if (!cur || estopNow) {
          stopDriveHeartbeat();
          if (!cur) sendManualCommand({ cmd: "stop", throttle: 0, steer: 0, duration_ms: 0 });
          syncDriveButtonHighlights();
          return;
        }
        sendManualCommand({
          cmd: "drive",
          throttle: cur.throttle,
          steer: cur.steer,
          speed_limit: cur.speed_limit,
          duration_ms: MANUAL_DRIVE_DURATION_MS,
        });
      }, MANUAL_DRIVE_HEARTBEAT_MS);
    }
  }

  connectControlWs();

  function addListener(target, eventName, handler, options) {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener(eventName, handler, options);
    cleanups.push(() => target.removeEventListener(eventName, handler, options));
  }

  function syncControlStates(state) {
    const safety = (state && state.safety) || {};
    const cfg = (state && state.config) || {};
    const manualStop = Boolean(safety.manual_stop);

    if (dom.btnEstop) {
      dom.btnEstop.disabled = pending.has("estop");
      dom.btnEstop.setAttribute("aria-pressed", String(manualStop));
      dom.btnEstop.classList.toggle("active", manualStop);
    }

    if (dom.btnClearEstop) {
      dom.btnClearEstop.classList.toggle("hidden", !manualStop);
      dom.btnClearEstop.hidden = !manualStop;
      dom.btnClearEstop.disabled = !manualStop || pending.has("clearEstop");
    }

    if (dom.chkMotors) {
      dom.chkMotors.disabled = pending.has("motors");
      if (!pending.has("motors") && cfg.motors_armed !== undefined) {
        dom.chkMotors.checked = Boolean(cfg.motors_armed);
      }
    }

    if (dom.chkAutopatrol) {
      dom.chkAutopatrol.disabled = pending.has("autopatrol");
      if (!pending.has("autopatrol") && cfg.auto_patrol !== undefined) {
        dom.chkAutopatrol.checked = Boolean(cfg.auto_patrol);
      }
    }

    for (const btn of [
      dom.btnDriveFwd,
      dom.btnDriveLeft,
      dom.btnDriveStop,
      dom.btnDriveRight,
      dom.btnDriveRev,
    ]) {
      if (btn) btn.disabled = manualStop;
    }
    if (manualStop && (activePointerDrive || heldDriveKeys.size > 0)) {
      activePointerDrive = null;
      heldDriveKeys.clear();
      stopDriveHeartbeat();
      syncDriveButtonHighlights();
    }
  }

  async function runControlAction(key, controlEl, actionFn, onSuccess) {
    if (pending.has(key)) return;
    pending.add(key);

    if (controlEl) {
      controlEl.disabled = true;
      controlEl.setAttribute("aria-busy", "true");
      controlEl.classList.add("is-pending");
    }

    try {
      const result = await actionFn();
      if (typeof onSuccess === "function") {
        onSuccess(result);
      }
    } catch (err) {
      console.error(`[movement-control-ui] "${key}" failed:`, err);
    } finally {
      if (typeof onStateRefresh === "function") {
        try {
          await onStateRefresh();
        } catch (refreshErr) {
          console.error("[movement-control-ui] onStateRefresh failed:", refreshErr);
        }
      }

      pending.delete(key);
      if (controlEl) {
        controlEl.removeAttribute("aria-busy");
        controlEl.classList.remove("is-pending");
      }

      if (lastState) {
        syncControlStates(lastState);
      } else if (controlEl) {
        controlEl.disabled = false;
      }
    }
  }

  function triggerEstop() {
    activePointerDrive = null;
    heldDriveKeys.clear();
    stopDriveHeartbeat();
    syncDriveButtonHighlights();
    return runControlAction(
      "estop",
      dom.btnEstop,
      () => postJson("/api/estop"),
      () => {
        if (lastState && lastState.safety) {
          lastState.safety.manual_stop = true;
        }
      }
    );
  }

  function triggerClearEstop() {
    return runControlAction(
      "clearEstop",
      dom.btnClearEstop,
      () => postJson("/api/clear_estop"),
      () => {
        if (lastState && lastState.safety) {
          lastState.safety.manual_stop = false;
        }
      }
    );
  }

  function renderEventLog(logs) {
    if (!dom.eventLog) return;
    const entries = Array.isArray(logs) ? logs.slice(0, 20) : [];
    const signature =
      entries.length === 0
        ? "__empty__"
        : entries.map((e) => `${e.timestamp || ""}|${e.level || ""}|${e.message || ""}`).join("\n");

    if (signature === lastLogSignature) return;
    lastLogSignature = signature;

    dom.eventLog.textContent = "";

    if (entries.length === 0) {
      const emptyLi = document.createElement("li");
      emptyLi.className = "muted";
      emptyLi.textContent = "Waiting for events…";
      dom.eventLog.appendChild(emptyLi);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const item of entries) {
      const level = normalizeLogLevel(item && item.level);
      const timeStr = formatLogTimestamp(item && item.timestamp);
      const msg = item && item.message ? String(item.message) : "";

      const li = document.createElement("li");
      li.className = `log-item log-${level}`;
      li.dataset.level = level;

      if (timeStr) {
        const timeEl = document.createElement("span");
        timeEl.className = "log-time";
        timeEl.textContent = timeStr;
        li.appendChild(timeEl);
      }

      const tagEl = document.createElement("span");
      tagEl.className = `log-tag log-tag-${level}`;
      tagEl.dataset.level = level;
      tagEl.textContent = level.toUpperCase();
      li.appendChild(tagEl);

      const msgEl = document.createElement("span");
      msgEl.className = "log-message";
      msgEl.textContent = msg;
      li.appendChild(msgEl);

      fragment.appendChild(li);
    }

    dom.eventLog.appendChild(fragment);
  }

  function detectAlertTransition(state, isEstop, isDangerousFire) {
    const nextLevel = isEstop ? "estop" : isDangerousFire ? "fire" : "clear";
    if (nextLevel === lastAlertLevel) return;

    const prevLevel = lastAlertLevel;
    lastAlertLevel = nextLevel;

    if (typeof onAlertTransition === "function") {
      try {
        onAlertTransition(nextLevel, {
          previous: prevLevel,
          isDangerousFire,
          manualStop: isEstop,
          state,
        });
      } catch (err) {
        console.error("[movement-control-ui] onAlertTransition failed:", err);
      }
    }
  }

  function update(state) {
    if (!state || typeof state !== "object") return;
    lastState = state;

    const nav = state.navigation || {};
    const safety = state.safety || {};
    const cfg = state.config || {};

    const isEstop = Boolean(safety.manual_stop) || nav.action === "ESTOP_HALT";
    const isPersonHold = !isEstop && (nav.person_clear === false || nav.action === "HOLD_PERSON_NEARBY");
    const isDangerousFire = !isEstop && Boolean(nav.is_dangerous_fire);

    const frameCount = Number(state.frame_count || 0);
    const leftPct = isEstop ? 0 : Math.round(Number(nav.motor_left_pct || 0));
    const rightPct = isEstop ? 0 : Math.round(Number(nav.motor_right_pct || 0));
    const standoffText = formatStandoff(nav.standoff_cm);
    const bearingText = formatSignedDeg(nav.bearing_deg);
    const actionCode = nav.action || "WAITING";
    const directionText = nav.direction_text || "Waiting for frames…";
    const isStandoffReady =
      !isEstop &&
      (Boolean(nav.standoff_locked) ||
        actionCode === "FIRE_STANDOFF_HOLD" ||
        actionCode === "DRAG_BLANKET_READY");

    // 1. Header pills
    if (dom.pillCamera) {
      setText(dom.pillCamera, `Camera: ${state.camera_source || "waiting…"}`);
      dom.pillCamera.classList.toggle("ok", frameCount > 0);
      dom.pillCamera.dataset.status = frameCount > 0 ? "online" : "waiting";
    }

    if (dom.pillStm32) {
      const stmConnected = Boolean(safety.stm32_bridge_connected);
      setText(
        dom.pillStm32,
        stmConnected
          ? "STM32 Bridge: connected (4WD)"
          : "STM32 Bridge: standby"
      );
      dom.pillStm32.classList.toggle("ok", stmConnected);
      dom.pillStm32.dataset.status = isEstop ? "estop" : stmConnected ? "online" : "standby";
      dom.pillStm32.title = safety.stm32_last_error ? String(safety.stm32_last_error) : "";
    }

    if (dom.pillBoardLink) {
      const isOffline = state.connected === false || state.offline === true;
      const boardShort = state.board
        ? String(state.board).replace(/^Qualcomm\s+Arduino\s+/i, "")
        : "UNO Q";
      setText(
        dom.pillBoardLink,
        isOffline
          ? `${boardShort} Link: offline`
          : isEstop
            ? `${boardShort} Link: E-STOP`
            : `${boardShort} Link: online`
      );
      dom.pillBoardLink.classList.toggle("ok", !isOffline);
      dom.pillBoardLink.classList.toggle("offline", isOffline);
      dom.pillBoardLink.dataset.status = isOffline ? "offline" : isEstop ? "estop" : "online";
      dom.pillBoardLink.title = state.board
        ? `${state.board}${state.timestamp ? ` · ${state.timestamp}` : ""}`
        : "";
    }

    // 2. Hero KPI strip
    setText(dom.heroAction, formatActionLabel(actionCode));
    setText(dom.heroDirection, directionText);
    setText(dom.heroStandoff, standoffText);
    setText(dom.heroFps, formatFps(state.fps));
    if (dom.heroModelName) {
      const fireModel = state.fire_model;
      const obsModel = state.obstacle_model;
      const verModel = state.verifier_model;
      setText(dom.heroModelName, fireModel && fireModel.name ? fireModel.name : "No model loaded");
      const tooltipParts = [];
      if (fireModel && fireModel.name) {
        tooltipParts.push(
          `Fire: ${fireModel.name} · ${fireModel.backend || "onnx"}${fireModel.imgsz ? ` (${fireModel.imgsz}px)` : ""}`
        );
      }
      if (obsModel && obsModel.name) {
        tooltipParts.push(
          `Obstacle: ${obsModel.name} · ${obsModel.backend || "onnx"}${obsModel.imgsz ? ` (${obsModel.imgsz}px)` : ""}`
        );
      }
      if (verModel && verModel.name) {
        tooltipParts.push(
          `Verifier: ${verModel.name} · ${verModel.backend || "onnx"}${verModel.imgsz ? ` (${verModel.imgsz}px)` : ""}`
        );
      }
      dom.heroModelName.title = tooltipParts.join(" | ");
    }

    // 3. Movement Guidance Card & global E-STOP viewport frame
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("estop-active", isEstop);
    }
    if (dom.moveCard) {
      dom.moveCard.classList.toggle("fire-active", isDangerousFire);
      dom.moveCard.classList.toggle("estop-active", isEstop);
      dom.moveCard.classList.toggle("person-hold", isPersonHold);
    }

    setText(dom.navActionCode, actionCode);
    if (dom.navArrow) {
      setText(dom.navArrow, nav.arrow || "•");
      dom.navArrow.dataset.action = actionCode;
    }
    setText(dom.navText, directionText);

    const blanketState = isEstop
      ? "LOCKED (E-STOP)"
      : isStandoffReady
        ? "AT 0.25 FT (7.62 CM) STANDOFF"
        : "PASSIVE DRAG READY";
    const motorsState = isEstop
      ? "LOCKED"
      : cfg.motors_armed === false
        ? "DISARMED"
        : "ARMED";

    setText(
      dom.navSub,
      `Zone: ${cfg.zone || "grill"} · AEGIS-DRAG: ${blanketState} · Motors: ${motorsState}`
    );

    if (dom.aegisDragPanel) {
      dom.aegisDragPanel.classList.toggle("is-standoff", isStandoffReady);
      dom.aegisDragPanel.classList.toggle("is-estop", isEstop);
    }
    if (dom.aegisDragStatus) {
      setText(
        dom.aegisDragStatus,
        isEstop
          ? "E-STOP LOCKED"
          : actionCode === "DRAG_BLANKET_READY"
            ? "0.25 FT LOCKED"
            : isStandoffReady
              ? "STANDOFF HOLD"
              : isDangerousFire
                ? "PURSUING FIRE"
                : "PASSIVE READY"
      );
    }

    setText(dom.motorLeft, formatSignedPct(leftPct));
    setText(dom.motorRight, formatSignedPct(rightPct));
    updateWheelBar(dom.barLeft, leftPct);
    updateWheelBar(dom.barRight, rightPct);
    setText(dom.navStandoff, standoffText);
    setText(dom.navBearing, bearingText);

    // 4. Radar stats readouts (preserve metric prefixes)
    setText(dom.radarBearing, `Bearing: ${bearingText}`);
    setText(dom.radarStandoff, `Standoff: ${standoffText}`);
    const clearanceText = isEstop
      ? "E-STOP LOCKED"
      : isPersonHold
        ? "PERSON HOLD"
        : nav.obstacle_blocking
          ? "OBSTACLE AHEAD"
          : "PATH CLEAR";
    setText(dom.radarClearance, `Clearance: ${clearanceText}`);

    // 5. Digital Twin stats readouts (preserve metric prefixes)
    const twinBlanketText = isEstop
      ? "AEGIS-DRAG: Locked (E-STOP)"
      : isStandoffReady
        ? "AEGIS-DRAG: 0.25 ft (7.62 cm) Standoff Locked · Zero Arm Motors"
        : "AEGIS-DRAG: Passive Blanket · Zero Arm Motors";
    setText(dom.twinBlanketReadout, twinBlanketText);

    const twinDriveText = isEstop
      ? "HALTED (E-STOP)"
      : cfg.motors_armed === false
        ? `L ${formatSignedPct(leftPct)} · R ${formatSignedPct(rightPct)} (DISARMED)`
        : `L ${formatSignedPct(leftPct)} · R ${formatSignedPct(rightPct)}`;
    setText(dom.twinDriveReadout, `Drive: ${twinDriveText}`);

    // 6. Safety & Activity Log
    renderEventLog(state.event_log);

    // 7. Interactive Control states
    syncControlStates(state);

    // 8. State transition detection (is_dangerous_fire, manual_stop)
    detectAlertTransition(state, isEstop, isDangerousFire);
  }

  // Bind interactive controls
  addListener(dom.btnEstop, "click", () => {
    triggerEstop();
  });

  addListener(dom.btnClearEstop, "click", () => {
    triggerClearEstop();
  });

  addListener(dom.chkMotors, "change", (event) => {
    const armed = Boolean(event.target && event.target.checked);
    runControlAction(
      "motors",
      dom.chkMotors,
      () => postJson("/api/config", { motors_armed: armed }),
      () => {
        if (lastState && lastState.config) {
          lastState.config.motors_armed = armed;
        }
      }
    );
  });

  addListener(dom.chkAutopatrol, "change", (event) => {
    const enabled = Boolean(event.target && event.target.checked);
    runControlAction(
      "autopatrol",
      dom.chkAutopatrol,
      () => postJson("/api/config", { auto_patrol: enabled }),
      () => {
        if (lastState && lastState.config) {
          lastState.config.auto_patrol = enabled;
        }
      }
    );
  });

  // Bind direct 4WD manual drive & 100% tank-pivot buttons (hold to drive, release to brake)
  const driveButtonSpecs = [
    { el: dom.btnDriveFwd, throttle: 1.0, steer: 0.0, speed_limit: 1.0 },
    { el: dom.btnDriveRev, throttle: -1.0, steer: 0.0, speed_limit: 1.0 },
    { el: dom.btnDriveLeft, throttle: 0.0, steer: -1.0, speed_limit: 1.0 },
    { el: dom.btnDriveRight, throttle: 0.0, steer: 1.0, speed_limit: 1.0 },
  ];

  for (const spec of driveButtonSpecs) {
    if (!spec.el) continue;
    addListener(spec.el, "pointerdown", (ev) => {
      if (ev.button !== undefined && ev.button !== 0) return;
      ev.preventDefault();
      if (spec.el.setPointerCapture && ev.pointerId !== undefined) {
        try {
          spec.el.setPointerCapture(ev.pointerId);
        } catch {}
      }
      activePointerDrive = {
        throttle: spec.throttle,
        steer: spec.steer,
        speed_limit: spec.speed_limit,
        el: spec.el,
      };
      dispatchCurrentManualVector();
    });
    const releasePointerDrive = () => {
      if (activePointerDrive && activePointerDrive.el === spec.el) {
        activePointerDrive = null;
        dispatchCurrentManualVector();
      }
    };
    addListener(spec.el, "pointerup", releasePointerDrive);
    addListener(spec.el, "pointercancel", releasePointerDrive);
    addListener(spec.el, "lostpointercapture", releasePointerDrive);
  }

  addListener(dom.btnDriveStop, "click", () => {
    issueStopManualDrive();
  });

  function mapKeyToDriveDir(event) {
    const code = event.code || "";
    const key = (event.key || "").toLowerCase();
    if (code === "ArrowUp" || code === "KeyW" || key === "w") return "fwd";
    if (code === "ArrowDown" || code === "KeyS" || key === "s") return "rev";
    if (code === "ArrowLeft" || code === "KeyA" || key === "a") return "left";
    if (code === "ArrowRight" || code === "KeyD" || key === "d") return "right";
    return null;
  }

  // Global Space -> instant E-STOP; WASD / Arrow keys -> instant 100% 4WD manual drive & tank pivot
  if (typeof window !== "undefined") {
    addListener(window, "keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;

      if (event.code === "Space" || event.key === " ") {
        if (event.repeat) return;
        event.preventDefault();
        triggerEstop();
        return;
      }

      const dir = mapKeyToDriveDir(event);
      if (dir) {
        event.preventDefault();
        if (!heldDriveKeys.has(dir)) {
          heldDriveKeys.add(dir);
          dispatchCurrentManualVector();
        }
      }
    });

    addListener(window, "keyup", (event) => {
      const dir = mapKeyToDriveDir(event);
      if (dir && heldDriveKeys.has(dir)) {
        heldDriveKeys.delete(dir);
        dispatchCurrentManualVector();
      }
    });

    addListener(window, "blur", () => {
      if (activePointerDrive || heldDriveKeys.size > 0) {
        issueStopManualDrive();
      }
    });
  }

  if (typeof document !== "undefined") {
    addListener(document, "visibilitychange", () => {
      if (document.hidden && (activePointerDrive || heldDriveKeys.size > 0)) {
        issueStopManualDrive();
      }
    });
  }

  return {
    update,
    destroy() {
      destroyed = true;
      stopDriveHeartbeat();
      if (controlWsRetryTimer) {
        clearTimeout(controlWsRetryTimer);
        controlWsRetryTimer = null;
      }
      if (controlWs) {
        try {
          controlWs.close();
        } catch {}
        controlWs = null;
      }
      for (const cleanup of cleanups.splice(0)) {
        cleanup();
      }
    },
  };
}
