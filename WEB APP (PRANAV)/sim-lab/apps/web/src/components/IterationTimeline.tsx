import { motion } from 'framer-motion';
import { CONCEPTS } from '@lab/schema';
import { useLab } from '../lib/store';
import { formatMetric } from '@lab/schema';
import { Spinner } from './ui';

const AUTHOR: Record<string, string> = { human: 'you', inventor: 'Inventor', engineer: 'Engineer', critic: 'Critic', calibration: 'calibrated', twin: 'photo→twin' };

/** Horizontal strip of iterations: every design version with its verdict. Click to select, shift-click to compare. */
export function IterationTimeline({ compact = false }: { compact?: boolean }) {
  const designs = useLab((s) => s.designs);
  const selectedId = useLab((s) => s.selectedId);
  const compareIds = useLab((s) => s.compareIds);
  const results = useLab((s) => s.results);
  const pending = useLab((s) => s.pending);
  const mc = useLab((s) => s.mc);
  const select = useLab((s) => s.select);
  const toggleCompare = useLab((s) => s.toggleCompare);
  const score = useLab((s) => s.score);
  return (
    <div className="flex items-stretch gap-0 overflow-x-auto pb-1">
      {designs.map((d, i) => {
        const r = results[d.id];
        const sc = score(d.id);
        const active = d.id === selectedId;
        const inCompare = compareIds.includes(d.id);
        const ok = r?.metrics.success === 1 && !r.metrics.tipped;
        return (
          <div key={d.id} className="flex items-center">
            {i > 0 && <div className={`h-px w-4 shrink-0 ${d.parentId ? 'bg-accent/40' : 'bg-line'}`} />}
            <motion.button
              layout
              onClick={(e) => (e.shiftKey ? toggleCompare(d.id) : select(d.id))}
              className={`relative shrink-0 rounded-xl border text-left transition ${compact ? 'w-40 px-2.5 py-1.5' : 'w-52 px-3 py-2'} ${active ? 'border-accent/70 bg-accent/[0.07]' : 'border-line bg-panel hover:border-[#3a414c]'}`}
              title="Click to open · Shift-click to add to comparison"
            >
              <div className="flex items-center gap-1.5">
                <span className={`num rounded px-1 text-[11px] font-semibold ${active ? 'bg-accent text-graphite' : 'bg-panel2 text-ink'}`}>{d.label}</span>
                <span className="truncate text-[12px] text-ink">{d.name}</span>
                {inCompare && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-measured" title="in comparison" />}
              </div>
              {!compact && <div className="mt-0.5 truncate text-[10.5px] text-dim">{CONCEPTS[d.concept].label} · {AUTHOR[d.author] ?? d.author}{d.tested ? ' · built & filmed' : ''}</div>}
              <div className="mt-1 flex items-center gap-2 text-[10.5px]">
                {pending[d.id] ? (
                  <span className="flex items-center gap-1 text-mute"><Spinner size={10} /> simulating</span>
                ) : r ? (
                  <>
                    <span className={ok ? 'text-good' : 'text-bad'}>{ok ? 'on target' : r.metrics.tipped ? 'tipped' : r.metrics.stalled ? 'stalled' : 'missed'}</span>
                    <span className="num text-mute">{formatMetric('range', r.metrics.range)}</span>
                    {sc !== null && <span className="num ml-auto text-ink">{Math.round(sc * 100)}</span>}
                    {mc[d.id] && <span className="num text-measured" title="Monte Carlo success rate">{Math.round(mc[d.id]!.pSuccess * 100)}%</span>}
                  </>
                ) : (
                  <span className="text-dim">not simulated</span>
                )}
              </div>
              {d.changeSummary && !compact && <div className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-mute">{d.changeSummary}</div>}
            </motion.button>
          </div>
        );
      })}
    </div>
  );
}
