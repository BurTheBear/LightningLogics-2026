"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { Activity, CheckCircle2, Flame, ShieldAlert, Wifi, WifiOff, Wind } from "lucide-react";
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

function AnimatedCount({ value }: { value: number }) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const prevRef = useRef<number>(0);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      el.textContent = String(value);
      prevRef.current = value;
      return;
    }

    const proxy = { val: prevRef.current };
    const tween = gsap.to(proxy, {
      val: value,
      duration: 0.72,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = String(Math.round(proxy.val));
      },
      onComplete: () => {
        el.textContent = String(value);
        prevRef.current = value;
      },
    });

    return () => {
      prevRef.current = Math.round(proxy.val);
      tween.kill();
    };
  }, [value]);

  return (
    <span ref={spanRef} className="tabular">
      {value}
    </span>
  );
}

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

function extractAiConfidence(message: string): string {
  if (!/\b(fire|flame|smoke|ai|conf(?:idence)?|danger(?:ous)?|detect(?:ed|ion)?|verifier)\b/i.test(message)) {
    return "—";
  }
  const scrubbed = message.replace(/\b(?:battery|motors?|wheels?|speed|cap|[LR])\s*[:=]?\s*[+-]?\d{1,3}%/gi, " ");
  const confMatch = scrubbed.match(/\b(\d{1,3})%/);
  if (!confMatch) return "—";
  const num = Number(confMatch[1]);
  return Number.isFinite(num) && num >= 0 && num <= 100 ? `${num}%` : "—";
}

function classifyUnoQEvent(
  level: string,
  message: string,
): { kind: string; status: string; tone: RealIncidentRow["tone"] } {
  const lvl = (level || "").toLowerCase();
  const isCleared = lvl === "ok" || lvl === "clear" || lvl === "success" || lvl === "resolved" || /\bcleared?\b/i.test(message);
  const kind = /e-?stop|manual stop/i.test(message)
    ? "E-STOP"
    : /blanket|aegis-drag|drag/i.test(message)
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

  if (isCleared) {
    return { kind, status: "Resolved", tone: "ok" };
  }
  if (lvl === "error" || lvl === "alert" || lvl === "critical" || lvl === "danger") {
    return { kind, status: "Alert", tone: "alert" };
  }
  if (lvl === "warn" || lvl === "warning") {
    return { kind, status: "Watching", tone: "warn" };
  }
  return { kind, status: "Logged", tone: "neutral" };
}

function kindBadgeTone(kind: string): string {
  const k = kind.toLowerCase();
  if (k === "fire") return "border-ember/30 bg-ember/[0.12] text-ember";
  if (k === "e-stop" || k === "alert") return "border-alert/30 bg-alert-soft text-alert";
  if (k === "smoke" || k === "warning") return "border-warn/30 bg-warn-soft text-warn";
  if (k === "blanket") return "border-brand/30 bg-brand/[0.12] text-brand";
  return "border-white/[0.10] bg-white/[0.05] text-ink";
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
          const confidence = extractAiConfidence(ev.message);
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
            confidence,
            status,
            tone,
            sortMs: sortMs || idx,
          };
        })
        .sort((a, b) => b.sortMs - a.sortMs);
    })();

    return [...fromLive, ...fromUnoQ];
  }, [isSample, liveIncidents, snap]);

  const shown = useMemo(
    () =>
      mineOnly
        ? allRows.filter((i) => i.zone.toLowerCase() === myStation.toLowerCase())
        : allRows,
    [allRows, mineOnly, myStation],
  );

  const summary = useMemo(() => {
    let fires = 0;
    let smoke = 0;
    let resolved = 0;
    for (const row of shown) {
      const kind = row.kind.toLowerCase();
      if (kind === "fire") fires += 1;
      if (kind === "smoke") smoke += 1;
      if (row.status.toLowerCase() === "resolved") resolved += 1;
    }
    return {
      total: shown.length,
      fires,
      smoke,
      resolved,
    };
  }, [shown]);

  const metricTiles = [
    {
      label: "Total events",
      value: summary.total,
      icon: Activity,
      iconClass: "border-brand/25 bg-brand/[0.12] text-brand",
      valueClass: "text-ink",
    },
    {
      label: "Fires",
      value: summary.fires,
      icon: Flame,
      iconClass: "border-ember/25 bg-ember/[0.12] text-ember",
      valueClass: summary.fires > 0 ? "text-ember" : "text-ink",
    },
    {
      label: "Smoke",
      value: summary.smoke,
      icon: Wind,
      iconClass: "border-warn/25 bg-warn-soft text-warn",
      valueClass: summary.smoke > 0 ? "text-warn" : "text-ink",
    },
    {
      label: "Resolved",
      value: summary.resolved,
      icon: CheckCircle2,
      iconClass: "border-ok/25 bg-ok-soft text-ok",
      valueClass: summary.resolved > 0 ? "text-ok" : "text-ink",
    },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      {/* Apple Keynote Hero Strip */}
      <section data-pyro-reveal className="apple-glass-hero p-6 sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-0 w-full select-none overflow-hidden sm:w-[58%] lg:w-[50%]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/renders/pyro-deploy-action.png"
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center opacity-[0.34] [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.45)_34%,#000_78%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.45)_34%,#000_78%)]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0c1116] via-[#0c1116]/50 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0a0e12]/80 via-transparent to-transparent" />
        </div>

        <div className="relative z-10">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-[600px]">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[clamp(1.35rem,2.2vw,1.85rem)] font-bold tracking-[-0.03em] text-ink">
                  Incident timeline
                </h2>
                {isSample ? (
                  <StatusPill tone="warn">Sample mode</StatusPill>
                ) : snap ? (
                  <StatusPill tone="ok">Live · UNO Q</StatusPill>
                ) : (
                  <StatusPill tone="neutral">
                    {checkedOnce ? "UNO Q Offline" : "Checking UNO Q…"}
                  </StatusPill>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13.5px] text-ink-2">
                {isSample ? (
                  <>
                    <span>Showing sample kitchen incidents</span>
                    <button
                      type="button"
                      onClick={() => setDataMode("live")}
                      className="press obsidian-pill rounded-full px-3 py-1 text-[12px] font-medium text-ink"
                    >
                      Switch to Live
                    </button>
                  </>
                ) : snap ? (
                  <>
                    <Wifi className="size-3.5 shrink-0 text-ok" />
                    <span>
                      Live feed from {snap.board || "Qualcomm Arduino UNO Q"} ({allRows.length} real{" "}
                      {allRows.length === 1 ? "event" : "events"})
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="size-3.5 shrink-0 text-ink-3" />
                    <span>
                      {checkedOnce ? "Arduino UNO Q Offline" : "Checking Arduino UNO Q…"}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {metricTiles.map((tile) => (
              <div key={tile.label} className="apple-metric-tile px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-ink-2">{tile.label}</span>
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg border",
                      tile.iconClass,
                    )}
                  >
                    <tile.icon className="size-3.5" strokeWidth={2} />
                  </span>
                </div>
                <p className={cn("mt-2 text-[28px] font-bold leading-none tracking-[-0.03em]", tile.valueClass)}>
                  <AnimatedCount value={tile.value} />
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Station filter tabs */}
      {hasSingleStation && (
        <div
          data-pyro-reveal
          data-specular
          className="apple-glass-card flex flex-wrap items-center justify-between gap-3 px-4 py-3"
        >
          <div
            role="tablist"
            aria-label="Which incidents"
            className="inline-flex flex-wrap gap-1.5"
          >
            {[
              { mine: true, label: `My station (${myStation})` },
              { mine: false, label: "All stations" },
            ].map((t) => (
              <button
                key={t.label}
                type="button"
                role="tab"
                aria-selected={mineOnly === t.mine}
                onClick={() => setMineOnly(t.mine)}
                className={cn(
                  "press rounded-full px-4 py-1.5 text-[13px] font-semibold transition-[color,background-color,box-shadow,border-color] duration-200",
                  mineOnly === t.mine
                    ? "bg-brand text-on-brand shadow-[0_6px_18px_-4px_rgba(2,151,222,0.58)]"
                    : "obsidian-pill text-ink-2 hover:text-ink",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="tabular text-[12.5px] font-medium text-ink-2">
            {shown.length} of {allRows.length} {allRows.length === 1 ? "event" : "events"}
          </span>
        </div>
      )}

      {/* Empty state or Incident log table */}
      {shown.length === 0 ? (
        <div
          data-pyro-reveal
          data-specular
          className="apple-glass-card px-6 py-14 text-center"
        >
          <div className="mx-auto mb-3.5 grid size-11 place-items-center rounded-2xl border border-white/[0.12] bg-white/[0.05] text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            <ShieldAlert className="size-5" strokeWidth={1.75} />
          </div>
          <p className="mx-auto max-w-[52ch] text-[15px] font-medium text-ink">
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
              className="press obsidian-pill mt-4 rounded-full px-4 py-2 text-[13px] font-medium text-ink"
            >
              Show all {allRows.length} {isSample ? "sample" : "real"} events
            </button>
          )}
          {!isSample && allRows.length === 0 && (
            <button
              type="button"
              onClick={() => setDataMode("sample")}
              className="press obsidian-pill mt-4 rounded-full px-4 py-2 text-[13px] font-medium text-ink-2 hover:text-ink"
            >
              Preview sample incidents
            </button>
          )}
        </div>
      ) : (
        <div
          data-pyro-reveal
          data-specular
          className="apple-glass-card"
        >
          <div className="max-h-[640px] overflow-auto">
            <table className="w-full min-w-[880px] border-collapse text-left text-[14px]">
              <thead className="sticky top-0 z-10 border-b border-white/[0.10] bg-[#14181c]/90 text-[12px] font-semibold tracking-[0.02em] text-ink-2 backdrop-blur-2xl">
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
                    <th key={h} scope="col" className="whitespace-nowrap px-5 py-3.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {shown.map((i) => (
                  <tr
                    key={i.id}
                    className="group transition-colors duration-200 hover:bg-white/[0.045]"
                  >
                    <td
                      title={i.id}
                      className="tabular max-w-[190px] truncate px-5 py-4 font-mono text-[12.5px] text-ink-2 group-hover:text-ink"
                    >
                      {i.id}
                    </td>
                    <td className="tabular whitespace-nowrap px-5 py-4 text-ink/90">
                      {i.when}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-semibold tracking-[0.005em]",
                          kindBadgeTone(i.kind),
                        )}
                      >
                        {i.kind}
                      </span>
                    </td>
                    <td className="px-5 py-4 font-medium text-ink">{i.zone}</td>
                    <td className="px-5 py-4 text-ink-2 group-hover:text-ink/90">{i.action}</td>
                    <td className="px-5 py-4 text-ink/90">{i.confirmedBy}</td>
                    <td className="tabular px-5 py-4 font-medium text-ink">{i.confidence}</td>
                    <td className="px-5 py-4">
                      <StatusPill tone={i.tone}>{i.status}</StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-[13px] text-ink-3">
        {isSample
          ? "Sample mode data. Switch to Live UNO Q in the top bar for real Arduino UNO Q hardware events."
          : "Live mode shows real incidents from this session and live events from your Arduino UNO Q."}
      </p>
    </div>
  );
}

