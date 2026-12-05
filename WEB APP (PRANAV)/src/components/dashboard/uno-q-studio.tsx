"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import Lenis from "lenis";
import {
  Cpu,
  OctagonX,
  Flame,
  RotateCcw,
  RefreshCw,
  ExternalLink,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  WifiOff,
  Trash2,
} from "lucide-react";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import {
  discoverUnoQUrl,
  getDefaultUnoQUrl,
  getSavedUnoQUrl,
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

const PyroBotTwin3D = dynamic(
  () => import("@/components/dashboard/pyrobot-twin-3d").then((m) => m.PyroBotTwin3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#02070a] font-mono text-[12px] text-ink-2">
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
  inference_ms: { fire: number; obstacle: number; verifier?: number };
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
    auto_deploy_enabled: boolean;
    auto_patrol?: boolean;
  };
  safety: {
    manual_stop: boolean;
    blanket_loaded: boolean;
    deploying: boolean;
    arm_angle_deg: number;
    stm32_bridge_connected: boolean;
    stm32_last_error: string | null;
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
    person_clear: boolean;
    obstacle_blocking: boolean;
    ready_to_deploy: boolean;
    arm_angle_deg: number;
    is_dangerous_fire: boolean;
    confidence: number;
    timestamp: string;
  };
  event_log: { level: string; message: string; timestamp: string }[];
  timestamp: string;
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

const CAMERA_PRESET_OPTIONS: ReadonlyArray<{ id: TwinCameraPreset; label: string }> = [
  { id: "hero", label: "Hero" },
  { id: "chase", label: "Chase" },
  { id: "overhead", label: "Overhead" },
];

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "") || getDefaultUnoQUrl();
}

export function UnoQStudio() {
  const { user, isSupervisor } = useDemoUser();
  const isGuest = user.role === "Guest";
  const [urlInput, setUrlInput] = useState(() => getDefaultUnoQUrl());
  const [baseUrl, setBaseUrl] = useState(() => getDefaultUnoQUrl());
  const [status, setStatus] = useState<UnoQStatus | null>(null);
  const [online, setOnline] = useState(false);
  const [hudMode, setHudMode] = useState<"optical" | "raw">("optical");
  const [twinPreset, setTwinPreset] = useState<TwinCameraPreset>("hero");
  const [streamNonce, setStreamNonce] = useState(0);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmDeploy, setConfirmDeploy] = useState(false);
  const [batteryMsg, setBatteryMsg] = useState<string | null>(null);

  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseUrlRef = useRef(baseUrl);
  const lastDiscoverAtRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    baseUrlRef.current = baseUrl;
  }, [baseUrl]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sync with saved/?unoq= URL and any discovery completed by RobotProvider without duplicate mount discovery
  useEffect(() => {
    syncUnoQDefaultTunnelOnce();
    const syncSaved = () => {
      const saved = getSavedUnoQUrl();
      if (saved && saved !== baseUrlRef.current) {
        setUrlInput(saved);
        setBaseUrl(saved);
        setStreamNonce((n) => n + 1);
      }
    };
    queueMicrotask(syncSaved);
    return subscribeUnoQUrl(syncSaved);
  }, []);

  // Smooth Lenis scroll + GSAP entrance animations
  useEffect(() => {
    const wrapper = scrollWrapRef.current;
    if (!wrapper) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.from(".unoq-reveal", {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
    }, wrapper);

    let lenis: Lenis | null = null;
    let rafId = 0;
    try {
      lenis = new Lenis({
        wrapper,
        content: wrapper.firstElementChild as HTMLElement | undefined,
        smoothWheel: true,
        lerp: 0.12,
      });
      const tick = (t: number) => {
        lenis?.raf(t);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    } catch {
      // fallback to native scroll
    }

    return () => {
      ctx.revert();
      if (rafId) window.cancelAnimationFrame(rafId);
      lenis?.destroy();
    };
  }, []);

  // Poll live Arduino UNO Q /api/status (throttled auto-discovery on offline)
  const fetchStatus = useCallback(async () => {
    const targetUrl = baseUrl;
    const ctrl = new AbortController();
    const tid = window.setTimeout(() => ctrl.abort(), 3200);
    try {
      const res = await fetch(`${targetUrl}/api/status`, { cache: "no-store", signal: ctrl.signal });
      window.clearTimeout(tid);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as UnoQStatus;
      if (!mountedRef.current || baseUrlRef.current !== targetUrl) return;
      setStatus(data);
      setOnline(true);
    } catch {
      window.clearTimeout(tid);
      if (!mountedRef.current || baseUrlRef.current !== targetUrl) return;
      const now = Date.now();
      if (now - lastDiscoverAtRef.current >= 6000) {
        lastDiscoverAtRef.current = now;
        const found = await discoverUnoQUrl(3500);
        if (mountedRef.current && found && found !== baseUrlRef.current) {
          setBaseUrl(found);
          setUrlInput(found);
          setStreamNonce((n) => n + 1);
          return;
        }
      }
      if (mountedRef.current && baseUrlRef.current === targetUrl) {
        setOnline(false);
      }
    }
  }, [baseUrl]);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const tick = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        await fetchStatus();
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 450);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [fetchStatus]);

  // Crisp HiDPI optical detection overlay over the live UNO Q RGB webcam stream (updates on resize too)
  useEffect(() => {
    const canvas = hudCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const drawHud = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 360;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (!online || hudMode === "raw" || !status) return;

      const [srcW, srcH] = status?.frame_size ?? [1280, 720];
      const scale = Math.min(w / srcW, h / srcH);
      const dispW = srcW * scale;
      const dispH = srcH * scale;
      const offX = (w - dispW) / 2;
      const offY = (h - dispH) / 2;

      // Subtle center ±14% alignment corridor
      const cx = offX + dispW / 2;
      const band = dispW * 0.07;
      ctx.strokeStyle = "rgba(2, 151, 222, 0.35)";
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(cx - band, offY + 14);
      ctx.lineTo(cx - band, offY + dispH - 14);
      ctx.moveTo(cx + band, offY + 14);
      ctx.lineTo(cx + band, offY + dispH - 14);
      ctx.stroke();
      ctx.setLineDash([]);

      const drawBox = (det: Detection, stroke: string) => {
        const [x1, y1, x2, y2] = det.bbox_xyxy;
        const bx = offX + x1 * scale;
        const by = offY + y1 * scale;
        const bw = Math.max(8, (x2 - x1) * scale);
        const bh = Math.max(8, (y2 - y1) * scale);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);

        const distCm = det.distance_cm;
        const distLabel =
          typeof distCm === "number" && Number.isFinite(distCm)
            ? ` · ~${(det.distance_ft ?? distCm / 30.48).toFixed(1)} ft (${Math.round(distCm)} cm)`
            : "";
        const label = `${det.label.toUpperCase()} ${Math.round(det.confidence * 100)}%${distLabel}`;
        ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        const tw = ctx.measureText(label).width + 12;
        const maxLabelX = Math.max(offX, offX + dispW - tw);
        const labelX = Math.max(offX, Math.min(bx, maxLabelX));
        const labelY = Math.max(offY, by - 20);
        ctx.fillStyle = "rgba(2, 7, 10, 0.85)";
        ctx.fillRect(labelX, labelY, tw, 18);
        ctx.fillStyle = stroke;
        ctx.fillText(label, labelX + 6, labelY + 13);
      };

      for (const ob of status.obstacle_detections || []) {
        drawBox(ob, ob.label === "person" ? "#F59E0B" : "#0297DE");
      }
      for (const fd of status.fire_detections || []) {
        drawBox(fd, fd.label === "dangerous_fire" ? "#FC734D" : fd.label === "safe_candle_or_flame" ? "#2ECC71" : "#94A3B8");
      }
    };

    drawHud();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => drawHud());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [status, hudMode, online]);

  async function postApi(path: string, payload?: Record<string, unknown>) {
    setBusyAction(true);
    const ctrl = new AbortController();
    const tid = window.setTimeout(() => ctrl.abort(), 4000);
    try {
      await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload ?? {}),
        signal: ctrl.signal,
      });
      window.clearTimeout(tid);
      await fetchStatus();
    } catch {
      window.clearTimeout(tid);
    } finally {
      if (mountedRef.current) setBusyAction(false);
    }
  }

  function handleConnect() {
    const clean = saveUnoQUrl(normalizeBaseUrl(urlInput));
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
  const fireDets = status?.fire_detections ?? [];
  const obsDets = status?.obstacle_detections ?? [];
  const lPct = nav?.motor_left_pct ?? 0;
  const rPct = nav?.motor_right_pct ?? 0;
  const armDeg = Math.round(safety?.arm_angle_deg ?? nav?.arm_angle_deg ?? 0);

  // Merge live UNO Q on-chip models with the 3 pre-installed Atharv ONNX models
  const availableByName = new Map((status?.available_models ?? []).map((m) => [m.name, m]));
  const onChipModels: Array<{
    name: string;
    role: "fire" | "obstacle" | "verifier";
    roleLabel: string;
    sizeMb: number | null;
    imgsz: number | null;
    latencyMs: number | null;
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
      latencyMs:
        def.role === "fire" && activeFire
          ? (status?.inference_ms?.fire ?? null)
          : def.role === "obstacle" && activeObstacle
            ? (status?.inference_ms?.obstacle ?? null)
            : def.role === "verifier" && activeVerifier
              ? verifierMs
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
      latencyMs:
        m.active_fire
          ? (status?.inference_ms?.fire ?? null)
          : m.active_obstacle
            ? (status?.inference_ms?.obstacle ?? null)
            : null,
      activeFire: m.active_fire,
      activeObstacle: m.active_obstacle,
      activeVerifier: m.role === "verifier" && (Boolean(m.active) || verifierName === m.name),
    });
  }

  return (
    <div ref={scrollWrapRef} className="h-full overflow-y-auto bg-app">
      <div className="mx-auto flex max-w-[1380px] flex-col gap-5 p-5 md:p-6">
        {/* UNO Q Connection Header Bar — iOS FlameBackdrop + Liquid Glass pills */}
        <section className="unoq-reveal ios-flame-hero flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-white/[0.12] bg-surface p-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={cn(
                "ios-hero-badge",
                online ? "border-brand/55" : "border-white/[0.15]",
              )}
            >
              {online ? <Wifi className="size-3.5 text-brand" /> : <WifiOff className="size-3.5 text-ink-3" />}
              {online ? "Arduino UNO Q Online" : "UNO Q Offline"}
            </span>
            <span className="ios-hero-badge text-[12px] text-ink-2">
              <Camera className="size-3.5 text-brand" />
              {status?.camera_source || "Waiting for UNO Q USB camera"}
            </span>
            <span className="ios-hero-badge text-[12px] text-ink-2">
              <Cpu className="size-3.5 text-brand" />
              STM32 Bridge: {safety?.stm32_bridge_connected ? `Connected (arm ${safety.arm_angle_deg}°)` : "Standby"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleConnect()}
              aria-label="Arduino UNO Q URL"
              placeholder="http://127.0.0.1:7000"
              className="h-9 w-56 rounded-lg border border-line bg-fill px-3 font-mono text-[12px] text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="button"
              onClick={handleConnect}
              className="ios-cta-primary h-9 px-4 text-[12.5px]"
            >
              Connect
            </button>
            <a
              href={`${baseUrl}/`}
              target="_blank"
              rel="noreferrer"
              className="press obsidian-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium text-ink"
            >
              Full WebGL Studio <ExternalLink className="size-3.5" />
            </a>
          </div>
        </section>

        {/* Primary Grid: Live UNO Q RGB Camera + Robot Movement Guidance */}
        <section className="unoq-reveal grid gap-5 lg:grid-cols-[1.45fr_1fr]">
          <div className="flex flex-col gap-3 rounded-[22px] border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <h2 className="text-[15px] font-semibold text-ink">Arduino UNO Q Live Camera</h2>
                <div className="inline-flex rounded-full border border-line bg-fill p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setHudMode("optical")}
                    className={cn(
                      "rounded-full px-2.5 py-1 transition-colors",
                      hudMode === "optical" ? "bg-brand text-on-brand" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    Optical HUD
                  </button>
                  <button
                    type="button"
                    onClick={() => setHudMode("raw")}
                    className={cn(
                      "rounded-full px-2.5 py-1 transition-colors",
                      hudMode === "raw" ? "bg-brand text-on-brand" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    Clean Feed
                  </button>
                </div>
              </div>
              <span className="font-mono text-[12px] text-ink-2">
                {(status?.fps ?? 0).toFixed(1)} FPS ·{" "}
                {status?.fire_model || status?.obstacle_model || verifierName
                  ? [
                      status?.fire_model ? `Fire ${status.inference_ms.fire} ms` : null,
                      status?.obstacle_model ? `Obs ${status.inference_ms.obstacle} ms` : null,
                      verifierName && verifierMs != null ? `v5 ${verifierMs} ms` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "Awaiting AI models"}
              </span>
            </div>

            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black">
              {online ? (
                <>
                  <ZeroLagCamera baseUrl={baseUrl} streamNonce={streamNonce} objectFit="contain" />
                  <canvas ref={hudCanvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
                  {hudMode === "optical" && ver && (
                    <div className="pointer-events-none absolute bottom-3 left-3 max-w-[85%] rounded-lg border border-brand/60 bg-app/85 px-3 py-1.5 backdrop-blur-md">
                      <div className="font-mono text-[11px] font-bold text-ink">
                        ATHARV V5 VERIFIER: {ver.scene_class.toUpperCase()} · LEVEL {ver.fire_level.toUpperCase()} · DANGER {dangerPct}%
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                  <AlertTriangle className="size-7 text-ember" />
                  <p className="text-[14px] font-semibold text-ink">Auto-connecting to Arduino UNO Q ({baseUrl})…</p>
                  <p className="max-w-md text-[12.5px] text-ink-2">
                    Turn on the robot with the USB webcam plugged into the Arduino UNO Q — this page auto-connects to{" "}
                    <code className="font-mono text-ink">q.local:7000</code>, your saved tunnel, or USB automatically.
                  </p>
                </div>
              )}
            </div>

            {/* Active Atharv On-Chip Models */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-fill p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">Fire Detector</span>
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      !status?.fire_model ? "bg-ink-3" : nav?.is_dangerous_fire ? "bg-ember" : "bg-brand",
                    )}
                  />
                </div>
                <p className="mt-1 truncate font-mono text-[12.5px] font-semibold text-ink">
                  {status?.fire_model ? status.fire_model.name : "Not loaded"}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-ink-2">
                  {status?.fire_model
                    ? `${status.fire_model.imgsz}px · ${status.inference_ms.fire} ms`
                    : "Awaiting fire .onnx"}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-fill p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">Obstacle / Human</span>
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      !status?.obstacle_model ? "bg-ink-3" : nav?.obstacle_blocking ? "bg-ember" : "bg-brand",
                    )}
                  />
                </div>
                <p className="mt-1 truncate font-mono text-[12.5px] font-semibold text-ink">
                  {status?.obstacle_model ? status.obstacle_model.name : "Not loaded"}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-ink-2">
                  {status?.obstacle_model
                    ? `${status.obstacle_model.imgsz}px · ${status.inference_ms.obstacle} ms`
                    : "Awaiting obstacle .onnx"}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-fill p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">v5 Scene Verifier</span>
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      !verifierName ? "bg-ink-3" : (ver?.is_dangerous_prob ?? 0) >= 0.5 ? "bg-ember" : "bg-brand",
                    )}
                  />
                </div>
                <p className="mt-1 truncate font-mono text-[12.5px] font-semibold text-ink">
                  {verifierName || "Not loaded"}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-ink-2">
                  {verifierName
                    ? `${status?.verifier_model?.imgsz ?? "—"}px · ${verifierMs != null ? `${verifierMs} ms` : "standby"}`
                    : "Awaiting v5 verifier .onnx"}
                </p>
              </div>
            </div>

            {/* Live Atharv v5 Scene Verifier Telemetry */}
            <div className="rounded-xl border border-line bg-fill p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold uppercase tracking-wider text-ink-2">
                  Atharv v5 Scene Verifier Metrics
                </span>
                <span className="font-mono text-[11.5px] text-ink-2">
                  {ver ? `${ver.inference_ms} ms` : online ? "Awaiting frame" : "Offline"}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="rounded-lg border border-line bg-app px-2.5 py-2">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Scene Class</span>
                  <p className="mt-0.5 truncate font-mono text-[13px] font-semibold text-ink">
                    {ver ? ver.scene_class : "—"}
                  </p>
                </div>

                <div className="rounded-lg border border-line bg-app px-2.5 py-2">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Fire Level</span>
                  <p
                    className={cn(
                      "mt-0.5 truncate font-mono text-[13px] font-semibold uppercase",
                      ver && ver.is_dangerous_prob >= 0.5 ? "text-ember" : "text-brand",
                    )}
                  >
                    {ver ? ver.fire_level : "—"}
                  </p>
                </div>

                <div className="rounded-lg border border-line bg-app px-2.5 py-2">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Fire Present</span>
                  <p className="mt-0.5 font-mono text-[13px] font-bold text-ink">
                    {firePresentPct != null ? `${firePresentPct}%` : "—"}
                  </p>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill">
                    <div
                      className="h-full w-full origin-left bg-brand transition-transform duration-150"
                      style={{ transform: `scaleX(${ver ? Math.min(1, Math.max(0, ver.fire_present_prob)) : 0})` }}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-app px-2.5 py-2">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Dangerous Prob</span>
                  <p
                    className={cn(
                      "mt-0.5 font-mono text-[13px] font-bold",
                      ver && ver.is_dangerous_prob >= 0.5 ? "text-ember" : "text-ink",
                    )}
                  >
                    {dangerPct != null ? `${dangerPct}%` : "—"}
                  </p>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill">
                    <div
                      className={cn(
                        "h-full w-full origin-left transition-transform duration-150",
                        ver && ver.is_dangerous_prob >= 0.5 ? "bg-ember" : "bg-brand",
                      )}
                      style={{ transform: `scaleX(${ver ? Math.min(1, Math.max(0, ver.is_dangerous_prob)) : 0})` }}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-app px-2.5 py-2">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Inference</span>
                  <p className="mt-0.5 font-mono text-[13px] font-bold text-ink">
                    {ver ? `${ver.inference_ms} ms` : "—"}
                  </p>
                </div>
              </div>
            </div>

            {/* Live Fire & Obstacle Detection Tags */}
            <div className="flex flex-col gap-2 rounded-xl border border-line bg-fill p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-ink-2">Fire Tags:</span>
                {fireDets.length > 0 ? (
                  fireDets.map((fd, idx) => (
                    <span
                      key={`${fd.label}-${idx}`}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11.5px] font-semibold",
                        fd.label === "dangerous_fire"
                          ? "border-ember bg-ember-soft text-ember"
                          : fd.label === "safe_candle_or_flame"
                            ? "border-ok/40 bg-ok-soft text-ok"
                            : "border-warn/40 bg-warn-soft text-warn",
                      )}
                    >
                      {fd.label} {Math.round(fd.confidence * 100)}%
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center rounded-full border border-line bg-app px-2.5 py-0.5 font-mono text-[11.5px] text-ink-2">
                    No fire detections
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-ink-2">
                  Obstacle / Human Tags:
                </span>
                {obsDets.length > 0 ? (
                  obsDets.map((ob, idx) => (
                    <span
                      key={`${ob.label}-${idx}`}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11.5px] font-semibold",
                        ob.label === "person"
                          ? "border-warn/50 bg-warn-soft text-warn"
                          : "border-brand/50 bg-brand/15 text-ink",
                      )}
                    >
                      {ob.label} {Math.round(ob.confidence * 100)}%
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center rounded-full border border-line bg-app px-2.5 py-0.5 font-mono text-[11.5px] text-ink-2">
                    Path clear (no humans or obstacles)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Robot Movement Guidance & Safety Controls */}
          <div
            className={cn(
              "flex flex-col justify-between gap-4 rounded-[22px] border bg-surface p-5",
              safety?.manual_stop
                ? "border-estop"
                : nav?.is_dangerous_fire
                  ? "border-ember"
                  : "border-line",
            )}
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-ink">Where to Move PyroBot</h2>
                <span className="rounded-md border border-line bg-fill px-2.5 py-1 font-mono text-[11px] font-bold text-brand">
                  {nav?.action || "OFFLINE"}
                </span>
              </div>

              <div className="flex items-center gap-3.5 rounded-xl border border-line bg-fill p-3.5">
                <div className="grid size-14 shrink-0 place-items-center rounded-xl border border-line bg-app text-[28px] font-bold text-brand">
                  {nav?.arrow || "•"}
                </div>
                <div className="min-w-0">
                  <p className="text-[14.5px] font-semibold leading-snug text-ink">
                    {nav?.direction_text || "Connect to the Arduino UNO Q to receive live movement guidance."}
                  </p>
                  <p className="mt-1 font-mono text-[11.5px] text-ink-2">
                    Target: 1.0 ft (30.5 cm) · Blanket: {safety?.blanket_loaded ? "Loaded (0°)" : "Deployed (180°)"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-line bg-fill p-2.5">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Left Wheels</span>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">
                    {lPct > 0 ? `+${lPct}%` : `${lPct}%`}
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-app">
                    <div
                      className="h-full w-full origin-left bg-brand transition-transform duration-150"
                      style={{ transform: `scaleX(${Math.min(1, Math.abs(lPct) / 100)})` }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-fill p-2.5">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Right Wheels</span>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">
                    {rPct > 0 ? `+${rPct}%` : `${rPct}%`}
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-app">
                    <div
                      className="h-full w-full origin-left bg-brand transition-transform duration-150"
                      style={{ transform: `scaleX(${Math.min(1, Math.abs(rPct) / 100)})` }}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-fill p-2.5">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Standoff</span>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">
                    {nav?.standoff_cm != null ? `~${Math.round(nav.standoff_cm)} cm` : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-fill p-2.5">
                  <span className="text-[10.5px] uppercase tracking-wider text-ink-2">Bearing</span>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">
                    {nav?.bearing_deg ? `${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°` : "0°"}
                  </div>
                </div>
              </div>

              <AnalogJoystick
                baseUrl={baseUrl}
                online={online}
                locked={Boolean(safety?.manual_stop)}
                speedLimit={cfg?.speed_limit ?? 0.5}
                onSpeedChange={(lim) => void postApi("/api/config", { speed_limit: lim })}
              />

              {/* Battery Power Check + 3D Triangulation Zero Pose */}
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-fill p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">Battery Power</span>
                    <p className="truncate font-mono text-[11.5px] font-semibold text-ink">
                      {batteryMsg ??
                        (status?.battery?.measured && status.battery.percent != null
                          ? `${status.battery.percent}%${status.battery.voltage_v != null ? ` · ${status.battery.voltage_v.toFixed(2)}V` : ""}`
                          : status?.battery?.voltage_v != null
                            ? `USB ${status.battery.voltage_v.toFixed(2)}V · Wire A1 for pack %`
                            : "Tap Check Battery")}
                    </p>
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
                    className="shrink-0 rounded-lg border border-line bg-app px-2.5 py-1.5 text-[11.5px] font-semibold text-ink hover:bg-surface disabled:opacity-45"
                  >
                    Check Battery
                  </button>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 border-t border-line pt-2">
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">
                      3D Triangulation · {status?.triangulation?.external_camera?.connected ? "Dual Cam" : "Car Cam"}
                    </span>
                    <p className="truncate font-mono text-[11px] font-semibold text-ink">
                      {status?.triangulation?.robot_pose
                        ? `X:${status.triangulation.robot_pose.x_m.toFixed(2)}m Y:${status.triangulation.robot_pose.y_m.toFixed(2)}m · ${Math.round(status.triangulation.robot_pose.heading_deg)}° · ${status.triangulation.robot_pose.distance_traveled_m.toFixed(1)}m`
                        : "On-device odometry & dual-cam ready"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!online || busyAction}
                    onClick={() => postApi("/api/triangulation/reset_pose", { x_m: 0, y_m: 0, heading_deg: 0 })}
                    className="shrink-0 rounded-lg border border-line bg-app px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface disabled:opacity-45"
                  >
                    Zero Pose
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2 text-[13px] text-ink">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(cfg?.motors_armed)}
                    disabled={!online || busyAction}
                    onChange={(e) => postApi("/api/config", { motors_armed: e.target.checked })}
                  />
                  <span>Send autonomous drive commands to STM32 motors</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(cfg?.auto_deploy_enabled)}
                    disabled={!online || busyAction}
                    onChange={(e) => postApi("/api/config", { auto_deploy_enabled: e.target.checked })}
                  />
                  <span>Autonomous 180° fire-blanket deploy when centered (&ge;50%)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(cfg?.auto_patrol)}
                    disabled={!online || busyAction}
                    onChange={(e) => postApi("/api/config", { auto_patrol: e.target.checked })}
                  />
                  <span>AI Autonomous Patrol &amp; Obstacle Avoidance (&le;50% speed)</span>
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-2">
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
                  <div className="rounded-xl border border-estop/40 bg-alert-soft px-3.5 py-2.5 text-center text-[12.5px] font-medium text-ink">
                    E-STOP latched — ask a <span className="font-semibold text-alert">Supervisor</span> (Dana) to clear E-STOP.
                  </div>
                )
              ) : (
                <button
                  type="button"
                  disabled={!online || busyAction}
                  onClick={() => {
                    setConfirmDeploy(false);
                    void postApi("/api/estop");
                  }}
                  className="press flex h-12 w-full items-center justify-center gap-2 rounded-full bg-estop text-[14px] font-bold uppercase tracking-wider text-white shadow-[0_10px_28px_-10px_rgba(229,72,77,0.7)] hover:brightness-110 disabled:opacity-50"
                >
                  <OctagonX className="size-5" /> Emergency Stop (E-STOP)
                </button>
              )}
              {confirmDeploy && online && !safety?.manual_stop && !safety?.deploying && safety?.blanket_loaded ? (
                <div
                  role="alertdialog"
                  aria-label="Confirm fire blanket deployment"
                  className="msg-in rounded-2xl border border-ember/45 bg-ember-soft p-3.5"
                >
                  <p className="text-[14px] font-semibold text-ink">Deploy 180° fire blanket now?</p>
                  <p className="mt-0.5 text-[12.5px] text-ink-2">
                    Only for a small pan fire at ~1.0 ft (30.5 cm). Keep hands clear of the arm.
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeploy(false)}
                      className="press h-10 rounded-xl border border-line bg-surface text-[13px] font-medium text-ink hover:bg-fill"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => {
                        setConfirmDeploy(false);
                        void postApi("/api/deploy_blanket");
                      }}
                      className="ios-cta-flame h-10 text-[13px] disabled:opacity-40"
                    >
                      Yes, deploy
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!online || busyAction || Boolean(safety?.manual_stop) || Boolean(safety?.deploying) || !safety?.blanket_loaded}
                    onClick={() => setConfirmDeploy(true)}
                    className="ios-cta-flame inline-flex h-11 items-center justify-center gap-1.5 text-[13px] disabled:opacity-40"
                  >
                    <Flame className="size-4" /> Deploy 180° Blanket
                  </button>
                  <button
                    type="button"
                    disabled={!online || busyAction}
                    onClick={() => {
                      setConfirmDeploy(false);
                      void postApi("/api/reload_blanket");
                    }}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-fill text-[13px] font-medium text-ink hover:border-brand/60 disabled:opacity-40"
                  >
                    <RotateCcw className="size-4" /> Reload (0°)
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Bottom Grid: Three.js 3D Digital Twin + Installed On-Chip Atharv Models */}
        <section className="unoq-reveal grid gap-5 lg:grid-cols-[1.35fr_1fr]">
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[15px] font-semibold text-ink">3D PyroBot Digital Twin</h2>
                <div className="inline-flex rounded-full border border-line bg-fill p-0.5 text-[11px] font-semibold">
                  {CAMERA_PRESET_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTwinPreset(opt.id)}
                      className={cn(
                        "rounded-full px-2.5 py-1 transition-colors",
                        twinPreset === opt.id ? "bg-brand text-on-brand" : "text-ink-2 hover:text-ink",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded-full border border-line bg-fill px-2.5 py-0.5 text-ink-2">
                  L <strong className="text-ink">{lPct > 0 ? `+${lPct}%` : `${lPct}%`}</strong>
                </span>
                <span className="rounded-full border border-line bg-fill px-2.5 py-0.5 text-ink-2">
                  R <strong className="text-ink">{rPct > 0 ? `+${rPct}%` : `${rPct}%`}</strong>
                </span>
                <span className="rounded-full border border-line bg-fill px-2.5 py-0.5 text-ink-2">
                  Arm <strong className="text-brand">{armDeg}°</strong>
                </span>
              </div>
            </div>
            <PyroBotTwin3D status={status} cameraPreset={twinPreset} className="h-[420px]" />
          </div>

          <div className="flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold text-ink">Installed On-Chip Atharv Models</h2>
                <span className="rounded-full border border-brand/35 bg-brand/10 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-brand">
                  On UNO Q
                </span>
              </div>
              <button
                type="button"
                onClick={fetchStatus}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-fill px-2.5 py-1 text-[11.5px] text-ink-2 hover:text-ink"
              >
                <RefreshCw className="size-3" /> Refresh
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {onChipModels.map((m) => {
                const isActive = m.activeFire || m.activeObstacle || m.activeVerifier;
                return (
                  <div
                    key={m.name}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-[12.5px] transition-colors",
                      isActive ? "border-brand/40 bg-fill" : "border-line bg-fill/60",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-line bg-app px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-2">
                          {m.roleLabel}
                        </span>
                        {m.imgsz != null && (
                          <span className="font-mono text-[10.5px] text-ink-2">{m.imgsz}px</span>
                        )}
                        {m.latencyMs != null && (
                          <span className="font-mono text-[10.5px] text-brand">{m.latencyMs} ms</span>
                        )}
                      </div>
                      <p className="mt-1 truncate font-mono text-[12.5px] font-semibold text-ink">{m.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-ink-2">
                        {m.sizeMb != null ? `${m.sizeMb} MB · ` : ""}
                        {online
                          ? isActive
                            ? "Running live on Qualcomm QRB2210"
                            : "Installed on UNO Q · Ready to swap"
                          : "Pre-loaded on Arduino UNO Q"}
                      </p>
                    </div>

                    {isActive ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-[11px] font-semibold text-on-brand">
                          <CheckCircle2 className="size-3" /> {online ? "Active" : "Installed"}
                        </span>
                        {online && !isGuest && (m.activeFire || m.activeObstacle) && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              postApi("/api/model", m.activeFire ? { fire_model: "" } : { obstacle_model: "" })
                            }
                            aria-label={`Unload ${m.name}`}
                            className="rounded-lg border border-line bg-surface p-1.5 text-ink-2 hover:text-ink disabled:opacity-40"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    ) : m.role === "verifier" ? (
                      <span className="shrink-0 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-2">
                        Standby
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!online || busyAction || isGuest}
                        title={isGuest ? "Switch to Supervisor or Chef to change on-chip models" : undefined}
                        onClick={() =>
                          postApi(
                            "/api/model",
                            m.role === "obstacle" ? { obstacle_model: m.name } : { fire_model: m.name },
                          )
                        }
                        className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-[11.5px] font-semibold text-on-brand hover:opacity-90 disabled:opacity-40"
                      >
                        Activate
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-auto rounded-xl border border-line bg-fill/60 px-3.5 py-2.5 font-mono text-[11px] text-ink-2">
              {isGuest ? (
                <>
                  Guest mode: live telemetry, joystick, E-STOP, Check Battery, and Zero Pose are active. Switch to{" "}
                  <span className="text-ink">Dana (Supervisor)</span> or <span className="text-ink">Priya (Chef)</span>{" "}
                  in the top bar to hot-swap or unload on-chip models.
                </>
              ) : (
                <>
                  All 3 Atharv ONNX networks execute locally on the Arduino UNO Q with zero cloud round-trip. Click{" "}
                  <span className="text-ink">Activate</span> on any installed model to hot-swap on-chip.
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
