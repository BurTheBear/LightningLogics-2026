"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { Flame, Radio, ShieldCheck, X } from "lucide-react";
import { LiquidMetricNumber } from "@/components/dashboard/liquid-glass";
import { SPRING_EASE, usePointerGlow, useReducedMotion } from "@/components/dashboard/motion-primitives";
import { incidents, robot, zones, type Incident, type Zone, type ZoneId, type ZoneStatus } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

const METERS_PER_UNIT = 0.12;
const FLOOR_WIDTH_M = (100 * METERS_PER_UNIT).toFixed(1);
const FLOOR_HEIGHT_M = (60 * METERS_PER_UNIT).toFixed(1);

type Point = { x: number; y: number };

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

function distanceMetersNumber(z: Zone, pos: Point): number {
  const cx = z.x + z.w / 2;
  const cy = z.y + z.h / 2;
  const units = Math.hypot(cx - pos.x, cy - pos.y);
  return Number((units * METERS_PER_UNIT).toFixed(1));
}

function distanceMeters(z: Zone, pos: Point): string {
  return `${distanceMetersNumber(z, pos).toFixed(1)} m`;
}

function zoneDimensionsMeters(z: Zone): string {
  return `${(z.w * METERS_PER_UNIT).toFixed(1)} × ${(z.h * METERS_PER_UNIT).toFixed(1)} m`;
}

function latestZoneIncident(zoneName: string): Incident | undefined {
  return incidents.find((item) => item.zone.toLowerCase() === zoneName.toLowerCase());
}

function truncateNote(note: string, width: number, reservedWidth = 0): string {
  const usableWidth = Math.max(10, width - 4.4 - reservedWidth);
  const maxChars = Math.max(9, Math.floor(usableWidth / 1.04));
  if (note.length <= maxChars) return note;
  return `${note.slice(0, maxChars - 1).trimEnd()}…`;
}

/** Normalized angle in [-180, 180] degrees where 0° points straight up (-Y). */
function headingToZone(pos: Point, z: Zone): number {
  const dx = z.x + z.w / 2 - pos.x;
  const dy = z.y + z.h / 2 - pos.y;
  if (Math.hypot(dx, dy) < 0.01) return 0;
  const raw = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  return ((((raw + 180) % 360) + 360) % 360) - 180;
}

/** Nearest point on the corridor-facing edge of a zone for a subtle spatial sightline. */
function sightlineTarget(pos: Point, z: Zone): Point {
  const cx = Math.min(z.x + z.w - 3, Math.max(z.x + 3, pos.x));
  const edgeY = z.y + z.h / 2 < pos.y ? z.y + z.h : z.y;
  return { x: cx, y: edgeY };
}

export type KitchenMapProps = {
  className?: string;
  compact?: boolean;
  highlight?: ZoneId;
  selectedZone?: ZoneId | null;
  onSelectZone?: (zoneId: ZoneId | null) => void;
  roverPosition?: { x: number; y: number };
  activeZoneName?: string;
  headerSlot?: ReactNode;
};

/** Apple-grade architectural spatial glass floorplan for the six kitchen stations and PyroBot rover. */
export function KitchenMap({
  className,
  compact = false,
  highlight,
  selectedZone,
  onSelectZone,
  roverPosition,
  activeZoneName,
  headerSlot,
}: KitchenMapProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const reducedMotion = useReducedMotion();
  const { ref: inspectorGlowRef, handlers: inspectorGlowHandlers } = usePointerGlow<HTMLDivElement>(!compact);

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

  const roverPos: Point =
    roverPosition && Number.isFinite(roverPosition.x) && Number.isFinite(roverPosition.y)
      ? {
          x: Math.min(96, Math.max(4, roverPosition.x)),
          y: Math.min(56, Math.max(4, roverPosition.y)),
        }
      : robot.position;

  const normalizedActiveName = activeZoneName?.trim().toLowerCase();
  const liveActiveZone = normalizedActiveName
    ? zones.find(
        (z) =>
          z.name.toLowerCase() === normalizedActiveName ||
          z.id.toLowerCase() === normalizedActiveName,
      )
    : undefined;

  const defaultZone =
    liveActiveZone ??
    zones.find((z) => z.id === highlight) ??
    zones.find((z) => z.status === "alert") ??
    zones.find((z) => z.status === "watch") ??
    zones[0];

  const activeId = hoveredId ?? lockedId ?? defaultZone.id;
  const activeZone = zones.find((z) => z.id === activeId) ?? defaultZone;
  const activeIncident = latestZoneIncident(activeZone.name);
  const watchCount = zones.filter((z) => z.status === "watch" || z.status === "alert").length;
  const clearCount = zones.length - watchCount;

  const headingDeg = headingToZone(roverPos, activeZone);
  const showSightline = hoveredId !== null || lockedId !== null;
  const tetherEnd = sightlineTarget(roverPos, activeZone);
  const roverLabelOffsetY = roverPos.y > 46 ? -5.1 : 5.0;

  const ids = {
    floorClip: `${uid}-floor-clip`,
    bgGrad: `${uid}-bg-grad`,
    fineGrid: `${uid}-fine-grid`,
    majorGrid: `${uid}-major-grid`,
    headingConeGrad: `${uid}-heading-cone-grad`,
    watchAura: `${uid}-watch-aura`,
    alertAura: `${uid}-alert-aura`,
    clearFill: `${uid}-clear-fill`,
    clearFillActive: `${uid}-clear-fill-active`,
    watchFill: `${uid}-watch-fill`,
    watchFillActive: `${uid}-watch-fill-active`,
    alertFill: `${uid}-alert-fill`,
    alertFillActive: `${uid}-alert-fill-active`,
    dockFill: `${uid}-dock-fill`,
  };

  const zoneFill = (status: ZoneStatus, emphasized: boolean): string => {
    if (status === "alert") return emphasized ? `url(#${ids.alertFillActive})` : `url(#${ids.alertFill})`;
    if (status === "watch") return emphasized ? `url(#${ids.watchFillActive})` : `url(#${ids.watchFill})`;
    return emphasized ? `url(#${ids.clearFillActive})` : `url(#${ids.clearFill})`;
  };

  const zoneStroke = (status: ZoneStatus, emphasized: boolean, isChef: boolean): string => {
    if (status === "alert") return "#E5484D";
    if (status === "watch") return "#FC734D";
    if (emphasized || isChef) return "#0297DE";
    return "rgba(255,255,255,0.16)";
  };

  const zoneStrokeOpacity = (status: ZoneStatus, emphasized: boolean, isChef: boolean): number => {
    if (status === "alert") return emphasized ? 0.96 : 0.72;
    if (status === "watch") return emphasized ? 0.95 : 0.62;
    if (emphasized) return 0.92;
    if (isChef) return 0.74;
    return 1;
  };

  const activeRangeMeters = distanceMetersNumber(activeZone, roverPos);

  return (
    <div className={cn("pyro-map-root w-full", className)}>
      <div
        className={cn(
          "relative overflow-hidden border border-white/[0.11] bg-[#04090E] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_22px_50px_-28px_rgba(0,0,0,0.92)]",
          compact ? "rounded-[16px]" : "rounded-[20px]",
        )}
      >
        {/* Subtle ambient architectural rim tint (zero purple, strictly midnight + cool/warm balance) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(56%_48%_at_18%_6%,rgba(252,115,77,0.07),transparent_68%),radial-gradient(52%_52%_at_58%_54%,rgba(2,151,222,0.06),transparent_72%)]"
        />

        {/* Integrated Liquid Glass Top Chrome */}
        {!compact && (
          <div className="lg-chrome relative z-10 rounded-none border-x-0 border-t-0 border-b border-white/[0.09] shadow-none">
            {headerSlot && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.07] px-3.5 py-2.5">
                {headerSlot}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-2 text-[11.5px]">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-ink-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                  <Radio className="size-3.5 text-brand" aria-hidden="true" />
                  {robot.model}
                </span>
                <span aria-hidden="true" className="h-3 w-px bg-white/[0.12]" />
                <span className="tabular font-mono text-[11px] text-ink-2">
                  X{Math.round(roverPos.x)} Y{Math.round(roverPos.y)}
                </span>
                <span aria-hidden="true" className="hidden h-3 w-px bg-white/[0.12] sm:inline-block" />
                <span className="tabular text-ink-2">
                  {robot.state} · {robot.battery}%
                </span>
                {activeZoneName && !liveActiveZone && (
                  <>
                    <span aria-hidden="true" className="hidden h-3 w-px bg-white/[0.12] sm:inline-block" />
                    <span className="text-ink-2">{activeZoneName}</span>
                  </>
                )}
                <span aria-hidden="true" className="hidden h-3 w-px bg-white/[0.12] md:inline-block" />
                <span className="hidden items-center gap-1 text-ink-2 md:inline-flex">
                  <ShieldCheck className="size-3.5 text-ok" aria-hidden="true" />
                  Blanket {robot.blanket.toLowerCase()}
                </span>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-ink-3" aria-label="Floor status legend">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-ok" />
                  Clear
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-ember" />
                  Watch
                </span>
                <span className="tabular hidden font-mono text-[10.5px] text-ink-3 sm:inline">
                  {FLOOR_WIDTH_M}×{FLOOR_HEIGHT_M}m
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Architectural Spatial Floorplan Stage */}
        <div className={cn("relative z-10", compact ? "p-1.5" : "p-2.5 sm:p-3")}>
          <svg
            viewBox="0 0 100 60"
            className="pyro-map-svg block w-full select-none"
            role="group"
            aria-label="Kitchen floor plan showing six stations and PyroBot's position in the center aisle"
          >
            <title>Kitchen architectural spatial glass floor plan</title>
            <desc>
              Interactive top-down architectural floor plan of six kitchen stations (Grill, Fryers, Prep, Pass, Dish,
              Walk-in) with PyroBot P1 positioned in the center aisle near coordinates {Math.round(roverPos.x)},{" "}
              {Math.round(roverPos.y)}.
            </desc>

            <style>{`
              .pyro-map-zone {
                cursor: pointer;
                outline: none;
              }
              .pyro-map-zone-rect {
                transition: stroke 200ms ${SPRING_EASE},
                  stroke-opacity 200ms ease,
                  stroke-width 200ms ease;
              }
              .pyro-map-rover {
                transition: transform 520ms ${SPRING_EASE};
              }
              .pyro-map-heading-cone {
                transform-box: view-box;
                transform-origin: 0px 0px;
                transition: transform 420ms ${SPRING_EASE};
              }
              .pyro-map-rover-pulse {
                transform-box: view-box;
                transform-origin: 0px 0px;
                opacity: 0.24;
              }
              .pyro-map-sightline {
                transition: opacity 220ms ease;
              }
              @media (prefers-reduced-motion: no-preference) {
                .pyro-map-rover-pulse {
                  animation: pyro-optical-pulse 3.2s ${SPRING_EASE} infinite;
                }
                .pyro-map-thermal-aura {
                  animation: pyro-thermal-breathe 4.8s ease-in-out infinite;
                }
                .pyro-map-watch-beacon {
                  transform-box: fill-box;
                  transform-origin: center;
                  animation: pyro-watch-ring 2.8s ${SPRING_EASE} infinite;
                }
                .pyro-inspector-enter {
                  animation: pyro-inspector-fade 240ms ${SPRING_EASE} both;
                }
              }
              @media (prefers-reduced-motion: reduce) {
                .pyro-map-zone-rect,
                .pyro-map-rover,
                .pyro-map-heading-cone,
                .pyro-map-sightline {
                  transition: none;
                }
                .pyro-map-rover-pulse,
                .pyro-map-thermal-aura,
                .pyro-map-watch-beacon,
                .pyro-inspector-enter {
                  animation: none;
                }
              }
              @keyframes pyro-optical-pulse {
                0% { transform: scale(1); opacity: 0.5; }
                72% { opacity: 0.1; }
                100% { transform: scale(2.55); opacity: 0; }
              }
              @keyframes pyro-thermal-breathe {
                0%, 100% { opacity: 0.72; }
                50% { opacity: 1; }
              }
              @keyframes pyro-watch-ring {
                0% { transform: scale(0.9); opacity: 0.62; }
                100% { transform: scale(2.15); opacity: 0; }
              }
              @keyframes pyro-inspector-fade {
                from {
                  opacity: 0;
                  transform: translate3d(0, 5px, 0);
                }
                to {
                  opacity: 1;
                  transform: translate3d(0, 0, 0);
                }
              }
            `}</style>

            <defs>
              <clipPath id={ids.floorClip}>
                <rect x="0.8" y="0.8" width="98.4" height="58.4" rx="2.2" />
              </clipPath>

              <radialGradient id={ids.bgGrad} cx="50%" cy="46%" r="72%">
                <stop offset="0%" stopColor="#09121A" />
                <stop offset="62%" stopColor="#050B11" />
                <stop offset="100%" stopColor="#02070A" />
              </radialGradient>

              <pattern id={ids.fineGrid} width="4" height="4" patternUnits="userSpaceOnUse">
                <path d="M 4 0 L 0 0 0 4" fill="none" stroke="#FFFFFF" strokeOpacity="0.06" strokeWidth="0.12" />
              </pattern>

              <pattern id={ids.majorGrid} width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#FFFFFF" strokeOpacity="0.09" strokeWidth="0.16" />
              </pattern>

              <radialGradient id={ids.headingConeGrad} cx="0" cy="0" r="11" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0297DE" stopOpacity="0.34" />
                <stop offset="56%" stopColor="#0297DE" stopOpacity="0.11" />
                <stop offset="100%" stopColor="#0297DE" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={ids.watchAura} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FC734D" stopOpacity="0.30" />
                <stop offset="54%" stopColor="#FC734D" stopOpacity="0.10" />
                <stop offset="100%" stopColor="#FC734D" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={ids.alertAura} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#E5484D" stopOpacity="0.34" />
                <stop offset="54%" stopColor="#E5484D" stopOpacity="0.12" />
                <stop offset="100%" stopColor="#E5484D" stopOpacity="0" />
              </radialGradient>

              <linearGradient id={ids.clearFill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.075" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.025" />
              </linearGradient>

              <linearGradient id={ids.clearFillActive} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0297DE" stopOpacity="0.20" />
                <stop offset="100%" stopColor="#0297DE" stopOpacity="0.055" />
              </linearGradient>

              <linearGradient id={ids.watchFill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FC734D" stopOpacity="0.17" />
                <stop offset="100%" stopColor="#FC734D" stopOpacity="0.045" />
              </linearGradient>

              <linearGradient id={ids.watchFillActive} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FC734D" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#FC734D" stopOpacity="0.085" />
              </linearGradient>

              <linearGradient id={ids.alertFill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E5484D" stopOpacity="0.20" />
                <stop offset="100%" stopColor="#E5484D" stopOpacity="0.06" />
              </linearGradient>

              <linearGradient id={ids.alertFillActive} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E5484D" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#E5484D" stopOpacity="0.10" />
              </linearGradient>

              <linearGradient id={ids.dockFill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.07" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Midnight obsidian architectural floor base */}
            <rect x="0.6" y="0.6" width="98.8" height="58.8" rx="2.4" fill={`url(#${ids.bgGrad})`} />

            <g clipPath={`url(#${ids.floorClip})`}>
              {/* Hairline precision architectural floor grid */}
              <rect x="0.6" y="0.6" width="98.8" height="58.8" fill={`url(#${ids.fineGrid})`} />
              <rect x="0.6" y="0.6" width="98.8" height="58.8" fill={`url(#${ids.majorGrid})`} />

              {/* Crisp structural architectural perimeter wall */}
              <rect
                x="1.7"
                y="1.7"
                width="96.6"
                height="56.6"
                rx="1.9"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.14"
                strokeWidth="0.30"
              />
              <rect
                x="2.35"
                y="2.35"
                width="95.3"
                height="55.3"
                rx="1.5"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.05"
                strokeWidth="0.14"
              />

              {/* Structural corridor walls & station bay partition mullions */}
              <g stroke="#FFFFFF" strokeLinecap="round" className="pointer-events-none">
                <line x1="3.4" y1="19.8" x2="86" y2="19.8" strokeOpacity="0.11" strokeWidth="0.20" />
                <line x1="3.4" y1="40.2" x2="86" y2="40.2" strokeOpacity="0.11" strokeWidth="0.20" />
                <line x1="3.4" y1="30" x2="85.2" y2="30" strokeOpacity="0.055" strokeWidth="0.14" />
                {/* Partition hairlines between top bays */}
                <line x1="35" y1="3.2" x2="35" y2="18.8" strokeOpacity="0.12" strokeWidth="0.18" />
                <line x1="59" y1="3.2" x2="59" y2="18.8" strokeOpacity="0.12" strokeWidth="0.18" />
                {/* Partition hairlines between bottom bays */}
                <line x1="45" y1="41.2" x2="45" y2="56.8" strokeOpacity="0.12" strokeWidth="0.18" />
                <line x1="71" y1="41.2" x2="71" y2="56.8" strokeOpacity="0.12" strokeWidth="0.18" />
              </g>

              {/* Architectural corridor & metric scale annotations */}
              {!compact && (
                <>
                  <text
                    x="4.2"
                    y="30.65"
                    fontSize="1.75"
                    letterSpacing="0.14em"
                    fill="#98A2AB"
                    fillOpacity="0.72"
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
                    <g key={tick.x} opacity="0.68">
                      <line
                        x1={tick.x}
                        y1="56.8"
                        x2={tick.x}
                        y2="57.7"
                        stroke="#FFFFFF"
                        strokeOpacity="0.35"
                        strokeWidth="0.18"
                      />
                      <text
                        x={tick.x}
                        y="59.25"
                        fontSize="1.52"
                        textAnchor="middle"
                        fill="#98A2AB"
                        fontFamily="var(--font-geist-mono)"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))}
                </>
              )}

              {/* Calm thermal gradient bloom strictly for watch / active-alert zones */}
              {zones
                .filter((z) => z.status === "watch" || z.status === "alert")
                .map((z) => (
                  <ellipse
                    key={`aura-${z.id}`}
                    cx={z.x + z.w / 2}
                    cy={z.y + z.h / 2}
                    rx={z.w * 0.72}
                    ry={z.h * 1.12}
                    fill={z.status === "alert" ? `url(#${ids.alertAura})` : `url(#${ids.watchAura})`}
                    className="pyro-map-thermal-aura pointer-events-none"
                  />
                ))}

              {/* Subtle static architectural sightline when inspecting a station */}
              <g
                className="pyro-map-sightline pointer-events-none"
                style={{ opacity: showSightline ? 1 : 0 }}
              >
                <line
                  x1={roverPos.x}
                  y1={roverPos.y}
                  x2={tetherEnd.x}
                  y2={tetherEnd.y}
                  stroke={
                    activeZone.status === "alert"
                      ? "#E5484D"
                      : activeZone.status === "watch"
                        ? "#FC734D"
                        : "#0297DE"
                  }
                  strokeOpacity="0.34"
                  strokeWidth="0.22"
                />
                <circle
                  cx={tetherEnd.x}
                  cy={tetherEnd.y}
                  r="0.62"
                  fill="#04090E"
                  stroke={
                    activeZone.status === "alert"
                      ? "#E5484D"
                      : activeZone.status === "watch"
                        ? "#FC734D"
                        : "#0297DE"
                  }
                  strokeWidth="0.26"
                />
              </g>

              {/* Interactive Frosted Glass Station Plates */}
              {zones.map((z) => {
                const isChefStation = z.id === highlight;
                const isSelected = lockedId === z.id;
                const isHovered = hoveredId === z.id;
                const isFocused = focusedId === z.id;
                const isLiveTarget = liveActiveZone?.id === z.id;
                const isWatchOrAlert = z.status === "watch" || z.status === "alert";
                const emphasized = isSelected || isHovered || isFocused || isLiveTarget;

                const hasBadge = isChefStation || isWatchOrAlert;
                const isWide = z.w >= 28;
                const badgeFill =
                  z.status === "alert"
                    ? "#E5484D"
                    : isWatchOrAlert
                      ? "#FC734D"
                      : "#0297DE";
                const badgeText = isChefStation
                  ? isWide
                    ? "YOUR STATION"
                    : "YOURS"
                  : z.status === "alert"
                    ? "ALERT"
                    : "WATCH";
                const badgeWidth = isChefStation ? (isWide ? 14.0 : 7.8) : 8.2;
                const badgeInline = hasBadge && isWide;
                const badgeBottom = hasBadge && !isWide;

                const titleY = compact
                  ? badgeBottom
                    ? z.y + 6.4
                    : z.y + 8.15
                  : z.y + 5.75;
                const dotY = compact
                  ? badgeBottom
                    ? z.y + 5.25
                    : z.y + 7.0
                  : z.y + 4.6;

                const badgeX = badgeInline
                  ? z.x + z.w - badgeWidth - 1.4
                  : z.x + (compact ? 2.1 : z.w - badgeWidth - 1.35);
                const badgeY = badgeInline
                  ? compact
                    ? z.y + 5.35
                    : z.y + 2.9
                  : compact
                    ? z.y + 8.95
                    : z.y + z.h - 4.45;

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
                    {/* Crisp keyboard focus or chef assignment architectural outline */}
                    {(isChefStation || isFocused) && (
                      <rect
                        x={z.x - 0.72}
                        y={z.y - 0.72}
                        width={z.w + 1.44}
                        height={z.h + 1.44}
                        rx="2.35"
                        fill="none"
                        stroke={isFocused ? "#F5F5F7" : badgeFill}
                        strokeOpacity={isFocused ? 0.92 : 0.56}
                        strokeWidth={isFocused ? 0.34 : 0.24}
                      />
                    )}

                    {/* Translucent frosted glass station plate */}
                    <rect
                      x={z.x}
                      y={z.y}
                      width={z.w}
                      height={z.h}
                      rx="1.8"
                      fill={zoneFill(z.status, emphasized)}
                      stroke={zoneStroke(z.status, emphasized, isChefStation)}
                      strokeOpacity={zoneStrokeOpacity(z.status, emphasized, isChefStation)}
                      strokeWidth={isSelected ? 0.48 : emphasized ? 0.40 : isWatchOrAlert ? 0.34 : 0.26}
                      className="pyro-map-zone-rect"
                    />

                    {/* Clean specular top edge glass highlight */}
                    <line
                      x1={z.x + 1.5}
                      y1={z.y + 0.26}
                      x2={z.x + z.w - 1.5}
                      y2={z.y + 0.26}
                      stroke="#FFFFFF"
                      strokeOpacity={emphasized ? 0.38 : 0.18}
                      strokeWidth="0.18"
                      strokeLinecap="round"
                    />

                    {/* Status dot (calm single ring strictly for watch/alert) */}
                    {isWatchOrAlert && (
                      <circle
                        cx={z.x + 2.6}
                        cy={dotY}
                        r="1.15"
                        fill="none"
                        stroke={statusDotColor[z.status]}
                        strokeWidth="0.22"
                        className="pyro-map-watch-beacon"
                      />
                    )}
                    <circle cx={z.x + 2.6} cy={dotY} r="0.88" fill={statusDotColor[z.status]} />

                    {/* High-legibility station title */}
                    <text
                      x={z.x + 4.65}
                      y={titleY}
                      fontSize={compact ? 3.45 : 3.18}
                      fontWeight="600"
                      letterSpacing="-0.01em"
                      fill="#F5F5F7"
                      fontFamily="var(--font-archivo)"
                    >
                      {z.name}
                    </text>

                    {/* High-contrast dark-on-fill station badge (YOUR STATION / WATCH / ALERT) */}
                    {hasBadge && (
                      <g>
                        <rect
                          x={badgeX}
                          y={badgeY}
                          width={badgeWidth}
                          height="3.25"
                          rx="1.62"
                          fill={badgeFill}
                        />
                        <text
                          x={badgeX + badgeWidth / 2}
                          y={badgeY + 2.18}
                          fontSize="1.58"
                          textAnchor="middle"
                          fontWeight="700"
                          letterSpacing="0.04em"
                          fill="#02070A"
                          fontFamily="var(--font-archivo)"
                        >
                          {badgeText}
                        </text>
                      </g>
                    )}

                    {/* Station note (non-compact mode) */}
                    {!compact && (
                      <text
                        x={z.x + 2.35}
                        y={z.y + z.h - 2.35}
                        fontSize="1.96"
                        fill={isWatchOrAlert ? "#F4CFC3" : "#A1A8AE"}
                        fontFamily="var(--font-archivo)"
                      >
                        {truncateNote(z.note, z.w, badgeBottom ? badgeWidth + 1.5 : 0)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Charging Dock Bay */}
              <g aria-label="PyroBot charging dock">
                <rect
                  x="87.4"
                  y="26.1"
                  width="8.4"
                  height="7.8"
                  rx="1.45"
                  fill={`url(#${ids.dockFill})`}
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="0.26"
                />
                <line
                  x1="88.6"
                  y1="26.35"
                  x2="94.6"
                  y2="26.35"
                  stroke="#FFFFFF"
                  strokeOpacity="0.22"
                  strokeWidth="0.16"
                  strokeLinecap="round"
                />
                <line
                  x1="94.9"
                  y1="27.8"
                  x2="94.9"
                  y2="32.2"
                  stroke="#0297DE"
                  strokeOpacity="0.86"
                  strokeWidth="0.44"
                  strokeLinecap="round"
                />
                <circle cx="89.0" cy="27.7" r="0.46" fill="#3DBE8B" />
                <text
                  x="91.35"
                  y="31.55"
                  fontSize="1.92"
                  textAnchor="middle"
                  fontWeight="600"
                  letterSpacing="0.05em"
                  fill="#A1A8AE"
                  fontFamily="var(--font-geist-mono)"
                >
                  DOCK
                </text>
              </g>

              {/* PyroBot P1 Rover Marker with Directional Heading Cone & Single Optical Pulse */}
              <g
                className="pyro-map-rover pointer-events-none"
                style={{
                  transform: `translate(${roverPos.x}px, ${roverPos.y}px)`,
                }}
              >
                {/* Refined directional field-of-view heading cone */}
                <g
                  className="pyro-map-heading-cone"
                  style={{
                    transform: `rotate(${headingDeg.toFixed(1)}deg)`,
                  }}
                >
                  <path
                    d="M 0 0 L -4.85 -9.45 A 10.6 10.6 0 0 1 4.85 -9.45 Z"
                    fill={`url(#${ids.headingConeGrad})`}
                  />
                  <line
                    x1="0"
                    y1="-2.6"
                    x2="-4.7"
                    y2="-9.15"
                    stroke="#0297DE"
                    strokeOpacity="0.22"
                    strokeWidth="0.16"
                  />
                  <line
                    x1="0"
                    y1="-2.6"
                    x2="4.7"
                    y2="-9.15"
                    stroke="#0297DE"
                    strokeOpacity="0.22"
                    strokeWidth="0.16"
                  />
                  {/* Crisp directional heading notch on outer rim */}
                  <path
                    d="M -0.65 -2.55 L 0 -3.45 L 0.65 -2.55"
                    fill="none"
                    stroke="#0297DE"
                    strokeWidth="0.34"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>

                {/* Subtle single optical pulse ring */}
                <circle
                  cx="0"
                  cy="0"
                  r="2.45"
                  fill="none"
                  stroke="#0297DE"
                  strokeWidth="0.28"
                  className="pyro-map-rover-pulse"
                />

                {/* Precision rover chassis disc */}
                <circle r="3.2" fill="#02070A" fillOpacity="0.82" />
                <circle r="2.55" fill="#0A141D" stroke="#0297DE" strokeWidth="0.46" />
                <circle r="1.72" fill="#131E29" stroke="#FFFFFF" strokeOpacity="0.26" strokeWidth="0.18" />
                <circle r="0.82" fill="#FC734D" />
                <circle cx="-0.2" cy="-0.2" r="0.24" fill="#FFB45E" />

                {/* Rover pill label */}
                {!compact && (
                  <g transform={`translate(0 ${roverLabelOffsetY})`}>
                    <rect
                      x="-6.2"
                      y="-1.65"
                      width="12.4"
                      height="3.3"
                      rx="1.65"
                      fill="#060D14"
                      fillOpacity="0.94"
                      stroke="rgba(255,255,255,0.20)"
                      strokeWidth="0.22"
                    />
                    <text
                      x="0"
                      y="0.56"
                      fontSize="1.68"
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

            {/* Outer crisp glass perimeter stroke */}
            <rect
              x="0.6"
              y="0.6"
              width="98.8"
              height="58.8"
              rx="2.4"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="0.24"
            />
          </svg>
        </div>

        {/* Compact mode micro readout bar */}
        {compact && (
          <div
            aria-live="polite"
            className="relative z-10 flex items-center justify-between gap-2 border-t border-white/[0.08] bg-[#070D14]/90 px-3 py-1.5 text-[11.5px]"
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
              {distanceMeters(activeZone, roverPos)}
            </span>
          </div>
        )}
      </div>

      {/* Full mode: Compact Horizontal Liquid Glass Station Pill Strip + Frosted Liquid Glass Inspector Sheet */}
      {!compact && (
        <div className="mt-2.5 space-y-2.5">
          {/* Sleek horizontal Liquid Glass station pill strip */}
          <div
            role="group"
            aria-label="Kitchen stations"
            className="lg-well flex flex-wrap items-center gap-1.5 rounded-[14px] p-1.5"
          >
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
                    "press inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 motion-reduce:transform-none motion-reduce:transition-none",
                    isSelected
                      ? isAlert
                        ? "border border-alert bg-alert font-semibold text-on-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.30),0_6px_16px_-6px_rgba(229,72,77,0.55)]"
                        : isWatch
                          ? "border border-ember bg-ember font-semibold text-on-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_6px_16px_-6px_rgba(252,115,77,0.55)]"
                          : "border border-brand bg-brand font-semibold text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_6px_16px_-6px_rgba(2,151,222,0.55)]"
                      : cn(
                          "lg-pill text-ink-2 hover:border-white/[0.24] hover:text-ink",
                          isHovered && "border-white/[0.24] text-ink",
                          isWatch && "border-ember/35 text-ink",
                          isAlert && "border-alert/40 text-ink",
                        ),
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: isSelected ? "#02070A" : statusDotColor[z.status],
                    }}
                  />
                  <span>{z.name}</span>
                  {isChefStation && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-[1px] text-[10px] font-bold leading-tight",
                        isSelected
                          ? "bg-black/15 text-on-ink"
                          : isWatch
                            ? "bg-ember text-on-ink"
                            : "bg-brand text-on-brand",
                      )}
                    >
                      Yours
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Frosted Liquid Glass Station Details Inspector Sheet */}
          <div
            ref={inspectorGlowRef}
            {...inspectorGlowHandlers}
            aria-live="polite"
            className={cn(
              "lg-sheet relative overflow-hidden rounded-[16px] px-4 py-3.5 transition-[border-color] duration-200 motion-reduce:transition-none",
              activeZone.status === "watch"
                ? "border-ember/38"
                : activeZone.status === "alert"
                  ? "border-alert/45"
                  : "border-white/[0.15]",
            )}
          >
            {/* Pointer-tracking fine specular light layer */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[inherit]"
              style={{
                background:
                  "radial-gradient(240px circle at var(--lx, 50%) var(--ly, 50%), rgba(255,255,255,0.08), transparent 65%)",
                opacity: reducedMotion ? 0 : "var(--lo, 0)",
                transition: reducedMotion ? "none" : "opacity 220ms ease",
              }}
            />

            <div key={activeZone.id} className="pyro-inspector-enter relative z-10">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: statusDotColor[activeZone.status] }}
                    />
                    <span className="text-[14.5px] font-semibold tracking-[-0.012em] text-ink">
                      {activeZone.name}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        activeZone.status === "watch"
                          ? "bg-ember text-on-ink"
                          : activeZone.status === "alert"
                            ? "bg-alert text-on-ink"
                            : "bg-ok-soft text-ok ring-1 ring-inset ring-ok/30",
                      )}
                    >
                      {activeZone.status === "watch" && <Flame className="size-3" aria-hidden="true" />}
                      {statusLabelMap[activeZone.status]}
                    </span>
                    {activeZone.id === highlight && (
                      <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-on-brand">
                        Your station
                      </span>
                    )}
                    {liveActiveZone?.id === activeZone.id && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-brand/40 bg-brand/[0.14] px-2 py-0.5 text-[11px] font-medium text-ink">
                        <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
                        Live target
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[12.5px] leading-snug text-ink-2">{activeZone.note}</p>
                </div>

                <div className="flex items-center gap-2">
                  {lockedId ? (
                    <button
                      type="button"
                      onClick={() => setSelection(null)}
                      className="lg-pill press inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:border-white/[0.28] hover:text-ink motion-reduce:transform-none"
                    >
                      <X className="size-3" aria-hidden="true" />
                      Clear lock
                    </button>
                  ) : (
                    <span className="tabular text-[11px] text-ink-3">
                      {watchCount} watch · {clearCount} clear
                    </span>
                  )}
                </div>
              </div>

              <dl className="lg-well mt-3 grid grid-cols-2 divide-y divide-white/[0.07] rounded-[12px] text-[12px] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="px-3 py-2">
                  <dt className="text-[11px] text-ink-3">Rover distance</dt>
                  <dd className="mt-0.5 font-mono text-[12.5px] font-medium text-ink">
                    <LiquidMetricNumber value={activeRangeMeters} decimals={1} suffix=" m" duration={260} />
                  </dd>
                </div>
                <div className="px-3 py-2">
                  <dt className="text-[11px] text-ink-3">Station bay</dt>
                  <dd className="tabular mt-0.5 font-mono text-[12.5px] font-medium text-ink">
                    {zoneDimensionsMeters(activeZone)}
                  </dd>
                </div>
                <div className="col-span-2 px-3 py-2 sm:col-span-1">
                  <dt className="text-[11px] text-ink-3">Latest incident</dt>
                  <dd className="tabular mt-0.5 truncate text-[12px] font-medium text-ink">
                    {activeIncident
                      ? `${activeIncident.kind} · ${activeIncident.time} (${Math.round(activeIncident.confidence * 100)}%)`
                      : "No recent events"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


