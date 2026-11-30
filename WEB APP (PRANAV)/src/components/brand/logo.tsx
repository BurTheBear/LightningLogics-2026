import { cn } from "@/lib/utils";

/** PyroBot mark: the flame "P" logo on a dark rounded tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-[25%] bg-[#0b0b0c]", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/pyro-mark.png" alt="" className="size-[72%] object-contain" />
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
