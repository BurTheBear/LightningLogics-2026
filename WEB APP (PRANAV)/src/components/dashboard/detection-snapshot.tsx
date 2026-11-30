// A camera frame with the AI's boxes drawn on top (SVG overlay).
// Boxes are fractions of the image (0–1), the same format the vision model will send.

import type { Snapshot } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

export function DetectionSnapshot({
  snapshot,
  station,
  sureWord = "sure",
  className,
}: {
  snapshot: Snapshot;
  /** Station name shown on the label, e.g. "Grill". */
  station: string;
  /** "sure" in the current language. */
  sureWord?: string;
  className?: string;
}) {
  const main = snapshot.detections[0];
  const label = (c: number) => `${station} — ${Math.round(c * 100)}% ${sureWord}`;
  return (
    <figure
      className={cn("relative w-full overflow-hidden bg-[#101012]", className)}
      style={{ aspectRatio: snapshot.aspect }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={snapshot.image} alt="" className="absolute inset-0 size-full" />
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
        {snapshot.detections.map((d, i) => (
          <rect
            key={i}
            x={d.box.x}
            y={d.box.y}
            width={d.box.width}
            height={d.box.height}
            fill="rgba(255,106,26,0.08)"
            stroke="#FF6A1A"
            strokeWidth={2}
            strokeDasharray={d.label === "smoke" ? "6 4" : undefined}
            vectorEffect="non-scaling-stroke"
            rx={0.006}
          />
        ))}
      </svg>
      {snapshot.detections.map((d, i) => (
        <span
          key={i}
          className="tabular absolute max-w-[90%] truncate rounded-[4px] bg-[#FF6A1A] px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-white shadow"
          // Label sits just inside the box's top-left corner, so it never gets cut off.
          style={{ left: `calc(${d.box.x * 100}% + 2px)`, top: `calc(${d.box.y * 100}% + 2px)` }}
        >
          {label(d.confidence)}
        </span>
      ))}
      {main && (
        <figcaption className="sr-only">
          AI camera snapshot: {main.label} at {station}, {label(main.confidence)}.
        </figcaption>
      )}
    </figure>
  );
}
