"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import gsap from "gsap";
import {
  ArrowUpRight,
  Bell,
  Box,
  ChevronDown,
  Compass,
  Cpu,
  OctagonX,
  Pause,
  Plug,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Unplug,
  X,
} from "lucide-react";
import { useRobot, statusLabel, type RobotAlert, type Telemetry } from "@/lib/robot";
import { useDataMode } from "@/lib/data-mode";
import {
  DEFAULT_FIRE_THRESHOLD_PCT,
  DEFAULT_TARGET_STANDOFF_CM,
  formatUnoQNavAction,
  getSavedUnoQUrl,
  getDefaultUnoQUrl,
  postUnoQCommand,
  subscribeUnoQUrl,
  syncUnoQDefaultTunnelOnce,
  type UnoQLiveDetection,
} from "@/lib/uno-q-live";
import { ZeroLagCamera } from "@/components/dashboard/zero-lag-camera";
import { AnalogJoystick } from "@/components/dashboard/analog-joystick";
import type { PyroBotTwinStatus, TwinCameraPreset } from "@/components/dashboard/pyrobot-twin-3d";
import {
  LiquidGlassPill,
  LiquidMetricNumber,
  LiquidSegmentedControl,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
import { ThermalPulseRing, useReducedMotion } from "@/components/dashboard/motion-primitives";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

const PyroBotTwin3D = dynamic(
  () => import("@/components/dashboard/pyrobot-twin-3d").then((m) => m.PyroBotTwin3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[340px] w-full flex-col items-center justify-center gap-2.5 bg-[#02070a] sm:h-[380px]">
        <div className="size-7 animate-spin rounded-full border-2 border-white/15 border-t-brand" />
        <span className="font-mono text-[11px] tracking-[0.06em] text-ink-2">
          Initializing 3D PyroBot Twin…
        </span>
      </div>
    ),
  },
);

const TWIN_CAMERA_PRESETS: ReadonlyArray<LiquidSegmentOption<TwinCameraPreset>> = [
  { value: "hero", label: "Hero", tone: "brand" },
  { value: "chase", label: "Chase", tone: "brand" },
  { value: "overhead", label: "Top", tone: "brand" },
];

const DATA_MODE_OPTIONS: ReadonlyArray<LiquidSegmentOption<"live" | "sample">> = [
  { value: "live", label: "Live UNO Q", tone: "brand" },
  { value: "sample", label: "Sample", tone: "ember" },
];

const STUDIO_RENDER_SRC = "/renders/pyro-deploy-action.png";
const STUDIO_RENDER_FALLBACK = "/media/pyro-kitchen-2-deploy.webp";

/**
 * Arduino UNO Q robot control (defaults to Live hardware mode; supports switching to Sample preview mode):
 * everyone: see the real camera feed, trigger E-STOP, drive PyroBot with its passive AEGIS-DRAG fire blanket, pause 4WD motors, or open UNO Q AI Studio.
 * supervisor: clear an E-STOP or optionally connect via the Pyro Connect relay server.
 */
export function RobotControl() {
  const robot = useRobot();
  const { dataMode, setDataMode } = useDataMode();
  const { isSupervisor } = useDemoUser();
  const unoqUrl = useSyncExternalStore(subscribeUnoQUrl, getSavedUnoQUrl, getDefaultUnoQUrl);
  const unoqBaseUrl = unoqUrl || getDefaultUnoQUrl();
  const [note, setNote] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [twinPreset, setTwinPreset] = useState<TwinCameraPreset>("hero");
  const [speedLimit, setSpeedLimit] = useState(1.0);
  const t: Telemetry = robot.telemetry;
  const isSample = dataMode === "sample";
  const connected = robot.roverConnected;
  const low2sBattery =
    !isSample && connected && t.batteryVoltageV != null && t.batteryVoltageV > 0 && t.batteryVoltageV < 6.6;

  useEffect(() => {
    syncUnoQDefaultTunnelOnce();
  }, []);

  async function run(label: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    const r = await fn();
    setNote(r.ok ? { tone: "ok", text: label } : { tone: "err", text: r.error || "That didn't work." });
  }

  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), 4000);
    return () => window.clearTimeout(id);
  }, [note]);

  const motorLeftPct = typeof t.motorLeftPct === "number" ? t.motorLeftPct : 0;
  const motorRightPct = typeof t.motorRightPct === "number" ? t.motorRightPct : 0;
  const targetStandoffCm =
    typeof t.targetStandoffCm === "number" && Number.isFinite(t.targetStandoffCm)
      ? t.targetStandoffCm
      : DEFAULT_TARGET_STANDOFF_CM;
  const targetStandoffFt = (targetStandoffCm / 30.48).toFixed(2);
  const confThresholdPct =
    typeof t.confThresholdPct === "number" && Number.isFinite(t.confThresholdPct)
      ? t.confThresholdPct
      : DEFAULT_FIRE_THRESHOLD_PCT;

  const twinStatus = useMemo<PyroBotTwinStatus>(() => {
    if (isSample) {
      return {
        safety: {
          manual_stop: false,
          stm32_bridge_connected: false,
        },
        navigation: {
          action: "PATROL_CLEAR",
          motor_left_pct: 0,
          motor_right_pct: 0,
          bearing_deg: 0,
          standoff_cm: DEFAULT_TARGET_STANDOFF_CM,
          person_clear: true,
          ready_to_deploy: false,
          is_dangerous_fire: false,
        },
        obstacle_detections: [],
      };
    }

    const primaryFire =
      robot.fireDetections.find((d) => d.label === "dangerous_fire") ?? robot.fireDetections[0];
    let bearingDeg = typeof t.bearingDeg === "number" && Number.isFinite(t.bearingDeg) ? t.bearingDeg : 0;
    if (t.bearingDeg == null && primaryFire) {
      const frameW = robot.frameSize?.[0] ?? 1280;
      const cx =
        primaryFire.center_xy?.[0] ?? (primaryFire.bbox_xyxy[0] + primaryFire.bbox_xyxy[2]) * 0.5;
      bearingDeg = Math.max(-44, Math.min(44, (cx / Math.max(1, frameW) - 0.5) * 2 * 32.5));
    }

    const action = robot.manualStop
      ? "ESTOP_HALT"
      : t.navAction
        ? t.navAction.toUpperCase()
        : t.status && t.status !== "disconnected"
          ? t.status.toUpperCase()
          : "PATROL_CLEAR";

    const personClear = !robot.obstacleDetections.some((d) => d.label === "person");

    return {
      frame_size: robot.frameSize ?? undefined,
      safety: {
        manual_stop: robot.manualStop,
        stm32_bridge_connected: connected,
      },
      navigation: {
        action,
        motor_left_pct: motorLeftPct,
        motor_right_pct: motorRightPct,
        bearing_deg: bearingDeg,
        standoff_cm: robot.standoffCm,
        person_clear: personClear,
        ready_to_deploy: Boolean(
          action === "FIRE_STANDOFF_HOLD" ||
            action === "DRAG_BLANKET_READY" ||
            (t.fireActive &&
              !robot.manualStop &&
              robot.standoffCm != null &&
              robot.standoffCm <= Math.max(14, targetStandoffCm + 4)),
        ),
        is_dangerous_fire: t.fireActive,
      },
      obstacle_detections: robot.obstacleDetections,
    };
  }, [
    isSample,
    t,
    connected,
    motorLeftPct,
    motorRightPct,
    targetStandoffCm,
    robot.manualStop,
    robot.standoffCm,
    robot.frameSize,
    robot.fireDetections,
    robot.obstacleDetections,
  ]);

  const liveFireActive = !isSample && t.fireActive && !robot.manualStop;
  const standoffDisplay =
    robot.standoffCm != null
      ? `~${(robot.standoffCm / 30.48).toFixed(2)} ft`
      : isSample
        ? `${targetStandoffFt} ft`
        : "—";

  const statusHeadline = isSample
    ? "Sample studio preview"
    : robot.manualStop
      ? `E-STOP latched · ${statusLabel(t.status, robot.manualStop)}`
      : t.fireActive
        ? `Pyro sees a fire · ${connected ? statusLabel(t.status, robot.manualStop) : "Active detection"}`
        : connected
          ? `UNO Q Live · ${statusLabel(t.status, robot.manualStop)}`
          : "Arduino UNO Q offline";

  return (
    <div className="mx-auto flex max-w-[1260px] flex-col gap-4 p-4 sm:p-5 md:p-6">
      {/* Dynamic Island Frosted Cockpit HUD Bar */}
      <header
        data-pyro-reveal
        aria-label="Robot status"
        className={cn(
          "lg-chrome lg-chromatic relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-[22px] px-4 py-2.5 sm:px-5 lg:rounded-full",
          !isSample && robot.manualStop
            ? "border-estop/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_18px_40px_-18px_rgba(229,72,77,0.45)]"
            : liveFireActive
              ? "border-ember/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.26),0_18px_44px_-18px_rgba(252,115,77,0.48)]"
              : "border-white/[0.14]",
        )}
      >
        <div className="flex min-w-[200px] flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span
            aria-hidden="true"
            className="relative flex size-2.5 shrink-0 items-center justify-center"
          >
            <ThermalPulseRing active={liveFireActive} tone="ember" />
            <span
              className={cn(
                "relative inline-flex size-2 rounded-full",
                isSample
                  ? "bg-ember"
                  : robot.manualStop
                    ? "lg-live-pulse bg-estop"
                    : t.fireActive
                      ? "bg-ember shadow-[0_0_10px_rgba(252,115,77,0.85)]"
                      : connected
                        ? "lg-live-pulse bg-ok"
                        : "bg-ink-3",
              )}
            />
          </span>

          <p className="truncate text-[14px] font-semibold tracking-[-0.015em] text-ink">
            {statusHeadline}
          </p>

          {!isSample && t.fireActive && t.confidence != null && (
            <span className="relative inline-flex shrink-0 items-center rounded-full bg-ember px-2.5 py-0.5 font-mono text-[11px] font-bold text-on-ink shadow-[0_4px_14px_-4px_rgba(252,115,77,0.65)]">
              <ThermalPulseRing active={liveFireActive} tone="ember" />
              <LiquidMetricNumber value={t.confidence} suffix="%" />
              <span className="ml-1">fire</span>
            </span>
          )}

          {low2sBattery && !t.fireActive && (
            <LiquidGlassPill tone="warn" dot size="xs" className="shrink-0 font-mono">
              Charge 2S ({t.batteryVoltageV?.toFixed(2)} V)
            </LiquidGlassPill>
          )}

          {isSample && (
            <span className="hidden text-[12.5px] text-ink-2 xl:inline">
              Switch to Live UNO Q for optical feed &amp; hardware drive
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LiquidSegmentedControl
            value={dataMode}
            onValueChange={setDataMode}
            options={DATA_MODE_OPTIONS}
            ariaLabel="Robot control data mode"
            size="xs"
          />
          <Link
            href="/dashboard/uno-q"
            className="lg-pill press inline-flex h-7 items-center gap-1 rounded-full px-3 text-[12px] font-medium text-ink hover:text-white"
          >
            UNO Q Studio
            <ArrowUpRight className="size-3.5 text-ink-2" />
          </Link>
        </div>
      </header>

      {/* Spatial Cockpit Two-Column Workspace */}
      <div className="grid gap-5 lg:grid-cols-[1.52fr_1fr] lg:items-start">
        <section aria-label="Camera and activity" className="flex flex-col gap-5">
          {/* Full-Bleed Optical Viewfinder */}
          <CameraPanel
            isSample={isSample}
            onSwitchLive={() => setDataMode("live")}
            unoqBaseUrl={unoqBaseUrl}
            targetStandoffFt={targetStandoffFt}
          />

          {/* Live UNO Q Telemetry Strip (single seamless Liquid Glass panel) */}
          <LiveUnoQTelemetryStrip
            isSample={isSample}
            connected={connected}
            manualStop={robot.manualStop}
            telemetry={t}
            standoffCm={robot.standoffCm}
            cameraFps={robot.camera.fps}
            targetStandoffCm={targetStandoffCm}
            targetStandoffFt={targetStandoffFt}
            confThresholdPct={confThresholdPct}
          />

          {/* Live 3D PyroBot Digital Twin (full-bleed viewport, zero HUD collisions) */}
          <div
            data-pyro-reveal
            data-specular
            className="lg-panel overflow-hidden rounded-[22px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-white/[0.10] bg-fill/80 text-brand">
                  <Box className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-bold tracking-[-0.02em] text-ink">
                      Live 3D Digital Twin
                    </h2>
                    <LiquidGlassPill
                      size="xs"
                      dot
                      pulse={liveFireActive}
                      tone={
                        isSample
                          ? "ember"
                          : robot.manualStop
                            ? "alert"
                            : t.fireActive
                              ? "ember"
                              : connected
                                ? "ok"
                                : "neutral"
                      }
                      className="font-mono text-[10.5px] font-semibold"
                    >
                      {isSample
                        ? "Studio"
                        : robot.manualStop
                          ? "Locked"
                          : t.fireActive
                            ? "Fire Track"
                            : connected
                              ? "Live Sync"
                              : "Standby"}
                    </LiquidGlassPill>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-2">
                    <span>4WD drive &amp; AEGIS-DRAG passive fire blanket</span>
                    <span className="font-mono text-[11px] text-ink-3 sm:hidden">
                      · Standoff {standoffDisplay}
                      {(motorLeftPct !== 0 || motorRightPct !== 0) &&
                        ` · M ${Math.round(motorLeftPct)}/${Math.round(motorRightPct)}%`}
                    </span>
                  </p>
                </div>
              </div>

              <LiquidSegmentedControl
                value={twinPreset}
                onValueChange={setTwinPreset}
                options={TWIN_CAMERA_PRESETS}
                ariaLabel="3D twin camera view"
                size="xs"
              />
            </div>

            <div className="relative bg-[#02070a]">
              <PyroBotTwin3D
                status={twinStatus}
                cameraPreset={twinPreset}
                className="h-[340px] rounded-none border-0 shadow-none sm:h-[380px]"
              />
              {/* Specular inner top rim on the 3D optical viewport */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.20)]"
              />
              {/* Bottom-right telemetry chips opposite the bottom-left orbit hint (zero collision with top-left badge) */}
              <div className="pointer-events-none absolute bottom-3 right-3 hidden items-center gap-1.5 font-mono text-[10.5px] sm:flex">
                <span className="rounded-full border border-white/[0.14] bg-[#02070a]/75 px-2.5 py-1 text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md">
                  Standoff <strong className="tabular font-semibold text-ink">{standoffDisplay}</strong>
                </span>
                {(motorLeftPct !== 0 || motorRightPct !== 0) && (
                  <span className="rounded-full border border-white/[0.14] bg-[#02070a]/75 px-2.5 py-1 text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md">
                    M{" "}
                    <strong className="tabular font-semibold text-ink">
                      {Math.round(motorLeftPct)}/{Math.round(motorRightPct)}%
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Live Alerts Panel */}
          <AlertsPanel alerts={robot.alerts} isSample={isSample} />
        </section>

        <section aria-label="Controls" className="flex flex-col gap-3.5">
          {/* Fixed-height E-STOP slot prevents vertical layout shift when toggling latched alert card */}
          <div data-pyro-reveal className="min-h-[108px]">
            {!isSample && robot.manualStop ? (
              <div
                data-specular
                className="lg-panel flex min-h-[108px] flex-col justify-between border-estop/50 bg-[linear-gradient(180deg,rgba(229,72,77,0.20)_0%,rgba(20,24,28,0.94)_100%)] px-4 py-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-[15.5px] font-bold tracking-[-0.02em] text-alert">
                      <OctagonX className="size-4.5 shrink-0" /> Pyro is stopped
                    </p>
                    <span className="rounded-full bg-[#c72e34] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-white">
                      Latched
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">
                    All 4WD drive motors are locked until a supervisor clears it.
                  </p>
                </div>
                {isSupervisor ? (
                  <button
                    type="button"
                    onClick={() => run("Pyro can move again", robot.clearEstop)}
                    className="press ios-cta-primary mt-2.5 h-9 w-full text-[13.5px]"
                  >
                    Clear the stop
                  </button>
                ) : (
                  <p className="mt-2.5 flex h-9 items-center rounded-xl border border-estop/25 bg-[#02070a]/55 px-3 text-[12.5px] font-medium text-ink">
                    Ask a supervisor to clear the E-stop.
                  </p>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (isSample) {
                    setNote({
                      tone: "err",
                      text: "Sample preview mode — switch to Live UNO Q to send hardware E-STOP.",
                    });
                    return;
                  }
                  void run("Pyro is stopped", robot.estop);
                }}
                className="press estop-dome flex h-[108px] w-full flex-col items-center justify-center rounded-full px-6 text-white"
              >
                <span className="flex items-center gap-3 text-[22px] font-extrabold uppercase leading-none tracking-[0.07em]">
                  <OctagonX className="size-8 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]" strokeWidth={2.25} />
                  Stop Pyro
                </span>
                <span className="mt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/85">
                  Emergency Hardware Cutoff
                </span>
              </button>
            )}
          </div>

          {/* Analog Drive Joystick (no duplicate E-STOP button — top dome owns E-STOP) */}
          <div data-pyro-reveal>
            <AnalogJoystick
              baseUrl={unoqBaseUrl}
              online={connected && !isSample}
              locked={!isSample && robot.manualStop}
              speedLimit={speedLimit}
              onSpeedChange={(lim) => {
                setSpeedLimit(lim);
                if (!isSample && connected && !robot.relayConnected) {
                  void postUnoQCommand("/api/config", { speed_limit: lim });
                }
              }}
              onDrive={
                robot.relayConnected
                  ? (throttle, steer, limit) => {
                      void robot.drive(throttle, steer, limit);
                    }
                  : undefined
              }
              onStop={
                robot.relayConnected
                  ? () => {
                      void robot.stopMotors();
                    }
                  : undefined
              }
            />
          </div>

          {/* Pause Drive Motors */}
          <div data-pyro-reveal>
            <ActionButton
              icon={Pause}
              label="Pause Pyro"
              sub="Stops all 4WD drive wheels immediately on the Arduino UNO Q."
              onClick={() => run("Pyro paused", robot.stopMotors)}
              disabled={robot.manualStop || !connected || isSample}
            />
          </div>

          {/* AEGIS-DRAG Passive Fire Blanket Hardware Spec Card (zero arm motors) */}
          <div
            data-pyro-reveal
            data-specular
            className="lg-panel border-ember/30 bg-[radial-gradient(90%_80%_at_50%_0%,rgba(252,115,77,0.12)_0%,rgba(20,24,28,0.92)_72%)] p-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-ember/35 bg-ember-soft text-ember">
                <ShieldCheck className="size-4.5" strokeWidth={2.1} />
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-bold tracking-[-0.015em] text-ink">
                  AEGIS-DRAG Passive Fire Blanket
                </p>
                <p className="font-mono text-[11px] font-medium text-ember">
                  Zero Arm Motors · 14×14&quot; EN 1869
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-2">
              100% passive yellow fiberglass fire blanket mounted on the Freenove 4WD car (zero arm motors). Drives at &ge;
              {confThresholdPct}% fire confidence to an exact {targetStandoffFt} ft ({targetStandoffCm.toFixed(2)} cm)
              camera-to-fire stop so the front yellow fire blanket covers the fire directly.
            </p>
          </div>

          {/* Direct Arduino UNO Q Link & AI Studio */}
          <div data-pyro-reveal data-specular className="lg-panel p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[15px] font-bold tracking-[-0.015em] text-ink">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-white/[0.10] bg-fill/80 text-brand">
                  <Cpu className="size-4" />
                </span>
                <span>Arduino UNO Q</span>
              </div>
              <LiquidGlassPill
                size="xs"
                dot
                pulse={!isSample && connected}
                tone={isSample ? "ember" : connected ? "ok" : "neutral"}
              >
                {isSample ? "Sample mode" : connected ? "UNO Q Live" : "UNO Q Offline"}
              </LiquidGlassPill>
            </div>
            <p className="mt-2.5 text-[13px] leading-relaxed text-ink-2">
              {isSample
                ? "You're in Sample preview mode. Switch back to Live UNO Q to control hardware, or configure models in UNO Q AI Studio."
                : connected
                  ? "Connected directly to live Arduino UNO Q hardware telemetry and camera."
                  : "Configure your Arduino UNO Q URL or load Atharv's .onnx models in UNO Q AI Studio."}
            </p>
            {unoqUrl && (
              <p
                className="lg-well mt-2.5 truncate rounded-xl px-3 py-1.5 font-mono text-[11.5px] text-ink-2"
                title={unoqUrl}
              >
                {unoqUrl}
              </p>
            )}
            <div className="mt-3.5 flex flex-col gap-2">
              {isSample && (
                <button
                  type="button"
                  onClick={() => setDataMode("live")}
                  className="press flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-[14px] font-semibold text-on-brand shadow-[0_8px_22px_-8px_rgba(2,151,222,0.65)] hover:brightness-105"
                >
                  Switch to Live UNO Q
                </button>
              )}
              <Link
                href="/dashboard/uno-q"
                className={cn(
                  "press flex h-11 w-full items-center justify-center gap-1.5 px-4 text-[14px]",
                  isSample ? "lg-pill rounded-full font-medium text-ink" : "ios-cta-primary",
                )}
              >
                Open UNO Q AI Studio
                <ArrowUpRight className="size-4" />
              </Link>
            </div>
          </div>

          {/* Supervisor only: optional Pyro Connect WebSocket relay */}
          {isSupervisor && (
            <details data-pyro-reveal data-specular className="lg-panel group">
              <summary className="flex cursor-pointer list-none select-none items-center justify-between px-5 py-4 text-[14.5px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2.5">
                  <span className="grid size-7 place-items-center rounded-lg border border-white/[0.10] bg-fill/80 text-ink-2">
                    <Radio className="size-3.5" />
                  </span>
                  Pyro Connect relay
                </span>
                <span className="flex items-center gap-2 text-[12px] font-medium text-ink-2">
                  {isSample
                    ? "Sample mode"
                    : connected
                      ? "UNO Q Live"
                      : robot.link === "connecting"
                        ? "Connecting…"
                        : "Optional"}
                  <ChevronDown className="size-4 text-ink-3 transition-transform duration-200 group-open:rotate-180" />
                </span>
              </summary>
              <div className="border-t border-white/[0.08]">
                <ConnectionPanel key={`${robot.serverUrl}|${robot.pairingCode}`} />
              </div>
            </details>
          )}
        </section>
      </div>

      {/* Floating Liquid Glass feedback toast (zero layout shift) */}
      {note && <FloatingToast note={note} onDismiss={() => setNote(null)} />}
    </div>
  );
}

function FloatingToast({
  note,
  onDismiss,
}: {
  note: { tone: "ok" | "err"; text: string };
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 14, scale: 0.96 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.34,
          ease: "power3.out",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [note, reducedMotion]);

  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      className={cn(
        "lg-sheet fixed bottom-20 right-4 z-50 flex max-w-[min(420px,calc(100vw-2rem))] items-center gap-3 rounded-2xl px-4 py-3 text-[13.5px] font-medium sm:bottom-5 sm:right-5",
        note.tone === "ok" ? "border-ok/40 text-ink" : "border-estop/45 text-ink",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full",
          note.tone === "ok"
            ? "bg-ok shadow-[0_0_10px_rgba(61,190,139,0.8)]"
            : "bg-estop shadow-[0_0_10px_rgba(229,72,77,0.85)]",
        )}
      />
      <span className="min-w-0 flex-1 leading-snug">{note.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="grid size-6 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-white/[0.08] hover:text-ink"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function CameraPanel({
  isSample,
  onSwitchLive,
  unoqBaseUrl,
  targetStandoffFt,
}: {
  isSample: boolean;
  onSwitchLive: () => void;
  unoqBaseUrl: string;
  targetStandoffFt: string;
}) {
  const robot = useRobot();
  const [now, setNow] = useState(0);
  const [streamNonce, setStreamNonce] = useState(0);
  const [studioSrc, setStudioSrc] = useState(STUDIO_RENDER_SRC);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (isSample) return;
    const id = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, [isSample]);

  const fresh = Boolean(robot.camera.at && (now === 0 || now - robot.camera.at < 6000));
  const showFeed = !isSample && Boolean(robot.roverConnected && robot.camera.src);
  const isRelayDataFrame = Boolean(robot.camera.src?.startsWith("data:"));
  const liveFireActive = !isSample && robot.telemetry.fireActive && !robot.manualStop;
  const fpsLabel = showFeed && robot.camera.fps != null && robot.camera.fps > 0 ? ` · ${robot.camera.fps.toFixed(1)} fps` : "";
  const bracketTone = !isSample && robot.manualStop
    ? "text-estop/80"
    : !isSample && robot.telemetry.fireActive
      ? "text-ember/80"
      : showFeed
        ? "text-brand/65"
        : "text-white/40";

  // Render HiDPI bounding boxes + calibrated distance (~X.XX ft / XX cm) directly over the live feed
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const drawOverlay = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 360;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (!showFeed) return;
      const [srcW, srcH] = robot.frameSize ?? [1280, 720];
      const scale = Math.min(w / srcW, h / srcH);
      const dispW = srcW * scale;
      const dispH = srcH * scale;
      const offX = (w - dispW) / 2;
      const offY = (h - dispH) / 2;

      const drawBox = (det: UnoQLiveDetection, stroke: string) => {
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
            ? ` · ~${(det.distance_ft ?? distCm / 30.48).toFixed(2)} ft (${Math.round(distCm)} cm)`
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

      for (const ob of robot.obstacleDetections) {
        drawBox(ob, ob.label === "person" ? "#F59E0B" : "#0297DE");
      }
      for (const fd of robot.fireDetections) {
        drawBox(fd, fd.label === "dangerous_fire" ? "#FC734D" : fd.label === "safe_candle_or_flame" ? "#2ECC71" : "#94A3B8");
      }
    };

    drawOverlay();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => drawOverlay());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [showFeed, robot.fireDetections, robot.obstacleDetections, robot.frameSize]);

  return (
    <div
      data-pyro-reveal
      className={cn(
        "relative aspect-video overflow-hidden rounded-[22px] border bg-[#02070a] shadow-[inset_0_1px_0_rgba(255,255,255,0.20),0_26px_54px_-26px_rgba(0,0,0,0.94)] transition-[border-color,box-shadow] duration-300",
        !isSample && robot.manualStop
          ? "border-estop/55"
          : liveFireActive
            ? "border-ember/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_26px_54px_-22px_rgba(252,115,77,0.42)]"
            : "border-white/[0.12]",
      )}
    >
      {showFeed ? (
        <>
          {isRelayDataFrame ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={robot.camera.src!} alt="Live camera feed from PyroBot relay" className="absolute inset-0 size-full object-contain" />
          ) : (
            <ZeroLagCamera baseUrl={unoqBaseUrl} streamNonce={streamNonce} objectFit="contain" />
          )}
          <canvas ref={overlayCanvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
        </>
      ) : (
        <>
          {/* Photorealistic Blender Cycles Studio Render for Sample & Offline Viewfinder */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={studioSrc}
            onError={() => {
              if (studioSrc !== STUDIO_RENDER_FALLBACK) setStudioSrc(STUDIO_RENDER_FALLBACK);
            }}
            alt={
              isSample
                ? `PyroBot with AEGIS-DRAG passive 14 by 14 inch yellow fiberglass fire blanket at ${targetStandoffFt} ft camera-to-fire stop`
                : "PyroBot hardware viewfinder standby preview"
            }
            className="absolute inset-0 size-full object-cover"
          />
          {/* Subtle Apple obsidian optical vignette keeping hardware hero crisp and HUD legible */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(2,7,10,0.60)_0%,rgba(2,7,10,0.10)_38%,rgba(2,7,10,0.20)_62%,rgba(2,7,10,0.88)_100%)]"
          />
        </>
      )}

      {/* Inner Specular Top Rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 rounded-[22px] shadow-[inset_0_1px_0_rgba(255,255,255,0.20)]"
      />

      {/* Precision Studio Viewfinder Corner Brackets */}
      <div aria-hidden="true" className={cn("pointer-events-none absolute inset-3 z-10", bracketTone)}>
        <svg className="absolute left-0 top-0 size-4" viewBox="0 0 16 16" fill="none">
          <path d="M1 12V4a3 3 0 0 1 3-3h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <svg className="absolute right-0 top-0 size-4" viewBox="0 0 16 16" fill="none">
          <path d="M4 1h8a3 3 0 0 1 3 3v8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <svg className="absolute bottom-0 left-0 size-4" viewBox="0 0 16 16" fill="none">
          <path d="M1 4v8a3 3 0 0 0 3 3h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <svg className="absolute bottom-0 right-0 size-4" viewBox="0 0 16 16" fill="none">
          <path d="M15 4v8a3 3 0 0 1-3 3H4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>

      {/* Top-Left Floating Liquid Glass Telemetry Badges */}
      <div className="absolute left-4 top-4 z-20 flex flex-wrap items-center gap-2">
        <span className="lg-chrome inline-flex items-center gap-2 rounded-full px-3 py-1 text-[12px] font-medium text-ink">
          <span
            className={cn(
              "size-2 rounded-full",
              isSample
                ? "bg-ember"
                : showFeed && fresh
                  ? "lg-live-pulse bg-estop"
                  : robot.roverConnected
                    ? "lg-live-pulse bg-brand"
                    : "bg-white/45",
            )}
          />
          {isSample
            ? "Sample studio · not live"
            : showFeed
              ? `UNO Q optical · live${fpsLabel}`
              : robot.roverConnected
                ? "UNO Q camera · waiting"
                : "UNO Q camera · offline"}
        </span>
        {!isSample && robot.manualStop && (
          <span className="rounded-full bg-[#c72e34] px-2.5 py-1 text-[11.5px] font-bold tracking-[0.04em] text-white shadow-[0_6px_16px_-4px_rgba(229,72,77,0.7)]">
            STOPPED
          </span>
        )}
        {!isSample && robot.telemetry.fireActive && (
          <span className="relative inline-flex items-center rounded-full bg-ember px-2.5 py-1 text-[11.5px] font-bold text-on-ink shadow-[0_6px_16px_-4px_rgba(252,115,77,0.6)]">
            <ThermalPulseRing active={liveFireActive} tone="ember" />
            Fire detected
          </span>
        )}
        {!isSample && robot.standoffCm != null && (
          <span className="tabular rounded-full border border-white/[0.16] bg-[#02070a]/72 px-2.5 py-1 font-mono text-[11.5px] font-semibold text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-md">
            ~{(robot.standoffCm / 30.48).toFixed(2)} ft ({Math.round(robot.standoffCm)} cm)
          </span>
        )}
        {isSample && (
          <span className="hidden rounded-full border border-white/[0.16] bg-[#02070a]/62 px-2.5 py-1 font-mono text-[10.5px] font-medium text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md sm:inline-flex">
            AEGIS-DRAG Passive · {targetStandoffFt} ft Stop
          </span>
        )}
      </div>

      {/* Bottom Floating Liquid Glass Action & Optical Strip */}
      {showFeed ? (
        <div className="absolute inset-x-4 bottom-4 z-20 flex items-center justify-between gap-2">
          <span className="pointer-events-none hidden rounded-full border border-white/[0.14] bg-[#02070a]/68 px-2.5 py-1 font-mono text-[10.5px] text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md sm:inline-flex">
            {robot.frameSize ? `${robot.frameSize[0]}×${robot.frameSize[1]} · ` : ""}
            {isRelayDataFrame ? "Relay stream" : "Zero-lag optical"}
          </span>
          {!isRelayDataFrame && (
            <button
              type="button"
              onClick={() => setStreamNonce((n) => n + 1)}
              aria-label="Refresh live camera stream"
              className="lg-pill press ml-auto inline-flex items-center gap-1.5 rounded-full bg-[#02070a]/72 px-3.5 py-1.5 text-[12px] font-medium text-ink"
            >
              <RefreshCw className="size-3.5" /> Refresh stream
            </button>
          )}
        </div>
      ) : (
        <div className="lg-sheet absolute inset-x-4 bottom-4 z-20 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-ink">
              {isSample
                ? "Studio AEGIS-DRAG Viewfinder"
                : robot.roverConnected
                  ? "Waiting for live camera frames from Arduino UNO Q…"
                  : "No live camera feed — Arduino UNO Q offline"}
            </p>
            <p className="truncate text-[11.5px] text-ink-2">
              {isSample
                ? "Switch to Live UNO Q for real-time YOLO fire & obstacle bounding boxes."
                : robot.roverConnected
                  ? "Hardware connected. Live optical frames will appear automatically."
                  : "Connect real hardware in UNO Q AI Studio or retry stream."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isSample ? (
              <button
                type="button"
                onClick={onSwitchLive}
                className="press rounded-full bg-brand px-3.5 py-1.5 text-[12px] font-semibold text-on-brand shadow-[0_6px_18px_-6px_rgba(2,151,222,0.7)] hover:brightness-105"
              >
                Switch to Live UNO Q
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setStreamNonce((n) => n + 1)}
                  aria-label="Retry live camera stream"
                  className="lg-pill press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium text-ink"
                >
                  <RefreshCw className="size-3.5" /> Retry
                </button>
                {!robot.roverConnected && (
                  <Link
                    href="/dashboard/uno-q"
                    className="press inline-flex items-center gap-1 rounded-full bg-brand px-3.5 py-1.5 text-[12px] font-semibold text-on-brand hover:brightness-105"
                  >
                    UNO Q AI Studio <ArrowUpRight className="size-3.5" />
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ConnectionPanel() {
  const robot = useRobot();
  const [url, setUrl] = useState(robot.serverUrl);
  const [code, setCode] = useState(robot.pairingCode);
  const [hint, setHint] = useState<string | null>(null);
  const connected = robot.roverConnected;

  return (
    <div className="p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] text-ink-2">Optional WebSocket relay for remote UNO Q rovers</p>
        <LiquidGlassPill size="xs" dot tone={connected ? "ok" : "neutral"}>
          {connected ? "UNO Q Live" : robot.link === "connecting" ? "Connecting…" : "UNO Q Offline"}
        </LiquidGlassPill>
      </div>

      <form
        className="mt-3.5 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          robot.connect(url.trim(), code.trim());
        }}
      >
        <label className="text-[12.5px] font-medium text-ink-2">
          Relay server address
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            inputMode="url"
            className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.12] bg-[#02070a]/70 px-3 text-[14px] text-ink outline-none transition-colors focus:border-brand/60"
          />
        </label>
        <label className="text-[12.5px] font-medium text-ink-2">
          Pairing code
          <div className="mt-1.5 flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="From the relay server window"
              autoComplete="off"
              className="h-10 min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-[#02070a]/70 px-3 font-mono text-[14px] uppercase tracking-[0.12em] text-ink outline-none transition-colors placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-3 focus:border-brand/60"
            />
            <button
              type="button"
              onClick={async () => {
                const c = await robot.discoverPairingCode(url.trim());
                if (c) setCode(c);
                setHint(c ? "Found the code on this computer's relay server." : "Couldn't find it. Copy it from the relay server window.");
              }}
              className="lg-pill press flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium text-ink"
            >
              <Search className="size-3.5" /> Find
            </button>
          </div>
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={!url || !code || robot.link === "connecting"}
            className="press flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-brand text-[14px] font-semibold text-on-brand hover:brightness-105 disabled:opacity-50"
          >
            <Plug className="size-4" /> {robot.link === "connecting" ? "Connecting…" : "Connect relay"}
          </button>
          {robot.relayConnected && (
            <button
              type="button"
              onClick={robot.disconnect}
              className="lg-pill press flex h-10 items-center justify-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium text-ink"
            >
              <Unplug className="size-4" /> Disconnect
            </button>
          )}
        </div>
        <details className="text-[12.5px] text-ink-2">
          <summary className="cursor-pointer select-none font-medium text-ink-2 hover:text-ink">
            How to connect via Pyro Connect relay
          </summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4">
            <li>
              In <code className="font-mono text-ink">WEB APP (PRANAV)/hero-site</code>, start the relay server and allow this site:
              <code
                suppressHydrationWarning
                className="mt-1 block break-all rounded-lg border border-white/[0.08] bg-[#02070a]/75 px-2.5 py-1.5 font-mono text-[11.5px] text-ink"
              >
                PYRO_ALLOWED_ORIGINS={typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"} node server/index.mjs
              </code>
            </li>
            <li>Copy the pairing code it prints (or press Find).</li>
            <li>
              Start the real rover client (<code className="font-mono text-ink">server/uno_q_client.py</code>) on the Arduino UNO Q, or connect directly in{" "}
              <Link href="/dashboard/uno-q" className="text-brand underline hover:brightness-110">
                UNO Q AI Studio
              </Link>
              .
            </li>
          </ol>
        </details>
      </form>
      {(robot.error || hint) && <p className="mt-2.5 text-[13px] text-ink-2">{robot.error ?? hint}</p>}
    </div>
  );
}

function formatSignedPct(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "0%";
  const rounded = Math.round(v);
  return rounded > 0 ? `+${rounded}%` : `${rounded}%`;
}

function LiveUnoQTelemetryStrip({
  isSample,
  connected,
  manualStop,
  telemetry,
  standoffCm,
  cameraFps,
  targetStandoffCm,
  targetStandoffFt,
  confThresholdPct,
}: {
  isSample: boolean;
  connected: boolean;
  manualStop: boolean;
  telemetry: Telemetry;
  standoffCm: number | null;
  cameraFps: number | null;
  targetStandoffCm: number;
  targetStandoffFt: string;
  confThresholdPct: number;
}) {
  const isLive = !isSample && connected;
  const actionLabel = isSample
    ? "SAMPLE STANDBY"
    : manualStop
      ? "E-STOP HALT"
      : isLive
        ? formatUnoQNavAction(telemetry.navAction ?? telemetry.status, targetStandoffCm)
        : "UNO Q OFFLINE";

  const directionSentence = isSample
    ? `Sample studio preview — switch to Live UNO Q for live TURN LEFT / TURN RIGHT / MOVE FORWARD guidance and ${targetStandoffFt} ft (${targetStandoffCm.toFixed(2)} cm) stop telemetry.`
    : manualStop
      ? "E-STOP latched on Arduino UNO Q — all 4WD drive motors hardware-locked at 0%."
      : isLive
        ? telemetry.directionText || "Streaming live Qualcomm Arduino UNO Q vision & steering telemetry."
        : "Connect Arduino UNO Q in UNO Q AI Studio to stream live steering, distance, ultrasonic, motor, and battery telemetry.";

  const motorsSub = !isLive
    ? isSample
      ? "4WD standby"
      : "Offline"
    : telemetry.motorsArmed === true
      ? "Motors armed"
      : telemetry.motorsArmed === false
        ? "Motors disarmed"
        : "4WD differential";

  const liveFps = telemetry.fps ?? cameraFps;
  const low2sBattery =
    isLive && telemetry.batteryVoltageV != null && telemetry.batteryVoltageV > 0 && telemetry.batteryVoltageV < 6.6;

  const batterySub = !isLive
    ? "Awaiting UNO Q"
    : low2sBattery
      ? "Charge 2S battery (<6.6 V)"
      : telemetry.batteryVoltageV != null && telemetry.batteryPct != null
        ? "2S 18650 live pack"
        : telemetry.batteryVoltageV != null
          ? "Live rail voltage"
          : "External / USB-C";

  const actionPillTone =
    manualStop && isLive
      ? "alert"
      : telemetry.fireActive && isLive
        ? "ember"
        : isLive
          ? "brand"
          : "neutral";

  const bearingRounded = telemetry.bearingDeg != null ? Math.round(telemetry.bearingDeg) : null;

  return (
    <div
      data-pyro-reveal
      data-specular
      aria-label="Live UNO Q Telemetry Strip"
      className={cn(
        "lg-panel overflow-hidden rounded-[22px]",
        manualStop && isLive
          ? "border-estop/45"
          : telemetry.fireActive && isLive
            ? "border-ember/45"
            : "border-white/[0.11]",
      )}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-white/[0.10] bg-fill/80 text-brand">
            <Compass className="size-4" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold tracking-[-0.02em] text-ink">
              Live UNO Q Telemetry
            </h2>
            <p className="text-[12px] text-ink-2">
              Steering, calibrated range, ultrasonic, motors &amp; power
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
          <LiquidGlassPill
            size="xs"
            dot
            pulse={telemetry.fireActive && isLive && !manualStop}
            tone={actionPillTone}
            className="font-bold"
          >
            {actionLabel}
          </LiquidGlassPill>
          {isLive && telemetry.motorsArmed != null && (
            <LiquidGlassPill size="xs" tone={telemetry.motorsArmed ? "ok" : "neutral"} className="font-semibold">
              {telemetry.motorsArmed ? "Motors armed" : "Disarmed"}
            </LiquidGlassPill>
          )}
        </div>
      </div>

      {/* Live Action & Exact UNO Q Direction Sentence (seamless hairline band, no nested card) */}
      <div className="flex flex-col gap-1.5 border-t border-white/[0.08] bg-[#02070a]/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-ink-3">Live action &amp; direction</p>
          <p className="mt-0.5 text-[13.5px] font-semibold leading-snug text-ink">{directionSentence}</p>
        </div>
        {isLive && telemetry.fireActive && telemetry.confidence != null && (
          <span className="shrink-0 self-start rounded-full bg-ember px-2.5 py-1 font-mono text-[11px] font-bold text-on-ink sm:self-center">
            <LiquidMetricNumber value={telemetry.confidence} suffix="%" /> fire lock
          </span>
        )}
      </div>

      {/* Seamless 8-Tile Telemetry Matrix with 1px Hairline Dividers */}
      <div className="grid grid-cols-2 gap-px border-t border-white/[0.08] bg-white/[0.08] sm:grid-cols-4">
        <div className="bg-[#14181c] px-3.5 py-3">
          <p className="text-[11px] font-medium text-ink-3">Fire distance</p>
          <p className={cn("tabular mt-1 font-mono text-[13.5px] font-bold", telemetry.fireActive && isLive ? "text-ember" : "text-ink")}>
            {isLive && standoffCm != null ? (
              <>
                <LiquidMetricNumber value={standoffCm / 30.48} decimals={2} prefix="~" suffix=" ft" />
                <span className="text-ink-3"> / </span>
                <LiquidMetricNumber value={Math.round(standoffCm)} suffix=" cm" />
              </>
            ) : isSample ? (
              `${targetStandoffFt} ft / ${targetStandoffCm.toFixed(2)} cm`
            ) : (
              "—"
            )}
          </p>
          <p className="tabular mt-0.5 text-[11px] text-ink-2">
            Stop {targetStandoffFt} ft ({targetStandoffCm.toFixed(2)} cm)
          </p>
        </div>

        <div className="bg-[#14181c] px-3.5 py-3">
          <p className="text-[11px] font-medium text-ink-3">Bearing</p>
          <p className="tabular mt-1 font-mono text-[14px] font-bold text-ink">
            {isLive && bearingRounded != null ? (
              <LiquidMetricNumber value={`${bearingRounded > 0 ? "+" : ""}${bearingRounded}°`} />
            ) : isSample ? (
              "0°"
            ) : (
              "—"
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-2">Target azimuth</p>
        </div>

        <div className="bg-[#14181c] px-3.5 py-3">
          <p className="text-[11px] font-medium text-ink-3">Ultrasonic</p>
          <p className="tabular mt-1 font-mono text-[14px] font-bold text-ink">
            {isLive && telemetry.ultrasonicCm != null ? (
              <LiquidMetricNumber value={Math.round(telemetry.ultrasonicCm)} suffix=" cm" />
            ) : (
              "—"
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-2">HC-SR04 front</p>
        </div>

        <div className="bg-[#14181c] px-3.5 py-3">
          <p className="text-[11px] font-medium text-ink-3">Motor drive</p>
          <p className="tabular mt-1 font-mono text-[13.5px] font-bold text-ink">
            {isLive ? (
              <>
                <span className="text-ink-3">L </span>
                <LiquidMetricNumber value={formatSignedPct(telemetry.motorLeftPct)} />
                <span className="text-ink-3"> · R </span>
                <LiquidMetricNumber value={formatSignedPct(telemetry.motorRightPct)} />
              </>
            ) : isSample ? (
              "L 0% · R 0%"
            ) : (
              "—"
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-2">{motorsSub}</p>
        </div>

        <div className="bg-[#14181c] px-3.5 py-3">
          <p className="text-[11px] font-medium text-ink-3">AI threshold</p>
          <p className="tabular mt-1 font-mono text-[14px] font-bold text-brand">
            <LiquidMetricNumber value={confThresholdPct} suffix="%" />
          </p>
          <p className="mt-0.5 text-[11px] text-ink-2">Fire lock gate</p>
        </div>

        <div className="bg-[#14181c] px-3.5 py-3">
          <p className="text-[11px] font-medium text-ink-3">Vision FPS</p>
          <p className="tabular mt-1 font-mono text-[14px] font-bold text-ink">
            {isLive && liveFps != null ? (
              <LiquidMetricNumber value={liveFps} decimals={1} suffix=" FPS" />
            ) : (
              "—"
            )}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-2">UNO Q camera</p>
        </div>

        <div className={cn("px-3.5 py-3", low2sBattery ? "bg-[#221b14]" : "bg-[#14181c]")}>
          <p className="text-[11px] font-medium text-ink-3">Battery</p>
          <p className={cn("tabular mt-1 font-mono text-[13.5px] font-bold", low2sBattery ? "text-warn" : "text-ink")}>
            {!isLive ? (
              "—"
            ) : telemetry.batteryVoltageV != null && telemetry.batteryPct != null ? (
              <>
                <LiquidMetricNumber value={telemetry.batteryVoltageV} decimals={2} suffix=" V" />
                <span className="text-ink-3"> · </span>
                <LiquidMetricNumber value={Math.round(telemetry.batteryPct)} suffix="%" />
              </>
            ) : telemetry.batteryVoltageV != null ? (
              <LiquidMetricNumber value={telemetry.batteryVoltageV} decimals={2} suffix=" V" />
            ) : telemetry.batteryPct != null ? (
              <LiquidMetricNumber value={Math.round(telemetry.batteryPct)} suffix="%" />
            ) : (
              "USB / N/A"
            )}
          </p>
          <p className={cn("mt-0.5 text-[11px]", low2sBattery ? "font-medium text-warn" : "text-ink-2")}>
            {batterySub}
          </p>
        </div>

        <div className="bg-[#14181c] px-3.5 py-3">
          <p className="text-[11px] font-medium text-ink-3">Stop target</p>
          <p className="tabular mt-1 font-mono text-[13.5px] font-bold text-ok">
            <LiquidMetricNumber value={Number(targetStandoffFt)} decimals={2} suffix=" ft" />
            <span className="font-normal text-ink-2">
              {" "}
              (<LiquidMetricNumber value={targetStandoffCm} decimals={2} suffix=" cm" />)
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-ink-2">AEGIS-DRAG stop</p>
        </div>
      </div>
    </div>
  );
}

function AlertsPanel({ alerts, isSample }: { alerts: RobotAlert[]; isSample: boolean }) {
  const tone: Record<RobotAlert["level"], string> = {
    fire: "bg-ember shadow-[0_0_10px_rgba(252,115,77,0.7)]",
    deploy: "bg-ember shadow-[0_0_10px_rgba(252,115,77,0.7)]",
    clear: "bg-ok shadow-[0_0_10px_rgba(61,190,139,0.65)]",
    estop: "bg-estop shadow-[0_0_10px_rgba(229,72,77,0.75)]",
    info: "bg-brand shadow-[0_0_8px_rgba(2,151,222,0.55)]",
  };

  return (
    <div data-pyro-reveal data-specular className="lg-panel overflow-hidden rounded-[22px]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl border border-white/[0.10] bg-fill/80 text-ink-2">
            <Bell className="size-4" />
          </span>
          <h2 className="text-[15px] font-bold tracking-[-0.02em] text-ink">
            {isSample ? "Hardware alerts (Sample preview)" : "Live hardware alerts"}
          </h2>
        </div>
        {!isSample && alerts.length > 0 && (
          <span className="tabular rounded-full border border-white/[0.10] bg-fill/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-2">
            {alerts.length}
          </span>
        )}
      </div>
      {isSample ? (
        <p className="px-5 py-4 text-[13.5px] text-ink-2">
          Switch to Live UNO Q to stream real hardware alerts from the Arduino UNO Q.
        </p>
      ) : alerts.length === 0 ? (
        <p className="px-5 py-4 text-[13.5px] text-ink-2">
          No alerts yet. Live events from the Arduino UNO Q show up here as they happen.
        </p>
      ) : (
        <ol className="max-h-[260px] divide-y divide-white/[0.07] overflow-y-auto px-5">
          {alerts.map((a) => {
            const d = new Date(a.timestamp);
            const timeLabel = Number.isNaN(d.getTime())
              ? a.timestamp || "—"
              : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
            return (
              <li key={a.id} className="msg-in flex items-start gap-3 py-3 text-[13.5px]">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", tone[a.level])} />
                <div className="min-w-0 flex-1">
                  <p className="text-ink">{a.message}</p>
                  <p className="tabular mt-0.5 font-mono text-[11.5px] text-ink-3">{timeLabel}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function ActionButton({
  icon: Icon,
  label,
  sub,
  onClick,
  disabled,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  sub?: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "ember";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-specular
      className={cn(
        "lg-panel press flex min-h-[68px] w-full items-center gap-3.5 px-4 py-3.5 text-left disabled:cursor-not-allowed disabled:opacity-40",
        tone === "ember" ? "border-ember/40 bg-ember-soft" : "border-white/[0.11] hover:border-white/[0.18]",
      )}
    >
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-xl border",
          tone === "ember"
            ? "border-ember/35 bg-ember-soft text-ember"
            : "border-white/[0.10] bg-fill/80 text-ink",
        )}
      >
        <Icon className="size-4.5" strokeWidth={2} />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold tracking-[-0.015em] text-ink">{label}</span>
        {sub && <span className="block text-[12.5px] text-ink-2">{sub}</span>}
      </span>
    </button>
  );
}
