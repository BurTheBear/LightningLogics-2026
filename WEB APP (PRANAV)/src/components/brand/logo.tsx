import { cn } from "@/lib/utils";

/** PyroBot mark: the flame "P" logo inside a sculpted optical glass squircle. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[26%] bg-gradient-to-b from-[#1a2026] via-[#101419] to-[#080b0e] ring-1 ring-inset ring-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-1px_2px_rgba(0,0,0,0.65),0_8px_18px_-8px_rgba(232,69,44,0.28),0_4px_12px_-4px_rgba(0,0,0,0.75)] transition-[transform,box-shadow] duration-200 ease-[var(--ease-out-quint)] [@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.06] [@media(hover:hover)_and_(pointer:fine)]:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.34),inset_0_-1px_2px_rgba(0,0,0,0.65),0_10px_22px_-8px_rgba(252,115,77,0.38),0_6px_14px_-4px_rgba(0,0,0,0.82)] motion-reduce:transition-none motion-reduce:hover:scale-100",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[12%] top-[1px] h-[40%] rounded-full bg-gradient-to-b from-white/[0.22] to-transparent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_88%,rgba(252,115,77,0.18),transparent_68%)]"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/pyro-mark.png" alt="" className="relative z-10 size-[72%] object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]" />
    </span>
  );
}

export function Logo({ className, tone = "ink" }: { className?: string; tone?: "ink" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className="size-7" />
      <span className={cn("text-[17px] font-semibold tracking-[-0.02em]", tone === "light" ? "text-white" : "text-ink")}>
        PyroBot
      </span>
    </span>
  );
}
