"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Check } from "lucide-react";
import { stationName, type Role } from "@/lib/demo-data";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

const ROLE_PRESENCE_DOT: Record<Role, string> = {
  Supervisor: "bg-brand shadow-[0_0_8px_rgba(2,151,222,0.72)]",
  Chef: "bg-ember shadow-[0_0_8px_rgba(252,115,77,0.72)]",
  Guest: "bg-ink-3",
};

const ROLE_INLINE_DOT: Record<Role, string> = {
  Supervisor: "bg-brand",
  Chef: "bg-ember",
  Guest: "bg-ink-3",
};

/** Avatar at the bottom of the dashboard rail. Click it to switch which demo person you are. */
export function UserSwitcher() {
  const { user, users, setUser } = useDemoUser();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pendingFocusIndexRef = useRef<number | null>(null);

  const selectedIndex = Math.max(
    0,
    users.findIndex((u) => u.id === user.id),
  );

  const openMenu = useCallback(
    (targetIndex?: number) => {
      const idx = targetIndex ?? selectedIndex;
      pendingFocusIndexRef.current = idx;
      setFocusedIndex(idx);
      setMounted(true);
      setOpen(true);
    },
    [selectedIndex],
  );

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    if (prefersReducedMotion() || !menuRef.current) {
      setMounted(false);
    }
    if (returnFocus) {
      triggerRef.current?.focus();
    } else if (menuRef.current?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, []);

  const focusItem = useCallback(
    (nextIndex: number) => {
      if (users.length === 0) return;
      const clamped = ((nextIndex % users.length) + users.length) % users.length;
      setFocusedIndex(clamped);
      itemRefs.current[clamped]?.focus();
    },
    [users.length],
  );

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) closeMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, closeMenu]);

  // Spring-in / animate-out Liquid Glass popover lifecycle (stays mounted during exit tween)
  useEffect(() => {
    const menu = menuRef.current;
    if (!mounted || !menu) return;

    if (open) {
      gsap.killTweensOf(menu);
      const targetIdx = pendingFocusIndexRef.current;
      if (targetIdx !== null) {
        pendingFocusIndexRef.current = null;
        itemRefs.current[targetIdx]?.focus();
      }

      if (prefersReducedMotion()) {
        gsap.set(menu, { clearProps: "transform,opacity" });
        return;
      }

      const ctx = gsap.context(() => {
        gsap.fromTo(
          menu,
          { opacity: 0, x: -6, scale: 0.92 },
          {
            opacity: 1,
            x: 0,
            scale: 1,
            duration: 0.26,
            ease: "back.out(1.45)",
            clearProps: "transform,opacity",
          },
        );
        gsap.fromTo(
          menu.querySelectorAll("[data-user-item]"),
          { opacity: 0, y: 4 },
          {
            opacity: 1,
            y: 0,
            duration: 0.22,
            stagger: 0.025,
            ease: "power3.out",
            clearProps: "transform,opacity",
          },
        );
      }, menu);
      return () => ctx.revert();
    }

    if (prefersReducedMotion()) return;

    const exitTween = gsap.to(menu, {
      opacity: 0,
      x: -6,
      scale: 0.92,
      duration: 0.16,
      ease: "power2.in",
      onComplete: () => setMounted(false),
    });
    return () => {
      exitTween.kill();
    };
  }, [open, mounted]);

  const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        openMenu(0);
      } else {
        focusItem(0);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const last = Math.max(0, users.length - 1);
      if (!open) {
        openMenu(last);
      } else {
        focusItem(last);
      }
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      closeMenu(true);
    }
  };

  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (users.length === 0) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusItem(focusedIndex + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusItem(focusedIndex - 1);
        break;
      case "Home":
        e.preventDefault();
        focusItem(0);
        break;
      case "End":
        e.preventDefault();
        focusItem(users.length - 1);
        break;
      case "Escape":
        e.preventDefault();
        closeMenu(true);
        break;
      case "Tab":
        closeMenu(false);
        break;
    }
  };

  return (
    <div ref={rootRef} className="relative mt-1">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Viewing as ${user.firstName}, ${user.role}. Switch demo user`}
        title={`${user.firstName} · ${user.role}`}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          "lg-pill relative grid size-9 place-items-center rounded-full border border-white/[0.15] bg-white/[0.07] text-[11.5px] font-semibold tracking-[0.02em] text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-[transform,background-color,border-color,box-shadow] duration-150 hover:border-white/[0.26] hover:bg-white/[0.13] active:scale-[0.95] motion-reduce:active:scale-100",
          open && "border-brand/55 bg-brand/[0.16] shadow-[0_0_20px_-4px_rgba(2,151,222,0.55)]",
        )}
      >
        {user.initials}
        <span
          aria-hidden="true"
          className={cn(
            "absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#0e1318] transition-colors duration-200",
            ROLE_PRESENCE_DOT[user.role],
          )}
        />
      </button>

      {mounted && (
        <div
          ref={menuRef}
          className={cn(
            "absolute bottom-0 left-full z-50 ml-3 w-[min(276px,calc(100vw-5.5rem))] origin-bottom-left",
            !open && "pointer-events-none",
          )}
        >
          <div
            role="menu"
            aria-label="Switch demo user"
            aria-hidden={!open || undefined}
            onKeyDown={onMenuKeyDown}
            className="lg-sheet relative overflow-hidden rounded-[22px] border border-white/[0.16] bg-[rgba(18,22,27,0.92)] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_28px_64px_-20px_rgba(0,0,0,0.92)]"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
            />

            <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-1">
              <p className="truncate text-[12px] font-medium text-ink-3">View dashboard as</p>
              <span className="lg-pill inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.07] px-2 py-0.5 text-[11px] font-medium text-ink-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", ROLE_INLINE_DOT[user.role])} />
                {user.role}
              </span>
            </div>

            <div className="space-y-1">
              {users.map((u, idx) => {
                const active = u.id === user.id;
                return (
                  <button
                    key={u.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    data-user-item
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    tabIndex={open && focusedIndex === idx ? 0 : -1}
                    onFocus={() => setFocusedIndex(idx)}
                    onClick={() => {
                      setUser(u.id);
                      closeMenu(true);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-[14px] border px-2.5 py-2.5 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/80",
                      active
                        ? "border-brand/35 bg-brand/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                        : "border-transparent hover:border-white/[0.11] hover:bg-white/[0.07]",
                    )}
                  >
                    <span
                      className={cn(
                        "relative grid size-9 shrink-0 place-items-center rounded-full text-[11.5px] font-semibold tracking-[0.02em]",
                        active
                          ? "bg-brand font-bold text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_4px_14px_-4px_rgba(2,151,222,0.75)]"
                          : "border border-white/[0.14] bg-white/[0.07] text-ink",
                      )}
                    >
                      {u.initials}
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute -bottom-0.5 -right-0.5 size-2 rounded-full border border-[#14181c]",
                          ROLE_INLINE_DOT[u.role],
                        )}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-ink">{u.name}</span>
                      <span className="block truncate text-[12px] text-ink-2">
                        {u.role} · {stationName(u.station)}
                      </span>
                    </span>
                    {active && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10.5px] font-semibold text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.36),0_4px_12px_-3px_rgba(2,151,222,0.7)]">
                        <Check className="size-3" strokeWidth={2.75} aria-hidden="true" />
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
