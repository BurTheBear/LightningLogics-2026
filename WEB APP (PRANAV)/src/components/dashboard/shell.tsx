"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessagesSquare, LayoutGrid, ShieldAlert, SlidersHorizontal, Gamepad2, Cpu } from "lucide-react";
import { GlobalEstop, RobotModePill } from "@/components/dashboard/robot-estop";
import { LogoMark } from "@/components/brand/logo";
import { stationName } from "@/lib/demo-data";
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
  const { user } = useDemoUser();
  const { dataMode, setDataMode } = useDataMode();

  return (
    <div className="app-cool flex h-svh flex-col bg-app p-2 pt-2">
      <div className="mb-2 flex flex-col gap-2 rounded-xl border border-banner-line bg-banner px-4 py-2.5 text-[14px] text-ink sm:ml-12 sm:flex-row sm:items-center sm:justify-between sm:pl-5">
        <p>
          Signed in as{" "}
          <span className="font-semibold">
            {user.firstName} ({user.role}
            {user.station !== "all" && ` · ${stationName(user.station)}`})
          </span>
          .{" "}
          <RobotModePill className="ml-1 align-middle" />
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Dashboard data source"
            className="inline-flex rounded-full border border-line bg-fill p-0.5 text-[12px] font-semibold"
          >
            <button
              type="button"
              onClick={() => setDataMode("live")}
              aria-pressed={dataMode === "live"}
              className={cn(
                "rounded-full px-3 py-1 transition-colors",
                dataMode === "live" ? "bg-brand text-on-brand" : "text-ink-2 hover:text-ink",
              )}
            >
              Live
            </button>
            <button
              type="button"
              onClick={() => setDataMode("sample")}
              aria-pressed={dataMode === "sample"}
              className={cn(
                "rounded-full px-3 py-1 transition-colors",
                dataMode === "sample" ? "bg-brand text-on-brand" : "text-ink-2 hover:text-ink",
              )}
            >
              Sample
            </button>
          </div>
          <GlobalEstop />
          <Link href="/" className="press rounded-full bg-ink px-4 py-1.5 text-[13.5px] font-medium text-on-ink hover:bg-ink/85">Exit</Link>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-2">
        <aside aria-label="Dashboard" className="flex w-10 shrink-0 flex-col items-center gap-1">
          <Link href="/" aria-label="PyroBot home" className="press mb-2 rounded-lg">
            <LogoMark className="size-8" />
          </Link>
          {nav.map((item) => {
            const path = pathname.replace(/\/+$/, "") || "/"; // static export URLs end in "/"
            const active = item.href === "/dashboard" ? path === "/dashboard" : path.startsWith(item.href);
            return (
              <RailLink key={item.href} href={item.href} label={item.label} active={active}>
                <item.icon className="size-[18px]" strokeWidth={active ? 2.1 : 1.8} />
              </RailLink>
            );
          })}
          <div className="mt-auto flex flex-col items-center gap-1">
            <UserSwitcher />
          </div>
        </aside>

        <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(27,25,22,0.04)]">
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
        "press group relative grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-ink/5 hover:text-ink",
        active && "bg-brand text-on-brand hover:bg-brand hover:text-on-brand",
      )}
    >
      {children}
      <span className="pointer-events-none absolute left-full z-50 ml-2 origin-left scale-95 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[12px] font-medium text-on-ink opacity-0 transition-[opacity,transform] delay-0 duration-150 ease-[var(--ease-out-quint)] group-hover:scale-100 group-hover:opacity-100 group-hover:delay-300">
        {label}
      </span>
    </Link>
  );
}

/** Standard header for dashboard pages other than the assistant. */
export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex h-[60px] shrink-0 items-center justify-between gap-4 border-b border-dashed border-line px-6">
      <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-ink">{title}</h1>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

export function StatusPill({ tone, children }: { tone: "ok" | "warn" | "alert" | "neutral"; children: React.ReactNode }) {
  const tones = {
    ok: "bg-ok-soft text-ok",
    warn: "bg-warn-soft text-warn",
    alert: "bg-alert-soft text-alert",
    neutral: "bg-fill text-ink-2",
  };
  const dots = { ok: "bg-ok", warn: "bg-warn", alert: "bg-alert", neutral: "bg-ink-3" };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-medium", tones[tone])}>
      <span className={cn("size-1.5 rounded-full", dots[tone])} />
      {children}
    </span>
  );
}
