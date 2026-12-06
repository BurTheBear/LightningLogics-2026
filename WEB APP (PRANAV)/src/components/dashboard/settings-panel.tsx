"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import gsap from "gsap";
import {
  Bell,
  Check,
  Clock,
  Flame,
  Lock,
  MapPin,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Thermometer,
  Timer,
  Wind,
} from "lucide-react";
import {
  LiquidGlassPill,
  LiquidGlassSurface,
  LiquidSegmentedControl,
  LiquidSwitch,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
import {
  GlassProgressBar,
  useReducedMotion,
} from "@/components/dashboard/motion-primitives";
import { stationName, zones, type ZoneId } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import {
  DEFAULT_FIRE_THRESHOLD_PCT,
  DEFAULT_TARGET_STANDOFF_CM,
} from "@/lib/uno-q-live";
import { cn } from "@/lib/utils";

type Sensitivity = "Low" | "Medium" | "High";
type PatrolSchedule = "service" | "extended" | "always";

interface PyroSettings {
  zones: Record<ZoneId, Sensitivity>;
  smokePreAlerts: boolean;
  supervisorEscalation: boolean;
  patrolSchedule: PatrolSchedule;
}

const STORAGE_KEY = "pyro-settings-v1";
const CHANGE_EVENT = "pyro-settings-v1-change";
const CHEF_PAUSE_SECONDS = 20 * 60;
const FIRE_THRESHOLD_PCT = DEFAULT_FIRE_THRESHOLD_PCT;
const STANDOFF_CM = DEFAULT_TARGET_STANDOFF_CM;
const STANDOFF_FT = Number((STANDOFF_CM / 30.48).toFixed(2));

const SENSITIVITY_OPTIONS: ReadonlyArray<LiquidSegmentOption<Sensitivity>> = [
  { value: "Low", label: "Low", tone: "ink" },
  { value: "Medium", label: "Medium", tone: "brand" },
  { value: "High", label: "High", tone: "ember" },
];

const PATROL_SCHEDULE_OPTIONS: ReadonlyArray<LiquidSegmentOption<PatrolSchedule>> = [
  { value: "service", label: "Service", tone: "brand" },
  { value: "extended", label: "Extended", tone: "brand" },
  { value: "always", label: "24/7", tone: "ember" },
];

const PATROL_SCHEDULE_META: Record<
  PatrolSchedule,
  { label: string; hours: string; cadence: string }
> = {
  service: {
    label: "Service hours",
    hours: "6:00 am – 11:30 pm",
    cadence: "Active kitchen sweep",
  },
  extended: {
    label: "Extended prep & close",
    hours: "5:00 am – 1:00 am",
    cadence: "Prep, service & closing checks",
  },
  always: {
    label: "Continuous 24/7 watch",
    hours: "All hours",
    cadence: "Unattended overnight thermal guard",
  },
};

const DEFAULT_ZONES: Record<ZoneId, Sensitivity> = {
  grill: "High",
  fryers: "High",
  prep: "Medium",
  pass: "Medium",
  dish: "Medium",
  walkin: "Medium",
};

const DEFAULT_SETTINGS: PyroSettings = {
  zones: DEFAULT_ZONES,
  smokePreAlerts: true,
  supervisorEscalation: true,
  patrolSchedule: "service",
};

function isSensitivity(value: unknown): value is Sensitivity {
  return value === "Low" || value === "Medium" || value === "High";
}

function isPatrolSchedule(value: unknown): value is PatrolSchedule {
  return value === "service" || value === "extended" || value === "always";
}

function parseSettings(raw: string | null): PyroSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<{
      zones: Partial<Record<ZoneId, unknown>>;
      smokePreAlerts: unknown;
      supervisorEscalation: unknown;
      patrolSchedule: unknown;
    }>;
    if (!parsed || typeof parsed !== "object") return DEFAULT_SETTINGS;

    const parsedZones =
      parsed.zones && typeof parsed.zones === "object" ? parsed.zones : {};
    const nextZones: Record<ZoneId, Sensitivity> = {
      grill: isSensitivity(parsedZones.grill) ? parsedZones.grill : DEFAULT_ZONES.grill,
      fryers: isSensitivity(parsedZones.fryers) ? parsedZones.fryers : DEFAULT_ZONES.fryers,
      prep: isSensitivity(parsedZones.prep) ? parsedZones.prep : DEFAULT_ZONES.prep,
      pass: isSensitivity(parsedZones.pass) ? parsedZones.pass : DEFAULT_ZONES.pass,
      dish: isSensitivity(parsedZones.dish) ? parsedZones.dish : DEFAULT_ZONES.dish,
      walkin: isSensitivity(parsedZones.walkin) ? parsedZones.walkin : DEFAULT_ZONES.walkin,
    };

    return {
      zones: nextZones,
      smokePreAlerts:
        typeof parsed.smokePreAlerts === "boolean"
          ? parsed.smokePreAlerts
          : DEFAULT_SETTINGS.smokePreAlerts,
      supervisorEscalation:
        typeof parsed.supervisorEscalation === "boolean"
          ? parsed.supervisorEscalation
          : DEFAULT_SETTINGS.supervisorEscalation,
      patrolSchedule: isPatrolSchedule(parsed.patrolSchedule)
        ? parsed.patrolSchedule
        : DEFAULT_SETTINGS.patrolSchedule,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let cachedRaw: string | null | undefined = undefined;
let cachedParsed: PyroSettings = DEFAULT_SETTINGS;
let memoryRaw: string | null = null;

function subscribeSettings(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function getSavedSettingsSnapshot(): PyroSettings {
  let raw: string | null = memoryRaw;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored !== null) raw = stored;
  } catch {
    // Private browsing or blocked storage: fall back cleanly to memory.
  }
  if (raw === cachedRaw) return cachedParsed;
  cachedRaw = raw;
  cachedParsed = parseSettings(raw);
  return cachedParsed;
}

function getServerSettingsSnapshot(): PyroSettings {
  return DEFAULT_SETTINGS;
}

function persistSettings(next: PyroSettings) {
  const serialized = JSON.stringify(next);
  memoryRaw = serialized;
  cachedRaw = serialized;
  cachedParsed = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Private browsing or blocked storage: state still updates in-memory.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function settingsEqual(a: PyroSettings, b: PyroSettings): boolean {
  if (
    a.smokePreAlerts !== b.smokePreAlerts ||
    a.supervisorEscalation !== b.supervisorEscalation ||
    a.patrolSchedule !== b.patrolSchedule
  ) {
    return false;
  }
  for (const zone of zones) {
    if (a.zones[zone.id] !== b.zones[zone.id]) return false;
  }
  return true;
}

function countDiffs(a: PyroSettings, b: PyroSettings): number {
  let count = 0;
  for (const zone of zones) {
    if (a.zones[zone.id] !== b.zones[zone.id]) count += 1;
  }
  if (a.smokePreAlerts !== b.smokePreAlerts) count += 1;
  if (a.supervisorEscalation !== b.supervisorEscalation) count += 1;
  if (a.patrolSchedule !== b.patrolSchedule) count += 1;
  return count;
}

function sensitivityPillTone(level: Sensitivity): "neutral" | "brand" | "ember" {
  if (level === "High") return "ember";
  if (level === "Medium") return "brand";
  return "neutral";
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function SettingsPanel() {
  const { user, isSupervisor } = useDemoUser();
  const isGuest = user.role === "Guest";
  const reducedMotion = useReducedMotion();

  const savedSettings = useSyncExternalStore(
    subscribeSettings,
    getSavedSettingsSnapshot,
    getServerSettingsSnapshot,
  );
  const [draft, setDraft] = useState<PyroSettings | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const saveTimerRef = useRef<number | null>(null);

  // Chef station pause timer state (kept in SettingsPanel so role switches preserve live countdown)
  const [pauseRemainingSec, setPauseRemainingSec] = useState(0);
  const pauseEndsAtRef = useRef<number | null>(null);
  const isChefPaused = pauseRemainingSec > 0;

  const roleSectionsRef = useRef<HTMLDivElement | null>(null);
  const lastUserIdRef = useRef<string>(user.id);

  const activeSupervisorSettings = draft ?? savedSettings;
  const dirtyCount = useMemo(
    () => (draft ? countDiffs(draft, savedSettings) : 0),
    [draft, savedSettings],
  );
  const isDirty = dirtyCount > 0;
  const isUsingDefaults = useMemo(
    () => settingsEqual(activeSupervisorSettings, DEFAULT_SETTINGS),
    [activeSupervisorSettings],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  // Live 1-second wall-clock countdown for Chef's 20-minute station pause
  useEffect(() => {
    if (!isChefPaused) return;
    const intervalId = window.setInterval(() => {
      const endsAt = pauseEndsAtRef.current;
      if (!endsAt) {
        setPauseRemainingSec(0);
        return;
      }
      const next = Math.max(0, Math.floor((endsAt - Date.now()) / 1000));
      setPauseRemainingSec(next);
      if (next === 0) {
        pauseEndsAtRef.current = null;
      }
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isChefPaused]);

  // Smooth cross-fade reveal when switching roles (initial mount handled by LenisPanel)
  useEffect(() => {
    if (lastUserIdRef.current === user.id) return;
    lastUserIdRef.current = user.id;

    const container = roleSectionsRef.current;
    if (!container || reducedMotion) return;

    const targets = container.querySelectorAll<HTMLElement>("[data-pyro-reveal]");
    if (targets.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: 10, scale: 0.994 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.36,
          stagger: 0.045,
          ease: "power3.out",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    }, container);

    return () => ctx.revert();
  }, [user.id, reducedMotion]);

  function updateDraft(updater: (prev: PyroSettings) => PyroSettings) {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setJustSaved(false);
    setDraft((prev) => {
      const next = updater(prev ?? savedSettings);
      return settingsEqual(next, savedSettings) ? null : next;
    });
  }

  function handleZoneChange(zoneId: ZoneId, level: Sensitivity) {
    updateDraft((prev) => ({
      ...prev,
      zones: { ...prev.zones, [zoneId]: level },
    }));
  }

  function handleSave() {
    if (!isDirty) return;
    persistSettings(activeSupervisorSettings);
    setDraft(null);
    setJustSaved(true);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      setJustSaved(false);
      saveTimerRef.current = null;
    }, 2400);
  }

  function handleResetUnsaved() {
    setDraft(null);
    setJustSaved(false);
  }

  function handleRestoreDefaults() {
    updateDraft(() => DEFAULT_SETTINGS);
  }

  function handleChefPause() {
    pauseEndsAtRef.current = Date.now() + CHEF_PAUSE_SECONDS * 1000;
    setPauseRemainingSec(CHEF_PAUSE_SECONDS - 1);
  }

  function handleChefResume() {
    pauseEndsAtRef.current = null;
    setPauseRemainingSec(0);
  }

  const scopeLabel = stationName(user.station);
  const rolePillClass = isSupervisor
    ? "bg-brand text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.36),0_6px_18px_-4px_rgba(2,151,222,0.55)]"
    : isGuest
      ? "lg-pill text-ink-2"
      : "bg-ember text-on-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.36),0_6px_18px_-4px_rgba(252,115,77,0.52)]";

  const showFloatingSave = isSupervisor && (isDirty || justSaved);
  const effectiveSettings = isSupervisor ? activeSupervisorSettings : savedSettings;
  const highZoneCount = zones.filter((z) => effectiveSettings.zones[z.id] === "High").length;

  return (
    <div className="mx-auto max-w-[880px] p-5 pb-12 sm:p-6 sm:pb-14">
      {/* iOS 26 Liquid Glass Profile & Role Identity Hero */}
      <LiquidGlassSurface
        as="section"
        tier="hero"
        data-pyro-reveal
        className="p-6 sm:p-7"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-0 w-full select-none overflow-hidden sm:w-[46%]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/renders/pyro-closeup-unoq.png"
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center opacity-[0.40] [mask-image:radial-gradient(ellipse_92%_92%_at_76%_48%,#000_24%,rgba(0,0,0,0.44)_58%,transparent_94%)] [-webkit-mask-image:radial-gradient(ellipse_92%_92%_at_76%_48%,#000_24%,rgba(0,0,0,0.44)_58%,transparent_94%)]"
          />
        </div>

        <div className="relative z-10 max-w-[560px]">
          <div className="flex items-center gap-4">
            <div
              aria-hidden="true"
              className={cn(
                "grid size-13 shrink-0 place-items-center rounded-2xl border text-[16px] font-bold tracking-[-0.02em] shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_14px_28px_-14px_rgba(0,0,0,0.9)] backdrop-blur-lg",
                isSupervisor
                  ? "border-brand/45 bg-brand/[0.18] text-[#7dd3fc]"
                  : isGuest
                    ? "border-white/[0.16] bg-white/[0.08] text-ink-2"
                    : "border-ember/45 bg-ember/[0.18] text-[#ffb097]",
              )}
            >
              {user.initials}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[22px] font-bold tracking-[-0.03em] text-ink">
                {user.name}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[12px] font-semibold tracking-[0.005em]",
                    rolePillClass,
                  )}
                >
                  <ShieldCheck className="size-3.5" strokeWidth={2.2} />
                  {user.role}
                </span>
                <LiquidGlassPill tone="neutral" size="xs">
                  <MapPin className="size-3 text-ink-2" />
                  {scopeLabel}
                </LiquidGlassPill>
                {isSupervisor ? (
                  <LiquidGlassPill tone="brand" size="xs" dot>
                    {highZoneCount} high-sensitivity {highZoneCount === 1 ? "zone" : "zones"}
                  </LiquidGlassPill>
                ) : !isGuest ? (
                  isChefPaused ? (
                    <LiquidGlassPill tone="ember" size="xs" pulse className="tabular-nums">
                      Paused · {formatCountdown(pauseRemainingSec)}
                    </LiquidGlassPill>
                  ) : (
                    <LiquidGlassPill tone="ok" size="xs" dot>
                      Patrolling {scopeLabel}
                    </LiquidGlassPill>
                  )
                ) : (
                  <LiquidGlassPill tone="neutral" size="xs">
                    Read-only view
                  </LiquidGlassPill>
                )}
              </div>
            </div>
          </div>

          <p className="mt-4 text-[14px] leading-relaxed text-ink-2">
            {isSupervisor
              ? `${user.firstName}, as supervisor you control kitchen-wide fire sensitivity, smoke pre-alerts, and patrol coverage.`
              : isGuest
                ? "You're viewing in Guest mode. Switch to Dana (Supervisor) in the top bar for kitchen-wide controls, or Priya (Chef) to pause patrol at the Grill station."
                : `${user.firstName}, manage patrol timing for your station (${scopeLabel}) and review active fire routing. Kitchen-wide thresholds belong to the supervisor.`}
          </p>
        </div>
      </LiquidGlassSurface>

      {/* Role-scoped Grouped Inset Liquid Glass Lists */}
      <div ref={roleSectionsRef}>
        {isSupervisor ? (
          <SupervisorSettings
            settings={activeSupervisorSettings}
            isUsingDefaults={isUsingDefaults}
            onZoneChange={handleZoneChange}
            onSmokePreAlertsChange={(checked) =>
              updateDraft((prev) => ({ ...prev, smokePreAlerts: checked }))
            }
            onSupervisorEscalationChange={(checked) =>
              updateDraft((prev) => ({ ...prev, supervisorEscalation: checked }))
            }
            onPatrolScheduleChange={(patrolSchedule) =>
              updateDraft((prev) => ({ ...prev, patrolSchedule }))
            }
            onRestoreDefaults={handleRestoreDefaults}
          />
        ) : isGuest ? (
          <GuestSettings settings={savedSettings} />
        ) : (
          <ChefSettings
            stationId={user.station}
            settings={savedSettings}
            pauseRemainingSec={pauseRemainingSec}
            onPause={handleChefPause}
            onResume={handleChefResume}
          />
        )}
      </div>

      {/* Floating iOS 26 Liquid Glass Save Capsule — Supervisor (Dana) ONLY */}
      {isSupervisor && (
        <div
          aria-hidden={!showFloatingSave}
          className="pointer-events-none sticky bottom-5 z-30 mt-8 flex justify-center"
        >
          <div
            className={cn(
              "lg-sheet lg-chromatic flex flex-wrap items-center justify-between gap-3 rounded-full py-2 pl-4 pr-2 transition-[transform,opacity,border-color] duration-[380ms] ease-[var(--ease-spring)] motion-reduce:transition-none sm:min-w-[420px]",
              showFloatingSave
                ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
                : "pointer-events-none translate-y-4 scale-[0.98] opacity-0",
              justSaved && !isDirty && "border-ok/40 sm:min-w-[290px]",
            )}
          >
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 pl-1 text-[13px] font-medium"
            >
              {justSaved && !isDirty ? (
                <>
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border border-ok/45 bg-ok/20 text-ok",
                      !reducedMotion && "msg-in",
                    )}
                  >
                    <Check className="size-3.5" strokeWidth={2.6} />
                  </span>
                  <span className="font-semibold text-ok">Saved</span>
                  <span className="hidden text-[12.5px] text-ink-2 sm:inline">
                    Preferences stored locally
                  </span>
                </>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full bg-brand shadow-[0_0_10px_rgba(2,151,222,0.85)]"
                  />
                  <span className="tabular-nums text-ink">
                    {dirtyCount} unsaved {dirtyCount === 1 ? "change" : "changes"}
                  </span>
                </>
              )}
            </div>

            {isDirty && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  tabIndex={showFloatingSave ? 0 : -1}
                  disabled={!showFloatingSave}
                  onClick={handleResetUnsaved}
                  className="lg-pill press inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-ink-2 hover:text-ink"
                >
                  <RotateCcw className="size-3.5" strokeWidth={2} />
                  Reset
                </button>
                <button
                  type="button"
                  tabIndex={showFloatingSave ? 0 : -1}
                  disabled={!showFloatingSave}
                  onClick={handleSave}
                  className="press lg-specular-sweep inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-brand px-4 py-1.5 text-[13px] font-semibold text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_8px_22px_-6px_rgba(2,151,222,0.62)] transition-[filter,transform] duration-150 hover:brightness-105"
                >
                  <Check className="size-3.5" strokeWidth={2.5} />
                  Save changes
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   Grouped Inset iOS 26 Building Blocks
   ============================================================================ */

function GroupedSection({
  title,
  desc,
  action,
  children,
}: {
  title: string;
  desc?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section data-pyro-reveal className="mt-7">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="min-w-0">
          <h3 className="text-[16px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
          {desc && (
            <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{desc}</p>
          )}
        </div>
        {action}
      </div>
      <div
        data-specular
        className="lg-panel mt-3 divide-y divide-white/[0.08]"
      >
        {children}
      </div>
    </section>
  );
}

function RowIcon({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "brand" | "ember" | "ok";
  children: React.ReactNode;
}) {
  const toneClass =
    tone === "brand"
      ? "border-brand/35 bg-brand/[0.14] text-[#7dd3fc]"
      : tone === "ember"
        ? "border-ember/35 bg-ember/[0.15] text-[#ffb097]"
        : tone === "ok"
          ? "border-ok/35 bg-ok/[0.14] text-[#7ee8be]"
          : "border-white/[0.12] bg-white/[0.05] text-ink-2";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-[10px] border shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]",
        toneClass,
      )}
    >
      {children}
    </span>
  );
}

function SettingRow({
  icon,
  label,
  hint,
  meta,
  children,
  footer,
}: {
  icon?: React.ReactNode;
  label: string;
  hint?: string;
  meta?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="px-5 py-4 transition-colors duration-200 hover:bg-white/[0.022]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {icon}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[14.5px] font-medium tracking-[-0.01em] text-ink">
                {label}
              </p>
              {meta}
            </div>
            {hint && (
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
                {hint}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 self-start sm:self-center">
          {children}
        </div>
      </div>
      {footer}
    </div>
  );
}

function SafetyThresholdWell() {
  return (
    <div className="lg-well mt-3.5 grid grid-cols-1 gap-2.5 p-3.5 sm:grid-cols-3">
      <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-start sm:gap-0.5">
        <span className="text-[12px] text-ink-3">Fire trigger</span>
        <span className="text-[13.5px] font-semibold tabular-nums text-ink">
          ≥ {FIRE_THRESHOLD_PCT}% confidence
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-start sm:gap-0.5">
        <span className="text-[12px] text-ink-3">Camera-to-fire stop</span>
        <span className="text-[13.5px] font-semibold tabular-nums text-ink">
          {STANDOFF_FT} ft ({STANDOFF_CM} cm)
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-start sm:gap-0.5">
        <span className="text-[12px] text-ink-3">Blanket deployment</span>
        <span className="text-[13.5px] font-semibold text-ink">
          AEGIS-DRAG passive
        </span>
      </div>
    </div>
  );
}

function PatrolAndRoutingSection({
  settings,
  stationScope,
}: {
  settings: PyroSettings;
  stationScope: string;
}) {
  const schedule = PATROL_SCHEDULE_META[settings.patrolSchedule];

  return (
    <GroupedSection
      title="Kitchen Patrol & Alert Routing"
      desc="Read-only summary of active patrol windows and how fire and smoke alerts reach kitchen staff."
    >
      <SettingRow
        icon={
          <RowIcon tone="brand">
            <Clock className="size-4" strokeWidth={1.9} />
          </RowIcon>
        }
        label="Active patrol hours"
        hint={`${schedule.label} · ${schedule.cadence}`}
      >
        <LiquidGlassPill tone="brand" size="xs" className="tabular-nums">
          {schedule.hours}
        </LiquidGlassPill>
      </SettingRow>

      <SettingRow
        icon={
          <RowIcon tone="ember">
            <Flame className="size-4" strokeWidth={1.9} />
          </RowIcon>
        }
        label={`Fire confirmation routing (≥ ${FIRE_THRESHOLD_PCT}%)`}
        hint={
          settings.supervisorEscalation
            ? "Immediate alert to Supervisor (Dana K.) and assigned station chef, with autonomous AEGIS-DRAG approach."
            : "Alert routed to assigned station chef with autonomous AEGIS-DRAG approach; supervisor logged."
        }
      >
        <LiquidGlassPill tone="ember" size="xs" dot>
          {settings.supervisorEscalation ? "Supervisor + Chef" : "Station Chef"}
        </LiquidGlassPill>
      </SettingRow>

      <SettingRow
        icon={
          <RowIcon tone={settings.smokePreAlerts ? "ok" : "neutral"}>
            <Radio className="size-4" strokeWidth={1.9} />
          </RowIcon>
        }
        label="Early smoke watch routing"
        hint={
          settings.smokePreAlerts
            ? `Routes early smoke advisories directly to ${stationScope} before fire threshold triggers.`
            : "Early smoke advisories muted; robot only escalates on confirmed fire detections."
        }
      >
        <LiquidGlassPill
          tone={settings.smokePreAlerts ? "ok" : "neutral"}
          size="xs"
          dot={settings.smokePreAlerts}
        >
          {settings.smokePreAlerts ? "Active" : "Muted"}
        </LiquidGlassPill>
      </SettingRow>
    </GroupedSection>
  );
}

/* ============================================================================
   Role Views: Supervisor (Dana) · Chef (Priya) · Guest
   ============================================================================ */

function SupervisorSettings({
  settings,
  isUsingDefaults,
  onZoneChange,
  onSmokePreAlertsChange,
  onSupervisorEscalationChange,
  onPatrolScheduleChange,
  onRestoreDefaults,
}: {
  settings: PyroSettings;
  isUsingDefaults: boolean;
  onZoneChange: (zoneId: ZoneId, level: Sensitivity) => void;
  onSmokePreAlertsChange: (checked: boolean) => void;
  onSupervisorEscalationChange: (checked: boolean) => void;
  onPatrolScheduleChange: (schedule: PatrolSchedule) => void;
  onRestoreDefaults: () => void;
}) {
  return (
    <>
      <GroupedSection
        title="Safety"
        desc={`Above ${FIRE_THRESHOLD_PCT}% fire confidence, PyroBot drives up to an exact ${STANDOFF_FT} ft (${STANDOFF_CM} cm) camera-to-fire stop so its front yellow AEGIS-DRAG fire blanket covers the fire directly (zero arm motors).`}
      >
        <SettingRow
          icon={
            <RowIcon tone="ok">
              <Lock className="size-4" strokeWidth={2} />
            </RowIcon>
          }
          label="Autonomous fire approach & AEGIS-DRAG passive positioning"
          hint="Always locked on. Anyone can hit Stop Pyro or the red E-STOP to halt all 4WD drive motors immediately."
          meta={
            <LiquidGlassPill tone="ok" size="xs" dot>
              Locked on
            </LiquidGlassPill>
          }
          footer={<SafetyThresholdWell />}
        >
          <LiquidSwitch
            checked
            locked
            tone="ok"
            onCheckedChange={() => {}}
            label="Autonomous fire approach & AEGIS-DRAG passive positioning"
          />
        </SettingRow>
      </GroupedSection>

      <GroupedSection
        title="Zone fire sensitivity"
        desc="Tune detection sensitivity per station. Grill and Fryers default to High; other stations default to Medium."
        action={
          !isUsingDefaults ? (
            <button
              type="button"
              onClick={onRestoreDefaults}
              className="lg-pill press inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-ink-2 hover:text-ink"
            >
              <RotateCcw className="size-3" strokeWidth={2} />
              Restore defaults
            </button>
          ) : undefined
        }
      >
        {zones.map((zone) => {
          const isHotZone = zone.id === "grill" || zone.id === "fryers";
          return (
            <SettingRow
              key={zone.id}
              icon={
                <RowIcon tone={isHotZone ? "ember" : "neutral"}>
                  {isHotZone ? (
                    <Flame className="size-4" strokeWidth={1.9} />
                  ) : (
                    <SlidersHorizontal className="size-4" strokeWidth={1.9} />
                  )}
                </RowIcon>
              }
              label={zone.name}
              hint={zone.note}
            >
              <LiquidSegmentedControl<Sensitivity>
                value={settings.zones[zone.id]}
                onValueChange={(next) => onZoneChange(zone.id, next)}
                options={SENSITIVITY_OPTIONS}
                ariaLabel={`${zone.name} fire detection sensitivity`}
                size="sm"
              />
            </SettingRow>
          );
        })}
      </GroupedSection>

      <GroupedSection
        title="Alerts & patrol schedule"
        desc="Configure how Pyro routes early smoke advisories, supervisor pages, and kitchen patrol hours."
      >
        <SettingRow
          icon={
            <RowIcon tone="brand">
              <Wind className="size-4" strokeWidth={1.9} />
            </RowIcon>
          }
          label="Early smoke pre-alerts"
          hint={`Notify the assigned station chef when rising smoke appears before reaching the ${FIRE_THRESHOLD_PCT}% fire threshold.`}
        >
          <LiquidSwitch
            checked={settings.smokePreAlerts}
            onCheckedChange={onSmokePreAlertsChange}
            tone="brand"
            label="Early smoke pre-alerts"
          />
        </SettingRow>

        <SettingRow
          icon={
            <RowIcon tone="ember">
              <Bell className="size-4" strokeWidth={1.9} />
            </RowIcon>
          }
          label="Immediate supervisor escalation"
          hint={`Page Dana K. immediately whenever a zone crosses ${FIRE_THRESHOLD_PCT}% fire confidence or an unacknowledged watch persists.`}
        >
          <LiquidSwitch
            checked={settings.supervisorEscalation}
            onCheckedChange={onSupervisorEscalationChange}
            tone="ember"
            label="Immediate supervisor escalation"
          />
        </SettingRow>

        <SettingRow
          icon={
            <RowIcon tone="brand">
              <Clock className="size-4" strokeWidth={1.9} />
            </RowIcon>
          }
          label="Patrol hours window"
          hint={`${PATROL_SCHEDULE_META[settings.patrolSchedule].hours} · ${PATROL_SCHEDULE_META[settings.patrolSchedule].cadence}`}
        >
          <LiquidSegmentedControl<PatrolSchedule>
            value={settings.patrolSchedule}
            onValueChange={onPatrolScheduleChange}
            options={PATROL_SCHEDULE_OPTIONS}
            ariaLabel="Patrol hours window"
            size="sm"
          />
        </SettingRow>
      </GroupedSection>

      <PatrolAndRoutingSection settings={settings} stationScope="assigned station chefs" />
    </>
  );
}

function GuestSettings({ settings }: { settings: PyroSettings }) {
  return (
    <>
      <GroupedSection
        title="Safety (view-only)"
        desc="Kitchen-wide fire controls require the Supervisor role."
      >
        <SettingRow
          icon={
            <RowIcon tone="ok">
              <Lock className="size-4" strokeWidth={2} />
            </RowIcon>
          }
          label="Autonomous fire approach & AEGIS-DRAG passive positioning"
          hint={`Above ${FIRE_THRESHOLD_PCT}% fire confidence, stops at ${STANDOFF_FT} ft (${STANDOFF_CM} cm) camera-to-fire so the front yellow fire blanket covers the fire directly (zero arm motors). Anyone can hit Stop Pyro or the red E-STOP to halt all 4WD motors.`}
          meta={
            <LiquidGlassPill tone="ok" size="xs" dot>
              Locked on
            </LiquidGlassPill>
          }
          footer={<SafetyThresholdWell />}
        >
          <LiquidSwitch
            checked
            locked
            tone="ok"
            onCheckedChange={() => {}}
            label="Autonomous fire approach & AEGIS-DRAG passive positioning"
          />
        </SettingRow>
      </GroupedSection>

      <GroupedSection
        title="Zone fire sensitivity (view-only)"
        desc="Current station sensitivity configured by the kitchen supervisor."
      >
        {zones.map((zone) => {
          const level = settings.zones[zone.id];
          const isHotZone = zone.id === "grill" || zone.id === "fryers";
          return (
            <SettingRow
              key={zone.id}
              icon={
                <RowIcon tone={isHotZone ? "ember" : "neutral"}>
                  {isHotZone ? (
                    <Flame className="size-4" strokeWidth={1.9} />
                  ) : (
                    <SlidersHorizontal className="size-4" strokeWidth={1.9} />
                  )}
                </RowIcon>
              }
              label={zone.name}
              hint={zone.note}
            >
              <LiquidGlassPill tone={sensitivityPillTone(level)} size="sm" dot>
                {level}
              </LiquidGlassPill>
            </SettingRow>
          );
        })}
      </GroupedSection>

      <PatrolAndRoutingSection settings={settings} stationScope="assigned station chefs" />
    </>
  );
}

function ChefSettings({
  stationId,
  settings,
  pauseRemainingSec,
  onPause,
  onResume,
}: {
  stationId: ZoneId | "all";
  settings: PyroSettings;
  pauseRemainingSec: number;
  onPause: () => void;
  onResume: () => void;
}) {
  const station = zones.find((z) => z.id === stationId) ?? zones[0];
  const stationTitle = stationName(stationId);
  const stationSensitivity = settings.zones[station.id];
  const isPaused = pauseRemainingSec > 0;
  const remainingPct = (pauseRemainingSec / CHEF_PAUSE_SECONDS) * 100;

  return (
    <>
      <GroupedSection
        title={`My station: ${stationTitle}`}
        desc="Instant station-level patrol control. Changes take effect immediately without saving."
      >
        <SettingRow
          icon={
            <RowIcon tone={isPaused ? "ember" : "brand"}>
              {isPaused ? (
                <Timer className="size-4" strokeWidth={2} />
              ) : (
                <Pause className="size-4" strokeWidth={2} />
              )}
            </RowIcon>
          }
          label={
            isPaused
              ? `Pyro patrol paused at ${stationTitle}`
              : `Pause Pyro at ${stationTitle}`
          }
          hint={
            isPaused
              ? "Pyro stays clear of your station during the rush and resumes automatically when the timer ends."
              : "Keeps the robot out of your way during a rush. Automatically resumes after 20 minutes."
          }
          footer={
            isPaused ? (
              <div className="lg-well msg-in mt-3.5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="inline-flex items-center gap-2 font-medium text-ink">
                    <span
                      aria-hidden="true"
                      className="lg-live-pulse size-2 rounded-full bg-ember"
                    />
                    Station pause active
                  </span>
                  <span className="font-mono text-[13px] font-semibold tabular-nums text-[#ffb097]">
                    {formatCountdown(pauseRemainingSec)}{" "}
                    <span className="font-sans text-[12px] font-normal text-ink-3">
                      / 20:00
                    </span>
                  </span>
                </div>
                <GlassProgressBar
                  progress={remainingPct}
                  tone="ember"
                  label={`${stationTitle} patrol pause remaining`}
                  className="mt-2.5 h-2"
                />
                <p className="mt-2 text-[12px] text-ink-3">
                  Auto-resumes at 00:00 · Emergency AEGIS-DRAG fire protection (≥ {FIRE_THRESHOLD_PCT}%) remains armed.
                </p>
              </div>
            ) : undefined
          }
        >
          {isPaused ? (
            <div className="flex flex-wrap items-center gap-2">
              <LiquidGlassPill
                tone="ember"
                size="sm"
                pulse
                className="font-mono font-semibold tabular-nums"
              >
                {formatCountdown(pauseRemainingSec)}
              </LiquidGlassPill>
              <button
                type="button"
                onClick={onResume}
                className="press lg-specular-sweep inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-brand px-4 py-1.5 text-[13px] font-semibold text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_8px_22px_-6px_rgba(2,151,222,0.58)] transition-[filter,transform] duration-150 hover:brightness-105"
              >
                <Play className="size-3.5" strokeWidth={2.3} />
                Resume patrol
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onPause}
              className="press lg-specular-sweep inline-flex cursor-pointer items-center gap-2 rounded-full bg-ember px-4 py-1.5 text-[13px] font-semibold text-on-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_8px_22px_-6px_rgba(252,115,77,0.55)] transition-[filter,transform] duration-150 hover:brightness-105"
            >
              <Pause className="size-3.5" strokeWidth={2.3} />
              Pause for 20 min
            </button>
          )}
        </SettingRow>
      </GroupedSection>

      <GroupedSection
        title={`${stationTitle} watch summary`}
        desc="Read-only fire telemetry and supervisor-configured thresholds for your assigned station."
      >
        <SettingRow
          icon={
            <RowIcon tone="ember">
              <Thermometer className="size-4" strokeWidth={1.9} />
            </RowIcon>
          }
          label="Live station condition"
          hint={station.note}
        >
          <LiquidGlassPill
            tone={
              station.status === "watch"
                ? "warn"
                : station.status === "alert"
                  ? "alert"
                  : "ok"
            }
            size="xs"
            dot
          >
            {station.status === "watch"
              ? "Active watch"
              : station.status === "alert"
                ? "Alert"
                : "Clear"}
          </LiquidGlassPill>
        </SettingRow>

        <SettingRow
          icon={
            <RowIcon tone={sensitivityPillTone(stationSensitivity)}>
              <Flame className="size-4" strokeWidth={1.9} />
            </RowIcon>
          }
          label={`${stationTitle} detection sensitivity`}
          hint="Managed by Supervisor (Dana K.). Reflects the latest saved kitchen profile."
        >
          <LiquidGlassPill tone={sensitivityPillTone(stationSensitivity)} size="sm" dot>
            {stationSensitivity}
          </LiquidGlassPill>
        </SettingRow>

        <SettingRow
          icon={
            <RowIcon tone="ok">
              <Lock className="size-4" strokeWidth={2} />
            </RowIcon>
          }
          label="AEGIS-DRAG fire override"
          hint={`${FIRE_THRESHOLD_PCT}% fire confidence · ${STANDOFF_FT} ft (${STANDOFF_CM} cm) passive blanket stop. Stop Pyro or red E-STOP halts all 4WD motors immediately.`}
        >
          <LiquidGlassPill tone="ok" size="xs" dot>
            Always armed
          </LiquidGlassPill>
        </SettingRow>
      </GroupedSection>

      <PatrolAndRoutingSection
        settings={settings}
        stationScope={`your ${stationTitle} station`}
      />
    </>
  );
}
