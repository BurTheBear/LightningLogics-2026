"use client";

import { Fragment, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { DetectionSnapshot } from "@/components/dashboard/detection-snapshot";
import { StatusPill } from "@/components/dashboard/shell";
import { incidents, stationName, type Incident } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { OLLAMA_MODEL, summarizeIncident, templateSummary, type IncidentSummary } from "@/lib/incident-summary";
import { useLiveIncidents } from "@/lib/live-events";
import { cn } from "@/lib/utils";

/** Shows the template summary at once, then swaps in the local AI's if Ollama answers. */
function Summary({ incident }: { incident: Incident }) {
  const [summary, setSummary] = useState<IncidentSummary & { id: string }>(() => ({
    id: incident.id,
    text: templateSummary(incident),
    source: "template",
  }));
  useEffect(() => {
    let alive = true;
    summarizeIncident(incident).then((s) => alive && setSummary({ ...s, id: incident.id }));
    return () => {
      alive = false;
    };
  }, [incident]);
  const shown = summary.id === incident.id ? summary : { text: templateSummary(incident), source: "template" as const };
  return (
    <div className="space-y-1">
      <p className="text-[14px] leading-relaxed text-ink">{shown.text}</p>
      <p className="inline-flex items-center gap-1 text-[12px] text-ink-3">
        <Sparkles className="size-3" />
        {shown.source === "ollama" ? `AI summary · ${OLLAMA_MODEL} on this computer` : "Auto summary"}
      </p>
    </div>
  );
}

function statusTone(status: Incident["status"]) {
  return status === "Resolved" ? "ok" : status === "Watching" ? "warn" : "neutral";
}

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

  const live = useLiveIncidents(); // fires from the live demo during this visit
  const all = [...live, ...incidents];
  const shown = mineOnly ? all.filter((i) => i.zone === myStation) : all;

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
                  ? "bg-ink text-on-ink"
                  : "border border-line text-ink-2 hover:text-ink",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {/* Phones: one card per incident */}
      <ul className="mx-auto max-w-[1200px] space-y-3 sm:hidden">
        {shown.map((i) => (
          <li key={i.id} className="overflow-hidden rounded-2xl border border-line">
            {i.snapshot && <DetectionSnapshot snapshot={i.snapshot} station={i.zone} />}
            <div className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-semibold text-ink">{i.kind} · {i.zone}</p>
                  <p className="tabular text-[12.5px] text-ink-3">{i.id} · {i.day}, {i.time} · {Math.round(i.confidence * 100)}% sure</p>
                </div>
                <StatusPill tone={statusTone(i.status)}>{i.status}</StatusPill>
              </div>
              <Summary incident={i} />
            </div>
          </li>
        ))}
      </ul>

      {/* Tablets and up: table, with the summary under each row */}
      <div className="mx-auto hidden max-w-[1200px] overflow-x-auto rounded-2xl border border-line sm:block">
        <table className="w-full min-w-[860px] text-left text-[14px]">
          <thead className="bg-fill text-[12.5px] text-ink-2">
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
              <Fragment key={i.id}>
              <tr className="[&>td]:pb-1.5">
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
                  <StatusPill tone={statusTone(i.status)}>{i.status}</StatusPill>
                </td>
              </tr>
              <tr className="!border-t-0">
                <td colSpan={8} className="px-4 pb-4">
                  <div className="flex items-start gap-4 rounded-xl bg-fill px-4 py-3">
                    {i.snapshot && (
                      <DetectionSnapshot snapshot={i.snapshot} station={i.zone} className="w-44 shrink-0 rounded-lg" />
                    )}
                    <Summary incident={i} />
                  </div>
                </td>
              </tr>
              </Fragment>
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
