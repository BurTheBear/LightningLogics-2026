"use client";

import { KitchenMap } from "@/components/kitchen-map";
import { useDemoUser } from "@/lib/demo-user";

/** Kitchen map that outlines the current demo chef's station. Supervisors see the plain map. */
export function MyKitchenMap(props: { className?: string; compact?: boolean }) {
  const { user } = useDemoUser();
  return <KitchenMap {...props} highlight={user.station === "all" ? undefined : user.station} />;
}
