"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Flame, Radio, ShieldCheck, X } from "lucide-react";
import { incidents, robot, zones, type Incident, type Zone, type ZoneId, type ZoneStatus } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

const METERS_PER_UNIT = 0.12;
const FLOOR_WIDTH_M = (100 * METERS_PER_UNIT).toFixed(1);
const FLOOR_HEIGHT_M = (60 * METERS_PER_UNIT).toFixed(1);

const statusLabelMap: Record<ZoneStatus, string> = {
  clear: "Clear",
  watch: "Watch",
  alert: "Alert",
};

const statusDotColor: Record<ZoneStatus, string> = {
  clear: "#3DBE8B",
  watch: "#FC734D",
  alert: "#E5484D",
};

const statusContourColor: Record<ZoneStatus, string> = {
  clear: "#0297DE",
  watch: "#FC734D",
  alert: "#E5484D",
};

function distanceMeters(z: Zone): string {
  const cx = z.x + z.w / 2;
  const cy = z.y + z.h / 2;
  const units = Math.hypot(cx - robot.position.x, cy - robot.position.y);
  return `${(units * METERS_PER_UNIT).toFixed(1)} m`;
}

function zoneDimensionsMeters(z: Zone): string {
  return `${(z.w * METERS_PER_UNIT).toFixed(1)} × ${(z.h * METERS_PER_UNIT).toFixed(1)} m`;
}

function latestZoneIncident(zoneName: string): Incident | undefined {
  return incidents.find((item) => item.zone.toLowerCase() === zoneName.toLowerCase());
}

function truncateNote(note: string, width: number): string {
  const maxChars = Math.max(12, Math.floor(width * 1.02));
  if (note.length <= maxChars) return note;
  return `${note.slice(0, maxChars - 1).trimEnd()}…`;
}

function cornerBracketsPath(x: number, y: number, w: number, h: number, len: number): string {
  const x2 = x + w;
  const y2 = y + h;
  return [
    `M ${x} ${y + len} L ${x} ${y} L ${x + len} ${y}`,
    `M ${x2 - len} ${y} L ${x2} ${y} L ${x2} ${y + len}`,
    `M ${x} ${y2 - len} L ${x} ${y2} L ${x + len} ${y2}`,
    `M ${x2 - len} ${y2} L ${x2} ${y2} L ${x2} ${y2 - len}`,
  ].join(" ");
}

export type KitchenMapProps = {
  className?: string;
  compact?: boolean;
  highlight?: ZoneId;
  selectedZone?: ZoneId | null;
  onSelectZone?: (zoneId: ZoneId | null) => void;
};

/** Top-down architectural blueprint and PyroBot tactical radar stage for the kitchen floor. */
export function KitchenMap({
  className,
  compact = false,
  highlight,
  selectedZone,
  onSelectZone,
}: KitchenMapProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  const [internalSelected, setInternalSelected] = useState<ZoneId | null>(null);
  const [hoveredId, setHoveredId] = useState<ZoneId | null>(null);
  const [focusedId, setFocusedId] = useState<ZoneId | null>(null);

  const isControlled = selectedZone !== undefined;
  const lockedId = isControlled ? selectedZone : internalSelected;

  const setSelection = (next: ZoneId | null) => {
    if (!isControlled) {
      setInternalSelected(next);
    }
    onSelectZone?.(next);
  };

  const toggleZone = (id: ZoneId) => {
    setSelection(lockedId === id ? null : id);
  };

  const handleZoneKeyDown = (e: KeyboardEvent<SVGGElement>, id: ZoneId) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleZone(id);
    } else if (e.key === "Escape" && lockedId !== null) {
      e.preventDefault();
      setSelection(null);
    }
  };

  const defaultZone =
    zones.find((z) => z.id === highlight) ??
    zones.find((z) => z.status === "alert") ??
    zones.find((z) => z.status === "watch") ??
    zones[0];

  const activeId = hoveredId ?? lockedId ?? defaultZone.id;
  const activeZone = zones.find((z) => z.id === activeId) ?? defaultZone;
  const activeIncident = latestZoneIncident(activeZone.name);
  const watchCount = zones.filter((z) => z.status === "watch" || z.status === "alert").length;
  const clearCount = zones.length - watchCount;

  const routeToWatch = "M 47 30 L 47 21 L 20 21";
  const routeToAisle = "M 47 30 L 58 30 L 58 40";

  const ids = {
    floorClip: `${uid}-floor-clip`,
    bgGrad: `${uid}-bg-grad`,
    microGrid: `${uid}-micro-grid`,
    majorGrid: `${uid}-major-grid`,
    radarSweepGrad: `${uid}-radar-sweep-grad`,
    roverAura: `${uid}-rover-aura`,
    emberAura: `${uid}-ember-aura`,
    alertAura: `${uid}-alert-aura`,
    clearFill: `${uid}-clear-fill`,
    clearFillActive: `${uid}-clear-fill-active`,
    watchFill: `${uid}-watch-fill`,
    watchFillActive: `${uid}-watch-fill-active`,
    alertFill: `${uid}-alert-fill`,
    routeWatchGrad: `${uid}-route-watch-grad`,
    contourGlowBlue: `${uid}-glow-blue`,
    contourGlowEmber: `${uid}-glow-ember`,
  };

  const zoneFill = (status: ZoneStatus, emphasized: boolean): string => {
    if (status === "alert") return `url(#${ids.alertFill})`;
    if (status === "watch") return emphasized ? `url(#${ids.watchFillActive})` : `url(#${ids.watchFill})`;
    return emphasized ? `url(#${ids.clearFillActive})` : `url(#${ids.clearFill})`;
  };

  return (
    <div className={cn("pyro-map-root w-full", className)}>
      <div
        className={cn(
          "relative overflow-hidden border border-white/[0.11] bg-[#060B10] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_22px_52px_-26px_rgba(0,0,0,0.92)]",
          compact ? "rounded-[16px]" : "rounded-[20px]",
        )}
      >
        {/* Subtle volumetric Pyro Blue & Cantaloupe Ember obsidian glass sheen */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(62%_58%_at_18%_8%,rgba(252,115,77,0.11),transparent_68%),radial-gradient(55%_60%_at_56%_52%,rgba(2,151,222,0.10),transparent_70%)]"
        />

        {!compact && (
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/[0.08] bg-[#091017]/85 px-4 py-2.5 text-[11.5px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                <Radio className="size-3.5 text-brand" aria-hidden />
                {robot.model}
              </span>
              <span aria-hidden className="h-3 w-px bg-white/[0.12]" />
              <span className="tabular font-mono text-[11px] text-ink-2">
                X{robot.position.x} Y{robot.position.y}
              </span>
              <span aria-hidden className="hidden h-3 w-px bg-white/[0.12] sm:inline-block" />
              <span className="tabular text-ink-2">
                {robot.state} · {robot.battery}%
              </span>
              <span aria-hidden className="hidden h-3 w-px bg-white/[0.12] md:inline-block" />
              <span className="hidden items-center gap-1 text-ink-2 md:inline-flex">
                <ShieldCheck className="size-3.5 text-ok" aria-hidden />
                Blanket {robot.blanket.toLowerCase()}
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-ink-3" aria-label="Floor status legend">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-brand shadow-[0_0_8px_rgba(2,151,222,0.85)]" />
                Clear
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-ember shadow-[0_0_8px_rgba(252,115,77,0.85)]" />
                Watch
              </span>
              <span className="tabular hidden font-mono text-[10.5px] text-ink-3 sm:inline">
                {FLOOR_WIDTH_M}×{FLOOR_HEIGHT_M}m
              </span>
            </div>
          </div>
        )}

        <div className={cn("relative z-10", compact ? "p-1.5" : "p-2.5 sm:p-3")}>
          <svg
            viewBox="0 0 100 60"
            className="pyro-map-svg block w-full select-none"
            role="group"
            aria-label="Kitchen floor plan showing six stations and PyroBot's position in the center aisle"
          >
            <title>Kitchen floor architectural blueprint and PyroBot tactical radar</title>
            <desc>
              Interactive top-down floor plan of six kitchen stations (Grill, Fryers, Prep, Pass, Dish, Walk-in) with
              PyroBot P1 patrolling the center aisle near coordinates 47, 30.
            </desc>

            <style>{`
              .pyro-map-zone {
                cursor: pointer;
                outline: none;
              }
              .pyro-map-zone-rect,
              .pyro-map-zone-bracket {
                transition: stroke 180ms cubic-bezier(0.23, 1, 0.32, 1),
                  stroke-opacity 180ms ease,
                  stroke-width 180ms ease,
                  opacity 180ms ease;
              }
              .pyro-map-radar-sweep {
                transform-origin: 0px 0px;
                transform: rotate(-145deg);
              }
              .pyro-map-sonar-ring {
                transform-origin: 0px 0px;
                opacity: 0.24;
              }
              .pyro-map-sonar-ring-b {
                transform-origin: 0px 0px;
                opacity: 0;
              }
              @media (prefers-reduced-motion: no-preference) {
                .pyro-map-radar-sweep {
                  animation: pyro-radar-spin 7.6s linear infinite;
                }
                .pyro-map-sonar-ring {
                  animation: pyro-sonar-expand 3.4s cubic-bezier(0.22, 1, 0.36, 1) infinite;
                }
                .pyro-map-sonar-ring-b {
                  animation: pyro-sonar-expand 3.4s cubic-bezier(0.22, 1, 0.36, 1) 1.7s infinite;
                }
                .pyro-map-ember-aura {
                  animation: pyro-ember-breathe 4.2s ease-in-out infinite;
                }
                .pyro-map-beacon-pulse {
                  transform-box: fill-box;
                  transform-origin: center;
                  animation: pyro-beacon-ring 2.6s cubic-bezier(0.23, 1, 0.32, 1) infinite;
                }
                .pyro-map-route-flow {
                  animation: pyro-route-dash 2.8s linear infinite;
                }
              }
              @media (prefers-reduced-motion: reduce) {
                .pyro-map-zone-rect,
                .pyro-map-zone-bracket {
                  transition: none;
                }
                .pyro-map-radar-sweep,
                .pyro-map-sonar-ring,
                .pyro-map-sonar-ring-b,
                .pyro-map-ember-aura,
                .pyro-map-beacon-pulse,
                .pyro-map-route-flow {
                  animation: none;
                }
              }
              @keyframes pyro-radar-spin {
                from { transform: rotate(-145deg); }
                to { transform: rotate(215deg); }
              }
              @keyframes pyro-sonar-expand {
                0% { transform: scale(1); opacity: 0.62; }
                75% { opacity: 0.14; }
                100% { transform: scale(4.8); opacity: 0; }
              }
              @keyframes pyro-ember-breathe {
                0%, 100% { opacity: 0.78; }
                50% { opacity: 1; }
              }
              @keyframes pyro-beacon-ring {
                0% { transform: scale(0.85); opacity: 0.72; }
                100% { transform: scale(2.4); opacity: 0; }
              }
              @keyframes pyro-route-dash {
                from { stroke-dashoffset: 0; }
                to { stroke-dashoffset: -10.4; }
              }
            `}</style>

            <defs>
              <clipPath id={ids.floorClip}>
                <rect x="0.8" y="0.8" width="98.4" height="58.4" rx="2.4" />
              </clipPath>

              <radialGradient id={ids.bgGrad} cx="48%" cy="50%" r="68%">
                <stop offset="0%" stopColor="#0D1722" />
                <stop offset="58%" stopColor="#081018" />
                <stop offset="100%" stopColor="#050A0F" />
              </radialGradient>

              <pattern id={ids.microGrid} width="2" height="2" patternUnits="userSpaceOnUse">
                <path d="M 2 0 L 0 0 0 2" fill="none" stroke="#0297DE" strokeOpacity="0.065" strokeWidth="0.11" />
              </pattern>

              <pattern id={ids.majorGrid} width="10" height="10" patternUnits="userSpaceOnUse">
                <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#0297DE" strokeOpacity="0.15" strokeWidth="0.17" />
              </pattern>

              <linearGradient id={ids.radarSweepGrad} x1="15" y1="0" x2="4" y2="-13" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0297DE" stopOpacity="0.34" />
                <stop offset="48%" stopColor="#0297DE" stopOpacity="0.11" />
                <stop offset="100%" stopColor="#0297DE" stopOpacity="0" />
              </linearGradient>

              <radialGradient id={ids.roverAura} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#0297DE" stopOpacity="0.34" />
                <stop offset="46%" stopColor="#0297DE" stopOpacity="0.11" />
                <stop offset="100%" stopColor="#0297DE" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={ids.emberAura} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FC734D" stopOpacity="0.34" />
                <stop offset="52%" stopColor="#FC734D" stopOpacity="0.11" />
                <stop offset="100%" stopColor="#FC734D" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={ids.alertAura} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#E5484D" stopOpacity="0.38" />
                <stop offset="52%" stopColor="#E5484D" stopOpacity="0.13" />
                <stop offset="100%" stopColor="#E5484D" stopOpacity="0" />
              </radialGradient>

              <linearGradient id={ids.clearFill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#121E29" stopOpacity="0.94" />
                <stop offset="100%" stopColor="#0A1118" stopOpacity="0.96" />
              </linearGradient>

              <linearGradient id={ids.clearFillActive} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#14293B" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#0C1722" stopOpacity="0.98" />
              </linearGradient>

              <linearGradient id={ids.watchFill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2D1B17" stopOpacity="0.94" />
                <stop offset="100%" stopColor="#140E10" stopOpacity="0.96" />
              </linearGradient>

              <linearGradient id={ids.watchFillActive} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3B211A" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#191011" stopOpacity="0.98" />
              </linearGradient>

              <linearGradient id={ids.alertFill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#331519" stopOpacity="0.96" />
                <stop offset="100%" stopColor="#170C0E" stopOpacity="0.98" />
              </linearGradient>

              <linearGradient id={ids.routeWatchGrad} x1="47" y1="30" x2="20" y2="21" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0297DE" />
                <stop offset="100%" stopColor="#FC734D" />
              </linearGradient>

              <filter id={ids.contourGlowBlue} x="-15%" y="-20%" width="130%" height="140%">
                <feGaussianBlur in="SourceGraphic" stdDeviation="0.42" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <filter id={ids.contourGlowEmber} x="-15%" y="-20%" width="130%" height="140%">
                <feGaussianBlur in="SourceGraphic" stdDeviation="0.52" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Architectural obsidian floor substrate */}
            <rect x="0.6" y="0.6" width="98.8" height="58.8" rx="2.5" fill={`url(#${ids.bgGrad})`} />

            <g clipPath={`url(#${ids.floorClip})`}>
              {/* Precision CAD blueprint micro + major grids */}
              <rect x="0.6" y="0.6" width="98.8" height="58.8" fill={`url(#${ids.microGrid})`} />
              <rect x="0.6" y="0.6" width="98.8" height="58.8" fill={`url(#${ids.majorGrid})`} />

              {/* Inner structural blueprint frame & corner fiducials */}
              <rect
                x="1.9"
                y="1.9"
                width="96.2"
                height="56.2"
                rx="1.8"
                fill="none"
                stroke="#0297DE"
                strokeOpacity="0.2"
                strokeWidth="0.2"
              />
              <path
                d={cornerBracketsPath(1.9, 1.9, 96.2, 56.2, 2.4)}
                fill="none"
                stroke="#0297DE"
                strokeOpacity="0.6"
                strokeWidth="0.34"
                strokeLinecap="round"
              />

              {/* Center patrol corridor architectural hairlines */}
              <line x1="4" y1="20" x2="86" y2="20" stroke="#0297DE" strokeOpacity="0.14" strokeWidth="0.18" />
              <line x1="4" y1="40" x2="86" y2="40" stroke="#0297DE" strokeOpacity="0.14" strokeWidth="0.18" />
              <line
                x1="4"
                y1="30"
                x2="86"
                y2="30"
                stroke="#0297DE"
                strokeOpacity="0.18"
                strokeWidth="0.16"
                strokeDasharray="0.9 2.2"
              />

              {!compact && (
                <>
                  <text
                    x="4.4"
                    y="30.65"
                    fontSize="1.38"
                    letterSpacing="0.16em"
                    fill="#8D969E"
                    fillOpacity="0.55"
                    fontFamily="var(--font-geist-mono)"
                  >
                    CENTER AISLE
                  </text>
                  {[
                    { x: 10, label: "1.2m" },
                    { x: 30, label: "3.6m" },
                    { x: 50, label: "6.0m" },
                    { x: 70, label: "8.4m" },
                    { x: 90, label: "10.8m" },
                  ].map((tick) => (
                    <g key={tick.x} opacity="0.52">
                      <line x1={tick.x} y1="57.2" x2={tick.x} y2="58.1" stroke="#0297DE" strokeWidth="0.18" />
                      <text
                        x={tick.x}
                        y="59.35"
                        fontSize="1.15"
                        textAnchor="middle"
                        fill="#8D969E"
                        fontFamily="var(--font-geist-mono)"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))}
                </>
              )}

              {/* Watch / Alert ambient Cantaloupe Ember thermal aura behind active stations */}
              {zones
                .filter((z) => z.status === "watch" || z.status === "alert")
                .map((z) => (
                  <ellipse
                    key={`aura-${z.id}`}
                    cx={z.x + z.w / 2}
                    cy={z.y + z.h / 2}
                    rx={z.w * 0.74}
                    ry={z.h * 1.15}
                    fill={z.status === "alert" ? `url(#${ids.alertAura})` : `url(#${ids.emberAura})`}
                    className="pyro-map-ember-aura pointer-events-none"
                  />
                ))}

              {/* Tactical Radar Assembly centered on PyroBot */}
              <g transform={`translate(${robot.position.x} ${robot.position.y})`} className="pointer-events-none">
                <circle r="15" fill={`url(#${ids.roverAura})`} />
                <circle r="7.5" fill="none" stroke="#0297DE" strokeOpacity="0.3" strokeWidth="0.22" />
                <circle
                  r="14.5"
                  fill="none"
                  stroke="#0297DE"
                  strokeOpacity="0.2"
                  strokeWidth="0.18"
                  strokeDasharray="1.1 1.4"
                />
                <circle
                  r="22"
                  fill="none"
                  stroke="#0297DE"
                  strokeOpacity="0.11"
                  strokeWidth="0.15"
                  strokeDasharray="0.8 2"
                />

                {/* Cardinal radar reticle ticks */}
                <path
                  d="M 0 -8.4 L 0 -6.8 M 0 6.8 L 0 8.4 M -8.4 0 L -6.8 0 M 6.8 0 L 8.4 0"
                  stroke="#0297DE"
                  strokeOpacity="0.48"
                  strokeWidth="0.22"
                  strokeLinecap="round"
                />

                {/* Smooth rotating Pyro Blue tactical radar sweep */}
                <g className="pyro-map-radar-sweep">
                  <path d="M 0 0 L 5.62 -13.91 A 15 15 0 0 1 15 0 Z" fill={`url(#${ids.radarSweepGrad})`} />
                  <line
                    x1="0"
                    y1="0"
                    x2="15"
                    y2="0"
                    stroke="#0297DE"
                    strokeOpacity="0.82"
                    strokeWidth="0.32"
                    strokeLinecap="round"
                  />
                  <circle cx="15" cy="0" r="0.38" fill="#56C8FF" fillOpacity="0.82" />
                </g>

                {/* Expanding sonar ping rings */}
                <circle
                  r="2.4"
                  fill="none"
                  stroke="#0297DE"
                  strokeWidth="0.32"
                  className="pyro-map-sonar-ring"
                />
                <circle
                  r="2.4"
                  fill="none"
                  stroke="#FC734D"
                  strokeWidth="0.26"
                  className="pyro-map-sonar-ring-b"
                />
              </g>

              {/* Patrol trajectory vectors */}
              <g className="pointer-events-none">
                <path
                  d={`${routeToWatch} ${routeToAisle}`}
                  fill="none"
                  stroke="#0297DE"
                  strokeOpacity="0.16"
                  strokeWidth="1.05"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={routeToWatch}
                  fill="none"
                  stroke={`url(#${ids.routeWatchGrad})`}
                  strokeWidth="0.46"
                  strokeDasharray="1.3 1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pyro-map-route-flow"
                />
                <path
                  d={routeToAisle}
                  fill="none"
                  stroke="#0297DE"
                  strokeOpacity="0.72"
                  strokeWidth="0.4"
                  strokeDasharray="1.3 1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pyro-map-route-flow"
                />
                {/* Waypoint reticles */}
                <circle cx="20" cy="21" r="1.05" fill="#060B10" stroke="#FC734D" strokeWidth="0.34" />
                <circle cx="20" cy="21" r="0.36" fill="#FC734D" />
                <circle cx="58" cy="40" r="0.95" fill="#060B10" stroke="#0297DE" strokeWidth="0.3" />
                <circle cx="58" cy="40" r="0.32" fill="#0297DE" />
              </g>

              {/* Interactive Kitchen Stations */}
              {zones.map((z) => {
                const isChefStation = z.id === highlight;
                const isSelected = lockedId === z.id;
                const isHovered = hoveredId === z.id;
                const isFocused = focusedId === z.id;
                const isWatchOrAlert = z.status === "watch" || z.status === "alert";
                const emphasized = isSelected || isHovered || isFocused;
                const contour = statusContourColor[z.status];
                const badgeBg = isWatchOrAlert ? "#FC734D" : "#0297DE";
                const badgeText = z.w >= 26 ? "YOUR STATION" : "YOURS";
                const badgeWidth = z.w >= 26 ? 12.2 : 7.4;
                const glowFilter =
                  emphasized || isChefStation || isWatchOrAlert
                    ? `url(#${isWatchOrAlert ? ids.contourGlowEmber : ids.contourGlowBlue})`
                    : undefined;

                const accessibleLabel = [
                  `${z.name} station`,
                  `${statusLabelMap[z.status]} status`,
                  isChefStation ? "your assigned station" : null,
                  z.note,
                  isSelected ? "selected" : "press Enter to inspect",
                ]
                  .filter(Boolean)
                  .join(" — ");

                return (
                  <g
                    key={z.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={accessibleLabel}
                    className="pyro-map-zone"
                    onClick={() => toggleZone(z.id)}
                    onKeyDown={(e) => handleZoneKeyDown(e, z.id)}
                    onMouseEnter={() => setHoveredId(z.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === z.id ? null : prev))}
                    onFocus={() => setFocusedId(z.id)}
                    onBlur={() => setFocusedId((prev) => (prev === z.id ? null : prev))}
                  >
                    {/* Chef assignment or keyboard focus outer architectural ring */}
                    {(isChefStation || isFocused) && (
                      <rect
                        x={z.x - 0.85}
                        y={z.y - 0.85}
                        width={z.w + 1.7}
                        height={z.h + 1.7}
                        rx="2.3"
                        fill="none"
                        stroke={isFocused ? "#F5F5F7" : badgeBg}
                        strokeOpacity={isFocused ? 0.9 : 0.65}
                        strokeWidth={isFocused ? 0.36 : 0.28}
                        strokeDasharray={isFocused ? undefined : "1.4 1.1"}
                      />
                    )}

                    {/* Station obsidian glass surface with glowing Pyro Blue or Cantaloupe Ember contour */}
                    <rect
                      x={z.x}
                      y={z.y}
                      width={z.w}
                      height={z.h}
                      rx="1.65"
                      fill={zoneFill(z.status, emphasized)}
                      stroke={contour}
                      strokeOpacity={emphasized || isChefStation ? 0.98 : isWatchOrAlert ? 0.86 : 0.52}
                      strokeWidth={isSelected || isChefStation ? 0.56 : isHovered ? 0.48 : isWatchOrAlert ? 0.44 : 0.34}
                      filter={glowFilter}
                      className="pyro-map-zone-rect"
                    />

                    {/* Subtle top specular glass rim inside station */}
                    <line
                      x1={z.x + 1.6}
                      y1={z.y + 0.35}
                      x2={z.x + z.w - 1.6}
                      y2={z.y + 0.35}
                      stroke="#F5F5F7"
                      strokeOpacity={emphasized ? 0.24 : 0.11}
                      strokeWidth="0.18"
                      strokeLinecap="round"
                    />

                    {/* Precision CAD corner lock brackets on selected or hovered station */}
                    <path
                      d={cornerBracketsPath(z.x + 0.65, z.y + 0.65, z.w - 1.3, z.h - 1.3, 1.45)}
                      fill="none"
                      stroke={isSelected ? "#F5F5F7" : contour}
                      strokeOpacity={isSelected ? 0.82 : isHovered ? 0.65 : isChefStation ? 0.5 : 0}
                      strokeWidth="0.26"
                      strokeLinecap="round"
                      className="pyro-map-zone-bracket"
                    />

                    {/* Status beacon */}
                    {isWatchOrAlert && (
                      <circle
                        cx={z.x + 2.9}
                        cy={z.y + 3.55}
                        r="1.15"
                        fill="none"
                        stroke={statusDotColor[z.status]}
                        strokeWidth="0.25"
                        className="pyro-map-beacon-pulse"
                      />
                    )}
                    <circle cx={z.x + 2.9} cy={z.y + 3.55} r="0.88" fill={statusDotColor[z.status]} />

                    {/* Station name */}
                    <text
                      x={z.x + 4.9}
                      y={z.y + 4.45}
                      fontSize={compact ? 2.55 : 2.35}
                      fontWeight="600"
                      fill="#F5F5F7"
                      fontFamily="var(--font-archivo)"
                    >
                      {z.name}
                    </text>

                    {/* Role-based Chef Station pill (dark obsidian ink on Ember or Pyro Blue, never white) */}
                    {isChefStation ? (
                      <g>
                        <rect
                          x={z.x + z.w - badgeWidth - 1.4}
                          y={z.y + 1.95}
                          width={badgeWidth}
                          height="2.95"
                          rx="1.45"
                          fill={badgeBg}
                        />
                        <text
                          x={z.x + z.w - badgeWidth / 2 - 1.4}
                          y={z.y + 3.9}
                          fontSize="1.28"
                          textAnchor="middle"
                          fontWeight="700"
                          letterSpacing="0.04em"
                          fill="#02070A"
                          fontFamily="var(--font-archivo)"
                        >
                          {badgeText}
                        </text>
                      </g>
                    ) : (
                      isWatchOrAlert && (
                        <g>
                          <rect
                            x={z.x + z.w - 8.4}
                            y={z.y + 1.95}
                            width="7"
                            height="2.95"
                            rx="1.45"
                            fill="#FC734D"
                          />
                          <text
                            x={z.x + z.w - 4.9}
                            y={z.y + 3.9}
                            fontSize="1.28"
                            textAnchor="middle"
                            fontWeight="700"
                            letterSpacing="0.05em"
                            fill="#02070A"
                            fontFamily="var(--font-archivo)"
                          >
                            WATCH
                          </text>
                        </g>
                      )
                    )}

                    {/* Station telemetry note */}
                    {!compact && (
                      <text
                        x={z.x + 2.4}
                        y={z.y + z.h - 2.35}
                        fontSize="1.62"
                        fill={isWatchOrAlert ? "#F2C4B6" : "#A1A8AE"}
                        fontFamily="var(--font-archivo)"
                      >
                        {truncateNote(z.note, z.w)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Charging Dock Bay */}
              <g aria-label="PyroBot charging dock">
                <rect
                  x="87.6"
                  y="26.6"
                  width="7.8"
                  height="6.8"
                  rx="1.25"
                  fill="#0D161F"
                  stroke="#0297DE"
                  strokeOpacity="0.45"
                  strokeWidth="0.3"
                />
                <line
                  x1="94.7"
                  y1="28"
                  x2="94.7"
                  y2="32"
                  stroke="#0297DE"
                  strokeOpacity="0.8"
                  strokeWidth="0.42"
                  strokeLinecap="round"
                />
                <circle cx="89.1" cy="28.1" r="0.42" fill="#3DBE8B" />
                <text
                  x="91.3"
                  y="31.05"
                  fontSize="1.5"
                  textAnchor="middle"
                  fontWeight="600"
                  letterSpacing="0.06em"
                  fill="#A1A8AE"
                  fontFamily="var(--font-geist-mono)"
                >
                  DOCK
                </text>
              </g>

              {/* PyroBot P1 Rover Marker */}
              <g transform={`translate(${robot.position.x} ${robot.position.y})`} className="pointer-events-none">
                <circle r="3.45" fill="#02070A" fillOpacity="0.72" />
                <circle
                  r="2.65"
                  fill="#0A1520"
                  stroke="#0297DE"
                  strokeWidth="0.46"
                  filter={`url(#${ids.contourGlowBlue})`}
                />
                <circle r="1.72" fill="#141F2B" stroke="#F5F5F7" strokeOpacity="0.22" strokeWidth="0.18" />
                {/* Forward patrol heading chevron */}
                <path
                  d="M -0.5 -2.2 L 0 -3.1 L 0.5 -2.2"
                  fill="none"
                  stroke="#0297DE"
                  strokeWidth="0.34"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle r="0.78" fill="#FC734D" />
                <circle cx="-0.18" cy="-0.18" r="0.24" fill="#FFB45E" />

                {!compact && (
                  <g transform="translate(0 4.65)">
                    <rect
                      x="-5.1"
                      y="-1.35"
                      width="10.2"
                      height="2.7"
                      rx="1.35"
                      fill="#071018"
                      fillOpacity="0.92"
                      stroke="#0297DE"
                      strokeOpacity="0.52"
                      strokeWidth="0.24"
                    />
                    <text
                      x="0"
                      y="0.42"
                      fontSize="1.25"
                      textAnchor="middle"
                      fontWeight="600"
                      letterSpacing="0.06em"
                      fill="#F5F5F7"
                      fontFamily="var(--font-geist-mono)"
                    >
                      PYRO · P1
                    </text>
                  </g>
                )}
              </g>
            </g>

            {/* Outer crisp obsidian glass hairline */}
            <rect
              x="0.6"
              y="0.6"
              width="98.8"
              height="58.8"
              rx="2.5"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.12"
              strokeWidth="0.28"
            />
          </svg>
        </div>

        {/* Compact mode micro readout bar */}
        {compact && (
          <div
            aria-live="polite"
            className="relative z-10 flex items-center justify-between gap-2 border-t border-white/[0.08] bg-[#080E15]/90 px-3 py-1.5 text-[11.5px]"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: statusDotColor[activeZone.status] }}
              />
              <span className="font-semibold text-ink">{activeZone.name}</span>
              <span className="truncate text-ink-2">{activeZone.note}</span>
            </div>
            <span className="tabular shrink-0 font-mono text-[10.5px] text-ink-3">
              {distanceMeters(activeZone)}
            </span>
          </div>
        )}
      </div>

      {/* Full mode Station Details Inspector + Tactile Station Grid */}
      {!compact && (
        <div className="mt-3 space-y-2.5">
          {/* Active station telemetry readout */}
          <div
            aria-live="polite"
            className={cn(
              "relative overflow-hidden rounded-[16px] border px-4 py-3 transition-[border-color,background-color,box-shadow] duration-200 motion-reduce:transition-none",
              activeZone.status === "watch"
                ? "border-ember/45 bg-[linear-gradient(135deg,rgba(252,115,77,0.12)_0%,rgba(14,19,25,0.94)_62%)] shadow-[inset_0_1px_0_rgba(252,115,77,0.18),0_12px_28px_-18px_rgba(0,0,0,0.85)]"
                : activeZone.status === "alert"
                  ? "border-alert/50 bg-[linear-gradient(135deg,rgba(229,72,77,0.14)_0%,rgba(14,19,25,0.94)_62%)] shadow-[inset_0_1px_0_rgba(229,72,77,0.2),0_12px_28px_-18px_rgba(0,0,0,0.85)]"
                  : "border-brand/35 bg-[linear-gradient(135deg,rgba(2,151,222,0.10)_0%,rgba(14,19,25,0.94)_62%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_28px_-18px_rgba(0,0,0,0.85)]",
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: statusDotColor[activeZone.status] }}
                  />
                  <span className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink">
                    {activeZone.name}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      activeZone.status === "watch"
                        ? "bg-ember text-on-ink"
                        : activeZone.status === "alert"
                          ? "bg-alert-soft text-alert ring-1 ring-inset ring-alert/40"
                          : "bg-ok-soft text-ok ring-1 ring-inset ring-ok/30",
                    )}
                  >
                    {activeZone.status === "watch" && <Flame className="size-3" aria-hidden />}
                    {statusLabelMap[activeZone.status]}
                  </span>
                  {activeZone.id === highlight && (
                    <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-on-brand">
                      Your station
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[13px] text-ink-2">{activeZone.note}</p>
              </div>

              <div className="flex items-center gap-2">
                {lockedId ? (
                  <button
                    type="button"
                    onClick={() => setSelection(null)}
                    className="press motion-reduce:transform-none inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:border-white/[0.24] hover:text-ink"
                  >
                    <X className="size-3" aria-hidden />
                    Clear lock
                  </button>
                ) : (
                  <span className="tabular text-[11px] text-ink-3">
                    {watchCount} watch · {clearCount} clear
                  </span>
                )}
              </div>
            </div>

            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-white/[0.08] pt-2.5 text-[12px] sm:grid-cols-3">
              <div>
                <dt className="text-[11px] text-ink-3">Rover range</dt>
                <dd className="tabular font-mono text-[12px] font-medium text-ink">
                  {distanceMeters(activeZone)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-3">Station bay</dt>
                <dd className="tabular font-mono text-[12px] font-medium text-ink">
                  {zoneDimensionsMeters(activeZone)}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-[11px] text-ink-3">Latest fire / smoke log</dt>
                <dd className="tabular truncate text-[12px] font-medium text-ink">
                  {activeIncident
                    ? `${activeIncident.kind} · ${activeIncident.time} (${Math.round(activeIncident.confidence * 100)}%)`
                    : "No recent events"}
                </dd>
              </div>
            </dl>
          </div>

          {/* Interactive 6-station detail selector grid with subtle hover depth */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Kitchen stations">
            {zones.map((z) => {
              const isSelected = lockedId === z.id;
              const isHovered = hoveredId === z.id;
              const isChefStation = highlight === z.id;
              const isWatch = z.status === "watch";
              const isAlert = z.status === "alert";

              return (
                <button
                  key={z.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleZone(z.id)}
                  onMouseEnter={() => setHoveredId(z.id)}
                  onMouseLeave={() => setHoveredId((prev) => (prev === z.id ? null : prev))}
                  className={cn(
                    "group relative flex flex-col rounded-[13px] border px-3 py-2.5 text-left",
                    "transition-[transform,border-color,background-color,box-shadow] duration-200 ease-out",
                    "motion-reduce:transition-none motion-reduce:translate-y-0 motion-reduce:hover:translate-y-0",
                    "hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_14px_26px_-14px_rgba(0,0,0,0.92)]",
                    isSelected
                      ? isWatch
                        ? "border-ember/75 bg-ember/[0.12] shadow-[inset_0_1px_0_rgba(252,115,77,0.22),0_12px_24px_-14px_rgba(252,115,77,0.35)]"
                        : isAlert
                          ? "border-alert/75 bg-alert/[0.12] shadow-[inset_0_1px_0_rgba(229,72,77,0.22),0_12px_24px_-14px_rgba(229,72,77,0.35)]"
                          : "border-brand/75 bg-brand/[0.11] shadow-[inset_0_1px_0_rgba(2,151,222,0.25),0_12px_24px_-14px_rgba(2,151,222,0.35)]"
                      : isHovered
                        ? isWatch
                          ? "-translate-y-0.5 border-ember/55 bg-[#191415] shadow-[inset_0_1px_0_rgba(252,115,77,0.16),0_14px_26px_-14px_rgba(0,0,0,0.92)]"
                          : "-translate-y-0.5 border-brand/55 bg-[#101B25] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_14px_26px_-14px_rgba(0,0,0,0.92)]"
                        : isWatch
                          ? "border-ember/30 bg-[#131214]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-ember/60 hover:bg-[#1B1516]"
                          : "border-white/[0.09] bg-[#0D131A]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-brand/55 hover:bg-[#101B25]",
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: statusDotColor[z.status] }}
                      />
                      <span className="truncate text-[13px] font-semibold text-ink">{z.name}</span>
                    </span>
                    <span className="tabular shrink-0 font-mono text-[11px] text-ink-3">
                      {distanceMeters(z)}
                    </span>
                  </div>

                  <div className="mt-1 flex w-full items-center justify-between gap-1.5">
                    <span className="truncate text-[11.5px] text-ink-2">{z.note}</span>
                    {isChefStation && (
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none",
                          isWatch ? "bg-ember text-on-ink" : "bg-brand text-on-brand",
                        )}
                      >
                        Yours
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

