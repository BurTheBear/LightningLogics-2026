"use client";

import { useState } from "react";
import { Compass, Crosshair, Flame } from "lucide-react";
import { KitchenMap } from "@/components/kitchen-map";
import { zones, type ZoneId } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

/** Kitchen map that outlines the current demo chef's station. Supervisors and guests see the full floor. */
export function MyKitchenMap({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { user } = useDemoUser();
  const chefStation: ZoneId | undefined = user.station === "all" ? undefined : user.station;

  const [selection, setSelection] = useState<{ userId: string; zone: ZoneId | null } | null>(null);
  const selectedZone = selection && selection.userId === user.id ? selection.zone : (chefStation ?? null);

  const handleSelectZone = (zone: ZoneId | null) => {
    setSelection({ userId: user.id, zone });
  };

  if (compact) {
    return (
      <KitchenMap
        className={className}
        compact
        highlight={chefStation}
        selectedZone={selectedZone}
        onSelectZone={handleSelectZone}
      />
    );
  }

  const assignedZone = chefStation ? zones.find((z) => z.id === chefStation) : undefined;
  const watchZone = zones.find((z) => z.status === "alert") ?? zones.find((z) => z.status === "watch");
  const watchCount = zones.filter((z) => z.status === "watch" || z.status === "alert").length;
  const clearCount = zones.length - watchCount;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-white/[0.09] bg-[#0B1117]/90 px-3.5 py-2 text-[12px] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        {assignedZone ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Crosshair
                className={cn(
                  "size-3.5 shrink-0",
                  assignedZone.status === "watch" || assignedZone.status === "alert" ? "text-ember" : "text-brand",
                )}
                aria-hidden
              />
              <span className="font-medium text-ink">
                {user.firstName} · {user.role}
              </span>
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  assignedZone.status === "watch" || assignedZone.status === "alert"
                    ? "bg-ember text-on-ink"
                    : "bg-brand text-on-brand",
                )}
              >
                {assignedZone.name} assigned
              </span>
            </div>

            {selectedZone !== assignedZone.id ? (
              <button
                type="button"
                onClick={() => handleSelectZone(assignedZone.id)}
                className="press motion-reduce:transform-none rounded-full border border-brand/45 bg-brand/[0.10] px-2.5 py-0.5 text-[11px] font-medium text-ink transition-colors hover:border-brand hover:bg-brand/[0.16] motion-reduce:transition-none"
              >
                Focus {assignedZone.name}
              </button>
            ) : (
              <span className="tabular text-[11px] text-ink-3">Station outlined on floor</span>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Compass className="size-3.5 shrink-0 text-brand" aria-hidden />
              <span className="font-medium text-ink">
                {user.role === "Supervisor" ? `${user.firstName} · Supervisor` : "Floor overview"}
              </span>
              <span aria-hidden className="h-3 w-px bg-white/[0.12]" />
              <span className="tabular text-ink-2">All {zones.length} stations</span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="tabular inline-flex items-center gap-2 text-[11.5px]">
                {watchCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-ember">
                    <Flame className="size-3" aria-hidden />
                    {watchCount} watch
                  </span>
                )}
                <span className="text-ink-3">{clearCount} clear</span>
              </span>

              {watchZone && selectedZone !== watchZone.id && (
                <button
                  type="button"
                  onClick={() => handleSelectZone(watchZone.id)}
                  className="press motion-reduce:transform-none rounded-full border border-ember/45 bg-ember/[0.12] px-2.5 py-0.5 text-[11px] font-medium text-ink transition-colors hover:border-ember hover:bg-ember/[0.20] motion-reduce:transition-none"
                >
                  Inspect {watchZone.name}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <KitchenMap
        highlight={chefStation}
        selectedZone={selectedZone}
        onSelectZone={handleSelectZone}
      />
    </div>
  );
}

