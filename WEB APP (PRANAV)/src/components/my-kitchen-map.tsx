"use client";

import { KitchenMap, MapLegend } from "@/components/kitchen-map";
import { incidents, zones, zoneStatus } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { useLiveIncidents } from "@/lib/live-events";

/**
 * Kitchen map that outlines the current demo chef's station. Supervisors see the plain map.
 * Station colours come from open alerts (demo + live) and the thresholds in src/lib/ai-config.ts.
 */
export function MyKitchenMap(props: { className?: string; compact?: boolean }) {
  const { user } = useDemoUser();
  const live = useLiveIncidents();
  const all = [...live, ...incidents];
  const statuses = Object.fromEntries(zones.map((z) => [z.id, zoneStatus(z.name, all)]));
  return (
    <>
      <KitchenMap {...props} statuses={statuses} highlight={user.station === "all" ? undefined : user.station} />
      <MapLegend className="mt-3" />
    </>
  );
}
