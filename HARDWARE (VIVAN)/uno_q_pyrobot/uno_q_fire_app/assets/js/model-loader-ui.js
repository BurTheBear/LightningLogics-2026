/**
 * PyroBot Fire Vision — Local AI Model Manager UI (ES Module)
 *
 * Manages listing, hot-swapping, uploading (with real XHR progress),
 * and threshold tuning for local ONNX models on the Arduino UNO Q.
 */

const FALLBACK_STYLE_ID = "pyrobot-model-loader-fallback-css";

const FALLBACK_CSS = `
:where(.model-cards-list) {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
:where(.model-item) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-fill, #0d1f2a);
  border: 1px solid var(--border-line, #183444);
  transition: border-color 120ms ease, background 120ms ease;
}
:where(.model-item.is-active) {
  border-color: var(--brand, #0297de);
}
:where(.model-item-info) {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
:where(.model-item-head) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
:where(.model-item-name) {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-ink, #eaf4fa);
  word-break: break-all;
}
:where(.model-item-hint) {
  font-size: 11px;
  color: var(--text-ink-2, #9ab8c9);
}
:where(.model-item-meta) {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--text-ink-2, #9ab8c9);
  font-variant-numeric: tabular-nums;
}
:where(.model-role-pill) {
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: rgba(2, 151, 222, 0.14);
  color: var(--brand, #0297de);
  border: 1px solid rgba(2, 151, 222, 0.35);
}
:where(.model-role-pill.role-fire) {
  background: rgba(252, 115, 77, 0.14);
  color: var(--ember, #fc734d);
  border-color: rgba(252, 115, 77, 0.35);
}
.model-role-pill.role-verifier {
  background-color: #2ecc71;
  color: var(--text-on-bright, #02070a);
  border-color: rgba(46, 204, 113, 0.55);
}
.active-models-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 10px;
}
.active-model-slot {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-well, #07131a);
  border: 1px solid var(--border-line, #183444);
  min-width: 0;
}
.active-model-slot.slot-fire {
  border-color: rgba(252, 115, 77, 0.34);
}
.active-model-slot.slot-fire .active-model-role {
  color: var(--ember, #fc734d);
}
.active-model-slot.slot-obstacle {
  border-color: rgba(2, 151, 222, 0.34);
}
.active-model-slot.slot-obstacle .active-model-role {
  color: var(--brand, #0297de);
}
.active-model-slot.slot-verifier {
  border-color: rgba(46, 204, 113, 0.34);
}
.active-model-slot.slot-verifier .active-model-role {
  color: #2ecc71;
}
.active-model-slot.is-unloaded {
  opacity: 0.72;
}
.active-model-role {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-ink-2, #9ab8c9);
}
.active-model-name {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 12px;
  font-weight: 700;
  color: var(--text-ink, #eaf4fa);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.active-model-meta {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10.5px;
  color: var(--text-ink-3, #6d8c9e);
}
.model-standby-pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  background: rgba(148, 163, 184, 0.14);
  color: var(--text-ink-2, #9ab8c9);
  border: 1px solid rgba(148, 163, 184, 0.28);
}
:where(.model-item-actions) {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
}
:where(.model-active-pill) {
  display: inline-flex;
  align-items: center;
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.05em;
  background: var(--brand, #0297de);
  color: var(--text-on-bright, #02070a);
}
:where(.btn-activate-model) {
  padding: 6px 11px;
  font-size: 12px;
  border-radius: 8px;
}
:where(.is-dragover, .drag-over) {
  border-color: var(--brand, #0297de) !important;
  background: rgba(2, 151, 222, 0.12) !important;
}
:where(.upload-status-wrap) {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
:where(.upload-status-text.is-ok) {
  color: #7df5ae;
}
:where(.upload-status-text.is-error) {
  color: var(--estop, #e5484d);
}
:where(.upload-status-text.is-busy) {
  color: var(--brand, #0297de);
}
:where(.upload-progress-track) {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: var(--bg-app, #02070a);
  border: 1px solid var(--border-line, #183444);
  overflow: hidden;
}
:where(.upload-progress-fill) {
  height: 100%;
  width: 100%;
  background: var(--brand, #0297de);
  transform: scaleX(0);
  transform-origin: left center;
  transition: transform 100ms linear;
}
`;

function injectFallbackStyles() {
  if (typeof document === "undefined" || !document.head) return;
  if (document.getElementById(FALLBACK_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = FALLBACK_STYLE_ID;
  style.textContent = FALLBACK_CSS;
  document.head.appendChild(style);
}

function resolveElement(elements, keys, fallbackId) {
  if (elements && typeof elements === "object") {
    for (const key of keys) {
      if (elements[key]) return elements[key];
    }
  }
  if (typeof document !== "undefined" && fallbackId) {
    return document.getElementById(fallbackId);
  }
  return null;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function formatMb(bytesOrMb, isBytes = false) {
  const mb = isBytes ? bytesOrMb / (1024 * 1024) : Number(bytesOrMb);
  if (!Number.isFinite(mb) || mb < 0) return "0.0 MB";
  return `${mb.toFixed(1)} MB`;
}

function isVerifierFilename(name) {
  const lower = String(name || "").toLowerCase();
  return (
    lower.includes("swin") ||
    lower.includes("convnext") ||
    lower.includes("dinov2") ||
    lower.includes("eva02") ||
    lower.includes("specialist") ||
    lower.includes("verifier")
  );
}

function getModelHint(name, role) {
  const lower = String(name || "").toLowerCase();
  if (role === "verifier" || isVerifierFilename(lower)) {
    if (lower.includes("v5") && lower.includes("int8")) return "v5 INT8 scene verifier";
    if (lower.includes("v5")) return "v5 scene verifier";
    if (lower.includes("int8")) return "INT8 scene verifier";
    return "scene verifier";
  }
  if (role === "obstacle" || lower.includes("obstacle")) {
    return lower.includes("v5") ? "v5 person & obstacle" : "person & obstacle";
  }
  if (lower.includes("yolo11m") && lower.includes("v5")) return "v5 high accuracy";
  if (lower.includes("yolo11s_fire") || lower.includes("11s_fire")) return "fast on-chip";
  if (lower.includes("v5")) return "v5 high accuracy";
  if (lower.includes("yolo11n") || lower.includes("nano")) return "ultra-fast";
  if (lower.includes("yolo11m")) return "high accuracy";
  if (lower.includes("yolo11l") || lower.includes("yolo11x")) return "max accuracy";
  return "";
}

function normalizeRole(model) {
  const low = String(model.name || "").toLowerCase();
  if (model.role === "policy" || low.includes("policy") || low.includes("nav_policy")) return "policy";
  if (model.role === "verifier" || isVerifierFilename(model.name)) return "verifier";
  if (model.active_obstacle && !model.active_fire) return "obstacle";
  if (model.active_fire && !model.active_obstacle) return "fire";
  if (model.role === "obstacle" || low.includes("obstacle")) {
    return "obstacle";
  }
  return "fire";
}

function roleSortOrder(role) {
  if (role === "fire") return 0;
  if (role === "obstacle") return 1;
  if (role === "verifier") return 2;
  if (role === "policy") return 3;
  return 4;
}

function normalizeModels(models, activeVerifierName = null) {
  if (!Array.isArray(models)) return [];
  return models
    .filter((m) => m && typeof m.name === "string" && m.name.length > 0)
    .map((m) => {
      const role = normalizeRole(m);
      const active_fire = Boolean(m.active_fire);
      const active_obstacle = Boolean(m.active_obstacle);
      const active_verifier =
        role === "verifier" &&
        (Boolean(m.active_verifier) ||
          Boolean(m.active) ||
          (Boolean(activeVerifierName) && m.name === activeVerifierName));
      const active_policy = role === "policy" && (Boolean(m.active_policy) || Boolean(m.active));
      return {
        name: m.name,
        role,
        size_mb: Number.isFinite(Number(m.size_mb)) ? Number(m.size_mb) : 0,
        active_fire,
        active_obstacle,
        active_verifier,
        active_policy,
      };
    })
    .sort((a, b) => {
      if (a.role !== b.role) return roleSortOrder(a.role) - roleSortOrder(b.role);
      return a.name.localeCompare(b.name);
    });
}

function modelsSignature(models) {
  return JSON.stringify(
    models.map((m) => [
      m.name,
      m.role,
      m.size_mb,
      m.active_fire ? 1 : 0,
      m.active_obstacle ? 1 : 0,
      m.active_verifier ? 1 : 0,
      m.active_policy ? 1 : 0,
    ])
  );
}

function extractErrorMessage(data, fallback) {
  if (data && typeof data === "object") {
    if (typeof data.detail === "string" && data.detail) return data.detail;
    if (typeof data.error === "string" && data.error) return data.error;
    if (typeof data.message === "string" && data.message) return data.message;
  }
  return fallback;
}

async function postJson(url, payload) {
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
    throw new Error(extractErrorMessage(data, `Request failed (${res.status})`));
  }
  return data || { ok: true };
}

/**
 * Initialize the Local AI Model Manager UI.
 *
 * @param {Record<string, HTMLElement | null>} [elements]
 * @param {{ onStateRefresh?: () => (void | Promise<void>) }} [options]
 * @returns {{ update: (state: any) => void, refreshModels: () => Promise<any[]> }}
 */
export function initModelManager(elements, { onStateRefresh } = {}) {
  injectFallbackStyles();

  const els = {
    modelBackend: resolveElement(elements, ["modelBackend", "backend", "model-backend"], "model-backend"),
    selFireModel: resolveElement(
      elements,
      ["selFireModel", "fireSelect", "fireModelSelect", "sel-fire-model"],
      "sel-fire-model"
    ),
    selObsModel: resolveElement(
      elements,
      ["selObsModel", "obsSelect", "obstacleSelect", "obsModelSelect", "sel-obs-model"],
      "sel-obs-model"
    ),
    modelCardsList: resolveElement(
      elements,
      ["modelCardsList", "modelCards", "cardsList", "modelsList", "model-cards-list"],
      "model-cards-list"
    ),
    dropzoneModel: resolveElement(
      elements,
      ["dropzoneModel", "dropzone", "dropZone", "dropzone-model"],
      "dropzone-model"
    ),
    fileModel: resolveElement(elements, ["fileModel", "fileInput", "modelFile", "file-model"], "file-model"),
    selUploadRole: resolveElement(
      elements,
      ["selUploadRole", "uploadRole", "roleSelect", "sel-upload-role"],
      "sel-upload-role"
    ),
    btnUpload: resolveElement(elements, ["btnUpload", "uploadBtn", "uploadButton", "btn-upload"], "btn-upload"),
    uploadStatus: resolveElement(
      elements,
      ["uploadStatus", "statusEl", "status", "upload-status"],
      "upload-status"
    ),
    rngConf: resolveElement(elements, ["rngConf", "confRange", "confSlider", "rng-conf"], "rng-conf"),
    valConf: resolveElement(elements, ["valConf", "confVal", "confValue", "val-conf"], "val-conf"),
    rngDeploy: resolveElement(
      elements,
      ["rngDeploy", "deployRange", "deploySlider", "rng-deploy"],
      "rng-deploy"
    ),
    valDeploy: resolveElement(
      elements,
      ["valDeploy", "deployVal", "deployValue", "val-deploy"],
      "val-deploy"
    ),
    btnRefreshModels: resolveElement(
      elements,
      ["btnRefreshModels", "refreshBtn", "refreshModelsBtn", "btn-refresh-models"],
      "btn-refresh-models"
    ),
    activeFireModel: resolveElement(elements, ["activeFireModel", "active-fire-model"], "active-fire-model"),
    activeFireMeta: resolveElement(elements, ["activeFireMeta", "active-fire-meta"], "active-fire-meta"),
    activeObstacleModel: resolveElement(
      elements,
      ["activeObstacleModel", "active-obstacle-model"],
      "active-obstacle-model"
    ),
    activeObstacleMeta: resolveElement(
      elements,
      ["activeObstacleMeta", "active-obstacle-meta"],
      "active-obstacle-meta"
    ),
    activeVerifierModel: resolveElement(
      elements,
      ["activeVerifierModel", "active-verifier-model"],
      "active-verifier-model"
    ),
    activeVerifierMeta: resolveElement(
      elements,
      ["activeVerifierMeta", "active-verifier-meta"],
      "active-verifier-meta"
    ),
  };

  let currentModels = [];
  let activeVerifierName = null;
  let lastFireSelectKey = "";
  let lastObsSelectKey = "";
  let lastCardsKey = "";
  let lastBackendText = "";
  let lastSummaryKey = "";

  let switchingModelName = null;
  let isUploading = false;
  let isRefreshing = false;
  let pendingFile = null;
  let dragDepth = 0;

  let isDraggingConf = false;
  let isDraggingDeploy = false;
  let ignoreConfServerUntil = 0;
  let ignoreDeployServerUntil = 0;

  // Guard against stale model_error overwriting recent user feedback
  let lastUserStatusAt = 0;

  function triggerStateRefresh() {
    if (typeof onStateRefresh === "function") {
      try {
        Promise.resolve(onStateRefresh()).catch(() => {});
      } catch {
        // Ignore callback sync errors so UI state stays healthy
      }
    }
  }

  /**
   * Render status text + optional 0-100% progress bar inside `#upload-status`.
   * @param {string} message
   * @param {"idle"|"busy"|"ok"|"error"} [tone]
   * @param {number|null} [progressPct]
   */
  function setStatus(message, tone = "idle", progressPct = null) {
    const el = els.uploadStatus;
    if (!el) return;
    lastUserStatusAt = Date.now();

    el.dataset.tone = tone;
    el.textContent = "";

    if (!message && progressPct == null) return;

    const wrap = document.createElement("div");
    wrap.className = "upload-status-wrap";

    const textEl = document.createElement("span");
    textEl.className = `upload-status-text${tone !== "idle" ? ` is-${tone}` : ""}`;
    textEl.textContent = message;
    wrap.appendChild(textEl);

    if (progressPct != null && Number.isFinite(progressPct)) {
      const clamped = clamp(Math.round(progressPct), 0, 100);
      const track = document.createElement("div");
      track.className = "upload-progress-track";
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      track.setAttribute("aria-valuenow", String(clamped));

      const fill = document.createElement("div");
      fill.className = "upload-progress-fill";
      fill.style.transform = `scaleX(${clamped / 100})`;
      track.appendChild(fill);
      wrap.appendChild(track);
    }

    el.appendChild(wrap);
  }

  function renderSelectOptions(selectEl, options, emptyLabel, activeName) {
    if (!selectEl) return;
    const frag = document.createDocumentFragment();

    if (options.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = emptyLabel;
      frag.appendChild(opt);
    } else {
      for (const m of options) {
        const opt = document.createElement("option");
        opt.value = m.name;
        const hint = getModelHint(m.name, m.role);
        opt.textContent = hint
          ? `${m.name} (${formatMb(m.size_mb)} · ${hint})`
          : `${m.name} (${formatMb(m.size_mb)})`;
        if (m.name === activeName) {
          opt.selected = true;
        }
        frag.appendChild(opt);
      }
    }

    selectEl.textContent = "";
    selectEl.appendChild(frag);
    if (activeName && options.some((m) => m.name === activeName)) {
      selectEl.value = activeName;
    }
  }

  function syncFireSelect(models, sig, force = false) {
    const sel = els.selFireModel;
    if (!sel) return;
    // Never clobber open dropdown / focused select
    if (!force && document.activeElement === sel) return;
    if (!force && sig === lastFireSelectKey) return;

    const fireOpts = models.filter((m) => m.role !== "verifier" && m.role !== "policy" && (m.role === "fire" || m.active_fire));
    const active = fireOpts.find((m) => m.active_fire)?.name || "";
    renderSelectOptions(sel, fireOpts, "No fire .onnx model loaded yet", active);
    lastFireSelectKey = sig;
  }

  function syncObsSelect(models, sig, force = false) {
    const sel = els.selObsModel;
    if (!sel) return;
    if (!force && document.activeElement === sel) return;
    if (!force && sig === lastObsSelectKey) return;

    const obsOpts = models.filter((m) => m.role !== "verifier" && m.role !== "policy" && (m.role === "obstacle" || m.active_obstacle));
    const active = obsOpts.find((m) => m.active_obstacle)?.name || "";
    renderSelectOptions(sel, obsOpts, "None (fire model only)", active);
    lastObsSelectKey = sig;
  }

  function syncModelCards(models, sig, force = false) {
    const container = els.modelCardsList;
    if (!container) return;

    const cardKey = `${sig}|busy:${switchingModelName || ""}`;
    if (!force && cardKey === lastCardsKey) return;
    lastCardsKey = cardKey;

    const frag = document.createDocumentFragment();

    if (models.length === 0) {
      const empty = document.createElement("div");
      empty.className = "model-empty muted small";
      empty.textContent = "No .onnx models found in /app/models/. Drop or upload a model below.";
      frag.appendChild(empty);
      container.textContent = "";
      container.appendChild(frag);
      return;
    }

    for (const m of models) {
      const isActive = m.active_fire || m.active_obstacle || m.active_verifier || m.active_policy;
      const isLoading = switchingModelName === m.name;
      const hint = getModelHint(m.name, m.role);

      const card = document.createElement("div");
      card.className = `model-item${isActive ? " is-active" : ""}`;
      card.dataset.modelName = m.name;
      card.dataset.modelRole = m.role;

      const info = document.createElement("div");
      info.className = "model-item-info";

      const head = document.createElement("div");
      head.className = "model-item-head";

      const nameEl = document.createElement("span");
      nameEl.className = "model-item-name";
      nameEl.textContent = m.name;
      head.appendChild(nameEl);

      if (hint) {
        const hintEl = document.createElement("span");
        hintEl.className = "model-item-hint";
        hintEl.textContent = `(${hint})`;
        head.appendChild(hintEl);
      }

      const meta = document.createElement("div");
      meta.className = "model-item-meta";

      const rolePill = document.createElement("span");
      rolePill.className = `model-role-pill role-${m.role}`;
      rolePill.textContent = m.role;
      meta.appendChild(rolePill);

      const sizeEl = document.createElement("span");
      sizeEl.className = "model-item-size";
      sizeEl.textContent = formatMb(m.size_mb);
      meta.appendChild(sizeEl);

      info.appendChild(head);
      info.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "model-item-actions";

      if (isActive) {
        const activePill = document.createElement("span");
        activePill.className = "model-active-pill";
        activePill.textContent = "ACTIVE";
        actions.appendChild(activePill);
      } else if (m.role === "verifier" || m.role === "policy") {
        const standbyPill = document.createElement("span");
        standbyPill.className = "model-standby-pill";
        standbyPill.textContent = "STANDBY";
        actions.appendChild(standbyPill);
      } else {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-ghost btn-activate-model";
        btn.dataset.action = "activate";
        btn.dataset.modelName = m.name;
        btn.dataset.modelRole = m.role;
        btn.disabled = Boolean(switchingModelName || isUploading);
        btn.textContent = isLoading ? "Loading…" : "Activate";
        actions.appendChild(btn);
      }

      card.appendChild(info);
      card.appendChild(actions);
      frag.appendChild(card);
    }

    container.textContent = "";
    container.appendChild(frag);
  }

  function renderAllModels(models, force = false) {
    currentModels = normalizeModels(models, activeVerifierName);
    const sig = modelsSignature(currentModels);
    syncFireSelect(currentModels, sig, force);
    syncObsSelect(currentModels, sig, force);
    syncModelCards(currentModels, sig, force);
  }

  function syncActiveSummary(state) {
    const fire = state.fire_model || null;
    const obs = state.obstacle_model || null;
    const ver = state.verifier_model || null;

    const key = JSON.stringify([
      fire ? [fire.name, fire.backend, fire.imgsz] : null,
      obs ? [obs.name, obs.backend, obs.imgsz] : null,
      ver ? [ver.name, ver.backend, ver.imgsz] : null,
    ]);
    if (key === lastSummaryKey) return;
    lastSummaryKey = key;

    const updateSlot = (nameEl, metaEl, model, emptyName) => {
      if (nameEl) {
        nameEl.textContent = model && model.name ? model.name : emptyName;
        nameEl.title = model && model.name ? model.name : emptyName;
        const slot = nameEl.closest ? nameEl.closest(".active-model-slot") : null;
        if (slot) slot.classList.toggle("is-unloaded", !(model && model.name));
      }
      if (metaEl) {
        if (model && model.name) {
          const backend = model.backend || "onnxruntime";
          metaEl.textContent = model.imgsz ? `${backend} · ${model.imgsz}px` : backend;
        } else {
          metaEl.textContent = "Not loaded";
        }
      }
    };

    updateSlot(els.activeFireModel, els.activeFireMeta, fire, "None loaded");
    updateSlot(els.activeObstacleModel, els.activeObstacleMeta, obs, "None loaded");
    updateSlot(els.activeVerifierModel, els.activeVerifierMeta, ver, "Standby");
  }

  function updateBackendBadge(state) {
    const el = els.modelBackend;
    if (!el) return;

    const loadedModels = [state.fire_model, state.obstacle_model, state.verifier_model].filter(
      (m) => m && m.name
    );
    const primary = loadedModels[0] || null;
    let text = "No Model";
    if (primary) {
      const backend = primary.backend || "ONNX";
      text = `${backend} · ${loadedModels.length}/3 ACTIVE`;
    }

    if (text !== lastBackendText) {
      el.textContent = text;
      lastBackendText = text;
    }

    const parts = [];
    if (state.fire_model) {
      parts.push(`Fire: ${state.fire_model.name} (${state.fire_model.backend}, ${state.fire_model.imgsz}px)`);
    }
    if (state.obstacle_model) {
      parts.push(
        `Obstacle: ${state.obstacle_model.name} (${state.obstacle_model.backend}, ${state.obstacle_model.imgsz}px)`
      );
    }
    if (state.verifier_model) {
      parts.push(
        `Verifier: ${state.verifier_model.name} (${state.verifier_model.backend}, ${state.verifier_model.imgsz}px)`
      );
    }
    if (state.model_error) {
      parts.push(`Error: ${state.model_error}`);
    }
    el.title = parts.join(" | ") || "No active ONNX model loaded";
  }

  function syncSliders(cfg) {
    if (!cfg) return;
    const now = Date.now();

    if (
      els.rngConf &&
      cfg.conf_threshold != null &&
      !isDraggingConf &&
      now >= ignoreConfServerUntil &&
      document.activeElement !== els.rngConf
    ) {
      const pct = clamp(Math.round(Number(cfg.conf_threshold) * 100), 15, 90);
      if (Number(els.rngConf.value) !== pct) {
        els.rngConf.value = String(pct);
      }
      if (els.valConf) {
        els.valConf.textContent = `${pct}%`;
      }
    }

    if (
      els.rngDeploy &&
      cfg.deploy_threshold != null &&
      !isDraggingDeploy &&
      now >= ignoreDeployServerUntil &&
      document.activeElement !== els.rngDeploy
    ) {
      const pct = clamp(Math.round(Number(cfg.deploy_threshold) * 100), 20, 95);
      if (Number(els.rngDeploy.value) !== pct) {
        els.rngDeploy.value = String(pct);
      }
      if (els.valDeploy) {
        els.valDeploy.textContent = `${pct}%`;
      }
    }
  }

  async function activateModel(name, role) {
    if (!name || switchingModelName) return;
    const isObstacle = role === "obstacle";
    const payload = isObstacle ? { obstacle_model: name } : { fire_model: name };
    const roleLabel = isObstacle ? "obstacle" : "fire";

    switchingModelName = name;
    if (els.selFireModel) els.selFireModel.disabled = true;
    if (els.selObsModel) els.selObsModel.disabled = true;
    syncModelCards(currentModels, modelsSignature(currentModels), true);
    setStatus(`Switching ${roleLabel} model to ${name} on UNO Q…`, "busy");

    try {
      const data = await postJson("/api/model", payload);
      const loaded = isObstacle ? data.obstacle_model : data.fire_model;
      const spec = loaded && loaded.backend
        ? ` (${loaded.backend}${loaded.imgsz ? ` · ${loaded.imgsz}px` : ""})`
        : "";
      setStatus(`Active ${roleLabel} model: ${name}${spec}`, "ok");

      // Optimistically mark active before refresh completes to avoid any flicker
      currentModels = currentModels.map((m) =>
        isObstacle
          ? { ...m, active_obstacle: m.name === name }
          : { ...m, active_fire: m.name === name }
      );
      switchingModelName = null;
      lastFireSelectKey = "";
      lastObsSelectKey = "";
      lastCardsKey = "";
      renderAllModels(currentModels, true);

      await refreshModels();
      triggerStateRefresh();
    } catch (err) {
      switchingModelName = null;
      setStatus(`Failed to load ${name}: ${err.message || err}`, "error");
      // Revert selects/cards to last known truth
      lastFireSelectKey = "";
      lastObsSelectKey = "";
      lastCardsKey = "";
      renderAllModels(currentModels, true);
    } finally {
      switchingModelName = null;
      if (els.selFireModel) els.selFireModel.disabled = false;
      if (els.selObsModel) els.selObsModel.disabled = false;
      syncModelCards(currentModels, modelsSignature(currentModels), true);
    }
  }

  function updateDropzoneSelection(file) {
    if (!els.dropzoneModel) return;
    els.dropzoneModel.classList.toggle("has-file", Boolean(file));
    const labelEl = els.dropzoneModel.querySelector("[data-dropzone-label], .dropzone-label");
    if (labelEl) {
      if (!labelEl.dataset.defaultText) {
        labelEl.dataset.defaultText = labelEl.textContent || "";
      }
      labelEl.textContent = file
        ? `${file.name} (${formatMb(file.size, true)})`
        : labelEl.dataset.defaultText;
    }
  }

  function selectFile(file) {
    if (!file) {
      pendingFile = null;
      updateDropzoneSelection(null);
      return false;
    }

    if (!file.name.toLowerCase().endsWith(".onnx")) {
      pendingFile = null;
      updateDropzoneSelection(null);
      if (els.fileModel) els.fileModel.value = "";
      setStatus(`Only .onnx model files are supported (got "${file.name}").`, "error");
      return false;
    }

    pendingFile = file;
    updateDropzoneSelection(file);

    // Auto-select role from filename if role dropdown is present
    if (els.selUploadRole) {
      const lower = file.name.toLowerCase();
      if (lower.includes("obstacle")) {
        els.selUploadRole.value = "obstacle";
      } else if (lower.includes("fire") || lower.includes("smoke")) {
        els.selUploadRole.value = "fire";
      }
    }

    setStatus(`Ready to upload ${file.name} (${formatMb(file.size, true)})`, "idle");
    return true;
  }

  function uploadSelectedModel() {
    if (isUploading) return;

    const file = pendingFile || (els.fileModel && els.fileModel.files && els.fileModel.files[0]);
    if (!file) {
      setStatus("Choose or drop an .onnx model file first.", "error");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".onnx")) {
      setStatus(`Only .onnx model files are supported (got "${file.name}").`, "error");
      return;
    }

    const selectedRole = els.selUploadRole ? els.selUploadRole.value : "";
    const role =
      selectedRole === "obstacle" || selectedRole === "fire"
        ? selectedRole
        : file.name.toLowerCase().includes("obstacle")
        ? "obstacle"
        : "fire";

    const url = `/api/models/upload?role=${encodeURIComponent(role)}&activate=true`;
    const formData = new FormData();
    formData.append("file", file, file.name);

    isUploading = true;
    if (els.btnUpload) els.btnUpload.disabled = true;
    syncModelCards(currentModels, modelsSignature(currentModels), true);
    setStatus(`Uploading ${file.name}… 0%`, "busy", 0);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.timeout = 180000;

    xhr.upload.addEventListener("progress", (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = clamp(Math.round((evt.loaded / evt.total) * 100), 0, 100);
        if (pct < 100) {
          setStatus(
            `Uploading ${file.name}… ${pct}% (${formatMb(evt.loaded, true)} / ${formatMb(evt.total, true)})`,
            "busy",
            pct
          );
        } else {
          setStatus(`Uploaded 100% — initializing ${file.name} on UNO Q…`, "busy", 100);
        }
      } else {
        setStatus(`Uploading ${file.name}… (${formatMb(evt.loaded, true)})`, "busy", 50);
      }
    });

    const finishUpload = () => {
      isUploading = false;
      if (els.btnUpload) els.btnUpload.disabled = false;
      syncModelCards(currentModels, modelsSignature(currentModels), true);
    };

    xhr.addEventListener("load", async () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && data && data.ok) {
        const savedName = data.saved || file.name;
        const sizeLabel = data.size_mb != null ? `${data.size_mb} MB` : formatMb(file.size, true);
        const loadedInfo = data.loaded && data.loaded.backend
          ? ` · ${data.loaded.backend}${data.loaded.imgsz ? ` ${data.loaded.imgsz}px` : ""}`
          : "";
        setStatus(`Loaded ${savedName} (${sizeLabel}${loadedInfo}) on UNO Q!`, "ok", 100);

        pendingFile = null;
        if (els.fileModel) els.fileModel.value = "";
        updateDropzoneSelection(null);

        lastFireSelectKey = "";
        lastObsSelectKey = "";
        lastCardsKey = "";

        finishUpload();
        await refreshModels();
        triggerStateRefresh();
      } else {
        const errMsg = extractErrorMessage(data, `HTTP ${xhr.status} ${xhr.statusText || "Upload failed"}`);
        setStatus(`Upload failed: ${errMsg}`, "error");
        finishUpload();
      }
    });

    xhr.addEventListener("error", () => {
      setStatus("Upload error: network connection to Arduino UNO Q failed.", "error");
      finishUpload();
    });

    xhr.addEventListener("timeout", () => {
      setStatus("Upload timed out while loading model on Arduino UNO Q.", "error");
      finishUpload();
    });

    xhr.addEventListener("abort", () => {
      setStatus("Upload cancelled.", "idle");
      finishUpload();
    });

    xhr.send(formData);
  }

  async function fetchModels({ announce = false } = {}) {
    if (isRefreshing) return currentModels;
    isRefreshing = true;
    if (els.btnRefreshModels) els.btnRefreshModels.disabled = true;

    try {
      const res = await fetch("/api/models", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const models = Array.isArray(data && data.models) ? data.models : [];
      renderAllModels(models, false);
      if (announce) {
        setStatus(
          `Synced ${currentModels.length} local .onnx model${currentModels.length === 1 ? "" : "s"} on UNO Q.`,
          "ok"
        );
      }
      return currentModels;
    } catch (err) {
      setStatus(`Failed to refresh models: ${err.message || err}`, "error");
      return currentModels;
    } finally {
      isRefreshing = false;
      if (els.btnRefreshModels) els.btnRefreshModels.disabled = false;
    }
  }

  function refreshModels() {
    return fetchModels({ announce: false });
  }

  // --- Wire Event Listeners ---

  if (els.selFireModel) {
    els.selFireModel.addEventListener("change", (e) => {
      const name = e.target.value;
      if (name) activateModel(name, "fire");
    });
  }

  if (els.selObsModel) {
    els.selObsModel.addEventListener("change", (e) => {
      const name = e.target.value;
      if (name) activateModel(name, "obstacle");
    });
  }

  if (els.modelCardsList) {
    els.modelCardsList.addEventListener("click", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button[data-action="activate"]') : null;
      if (!btn || btn.disabled) return;
      const name = btn.dataset.modelName;
      const role = btn.dataset.modelRole || "fire";
      if (name) activateModel(name, role);
    });
  }

  if (els.fileModel) {
    els.fileModel.addEventListener("change", () => {
      const file = els.fileModel.files && els.fileModel.files[0];
      if (file) selectFile(file);
    });
  }

  if (els.dropzoneModel) {
    const dz = els.dropzoneModel;

    const setDragActive = (active) => {
      dz.classList.toggle("is-dragover", active);
      dz.classList.toggle("drag-over", active);
    };

    dz.addEventListener("click", (e) => {
      if (!els.fileModel || isUploading) return;
      // Avoid double-opening when clicking nested interactive controls, labels, or the input itself
      if (
        e.target === els.fileModel ||
        (e.target && e.target.closest && e.target.closest("select, button, input, label"))
      ) {
        return;
      }
      els.fileModel.click();
    });

    dz.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && els.fileModel && !isUploading) {
        e.preventDefault();
        e.stopPropagation();
        els.fileModel.click();
      }
    });

    dz.addEventListener("dragenter", (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth += 1;
      setDragActive(true);
    });

    dz.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setDragActive(true);
    });

    dz.addEventListener("dragleave", (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDragActive(false);
    });

    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth = 0;
      setDragActive(false);

      if (isUploading) {
        setStatus("Upload already in progress — please wait.", "busy");
        return;
      }

      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;

      if (selectFile(file)) {
        if (els.fileModel && typeof DataTransfer !== "undefined") {
          try {
            const dt = new DataTransfer();
            dt.items.add(file);
            els.fileModel.files = dt.files;
          } catch {
            // pendingFile already holds the dropped File reference
          }
        }
        // If no explicit upload button exists, start uploading right away
        if (!els.btnUpload) {
          uploadSelectedModel();
        }
      }
    });
  }

  if (els.btnUpload) {
    els.btnUpload.addEventListener("click", () => {
      uploadSelectedModel();
    });
  }

  if (els.btnRefreshModels) {
    els.btnRefreshModels.addEventListener("click", async () => {
      await fetchModels({ announce: true });
      triggerStateRefresh();
    });
  }

  // Fire confidence threshold slider (15%–90%)
  if (els.rngConf) {
    const endDrag = () => {
      isDraggingConf = false;
    };
    const startDrag = () => {
      isDraggingConf = true;
      if (typeof window !== "undefined") {
        window.addEventListener("pointerup", endDrag, { once: true });
        window.addEventListener("pointercancel", endDrag, { once: true });
        window.addEventListener("mouseup", endDrag, { once: true });
        window.addEventListener("touchend", endDrag, { once: true });
      }
    };
    els.rngConf.addEventListener("pointerdown", startDrag);
    els.rngConf.addEventListener("mousedown", startDrag);
    els.rngConf.addEventListener("touchstart", startDrag, { passive: true });
    els.rngConf.addEventListener("blur", endDrag);

    els.rngConf.addEventListener("input", (e) => {
      const pct = clamp(Math.round(Number(e.target.value)), 15, 90);
      if (els.valConf) els.valConf.textContent = `${pct}%`;
    });

    els.rngConf.addEventListener("change", async (e) => {
      isDraggingConf = false;
      const pct = clamp(Math.round(Number(e.target.value)), 15, 90);
      if (els.valConf) els.valConf.textContent = `${pct}%`;
      ignoreConfServerUntil = Date.now() + 900;
      try {
        await postJson("/api/config", { conf_threshold: pct / 100 });
        triggerStateRefresh();
      } catch (err) {
        ignoreConfServerUntil = 0;
        setStatus(`Failed to update fire confidence: ${err.message || err}`, "error");
      }
    });
  }

  // Fire lock confirmation threshold slider (20%–95%)
  if (els.rngDeploy) {
    const endDrag = () => {
      isDraggingDeploy = false;
    };
    const startDrag = () => {
      isDraggingDeploy = true;
      if (typeof window !== "undefined") {
        window.addEventListener("pointerup", endDrag, { once: true });
        window.addEventListener("pointercancel", endDrag, { once: true });
        window.addEventListener("mouseup", endDrag, { once: true });
        window.addEventListener("touchend", endDrag, { once: true });
      }
    };
    els.rngDeploy.addEventListener("pointerdown", startDrag);
    els.rngDeploy.addEventListener("mousedown", startDrag);
    els.rngDeploy.addEventListener("touchstart", startDrag, { passive: true });
    els.rngDeploy.addEventListener("blur", endDrag);

    els.rngDeploy.addEventListener("input", (e) => {
      const pct = clamp(Math.round(Number(e.target.value)), 20, 95);
      if (els.valDeploy) els.valDeploy.textContent = `${pct}%`;
    });

    els.rngDeploy.addEventListener("change", async (e) => {
      isDraggingDeploy = false;
      const pct = clamp(Math.round(Number(e.target.value)), 20, 95);
      if (els.valDeploy) els.valDeploy.textContent = `${pct}%`;
      ignoreDeployServerUntil = Date.now() + 900;
      try {
        await postJson("/api/config", { deploy_threshold: pct / 100 });
        triggerStateRefresh();
      } catch (err) {
        ignoreDeployServerUntil = 0;
        setStatus(`Failed to update fire lock threshold: ${err.message || err}`, "error");
      }
    });
  }

  function update(state) {
    if (!state || typeof state !== "object") return;

    activeVerifierName = state.verifier_model && state.verifier_model.name ? state.verifier_model.name : null;
    updateBackendBadge(state);
    syncActiveSummary(state);
    syncSliders(state.config);

    if (Array.isArray(state.available_models)) {
      renderAllModels(state.available_models, false);
    }

    if (state.model_error && !isUploading && !switchingModelName && Date.now() - lastUserStatusAt > 4000) {
      setStatus(`Model error: ${state.model_error}`, "error");
    }
  }

  return {
    update,
    refreshModels,
  };
}
