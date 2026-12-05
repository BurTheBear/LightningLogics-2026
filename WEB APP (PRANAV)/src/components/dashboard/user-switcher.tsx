"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Check } from "lucide-react";
import { stationName } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

/** Avatar at the bottom of the dashboard rail. Click it to switch which demo person you are. */
export function UserSwitcher() {
  const { user, users, setUser } = useDemoUser();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        menu,
        { opacity: 0, x: -6, scale: 0.96 },
        { opacity: 1, x: 0, scale: 1, duration: 0.24, ease: "power3.out", clearProps: "transform,opacity" },
      );
      gsap.fromTo(
        menu.querySelectorAll("[data-user-item]"),
        { opacity: 0, y: 4 },
        { opacity: 1, y: 0, duration: 0.24, stagger: 0.03, ease: "power3.out", clearProps: "transform,opacity" },
      );
    }, menu);
    return () => ctx.revert();
  }, [open]);

  return (
    <div ref={ref} className="relative mt-1">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Viewing as ${user.firstName}, ${user.role}. Switch demo user`}
        title={`${user.firstName} · ${user.role}`}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "press obsidian-pill relative grid size-9 place-items-center rounded-full text-[11.5px] font-semibold tracking-[0.02em] text-ink",
          open && "border-brand/55 bg-brand/[0.16] shadow-[0_0_20px_-4px_rgba(2,151,222,0.55)]",
        )}
      >
        {user.initials}
        <span
          aria-hidden
          className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#0e1318] bg-ok shadow-[0_0_8px_rgba(61,190,139,0.65)]"
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Switch demo user"
          className="obsidian-popover absolute bottom-0 left-full z-50 ml-3 w-[276px] origin-bottom-left rounded-[20px] p-2"
        >
          <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-1">
            <p className="text-[12px] font-medium text-ink-3">View the dashboard as</p>
            <span className="obsidian-pill rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-2">
              {user.role}
            </span>
          </div>

          <div className="space-y-1">
            {users.map((u) => {
              const active = u.id === user.id;
              return (
                <button
                  key={u.id}
                  data-user-item
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setUser(u.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "press flex w-full items-center gap-3 rounded-xl border px-2.5 py-2.5 text-left transition-[background-color,border-color] duration-150",
                    active
                      ? "border-brand/30 bg-brand/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]"
                      : "border-transparent hover:border-white/[0.09] hover:bg-white/[0.06]",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full text-[11.5px] font-semibold tracking-[0.02em]",
                      active
                        ? "bg-brand font-bold text-on-brand shadow-[0_4px_14px_-4px_rgba(2,151,222,0.7)]"
                        : "border border-white/[0.12] bg-white/[0.06] text-ink",
                    )}
                  >
                    {u.initials}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-ink">{u.name}</span>
                    <span className="block truncate text-[12px] text-ink-2">
                      {u.role} · {stationName(u.station)}
                    </span>
                  </span>
                  {active && (
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand/[0.16] text-brand">
                      <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
