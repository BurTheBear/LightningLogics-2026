"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { MyKitchenMap } from "@/components/my-kitchen-map";
import { PageHeader, StatusPill } from "@/components/dashboard/shell";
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

export default function OverviewPage() {
  const { dataMode, setDataMode } = useDataMode();
  const isSample = dataMode === "sample";
  const robot = useRobot();
  const liveIncidents = useLiveIncidents();
  const [snap, setSnap] = useState<UnoQLiveSnapshot | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [unoqUrl, setUnoqUrl] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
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
      if (!active || inFlight) return;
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
    void tick();
    const id = window.setInterval(() => void tick(), 1500);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [isSample]);

  if (isSample) {
    const sampleRecent = sampleIncidents.filter((i) => i.day === "Today");
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Overview">
          <button
            type="button"
            onClick={() => setDataMode("live")}
            className="press rounded-full border border-line px-3 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink"
          >
            Switch to Live
          </button>
          <StatusPill tone="warn">
            Sample mode · {sampleRobot.name} is {sampleRobot.state.toLowerCase()}
          </StatusPill>
        </PageHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto grid max-w-[1200px] gap-6 p-6 xl:grid-cols-[1.6fr_1fr]">
            <section
              aria-labelledby="floor"
              className="rounded-2xl border border-line p-5 xl:row-span-2 xl:self-start"
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 id="floor" className="text-[16px] font-semibold">
                  Kitchen floor
                </h2>
                <StatusPill tone="warn">Sample data</StatusPill>
              </div>
              <MyKitchenMap />
            </section>

            <section aria-labelledby="robot" className="self-start rounded-2xl border border-line p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 id="robot" className="text-[16px] font-semibold">
                  {sampleRobot.model}
                </h2>
                <span className="text-[12px] font-medium text-warn">Sample</span>
              </div>
              <p className="mt-1 text-[14px] text-ink-2">
                Last seen {sampleRobot.lastSeen} in the center aisle
              </p>
              <dl className="mt-5 divide-y divide-line text-[14.5px]">
                {[
                  { icon: BatteryMedium, label: "Battery", value: `${sampleRobot.battery}%`, bar: sampleRobot.battery },
                  { icon: ShieldCheck, label: "Fire blanket", value: sampleRobot.blanket },
                  { icon: MapPin, label: "Position", value: "Center aisle" },
                ].map((r) => (
                  <div key={r.label} className="py-3">
                    <div className="flex items-center justify-between">
                      <dt className="flex items-center gap-2.5 text-ink-2">
                        <r.icon className="size-4" /> {r.label}
                      </dt>
                      <dd className="tabular font-medium text-ink">{r.value}</dd>
                    </div>
                    {r.bar !== undefined && (
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${r.bar}%` }} />
                      </div>
                    )}
                  </div>
                ))}
              </dl>
            </section>

            <section aria-labelledby="tonight" className="rounded-2xl border border-line p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 id="tonight" className="text-[16px] font-semibold">
                    Tonight
                  </h2>
                  <span className="text-[12px] font-medium text-warn">Sample</span>
                </div>
                <Link
                  href="/dashboard/incidents"
                  className="inline-flex items-center gap-1 text-[13.5px] font-medium text-ink-2 hover:text-ink"
                >
                  All incidents <ArrowRight className="size-3.5" />
                </Link>
              </div>
              <ol className="mt-4 space-y-4 border-l border-line pl-5">
                {sampleRecent.map((i) => (
                  <li key={i.id} className="relative">
                    <span
                      className={`absolute -left-[25px] top-1.5 size-2 rounded-full ${
                        i.kind === "Fire" ? "bg-alert" : i.kind === "Smoke" ? "bg-warn" : "bg-ink-2"
                      }`}
                    />
                    <p className="tabular text-[12.5px] text-ink-3">
                      {i.time} · {i.zone}
                    </p>
                    <p className="text-[14.5px] font-medium text-ink">
                      {i.kind}: {i.action}
                    </p>
                    <p className="text-[13.5px] text-ink-2">Checked by {i.confirmedBy}</p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </div>
    );
  }

  const online = snap !== null;
  const models = snap ? getActiveUnoQModels(snap) : null;
  const nav = snap?.navigation ?? null;
  const safety = snap?.safety ?? null;
  const verifier = snap?.scene_verifier ?? null;

  const fireOnly = snap ? snap.fire_detections.filter((d) => !isSmokeDetection(d)) : [];
  const smokeOnly = snap ? snap.fire_detections.filter((d) => isSmokeDetection(d)) : [];
  const humansOnly = snap ? snap.obstacle_detections.filter((d) => isHumanDetection(d)) : [];
  const obstaclesOnly = snap ? snap.obstacle_detections.filter((d) => !isHumanDetection(d)) : [];

  const headerPill: { tone: "ok" | "warn" | "alert" | "neutral"; text: string } = !checkedOnce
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
          : safety?.deploying
            ? { tone: "warn", text: "Deploying fire blanket" }
            : nav && nav.obstacle_blocking
              ? { tone: "warn", text: `${nav.action} · Obstacle watch` }
              : { tone: "ok", text: `Arduino UNO Q Online · ${nav?.action ?? "Idle"}` };

  const liveActivityItems: ActivityItem[] = liveIncidents.map((inc, idx): ActivityItem => ({
    id: `live-${inc.id}`,
    time: `${inc.day} · ${inc.time}`,
    zone: inc.zone,
    title: `${inc.kind}: ${inc.action}`,
    detail: `Checked by ${inc.confirmedBy} · ${Math.round(inc.confidence * 100)}% confidence`,
    tone: inc.kind === "Fire" ? "alert" : "warn",
    sortMs: Number.MAX_SAFE_INTEGER - idx,
  }));

  const unoqActivityItems: ActivityItem[] = (snap?.event_log ?? [])
    .map((ev, idx): ActivityItem => {
      const parsed = Date.parse(ev.timestamp);
      const lvl = (ev.level || "").toLowerCase();
      const tone: ActivityItem["tone"] =
        lvl === "error" || lvl === "alert" || lvl === "critical" || /fire|e-?stop/i.test(ev.message)
          ? "alert"
          : lvl === "warn" || lvl === "warning" || /smoke|obstacle|person/i.test(ev.message)
            ? "warn"
            : lvl === "ok" || lvl === "success"
              ? "ok"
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

  const activityItems: ActivityItem[] = [...liveActivityItems, ...unoqActivityItems].slice(0, 8);

  const blanketStatusText = safety
    ? safety.deploying
      ? `Deploying (${Math.round(safety.arm_angle_deg)}°)`
      : safety.blanket_loaded
        ? `Loaded (${Math.round(safety.arm_angle_deg)}° stowed)`
        : `Deployed (${Math.round(safety.arm_angle_deg)}° · reload needed)`
    : robot.roverConnected && robot.telemetry.blanketLoaded !== null
      ? robot.telemetry.deploying
        ? "Deploying"
        : robot.telemetry.blanketLoaded
          ? "Loaded"
          : "Deployed (reload needed)"
      : "Offline";

  const estopText = safety
    ? safety.manual_stop
      ? "Latched (motors & arm locked)"
      : "Clear"
    : robot.roverConnected
      ? robot.manualStop
        ? "Latched"
        : "Clear"
      : "Offline";

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Overview">
        <button
          type="button"
          onClick={() => void pollNow()}
          disabled={refreshing}
          className="press inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-[12.5px] font-medium text-ink-2 hover:text-ink disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
          Refresh
        </button>
        <StatusPill tone={headerPill.tone}>{headerPill.text}</StatusPill>
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1200px] gap-6 p-6 xl:grid-cols-[1.55fr_1fr]">
          {/* Primary live telemetry, detections, movement & models */}
          <section
            aria-labelledby="live-vision"
            className="rounded-2xl border border-line p-5 xl:row-span-2 xl:self-start"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="size-4 text-brand" />
                <h2 id="live-vision" className="text-[16px] font-semibold">
                  Live Arduino UNO Q Telemetry
                </h2>
              </div>
              <Link
                href="/dashboard/uno-q"
                className="inline-flex items-center gap-1 text-[13.5px] font-medium text-ink-2 hover:text-ink"
              >
                UNO Q AI Studio <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {!online ? (
              <div className="rounded-xl border border-dashed border-line bg-fill/50 p-6">
                <div className="flex items-start gap-3">
                  <WifiOff className="mt-0.5 size-5 shrink-0 text-ink-3" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-ink">
                      {checkedOnce ? "Arduino UNO Q Offline" : "Checking Arduino UNO Q connection…"}
                    </p>
                    <p className="mt-1 text-[13.5px] text-ink-2">
                      No simulated metrics are displayed. Live fire, smoke, human, obstacle, navigation, and Atharv model telemetry appear here automatically once your Qualcomm Arduino UNO Q responds.
                    </p>
                    {unoqUrl && (
                      <p className="mt-2 font-mono text-[12px] text-ink-3">
                        Target endpoint: {unoqUrl}/api/status
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void pollNow()}
                        disabled={refreshing}
                        className="press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-[13px] font-medium text-on-brand disabled:opacity-50"
                      >
                        <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
                        Retry connection
                      </button>
                      <Link
                        href="/dashboard/uno-q"
                        className="press inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-[13px] font-medium text-ink hover:bg-fill"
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
                    "rounded-xl border p-4",
                    safety?.manual_stop || nav?.is_dangerous_fire
                      ? "border-alert/40 bg-alert-soft/60"
                      : "border-line bg-fill/40",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Compass className="size-4 text-brand" />
                      <h3 className="text-[14px] font-semibold text-ink">Movement & navigation</h3>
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
                  <div className="mt-3 grid grid-cols-2 gap-2.5 text-[12.5px] sm:grid-cols-4">
                    <div className="rounded-lg border border-line bg-surface px-3 py-2">
                      <p className="text-ink-3">Motors (L / R)</p>
                      <p className="tabular mt-0.5 font-medium text-ink">
                        {nav ? `${nav.motor_left_pct}% / ${nav.motor_right_pct}%` : "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-line bg-surface px-3 py-2">
                      <p className="text-ink-3">Bearing</p>
                      <p className="tabular mt-0.5 font-medium text-ink">
                        {nav ? `${nav.bearing_deg > 0 ? "+" : ""}${nav.bearing_deg}°` : "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-line bg-surface px-3 py-2">
                      <p className="text-ink-3">Standoff (1.0 ft target)</p>
                      <p className="tabular mt-0.5 font-medium text-ink">
                        {nav?.standoff_cm != null
                          ? `~${(nav.standoff_cm / 30.48).toFixed(1)} ft (${Math.round(nav.standoff_cm)} cm)`
                          : "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-line bg-surface px-3 py-2">
                      <p className="text-ink-3">Deploy gate (&ge;50%)</p>
                      <p className="mt-0.5 font-medium text-ink">
                        {nav?.ready_to_deploy ? "Ready (1.0 ft)" : nav?.obstacle_blocking ? "Obstacle ahead" : "Standby"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Live Detections Grid */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                      <Eye className="size-4 text-ink-2" /> Live detections
                    </h3>
                    <span className="tabular text-[12.5px] text-ink-3">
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
                  <div className="rounded-xl border border-line bg-fill/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[14px] font-semibold text-ink">
                        Scene verifier · <span className="font-mono text-[13px] font-normal text-ink-2">{verifier.model}</span>
                      </h3>
                      <StatusPill tone={verifier.is_dangerous_prob >= 0.5 ? "alert" : verifier.fire_present_prob >= 0.5 ? "warn" : "ok"}>
                        {verifier.scene_class} ({verifier.fire_level})
                      </StatusPill>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
                      <span className="tabular">
                        Fire prob: <strong className="text-ink">{Math.round(verifier.fire_present_prob * 100)}%</strong>
                      </span>
                      <span className="tabular">
                        Danger prob: <strong className="text-ink">{Math.round(verifier.is_dangerous_prob * 100)}%</strong>
                      </span>
                      <span className="tabular">
                        Inference: <strong className="text-ink">{verifier.inference_ms} ms</strong>
                      </span>
                    </div>
                  </div>
                )}

                {/* Active Atharv Models */}
                <div>
                  <h3 className="mb-2.5 flex items-center gap-2 text-[14px] font-semibold text-ink">
                    <Cpu className="size-4 text-ink-2" /> Active Atharv AI models
                  </h3>
                  <div className="divide-y divide-line rounded-xl border border-line text-[13.5px]">
                    <ModelRow
                      role="Fire / Smoke"
                      model={snap.fire_model}
                      latencyMs={snap.inference_ms.fire}
                    />
                    <ModelRow
                      role="Human / Obstacle"
                      model={snap.obstacle_model ?? null}
                      latencyMs={snap.inference_ms.obstacle}
                    />
                    {(snap.verifier_model || verifier) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                        <div>
                          <span className="text-[12px] font-medium uppercase tracking-wide text-ink-3">
                            Scene Verifier
                          </span>
                          <p className="font-mono text-[13px] font-medium text-ink">
                            {snap.verifier_model?.name ?? verifier?.model}
                          </p>
                        </div>
                        <span className="tabular text-[12.5px] text-ink-2">
                          {snap.inference_ms.verifier ?? verifier?.inference_ms ?? 0} ms
                          {snap.verifier_model ? ` · ${snap.verifier_model.imgsz}px` : ""}
                        </span>
                      </div>
                    )}
                  </div>
                  <p className="mt-2 text-[12px] text-ink-3">
                    Camera source: {snap.camera_source || "Unknown"}
                    {snap.frame_size ? ` · ${snap.frame_size[0]}×${snap.frame_size[1]}` : ""}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Hardware & Safety State */}
          <section aria-labelledby="robot-board" className="self-start rounded-2xl border border-line p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="robot-board" className="text-[16px] font-semibold">
                  {snap?.board || "Qualcomm Arduino UNO Q"}
                </h2>
                <p className="mt-1 text-[13.5px] text-ink-2">
                  {online
                    ? `Zone: ${snap.config.zone || "Unassigned"} · Updated ${formatClock(snap.timestamp)}`
                    : checkedOnce
                      ? "Arduino UNO Q Offline"
                      : "Checking hardware status…"}
                </p>
              </div>
              {online ? (
                <Wifi className="mt-0.5 size-4 shrink-0 text-ok" />
              ) : (
                <WifiOff className="mt-0.5 size-4 shrink-0 text-ink-3" />
              )}
            </div>

            <dl className="mt-4 divide-y divide-line text-[14px]">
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
                highlight={safety?.deploying ? "warn" : undefined}
              />
              <StatusRow
                icon={Compass}
                label="Movement"
                value={online && nav ? `${nav.action} (L ${nav.motor_left_pct}% / R ${nav.motor_right_pct}%)` : "Offline"}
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
              {online && (
                <StatusRow
                  icon={ShieldCheck}
                  label="Motors / Auto-deploy"
                  value={`${snap.config.motors_armed ? "Armed" : "Disarmed"} · ${snap.config.auto_deploy_enabled ? "Auto on" : "Manual"}`}
                />
              )}
              {(() => {
                const liveBatteryPct =
                  snap?.battery?.measured && snap.battery.percent != null
                    ? snap.battery.percent
                    : robot.telemetry.batteryPct;
                if (liveBatteryPct === null) return null;
                return (
                  <div className="py-3">
                    <div className="flex items-center justify-between">
                      <dt className="flex items-center gap-2.5 text-ink-2">
                        <BatteryMedium className="size-4" /> Battery
                      </dt>
                      <dd className="tabular font-medium text-ink">
                        {Math.round(liveBatteryPct)}%
                      </dd>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.max(0, Math.min(100, liveBatteryPct))}%` }}
                      />
                    </div>
                  </div>
                );
              })()}
            </dl>
          </section>

          {/* Real Live Incidents & UNO Q Event Log */}
          <section aria-labelledby="live-incidents" className="rounded-2xl border border-line p-5">
            <div className="flex items-center justify-between">
              <h2 id="live-incidents" className="text-[16px] font-semibold">
                Live incidents
              </h2>
              <Link
                href="/dashboard/incidents"
                className="inline-flex items-center gap-1 text-[13.5px] font-medium text-ink-2 hover:text-ink"
              >
                All incidents <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {activityItems.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line bg-fill/40 p-4 text-[13.5px] text-ink-2">
                {online
                  ? "No real incidents or board events recorded yet."
                  : "Arduino UNO Q Offline — no real incidents recorded yet."}
              </p>
            ) : (
              <ol className="mt-4 space-y-4 border-l border-line pl-5">
                {activityItems.map((item) => (
                  <li key={item.id} className="relative">
                    <span
                      className={cn(
                        "absolute -left-[25px] top-1.5 size-2 rounded-full",
                        item.tone === "alert"
                          ? "bg-alert"
                          : item.tone === "warn"
                            ? "bg-warn"
                            : item.tone === "ok"
                              ? "bg-ok"
                              : "bg-ink-2",
                      )}
                    />
                    <p className="tabular text-[12.5px] text-ink-3">
                      {item.time} · {item.zone}
                    </p>
                    <p className="text-[14px] font-medium text-ink">{item.title}</p>
                    <p className="text-[13px] text-ink-2">{item.detail}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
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
        <Icon className="size-4" /> {label}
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
        "rounded-xl border p-3.5",
        hasAny
          ? alertTone === "alert"
            ? "border-alert/40 bg-alert-soft/50"
            : "border-warn/40 bg-warn-soft/50"
          : "border-line bg-surface",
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
        <ul className="mt-2 space-y-1 text-[13px]">
          {detections.map((d, idx) => (
            <li key={`${d.label}-${idx}`} className="flex items-center justify-between gap-2">
              <span className="truncate font-medium text-ink">{d.label}</span>
              <span className="tabular text-ink-2">{Math.round(d.confidence * 100)}%</span>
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
    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
      <div>
        <span className="text-[12px] font-medium uppercase tracking-wide text-ink-3">{role}</span>
        <p className="font-mono text-[13px] font-medium text-ink">
          {model ? model.name : "Not loaded"}
        </p>
      </div>
      <span className="tabular text-[12.5px] text-ink-2">
        {model ? `${latencyMs} ms · ${model.backend} · ${model.imgsz}px` : "—"}
      </span>
    </div>
  );
}

