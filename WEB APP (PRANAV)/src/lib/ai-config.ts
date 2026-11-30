// One place for the AI's confidence thresholds (0–1).
// How sure the AI vision model is decides how a station shows on the map:
//   below `watch`            → ignored (clear)
//   `watch` up to `alert`    → yellow "watch" (somewhat sure — a person should look)
//   `alert` and above        → red "alert"
// Even at "alert", Pyro never lays the blanket on its own: a person must tap Confirm.

import type { ZoneStatus } from "@/lib/demo-data";

export const CONFIDENCE_THRESHOLDS = {
  watch: 0.5,
  alert: 0.8,
} as const;

/** Map status for one AI detection, from how sure the AI is. */
export function statusForConfidence(confidence: number): ZoneStatus {
  if (confidence >= CONFIDENCE_THRESHOLDS.alert) return "alert";
  if (confidence >= CONFIDENCE_THRESHOLDS.watch) return "watch";
  return "clear";
}

const rank: Record<ZoneStatus, number> = { clear: 0, watch: 1, alert: 2 };

/** The more serious of two statuses. */
export function worseStatus(a: ZoneStatus, b: ZoneStatus): ZoneStatus {
  return rank[a] >= rank[b] ? a : b;
}
