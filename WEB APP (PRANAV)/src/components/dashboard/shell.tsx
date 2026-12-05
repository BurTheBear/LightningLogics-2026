"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import gsap from "gsap";
import { MessagesSquare, LayoutGrid, ShieldAlert, SlidersHorizontal, Gamepad2, Cpu, Flame } from "lucide-react";
import { GlobalEstop, RobotModePill } from "@/components/dashboard/robot-estop";
import { PyroWebGLStage } from "@/components/dashboard/pyro-webgl-stage";
import {
  LiquidGlassFilterDefs,
  LiquidSegmentedControl,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
import { LiquidRouteTransition, useReducedMotion } from "@/components/dashboard/motion-primitives";
import { LogoMark } from "@/components/brand/logo";
import { useDataMode, type DataMode } from "@/lib/data-mode";
import { useDemoUser } from "@/lib/demo-user";
import { UserSwitcher } from "@/components/dashboard/user-switcher";
import { cn } from "@/lib/utils";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const DOCK_SPRING_TRANSITION =
  "transform 380ms cubic-bezier(0.22, 1.15, 0.36, 1), width 340ms cubic-bezier(0.22, 1.15, 0.36, 1), height 340ms cubic-bezier(0.22, 1.15, 0.36, 1), opacity 160ms ease";

const ACTIVE_PILL_SURFACE =
  "bg-gradient-to-b from-[#25b4f6] via-[#0297de] to-[#0284c7] shadow-[inset_0_1px_0_rgba(255,255,255,0.46),inset_0_-1px_1px_rgba(2,7,10,0.22),0_0_0_1px_rgba(56,189,248,0.42),0_10px_24px_-6px_rgba(2,151,222,0.68)]";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Assistant", shortLabel: "Chat", icon: MessagesSquare },
  { href: "/dashboard/robot", label: "Robot control", shortLabel: "Robot", icon: Gamepad2 },
  { href: "/dashboard/uno-q", label: "UNO Q AI Studio", shortLabel: "UNO Q", icon: Cpu },
  { href: "/dashboard/simulator", label: "Physics Simulator", shortLabel: "Sim", icon: Flame },
  { href: "/dashboard/overview", label: "Overview", shortLabel: "Overview", icon: LayoutGrid },
  { href: "/dashboard/incidents", label: "Incidents", shortLabel: "Alerts", icon: ShieldAlert },
  { href: "/dashboard/settings", label: "Robot settings", shortLabel: "Settings", icon: SlidersHorizontal },
] as const;

const DATA_MODE_OPTIONS: ReadonlyArray<LiquidSegmentOption<DataMode>> = [
  { value: "live", label: "Live UNO Q", tone: "brand" },
  { value: "sample", label: "Sample", tone: "ember" },
];

function getActiveRouteHref(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, "") || "/"; // static export URLs end in "/"
  for (const item of NAV_ITEMS) {
    if (item.href === "/dashboard") {
      if (path === "/dashboard") return item.href;
    } else if (path === item.href || path.startsWith(`${item.href}/`)) {
      return item.href;
    }
  }
  return null;
}

type DockGeom = { x: number; y: number; w: number; h: number };

function observeSlidingIndicator(
  nav: HTMLElement | null,
  indicator: HTMLSpanElement | null,
  items: Map<string, HTMLAnchorElement>,
  activeHref: string | null,
  prevGeom: { current: DockGeom | null },
  orientation: "vertical" | "horizontal",
  reducedMotion: boolean,
): (() => void) | void {
  if (!nav || !indicator) return;

  const applyGeometry = (animate: boolean) => {
    const activeEl = activeHref ? items.get(activeHref) : undefined;
    if (!activeEl || activeEl.offsetWidth === 0 || activeEl.offsetHeight === 0) {
      nav.dataset.ready = "false";
      prevGeom.current = null;
      return;
    }

    const x = orientation === "vertical" ? 0 : activeEl.offsetLeft;
    const y = activeEl.offsetTop;
    const w = activeEl.offsetWidth;
    const h = activeEl.offsetHeight;
    const prev = prevGeom.current;

    if (
      prev &&
      prev.x === x &&
      prev.y === y &&
      prev.w === w &&
      prev.h === h &&
      nav.dataset.ready === "true"
    ) {
      return;
    }

    const shouldAnimate = animate && prev !== null && !reducedMotion;
    indicator.style.transition = shouldAnimate ? DOCK_SPRING_TRANSITION : "none";
    indicator.style.transform =
      orientation === "vertical"
        ? `translate3d(0, ${y}px, 0)`
        : `translate3d(${x}px, ${y}px, 0)`;

    if (orientation === "horizontal") {
      indicator.style.width = `${w}px`;
    }
    indicator.style.height = `${h}px`;

    prevGeom.current = { x, y, w, h };
    nav.dataset.ready = "true";
  };

  applyGeometry(true);

  if (typeof ResizeObserver === "undefined") return;

  const observer = new ResizeObserver(() => {
    applyGeometry(false);
  });
  observer.observe(nav);
  for (const el of items.values()) {
    observer.observe(el);
  }

  return () => {
    observer.disconnect();
  };
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, users, setUser } = useDemoUser();
  const { dataMode, setDataMode } = useDataMode();
  const reducedMotion = useReducedMotion();
  const chromeRef = useRef<HTMLDivElement | null>(null);

  const activeHref = useMemo(() => getActiveRouteHref(pathname), [pathname]);

  const roleOptions = useMemo<ReadonlyArray<LiquidSegmentOption<string>>>(
    () =>
      users.map((u) => ({
        value: u.id,
        tone: "ink",
        label:
          u.role === "Guest" ? (
            "Guest"
          ) : (
            <>
              {u.firstName}
              <span className="hidden lg:inline"> ({u.role})</span>
            </>
          ),
      })),
    [users],
  );

  useEffect(() => {
    const el = chromeRef.current;
    if (!el || reducedMotion) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-chrome-enter]",
        { opacity: 0, y: -8 },
        { opacity: 1, y: 0, duration: 0.56, stagger: 0.055, ease: "power4.out", clearProps: "transform,opacity" },
      );
      gsap.fromTo(
        "[data-dock-bottom-enter]",
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.52, ease: "power4.out", clearProps: "transform,opacity" },
      );
    }, el);
    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <div ref={chromeRef} className="app-cool obsidian-stage relative flex h-svh flex-col gap-2.5 overflow-hidden bg-app p-2.5 sm:p-3">
      {/* Full-viewport volumetric WebGL obsidian + Pyro ember stage + shared SVG glass optical defs */}
      <PyroWebGLStage />
      <LiquidGlassFilterDefs />

      {/* Top Floating iOS 26 Liquid Glass Utility Capsule Bar */}
      <header
        data-chrome-enter
        aria-label="Dashboard controls"
        className="lg-chrome lg-chromatic relative z-20 flex flex-col gap-2 rounded-[22px] px-2.5 py-2 text-[12.5px] text-ink sm:ml-[70px] sm:px-3 md:flex-row md:flex-wrap md:items-center md:justify-between lg:flex-nowrap lg:rounded-full lg:px-2.5 lg:py-1.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/"
              aria-label="PyroBot home"
              className="press grid size-8 shrink-0 place-items-center rounded-xl sm:hidden"
            >
              <LogoMark className="size-7" />
            </Link>
            <LiquidSegmentedControl
              ariaLabel="Active profile"
              size="sm"
              value={user.id}
              onValueChange={setUser}
              options={roleOptions}
            />
          </div>
          <span aria-hidden="true" className="lg-divider hidden h-4 w-px sm:inline-block" />
          <RobotModePill className="hidden sm:inline-flex" />
          <Link
            href="/"
            className="lg-pill lg-specular-sweep inline-flex shrink-0 items-center rounded-full px-3 py-1 text-[12px] font-medium text-ink hover:text-white sm:hidden"
          >
            Exit
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 md:justify-end">
          <RobotModePill className="sm:hidden" />
          <div className="flex flex-wrap items-center gap-2">
            <LiquidSegmentedControl
              ariaLabel="Dashboard data source"
              size="sm"
              value={dataMode}
              onValueChange={setDataMode}
              options={DATA_MODE_OPTIONS}
            />
            <GlobalEstop />
            <Link
              href="/"
              className="lg-pill lg-specular-sweep hidden shrink-0 items-center rounded-full px-3.5 py-1.5 text-[12px] font-medium text-ink hover:text-white sm:inline-flex"
            >
              Exit
            </Link>
          </div>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 gap-2.5">
        <DesktopDockRail activeHref={activeHref} reducedMotion={reducedMotion} />

        {/* Main Dashboard Canvas with 260ms iPadOS Optical Route Transition */}
        <div className="obsidian-canvas relative z-10 min-w-0 flex-1 overflow-hidden rounded-[24px]">
          <LiquidRouteTransition routeKey={pathname} className="flex h-full min-h-0 flex-col">
            {children}
          </LiquidRouteTransition>
        </div>
      </div>

      <MobileBottomDock activeHref={activeHref} reducedMotion={reducedMotion} />
    </div>
  );
}

function DesktopDockRail({ activeHref, reducedMotion }: { activeHref: string | null; reducedMotion: boolean }) {
  const navRef = useRef<HTMLElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const itemMapRef = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const prevGeomRef = useRef<DockGeom | null>(null);

  useIsomorphicLayoutEffect(() => {
    return observeSlidingIndicator(
      navRef.current,
      indicatorRef.current,
      itemMapRef.current,
      activeHref,
      prevGeomRef,
      "vertical",
      reducedMotion,
    );
  }, [activeHref, reducedMotion]);

  return (
    <aside
      data-chrome-enter
      aria-label="Dashboard"
      className="lg-chrome lg-chromatic relative z-30 hidden w-[60px] shrink-0 flex-col items-center rounded-[28px] py-3 sm:flex"
    >
      <Link
        href="/"
        aria-label="PyroBot home"
        className="press grid size-10 place-items-center rounded-2xl transition-[transform,opacity] duration-200 hover:scale-105 hover:opacity-95 motion-reduce:hover:scale-100"
      >
        <LogoMark className="size-8" />
      </Link>

      <span aria-hidden="true" className="lg-divider my-2 h-px w-7 shrink-0" />

      <nav
        ref={navRef}
        aria-label="Primary navigation"
        className="group/dock relative flex w-[44px] flex-col items-center gap-1.5"
      >
        {/* Sliding luminous Pyro Blue optical active-route pill */}
        <span
          ref={indicatorRef}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute left-0 top-0 z-0 w-full rounded-full opacity-0 will-change-transform group-data-[ready=true]/dock:opacity-100",
            ACTIVE_PILL_SURFACE,
          )}
        />

        {NAV_ITEMS.map((item) => {
          const active = item.href === activeHref;
          return (
            <Link
              key={item.href}
              ref={(el) => {
                if (el) {
                  itemMapRef.current.set(item.href, el);
                } else {
                  itemMapRef.current.delete(item.href);
                }
              }}
              href={item.href}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "press group relative z-10 grid size-[44px] place-items-center rounded-full text-ink-2 transition-[transform,color,background-color] duration-200 focus-visible:z-20",
                active
                  ? cn(
                      "text-on-brand",
                      ACTIVE_PILL_SURFACE,
                      "group-data-[ready=true]/dock:bg-none group-data-[ready=true]/dock:bg-transparent group-data-[ready=true]/dock:shadow-none",
                    )
                  : "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.09] [@media(hover:hover)_and_(pointer:fine)]:hover:text-ink",
              )}
            >
              <item.icon className="size-[18px]" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
              <span
                aria-hidden="true"
                className="lg-sheet pointer-events-none absolute left-full z-50 ml-3.5 origin-left scale-95 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium tracking-[0.005em] text-ink opacity-0 transition-[opacity,transform] delay-0 duration-150 ease-[var(--ease-out-quint)] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:delay-150 group-focus-visible:scale-100 group-focus-visible:opacity-100"
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-1.5 pt-2">
        <span aria-hidden="true" className="lg-divider mb-0.5 h-px w-7 shrink-0" />
        <UserSwitcher />
      </div>
    </aside>
  );
}

function MobileBottomDock({ activeHref, reducedMotion }: { activeHref: string | null; reducedMotion: boolean }) {
  const navRef = useRef<HTMLElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const itemMapRef = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const prevGeomRef = useRef<DockGeom | null>(null);

  useIsomorphicLayoutEffect(() => {
    return observeSlidingIndicator(
      navRef.current,
      indicatorRef.current,
      itemMapRef.current,
      activeHref,
      prevGeomRef,
      "horizontal",
      reducedMotion,
    );
  }, [activeHref, reducedMotion]);

  return (
    <div
      data-dock-bottom-enter
      className="relative z-30 flex shrink-0 items-center gap-2 pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      <div className="lg-chrome flex h-[60px] w-[52px] shrink-0 items-center justify-center rounded-full [&>div]:mt-0">
        <UserSwitcher />
      </div>

      <nav
        ref={navRef}
        aria-label="Mobile navigation"
        className="group/mdock lg-chrome lg-chromatic relative flex h-[60px] min-w-0 flex-1 items-center rounded-full px-1"
      >
        <span
          ref={indicatorRef}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute left-0 top-0 z-0 rounded-full opacity-0 will-change-[transform,width] group-data-[ready=true]/mdock:opacity-100",
            ACTIVE_PILL_SURFACE,
          )}
        />

        {NAV_ITEMS.map((item) => {
          const active = item.href === activeHref;
          return (
            <Link
              key={item.href}
              ref={(el) => {
                if (el) {
                  itemMapRef.current.set(item.href, el);
                } else {
                  itemMapRef.current.delete(item.href);
                }
              }}
              href={item.href}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "press relative z-10 flex h-[48px] min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 transition-colors duration-200",
                active
                  ? cn(
                      "text-on-brand",
                      ACTIVE_PILL_SURFACE,
                      "group-data-[ready=true]/mdock:bg-none group-data-[ready=true]/mdock:bg-transparent group-data-[ready=true]/mdock:shadow-none",
                    )
                  : "text-ink-2 active:text-ink",
              )}
            >
              <item.icon className="size-[16px] shrink-0" strokeWidth={active ? 2.25 : 1.8} aria-hidden="true" />
              <span
                aria-hidden="true"
                className={cn(
                  "max-w-full truncate text-[9px] leading-none tracking-[0.005em]",
                  active ? "font-bold" : "font-medium",
                )}
              >
                {item.shortLabel}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** Standard sticky frosted header for dashboard pages other than the assistant. */
export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-20 flex h-[64px] shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-surface/65 px-4 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.09)] sm:px-6 [@media(prefers-reduced-transparency:reduce)]:bg-surface [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none">
      <h1 className="min-w-0 truncate font-display text-[19px] font-bold tracking-[-0.028em] text-ink sm:text-[20px]">
        {title}
      </h1>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function StatusPill({ tone, children }: { tone: "ok" | "warn" | "alert" | "neutral"; children: React.ReactNode }) {
  const tones = {
    ok: "lg-tint-ok text-[#7ee8be]",
    warn: "lg-pill border-[#ffb45e]/38 bg-[#ffb45e]/[0.15] text-[#ffd194]",
    alert: "lg-tint-alert text-[#ffadb0]",
    neutral: "lg-pill border-white/[0.14] bg-white/[0.075] text-ink-2",
  };
  const dots = {
    ok: "lg-live-pulse bg-ok shadow-[0_0_8px_rgba(61,190,139,0.85)]",
    warn: "bg-warn shadow-[0_0_6px_rgba(255,180,94,0.70)]",
    alert: "lg-live-pulse bg-alert shadow-[0_0_8px_rgba(229,72,77,0.88)]",
    neutral: "bg-ink-3",
  };
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.4] tracking-[0.01em] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_-8px_rgba(0,0,0,0.65)]",
        tones[tone],
      )}
    >
      <span aria-hidden="true" className={cn("inline-block size-1.5 shrink-0 rounded-full", dots[tone])} />
      {children}
    </span>
  );
}
