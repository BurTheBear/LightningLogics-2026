"use client";

import { OctagonX } from "lucide-react";
import { useRobot, statusLabel } from "@/lib/robot";
import { cn } from "@/lib/utils";

/** E-stop for the dashboard header, shown once the robot is paired. One tap locks the robot. */
export function GlobalEstop() {
  const robot = useRobot();
  // Nothing to stop until a rover is paired and online (same as the iPhone app).
  if (robot.mode !== "live" || !robot.roverConnected) return null;
  if (robot.manualStop) {
    return (
      <span role="status" className="flex items-center gap-1.5 rounded-full bg-estop px-3.5 py-1.5 text-[13px] font-semibold text-white">
        <OctagonX className="size-4" /> E-stop on
      </span>
    );
  }
  return (
    <button
      onClick={() => robot.estop()}
      aria-label="Emergency stop the robot"
      className="press flex items-center gap-1.5 rounded-full bg-estop px-3.5 py-1.5 text-[13px] font-bold uppercase tracking-[0.05em] text-white shadow-[0_4px_14px_-4px_rgba(220,38,38,0.7)] hover:brightness-110"
    >
      <OctagonX className="size-4" /> E-stop
    </button>
  );
}

/** "Live · PyroBot" / "Demo robot" plus the robot's current state. */
export function RobotModePill({ className }: { className?: string }) {
  const robot = useRobot();
  const live = robot.mode === "live";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", live ? "bg-ok-soft text-ok" : "bg-line/60 text-ink-2", className)}>
      <span className={cn("size-1.5 rounded-full", live ? "bg-ok" : "bg-ink-3")} />
      {live ? "Live" : "Demo robot"} · {statusLabel(robot.telemetry.status, robot.manualStop)}
    </span>
  );
}
