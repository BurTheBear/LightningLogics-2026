"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { MessagesSquare, LayoutGrid, ShieldAlert, SlidersHorizontal, Gamepad2, Cpu } from "lucide-react";
import { GlobalEstop, RobotModePill } from "@/components/dashboard/robot-estop";
import { PyroWebGLStage } from "@/components/dashboard/pyro-webgl-stage";
import { LogoMark } from "@/components/brand/logo";
import { useDataMode } from "@/lib/data-mode";
import { useDemoUser } from "@/lib/demo-user";
import { UserSwitcher } from "@/components/dashboard/user-switcher";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/dashboard", label: "Assistant", icon: MessagesSquare },
  { href: "/dashboard/robot", label: "Robot control", icon: Gamepad2 },
  { href: "/dashboard/uno-q", label: "UNO Q AI Studio", icon: Cpu },
  { href: "/dashboard/overview", label: "Overview", icon: LayoutGrid },
  { href: "/dashboard/incidents", label: "Incidents", icon: ShieldAlert },
  { href: "/dashboard/settings", label: "Robot settings", icon: SlidersHorizontal },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, users, setUser } = useDemoUser();
  const { dataMode, setDataMode } = useDataMode();
  const chromeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chromeRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-chrome-enter]",
        { opacity: 0, y: -8 },
        { opacity: 1, y: 0, duration: 0.65, stagger: 0.06, ease: "power4.out", clearProps: "transform,opacity" },
      );
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={chromeRef} className="app-cool obsidian-stage relative flex h-svh flex-col gap-2.5 overflow-hidden bg-app p-2.5 sm:p-3">
      {/* Full-viewport volumetric WebGL obsidian + Pyro ember stage */}
      <PyroWebGLStage />

      <div
        data-chrome-enter
        className="obsidian-bar relative z-20 flex flex-col gap-2 rounded-2xl px-4 py-2 text-[13px] text-ink sm:ml-[64px] sm:flex-row sm:items-center sm:justify-between sm:rounded-full sm:pl-5"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <div
            role="group"
            aria-label="Active profile"
            className="inline-flex items-center rounded-full border border-white/[0.12] bg-app/75 p-0.5 text-[11.5px] font-medium"
          >
            {users.map((u) => {
              const active = u.id === user.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUser(u.id)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 transition-[color,background-color,box-shadow] duration-200",
                    active
                      ? "bg-ink font-semibold text-on-ink shadow-[0_2px_10px_-2px_rgba(245,245,247,0.45)]"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  {u.role === "Guest" ? "Guest" : `${u.firstName} (${u.role})`}
                </button>
              );
            })}
          </div>
          <span className="hidden h-3.5 w-px bg-white/[0.12] sm:inline-block" aria-hidden />
          <RobotModePill />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Dashboard data source"
            className="inline-flex rounded-full border border-white/[0.14] bg-app/80 p-0.5 text-[11.5px] font-semibold tracking-[0.01em]"
          >
            <button
              type="button"
              onClick={() => setDataMode("live")}
              aria-pressed={dataMode === "live"}
              className={cn(
                "rounded-full px-3 py-1 transition-[color,background-color,box-shadow] duration-200",
                dataMode === "live"
                  ? "bg-brand text-on-brand shadow-[0_4px_16px_-4px_rgba(2,151,222,0.65)]"
                  : "text-ink-2 hover:text-ink",
              )}
            >
              Live UNO Q
            </button>
            <button
              type="button"
              onClick={() => setDataMode("sample")}
              aria-pressed={dataMode === "sample"}
              className={cn(
                "rounded-full px-3 py-1 transition-[color,background-color,box-shadow] duration-200",
                dataMode === "sample"
                  ? "bg-ember text-on-ink shadow-[0_4px_16px_-4px_rgba(252,115,77,0.65)]"
                  : "text-ink-2 hover:text-ink",
              )}
            >
              Sample
            </button>
          </div>
          <GlobalEstop />
          <Link
            href="/"
            className="press obsidian-pill rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-ink hover:text-white"
          >
            Exit
          </Link>
        </div>
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 gap-2.5">
        <aside
          data-chrome-enter
          aria-label="Dashboard"
          className="apple-dock flex w-[54px] shrink-0 flex-col items-center gap-2 rounded-[26px] py-2.5"
        >
          <Link
            href="/"
            aria-label="PyroBot home"
            className="press grid size-9 place-items-center rounded-xl transition-[transform,opacity] duration-200 hover:scale-105 hover:opacity-95"
          >
            <LogoMark className="size-8" />
          </Link>
          <span aria-hidden className="my-0.5 h-px w-6 bg-white/[0.10]" />
          {nav.map((item) => {
            const path = pathname.replace(/\/+$/, "") || "/"; // static export URLs end in "/"
            const active = item.href === "/dashboard" ? path === "/dashboard" : path.startsWith(item.href);
            return (
              <RailLink key={item.href} href={item.href} label={item.label} active={active}>
                <item.icon className="size-[17px]" strokeWidth={active ? 2.15 : 1.75} />
              </RailLink>
            );
          })}
          <div className="mt-auto flex flex-col items-center gap-1.5 pt-2">
            <span aria-hidden className="mb-0.5 h-px w-6 bg-white/[0.10]" />
            <UserSwitcher />
          </div>
        </aside>

        <div className="obsidian-canvas relative min-w-0 flex-1 overflow-hidden rounded-[24px]">
          {children}
        </div>
      </div>
    </div>
  );
}

function RailLink({ href, label, active, children }: { href: string; label: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "press group relative grid size-10 place-items-center rounded-full text-ink-2 transition-[transform,color,background-color,box-shadow] duration-200 hover:scale-105 hover:bg-white/[0.09] hover:text-ink",
        active && "obsidian-rail-active bg-brand text-on-brand hover:bg-brand hover:text-on-brand",
      )}
    >
      {children}
      <span className="obsidian-popover pointer-events-none absolute left-full z-50 ml-3 origin-left scale-95 whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-medium tracking-[0.005em] text-ink opacity-0 transition-[opacity,transform] delay-0 duration-150 ease-[var(--ease-out-quint)] group-hover:scale-100 group-hover:opacity-100 group-hover:delay-150">
        {label}
      </span>
    </Link>
  );
}

/** Standard header for dashboard pages other than the assistant (Apple TV frosted bar + bold title). */
export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="relative z-10 flex h-[64px] shrink-0 items-center justify-between gap-4 border-b border-white/[0.10] bg-surface/55 px-6 backdrop-blur-2xl">
      <h1 className="text-[20px] font-bold tracking-[-0.028em] text-ink">{title}</h1>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

export function StatusPill({ tone, children }: { tone: "ok" | "warn" | "alert" | "neutral"; children: React.ReactNode }) {
  const tones = {
    ok: "border border-ok/20 bg-ok-soft text-ok",
    warn: "border border-warn/20 bg-warn-soft text-warn",
    alert: "border border-alert/25 bg-alert-soft text-alert",
    neutral: "border border-white/[0.08] bg-fill/70 text-ink-2",
  };
  const dots = { ok: "bg-ok", warn: "bg-warn", alert: "bg-alert", neutral: "bg-ink-3" };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium tracking-[0.01em]", tones[tone])}>
      <span className={cn("size-1.5 rounded-full", dots[tone])} />
      {children}
    </span>
  );
}
