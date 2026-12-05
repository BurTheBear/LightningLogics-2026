"use client";

import { useEffect, useMemo, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import { StatusPill } from "@/components/dashboard/shell";
import { useDataMode } from "@/lib/data-mode";
import { incidents as sampleIncidents, stationName } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { useLiveIncidents } from "@/lib/live-events";
import { fetchUnoQSnapshot, type UnoQLiveSnapshot } from "@/lib/uno-q-live";
import { cn } from "@/lib/utils";

type RealIncidentRow = {
  id: string;
  when: string;
  kind: string;
  zone: string;
  action: string;
  confirmedBy: string;
  confidence: string;
  status: string;
  tone: "ok" | "warn" | "alert" | "neutral";
  sortMs: number;
};

function formatEventTime(ts: string): { label: string; sortMs: number } {
  const parsed = Date.parse(ts);
  if (Number.isNaN(parsed)) {
    return { label: ts || "—", sortMs: 0 };
  }
  const d = new Date(parsed);
  const label = d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
  return { label, sortMs: parsed };
}

function classifyUnoQEvent(
  level: string,
  message: string,
): { kind: string; status: string; tone: RealIncidentRow["tone"] } {
  const lvl = (level || "").toLowerCase();
  const kind = /e-?stop|manual stop/i.test(message)
    ? "E-STOP"
    : /blanket|deploy|arm/i.test(message)
      ? "Blanket"
      : /fire/i.test(message)
        ? "Fire"
        : /smoke/i.test(message)
          ? "Smoke"
          : /person|human|obstacle/i.test(message)
            ? "Obstacle"
            : lvl === "error" || lvl === "alert"
              ? "Alert"
              : lvl === "warn" || lvl === "warning"
                ? "Warning"
                : "Board event";

  if (lvl === "error" || lvl === "alert" || lvl === "critical" || lvl === "danger") {
    return { kind, status: "Alert", tone: "alert" };
  }
  if (lvl === "warn" || lvl === "warning") {
    return { kind, status: "Watching", tone: "warn" };
  }
  if (lvl === "ok" || lvl === "success" || lvl === "resolved") {
    return { kind, status: "Resolved", tone: "ok" };
  }
  return { kind, status: "Logged", tone: "neutral" };
}

/** Incident log: in Live mode shows strictly real live incidents + Arduino UNO Q event_log; in Sample mode shows sample kitchen incidents. */
export function IncidentTable() {
  const { dataMode, setDataMode } = useDataMode();
  const isSample = dataMode === "sample";
  const { user, isSupervisor } = useDemoUser();
  const liveIncidents = useLiveIncidents();
  const [snap, setSnap] = useState<UnoQLiveSnapshot | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);

  const myStation = stationName(user.station);
  const hasSingleStation = user.station !== "all";
  // The filter choice belongs to one user; switching people resets it to their default.
  const [choice, setChoice] = useState<{
    userId: string;
    mine: boolean;
  } | null>(null);
  const mineOnly = hasSingleStation ? (choice?.userId === user.id ? choice.mine : !isSupervisor) : false;
  const setMineOnly = (mine: boolean) => setChoice({ userId: user.id, mine });

  useEffect(() => {
    if (isSample) return;
    let active = true;
    let inFlight = false;
    const poll = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      let data: UnoQLiveSnapshot | null = null;
      try {
        data = await fetchUnoQSnapshot(3200);
      } finally {
        inFlight = false;
      }
      if (!active) return;
      setSnap(data);
      setCheckedOnce(true);
    };
    void poll();
    const id = window.setInterval(() => void poll(), 2000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [isSample]);

  const allRows = useMemo<RealIncidentRow[]>(() => {
    if (isSample) {
      return sampleIncidents.map((inc, idx) => ({
        id: inc.id,
        when: `${inc.day}, ${inc.time}`,
        kind: inc.kind,
        zone: inc.zone,
        action: inc.action,
        confirmedBy: inc.confirmedBy,
        confidence: `${Math.round(inc.confidence * 100)}%`,
        status: inc.status,
        tone:
          inc.status === "Resolved"
            ? "ok"
            : inc.status === "Watching"
              ? "warn"
              : "neutral",
        sortMs: sampleIncidents.length - idx,
      }));
    }

    const fromLive: RealIncidentRow[] = liveIncidents.map((inc, idx) => ({
      id: inc.id,
      when: `${inc.day}, ${inc.time}`,
      kind: inc.kind,
      zone: inc.zone,
      action: inc.action,
      confirmedBy: inc.confirmedBy,
      confidence: `${Math.round(inc.confidence * 100)}%`,
      status: inc.status,
      tone:
        inc.status === "Resolved"
          ? "ok"
          : inc.status === "Watching"
            ? "warn"
            : "neutral",
      sortMs: Number.MAX_SAFE_INTEGER - idx,
    }));

    const unoqEvents = snap?.event_log ?? [];
    const boardZone = snap?.config.zone || "Arduino UNO Q";
    const boardName = snap?.board || "Qualcomm Arduino UNO Q";

    const fromUnoQ: RealIncidentRow[] = (() => {
      const seenKeys = new Map<string, number>();
      return unoqEvents
        .map((ev, idx) => {
          const { label, sortMs } = formatEventTime(ev.timestamp);
          const { kind, status, tone } = classifyUnoQEvent(ev.level, ev.message);
          const confMatch = ev.message.match(/(\d{1,3})%/);
          const baseKey = `UNOQ-${ev.timestamp}-${ev.message.slice(0, 24)}`;
          const dup = seenKeys.get(baseKey) ?? 0;
          seenKeys.set(baseKey, dup + 1);
          const stableId = dup === 0 ? baseKey : `${baseKey}-${dup}`;
          return {
            id: stableId,
            when: label,
            kind,
            zone: boardZone,
            action: ev.message,
            confirmedBy: boardName,
            confidence: confMatch ? `${confMatch[1]}%` : "—",
            status,
            tone,
            sortMs: sortMs || idx,
          };
        })
        .sort((a, b) => b.sortMs - a.sortMs);
    })();

    return [...fromLive, ...fromUnoQ];
  }, [isSample, liveIncidents, snap]);

  const shown = mineOnly
    ? allRows.filter((i) => i.zone.toLowerCase() === myStation.toLowerCase())
    : allRows;

  return (
    <>
      <div className="mx-auto mb-4 flex max-w-[1200px] flex-wrap items-center justify-between gap-3">
        {hasSingleStation ? (
          <div
            role="tablist"
            aria-label="Which incidents"
            className="flex gap-1"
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
                    ? "bg-brand text-on-brand"
                    : "border border-line text-ink-2 hover:text-ink",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-2 text-[12.5px] text-ink-2">
          {isSample ? (
            <>
              <StatusPill tone="warn">Sample mode</StatusPill>
              <span>Showing sample kitchen incidents</span>
              <button
                type="button"
                onClick={() => setDataMode("live")}
                className="press rounded-full border border-line px-2.5 py-0.5 text-[12px] font-medium text-ink hover:bg-fill"
              >
                Switch to Live
              </button>
            </>
          ) : snap ? (
            <>
              <Wifi className="size-3.5 text-ok" />
              <span>
                Live feed from {snap.board || "Qualcomm Arduino UNO Q"} ({allRows.length} real{" "}
                {allRows.length === 1 ? "event" : "events"})
              </span>
            </>
          ) : (
            <>
              <WifiOff className="size-3.5 text-ink-3" />
              <span>
                {checkedOnce ? "Arduino UNO Q Offline" : "Checking Arduino UNO Q…"}
              </span>
            </>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="mx-auto max-w-[1200px] rounded-2xl border border-dashed border-line bg-fill/40 px-6 py-12 text-center">
          <p className="text-[15px] font-medium text-ink">
            {isSample
              ? `No sample incidents at ${myStation} this week.`
              : allRows.length === 0
                ? "No real incidents recorded yet — live events from your Arduino UNO Q appear here."
                : `No real incidents recorded at ${myStation} yet.`}
          </p>
          {allRows.length > 0 && mineOnly && (
            <button
              type="button"
              onClick={() => setMineOnly(false)}
              className="press mt-3 rounded-full border border-line bg-surface px-4 py-1.5 text-[13px] font-medium text-ink hover:bg-fill"
            >
              Show all {allRows.length} {isSample ? "sample" : "real"} events
            </button>
          )}
          {!isSample && allRows.length === 0 && (
            <button
              type="button"
              onClick={() => setDataMode("sample")}
              className="press mt-3 rounded-full border border-line bg-surface px-4 py-1.5 text-[13px] font-medium text-ink-2 hover:bg-fill hover:text-ink"
            >
              Preview sample incidents
            </button>
          )}
        </div>
      ) : (
        <div className="mx-auto max-w-[1200px] overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[860px] text-left text-[14px]">
            <thead className="bg-fill text-[12.5px] text-ink-2">
              <tr>
                {[
                  "ID",
                  "When",
                  "Type",
                  "Station",
                  "What Pyro did",
                  isSample ? "Checked by" : "Source / Checked by",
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
                <tr key={i.id} className="transition-colors hover:bg-fill">
                  <td
                    title={i.id}
                    className="tabular max-w-[190px] truncate px-4 py-3.5 font-mono text-[12.5px] text-ink-2"
                  >
                    {i.id}
                  </td>
                  <td className="tabular whitespace-nowrap px-4 py-3.5">
                    {i.when}
                  </td>
                  <td className="px-4 py-3.5 font-medium">{i.kind}</td>
                  <td className="px-4 py-3.5">{i.zone}</td>
                  <td className="px-4 py-3.5 text-ink-2">{i.action}</td>
                  <td className="px-4 py-3.5">{i.confirmedBy}</td>
                  <td className="tabular px-4 py-3.5">{i.confidence}</td>
                  <td className="px-4 py-3.5">
                    <StatusPill tone={i.tone}>{i.status}</StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mx-auto mt-4 max-w-[1200px] text-[13px] text-ink-3">
        {isSample
          ? "Sample mode data. Switch to Live UNO Q in the top bar for real Arduino UNO Q hardware events."
          : "Live mode shows real incidents from this session and live events from your Arduino UNO Q."}
      </p>
    </>
  );
}

