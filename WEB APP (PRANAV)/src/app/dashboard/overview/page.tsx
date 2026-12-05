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
import type { PyroBotTwinStatus, TwinCameraPreset } from "@/components/dashboard/pyrobot-twin-3d";
import { PageHeader, StatusPill } from "@/components/dashboard/shell";
import { MyKitchenMap } from "@/components/my-kitchen-map";
import { useDataMode } from "@/lib/data-mode";
import { incidents as sampleIncidents, robot as sampleRobot } from "@/lib/demo-data";
import { useLiveIncidents } from "@/lib/live-events";
import { statusLabel, useRobot } from "@/lib/robot";
import {
  fetchUnoQSnapshot,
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
      <div className="flex h-full min-h-[300px] w-full items-center justify-center bg-[#02070a] font-mono text-[12px] text-ink-2 lg:min-h-[340px]">
        Initializing 3D PyroBot Twin…
      </div>
    ),
  },
);

const TWIN_PRESETS: ReadonlyArray<{ id: TwinCameraPreset; label: string }> = [
  { id: "hero", label: "Hero" },
  { id: "chase", label: "Chase" },
  { id: "overhead", label: "Top" },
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
  value: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: HeroTone;
  barPct?: number;
  barColorClass?: string;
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
    return {
      frame_size: robot.frameSize ?? undefined,
      safety: {
        manual_stop: robot.manualStop,
        stm32_bridge_connected: true,
        blanket_mode: "aegis_drag_passive",
      },
      navigation: {
        action: robot.manualStop
          ? "ESTOP_HALT"
          : robot.telemetry.fireActive
            ? "STOP_AND_DEPLOY_BLANKET"
            : "PATROL_CLEAR",
        motor_left_pct: robot.telemetry.motorLeftPct ?? 0,
        motor_right_pct: robot.telemetry.motorRightPct ?? 0,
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
    robot.telemetry.fireActive,
    robot.telemetry.motorLeftPct,
    robot.telemetry.motorRightPct,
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
          ? { tone: "alert", text: `Dangerous fire · ${Math.round(nav.confidence * 100)}%` }
          : nav && nav.obstacle_blocking
            ? { tone: "warn", text: `${nav.action} · Obstacle watch` }
            : { tone: "ok", text: `Arduino UNO Q Online · ${nav?.action ?? "Idle"}` };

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

  const heroProps = isSample
    ? {
        tone: "warn" as HeroTone,
        badge: `Sample mode · ${sampleRobot.name} ${sampleRobot.state.toLowerCase()}`,
        headline: "Sample preview",
        summary: `${sampleRobot.model} is patrolling the center aisle with its AEGIS-DRAG passive floor-dragging fire blanket (zero arm motors) and six kitchen zones monitored.`,
        twinStatus: SAMPLE_TWIN_STATUS,
        twinActionLabel: "PATROL READY",
        vitals: [
          {
            label: "Battery",
            value: `${sampleRobot.battery}%`,
            sub: "Center aisle · ready",
            icon: BatteryMedium,
            tone: "ok" as HeroTone,
            barPct: sampleRobot.battery,
            barColorClass: "bg-brand",
          },
          {
            label: "Fire blanket",
            value: "AEGIS-DRAG",
            sub: "Passive sled · 0 arm motors",
            icon: ShieldCheck,
            tone: "ok" as HeroTone,
          },
          {
            label: "Detections",
            value: `${sampleRecent.length} today`,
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
        summary: isEstop
          ? "All 4WD drive motors are hardware-locked until a supervisor clears E-STOP."
          : isFire
            ? nav?.direction_text || "Thermal hazard detected (≥50%) — autonomous 1.0 ft standoff approach & AEGIS-DRAG passive fire blanket ready."
            : online
              ? nav?.direction_text ||
                `Live vision streaming from ${snap.config.zone || "Arduino UNO Q"} with ${models?.activeCount ?? 0} active on-chip models and AEGIS-DRAG passive fire blanket.`
              : robot.roverConnected
                ? "Rover telemetry relay active — monitoring AEGIS-DRAG passive fire blanket and 4WD safety interlocks."
                : !checkedOnce
                  ? "Connecting to Qualcomm Arduino UNO Q for live vision, navigation, and safety telemetry."
                  : "Awaiting Qualcomm Arduino UNO Q link. No simulated metrics are shown in Live mode.",
        twinStatus: liveTwinStatus,
        twinActionLabel: isEstop
          ? "E-STOP HALT"
          : online && nav?.action
            ? nav.action.replace(/_/g, " ")
            : robot.roverConnected
              ? statusLabel(robot.telemetry.status, robot.manualStop).toUpperCase()
              : "STANDBY",
        vitals: [
          liveBatteryPct !== null
            ? {
                label: "Battery",
                value: `${Math.round(liveBatteryPct)}%`,
                sub:
                  snap?.battery?.voltage_v != null
                    ? `${snap.battery.voltage_v.toFixed(1)} V · ${snap.battery.status || "Live"}`
                    : "Live telemetry",
                icon: BatteryMedium,
                tone: (snap?.battery?.low_battery ? "alert" : "ok") as HeroTone,
                barPct: Math.max(0, Math.min(100, liveBatteryPct)),
                barColorClass: snap?.battery?.low_battery ? "bg-alert" : "bg-brand",
              }
            : {
                label: "Power",
                value: online
                  ? snap.battery?.voltage_v != null
                    ? `${snap.battery.voltage_v.toFixed(1)} V`
                    : "2\"×3\" USB-C"
                  : "Offline",
                sub: online
                  ? safety?.stm32_bridge_connected
                    ? "STM32 4WD bridge linked"
                    : "Bridge idle"
                  : "Awaiting board",
                icon: BatteryMedium,
                tone: "neutral" as HeroTone,
              },
          {
            label: "Fire blanket",
            value: "AEGIS-DRAG",
            sub: online || robot.roverConnected ? "Passive sled · 0 arm motors" : "Passive · zero arm motors",
            icon: ShieldCheck,
            tone: (online || robot.roverConnected ? "ok" : "neutral") as HeroTone,
          },
          online
            ? {
                label: "Vision · FPS",
                value: `${(snap.fps ?? 0).toFixed(1)} FPS`,
                sub:
                  totalLiveDetections > 0
                    ? `${totalLiveDetections} active · #${snap.frame_count}`
                    : `Clear · #${snap.frame_count}`,
                icon: Eye,
                tone: (isFire ? "alert" : totalLiveDetections > 0 ? "warn" : "ok") as HeroTone,
              }
            : {
                label: "Detection",
                value: robot.roverConnected ? (robot.telemetry.fireActive ? "Fire active" : "Clear") : "Offline",
                sub:
                  robot.roverConnected && robot.camera.fps != null
                    ? `${robot.camera.fps.toFixed(1)} FPS relay`
                    : "No camera stream",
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
              className="press obsidian-pill rounded-full px-3.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink"
            >
              Switch to Live
            </button>
            <StatusPill tone="warn">
              Sample mode · {sampleRobot.name} is {sampleRobot.state.toLowerCase()}
            </StatusPill>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void pollNow()}
              disabled={refreshing}
              className="press obsidian-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink disabled:opacity-50"
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              Refresh
            </button>
            <StatusPill tone={headerPill.tone}>{headerPill.text}</StatusPill>
          </>
        )}
      </PageHeader>

      <LenisPanel revealKey={isSample ? "sample" : "live"}>
        <div className="mx-auto flex max-w-[1260px] flex-col gap-6 p-5 sm:p-6">
          <OverviewHeroStage
            tone={heroProps.tone}
            badge={heroProps.badge}
            headline={heroProps.headline}
            summary={heroProps.summary}
            vitals={heroProps.vitals}
            twinStatus={heroProps.twinStatus}
            twinActionLabel={heroProps.twinActionLabel}
            twinPreset={twinPreset}
            onSelectPreset={setTwinPreset}
          />

          {isSample ? (
            <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
              <section
                aria-labelledby="floor"
                data-pyro-reveal
                data-specular
                className="apple-glass-card p-5 sm:p-6 xl:row-span-2 xl:self-start"
              >
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h2 id="floor" className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
                    Kitchen floor
                  </h2>
                  <StatusPill tone="warn">Sample data</StatusPill>
                </div>
                <div className="overflow-hidden rounded-[16px] border border-white/[0.08] bg-[#040a0f]/75 p-2.5">
                  <MyKitchenMap />
                </div>
              </section>

              <section
                aria-labelledby="robot"
                data-pyro-reveal
                data-specular
                className="apple-glass-card self-start p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id="robot" className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
                    {sampleRobot.model}
                  </h2>
                  <StatusPill tone="warn">Sample</StatusPill>
                </div>
                <p className="mt-1 text-[13.5px] text-ink-2">
                  Last seen {sampleRobot.lastSeen} in the center aisle
                </p>
                <dl className="mt-4 space-y-2.5 text-[14px]">
                  {[
                    {
                      icon: BatteryMedium,
                      label: "Battery",
                      value: `${sampleRobot.battery}%`,
                      bar: sampleRobot.battery,
                    },
                    { icon: ShieldCheck, label: "Fire blanket", value: sampleRobot.blanket },
                    { icon: MapPin, label: "Position", value: "Center aisle" },
                  ].map((r) => (
                    <div key={r.label} className="apple-metric-tile px-3.5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <dt className="flex items-center gap-2.5 text-ink-2">
                          <r.icon className="size-4 text-ink-3" /> {r.label}
                        </dt>
                        <dd className="tabular font-semibold text-ink">{r.value}</dd>
                      </div>
                      {r.bar !== undefined && (
                        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className="h-full rounded-full bg-brand transition-[width] duration-500 ease-[var(--ease-out-quint)]"
                            style={{ width: `${r.bar}%` }}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </dl>
              </section>

              <section
                aria-labelledby="tonight"
                data-pyro-reveal
                data-specular
                className="apple-glass-card p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 id="tonight" className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
                      Tonight
                    </h2>
                    <StatusPill tone="warn">Sample</StatusPill>
                  </div>
                  <Link
                    href="/dashboard/incidents"
                    className="press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-ink-2 hover:bg-white/[0.06] hover:text-ink"
                  >
                    All incidents <ArrowRight className="size-3.5" />
                  </Link>
                </div>
                <ol className="mt-4 space-y-3 border-l border-white/[0.12] pl-5">
                  {sampleRecent.map((i) => (
                    <li key={i.id} className="relative">
                      <span
                        className={cn(
                          "absolute -left-[25px] top-3.5 size-2 rounded-full ring-4 ring-[#14181c]",
                          i.kind === "Fire" ? "bg-alert" : i.kind === "Smoke" ? "bg-warn" : "bg-ink-2",
                        )}
                      />
                      <div className="apple-metric-tile px-3.5 py-2.5">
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
              {/* Primary live telemetry, detections, movement & models */}
              <section
                aria-labelledby="live-vision"
                data-pyro-reveal
                data-specular
                className="apple-glass-card p-5 sm:p-6 xl:row-span-2 xl:self-start"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-7 place-items-center rounded-lg border border-brand/30 bg-brand/15 text-brand">
                      <Cpu className="size-4" />
                    </span>
                    <h2 id="live-vision" className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
                      Live Arduino UNO Q Telemetry
                    </h2>
                  </div>
                  <Link
                    href="/dashboard/uno-q"
                    className="press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-ink-2 hover:bg-white/[0.06] hover:text-ink"
                  >
                    UNO Q AI Studio <ArrowRight className="size-3.5" />
                  </Link>
                </div>

                {!online ? (
                  <div className="apple-metric-tile border-dashed p-5 sm:p-6">
                    <div className="flex items-start gap-3.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.10] bg-white/[0.04] text-ink-3">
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
                            className="press obsidian-pill inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium text-ink hover:text-white"
                          >
                            Configure UNO Q URL <ArrowRight className="size-3.5" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Movement & Navigation */}
                    <div
                      className={cn(
                        "apple-metric-tile p-4",
                        (safety?.manual_stop || nav?.is_dangerous_fire) &&
                          "border-alert/40 bg-alert-soft/55",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Compass className="size-4 text-brand" />
                          <h3 className="text-[14.5px] font-semibold text-ink">Movement & navigation</h3>
                        </div>
                        <StatusPill
                          tone={
                            safety?.manual_stop || nav?.is_dangerous_fire
                              ? "alert"
                              : nav?.ready_to_deploy || nav?.obstacle_blocking
                                ? "warn"
                                : "ok"
                          }
                        >
                          {nav?.arrow ? `${nav.arrow} ` : ""}
                          {nav?.action ?? "Idle"}
                        </StatusPill>
                      </div>
                      <p className="mt-2 text-[14px] text-ink">
                        {nav?.direction_text || "Awaiting navigation guidance from board."}
                      </p>
                      <div className="mt-3.5 grid grid-cols-2 gap-2.5 text-[12.5px] sm:grid-cols-4">
                        <div className="rounded-xl border border-white/[0.08] bg-[#0a0f14]/70 px-3 py-2.5">
                          <p className="text-ink-3">Motors (L / R)</p>
                          <p className="tabular mt-0.5 font-semibold text-ink">
                            {nav ? `${nav.motor_left_pct}% / ${nav.motor_right_pct}%` : "—"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-[#0a0f14]/70 px-3 py-2.5">
                          <p className="text-ink-3">Bearing</p>
                          <p className="tabular mt-0.5 font-semibold text-ink">
                            {nav ? `${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°` : "—"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-[#0a0f14]/70 px-3 py-2.5">
                          <p className="text-ink-3">Standoff (1.0 ft target)</p>
                          <p className="tabular mt-0.5 font-semibold text-ink">
                            {nav?.standoff_cm != null
                              ? `~${(nav.standoff_cm / 30.48).toFixed(1)} ft (${Math.round(nav.standoff_cm)} cm)`
                              : "—"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-[#0a0f14]/70 px-3 py-2.5">
                          <p className="text-ink-3">Standoff gate (&ge;50%)</p>
                          <p className="mt-0.5 font-semibold text-ink">
                            {nav?.ready_to_deploy
                              ? "At 1.0 ft standoff"
                              : nav?.obstacle_blocking
                                ? "Obstacle ahead"
                                : "Standby"}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Live Detections Grid */}
                    <div>
                      <div className="mb-2.5 flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
                          <Eye className="size-4 text-ink-2" /> Live detections
                        </h3>
                        <span className="tabular font-mono text-[12px] text-ink-3">
                          Frame #{snap.frame_count} · {(snap.fps ?? 0).toFixed(1)} FPS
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
                      <div className="apple-metric-tile p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[14.5px] font-semibold text-ink">
                            Scene verifier ·{" "}
                            <span className="font-mono text-[12.5px] font-normal text-ink-2">{verifier.model}</span>
                          </h3>
                          <StatusPill
                            tone={
                              verifier.is_dangerous_prob >= 0.5
                                ? "alert"
                                : verifier.fire_present_prob >= 0.5
                                  ? "warn"
                                  : "ok"
                            }
                          >
                            {verifier.scene_class} ({verifier.fire_level})
                          </StatusPill>
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2 text-[12.5px]">
                          <div className="rounded-xl border border-white/[0.08] bg-[#0a0f14]/65 px-3 py-2">
                            <span className="text-ink-3">Fire prob</span>
                            <p className="tabular mt-0.5 font-semibold text-ink">
                              {Math.round(verifier.fire_present_prob * 100)}%
                            </p>
                          </div>
                          <div className="rounded-xl border border-white/[0.08] bg-[#0a0f14]/65 px-3 py-2">
                            <span className="text-ink-3">Danger prob</span>
                            <p className="tabular mt-0.5 font-semibold text-ink">
                              {Math.round(verifier.is_dangerous_prob * 100)}%
                            </p>
                          </div>
                          <div className="rounded-xl border border-white/[0.08] bg-[#0a0f14]/65 px-3 py-2">
                            <span className="text-ink-3">Inference</span>
                            <p className="tabular mt-0.5 font-semibold text-ink">{verifier.inference_ms} ms</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Active Atharv Models */}
                    <div>
                      <h3 className="mb-2.5 flex items-center gap-2 text-[14.5px] font-semibold text-ink">
                        <Cpu className="size-4 text-ink-2" /> Active Atharv AI models
                      </h3>
                      <div className="apple-metric-tile divide-y divide-white/[0.08] text-[13.5px]">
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
                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                            <div>
                              <span className="text-[12px] font-medium text-ink-3">Scene verifier</span>
                              <p className="font-mono text-[13px] font-medium text-ink">
                                {snap.verifier_model?.name ?? verifier?.model}
                              </p>
                            </div>
                            <span className="tabular font-mono text-[12px] text-ink-2">
                              {snap.inference_ms?.verifier ?? verifier?.inference_ms ?? 0} ms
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
                className="apple-glass-card self-start p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="robot-board" className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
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
                      "grid size-8 shrink-0 place-items-center rounded-full border",
                      online
                        ? "border-ok/30 bg-ok-soft text-ok"
                        : "border-white/[0.10] bg-white/[0.04] text-ink-3",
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
                  <StatusRow
                    icon={ShieldCheck}
                    label="Fire blanket"
                    value={blanketStatusText}
                  />
                  <StatusRow
                    icon={Compass}
                    label="Movement"
                    value={
                      online && nav ? `${nav.action} (L ${nav.motor_left_pct}% / R ${nav.motor_right_pct}%)` : "Offline"
                    }
                  />
                  <StatusRow
                    icon={Cpu}
                    label="Atharv models"
                    value={online && models ? `${models.activeCount} active` : "Offline"}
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
                      <div className="flex items-center justify-between">
                        <dt className="flex items-center gap-2.5 text-ink-2">
                          <BatteryMedium className="size-4 text-ink-3" /> Battery
                        </dt>
                        <dd className="tabular font-semibold text-ink">{Math.round(liveBatteryPct)}%</dd>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-brand transition-[width] duration-500 ease-[var(--ease-out-quint)]"
                          style={{ width: `${Math.max(0, Math.min(100, liveBatteryPct))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </dl>
              </section>

              {/* Real Live Incidents & UNO Q Event Log */}
              <section
                aria-labelledby="live-incidents"
                data-pyro-reveal
                data-specular
                className="apple-glass-card p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id="live-incidents" className="text-[17px] font-semibold tracking-[-0.015em] text-ink">
                    Live incidents
                  </h2>
                  <Link
                    href="/dashboard/incidents"
                    className="press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-medium text-ink-2 hover:bg-white/[0.06] hover:text-ink"
                  >
                    All incidents <ArrowRight className="size-3.5" />
                  </Link>
                </div>

                {activityItems.length === 0 ? (
                  <p className="apple-metric-tile mt-4 border-dashed p-4 text-[13.5px] text-ink-2">
                    {online
                      ? "No real incidents or board events recorded yet."
                      : "Arduino UNO Q Offline — no real incidents recorded yet."}
                  </p>
                ) : (
                  <ol className="mt-4 space-y-3 border-l border-white/[0.12] pl-5">
                    {activityItems.map((item) => (
                      <li key={item.id} className="relative">
                        <span
                          className={cn(
                            "absolute -left-[25px] top-3.5 size-2 rounded-full ring-4 ring-[#14181c]",
                            item.tone === "alert"
                              ? "bg-alert"
                              : item.tone === "warn"
                                ? "bg-warn"
                                : item.tone === "ok"
                                  ? "bg-ok"
                                  : "bg-ink-2",
                          )}
                        />
                        <div className="apple-metric-tile px-3.5 py-2.5">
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
  summary: string;
  vitals: HeroVital[];
  twinStatus: PyroBotTwinStatus | null;
  twinActionLabel: string;
  twinPreset: TwinCameraPreset;
  onSelectPreset: (preset: TwinCameraPreset) => void;
}) {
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
      aria-labelledby="overview-hero-title"
      data-pyro-reveal
      data-specular
      className={cn(
        "apple-glass-hero relative",
        tone === "alert" &&
          "border-alert/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_32px_72px_-26px_rgba(229,72,77,0.34)]",
      )}
    >
      {/* Ambient Blender Cycles studio render with obsidian vignette for >= 7:1 text contrast */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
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
          className="h-full w-full scale-[1.03] object-cover object-left opacity-[0.22] saturate-[1.08] mix-blend-lighten lg:w-[62%]"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(85% 95% at 18% 45%, rgba(2, 7, 10, 0.56) 0%, rgba(2, 7, 10, 0.84) 56%, rgba(2, 7, 10, 0.96) 100%), linear-gradient(90deg, rgba(2, 7, 10, 0.78) 0%, rgba(2, 7, 10, 0.62) 45%, rgba(2, 7, 10, 0.92) 78%)",
          }}
        />
      </div>

      <div className="relative z-10 grid items-stretch gap-5 p-5 sm:p-6 lg:grid-cols-[1.05fr_1.15fr] lg:gap-7 lg:p-7">
        {/* Left Keynote column */}
        <div className="flex flex-col justify-between gap-5">
          <div>
            <span className="ios-hero-badge">
              <span className={cn("size-2 rounded-full", dotClass)} />
              <span>{badge}</span>
            </span>

            <h2
              id="overview-hero-title"
              className="ios-hero-title mt-3.5 text-[30px] sm:text-[38px] lg:text-[42px]"
            >
              {headline}
            </h2>

            <p className="mt-2.5 max-w-[46ch] text-[14.5px] leading-relaxed text-[#c2c9d0]">
              {summary}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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
                <div
                  key={v.label}
                  className="apple-metric-tile flex flex-col justify-between px-3.5 py-3"
                >
                  <div className="flex items-center justify-between gap-1.5 text-[11.5px] font-medium text-ink-2">
                    <span className="truncate">{v.label}</span>
                    <Icon className="size-3.5 shrink-0 text-ink-3" />
                  </div>
                  <p
                    className={cn(
                      "tabular mt-1.5 text-[19px] font-bold tracking-[-0.02em]",
                      valueToneClass,
                    )}
                  >
                    {v.value}
                  </p>
                  {v.barPct !== undefined && (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.10]">
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-500 ease-[var(--ease-out-quint)]",
                          v.barColorClass ?? "bg-brand",
                        )}
                        style={{ width: `${Math.max(0, Math.min(100, v.barPct))}%` }}
                      />
                    </div>
                  )}
                  <p className="tabular mt-1 truncate text-[11.5px] text-ink-3">{v.sub}</p>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard/robot"
              className="ios-cta-primary press inline-flex items-center gap-2 px-5 py-2.5 text-[13.5px]"
            >
              Robot control <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/dashboard/uno-q"
              className="obsidian-pill press inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[13.5px] font-medium text-ink hover:text-white"
            >
              <Cpu className="size-4 text-brand" />
              UNO Q Studio
            </Link>
          </div>
        </div>

        {/* Right live interactive Three.js 3D Digital Twin stage */}
        <div className="relative min-h-[300px] overflow-hidden rounded-[18px] border border-white/[0.10] bg-[#02070a] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_48px_-24px_rgba(0,0,0,0.92)] lg:min-h-[340px]">
          <PyroBotTwin3D
            status={twinStatus}
            cameraPreset={twinPreset}
            className="h-[300px] rounded-none border-0 lg:h-full lg:min-h-[340px]"
          />

          <div className="absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5">
            <div
              role="group"
              aria-label="3D camera preset"
              className="obsidian-bar inline-flex items-center gap-0.5 rounded-full p-1 text-[11.5px] font-medium"
            >
              {TWIN_PRESETS.map((preset) => {
                const active = twinPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    aria-pressed={active}
                    className={cn(
                      "press rounded-full px-2.5 py-1 transition-[color,background-color,box-shadow] duration-150",
                      active
                        ? "bg-brand font-semibold text-on-brand shadow-[0_4px_14px_-4px_rgba(2,151,222,0.72)]"
                        : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="pointer-events-none inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#02070a]/72 px-3 py-1 font-mono text-[11px] font-medium tracking-[0.02em] text-ink backdrop-blur-xl">
              <span className={cn("size-1.5 rounded-full", dotClass)} />
              <span>{twinActionLabel}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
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
  value: string;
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
        "apple-metric-tile p-3.5",
        hasAny &&
          (alertTone === "alert"
            ? "border-alert/40 bg-alert-soft/50"
            : "border-warn/40 bg-warn-soft/50"),
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
          <Icon className="size-4 text-ink-2" /> {title}
        </span>
        <StatusPill tone={hasAny ? alertTone : "ok"}>
          {hasAny ? `${detections.length} active` : "Clear"}
        </StatusPill>
      </div>
      {hasAny ? (
        <ul className="mt-2.5 space-y-1.5 text-[13px]">
          {detections.map((d, idx) => (
            <li key={`${d.label}-${idx}`} className="flex items-center justify-between gap-2">
              <span className="truncate font-medium text-ink">{d.label}</span>
              <span className="tabular font-mono text-[12px] text-ink-2">
                {Math.round(d.confidence * 100)}%
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-ink-2">{emptyText}</p>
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
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <div>
        <span className="text-[12px] font-medium text-ink-3">{role}</span>
        <p className="font-mono text-[13px] font-medium text-ink">
          {model ? model.name : "Not loaded"}
        </p>
      </div>
      <span className="tabular font-mono text-[12px] text-ink-2">
        {model ? `${latencyMs} ms · ${model.backend} · ${model.imgsz}px` : "—"}
      </span>
    </div>
  );
}

