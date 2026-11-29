"use client";

import { useState } from "react";
import { StatusPill } from "@/components/dashboard/shell";
import { incidents, stationName } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

/** Incident log. Chefs start on "My station"; supervisors see everything. */
export function IncidentTable() {
  const { user, isSupervisor } = useDemoUser();
  const myStation = stationName(user.station);
  // The filter choice belongs to one user; switching people resets it to their default.
  const [choice, setChoice] = useState<{
    userId: string;
    mine: boolean;
  } | null>(null);
  const mineOnly = choice?.userId === user.id ? choice.mine : !isSupervisor;
  const setMineOnly = (mine: boolean) => setChoice({ userId: user.id, mine });

  const shown = mineOnly
    ? incidents.filter((i) => i.zone === myStation)
    : incidents;

  return (
    <>
      {!isSupervisor && (
        <div
          role="tablist"
          aria-label="Which incidents"
          className="mx-auto mb-4 flex max-w-[1200px] gap-1"
        >
          {[
            { mine: true, label: `My station (${myStation})` },
            { mine: false, label: "All stations" },
          ].map((t) => (
            <button
              key={t.label}
              role="tab"
              aria-selected={mineOnly === t.mine}
              onClick={() => setMineOnly(t.mine)}
              className={cn(
                "press rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors",
                mineOnly === t.mine
                  ? "bg-ink text-white"
                  : "border border-line text-ink-2 hover:text-ink",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="mx-auto max-w-[1200px] overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[860px] text-left text-[14px]">
          <thead className="bg-[#faf9f7] text-[12.5px] text-ink-2">
            <tr>
              {[
                "ID",
                "When",
                "Type",
                "Station",
                "What Pyro did",
                "Confirmed by",
                "AI confidence",
                "Status",
              ].map((h) => (
                <th key={h} scope="col" className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((i) => (
              <tr key={i.id} className="transition-colors hover:bg-[#fbfaf8]">
                <td className="tabular px-4 py-3.5 font-mono text-[12.5px] text-ink-2">
                  {i.id}
                </td>
                <td className="tabular whitespace-nowrap px-4 py-3.5">
                  {i.day}, {i.time}
                </td>
                <td className="px-4 py-3.5 font-medium">{i.kind}</td>
                <td className="px-4 py-3.5">{i.zone}</td>
                <td className="px-4 py-3.5 text-ink-2">{i.action}</td>
                <td className="px-4 py-3.5">{i.confirmedBy}</td>
                <td className="tabular px-4 py-3.5">
                  {Math.round(i.confidence * 100)}%
                </td>
                <td className="px-4 py-3.5">
                  <StatusPill
                    tone={
                      i.status === "Resolved"
                        ? "ok"
                        : i.status === "Watching"
                          ? "warn"
                          : "neutral"
                    }
                  >
                    {i.status}
                  </StatusPill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && (
        <p className="mx-auto mt-4 max-w-[1200px] text-[14px] text-ink-2">
          No incidents at {myStation} this week.
        </p>
      )}
    </>
  );
}
