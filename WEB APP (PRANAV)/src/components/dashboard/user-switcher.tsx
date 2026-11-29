"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { stationName } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

/** Avatar at the bottom of the dashboard rail. Click it to switch which demo person you are. */
export function UserSwitcher() {
  const { user, users, setUser } = useDemoUser();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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

  return (
    <div ref={ref} className="relative mt-1">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Viewing as ${user.firstName}, ${user.role}. Switch demo user`}
        title={`${user.firstName} · ${user.role}`}
        onClick={() => setOpen((v) => !v)}
        className="press relative grid size-8 place-items-center rounded-full bg-[#d9d2c7] text-[11px] font-semibold text-ink hover:bg-[#cfc6ba]"
      >
        {user.initials}
        <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#efece7] bg-ok" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Switch demo user"
          className="absolute bottom-0 left-full z-50 ml-2 w-[260px] origin-bottom-left rounded-xl border border-line bg-surface p-1.5 shadow-[0_16px_32px_-16px_rgba(27,25,22,0.3),0_1px_3px_rgba(27,25,22,0.08)]"
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[12px] font-medium text-ink-3">View the dashboard as</p>
          {users.map((u) => {
            const active = u.id === user.id;
            return (
              <button
                key={u.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setUser(u.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-black/[0.04]",
                  active && "bg-black/[0.03]",
                )}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#ebe6de] text-[11px] font-semibold text-ink">
                  {u.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink">{u.name}</span>
                  <span className="block truncate text-[12.5px] text-ink-2">
                    {u.role} · {stationName(u.station)}
                  </span>
                </span>
                {active && <Check className="size-4 shrink-0 text-ink" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
