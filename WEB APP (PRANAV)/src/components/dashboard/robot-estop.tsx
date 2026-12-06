"use client";

import { OctagonX } from "lucide-react";
import { useRobot, statusLabel } from "@/lib/robot";
import { useDataMode } from "@/lib/data-mode";
import { cn } from "@/lib/utils";

/** E-stop for the dashboard header, shown once the robot is paired in Live mode. One tap locks the robot. */
export function GlobalEstop() {
  const robot = useRobot();
  const { dataMode } = useDataMode();
  // Hide live E-STOP in Sample preview mode or until a rover is paired and online.
  if (dataMode === "sample" || robot.mode !== "live" || !robot.roverConnected) return null;

  if (robot.manualStop) {
    return (
      <div
        role="status"
        className="lg-tint-alert relative inline-flex items-center gap-2 rounded-full border border-estop/45 bg-estop/20 py-1 pl-3.5 pr-1.5 text-[12.5px] font-semibold tracking-[0.01em] text-[#ffe4e6] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_28px_-12px_rgba(229,72,77,0.75)]"
      >
        <span aria-hidden="true" className="relative flex size-2 shrink-0 items-center justify-center">
          <span className="absolute inline-flex size-full rounded-full bg-estop opacity-75 motion-safe:animate-ping" />
          <span className="relative inline-flex size-2 rounded-full bg-estop shadow-[0_0_8px_rgba(229,72,77,0.9)]" />
        </span>
        <OctagonX className="size-3.5 shrink-0 text-[#ffb4b8]" strokeWidth={2.25} aria-hidden="true" />
        <span className="whitespace-nowrap">E-STOP latched</span>
        <button
          type="button"
          onClick={() => {
            void robot.clearEstop();
          }}
          aria-label="Unlatch emergency stop"
          className="ml-0.5 inline-flex items-center rounded-full border border-white/30 bg-brand px-2.5 py-0.5 text-[11.5px] font-bold tracking-[0.02em] text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.96]"
        >
          Unlatch
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        void robot.estop();
      }}
      aria-label="Emergency stop the robot"
      className="relative inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-gradient-to-b from-[#f35a5f] via-[#e5484d] to-[#c4242b] px-3.5 py-1.5 text-[12.5px] font-bold uppercase tracking-[0.055em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38),inset_0_-2px_4px_rgba(92,10,14,0.45),0_10px_28px_-8px_rgba(229,72,77,0.82)] transition-[transform,filter,box-shadow] duration-150 ease-[var(--ease-out-quint)] [text-shadow:0_1px_2px_rgba(74,8,12,0.5)] hover:brightness-105 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.44),inset_0_-2px_4px_rgba(92,10,14,0.45),0_12px_32px_-6px_rgba(229,72,77,0.92)] active:scale-[0.96] motion-reduce:active:scale-100"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[3px] rounded-full border border-[#ff6b70]/40 opacity-75 motion-safe:animate-pulse"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 top-[1px] h-px bg-gradient-to-r from-transparent via-white/55 to-transparent"
      />
      <OctagonX className="relative z-10 size-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
      <span className="relative z-10">E-stop</span>
    </button>
  );
}

/** Shows real Arduino UNO Q hardware status in Live mode ("UNO Q Live" / "UNO Q Offline") or "Sample mode" in Sample preview mode. */
export function RobotModePill({ className }: { className?: string }) {
  const robot = useRobot();
  const { dataMode } = useDataMode();

  if (dataMode === "sample") {
    return (
      <span
        className={cn(
          "lg-pill tabular inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.07] px-2.5 py-1 text-[12px] font-medium text-ember ring-1 ring-inset ring-ember/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-[color,background-color,border-color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          className,
        )}
      >
        <span aria-hidden="true" className="relative flex size-2 shrink-0 items-center justify-center">
          <span className="relative inline-flex size-1.5 rounded-full bg-ember shadow-[0_0_8px_rgba(252,115,77,0.75)]" />
        </span>
        <span>Sample mode</span>
      </span>
    );
  }

  const connected = robot.roverConnected;
  const latched = robot.manualStop;
  const reconnecting = !connected && !latched && robot.link === "connecting";
  const showState = connected || latched || robot.telemetry.status !== "disconnected";

  const toneClasses = latched
    ? "lg-tint-alert ring-estop/40 text-[#ffb4b8]"
    : connected
      ? "ring-ok/25 text-ok"
      : "ring-warn/25 text-warn";

  const dotClasses = latched
    ? "bg-estop shadow-[0_0_8px_rgba(229,72,77,0.85)]"
    : connected
      ? "bg-ok shadow-[0_0_8px_rgba(61,190,139,0.85)]"
      : "bg-warn shadow-[0_0_8px_rgba(255,180,94,0.75)]";

  const haloClasses = latched
    ? "bg-estop/75 motion-safe:animate-ping"
    : connected
      ? "bg-ok/60 motion-safe:animate-ping"
      : reconnecting
        ? "bg-warn/65 motion-safe:animate-pulse"
        : "";

  return (
    <span
      className={cn(
        "lg-pill tabular inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.07] px-2.5 py-1 text-[12px] font-medium ring-1 ring-inset shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-[color,background-color,border-color,box-shadow,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        toneClasses,
        className,
      )}
    >
      <span aria-hidden="true" className="relative flex size-2 shrink-0 items-center justify-center">
        {haloClasses && <span className={cn("absolute inline-flex size-full rounded-full", haloClasses)} />}
        <span className={cn("relative inline-flex size-1.5 rounded-full transition-colors duration-300", dotClasses)} />
      </span>
      <span className="whitespace-nowrap">{connected ? "UNO Q Live" : "UNO Q Offline"}</span>
      {showState && (
        <span className={cn("whitespace-nowrap", latched ? "text-[#ffe4e6]" : "text-ink-2")}>
          · {statusLabel(robot.telemetry.status, robot.manualStop)}
        </span>
      )}
    </span>
  );
}
