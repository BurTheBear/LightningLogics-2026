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
  const isAssignedWatch = assignedZone?.status === "watch" || assignedZone?.status === "alert";

  const headerSlot = assignedZone ? (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="lg-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium text-ink">
          <Crosshair
            className={cn("size-3.5 shrink-0", isAssignedWatch ? "text-ember" : "text-brand")}
            aria-hidden="true"
          />
          {user.firstName} · {user.role}
        </span>
        <span
          className={cn(
            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
            isAssignedWatch ? "bg-ember text-on-ink" : "bg-brand text-on-brand",
          )}
        >
          {assignedZone.name} assigned
        </span>
      </div>

      {selectedZone !== assignedZone.id ? (
        <button
          type="button"
          onClick={() => handleSelectZone(assignedZone.id)}
          className={cn(
            "lg-pill press inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold text-ink motion-reduce:transform-none",
            isAssignedWatch
              ? "lg-tint-ember hover:border-ember/75"
              : "lg-tint-brand hover:border-brand/75",
          )}
        >
          Focus {assignedZone.name}
        </button>
      ) : (
        <span className="tabular text-[11px] text-ink-3">Station focused on floor</span>
      )}
    </>
  ) : (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="lg-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium text-ink">
          <Compass className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
          {user.role === "Supervisor" ? `${user.firstName} · Supervisor` : "Floor overview"}
        </span>
        <span aria-hidden="true" className="h-3 w-px bg-white/[0.12]" />
        <span className="tabular text-ink-2">All {zones.length} stations</span>
      </div>

      {watchZone &&
        (selectedZone !== watchZone.id ? (
          <button
            type="button"
            onClick={() => handleSelectZone(watchZone.id)}
            className="lg-pill lg-tint-ember press inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold text-ink hover:border-ember/75 motion-reduce:transform-none"
          >
            <Flame className="size-3 text-ember" aria-hidden="true" />
            Inspect {watchZone.name}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ember">
            <Flame className="size-3" aria-hidden="true" />
            Inspecting {watchZone.name}
          </span>
        ))}
    </>
  );

  return (
    <KitchenMap
      className={className}
      highlight={chefStation}
      selectedZone={selectedZone}
      onSelectZone={handleSelectZone}
      headerSlot={headerSlot}
    />
  );
}


