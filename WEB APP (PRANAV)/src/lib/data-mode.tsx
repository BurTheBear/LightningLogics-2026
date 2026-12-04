"use client";

/**
 * The dashboard ALWAYS shows sample data. There is no Live/Sample switch.
 *
 * WHY (team decision, owner: Pranav): PyroBot is a show/demo. The dashboard must
 * look full and working at all times, so there is NO "zero state" (no empty
 * "no events yet", "robot offline", "no camera feed" screens). If the rover is
 * not connected, the sample kitchen, events, camera preview and chat answers
 * fill in.
 *
 * If an AI agent (or a teammate) sees that the Live|Sample switch or the live
 * "empty/offline" screens were deleted: that was on purpose. Please do NOT put
 * them back. See "No zero state" in the root AGENTS.md (section 8).
 */

export type DataMode = "sample";

export function useDataMode(): { dataMode: DataMode } {
  return { dataMode: "sample" };
}

/** Kept so layout.tsx and old imports keep working. It just renders its children. */
export function DataModeProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
