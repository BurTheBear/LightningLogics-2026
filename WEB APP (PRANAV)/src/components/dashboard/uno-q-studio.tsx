"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Cpu,
  ExternalLink,
  Link2,
  OctagonX,
  Pause,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import {
  DEFAULT_FIRE_THRESHOLD_PCT,
  DEFAULT_TARGET_STANDOFF_CM,
  discoverUnoQUrl,
  formatUnoQNavAction,
  getDefaultUnoQUrl,
  getSavedUnoQUrl,
  isValidUnoQSnapshot,
  saveUnoQUrl,
  subscribeUnoQUrl,
  syncUnoQDefaultTunnelOnce,
  type UnoQBatteryStatus,
  type UnoQSceneVerifier,
  type UnoQTriangulation,
} from "@/lib/uno-q-live";
import { useDemoUser } from "@/lib/demo-user";
import type { TwinCameraPreset } from "@/components/dashboard/pyrobot-twin-3d";
import { ZeroLagCamera } from "@/components/dashboard/zero-lag-camera";
import { AnalogJoystick } from "@/components/dashboard/analog-joystick";
import {
  LiquidGlassPill,
  LiquidGlassSlider,
  LiquidMetricNumber,
  LiquidSegmentedControl,
  LiquidSwitch,
} from "@/components/dashboard/liquid-glass";
import {
  GlassProgressBar,
  ThermalPulseRing,
  useReducedMotion,
} from "@/components/dashboard/motion-primitives";

const PyroBotTwin3D = dynamic(
  () => import("@/components/dashboard/pyrobot-twin-3d").then((m) => m.PyroBotTwin3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center rounded-[16px] bg-[#02070a] font-mono text-[12px] text-ink-2">
        Initializing 3D PyroBot Twin…
      </div>
    ),
  },
);

type Detection = {
  class_id: number;
  label: string;
  confidence: number;
  bbox_xyxy: [number, number, number, number];
  center_xy: [number, number];
  area_ratio: number;
  distance_cm?: number;
  distance_ft?: number;
};

type ModelItem = {
  name: string;
  role: "fire" | "obstacle" | "verifier";
  size_mb: number;
  active?: boolean;
  active_fire: boolean;
  active_obstacle: boolean;
};

type UnoQStatus = {
  board: string;
  camera_source: string;
  frame_size?: [number, number];
  frame_count: number;
  fps: number;
  battery?: UnoQBatteryStatus | null;
  triangulation?: UnoQTriangulation | null;
  inference_ms?: { fire?: number; obstacle?: number; verifier?: number };
  fire_model: { name: string; backend: string; imgsz: number; classes: Record<string, string> } | null;
  obstacle_model: { name: string; backend: string; imgsz: number; classes: Record<string, string> } | null;
  verifier_model?: { name: string; backend: string; imgsz: number } | null;
  model_error: string | null;
  available_models: ModelItem[];
  config: {
    conf_threshold: number;
    obstacle_threshold: number;
    deploy_threshold: number;
    zone: string;
    speed_limit: number;
    motors_armed: boolean;
    auto_patrol?: boolean;
  };
  safety: {
    manual_stop: boolean;
    stm32_bridge_connected: boolean;
    stm32_last_error: string | null;
    blanket_mode?: string;
  };
  fire_detections: Detection[];
  obstacle_detections: Detection[];
  scene_verifier?: UnoQSceneVerifier | null;
  navigation: {
    action: string;
    arrow: string;
    direction_text: string;
    throttle: number;
    steer: number;
    motor_left_pct: number;
    motor_right_pct: number;
    bearing_deg: number;
    dx_norm: number;
    standoff_cm: number | null;
    target_standoff_cm: number;
    ultrasonic_cm?: number | null;
    front_clearance_cm?: number | null;
    standoff_locked?: boolean;
    spatial_3d?: {
      ultrasonic_cm?: number | null;
      front_clearance_cm?: number | null;
    } | null;
    person_clear: boolean;
    obstacle_blocking: boolean;
    ready_to_deploy: boolean;
    is_dangerous_fire: boolean;
    confidence: number;
    timestamp: string;
  };
  event_log: { level: string; message: string; timestamp: string }[];
  timestamp: string;
};

type InterpolatedTrack = {
  id: string;
  category: "fire" | "obstacle";
  label: string;
  stroke: string;
  fillTint: string;
  curBox: [number, number, number, number];
  targetBox: [number, number, number, number];
  curConf: number;
  targetConf: number;
  curDistCm: number | null;
  targetDistCm: number | null;
  alpha: number;
  targetAlpha: number;
};

const ONCHIP_DEFAULT_MODELS: ReadonlyArray<{
  name: string;
  role: "fire" | "obstacle" | "verifier";
  roleLabel: string;
}> = [
  { name: "PyroBot-Fire-Spotter-YOLO26n.onnx", role: "fire", roleLabel: "Fire Detector" },
  { name: "yolo11s_obstacles_v5.onnx", role: "obstacle", roleLabel: "Obstacle / Human" },
  { name: "swin_small_224_v5_int8.onnx", role: "verifier", roleLabel: "v5 Scene Verifier" },
];

const HUD_MODE_OPTIONS = [
  { value: "optical", label: "Optical HUD", tone: "brand" as const },
  { value: "raw", label: "Clean Feed", tone: "ink" as const },
] as const;

const CAMERA_PRESET_OPTIONS: ReadonlyArray<{
  value: TwinCameraPreset;
  label: string;
  tone: "brand";
}> = [
  { value: "hero", label: "Hero", tone: "brand" },
  { value: "chase", label: "Chase", tone: "brand" },
  { value: "overhead", label: "Overhead", tone: "brand" },
];

const THRESHOLD_PRESETS = [
  { value: 20, label: "20%" },
  { value: 35, label: "35%" },
  { value: 50, label: "50%" },
] as const;

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "") || getDefaultUnoQUrl();
}

function formatHostBadge(url: string): string {
  try {
    const u = new URL(url);
    return u.host || url;
  } catch {
    return url.replace(/^https?:\/\//, "");
  }
}

function getDetectionStyle(category: "fire" | "obstacle", label: string): {
  stroke: string;
  fillTint: string;
} {
  if (category === "fire") {
    if (label === "dangerous_fire") {
      return { stroke: "#FC734D", fillTint: "rgba(252, 115, 77, 0.11)" };
    }
    if (label === "safe_candle_or_flame") {
      return { stroke: "#3DBE8B", fillTint: "rgba(61, 190, 139, 0.09)" };
    }
    return { stroke: "#A1A8AE", fillTint: "rgba(161, 168, 174, 0.08)" };
  }
  if (label === "person") {
    return { stroke: "#FFB45E", fillTint: "rgba(255, 180, 94, 0.11)" };
  }
  return { stroke: "#0297DE", fillTint: "rgba(2, 151, 222, 0.10)" };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

function drawOpticalHudFrame(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  tracks: Map<string, InterpolatedTrack>,
  frameSize: [number, number],
  active: boolean,
  nowMs: number,
  reducedMotion: boolean,
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
  const w = canvas.clientWidth || 640;
  const h = canvas.clientHeight || 360;
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if (!active) return;

  const [srcW, srcH] = frameSize;
  const scale = Math.min(w / srcW, h / srcH);
  const dispW = srcW * scale;
  const dispH = srcH * scale;
  const offX = (w - dispW) / 2;
  const offY = (h - dispH) / 2;

  // Precision ±14% alignment corridor + subtle optical center crosshair
  const cx = offX + dispW / 2;
  const cy = offY + dispH / 2;
  const band = dispW * 0.07;

  ctx.save();
  ctx.strokeStyle = "rgba(2, 151, 222, 0.30)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(cx - band, offY + 18);
  ctx.lineTo(cx - band, offY + dispH - 18);
  ctx.moveTo(cx + band, offY + 18);
  ctx.lineTo(cx + band, offY + dispH - 18);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
  ctx.beginPath();
  ctx.moveTo(cx - band - 4, offY + 18);
  ctx.lineTo(cx - band + 4, offY + 18);
  ctx.moveTo(cx + band - 4, offY + 18);
  ctx.lineTo(cx + band + 4, offY + 18);
  ctx.moveTo(cx - band - 4, offY + dispH - 18);
  ctx.lineTo(cx - band + 4, offY + dispH - 18);
  ctx.moveTo(cx + band - 4, offY + dispH - 18);
  ctx.lineTo(cx + band + 4, offY + dispH - 18);
  ctx.stroke();

  ctx.strokeStyle = "rgba(245, 245, 247, 0.24)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 12, cy);
  ctx.lineTo(cx - 4, cy);
  ctx.moveTo(cx + 4, cy);
  ctx.lineTo(cx + 12, cy);
  ctx.moveTo(cx, cy - 12);
  ctx.lineTo(cx, cy - 4);
  ctx.moveTo(cx, cy + 4);
  ctx.lineTo(cx, cy + 12);
  ctx.stroke();
  ctx.restore();

  // Render obstacles first, then fire reticles on top for priority clarity
  const ordered = Array.from(tracks.values()).sort((a, b) =>
    a.category === b.category ? 0 : a.category === "obstacle" ? -1 : 1,
  );

  for (const track of ordered) {
    if (track.alpha <= 0.015) continue;
    const [x1, y1, x2, y2] = track.curBox;
    const bx = offX + x1 * scale;
    const by = offY + y1 * scale;
    const bw = Math.max(14, (x2 - x1) * scale);
    const bh = Math.max(14, (y2 - y1) * scale);
    const corner = Math.min(24, Math.max(9, Math.min(bw, bh) * 0.24));
    const breathe =
      !reducedMotion && track.label === "dangerous_fire"
        ? Math.sin(nowMs * 0.006) * 1.5
        : 0;

    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, track.alpha));

    // Subtle translucent tinted detection field
    drawRoundedRectPath(ctx, bx, by, bw, bh, 7);
    ctx.fillStyle = track.fillTint;
    ctx.fill();

    // Hairline perimeter guide
    ctx.save();
    ctx.globalAlpha *= 0.30;
    ctx.strokeStyle = track.stroke;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.stroke();
    ctx.restore();

    // Precision corner L-brackets with subtle optical luminance
    const lx = bx - breathe;
    const ty = by - breathe;
    const rx = bx + bw + breathe;
    const botY = by + bh + breathe;

    ctx.save();
    ctx.strokeStyle = track.stroke;
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = track.stroke;
    ctx.shadowBlur = 8;

    ctx.beginPath();
    ctx.moveTo(lx, ty + corner);
    ctx.lineTo(lx, ty);
    ctx.lineTo(lx + corner, ty);
    ctx.moveTo(rx - corner, ty);
    ctx.lineTo(rx, ty);
    ctx.lineTo(rx, ty + corner);
    ctx.moveTo(rx, botY - corner);
    ctx.lineTo(rx, botY);
    ctx.lineTo(rx - corner, botY);
    ctx.moveTo(lx + corner, botY);
    ctx.lineTo(lx, botY);
    ctx.lineTo(lx, botY - corner);
    ctx.stroke();
    ctx.restore();

    // Center reticle lock dot
    const midX = bx + bw / 2;
    const midY = by + bh / 2;
    ctx.save();
    ctx.globalAlpha *= 0.65;
    ctx.fillStyle = track.stroke;
    ctx.beginPath();
    ctx.arc(midX, midY, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Translucent rounded glass label pill (roundRect)
    const distLabel =
      track.curDistCm != null && Number.isFinite(track.curDistCm)
        ? ` · ${(track.curDistCm / 30.48).toFixed(2)} ft (${Math.round(track.curDistCm)} cm)`
        : "";
    const labelText = `${track.label.replace(/_/g, " ").toUpperCase()}  ${Math.round(track.curConf * 100)}%${distLabel}`;

    ctx.font = "600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    const textWidth = ctx.measureText(labelText).width;
    const pillH = 22;
    const pillW = textWidth + 24;
    const maxLabelX = Math.max(offX + 6, offX + dispW - pillW - 6);
    const labelX = Math.max(offX + 6, Math.min(bx, maxLabelX));
    const preferredTop = by - pillH - 6;
    const labelY =
      preferredTop >= offY + 38
        ? preferredTop
        : Math.min(offY + dispH - pillH - 6, by + 6);

    drawRoundedRectPath(ctx, labelX, labelY, pillW, pillH, 11);
    ctx.fillStyle = "rgba(5, 10, 14, 0.82)";
    ctx.fill();

    ctx.save();
    ctx.globalAlpha *= 0.72;
    ctx.strokeStyle = track.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Subtle top specular hairline inside pill
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(labelX + 10, labelY + 1);
    ctx.lineTo(labelX + pillW - 10, labelY + 1);
    ctx.stroke();

    // Live color indicator dot inside pill
    ctx.fillStyle = track.stroke;
    ctx.beginPath();
    ctx.arc(labelX + 10, labelY + pillH / 2, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#F5F5F7";
    ctx.fillText(labelText, labelX + 18, labelY + 14.5);

    ctx.restore();
  }
}

export function UnoQStudio() {
  const { user, isSupervisor } = useDemoUser();
  const isGuest = user.role === "Guest";
  const reducedMotion = useReducedMotion();

  const [urlInput, setUrlInput] = useState(() => getDefaultUnoQUrl());
  const [baseUrl, setBaseUrl] = useState(() => getDefaultUnoQUrl());
  const [urlReady, setUrlReady] = useState(false);
  const [urlEditorOpen, setUrlEditorOpen] = useState(true);
  const [status, setStatus] = useState<UnoQStatus | null>(null);
  const [online, setOnline] = useState(false);
  const [hudMode, setHudMode] = useState<"optical" | "raw">("optical");
  const [twinPreset, setTwinPreset] = useState<TwinCameraPreset>("hero");
  const [streamNonce, setStreamNonce] = useState(0);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [batteryMsg, setBatteryMsg] = useState<string | null>(null);
  const [draftConfPct, setDraftConfPct] = useState<number | null>(null);
  const [diagUserOpen, setDiagUserOpen] = useState<boolean | null>(null);

  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tracksRef = useRef<Map<string, InterpolatedTrack>>(new Map());
  const trackSeqRef = useRef(0);
  const hudFrameSizeRef = useRef<[number, number]>([1280, 720]);
  const hudActiveRef = useRef(false);
  const reducedMotionRef = useRef(reducedMotion);
  const hudRafRef = useRef(0);
  const hudLastMsRef = useRef(0);
  const kickHudLoopRef = useRef<() => void>(() => {});

  const baseUrlRef = useRef(baseUrl);
  const lastDiscoverAtRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    baseUrlRef.current = baseUrl;
  }, [baseUrl]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sync with saved/?unoq= URL and any discovery completed by RobotProvider without duplicate mount discovery
  useEffect(() => {
    let cancelled = false;
    syncUnoQDefaultTunnelOnce();
    const syncSaved = () => {
      if (cancelled) return;
      const saved = getSavedUnoQUrl();
      if (saved && saved !== baseUrlRef.current) {
        baseUrlRef.current = saved;
        setUrlInput(saved);
        setBaseUrl(saved);
        setStreamNonce((n) => n + 1);
      }
      setUrlReady(true);
    };
    queueMicrotask(syncSaved);
    const unsub = subscribeUnoQUrl(syncSaved);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Poll live Arduino UNO Q /api/status (180 ms when online, 1500 ms offline; pauses on document.hidden; 15s offline auto-discovery)
  const fetchStatus = useCallback(async (): Promise<boolean> => {
    const targetUrl = baseUrl;
    const ctrl = new AbortController();
    const tid = window.setTimeout(() => ctrl.abort(), 3200);
    try {
      const res = await fetch(`${targetUrl}/api/status`, { cache: "no-store", signal: ctrl.signal });
      window.clearTimeout(tid);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw: unknown = await res.json().catch(() => null);
      if (!isValidUnoQSnapshot(raw)) {
        throw new Error("Invalid UNO Q status payload");
      }
      const data = raw as unknown as UnoQStatus;
      if (!mountedRef.current || baseUrlRef.current !== targetUrl) return false;
      setStatus(data);
      setOnline(true);
      return true;
    } catch {
      window.clearTimeout(tid);
      if (!mountedRef.current || baseUrlRef.current !== targetUrl) return false;
      const now = Date.now();
      if (now - lastDiscoverAtRef.current >= 15_000) {
        lastDiscoverAtRef.current = now;
        const found = await discoverUnoQUrl(3500);
        if (mountedRef.current && found && found !== baseUrlRef.current) {
          setBaseUrl(found);
          setUrlInput(found);
          setStreamNonce((n) => n + 1);
          return true;
        }
      }
      if (mountedRef.current && baseUrlRef.current === targetUrl) {
        setOnline(false);
      }
      return false;
    }
  }, [baseUrl]);

  useEffect(() => {
    if (!urlReady) return;
    let active = true;
    let inFlight = false;
    let timerId: number | null = null;

    const schedule = (delayMs: number) => {
      if (!active || (typeof document !== "undefined" && document.hidden)) return;
      if (timerId != null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        void tick();
      }, delayMs);
    };

    const tick = async () => {
      if (!active || inFlight || (typeof document !== "undefined" && document.hidden)) return;
      inFlight = true;
      let isOnline = false;
      try {
        isOnline = await fetchStatus();
      } finally {
        inFlight = false;
      }
      if (!active) return;
      schedule(isOnline ? 180 : 1500);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (timerId != null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
      } else {
        if (timerId != null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        void tick();
      }
    };

    void tick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      if (timerId != null) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchStatus, urlReady]);

  // 60fps interpolated HiDPI optical reticle canvas engine (instant under prefers-reduced-motion)
  useEffect(() => {
    const canvas = hudCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const stopLoop = () => {
      if (hudRafRef.current) {
        window.cancelAnimationFrame(hudRafRef.current);
        hudRafRef.current = 0;
      }
    };

    const renderStep = (nowMs: number) => {
      hudRafRef.current = 0;
      const tracks = tracksRef.current;
      const isReduced = reducedMotionRef.current;
      const isHudOn = hudActiveRef.current;

      if (!isHudOn) {
        drawOpticalHudFrame(ctx, canvas, tracks, hudFrameSizeRef.current, false, nowMs, isReduced);
        return;
      }

      if (!isReduced && hudLastMsRef.current > 0 && nowMs - hudLastMsRef.current < 33) {
        if (!document.hidden) {
          hudRafRef.current = window.requestAnimationFrame(renderStep);
        }
        return;
      }

      const dt =
        hudLastMsRef.current > 0
          ? Math.min(0.05, Math.max(0.001, (nowMs - hudLastMsRef.current) / 1000))
          : 0.033;
      hudLastMsRef.current = nowMs;

      const boxK = isReduced ? 1 : 1 - Math.exp(-15 * dt);
      const alphaK = isReduced ? 1 : 1 - Math.exp(-18 * dt);

      let needsMoreFrames = false;

      for (const [id, track] of tracks) {
        if (isReduced) {
          track.curBox = [...track.targetBox];
          track.curConf = track.targetConf;
          track.curDistCm = track.targetDistCm;
          track.alpha = track.targetAlpha;
        } else {
          for (let i = 0; i < 4; i += 1) {
            const delta = track.targetBox[i] - track.curBox[i];
            if (Math.abs(delta) > 0.5) {
              track.curBox[i] += delta * boxK;
              needsMoreFrames = true;
            } else {
              track.curBox[i] = track.targetBox[i];
            }
          }

          const confDelta = track.targetConf - track.curConf;
          if (Math.abs(confDelta) > 0.005) {
            track.curConf += confDelta * alphaK;
            needsMoreFrames = true;
          } else {
            track.curConf = track.targetConf;
          }

          if (track.targetDistCm != null && track.curDistCm != null) {
            const distDelta = track.targetDistCm - track.curDistCm;
            if (Math.abs(distDelta) > 0.2) {
              track.curDistCm += distDelta * boxK;
              needsMoreFrames = true;
            } else {
              track.curDistCm = track.targetDistCm;
            }
          } else {
            track.curDistCm = track.targetDistCm;
          }

          const alphaDelta = track.targetAlpha - track.alpha;
          if (Math.abs(alphaDelta) > 0.02) {
            track.alpha += alphaDelta * alphaK;
            needsMoreFrames = true;
          } else {
            track.alpha = track.targetAlpha;
          }
        }

        if (track.targetAlpha <= 0 && track.alpha <= 0.02) {
          tracks.delete(id);
        }
      }

      drawOpticalHudFrame(ctx, canvas, tracks, hudFrameSizeRef.current, true, nowMs, isReduced);

      if (needsMoreFrames && !isReduced && !document.hidden) {
        hudRafRef.current = window.requestAnimationFrame(renderStep);
      }
    };

    const kick = () => {
      const isReduced = reducedMotionRef.current;
      if (isReduced || !hudActiveRef.current) {
        stopLoop();
        hudLastMsRef.current = 0;
        renderStep(performance.now());
        return;
      }
      if (!hudRafRef.current && !document.hidden) {
        hudLastMsRef.current = performance.now();
        hudRafRef.current = window.requestAnimationFrame(renderStep);
      }
    };

    kickHudLoopRef.current = kick;
    kick();

    const onVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        kick();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => kick());
      ro.observe(canvas);
    }

    return () => {
      stopLoop();
      document.removeEventListener("visibilitychange", onVisibility);
      ro?.disconnect();
    };
  }, [online, hudMode, reducedMotion]);

  // Reconcile latest UNO Q detections into tracked interpolated boxes on every poll
  useEffect(() => {
    const isActive = Boolean(online && hudMode === "optical" && status);
    hudActiveRef.current = isActive;
    const frameSize: [number, number] = status?.frame_size ?? [1280, 720];
    hudFrameSizeRef.current = frameSize;

    const tracks = tracksRef.current;
    if (!isActive || !status) {
      tracks.clear();
      kickHudLoopRef.current();
      return;
    }

    const [srcW, srcH] = frameSize;
    const maxMatchDist = Math.max(srcW, srcH) * 0.36;
    const matchedIds = new Set<string>();

    const incoming: Array<{ category: "fire" | "obstacle"; det: Detection }> = [
      ...(Array.isArray(status.obstacle_detections)
        ? status.obstacle_detections.map((det) => ({ category: "obstacle" as const, det }))
        : []),
      ...(Array.isArray(status.fire_detections)
        ? status.fire_detections.map((det) => ({ category: "fire" as const, det }))
        : []),
    ];

    for (const { category, det } of incoming) {
      const [x1, y1, x2, y2] = det.bbox_xyxy;
      const inCx = (x1 + x2) / 2;
      const inCy = (y1 + y2) / 2;
      const distCm =
        typeof det.distance_cm === "number" && Number.isFinite(det.distance_cm)
          ? det.distance_cm
          : null;

      let bestId: string | null = null;
      let bestDist = maxMatchDist;

      for (const [id, existing] of tracks) {
        if (matchedIds.has(id)) continue;
        if (existing.category !== category || existing.label !== det.label) continue;
        const [tx1, ty1, tx2, ty2] = existing.targetBox;
        const exCx = (tx1 + tx2) / 2;
        const exCy = (ty1 + ty2) / 2;
        const d = Math.hypot(inCx - exCx, inCy - exCy);
        if (d < bestDist) {
          bestDist = d;
          bestId = id;
        }
      }

      if (bestId) {
        const existing = tracks.get(bestId)!;
        tracks.set(bestId, {
          ...existing,
          targetBox: [x1, y1, x2, y2],
          targetConf: det.confidence,
          targetDistCm: distCm,
          targetAlpha: 1,
        });
        matchedIds.add(bestId);
      } else {
        trackSeqRef.current += 1;
        const newId = `${category}-${trackSeqRef.current}`;
        const style = getDetectionStyle(category, det.label);
        tracks.set(newId, {
          id: newId,
          category,
          label: det.label,
          stroke: style.stroke,
          fillTint: style.fillTint,
          curBox: [x1, y1, x2, y2],
          targetBox: [x1, y1, x2, y2],
          curConf: det.confidence,
          targetConf: det.confidence,
          curDistCm: distCm,
          targetDistCm: distCm,
          alpha: reducedMotion ? 1 : 0.1,
          targetAlpha: 1,
        });
        matchedIds.add(newId);
      }
    }

    for (const [id, track] of tracks) {
      if (!matchedIds.has(id)) {
        if (reducedMotion) {
          tracks.delete(id);
        } else {
          tracks.set(id, { ...track, targetAlpha: 0 });
        }
      }
    }

    kickHudLoopRef.current();
  }, [status, online, hudMode, reducedMotion]);

  useEffect(() => {
    if (!actionError) return;
    const id = window.setTimeout(() => setActionError(null), 6500);
    return () => window.clearTimeout(id);
  }, [actionError]);

  async function postApi(path: string, payload?: Record<string, unknown>) {
    const isEstop = path === "/api/estop";
    if (!isEstop) setBusyAction(true);
    setActionError(null);
    const ctrl = new AbortController();
    const tid = window.setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload ?? {}),
        signal: ctrl.signal,
      });
      window.clearTimeout(tid);
      const data = (await res.json().catch(() => null)) as { ok?: unknown; detail?: unknown; error?: unknown } | null;
      if (!res.ok) {
        const msg =
          (typeof data?.detail === "string" && data.detail) ||
          (typeof data?.error === "string" && data.error) ||
          `HTTP ${res.status} (${path})`;
        if (mountedRef.current) setActionError(msg);
      } else if (data && data.ok === false) {
        const msg =
          (typeof data.detail === "string" && data.detail) ||
          (typeof data.error === "string" && data.error) ||
          `Command rejected (${path})`;
        if (mountedRef.current) setActionError(msg);
      }
      await fetchStatus();
    } catch {
      window.clearTimeout(tid);
      if (mountedRef.current) {
        setActionError(
          isEstop
            ? "Could not reach Arduino UNO Q for E-STOP — press the physical red E-STOP switch on the robot immediately."
            : `Network error calling ${path} — Arduino UNO Q unreachable.`,
        );
      }
    } finally {
      if (!isEstop && mountedRef.current) setBusyAction(false);
    }
  }

  function handleConnect() {
    const clean = saveUnoQUrl(normalizeBaseUrl(urlInput));
    baseUrlRef.current = clean;
    setActionError(null);
    setUrlInput(clean);
    setBaseUrl(clean);
    setStreamNonce((n) => n + 1);
  }

  const nav = status?.navigation;
  const safety = status?.safety;
  const cfg = status?.config;
  const ver = status?.scene_verifier ?? null;
  const verifierName = status?.verifier_model?.name ?? ver?.model ?? null;
  const verifierMs = status?.inference_ms?.verifier ?? ver?.inference_ms ?? null;
  const firePresentPct = ver ? Math.round(ver.fire_present_prob * 100) : null;
  const dangerPct = ver ? Math.round(ver.is_dangerous_prob * 100) : null;
  const fireDets = Array.isArray(status?.fire_detections) ? status.fire_detections : [];
  const obsDets = Array.isArray(status?.obstacle_detections) ? status.obstacle_detections : [];
  const eventLog = Array.isArray(status?.event_log) ? status.event_log : [];
  const lPct = nav?.motor_left_pct ?? 0;
  const rPct = nav?.motor_right_pct ?? 0;
  const targetStandoffCm =
    typeof nav?.target_standoff_cm === "number" && Number.isFinite(nav.target_standoff_cm)
      ? nav.target_standoff_cm
      : DEFAULT_TARGET_STANDOFF_CM;
  const targetStandoffFt = (targetStandoffCm / 30.48).toFixed(2);
  const liveConfThresholdPct =
    typeof cfg?.conf_threshold === "number" && Number.isFinite(cfg.conf_threshold)
      ? Math.round(cfg.conf_threshold * 100)
      : DEFAULT_FIRE_THRESHOLD_PCT;
  const confThresholdPct = draftConfPct ?? liveConfThresholdPct;
  const ultrasonicCm =
    typeof nav?.ultrasonic_cm === "number" && Number.isFinite(nav.ultrasonic_cm)
      ? nav.ultrasonic_cm
      : typeof nav?.spatial_3d?.ultrasonic_cm === "number" && Number.isFinite(nav.spatial_3d.ultrasonic_cm)
        ? nav.spatial_3d.ultrasonic_cm
        : null;
  const navActionLabel = online
    ? safety?.manual_stop
      ? "E-STOP HALT"
      : formatUnoQNavAction(nav?.action, targetStandoffCm)
    : "OFFLINE";

  const modelError = status?.model_error?.trim() ? status.model_error : null;
  const stm32Error = safety?.stm32_last_error?.trim() ? safety.stm32_last_error : null;
  const diagErrorCount = (modelError ? 1 : 0) + (stm32Error ? 1 : 0);
  const hasDiagError = diagErrorCount > 0;
  const diagnosticsOpen = diagUserOpen ?? hasDiagError;

  // Merge live UNO Q on-chip models with the 3 pre-installed Atharv ONNX models
  const availableByName = new Map((status?.available_models ?? []).map((m) => [m.name, m]));
  const onChipModels: Array<{
    name: string;
    role: "fire" | "obstacle" | "verifier";
    roleLabel: string;
    sizeMb: number | null;
    imgsz: number | null;
    activeFire: boolean;
    activeObstacle: boolean;
    activeVerifier: boolean;
  }> = [];
  const seenNames = new Set<string>();

  for (const def of ONCHIP_DEFAULT_MODELS) {
    const live = availableByName.get(def.name);
    seenNames.add(def.name);
    const activeFire = live ? live.active_fire : status?.fire_model?.name === def.name;
    const activeObstacle = live ? live.active_obstacle : status?.obstacle_model?.name === def.name;
    const activeVerifier =
      def.role === "verifier" &&
      (Boolean(live?.active) || verifierName === def.name || (!online && def.name === "swin_small_224_v5_int8.onnx"));
    onChipModels.push({
      name: def.name,
      role: live?.role ?? def.role,
      roleLabel: def.roleLabel,
      sizeMb: live?.size_mb ?? null,
      imgsz:
        def.role === "fire" && status?.fire_model?.name === def.name
          ? status.fire_model.imgsz
          : def.role === "obstacle" && status?.obstacle_model?.name === def.name
            ? status.obstacle_model.imgsz
            : def.role === "verifier" && verifierName === def.name
              ? (status?.verifier_model?.imgsz ?? 224)
              : null,
      activeFire: activeFire || (!online && def.role === "fire"),
      activeObstacle: activeObstacle || (!online && def.role === "obstacle"),
      activeVerifier,
    });
  }

  for (const m of status?.available_models ?? []) {
    if (seenNames.has(m.name)) continue;
    seenNames.add(m.name);
    onChipModels.push({
      name: m.name,
      role: m.role,
      roleLabel: m.role === "fire" ? "Fire Detector" : m.role === "obstacle" ? "Obstacle / Human" : "v5 Scene Verifier",
      sizeMb: m.size_mb,
      imgsz:
        m.active_fire
          ? (status?.fire_model?.imgsz ?? null)
          : m.active_obstacle
            ? (status?.obstacle_model?.imgsz ?? null)
            : null,
      activeFire: m.active_fire,
      activeObstacle: m.active_obstacle,
      activeVerifier: m.role === "verifier" && (Boolean(m.active) || verifierName === m.name),
    });
  }

  const hostBadge = formatHostBadge(baseUrl);
  const frameResolution =
    status?.frame_size && status.frame_size[0] > 0 && status.frame_size[1] > 0
      ? `${status.frame_size[0]}×${status.frame_size[1]}`
      : null;

  return (
    <div className="mx-auto flex max-w-[1380px] flex-col gap-5 p-4 sm:p-5 md:p-6">
      {/* Dynamic-Island Liquid Glass Command Bar */}
      <section
        data-pyro-reveal
        aria-label="Arduino UNO Q connection and telemetry"
        className="lg-chrome lg-chromatic relative flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-4 py-3 sm:px-5"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <LiquidGlassPill
            tone={online ? "brand" : "neutral"}
            dot
            pulse={online}
            size="sm"
            className="font-semibold"
          >
            {online ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5 text-ink-3" />}
            <span>{online ? "UNO Q Online" : "UNO Q Offline"}</span>
          </LiquidGlassPill>

          <span className="hidden h-4 w-px bg-white/[0.10] sm:inline-block" aria-hidden="true" />

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-2">
              <Cpu className="size-3.5 text-[#38bdf8]" />
              QRB2210 · STM32
              <span
                className={cn(
                  "ml-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-normal",
                  safety?.stm32_bridge_connected
                    ? "border-ok/35 bg-ok-soft text-[#7ee8be]"
                    : "border-white/[0.10] bg-white/[0.04] text-ink-2",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    safety?.stm32_bridge_connected ? "bg-ok" : "bg-ink-3",
                  )}
                />
                {safety?.stm32_bridge_connected ? "Bridge Connected" : "Bridge Standby"}
              </span>
            </span>

            <span className="hidden h-3.5 w-px bg-white/[0.10] md:inline-block" aria-hidden="true" />

            <div className="flex items-center gap-2 font-mono text-[12px] text-ink-2">
              <LiquidMetricNumber
                value={status?.fps ?? 0}
                decimals={1}
                suffix=" FPS"
                className="font-semibold text-ink"
              />
              <span className="text-ink-3" aria-hidden="true">·</span>
              <LiquidMetricNumber
                value={status?.frame_count ?? 0}
                suffix=" frames"
                className="text-ink-2"
              />
            </div>
          </div>
        </div>

        {/* Collapsible / Inline UNO Q URL Connector + External WebGL Studio Link */}
        <div className="flex flex-wrap items-center gap-2">
          {urlEditorOpen ? (
            <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#040a0e]/70 p-1 pl-2.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]">
              <button
                type="button"
                onClick={() => setUrlEditorOpen(false)}
                aria-expanded={true}
                aria-label="Collapse UNO Q URL input"
                title="Collapse URL bar"
                className="press grid size-7 place-items-center rounded-full text-ink-2 hover:bg-white/[0.08] hover:text-ink"
              >
                <Link2 className="size-3.5 text-[#38bdf8]" />
              </button>
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleConnect()}
                aria-label="Arduino UNO Q URL"
                placeholder="http://127.0.0.1:7000"
                className="h-7 w-44 bg-transparent font-mono text-[12px] text-ink placeholder:text-ink-3 focus:outline-none sm:w-52"
              />
              <button
                type="button"
                onClick={handleConnect}
                className="ios-cta-primary h-7 px-3.5 text-[12px]"
              >
                Connect
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setUrlEditorOpen(true)}
              aria-expanded={false}
              aria-label="Edit Arduino UNO Q URL"
              className="lg-pill press inline-flex h-9 items-center gap-1.5 rounded-full px-3 font-mono text-[11.5px] text-ink-2 hover:text-ink"
            >
              <Link2 className="size-3.5 text-[#38bdf8]" />
              <span className="max-w-[180px] truncate">{hostBadge}</span>
            </button>
          )}

          <a
            href={`${baseUrl}/`}
            target="_blank"
            rel="noreferrer"
            className="lg-pill press inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold text-ink hover:text-white"
          >
            <span>Full WebGL Studio</span>
            <ExternalLink className="size-3.5 text-ink-2" />
          </a>
        </div>
      </section>

      {/* Primary Grid: Live Optical Neural Feed + Movement Guidance & Tactile Controls */}
      <section className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <div
          data-pyro-reveal
          data-specular
          className="lg-panel flex flex-col gap-4 p-5"
        >
          {/* Optical Feed Header */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
                Optical Neural Feed
              </h2>
              <LiquidSegmentedControl
                value={hudMode}
                onValueChange={setHudMode}
                options={HUD_MODE_OPTIONS}
                ariaLabel="Camera overlay mode"
                size="xs"
              />
            </div>

            <div className="flex items-center gap-2 font-mono text-[11.5px] text-ink-2">
              <Camera className="size-3.5 shrink-0 text-[#38bdf8]" />
              <span className="max-w-[240px] truncate">
                {status?.camera_source || "Waiting for UNO Q USB camera"}
              </span>
              {frameResolution && (
                <>
                  <span className="text-ink-3" aria-hidden="true">·</span>
                  <span className="tabular text-ink">{frameResolution}</span>
                </>
              )}
            </div>
          </div>

          {/* Zero-Lag RGB Webcam + 60fps Interpolated Optical Reticle Canvas */}
          <div className="relative aspect-video w-full overflow-hidden rounded-[18px] border border-white/[0.10] bg-[#02070a] shadow-[0_18px_42px_-24px_rgba(0,0,0,0.95)]">
            {online ? (
              <>
                <ZeroLagCamera baseUrl={baseUrl} streamNonce={streamNonce} objectFit="contain" />
                <canvas
                  ref={hudCanvasRef}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                />
                {hudMode === "optical" && (
                  <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-1 font-bold backdrop-blur-md",
                          safety?.manual_stop
                            ? "border-estop/60 bg-[#040a0e]/85 text-[#ff9da0]"
                            : nav?.is_dangerous_fire
                              ? "border-ember/60 bg-[#040a0e]/85 text-ember"
                              : "border-brand/55 bg-[#040a0e]/82 text-[#7dd3fc]",
                        )}
                      >
                        {nav?.arrow ? `${nav.arrow} ` : ""}
                        {navActionLabel}
                      </span>
                      <span className="tabular rounded-full border border-white/[0.15] bg-[#040a0e]/80 px-2.5 py-1 font-semibold text-ink backdrop-blur-md">
                        L {lPct > 0 ? `+${lPct}%` : `${lPct}%`} · R {rPct > 0 ? `+${rPct}%` : `${rPct}%`}
                      </span>
                      {nav?.standoff_cm != null && (
                        <span className="tabular rounded-full border border-ember/45 bg-[#040a0e]/85 px-2.5 py-1 font-semibold text-ink backdrop-blur-md">
                          ~{(nav.standoff_cm / 30.48).toFixed(2)} ft ({Math.round(nav.standoff_cm)} cm)
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="tabular rounded-full border border-white/[0.15] bg-[#040a0e]/80 px-2.5 py-1 text-ink-2 backdrop-blur-md">
                        STOP{" "}
                        <strong className="text-ink">
                          {targetStandoffFt} ft ({targetStandoffCm.toFixed(2)} cm)
                        </strong>
                      </span>
                      <span className="tabular rounded-full border border-brand/45 bg-[#040a0e]/82 px-2.5 py-1 font-semibold text-[#7dd3fc] backdrop-blur-md">
                        AI &ge;{confThresholdPct}%
                      </span>
                    </div>
                  </div>
                )}
                {hudMode === "optical" && ver && (
                  <div className="pointer-events-none absolute bottom-3 left-3 max-w-[88%] rounded-full border border-white/[0.16] bg-[#040a0e]/82 px-3.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md">
                    <div className="truncate font-mono text-[11px] font-semibold text-ink">
                      ATHARV V5 · {ver.scene_class.toUpperCase()} · LEVEL{" "}
                      <span className={ver.is_dangerous_prob >= 0.2 ? "text-ember" : "text-[#7dd3fc]"}>
                        {ver.fire_level.toUpperCase()}
                      </span>{" "}
                      · DANGER {dangerPct}%
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center">
                <div className="grid size-12 place-items-center rounded-2xl border border-ember/30 bg-ember-soft/60">
                  <AlertTriangle className="size-6 text-ember" />
                </div>
                <p className="text-[14px] font-semibold text-ink">
                  Auto-connecting to Arduino UNO Q ({baseUrl})…
                </p>
                <p className="max-w-md text-[12.5px] leading-relaxed text-ink-2">
                  Power on PyroBot with the USB webcam connected to the Arduino UNO Q — this view auto-discovers{" "}
                  <code className="font-mono text-ink">q.local:7000</code>, your saved tunnel, or USB bridge.
                </p>
              </div>
            )}
          </div>

          {/* Neural Engine Strip — Single Authoritative Home for Active On-Chip Models & Latencies */}
          <div className="lg-well overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.10em] text-ink-2">
                Neural Engine · Active On-Chip Pipeline
              </span>
              <span className="font-mono text-[10.5px] text-ink-3">
                Zero cloud round-trip
              </span>
            </div>
            <div className="grid divide-y divide-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="flex flex-col gap-1 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">
                    Fire Detector
                  </span>
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      !status?.fire_model ? "bg-ink-3" : nav?.is_dangerous_fire ? "bg-ember" : "bg-[#38bdf8]",
                    )}
                  />
                </div>
                <p className="truncate font-mono text-[12px] font-semibold text-ink">
                  {status?.fire_model ? status.fire_model.name : "Not loaded"}
                </p>
                <div className="flex items-center justify-between font-mono text-[11px] text-ink-2">
                  <span>{status?.fire_model ? `${status.fire_model.imgsz}px` : "Awaiting .onnx"}</span>
                  {status?.fire_model ? (
                    <LiquidMetricNumber
                      value={status.inference_ms?.fire ?? 0}
                      suffix=" ms"
                      className="font-semibold text-[#7dd3fc]"
                    />
                  ) : (
                    <span className="text-ink-3">Standby</span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">
                    Obstacle / Human
                  </span>
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      !status?.obstacle_model ? "bg-ink-3" : nav?.obstacle_blocking ? "bg-warn" : "bg-[#38bdf8]",
                    )}
                  />
                </div>
                <p className="truncate font-mono text-[12px] font-semibold text-ink">
                  {status?.obstacle_model ? status.obstacle_model.name : "Not loaded"}
                </p>
                <div className="flex items-center justify-between font-mono text-[11px] text-ink-2">
                  <span>{status?.obstacle_model ? `${status.obstacle_model.imgsz}px` : "Awaiting .onnx"}</span>
                  {status?.obstacle_model ? (
                    <LiquidMetricNumber
                      value={status.inference_ms?.obstacle ?? 0}
                      suffix=" ms"
                      className="font-semibold text-[#7dd3fc]"
                    />
                  ) : (
                    <span className="text-ink-3">Standby</span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">
                    v5 Scene Verifier
                  </span>
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      !verifierName
                        ? "bg-ink-3"
                        : (ver?.is_dangerous_prob ?? 0) >= 0.2
                          ? "bg-ember"
                          : "bg-[#38bdf8]",
                    )}
                  />
                </div>
                <p className="truncate font-mono text-[12px] font-semibold text-ink">
                  {verifierName || "Not loaded"}
                </p>
                <div className="flex items-center justify-between font-mono text-[11px] text-ink-2">
                  <span>{verifierName ? `${status?.verifier_model?.imgsz ?? 224}px` : "Awaiting .onnx"}</span>
                  {verifierName && verifierMs != null ? (
                    <LiquidMetricNumber
                      value={verifierMs}
                      suffix=" ms"
                      className="font-semibold text-[#7dd3fc]"
                    />
                  ) : (
                    <span className="text-ink-3">Standby</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Atharv v5 Scene Verifier Telemetry */}
          <div className="lg-well overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.10em] text-ink-2">
                Atharv v5 Scene Verifier
              </span>
              <span className="font-mono text-[10.5px] text-ink-3">
                {ver ? "Live frame verification" : online ? "Awaiting frame" : "Offline"}
              </span>
            </div>

            <div className="grid grid-cols-2 divide-y divide-white/[0.08] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
              <div className="px-3 py-2.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                  Scene Class
                </span>
                <p className="mt-1 truncate font-mono text-[12.5px] font-semibold text-ink">
                  {ver ? ver.scene_class : "—"}
                </p>
              </div>

              <div className="px-3 py-2.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                  Fire Level
                </span>
                <p
                  className={cn(
                    "mt-1 truncate font-mono text-[12.5px] font-semibold uppercase",
                    ver && ver.is_dangerous_prob >= 0.2 ? "text-ember" : "text-[#7dd3fc]",
                  )}
                >
                  {ver ? ver.fire_level : "—"}
                </p>
              </div>

              <div className="px-3 py-2.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                  Fire Present
                </span>
                <p className="mt-1 font-mono text-[12.5px] font-bold text-ink">
                  {firePresentPct != null ? (
                    <LiquidMetricNumber value={firePresentPct} suffix="%" />
                  ) : (
                    "—"
                  )}
                </p>
                <GlassProgressBar
                  progress={ver ? ver.fire_present_prob * 100 : 0}
                  tone="brand"
                  label="Fire present probability"
                  className="mt-1.5 h-1.5"
                />
              </div>

              <div className="px-3 py-2.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                  Dangerous Prob
                </span>
                <p
                  className={cn(
                    "mt-1 font-mono text-[12.5px] font-bold",
                    ver && ver.is_dangerous_prob >= 0.2 ? "text-ember" : "text-ink",
                  )}
                >
                  {dangerPct != null ? <LiquidMetricNumber value={dangerPct} suffix="%" /> : "—"}
                </p>
                <GlassProgressBar
                  progress={ver ? ver.is_dangerous_prob * 100 : 0}
                  tone={ver && ver.is_dangerous_prob >= 0.2 ? "ember" : "brand"}
                  label="Dangerous fire probability"
                  className="mt-1.5 h-1.5"
                />
              </div>

              <div className="col-span-2 px-3 py-2.5 sm:col-span-1">
                <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                  Inference
                </span>
                <p className="mt-1 font-mono text-[12.5px] font-bold text-ink">
                  {ver ? <LiquidMetricNumber value={ver.inference_ms} suffix=" ms" /> : "—"}
                </p>
              </div>
            </div>
          </div>

          {/* Live Fire & Obstacle Detection Tags */}
          <div className="lg-well divide-y divide-white/[0.08]">
            <div className="flex flex-wrap items-center gap-1.5 px-3.5 py-2.5">
              <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">
                Fire Tags
              </span>
              {fireDets.length > 0 ? (
                fireDets.map((fd, idx) => (
                  <span
                    key={`${fd.label}-${idx}`}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold",
                      fd.label === "dangerous_fire"
                        ? "border-ember/55 bg-ember-soft text-[#ffb097]"
                        : fd.label === "safe_candle_or_flame"
                          ? "border-ok/40 bg-ok-soft text-[#7ee8be]"
                          : "border-warn/40 bg-warn-soft text-[#ffd194]",
                    )}
                  >
                    {fd.label} {Math.round(fd.confidence * 100)}%
                    {typeof fd.distance_cm === "number" && Number.isFinite(fd.distance_cm)
                      ? ` · ~${(fd.distance_ft ?? fd.distance_cm / 30.48).toFixed(2)} ft (${Math.round(fd.distance_cm)} cm)`
                      : ""}
                  </span>
                ))
              ) : (
                <span className="font-mono text-[11.5px] text-ink-3">No fire detections</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 px-3.5 py-2.5">
              <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">
                Obstacle / Human
              </span>
              {obsDets.length > 0 ? (
                obsDets.map((ob, idx) => (
                  <span
                    key={`${ob.label}-${idx}`}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold",
                      ob.label === "person"
                        ? "border-warn/45 bg-warn-soft text-[#ffd194]"
                        : "border-[#38bdf8]/40 bg-[#0297de]/15 text-[#7dd3fc]",
                    )}
                  >
                    {ob.label} {Math.round(ob.confidence * 100)}%
                  </span>
                ))
              ) : (
                <span className="font-mono text-[11.5px] text-ink-3">
                  Path clear (no humans or obstacles)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Panel: Movement Guidance, Joystick, Autonomy & Safety */}
        <div
          data-pyro-reveal
          data-specular
          className={cn(
            "lg-panel flex flex-col justify-between gap-4 p-5",
            safety?.manual_stop
              ? "!border-estop/75 shadow-[0_0_0_1px_rgba(229,72,77,0.34),0_24px_56px_-28px_rgba(229,72,77,0.34)]"
              : nav?.is_dangerous_fire
                ? "!border-ember/70 shadow-[0_0_0_1px_rgba(252,115,77,0.28),0_24px_56px_-28px_rgba(252,115,77,0.28)]"
                : "",
          )}
        >
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
                Movement Guidance
              </h2>
              <LiquidGlassPill
                tone={
                  safety?.manual_stop
                    ? "alert"
                    : nav?.is_dangerous_fire
                      ? "ember"
                      : online
                        ? "brand"
                        : "neutral"
                }
                dot
                pulse={Boolean(safety?.manual_stop || nav?.is_dangerous_fire)}
                size="xs"
                className="font-mono font-bold"
              >
                {navActionLabel}
              </LiquidGlassPill>
            </div>

            {/* Unified Guidance Vector + 4WD Kinematics Well */}
            <div className="lg-well divide-y divide-white/[0.08] overflow-hidden">
              <div className="flex items-center gap-3.5 p-3.5">
                <div
                  className={cn(
                    "grid size-13 shrink-0 place-items-center rounded-[14px] border bg-[#02070a]/80 text-[26px] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
                    safety?.manual_stop
                      ? "border-estop/45 text-[#ff9da0]"
                      : nav?.is_dangerous_fire
                        ? "border-ember/45 text-ember"
                        : "border-white/[0.10] text-[#38bdf8]",
                  )}
                >
                  {nav?.arrow || "•"}
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold leading-snug text-ink">
                    {nav?.direction_text ||
                      "Connect to the Arduino UNO Q to receive live movement guidance."}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-ink-2">
                    Stop {targetStandoffFt} ft ({targetStandoffCm.toFixed(2)} cm) · Fire &ge;
                    {confThresholdPct}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-y divide-white/[0.08] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-3 py-2.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                    Left 4WD
                  </span>
                  <div className="mt-0.5 font-mono text-[14.5px] font-bold text-ink">
                    <LiquidMetricNumber
                      value={lPct}
                      prefix={lPct > 0 ? "+" : ""}
                      suffix="%"
                    />
                  </div>
                  <GlassProgressBar
                    progress={Math.min(100, Math.abs(lPct))}
                    tone="brand"
                    label="Left motor speed"
                    className="mt-1.5 h-1.5"
                  />
                </div>

                <div className="px-3 py-2.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                    Right 4WD
                  </span>
                  <div className="mt-0.5 font-mono text-[14.5px] font-bold text-ink">
                    <LiquidMetricNumber
                      value={rPct}
                      prefix={rPct > 0 ? "+" : ""}
                      suffix="%"
                    />
                  </div>
                  <GlassProgressBar
                    progress={Math.min(100, Math.abs(rPct))}
                    tone="brand"
                    label="Right motor speed"
                    className="mt-1.5 h-1.5"
                  />
                </div>

                <div className="px-3 py-2.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                    Fire Dist
                  </span>
                  <div className="mt-0.5 font-mono text-[13px] font-bold text-ink tabular">
                    {nav?.standoff_cm != null
                      ? `~${(nav.standoff_cm / 30.48).toFixed(2)} ft`
                      : "—"}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-ink-3 tabular">
                    {nav?.standoff_cm != null
                      ? `${Math.round(nav.standoff_cm)} cm`
                      : `Stop ${targetStandoffCm.toFixed(2)} cm`}
                  </div>
                </div>

                <div className="px-3 py-2.5">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">
                    Bearing
                  </span>
                  <div className="mt-0.5 font-mono text-[14.5px] font-bold text-ink">
                    <LiquidMetricNumber
                      value={nav?.bearing_deg ?? 0}
                      prefix={(nav?.bearing_deg ?? 0) > 0 ? "+" : ""}
                      suffix="°"
                    />
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-ink-3 tabular">
                    {ultrasonicCm != null ? `US ${Math.round(ultrasonicCm)} cm` : `AI ≥${confThresholdPct}%`}
                  </div>
                </div>
              </div>
            </div>

            <AnalogJoystick
              baseUrl={baseUrl}
              online={online}
              locked={Boolean(safety?.manual_stop)}
              speedLimit={cfg?.speed_limit ?? 1.0}
              onSpeedChange={(lim) => void postApi("/api/config", { speed_limit: lim })}
            />

            {/* Battery Power + 3D Triangulation Pose Well */}
            <div className="lg-well divide-y divide-white/[0.08]">
              <div className="flex items-center justify-between gap-2.5 px-3.5 py-2.5">
                <div className="min-w-0">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">
                    Battery Power
                  </span>
                  <p className="mt-0.5 truncate font-mono text-[11.5px] font-semibold text-ink">
                    {batteryMsg ??
                      (status?.battery?.measured && status.battery.percent != null
                        ? `${status.battery.percent}%${status.battery.voltage_v != null ? ` · ${status.battery.voltage_v.toFixed(2)}V` : ""}`
                        : status?.battery?.voltage_v != null
                          ? `USB ${status.battery.voltage_v.toFixed(2)}V · Wire A1 for pack %`
                          : "Tap Check Battery")}
                  </p>
                  {online &&
                    status?.battery?.voltage_v != null &&
                    status.battery.voltage_v > 0 &&
                    status.battery.voltage_v < 6.6 && (
                      <p className="mt-0.5 font-mono text-[11px] font-medium text-[#ffd194]">
                        Charge 2S battery (&lt;6.6 V)
                      </p>
                    )}
                </div>
                <button
                  type="button"
                  disabled={!online || busyAction}
                  onClick={async () => {
                    const ctrl = new AbortController();
                    const tid = window.setTimeout(() => ctrl.abort(), 4000);
                    try {
                      const r = await fetch(`${baseUrl}/api/battery`, { cache: "no-store", signal: ctrl.signal });
                      window.clearTimeout(tid);
                      if (!r.ok) throw new Error(`HTTP ${r.status}`);
                      const d = (await r.json()) as { battery?: UnoQBatteryStatus };
                      const b = d?.battery;
                      if (mountedRef.current) {
                        setBatteryMsg(
                          b?.measured && b.percent != null
                            ? `${b.percent}% · ${b.voltage_v?.toFixed(2) ?? "?"}V`
                            : b?.note || "Checked battery sensor",
                        );
                      }
                      void fetchStatus();
                    } catch {
                      window.clearTimeout(tid);
                      if (mountedRef.current) setBatteryMsg("Could not reach battery sensor");
                    }
                  }}
                  className="lg-pill press shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-ink disabled:opacity-45"
                >
                  Check Battery
                </button>
              </div>

              <div className="flex items-center justify-between gap-2.5 px-3.5 py-2.5">
                <div className="min-w-0">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">
                    3D Triangulation ·{" "}
                    {status?.triangulation?.external_camera?.connected ? "Dual Cam" : "Car Cam"}
                  </span>
                  <p className="mt-0.5 truncate font-mono text-[11px] font-semibold text-ink">
                    {status?.triangulation?.robot_pose
                      ? `X:${status.triangulation.robot_pose.x_m.toFixed(2)}m Y:${status.triangulation.robot_pose.y_m.toFixed(2)}m · ${Math.round(status.triangulation.robot_pose.heading_deg)}° · ${status.triangulation.robot_pose.distance_traveled_m.toFixed(1)}m`
                      : "On-device odometry & dual-cam ready"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!online || busyAction}
                  onClick={() =>
                    postApi("/api/triangulation/reset_pose", { x_m: 0, y_m: 0, heading_deg: 0 })
                  }
                  className="lg-pill press shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-ink disabled:opacity-45"
                >
                  Zero Pose
                </button>
              </div>
            </div>

            {/* AI Threshold, Tactile Autonomy Switches & Single Passive Blanket Spec */}
            <div className="lg-well divide-y divide-white/[0.08]">
              <div className="flex flex-col gap-2 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">
                      AI Fire Threshold
                    </span>
                    <p className="text-[11px] text-ink-3">
                      Default {DEFAULT_FIRE_THRESHOLD_PCT}% · Stop at {targetStandoffFt} ft (
                      {targetStandoffCm.toFixed(2)} cm)
                    </p>
                  </div>
                  <LiquidGlassPill tone="brand" size="xs" className="font-mono font-bold">
                    {confThresholdPct}%
                  </LiquidGlassPill>
                </div>

                <LiquidGlassSlider
                  value={Math.min(85, Math.max(10, confThresholdPct))}
                  min={10}
                  max={85}
                  step={1}
                  unit="%"
                  tone="brand"
                  ariaLabel="AI Fire Confidence Threshold"
                  disabled={!online || busyAction}
                  presets={THRESHOLD_PRESETS}
                  onChange={(nextPct) => setDraftConfPct(nextPct)}
                  onCommit={(nextPct) => {
                    setDraftConfPct(null);
                    void postApi("/api/config", {
                      conf_threshold: Number((nextPct / 100).toFixed(2)),
                    });
                  }}
                />
              </div>

              <div
                title={
                  !isSupervisor
                    ? "Supervisor access required (switch to Dana) to change robot settings"
                    : undefined
                }
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium leading-snug text-ink">
                    Autonomous STM32 4WD Drive
                  </p>
                  <p className="text-[11px] text-ink-3">
                    Send autonomous drive commands at &ge;{confThresholdPct}% fire lock
                  </p>
                </div>
                <LiquidSwitch
                  checked={Boolean(cfg?.motors_armed)}
                  disabled={!online || busyAction}
                  locked={!isSupervisor}
                  tone="ember"
                  label="Send autonomous drive commands to STM32 4WD motors"
                  onCheckedChange={(checked) => {
                    if (!isSupervisor) return;
                    void postApi("/api/config", { motors_armed: checked });
                  }}
                />
              </div>

              <div
                title={
                  !isSupervisor
                    ? "Supervisor access required (switch to Dana) to change robot settings"
                    : undefined
                }
                className="flex flex-col gap-1.5 px-3.5 py-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium leading-snug text-ink">
                      AI Autonomous Patrol
                    </p>
                    <p className="text-[11px] text-ink-3">
                      Obstacle avoidance sweep (&le;50% speed limit)
                    </p>
                  </div>
                  <LiquidSwitch
                    checked={Boolean(cfg?.auto_patrol)}
                    disabled={!online || busyAction}
                    locked={!isSupervisor}
                    tone="brand"
                    label="AI Autonomous Patrol and Obstacle Avoidance"
                    onCheckedChange={(checked) => {
                      if (!isSupervisor) return;
                      void postApi("/api/config", { auto_patrol: checked });
                    }}
                  />
                </div>
                {!isSupervisor && (
                  <p className="text-[11px] text-ink-3">
                    Supervisor access required (switch to Dana) to toggle autonomous drive or patrol.
                  </p>
                )}
              </div>

              <div className="flex items-start gap-2.5 px-3.5 py-2.5">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ember" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ember">
                      AEGIS-DRAG Passive Fire Blanket
                    </span>
                    <span className="rounded-full border border-ember/35 bg-ember-soft/60 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#ffb097]">
                      Zero Arm Motors
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-ink-2">
                    14&quot;&times;14&quot; passive yellow fire blanket — approaches at &ge;
                    {confThresholdPct}% fire confidence and stops at {targetStandoffFt} ft (
                    {targetStandoffCm.toFixed(2)} cm) camera-to-fire so the front yellow blanket covers the fire directly.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Safety Action Footer */}
          <div className="flex flex-col gap-2.5">
            {actionError && (
              <div
                role="alert"
                className="msg-in flex items-start justify-between gap-2 rounded-2xl border border-alert/45 bg-alert-soft px-3 py-2 text-[12.5px] text-[#ff9da0] backdrop-blur-md"
              >
                <span className="min-w-0 leading-snug">{actionError}</span>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => setActionError(null)}
                  className="shrink-0 rounded p-0.5 text-[#ff9da0]/85 hover:text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}

            {safety?.manual_stop ? (
              isSupervisor ? (
                <button
                  type="button"
                  disabled={!online || busyAction}
                  onClick={() => postApi("/api/clear_estop")}
                  className="ios-cta-primary h-12 w-full text-[14px] disabled:opacity-50"
                >
                  Clear E-STOP
                </button>
              ) : (
                <div className="rounded-2xl border border-estop/45 bg-alert-soft px-3.5 py-2.5 text-center text-[12.5px] font-medium text-ink">
                  E-STOP latched — ask a{" "}
                  <span className="font-semibold text-[#ff9da0]">Supervisor</span> (Dana) to clear E-STOP.
                </div>
              )
            ) : (
              <button
                type="button"
                onClick={() => void postApi("/api/estop")}
                className="estop-dome relative flex h-12 w-full items-center justify-center gap-2 rounded-full text-[14px] font-bold uppercase tracking-wider text-white"
              >
                <ThermalPulseRing active={Boolean(nav?.is_dangerous_fire)} tone="alert" />
                <OctagonX className="size-5" />
                <span>Emergency Stop (E-STOP)</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!online || busyAction || Boolean(safety?.manual_stop)}
                onClick={() => void postApi("/api/drive", { throttle: 0, steer: 0, duration_ms: 0 })}
                className="lg-pill press inline-flex h-10.5 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-semibold text-ink hover:border-brand/60 disabled:opacity-40"
              >
                <Pause className="size-4" /> Halt 4WD Wheels
              </button>

              <div className="lg-well flex h-10.5 items-center justify-center gap-1.5 rounded-full px-3 font-mono text-[11.5px] font-semibold">
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    !online
                      ? "bg-ink-3"
                      : safety?.manual_stop
                        ? "bg-alert"
                        : nav?.obstacle_blocking
                          ? "bg-warn"
                          : "bg-ok",
                  )}
                />
                <span className="truncate text-ink">
                  {!online
                    ? "Drive Standby"
                    : safety?.manual_stop
                      ? "E-STOP Latched"
                      : nav?.obstacle_blocking
                        ? "Obstacle Hold"
                        : "Path Clear"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Grid: Three.js 3D Digital Twin + Installed On-Chip Atharv Models */}
      <section className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <div
          data-pyro-reveal
          data-specular
          className="lg-panel flex flex-col gap-3.5 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
                3D PyroBot Digital Twin
              </h2>
              <LiquidSegmentedControl
                value={twinPreset}
                onValueChange={setTwinPreset}
                options={CAMERA_PRESET_OPTIONS}
                ariaLabel="3D Digital Twin camera preset"
                size="xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular">
              <LiquidGlassPill tone="neutral" size="xs">
                L <strong className="text-ink">{lPct > 0 ? `+${lPct}%` : `${lPct}%`}</strong>
              </LiquidGlassPill>
              <LiquidGlassPill tone="neutral" size="xs">
                R <strong className="text-ink">{rPct > 0 ? `+${rPct}%` : `${rPct}%`}</strong>
              </LiquidGlassPill>
              <LiquidGlassPill tone={safety?.stm32_bridge_connected ? "ok" : "neutral"} dot size="xs">
                4WD {safety?.stm32_bridge_connected ? "Live" : "Idle"}
              </LiquidGlassPill>
            </div>
          </div>

          <PyroBotTwin3D
            status={status}
            cameraPreset={twinPreset}
            className="h-[420px] overflow-hidden rounded-[16px] border border-white/[0.08]"
          />
        </div>

        <div
          data-pyro-reveal
          data-specular
          className="lg-panel flex flex-col gap-3.5 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
                Installed On-Chip Models
              </h2>
              <LiquidGlassPill tone="brand" size="xs" className="font-mono font-semibold">
                On UNO Q
              </LiquidGlassPill>
            </div>
            <button
              type="button"
              onClick={fetchStatus}
              className="lg-pill press inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium text-ink-2 hover:text-ink"
            >
              <RefreshCw className="size-3" /> Refresh
            </button>
          </div>

          <div className="lg-well divide-y divide-white/[0.08] overflow-hidden">
            {onChipModels.map((m) => {
              const isActive = m.activeFire || m.activeObstacle || m.activeVerifier;
              return (
                <div
                  key={m.name}
                  className={cn(
                    "flex items-center justify-between gap-3 px-3.5 py-3 text-[12.5px] transition-colors",
                    isActive ? "bg-brand/[0.05]" : "",
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-white/[0.10] bg-[#02070a]/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-2">
                        {m.roleLabel}
                      </span>
                      {m.imgsz != null && (
                        <span className="font-mono text-[10.5px] text-ink-3">{m.imgsz}px</span>
                      )}
                      {m.sizeMb != null && (
                        <span className="font-mono text-[10.5px] text-ink-3">{m.sizeMb} MB</span>
                      )}
                    </div>
                    <p className="mt-1 truncate font-mono text-[12.5px] font-semibold text-ink">
                      {m.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-2">
                      {online
                        ? isActive
                          ? "Running live on Qualcomm QRB2210"
                          : "Installed on UNO Q · Ready to swap"
                        : "Pre-loaded on Arduino UNO Q"}
                    </p>
                  </div>

                  {isActive ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-[11px] font-semibold text-on-brand shadow-[0_4px_14px_-4px_rgba(2,151,222,0.65)]">
                        <CheckCircle2 className="size-3" /> {online ? "Active" : "Installed"}
                      </span>
                      {online && !isGuest && (m.activeFire || m.activeObstacle) && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            postApi(
                              "/api/model",
                              m.activeFire ? { fire_model: "" } : { obstacle_model: "" },
                            )
                          }
                          aria-label={`Unload ${m.name}`}
                          className="lg-pill press rounded-full p-1.5 text-ink-2 hover:text-ink disabled:opacity-40"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  ) : m.role === "verifier" ? (
                    <span className="lg-pill shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-2">
                      Standby
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!online || busyAction || isGuest}
                      title={
                        isGuest
                          ? "Switch to Supervisor or Chef to change on-chip models"
                          : undefined
                      }
                      onClick={() =>
                        postApi(
                          "/api/model",
                          m.role === "obstacle"
                            ? { obstacle_model: m.name }
                            : { fire_model: m.name },
                        )
                      }
                      className="press shrink-0 rounded-full bg-brand px-3 py-1.5 text-[11.5px] font-semibold text-on-brand shadow-[0_4px_14px_-4px_rgba(2,151,222,0.55)] hover:opacity-90 disabled:opacity-40"
                    >
                      Activate
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="lg-well mt-auto px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-ink-2">
            {isGuest ? (
              <>
                Guest mode: live telemetry, joystick, E-STOP, Check Battery, and Zero Pose are active.
                Switch to <span className="text-ink">Dana (Supervisor)</span> or{" "}
                <span className="text-ink">Priya (Chef)</span> in the top bar to hot-swap or unload
                on-chip models.
              </>
            ) : (
              <>
                All 3 Atharv ONNX networks execute locally on Qualcomm QRB2210 with zero cloud
                round-trip. Select <span className="text-ink">Activate</span> on any installed model
                to hot-swap on-chip.
              </>
            )}
          </div>
        </div>
      </section>

      {/* Collapsible Neural Diagnostics Glass Drawer (auto-opens on hardware/model errors) */}
      <section
        data-pyro-reveal
        data-specular
        aria-label="Neural Diagnostics"
        className={cn(
          "lg-panel overflow-hidden",
          hasDiagError && "!border-warn/50",
        )}
      >
        <button
          type="button"
          onClick={() => setDiagUserOpen(!diagnosticsOpen)}
          aria-expanded={diagnosticsOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-white/[0.025]"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <Terminal
              className={cn(
                "size-4 shrink-0",
                hasDiagError ? "text-warn" : "text-[#38bdf8]",
              )}
            />
            <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-ink">
              Neural Diagnostics
            </h2>
            {hasDiagError ? (
              <LiquidGlassPill tone="warn" pulse size="xs" className="font-mono font-semibold">
                {diagErrorCount} {diagErrorCount === 1 ? "Hardware Fault" : "Hardware Faults"}
              </LiquidGlassPill>
            ) : (
              <LiquidGlassPill tone={online ? "ok" : "neutral"} dot size="xs" className="font-mono">
                {online ? "Nominal" : "Standby"}
              </LiquidGlassPill>
            )}
            <span className="font-mono text-[11px] text-ink-3 tabular">
              {eventLog.length} {eventLog.length === 1 ? "event" : "events"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {!diagnosticsOpen && (
              <span className="hidden max-w-[360px] truncate font-mono text-[11.5px] text-ink-3 md:inline">
                {modelError ||
                  stm32Error ||
                  (eventLog.length > 0
                    ? eventLog[eventLog.length - 1]?.message
                    : "Model runtime, STM32 bridge & event log")}
              </span>
            )}
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-ink-2 transition-transform duration-200",
                diagnosticsOpen && "rotate-180",
              )}
            />
          </div>
        </button>

        {diagnosticsOpen && (
          <div className="flex flex-col gap-3.5 border-t border-white/[0.08] p-4 sm:p-5">
            {/* Runtime & STM32 Fault Surface */}
            <div className="lg-well grid divide-y divide-white/[0.08] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <div className="px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">
                    ONNX Model Runtime (model_error)
                  </span>
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      modelError ? "bg-warn" : online ? "bg-ok" : "bg-ink-3",
                    )}
                  />
                </div>
                <p
                  className={cn(
                    "mt-1.5 font-mono text-[12px] leading-snug",
                    modelError ? "text-[#ffd194]" : "text-ink-2",
                  )}
                >
                  {modelError ?? (online ? "Healthy · No model runtime errors" : "Standby · No model errors reported")}
                </p>
              </div>

              <div className="px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">
                    STM32 4WD Bridge (stm32_last_error)
                  </span>
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      stm32Error
                        ? "bg-warn"
                        : safety?.stm32_bridge_connected
                          ? "bg-ok"
                          : "bg-ink-3",
                    )}
                  />
                </div>
                <p
                  className={cn(
                    "mt-1.5 font-mono text-[12px] leading-snug",
                    stm32Error ? "text-[#ffd194]" : "text-ink-2",
                  )}
                >
                  {stm32Error ??
                    (safety?.stm32_bridge_connected
                      ? "Connected · No STM32 bridge errors"
                      : "Standby · No STM32 bridge errors")}
                </p>
              </div>
            </div>

            {/* Hardware Event Log Stream */}
            <div className="lg-well overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">
                  Hardware Event Log
                </span>
                <span className="font-mono text-[10.5px] text-ink-3 tabular">
                  {eventLog.length} {eventLog.length === 1 ? "entry" : "entries"}
                </span>
              </div>

              {eventLog.length > 0 ? (
                <div className="max-h-56 divide-y divide-white/[0.06] overflow-y-auto font-mono text-[11.5px]">
                  {[...eventLog].reverse().map((ev, idx) => {
                    const lvl = (ev.level || "info").toLowerCase();
                    const isErr = lvl === "error" || lvl === "critical" || lvl === "alert";
                    const isWarn = lvl === "warn" || lvl === "warning";
                    return (
                      <div
                        key={`${ev.timestamp}-${idx}`}
                        className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 px-3.5 py-2"
                      >
                        <span className="shrink-0 text-[10.5px] text-ink-3 tabular">
                          {ev.timestamp}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider",
                            isErr
                              ? "bg-alert-soft text-[#ff9da0]"
                              : isWarn
                                ? "bg-warn-soft text-[#ffd194]"
                                : "bg-[#0297de]/15 text-[#7dd3fc]",
                          )}
                        >
                          {ev.level || "INFO"}
                        </span>
                        <span className="min-w-0 flex-1 break-words text-ink">
                          {ev.message}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="px-3.5 py-3 font-mono text-[11.5px] text-ink-3">
                  No hardware events logged yet — live events from the Arduino UNO Q stream here automatically.
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
