"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BatteryMedium,
  Compass,
  Cpu,
  Eye,
  Flame,
  MapPin,
  OctagonX,
  RefreshCw,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import {
  LiquidGlassPill,
  LiquidMetricNumber,
  LiquidSegmentedControl,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
import {
  GlassProgressBar,
  ThermalPulseRing,
  usePointerGlow,
  type MotionTone,
} from "@/components/dashboard/motion-primitives";
import type { PyroBotTwinStatus, TwinCameraPreset } from "@/components/dashboard/pyrobot-twin-3d";
import { PageHeader } from "@/components/dashboard/shell";
import { MyKitchenMap } from "@/components/my-kitchen-map";
import { useDataMode } from "@/lib/data-mode";
import { incidents as sampleIncidents, robot as sampleRobot } from "@/lib/demo-data";
import { useLiveIncidents } from "@/lib/live-events";
import { statusLabel, useRobot } from "@/lib/robot";
import {
  DEFAULT_FIRE_THRESHOLD_PCT,
  DEFAULT_TARGET_STANDOFF_CM,
  extractUltrasonicCm,
  fetchUnoQSnapshot,
  formatUnoQNavAction,
  getActiveUnoQModels,
  getSavedUnoQUrl,
  type UnoQLiveDetection,
  type UnoQLiveSnapshot,
} from "@/lib/uno-q-live";
import { cn } from "@/lib/utils";

const PyroBotTwin3D = dynamic(
  () => import("@/components/dashboard/pyrobot-twin-3d").then((m) => m.PyroBotTwin3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[300px] w-full items-center justify-center bg-app font-mono text-[12px] text-ink-2 lg:min-h-[360px]">
        Initializing 3D PyroBot Twin…
      </div>
    ),
  },
);

const TWIN_PRESET_OPTIONS: ReadonlyArray<LiquidSegmentOption<TwinCameraPreset>> = [
  { value: "hero", label: "Hero", tone: "brand" },
  { value: "chase", label: "Chase", tone: "brand" },
  { value: "overhead", label: "Top", tone: "brand" },
];

type LivePanelView = "telemetry" | "floor";

const LIVE_PANEL_OPTIONS: ReadonlyArray<LiquidSegmentOption<LivePanelView>> = [
  { value: "telemetry", label: "Telemetry", icon: <Cpu className="size-3" />, tone: "brand" },
  { value: "floor", label: "Kitchen Floor", icon: <MapPin className="size-3" />, tone: "brand" },
];

const SAMPLE_TWIN_STATUS: PyroBotTwinStatus = {
  safety: {
    manual_stop: false,
    stm32_bridge_connected: true,
    blanket_mode: "aegis_drag_passive",
  },
  navigation: {
    action: "PATROL READY",
    motor_left_pct: 0,
    motor_right_pct: 0,
    bearing_deg: 0,
    standoff_cm: null,
    person_clear: true,
    ready_to_deploy: false,
    is_dangerous_fire: false,
  },
  obstacle_detections: [],
};

function formatClock(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

function isSmokeDetection(det: UnoQLiveDetection): boolean {
  return /smoke/i.test(det.label);
}

function isHumanDetection(det: UnoQLiveDetection): boolean {
  return /person|human|people|chef|worker/i.test(det.label);
}

type ActivityItem = {
  id: string;
  time: string;
  zone: string;
  title: string;
  detail: string;
  tone: "alert" | "warn" | "ok" | "neutral";
  sortMs: number;
};

type HeroTone = "ok" | "warn" | "alert" | "neutral";

type HeroVital = {
  label: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  tone?: HeroTone;
  barPct?: number;
  barTone?: MotionTone;
};

export default function OverviewPage() {
  const { dataMode, setDataMode } = useDataMode();
  const isSample = dataMode === "sample";
  const robot = useRobot();
  const liveIncidents = useLiveIncidents();
  const [snap, setSnap] = useState<UnoQLiveSnapshot | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [unoqUrl, setUnoqUrl] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
  const [twinPreset, setTwinPreset] = useState<TwinCameraPreset>("hero");
  const [livePanelView, setLivePanelView] = useState<LivePanelView>("telemetry");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pollNow = useCallback(async () => {
    setRefreshing(true);
    const data = await fetchUnoQSnapshot(3200);
    if (!mountedRef.current) return;
    setSnap(data);
    setUnoqUrl(getSavedUnoQUrl());
    setCheckedOnce(true);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (isSample) return;
    let active = true;
    let inFlight = false;
    const tick = async () => {
      if (!active || inFlight || (typeof document !== "undefined" && document.hidden)) return;
      inFlight = true;
      let data: UnoQLiveSnapshot | null = null;
      try {
        data = await fetchUnoQSnapshot(3200);
      } finally {
        inFlight = false;
      }
      if (!active) return;
      setSnap(data);
      setUnoqUrl(getSavedUnoQUrl());
      setCheckedOnce(true);
    };
    const onVisibility = () => {
      if (!document.hidden) void tick();
    };
    void tick();
    const id = window.setInterval(() => void tick(), 1500);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isSample]);

  const liveTwinStatus = useMemo<PyroBotTwinStatus | null>(() => {
    if (snap) return snap;
    if (!robot.roverConnected) return null;
    const action = robot.manualStop
      ? "ESTOP_HALT"
      : robot.telemetry.navAction
        ? robot.telemetry.navAction.toUpperCase()
        : robot.telemetry.fireActive
          ? "FIRE_STANDOFF_HOLD"
          : "PATROL_CLEAR";
    return {
      frame_size: robot.frameSize ?? undefined,
      safety: {
        manual_stop: robot.manualStop,
        stm32_bridge_connected: true,
        blanket_mode: "aegis_drag_passive",
      },
      navigation: {
        action,
        motor_left_pct: robot.telemetry.motorLeftPct ?? 0,
        motor_right_pct: robot.telemetry.motorRightPct ?? 0,
        bearing_deg: robot.telemetry.bearingDeg ?? 0,
        standoff_cm: robot.standoffCm,
        is_dangerous_fire: robot.telemetry.fireActive,
      },
      obstacle_detections: robot.obstacleDetections,
    };
  }, [
    snap,
    robot.roverConnected,
    robot.frameSize,
    robot.manualStop,
    robot.telemetry.navAction,
    robot.telemetry.fireActive,
    robot.telemetry.motorLeftPct,
    robot.telemetry.motorRightPct,
    robot.telemetry.bearingDeg,
    robot.standoffCm,
    robot.obstacleDetections,
  ]);

  const sampleRecent = [...liveIncidents, ...sampleIncidents].filter((i) => i.day === "Today");

  const online = snap !== null;
  const models = snap ? getActiveUnoQModels(snap) : null;
  const nav = snap?.navigation ?? null;
  const safety = snap?.safety ?? null;
  const config = snap?.config ?? null;
  const verifier = snap?.scene_verifier ?? null;

  const targetStandoffCm =
    typeof nav?.target_standoff_cm === "number" && Number.isFinite(nav.target_standoff_cm)
      ? nav.target_standoff_cm
      : robot.telemetry.targetStandoffCm ?? DEFAULT_TARGET_STANDOFF_CM;
  const targetStandoffFt = (targetStandoffCm / 30.48).toFixed(2);
  const confThresholdPct =
    typeof config?.conf_threshold === "number" && Number.isFinite(config.conf_threshold)
      ? Math.round(config.conf_threshold * 100)
      : robot.telemetry.confThresholdPct ?? DEFAULT_FIRE_THRESHOLD_PCT;
  const ultrasonicCm = extractUltrasonicCm(snap) ?? robot.telemetry.ultrasonicCm;
  const navActionLabel = nav?.action
    ? formatUnoQNavAction(nav.action, targetStandoffCm)
    : robot.telemetry.navAction
      ? formatUnoQNavAction(robot.telemetry.navAction, targetStandoffCm)
      : "Idle";
  const standoffReached = Boolean(
    nav?.standoff_locked ||
      nav?.ready_to_deploy ||
      nav?.action === "FIRE_STANDOFF_HOLD" ||
      nav?.action === "DRAG_BLANKET_READY" ||
      nav?.action === "STOP_AND_DEPLOY_BLANKET",
  );

  const fireOnly = snap ? snap.fire_detections.filter((d) => !isSmokeDetection(d)) : [];
  const smokeOnly = snap ? snap.fire_detections.filter((d) => isSmokeDetection(d)) : [];
  const humansOnly = snap ? snap.obstacle_detections.filter((d) => isHumanDetection(d)) : [];
  const obstaclesOnly = snap ? snap.obstacle_detections.filter((d) => !isHumanDetection(d)) : [];

  const headerPill: { tone: HeroTone; text: string } = !checkedOnce
    ? { tone: "neutral", text: "Connecting to Arduino UNO Q…" }
    : !online
      ? robot.roverConnected
        ? {
            tone: robot.manualStop || robot.telemetry.fireActive ? "alert" : "ok",
            text: statusLabel(robot.telemetry.status, robot.manualStop),
          }
        : { tone: "neutral", text: "Arduino UNO Q Offline" }
      : safety?.manual_stop
        ? { tone: "alert", text: "E-STOP latched" }
        : nav?.is_dangerous_fire
          ? { tone: "alert", text: `${navActionLabel} · ${Math.round(nav.confidence * 100)}% fire` }
          : nav && nav.obstacle_blocking
            ? { tone: "warn", text: `${navActionLabel} · Obstacle watch` }
            : { tone: "ok", text: `Arduino UNO Q Online · ${navActionLabel}` };

  const unoqActivityItems: ActivityItem[] = (snap?.event_log ?? [])
    .map((ev, idx): ActivityItem => {
      const parsed = Date.parse(ev.timestamp);
      const lvl = (ev.level || "").toLowerCase();
      const tone: ActivityItem["tone"] =
        lvl === "ok" || lvl === "clear" || lvl === "success" || lvl === "resolved" || /\bcleared?\b/i.test(ev.message)
          ? "ok"
          : lvl === "error" || lvl === "alert" || lvl === "critical" || /fire|e-?stop/i.test(ev.message)
            ? "alert"
            : lvl === "warn" || lvl === "warning" || /smoke|obstacle|person/i.test(ev.message)
              ? "warn"
              : "neutral";
      return {
        id: `unoq-${ev.timestamp}-${idx}`,
        time: formatClock(ev.timestamp),
        zone: snap?.config.zone || "Arduino UNO Q",
        title: ev.message,
        detail: `${snap?.board || "Qualcomm Arduino UNO Q"} · ${(ev.level || "info").toUpperCase()}`,
        tone,
        sortMs: Number.isNaN(parsed) ? idx : parsed,
      };
    })
    .sort((a, b) => b.sortMs - a.sortMs);

  const activityItems: ActivityItem[] = unoqActivityItems.slice(0, 8);

  const blanketStatusText =
    online || robot.roverConnected
      ? "AEGIS-DRAG Passive (Ready · 0 arm motors)"
      : "Offline";

  const estopText = safety
    ? safety.manual_stop
      ? "Latched (4WD motors locked)"
      : "Clear"
    : robot.roverConnected
      ? robot.manualStop
        ? "Latched"
        : "Clear"
      : "Offline";

  const liveBatteryPct =
    snap?.battery?.measured && snap.battery.percent != null
      ? snap.battery.percent
      : robot.telemetry.batteryPct;

  const isEstop = Boolean(safety?.manual_stop || (!online && robot.roverConnected && robot.manualStop));
  const isFire = Boolean(
    nav?.is_dangerous_fire || fireOnly.length > 0 || (!online && robot.roverConnected && robot.telemetry.fireActive),
  );
  const isWatch = Boolean(
    smokeOnly.length > 0 || humansOnly.length > 0 || nav?.obstacle_blocking || nav?.ready_to_deploy,
  );
  const totalLiveDetections = fireOnly.length + smokeOnly.length + humansOnly.length + obstaclesOnly.length;

  const targetStandoffFtNum = Number(targetStandoffFt);

  const heroProps = isSample
    ? {
        tone: "warn" as HeroTone,
        badge: `Sample mode · ${sampleRobot.name} ${sampleRobot.state.toLowerCase()}`,
        headline: "Sample preview",
        statusLine: `${sampleRobot.model} · Center aisle · AEGIS-DRAG passive sled · 6 zones monitored`,
        summary: `${sampleRobot.model} is patrolling the center aisle with its AEGIS-DRAG passive floor-dragging fire blanket (zero arm motors) and six kitchen zones monitored.`,
        twinStatus: SAMPLE_TWIN_STATUS,
        twinActionLabel: "PATROL READY",
        vitals: [
          {
            label: "Battery",
            value: <LiquidMetricNumber value={sampleRobot.battery} suffix="%" />,
            sub: "Center aisle · ready",
            icon: BatteryMedium,
            tone: "ok" as HeroTone,
            barPct: sampleRobot.battery,
            barTone: "brand" as MotionTone,
          },
          {
            label: "Fire blanket",
            value: "AEGIS-DRAG",
            sub: (
              <>
                <LiquidMetricNumber value={targetStandoffFtNum} decimals={2} suffix=" ft" /> stop · 0 arm motors
              </>
            ),
            icon: ShieldCheck,
            tone: "ok" as HeroTone,
          },
          {
            label: "Detections",
            value: <LiquidMetricNumber value={sampleRecent.length} suffix=" today" />,
            sub: "1 watch · Grill",
            icon: Eye,
            tone: "warn" as HeroTone,
          },
        ] satisfies HeroVital[],
      }
    : {
        tone: (isEstop || isFire
          ? "alert"
          : isWatch
            ? "warn"
            : online || robot.roverConnected
              ? "ok"
              : "neutral") as HeroTone,
        badge: headerPill.text,
        headline: isEstop
          ? "E-STOP latched"
          : isFire
            ? "Fire detected"
            : online || robot.roverConnected
              ? "Kitchen clear"
              : !checkedOnce
                ? "Connecting"
                : "UNO Q offline",
        statusLine: isEstop
          ? "4WD motors hardware-locked · Clear E-STOP to resume autonomous patrol"
          : isFire
            ? `${snap?.config.zone || "Kitchen"} · ${navActionLabel} · ${targetStandoffFt} ft (${targetStandoffCm.toFixed(1)} cm) stop target`
            : online
              ? `${snap.config.zone || "Arduino UNO Q"} · ${models?.activeCount ?? 0} active models · Fire gate ≥${confThresholdPct}% · ${targetStandoffFt} ft stop`
              : robot.roverConnected
                ? `Relay linked · ${statusLabel(robot.telemetry.status, robot.manualStop)} · AEGIS-DRAG passive ready`
                : !checkedOnce
                  ? "Polling Qualcomm Arduino UNO Q · 1.5 s telemetry cadence"
                  : `Live mode · Waiting for Qualcomm Arduino UNO Q${unoqUrl ? ` (${unoqUrl})` : ""}`,
        summary: isEstop
          ? "All 4WD drive motors are hardware-locked until a supervisor clears E-STOP."
          : isFire
            ? nav?.direction_text ||
              `Thermal hazard detected (≥${confThresholdPct}%) — autonomous ${targetStandoffFt} ft (${targetStandoffCm.toFixed(1)} cm) camera-to-fire stop so front yellow fire blanket covers the fire directly.`
            : online
              ? nav?.direction_text ||
                `Live vision streaming from ${snap.config.zone || "Arduino UNO Q"} (${confThresholdPct}% fire threshold · ${targetStandoffFt} ft / ${targetStandoffCm.toFixed(1)} cm stop target) with ${models?.activeCount ?? 0} active on-chip models.`
              : robot.roverConnected
                ? "Rover telemetry relay active — monitoring AEGIS-DRAG passive fire blanket and 4WD safety interlocks."
                : !checkedOnce
                  ? "Connecting to Qualcomm Arduino UNO Q for live vision, navigation, and safety telemetry."
                  : "Awaiting Qualcomm Arduino UNO Q link. No simulated metrics are shown in Live mode.",
        twinStatus: liveTwinStatus,
        twinActionLabel: isEstop
          ? "E-STOP HALT"
          : online && nav?.action
            ? navActionLabel
            : robot.roverConnected
              ? statusLabel(robot.telemetry.status, robot.manualStop).toUpperCase()
              : "STANDBY",
        vitals: [
          liveBatteryPct !== null
            ? {
                label: "Battery",
                value: <LiquidMetricNumber value={Math.round(liveBatteryPct)} suffix="%" />,
                sub:
                  snap?.battery?.voltage_v != null ? (
                    <>
                      <LiquidMetricNumber value={snap.battery.voltage_v} decimals={2} suffix=" V" /> ·{" "}
                      {snap.battery.status || "Live"}
                    </>
                  ) : (
                    "Live telemetry"
                  ),
                icon: BatteryMedium,
                tone: (snap?.battery?.low_battery ? "alert" : "ok") as HeroTone,
                barPct: Math.max(0, Math.min(100, liveBatteryPct)),
                barTone: (snap?.battery?.low_battery ? "alert" : "brand") as MotionTone,
              }
            : {
                label: "Power",
                value: online ? (
                  snap.battery?.voltage_v != null ? (
                    <LiquidMetricNumber value={snap.battery.voltage_v} decimals={1} suffix=" V" />
                  ) : (
                    '2"×3" USB-C'
                  )
                ) : (
                  "Offline"
                ),
                sub: online
                  ? safety?.stm32_bridge_connected
                    ? "STM32 4WD bridge linked"
                    : "Bridge idle"
                  : "Awaiting board",
                icon: BatteryMedium,
                tone: "neutral" as HeroTone,
              },
          online && nav?.standoff_cm != null
            ? {
                label: "Standoff · Blanket",
                value: <LiquidMetricNumber value={nav.standoff_cm / 30.48} decimals={2} suffix=" ft" />,
                sub: (
                  <>
                    AEGIS-DRAG · <LiquidMetricNumber value={Math.round(nav.standoff_cm)} suffix=" cm" /> · 0 arm motors
                  </>
                ),
                icon: ShieldCheck,
                tone: (standoffReached ? "warn" : "ok") as HeroTone,
              }
            : {
                label: "Fire blanket",
                value: "AEGIS-DRAG",
                sub: (
                  <>
                    <LiquidMetricNumber value={targetStandoffFtNum} decimals={2} suffix=" ft" /> stop · 0 arm motors
                  </>
                ),
                icon: ShieldCheck,
                tone: (online || robot.roverConnected ? "ok" : "neutral") as HeroTone,
              },
          online
            ? {
                label: "Vision · FPS",
                value: <LiquidMetricNumber value={snap.fps ?? 0} decimals={1} suffix=" FPS" />,
                sub: (
                  <>
                    {totalLiveDetections > 0 ? (
                      <>
                        <LiquidMetricNumber value={totalLiveDetections} /> active
                      </>
                    ) : (
                      "Clear"
                    )}{" "}
                    · <LiquidMetricNumber value={snap.frame_count} prefix="#" />
                  </>
                ),
                icon: Eye,
                tone: (isFire ? "alert" : totalLiveDetections > 0 ? "warn" : "ok") as HeroTone,
              }
            : {
                label: "Detection",
                value: robot.roverConnected ? (robot.telemetry.fireActive ? "Fire active" : "Clear") : "Offline",
                sub:
                  robot.roverConnected && robot.camera.fps != null ? (
                    <LiquidMetricNumber value={robot.camera.fps} decimals={1} suffix=" FPS relay" />
                  ) : (
                    "No camera stream"
                  ),
                icon: Eye,
                tone: (robot.roverConnected && robot.telemetry.fireActive ? "alert" : "neutral") as HeroTone,
              },
        ] satisfies HeroVital[],
      };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Overview">
        {isSample ? (
          <>
            <button
              type="button"
              onClick={() => setDataMode("live")}
              className="lg-pill press rounded-full px-3.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink"
            >
              Switch to Live
            </button>
            <LiquidGlassPill tone="warn" dot>
              Sample mode · {sampleRobot.name} is {sampleRobot.state.toLowerCase()}
            </LiquidGlassPill>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void pollNow()}
              disabled={refreshing}
              className="lg-pill press inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink disabled:opacity-50"
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              Refresh
            </button>
            <LiquidGlassPill tone={headerPill.tone} dot pulse={online || isFire || isEstop}>
              {headerPill.text}
            </LiquidGlassPill>
          </>
        )}
      </PageHeader>

      <LenisPanel revealKey={isSample ? "sample" : "live"}>
        <div className="mx-auto flex max-w-[1260px] flex-col gap-6 p-5 sm:p-6">
          <OverviewHeroStage
            tone={heroProps.tone}
            badge={heroProps.badge}
            headline={heroProps.headline}
            statusLine={heroProps.statusLine}
            summary={heroProps.summary}
            vitals={heroProps.vitals}
            twinStatus={heroProps.twinStatus}
            twinActionLabel={heroProps.twinActionLabel}
            twinPreset={twinPreset}
            onSelectPreset={setTwinPreset}
          />

          {isSample ? (
            <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
              <section
                aria-labelledby="floor"
                data-pyro-reveal
                data-specular
                className="lg-panel p-5 sm:p-6 xl:row-span-2 xl:self-start"
              >
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h2 id="floor" className="text-[18px] font-bold tracking-[-0.02em] text-ink">
                    Kitchen floor
                  </h2>
                  <LiquidGlassPill tone="warn" dot size="xs">
                    Sample data
                  </LiquidGlassPill>
                </div>
                <MyKitchenMap />
              </section>

              <section
                aria-labelledby="robot"
                data-pyro-reveal
                data-specular
                className="lg-panel self-start p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id="robot" className="text-[18px] font-bold tracking-[-0.02em] text-ink">
                    {sampleRobot.model}
                  </h2>
                  <LiquidGlassPill tone="warn" size="xs">
                    Sample
                  </LiquidGlassPill>
                </div>
                <p className="mt-1 text-[13.5px] text-ink-2">
                  Last seen {sampleRobot.lastSeen} in the center aisle
                </p>
                <dl className="mt-4 divide-y divide-white/[0.08] text-[13.5px]">
                  <div className="py-3">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="flex items-center gap-2.5 text-ink-2">
                        <BatteryMedium className="size-4 text-ink-3" /> Battery
                      </dt>
                      <dd className="tabular font-semibold text-ink">
                        <LiquidMetricNumber value={sampleRobot.battery} suffix="%" />
                      </dd>
                    </div>
                    <GlassProgressBar
                      progress={sampleRobot.battery}
                      tone="brand"
                      label="PyroBot P1 battery"
                      className="mt-2.5 h-1.5"
                    />
                  </div>
                  <StatusRow icon={ShieldCheck} label="Fire blanket" value={sampleRobot.blanket} />
                  <StatusRow icon={MapPin} label="Position" value="Center aisle" />
                </dl>
              </section>

              <section
                aria-labelledby="tonight"
                data-pyro-reveal
                data-specular
                className="lg-panel p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h2 id="tonight" className="text-[18px] font-bold tracking-[-0.02em] text-ink">
                      Tonight
                    </h2>
                    <LiquidGlassPill tone="warn" size="xs">
                      Sample
                    </LiquidGlassPill>
                  </div>
                  <Link
                    href="/dashboard/incidents"
                    className="lg-pill press inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink"
                  >
                    All incidents <ArrowRight className="size-3.5" />
                  </Link>
                </div>
                <ol className="mt-4 space-y-1 border-l border-white/[0.12] pl-5">
                  {sampleRecent.map((i) => (
                    <li key={i.id} className="relative">
                      <TimelineNode tone={i.kind === "Fire" ? "alert" : i.kind === "Smoke" ? "warn" : "neutral"} />
                      <div className="rounded-[14px] px-3 py-2.5 transition-colors duration-200 hover:bg-white/[0.045]">
                        <p className="tabular text-[12px] text-ink-3">
                          {i.time} · {i.zone}
                        </p>
                        <p className="mt-0.5 text-[14px] font-medium text-ink">
                          {i.kind}: {i.action}
                        </p>
                        <p className="mt-0.5 text-[13px] text-ink-2">Checked by {i.confirmedBy}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
              {/* Primary live telemetry + Kitchen Floor switcher */}
              <section
                aria-labelledby="live-vision"
                data-pyro-reveal
                data-specular
                className="lg-panel p-5 sm:p-6 xl:row-span-2 xl:self-start"
              >
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 place-items-center rounded-[12px] border border-brand/30 bg-brand/[0.14] text-brand">
                      {livePanelView === "telemetry" ? <Cpu className="size-4" /> : <MapPin className="size-4" />}
                    </span>
                    <h2 id="live-vision" className="text-[18px] font-bold tracking-[-0.02em] text-ink">
                      {livePanelView === "telemetry" ? "Live Arduino UNO Q Telemetry" : "Kitchen floor"}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <LiquidSegmentedControl
                      value={livePanelView}
                      onValueChange={setLivePanelView}
                      options={LIVE_PANEL_OPTIONS}
                      ariaLabel="Live panel view"
                      size="xs"
                    />
                    <Link
                      href="/dashboard/uno-q"
                      className="lg-pill press inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink"
                    >
                      UNO Q AI Studio <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </div>

                {livePanelView === "floor" ? (
                  <div>
                    <MyKitchenMap />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4 text-[12.5px]">
                      <div className="flex items-center gap-2 text-ink-2">
                        <span
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            isEstop || isFire
                              ? "bg-alert"
                              : isWatch
                                ? "bg-warn"
                                : online || robot.roverConnected
                                  ? "bg-ok"
                                  : "bg-ink-3",
                          )}
                        />
                        <span>
                          {online
                            ? `${snap.config.zone || "Arduino UNO Q"} · ${navActionLabel}`
                            : robot.roverConnected
                              ? `Rover relay active · ${statusLabel(robot.telemetry.status, robot.manualStop)}`
                              : "Arduino UNO Q Offline · Floor map reference"}
                        </span>
                      </div>
                      <span className="tabular font-mono text-[12px] text-ink-3">
                        {online ? (
                          <>
                            <LiquidMetricNumber value={snap.fps ?? 0} decimals={1} suffix=" FPS" /> ·{" "}
                            <LiquidMetricNumber value={targetStandoffFtNum} decimals={2} suffix=" ft" /> stop target
                          </>
                        ) : (
                          `Fire gate ≥${confThresholdPct}% · ${targetStandoffFt} ft (${targetStandoffCm.toFixed(1)} cm)`
                        )}
                      </span>
                    </div>
                  </div>
                ) : !online ? (
                  <div className="lg-well border-dashed p-5 sm:p-6">
                    <div className="flex items-start gap-3.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.10] bg-white/[0.05] text-ink-3">
                        <WifiOff className="size-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15.5px] font-semibold text-ink">
                          {checkedOnce ? "Arduino UNO Q Offline" : "Checking Arduino UNO Q connection…"}
                        </p>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
                          No simulated metrics are displayed. Live fire, smoke, human, obstacle, navigation, and Atharv model telemetry appear here automatically once your Qualcomm Arduino UNO Q responds.
                        </p>
                        {unoqUrl && (
                          <p className="mt-2.5 font-mono text-[12px] text-ink-3">
                            Target endpoint: {unoqUrl}/api/status
                          </p>
                        )}
                        <div className="mt-4 flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            onClick={() => void pollNow()}
                            disabled={refreshing}
                            className="press inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[13px] font-semibold text-on-brand shadow-[0_6px_20px_-6px_rgba(2,151,222,0.7)] disabled:opacity-50"
                          >
                            <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
                            Retry connection
                          </button>
                          <Link
                            href="/dashboard/uno-q"
                            className="lg-pill press inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium text-ink hover:text-white"
                          >
                            Configure UNO Q URL <ArrowRight className="size-3.5" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Movement & Navigation */}
                    <div
                      className={cn(
                        "lg-well p-4 sm:p-5",
                        (safety?.manual_stop || nav?.is_dangerous_fire) && "border-alert/40 bg-alert-soft/45",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Compass className="size-4 text-brand" />
                          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                            Movement & navigation
                          </h3>
                        </div>
                        <LiquidGlassPill
                          size="xs"
                          dot
                          pulse={Boolean(safety?.manual_stop || nav?.is_dangerous_fire)}
                          tone={
                            safety?.manual_stop || nav?.is_dangerous_fire
                              ? "alert"
                              : standoffReached || nav?.obstacle_blocking
                                ? "warn"
                                : "ok"
                          }
                        >
                          {nav?.arrow ? `${nav.arrow} ` : ""}
                          {navActionLabel}
                        </LiquidGlassPill>
                      </div>
                      <p className="mt-2 text-[14px] leading-relaxed text-ink">
                        {nav?.direction_text || "Awaiting navigation guidance from board."}
                      </p>
                      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/[0.08] pt-3.5 text-[12.5px] sm:grid-cols-4">
                        <div>
                          <p className="text-ink-3">Motors (L / R)</p>
                          <p className="tabular mt-0.5 font-semibold text-ink">
                            {nav ? (
                              <>
                                L{" "}
                                <LiquidMetricNumber
                                  value={
                                    nav.motor_left_pct > 0
                                      ? `+${nav.motor_left_pct}%`
                                      : `${nav.motor_left_pct}%`
                                  }
                                />{" "}
                                · R{" "}
                                <LiquidMetricNumber
                                  value={
                                    nav.motor_right_pct > 0
                                      ? `+${nav.motor_right_pct}%`
                                      : `${nav.motor_right_pct}%`
                                  }
                                />
                              </>
                            ) : (
                              "—"
                            )}
                          </p>
                        </div>
                        <div className="sm:border-l sm:border-white/[0.08] sm:pl-4">
                          <p className="text-ink-3">Bearing{ultrasonicCm != null ? " · US" : ""}</p>
                          <p className="tabular mt-0.5 font-semibold text-ink">
                            {nav ? (
                              <LiquidMetricNumber
                                value={nav.bearing_deg > 0 ? `+${nav.bearing_deg}°` : `${nav.bearing_deg}°`}
                              />
                            ) : (
                              "—"
                            )}
                            {ultrasonicCm != null && (
                              <>
                                {" · "}
                                <LiquidMetricNumber value={Math.round(ultrasonicCm)} suffix=" cm" />
                              </>
                            )}
                          </p>
                        </div>
                        <div className="sm:border-l sm:border-white/[0.08] sm:pl-4">
                          <p className="text-ink-3">
                            Standoff ({targetStandoffFt} ft / {targetStandoffCm.toFixed(1)} cm)
                          </p>
                          <p className="tabular mt-0.5 font-semibold text-ink">
                            {nav?.standoff_cm != null ? (
                              <>
                                <LiquidMetricNumber
                                  value={nav.standoff_cm / 30.48}
                                  decimals={2}
                                  prefix="~"
                                  suffix=" ft"
                                />{" "}
                                (<LiquidMetricNumber value={Math.round(nav.standoff_cm)} suffix=" cm" />)
                              </>
                            ) : (
                              "—"
                            )}
                          </p>
                        </div>
                        <div className="sm:border-l sm:border-white/[0.08] sm:pl-4">
                          <p className="text-ink-3">Fire gate (&ge;{confThresholdPct}%)</p>
                          <p className="mt-0.5 font-semibold text-ink">
                            {standoffReached
                              ? `Stopped ${targetStandoffFt} ft`
                              : nav?.obstacle_blocking
                                ? "Obstacle ahead"
                                : nav?.is_dangerous_fire
                                  ? navActionLabel
                                  : `Armed ≥${confThresholdPct}%`}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Live Detections Grid */}
                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-ink">
                          <Eye className="size-4 text-ink-2" /> Live detections
                        </h3>
                        <span className="tabular font-mono text-[12px] text-ink-3">
                          Frame <LiquidMetricNumber value={snap.frame_count} prefix="#" /> ·{" "}
                          <LiquidMetricNumber value={snap.fps ?? 0} decimals={1} suffix=" FPS" />
                        </span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <DetectionCard
                          icon={Flame}
                          title="Fire"
                          detections={fireOnly}
                          emptyText="No fire detected"
                          alertTone="alert"
                        />
                        <DetectionCard
                          icon={AlertTriangle}
                          title="Smoke"
                          detections={smokeOnly}
                          emptyText="No smoke detected"
                          alertTone="warn"
                        />
                        <DetectionCard
                          icon={Users}
                          title="Humans (awareness)"
                          detections={humansOnly}
                          emptyText="No humans in frame"
                          alertTone="warn"
                        />
                        <DetectionCard
                          icon={Activity}
                          title="Obstacles"
                          detections={obstaclesOnly}
                          emptyText={nav?.obstacle_blocking ? "Obstacle blocking path" : "Path clear of obstacles"}
                          alertTone="warn"
                        />
                      </div>
                    </div>

                    {/* Scene Verifier (if active) */}
                    {verifier && (
                      <div className="lg-well p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                            Scene verifier ·{" "}
                            <span className="font-mono text-[12.5px] font-normal text-ink-2">
                              {verifier.model}
                            </span>
                          </h3>
                          <LiquidGlassPill
                            size="xs"
                            dot
                            tone={
                              verifier.is_dangerous_prob >= 0.2
                                ? "alert"
                                : verifier.fire_present_prob >= 0.2
                                  ? "warn"
                                  : "ok"
                            }
                          >
                            {verifier.scene_class} ({verifier.fire_level})
                          </LiquidGlassPill>
                        </div>
                        <div className="mt-3.5 grid grid-cols-3 divide-x divide-white/[0.08] border-t border-white/[0.08] pt-3.5 text-[12.5px]">
                          <div className="pr-3">
                            <span className="text-ink-3">Fire prob</span>
                            <p className="tabular mt-0.5 font-semibold text-ink">
                              <LiquidMetricNumber value={Math.round(verifier.fire_present_prob * 100)} suffix="%" />
                            </p>
                            <GlassProgressBar
                              progress={verifier.fire_present_prob * 100}
                              tone={verifier.fire_present_prob >= 0.2 ? "ember" : "ok"}
                              label="Fire probability"
                              className="mt-2 h-1"
                            />
                          </div>
                          <div className="px-3">
                            <span className="text-ink-3">Danger prob</span>
                            <p className="tabular mt-0.5 font-semibold text-ink">
                              <LiquidMetricNumber value={Math.round(verifier.is_dangerous_prob * 100)} suffix="%" />
                            </p>
                            <GlassProgressBar
                              progress={verifier.is_dangerous_prob * 100}
                              tone={verifier.is_dangerous_prob >= 0.2 ? "alert" : "ok"}
                              label="Danger probability"
                              className="mt-2 h-1"
                            />
                          </div>
                          <div className="pl-3">
                            <span className="text-ink-3">Inference</span>
                            <p className="tabular mt-0.5 font-semibold text-ink">
                              <LiquidMetricNumber value={verifier.inference_ms} suffix=" ms" />
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Active Atharv Models */}
                    <div className="border-t border-white/[0.08] pt-5">
                      <h3 className="mb-2 flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-ink">
                        <Cpu className="size-4 text-ink-2" /> Active Atharv AI models
                      </h3>
                      <div className="divide-y divide-white/[0.08] text-[13.5px]">
                        <ModelRow
                          role="Fire / Smoke"
                          model={snap.fire_model}
                          latencyMs={snap.inference_ms?.fire ?? 0}
                        />
                        <ModelRow
                          role="Human / Obstacle"
                          model={snap.obstacle_model ?? null}
                          latencyMs={snap.inference_ms?.obstacle ?? 0}
                        />
                        {(snap.verifier_model || verifier) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <div>
                              <span className="text-[12px] font-medium text-ink-3">Scene verifier</span>
                              <p className="font-mono text-[13px] font-medium text-ink">
                                {snap.verifier_model?.name ?? verifier?.model}
                              </p>
                            </div>
                            <span className="tabular font-mono text-[12px] text-ink-2">
                              <LiquidMetricNumber
                                value={snap.inference_ms?.verifier ?? verifier?.inference_ms ?? 0}
                                suffix=" ms"
                              />
                              {snap.verifier_model ? ` · ${snap.verifier_model.imgsz}px` : ""}
                            </span>
                          </div>
                        )}
                      </div>
                      <p className="tabular mt-2.5 font-mono text-[11.5px] text-ink-3">
                        Camera source: {snap.camera_source || "Unknown"}
                        {snap.frame_size ? ` · ${snap.frame_size[0]}×${snap.frame_size[1]}` : ""}
                      </p>
                    </div>
                  </div>
                )}
              </section>

              {/* Hardware & Safety State */}
              <section
                aria-labelledby="robot-board"
                data-pyro-reveal
                data-specular
                className="lg-panel self-start p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="robot-board" className="text-[18px] font-bold tracking-[-0.02em] text-ink">
                      {snap?.board || "Qualcomm Arduino UNO Q"}
                    </h2>
                    <p className="tabular mt-1 text-[13px] text-ink-2">
                      {online
                        ? `Zone: ${snap.config.zone || "Unassigned"} · Updated ${formatClock(snap.timestamp)}`
                        : checkedOnce
                          ? "Arduino UNO Q Offline"
                          : "Checking hardware status…"}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full",
                      online ? "lg-tint-ok text-ok" : "lg-pill text-ink-3",
                    )}
                  >
                    {online ? <Wifi className="size-4" /> : <WifiOff className="size-4" />}
                  </span>
                </div>

                <dl className="mt-4 divide-y divide-white/[0.08] text-[13.5px]">
                  <StatusRow
                    icon={OctagonX}
                    label="E-STOP"
                    value={estopText}
                    highlight={safety?.manual_stop || robot.manualStop ? "alert" : undefined}
                  />
                  <StatusRow icon={ShieldCheck} label="Fire blanket" value={blanketStatusText} />
                  <StatusRow
                    icon={Compass}
                    label="Movement"
                    value={
                      online && nav ? (
                        <>
                          {navActionLabel} ·{" "}
                          <LiquidMetricNumber
                            value={nav.bearing_deg > 0 ? `+${nav.bearing_deg}°` : `${nav.bearing_deg}°`}
                          />{" "}
                          · L <LiquidMetricNumber value={nav.motor_left_pct} suffix="%" /> / R{" "}
                          <LiquidMetricNumber value={nav.motor_right_pct} suffix="%" />
                        </>
                      ) : (
                        "Offline"
                      )
                    }
                  />
                  <StatusRow
                    icon={Flame}
                    label="Fire lock / Stop"
                    value={
                      online
                        ? `≥${confThresholdPct}% · ${targetStandoffFt} ft (${targetStandoffCm.toFixed(1)} cm)`
                        : `≥${DEFAULT_FIRE_THRESHOLD_PCT}% · ${targetStandoffFt} ft (${targetStandoffCm.toFixed(1)} cm)`
                    }
                  />
                  <StatusRow
                    icon={Cpu}
                    label="Atharv models"
                    value={
                      online && models ? (
                        <LiquidMetricNumber value={models.activeCount} suffix=" active" />
                      ) : (
                        "Offline"
                      )
                    }
                  />
                  <StatusRow
                    icon={Activity}
                    label="STM32 bridge"
                    value={
                      safety
                        ? safety.stm32_bridge_connected
                          ? "Connected"
                          : safety.stm32_last_error
                            ? `Disconnected (${safety.stm32_last_error})`
                            : "Disconnected"
                        : "Offline"
                    }
                  />
                  {online && config && (
                    <StatusRow
                      icon={ShieldCheck}
                      label="4WD Drive / Patrol"
                      value={`${config.motors_armed ? "Armed" : "Disarmed"} · ${config.auto_patrol ? "Auto patrol" : "Manual"}`}
                    />
                  )}
                  {liveBatteryPct !== null && (
                    <div className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        <dt className="flex items-center gap-2.5 text-ink-2">
                          <BatteryMedium className="size-4 text-ink-3" /> Battery
                        </dt>
                        <dd className="tabular font-semibold text-ink">
                          {snap?.battery?.voltage_v != null ? (
                            <>
                              <LiquidMetricNumber value={snap.battery.voltage_v} decimals={2} suffix=" V" /> ·{" "}
                              <LiquidMetricNumber value={Math.round(liveBatteryPct)} suffix="%" />
                            </>
                          ) : (
                            <LiquidMetricNumber value={Math.round(liveBatteryPct)} suffix="%" />
                          )}
                        </dd>
                      </div>
                      <GlassProgressBar
                        progress={liveBatteryPct}
                        tone={snap?.battery?.low_battery ? "alert" : "brand"}
                        label="Hardware battery"
                        className="mt-2 h-1.5"
                      />
                    </div>
                  )}
                </dl>
              </section>

              {/* Real Live Incidents & UNO Q Event Log */}
              <section
                aria-labelledby="live-incidents"
                data-pyro-reveal
                data-specular
                className="lg-panel p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id="live-incidents" className="text-[18px] font-bold tracking-[-0.02em] text-ink">
                    Live incidents
                  </h2>
                  <Link
                    href="/dashboard/incidents"
                    className="lg-pill press inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink"
                  >
                    All incidents <ArrowRight className="size-3.5" />
                  </Link>
                </div>

                {activityItems.length === 0 ? (
                  <p className="lg-well mt-4 border-dashed p-4 text-[13.5px] text-ink-2">
                    {online
                      ? "No real incidents or board events recorded yet."
                      : "Arduino UNO Q Offline — no real incidents recorded yet."}
                  </p>
                ) : (
                  <ol className="mt-4 space-y-1 border-l border-white/[0.12] pl-5">
                    {activityItems.map((item) => (
                      <li key={item.id} className="relative">
                        <TimelineNode tone={item.tone} />
                        <div className="rounded-[14px] px-3 py-2.5 transition-colors duration-200 hover:bg-white/[0.045]">
                          <p className="tabular text-[12px] text-ink-3">
                            {item.time} · {item.zone}
                          </p>
                          <p className="mt-0.5 text-[14px] font-medium text-ink">{item.title}</p>
                          <p className="mt-0.5 text-[12.5px] text-ink-2">{item.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          )}
        </div>
      </LenisPanel>
    </div>
  );
}

function OverviewHeroStage({
  tone,
  badge,
  headline,
  statusLine,
  summary,
  vitals,
  twinStatus,
  twinActionLabel,
  twinPreset,
  onSelectPreset,
}: {
  tone: HeroTone;
  badge: string;
  headline: string;
  statusLine: string;
  summary: string;
  vitals: HeroVital[];
  twinStatus: PyroBotTwinStatus | null;
  twinActionLabel: string;
  twinPreset: TwinCameraPreset;
  onSelectPreset: (preset: TwinCameraPreset) => void;
}) {
  const { ref: heroGlowRef, handlers: heroGlowHandlers } = usePointerGlow<HTMLElement>(true);

  const dotClass =
    tone === "alert"
      ? "bg-alert shadow-[0_0_10px_rgba(229,72,77,0.85)]"
      : tone === "warn"
        ? "bg-warn shadow-[0_0_10px_rgba(255,180,94,0.75)]"
        : tone === "ok"
          ? "bg-ok shadow-[0_0_10px_rgba(61,190,139,0.75)]"
          : "bg-ink-3";

  return (
    <section
      ref={heroGlowRef}
      {...heroGlowHandlers}
      aria-labelledby="overview-hero-title"
      data-pyro-reveal
      className={cn(
        "apple-glass-hero relative rounded-[28px]",
        tone === "alert" &&
          "border-alert/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.20),0_32px_72px_-26px_rgba(229,72,77,0.38)]",
      )}
    >
      {/* FlameBackdrop-inspired atmospheric lighting + Blender Cycles studio render with obsidian contrast vignette */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/renders/pyro-studio-hero.png"
          alt=""
          aria-hidden="true"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallback) {
              img.dataset.fallback = "1";
              img.src = "/media/pyro-studio-hero.png";
            }
          }}
          className="h-full w-full scale-[1.03] object-cover object-left opacity-[0.20] saturate-[1.08] mix-blend-lighten lg:w-[62%]"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              tone === "alert"
                ? "radial-gradient(64% 84% at 16% 0%, rgba(229, 72, 77, 0.30) 0%, rgba(110, 20, 8, 0.22) 44%, transparent 76%), radial-gradient(56% 72% at 84% 12%, rgba(252, 115, 77, 0.16) 0%, transparent 66%), linear-gradient(92deg, rgba(2, 7, 10, 0.80) 0%, rgba(2, 7, 10, 0.64) 48%, rgba(2, 7, 10, 0.94) 80%)"
                : "radial-gradient(66% 86% at 16% 0%, rgba(252, 115, 77, 0.24) 0%, rgba(255, 180, 94, 0.12) 32%, rgba(110, 20, 8, 0.14) 54%, transparent 78%), radial-gradient(60% 82% at 82% 8%, rgba(2, 151, 222, 0.20) 0%, transparent 68%), linear-gradient(92deg, rgba(2, 7, 10, 0.78) 0%, rgba(2, 7, 10, 0.62) 48%, rgba(2, 7, 10, 0.94) 80%)",
          }}
        />
        <div
          className="absolute inset-0 rounded-[inherit]"
          style={{
            background:
              "radial-gradient(520px circle at var(--lx, 50%) var(--ly, 50%), rgba(255, 255, 255, 0.085), transparent 58%)",
            opacity: "var(--lo, 0)",
          }}
        />
        <span className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
      </div>

      <div className="relative z-10 grid items-stretch gap-6 p-4 sm:p-6 lg:grid-cols-[1.06fr_1.14fr] lg:gap-8 lg:p-7">
        {/* Left Keynote column */}
        <div className="flex min-w-0 flex-col justify-between gap-6">
          <div className="min-w-0">
            <span className="ios-hero-badge lg-chromatic relative">
              <ThermalPulseRing active={tone === "alert"} tone="alert" />
              <span
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  dotClass,
                  (tone === "ok" || tone === "alert") && "lg-live-pulse",
                )}
              />
              <span>{badge}</span>
            </span>

            <h2
              id="overview-hero-title"
              className="ios-hero-title mt-4 break-words text-[26px] sm:text-[40px] lg:text-[46px]"
            >
              {headline}
            </h2>

            <StatusLine
              tone={tone}
              text={statusLine}
              pulse={tone === "alert"}
              className="mt-3"
            />

            <p className="mt-2 max-w-[48ch] text-[14px] leading-relaxed text-ink-2">
              {summary}
            </p>
          </div>

          <div className="lg-well grid grid-cols-1 divide-y divide-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {vitals.map((v) => {
              const Icon = v.icon;
              const valueToneClass =
                v.tone === "alert"
                  ? "text-alert"
                  : v.tone === "warn"
                    ? "text-warn"
                    : v.tone === "ok"
                      ? "text-ok"
                      : "text-ink";
              return (
                <div key={v.label} className="flex min-w-0 flex-col justify-between px-4 py-3.5">
                  <div className="flex items-center justify-between gap-1.5 text-[11.5px] font-medium text-ink-2">
                    <span className="truncate">{v.label}</span>
                    <Icon className="size-3.5 shrink-0 text-ink-3" />
                  </div>
                  <p
                    className={cn(
                      "tabular mt-1.5 text-[20px] font-bold tracking-[-0.025em]",
                      valueToneClass,
                    )}
                  >
                    {v.value}
                  </p>
                  {v.barPct !== undefined && (
                    <GlassProgressBar
                      progress={v.barPct}
                      tone={v.barTone ?? "brand"}
                      label={v.label}
                      className="mt-2 h-1.5"
                    />
                  )}
                  <p className="tabular mt-1.5 truncate text-[11.5px] text-ink-3">{v.sub}</p>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard/robot"
              className="ios-cta-primary lg-specular-sweep press inline-flex items-center gap-2 px-5 py-2.5 text-[13.5px]"
            >
              Robot control <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/dashboard/uno-q"
              className="lg-pill press inline-flex items-center gap-2 rounded-full px-4.5 py-2.5 text-[13.5px] font-medium text-ink hover:text-white"
            >
              <Cpu className="size-4 text-brand" />
              UNO Q Studio
            </Link>
          </div>
        </div>

        {/* Right concentric 3D Digital Twin stage */}
        <div className="relative min-h-[300px] overflow-hidden rounded-[20px] border border-white/[0.12] bg-app shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_22px_48px_-24px_rgba(0,0,0,0.92)] lg:min-h-[360px]">
          <PyroBotTwin3D
            status={twinStatus}
            cameraPreset={twinPreset}
            className="h-[300px] rounded-none border-0 lg:h-full lg:min-h-[360px]"
          />

          <div className="absolute right-3 top-3 z-10">
            <LiquidSegmentedControl
              value={twinPreset}
              onValueChange={onSelectPreset}
              options={TWIN_PRESET_OPTIONS}
              ariaLabel="3D camera preset"
              size="xs"
            />
          </div>

          <div className="lg-pill pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-[11px] font-medium tracking-[0.02em] text-ink">
            <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} />
            <span>{twinActionLabel}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function StatusLine({
  tone,
  text,
  pulse = false,
  className,
}: {
  tone: HeroTone;
  text: string;
  pulse?: boolean;
  className?: string;
}) {
  const dotColor =
    tone === "alert"
      ? "bg-alert shadow-[0_0_8px_rgba(229,72,77,0.85)]"
      : tone === "warn"
        ? "bg-warn shadow-[0_0_8px_rgba(255,180,94,0.8)]"
        : tone === "ok"
          ? "bg-ok shadow-[0_0_8px_rgba(61,190,139,0.75)]"
          : "bg-ink-3";

  return (
    <div className={cn("flex items-center gap-2 text-[13px] font-medium text-ink/90", className)}>
      <span className={cn("size-2 shrink-0 rounded-full", dotColor, pulse && "lg-live-pulse")} />
      <span className="truncate">{text}</span>
    </div>
  );
}

function TimelineNode({ tone }: { tone: ActivityItem["tone"] }) {
  return (
    <span
      aria-hidden="true"
      className="absolute -left-[26.5px] top-3.5 flex size-3 items-center justify-center rounded-full bg-white/[0.14] ring-1 ring-inset ring-white/20 backdrop-blur-sm"
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          tone === "alert"
            ? "bg-alert shadow-[0_0_8px_rgba(229,72,77,0.85)]"
            : tone === "warn"
              ? "bg-warn shadow-[0_0_8px_rgba(255,180,94,0.8)]"
              : tone === "ok"
                ? "bg-ok shadow-[0_0_8px_rgba(61,190,139,0.8)]"
                : "bg-ink-2",
        )}
      />
    </span>
  );
}

function StatusRow({
  icon: Icon,
  label,
  value,
  highlight,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  highlight?: "alert" | "warn";
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <dt className="flex shrink-0 items-center gap-2.5 text-ink-2">
        <Icon className="size-4 text-ink-3" /> {label}
      </dt>
      <dd
        className={cn(
          "tabular text-right font-medium",
          highlight === "alert" ? "text-alert" : highlight === "warn" ? "text-warn" : "text-ink",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function DetectionCard({
  icon: Icon,
  title,
  detections,
  emptyText,
  alertTone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  detections: UnoQLiveDetection[];
  emptyText: string;
  alertTone: "alert" | "warn";
}) {
  const hasAny = detections.length > 0;
  return (
    <div
      className={cn(
        "lg-well p-4 transition-colors duration-200",
        hasAny &&
          (alertTone === "alert"
            ? "border-alert/40 bg-alert-soft/45"
            : "border-warn/40 bg-warn-soft/45"),
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
          <Icon className="size-4 text-ink-2" /> {title}
        </span>
        <LiquidGlassPill size="xs" dot pulse={hasAny && alertTone === "alert"} tone={hasAny ? alertTone : "ok"}>
          {hasAny ? (
            <>
              <LiquidMetricNumber value={detections.length} /> active
            </>
          ) : (
            "Clear"
          )}
        </LiquidGlassPill>
      </div>
      {hasAny ? (
        <ul className="mt-3 divide-y divide-white/[0.08] text-[13px]">
          {detections.map((d, idx) => (
            <li key={`${d.label}-${idx}`} className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
              <span className="truncate font-medium text-ink">{d.label}</span>
              <span className="tabular font-mono text-[12px] text-ink-2">
                <LiquidMetricNumber value={Math.round(d.confidence * 100)} suffix="%" />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2.5 text-[13px] text-ink-2">{emptyText}</p>
      )}
    </div>
  );
}

function ModelRow({
  role,
  model,
  latencyMs,
}: {
  role: string;
  model: { name: string; backend: string; imgsz: number } | null;
  latencyMs: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div>
        <span className="text-[12px] font-medium text-ink-3">{role}</span>
        <p className="font-mono text-[13px] font-medium text-ink">
          {model ? model.name : "Not loaded"}
        </p>
      </div>
      <span className="tabular font-mono text-[12px] text-ink-2">
        {model ? (
          <>
            <LiquidMetricNumber value={latencyMs} suffix=" ms" /> · {model.backend} · {model.imgsz}px
          </>
        ) : (
          "—"
        )}
      </span>
    </div>
  );
}

