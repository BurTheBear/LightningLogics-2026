// Live Arduino UNO Q client bridge for Abhi's chatbot (AssistantChat) and the UNO Q AI Studio tab.
// Connects directly to the on-board Arduino UNO Q FastAPI server (port 7000) over USB/Wi-Fi/Tunnel.

export const UNOQ_STORAGE_KEY = "pyro.unoq.url";
export const DEFAULT_UNOQ_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_UNO_Q_URL) || "http://127.0.0.1:7000";

export type UnoQLiveDetection = {
  class_id: number;
  label: string;
  confidence: number;
  bbox_xyxy: [number, number, number, number];
  center_xy: [number, number];
  area_ratio: number;
};

export type UnoQFireTypeResult = {
  fireType: string;
  label: string;
  agreement: string;
  frames: number;
  tip: string;
  note: string;
  model: string;
  inference_ms?: number;
  info_only: boolean;
  timestamp: string;
};

export type UnoQFireTypeStatus = {
  loaded: boolean;
  model?: string;
  running?: boolean;
  error?: string | null;
  info_only: boolean;
  note?: string;
  latest: UnoQFireTypeResult | null;
};

export type UnoQLiveSnapshot = {
  board: string;
  camera_source: string;
  frame_size?: [number, number];
  frame_count: number;
  fps: number;
  inference_ms: { fire: number; obstacle: number };
  fire_model: { name: string; backend: string; imgsz: number; classes: Record<string, string> } | null;
  available_models: { name: string; role: string; size_mb: number; active_fire: boolean; active_obstacle: boolean }[];
  config: {
    conf_threshold: number;
    deploy_threshold: number;
    zone: string;
    motors_armed: boolean;
    auto_deploy_enabled: boolean;
  };
  safety: {
    manual_stop: boolean;
    blanket_loaded: boolean;
    deploying: boolean;
    arm_angle_deg: number;
    stm32_bridge_connected: boolean;
    stm32_last_error: string | null;
  };
  fire_detections: UnoQLiveDetection[];
  obstacle_detections: UnoQLiveDetection[];
  fire_type?: UnoQFireTypeStatus;
  navigation: {
    action: string;
    arrow: string;
    direction_text: string;
    motor_left_pct: number;
    motor_right_pct: number;
    bearing_deg: number;
    standoff_cm: number | null;
    target_standoff_cm: number;
    person_clear: boolean;
    obstacle_blocking: boolean;
    ready_to_deploy: boolean;
    is_dangerous_fire: boolean;
    confidence: number;
    timestamp: string;
  };
  timestamp: string;
};

export function saveUnoQUrl(url: string): string {
  const clean = url.trim().replace(/\/+$/, "") || "http://127.0.0.1:7000";
  try {
    window.localStorage.setItem(UNOQ_STORAGE_KEY, clean);
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function getSavedUnoQUrl(): string {
  try {
    // One-tap setup via ?unoq=https://... query parameter
    const params = new URLSearchParams(window.location.search);
    const qp = params.get("unoq");
    if (qp && qp.trim()) {
      return saveUnoQUrl(qp);
    }
    const saved = window.localStorage.getItem(UNOQ_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, "");
  } catch {
    // ignore storage errors
  }
  return DEFAULT_UNOQ_URL.replace(/\/+$/, "");
}

/** One-and-done auto-discovery: tries saved URL, env tunnel URL, q.local:7000 (mDNS), and 127.0.0.1:7000. */
export async function discoverUnoQUrl(timeoutMs = 1100): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const candidates = Array.from(
    new Set(
      [getSavedUnoQUrl(), DEFAULT_UNOQ_URL.replace(/\/+$/, ""), "http://q.local:7000", "http://127.0.0.1:7000"].filter(
        Boolean,
      ),
    ),
  );
  for (const url of candidates) {
    const ctrl = new AbortController();
    const tid = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${url}/api/status`, { cache: "no-store", signal: ctrl.signal });
      window.clearTimeout(tid);
      if (res.ok) {
        return saveUnoQUrl(url);
      }
    } catch {
      window.clearTimeout(tid);
    }
  }
  return null;
}

export async function fetchUnoQSnapshot(timeoutMs = 900): Promise<UnoQLiveSnapshot | null> {
  if (typeof window === "undefined") return null;
  const probe = async (baseUrl: string): Promise<UnoQLiveSnapshot | null> => {
    const ctrl = new AbortController();
    const tid = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/api/status`, { cache: "no-store", signal: ctrl.signal });
      window.clearTimeout(tid);
      if (!res.ok) return null;
      return (await res.json()) as UnoQLiveSnapshot;
    } catch {
      window.clearTimeout(tid);
      return null;
    }
  };
  const primary = await probe(getSavedUnoQUrl());
  if (primary) return primary;
  const discovered = await discoverUnoQUrl(timeoutMs);
  return discovered ? probe(discovered) : null;
}

export async function executeUnoQChatCommand(
  text: string,
  lang: "en" | "es",
  isSupervisor: boolean,
): Promise<{ handled: boolean; ok: boolean; reply: string } | null> {
  const t = text.toLowerCase();

  if (/\b(clear|reset|release|resume)\b.{0,18}\b(e-?stop|stop|pyro)\b|\b(start pyro|clear stop)\b/i.test(t)) {
    if (!isSupervisor) {
      return {
        handled: true,
        ok: false,
        reply: lang === "es" ? "Solo un supervisor puede quitar el paro de emergencia." : "Only a supervisor can clear E-STOP.",
      };
    }
    const ok = await sendUnoQCommand("/api/clear_estop");
    return {
      handled: true,
      ok,
      reply: ok
        ? lang === "es"
          ? "Paro de emergencia desactivado en el Arduino UNO Q. PyroBot está listo."
          : "E-STOP cleared on the Arduino UNO Q. PyroBot is ready."
        : "Could not clear E-STOP — check if the physical red E-STOP button on the robot is released.",
    };
  }

  if (/\b(e-?stop|emergency stop|stop pyro|halt pyro|stop the robot|freeze)\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/estop");
    return {
      handled: true,
      ok,
      reply: ok
        ? lang === "es"
          ? "Paro de emergencia activado en el Arduino UNO Q. Motores y brazo detenidos."
          : "Emergency stop latched on the Arduino UNO Q. Drive motors and 180° fire-blanket arm are halted."
        : "Failed to reach Arduino UNO Q for E-STOP — press the physical E-STOP switch on the robot.",
    };
  }

  if (/\b(deploy|lay|launch|drop|swing)\b.{0,22}\b(blanket|arm|manta)\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/deploy_blanket");
    return {
      handled: true,
      ok,
      reply: ok
        ? lang === "es"
          ? "Desplegando el brazo de la manta ignífuga (0° → 180°) en el Arduino UNO Q."
          : "Deploying the 180° fire-blanket arm on the Arduino UNO Q (0° → 180°). Say 'stop pyro' anytime to halt."
        : "Could not deploy blanket — verify E-STOP is clear and the blanket is loaded.",
    };
  }

  if (/\b(reload|stow|retract|reset)\b.{0,20}\b(blanket|arm|manta)\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/reload_blanket");
    return {
      handled: true,
      ok,
      reply: ok
        ? lang === "es"
          ? "Brazo de la manta recogido a 0° y marcado como recargado."
          : "Fire-blanket arm stowed back to 0° and marked reloaded on the Arduino UNO Q."
        : "Could not reload blanket right now.",
    };
  }

  if (/\b(move|drive|go)\b.{0,12}\b(forward|ahead|straight)\b|\badelante\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/drive", { throttle: 0.48, steer: 0.0, duration_ms: 900 });
    return {
      handled: true,
      ok,
      reply: ok
        ? "Moving PyroBot forward on the Arduino UNO Q (auto-brake after 0.9s for safety)."
        : "Could not drive forward — check that E-STOP is clear.",
    };
  }

  if (/\b(back up|move back|drive back|reverse)\b|\batr[aá]s\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/drive", { throttle: -0.38, steer: 0.0, duration_ms: 850 });
    return {
      handled: true,
      ok,
      reply: ok
        ? "Reversing PyroBot slightly on the Arduino UNO Q (auto-brake after 0.85s)."
        : "Could not reverse — check that E-STOP is clear.",
    };
  }

  if (/\b(turn|steer|rotate|move|go)\b.{0,10}\b(left)\b|\bizquierda\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/drive", { throttle: 0.0, steer: -0.58, duration_ms: 650 });
    return {
      handled: true,
      ok,
      reply: ok
        ? "Turning PyroBot left on the Arduino UNO Q."
        : "Could not turn left — check that E-STOP is clear.",
    };
  }

  if (/\b(turn|steer|rotate|move|go)\b.{0,10}\b(right)\b|\bderecha\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/drive", { throttle: 0.0, steer: 0.58, duration_ms: 650 });
    return {
      handled: true,
      ok,
      reply: ok
        ? "Turning PyroBot right on the Arduino UNO Q."
        : "Could not turn right — check that E-STOP is clear.",
    };
  }

  if (/\b(pause|stop moving|stop wheels|halt wheels)\b/i.test(t)) {
    const ok = await sendUnoQCommand("/api/drive", { throttle: 0.0, steer: 0.0, duration_ms: 0 });
    return {
      handled: true,
      ok,
      reply: ok ? "Wheels stopped. PyroBot is holding position." : "Could not reach Arduino UNO Q.",
    };
  }

  return null;
}

export async function sendUnoQCommand(path: string, payload: Record<string, unknown> = {}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const baseUrl = getSavedUnoQUrl();
  const ctrl = new AbortController();
  const tid = window.setTimeout(() => ctrl.abort(), 1800);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    window.clearTimeout(tid);
    return res.ok;
  } catch {
    window.clearTimeout(tid);
    return false;
  }
}

export function getUnoQSnapshotUrl(): string {
  return `${getSavedUnoQUrl()}/api/snapshot.jpg?t=${Date.now()}`;
}

export function buildLiveFireReply(
  snap: UnoQLiveSnapshot,
  lang: "en" | "es",
): { heading: string; paragraphs: string[]; status: { icon: "ok" | "warn"; text: string }[]; snapshotUrl?: string } {
  const nav = snap.navigation;
  const safety = snap.safety;
  const hasFrame = snap.frame_count > 0;
  const snapshotUrl = hasFrame ? getUnoQSnapshotUrl() : undefined;
  const modelText = snap.fire_model
    ? `${snap.fire_model.name} (${snap.inference_ms.fire} ms)`
    : lang === "es"
      ? "ningún modelo .onnx cargado todavía"
      : "no .onnx model loaded yet";

  const ftLatest = snap.fire_type?.latest;
  if (nav.is_dangerous_fire) {
    const pct = Math.round(nav.confidence * 100);
    const dist = nav.standoff_cm != null ? `~${Math.round(nav.standoff_cm)} cm` : "unknown distance";
    const fireTypeLine = ftLatest
      ? `Fire type (AI guess, not verified — info only): ${ftLatest.label} (${ftLatest.agreement}). ${ftLatest.tip}`
      : null;
    return {
      heading: lang === "es" ? "🔥 Fuego detectado en vivo (Arduino UNO Q)" : "🔥 Live Fire Detected (Arduino UNO Q)",
      paragraphs: [
        lang === "es"
          ? `Sí — el modelo local en el Arduino UNO Q (${modelText}) detectó un fuego peligroso con ${pct}% de confianza a ${dist} (${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°).`
          : `Yes — the local AI model on the Arduino UNO Q (${modelText}) detects a dangerous fire at ${pct}% confidence, ${dist} away (${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}° bearing).`,
        ...(fireTypeLine ? [fireTypeLine] : []),
        lang === "es"
          ? `Movimiento del robot: ${nav.direction_text}`
          : `Robot movement guidance: ${nav.direction_text}`,
      ],
      status: [
        { icon: "warn", text: `Action: ${nav.action} · Motors L:${nav.motor_left_pct}% / R:${nav.motor_right_pct}%` },
        ...(ftLatest ? [{ icon: "warn" as const, text: `Fire type (${ftLatest.note}): ${ftLatest.label} (${ftLatest.agreement})` }] : []),
        { icon: nav.person_clear ? "ok" : "warn", text: nav.person_clear ? "Path person-clear (>55 cm)" : "HOLD — Person detected nearby (blanket blocked)" },
        { icon: safety.manual_stop ? "warn" : "ok", text: safety.manual_stop ? "E-STOP ACTIVE — motors & arm locked" : `Blanket arm: ${safety.arm_angle_deg}° (${safety.blanket_loaded ? "loaded" : "deployed"})` },
      ],
      snapshotUrl,
    };
  }

  if (!snap.fire_model) {
    return {
      heading: lang === "es" ? "Arduino UNO Q conectado · Esperando modelo IA" : "Arduino UNO Q Connected · Awaiting Local AI Model",
      paragraphs: [
        lang === "es"
          ? `El Arduino UNO Q está en línea (cámara: ${snap.camera_source}, STM32: ${safety.stm32_bridge_connected ? "conectado" : "en espera"}), pero todavía no tiene cargado el modelo unificado .onnx.`
          : `The Arduino UNO Q is online (camera: ${snap.camera_source}, STM32 bridge: ${safety.stm32_bridge_connected ? "connected" : "standby"}), and waiting for Atharv's unified .onnx AI model before reporting live fire detections.`,
        lang === "es"
          ? "Sube el archivo .onnx en la pestaña UNO Q AI Studio para activar la detección de fuego, personas, obstáculos y movimiento autónomo."
          : "Drop the unified .onnx model into the UNO Q AI Studio tab to activate live fire, human, and obstacle detection plus autonomous movement.",
      ],
      status: [
        { icon: "ok", text: `Camera: ${snap.camera_source} (${snap.fps.toFixed(1)} FPS)` },
        { icon: safety.stm32_bridge_connected ? "ok" : "warn", text: `STM32 motor/servo bridge: ${safety.stm32_bridge_connected ? "connected" : "standby"}` },
      ],
      snapshotUrl,
    };
  }

  const smoke = snap.fire_detections.find((d) => d.label === "smoke");
  const candle = snap.fire_detections.find((d) => d.label === "safe_candle_or_flame");
  if (smoke) {
    return {
      heading: lang === "es" ? "Humo detectado en cámara UNO Q" : "Smoke Detected on UNO Q Camera",
      paragraphs: [
        lang === "es"
          ? `No hay llama peligrosa, pero el modelo local (${modelText}) detectó humo (${Math.round(smoke.confidence * 100)}%). ${nav.direction_text}`
          : `No open dangerous fire, but the on-chip model (${modelText}) sees smoke (${Math.round(smoke.confidence * 100)}%). ${nav.direction_text}`,
      ],
      status: [{ icon: "warn", text: `Action: ${nav.action} · Blanket not deployed on smoke alone` }],
      snapshotUrl,
    };
  }

  return {
    heading: lang === "es" ? "Cocina despejada · Cámara Arduino UNO Q en vivo" : "Kitchen Clear · Live Arduino UNO Q Camera",
    paragraphs: [
      candle
        ? lang === "es"
          ? `No hay fuego peligroso. El modelo local (${modelText}) vio una llama segura/vela (${Math.round(candle.confidence * 100)}%) y la ignoró.`
          : `No dangerous fire. The on-chip model (${modelText}) spotted a benign candle/safe flame (${Math.round(candle.confidence * 100)}%) and safely ignored it.`
        : lang === "es"
          ? `No hay fuego en la cámara del Arduino UNO Q. El modelo local (${modelText}) reporta cocina despejada.`
          : `No fire detected on the live Arduino UNO Q camera feed. The on-chip model (${modelText}) reports the area is clear.`,
    ],
    status: [
      { icon: "ok", text: `Camera: ${snap.camera_source} (${snap.fps.toFixed(1)} FPS)` },
      { icon: nav.person_clear ? "ok" : "warn", text: nav.person_clear ? "No person blocking path" : "Person detected nearby — motors on safety hold" },
      { icon: safety.stm32_bridge_connected ? "ok" : "warn", text: `STM32 Bridge: ${safety.stm32_bridge_connected ? "connected" : "standby"} · Blanket ${safety.blanket_loaded ? "loaded" : "deployed"}` },
    ],
    snapshotUrl,
  };
}

export function formatUnoQContext(snap: UnoQLiveSnapshot | null): string {
  if (!snap) return "";
  const nav = snap.navigation;
  const safety = snap.safety;
  const modelLine = snap.fire_model
    ? `${snap.fire_model.name} (${snap.fire_model.backend}, ${snap.fire_model.imgsz}px, ${snap.inference_ms.fire} ms)`
    : "No .onnx AI model loaded yet (waiting for Atharv's unified model in /app/models/)";

  const fires =
    snap.fire_detections.length > 0
      ? snap.fire_detections.map((d) => `${d.label} (${Math.round(d.confidence * 100)}%)`).join(", ")
      : "none";
  const obstacles =
    snap.obstacle_detections.length > 0
      ? snap.obstacle_detections.map((d) => `${d.label} (${Math.round(d.confidence * 100)}%)`).join(", ")
      : "path clear";

  return [
    "LIVE ARDUINO UNO Q HARDWARE TELEMETRY (authoritative real-time state from the robot right now — prefer these live facts over demo data):",
    `- Board: ${snap.board} | STM32 motor/servo bridge: ${safety.stm32_bridge_connected ? "connected" : "standby"}`,
    `- Camera: ${snap.camera_source} (${snap.fps.toFixed(1)} FPS, ${snap.frame_count} frames)`,
    `- Unified on-chip AI model: ${modelLine}`,
    `- Fire/smoke detections (Atharv unified model — controls motion & blanket): ${fires}`,
    `- Fire type guess (Pranav SigLIP — information only, AI guess not verified, NEVER controls motion or blanket): ${
      snap.fire_type?.latest
        ? `${snap.fire_type.latest.label} (${snap.fire_type.latest.agreement}) — ${snap.fire_type.latest.tip}`
        : snap.fire_type?.loaded
          ? "SigLIP model installed & standing by"
          : "not loaded"
    }`,
    `- Humans/obstacles detected: ${obstacles} (person clear: ${nav.person_clear ? "yes" : "NO — holding for safety"})`,
    `- Robot movement guidance: ${nav.action} — ${nav.direction_text}`,
    `- Drive motors: left ${nav.motor_left_pct}%, right ${nav.motor_right_pct}% | bearing ${nav.bearing_deg} deg | standoff ${nav.standoff_cm != null ? `${Math.round(nav.standoff_cm)} cm` : "n/a"} (target ${nav.target_standoff_cm} cm)`,
    `- Safety: E-STOP ${safety.manual_stop ? "ACTIVE (locked)" : "clear"} | 180-deg blanket arm ${safety.arm_angle_deg} deg (${safety.blanket_loaded ? "loaded" : "deployed"})`,
  ].join("\n");
}
