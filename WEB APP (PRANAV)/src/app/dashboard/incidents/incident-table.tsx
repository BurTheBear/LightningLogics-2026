"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Cpu,
  Flame,
  Gamepad2,
  MapPin,
  OctagonX,
  Radio,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  Wifi,
  WifiOff,
  Wind,
  X,
} from "lucide-react";
import {
  LiquidGlassPill,
  LiquidGlassSurface,
  LiquidMetricNumber,
  LiquidSegmentedControl,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
import {
  GlassProgressBar,
  type MotionTone,
} from "@/components/dashboard/motion-primitives";
import { useDataMode } from "@/lib/data-mode";
import {
  incidents as sampleIncidents,
  stationName,
  type Incident,
} from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { useLiveIncidents } from "@/lib/live-events";
import { fetchUnoQSnapshot, type UnoQLiveSnapshot } from "@/lib/uno-q-live";
import { cn } from "@/lib/utils";

type IncidentSource = "session" | "unoq" | "sample";
type KindFilter = "all" | "fire" | "smoke";
type StatusFilter = "all" | "resolved" | "alert";

type RealIncidentRow = {
  id: string;
  shortId: string;
  when: string;
  rawTimestamp: string;
  kind: string;
  zone: string;
  action: string;
  confirmedBy: string;
  confidence: string;
  confidencePct: number | null;
  status: string;
  tone: "ok" | "warn" | "alert" | "neutral";
  source: IncidentSource;
  rawLevel?: string;
  boardName?: string;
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

function extractAiConfidence(message: string): string {
  if (
    !/\b(fire|flame|smoke|ai|conf(?:idence)?|danger(?:ous)?|detect(?:ed|ion)?|verifier)\b/i.test(
      message,
    )
  ) {
    return "—";
  }
  const scrubbed = message.replace(
    /\b(?:battery|motors?|wheels?|speed|cap|[LR])\s*[:=]?\s*[+-]?\d{1,3}%/gi,
    " ",
  );
  const confMatch = scrubbed.match(/\b(\d{1,3})%/);
  if (!confMatch) return "—";
  const num = Number(confMatch[1]);
  return Number.isFinite(num) && num >= 0 && num <= 100 ? `${num}%` : "—";
}

function parseConfidencePct(confidence: string): number | null {
  const match = confidence.match(/(\d{1,3})%/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) && num >= 0 && num <= 100 ? num : null;
}

function classifyUnoQEvent(
  level: string,
  message: string,
): { kind: string; status: string; tone: RealIncidentRow["tone"] } {
  const lvl = (level || "").toLowerCase();
  const isCleared =
    lvl === "ok" ||
    lvl === "clear" ||
    lvl === "success" ||
    lvl === "resolved" ||
    /\bcleared?\b/i.test(message);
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
  if (
    lvl === "error" ||
    lvl === "alert" ||
    lvl === "critical" ||
    lvl === "danger"
  ) {
    return { kind, status: "Alert", tone: "alert" };
  }
  if (lvl === "warn" || lvl === "warning") {
    return { kind, status: "Watching", tone: "warn" };
  }
  return { kind, status: "Logged", tone: "neutral" };
}

function formatShortId(
  rawId: string,
  source: IncidentSource,
  seqNumber: number,
): string {
  if (source === "unoq") {
    return `#UQ-${String(seqNumber).padStart(2, "0")}`;
  }
  const incMatch = /^INC-(\d+)$/i.exec(rawId.trim());
  if (incMatch) {
    return `#INC-${incMatch[1]}`;
  }
  if (rawId.length <= 12) {
    return rawId.startsWith("#") ? rawId : `#${rawId}`;
  }
  return `#EV-${String(seqNumber).padStart(2, "0")}`;
}

function incidentSignature(row: Pick<RealIncidentRow, "kind" | "zone" | "action" | "when">): string {
  return `${row.kind.toLowerCase()}|${row.zone.toLowerCase()}|${row.action.trim().toLowerCase()}|${row.when.toLowerCase()}`;
}

function mapDashboardIncident(
  inc: Incident,
  source: "session" | "sample",
  sortMs: number,
  seqNumber: number,
): RealIncidentRow {
  const confidencePct = Math.min(100, Math.max(0, Math.round(inc.confidence * 100)));
  return {
    id: inc.id,
    shortId: formatShortId(inc.id, source, seqNumber),
    when: `${inc.day}, ${inc.time}`,
    rawTimestamp: `${inc.day} · ${inc.time}`,
    kind: inc.kind,
    zone: inc.zone,
    action: inc.action,
    confirmedBy: inc.confirmedBy,
    confidence: `${confidencePct}%`,
    confidencePct,
    status: inc.status,
    tone:
      inc.status === "Resolved"
        ? "ok"
        : inc.status === "Watching"
          ? "warn"
          : "neutral",
    source,
    sortMs,
  };
}

function kindBadgeTone(kind: string): string {
  const k = kind.toLowerCase();
  if (k === "fire") {
    return "border-ember/38 bg-ember/[0.15] text-[#ffa88c]";
  }
  if (k === "e-stop" || k === "alert") {
    return "border-alert/42 bg-alert-soft text-[#ff9da0]";
  }
  if (k === "smoke" || k === "warning") {
    return "border-warn/40 bg-warn-soft text-[#ffd194]";
  }
  if (k === "blanket") {
    return "border-[#38bdf8]/38 bg-[#0297de]/[0.16] text-[#7dd3fc]";
  }
  return "border-white/[0.14] bg-white/[0.06] text-ink";
}

function kindProgressTone(row: RealIncidentRow): MotionTone {
  const k = row.kind.toLowerCase();
  if (k === "fire") return "ember";
  if (k === "e-stop" || k === "alert" || row.tone === "alert") return "alert";
  if (row.tone === "ok") return "ok";
  return "brand";
}

function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const k = kind.toLowerCase();
  if (k === "fire") return <Flame className={className} strokeWidth={2.1} aria-hidden="true" />;
  if (k === "smoke" || k === "warning") {
    return <Wind className={className} strokeWidth={2.1} aria-hidden="true" />;
  }
  if (k === "e-stop" || k === "alert") {
    return <OctagonX className={className} strokeWidth={2.1} aria-hidden="true" />;
  }
  if (k === "blanket") {
    return <Shield className={className} strokeWidth={2.1} aria-hidden="true" />;
  }
  return <Radio className={className} strokeWidth={2.1} aria-hidden="true" />;
}

function rowAccentBar(row: RealIncidentRow): string {
  const k = row.kind.toLowerCase();
  if (k === "fire") return "bg-ember";
  if (k === "e-stop" || k === "alert" || row.tone === "alert") return "bg-alert";
  if (k === "smoke" || k === "warning" || row.tone === "warn") return "bg-warn";
  if (row.tone === "ok") return "bg-ok";
  return "bg-brand";
}

function sourceLabel(source: IncidentSource): string {
  if (source === "session") return "Session live";
  if (source === "unoq") return "UNO Q telemetry";
  return "Sample archive";
}

function buildTelemetryPayload(row: RealIncidentRow): string {
  return JSON.stringify(
    {
      event_id: row.id,
      token: row.shortId,
      source: row.source,
      kind: row.kind,
      status: row.status,
      level: row.rawLevel ?? row.tone,
      station: row.zone,
      ai_confidence: row.confidencePct !== null ? `${row.confidencePct}%` : null,
      confirmed_by: row.confirmedBy,
      board: row.boardName ?? null,
      timestamp: row.rawTimestamp,
    },
    null,
    2,
  );
}

/** Incident ledger: merges live session incidents + Arduino UNO Q event_log in Live mode, or live session + sample incidents in Sample mode. */
export function IncidentTable() {
  const { dataMode, setDataMode } = useDataMode();
  const isSample = dataMode === "sample";
  const { user, isSupervisor } = useDemoUser();
  const liveIncidents = useLiveIncidents();
  const [snap, setSnap] = useState<UnoQLiveSnapshot | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);

  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const ledgerId = useId();

  const myStation = stationName(user.station);
  const hasSingleStation = user.station !== "all";
  // The filter choice belongs to one user; switching people resets it to their default.
  const [choice, setChoice] = useState<{
    userId: string;
    mine: boolean;
  } | null>(null);
  const mineOnly = hasSingleStation
    ? choice?.userId === user.id
      ? choice.mine
      : !isSupervisor
    : false;
  const setMineOnly = (mine: boolean) => setChoice({ userId: user.id, mine });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isSample) return;
    let active = true;
    let inFlight = false;
    const poll = async () => {
      if (
        !active ||
        inFlight ||
        (typeof document !== "undefined" && document.hidden)
      ) {
        return;
      }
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
    const onVisibility = () => {
      if (!document.hidden) void poll();
    };
    void poll();
    const id = window.setInterval(() => void poll(), 2000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isSample]);

  const allRows = useMemo<RealIncidentRow[]>(() => {
    const dedupeRows = (rows: RealIncidentRow[]): RealIncidentRow[] => {
      const seenIds = new Set<string>();
      const seenSigs = new Set<string>();
      const out: RealIncidentRow[] = [];
      for (const row of rows) {
        const sig = incidentSignature(row);
        if (seenIds.has(row.id) || seenSigs.has(sig)) continue;
        seenIds.add(row.id);
        seenSigs.add(sig);
        out.push(row);
      }
      return out;
    };

    if (isSample) {
      const total = liveIncidents.length + sampleIncidents.length;
      const fromSession = liveIncidents.map((inc, idx) =>
        mapDashboardIncident(inc, "session", total - idx, idx + 1),
      );
      const fromSample = sampleIncidents.map((inc, idx) =>
        mapDashboardIncident(
          inc,
          "sample",
          total - liveIncidents.length - idx,
          idx + 1,
        ),
      );
      return dedupeRows([...fromSession, ...fromSample]);
    }

    const unoqEvents = snap?.event_log ?? [];
    const boardZone = snap?.config.zone || "Arduino UNO Q";
    const boardName = snap?.board || "Qualcomm Arduino UNO Q";

    const fromUnoQ: RealIncidentRow[] = (() => {
      const seenKeys = new Map<string, number>();
      const rawEntries = unoqEvents.map((ev, idx) => {
        const { label, sortMs } = formatEventTime(ev.timestamp);
        const { kind, status, tone } = classifyUnoQEvent(ev.level, ev.message);
        const confidence = extractAiConfidence(ev.message);
        const confidencePct = parseConfidencePct(confidence);
        const baseKey = `UNOQ-${ev.timestamp}-${ev.message.slice(0, 24)}`;
        const dup = seenKeys.get(baseKey) ?? 0;
        seenKeys.set(baseKey, dup + 1);
        const stableId = dup === 0 ? baseKey : `${baseKey}-${dup}`;
        return {
          id: stableId,
          when: label,
          rawTimestamp: ev.timestamp || "—",
          kind,
          zone: boardZone,
          action: ev.message,
          confirmedBy: boardName,
          confidence,
          confidencePct,
          status,
          tone,
          source: "unoq" as const,
          rawLevel: ev.level || "info",
          boardName,
          sortMs: sortMs || idx + 1,
        };
      });

      // Assign stable chronological #UQ-01..#UQ-NN tokens (oldest = #UQ-01) before sorting newest-first
      const chronological = [...rawEntries].sort((a, b) => a.sortMs - b.sortMs);
      const seqById = new Map<string, number>();
      chronological.forEach((item, idx) => {
        seqById.set(item.id, idx + 1);
      });

      return rawEntries
        .map((item) => ({
          ...item,
          shortId: formatShortId(item.id, "unoq", seqById.get(item.id) ?? 1),
        }))
        .sort((a, b) => b.sortMs - a.sortMs);
    })();

    const maxUnoqMs = fromUnoQ.reduce(
      (max, row) => (row.sortMs > max ? row.sortMs : max),
      0,
    );

    // Merge session-logged live incidents alongside live UNO Q hardware events
    const fromSession = liveIncidents.map((inc, idx) =>
      mapDashboardIncident(
        inc,
        "session",
        maxUnoqMs + (liveIncidents.length - idx),
        idx + 1,
      ),
    );

    return dedupeRows([...fromSession, ...fromUnoQ]).sort(
      (a, b) => b.sortMs - a.sortMs,
    );
  }, [isSample, liveIncidents, snap]);

  const stationScopedRows = useMemo(
    () =>
      mineOnly
        ? allRows.filter(
            (i) => i.zone.toLowerCase() === myStation.toLowerCase(),
          )
        : allRows,
    [allRows, mineOnly, myStation],
  );

  const myStationCount = useMemo(
    () =>
      hasSingleStation
        ? allRows.filter(
            (i) => i.zone.toLowerCase() === myStation.toLowerCase(),
          ).length
        : allRows.length,
    [allRows, hasSingleStation, myStation],
  );

  const summary = useMemo(() => {
    let fires = 0;
    let smoke = 0;
    let resolved = 0;
    let alerts = 0;
    for (const row of stationScopedRows) {
      const kind = row.kind.toLowerCase();
      if (kind === "fire") fires += 1;
      if (kind === "smoke") smoke += 1;
      if (row.status.toLowerCase() === "resolved") resolved += 1;
      if (row.tone === "alert" || row.status.toLowerCase() === "alert") {
        alerts += 1;
      }
    }
    return {
      total: stationScopedRows.length,
      fires,
      smoke,
      resolved,
      alerts,
    };
  }, [stationScopedRows]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return stationScopedRows.filter((row) => {
      if (kindFilter === "fire" && row.kind.toLowerCase() !== "fire") {
        return false;
      }
      if (kindFilter === "smoke" && row.kind.toLowerCase() !== "smoke") {
        return false;
      }
      if (
        statusFilter === "resolved" &&
        row.status.toLowerCase() !== "resolved"
      ) {
        return false;
      }
      if (
        statusFilter === "alert" &&
        row.tone !== "alert" &&
        row.status.toLowerCase() !== "alert"
      ) {
        return false;
      }
      if (!query) return true;
      return (
        row.shortId.toLowerCase().includes(query) ||
        row.id.toLowerCase().includes(query) ||
        row.kind.toLowerCase().includes(query) ||
        row.zone.toLowerCase().includes(query) ||
        row.action.toLowerCase().includes(query) ||
        row.confirmedBy.toLowerCase().includes(query) ||
        row.status.toLowerCase().includes(query) ||
        row.when.toLowerCase().includes(query)
      );
    });
  }, [stationScopedRows, kindFilter, statusFilter, searchQuery]);

  const effectiveExpandedId = useMemo(
    () =>
      expandedId && filteredRows.some((row) => row.id === expandedId)
        ? expandedId
        : null,
    [expandedId, filteredRows],
  );

  const hasActiveFilters =
    kindFilter !== "all" ||
    statusFilter !== "all" ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setKindFilter("all");
    setStatusFilter("all");
    setSearchQuery("");
  };

  const handleCopyId = async (rawId: string) => {
    try {
      await navigator.clipboard?.writeText(rawId);
      setCopiedId(rawId);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId((prev) => (prev === rawId ? null : prev));
        copyTimerRef.current = null;
      }, 1600);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const sessionCount = useMemo(
    () => allRows.filter((r) => r.source === "session").length,
    [allRows],
  );

  const kindSegmentOptions = useMemo<ReadonlyArray<LiquidSegmentOption<KindFilter>>>(
    () => [
      {
        value: "all",
        label: "All",
        icon: <Activity className="size-3.5" strokeWidth={2.1} />,
        badge: summary.total,
        tone: "brand",
      },
      {
        value: "fire",
        label: "Fire",
        icon: <Flame className="size-3.5" strokeWidth={2.1} />,
        badge: summary.fires,
        tone: "ember",
      },
      {
        value: "smoke",
        label: "Smoke",
        icon: <Wind className="size-3.5" strokeWidth={2.1} />,
        badge: summary.smoke,
        tone: "ink",
      },
    ],
    [summary.total, summary.fires, summary.smoke],
  );

  const stationSegmentOptions = useMemo<
    ReadonlyArray<LiquidSegmentOption<"mine" | "all">>
  >(
    () => [
      {
        value: "mine",
        label: `My station (${myStation})`,
        badge: myStationCount,
        tone: "brand",
      },
      {
        value: "all",
        label: "All stations",
        badge: allRows.length,
        tone: "ink",
      },
    ],
    [myStation, myStationCount, allRows.length],
  );

  const fourthLensIsAlert = summary.alerts > 0 && summary.resolved === 0;

  const metricLenses = [
    {
      id: "all" as const,
      label: "All events",
      value: summary.total,
      icon: Activity,
      active: kindFilter === "all" && statusFilter === "all",
      activeSurface: "lg-tint-brand",
      iconClass: "border-[#38bdf8]/35 bg-[#0297de]/[0.16] text-[#7dd3fc]",
      valueClass: "text-ink",
      dotClass: "bg-brand",
      caption:
        kindFilter === "all" && statusFilter === "all"
          ? "Showing full ledger"
          : "Reset lens",
      onClick: () => {
        setKindFilter("all");
        setStatusFilter("all");
      },
    },
    {
      id: "fire" as const,
      label: "Fires",
      value: summary.fires,
      icon: Flame,
      active: kindFilter === "fire",
      activeSurface: "lg-tint-ember",
      iconClass: "border-ember/38 bg-ember/[0.16] text-[#ffa88c]",
      valueClass:
        summary.fires > 0
          ? kindFilter === "fire"
            ? "text-[#ffb097]"
            : "text-ember"
          : "text-ink",
      dotClass: "bg-ember",
      caption: kindFilter === "fire" ? "Active filter" : "Filter fire events",
      onClick: () => {
        setStatusFilter("all");
        setKindFilter((prev) => (prev === "fire" ? "all" : "fire"));
      },
    },
    {
      id: "smoke" as const,
      label: "Smoke",
      value: summary.smoke,
      icon: Wind,
      active: kindFilter === "smoke",
      activeSurface:
        "border-[#ffb45e]/45 bg-[#ffb45e]/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_26px_-12px_rgba(255,180,94,0.38)] backdrop-blur-[18px]",
      iconClass: "border-warn/40 bg-warn-soft text-[#ffd194]",
      valueClass: summary.smoke > 0 ? "text-warn" : "text-ink",
      dotClass: "bg-warn",
      caption: kindFilter === "smoke" ? "Active filter" : "Filter smoke events",
      onClick: () => {
        setStatusFilter("all");
        setKindFilter((prev) => (prev === "smoke" ? "all" : "smoke"));
      },
    },
    fourthLensIsAlert
      ? {
          id: "alert" as const,
          label: "Active alerts",
          value: summary.alerts,
          icon: ShieldAlert,
          active: statusFilter === "alert",
          activeSurface: "lg-tint-alert",
          iconClass: "border-alert/42 bg-alert-soft text-[#ff9da0]",
          valueClass: "text-[#ff9da0]",
          dotClass: "bg-alert",
          caption:
            statusFilter === "alert" ? "Active filter" : "Filter active alerts",
          onClick: () => {
            setKindFilter("all");
            setStatusFilter((prev) => (prev === "alert" ? "all" : "alert"));
          },
        }
      : {
          id: "resolved" as const,
          label: "Resolved",
          value: summary.resolved,
          icon: CheckCircle2,
          active: statusFilter === "resolved",
          activeSurface: "lg-tint-ok",
          iconClass: "border-ok/38 bg-ok-soft text-[#7ee8be]",
          valueClass: summary.resolved > 0 ? "text-ok" : "text-ink",
          dotClass: "bg-ok",
          caption:
            statusFilter === "resolved"
              ? "Active filter"
              : summary.alerts > 0
                ? `${summary.alerts} alert${summary.alerts === 1 ? "" : "s"} active`
                : "Filter resolved",
          onClick: () => {
            setKindFilter("all");
            setStatusFilter((prev) =>
              prev === "resolved" ? "all" : "resolved",
            );
          },
        },
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      {/* Tier-2 Apple TV Liquid Glass Hero Panel + Interactive KPI Filter Lenses */}
      <LiquidGlassSurface
        as="section"
        tier="panel"
        data-pyro-reveal
        data-specular
        className="p-5 sm:p-6"
      >
        {/* Soft optical ambient tint (no opaque dark scrims) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(62%_90%_at_92%_0%,rgba(2,151,222,0.14)_0%,transparent_64%),radial-gradient(52%_80%_at_6%_0%,rgba(252,115,77,0.14)_0%,transparent_66%)]"
        />

        <div className="relative z-10">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-[660px]">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[clamp(1.35rem,2.1vw,1.8rem)] font-bold tracking-[-0.03em] text-ink">
                  Incident ledger
                </h2>
                {isSample ? (
                  <LiquidGlassPill tone="warn" dot size="sm">
                    Sample mode
                  </LiquidGlassPill>
                ) : snap ? (
                  <LiquidGlassPill tone="ok" dot pulse size="sm">
                    Live · UNO Q
                  </LiquidGlassPill>
                ) : (
                  <LiquidGlassPill tone="neutral" dot size="sm">
                    {checkedOnce ? "UNO Q Offline" : "Checking UNO Q…"}
                  </LiquidGlassPill>
                )}
                {!fourthLensIsAlert && summary.alerts > 0 && (
                  <button
                    type="button"
                    aria-pressed={statusFilter === "alert"}
                    onClick={() => {
                      setKindFilter("all");
                      setStatusFilter((prev) =>
                        prev === "alert" ? "all" : "alert",
                      );
                    }}
                    className="press cursor-pointer rounded-full"
                  >
                    <LiquidGlassPill
                      tone="alert"
                      dot
                      pulse
                      size="sm"
                      className={cn(
                        statusFilter === "alert" &&
                          "ring-2 ring-alert/70 ring-offset-1 ring-offset-surface",
                      )}
                    >
                      {summary.alerts} active{" "}
                      {summary.alerts === 1 ? "alert" : "alerts"}
                    </LiquidGlassPill>
                  </button>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13.5px] text-ink-2">
                {isSample ? (
                  <>
                    <span>
                      Showing sample fire &amp; smoke incidents
                      {sessionCount > 0
                        ? ` plus ${sessionCount} live session ${sessionCount === 1 ? "event" : "events"}`
                        : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDataMode("live")}
                      className="press lg-pill cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold text-ink"
                    >
                      Switch to Live
                    </button>
                  </>
                ) : snap ? (
                  <>
                    <Wifi className="size-3.5 shrink-0 text-ok" aria-hidden="true" />
                    <span>
                      Live feed from {snap.board || "Qualcomm Arduino UNO Q"} ·{" "}
                      <span className="tabular font-medium text-ink">
                        {allRows.length}
                      </span>{" "}
                      {allRows.length === 1 ? "event" : "events"}
                      {sessionCount > 0
                        ? ` (${sessionCount} session-logged)`
                        : ""}
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="size-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <span>
                      {checkedOnce
                        ? sessionCount > 0
                          ? `Arduino UNO Q Offline · Showing ${sessionCount} session-logged ${sessionCount === 1 ? "event" : "events"}`
                          : "Arduino UNO Q Offline — session incidents appear here live"
                        : "Checking Arduino UNO Q…"}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 text-[12.5px] text-ink-2">
              <span className="lg-well inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 tabular">
                <span className="font-semibold text-ink">{filteredRows.length}</span>
                <span>of</span>
                <span className="font-semibold text-ink">{allRows.length}</span>
                <span>shown</span>
              </span>
            </div>
          </div>

          {/* 4 Interactive Metric Filter Lenses */}
          <div
            role="group"
            aria-label="Filter incidents by category"
            className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {metricLenses.map((lens) => (
              <button
                key={lens.id}
                type="button"
                aria-pressed={lens.active}
                onClick={lens.onClick}
                className={cn(
                  "press group/lens relative flex cursor-pointer flex-col justify-between rounded-[16px] border px-4 py-3.5 text-left transition-[transform,background-color,border-color,box-shadow] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                  lens.active
                    ? lens.activeSurface
                    : "lg-well [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 [@media(hover:hover)_and_(pointer:fine)]:hover:border-white/[0.18] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#1a2026]/80",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[12.5px] font-medium text-ink-2 group-hover/lens:text-ink">
                    {lens.active && (
                      <span
                        aria-hidden="true"
                        className={cn("size-1.5 shrink-0 rounded-full", lens.dotClass)}
                      />
                    )}
                    {lens.label}
                  </span>
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg border",
                      lens.iconClass,
                    )}
                  >
                    <lens.icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-2.5 flex items-baseline justify-between gap-2">
                  <p
                    className={cn(
                      "text-[28px] font-bold leading-none tracking-[-0.03em]",
                      lens.valueClass,
                    )}
                  >
                    <LiquidMetricNumber value={lens.value} duration={460} />
                  </p>
                  <span
                    className={cn(
                      "text-[11px] font-medium",
                      lens.active ? "text-ink/85" : "text-ink-3",
                    )}
                  >
                    {lens.caption}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </LiquidGlassSurface>

      {/* Filter Control Bar: Sliding Segmented Controls + Liquid Glass Search Capsule */}
      <LiquidGlassSurface
        as="div"
        tier="panel"
        data-pyro-reveal
        data-specular
        className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <LiquidSegmentedControl
            value={kindFilter}
            onValueChange={(next) => setKindFilter(next)}
            options={kindSegmentOptions}
            ariaLabel="Filter by incident type"
            size="sm"
          />

          {hasSingleStation && (
            <LiquidSegmentedControl
              value={mineOnly ? "mine" : "all"}
              onValueChange={(next) => setMineOnly(next === "mine")}
              options={stationSegmentOptions}
              ariaLabel="Filter by station scope"
              size="sm"
            />
          )}

          {statusFilter !== "all" && (
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className="press lg-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-ink"
            >
              <span>
                Status: {statusFilter === "resolved" ? "Resolved" : "Alerts"}
              </span>
              <X className="size-3 text-ink-2" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Compact Liquid Glass Search Capsule Pill */}
          <label className="lg-track relative flex w-full items-center gap-2 px-3.5 py-1.5 transition-[border-color,box-shadow] duration-200 focus-within:border-brand/60 focus-within:ring-2 focus-within:ring-brand/25 sm:w-[270px]">
            <Search
              className="size-3.5 shrink-0 text-ink-3"
              strokeWidth={2}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search ID, station, action…"
              aria-label="Search incidents by ID, station, type, or action"
              className="w-full min-w-0 bg-transparent text-[13px] text-ink placeholder:text-ink-3 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="press grid size-5 shrink-0 cursor-pointer place-items-center rounded-full bg-white/[0.10] text-ink-2 hover:bg-white/[0.18] hover:text-ink"
              >
                <X className="size-3" strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="press lg-pill cursor-pointer rounded-full px-3 py-1.5 text-[12px] font-medium text-ink-2 hover:text-ink"
            >
              Reset
            </button>
          )}
        </div>
      </LiquidGlassSurface>

      {/* Empty State or Full-Height Liquid Glass Incident Ledger (LenisPanel owns scroll) */}
      {filteredRows.length === 0 ? (
        <LiquidGlassSurface
          as="div"
          tier="panel"
          data-pyro-reveal
          data-specular
          className="px-6 py-14 text-center"
        >
          <div className="lg-well mx-auto mb-3.5 grid size-12 place-items-center rounded-2xl text-ink-2">
            <ShieldAlert className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="mx-auto max-w-[54ch] text-[15px] font-medium text-ink">
            {hasActiveFilters
              ? "No incidents match the current filter criteria."
              : isSample
                ? `No sample incidents at ${myStation} this week.`
                : allRows.length === 0
                  ? "No real incidents recorded yet — live session and Arduino UNO Q events appear here."
                  : `No real incidents recorded at ${myStation} yet.`}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="press cursor-pointer rounded-full bg-brand px-4 py-2 text-[13px] font-semibold text-on-brand shadow-[0_6px_18px_-4px_rgba(2,151,222,0.55)] hover:brightness-105"
              >
                Clear filters
              </button>
            )}
            {allRows.length > 0 && mineOnly && (
              <button
                type="button"
                onClick={() => setMineOnly(false)}
                className="press lg-pill cursor-pointer rounded-full px-4 py-2 text-[13px] font-medium text-ink"
              >
                Show all {allRows.length} {isSample ? "sample" : "live"} events
              </button>
            )}
            {!isSample && allRows.length === 0 && (
              <button
                type="button"
                onClick={() => setDataMode("sample")}
                className="press lg-pill cursor-pointer rounded-full px-4 py-2 text-[13px] font-medium text-ink-2 hover:text-ink"
              >
                Preview sample incidents
              </button>
            )}
          </div>
        </LiquidGlassSurface>
      ) : (
        <section
          aria-label="Incident ledger entries"
          data-pyro-reveal
          className="lg-panel rounded-[22px]"
        >
          {/* Translucent Frosted .lg-chrome Sticky Header (glides smoothly inside LenisPanel) */}
          <div
            aria-hidden="true"
            className="lg-chrome sticky top-0 z-20 hidden rounded-t-[21px] border-x-0 border-t-0 px-5 py-3 text-[12px] font-semibold tracking-[0.02em] text-ink-2 lg:grid lg:grid-cols-[92px_138px_98px_104px_minmax(0,1fr)_136px_76px_106px_28px] lg:items-center lg:gap-3"
          >
            <span>ID</span>
            <span>When</span>
            <span>Type</span>
            <span>Station</span>
            <span>What Pyro did</span>
            <span>{isSample ? "Checked by" : "Source / Checked by"}</span>
            <span>AI conf.</span>
            <span>Status</span>
            <span className="sr-only">Inspect</span>
          </div>

          <ul role="list" className="divide-y divide-white/[0.06]">
            {filteredRows.map((row, idx) => {
              const isExpanded = effectiveExpandedId === row.id;
              const detailId = `${ledgerId}-detail-${idx}`;
              const isLast = idx === filteredRows.length - 1;
              const isCopied = copiedId === row.id;

              return (
                <li
                  key={row.id}
                  className={cn(
                    "relative transition-colors duration-200",
                    isExpanded && "bg-white/[0.025]",
                    isLast && "rounded-b-[21px]",
                  )}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={detailId}
                    onClick={() =>
                      setExpandedId((prev) =>
                        prev === row.id ? null : row.id,
                      )
                    }
                    className={cn(
                      "group/row relative block w-full cursor-pointer px-5 py-4 text-left transition-[background-color,transform,box-shadow] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                      "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.045] [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.11)]",
                      isLast && !isExpanded && "rounded-b-[21px]",
                    )}
                  >
                    {/* Fine-pointer & expanded optical left edge accent */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute inset-y-2.5 left-1 w-[3px] rounded-full transition-opacity duration-200",
                        rowAccentBar(row),
                        isExpanded
                          ? "opacity-95"
                          : "opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/row:opacity-65",
                      )}
                    />
                    {/* Desktop Tabular Grid Row */}
                    <div className="hidden lg:grid lg:grid-cols-[92px_138px_98px_104px_minmax(0,1fr)_136px_76px_106px_28px] lg:items-center lg:gap-3">
                      <span
                        title={row.id}
                        className="tabular truncate font-mono text-[12.5px] font-semibold text-ink-2 transition-colors group-hover/row:text-ink"
                      >
                        {row.shortId}
                      </span>

                      <span className="tabular whitespace-nowrap text-[13px] text-ink/90">
                        {row.when}
                      </span>

                      <div>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold tracking-[0.005em]",
                            kindBadgeTone(row.kind),
                          )}
                        >
                          <KindIcon kind={row.kind} className="size-3 shrink-0" />
                          <span className="truncate">{row.kind}</span>
                        </span>
                      </div>

                      <span className="truncate text-[13.5px] font-medium text-ink">
                        {row.zone}
                      </span>

                      <span className="line-clamp-1 text-[13.5px] text-ink-2 transition-colors group-hover/row:text-ink/95">
                        {row.action}
                      </span>

                      <span className="truncate text-[13px] text-ink/85">
                        {row.confirmedBy}
                      </span>

                      <span
                        className={cn(
                          "tabular text-[13px] font-semibold",
                          row.confidencePct !== null ? "text-ink" : "text-ink-3",
                        )}
                      >
                        {row.confidence}
                      </span>

                      <div>
                        <LiquidGlassPill
                          tone={row.tone}
                          dot
                          pulse={row.tone === "alert"}
                          size="xs"
                        >
                          {row.status}
                        </LiquidGlassPill>
                      </div>

                      <span className="grid size-7 place-items-center rounded-full text-ink-3 transition-[color,background-color] group-hover/row:bg-white/[0.08] group-hover/row:text-ink">
                        <ChevronDown
                          className={cn(
                            "size-4 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                            isExpanded && "rotate-180 text-ink",
                          )}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      </span>
                    </div>

                    {/* Compact Tablet / Mobile Stacked Ledger Row */}
                    <div className="space-y-2.5 lg:hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            title={row.id}
                            className="tabular font-mono text-[12px] font-semibold text-ink-2"
                          >
                            {row.shortId}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                              kindBadgeTone(row.kind),
                            )}
                          >
                            <KindIcon kind={row.kind} className="size-3 shrink-0" />
                            {row.kind}
                          </span>
                          <span className="text-[13px] font-semibold text-ink">
                            {row.zone}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <LiquidGlassPill
                            tone={row.tone}
                            dot
                            pulse={row.tone === "alert"}
                            size="xs"
                          >
                            {row.status}
                          </LiquidGlassPill>
                          <ChevronDown
                            className={cn(
                              "size-4 text-ink-3 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                              isExpanded && "rotate-180 text-ink",
                            )}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                      <p className="text-[13.5px] leading-snug text-ink/90">
                        {row.action}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-2">
                        <span className="tabular">{row.when}</span>
                        <span>·</span>
                        <span>{row.confirmedBy}</span>
                        <span>·</span>
                        <span className="tabular font-medium text-ink">
                          AI {row.confidence}
                        </span>
                      </div>
                    </div>
                  </button>

                  {/* Smooth GPU-Composited Expandable Recessed Liquid Glass Detail Inspector */}
                  <div
                    id={detailId}
                    role="region"
                    aria-label={`Incident details for ${row.shortId}`}
                    aria-hidden={!isExpanded}
                    className={cn(
                      "grid transition-[grid-template-rows,opacity] duration-250 ease-[var(--ease-spring)] motion-reduce:transition-none",
                      isExpanded
                        ? "grid-rows-[1fr] opacity-100"
                        : "grid-rows-[0fr] opacity-0",
                    )}
                  >
                    <div className="overflow-hidden">
                      <div
                        className={cn(
                          "px-4 pb-4 pt-1 transition-[opacity,transform,visibility] duration-250 ease-[var(--ease-spring)] motion-reduce:transition-none sm:px-5 sm:pb-5",
                          isExpanded
                            ? "visible translate-y-0 opacity-100"
                            : "invisible -translate-y-2 opacity-0",
                        )}
                      >
                        <div className="lg-well space-y-4 p-4 sm:p-5">
                          {/* Inspector Top Summary Row */}
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                                    kindBadgeTone(row.kind),
                                  )}
                                >
                                  <KindIcon kind={row.kind} className="size-3" />
                                  {row.kind}
                                </span>
                                <LiquidGlassPill tone={row.tone} dot size="xs">
                                  {row.status}
                                </LiquidGlassPill>
                                <span className="rounded-full border border-white/[0.10] bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-ink-2">
                                  {sourceLabel(row.source)}
                                </span>
                              </div>
                              <p className="pt-1 text-[14.5px] font-semibold leading-snug text-ink">
                                {row.action}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <span
                                title={row.id}
                                className="max-w-[240px] truncate rounded-full border border-white/[0.10] bg-app/75 px-3 py-1 font-mono text-[11.5px] text-ink-2"
                              >
                                {row.id}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopyId(row.id)}
                                className="press lg-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium text-ink"
                              >
                                {isCopied ? (
                                  <>
                                    <Check
                                      className="size-3.5 text-ok"
                                      strokeWidth={2.2}
                                      aria-hidden="true"
                                    />
                                    <span className="text-[#7ee8be]">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy
                                      className="size-3.5 text-ink-2"
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                    <span>Copy ID</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Inspector 3-Column Hairline-Divided Telemetry Grid (no double-card nesting) */}
                          <div className="grid gap-5 md:grid-cols-3 md:gap-0 md:divide-x md:divide-white/[0.08]">
                            {/* Column 1: Event Metadata */}
                            <div className="space-y-2.5 md:pr-5">
                              <p className="text-[12px] font-semibold text-ink">
                                Event details
                              </p>
                              <dl className="space-y-2 text-[12.5px]">
                                <div className="flex items-start justify-between gap-2">
                                  <dt className="flex items-center gap-1.5 text-ink-2">
                                    <Clock className="size-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                                    Timestamp
                                  </dt>
                                  <dd className="tabular text-right font-medium text-ink">
                                    {row.when}
                                  </dd>
                                </div>
                                {row.rawTimestamp !== row.when && (
                                  <div className="flex items-start justify-between gap-2">
                                    <dt className="text-ink-2">Raw clock</dt>
                                    <dd className="max-w-[175px] truncate font-mono text-[11.5px] text-ink-2">
                                      {row.rawTimestamp}
                                    </dd>
                                  </div>
                                )}
                                <div className="flex items-center justify-between gap-2">
                                  <dt className="flex items-center gap-1.5 text-ink-2">
                                    <MapPin className="size-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                                    Station
                                  </dt>
                                  <dd className="font-medium text-ink">{row.zone}</dd>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <dt className="flex items-center gap-1.5 text-ink-2">
                                    <UserCheck className="size-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                                    {row.source === "unoq"
                                      ? "Hardware source"
                                      : "Confirmed by"}
                                  </dt>
                                  <dd className="truncate font-medium text-ink">
                                    {row.confirmedBy}
                                  </dd>
                                </div>
                              </dl>
                            </div>

                            {/* Column 2: AI Vision Confidence Bar + Quick Actions */}
                            <div className="flex flex-col justify-between space-y-3 md:px-5">
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-[12px] font-semibold text-ink">
                                    AI vision confidence
                                  </p>
                                  <span
                                    className={cn(
                                      "tabular text-[15px] font-bold",
                                      row.confidencePct !== null
                                        ? "text-ink"
                                        : "text-ink-3",
                                    )}
                                  >
                                    {row.confidence}
                                  </span>
                                </div>
                                <div className="mt-2.5">
                                  <GlassProgressBar
                                    progress={row.confidencePct ?? 0}
                                    tone={kindProgressTone(row)}
                                    label={`AI confidence ${row.confidence}`}
                                  />
                                </div>
                                <p className="mt-2 text-[12px] leading-relaxed text-ink-2">
                                  {row.confidencePct !== null
                                    ? row.confidencePct >= 20
                                      ? "Above 20% fire-chase lock threshold · 0.25 ft (7.62 cm) passive AEGIS-DRAG stop."
                                      : "Below 20% fire-chase lock threshold · monitoring passive feed."
                                    : "System telemetry entry with no attached vision confidence percentage."}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <Link
                                  href="/dashboard/robot"
                                  className="press lg-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-ink"
                                >
                                  <Gamepad2
                                    className="size-3.5 text-brand"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                  />
                                  Robot control
                                  <ArrowUpRight
                                    className="size-3 text-ink-2"
                                    aria-hidden="true"
                                  />
                                </Link>
                                <Link
                                  href="/dashboard/uno-q"
                                  className="press lg-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-ink"
                                >
                                  <Cpu
                                    className="size-3.5 text-ember"
                                    strokeWidth={2}
                                    aria-hidden="true"
                                  />
                                  UNO Q Studio
                                  <ArrowUpRight
                                    className="size-3 text-ink-2"
                                    aria-hidden="true"
                                  />
                                </Link>
                              </div>
                            </div>

                            {/* Column 3: Full Event ID & Raw Telemetry Payload */}
                            <div className="flex flex-col md:pl-5">
                              <p className="text-[12px] font-semibold text-ink">
                                Telemetry payload
                              </p>
                              <pre className="mt-2 flex-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-app/80 p-2.5 font-mono text-[11px] leading-relaxed text-ink-2">
                                {buildTelemetryPayload(row)}
                              </pre>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="text-[13px] text-ink-3">
        {isSample
          ? "Sample mode data plus any live session incidents. Switch to Live UNO Q in the top bar for real Arduino UNO Q hardware events."
          : "Live mode merges real incidents logged during this session with live events from your Arduino UNO Q."}
      </p>
    </div>
  );
}


