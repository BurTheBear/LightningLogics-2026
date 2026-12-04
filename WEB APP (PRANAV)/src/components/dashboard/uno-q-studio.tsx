"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import Lenis from "lenis";
import {
  Cpu,
  Upload,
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
import { cn } from "@/lib/utils";
import { discoverUnoQUrl, saveUnoQUrl, type UnoQSceneVerifier } from "@/lib/uno-q-live";

type Detection = {
  class_id: number;
  label: string;
  confidence: number;
  bbox_xyxy: [number, number, number, number];
  center_xy: [number, number];
  area_ratio: number;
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

const STORAGE_KEY = "pyro.unoq.url";
const DEFAULT_UNOQ_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_UNO_Q_URL) || "http://127.0.0.1:7000";

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "") || "http://127.0.0.1:7000";
}

export function UnoQStudio() {
  const [urlInput, setUrlInput] = useState(DEFAULT_UNOQ_URL);
  const [baseUrl, setBaseUrl] = useState(DEFAULT_UNOQ_URL);
  const [status, setStatus] = useState<UnoQStatus | null>(null);
  const [online, setOnline] = useState(false);
  const [hudMode, setHudMode] = useState<"optical" | "raw">("optical");
  const [streamNonce, setStreamNonce] = useState(0);
  const [uploadMsg, setUploadMsg] = useState<string>("");
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const twinMountRef = useRef<HTMLDivElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const statusRef = useRef<UnoQStatus | null>(null);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  // One-and-done auto-connect: restores saved URL or auto-discovers q.local:7000 / 127.0.0.1:7000 / tunnel
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const clean = normalizeBaseUrl(saved);
          if (!cancelled) {
            setUrlInput(clean);
            setBaseUrl(clean);
          }
        }
      } catch {
        // ignore storage errors
      }
      const found = await discoverUnoQUrl(1200);
      if (!cancelled && found) {
        setUrlInput(found);
        setBaseUrl(found);
      }
    })();
    return () => {
      cancelled = true;
    };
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

  // Poll live Arduino UNO Q /api/status
  const fetchStatus = useCallback(async () => {
    const ctrl = new AbortController();
    const tid = window.setTimeout(() => ctrl.abort(), 2000);
    try {
      const res = await fetch(`${baseUrl}/api/status`, { cache: "no-store", signal: ctrl.signal });
      window.clearTimeout(tid);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as UnoQStatus;
      setStatus(data);
      setOnline(true);
    } catch {
      window.clearTimeout(tid);
      setOnline(false);
    }
  }, [baseUrl]);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    const tick = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      await fetchStatus();
      inFlight = false;
    };
    tick();
    const id = window.setInterval(tick, 350);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [fetchStatus]);

  // Interactive Three.js 3D PyroBot 4WD Digital Twin synced with live UNO Q navigation
  useEffect(() => {
    const mount = twinMountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(mount.clientWidth || 420, mount.clientHeight || 320);
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, (mount.clientWidth || 420) / (mount.clientHeight || 320), 0.1, 40);
    camera.position.set(2.3, 1.9, 2.7);
    camera.lookAt(0, 0.25, -0.3);

    scene.add(new THREE.AmbientLight(0x88b8d8, 0.75));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x0297de, 2.8, 12);
    rimLight.position.set(-2.5, 2.2, 1.5);
    scene.add(rimLight);
    const fireLight = new THREE.PointLight(0xfc734d, 0.0, 10);
    fireLight.position.set(0, 0.7, -1.8);
    scene.add(fireLight);

    // Architectural grid floor + 32 cm optimal deploy ring
    const grid = new THREE.GridHelper(10, 20, 0x0297de, 0x102836);
    grid.position.y = 0;
    scene.add(grid);

    const ringGeo = new THREE.RingGeometry(0.95, 1.0, 48);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfc734d, side: THREE.DoubleSide, transparent: true, opacity: 0.45 });
    const deployRing = new THREE.Mesh(ringGeo, ringMat);
    deployRing.rotation.x = -Math.PI / 2;
    deployRing.position.set(0, 0.01, -1.0);
    scene.add(deployRing);

    // PyroBot 4WD car-style rover
    const rover = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x101c24, metalness: 0.65, roughness: 0.3 });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.2, 1.25), bodyMat);
    chassis.position.y = 0.26;
    rover.add(chassis);

    // Top Qualcomm Arduino UNO Q board
    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.06, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x006d77, metalness: 0.35, roughness: 0.45 }),
    );
    pcb.position.set(0, 0.39, 0.05);
    rover.add(pcb);

    // Electric-blue LED light bar
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x0297de, emissive: 0x0297de, emissiveIntensity: 1.5 });
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.05), ledMat);
    ledBar.position.set(0, 0.27, -0.63);
    rover.add(ledBar);

    // Front Logitech C925e camera module
    const camBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.1, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1a2630, metalness: 0.5, roughness: 0.35 }),
    );
    camBar.position.set(0, 0.43, -0.52);
    rover.add(camBar);

    // 4 spinning wheels
    const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.14, 24);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1b242b, roughness: 0.85, metalness: 0.15 });
    const leftWheels: THREE.Mesh[] = [];
    const rightWheels: THREE.Mesh[] = [];
    const wheelCoords: [number, number, number, boolean][] = [
      [-0.53, 0.18, -0.38, true],
      [-0.53, 0.18, 0.38, true],
      [0.53, 0.18, -0.38, false],
      [0.53, 0.18, 0.38, false],
    ];
    for (const [x, y, z, isLeft] of wheelCoords) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(x, y, z);
      rover.add(w);
      (isLeft ? leftWheels : rightWheels).push(w);
    }

    // Articulated single-servo 180-deg straight blanket arm
    const armPivot = new THREE.Group();
    armPivot.position.set(0, 0.42, -0.15);
    const armRod = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.06, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x9ab8c9, metalness: 0.8, roughness: 0.25 }),
    );
    armRod.position.set(0, 0, 0.42);
    armPivot.add(armRod);
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.03, 0.75),
      new THREE.MeshStandardMaterial({ color: 0xfc734d, emissive: 0x3b1207, roughness: 0.65 }),
    );
    blanket.position.set(0, 0.04, 0.72);
    armPivot.add(blanket);
    rover.add(armPivot);
    scene.add(rover);

    // 3D Fire Target Beacon + Floor Guidance Vector
    const fireBeacon = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 0.62, 16),
      new THREE.MeshStandardMaterial({ color: 0xfc734d, emissive: 0xfc734d, emissiveIntensity: 1.4, transparent: true, opacity: 0.9 }),
    );
    fireBeacon.position.set(0, 0.31, -1.6);
    fireBeacon.visible = false;
    scene.add(fireBeacon);

    const arrowDir = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0.06, -0.68), 0.9, 0x0297de, 0.22, 0.18);
    scene.add(arrowDir);

    let yaw = 0.55;
    let dragging = false;
    let lastX = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      yaw -= (e.clientX - lastX) * 0.008;
      lastX = e.clientX;
    };
    const onUp = () => {
      dragging = false;
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth || 420;
      const h = mount.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    let armDegSmooth = 0;
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const st = statusRef.current;
      const nav = st?.navigation;
      const safety = st?.safety;

      const lPct = nav?.motor_left_pct ?? 0;
      const rPct = nav?.motor_right_pct ?? 0;
      for (const w of leftWheels) w.rotation.x -= (lPct / 100) * dt * 8.0;
      for (const w of rightWheels) w.rotation.x -= (rPct / 100) * dt * 8.0;

      const targetArm = safety?.arm_angle_deg ?? 0;
      armDegSmooth += (targetArm - armDegSmooth) * Math.min(1, dt * 8);
      armPivot.rotation.x = THREE.MathUtils.degToRad(armDegSmooth);

      const hasFire = Boolean(nav?.is_dangerous_fire);
      fireBeacon.visible = hasFire;
      if (hasFire && nav) {
        const rad = THREE.MathUtils.degToRad(nav.bearing_deg || 0);
        const dist = Math.max(0.85, Math.min(2.8, (nav.standoff_cm ?? 70) / 35));
        fireBeacon.position.set(Math.sin(rad) * dist, 0.31 + Math.sin(clock.elapsedTime * 7) * 0.04, -Math.cos(rad) * dist);
        fireLight.position.set(fireBeacon.position.x, 0.8, fireBeacon.position.z);
        fireLight.intensity = 3.2 + Math.sin(clock.elapsedTime * 11) * 0.7;
        ledMat.color.setHex(0xfc734d);
        ledMat.emissive.setHex(0xfc734d);
        const dir = new THREE.Vector3(Math.sin(rad), 0, -Math.cos(rad)).normalize();
        arrowDir.setDirection(dir);
        arrowDir.setColor(new THREE.Color(0xfc734d));
        arrowDir.setLength(Math.min(1.6, dist - 0.35), 0.24, 0.18);
      } else {
        fireLight.intensity = 0;
        const colorHex = safety?.manual_stop ? 0xe5484d : 0x0297de;
        ledMat.color.setHex(colorHex);
        ledMat.emissive.setHex(colorHex);
        arrowDir.setDirection(new THREE.Vector3(0, 0, -1));
        arrowDir.setColor(new THREE.Color(colorHex));
        arrowDir.setLength(0.7, 0.2, 0.15);
      }

      if (!dragging) yaw += dt * 0.12;
      const radius = 3.3;
      camera.position.set(Math.sin(yaw) * radius, 1.85, Math.cos(yaw) * radius - 0.25);
      camera.lookAt(0, 0.28, -0.35);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      renderer.dispose();
    };
  }, []);

  // Crisp HiDPI optical detection overlay over the live UNO Q RGB webcam stream
  useEffect(() => {
    const canvas = hudCanvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 640;
    const h = canvas.clientHeight || 360;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (hudMode === "raw" || !status) return;

    const [srcW, srcH] = status.frame_size || [img.naturalWidth || 1280, img.naturalHeight || 720];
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

      const label = `${det.label.toUpperCase()} ${Math.round(det.confidence * 100)}%`;
      ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = "rgba(2, 7, 10, 0.85)";
      ctx.fillRect(bx, Math.max(offY, by - 20), tw, 18);
      ctx.fillStyle = stroke;
      ctx.fillText(label, bx + 6, Math.max(offY + 13, by - 7));
    };

    for (const ob of status.obstacle_detections || []) {
      drawBox(ob, ob.label === "person" ? "#F59E0B" : "#0297DE");
    }
    for (const fd of status.fire_detections || []) {
      drawBox(fd, fd.label === "dangerous_fire" ? "#FC734D" : fd.label === "safe_candle_or_flame" ? "#2ECC71" : "#94A3B8");
    }
  }, [status, hudMode]);

  async function postApi(path: string, payload?: Record<string, unknown>) {
    setBusyAction(true);
    try {
      await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload ?? {}),
      });
      await fetchStatus();
    } finally {
      setBusyAction(false);
    }
  }

  function handleConnect() {
    const clean = saveUnoQUrl(normalizeBaseUrl(urlInput));
    setUrlInput(clean);
    setBaseUrl(clean);
    setStreamNonce((n) => n + 1);
  }

  function handleUploadModel(file: File) {
    if (!file.name.toLowerCase().endsWith(".onnx")) {
      setUploadMsg("Please choose an .onnx model file (export .pt to .onnx or use pyrobot_unoq_bridge.py --load-model).");
      return;
    }
    setUploadMsg(`Uploading ${file.name} to Arduino UNO Q…`);
    setUploadPct(0);
    const form = new FormData();
    form.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${baseUrl}/api/models/upload?role=unified&activate=true`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) setUploadPct(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = () => {
      setUploadPct(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        setUploadMsg(`Loaded ${file.name} directly onto Arduino UNO Q!`);
        fetchStatus();
      } else {
        setUploadMsg(`Upload failed (HTTP ${xhr.status}). Check UNO Q connection.`);
      }
    };
    xhr.onerror = () => {
      setUploadPct(null);
      setUploadMsg("Could not reach Arduino UNO Q. Verify address and USB/Wi-Fi link.");
    };
    xhr.send(form);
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

  return (
    <div ref={scrollWrapRef} className="h-full overflow-y-auto bg-app">
      <div className="mx-auto flex max-w-[1380px] flex-col gap-5 p-5 md:p-6">
        {/* UNO Q Connection Header Bar */}
        <section className="unoq-reveal flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium",
                online ? "border-brand/50 bg-brand/15 text-ink" : "border-line bg-fill text-ink-2",
              )}
            >
              {online ? <Wifi className="size-3.5 text-brand" /> : <WifiOff className="size-3.5 text-ink-3" />}
              {online ? "Arduino UNO Q Online" : "UNO Q Offline"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-fill px-3 py-1 text-[12px] text-ink-2">
              <Camera className="size-3.5 text-brand" />
              {status?.camera_source || "Waiting for UNO Q USB camera"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-fill px-3 py-1 text-[12px] text-ink-2">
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
              className="h-9 rounded-lg bg-brand px-3.5 text-[12.5px] font-semibold text-on-brand hover:opacity-90"
            >
              Connect
            </button>
            <a
              href={`${baseUrl}/`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-fill px-3 text-[12.5px] font-medium text-ink hover:border-brand/60"
            >
              Full WebGL Studio <ExternalLink className="size-3.5" />
            </a>
          </div>
        </section>

        {/* Primary Grid: Live UNO Q RGB Camera + Robot Movement Guidance */}
        <section className="unoq-reveal grid gap-5 lg:grid-cols-[1.45fr_1fr]">
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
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
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={imgRef}
                    src={`${baseUrl}/api/stream.mjpg?n=${streamNonce}`}
                    alt="Live camera feed from Arduino UNO Q"
                    className="h-full w-full object-contain"
                  />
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
                      !status?.obstacle_model ? "bg-ink-3" : nav?.person_clear === false ? "bg-ember" : "bg-brand",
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
              "flex flex-col justify-between gap-4 rounded-2xl border bg-surface p-5",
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
                    Target: 32 cm · Blanket: {safety?.blanket_loaded ? "Loaded (0°)" : "Deployed (180°)"} · Person clear:{" "}
                    {nav?.person_clear === false ? "NO (HOLD)" : "YES"}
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
                  <span>Autonomous 180° fire-blanket deploy when centered (&ge;80%)</span>
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {safety?.manual_stop ? (
                <button
                  type="button"
                  disabled={!online || busyAction}
                  onClick={() => postApi("/api/clear_estop")}
                  className="h-11 w-full rounded-xl bg-brand font-semibold text-on-brand hover:opacity-90 disabled:opacity-50"
                >
                  Clear E-STOP
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!online || busyAction}
                  onClick={() => postApi("/api/estop")}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-estop text-[14px] font-bold uppercase tracking-wider text-white hover:opacity-95 disabled:opacity-50"
                >
                  <OctagonX className="size-5" /> Emergency Stop (E-STOP)
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!online || busyAction || Boolean(safety?.manual_stop) || !safety?.blanket_loaded}
                  onClick={() => postApi("/api/deploy_blanket")}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-ember text-[13px] font-semibold text-on-ink hover:opacity-90 disabled:opacity-40"
                >
                  <Flame className="size-4" /> Deploy 180° Blanket
                </button>
                <button
                  type="button"
                  disabled={!online || busyAction}
                  onClick={() => postApi("/api/reload_blanket")}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-fill text-[13px] font-medium text-ink hover:border-brand/60 disabled:opacity-40"
                >
                  <RotateCcw className="size-4" /> Reload (0°)
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Grid: Three.js 3D Digital Twin + On-Device Local AI Model Loader */}
        <section className="unoq-reveal grid gap-5 lg:grid-cols-[1.15fr_1fr]">
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink">3D PyroBot Digital Twin (Three.js)</h2>
              <span className="font-mono text-[11px] text-ink-2">Drag to orbit · Live wheel &amp; arm telemetry</span>
            </div>
            <div ref={twinMountRef} className="h-[320px] w-full overflow-hidden rounded-xl border border-line bg-[#02070a]" />
          </div>

          <div className="flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-ink">Local AI Model Loader (On Arduino UNO Q)</h2>
              <button
                type="button"
                onClick={fetchStatus}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-fill px-2.5 py-1 text-[11.5px] text-ink-2 hover:text-ink"
              >
                <RefreshCw className="size-3" /> Refresh
              </button>
            </div>

            <div className="space-y-1.5 rounded-xl border border-line bg-fill p-3 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-2">Fire Detector</span>
                <span className="truncate font-mono font-semibold text-ink">
                  {status?.fire_model ? `${status.fire_model.name} (${status.fire_model.imgsz}px)` : "Not loaded"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-2">Obstacle / Human Detector</span>
                <span className="truncate font-mono font-semibold text-ink">
                  {status?.obstacle_model ? `${status.obstacle_model.name} (${status.obstacle_model.imgsz}px)` : "Not loaded"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-2">v5 Scene Verifier</span>
                <span className="truncate font-mono font-semibold text-ink">
                  {verifierName
                    ? `${verifierName}${status?.verifier_model?.imgsz ? ` (${status.verifier_model.imgsz}px)` : ""}`
                    : "Not loaded"}
                </span>
              </div>
            </div>

            {/* Installed models on UNO Q */}
            {(status?.available_models?.length ?? 0) > 0 && (
              <div className="flex flex-col gap-2">
                {status!.available_models.map((m) => {
                  const isVerifierActive =
                    m.role === "verifier" &&
                    (Boolean(m.active) || (verifierName !== null && verifierName === m.name));
                  const isActive = m.active_fire || m.active_obstacle || isVerifierActive;
                  return (
                    <div key={m.name} className="flex items-center justify-between rounded-xl border border-line bg-fill px-3 py-2 text-[12.5px]">
                      <div className="min-w-0">
                        <p className="truncate font-mono font-semibold text-ink">{m.name}</p>
                        <p className="text-[11px] text-ink-2">
                          {m.role} · {m.size_mb} MB
                        </p>
                      </div>
                      {isActive ? (
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-semibold text-on-brand">
                            <CheckCircle2 className="size-3" /> Active
                          </span>
                          {(m.active_fire || m.active_obstacle) && (
                            <button
                              type="button"
                              onClick={() => postApi("/api/model", m.active_fire ? { fire_model: "" } : { obstacle_model: "" })}
                              aria-label={`Unload ${m.name}`}
                              className="rounded-lg border border-line bg-surface p-1 text-ink-2 hover:text-ink"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      ) : m.role === "verifier" ? (
                        <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-2">
                          Standby
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => postApi("/api/model", m.role === "obstacle" ? { obstacle_model: m.name } : { fire_model: m.name })}
                          className="rounded-lg bg-brand px-2.5 py-1 text-[11.5px] font-semibold text-on-brand hover:opacity-90"
                        >
                          Activate
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Drag-and-drop / Upload Atharv's .onnx model straight onto the Arduino UNO Q */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleUploadModel(file);
              }}
              className="flex flex-col gap-2.5 rounded-xl border border-dashed border-brand/50 bg-fill/70 p-4 text-center"
            >
              <Upload className="mx-auto size-5 text-brand" />
              <p className="text-[13px] font-semibold text-ink">Drop Atharv&apos;s Unified .onnx AI Model Here to Load onto UNO Q</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".onnx"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadModel(f);
                  }}
                />
                <button
                  type="button"
                  disabled={!online}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 rounded-lg bg-brand px-4 text-[12.5px] font-semibold text-on-brand hover:opacity-90 disabled:opacity-40"
                >
                  Choose Unified .onnx Model
                </button>
              </div>
              {uploadPct !== null && (
                <div className="h-1.5 overflow-hidden rounded-full bg-app">
                  <div
                    className="h-full w-full origin-left bg-brand transition-transform duration-150"
                    style={{ transform: `scaleX(${uploadPct / 100})` }}
                  />
                </div>
              )}
              {uploadMsg && <p className="font-mono text-[11.5px] text-ink-2">{uploadMsg}</p>}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
