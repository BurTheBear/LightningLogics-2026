import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, useSpring, useTransform } from 'framer-motion';
import { formatMetric, METRIC_BY_KEY, type Source } from '@lab/schema';

export type Provenance = Source | 'cache' | 'fallback' | 'rule';

const SRC: Record<Provenance, { label: string; cls: string; dot: string }> = {
  simulated: { label: 'simulated', cls: 'text-accent border-accent/40 bg-accent/10', dot: 'bg-accent' },
  measured: { label: 'measured', cls: 'text-measured border-measured/40 bg-measured/10', dot: 'bg-measured' },
  ai_estimate: { label: 'AI estimate', cls: 'text-ai border-ai/40 bg-ai/10', dot: 'bg-ai' },
  cache: { label: 'recorded example', cls: 'text-ai border-ai/30 bg-ai/5', dot: 'bg-ai' },
  fallback: { label: 'rule-based', cls: 'text-mute border-line bg-panel2', dot: 'bg-mute' },
  rule: { label: 'rule check', cls: 'text-mute border-line bg-panel2', dot: 'bg-mute' },
};

export function SourceBadge({ source, className = '' }: { source: Provenance; className?: string }) {
  const s = SRC[source];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-[1px] text-[10px] font-medium leading-4 whitespace-nowrap ${s.cls} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export function Confidence({ value }: { value: number }) {
  const c = value >= 0.75 ? 'bg-good' : value >= 0.5 ? 'bg-warn' : 'bg-bad';
  return (
    <span className="inline-flex items-center gap-1 text-[10px] text-mute" title={`AI confidence ${(value * 100).toFixed(0)}%`}>
      <span className="relative h-1.5 w-8 overflow-hidden rounded-full bg-line">
        <span className={`absolute inset-y-0 left-0 ${c}`} style={{ width: `${value * 100}%` }} />
      </span>
      {(value * 100).toFixed(0)}%
    </span>
  );
}

export function Panel({ title, right, children, className = '', pad = true }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card flex min-h-0 flex-col ${className}`}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
          <div className="label truncate">{title}</div>
          <div className="flex items-center gap-2">{right}</div>
        </header>
      )}
      <div className={`min-h-0 flex-1 ${pad ? 'p-3.5' : ''}`}>{children}</div>
    </section>
  );
}

export function Metric({ k, value, source = 'simulated', compare, big }: { k: string; value: number | undefined; source?: Provenance; compare?: number; big?: boolean }) {
  const def = METRIC_BY_KEY[k];
  let delta: ReactNode = null;
  if (compare !== undefined && value !== undefined && Number.isFinite(compare) && Number.isFinite(value) && def) {
    const d = value - compare;
    if (Math.abs(d) > 1e-9) {
      const good = def.better === 'none' ? null : def.better === 'max' ? d > 0 : d < 0;
      delta = (
        <span className={`num text-[10px] ${good === null ? 'text-mute' : good ? 'text-good' : 'text-bad'}`}>
          {d > 0 ? '▲' : '▼'} {formatMetric(k, Math.abs(d)).replace(/^\$/, '$')}
        </span>
      );
    }
  }
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[11px] text-mute">
        <span className="truncate">{def?.label ?? k}</span>
      </div>
      <div className={`num ${big ? 'text-2xl' : 'text-[15px]'} leading-tight text-ink`}>{formatMetric(k, value)}</div>
      <div className="flex items-center gap-1.5">
        {delta}
        {source !== 'simulated' && <SourceBadge source={source} />}
      </div>
    </div>
  );
}

export function AnimatedNumber({ value, format = (v: number) => Math.round(v).toLocaleString() }: { value: number; format?: (v: number) => string }) {
  const spring = useSpring(value, { stiffness: 90, damping: 20 });
  const text = useTransform(spring, (v) => format(v));
  useEffect(() => {
    spring.set(value);
  }, [value, spring]);
  return <motion.span className="num">{text}</motion.span>;
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin text-accent">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button onClick={() => onChange(!on)} className={`rounded-md border px-2 py-0.5 text-[11px] transition ${on ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-mute hover:text-ink'}`}>
      {label}
    </button>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-24 items-center justify-center text-center text-[12px] text-dim">{children}</div>;
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-bad/40 bg-bad/10 p-2.5 text-[12px] text-bad">
      <div className="font-medium">Something failed — nothing was assumed.</div>
      <div className="mt-0.5 break-words text-bad/80">{error}</div>
      {onRetry && (
        <button className="btn mt-2" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- charts (SVG, no deps)

export interface Series {
  name: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  color: string;
  dashed?: boolean;
  width?: number;
  source?: Provenance;
}

function niceTicks(lo: number, hi: number, n = 4) {
  const span = hi - lo || 1;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n + 0.5) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toPrecision(10));
  return out;
}

/** Greedy row assignment so marker labels never overlap (row −1 = hidden). */
function placeLabels<T extends { px: number; label: string }>(ms: T[], maxX: number): (T & { row: number })[] {
  const ends = [-1e9, -1e9, -1e9];
  return [...ms].sort((a, b) => a.px - b.px).map((m) => {
    const w = m.label.length * 4.6 + 6;
    const row = ends.findIndex((e) => m.px > e && m.px + w < maxX + 30);
    if (row >= 0) ends[row] = m.px + w;
    return { ...m, row };
  });
}

export function LineChart({ series, height = 150, xLabel, yLabel, cursor, markers = [], yFormat = (v: number) => `${+v.toFixed(2)}`, xRange, yRange, onScrub, band }: {
  series: Series[];
  height?: number;
  xLabel?: string;
  yLabel?: string;
  cursor?: number;
  markers?: { x: number; label: string; color?: string }[];
  yFormat?: (v: number) => string;
  xRange?: [number, number];
  yRange?: [number, number];
  onScrub?: (x: number) => void;
  band?: { x0: number; x1: number; color: string };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(400);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const pad = { l: 40, r: 8, t: 8, b: xLabel ? 26 : 16 };
  const { x0, x1, y0, y1 } = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series)
      for (let i = 0; i < s.x.length; i++) {
        const x = s.x[i]!, y = s.y[i]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    if (xRange) [x0, x1] = xRange;
    if (yRange) [y0, y1] = yRange;
    if (!Number.isFinite(x0)) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; }
    if (y1 - y0 < 1e-9) { y1 += 0.5; y0 -= 0.5; }
    const py = (y1 - y0) * 0.06;
    return { x0, x1, y0: yRange ? y0 : y0 - py, y1: yRange ? y1 : y1 + py };
  }, [series, xRange, yRange]);
  const iw = Math.max(10, w - pad.l - pad.r), ih = height - pad.t - pad.b;
  const sx = (x: number) => pad.l + ((x - x0) / (x1 - x0 || 1)) * iw;
  const sy = (y: number) => pad.t + ih - ((y - y0) / (y1 - y0 || 1)) * ih;
  const paths = series.map((s) => {
    const step = Math.max(1, Math.floor(s.x.length / (iw * 1.5)));
    let d = '';
    let pen = false;
    for (let i = 0; i < s.x.length; i += step) {
      const x = s.x[i]!, y = s.y[i]!;
      if (!Number.isFinite(x) || !Number.isFinite(y)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(Math.max(y0, Math.min(y1, y))).toFixed(1)}`;
      pen = true;
    }
    return d;
  });
  const scrub = (e: React.PointerEvent) => {
    if (!onScrub || !(e.buttons & 1)) return;
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    onScrub(x0 + ((e.clientX - r.left - pad.l) / iw) * (x1 - x0));
  };
  return (
    <div ref={ref} className="relative w-full select-none">
      <svg width={w} height={height} onPointerDown={scrub} onPointerMove={scrub} className={onScrub ? 'cursor-ew-resize' : ''}>
        {band && <rect x={sx(band.x0)} y={pad.t} width={Math.max(0, sx(band.x1) - sx(band.x0))} height={ih} fill={band.color} />}
        {niceTicks(y0, y1).map((v) => (
          <g key={`y${v}`}>
            <line x1={pad.l} x2={pad.l + iw} y1={sy(v)} y2={sy(v)} stroke="#20252c" />
            <text x={pad.l - 6} y={sy(v) + 3} textAnchor="end" className="num" fontSize="9.5" fill="#5b626d">{yFormat(v)}</text>
          </g>
        ))}
        {niceTicks(x0, x1, Math.max(3, Math.floor(iw / 70))).map((v) => (
          <text key={`x${v}`} x={sx(v)} y={pad.t + ih + 12} textAnchor="middle" className="num" fontSize="9.5" fill="#5b626d">{+v.toFixed(3)}</text>
        ))}
        {placeLabels(markers.map((m) => ({ ...m, px: sx(m.x) })), pad.l + iw).map((m, i) => (
          <g key={i}>
            <line x1={m.px} x2={m.px} y1={pad.t} y2={pad.t + ih} stroke={m.color ?? '#3a414c'} strokeDasharray="2 3" />
            {m.row >= 0 && <text x={m.px + 3} y={pad.t + 9 + m.row * 10} fontSize="9" fill={m.color ?? '#8a919c'}>{m.label}</text>}
          </g>
        ))}
        {series.map((s, i) => (
          <path key={s.name} d={paths[i]} fill="none" stroke={s.color} strokeWidth={s.width ?? 1.6} strokeDasharray={s.dashed ? '4 3' : undefined} strokeLinejoin="round" />
        ))}
        {cursor !== undefined && cursor >= x0 && cursor <= x1 && <line x1={sx(cursor)} x2={sx(cursor)} y1={pad.t} y2={pad.t + ih} stroke="#ff6a2b" strokeWidth="1" />}
        {xLabel && <text x={pad.l + iw} y={height - 3} textAnchor="end" fontSize="9.5" fill="#5b626d">{xLabel}</text>}
        {yLabel && <text x={4} y={pad.t + 8} fontSize="9.5" fill="#5b626d">{yLabel}</text>}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 pl-10">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[10.5px] text-mute">
            <span className="h-[2px] w-3.5" style={{ background: s.color, opacity: s.dashed ? 0.7 : 1 }} />
            {s.name}
            {s.source && <SourceBadge source={s.source} />}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Bars({ items, max, format = (v: number) => v.toFixed(2), height = 14 }: { items: { label: string; value: number; color?: string; note?: string }[]; max?: number; format?: (v: number) => string; height?: number }) {
  const m = max ?? Math.max(1e-9, ...items.map((i) => Math.abs(i.value)));
  return (
    <div className="space-y-1.5">
      {items.map((it) => (
        <div key={it.label} className="grid grid-cols-[minmax(0,9rem)_1fr_4.5rem] items-center gap-2 text-[11.5px]">
          <span className="truncate text-mute" title={it.label}>{it.label}</span>
          <span className="relative overflow-hidden rounded bg-panel2" style={{ height }}>
            <motion.span className="absolute inset-y-0 left-0 rounded" style={{ background: it.color ?? '#ff6a2b' }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, (Math.abs(it.value) / m) * 100)}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
          </span>
          <span className="num text-right text-ink" title={it.note}>{format(it.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-panel2 px-1 font-mono text-[10px] text-mute">{children}</kbd>;
}

export const CONCEPT_COLORS = ['#ff6a2b', '#6cb6ff', '#b69cff', '#43d08a', '#f2c14e', '#ff4d9a', '#4de0e0', '#c9ced6'];
export function designColor(i: number) {
  return CONCEPT_COLORS[i % CONCEPT_COLORS.length]!;
}
