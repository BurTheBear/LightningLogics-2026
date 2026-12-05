"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  Box,
  ChevronDown,
  Cpu,
  OctagonX,
  Pause,
  Plug,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import { useRobot, statusLabel, type RobotAlert, type Telemetry } from "@/lib/robot";
import { useDataMode } from "@/lib/data-mode";
import {
  getSavedUnoQUrl,
  getDefaultUnoQUrl,
  subscribeUnoQUrl,
  syncUnoQDefaultTunnelOnce,
  type UnoQLiveDetection,
} from "@/lib/uno-q-live";
import { ZeroLagCamera } from "@/components/dashboard/zero-lag-camera";
import { AnalogJoystick } from "@/components/dashboard/analog-joystick";
import type { PyroBotTwinStatus, TwinCameraPreset } from "@/components/dashboard/pyrobot-twin-3d";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

const PyroBotTwin3D = dynamic(
  () => import("@/components/dashboard/pyrobot-twin-3d").then((m) => m.PyroBotTwin3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[340px] w-full flex-col items-center justify-center gap-2.5 rounded-[16px] border border-white/[0.08] bg-[#02070a] sm:h-[380px]">
        <div className="size-7 animate-spin rounded-full border-2 border-white/15 border-t-brand" />
        <span className="font-mono text-[11px] tracking-[0.08em] text-ink-2">
          INITIALIZING 3D PYROBOT TWIN…
        </span>
      </div>
    ),
  },
);

const TWIN_CAMERA_PRESETS: ReadonlyArray<{ id: TwinCameraPreset; label: string }> = [
  { id: "hero", label: "Hero" },
  { id: "chase", label: "Chase" },
  { id: "overhead", label: "Top" },
];

const STUDIO_RENDER_SRC = "/renders/pyro-deploy-action.png";
const STUDIO_RENDER_FALLBACK = "/media/pyro-kitchen-2-deploy.webp";

type ExtendedTelemetry = Telemetry & {
  motorLeftPct?: number;
  motorRightPct?: number;
};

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
  const t: ExtendedTelemetry = robot.telemetry;
  const isSample = dataMode === "sample";
  const connected = robot.roverConnected;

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
          standoff_cm: 30.5,
          person_clear: true,
          ready_to_deploy: false,
          is_dangerous_fire: false,
        },
        obstacle_detections: [],
      };
    }

    const primaryFire =
      robot.fireDetections.find((d) => d.label === "dangerous_fire") ?? robot.fireDetections[0];
    let bearingDeg = 0;
    if (primaryFire) {
      const frameW = robot.frameSize?.[0] ?? 1280;
      const cx =
        primaryFire.center_xy?.[0] ?? (primaryFire.bbox_xyxy[0] + primaryFire.bbox_xyxy[2]) * 0.5;
      bearingDeg = Math.max(-44, Math.min(44, (cx / Math.max(1, frameW) - 0.5) * 2 * 32.5));
    }

    const action = robot.manualStop
      ? "ESTOP_HALT"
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
          t.fireActive && !robot.manualStop && robot.standoffCm != null && robot.standoffCm <= 45,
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
    robot.manualStop,
    robot.standoffCm,
    robot.frameSize,
    robot.fireDetections,
    robot.obstacleDetections,
  ]);

  const battery = t.batteryPct != null ? `${Math.round(t.batteryPct)}%` : "—";
  const standoffDisplay =
    robot.standoffCm != null
      ? `~${(robot.standoffCm / 30.48).toFixed(1)} ft`
      : isSample
        ? "1.0 ft"
        : "—";
  const standoffSub =
    robot.standoffCm != null
      ? `${Math.round(robot.standoffCm)} cm live`
      : isSample
        ? "30.5 cm target"
        : "No lock";

  return (
    <div className="mx-auto grid max-w-[1260px] gap-5 p-4 sm:p-5 md:p-6 lg:grid-cols-[1.52fr_1fr] lg:items-start">
      <section aria-label="Camera and activity" className="flex flex-col gap-5">
        {/* Hardware Command Status Banner */}
        {isSample ? (
          <div
            data-pyro-reveal
            data-specular
            className="apple-glass-card border-ember/35 p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <span className="ios-hero-badge border-ember/35 bg-ember-soft text-[11.5px] text-ember">
                  <span className="size-1.5 rounded-full bg-ember" />
                  Sample studio preview
                </span>
                <p className="mt-2.5 text-[18px] font-bold tracking-[-0.025em] text-ink">
                  Sample preview mode
                </p>
                <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-ink-2">
                  Showing photorealistic studio hardware preview. Switch to Live UNO Q for real optical feed, telemetry, and hardware controls.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDataMode("live")}
                  className="press h-10 rounded-full bg-brand px-4 text-[13.5px] font-semibold text-on-brand shadow-[0_8px_24px_-8px_rgba(2,151,222,0.7)] hover:brightness-105"
                >
                  Switch to Live UNO Q
                </button>
                <Link
                  href="/dashboard/uno-q"
                  className="press obsidian-pill inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium text-ink"
                >
                  UNO Q AI Studio <ArrowUpRight className="size-3.5" />
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div
            data-pyro-reveal
            data-specular
            className={cn(
              "apple-glass-card p-5",
              robot.manualStop
                ? "border-estop/45"
                : t.fireActive
                  ? "border-ember/45"
                  : connected
                    ? "border-white/[0.13]"
                    : "border-white/[0.10]",
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "ios-hero-badge text-[11.5px]",
                      robot.manualStop
                        ? "border-estop/45 bg-alert-soft text-alert"
                        : t.fireActive
                          ? "border-ember/45 bg-ember-soft text-ember"
                          : connected
                            ? "border-ok/35 bg-ok-soft text-ok"
                            : "border-white/[0.14] bg-white/[0.06] text-ink-2",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        robot.manualStop
                          ? "bg-estop"
                          : t.fireActive
                            ? "animate-pulse bg-ember"
                            : connected
                              ? "animate-pulse bg-ok"
                              : "bg-ink-3",
                      )}
                    />
                    {robot.manualStop
                      ? "E-STOP Latched"
                      : t.fireActive
                        ? "Active Fire Alert"
                        : connected
                          ? "UNO Q Live"
                          : "UNO Q Offline"}
                  </span>
                  {t.fireActive && t.confidence != null && (
                    <span className="rounded-full bg-ember px-2.5 py-0.5 font-mono text-[11px] font-bold text-on-ink">
                      {t.confidence}% FIRE CONFIDENCE
                    </span>
                  )}
                </div>
                <p className="mt-2.5 text-[18px] font-bold tracking-[-0.025em] text-ink">
                  {t.fireActive ? "Pyro sees a fire. " : ""}
                  {connected ? statusLabel(t.status, robot.manualStop) : "Arduino UNO Q offline"}
                </p>
              </div>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium",
                  connected
                    ? "border-ok/30 bg-ok-soft text-ok"
                    : "border-white/[0.10] bg-fill/80 text-ink-2",
                )}
              >
                <Activity className="size-3.5" />
                {connected ? "Direct Hardware Link" : "Standby"}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="apple-metric-tile px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-ink-3">Standoff</p>
                <p className="tabular mt-0.5 font-mono text-[15px] font-semibold text-ink">{standoffDisplay}</p>
                <p className="tabular text-[11px] text-ink-2">{standoffSub}</p>
              </div>
              <div className="apple-metric-tile px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-ink-3">Suppression</p>
                <p className={cn("mt-0.5 font-mono text-[14.5px] font-semibold", connected ? "text-ember" : "text-ink")}>
                  AEGIS-DRAG
                </p>
                <p className="text-[11px] text-ink-2">Zero arm motors</p>
              </div>
              <div className="apple-metric-tile px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-ink-3">Fire Blanket</p>
                <p className={cn("mt-0.5 text-[14.5px] font-semibold", connected ? "text-ok" : "text-ink")}>
                  {connected ? "Passive Ready" : "Passive Sled"}
                </p>
                <p className="text-[11px] text-ink-2">14×14&quot; EN 1869</p>
              </div>
              <div className="apple-metric-tile px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.07em] text-ink-3">
                  {t.fireActive && t.confidence != null ? "Fire Lock" : "Battery"}
                </p>
                <p
                  className={cn(
                    "tabular mt-0.5 font-mono text-[15px] font-semibold",
                    t.fireActive && t.confidence != null ? "text-ember" : "text-ink",
                  )}
                >
                  {t.fireActive && t.confidence != null ? `${t.confidence}%` : battery}
                </p>
                <p className="text-[11px] text-ink-2">
                  {t.fireActive && t.confidence != null ? "Vision confidence" : "Rover pack"}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Cinema-Grade Apple Studio Viewfinder */}
        <CameraPanel isSample={isSample} onSwitchLive={() => setDataMode("live")} unoqBaseUrl={unoqBaseUrl} />

        {/* Live 3D PyroBot Digital Twin Card */}
        <div
          data-pyro-reveal
          data-specular
          className="apple-glass-card flex flex-col gap-3.5 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="grid size-8 place-items-center rounded-xl border border-white/[0.12] bg-fill/80 text-brand">
                <Box className="size-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[15.5px] font-bold tracking-[-0.02em] text-ink">
                    Live 3D Digital Twin
                  </h2>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold",
                      isSample
                        ? "border-ember/30 bg-ember-soft text-ember"
                        : robot.manualStop
                          ? "border-estop/40 bg-alert-soft text-alert"
                          : t.fireActive
                            ? "border-ember/40 bg-ember-soft text-ember"
                            : connected
                              ? "border-ok/30 bg-ok-soft text-ok"
                              : "border-white/[0.10] bg-fill text-ink-2",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        isSample
                          ? "bg-ember"
                          : robot.manualStop
                            ? "bg-estop"
                            : t.fireActive
                              ? "animate-pulse bg-ember"
                              : connected
                                ? "bg-ok"
                                : "bg-ink-3",
                      )}
                    />
                    {isSample
                      ? "STUDIO"
                      : robot.manualStop
                        ? "LOCKED"
                        : t.fireActive
                          ? "FIRE TRACK"
                          : connected
                            ? "LIVE SYNC"
                            : "STANDBY"}
                  </span>
                </div>
                <p className="text-[12px] text-ink-2">
                  Real-time kinematic twin synced to 4WD drive, AEGIS-DRAG passive fire blanket &amp; standoff telemetry
                </p>
              </div>
            </div>

            {/* Compact Hero / Chase / Top Liquid Glass Preset Selector */}
            <div
              role="group"
              aria-label="3D twin camera view"
              className="obsidian-pill inline-flex items-center rounded-full p-0.5 text-[11.5px] font-semibold"
            >
              {TWIN_CAMERA_PRESETS.map((opt) => {
                const active = twinPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTwinPreset(opt.id)}
                    className={cn(
                      "press rounded-full px-3 py-1 transition-[color,background-color,box-shadow] duration-200",
                      active
                        ? "bg-brand text-on-brand shadow-[0_4px_14px_-4px_rgba(2,151,222,0.68)]"
                        : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-[16px]">
            <PyroBotTwin3D
              status={twinStatus}
              cameraPreset={twinPreset}
              className="h-[340px] rounded-[16px] border-white/[0.09] sm:h-[380px]"
            />
            <div className="pointer-events-none absolute right-3 top-3 flex flex-wrap items-center justify-end gap-1.5 font-mono text-[11px]">
              <span className="rounded-full border border-ember/35 bg-[#02070a]/75 px-2.5 py-1 text-ember backdrop-blur-md">
                AEGIS-DRAG <strong className="text-ink">Passive</strong>
              </span>
              <span className="rounded-full border border-white/[0.12] bg-[#02070a]/75 px-2.5 py-1 text-ink-2 backdrop-blur-md">
                STANDOFF <strong className="text-ink">{standoffDisplay}</strong>
              </span>
              {(motorLeftPct !== 0 || motorRightPct !== 0) && (
                <span className="rounded-full border border-white/[0.12] bg-[#02070a]/75 px-2.5 py-1 text-ink-2 backdrop-blur-md">
                  M <strong className="text-ink">{Math.round(motorLeftPct)}/{Math.round(motorRightPct)}%</strong>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Live Alerts Panel */}
        <AlertsPanel alerts={robot.alerts} isSample={isSample} />
      </section>

      <section aria-label="Controls" className="flex flex-col gap-3.5">
        {/* E-STOP: anyone — Sculpted Hardware Dome (Clear panel strictly gated behind !isSample) */}
        {!isSample && robot.manualStop ? (
          <div
            data-pyro-reveal
            data-specular
            className="apple-glass-card border-estop/50 bg-[linear-gradient(180deg,rgba(229,72,77,0.20)_0%,rgba(20,24,28,0.92)_100%)] p-5"
          >
            <p className="flex items-center gap-2 text-[16.5px] font-bold tracking-[-0.02em] text-alert">
              <OctagonX className="size-5" /> Pyro is stopped
            </p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">
              All 4WD drive motors are locked until a supervisor clears it.
            </p>
            {isSupervisor ? (
              <button
                onClick={() => run("Pyro can move again", robot.clearEstop)}
                className="press ios-cta-primary mt-3.5 h-11 w-full text-[14.5px]"
              >
                Clear the stop
              </button>
            ) : (
              <p className="mt-3 rounded-xl border border-estop/25 bg-[#02070a]/50 px-3 py-2 text-[13px] font-medium text-ink">
                Ask a supervisor to clear the E-stop.
              </p>
            )}
          </div>
        ) : (
          <div data-pyro-reveal>
            <button
              onClick={() => {
                if (isSample) {
                  setNote({ tone: "err", text: "Sample preview mode — switch to Live UNO Q to send hardware E-STOP." });
                  return;
                }
                void run("Pyro is stopped", robot.estop);
              }}
              className="press estop-dome flex h-24 w-full flex-col items-center justify-center rounded-full px-6 text-white"
            >
              <span className="flex items-center gap-3 text-[22px] font-extrabold uppercase tracking-[0.07em] leading-none">
                <OctagonX className="size-8 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]" strokeWidth={2.25} />
                Stop Pyro
              </span>
              <span className="mt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/85">
                Emergency Hardware Cutoff
              </span>
            </button>
          </div>
        )}

        {/* Analog Drive Joystick */}
        <div data-pyro-reveal>
          <AnalogJoystick
            baseUrl={unoqBaseUrl}
            online={connected && !isSample}
            locked={!isSample && robot.manualStop}
            onEstop={() => void run("Pyro is stopped", robot.estop)}
            onDrive={
              robot.relayConnected
                ? (throttle, steer, speedLimit) => {
                    void robot.drive(throttle, steer, speedLimit);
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

        {/* AEGIS-DRAG Passive Fire Blanket Hardware Spec Card (zero arm motors) */}
        <div
          data-pyro-reveal
          data-specular
          className="apple-glass-card border-ember/35 bg-[radial-gradient(90%_80%_at_50%_0%,rgba(252,115,77,0.14)_0%,rgba(20,24,28,0.92)_70%)] p-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-ember/35 bg-ember-soft text-ember">
              <ShieldCheck className="size-4.5" strokeWidth={2.1} />
            </span>
            <div className="min-w-0">
              <p className="text-[14.5px] font-bold tracking-[-0.015em] text-ink">
                AEGIS-DRAG Passive Fire Blanket
              </p>
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ember">
                Zero Arm Motors · 14×14&quot; EN 1869
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-2">
            100% passive rear floor-dragging fiberglass sled mounted behind the Freenove 4WD car. Drives to 1.0 ft (30.5 cm) standoff at &ge;50% fire confidence or glides smoothly across flames via joystick drive.
          </p>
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

        {note && (
          <p
            role="status"
            className={cn(
              "msg-in rounded-xl border px-3.5 py-2.5 text-[13.5px] font-medium backdrop-blur-md",
              note.tone === "ok"
                ? "border-ok/30 bg-ok-soft text-ok"
                : "border-estop/35 bg-alert-soft text-alert",
            )}
          >
            {note.text}
          </p>
        )}

        {/* Direct Arduino UNO Q Link & AI Studio */}
        <div data-pyro-reveal data-specular className="apple-glass-card mt-0.5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[15px] font-bold tracking-[-0.015em] text-ink">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-white/[0.12] bg-fill/80 text-brand">
                <Cpu className="size-4" />
              </span>
              <span>Arduino UNO Q</span>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                isSample
                  ? "border-ember/30 bg-ember-soft text-ember"
                  : connected
                    ? "border-ok/30 bg-ok-soft text-ok"
                    : "border-white/[0.10] bg-fill text-ink-2",
              )}
            >
              {isSample ? "Sample mode" : connected ? "UNO Q Live" : "UNO Q Offline"}
            </span>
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
              className="mt-2.5 truncate rounded-xl border border-white/[0.08] bg-[#02070a]/65 px-3 py-1.5 font-mono text-[11.5px] text-ink-2"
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
                isSample ? "obsidian-pill rounded-full font-medium text-ink" : "ios-cta-primary",
              )}
            >
              Open UNO Q AI Studio
              <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </div>

        {/* Supervisor only: optional Pyro Connect WebSocket relay */}
        {isSupervisor && (
          <details data-pyro-reveal data-specular className="apple-glass-card group">
            <summary className="flex cursor-pointer list-none select-none items-center justify-between px-5 py-4 text-[14.5px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2.5">
                <span className="grid size-7 place-items-center rounded-lg border border-white/[0.10] bg-fill/80 text-ink-2">
                  <Radio className="size-3.5" />
                </span>
                Pyro Connect relay
              </span>
              <span className="flex items-center gap-2 text-[12px] font-medium text-ink-2">
                {isSample ? "Sample mode" : connected ? "UNO Q Live" : robot.link === "connecting" ? "Connecting…" : "Optional"}
                <ChevronDown className="size-4 text-ink-3 transition-transform duration-200 group-open:rotate-180" />
              </span>
            </summary>
            <div className="-mt-1 border-t border-white/[0.08]">
              <ConnectionPanel key={`${robot.serverUrl}|${robot.pairingCode}`} />
            </div>
          </details>
        )}
      </section>
    </div>
  );
}

function CameraPanel({
  isSample,
  onSwitchLive,
  unoqBaseUrl,
}: {
  isSample: boolean;
  onSwitchLive: () => void;
  unoqBaseUrl: string;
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
  const fpsLabel = showFeed && robot.camera.fps != null && robot.camera.fps > 0 ? ` · ${robot.camera.fps.toFixed(1)} fps` : "";
  const bracketTone = !isSample && robot.manualStop
    ? "text-estop/80"
    : !isSample && robot.telemetry.fireActive
      ? "text-ember/80"
      : showFeed
        ? "text-brand/65"
        : "text-white/40";

  // Render HiDPI bounding boxes + calibrated distance (~X.X ft / XX cm) directly over the live feed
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
    <div data-pyro-reveal data-specular className="apple-glass-card p-1.5">
      <div className="relative aspect-video overflow-hidden rounded-[17px] border border-white/[0.08] bg-[#02070a]">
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
                  ? "PyroBot with AEGIS-DRAG passive 14 by 14 inch fiberglass fire blanket at 1.0 ft standoff"
                  : "PyroBot hardware viewfinder standby preview"
              }
              className="absolute inset-0 size-full object-cover"
            />
            {/* Subtle Apple obsidian optical vignette keeping hardware hero crisp and HUD legible */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(2,7,10,0.62)_0%,rgba(2,7,10,0.12)_38%,rgba(2,7,10,0.22)_62%,rgba(2,7,10,0.88)_100%)]"
            />
          </>
        )}

        {/* Precision Studio Viewfinder Corner Brackets */}
        <div aria-hidden className={cn("pointer-events-none absolute inset-2.5", bracketTone)}>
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
        <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
          <span className="ios-hero-badge border-white/[0.16] bg-[#02070a]/65 px-3 py-1 text-[12px] font-medium text-ink">
            <span
              className={cn(
                "size-2 rounded-full",
                isSample
                  ? "bg-ember"
                  : showFeed && fresh
                    ? "animate-pulse bg-estop"
                    : robot.roverConnected
                      ? "animate-pulse bg-brand"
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
            <span className="rounded-full bg-estop px-2.5 py-1 text-[11.5px] font-bold tracking-[0.04em] text-white shadow-[0_6px_16px_-4px_rgba(229,72,77,0.7)]">
              STOPPED
            </span>
          )}
          {!isSample && robot.telemetry.fireActive && (
            <span className="rounded-full bg-ember px-2.5 py-1 text-[11.5px] font-bold text-on-ink shadow-[0_6px_16px_-4px_rgba(252,115,77,0.6)]">
              Fire detected
            </span>
          )}
          {!isSample && robot.standoffCm != null && (
            <span className="tabular rounded-full border border-white/[0.14] bg-[#02070a]/70 px-2.5 py-1 font-mono text-[11.5px] font-semibold text-ink backdrop-blur-md">
              ~{(robot.standoffCm / 30.48).toFixed(1)} ft ({Math.round(robot.standoffCm)} cm)
            </span>
          )}
          {isSample && (
            <span className="hidden rounded-full border border-white/[0.14] bg-[#02070a]/60 px-2.5 py-1 font-mono text-[10.5px] font-medium tracking-[0.04em] text-ink-2 backdrop-blur-md sm:inline-flex">
              AEGIS-DRAG PASSIVE · 1.0 FT STANDOFF
            </span>
          )}
        </div>

        {/* Bottom Floating Liquid Glass Action & Optical Strip */}
        {showFeed ? (
          <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-2">
            <span className="pointer-events-none hidden rounded-full border border-white/[0.12] bg-[#02070a]/65 px-2.5 py-1 font-mono text-[10.5px] text-ink-2 backdrop-blur-md sm:inline-flex">
              {robot.frameSize ? `${robot.frameSize[0]}×${robot.frameSize[1]} · ` : ""}
              {isRelayDataFrame ? "RELAY STREAM" : "ZERO-LAG OPTICAL"}
            </span>
            {!isRelayDataFrame && (
              <button
                type="button"
                onClick={() => setStreamNonce((n) => n + 1)}
                aria-label="Refresh live camera stream"
                className="press obsidian-pill ml-auto inline-flex items-center gap-1.5 rounded-full bg-[#02070a]/75 px-3.5 py-1.5 text-[12px] font-medium text-ink"
              >
                <RefreshCw className="size-3.5" /> Refresh stream
              </button>
            )}
          </div>
        ) : (
          <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/[0.13] bg-[#02070a]/72 px-3.5 py-2.5 backdrop-blur-xl">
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
                    className="press obsidian-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium text-ink"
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
        <span
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
            connected
              ? "border-ok/30 bg-ok-soft text-ok"
              : "border-white/[0.10] bg-fill text-ink-2",
          )}
        >
          {connected ? "UNO Q Live" : robot.link === "connecting" ? "Connecting…" : "UNO Q Offline"}
        </span>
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
              className="press obsidian-pill flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium text-ink"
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
              className="press obsidian-pill flex h-10 items-center justify-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium text-ink"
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

function AlertsPanel({ alerts, isSample }: { alerts: RobotAlert[]; isSample: boolean }) {
  const tone: Record<RobotAlert["level"], string> = {
    fire: "bg-ember shadow-[0_0_10px_rgba(252,115,77,0.7)]",
    deploy: "bg-ember shadow-[0_0_10px_rgba(252,115,77,0.7)]",
    clear: "bg-ok shadow-[0_0_10px_rgba(61,190,139,0.65)]",
    estop: "bg-estop shadow-[0_0_10px_rgba(229,72,77,0.75)]",
    info: "bg-brand shadow-[0_0_8px_rgba(2,151,222,0.55)]",
  };

  return (
    <div data-pyro-reveal data-specular className="apple-glass-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl border border-white/[0.12] bg-fill/80 text-ink-2">
            <Bell className="size-4" />
          </span>
          <h2 className="text-[15.5px] font-bold tracking-[-0.02em] text-ink">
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
        <p className="mt-3 text-[13.5px] text-ink-2">
          Switch to Live UNO Q to stream real hardware alerts from the Arduino UNO Q.
        </p>
      ) : alerts.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-ink-2">
          No alerts yet. Live events from the Arduino UNO Q show up here as they happen.
        </p>
      ) : (
        <ol className="mt-3.5 max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
          {alerts.map((a) => {
            const d = new Date(a.timestamp);
            const timeLabel = Number.isNaN(d.getTime())
              ? a.timestamp || "—"
              : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
            return (
              <li
                key={a.id}
                className="msg-in flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[13.5px]"
              >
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
        "apple-glass-card press flex min-h-[68px] w-full items-center gap-3.5 px-4 py-3.5 text-left disabled:cursor-not-allowed disabled:opacity-40",
        tone === "ember" ? "border-ember/40 bg-ember-soft" : "border-white/[0.11]",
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
